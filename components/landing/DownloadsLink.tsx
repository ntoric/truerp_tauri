'use client'

import { ReactNode } from 'react'
import Link from 'next/link'
import { useDownloads } from '@/lib/appDownloads'

/** Link to /downloads, hidden while super admins have the page switched off. */
export default function DownloadsLink({ className, children }: { className?: string; children: ReactNode }) {
  if (useDownloads()?.enabled === false) return null
  return (
    <Link href="/downloads" className={className}>
      {children}
    </Link>
  )
}
