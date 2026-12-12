import type { Metadata } from 'next'
import { Building2, Clock, MapPin } from 'lucide-react'
import LegalPage from '@/components/landing/LegalPage'
import { BUSINESS, SUPPORT_CHANNELS } from '@/components/landing/content'
import { STROKE } from '@/components/landing/icons'

export const metadata: Metadata = {
  metadataBase: new URL('https://truerp.co.in'),
  title: 'Contact Us — TruERP',
  description: 'Contact the TruERP team for sales, account setup, billing questions and support.',
}

export default function Contact() {
  const cards = [
    { icon: Building2, label: 'Business', value: `${BUSINESS.product} by ${BUSINESS.legalName}` },
    ...SUPPORT_CHANNELS.map((c) => ({ icon: c.icon, label: c.label, value: c.value, href: c.href })),
    BUSINESS.address && { icon: MapPin, label: 'Registered address', value: BUSINESS.address },
    { icon: Clock, label: 'Support hours', value: BUSINESS.hours },
  ].filter(Boolean) as { icon: typeof Clock; label: string; value: string; href?: string }[]

  return (
    <LegalPage
      eyebrow="Contact"
      title="Contact Us"
      showUpdated={false}
      intro={
        <p>
          For a new account, questions about plans and billing, refunds or help with {BUSINESS.product}, reach us on any of the
          channels below. We reply within one business day.
        </p>
      }
    >
      <div className="lp-legal__info">
        {cards.map(({ icon: Icon, label, value, href }) => (
          <div key={label} className="lp-card lp-card--flat">
            <Icon strokeWidth={STROKE} />
            <span className="lp-caption">{label}</span>
            {href ? (
              <a
                href={href}
                target={href.startsWith('http') ? '_blank' : undefined}
                rel={href.startsWith('http') ? 'noopener noreferrer' : undefined}
              >
                <strong>{value}</strong>
              </a>
            ) : (
              <strong>{value}</strong>
            )}
          </div>
        ))}
      </div>
    </LegalPage>
  )
}
