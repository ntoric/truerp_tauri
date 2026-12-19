'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check, FileSearch, Plus, RotateCcw, Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import PremiumEmpty from '@/components/ui/premium-empty'
import { useAppearance } from '@/hooks/useAppearance'
import { useColorTheme } from '@/hooks/useColorTheme'
import { useThemeMode } from '@/hooks/useThemeMode'
import { notifySuccess } from '@/lib/notify'
import {
  DASHBOARD_PANELS,
  DEFAULT_APPEARANCE,
  DEFAULT_TYPE_SCALE,
  TYPE_SCALE_LIMITS,
  type AppearancePrefs,
  type BottombarDesign,
  type BottombarSize,
  type ButtonSize,
  type CardStyle,
  type ContentWidth,
  type CornerStyle,
  type Density,
  type EmptyAlign,
  type EmptyStyle,
  type SidebarDesign,
  type SidebarPosition,
  type SidebarStyle,
  type TabSize,
  type TabStyle,
  type TableStyle,
  type TextSize,
  type ToastPosition,
  type ToastStyle,
  type TopbarDesign,
  type TypeScale,
} from '@/lib/appearancePrefs'
import { COLOR_THEMES, DEFAULT_COLOR_THEME_ID, DEFAULT_CUSTOM_HEX, normalizeHex } from '@/lib/colorThemes'
import type { ThemeMode } from '@/lib/themeMode'
import { cn } from '@/lib/utils'
import { formatTaxMoney } from '@/lib/tax'

/* ------------------------------------------------------------------ */
/* Building blocks                                                     */
/* ------------------------------------------------------------------ */

function SectionCard({
  id,
  title,
  description,
  children,
}: {
  id: string
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section id={`appearance-${id}`} className="scroll-mt-24 rounded-3xl bg-card p-5 shadow-gr-sm dark:ring-1 dark:ring-white/[0.06] sm:p-7">
      <h2 className="text-xl font-bold tracking-[-0.02em] text-heading">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      <div className="mt-6 space-y-7">{children}</div>
    </section>
  )
}

function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <p className="text-[15px] font-medium text-heading">{label}</p>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-3">{children}</div>
    </div>
  )
}

function CheckDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground', className)}
    >
      <Check className="h-3.5 w-3.5" strokeWidth={3} />
    </span>
  )
}

/** Selectable tile: preview well on top, label (and check) underneath. */
function OptionCard({
  selected,
  label,
  onSelect,
  children,
}: {
  selected: boolean
  label: string
  onSelect: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'group flex w-full min-w-0 flex-col gap-3 rounded-2xl border p-3 text-left transition-[border-color,background-color,box-shadow] duration-150 sm:p-4',
        selected
          ? 'border-primary bg-[hsl(var(--theme-500)/0.05)] dark:bg-[hsl(var(--theme-500)/0.1)]'
          : 'border-border bg-card hover:border-[hsl(var(--theme-300))]'
      )}
    >
      <span className="flex h-20 items-center justify-center rounded-xl border border-border bg-surface-2 sm:h-24">
        {children}
      </span>
      <span className="flex min-h-6 items-center justify-between gap-2">
        <span className="truncate text-[15px] font-medium text-heading">{label}</span>
        {selected && <CheckDot />}
      </span>
    </button>
  )
}

