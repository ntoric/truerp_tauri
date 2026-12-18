import Link from 'next/link'
import {
  ArrowRight,
  Banknote,
  Check,
  ChevronDown,
  CloudOff,
  CreditCard,
  DatabaseBackup,
  FileText,
  HandCoins,
  Landmark,
  Laptop,
  Printer,
  QrCode,
  Scale,
  ScanBarcode,
  Split,
  Wallet,
} from 'lucide-react'
import './landing.css'
import './home.css'
import { BrowserFrame } from './BrowserFrame'
import HeroBill from './HeroBill'
import HomeHeader from './HomeHeader'
import { STROKE } from './icons'
import IndustryPicker from './IndustryPicker'
import { MobileAppIntro, MobileAppStores } from './MobileApp'
import OfflineDemo from './OfflineDemo'
import RoleTabs from './RoleTabs'
import ScrollFx from './ScrollFx'
import { SiteFooter } from './SiteChrome'
import WhatsAppWidget from './WhatsAppWidget'
import { FAQS, FEATURES, MOBILE_APP, PAYMENT_MODES, STEPS, SUPPORT_CHANNELS } from './content'
import {
  DATA_SOURCES,
  FLOW_CHECKS,
  FLOW_OUTPUTS,
  FLOW_STAGES,
  HERO_STATS,
  REMINDER_TIMELINE,
  SAMPLE_DAY,
  TOUR,
} from './homeContent'

const inr = new Intl.NumberFormat('en-IN')

// Same order as PAYMENT_MODES in ./content.
const PAYMENT_ICONS = [QrCode, Banknote, CreditCard, Landmark, Split, HandCoins]

