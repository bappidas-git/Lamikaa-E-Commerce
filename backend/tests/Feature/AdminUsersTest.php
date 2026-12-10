<?php

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\Coupon;
use App\Models\Order;
use App\Models\Product;
use App\Services\SiteDocuments;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Admin users, roles and role enforcement (Admin_Users_API_Guideline.md §12.2).
 * Real Sanctum tokens are used so that revocation can be observed.
 */
class AdminUsersTest extends TestCase
{
    use RefreshDatabase;

    private function admin(string $role = 'super_admin', array $attributes = []): Admin
    {
        static $n = 0;
        $n++;

        return Admin::query()->create($attributes + [
            'email' => "admin{$n}@example.com",
            'password' => 'Secret2026',
            'first_name' => 'Admin',
            'last_name' => (string) $n,
            'role' => $role,
            'is_active' => true,
        ]);
    }

    private function token(Admin $admin): string
    {
        return $admin->createToken('admin', ['admin'], now()->addHours(12))->plainTextToken;
    }

    private function send(string $method, string $uri, ?string $token, array $body = []): TestResponse
    {
        // Each request resolves the token again, as separate HTTP requests would.
        $this->app['auth']->forgetGuards();

        return $this->withHeaders($token ? ['Authorization' => 'Bearer '.$token] : [])
            ->json($method, '/api/v1'.$uri, $body);
    }

    private function newAdminBody(array $overrides = []): array
    {
        return $overrides + [
            'firstName' => 'Priya',
            'lastName' => 'Sharma',
            'email' => 'priya@example.com',
            'phone' => '+91 98765 43210',
            'role' => 'support_agent',
            'isActive' => true,
            'password' => 'Welcome2026',
            'password_confirmation' => 'Welcome2026',
        ];
    }

    public function test_me_and_the_list_return_the_admin_shape_without_a_password(): void
    {
        $super = $this->admin();
        $this->admin('store_manager');
        $token = $this->token($super);

        $me = $this->send('GET', '/admin/auth/me', $token)->assertOk();
        $this->assertSame(
            ['id', 'email', 'firstName', 'lastName', 'phone', 'role', 'isActive', 'lastLoginAt', 'createdAt', 'updatedAt'],
            array_keys($me->json('data'))
        );
        $me->assertJsonPath('data.id', $super->id)->assertJsonPath('data.lastLoginAt', null);

        $list = $this->send('GET', '/admin/admin-users', $token)->assertOk();
        $this->assertCount(2, $list->json('data'));
        $this->assertSame([1, 2], array_column($list->json('data'), 'id'));
        $this->assertStringNotContainsString('password', $list->getContent());

        // Sign-in returns the same shape and stamps lastLoginAt.
        $login = $this->send('POST', '/admin/auth/login', null, ['email' => $super->email, 'password' => 'Secret2026'])->assertOk();
        $this->assertNotNull($login->json('data.admin.lastLoginAt'));
        $this->assertArrayHasKey('phone', $login->json('data.admin'));
    }

    public function test_create_validates_and_folds_the_email(): void
    {
        $token = $this->token($this->admin());

        $this->send('POST', '/admin/admin-users', $token, $this->newAdminBody(['email' => 'NEW@Example.com']))
            ->assertCreated()
            ->assertJsonPath('data.email', 'new@example.com')
            ->assertJsonPath('data.lastLoginAt', null)
            ->assertJsonPath('data.role', 'support_agent')
            ->assertJsonPath('data.phone', '+91 98765 43210');

        $this->send('POST', '/admin/admin-users', $token, $this->newAdminBody(['email' => 'New@EXAMPLE.com']))
            ->assertStatus(422)
            ->assertJsonPath('message', 'An admin user with this email already exists.')
            ->assertJsonPath('errors.email.0', 'An admin user with this email already exists.');

        $this->send('POST', '/admin/admin-users', $token, $this->newAdminBody(['role' => 'wizard']))
            ->assertStatus(422)->assertJsonPath('errors.role.0', 'Choose a valid role.');
        $this->send('POST', '/admin/admin-users', $token, $this->newAdminBody(['password' => 'short', 'password_confirmation' => 'short']))
            ->assertStatus(422)->assertJsonPath('message', 'The password must be at least 8 characters.');
        $this->send('POST', '/admin/admin-users', $token, $this->newAdminBody(['password' => 'onlyletters', 'password_confirmation' => 'onlyletters']))
            ->assertStatus(422)->assertJsonPath('message', 'The password must contain at least one letter and one number.');
        $this->send('POST', '/admin/admin-users', $token, $this->newAdminBody(['password_confirmation' => 'Different2026']))
            ->assertStatus(422)->assertJsonPath('errors.password.0', 'The passwords do not match.');
        $this->send('POST', '/admin/admin-users', $token, $this->newAdminBody(['firstName' => '  ']))
            ->assertStatus(422)->assertJsonPath('errors.firstName.0', 'First name is required.');
        $this->send('POST', '/admin/admin-users', $token, $this->newAdminBody(['email' => 'not-an-email']))
            ->assertStatus(422)->assertJsonPath('errors.email.0', 'Enter a valid email address.');
        $this->send('POST', '/admin/admin-users', $token, $this->newAdminBody(['email' => 'other@example.com', 'phone' => 'abc']))
            ->assertStatus(422)->assertJsonPath('errors.phone.0', 'Enter a valid phone number.');

        $this->send('POST', '/admin/admin-users', $token, $this->newAdminBody(['email' => 'blank@example.com', 'phone' => '', 'lastName' => '']))
            ->assertCreated()->assertJsonPath('data.phone', '')->assertJsonPath('data.lastName', '');
    }

