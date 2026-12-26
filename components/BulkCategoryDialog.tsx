'use client'

import { useEffect, useState } from 'react'
import { apiFetch } from '@/hooks/useAuth'
import { useFormErrors } from '@/hooks/useFormErrors'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { notifyError, notifySuccess, notifyWarning } from '@/lib/notify'
import { asArray, cn } from '@/lib/utils'

// Matches the backend's maxBulkCreateCategories.
const BULK_CREATE_LIMIT = 500

interface BulkCategoryRow {
  name: string
  description: string
}

interface BulkSkip {
  name: string
  reason: string
}

// One category per line: "Name" or "Name | Description" (a tab also
// separates, so two columns pasted from a spreadsheet work).
function parseBulkCategories(text: string): BulkCategoryRow[] {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const [name, ...rest] = line.split(/\||\t/)
      return { name: (name ?? '').trim(), description: rest.join(' ').trim() }
    })
    .filter((row) => row.name !== '')
}

const plural = (n: number) => `categor${n === 1 ? 'y' : 'ies'}`

interface BulkCategoryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** POST endpoint taking {categories: [{name, description, is_active}]}. */
  endpoint: string
  title: string
  placeholder: string
  /** Categories the new ones can be added under; omit for a flat list. */
  parents?: { id: string; name: string }[]
  /** Called after at least one category was created. */
  onCreated: () => void
}

export default function BulkCategoryDialog({
  open,
  onOpenChange,
  endpoint,
  title,
  placeholder,
  parents,
  onCreated,
}: BulkCategoryDialogProps) {
  const { handleApiError } = useFormErrors()
  const [text, setText] = useState('')
  const [active, setActive] = useState(true)
  const [parentId, setParentId] = useState('')
  const [saving, setSaving] = useState(false)
  const [skipped, setSkipped] = useState<BulkSkip[]>([])
  const rows = parseBulkCategories(text)
  const tooMany = rows.length > BULK_CREATE_LIMIT

  // Start each opening with an empty form.
  useEffect(() => {
    if (!open) return
    setText('')
    setActive(true)
    setParentId('')
    setSkipped([])
  }, [open])

  const handleOpenChange = (next: boolean) => {
    if (saving) return
    onOpenChange(next)
  }

  const handleSubmit = async () => {
    if (rows.length === 0) {
      notifyError('Enter at least one category name')
      return
    }
    if (tooMany) {
      notifyError(`At most ${BULK_CREATE_LIMIT} categories can be added at once`)
      return
    }
    setSaving(true)
    try {
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categories: rows.map((row) => ({
            ...row,
            is_active: active,
            ...(parentId ? { parent_id: parentId } : {}),
          })),
        }),
      })
      if (!res.ok) {
        await handleApiError(res)
        return
      }
      const data = await res.json()
      const created: number = data.created_count ?? 0
      const skippedRows = asArray<BulkSkip>(data.skipped)
      if (created > 0) {
        notifySuccess(`Added ${created} ${plural(created)}`)
        onCreated()
      }
      if (skippedRows.length > 0) {
        // Keep the dialog open so the user can see what was skipped.
        setSkipped(skippedRows)
        setText('')
        if (created === 0) notifyWarning('No new categories were added')
      } else {
        onOpenChange(false)
      }
    } catch (err) {
      console.error(err)
      notifyError('Failed to add categories')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          {parents && (
            <div className="space-y-2">
              <Label>Parent category</Label>
              <SearchableSelect
                value={parentId}
                onValueChange={setParentId}
                options={parents.map((p) => ({ value: p.id, label: p.name }))}
                placeholder="None (top-level categories)"
                searchPlaceholder="Search categories..."
                emptyMessage="No categories found"
                clearable
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="bulk-categories">Categories</Label>
            <Textarea
              id="bulk-categories"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={placeholder}
              rows={10}
              className="font-mono text-sm"
              autoFocus
            />
            <p className="text-xs text-gray-500">
              One category per line. Add a description after a <code>|</code> or a tab.
              Names that already exist are skipped.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Switch
              id="bulk_is_active"
              checked={active}
              onCheckedChange={(checked) => setActive(checked as boolean)}
            />
            <Label htmlFor="bulk_is_active">Active</Label>
          </div>
          {skipped.length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm">
              <div className="mb-1 font-medium text-amber-800">
                Skipped {skipped.length} {plural(skipped.length)}
              </div>
              <ul className="max-h-32 space-y-0.5 overflow-y-auto text-amber-700">
                {skipped.map((s, i) => (
                  <li key={`${s.name}-${i}`}>{s.name} — {s.reason}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <DialogFooter className="sm:items-center">
          <span className={cn('mr-auto text-sm', tooMany ? 'text-red-600' : 'text-gray-500')}>
            {rows.length} {plural(rows.length)}
            {tooMany && ` (max ${BULK_CREATE_LIMIT})`}
          </span>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={saving}>
            {skipped.length > 0 && rows.length === 0 ? 'Close' : 'Cancel'}
          </Button>
          <Button onClick={handleSubmit} disabled={saving || rows.length === 0 || tooMany}>
            {saving
              ? 'Adding…'
              : rows.length > 0
                ? `Add ${rows.length} ${rows.length === 1 ? 'Category' : 'Categories'}`
                : 'Add Categories'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
