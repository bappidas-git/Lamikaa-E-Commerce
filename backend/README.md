# LAMIKAA Naturals — API (Laravel 12)

The backend for the React storefront and admin panel in the repository root. It implements,
strictly, the specification in [`../backend_dev_guideline`](../backend_dev_guideline/README.md):
130 JSON endpoints under `/api/v1` ([ENDPOINT_INDEX](../backend_dev_guideline/ENDPOINT_INDEX.md)).

| Where | What |
|---|---|
| `routes/api.php` | every route (public, customer `auth:customer`, admin `auth:admin`) |
| `app/Http/Controllers/Api/V1/{Storefront,Customer,Admin}` | thin controllers: validate → service → resource |
| `app/Services` | the business rules of doc 06 — order placement, cancellation, refunds, returns, wallet, coupons, stock, ratings |
| `app/Http/Resources` | the camelCase JSON shapes of docs 04–05 |
| `database/migrations` | the schema of doc 03 |
| `database/seeders` | one seeder per table, loading `db.json` (doc 07) |
| `app/Console/Commands` | `lamikaa:import-db-json`, `admin:create`, `admin:reset-password`, `user:reset-password` |

## Requirements

PHP 8.2+ (`pdo_mysql`, `mbstring`, `fileinfo`), MySQL 8 / MariaDB 10.6+, Composer.

## Install (doc 08 §A5)

```bash
composer install --no-dev --optimize-autoloader
cp .env.example .env              # fill in DB_*, APP_URL, CORS_ALLOWED_ORIGINS, MAIL_* (doc 08 §A6)
php artisan key:generate
php artisan migrate --force
php artisan lamikaa:import-db-json storage/app/seed/db.json --profile=production   # doc 07; staging: --profile=staging
php artisan admin:create --email=owner@lamikanaturals.com
php artisan storage:link          # review photos are stored as files on the public disk
php artisan config:cache && php artisan route:cache
```

Cron: `* * * * * php artisan schedule:run` (prunes expired tokens daily and failed jobs weekly).
With `QUEUE_CONNECTION=database`, run a queue worker for e-mails (doc 08 §A9).

## Seeding from `db.json` (local development)

```bash
php artisan migrate:fresh --seed
```

`DatabaseSeeder` reads `SEED_DB_JSON`, else `storage/app/seed/db.json`, else the repository's
`db.json`, and picks what to load from `APP_ENV`:

| `APP_ENV` | Loaded |
|---|---|
| `production` | catalogue, content documents, settings, shipping methods (doc 07 production profile) |
| `staging` | + coupon `SAMPLE10`, the admin and customers (passwords hashed), reviews |
| anything else (`local`) | everything in the file, test orders, payments, refunds, wallet, returns, wishlist and leads included |

Ids and `createdAt` / `updatedAt` are kept, and each table's `AUTO_INCREMENT` is set past the
seeded ids. Users whose e-mail differs only in case are one account: the first is kept and the
later one's rows are attached to it. Coupon `usedCount` and each customer's store credit are
recalculated from the seeded orders and wallet ledger. `lamikaa:import-db-json` runs the same
seeders.

## Testing

The frontend's live acceptance suite (doc 09) runs against a **staging** API:

```bash
# from the repository root
REACT_APP_API_URL=https://staging.example/api/v1 REACT_APP_USE_MOCK_API=false \
LIVE_ADMIN_EMAIL=… LIVE_ADMIN_PASSWORD=… npm run test:live
```