    public function test_update_merges_ignores_password_and_protects_the_caller(): void
    {
        $super = $this->admin();
        $agent = $this->admin('support_agent');
        $token = $this->token($super);

        $this->send('PATCH', "/admin/admin-users/{$agent->id}", $token, ['firstName' => 'X', 'password' => 'Ignored2026'])
            ->assertOk()
            ->assertJsonPath('data.firstName', 'X')
            ->assertJsonPath('data.email', $agent->email)
            ->assertJsonPath('data.role', 'support_agent');
        $this->send('POST', '/admin/auth/login', null, ['email' => $agent->email, 'password' => 'Secret2026'])->assertOk();

        // The Edit dialog sends all six fields, unchanged role and isActive included.
        $this->send('PATCH', "/admin/admin-users/{$super->id}", $token, [
            'firstName' => 'Store', 'lastName' => 'Owner', 'email' => $super->email, 'phone' => '',
            'role' => 'super_admin', 'isActive' => true,
        ])->assertOk()->assertJsonPath('data.lastName', 'Owner');

        $this->send('PATCH', "/admin/admin-users/{$super->id}", $token, ['role' => 'store_manager'])
            ->assertStatus(422)->assertJsonPath('errors.role.0', 'You cannot change your own role.');
        $this->send('PATCH', "/admin/admin-users/{$super->id}", $token, ['isActive' => false])
            ->assertStatus(422)->assertJsonPath('message', 'You cannot deactivate your own account.');
        $this->send('DELETE', "/admin/admin-users/{$super->id}", $token)
            ->assertStatus(422)->assertJsonPath('message', 'You cannot delete your own account.');

        $this->send('PATCH', "/admin/admin-users/{$agent->id}", $token, ['email' => strtoupper($super->email)])
            ->assertStatus(422)->assertJsonPath('errors.email.0', 'An admin user with this email already exists.');
        $this->send('PATCH', "/admin/admin-users/{$agent->id}", $token, ['firstName' => ''])
            ->assertStatus(422)->assertJsonPath('errors.firstName.0', 'First name is required.');
        $this->send('PATCH', '/admin/admin-users/999', $token, ['firstName' => 'X'])
            ->assertStatus(404)->assertJsonPath('message', 'Admin user not found.');
    }

    public function test_the_last_active_super_admin_cannot_be_demoted_deactivated_or_deleted(): void
    {
        // Exactly one active Super Admin row. The caller was authorised as a Super Admin, but its own row
        // has since been demoted (a seeder, a command or a simultaneous request) — §7.3 must hold on its own.
        $last = $this->admin();
        $actor = $this->admin('store_manager');
        $actor->role = 'super_admin';
        Sanctum::actingAs($actor, ['*'], 'admin');

        foreach ([
            ['PATCH', ['role' => 'store_manager']],
            ['PATCH', ['isActive' => false]],
            ['DELETE', []],
        ] as [$method, $body]) {
            $this->json($method, "/api/v1/admin/admin-users/{$last->id}", $body)
                ->assertStatus(422)
                ->assertJsonPath('message', 'At least one active Super Admin is required.');
        }

        $this->assertDatabaseHas('admins', ['id' => $last->id, 'role' => 'super_admin', 'is_active' => true]);
    }

