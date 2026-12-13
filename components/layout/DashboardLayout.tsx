'use client'

import { ReactNode, Suspense, useEffect, createContext, useContext } from 'react'
import { usePathname } from 'next/navigation'
import Sidebar, { sidebarContentOffset, sidebarEdgeWidth } from './Sidebar'
import Header from './Header'
import BottomMenubar, { shouldReserveBottomMenubarSpace } from './BottomMenubar'
import NavigationProgress from './NavigationProgress'
import ComingSoonPage from '@/components/ComingSoonPage'
import PagePermissionGate from './PagePermissionGate'
import AnnouncementToaster from '@/components/AnnouncementToaster'
import AttendanceReminderDialog from '@/components/AttendanceReminderDialog'
import { useAuth } from '@/hooks/useAuth'
import { usePageFeatures } from '@/hooks/usePageFeatures'
import { useAppearance } from '@/hooks/useAppearance'
import { KeyboardShortcutsProvider } from '@/hooks/useKeyboardShortcuts'
import { pageLabelForPath } from '@/lib/pageFeatures'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { RefreshCw, WifiOff } from 'lucide-react'

/** True when a parent layout already rendered the app chrome. */
const DashboardShellContext = createContext(false)

function isShellLessPath(pathname: string) {
  // Print/PDF views render their own full-page UI.
  return pathname.includes('/pdf')
}

function AuthBootSkeleton() {
  return (
    <div className="flex min-h-screen bg-background">
      {/* Floating dock placeholder */}
      <div className="hidden shrink-0 p-2 pr-0 md:block">
        <div className="flex h-full w-14 flex-col items-center gap-3 rounded-3xl bg-brand-rail px-2 py-4 shadow-gr-md">
          <Skeleton dark className="h-8 w-8 rounded-lg" />
          <div className="mt-2 flex flex-col items-center gap-2.5">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} dark delayMs={i * 70} className="h-9 w-9 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Floating header placeholder */}
        <div className="px-2 pt-2 sm:px-3">
          <div className="flex h-12 items-center justify-between rounded-2xl bg-card px-4 shadow-gr-sm">
            <Skeleton className="h-7 w-36 rounded-lg" />
            <div className="flex items-center gap-2">
              <Skeleton delayMs={80} className="h-7 w-20 rounded-full" />
              <Skeleton delayMs={160} className="h-8 w-8 rounded-full" />
              <Skeleton delayMs={240} className="h-8 w-8 rounded-full" />
            </div>
          </div>
        </div>
        <div className="space-y-4 p-3 sm:p-4 lg:p-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} delayMs={i * 80} className="h-24 w-full rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  )
}

export default function DashboardLayout({
  children,
  hideNavigation = false,
}: {
  children: ReactNode
  hideNavigation?: boolean
}) {
  const nested = useContext(DashboardShellContext)
  const { user, loading, token, refreshProfile } = useAuth()
  const pathname = usePathname()
  const { isPageEnabled, loading: featuresLoading } = usePageFeatures()
  const { prefs } = useAppearance()

  useEffect(() => {
    if (!loading && !user && !token) {
      const next = typeof window !== 'undefined' ? window.location.pathname : '/dashboard'
      // Full navigation is reliable in the desktop WebView; Next router can stall.
      window.location.href = `/login?next=${encodeURIComponent(next)}`
      return
    }
    if (!loading && user?.must_change_password) {
      window.location.href = '/change-password-required'
    }
  }, [loading, user, token])

  // POS keeps a permanently expanded sidebar; elsewhere content sits beside the
  // collapsed rail and the menu overlays when hovered. On small screens the
  // sidebar is hidden and BottomMenubar reserves space instead.
  const isPosPage = pathname === '/pos' || pathname.startsWith('/pos/')
  const sidebarOpen = isPosPage || prefs.sidebarStyle === 'expanded'
  const sidebarOnRight = prefs.sidebarPosition === 'right'
  const contentOffset = sidebarContentOffset(prefs.sidebarDesign, sidebarOpen, sidebarOnRight)
  // The sidebar runs full height on desktop; the bottom menubar starts beside it.
  const sidebarEdge = sidebarEdgeWidth(prefs.sidebarDesign, sidebarOpen)
  // Set on <html>: BottomMenubar is portaled to <body>, outside this tree.
  useEffect(() => {
    if (nested) return
    const root = document.documentElement.style
    root.setProperty('--app-sidebar-left', sidebarOnRight ? '0px' : sidebarEdge)
    root.setProperty('--app-sidebar-right', sidebarOnRight ? sidebarEdge : '0px')
    return () => {
      root.removeProperty('--app-sidebar-left')
      root.removeProperty('--app-sidebar-right')
    }
  }, [nested, sidebarOnRight, sidebarEdge])
  const showShell =
    !nested && !!user && !loading && !hideNavigation && !isShellLessPath(pathname)
  const reserveBottomNav = showShell && shouldReserveBottomMenubarSpace(pathname)

  // Pages still wrap content in <DashboardLayout>; avoid a second sidebar/header.
  if (nested) {
    return <>{children}</>
  }

  if (loading || !user) {
    if (!loading && !user && token) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6">
          <WifiOff className="h-12 w-12 text-gray-400" />
          <div className="text-center">
            <h2 className="text-lg font-semibold text-gray-700">Unable to reach server</h2>
            <p className="mt-1 text-sm text-gray-500">
              Your session is still active. Please check your connection and try again.
            </p>
          </div>
          <button
            onClick={() => refreshProfile()}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-button-gradient px-4 text-sm font-medium text-primary-foreground transition-all hover:-translate-y-px hover:shadow-gr-accent"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
        </div>
      )
    }
    return <AuthBootSkeleton />
  }

  const showComingSoon = !featuresLoading && !isPageEnabled(pathname)
  const content = showComingSoon ? (
    <ComingSoonPage
      title={`${pageLabelForPath(pathname)} is coming soon`}
      description="This page has been temporarily disabled. Please contact your Super Admin if you need access."
    />
  ) : (
    <PagePermissionGate>{children}</PagePermissionGate>
  )

  if (hideNavigation || isShellLessPath(pathname)) {
    return (
      <DashboardShellContext.Provider value={true}>
        {hideNavigation ? (
          <div className="min-h-screen bg-background">
            <main className="app-main p-4 sm:p-5">{content}</main>
          </div>
        ) : (
          content
        )}
      </DashboardShellContext.Provider>
    )
  }

  return (
    <DashboardShellContext.Provider value={true}>
      <KeyboardShortcutsProvider>
        <div className="min-h-screen bg-background">
          <Suspense fallback={null}>
            <NavigationProgress />
          </Suspense>
          <Sidebar />
          <div
            className={cn(
              contentOffset,
              // Explicit clearance matching .app-bottom-menubar heights — don't
              // rely only on --app-bottom-nav-offset (can be 0 before the class lands).
              reserveBottomNav &&
                'pb-[calc(var(--app-bottom-bar-size)+env(safe-area-inset-bottom,0px))]'
            )}
          >
            <Header />
            <main className="app-main p-3 sm:p-4 lg:p-5">{content}</main>
          </div>
          <BottomMenubar />
          <AnnouncementToaster />
          <AttendanceReminderDialog />
        </div>
      </KeyboardShortcutsProvider>
    </DashboardShellContext.Provider>
  )
}
