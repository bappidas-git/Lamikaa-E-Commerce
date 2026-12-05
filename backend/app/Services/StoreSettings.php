<?php

namespace App\Services;

/**
 * Typed reader for the `settings` document — tax, COD rules, currency and
 * e-mail switches are read at request time because the admin edits them
 * (doc 06 §1).
 */
class StoreSettings
{
    private ?array $settings = null;

    public function __construct(private readonly SiteDocuments $documents)
    {
    }

    public function all(): array
    {
        return $this->settings ??= $this->documents->getArray(SiteDocuments::SETTINGS);
    }

    public function refresh(): void
    {
        $this->settings = null;
    }

    public function section(string $name): array
    {
        $section = $this->all()[$name] ?? [];

        return is_array($section) ? $section : [];
    }

    public function taxRate(): float
    {
        return (float) ($this->section('store')['taxRate'] ?? 0);
    }

    public function taxIncluded(): bool
    {
        return (bool) ($this->section('store')['taxIncluded'] ?? true);
    }

    public function currencySymbol(): string
    {
        $symbol = $this->section('store')['currencySymbol'] ?? '₹';

        return is_string($symbol) && $symbol !== '' ? $symbol : '₹';
    }

    public function codEnabled(): bool
    {
        return (bool) ($this->section('payment')['codEnabled'] ?? false);
    }

    public function codFee(): float
    {
        return (float) ($this->section('payment')['codFee'] ?? 0);
    }

    public function codMinOrder(): float
    {
        return (float) ($this->section('payment')['codMinOrder'] ?? 0);
    }

    /** 0 means "no maximum". */
    public function codMaxOrder(): float
    {
        return (float) ($this->section('payment')['codMaxOrder'] ?? 0);
    }

    public function notification(string $key): mixed
    {
        return $this->section('notifications')[$key] ?? null;
    }
}
