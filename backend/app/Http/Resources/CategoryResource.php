<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Category */
class CategoryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'slug' => $this->slug,
            'name' => $this->name,
            'displayName' => $this->display_name ?? '',
            'description' => $this->description ?? '',
            'image' => $this->image ?? '',
            'heroImage' => $this->hero_image ?? '',
            'kind' => $this->kind ?? 'products',
            'parentId' => $this->parent_id === null ? null : (int) $this->parent_id,
            'isActive' => (bool) $this->is_active,
            'sortOrder' => (int) $this->sort_order,
            'showInMainMenu' => (bool) $this->show_in_main_menu,
            'menuOrder' => (int) $this->menu_order,
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
