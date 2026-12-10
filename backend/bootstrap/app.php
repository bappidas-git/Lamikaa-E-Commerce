<?php

use App\Exceptions\BusinessRuleException;
use App\Http\Middleware\EnsureAccountIsActive;
use App\Http\Middleware\EnsureAdminCan;
use App\Http\Middleware\ForceJson;
use App\Http\Middleware\NoStoreCache;
use App\Support\ApiResponse;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Foundation\Http\Middleware\ConvertEmptyStringsToNull;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Exceptions\PostTooLargeException;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\MethodNotAllowedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        apiPrefix: 'api/v1',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Golden rule 8 — keep "" as "" (doc 02 §6).
        $middleware->remove(ConvertEmptyStringsToNull::class);

        $middleware->api(prepend: [ForceJson::class]);
        $middleware->append(NoStoreCache::class);

        $middleware->alias([
            'active' => EnsureAccountIsActive::class,
            'admin.can' => EnsureAdminCan::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Every error is the JSON envelope (doc 01 §3, doc 02 §5).
        // Expected refusals (golden rule 14) are answers, not errors.
        $exceptions->dontReport(BusinessRuleException::class);

        $exceptions->shouldRenderJsonWhen(fn () => true);

        $exceptions->render(function (ValidationException $e) {
            return ApiResponse::fail($e->validator->errors()->first(), 422, $e->errors());
        });

        $exceptions->render(function (AuthenticationException $e) {
            return ApiResponse::fail('Unauthenticated.', 401);
        });

        $exceptions->render(function (AuthorizationException|AccessDeniedHttpException $e) {
            return ApiResponse::fail('You are not allowed to do this.', 403);
        });

        $exceptions->render(function (ModelNotFoundException|NotFoundHttpException $e) {
            return ApiResponse::fail('Not found.', 404);
        });

        $exceptions->render(function (MethodNotAllowedHttpException $e) {
            return ApiResponse::fail('This action is not supported.', 405);
        });

        $exceptions->render(function (ThrottleRequestsException $e) {
            return ApiResponse::fail('Too many attempts. Please wait a minute and try again.', 429);
        });

        $exceptions->render(function (PostTooLargeException $e) {
            return ApiResponse::fail('The request is too large. Please use smaller images.', 413);
        });

        $exceptions->render(function (BusinessRuleException $e) {
            return ApiResponse::fail($e->getMessage(), $e->status);   // 403 / 404 / 409 / 422
        });

        $exceptions->render(function (HttpExceptionInterface $e) {
            $message = $e->getMessage() !== '' ? $e->getMessage() : 'The request could not be completed.';

            return ApiResponse::fail($message, $e->getStatusCode());
        });

        // With APP_DEBUG=false a 500 is { success: false, message: "Server error" } and nothing else.
        $exceptions->render(function (\Throwable $e) {
            if ($e instanceof HttpResponseException || config('app.debug')) {
                return null;   // fall through to Laravel's debug JSON
            }

            return ApiResponse::fail('Server error', 500);
        });
    })->create();
