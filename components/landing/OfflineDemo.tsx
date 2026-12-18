'use client'

import { useEffect, useRef, useState } from 'react'
import { CloudOff, RefreshCw, Wifi } from 'lucide-react'
import { OFFLINE_BILLS } from './homeContent'
import { STROKE } from './icons'

/*
 * Phases of the loop:
 *  0 online, first bill synced
 *  1..3 offline, one more bill queued each beat
 *  4 back online, syncing
 *  5 all synced
 */
const PHASES = 6
const BEAT_MS = 1700

function billState(phase: number, i: number): 'synced' | 'queued' | 'syncing' | 'hidden' {
  if (i === 0) return 'synced'
  if (phase === 0) return 'hidden'
  if (phase <= 3) return i <= phase ? 'queued' : 'hidden'
  return phase === 4 ? 'syncing' : 'synced'
}

const LABEL = { synced: 'Synced', queued: 'Queued', syncing: 'Syncing', hidden: '' }

export default function OfflineDemo() {
  const [phase, setPhase] = useState(5)
  const [visible, setVisible] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.3 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible) return
    const id = window.setInterval(() => setPhase((p) => (p + 1) % PHASES), BEAT_MS)
    return () => window.clearInterval(id)
  }, [visible])

  const offline = phase >= 1 && phase <= 3
  const syncing = phase === 4
  const queued = offline ? phase : 0

  return (
    <div className="hp-offline" ref={ref} aria-hidden="true">
      <div className={`hp-offline__bar${offline ? ' is-off' : syncing ? ' is-sync' : ''}`}>
        {offline ? (
          <>
            <CloudOff strokeWidth={STROKE} /> Offline · {queued} bill{queued === 1 ? '' : 's'} will sync when you reconnect
          </>
        ) : syncing ? (
          <>
            <RefreshCw strokeWidth={STROKE} className="hp-spin" /> Back online · syncing your bills
          </>
        ) : (
          <>
            <Wifi strokeWidth={STROKE} /> Online · everything is synced
          </>
        )}
      </div>
      <div className="hp-offline__body">
        <p className="hp-offline__title">Counter 1 · today</p>
        <ul>
          {OFFLINE_BILLS.map((b, i) => {
            const s = billState(phase, i)
            return (
              <li key={b.no} className={`is-${s}`}>
                <span>{b.no}</span>
                <b>{b.amt}</b>
                <em>{LABEL[s]}</em>
              </li>
            )
          })}
        </ul>
        <div className="hp-offline__btn">+ New bill</div>
      </div>
    </div>
  )
}
