import type { ReactNode } from 'react'
import './landing.css'
import { BUSINESS } from './content'
import { SiteFooter, SiteHeader } from './SiteChrome'

// Shared layout for the public policy pages (/terms, /refund-policy,
// /privacy-policy, /contact). Server-rendered, no sign-in.

export type LegalSection = { title: string; body: ReactNode }

export default function LegalPage({
  eyebrow,
  title,
  intro,
  sections,
  children,
  showUpdated = true,
}: {
  eyebrow: string
  title: string
  intro?: ReactNode
  sections?: LegalSection[]
  children?: ReactNode
  showUpdated?: boolean
}) {
  return (
    <div className="landing-root">
      <SiteHeader home="/" />
      <main className="lp-container lp-legal">
        <header className="lp-legal__head">
          <p className="lp-overline">{eyebrow}</p>
          <h1 className="lp-h1">{title}</h1>
          {showUpdated && <p className="lp-caption">Last updated: {BUSINESS.lastUpdated}</p>}
          {intro && <div className="lp-lead">{intro}</div>}
        </header>
        {children}
        {sections?.map((s, i) => (
          <section key={s.title} className="lp-legal__section">
            <h2 className="lp-h3">
              {i + 1}. {s.title}
            </h2>
            <div className="lp-legal__body">{s.body}</div>
          </section>
        ))}
      </main>
      <SiteFooter home="/" />
    </div>
  )
}
