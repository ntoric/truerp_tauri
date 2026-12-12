import type { Metadata } from 'next'
import Link from 'next/link'
import LegalPage from '@/components/landing/LegalPage'
import { BUSINESS } from '@/components/landing/content'

export const metadata: Metadata = {
  metadataBase: new URL('https://truerp.co.in'),
  title: 'Privacy Policy — TruERP',
  description: 'What data TruERP collects, how it is used and how it is protected.',
}

const { legalName: CO, product: P } = BUSINESS

export default function PrivacyPolicy() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Privacy Policy"
      intro={
        <p>
          This policy explains what information {CO} collects when you use {P}, how we use it and the choices you have.
        </p>
      }
      sections={[
        {
          title: 'Information we collect',
          body: (
            <ul>
              <li><strong>Account details:</strong> your name, business name, GSTIN, address, phone number and email address.</li>
              <li><strong>Business data:</strong> the invoices, products, parties, stock, staff and accounting records you enter in {P}.</li>
              <li><strong>Usage data:</strong> device and browser details, IP address, and logs of sign-ins and changes, used for security and troubleshooting.</li>
              <li><strong>Payment data:</strong> payments are processed by our payment partners. We receive the payment status and transaction ID, not your card or bank details.</li>
            </ul>
          ),
        },
        {
          title: 'How we use it',
          body: (
            <ul>
              <li>To provide, maintain and support the service.</li>
              <li>To send invoices, receipts and service messages, including on WhatsApp, SMS or email when you turn those features on.</li>
              <li>To keep your account secure and prevent fraud.</li>
              <li>To meet our legal and tax obligations.</li>
            </ul>
          ),
        },
        {
          title: 'Sharing',
          body: (
            <p>
              We do not sell your data. We share it only with service providers that help us run {P} (such as hosting, messaging and
              payment providers), under confidentiality obligations, or when the law requires us to.
            </p>
          ),
        },
        {
          title: 'Security and retention',
          body: (
            <p>
              Each workspace is isolated, connections are encrypted, staff access is controlled by roles and sensitive changes are
              recorded in an audit log. We keep your data while your account is active and for 30 days after it closes, unless the
              law requires a longer period.
            </p>
          ),
        },
        {
          title: 'Your choices',
          body: (
            <p>
              You can view, correct and export your data from within {P} at any time. To close your account or ask us to delete your
              data, contact us through the <Link href="/contact">Contact Us</Link> page.
            </p>
          ),
        },
        {
          title: 'Changes',
          body: <p>We may update this policy; the current version is always posted on this page.</p>,
        },
      ]}
    />
  )
}