    public function test_role_change_password_reset_deactivation_and_delete_revoke_tokens(): void
    {
        $token = $this->token($this->admin());
        $agent = $this->admin('support_agent');

        $old = $this->token($agent);
        $this->send('PATCH', "/admin/admin-users/{$agent->id}", $token, ['role' => 'catalog_manager'])->assertOk();
        $this->send('GET', '/admin/auth/me', $old)->assertStatus(401);

        // A name change keeps the session.
        $kept = $this->token($agent);
        $this->send('PATCH', "/admin/admin-users/{$agent->id}", $token, ['lastName' => 'Kept'])->assertOk();
        $this->send('GET', '/admin/auth/me', $kept)->assertOk()->assertJsonPath('data.role', 'catalog_manager');

        $this->send('PUT', "/admin/admin-users/{$agent->id}/password", $token, ['password' => 'Fresh2026pass', 'password_confirmation' => 'Fresh2026pass'])
            ->assertOk()->assertJsonPath('data', true);
        $this->send('GET', '/admin/auth/me', $kept)->assertStatus(401);
        $this->send('POST', '/admin/auth/login', null, ['email' => $agent->email, 'password' => 'Secret2026'])->assertStatus(401);
        $this->send('POST', '/admin/auth/login', null, ['email' => $agent->email, 'password' => 'Fresh2026pass'])->assertOk();

        $this->send('PATCH', "/admin/admin-users/{$agent->id}", $token, ['isActive' => false])->assertOk()->assertJsonPath('data.isActive', false);
        $this->assertSame(0, $agent->tokens()->count());
        $this->send('POST', '/admin/auth/login', null, ['email' => $agent->email, 'password' => 'Fresh2026pass'])->assertStatus(403);
        $this->send('PATCH', "/admin/admin-users/{$agent->id}", $token, ['isActive' => true])->assertOk();
        $this->send('POST', '/admin/auth/login', null, ['email' => $agent->email, 'password' => 'Fresh2026pass'])->assertOk();

        $this->assertGreaterThan(0, $agent->tokens()->count());
        $this->send('DELETE', "/admin/admin-users/{$agent->id}", $token)->assertOk()->assertJsonPath('data', true);
        $this->send('DELETE', "/admin/admin-users/{$agent->id}", $token)->assertStatus(404)->assertJsonPath('message', 'Admin user not found.');
        $this->assertDatabaseMissing('personal_access_tokens', ['tokenable_type' => Admin::class, 'tokenable_id' => $agent->id]);
    }

    public function test_resetting_your_own_password_keeps_the_current_session(): void
    {
        $super = $this->admin();
        $current = $this->token($super);
        $other = $this->token($super);

        $this->send('PUT', "/admin/admin-users/{$super->id}/password", $current, ['password' => 'Fresh2026pass', 'password_confirmation' => 'Fresh2026pass'])
            ->assertOk();
        $this->send('GET', '/admin/auth/me', $current)->assertOk();
        $this->send('GET', '/admin/auth/me', $other)->assertStatus(401);
    }

    public function test_only_a_super_admin_manages_admin_users(): void
    {
        $super = $this->admin();
        $token = $this->token($this->admin('store_manager'));

        foreach ([
            ['GET', '/admin/admin-users', []],
            ['POST', '/admin/admin-users', $this->newAdminBody()],
            ['PATCH', "/admin/admin-users/{$super->id}", ['firstName' => 'X']],
            ['PATCH', '/admin/admin-users/999', []],
            ['PUT', "/admin/admin-users/{$super->id}/password", []],
            ['DELETE', "/admin/admin-users/{$super->id}", []],
        ] as [$method, $uri, $body]) {
            $this->send($method, $uri, $token, $body)
                ->assertStatus(403)
                ->assertJsonPath('message', 'Only a Super Admin can manage admin users.');
        }
        $this->send('GET', '/admin/auth/me', $token)->assertOk();
    }

    public function test_own_password_change(): void
    {
        $admin = $this->admin('support_agent');
        $current = $this->token($admin);
        $other = $this->token($admin);

        $this->send('PUT', '/admin/auth/password', $current, ['password' => 'NewPass2026', 'password_confirmation' => 'NewPass2026'])
            ->assertStatus(422)->assertJsonPath('errors.current_password.0', 'Enter your current password.');
        $this->send('PUT', '/admin/auth/password', $current, ['current_password' => 'wrong', 'password' => 'NewPass2026', 'password_confirmation' => 'NewPass2026'])
            ->assertStatus(422)->assertJsonPath('errors.current_password.0', 'Your current password is not correct.');
        $this->send('PUT', '/admin/auth/password', $current, ['current_password' => 'Secret2026', 'password' => 'Secret2026', 'password_confirmation' => 'Secret2026'])
            ->assertStatus(422)->assertJsonPath('errors.password.0', 'Choose a password different from the current one.');
        $this->send('GET', '/admin/auth/me', $current)->assertOk();

        $this->send('PUT', '/admin/auth/password', $current, ['current_password' => 'Secret2026', 'password' => 'NewPass2026', 'password_confirmation' => 'NewPass2026'])
            ->assertOk()->assertJsonPath('data', true);
        $this->send('GET', '/admin/auth/me', $current)->assertOk();
        $this->send('GET', '/admin/auth/me', $other)->assertStatus(401);
    }

