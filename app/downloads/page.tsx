import type { Metadata } from 'next'
import DownloadsPage from '@/components/landing/DownloadsPage'

export const metadata: Metadata = {
  metadataBase: new URL('https://truerp.co.in'),
  title: 'Download TruERP — Desktop & Mobile Apps',
  description: 'Download the TruERP desktop and mobile apps for billing, POS and inventory. No sign-in needed.',
}

// Public: no sign-in, and signed-in users aren't redirected.
export default function Downloads() {
  return <DownloadsPage />
}