function OptionGroup({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid gap-3 sm:gap-4', className)}>
      {children}
    </div>
  )
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  const id = `pref-${label.toLowerCase().replace(/\W+/g, '-')}`
  return (
    <div className="flex items-start gap-4">
      <Switch id={id} checked={checked} onCheckedChange={onChange} className="mt-0.5" />
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-[15px] font-medium text-heading">{label}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{description}</span>
      </label>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Mini previews drawn inside option tiles                             */
/* ------------------------------------------------------------------ */

function MiniWindow({ dark, split }: { dark?: boolean; split?: boolean }) {
  return (
    <span
      className={cn(
        'flex h-12 w-24 gap-1.5 overflow-hidden rounded-lg p-1.5 ring-1',
        split
          ? 'bg-[linear-gradient(135deg,#ffffff_50%,#161314_50%)] ring-black/10'
          : dark
            ? 'bg-[#161314] ring-black/60'
            : 'bg-white ring-black/[0.06]'
      )}
    >
      <span className="w-2.5 rounded-sm bg-brand-rail" />
      <span className="flex flex-1 flex-col gap-1">
        <span className={cn('h-1.5 w-2/3 rounded-full', dark ? 'bg-white/70' : 'bg-heading/80')} />
        <span className={cn('h-2.5 rounded', dark ? 'bg-white/10' : 'bg-surface-2 ring-1 ring-black/[0.04]')} />
        <span className={cn('h-2.5 rounded', dark ? 'bg-white/10' : 'bg-surface-2 ring-1 ring-black/[0.04]')} />
      </span>
    </span>
  )
}

function MiniLayout({
  side = 'left',
  railWidth = 'w-3',
}: {
  side?: SidebarPosition
  railWidth?: string
}) {
  const rail = <span className={cn('rounded-[3px] bg-brand-rail', railWidth)} />
  return (
    <span className="flex h-14 w-28 gap-1.5">
      {side === 'left' && rail}
      <span className="flex flex-1 flex-col gap-1">
        <span className="h-1.5 rounded-full bg-slate-300" />
        <span className="h-2.5 rounded-[3px] border border-border bg-card" />
        <span className="flex-1 rounded-[3px] border border-border bg-card" />
      </span>
      {side === 'right' && rail}
    </span>
  )
}

/** Wide frame so full vs boxed reads at a glance: boxed leaves visible gutters. */
function MiniWidth({ side = 'left', boxed }: { side?: SidebarPosition; boxed?: boolean }) {
  const rail = <span className="w-3 shrink-0 rounded-[3px] bg-brand-rail" />
  return (
    <span className="flex h-14 w-44 gap-1.5 rounded-md">
      {side === 'left' && rail}
      <span className={cn('flex flex-1 justify-center rounded-[4px]', boxed && 'bg-slate-200/70 px-2')}>
        <span className={cn('flex flex-col gap-1', boxed ? 'w-16' : 'w-full')}>
          <span className="h-1.5 rounded-full bg-slate-300" />
          <span className="h-2.5 rounded-[3px] border border-border bg-card" />
          <span className="flex-1 rounded-[3px] border border-border bg-card" />
        </span>
      </span>
      {side === 'right' && rail}
    </span>
  )
}

function MiniLines({ gap }: { gap: string }) {
  return (
    <span className={cn('flex w-24 flex-col', gap)}>
      <span className="h-1.5 rounded-full bg-slate-300" />
      <span className="h-1.5 rounded-full bg-slate-300" />
      <span className="h-1.5 rounded-full bg-slate-300" />
    </span>
  )
}

/** Small app frame: rail + topbar + content, used by sidebar / topbar tiles. */
function MiniFrame({
  rail,
  railFloating = true,
  bar,
}: {
  rail: string
  railFloating?: boolean
  bar?: string
}) {
  return (
    <span className={cn('flex h-16 w-32 overflow-hidden rounded-md bg-background ring-1 ring-black/[0.06]', railFloating && 'gap-1 p-1')}>
      <span className={cn('w-4 shrink-0', rail, railFloating ? 'rounded-[4px]' : 'rounded-none')} />
      <span className={cn('flex flex-1 flex-col gap-1', !railFloating && 'p-1')}>
        <span className={cn('h-2.5 shrink-0', bar ?? 'rounded-[3px] bg-card shadow-gr-xs')} />
        <span className="flex-1 rounded-[3px] bg-card shadow-gr-xs" />
      </span>
    </span>
  )
}

function MiniSidebarDesign({ design }: { design: SidebarDesign }) {
  if (design === 'floating-icons') {
    return (
      <span className="flex h-16 w-32 gap-1 overflow-hidden rounded-md bg-background p-1 ring-1 ring-black/[0.06]">
        <span className="flex w-4 shrink-0 flex-col items-center gap-1 pt-0.5">
          <span className="h-3 w-3 rounded-[3px] bg-button-gradient" />
          <span className="h-3 w-3 rounded-[3px] bg-card shadow-gr-xs ring-1 ring-border" />
          <span className="h-3 w-3 rounded-[3px] bg-card shadow-gr-xs ring-1 ring-border" />
        </span>
        <span className="flex flex-1 flex-col gap-1">
          <span className="h-2.5 rounded-[3px] bg-card shadow-gr-xs" />
          <span className="flex-1 rounded-[3px] bg-card shadow-gr-xs" />
        </span>
      </span>
    )
  }
  const rail: Record<Exclude<SidebarDesign, 'floating-icons'>, string> = {
    gradient: 'bg-brand-rail',
    'docked-gradient': 'bg-brand-rail',
    surface: 'bg-card ring-1 ring-border',
    docked: 'bg-card border-r border-border',
    ink: 'bg-[hsl(var(--theme-950))]',
  }
  return <MiniFrame rail={rail[design]} railFloating={!design.startsWith('docked')} />
}

function MiniTopbar({ design }: { design: TopbarDesign }) {
  const bar: Record<TopbarDesign, string> = {
    floating: 'rounded-[3px] bg-card shadow-gr-xs',
    minimal: 'border-b border-border bg-transparent',
    docked: 'bg-card border-b border-border -mx-1 -mt-1 h-3.5',
    glass: 'rounded-[3px] bg-card/50 ring-1 ring-white/70 backdrop-blur',
    gradient: 'rounded-[3px] bg-brand-gradient',
    ink: 'rounded-[3px] bg-[hsl(var(--theme-950))]',
  }
  return <MiniFrame rail="bg-brand-rail" bar={bar[design]} />
}

function MiniCardSurface({ style }: { style: CardStyle }) {
  const card: Record<CardStyle, string> = {
    shadow: 'bg-card shadow-gr-md',
    border: 'bg-card ring-1 ring-border',
    flat: 'bg-card',
    glass: 'bg-white/50 ring-1 ring-white/80 backdrop-blur-sm',
  }
  return (
    <span
      className={cn(
        'flex h-16 w-32 items-center justify-center rounded-md',
        style === 'glass' ? 'bg-[radial-gradient(circle_at_20%_20%,hsl(var(--theme-200)),hsl(var(--surface-2))_70%)]' : 'bg-background'
      )}
    >
      <span className={cn('flex h-10 w-20 flex-col gap-1 rounded-lg p-2', card[style])}>
        <span className="h-1.5 w-2/3 rounded-full bg-heading/70" />
        <span className="h-1.5 w-1/2 rounded-full bg-slate-300" />
      </span>
    </span>
  )
}

function MiniTable({ style }: { style: TableStyle }) {
  const head: Record<TableStyle, string> = {
    clean: 'bg-surface-2',
    tint: 'bg-[hsl(var(--theme-50))]',
    brand: 'bg-brand-gradient',
    airy: 'bg-card',
  }
  return (
    <span className="flex w-32 flex-col overflow-hidden rounded-md bg-card ring-1 ring-border">
      <span className={cn('flex h-3.5 items-center gap-2 px-1.5', head[style])}>
        <span className={cn('h-1 w-6 rounded-full', style === 'brand' ? 'bg-white/80' : style === 'tint' ? 'bg-[hsl(var(--theme-400))]' : 'bg-slate-400')} />
        <span className={cn('ml-auto h-1 w-4 rounded-full', style === 'brand' ? 'bg-white/80' : style === 'tint' ? 'bg-[hsl(var(--theme-400))]' : 'bg-slate-400')} />
      </span>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={cn('flex items-center gap-2 px-1.5', style === 'airy' ? 'h-4' : 'h-3 border-t border-border')}
        >
          <span className="h-1 w-8 rounded-full bg-slate-300" />
          <span className="ml-auto h-1 w-5 rounded-full bg-slate-300" />
        </span>
      ))}
    </span>
  )
}

function MiniTabs({ style }: { style: TabStyle }) {
  const item = (active: boolean) => {
    switch (style) {
      case 'underline':
        return cn('h-3 w-7 border-b-2', active ? 'border-primary' : 'border-transparent')
      case 'pills':
        return cn('h-3 w-7 rounded-full', active ? 'bg-[hsl(var(--theme-500)/0.18)]' : '')
      case 'filled':
        return cn('h-3 w-7 rounded-full', active ? 'bg-button-gradient' : '')
      case 'cards':
        return cn('h-3.5 w-7 rounded-t-[4px]', active ? 'border border-b-0 border-border bg-card' : '')
      case 'chips':
        return cn('h-3 w-7 rounded-[3px] border', active ? 'border-[hsl(var(--theme-300))] bg-[hsl(var(--theme-50))]' : 'border-border bg-card')
      default:
        return cn('h-3 w-7 rounded-full', active ? 'bg-card shadow-gr-xs' : '')
    }
  }
  const track =
    style === 'adaptive' || style === 'filled'
      ? 'rounded-full bg-surface-2 p-0.5 ring-1 ring-border'
      : style === 'underline' || style === 'cards'
        ? 'border-b border-border'
        : ''
  return (
    <span className={cn('flex w-28 items-end gap-1', track)}>
      <span className={item(true)} />
      <span className={item(false)} />
      <span className={item(false)} />
    </span>
  )
}

