'use client'

import { userRolesLabel } from '@/lib/roles'
import Link from 'next/link'
import BrandLogo from '@/components/BrandLogo'
import { useAuth } from '@/hooks/useAuth'
import { usePageFeatures } from '@/hooks/usePageFeatures'
import { useStore } from '@/hooks/useStore'
import { useThemeMode } from '@/hooks/useThemeMode'
import { useAppearance } from '@/hooks/useAppearance'
import type { TopbarDesign } from '@/lib/appearancePrefs'
import { cn } from '@/lib/utils'
import QuickSearch from './QuickSearch'
import { LogOut, MessageCircle, Moon, Palette, Settings, ShoppingCart, Store, Sun, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import NotificationBell from './NotificationBell'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

/** Outer strip (owns --app-header-h) and inner bar per Appearance → Topbar design. */
const TOPBAR_SKINS: Record<TopbarDesign, { outer: string; inner: string }> = {
  floating: {
    outer: 'bg-background/85 px-2 pt-2 backdrop-blur-md',
    inner: 'rounded-2xl bg-card shadow-gr-sm dark:ring-1 dark:ring-white/[0.06]',
  },
  minimal: {
    outer: 'bg-background/85 px-2 backdrop-blur-md',
    inner: 'rounded-none border-b border-border bg-transparent',
  },
  docked: {
    outer: 'border-b border-border bg-card',
    inner: 'rounded-none bg-transparent sm:px-5',
  },
  glass: {
    outer: 'px-2 pt-2',
    inner:
      'rounded-2xl bg-card/55 shadow-gr-sm ring-1 ring-white/50 backdrop-blur-xl backdrop-saturate-150 dark:ring-white/10',
  },
  gradient: {
    outer: 'bg-background/85 px-2 pt-2 backdrop-blur-md',
    inner: 'topbar-on-dark rounded-2xl bg-brand-gradient text-white shadow-gr-md',
  },
  ink: {
    outer: 'bg-background/85 px-2 pt-2 backdrop-blur-md',
    inner: 'topbar-on-dark rounded-2xl bg-[hsl(var(--theme-950))] text-white shadow-gr-md dark:bg-[#0d0b0c] dark:ring-1 dark:ring-white/[0.06]',
  },
}

export default function Header() {
  const { user, logout } = useAuth()
  const { isPageEnabled } = usePageFeatures()
  const { stores, activeStore, canSwitchStores, setActiveStore, loading } = useStore()
  const { resolvedMode, setMode } = useThemeMode()
  const { prefs } = useAppearance()
  const skin = TOPBAR_SKINS[prefs.topbarDesign] ?? TOPBAR_SKINS.floating

  const switchableStores = stores.filter((s) => s.is_active)
  const initials =
    (user?.name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || null

  return (
    // Outer strip keeps --app-header-h for sticky offsets; the inner bar's look follows the topbar design.
    <header
      className={cn(
        'z-30 h-[var(--app-header-h)]',
        prefs.topbarSticky ? 'sticky top-0' : 'relative',
        skin.outer
      )}
    >
      <div className={cn('flex h-full items-center justify-between px-2.5 sm:px-3', skin.inner)}>
      <div className="flex min-w-0 items-center gap-2">
        <Link href="/dashboard" className="shrink-0 md:hidden" aria-label="TruERP dashboard"><BrandLogo showWordmark={false} iconClassName="h-7 w-7" /></Link>
        {canSwitchStores && switchableStores.length > 0 ? (
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tint text-primary dark:bg-[hsl(var(--theme-500)/0.15)]">
              <Store className="h-4 w-4" />
            </span>
            <Select
              value={activeStore?.id || undefined}
              onValueChange={setActiveStore}
              disabled={loading || switchableStores.length === 0}
            >
              <SelectTrigger className="h-8 w-[180px] rounded-full border-border bg-surface-2 px-3.5 text-xs font-medium transition-colors hover:bg-card sm:w-[210px] sm:text-sm">
                <SelectValue placeholder="Select store" />
              </SelectTrigger>
              <SelectContent>
                {switchableStores.map((store) => (
                  <SelectItem key={store.id} value={store.id}>
                    {store.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : activeStore ? (
          <div className="flex min-w-0 items-center gap-2 text-sm text-slate-600">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tint text-primary dark:bg-[hsl(var(--theme-500)/0.15)]">
              <Store className="h-4 w-4" />
            </span>
            <span className="truncate font-semibold tracking-tight text-slate-800">{activeStore.name}</span>
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-1.5 sm:gap-2">
        {prefs.topbarSearch && <QuickSearch />}
        <Button
          asChild
          size="sm"
          className="gr-topbar-cta h-8 gap-1.5 rounded-full px-4 font-medium"
        >
          <Link href="/pos" title="Open POS">
            <ShoppingCart className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">POS</span>
          </Link>
        </Button>
        <NotificationBell />
        {prefs.topbarThemeToggle && (
          <div
            role="radiogroup"
            aria-label="Colour mode"
            className="flex h-8 items-center gap-0.5 rounded-full border border-border bg-surface-2 p-0.5"
          >
            {(['light', 'dark'] as const).map((m) => {
              const ModeIcon = m === 'dark' ? Moon : Sun
              const selected = resolvedMode === m
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setMode(m)}
                  aria-label={m === 'dark' ? 'Dark mode' : 'Light mode'}
                  title={m === 'dark' ? 'Dark mode' : 'Light mode'}
                  className={cn(
                    'flex h-6 w-7 items-center justify-center rounded-full transition-colors',
                    selected ? 'bg-card text-primary shadow-gr-xs' : 'text-muted-foreground hover:text-heading'
                  )}
                >
                  <ModeIcon className="h-3.5 w-3.5" />
                </button>
              )
            })}
          </div>
        )}
        <span aria-hidden="true" className="mx-0.5 hidden h-6 w-px bg-slate-200 sm:block" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-2 rounded-full p-0.5 outline-none transition-colors hover:bg-accent md:pr-3"
              aria-label="Account menu"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-button-gradient text-xs font-bold text-primary-foreground">
                {initials ?? <User className="h-4 w-4" />}
              </div>
              <div className="hidden text-left md:block">
                <p className="text-xs font-semibold leading-tight text-slate-900">{user?.name || 'User'}</p>
                <p className="text-[11px] capitalize leading-tight text-slate-500">{user ? userRolesLabel(user) : 'Owner'}</p>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col gap-0.5">
                <p className="text-sm font-medium leading-tight text-gray-900">{user?.name || 'User'}</p>
                {user?.email && (
                  <p className="text-[11px] leading-tight text-gray-500">{user.email}</p>
                )}
                <p className="text-[11px] leading-tight text-gray-500">{user ? userRolesLabel(user) : 'Owner'}</p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/settings" className="flex items-center gap-2">
                <Settings className="h-4 w-4" />
                <span>Settings</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings/appearance" className="flex items-center gap-2">
                <Palette className="h-4 w-4" />
                <span>Appearance</span>
              </Link>
            </DropdownMenuItem>
            {isPageEnabled('/settings/chat-access') && (
              <DropdownMenuItem asChild>
                <Link href="/settings/chat-access" className="flex items-center gap-2">
                  <MessageCircle className="h-4 w-4" />
                  <span>Chat access</span>
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => logout()}
              className="flex items-center gap-2 text-red-600 focus:text-red-700"
            >
              <LogOut className="h-4 w-4" />
              <span>Logout</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      </div>
    </header>
  )
}
