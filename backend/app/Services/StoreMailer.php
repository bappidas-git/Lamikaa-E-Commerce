<?php

namespace App\Services;

use App\Mail\PlainTextMail;
use App\Models\Order;
use App\Models\Product;
use App\Support\Money;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

/**
 * Transactional e-mails (doc 06 §2.1 step 12, doc 10 §4).
 *
 * Always queued, never able to fail the request; a recipient that is blank
 * or still holds a {{TOKEN}} is skipped; links point to FRONTEND_URL; nothing
 * is sent until SMTP is configured.
 */
class StoreMailer
{
    public function __construct(private readonly StoreSettings $settings)
    {
    }

    /** After POST /orders: confirmation, new-order alert, low-stock alert. */
    public function orderPlaced(Order $order): void
    {
        $this->safely(function () use ($order) {
            $order->loadMissing('user');
            $store = $this->storeName();

            if ($this->settings->notification('orderConfirmationEmail')) {
                $this->send(
                    $order->user?->email,
                    "{$store} — order {$order->order_number} confirmed",
                    $this->orderConfirmationText($order)
                );
            }

            if ($this->settings->notification('adminNewOrderEmail')) {
                $this->send(
                    $this->settings->notification('adminEmail'),
                    "New order {$order->order_number} — ".Money::format($order->total),
                    $this->adminNewOrderText($order)
                );
            }

            if ($this->settings->notification('lowStockAlert')) {
                $ids = array_values(array_unique(array_map(fn ($l) => (int) ($l['productId'] ?? 0), $order->items ?? [])));
                $low = Product::query()->whereIn('id', $ids)->get()
                    ->filter(fn (Product $p) => (int) $p->stock <= ((int) $p->low_stock_threshold ?: 10));
                if ($low->isNotEmpty()) {
                    $lines = $low->map(fn (Product $p) => "- {$p->name}: {$p->stock} left")->implode("\n");
                    $this->send(
                        $this->settings->notification('lowStockEmail'),
                        "{$store} — low stock",
                        "These products are running low after order {$order->order_number}:\n\n{$lines}\n"
                    );
                }
            }
        });
    }

    /** Admin set shippingStatus "shipped". */
    public function orderShipped(Order $order): void
    {
        $this->safely(function () use ($order) {
            if (! $this->settings->notification('shippingUpdateEmail')) {
                return;
            }
            $order->loadMissing('user');
            $name = $order->user?->first_name ?: 'there';
            $text = "Hi {$name},\n\nYour order {$order->order_number} has shipped.\n";
            if ($order->tracking_number) {
                $text .= "\nTracking number: {$order->tracking_number}\n";
            }
            if ($order->tracking_url) {
                $text .= "Track it here: {$order->tracking_url}\n";
            }
            $text .= "\nSee your orders: ".$this->link('/orders')."\n\n— {$this->storeName()}\n";

            $this->send($order->user?->email, "{$this->storeName()} — order {$order->order_number} has shipped", $text);
        });
    }

    private function orderConfirmationText(Order $order): string
    {
        $name = $order->user?->first_name ?: 'there';
        $text = "Hi {$name},\n\nThank you for your order {$order->order_number}.\n\n";
        $text .= $this->itemsText($order);
        $text .= "\nTotal: ".Money::format($order->total)."\n";
        if ((float) $order->store_credit_used > 0) {
            $text .= 'Store credit used: '.Money::format($order->store_credit_used)."\n";
            $text .= 'Amount payable: '.Money::format($order->amount_payable)."\n";
        }
        $text .= 'Payment: '.Money::methodLabel($order->payment_method)."\n";
        $text .= "\nSee your orders: ".$this->link('/orders')."\n\n— {$this->storeName()}\n";

        return $text;
    }

    private function adminNewOrderText(Order $order): string
    {
        $customer = trim(($order->user?->first_name ?? '').' '.($order->user?->last_name ?? ''));
        $text = "New order {$order->order_number}\n\n";
        $text .= 'Customer: '.($customer !== '' ? $customer : '—').' <'.($order->user?->email ?? '').">\n\n";
        $text .= $this->itemsText($order);
        $text .= "\nTotal: ".Money::format($order->total)."\n";
        $text .= 'Payment: '.Money::methodLabel($order->payment_method).' ('.$order->payment_status.")\n";

        return $text;
    }

    private function itemsText(Order $order): string
    {
        $text = '';
        foreach ($order->items ?? [] as $line) {
            $text .= '- '.($line['name'] ?? '').' × '.($line['quantity'] ?? 0).' — '.Money::format($line['subtotal'] ?? 0)."\n";
        }

        return $text;
    }

    private function send(mixed $to, string $subject, string $body): void
    {
        if (! $this->deliverable($to)) {
            return;
        }
        Mail::to(trim($to))->queue(new PlainTextMail($subject, $body));
    }

    private function deliverable(mixed $to): bool
    {
        if (! is_string($to) || trim($to) === '' || str_contains($to, '{{')) {
            return false;
        }
        if (! filter_var(trim($to), FILTER_VALIDATE_EMAIL)) {
            return false;
        }
        // Send only once SMTP is configured.
        if (config('mail.default') === 'smtp' && blank(config('mail.mailers.smtp.host'))) {
            return false;
        }

        return true;
    }

    private function link(string $path): string
    {
        return rtrim((string) config('store.frontend_url'), '/').$path;
    }

    private function storeName(): string
    {
        $name = $this->settings->section('store')['name'] ?? null;

        return is_string($name) && $name !== '' && ! str_contains($name, '{{') ? $name : (string) config('app.name');
    }

    private function safely(callable $callback): void
    {
        try {
            $callback();
        } catch (\Throwable $e) {
            Log::warning('E-mail could not be queued: '.$e->getMessage());
        }
    }
}
