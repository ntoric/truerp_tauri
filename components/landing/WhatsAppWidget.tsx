'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, X } from 'lucide-react'
import { BUSINESS, WHATSAPP_CHAT } from './content'

const HREF = `https://wa.me/${WHATSAPP_CHAT.number}?text=${encodeURIComponent(WHATSAPP_CHAT.message)}`
const TEASER_KEY = 'truerp-wa-teaser-seen'

function WhatsAppGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M12 2.8a9.2 9.2 0 0 0-7.9 13.9L3 21l4.4-1.1A9.2 9.2 0 1 0 12 2.8Z" />
      <path
        fill="currentColor"
        stroke="none"
        d="M9.1 7.6c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.9 4.5 3.9 2.2.9 2.7.7 3.1.6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3l-1.7-.8c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2-1.3-.8-.7-1.3-1.5-1.4-1.8-.2-.3 0-.4.1-.5l.4-.5.3-.4c.1-.2 0-.3 0-.5l-.8-1.8Z"
      />
    </svg>
  )
}

/**
 * Floating "Chat on WhatsApp" button for the public home page. Opens a small
 * card; its button sends the visitor to WhatsApp with WHATSAPP_CHAT.message
 * already typed. A one-time teaser bubble appears after a few seconds.
 */
export default function WhatsAppWidget() {
  const [open, setOpen] = useState(false)
  const [teaser, setTeaser] = useState(false)

  useEffect(() => {
    let seen = false
    try {
      seen = sessionStorage.getItem(TEASER_KEY) === '1'
    } catch {}
    if (seen) return
    const id = window.setTimeout(() => setTeaser(true), 6000)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const hideTeaser = () => {
    setTeaser(false)
    try {
      sessionStorage.setItem(TEASER_KEY, '1')
    } catch {}
  }

  const toggle = () => {
    hideTeaser()
    setOpen((v) => !v)
  }

  return (
    <div className="hp-wachat">
      {open && (
        <div className="hp-wachat__card" role="dialog" aria-label="Chat with TruERP on WhatsApp" id="hp-wachat-card">
          <div className="hp-wachat__head">
            <img src="/logo-reversed.svg" alt="" width={36} height={36} />
            <span>
              <b>TruERP team</b>
              <small>Replies on WhatsApp · {BUSINESS.hours}</small>
            </span>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)}>
              <X strokeWidth={2} />
            </button>
          </div>
          <div className="hp-wachat__body">
            <p className="hp-wachat__msg">
              Hi there 👋
              <br />
              Questions about billing, GST or getting your shop set up? Message us and our team will help.
            </p>
            <p className="hp-wachat__label">Your message</p>
            <p className="hp-wachat__draft">{WHATSAPP_CHAT.message}</p>
          </div>
          <a className="hp-wachat__go" href={HREF} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
            <WhatsAppGlyph /> Continue to WhatsApp <ArrowRight strokeWidth={2} />
          </a>
        </div>
      )}

      {teaser && !open && (
        <div className="hp-wachat__teaser">
          <button type="button" className="hp-wachat__teaser-text" onClick={toggle}>
            Questions? Chat with us on WhatsApp
          </button>
          <button type="button" className="hp-wachat__teaser-x" aria-label="Dismiss" onClick={hideTeaser}>
            <X strokeWidth={2} />
          </button>
        </div>
      )}

      <button
        type="button"
        className={`hp-wachat__fab${open ? ' is-open' : ''}`}
        aria-label={open ? 'Close WhatsApp chat' : 'Chat with us on WhatsApp'}
        aria-expanded={open}
        aria-controls="hp-wachat-card"
        onClick={toggle}
      >
        {open ? <X strokeWidth={2.2} /> : <WhatsAppGlyph />}
      </button>
    </div>
  )
}