function MiniEmpty({ style }: { style: EmptyStyle }) {
  const box: Record<EmptyStyle, string> = {
    illustrated: 'bg-[radial-gradient(130%_120%_at_50%_0%,hsl(var(--theme-100))_0%,hsl(var(--card))_100%)] ring-1 ring-[hsl(var(--theme-200))]',
    dashed: 'border border-dashed border-slate-400',
    tint: 'bg-[hsl(var(--theme-500)/0.08)]',
    minimal: '',
  }
  return (
    <span className={cn('flex h-16 w-28 flex-col items-center justify-center gap-1 rounded-md', box[style])}>
      <span
        className={cn(
          'h-4 w-4 rounded-[4px]',
          style === 'minimal' ? 'border border-slate-300' : 'bg-card shadow-gr-xs ring-1 ring-[hsl(var(--theme-100))]'
        )}
      />
      <span className="h-1 w-12 rounded-full bg-heading/60" />
      <span className="h-1 w-8 rounded-full bg-slate-300" />
    </span>
  )
}

function MiniToast({ style }: { style: ToastStyle }) {
  const box: Record<ToastStyle, string> = {
    surface: 'bg-card ring-1 ring-border shadow-gr-md',
    ink: 'bg-[hsl(var(--theme-950))]',
    glass: 'bg-white/45 ring-1 ring-white/80 backdrop-blur-sm shadow-gr-sm',
    accent: 'bg-button-gradient',
  }
  const dark = style === 'ink' || style === 'accent'
  return (
    <span
      className={cn(
        'flex h-16 w-32 items-center justify-center rounded-md',
        style === 'glass' ? 'bg-[radial-gradient(circle_at_70%_30%,hsl(var(--theme-200)),hsl(var(--surface-2))_70%)]' : 'bg-background'
      )}
    >
      <span className={cn('relative flex h-8 w-24 items-center gap-1.5 overflow-hidden rounded-md px-2', box[style])}>
        {!dark && style !== 'glass' && <span className="absolute inset-y-0 left-0 w-0.5 bg-primary" />}
        <span className={cn('h-3 w-3 shrink-0 rounded-[3px]', dark ? 'bg-white/30' : 'bg-[hsl(var(--theme-500)/0.15)]')} />
        <span className="flex flex-1 flex-col gap-1">
          <span className={cn('h-1 w-10 rounded-full', dark ? 'bg-white/90' : 'bg-heading/70')} />
          <span className={cn('h-1 w-7 rounded-full', dark ? 'bg-white/50' : 'bg-slate-300')} />
        </span>
      </span>
    </span>
  )
}

function MiniBottombar({ design }: { design: BottombarDesign }) {
  const bar: Record<BottombarDesign, string> = {
    glass: 'mx-1 mb-1 rounded-[4px] bg-white/60 ring-1 ring-black/[0.06] backdrop-blur',
    surface: 'mx-1 mb-1 rounded-[4px] bg-card shadow-gr-sm ring-1 ring-border',
    docked: 'border-t border-border bg-card',
    gradient: 'mx-1 mb-1 rounded-[4px] bg-brand-gradient',
    ink: 'mx-1 mb-1 rounded-[4px] bg-[hsl(var(--theme-950))]',
  }
  const dark = design === 'gradient' || design === 'ink'
  return (
    <span className="flex h-16 w-32 flex-col overflow-hidden rounded-md bg-background ring-1 ring-black/[0.06]">
      <span className="m-1 flex-1 rounded-[3px] bg-card shadow-gr-xs" />
      <span className={cn('flex h-3.5 shrink-0 items-center gap-1 px-1.5', bar[design])}>
        <span className={cn('h-1.5 w-1.5 rounded-full', dark ? 'bg-white/80' : 'bg-slate-400')} />
        <span className={cn('h-1.5 w-1.5 rounded-full', dark ? 'bg-white/80' : 'bg-slate-400')} />
        <span className={cn('ml-auto h-1.5 w-3 rounded-full', dark ? 'bg-white' : 'bg-primary')} />
      </span>
    </span>
  )
}

