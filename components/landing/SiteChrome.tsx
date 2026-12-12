import Link from 'next/link'
import { Menu } from 'lucide-react'
import { NAV, SHOW_PRICING } from './content'
import DownloadsLink from './DownloadsLink'
import { STROKE } from './icons'

// Header and footer shared by the public pages. Section links are anchors on
// the home page, so other pages pass home="/".

function Logo() {
  return (
    <span className="lp-logo" role="img" aria-label="TruERP">
      <img src="/logo.svg" alt="" aria-hidden="true" width={36} height={36} />
      <span aria-hidden="true">
        Tru<b>ERP</b>
      </span>
    </span>
  )
}

export function SiteHeader({ home = '' }: { home?: string }) {
  const anchor = (hash: string) => `${home}${hash}`
  return (
    <header className="lp-navwrap">
      <div className="lp-container">
        <div className="lp-nav">
          {/* A full page load, so the home page's signed-in check runs. */}
          <a href="/" aria-label="TruERP home">
            <Logo />
          </a>
          <nav className="lp-nav__links" aria-label="Main">
            {NAV.map((n) => (
              <a key={n.href} href={anchor(n.href)} className="lp-nav__link">
                {n.label}
              </a>
            ))}
            <DownloadsLink className="lp-nav__link">Downloads</DownloadsLink>
          </nav>
          <div className="lp-nav__actions">
            <Link href="/login" className="lp-btn lp-btn--ghost">
              Sign in
            </Link>
            <a href={anchor('#contact')} className="lp-btn lp-btn--primary">
              Contact support
            </a>
            <details className="lp-nav__toggle">
              <summary className="lp-btn lp-btn--secondary lp-btn--sm" aria-label="Open menu">
                <Menu strokeWidth={STROKE} />
              </summary>
              <div className="lp-nav__menu">
                {NAV.map((n) => (
                  <a key={n.href} href={anchor(n.href)} className="lp-nav__link">
                    {n.label}
                  </a>
                ))}
                <DownloadsLink className="lp-nav__link">Downloads</DownloadsLink>
                <Link href="/login" className="lp-nav__link">
                  Sign in
                </Link>
                <a href={anchor('#contact')} className="lp-btn lp-btn--primary lp-btn--block" style={{ marginTop: 8 }}>
                  Contact support
                </a>
              </div>
            </details>
          </div>
        </div>
      </div>
    </header>
  )
}

export function SiteFooter({ home = '' }: { home?: string }) {
  const anchor = (hash: string) => `${home}${hash}`
  return (
    <footer className="lp-footer">
      <div className="lp-container">
        <div className="lp-footer__grid">
          <div className="lp-footer__brand">
            <Logo />
            <p>GST billing, POS, inventory, HR and accounting software for Indian businesses.</p>
            <span className="lp-footer__by">
              A product by <img src="/brand/gooseroot-logo-white.svg" alt="Gooseroot" />
            </span>
          </div>
          <FooterCol
            title="Product"
            links={[
              [anchor('#features'), 'Features'],
              [anchor('#product'), 'Product tour'],
              ...(SHOW_PRICING ? [[anchor('#pricing'), 'Pricing'] as [string, string]] : []),
              ['/downloads', 'Downloads'],
              [anchor('#faq'), 'FAQ'],
            ]}
          />
          <FooterCol
            title="Solutions"
            links={[
              [anchor('#industries'), 'Retail & grocery'],
              [anchor('#industries'), 'Wholesale & distribution'],
              [anchor('#industries'), 'Pharmacy'],
              [anchor('#industries'), 'Multi-outlet chains'],
            ]}
          />
          <FooterCol
            title="Account"
            links={[
              ['/contact', 'Contact us'],
              ['/login', 'Sign in'],
              ['/forgot-password', 'Reset password'],
            ]}
          />
          <FooterCol
            title="Legal"
            links={[
              ['/terms', 'Terms & Conditions'],
              ['/refund-policy', 'Refunds & Cancellations'],
              ['/privacy-policy', 'Privacy Policy'],
            ]}
          />
        </div>
        <div className="lp-footer__bottom">
          <span>© {new Date().getFullYear()} TruERP by Gooseroot. All rights reserved.</span>
          <span>Made in India, for Indian businesses</span>
        </div>
      </div>
    </footer>
  )
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <h4>{title}</h4>
      <ul>
        {links.map(([href, label]) => (
          <li key={label}>
            {href.includes('#') ? (
              <a href={href}>{label}</a>
            ) : href === '/downloads' ? (
              <DownloadsLink>{label}</DownloadsLink>
            ) : (
              <Link href={href}>{label}</Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
