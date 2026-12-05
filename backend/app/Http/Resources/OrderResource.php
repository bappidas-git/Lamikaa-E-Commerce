<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Order (doc 04 §1.5). AdminOrderResource adds customerEmail / customerName.
 *
 * @mixin \App\Models\Order
 */
class OrderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'orderNumber' => $this->order_number,
            'userId' => (int) $this->user_id,
            'items' => $this->items ?? [],
            'shippingAddress' => $this->objectOrNull($this->shipping_address),
            'billingAddress' => $this->objectOrNull($this->billing_address),
            'subtotal' => (float) $this->subtotal,
            'discountAmount' => (float) $this->discount_amount,
            'couponCode' => $this->coupon_code,
            'couponRestored' => (bool) $this->coupon_restored,
            'shippingAmount' => (float) $this->shipping_amount,
            'taxAmount' => (float) $this->tax_amount,
            'codFee' => (float) $this->cod_fee,
            'total' => (float) $this->total,
            'storeCreditUsed' => (float) $this->store_credit_used,
            'storeCreditReturned' => (bool) $this->store_credit_returned,
            'amountPayable' => (float) $this->amount_payable,
            'paymentMethod' => $this->payment_method,
            'paymentStatus' => $this->payment_status,
            'fulfillmentStatus' => $this->fulfillment_status,
            'shippingStatus' => $this->shipping_status,
            'trackingNumber' => $this->tracking_number,
            'trackingUrl' => $this->tracking_url,
            'shiprocketOrderId' => $this->shiprocket_order_id,
            'notes' => $this->notes ?? '',
            'statusHistory' => $this->status_history ?? [],
            'deliveredAt' => $this->delivered_at?->toISOString(),
            'cancelledAt' => $this->cancelled_at?->toISOString(),
            'cancelReason' => $this->cancel_reason,
            'recall' => $this->recall,
            'refundStatus' => $this->refund_status,
            'refundMethod' => $this->refund_method,
            'pendingRefund' => $this->pending_refund,
            'refundedAmount' => (float) $this->refunded_amount,
            'refundCompletedAt' => $this->refund_completed_at?->toISOString(),
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }

    /** An address is an object; an empty one must print as {} not []. */
    protected function objectOrNull(?array $value): array|object|null
    {
        if ($value === null) {
            return null;
        }

        return $value === [] ? new \stdClass : $value;
    }
}
