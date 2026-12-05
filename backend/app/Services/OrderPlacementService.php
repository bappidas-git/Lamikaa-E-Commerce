<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\CartItem;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ShippingMethod;
use App\Models\User;
use App\Support\Identifier;
use App\Support\Money;
use App\Support\Timeline;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Placing an order — POST /orders (doc 06 §2).
 *
 * Every money figure and status is recomputed from the database; the request
 * contributes only the lines (productId, variantId, quantity), the addresses,
 * the coupon code, the requested shipping amount and store credit, the
 * payment method, notes, and `total` for the "never charge more" check.
 */
class OrderPlacementService
{
    public const PAYMENT_METHODS = ['card', 'upi', 'net_banking', 'wallet', 'cod', 'store_credit'];
    public const ONLINE_METHODS = ['card', 'upi', 'net_banking', 'wallet'];

    public function __construct(
        private readonly CouponService $coupons,
        private readonly StockService $stock,
        private readonly WalletService $wallet,
        private readonly StoreSettings $settings,
        private readonly StoreMailer $mailer,
    ) {
    }

    /**
     * @param  array  $input  validated request body
     */
    public function place(User $user, array $input): Order
    {
        $order = DB::transaction(fn () => $this->placeInTransaction($user, $input));

        // 12. After commit — queued, must never fail the request.
        $this->mailer->orderPlaced($order);

        return $order;
    }

