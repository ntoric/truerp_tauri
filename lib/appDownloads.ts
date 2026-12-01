import { useEffect, useState } from 'react'
import { API_BASE } from '@/lib/utils'

export type AppId = 'truerp' | 'truerp_shop'
export type PlatformId = 'windows' | 'macos' | 'linux' | 'android' | 'ios'

export const APPS: { id: AppId; name: string; tagline: string }[] = [
  { id: 'truerp', name: 'TruERP', tagline: 'Billing, POS, stock and accounts for you and your team.' },
  { id: 'truerp_shop', name: 'TruERP Shop', tagline: 'The ordering app for your business buyers.' },
]

export const PLATFORMS: { id: PlatformId; name: string; kind: 'desktop' | 'mobile' }[] = [
  { id: 'windows', name: 'Windows', kind: 'desktop' },
  { id: 'macos', name: 'macOS', kind: 'desktop' },
  { id: 'linux', name: 'Linux', kind: 'desktop' },
  { id: 'android', name: 'Android', kind: 'mobile' },
  { id: 'ios', name: 'iPhone & iPad', kind: 'mobile' },
]

export const DEFAULT_TITLE = 'Download TruERP'
export const DEFAULT_SUBTITLE =
  'Install TruERP on your billing counters and phones. One account works on every device, and you don’t need to sign in to download.'
export const DEFAULT_UNAVAILABLE = 'Downloads are not available right now. Please check back later.'

export interface PublicRelease {
  id: string
  app: AppId
  platform: PlatformId
  /** Tells builds of one platform apart, e.g. "Apple silicon". May be empty. */
  variant: string
  version: string
  download_url: string
  file_size: string
  requirements: string
  release_notes: string
}

export interface PublicDownloads {
  enabled: boolean
  title?: string
  subtitle?: string
  message?: string
  releases: PublicRelease[]
}

/** Public endpoint: no token is sent, so an expired session can't get in the way. */
export async function fetchDownloads(): Promise<PublicDownloads> {
  const res = await fetch(`${API_BASE}/downloads`, { signal: AbortSignal.timeout(15000) })
  if (!res.ok) throw new Error('Failed to load downloads')
  return res.json()
}

let shared: Promise<PublicDownloads> | null = null

/** Downloads for the marketing pages, or null while loading / unreachable. */
export function useDownloads(): PublicDownloads | null {
  const [data, setData] = useState<PublicDownloads | null>(null)
  useEffect(() => {
    let active = true
    shared ??= fetchDownloads()
    shared.then(
      (d) => active && setData(d),
      () => {
        shared = null
      }
    )
    return () => {
      active = false
    }
  }, [])
  return data
}

/** Store listings open in a new tab; files download in place. */
export function isStoreListing(url: string): boolean {
  try {
    return ['play.google.com', 'apps.apple.com', 'testflight.apple.com', 'apps.microsoft.com'].includes(new URL(url).hostname)
  } catch {
    return false
  }
}

export function detectPlatform(): PlatformId | null {
  const ua = navigator.userAgent
  if (/android/i.test(ua)) return 'android'
  // iPadOS presents itself as a Mac with a touch screen.
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  if (/windows/i.test(ua)) return 'windows'
  if (/macintosh/i.test(ua)) return 'macos'
  if (/linux/i.test(ua) && !/cros/i.test(ua)) return 'linux'
  return null
}
