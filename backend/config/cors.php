<?php

/*
|--------------------------------------------------------------------------
| CORS (doc 02 §8)
|--------------------------------------------------------------------------
|
| The storefront calls the API cross-origin with an Authorization header,
| so every call is preceded by an OPTIONS preflight. Tokens, not cookies.
|
| CORS_ALLOWED_ORIGINS — exact origins, comma separated, no trailing slash.
| Production: https://lamikanaturals.com,https://www.lamikanaturals.com
| Staging additionally: http://localhost:3000. Never "*" in production.
|
*/

return [

    'paths' => ['api/*'],

    'allowed_methods' => ['*'],

    'allowed_origins' => array_values(array_filter(array_map('trim', explode(',', (string) env('CORS_ALLOWED_ORIGINS', ''))))),

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 86400,

    'supports_credentials' => false,

];