    private function placeInTransaction(User $user, array $input): Order
    {
        $items = array_values($input['items']);

        // 2. Lock the products involved, ascending id order.
        $ids = array_values(array_unique(array_map(fn ($i) => (int) $i['productId'], $items)));
        sort($ids);
        $products = Product::query()->whereIn('id', $ids)->orderBy('id')->lockForUpdate()->get()->keyBy('id');

        // 3. Price every line from the database.
        $lines = [];
        $subtotal = 0.0;
        $allocated = [];   // running quantity per product / variant within this order

        foreach ($items as $item) {
            $productId = (int) $item['productId'];
            $quantity = (int) $item['quantity'];
            $variantId = isset($item['variantId']) && $item['variantId'] !== '' ? $item['variantId'] : null;
            /** @var Product|null $product */
            $product = $products->get($productId);
            $label = $product?->name ?? (is_string($item['name'] ?? null) && $item['name'] !== '' ? $item['name'] : 'This product');

            if (! $product || ! $product->is_active) {
                throw new BusinessRuleException("{$label} is no longer available.");
            }

            $variant = null;
            if ($variantId !== null) {
                $variant = $product->findVariant($variantId);
                if ($variant === null) {
                    throw new BusinessRuleException("{$label} is no longer available.");
                }
            }

            $unitPrice = $variant !== null ? ($variant['price'] ?? null) : $product->price;
            if ($product->price_tba || $unitPrice === null || $unitPrice === '' || (float) $unitPrice <= 0) {
                throw new BusinessRuleException("{$label} is not on sale yet.");
            }
            $unitPrice = (float) $unitPrice;

            $productKey = 'p'.$productId;
            $allocated[$productKey] = ($allocated[$productKey] ?? 0) + $quantity;
            $available = (int) $product->stock;
            $needed = $allocated[$productKey];

            if ($variant !== null) {
                $variantKey = $productKey.'|'.$variant['id'];
                $allocated[$variantKey] = ($allocated[$variantKey] ?? 0) + $quantity;
                $available = (int) ($variant['stock'] ?? 0);
                $needed = $allocated[$variantKey];
                // the product total must also cover every line of this product
                if ($allocated[$productKey] > (int) $product->stock) {
                    $available = min($available, (int) $product->stock);
                    $needed = max($needed, $allocated[$productKey]);
                }
            }

            if ($needed > $available) {
                $name = $product->name.($variant !== null ? ' - '.($variant['name'] ?? '') : '');
                $left = max(0, $available);
                throw new BusinessRuleException("Only {$left} left of {$name}.");
            }

            $lineSubtotal = Money::round2($unitPrice * $quantity);
            $images = $product->images ?? [];

            $lines[] = [
                'productId' => $product->id,
                'variantId' => $variant !== null ? $variant['id'] : null,
                'name' => $product->name.($variant !== null ? ' - '.($variant['name'] ?? '') : ''),
                'image' => $images[0] ?? '',
                'sku' => ($variant['sku'] ?? '') ?: ($product->sku ?: ''),
                'price' => $unitPrice,
                'quantity' => $quantity,
                'subtotal' => $lineSubtotal,
            ];

            $subtotal += $lineSubtotal;
        }
        $subtotal = Money::round2($subtotal);

        // 4. Coupon.
        $coupon = null;
        $discount = 0.0;
        $couponCode = trim((string) ($input['couponCode'] ?? ''));
        if ($couponCode !== '') {
            $coupon = $this->coupons->check($couponCode, $subtotal, $user, lock: true, unknownStatus: 422);
            $discount = $this->coupons->discountFor($coupon, $subtotal);
        }

        // 5. Shipping — compared with the PRE-discount subtotal, exactly like the checkout.
        $methods = ShippingMethod::query()->where('is_active', true)->orderBy('id')->get();
        if ($methods->isEmpty()) {
            throw new BusinessRuleException('Delivery is not available right now.');
        }
        $shipping = null;
        if (isset($input['shippingMethodId']) && is_numeric($input['shippingMethodId'])) {
            $chosen = $methods->firstWhere('id', (int) $input['shippingMethodId']);
            if ($chosen) {
                $shipping = $chosen->costFor($subtotal);
            }
        }
        if ($shipping === null && isset($input['shippingAmount']) && is_numeric($input['shippingAmount'])) {
            $requested = (float) $input['shippingAmount'];
            foreach ($methods as $method) {
                if (abs($method->costFor($subtotal) - $requested) < 0.005) {
                    $shipping = $method->costFor($subtotal);
                    break;
                }
            }
        }
        if ($shipping === null) {
            $shipping = $methods->map(fn (ShippingMethod $m) => $m->costFor($subtotal))->min();
        }
        $shipping = Money::round2($shipping);

        // 6. Tax.
        $rate = $this->settings->taxRate();
        $taxIncluded = $this->settings->taxIncluded();
        $base = max(0, $subtotal - $discount);
        $taxAmount = $taxIncluded
            ? Money::whole($base - $base / (1 + $rate / 100))
            : Money::whole($base * $rate / 100);
        $totalBeforeCod = Money::round2($subtotal - $discount + $shipping + ($taxIncluded ? 0 : $taxAmount));

        // 7. Store credit (lock the user row).
        User::query()->whereKey($user->id)->lockForUpdate()->first();
        $requestedCredit = max(0, (float) ($input['storeCreditUsed'] ?? 0));
        $balance = $this->wallet->balance($user->id);
        if ($requestedCredit > $balance + 0.001) {
            throw new BusinessRuleException(
                'Your store-credit balance is '.Money::format($balance).'. Please review your order.'
            );
        }
        $credit = Money::round2(min($requestedCredit, $totalBeforeCod));
        $payable = Money::round2(max(0, $totalBeforeCod - $credit));
        $fullyCovered = $credit > 0 && $payable == 0;

        // 8. Payment method.
        $bodyMethod = (string) $input['paymentMethod'];
        $codFee = 0.0;
        $mode = (string) config('store.online_payments_mode', 'disabled');

        if ($fullyCovered) {
            $method = 'store_credit';
            $case = 'store_credit';
        } elseif ($payable == 0 && $credit == 0) {
            // A free order — nothing to collect.
            $method = $bodyMethod;
            $case = 'free';
        } else {
            $method = $bodyMethod;

            if ($method === 'store_credit') {
                throw new BusinessRuleException('Your store credit does not cover this order. Please choose how to pay the rest.');
            }

            if ($method === 'cod') {
                $allowed = $this->settings->codEnabled()
                    && $payable >= $this->settings->codMinOrder()
                    && ($this->settings->codMaxOrder() == 0 || $payable <= $this->settings->codMaxOrder());
                if (! $allowed) {
                    throw new BusinessRuleException('Cash on Delivery is not available for this order.');
                }
                $codFee = Money::round2($this->settings->codFee());
                $case = 'cod';
            } else {
                // card / upi / net_banking / wallet — doc 06 §2.3, doc 10 §1.
                if ($mode === 'mock') {
                    $case = 'online_mock';
                } elseif ($mode === 'razorpay') {
                    $case = 'online_pending';
                } else {
                    throw new BusinessRuleException('Online payment is not available yet. Please choose Cash on Delivery.');
                }
            }
        }

        // 9. Final figures — never charge more than the customer was shown.
        $total = Money::round2($totalBeforeCod + $codFee);
        $amountPayable = Money::round2($payable + $codFee);
        if ($total > (float) $input['total'] + (float) config('store.money_tolerance', 1.0)) {
            throw new BusinessRuleException('Prices or charges have changed since you opened checkout. Please review your cart and try again.');
        }

        $paymentStatus = match ($case) {
            'store_credit', 'free', 'online_mock' => 'paid',
            default => 'pending',
        };

        // 10a. Stock.
        foreach ($lines as $line) {
            $this->stock->decrement($products->get($line['productId']), $line['variantId'], $line['quantity']);
        }

        // 10b. Order.
        $order = Order::query()->create([
            'order_number' => Identifier::reference('ORD', 'orders', 'order_number'),
            'user_id' => $user->id,
            'items' => $lines,
            'shipping_address' => $input['shippingAddress'],
            'billing_address' => $input['billingAddress'],
            'subtotal' => $subtotal,
            'discount_amount' => $discount,
            'coupon_code' => $coupon?->code,
            'coupon_restored' => false,
            'shipping_amount' => $shipping,
            'tax_amount' => $taxAmount,
            'cod_fee' => $codFee,
            'total' => $total,
            'store_credit_used' => $credit,
            'store_credit_returned' => false,
            'amount_payable' => $amountPayable,
            'payment_method' => $method,
            'payment_status' => $paymentStatus,
            'fulfillment_status' => 'unfulfilled',
            'shipping_status' => 'pending',
            'notes' => is_string($input['notes'] ?? null) ? $input['notes'] : '',
            'status_history' => [Timeline::entry('Order placed', null, 'Customer')],
        ]);

        // 10c. Payment row — doc 06 §2.2.
        $payment = [
            'order_id' => $order->id,
            'order_number' => $order->order_number,
            'user_id' => $user->id,
            'currency' => 'INR',
            'store_credit_applied' => $credit,
            'gateway_response' => [],
            'refund_amount' => 0,
            'refunds' => [],
            'transaction_id' => null,
            'gateway_order_id' => null,
        ];
        $payment = array_merge($payment, match ($case) {
            'store_credit' => [
                'amount' => $total, 'payment_method' => 'store_credit', 'gateway' => 'store_credit',
                'transaction_id' => 'wallet_'.Str::lower(Identifier::random(12)), 'status' => 'captured',
            ],
            'free' => [
                'amount' => 0, 'payment_method' => $method, 'gateway' => 'cod', 'status' => 'captured',
            ],
            'cod' => [
                'amount' => $amountPayable, 'payment_method' => 'cod', 'gateway' => 'cod', 'status' => 'pending',
            ],
            'online_mock' => [
                'amount' => $amountPayable, 'payment_method' => $method, 'gateway' => 'razorpay',
                'transaction_id' => 'pay_MOCK'.Identifier::random(14),
                'gateway_order_id' => 'order_MOCK'.Identifier::random(14),
                'status' => 'captured',
            ],
            'online_pending' => [
                'amount' => $amountPayable, 'payment_method' => $method, 'gateway' => 'razorpay', 'status' => 'pending',
            ],
        });
        Payment::query()->create($payment);

        // 10d. Coupon redemption.
        if ($coupon) {
            $this->coupons->redeem($coupon);
        }

        // 10e. Wallet debit.
        if ($credit > 0) {
            $this->wallet->debit($user->id, $credit, 'Applied to order '.$order->order_number, [
                'orderId' => $order->id,
                'orderNumber' => $order->order_number,
            ]);
        }

        // 10f. Server copy of the cart.
        CartItem::query()->where('user_id', $user->id)->delete();

        return $order->fresh();
    }
}
