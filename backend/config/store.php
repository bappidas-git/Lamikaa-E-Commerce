<?php

/*
|--------------------------------------------------------------------------
| Store rules (doc 06 §1)
|--------------------------------------------------------------------------
|
| Constants that can change without a deploy. Tax rate, tax mode, COD rules
| and currency are NOT here — they are read from the `settings` document at
| request time (the admin edits them).
|
*/

return [

    // Must match STOREFRONT_CONFIG.returnsWindowDays in src/theme/tokens.js
    'return_window_days' => (int) env('RETURN_WINDOW_DAYS', 7),

    // Must match brand.flags.showSampleReviews in src/config/brand.js
    'reviews_include_sample' => (bool) env('REVIEWS_INCLUDE_SAMPLE', false),

    // disabled | mock | razorpay  (doc 10 §1)
    'online_payments_mode' => env('ONLINE_PAYMENTS_MODE', 'disabled'),

    // "Never charge more than the customer was shown" tolerance, in rupees.
    'money_tolerance' => (float) env('MONEY_TOLERANCE', 1.00),

    // Used in e-mail links (doc 10 §4).
    'frontend_url' => env('FRONTEND_URL', 'https://lamikanaturals.com'),

    // db.json read by `php artisan db:seed` (doc 07). Blank → storage/app/seed/db.json,
    // else the db.json at the repository root.
    'seed_db_json' => env('SEED_DB_JSON'),

];