/** Mini rail drawing for the mode tiles. */
function MiniMode({ mode, side }: { mode: SidebarStyle; side: SidebarPosition }) {
  const rail = (
    <span className={cn('relative shrink-0 rounded-[3px] bg-brand-rail', mode === 'expanded' ? 'w-9' : 'w-3')}>
      {mode === 'icons' && (
        <span className="absolute inset-y-0 left-0 w-9 rounded-[3px] bg-brand-rail opacity-35 [mask-image:linear-gradient(90deg,#000_40%,transparent)]" />
      )}
    </span>
  )
  return (
    <span className="flex h-14 w-28 gap-1.5">
      {side === 'left' && rail}
      <span className="flex flex-1 flex-col gap-1">
        <span className="h-1.5 rounded-full bg-slate-300" />
        <span className="h-2.5 rounded-[3px] border border-border bg-card" />
        <span className="flex-1 rounded-[3px] border border-border bg-card" />
      </span>
      {side === 'right' && rail}
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* Option tables                                                       */
/* ------------------------------------------------------------------ */

type Opt<T extends string> = { id: T; label: string }

const THEME_MODES: Opt<ThemeMode>[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'Match system' },
]

const SIDEBAR_DESIGN_OPTIONS: Opt<SidebarDesign>[] = [
  { id: 'gradient', label: 'Brand gradient' },
  { id: 'surface', label: 'Clean surface' },
  { id: 'docked', label: 'Docked edge' },
  { id: 'docked-gradient', label: 'Docked gradient' },
  { id: 'ink', label: 'Executive ink' },
  { id: 'floating-icons', label: 'Floating icons' },
]

const SIDEBAR_MODE_OPTIONS: (Opt<SidebarStyle> & { hint: string })[] = [
  { id: 'collapsed', label: 'Collapsed', hint: 'Icons only; groups open as menus' },
  { id: 'icons', label: 'Auto-expand', hint: 'Icons; full menu on hover' },
  { id: 'expanded', label: 'Fixed expanded', hint: 'Always shows labels' },
]

const SIDEBAR_POSITIONS: Opt<SidebarPosition>[] = [
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
]

const TOPBAR_OPTIONS: Opt<TopbarDesign>[] = [
  { id: 'floating', label: 'Floating card' },
  { id: 'minimal', label: 'Clean minimal' },
  { id: 'docked', label: 'Docked bar' },
  { id: 'glass', label: 'Frosted glass' },
  { id: 'gradient', label: 'Brand gradient' },
  { id: 'ink', label: 'Executive ink' },
]

const BOTTOMBAR_OPTIONS: Opt<BottombarDesign>[] = [
  { id: 'glass', label: 'Frosted glass' },
  { id: 'surface', label: 'Clean surface' },
  { id: 'docked', label: 'Docked bar' },
  { id: 'gradient', label: 'Brand gradient' },
  { id: 'ink', label: 'Executive ink' },
]

const BOTTOMBAR_SIZE_OPTIONS: Opt<BottombarSize>[] = [
  { id: 'compact', label: 'Compact' },
  { id: 'standard', label: 'Standard' },
  { id: 'comfortable', label: 'Comfortable' },
]

const CARD_OPTIONS: Opt<CardStyle>[] = [
  { id: 'shadow', label: 'Soft shadow' },
  { id: 'border', label: 'Crisp border' },
  { id: 'flat', label: 'Flat minimal' },
  { id: 'glass', label: 'Frosted glass' },
]

const CORNER_OPTIONS: (Opt<CornerStyle> & { box: string; dot: string })[] = [
  { id: 'sharp', label: 'Crisp', box: 'rounded-[2px]', dot: 'rounded-[2px]' },
  { id: 'default', label: 'Rounded', box: 'rounded-[10px]', dot: 'rounded-[6px]' },
  { id: 'round', label: 'Extra soft', box: 'rounded-full', dot: 'rounded-full' },
]

const TABLE_OPTIONS: Opt<TableStyle>[] = [
  { id: 'clean', label: 'Clean surface' },
  { id: 'tint', label: 'Accent tint' },
  { id: 'brand', label: 'Brand header' },
  { id: 'airy', label: 'Airy minimal' },
]

const TAB_OPTIONS: Opt<TabStyle>[] = [
  { id: 'adaptive', label: 'Adaptive default' },
  { id: 'underline', label: 'Brand underline' },
  { id: 'pills', label: 'Soft pills' },
  { id: 'filled', label: 'Brand filled' },
  { id: 'cards', label: 'Card tabs' },
  { id: 'chips', label: 'Tinted chips' },
]

const TAB_SIZE_OPTIONS: Opt<TabSize>[] = [
  { id: 'compact', label: 'Compact' },
  { id: 'standard', label: 'Standard' },
  { id: 'spacious', label: 'Spacious' },
]

const EMPTY_OPTIONS: Opt<EmptyStyle>[] = [
  { id: 'illustrated', label: 'Illustrated ring' },
  { id: 'dashed', label: 'Dashed frame' },
  { id: 'tint', label: 'Accent tint' },
  { id: 'minimal', label: 'Clean minimal' },
]

const EMPTY_ALIGN_OPTIONS: Opt<EmptyAlign>[] = [
  { id: 'center', label: 'Centred' },
  { id: 'left', label: 'Left-aligned' },
]

// Sample size in px so the tiles don't grow with the setting itself.
const TEXT_SIZE_OPTIONS: (Opt<TextSize> & { samplePx: number })[] = [
  { id: 'sm', label: 'Small', samplePx: 20 },
  { id: 'md', label: 'Default', samplePx: 24 },
  { id: 'lg', label: 'Large', samplePx: 28 },
  { id: 'xl', label: 'Extra large', samplePx: 32 },
]

const BUTTON_SIZE_OPTIONS: (Opt<ButtonSize> & { sample: string })[] = [
  { id: 'sm', label: 'Small', sample: 'h-7 px-3 text-[12px]' },
  { id: 'md', label: 'Medium', sample: 'h-9 px-4 text-[13px]' },
  { id: 'lg', label: 'Large', sample: 'h-11 px-5 text-[15px]' },
]

const TOAST_OPTIONS: Opt<ToastStyle>[] = [
  { id: 'surface', label: 'Clean surface' },
  { id: 'ink', label: 'Executive ink' },
  { id: 'glass', label: 'Frosted glass' },
  { id: 'accent', label: 'Brand accent' },
]

const TOAST_POSITION_OPTIONS: Opt<ToastPosition>[] = [
  { id: 'top-left', label: 'Top left' },
  { id: 'top-center', label: 'Top centre' },
  { id: 'top-right', label: 'Top right' },
  { id: 'bottom-left', label: 'Bottom left' },
  { id: 'bottom-center', label: 'Bottom centre' },
  { id: 'bottom-right', label: 'Bottom right' },
]

const DENSITY_OPTIONS: (Opt<Density> & { gap: string })[] = [
  { id: 'compact', label: 'Compact', gap: 'gap-1' },
  { id: 'comfortable', label: 'Comfortable', gap: 'gap-2' },
  { id: 'spacious', label: 'Spacious', gap: 'gap-3' },
]

const CONTENT_WIDTHS: Opt<ContentWidth>[] = [
  { id: 'full', label: 'Full width' },
  { id: 'boxed', label: 'Boxed' },
]

const SECTIONS = [
  { id: 'theme', label: 'Theme' },
  { id: 'sidebar', label: 'Sidebar' },
  { id: 'topbar', label: 'Topbar' },
  { id: 'bottombar', label: 'Bottom bar' },
  { id: 'colours', label: 'Colours' },
  { id: 'tables', label: 'Tables & cards' },
  { id: 'tabs', label: 'Tabs' },
  { id: 'empty', label: 'Empty states' },
  { id: 'type', label: 'Text & buttons' },
  { id: 'toasts', label: 'Notifications' },
  { id: 'display', label: 'Display' },
  { id: 'dashboard', label: 'Dashboard' },
] as const

/** Generic tile grid for a single-choice pref. */
function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  columns,
  render,
}: {
  label: string
  options: Opt<T>[]
  value: T
  onChange: (value: T) => void
  columns: string
  render: (id: T) => ReactNode
}) {
  return (
    <OptionGroup label={label} className={columns}>
      {options.map((option) => (
        <OptionCard key={option.id} label={option.label} selected={value === option.id} onSelect={() => onChange(option.id)}>
          {render(option.id)}
        </OptionCard>
      ))}
    </OptionGroup>
  )
}

