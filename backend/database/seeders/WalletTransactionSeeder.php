<?php

namespace Database\Seeders;

use App\Models\User;
use App\Models\WalletTransaction;
use App\Services\WalletService;
use App\Support\Input;
use Database\Seeders\Support\DbJson;
use Database\Seeders\Support\TableSeeder;
use Illuminate\Support\Facades\DB;

/** Test activity — never on production or staging (doc 07 §1). */
class WalletTransactionSeeder extends TableSeeder
{
    public function run(WalletService $wallet): void
    {
        $userIds = User::query()->pluck('id')->all();
        $seededFor = [];

        foreach ($this->rows('walletTransactions') as $row) {
            $userId = DbJson::userId($row['userId'] ?? null);
            if (! in_array($userId, $userIds, true)) {
                $this->warn("Skipped wallet transaction #{$row['id']}: user #".($row['userId'] ?? '?').' is not seeded.');

                continue;
            }

            $this->insert(new WalletTransaction, $row, [
                'id' => (int) $row['id'],
                'user_id' => $userId,
                'type' => ($row['type'] ?? 'credit') === 'debit' ? 'debit' : 'credit',
                'amount' => Input::number($row['amount'] ?? 0),
                'reason' => Input::text($row['reason'] ?? ''),
                'order_id' => Input::nullableInt($row['orderId'] ?? null),
                'order_number' => Input::nullableText($row['orderNumber'] ?? null),
                'refund_id' => Input::nullableInt($row['refundId'] ?? null),
                'refund_number' => Input::nullableText($row['refundNumber'] ?? null),
                'balance_before' => Input::number($row['balanceBefore'] ?? 0),
                'balance_after' => Input::number($row['balanceAfter'] ?? 0),
            ]);
            $seededFor[$userId] = true;
        }

        // users.store_credit mirrors the ledger (doc 06): Σ credits − Σ debits.
        foreach (array_keys($seededFor) as $userId) {
            DB::table('users')->where('id', $userId)->update(['store_credit' => $wallet->balance($userId)]);
        }
    }
}
