import type { Metadata } from 'next'
import Link from 'next/link'
import LegalPage from '@/components/landing/LegalPage'
import { BUSINESS } from '@/components/landing/content'

export const metadata: Metadata = {
  metadataBase: new URL('https://truerp.co.in'),
  title: 'Refunds & Cancellations — TruERP',
  description: 'How to cancel a TruERP subscription, and when payments are refunded.',
}

const { legalName: CO, product: P } = BUSINESS

export default function RefundPolicy() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Refunds & Cancellations"
      intro={
        <p>
          This policy explains how to cancel a {P} subscription and when we refund a payment. It applies to all payments made to{' '}
          {CO} for {P}.
        </p>
      }
      sections={[
        {
          title: 'Cancelling your subscription',
          body: (
            <ul>
              <li>
                You can cancel at any time by contacting us through the <Link href="/contact">Contact Us</Link> page from your
                registered phone number or email address.
              </li>
              <li>Cancellation stops the next renewal. Your workspace stays fully usable until the end of the period you have already paid for.</li>
              <li>After the paid period ends, you can still export your data for 30 days before the workspace is deleted.</li>
            </ul>
          ),
        },
        {
          title: 'Refunds',
          body: (
            <>
              <p>
                Subscription fees are non-refundable. We do not give full or partial refunds for unused time, for cancelling partway
                through a plan period, or for features you chose not to use.
              </p>
              <p>We will, however, refund the following in full:</p>
              <ul>
                <li>A duplicate payment for the same invoice or plan period.</li>
                <li>A payment that was debited from your account but not received by us, or failed to activate your plan.</li>
                <li>Any amount charged in error by us.</li>
              </ul>
            </>
          ),
        },
        {
          title: 'How to request a refund',
          body: (
            <p>
              Contact us within 30 days of the payment with your business name, the payment date, the amount and the transaction ID.
              We will review the request and reply within 3 business days.
            </p>
          ),
        },
        {
          title: 'Refund timelines',
          body: (
            <p>
              Approved refunds are issued to the original payment method within 5–7 business days. Depending on your bank, it may
              take a few more days for the amount to appear in your account.
            </p>
          ),
        },
        {
          title: 'Suspension by us',
          body: (
            <p>
              If we suspend or close an account because it broke our <Link href="/terms">Terms &amp; Conditions</Link>, no refund is
              given for the remaining period. If we discontinue {P} entirely, we will refund the unused part of any prepaid plan.
            </p>
          ),
        },
      ]}
    />
  )
}
