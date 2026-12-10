<?php

/*
|--------------------------------------------------------------------------
| Admin roles → modules (Admin_Users_API_Guideline.md §4)
|--------------------------------------------------------------------------
|
| Must stay identical to src/utils/adminRoles.js in the frontend.
|
*/

$all = [
    'dashboard', 'products', 'categories', 'concerns', 'rituals', 'reviews',
    'orders', 'returns', 'payments', 'coupons', 'special_offers',
    'hero', 'announcements', 'content', 'faqs',
    'shipping', 'customers', 'leads', 'settings', 'admin_users',
];

return [
    'super_admin' => 'super_admin',

    'roles' => [
        'super_admin' => $all,
        'store_manager' => array_values(array_diff($all, ['admin_users'])),
        'catalog_manager' => ['dashboard', 'products', 'categories', 'concerns', 'rituals', 'reviews'],
        'order_manager' => ['dashboard', 'orders', 'returns', 'payments', 'shipping', 'customers'],
        'marketing_manager' => ['dashboard', 'coupons', 'special_offers', 'hero', 'announcements', 'content', 'faqs', 'reviews', 'leads'],
        'support_agent' => ['dashboard', 'orders', 'returns', 'customers', 'leads'],
    ],
];
