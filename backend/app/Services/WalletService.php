<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\User;
use App\Models\WalletTransaction;
use App\Support\Money;

/**
 * Store-credit wallet (doc 06 §8).
 *
 * Ledger first: every movement is one wallet_transactions row with
 * balanceBefore/balanceAfter, and users.store_credit is updated in the same
 * transaction to equal balanceAfter. Callers run inside DB::transaction().
 */
class WalletService
{
    /** Σ credits − Σ debits, never below 0. */
    public function balance(int $userId): float
    {
        $row = WalletTransaction::query()
            ->where('user_id', $userId)
            ->selectRaw("COALESCE(SUM(CASE WHEN type = 'credit' THEN amount ELSE 0 END), 0) AS credits")
            ->selectRaw("COALESCE(SUM(CASE WHEN type = 'debit' THEN amount ELSE 0 END), 0) AS debits")
            ->first();

        return max(0.0, Money::round2((float) $row->credits - (float) $row->debits));
    }

    public function credit(int $userId, float $amount, string $reason, array $context = []): ?WalletTransaction
    {
        return $this->record($userId, 'credit', $amount, $reason, $context);
    }

    public function debit(int $userId, float $amount, string $reason, array $context = []): ?WalletTransaction
    {
        return $this->record($userId, 'debit', $amount, $reason, $context);
    }

    /** Σ of the DEBITS recorded against an order (what store credit actually paid). */
    public function debitedForOrder(int $userId, int $orderId): float
    {
        return Money::round2(
            WalletTransaction::query()
                ->where('user_id', $userId)
                ->where('order_id', $orderId)
                ->where('type', 'debit')
                ->sum('amount')
        );
    }

    /**
     * @param  array{orderId?: int|null, orderNumber?: string|null, refundId?: int|null, refundNumber?: string|null}  $context
     */
    private function record(int $userId, string $type, float $amount, string $reason, array $context): ?WalletTransaction
    {
        $amount = Money::round2($amount);
        if ($amount <= 0) {
            return null;
        }

        /** @var User $user */
        $user = User::query()->whereKey($userId)->lockForUpdate()->firstOrFail();

        $before = $this->balance($userId);

        if ($type === 'debit' && $amount > $before + 0.001) {
            throw new BusinessRuleException(
                'Your store-credit balance is '.Money::format($before).'. Please review your order.'
            );
        }

        $after = Money::round2($type === 'credit' ? $before + $amount : $before - $amount);

        $tx = WalletTransaction::query()->create([
            'user_id' => $userId,
            'type' => $type,
            'amount' => $amount,
            'reason' => $reason,
            'order_id' => $context['orderId'] ?? null,
            'order_number' => $context['orderNumber'] ?? null,
            'refund_id' => $context['refundId'] ?? null,
            'refund_number' => $context['refundNumber'] ?? null,
            'balance_before' => $before,
            'balance_after' => $after,
        ]);

        $user->store_credit = $after;
        $user->save();

        return $tx;
    }
}
