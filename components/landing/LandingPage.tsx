import Link from 'next/link'
import { ArrowRight, Check, ChevronDown, Headset, MonitorSmartphone } from 'lucide-react'
import './landing.css'
import { BrowserFrame } from './BrowserFrame'
import DownloadsLink from './DownloadsLink'
import { STROKE } from './icons'
import { MobileAppIntro, MobileAppStores } from './MobileApp'
import ProductShowcase from './ProductShowcase'
import { SiteFooter, SiteHeader } from './SiteChrome'
import {
  FACTS,
  FAQS,
  FEATURES,
  INDUSTRIES,
  MOBILE_APP,
  PAYMENT_MODES,
  PLANS,
  SHOW_PRICING,
  PLATFORM,
  STEPS,
  SUPPORT_CHANNELS,
  WIDGETS,
} from './content'

function SectionHead({ eyebrow, title, body }: { eyebrow: string; title: string; body?: string }) {
  return (
    <div className="lp-head">
      <p className="lp-overline">{eyebrow}</p>
      <h2 className="lp-h1">{title}</h2>
      {body && <p className="lp-lead">{body}</p>}
    </div>
  )
}

export default function LandingPage() {
  return (
    <div className="landing-root">
      <SiteHeader />

      <main>
        {/* ── Hero ── */}
        <section className="lp-hero">
          <div className="lp-container">
            <div className="lp-hero__copy">
              <span className="lp-badge lp-badge--red">GST-ready billing, POS & accounting for Indian businesses</span>
              <h1 className="lp-display">
                Billing, stock and accounts in one <span className="lp-grad-text">place</span>.
              </h1>
              <p className="lp-lead">
                TruERP lets you create GST invoices, run a fast POS counter, track inventory, pay your staff and keep your books
                CA-ready, without spreadsheets or a server in the back room.
              </p>
              <div className="lp-hero__ctas">
                <a href="#contact" className="lp-btn lp-btn--primary lp-btn--lg">
                  Contact support to get started <ArrowRight strokeWidth={STROKE} />
                </a>
                <a href="#product" className="lp-btn lp-btn--secondary lp-btn--lg">
                  Take the product tour
                </a>
                <DownloadsLink className="lp-btn lp-btn--secondary lp-btn--lg">
                  Download apps
                </DownloadsLink>
              </div>
              <ul className="lp-hero__points">
                {['Guided setup by our team', 'Free data import', 'Support on WhatsApp & phone'].map((t) => (
                  <li key={t}>
                    <Check strokeWidth={2.4} /> {t}
                  </li>
                ))}
              </ul>
            </div>

            <div className="lp-hero__visual">
              <BrowserFrame url="truerp.co.in/dashboard">
                <img
                  src="/landing/dashboard.jpg"
                  alt="TruERP dashboard showing sales, collections and top products"
                  width={1600}
                  height={1000}
                  fetchPriority="high"
                />
              </BrowserFrame>
              <div className="lp-float lp-float--tr">
                <img src="/landing/widget-invoice-status.jpg" alt="Invoice status chart" width={800} height={635} />
              </div>
              <div className="lp-float lp-float--bl">
                <img src="/landing/widget-payment-modes.jpg" alt="Payment modes chart" width={800} height={576} />
              </div>
            </div>
          </div>
        </section>

        {/* ── Facts + payment modes ── */}
        <section className="lp-container">
          <div className="lp-card" style={{ padding: '32px 32px 28px' }}>
            <dl className="lp-facts lp-center" style={{ margin: 0 }}>
              {FACTS.map((f) => (
                <div key={f.label}>
                  <dt className="lp-fact__value">{f.value}</dt>
                  <dd className="lp-fact__label" style={{ marginInline: 0 }}>
                    {f.label}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="lp-facts__pay">
              <span className="lp-overline" style={{ color: 'var(--lp-muted)' }}>
                Accept every way India pays
              </span>
              <ul className="lp-chips">
                {PAYMENT_MODES.map((m) => (
                  <li key={m} className="lp-badge lp-badge--neutral">
                    {m}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ── Features ── */}
        <section id="features" className="lp-section">
          <div className="lp-container">
            <SectionHead
              eyebrow="Everything you need"
              title="One app to run your whole business"
              body="Stop switching between a billing app, a stock register and an accounting package. Turn on the modules you need and add more as you grow."
            />
            <div className="lp-grid lp-cols-3" style={{ marginTop: 48 }}>
              {FEATURES.map(({ icon: Icon, title, body }, i) => (
                <div key={title} className="lp-card lp-card--lift lp-feature">
                  <span className={`lp-well${i === 0 ? ' lp-well--brand' : ''}`}>
                    <Icon strokeWidth={STROKE} />
                  </span>
                  <h3 className="lp-h3">{title}</h3>
                  <p className="lp-body">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Product tour ── */}
        <section id="product" className="lp-container">
          <div className="lp-shell">
            <SectionHead
              eyebrow="Product tour"
              title="Built around how Indian businesses actually work"
              body="From the cashier at the counter to the owner checking numbers at night, every screen is designed for speed and clarity."
            />
            <div style={{ marginTop: 36 }}>
              <ProductShowcase />
            </div>
          </div>
        </section>

        {/* ── Dashboard widgets ── */}
        <section className="lp-section">
          <div className="lp-container">
            <SectionHead
              eyebrow="Live insights"
              title="A dashboard that thinks like an owner"
              body="Don’t wait for month-end reports. Every panel updates the moment a bill is created at any counter."
            />
            <div className="lp-grid lp-cols-4" style={{ marginTop: 48 }}>
              {WIDGETS.map((w) => (
                <figure key={w.title} className={`lp-card lp-card--lift lp-widget${w.wide ? ' lp-span-2' : ''}`}>
                  <img src={w.img} alt={`${w.title} widget`} loading="lazy" />
                  <figcaption>
                    <p className="lp-h3" style={{ fontSize: 16 }}>
                      {w.title}
                    </p>
                    <p className="lp-body" style={{ marginTop: 2 }}>
                      {w.body}
                    </p>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* ── Industries ── */}
        <section id="industries" className="lp-container">
          <div className="lp-shell">
            <SectionHead
              eyebrow="Made for your trade"
              title="Fits the way your business works"
              body="Retailers, wholesalers, pharmacies and chains each get the tools that matter to them."
            />
            <ul className="lp-grid lp-cols-4" style={{ marginTop: 48, padding: 0, listStyle: 'none' }}>
              {INDUSTRIES.map(({ icon: Icon, name, note }) => (
                <li key={name} className="lp-industry" style={{ background: 'var(--lp-surface-2)', border: '1px solid var(--lp-line)' }}>
                  <span className="lp-well lp-well--sm">
                    <Icon strokeWidth={STROKE} />
                  </span>
                  <div>
                    <p className="lp-h3">{name}</p>
                    <p className="lp-caption" style={{ marginTop: 4 }}>
                      {note}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Platform ── */}
        <section className="lp-section">
          <div className="lp-container lp-split">
            <div>
              <p className="lp-overline">Anywhere, any device</p>
              <h2 className="lp-h1" style={{ marginTop: 12 }}>
                Cloud convenience with counter-grade reliability
              </h2>
              <p className="lp-lead" style={{ marginTop: 14 }}>
                Use TruERP in the browser, or install the desktop app on your billing counters. Either way your data is backed up,
                secure and in sync.
              </p>
              <div className="lp-platform">
                {PLATFORM.map(({ icon: Icon, title, body }) => (
                  <div key={title}>
                    <span className="lp-well lp-well--sm">
                      <Icon strokeWidth={STROKE} />
                    </span>
                    <h3 className="lp-h3">{title}</h3>
                    <p className="lp-body">{body}</p>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ position: 'relative' }}>
              <BrowserFrame url="TruERP for macOS · dark mode">
                <img src="/landing/dashboard-dark.jpg" alt="TruERP dashboard in dark mode" loading="lazy" width={1600} height={1022} />
              </BrowserFrame>
              <div className="lp-pill-note">
                <span className="lp-well lp-well--sm">
                  <MonitorSmartphone strokeWidth={STROKE} />
                </span>
                <div>
                  <p className="lp-h3" style={{ fontSize: 14, lineHeight: '20px' }}>
                    Web · macOS · Windows
                  </p>
                  <p className="lp-caption">One account, every device</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Mobile apps ── */}
        <section id="mobile" className="lp-container lp-mobile-section">
          <div className="lp-shell lp-split lp-mobile">
            <div>
              <MobileAppIntro />
              <div className="lp-platform">
                {MOBILE_APP.features.map(({ icon: Icon, title, body }) => (
                  <div key={title}>
                    <span className="lp-well lp-well--sm">
                      <Icon strokeWidth={STROKE} />
                    </span>
                    <h3 className="lp-h3">{title}</h3>
                    <p className="lp-body">{body}</p>
                  </div>
                ))}
              </div>
              <MobileAppStores />
            </div>
            <div className="lp-phone" aria-hidden="true">
              <div className="lp-phone__screen">
                <div className="lp-phone__notch" />
                <p className="lp-phone__hello">Today · Main store</p>
                <div className="lp-phone__hero">
                  <small>Sales today</small>
                  <strong>₹48,250</strong>
                  <span>▲ 12% vs yesterday</span>
                </div>
                <div className="lp-phone__tiles">
                  <div>
                    <small>Collected</small>
                    <strong>₹41,900</strong>
                  </div>
                  <div>
                    <small>Dues</small>
                    <strong>₹6,350</strong>
                  </div>
                </div>
                <p className="lp-phone__label">Recent bills</p>
                <ul className="lp-phone__list">
                  {[
                    ['INV-1042', 'Sharma Traders', '₹12,480'],
                    ['INV-1041', 'Walk-in customer', '₹860'],
                    ['INV-1040', 'Green Mart', '₹5,215'],
                  ].map(([no, party, amt]) => (
                    <li key={no}>
                      <span>
                        <b>{party}</b>
                        <small>{no}</small>
                      </span>
                      <strong>{amt}</strong>
                    </li>
                  ))}
                </ul>
                <div className="lp-phone__cta">+ New bill</div>
              </div>
            </div>
          </div>
        </section>

        {/* ── How it works (gr-steps) ── */}
        <section className="lp-container">
          <div className="lp-shell">
            <SectionHead
              eyebrow="Easy switch"
              title="Live across your counters in 24 hours"
              body="No installation, no IT team. Bring your existing data and start billing right away."
            />
            <ol className="lp-steps">
              {STEPS.map((s, i) => (
                <li key={s.n} className="lp-step">
                  <span className="lp-step__dot">{i + 1}</span>
                  <h3 className="lp-h3">{s.title}</h3>
                  <p className="lp-body">{s.body}</p>
                  <span className="lp-badge lp-badge--red">{s.when}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Pricing (gr-price) — hidden via SHOW_PRICING ── */}
        {SHOW_PRICING && (
        <section id="pricing" className="lp-section">
          <div className="lp-container">
            <SectionHead
              eyebrow="Pricing"
              title="Simple, transparent pricing"
              body="One plan with everything included, or a custom setup built around your business. Hosting, backups, GST updates and support always included."
            />
            <div className="lp-pricing">
              {PLANS.map((p) => (
                <div key={p.name} className={`lp-card lp-price${p.popular ? ' is-featured' : ''}`}>
                  {p.popular && <span className="lp-badge lp-badge--onbrand" style={{ alignSelf: 'flex-start' }}>Most popular</span>}
                  <div>
                    <h3 className="lp-h2">{p.name}</h3>
                    <p className="lp-body" style={{ marginTop: 4 }}>
                      {p.tagline}
                    </p>
                  </div>
                  <div>
                    <div className="lp-price__amount">
                      {p.price ? (
                        <>
                          ₹{p.price} <small>{p.period}</small>
                        </>
                      ) : (
                        <>Let’s talk</>
                      )}
                    </div>
                    <p className="lp-caption" style={{ marginTop: 4 }}>
                      {p.note}
                    </p>
                  </div>
                  <ul>
                    {p.features.map((f) =>
                      f.endsWith(':') ? (
                        <li key={f} className="lp-price__group">
                          {f}
                        </li>
                      ) : (
                        <li key={f}>
                          <Check className="lp-check" strokeWidth={2.4} />
                          {f}
                        </li>
                      ),
                    )}
                  </ul>
                  <a href="#contact" className={`lp-btn lp-btn--block ${p.popular ? 'lp-btn--white' : 'lp-btn--secondary'}`}>
                    {p.cta}
                  </a>
                </div>
              ))}
            </div>
          </div>
        </section>
        )}

        {/* ── FAQ ── */}
        <section id="faq" className="lp-container" style={{ paddingBottom: 72 }}>
          <SectionHead eyebrow="FAQ" title="Questions, answered" />
          <div className="lp-faq">
            {FAQS.map((f) => (
              <details key={f.q}>
                <summary>
                  {f.q}
                  <ChevronDown strokeWidth={STROKE} />
                </summary>
                <p className="lp-body">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ── Contact support (brand card) ── */}
        <section id="contact" className="lp-container">
          <div className="lp-brandcard">
            <img className="lp-brandcard__mark" src="/brand/gooseroot-symbol-white-transparent.svg" alt="" aria-hidden="true" />
            <Headset strokeWidth={STROKE} style={{ width: 32, height: 32, margin: '0 auto', opacity: 0.9 }} />
            <p className="lp-overline" style={{ marginTop: 14 }}>
              Get started
            </p>
            <h2 className="lp-h1">Ready to simplify your billing?</h2>
            <p className="lp-lead">
              TruERP accounts are set up by our support team. Get in touch and we’ll create your workspace, import your data and
              have you billing quickly.
            </p>
            {SUPPORT_CHANNELS.length > 0 && (
              <ul className="lp-contact">
                {SUPPORT_CHANNELS.map(({ icon: Icon, label, value, href }) => (
                  <li key={label}>
                    <a
                      href={href}
                      target={href.startsWith('http') ? '_blank' : undefined}
                      rel={href.startsWith('http') ? 'noopener noreferrer' : undefined}
                    >
                      <Icon strokeWidth={STROKE} />
                      <small>{label}</small>
                      <strong>{value}</strong>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <div className="lp-brandcard__ctas">
              {SUPPORT_CHANNELS[0] && (
                <a href={SUPPORT_CHANNELS[0].href} className="lp-btn lp-btn--white lp-btn--lg">
                  Contact support <ArrowRight strokeWidth={STROKE} />
                </a>
              )}
              <Link href="/login" className="lp-btn lp-btn--onbrand lp-btn--lg">
                Sign in to your account
              </Link>
            </div>
            <p className="lp-brandcard__note">Guided setup · Free data import · Support on call</p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
