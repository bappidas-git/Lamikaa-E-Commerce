<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Ritual */
class RitualResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'slug' => $this->slug,
            'name' => $this->name,
            'tagline' => $this->tagline ?? '',
            'story' => $this->story ?? '',
            'image' => $this->image ?? '',
            'duration' => $this->duration ?? '',
            'categoryId' => $this->category_id === null ? null : (int) $this->category_id,
            'steps' => $this->steps ?? [],
            'isActive' => (bool) $this->is_active,
            'sortOrder' => (int) $this->sort_order,
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