function Title({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <h2 className={`hp-title ${className}`}>{children}</h2>
}

export default function LandingPage() {
  return (
    <div className="landing-root hp">
      <ScrollFx />
      <HomeHeader />

      <main>
        {/* ── Hero ── */}
        <section className="hp-hero">
          <div className="hp-hero__glow" aria-hidden="true" />
          <div className="lp-container hp-hero__grid">
            <div className="hp-hero__copy">
              <p className="hp-eyebrow hp-eyebrow--gold">GST billing, POS &amp; inventory for India</p>
              <h1 className="hp-display">
                Every sale billed.
                <br />
                Every rupee <span className="hp-underline">counted</span>.
              </h1>
              <p className="hp-hero__lead">
                TruERP is the billing and accounts app for Indian shops, distributors and chains. Bills go out in seconds, stock
                moves on its own, and your books are ready for your CA every month.
              </p>
              <div className="hp-hero__ctas">
                <a href="#contact" className="hp-btn hp-btn--gold hp-btn--lg">
                  Book a demo <ArrowRight strokeWidth={STROKE} />
                </a>
                <a href="#tour" className="hp-btn hp-btn--ghost-light hp-btn--lg">
                  See the app
                </a>
              </div>
            </div>
            <div className="hp-hero__visual">
              <HeroBill />
            </div>
          </div>

          <div className="lp-container">
            <ul className="hp-stats">
              <li className="hp-stats__live">
                <i /> Live in TruERP
              </li>
              {HERO_STATS.map((s) => (
                <li key={s.label}>
                  <b>{s.value}</b> {s.label}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Sources & payment modes ── */}
        <section className="lp-container hp-sources" data-reveal>
          <div className="hp-sources__group">
            <p className="hp-sources__label">
              <DatabaseBackup strokeWidth={STROKE} /> Bring your data from
            </p>
            <ul className="hp-words">
              {DATA_SOURCES.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
          <div className="hp-sources__group">
            <p className="hp-sources__label">
              <Wallet strokeWidth={STROKE} /> Take payment every way India pays
            </p>
            <ul className="hp-words hp-words--pay">
              {PAYMENT_MODES.map((s, i) => {
                const Icon = PAYMENT_ICONS[i] ?? Wallet
                return (
                  <li key={s}>
                    <Icon strokeWidth={STROKE} aria-hidden="true" />
                    {s}
                  </li>
                )
              })}
            </ul>
          </div>
        </section>

        {/* ── Scroll tour ── */}
        <section id="tour" className="hp-section">
          <div className="lp-container">
            <div className="hp-intro" data-reveal>
              <Title>
                From the first scan
                <br />
                to the final rupee.
              </Title>
              <p className="hp-lead">
                Follow one sale through TruERP. As you scroll, the screen shows what each part of the app looks like for the
                people using it.
              </p>
            </div>

            <div className="hp-tour" data-tour>
              <ol className="hp-tour__steps">
                {TOUR.map((s, i) => (
                  <li key={s.title} className={`hp-step${i === 0 ? ' is-active' : ''}`} data-step>
                    <span className="hp-step__n">{i + 1}</span>
                    <div>
                      <h3>{s.title}</h3>
                      <p className="hp-step__lead">{s.lead}</p>
                      <p className="hp-step__body">{s.body}</p>
                      <ul className="hp-dots">
                        {s.bullets.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                      {/* Small screens: the screenshot sits under its own step. */}
                      <div className="hp-step__shot">
                        <BrowserFrame url={s.url}>
                          <img src={s.img} alt={s.alt} width={1600} height={1000} loading="lazy" />
                        </BrowserFrame>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="hp-tour__stage" aria-hidden="true">
                <div className="hp-tour__sticky">
                  <div className="hp-tour__frame">
                    <div className="lp-frame__bar">
                      <div className="lp-frame__dots">
                        <span />
                        <span />
                        <span />
                      </div>
                      <div className="hp-tour__urls" data-screens>
                        {TOUR.map((s, i) => (
                          <span key={s.url} className={i === 0 ? 'is-active' : ''}>
                            {s.url}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="hp-tour__screens" data-screens>
                      {TOUR.map((s, i) => (
                        <img
                          key={s.img}
                          src={s.img}
                          alt=""
                          width={1600}
                          height={1000}
                          className={i === 0 ? 'is-active' : ''}
                          loading={i === 0 ? 'eager' : 'lazy'}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="hp-tour__progress">
                    <span />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── One bill, six things done ── */}
        <section className="hp-section hp-section--tint">
          <div className="lp-container">
            <div className="hp-intro" data-reveal>
              <Title>
                One bill.
                <br />
                Six things done.
              </Title>
              <p className="hp-lead">
                Save a bill once and TruERP handles the rest: tax, stock, the customer&rsquo;s ledger, their copy of the invoice,
                loyalty points and your GST return.
              </p>
            </div>

            <div className="hp-flow" data-reveal>
              <div className="hp-flow__node hp-flow__node--in">
                <span className="hp-flow__icon">
                  <ScanBarcode strokeWidth={STROKE} />
                </span>
                <b>Counter 1</b>
                <small>INV-1043 · ₹1,239</small>
              </div>
              <div className="hp-flow__wire hp-flow__wire--1">
                <i />
              </div>
              <div className="hp-flow__core">
                <img src="/logo-reversed.svg" alt="" width={44} height={44} />
                <b>TruERP</b>
                <dl>
                  {FLOW_CHECKS.map((c, i) => (
                    <div key={c.label} style={{ '--d': `${1.1 + i * 0.35}s` } as React.CSSProperties}>
                      <dt>{c.label}</dt>
                      <dd>
                        {c.value} <Check strokeWidth={3} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className="hp-flow__wire hp-flow__wire--2">
                <i />
              </div>
              <ul className="hp-flow__outs">
                {FLOW_OUTPUTS.map((o, i) => (
                  <li key={o.label} style={{ '--d': `${2.4 + i * 0.3}s` } as React.CSSProperties}>
                    <Check strokeWidth={3} />
                    <span>
                      <b>{o.label}</b>
                      <small>{o.note}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <ol className="hp-flow__stages" data-reveal>
              {FLOW_STAGES.map((s, i) => (
                <li key={s} style={{ '--d': `${0.3 + i * 0.7}s` } as React.CSSProperties}>
                  {s}
                </li>
              ))}
            </ol>

            <div className="hp-metrics" data-reveal>
              {SAMPLE_DAY.map((m) => (
                <div key={m.label}>
                  <span>{m.label}</span>
                  <b
                    className={m.accent ? 'is-accent' : ''}
                    data-count={m.value}
                    data-prefix={m.prefix}
                    data-suffix={m.suffix}
                  >
                    {m.prefix}
                    {inr.format(m.value)}
                    {m.suffix}
                  </b>
                </div>
              ))}
            </div>
            <p className="hp-footnote">A day at one busy counter. Sample figures.</p>
          </div>
        </section>

        {/* ── Collections on WhatsApp ── */}
        <section className="hp-section">
          <div className="lp-container hp-split">
            <div className="hp-phone" aria-hidden="true" data-reveal>
              <div className="hp-phone__screen hp-wa">
                <div className="hp-wa__head">
                  <span className="hp-wa__avatar">ST</span>
                  <span>
                    <b>Sharma Traders</b>
                    <small>WhatsApp</small>
                  </span>
                </div>
                <div className="hp-wa__body">
                  <div className="hp-wa__msg hp-wa__msg--out" style={{ '--d': '.3s' } as React.CSSProperties}>
                    <span className="hp-wa__file">
                      <FileText strokeWidth={STROKE} />
                      <span>
                        <b>INV-1042.pdf</b>
                        <small>GST invoice · 84 KB</small>
                      </span>
                    </span>
                    Hi, a gentle reminder that ₹12,480 is due on INV-1042. Thank you!
                    <time>10:02 ✓✓</time>
                  </div>
                  <div className="hp-wa__msg hp-wa__msg--in" style={{ '--d': '1.1s' } as React.CSSProperties}>
                    Thanks, will pay by UPI today.
                    <time>10:15</time>
                  </div>
                  <div className="hp-wa__msg hp-wa__msg--out" style={{ '--d': '1.9s' } as React.CSSProperties}>
                    Received ₹12,480. Your account is all clear 🙏
                    <time>13:40 ✓✓</time>
                  </div>
                </div>
                <div className="hp-wa__input">
                  <span>Message</span>
                  <i />
                </div>
              </div>
            </div>

            <div>
              <div data-reveal>
                <Title>
                  Dues that don&rsquo;t
                  <br />
                  get forgotten.
                </Title>
                <p className="hp-lead">
                  Every customer has a running ledger. Send a reminder with the invoice attached in one tap, record the payment
                  when it lands, and the balance clears itself.
                </p>
              </div>
              <ul className="hp-timeline" data-reveal>
                {REMINDER_TIMELINE.map((r, i) => (
                  <li key={r.title} style={{ '--d': `${0.2 + i * 0.45}s` } as React.CSSProperties}>
                    <i className={`hp-tone--${r.tone}`} />
                    <span>
                      <b>{r.title}</b>
                      <small>{r.note}</small>
                    </span>
                    <em>{r.status}</em>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ── Features ── */}
        <section id="features" className="hp-section hp-section--tint">
          <div className="lp-container">
            <div className="hp-intro" data-reveal>
              <Title>
                Everything a business
                <br />
                runs on.
              </Title>
              <p className="hp-lead">
                Stop switching between a billing app, a stock register and an accounting package. Turn on the modules you need
                and add more as you grow.
              </p>
            </div>
            <ul className="hp-rows" data-reveal>
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <li key={title}>
                  <h3>
                    <span className="hp-rows__icon">
                      <Icon strokeWidth={STROKE} />
                    </span>
                    {title}
                  </h3>
                  <p>{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Roles ── */}
        <section className="hp-section">
          <div className="lp-container">
            <div className="hp-intro" data-reveal>
              <Title>
                Everyone sees what
                <br />
                their job needs.
              </Title>
              <p className="hp-lead">
                Role-based permissions give each person their own TruERP: a quick counter for cashiers, the full picture for
                owners.
              </p>
            </div>
            <div data-reveal>
              <RoleTabs />
            </div>
          </div>
        </section>

        {/* ── Offline + hardware ── */}
        <section className="hp-section hp-section--tint">
          <div className="lp-container hp-split hp-split--rev">
            <div>
              <div data-reveal>
                <Title>
                  Internet down?
                  <br />
                  Keep billing.
                </Title>
                <p className="hp-lead">
                  The macOS and Windows counter app keeps the POS running when the shop&rsquo;s connection drops. Bills wait on
                  the counter and sync on their own once you are back online.
                </p>
              </div>
              <ul className="hp-hw" data-reveal>
                {[
                  { icon: Laptop, t: 'Desktop counter app', b: 'macOS and Windows, with automatic updates' },
                  { icon: Printer, t: 'Thermal & A4 printers', b: '58 / 80 mm receipts, invoices and labels' },
                  { icon: Scale, t: 'Weighing scales', b: 'Live weight and weight-embedded barcodes' },
                  { icon: CloudOff, t: 'Offline queue', b: 'Bills sync once the internet is back' },
                ].map(({ icon: Icon, t, b }) => (
                  <li key={t}>
                    <span className="hp-rows__icon">
                      <Icon strokeWidth={STROKE} />
                    </span>
                    <span>
                      <b>{t}</b>
                      <small>{b}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div data-reveal>
              <OfflineDemo />
            </div>
          </div>
        </section>

        {/* ── Industries ── */}
        <section id="industries" className="hp-section hp-dark">
          <div className="lp-container">
            <div className="hp-intro" data-reveal>
              <p className="hp-eyebrow hp-eyebrow--gold">Made for your trade</p>
              <Title>Fits the way your business works.</Title>
            </div>
            <div data-reveal>
              <IndustryPicker />
            </div>
          </div>
        </section>

        {/* ── Mobile ── */}
        <section id="mobile" className="hp-section">
          <div className="lp-container hp-split hp-split--rev">
            <div data-reveal>
              <MobileAppIntro />
              <ul className="hp-rows hp-rows--compact">
                {MOBILE_APP.features.map(({ icon: Icon, title, body }) => (
                  <li key={title}>
                    <h3>
                      <span className="hp-rows__icon">
                        <Icon strokeWidth={STROKE} />
                      </span>
                      {title}
                    </h3>
                    <p>{body}</p>
                  </li>
                ))}
              </ul>
              <MobileAppStores />
            </div>
            <div className="hp-phone" aria-hidden="true" data-reveal>
              <div className="hp-phone__screen hp-app">
                <p className="hp-app__hello">Good evening · Main store</p>
                <div className="hp-app__hero">
                  <small>Sales today</small>
                  <strong data-count="48250" data-prefix="₹">
                    ₹48,250
                  </strong>
                  <span>▲ 12% vs yesterday</span>
                </div>
                <div className="hp-app__tiles">
                  <div>
                    <small>Collected</small>
                    <b>₹41,900</b>
                  </div>
                  <div>
                    <small>Dues</small>
                    <b>₹6,350</b>
                  </div>
                </div>
                <p className="hp-app__label">Recent bills</p>
                <ul className="hp-app__list">
                  {[
                    ['Sharma Traders', 'INV-1042', '₹12,480'],
                    ['Walk-in customer', 'INV-1041', '₹860'],
                    ['Green Mart', 'INV-1040', '₹5,215'],
                  ].map(([party, no, amt]) => (
                    <li key={no}>
                      <span>
                        <b>{party}</b>
                        <small>{no}</small>
                      </span>
                      <strong>{amt}</strong>
                    </li>
                  ))}
                </ul>
                <div className="hp-app__cta">+ New bill</div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Go live ── */}
        <section className="hp-section hp-section--tint">
          <div className="lp-container">
            <div className="hp-intro" data-reveal>
              <Title>
                Live across your counters
                <br />
                in 24 hours.
              </Title>
              <p className="hp-lead">No installation, no IT team. Bring your existing data and start billing right away.</p>
            </div>
            <ol className="hp-golive" data-reveal>
              {STEPS.map((s, i) => (
                <li key={s.n} style={{ '--d': `${0.15 + i * 0.25}s` } as React.CSSProperties}>
                  <span className="hp-golive__n">{i + 1}</span>
                  <em>{s.when}</em>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── FAQ ── */}
        <section id="faq" className="hp-section">
          <div className="lp-container hp-faq-wrap">
            <div data-reveal>
              <Title>Questions, answered.</Title>
              <p className="hp-lead">
                Something else on your mind? <a href="#contact">Talk to our team</a>.
              </p>
            </div>
            <div className="hp-faq" data-reveal>
              {FAQS.map((f, i) => (
                <details key={f.q} open={i === 0}>
                  <summary>
                    {f.q}
                    <ChevronDown strokeWidth={STROKE} />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── Contact ── */}
        <section id="contact" className="lp-container hp-cta-wrap">
          <div className="hp-cta" data-reveal>
            <svg className="hp-cta__mark" viewBox="-320 -320 1090 640" aria-hidden="true" focusable="false">
              <g className="hp-cta__ring hp-cta__ring--a">
                <circle r="208.5" />
              </g>
              <g className="hp-cta__ring hp-cta__ring--b">
                <circle cx="450" r="208.5" />
              </g>
            </svg>
            <p className="hp-eyebrow hp-eyebrow--gold">Get started</p>
            <h2 className="hp-display hp-display--sm">Ready to simplify your billing?</h2>
            <p className="hp-hero__lead">
              TruERP accounts are set up by our team. Get in touch and we&rsquo;ll create your workspace, import your data and have
              you billing quickly.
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
            <div className="hp-hero__ctas hp-cta__ctas">
              <a href={SUPPORT_CHANNELS[0]?.href ?? '/contact'} className="hp-btn hp-btn--gold hp-btn--lg">
                Contact our team <ArrowRight strokeWidth={STROKE} />
              </a>
              <Link href="/login" className="hp-btn hp-btn--ghost-light hp-btn--lg">
                Sign in to your account
              </Link>
            </div>
            <p className="hp-cta__note">Guided setup · Free data import · Support on call</p>
          </div>
        </section>
      </main>

      <SiteFooter />
      <WhatsAppWidget />
    </div>
  )
}
