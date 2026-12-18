'use client'

import { KeyboardEvent, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { BrowserFrame } from './BrowserFrame'
import { ROLES } from './homeContent'

export default function RoleTabs() {
  const [active, setActive] = useState(0)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const role = ROLES[active]

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!delta) return
    e.preventDefault()
    const next = (active + delta + ROLES.length) % ROLES.length
    setActive(next)
    tabs.current[next]?.focus()
  }

  return (
    <div className="hp-roles">
      <div className="hp-roles__tabs" role="tablist" aria-label="Roles" onKeyDown={onKey}>
        {ROLES.map((r, i) => (
          <button
            key={r.id}
            ref={(el) => {
              tabs.current[i] = el
            }}
            type="button"
            role="tab"
            id={`hp-role-tab-${r.id}`}
            aria-selected={i === active}
            aria-controls={`hp-role-panel-${r.id}`}
            tabIndex={i === active ? 0 : -1}
            className={i === active ? 'is-active' : ''}
            onClick={() => setActive(i)}
          >
            {r.label}
          </button>
        ))}
      </div>

      <div
        key={role.id}
        className="hp-roles__panel"
        role="tabpanel"
        id={`hp-role-panel-${role.id}`}
        aria-labelledby={`hp-role-tab-${role.id}`}
      >
        <div className="hp-roles__copy">
          <h3>{role.title}</h3>
          <p>{role.body}</p>
          <ul className="hp-ticks">
            {role.bullets.map((b) => (
              <li key={b}>
                <Check strokeWidth={2.4} /> {b}
              </li>
            ))}
          </ul>
        </div>
        <div className="hp-roles__shot">
          <BrowserFrame url={role.url}>
            <img src={role.img} alt={`${role.label} view in TruERP`} width={1600} height={1000} loading="lazy" />
          </BrowserFrame>
        </div>
      </div>
    </div>
  )
}
