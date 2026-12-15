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
  /** Why a permission can't be changed here, or nothing when it can. */
  lockReason?: (p: PermissionOption) => string | undefined
  /** A short tag shown next to a permission, if any. */
  tag?: (p: PermissionOption) => string | undefined
  /** Words for the count and buttons; defaults suit the role editor. */
  wording?: { selected: string; all: string; none: string }
}

const ROLE_WORDING = { selected: 'allowed', all: 'Allow all', none: 'Clear all' }

/** Grouped, searchable permission checklist for the role editor. */
export default function PermissionPicker({
  permissions,
  selected,
  onChange,
  lockReason,
  tag,
  wording = ROLE_WORDING,
}: Props) {
  const [query, setQuery] = useState('')
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const locked = (p: PermissionOption) => lockReason?.(p)
  const changeable = (ps: PermissionOption[]) => ps.filter((p) => !locked(p)).map((p) => p.id)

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
          {selected.length} of {permissions.length} {wording.selected}
        </span>
        <Button type="button" variant="outline" size="sm" onClick={() => setMany(changeable(permissions), true)}>
          {wording.all}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setMany(changeable(permissions), false)}>
          {wording.none}
        </Button>
      </div>

      <div className="relative max-h-[28rem] space-y-3 overflow-y-auto pr-1">
        {groups.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">No permissions match your search.</p>
        )}
        {groups.map(([module, perms]) => {
          const ids = perms.map((p) => p.id)
          const open = changeable(perms)
          const count = ids.filter((id) => selectedSet.has(id)).length
          const all = count === ids.length
          return (
            <div key={module} className="rounded-lg border">
              <label className="flex cursor-pointer items-center gap-2 border-b bg-muted/40 px-3 py-2">
                <Checkbox
                  checked={all}
                  disabled={open.length === 0}
                  onCheckedChange={() => setMany(open, !open.every((id) => selectedSet.has(id)))}
                />
                <span className="flex-1 text-sm font-semibold">{module}</span>
                <span className={cn('text-xs', count ? 'text-foreground' : 'text-muted-foreground')}>
                  {count}/{ids.length}
                </span>
              </label>
              <div className="grid grid-cols-1 gap-x-4 gap-y-2 p-3 sm:grid-cols-2">
                {perms.map((p) => {
                  const reason = locked(p)
                  const label = tag?.(p)
                  return (
                    <label
                      key={p.id}
                      title={reason}
                      className={cn('flex items-start gap-2 text-sm', reason ? 'cursor-not-allowed opacity-70' : 'cursor-pointer')}
                    >
                      <Checkbox
                        className="mt-0.5"
                        checked={selectedSet.has(p.id)}
                        disabled={!!reason}
                        onCheckedChange={() => toggle(p.id)}
                      />
                      <span>
                        <span className="font-medium">{p.label || p.name}</span>
                        {label && (
                          <span className="ml-1.5 inline-block rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-800 dark:bg-white/15 dark:text-slate-100">
                            {label}
                          </span>
                        )}
                        {PERMISSION_NOTES[p.name] && (
                          <span className="ml-1.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900">
                            {PERMISSION_NOTES[p.name]}
                          </span>
                        )}
                        <span className="block text-xs text-muted-foreground">{p.description}</span>
                        {reason && <span className="block text-xs text-amber-700 dark:text-amber-400">{reason}</span>}
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
