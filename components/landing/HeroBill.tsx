'use client'

import { useEffect, useState } from 'react'
import { BadgeCheck, MessageCircle, PackageMinus, FileCheck2 } from 'lucide-react'
import { HERO_BILLS } from './homeContent'
import { STROKE } from './icons'

const money = (n: number) =>
  '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function totals(lines: (typeof HERO_BILLS)[number]['lines']) {
  let taxable = 0
  let gst = 0
  for (const l of lines) {
    const amt = l.qty * l.rate
    taxable += amt
    gst += (amt * l.gst) / 100
  }
  gst = Math.round(gst * 100) / 100
  return { taxable, half: gst / 2, total: taxable + gst }
}

const STEP_MS = 620
const HOLD_MS = 3600

/**
 * The hero's "live bill": items are added one by one, GST is worked out, the
 * bill is stamped paid and the side chips pop in, then the next sample bill
 * starts. With reduced motion the first bill is shown complete and stays put.
 */
export default function HeroBill() {
  const [billIdx, setBillIdx] = useState(0)
  // 0..n = lines shown, n+1 = tax rows, n+2 = total, n+3 = paid + chips
  const [step, setStep] = useState(0)
  const [still, setStill] = useState(false)

  const bill = HERO_BILLS[billIdx]
  const n = bill.lines.length
  const done = n + 3

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setStill(true)
      setStep(HERO_BILLS[0].lines.length + 3)
    }
  }, [])

  useEffect(() => {
    if (still) return
    const id = window.setTimeout(
      () => {
        if (step < done) setStep(step + 1)
        else {
          setBillIdx((i) => (i + 1) % HERO_BILLS.length)
          setStep(0)
        }
      },
      step === 0 ? 450 : step < done ? STEP_MS : HOLD_MS,
    )
    return () => window.clearTimeout(id)
  }, [step, done, still])

  const t = totals(bill.lines)
  const paid = step >= n + 3

  return (
    <div className="hp-bill-wrap" aria-hidden="true">
      <div className="hp-bill" key={bill.no}>
        <div className="hp-bill__head">
          <div>
            <small>Tax invoice</small>
            <strong>{bill.no}</strong>
          </div>
          {paid ? (
            <span className="hp-bill__stamp">
              <BadgeCheck strokeWidth={2} /> Paid · {bill.mode}
            </span>
          ) : (
            <span className="hp-bill__live">
              <i /> Live
            </span>
          )}
        </div>
        <div className="hp-bill__party">
          <span>Bill to</span>
          <b>{bill.party}</b>
        </div>

        <ul className="hp-bill__lines">
          {bill.lines.map((l, i) => (
            <li key={l.name} className={i < step ? 'is-in' : ''}>
              <span>
                <b>{l.name}</b>
                <small>
                  {l.qty} × {money(l.rate)} · GST {l.gst}%
                </small>
              </span>
              <strong>{money(l.qty * l.rate)}</strong>
            </li>
          ))}
          {step < n ? (
            <li className="hp-bill__scan">
              <span className="hp-bill__beam" /> Scanning…
            </li>
          ) : null}
        </ul>

        <div className={`hp-bill__tax${step >= n + 1 ? ' is-in' : ''}`}>
          <div>
            <span>Taxable value</span>
            <span>{money(t.taxable)}</span>
          </div>
          <div>
            <span>CGST</span>
            <span>{money(t.half)}</span>
          </div>
          <div>
            <span>SGST</span>
            <span>{money(t.half)}</span>
          </div>
        </div>

        <div className={`hp-bill__total${step >= n + 2 ? ' is-in' : ''}`}>
          <span>Total</span>
          <strong>{money(t.total)}</strong>
        </div>
      </div>

      <div className={`hp-chip hp-chip--a${paid ? ' is-in' : ''}`}>
        <PackageMinus strokeWidth={STROKE} /> Stock updated
      </div>
      <div className={`hp-chip hp-chip--b${paid ? ' is-in' : ''}`}>
        <MessageCircle strokeWidth={STROKE} /> Sent on WhatsApp
      </div>
      <div className={`hp-chip hp-chip--c${paid ? ' is-in' : ''}`}>
        <FileCheck2 strokeWidth={STROKE} /> GSTR-1 updated
      </div>
    </div>
  )
}
