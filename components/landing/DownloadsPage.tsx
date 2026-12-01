'use client'

import { useCallback, useEffect, useState } from 'react'
import { Download, ExternalLink, Loader2, Terminal } from 'lucide-react'
import './landing.css'
import {
  APPS,
  DEFAULT_SUBTITLE,
  DEFAULT_TITLE,
  DEFAULT_UNAVAILABLE,
  PLATFORMS,
  PlatformId,
  PublicDownloads,
  PublicRelease,
  detectPlatform,
  fetchDownloads,
  isStoreListing,
} from '@/lib/appDownloads'
import { AndroidLogo, AppleLogo, STROKE, WindowsLogo } from './icons'
import { SiteFooter, SiteHeader } from './SiteChrome'

const ICONS: Record<PlatformId, JSX.Element> = {
  windows: <WindowsLogo />,
  macos: <AppleLogo />,
  linux: <Terminal strokeWidth={STROKE} />,
  android: <AndroidLogo />,
  ios: <AppleLogo />,
}

function Build({ release: r, platformName }: { release: PublicRelease; platformName: string }) {
  const store = isStoreListing(r.download_url)
  const Icon = store ? ExternalLink : Download
  const label = store ? 'Open store page' : 'Download'
  return (
    <div className="lp-dl-build">
      {r.variant && <p className="lp-h3" style={{ fontSize: 15 }}>{r.variant}</p>}
      <p className="lp-caption">{[`Version ${r.version}`, r.file_size].filter(Boolean).join(' · ')}</p>
      {r.requirements && <p className="lp-caption">{r.requirements}</p>}
      <a
        href={r.download_url}
        target={store ? '_blank' : undefined}
        rel="noopener noreferrer"
        className="lp-btn lp-btn--primary lp-btn--block"
        aria-label={`${label}: ${APPS.find((a) => a.id === r.app)?.name} for ${platformName} ${r.variant}`.trim()}
      >
        <Icon strokeWidth={STROKE} /> {label}
      </a>
      {r.release_notes && (
        <details>
          <summary>What’s new</summary>
          <p className="lp-body">{r.release_notes}</p>
        </details>
      )}
    </div>
  )
}

export default function DownloadsPage() {
  const [data, setData] = useState<PublicDownloads | null>(null)
  const [failed, setFailed] = useState(false)
  const [mine, setMine] = useState<PlatformId | null>(null)

  const load = useCallback(() => {
    setFailed(false)
    fetchDownloads().then(setData, () => setFailed(true))
  }, [])

  useEffect(() => {
    setMine(detectPlatform())
    load()
  }, [load])

  // The visitor's own platform comes first.
  const platforms = [...PLATFORMS].sort((a, b) => Number(b.id === mine) - Number(a.id === mine))
  const apps = APPS.map((app) => ({
    ...app,
    cards: platforms
      .map((p) => ({ ...p, releases: (data?.releases ?? []).filter((r) => r.app === app.id && r.platform === p.id) }))
      .filter((p) => p.releases.length > 0),
  })).filter((app) => app.cards.length > 0)

  return (
    <div className="landing-root">
      <SiteHeader home="/" />
      <main>
        <section className="lp-hero lp-dl-hero">
          <div className="lp-container">
            <div className="lp-head">
              <p className="lp-overline">Downloads</p>
              <h1 className="lp-h1">{data?.title || DEFAULT_TITLE}</h1>
              {data?.enabled !== false && <p className="lp-lead">{data?.subtitle || DEFAULT_SUBTITLE}</p>}
            </div>
          </div>
        </section>

        <div className="lp-container" aria-live="polite">
          {failed ? (
            <div className="lp-card lp-dl-state">
              <p className="lp-body">We couldn’t load the downloads. Check your connection and try again.</p>
              <button type="button" className="lp-btn lp-btn--secondary" onClick={load}>
                Try again
              </button>
            </div>
          ) : !data ? (
            <div className="lp-dl-state">
              <Loader2 className="animate-spin" aria-label="Loading downloads" />
            </div>
          ) : !data.enabled ? (
            <div className="lp-card lp-dl-state">
              <p className="lp-body">{data.message || DEFAULT_UNAVAILABLE}</p>
              <a href="/" className="lp-btn lp-btn--secondary">
                Back to home
              </a>
            </div>
          ) : apps.length === 0 ? (
            <div className="lp-card lp-dl-state">
              <p className="lp-body">No apps have been published yet. Please check back soon.</p>
            </div>
          ) : (
            apps.map((app) => (
              <section key={app.id} className="lp-dl-app" aria-label={app.name}>
                <h2 className="lp-h2">{app.name}</h2>
                <p className="lp-body">{app.tagline}</p>
                <div className="lp-grid lp-cols-3">
                  {app.cards.map((p) => (
                    <div key={p.id} className={`lp-card lp-dl-card${p.id === mine ? ' is-yours' : ''}`}>
                      <div className="lp-dl-card__head">
                        <span className="lp-well">{ICONS[p.id]}</span>
                        <div>
                          <h3 className="lp-h3">{p.name}</h3>
                          <p className="lp-caption">{p.kind === 'desktop' ? 'Desktop app' : 'Mobile app'}</p>
                        </div>
                        {p.id === mine && <span className="lp-badge lp-badge--red">Your device</span>}
                      </div>
                      {p.releases.map((r) => (
                        <Build key={r.id} release={r} platformName={p.name} />
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </main>
      <SiteFooter home="/" />
    </div>
  )
}
