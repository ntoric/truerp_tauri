'use client'

import { ReactNode, useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Lock } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { usePageFeatures } from '@/hooks/usePageFeatures'
import { canOpenPage } from '@/lib/permissions'
import { filterNavForPageFeatures, filterNavForPermissions, filterNavForRole, navItems } from './nav-config'
import type { NavItem } from './nav-config'

function firstHref(items: NavItem[]): string | undefined {
  for (const item of items) {
    const href = item.href ?? (item.children ? firstHref(item.children) : undefined)
    if (href) return href
  }
  return undefined
}

/**
 * Shows the page only when the user's role allows it. The dashboard is the
 * landing page, so people without it are sent to the first page they can use.
 */
export default function PagePermissionGate({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { isPageEnabled, loading: featuresLoading } = usePageFeatures()
  const pathname = usePathname()
  const router = useRouter()
  // Signed-out handling belongs to the layout/page.
  const allowed = !user || canOpenPage(user, pathname)
  const visible = filterNavForPermissions(
    filterNavForPageFeatures(filterNavForRole(navItems, user?.role), isPageEnabled),
    user
  )
  const home = firstHref(visible)
  const redirect = !allowed && pathname === '/dashboard' ? home : undefined

  useEffect(() => {
    if (redirect && !featuresLoading) router.replace(redirect)
  }, [redirect, featuresLoading, router])

  if (allowed) return <>{children}</>
  if (redirect) return null
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <Lock className="h-10 w-10 text-muted-foreground" />
      <h2 className="text-lg font-semibold">You don&apos;t have access to this page</h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        Your role doesn&apos;t include this page. Ask your administrator if you need it.
      </p>
    </div>
  )
}
