'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CornerDownLeft, Search } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useAuth } from '@/hooks/useAuth'
import { usePageFeatures } from '@/hooks/usePageFeatures'
import { matchesSearch } from '@/lib/search'
import { cn } from '@/lib/utils'
import { filterNavForPageFeatures, filterNavForPermissions, filterNavForRole, navItems, type NavItem } from './nav-config'

interface PageEntry {
  name: string
  href: string
  group?: string
  icon: NavItem['icon']
}

function flatten(items: NavItem[]): PageEntry[] {
  const out: PageEntry[] = []
  for (const item of items) {
    if (item.children) {
      for (const child of item.children) {
        if (child.href) out.push({ name: child.name, href: child.href, group: item.name, icon: child.icon })
      }
    } else if (item.href) {
      out.push({ name: item.name, href: item.href, icon: item.icon })
    }
  }
  return out
}

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/**
 * Topbar quick search (Appearance → Topbar → Quick search): jump to any page
 * the user can open. ⌘K / Ctrl+K opens it from anywhere.
 */
export default function QuickSearch({ className }: { className?: string }) {
  const router = useRouter()
  const { user } = useAuth()
  const { isPageEnabled } = usePageFeatures()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [shortcut, setShortcut] = useState('Ctrl K')
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => setShortcut(isMac() ? '⌘K' : 'Ctrl K'), [])

  const pages = useMemo(
    () => flatten(filterNavForPermissions(filterNavForPageFeatures(filterNavForRole(navItems, user?.role), isPageEnabled), user)),
    [user, isPageEnabled]
  )

  const results = useMemo(
    () => pages.filter((p) => matchesSearch(p.name, query) || matchesSearch(p.group, query)).slice(0, 12),
    [pages, query]
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!open) {
      setQuery('')
      setActive(0)
    }
  }, [open])

  useEffect(() => setActive(0), [query])

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const go = (entry?: PageEntry) => {
    if (!entry) return
    setOpen(false)
    router.push(entry.href)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'flex h-8 items-center gap-2 rounded-full border border-border bg-surface-2 px-3 text-xs text-muted-foreground transition-colors hover:bg-card hover:text-heading',
          className
        )}
        aria-label="Search pages"
        title={`Search pages (${shortcut})`}
      >
        <Search className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden lg:inline">Search…</span>
        <kbd className="ml-2 hidden rounded border border-border bg-card px-1.5 py-px font-sans text-[10px] font-medium text-muted-foreground lg:inline">
          {shortcut}
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl gap-0 overflow-hidden p-0 sm:rounded-2xl">
          <DialogTitle className="sr-only">Search pages</DialogTitle>
          <div className="flex items-center gap-3 border-b border-border px-4">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActive((i) => Math.min(results.length - 1, i + 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActive((i) => Math.max(0, i - 1))
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  go(results[active])
                }
              }}
              placeholder="Jump to a page…"
              className="h-14 flex-1 bg-transparent pr-8 text-[15px] text-heading outline-none placeholder:text-muted-foreground"
              aria-label="Search pages"
            />
          </div>
          <ul ref={listRef} role="listbox" className="max-h-80 overflow-y-auto p-2">
            {results.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted-foreground">No pages match “{query}”.</li>}
            {results.map((entry, i) => {
              const Icon = entry.icon
              return (
                <li key={entry.href} role="option" aria-selected={i === active} data-index={i}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(entry)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors',
                      i === active ? 'bg-tint text-primary' : 'text-foreground'
                    )}
                  >
                    <Icon size={18} weight={i === active ? 'bold' : 'regular'} color="currentColor" className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate font-medium">{entry.name}</span>
                    {entry.group && <span className="truncate text-xs text-muted-foreground">{entry.group}</span>}
                    {i === active && <CornerDownLeft className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                </li>
              )
            })}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}
