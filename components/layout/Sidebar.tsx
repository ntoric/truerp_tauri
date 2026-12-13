'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState, useEffect, useMemo, useCallback } from 'react'
import { CaretRight } from '@phosphor-icons/react'
import BrandLogo from '@/components/BrandLogo'
import { useAuth } from '@/hooks/useAuth'
import { usePageFeatures } from '@/hooks/usePageFeatures'
import { useAppearance } from '@/hooks/useAppearance'
import type { SidebarDesign } from '@/lib/appearancePrefs'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import {
  filterNavForPageFeatures,
  filterNavForPermissions,
  filterNavForRole,
  isNavChildActive,
  navGroupHasActiveChild,
  navItems,
} from './nav-config'

const ROW_BASE =
  'group relative flex h-11 items-center rounded-xl text-[14px] font-medium transition-all duration-200 ease-out outline-none focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0'

const iconClass = (active: boolean) =>
  cn('app-nav-icon shrink-0 transition-transform duration-200 ease-out', !active && 'group-hover:scale-110')

/** Visual skin per Appearance → Sidebar design. */
interface SidebarSkin {
  /** Inset card with rounded corners vs flush to the screen edge. */
  floating: boolean
  shell: string
  /** Extra shell classes while the hover overlay is open (collapsed rail only). */
  shellOverlay?: string
  rowActive: string
  rowIdle: string
  childActive: string
  childIdle: string
  childIconActive: string
  childIconIdle: string
  divider: string
  childRule: string
  /** White logo for dark fills. */
  reversed: boolean
  watermark: boolean
}

const BRAND_ROWS = {
  rowActive: 'bg-white text-[hsl(var(--grad-mid))] shadow-[0_10px_22px_rgba(62,0,12,0.25)]',
  rowIdle: 'text-white/80 hover:bg-white/[0.14] hover:text-white',
  childActive: 'bg-white/20 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18)]',
  childIdle: 'text-white/75 hover:bg-white/[0.12] hover:text-white',
  childIconActive: 'text-white',
  childIconIdle: 'text-white/65 group-hover/child:text-white',
  divider: 'bg-white/15',
  childRule: 'border-white/20',
  reversed: true,
}

const SURFACE_ROWS = {
  rowActive: 'bg-tint text-primary dark:bg-[hsl(var(--theme-500)/0.15)]',
  rowIdle: 'text-muted-foreground hover:bg-accent hover:text-primary',
  childActive: 'bg-tint font-semibold text-primary dark:bg-[hsl(var(--theme-500)/0.15)]',
  childIdle: 'text-muted-foreground hover:bg-accent hover:text-primary',
  childIconActive: 'text-primary',
  childIconIdle: 'text-muted-foreground group-hover/child:text-primary',
  divider: 'bg-border',
  childRule: 'border-border',
  reversed: false,
}

const SIDEBAR_SKINS: Record<SidebarDesign, SidebarSkin> = {
  gradient: { floating: true, shell: 'bg-brand-rail text-white shadow-gr-md', watermark: true, ...BRAND_ROWS },
  'docked-gradient': { floating: false, shell: 'bg-brand-rail text-white', watermark: true, ...BRAND_ROWS },
  surface: {
    floating: true,
    shell: 'bg-card text-foreground shadow-gr-md ring-1 ring-border',
    watermark: false,
    ...SURFACE_ROWS,
  },
  docked: { floating: false, shell: 'bg-card text-foreground', watermark: false, ...SURFACE_ROWS },
  ink: {
    floating: true,
    shell: 'bg-[hsl(var(--theme-950))] text-white shadow-gr-md dark:bg-[#0d0b0c] dark:ring-1 dark:ring-white/[0.06]',
    watermark: false,
    ...BRAND_ROWS,
    rowActive: 'bg-button-gradient text-primary-foreground shadow-gr-accent',
    rowIdle: 'text-white/70 hover:bg-white/[0.08] hover:text-white',
    childActive: 'bg-white/[0.12] text-white',
    childIdle: 'text-white/65 hover:bg-white/[0.08] hover:text-white',
    divider: 'bg-white/10',
    childRule: 'border-white/15',
  },
  'floating-icons': {
    floating: true,
    shell: 'bg-transparent text-foreground',
    shellOverlay: 'bg-card/95 shadow-gr-lg ring-1 ring-border backdrop-blur-xl',
    watermark: false,
    ...SURFACE_ROWS,
    rowActive: 'bg-button-gradient text-primary-foreground shadow-gr-accent',
    rowIdle: 'bg-card text-muted-foreground shadow-gr-sm ring-1 ring-border hover:text-primary',
  },
}

/** Content offset beside the sidebar, matching its width and inset. */
export function sidebarContentOffset(design: SidebarDesign, open: boolean, onRight: boolean): string {
  const floating = SIDEBAR_SKINS[design].floating
  if (onRight) return open ? (floating ? 'md:mr-64' : 'md:mr-[15.5rem]') : floating ? 'md:mr-[4.5rem]' : 'md:mr-16'
  return open ? (floating ? 'md:ml-64' : 'md:ml-[15.5rem]') : floating ? 'md:ml-[4.5rem]' : 'md:ml-16'
}

