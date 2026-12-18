'use client'

import { useState } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { INDUSTRIES } from './content'
import { INDUSTRY_MODULES } from './homeContent'
import { STROKE } from './icons'

export default function IndustryPicker() {
  const [active, setActive] = useState(0)
  const { icon: Icon, name, note } = INDUSTRIES[active]
  const modules = INDUSTRY_MODULES[name] ?? []

  return (
    <div className="hp-ind">
      <ul className="hp-ind__list" aria-label="Industries">
        {INDUSTRIES.map(({ icon: ItemIcon, name: n }, i) => (
          <li key={n}>
            <button
              type="button"
              aria-pressed={i === active}
              className={i === active ? 'is-active' : ''}
              onClick={() => setActive(i)}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
            >
              <ItemIcon strokeWidth={STROKE} />
              <span>{n}</span>
              <ArrowRight strokeWidth={STROKE} className="hp-ind__arrow" />
            </button>
          </li>
        ))}
      </ul>

      <div className="hp-ind__card" key={name} aria-live="polite">
        <span className="hp-ind__icon">
          <Icon strokeWidth={STROKE} />
        </span>
        <h3>{name}</h3>
        <p>{note}</p>
        <p className="hp-ind__label">Modules they switch on</p>
        <ul className="hp-ticks hp-ticks--light">
          {modules.map((m) => (
            <li key={m}>
              <Check strokeWidth={2.4} /> {m}
            </li>
          ))}
        </ul>
        <a href="#contact" className="hp-btn hp-btn--gold">
          Set it up for my business <ArrowRight strokeWidth={STROKE} />
        </a>
      </div>
    </div>
  )
}
