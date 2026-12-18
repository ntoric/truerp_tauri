'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Menu, X } from 'lucide-react'
import DownloadsLink from './DownloadsLink'
import { STROKE } from './icons'

const LINKS = [
  { href: '#tour', label: 'Product' },
  { href: '#features', label: 'Features' },
  { href: '#industries', label: 'Industries' },
  { href: '#mobile', label: 'Mobile' },
  { href: '#faq', label: 'FAQ' },
]

/**
 * Home page header: transparent over the crimson hero, then a frosted white
 * bar once the page scrolls. Other public pages keep SiteHeader.
 */
export default function HomeHeader() {
  const [solid, setSolid] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const close = () => setOpen(false)

  return (
    <header className={`hp-nav${solid || open ? ' is-solid' : ''}`}>
      <div className="lp-container hp-nav__row">
        {/* A full page load, so the home page's signed-in check runs. */}
        <a href="/" className="hp-nav__logo" aria-label="TruERP home">
          <img className="hp-nav__mark hp-nav__mark--light" src="/logo-reversed.svg" alt="" width={34} height={34} />
          <img className="hp-nav__mark hp-nav__mark--dark" src="/logo.svg" alt="" width={34} height={34} />
          <span aria-hidden="true">
            Tru<b>ERP</b>
          </span>
        </a>

        <nav className="hp-nav__links" aria-label="Main">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href}>
              {l.label}
            </a>
          ))}
          <DownloadsLink>Downloads</DownloadsLink>
        </nav>

        <div className="hp-nav__actions">
          <Link href="/login" className="hp-nav__signin">
            Sign in
          </Link>
          <a href="#contact" className="hp-btn hp-btn--gold hp-btn--sm">
            Book a demo
          </a>
          <button
            type="button"
            className="hp-nav__toggle"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="hp-mobile-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X strokeWidth={STROKE} /> : <Menu strokeWidth={STROKE} />}
          </button>
        </div>
      </div>

      <div id="hp-mobile-menu" className={`hp-nav__menu${open ? ' is-open' : ''}`} hidden={!open}>
        {LINKS.map((l) => (
          <a key={l.href} href={l.href} onClick={close}>
            {l.label}
          </a>
        ))}
        <DownloadsLink>Downloads</DownloadsLink>
        <Link href="/login" onClick={close}>
          Sign in
        </Link>
        <a href="#contact" className="hp-btn hp-btn--primary" onClick={close}>
          Book a demo
        </a>
      </div>
    </header>
  )
}