    public function test_a_support_agent_reaches_only_its_modules(): void
    {
        $product = Product::query()->create(['slug' => 'face-wash', 'name' => 'Face Wash', 'price' => 390, 'stock' => 5]);
        Coupon::query()->create(['code' => 'SAMPLE10', 'description' => '', 'type' => 'percentage', 'value' => 10]);
        app(SiteDocuments::class)->put(SiteDocuments::SETTINGS, (object) ['store' => (object) ['name' => 'Lamikaa'], 'shipping' => new \stdClass]);
        $token = $this->token($this->admin('support_agent'));

        foreach (['/admin/orders', '/admin/returns', '/admin/users', '/admin/leads', '/admin/products', '/admin/categories', '/admin/settings', '/admin/coupons'] as $uri) {
            $this->send('GET', $uri, $token)->assertOk();
        }

        foreach ([
            ['GET', '/admin/payments', []],
            ['GET', '/admin/refunds', []],
            ['GET', '/admin/reviews', []],
            ['POST', '/admin/products', ['name' => 'X', 'slug' => 'x']],
            ['PUT', "/admin/products/{$product->id}", ['price' => 1]],
            ['POST', '/admin/coupons', ['code' => 'X']],
            ['PATCH', '/admin/settings/store', ['name' => 'X']],
            ['PUT', '/admin/hero/config', []],
        ] as [$method, $uri, $body]) {
            $this->send($method, $uri, $token, $body)
                ->assertStatus(403)
                ->assertJsonPath('message', 'You do not have permission to do this.');
        }

        // A 403 is not a sign-out.
        $this->send('GET', '/admin/orders', $token)->assertOk();

        // The Orders screen reads one order's payments.
        $this->send('GET', '/admin/payments?orderId=1', $token)->assertOk();

        $stats = $this->send('GET', '/admin/dashboard/stats', $token)->assertOk();
        $stats->assertJsonPath('data.totalRevenue', 0)->assertJsonPath('data.activeCoupons', 0)
            ->assertJsonPath('data.totalProducts', 1);
        $this->assertCount(12, $stats->json('data'));
    }

    public function test_settings_sections_and_hero_only_product_saves(): void
    {
        app(SiteDocuments::class)->put(SiteDocuments::SETTINGS, (object) ['store' => (object) ['name' => 'Lamikaa'], 'shipping' => new \stdClass]);
        $orders = $this->token($this->admin('order_manager'));

        $this->send('PATCH', '/admin/settings/shipping', $orders, ['shiprocketEnabled' => false])->assertOk();
        $this->send('PATCH', '/admin/settings/store', $orders, ['name' => 'X'])
            ->assertStatus(403)->assertJsonPath('message', 'You do not have permission to do this.');
        $this->send('PATCH', '/admin/settings/nope', $orders, ['name' => 'X'])->assertStatus(404);

        $product = Product::query()->create(['slug' => 'face-wash', 'name' => 'Face Wash', 'price' => 390, 'hero_headline' => 'Old']);
        $marketing = $this->token($this->admin('marketing_manager'));

        $this->send('PUT', "/admin/products/{$product->id}", $marketing, [
            'name' => 'Changed', 'price' => 1, 'stock' => 0, 'heroHeadline' => 'New headline', 'heroSubtext' => 'New subtext',
        ])->assertOk()
            ->assertJsonPath('data.heroHeadline', 'New headline')
            ->assertJsonPath('data.heroSubtext', 'New subtext')
            ->assertJsonPath('data.name', 'Face Wash')
            ->assertJsonPath('data.price', 390);

        // Super Admin: the full update, as before.
        $super = $this->token($this->admin());
        $this->send('PUT', "/admin/products/{$product->id}", $super, ['name' => 'Changed', 'price' => 400])
            ->assertOk()->assertJsonPath('data.name', 'Changed')->assertJsonPath('data.price', 400);
        $this->send('GET', '/admin/dashboard/stats', $super)->assertOk()->assertJsonPath('data.totalOrders', Order::query()->count());
    }
}
