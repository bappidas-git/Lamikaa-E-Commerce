<?php

namespace App\Http\Resources;

/**
 * Storefront product shape (doc 04 §1.1) — never includes `costPrice`.
 */
class PublicProductResource extends ProductResource
{
    protected bool $withCostPrice = false;
}