/** Width the sidebar takes from the viewport edge (matches sidebarContentOffset). */
export function sidebarEdgeWidth(design: SidebarDesign, open: boolean): string {
  const floating = SIDEBAR_SKINS[design].floating
  return open ? (floating ? '16rem' : '15.5rem') : floating ? '4.5rem' : '4rem'
}

export default function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const { user } = useAuth()
  const { isPageEnabled } = usePageFeatures()
  const { prefs } = useAppearance()
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set())
  const [hovered, setHovered] = useState(false)
  const visibleNavItems = useMemo(
    () =>
      filterNavForPermissions(
        filterNavForPageFeatures(filterNavForRole(navItems, user?.role), isPageEnabled),
        user
      ).filter(
        // Settings / Logout live in the bottom menubar.
        (item) => item.href !== '/settings'
      ),
    [user, isPageEnabled]
  )

  // POS and "Fixed expanded" keep the menu open; "Auto-expand" collapses to
  // the rail and overlays the full menu on hover; "Collapsed" stays an icon
  // rail and opens groups as flyout menus.
  const isPosPage = pathname === '/pos'
  const pinnedOpen = isPosPage || prefs.sidebarStyle === 'expanded'
  const iconOnly = !pinnedOpen && prefs.sidebarStyle === 'collapsed'
  const isExpanded = pinnedOpen || (!iconOnly && hovered)
  const onRight = prefs.sidebarPosition === 'right'
  const skin = SIDEBAR_SKINS[prefs.sidebarDesign] ?? SIDEBAR_SKINS.gradient
  const rowState = (active: boolean) => (active ? skin.rowActive : skin.rowIdle)

  // Warm the route ahead of click (Next disables automatic Link prefetch in dev).
  const prefetchHref = useCallback(
    (href?: string) => {
      if (!href || href === '#' || href === pathname) return
      router.prefetch(href)
    },
    [router, pathname]
  )

  const toggleExpanded = (name: string) => {
    setExpandedItems((prev) => {
      const next = new Set(prev)
      if (next.has(name)) {
        next.delete(name)
      } else {
        next.add(name)
      }
      return next
    })
  }

  // Auto-expand parent if any child is active
  useEffect(() => {
    visibleNavItems.forEach((item) => {
      if (item.children) {
        const hasActiveChild = navGroupHasActiveChild(pathname, item.children)
        if (hasActiveChild) {
          setExpandedItems((prev) => {
            const next = new Set(prev)
            next.add(item.name)
            return next
          })
        }
      }
    })
  }, [pathname, visibleNavItems])

  return (
    <aside
      className={cn(
        // Floating designs sit 0.5rem in from the edges; their right edge lines up with the
        // content offset from sidebarContentOffset(). Docked designs run flush to the edge.
        // Runs the full height; the bottom menubar starts beside it (see DashboardLayout).
        // Above the bar so the hover overlay covers it.
        'fixed z-[45] hidden overflow-hidden transition-[width,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:block',
        skin.shell,
        skin.floating
          ? cn('top-2 bottom-2 rounded-3xl', onRight ? 'right-2' : 'left-2')
          : cn(
              'top-0 bottom-0 rounded-none',
              onRight ? 'right-0 border-l border-border' : 'left-0 border-r border-border',
              skin.reversed && 'border-transparent'
            ),
        isExpanded && !pinnedOpen
          ? cn('w-[15.5rem] shadow-[0_24px_60px_-12px_hsl(var(--theme-900)/0.55)]', skin.shellOverlay)
          : isExpanded
            ? 'w-[15.5rem]'
            : 'w-16'
      )}
      onMouseEnter={() => {
        if (!pinnedOpen && !iconOnly) setHovered(true)
      }}
      onMouseLeave={() => {
        if (!pinnedOpen) setHovered(false)
      }}
    >
      {/* Soft ring watermark, as on the kit's promo / rail surfaces */}
      {skin.watermark && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 -z-0 h-44 w-44 rounded-full border-[28px] border-white/[0.07]"
        />
      )}
      <div className="flex h-full flex-col">
        <div
          className={cn(
            // Explicit padding instead of a fixed height so the logo gets breathing room above it.
            'flex shrink-0 items-center pb-3 pt-4',
            isExpanded ? 'px-4' : 'justify-center px-2'
          )}
        >
          <Link
            href="/dashboard"
            className={cn('flex items-center', isExpanded ? 'gap-2' : 'justify-center')}
            title="TruERP by Gooseroot"
          >
            <BrandLogo
              reversed={skin.reversed}
              showWordmark={isExpanded}
              iconClassName={cn('h-9 w-9', skin.reversed && 'drop-shadow-[0_4px_10px_rgba(62,0,12,0.35)]')}
              wordmarkClassName={skin.reversed ? 'text-base text-white [&>span]:text-white/85' : 'text-base'}
            />
          </Link>
        </div>
        <div aria-hidden="true" className={cn('relative mx-3 h-px shrink-0', skin.divider)} />

        <nav
          className={cn(
            'sidebar-scroll relative flex-1 overflow-y-auto px-2 py-3',
            prefs.sidebarDesign === 'floating-icons' ? 'space-y-2' : 'space-y-1'
          )}
        >
          {visibleNavItems.map((item) => {
            if (item.children) {
              const Icon = item.icon
              const isGroupOpen = isExpanded && expandedItems.has(item.name)
              const hasActiveChild = navGroupHasActiveChild(pathname, item.children)

              if (iconOnly) {
                return (
                  <DropdownMenu key={item.name}>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        title={item.name}
                        aria-label={item.name}
                        className={cn(ROW_BASE, 'w-full justify-center', rowState(hasActiveChild))}
                      >
                        <Icon
                          size={22}
                          weight={hasActiveChild ? 'bold' : 'regular'}
                          color="currentColor"
                          className={iconClass(hasActiveChild)}
                        />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent side={onRight ? 'left' : 'right'} align="start" sideOffset={12} className="w-56">
                      <DropdownMenuLabel>{item.name}</DropdownMenuLabel>
                      {item.children.map((child) => {
                        const ChildIcon = child.icon
                        const isChildActive = isNavChildActive(pathname, child.href)
                        return (
                          <DropdownMenuItem key={child.name} asChild>
                            <Link
                              href={child.href || '#'}
                              prefetch
                              onMouseEnter={() => prefetchHref(child.href)}
                              className={cn('flex items-center gap-2.5', isChildActive && 'font-semibold text-primary')}
                            >
                              <ChildIcon size={18} weight={isChildActive ? 'bold' : 'regular'} color="currentColor" />
                              <span>{child.name}</span>
                            </Link>
                          </DropdownMenuItem>
                        )
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )
              }

              return (
                <div key={item.name}>
                  <button
                    onClick={(e) => {
                      if (isExpanded) toggleExpanded(item.name)
                      e.currentTarget.blur()
                    }}
                    title={item.name}
                    className={cn(
                      ROW_BASE,
                      'w-full',
                      isExpanded ? 'justify-between px-3' : 'justify-center',
                      rowState(hasActiveChild)
                    )}
                  >
                    <div className={cn('flex items-center', isExpanded ? 'gap-3' : '')}>
                      <Icon
                        size={22}
                        weight={hasActiveChild ? 'bold' : 'regular'}
                        color="currentColor"
                        className={iconClass(hasActiveChild)}
                      />
                      {isExpanded && <span className="whitespace-nowrap">{item.name}</span>}
                    </div>
                    {isExpanded && (
                      <CaretRight
                        size={14}
                        weight="bold"
                        className={cn(
                          'shrink-0 opacity-50 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-80',
                          expandedItems.has(item.name) && 'rotate-90 opacity-80'
                        )}
                      />
                    )}
                  </button>
                  {isGroupOpen && (
                    <div className={cn('ml-[1.4rem] mt-1 space-y-0.5 border-l pl-3', skin.childRule)}>
                      {item.children.map((child) => {
                        const ChildIcon = child.icon
                        const isChildActive = isNavChildActive(pathname, child.href)
                        return (
                          <Link
                            key={child.name}
                            href={child.href || '#'}
                            prefetch
                            onMouseEnter={() => prefetchHref(child.href)}
                            onFocus={() => prefetchHref(child.href)}
                            onClick={(e) => e.currentTarget.blur()}
                            className={cn(
                              'group/child flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] font-medium transition-colors duration-150 outline-none focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0',
                              isChildActive ? skin.childActive : skin.childIdle
                            )}
                          >
                            <ChildIcon
                              size={18}
                              weight={isChildActive ? 'bold' : 'regular'}
                              color="currentColor"
                              className={cn(
                                'app-nav-icon-sm shrink-0 transition-colors',
                                isChildActive ? skin.childIconActive : skin.childIconIdle
                              )}
                            />
                            <span className="whitespace-nowrap">{child.name}</span>
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            }

            const Icon = item.icon
            const isActive = pathname.startsWith(item.href || '')
            return (
              <Link
                key={item.name}
                href={item.href || '#'}
                prefetch
                title={item.name}
                onMouseEnter={() => prefetchHref(item.href)}
                onFocus={() => prefetchHref(item.href)}
                onClick={(e) => e.currentTarget.blur()}
                className={cn(
                  ROW_BASE,
                  isExpanded ? 'gap-3 px-3' : 'justify-center',
                  rowState(isActive)
                )}
              >
                <Icon
                  size={22}
                  weight={isActive ? 'bold' : 'regular'}
                  color="currentColor"
                  className={iconClass(isActive)}
                />
                {isExpanded && <span className="whitespace-nowrap">{item.name}</span>}
              </Link>
            )
          })}
        </nav>
      </div>
    </aside>
  )
}
