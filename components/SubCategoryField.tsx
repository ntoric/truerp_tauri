'use client'

import { useState } from 'react'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { FieldError } from '@/components/ui/field-error'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { can } from '@/lib/permissions'
import { notifyError, notifySuccess } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  categoryNameOptions,
  subCategoriesOf,
  topLevelCategories,
  type ProductCategoryRow,
} from '@/lib/productCategories'

interface SubCategoryFieldProps<T extends ProductCategoryRow> {
  /** Every category, sub-categories included. */
  categories: T[]
  /** Name of the product's category. */
  category: string
  value: string
  onChange: (name: string) => void
  /** Called with a sub-category added from here, before it is selected. */
  onCreated: (created: T) => void
  error?: string
}

/** Sub-category picker of the product forms, with inline "Add New". */
export default function SubCategoryField<T extends ProductCategoryRow>({
  categories,
  category,
  value,
  onChange,
  onCreated,
  error,
}: SubCategoryFieldProps<T>) {
  const { user } = useAuth()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)

  const parent = topLevelCategories(categories).find(
    (c) => c.name.trim().toLowerCase() === category.trim().toLowerCase()
  )

  const handleCreate = async () => {
    if (!parent || !name.trim() || saving) return
    setSaving(true)
    try {
      const res = await apiFetch('/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), parent_id: parent.id, is_active: true }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        notifyError(err.error || 'Failed to create sub-category')
        return
      }
      const created = await res.json()
      onCreated(created)
      onChange(created.name)
      setAdding(false)
      notifySuccess('Sub-category created')
    } catch (err) {
      console.error(err)
      notifyError('Failed to create sub-category')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-2">
      <Label>Sub-category</Label>
      <SearchableSelect
        value={value}
        onValueChange={onChange}
        options={categoryNameOptions(subCategoriesOf(categories, category), value)}
        placeholder={parent ? 'None' : 'Select a category first'}
        searchPlaceholder="Search sub-categories..."
        emptyMessage="No sub-categories found"
        onAddNew={parent && can(user, 'categories.manage') ? () => { setName(''); setAdding(true) } : undefined}
        addNewLabel="Add New"
        disabled={!parent && !value}
        clearable
        className={cn(error && 'border-red-500')}
      />
      <FieldError message={error} />

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-w-md z-[60]">
          <DialogHeader>
            <DialogTitle>Add Sub-category to {parent?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new_sub_category_name">Name *</Label>
              <Input
                id="new_sub_category_name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Sub-category name"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    // Must not submit the product form around this field.
                    e.preventDefault()
                    void handleCreate()
                  }
                }}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
              <Button type="button" onClick={handleCreate} disabled={saving || !name.trim()}>
                {saving ? 'Creating...' : 'Create'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
