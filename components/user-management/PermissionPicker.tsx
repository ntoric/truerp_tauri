'use client'

import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { PERMISSION_NOTES } from '@/lib/permissions'
import { cn } from '@/lib/utils'

export interface PermissionOption {
  id: string
  name: string
  label?: string
  module?: string
  description: string
  sort_order?: number
}

interface Props {
  permissions: PermissionOption[]
  selected: string[]
  onChange: (ids: string[]) => void
}

/** Grouped, searchable permission checklist for the role editor. */
export default function PermissionPicker({ permissions, selected, onChange }: Props) {
  const [query, setQuery] = useState('')
  const selectedSet = useMemo(() => new Set(selected), [selected])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const sorted = [...permissions].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    const map = new Map<string, PermissionOption[]>()
    for (const p of sorted) {
      const label = p.label || p.name
      const module = p.module || 'Other'
      if (
        q &&
        !label.toLowerCase().includes(q) &&
        !module.toLowerCase().includes(q) &&
        !p.description.toLowerCase().includes(q)
      ) {
        continue
      }
      if (!map.has(module)) map.set(module, [])
      map.get(module)!.push(p)
    }
    return Array.from(map.entries())
  }, [permissions, query])

  const setMany = (ids: string[], on: boolean) => {
    const next = new Set(selectedSet)
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
    onChange(Array.from(next))
  }

  const toggle = (id: string) => setMany([id], !selectedSet.has(id))

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search permissions, e.g. invoice, stock, salary"
            className="pl-8"
          />
        </div>
        <span className="text-sm text-muted-foreground">
          {selected.length} of {permissions.length} allowed
        </span>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(permissions.map((p) => p.id))}>
          Allow all
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([])}>
          Clear all
        </Button>
      </div>

      <div className="relative max-h-[28rem] space-y-3 overflow-y-auto pr-1">
        {groups.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">No permissions match your search.</p>
        )}
        {groups.map(([module, perms]) => {
          const ids = perms.map((p) => p.id)
          const count = ids.filter((id) => selectedSet.has(id)).length
          const all = count === ids.length
          return (
            <div key={module} className="rounded-lg border">
              <label className="flex cursor-pointer items-center gap-2 border-b bg-muted/40 px-3 py-2">
                <Checkbox checked={all} onCheckedChange={() => setMany(ids, !all)} />
                <span className="flex-1 text-sm font-semibold">{module}</span>
                <span className={cn('text-xs', count ? 'text-foreground' : 'text-muted-foreground')}>
                  {count}/{ids.length}
                </span>
              </label>
              <div className="grid grid-cols-1 gap-x-4 gap-y-2 p-3 sm:grid-cols-2">
                {perms.map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-start gap-2 text-sm">
                    <Checkbox
                      className="mt-0.5"
                      checked={selectedSet.has(p.id)}
                      onCheckedChange={() => toggle(p.id)}
                    />
                    <span>
                      <span className="font-medium">{p.label || p.name}</span>
                      {PERMISSION_NOTES[p.name] && (
                        <span className="ml-1.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900">
                          {PERMISSION_NOTES[p.name]}
                        </span>
                      )}
                      <span className="block text-xs text-muted-foreground">{p.description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
