'use client'

import { ReactNode } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { can } from '@/lib/permissions'

/**
 * Shows its children only to people holding at least one of the permissions.
 * `disable` keeps them visible but read-only instead. The API enforces the
 * same permissions; this keeps controls that would be refused off the screen.
 */
export default function Allow({
  any,
  disable = false,
  children,
}: {
  any: string | string[]
  disable?: boolean
  children: ReactNode
}) {
  const { user } = useAuth()
  const allowed = can(user, ...(Array.isArray(any) ? any : [any]))
  if (allowed) return <>{children}</>
  if (!disable) return null
  return (
    <fieldset disabled className="contents">
      {children}
    </fieldset>
  )
}