/** Compact segmented control for small enumerations. */
function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Opt<T>[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-2xl border border-border bg-surface-2 p-1">
      {options.map((option) => {
        const selected = value === option.id
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.id)}
            className={cn(
              'rounded-xl px-4 py-2 text-sm font-medium transition-colors',
              selected ? 'bg-card text-primary shadow-gr-xs' : 'text-muted-foreground hover:text-heading'
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Live preview — real components, so every global rule shows here.    */
/* ------------------------------------------------------------------ */

function LivePreview({ accentHex }: { accentHex: string }) {
  const rows = [
    { id: 'INV-1042', party: 'Sharma Traders', total: formatTaxMoney(2490) },
    { id: 'INV-1041', party: 'Green Mart', total: formatTaxMoney(4980) },
    { id: 'INV-1040', party: 'Nova Foods', total: formatTaxMoney(7470) },
  ]
  return (
    <div className="space-y-3">
      <div className="gr-card rounded-3xl bg-card p-5 shadow-gr-sm dark:ring-1 dark:ring-white/[0.06]">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Live preview</p>

        <div className="mt-4 space-y-4">
          <div>
            <p className="text-2xl font-bold tracking-[-0.02em] text-heading">Heading</p>
            <p className="text-lg font-semibold text-heading">Subheading</p>
            <p className="mt-1 text-sm text-foreground">
              Body text reads like this. <span className="font-medium text-primary">Links use the accent.</span>
            </p>
            <p className="text-xs text-muted-foreground">Caption and label text</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" tabIndex={-1}>
              Primary
            </Button>
            <Button type="button" variant="outline" tabIndex={-1}>
              Secondary
            </Button>
          </div>

          <Tabs defaultValue="all">
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="paid">Paid</TabsTrigger>
              <TabsTrigger value="due">Due</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="overflow-hidden rounded-xl border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <span className="block font-medium text-heading">{row.id}</span>
                      <span className="text-xs text-muted-foreground">{row.party}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.total}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <PremiumEmpty
            compact
            icon={FileSearch}
            title="No matching records"
            hint="Try a different search or clear the filters."
            action={
              <Button type="button" size="sm" variant="outline" tabIndex={-1}>
                <Plus className="h-3.5 w-3.5" />
                Add record
              </Button>
            }
          />
        </div>
      </div>
      <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ backgroundColor: accentHex }} />
        Accent <span className="font-mono uppercase">{accentHex}</span>
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function AppearanceSettings({ showHeader = true }: { showHeader?: boolean }) {
  const { prefs, update, reset } = useAppearance()
  const { mode, setMode } = useThemeMode()
  const { themeId, customHex, setTheme } = useColorTheme()
  const [hexDraft, setHexDraft] = useState(customHex)
  const [resetNote, setResetNote] = useState(false)

  useEffect(() => setHexDraft(customHex), [customHex])

  useEffect(() => {
    if (!resetNote) return
    const t = setTimeout(() => setResetNote(false), 2500)
    return () => clearTimeout(t)
  }, [resetNote])

  const accentHex =
    themeId === 'custom' ? customHex : COLOR_THEMES.find((t) => t.id === themeId)?.swatch ?? COLOR_THEMES[0].swatch

  const applyHex = (value: string) => {
    const hex = normalizeHex(value)
    setHexDraft(hex)
    setTheme('custom', hex)
  }

  const resetAll = () => {
    reset()
    setMode('light')
    setTheme(DEFAULT_COLOR_THEME_ID, DEFAULT_CUSTOM_HEX)
    setResetNote(true)
  }

  const setType = (key: keyof TypeScale, value: number) => update({ typeScale: { ...prefs.typeScale, [key]: value } })
  const typeIsDefault = (Object.keys(DEFAULT_TYPE_SCALE) as (keyof TypeScale)[]).every(
    (k) => prefs.typeScale[k] === DEFAULT_TYPE_SCALE[k]
  )

  const panels = prefs.dashboard.panels
  const setDashboard = (patch: Partial<AppearancePrefs['dashboard']>) =>
    update({ dashboard: { ...prefs.dashboard, ...patch } })
  const movePanel = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= panels.length) return
    const next = [...panels]
    ;[next[index], next[target]] = [next[target], next[index]]
    setDashboard({ panels: next })
  }
  const togglePanel = (index: number, visible: boolean) =>
    setDashboard({ panels: panels.map((p, i) => (i === index ? { ...p, visible } : p)) })

  return (
    <div className="space-y-6">
      {showHeader && (
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-3xl font-bold tracking-[-0.025em] text-heading sm:text-[2.125rem] sm:leading-10">
              Appearance
            </h1>
            <p className="mt-1 text-[15px] text-muted-foreground">
              Customise every part of the workspace. Changes apply instantly and are saved for your account on this
              device.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {resetNote && (
              <span role="status" className="text-sm text-success">
                Defaults restored
              </span>
            )}
            <Button type="button" variant="outline" onClick={resetAll} className="rounded-xl">
              <RotateCcw className="h-4 w-4" />
              Reset everything
            </Button>
          </div>
        </div>
      )}

      <nav aria-label="Appearance sections" className="flex flex-wrap gap-2">
        {SECTIONS.map((section) => (
          <a
            key={section.id}
            href={`#appearance-${section.id}`}
            className="rounded-full border border-border bg-card px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:border-[hsl(var(--theme-300))] hover:text-primary"
          >
            {section.label}
          </a>
        ))}
      </nav>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {/* ---------------- Theme ---------------- */}
          <SectionCard id="theme" title="Theme" description="Light, dark, or follow your device. Applies across the workspace.">
            <Choice
              label="Theme"
              options={THEME_MODES}
              value={mode}
              onChange={setMode}
              columns="grid-cols-1 sm:grid-cols-3"
              render={(id) => <MiniWindow dark={id === 'dark'} split={id === 'system'} />}
            />
          </SectionCard>

          {/* ---------------- Sidebar ---------------- */}
          <SectionCard id="sidebar" title="Sidebar design" description="The look of the navigation rail and how it opens.">
            <Choice
              label="Sidebar design"
              options={SIDEBAR_DESIGN_OPTIONS}
              value={prefs.sidebarDesign}
              onChange={(sidebarDesign) => update({ sidebarDesign })}
              columns="grid-cols-2 lg:grid-cols-3"
              render={(id) => <MiniSidebarDesign design={id} />}
            />

            <Field label="Sidebar mode" hint="On wide screens. Phones always use the bottom menu; POS always keeps the menu open.">
              <OptionGroup label="Sidebar mode" className="grid-cols-1 sm:grid-cols-3">
                {SIDEBAR_MODE_OPTIONS.map((option) => (
                  <OptionCard
                    key={option.id}
                    label={option.label}
                    selected={prefs.sidebarStyle === option.id}
                    onSelect={() => update({ sidebarStyle: option.id })}
                  >
                    <span className="flex flex-col items-center gap-1.5">
                      <MiniMode mode={option.id} side={prefs.sidebarPosition} />
                      <span className="text-[11px] text-muted-foreground">{option.hint}</span>
                    </span>
                  </OptionCard>
                ))}
              </OptionGroup>
            </Field>

            <Field label="Sidebar position">
              <Choice
                label="Sidebar position"
                options={SIDEBAR_POSITIONS}
                value={prefs.sidebarPosition}
                onChange={(sidebarPosition) => update({ sidebarPosition })}
                columns="grid-cols-2"
                render={(id) => <MiniLayout side={id} />}
              />
            </Field>
          </SectionCard>

          {/* ---------------- Topbar ---------------- */}
          <SectionCard id="topbar" title="Topbar design" description="The bar across the top of every page.">
            <Choice
              label="Topbar design"
              options={TOPBAR_OPTIONS}
              value={prefs.topbarDesign}
              onChange={(topbarDesign) => update({ topbarDesign })}
              columns="grid-cols-2 lg:grid-cols-3"
              render={(id) => <MiniTopbar design={id} />}
            />
            <div className="grid gap-6 lg:grid-cols-2">
              <ToggleRow
                label="Sticky topbar"
                description="Keep the topbar pinned while you scroll."
                checked={prefs.topbarSticky}
                onChange={(topbarSticky) => update({ topbarSticky })}
              />
              <ToggleRow
                label="Quick search"
                description="Show page search in the topbar and enable the ⌘K / Ctrl K shortcut."
                checked={prefs.topbarSearch}
                onChange={(topbarSearch) => update({ topbarSearch })}
              />
              <ToggleRow
                label="Theme switch pill"
                description="Light / dark switch in the topbar."
                checked={prefs.topbarThemeToggle}
                onChange={(topbarThemeToggle) => update({ topbarThemeToggle })}
              />
            </div>
          </SectionCard>

          {/* ---------------- Bottom bar ---------------- */}
          <SectionCard
            id="bottombar"
            title="Bottom bar"
            description="The bar along the bottom with Back, Refresh, Settings and Shortcuts. On phones it also holds the main menu."
          >
            <Choice
              label="Bottom bar design"
              options={BOTTOMBAR_OPTIONS}
              value={prefs.bottombarDesign}
              onChange={(bottombarDesign) => update({ bottombarDesign })}
              columns="grid-cols-2 lg:grid-cols-3"
              render={(id) => <MiniBottombar design={id} />}
            />
            <Field label="Bar height">
              <Segmented
                label="Bar height"
                options={BOTTOMBAR_SIZE_OPTIONS}
                value={prefs.bottombarSize}
                onChange={(bottombarSize) => update({ bottombarSize })}
              />
            </Field>
            <div className="grid gap-6 lg:grid-cols-2">
              <ToggleRow
                label="Show on desktop"
                description="Turn off to reclaim the space on wide screens. Phones always keep the bar for navigation."
                checked={prefs.bottombarDesktop}
                onChange={(bottombarDesktop) => update({ bottombarDesktop })}
              />
              <ToggleRow
                label="Text labels"
                description="Show names beside the icons on wide screens."
                checked={prefs.bottombarLabels}
                onChange={(bottombarLabels) => update({ bottombarLabels })}
              />
              <ToggleRow
                label="Back & refresh buttons"
                description="On wide screens. Phones always show them."
                checked={prefs.bottombarNavButtons}
                onChange={(bottombarNavButtons) => update({ bottombarNavButtons })}
              />
              <ToggleRow
                label="Support button"
                description="Quick link to the support page."
                checked={prefs.bottombarSupport}
                onChange={(bottombarSupport) => update({ bottombarSupport })}
              />
              <ToggleRow
                label="Shortcuts button"
                description="Opens the keyboard shortcuts panel (also Alt)."
                checked={prefs.bottombarShortcuts}
                onChange={(bottombarShortcuts) => update({ bottombarShortcuts })}
              />
            </div>
          </SectionCard>

          {/* ---------------- Colours ---------------- */}
          <SectionCard
            id="colours"
            title="Colours"
            description="The accent used for buttons, highlights, the navigation rail and charts."
          >
            <Field label="Accent colour">
              <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-x-3 gap-y-4">
                {COLOR_THEMES.map((theme) => {
                  const selected = themeId === theme.id
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={theme.label}
                      title={`${theme.label} · ${theme.description}`}
                      onClick={() => setTheme(theme.id)}
                      className="group flex w-[4.5rem] flex-col items-center gap-1.5"
                    >
                      <span
                        className={cn(
                          'flex h-12 w-12 items-center justify-center rounded-full text-white transition-transform duration-150 group-hover:scale-105',
                          selected && 'ring-2 ring-offset-2 ring-offset-card'
                        )}
                        style={{
                          background:
                            theme.id === 'monochrome'
                              ? 'linear-gradient(135deg, #ffffff 50%, #111111 50%)'
                              : `linear-gradient(135deg, hsl(${theme.scale[500]}), hsl(${theme.scale[700]}))`,
                          ...(theme.id === 'monochrome' ? { boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.15)' } : {}),
                          ...(selected ? { ['--tw-ring-color' as string]: `hsl(${theme.scale[800]})` } : {}),
                        }}
                      >
                        {selected && (
                          <Check
                            className={cn('h-4 w-4', theme.id === 'monochrome' && 'text-white mix-blend-difference')}
                            strokeWidth={3}
                          />
                        )}
                      </span>
                      <span
                        className={cn(
                          'text-[13px]',
                          selected ? 'font-medium text-heading' : 'text-muted-foreground'
                        )}
                      >
                        {theme.label}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <label
                  className={cn(
                    'relative flex h-12 w-16 cursor-pointer items-center justify-center rounded-xl border bg-card p-1.5',
                    themeId === 'custom' ? 'border-primary' : 'border-input'
                  )}
                  title="Pick a custom accent"
                >
                  <span className="h-full w-full rounded-md" style={{ backgroundColor: customHex }} />
                  <input
                    type="color"
                    value={customHex}
                    onChange={(e) => applyHex(e.target.value)}
                    className="absolute inset-0 cursor-pointer opacity-0"
                    aria-label="Custom accent colour"
                  />
                </label>
                <label htmlFor="custom-accent-hex" className="text-[15px] font-medium text-heading">
                  Custom
                </label>
                <input
                  id="custom-accent-hex"
                  value={hexDraft.toUpperCase()}
                  maxLength={7}
                  spellCheck={false}
                  onChange={(e) => {
                    const value = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`
                    if (!/^#[0-9a-fA-F]{0,6}$/.test(value)) return
                    setHexDraft(value)
                    if (/^#[0-9a-fA-F]{6}$/.test(value)) setTheme('custom', value)
                  }}
                  onBlur={() => applyHex(hexDraft)}
                  className="h-11 w-32 rounded-xl border border-input bg-card px-3 font-mono text-sm uppercase text-heading outline-none transition-colors focus:border-primary"
                />
                {themeId === 'custom' && <CheckDot />}
              </div>
            </Field>
            <ToggleRow
              label="High-contrast borders"
              description="Stronger borders on cards, tables and inputs, and darker secondary text."
              checked={prefs.highContrast}
              onChange={(highContrast) => update({ highContrast })}
            />
          </SectionCard>

          {/* ---------------- Tables & cards ---------------- */}
          <SectionCard id="tables" title="Tables & cards" description="Surfaces, corners and how data tables look.">
            <Field label="Card surface">
              <Choice
                label="Card surface"
                options={CARD_OPTIONS}
                value={prefs.cardStyle}
                onChange={(cardStyle) => update({ cardStyle })}
                columns="grid-cols-2 lg:grid-cols-4"
                render={(id) => <MiniCardSurface style={id} />}
              />
            </Field>

            <Field label="Corner roundness">
              <Choice
                label="Corner roundness"
                options={CORNER_OPTIONS}
                value={prefs.corners}
                onChange={(corners) => update({ corners })}
                columns="grid-cols-1 sm:grid-cols-3"
                render={(id) => {
                  const option = CORNER_OPTIONS.find((o) => o.id === id)!
                  return (
                    <span className="flex items-end gap-2">
                      <span className={cn('h-10 w-[4.5rem] border-2 border-primary bg-tint', option.box)} />
                      <span className={cn('h-6 w-6 border-2 border-slate-300 bg-card', option.dot)} />
                    </span>
                  )
                }}
              />
            </Field>

            <Field label="Table design">
              <Choice
                label="Table design"
                options={TABLE_OPTIONS}
                value={prefs.tableStyle}
                onChange={(tableStyle) => update({ tableStyle })}
                columns="grid-cols-2 lg:grid-cols-4"
                render={(id) => <MiniTable style={id} />}
              />
            </Field>

            <div className="grid gap-6 lg:grid-cols-2">
              <ToggleRow
                label="Zebra rows"
                description="Alternate row shading for easier scanning."
                checked={prefs.stripedRows}
                onChange={(stripedRows) => update({ stripedRows })}
              />
              <ToggleRow
                label="Vertical gridlines"
                description="Lines between table columns."
                checked={prefs.tableGridlines}
                onChange={(tableGridlines) => update({ tableGridlines })}
              />
            </div>
          </SectionCard>

          {/* ---------------- Tabs ---------------- */}
          <SectionCard id="tabs" title="Tab selector" description="How tab bars look on every page.">
            <Choice
              label="Tab style"
              options={TAB_OPTIONS}
              value={prefs.tabStyle}
              onChange={(tabStyle) => update({ tabStyle })}
              columns="grid-cols-2 lg:grid-cols-3"
              render={(id) => <MiniTabs style={id} />}
            />
            <p className="-mt-3 text-sm text-muted-foreground">
              Adaptive keeps each page&apos;s own design (pill tabs or underline tabs). Any other choice applies one
              style everywhere.
            </p>
            <Field label="Tab padding">
              <Segmented
                label="Tab padding"
                options={TAB_SIZE_OPTIONS}
                value={prefs.tabSize}
                onChange={(tabSize) => update({ tabSize })}
              />
            </Field>
            <ToggleRow
              label="Full-width tabs"
              description="Stretch tabs to fill the width of their bar."
              checked={prefs.tabFullWidth}
              onChange={(tabFullWidth) => update({ tabFullWidth })}
            />
          </SectionCard>

          {/* ---------------- Empty states ---------------- */}
          <SectionCard id="empty" title="Empty states" description="What you see when a list has nothing to show.">
            <Choice
              label="Empty state style"
              options={EMPTY_OPTIONS}
              value={prefs.emptyStyle}
              onChange={(emptyStyle) => update({ emptyStyle })}
              columns="grid-cols-2 lg:grid-cols-4"
              render={(id) => <MiniEmpty style={id} />}
            />
            <Field label="Alignment">
              <Segmented
                label="Alignment"
                options={EMPTY_ALIGN_OPTIONS}
                value={prefs.emptyAlign}
                onChange={(emptyAlign) => update({ emptyAlign })}
              />
            </Field>
            <div className="grid gap-6 lg:grid-cols-2">
              <ToggleRow
                label="Decorative icon"
                description="Show the icon above the message."
                checked={prefs.emptyIcon}
                onChange={(emptyIcon) => update({ emptyIcon })}
              />
              <ToggleRow
                label="Action button"
                description="Show the suggested next step, such as “Add item”."
                checked={prefs.emptyAction}
                onChange={(emptyAction) => update({ emptyAction })}
              />
            </div>
          </SectionCard>

          {/* ---------------- Text, buttons & icons ---------------- */}
          <SectionCard id="type" title="Text, buttons & icons" description="Overall text size, fine type sizes and button size.">
            <Field label="Overall text size" hint="Scales everything, including the sizes below.">
              <Choice
                label="Text size"
                options={TEXT_SIZE_OPTIONS}
                value={prefs.textSize}
                onChange={(textSize) => update({ textSize })}
                columns="grid-cols-2 lg:grid-cols-4"
                render={(id) => (
                  <span
                    className="font-bold leading-none text-heading"
                    style={{ fontSize: TEXT_SIZE_OPTIONS.find((o) => o.id === id)!.samplePx }}
                  >
                    Aa
                  </span>
                )}
              />
            </Field>

            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[15px] font-medium text-heading">Type & icon sizes</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={typeIsDefault}
                  onClick={() => update({ typeScale: DEFAULT_TYPE_SCALE })}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset sizes
                </Button>
              </div>
              {(Object.keys(TYPE_SCALE_LIMITS) as (keyof TypeScale)[]).map((key) => {
                const limit = TYPE_SCALE_LIMITS[key]
                const value = prefs.typeScale[key]
                return (
                  <div key={key} className="grid items-center gap-x-6 gap-y-2 sm:grid-cols-[12rem_minmax(0,1fr)_3.5rem]">
                    <div>
                      <p className="text-sm font-medium text-heading">{limit.label}</p>
                      <p className="text-xs text-muted-foreground">{limit.hint}</p>
                    </div>
                    <Slider
                      min={limit.min}
                      max={limit.max}
                      step={1}
                      value={[value]}
                      onValueChange={([v]) => setType(key, v)}
                      aria-label={`${limit.label} size`}
                    />
                    <span className="text-right font-mono text-sm tabular-nums text-heading">{value}px</span>
                  </div>
                )
              })}
            </div>

            <Field label="Button size" hint="Standard buttons across the app.">
              <OptionGroup label="Button size" className="grid-cols-1 sm:grid-cols-3">
                {BUTTON_SIZE_OPTIONS.map((option) => (
                  <OptionCard
                    key={option.id}
                    label={option.label}
                    selected={prefs.buttonSize === option.id}
                    onSelect={() => update({ buttonSize: option.id })}
                  >
                    <span
                      className={cn(
                        'inline-flex items-center rounded-lg bg-button-gradient font-medium text-primary-foreground',
                        option.sample
                      )}
                    >
                      Save
                    </span>
                  </OptionCard>
                ))}
              </OptionGroup>
            </Field>
          </SectionCard>

          {/* ---------------- Toasts ---------------- */}
          <SectionCard id="toasts" title="Toast notifications" description="Pop-up messages after you save, delete or hit an error.">
            <Choice
              label="Toast style"
              options={TOAST_OPTIONS}
              value={prefs.toastStyle}
              onChange={(toastStyle) => update({ toastStyle })}
              columns="grid-cols-2 lg:grid-cols-4"
              render={(id) => <MiniToast style={id} />}
            />

            <Field label="Screen position">
              <div role="radiogroup" aria-label="Screen position" className="grid max-w-md grid-cols-3 gap-2">
                {TOAST_POSITION_OPTIONS.map((option) => {
                  const selected = prefs.toastPosition === option.id
                  const [v, h] = option.id.split('-')
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={option.label}
                      title={option.label}
                      onClick={() => update({ toastPosition: option.id })}
                      className={cn(
                        'flex h-14 rounded-xl border p-1.5 transition-colors',
                        v === 'top' ? 'items-start' : 'items-end',
                        h === 'left' ? 'justify-start' : h === 'center' ? 'justify-center' : 'justify-end',
                        selected
                          ? 'border-primary bg-[hsl(var(--theme-500)/0.05)]'
                          : 'border-border bg-surface-2 hover:border-[hsl(var(--theme-300))]'
                      )}
                    >
                      <span className={cn('h-2.5 w-8 rounded-[3px]', selected ? 'bg-primary' : 'bg-slate-300')} />
                    </button>
                  )
                })}
              </div>
            </Field>

            <Field label="Auto-dismiss after">
              <div className="flex max-w-md items-center gap-4">
                <Slider
                  min={2000}
                  max={8000}
                  step={500}
                  value={[prefs.toastDuration]}
                  onValueChange={([toastDuration]) => update({ toastDuration })}
                  aria-label="Auto-dismiss duration"
                />
                <span className="w-12 shrink-0 text-right font-mono text-sm tabular-nums text-heading">
                  {(prefs.toastDuration / 1000).toFixed(1)}s
                </span>
              </div>
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <ToggleRow
                label="Countdown bar"
                description="A thin bar that shrinks until the toast closes."
                checked={prefs.toastProgress}
                onChange={(toastProgress) => update({ toastProgress })}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => notifySuccess('This is how notifications will look.', 'Test notification')}
              >
                <Bell className="h-4 w-4" />
                Test toast
              </Button>
            </div>
          </SectionCard>

          {/* ---------------- Display ---------------- */}
          <SectionCard id="display" title="Display" description="Spacing, page width and motion.">
            <Field label="Density" hint="Spacing around cards, tables and lists.">
              <Choice
                label="Density"
                options={DENSITY_OPTIONS}
                value={prefs.density}
                onChange={(density) => update({ density })}
                columns="grid-cols-1 sm:grid-cols-3"
                render={(id) => <MiniLines gap={DENSITY_OPTIONS.find((o) => o.id === id)!.gap} />}
              />
            </Field>

            <Field label="Content width" hint="Boxed caps pages at 1200px and centres them on wide screens.">
              <Choice
                label="Content width"
                options={CONTENT_WIDTHS}
                value={prefs.contentWidth}
                onChange={(contentWidth) => update({ contentWidth })}
                columns="grid-cols-2"
                render={(id) => <MiniWidth side={prefs.sidebarPosition} boxed={id === 'boxed'} />}
              />
            </Field>

            <div className="grid gap-6 pt-1 lg:grid-cols-2">
              <ToggleRow
                label="Reduce motion"
                description="Turn off animations and transitions."
                checked={prefs.reduceMotion}
                onChange={(reduceMotion) => update({ reduceMotion })}
              />
              <ToggleRow
                label="Expand page stats"
                description="Stat cards at the top of list pages (Invoices, Inventory, Parties…) start open instead of behind the Stats button."
                checked={prefs.expandStats}
                onChange={(expandStats) => update({ expandStats })}
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  update({
                    density: DEFAULT_APPEARANCE.density,
                    contentWidth: DEFAULT_APPEARANCE.contentWidth,
                    reduceMotion: DEFAULT_APPEARANCE.reduceMotion,
                    expandStats: DEFAULT_APPEARANCE.expandStats,
                  })
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset display
              </Button>
            </div>
          </SectionCard>

          {/* ---------------- Dashboard arrangement ---------------- */}
          <SectionCard id="dashboard" title="Dashboard arrangement" description="Reorder or hide the panels on your dashboard.">
            <ToggleRow
              label="Quick actions"
              description="Shortcut buttons under the greeting."
              checked={prefs.dashboard.quickActions}
              onChange={(quickActions) => setDashboard({ quickActions })}
            />

            <ol className="space-y-3">
              {panels.map((panel, index) => {
                const meta = DASHBOARD_PANELS[panel.id]
                return (
                  <li
                    key={panel.id}
                    className={cn(
                      'flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-3 transition-opacity sm:gap-4 sm:px-5 sm:py-4',
                      !panel.visible && 'opacity-60'
                    )}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-tint text-sm font-bold text-primary">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium text-heading">{meta.label}</p>
                      <p className="truncate text-sm text-muted-foreground">{meta.description}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                      <button
                        type="button"
                        onClick={() => movePanel(index, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${meta.label} up`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-primary disabled:pointer-events-none disabled:opacity-30"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => movePanel(index, 1)}
                        disabled={index === panels.length - 1}
                        aria-label={`Move ${meta.label} down`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-primary disabled:pointer-events-none disabled:opacity-30"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <Switch
                        checked={panel.visible}
                        onCheckedChange={(visible) => togglePanel(index, visible)}
                        aria-label={`Show ${meta.label}`}
                        className="ml-1 sm:ml-2"
                      />
                    </div>
                  </li>
                )
              })}
            </ol>
          </SectionCard>
        </div>

        <aside className="xl:sticky xl:top-[calc(var(--app-header-h)+4.5rem)]">
          <LivePreview accentHex={accentHex} />
        </aside>
      </div>
    </div>
  )
}
