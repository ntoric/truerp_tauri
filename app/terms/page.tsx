import type { Metadata } from 'next'
import Link from 'next/link'
import LegalPage from '@/components/landing/LegalPage'
import { BUSINESS } from '@/components/landing/content'

export const metadata: Metadata = {
  metadataBase: new URL('https://truerp.co.in'),
  title: 'Terms & Conditions — TruERP',
  description: `Terms and conditions for using TruERP, GST billing, POS and inventory software by ${BUSINESS.legalName}.`,
}

const { legalName: CO, product: P } = BUSINESS

export default function Terms() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Terms & Conditions"
      intro={
        <p>
          These terms govern your use of {P}, the billing, point-of-sale, inventory and accounting software operated by {CO}{' '}
          (“we”, “us”). By creating an account, paying for a plan or using {P}, you agree to these terms.
        </p>
      }
      sections={[
        {
          title: 'The service',
          body: (
            <p>
              {P} is a software-as-a-service product available on the web at {BUSINESS.website}, as desktop apps for Windows and
              macOS, and as mobile apps. It lets businesses create GST invoices, run a POS counter, manage stock, keep accounts and
              related records. Features available to you depend on your plan.
            </p>
          ),
        },
        {
          title: 'Accounts',
          body: (
            <ul>
              <li>Accounts are created by our support team for a business. You must give us accurate business details, including your GSTIN where applicable.</li>
              <li>You are responsible for keeping login credentials safe and for everything done by users you add to your workspace.</li>
              <li>Tell us right away if you think your account has been accessed without permission.</li>
            </ul>
          ),
        },
        {
          title: 'Plans, pricing and payment',
          body: (
            <ul>
              <li>
                Prices are in Indian Rupees (INR). The Standard plan costs ₹3,999
                per year; Custom plans are quoted individually. GST is charged extra at the applicable rate.
              </li>
              <li>Subscriptions are billed in advance for the plan period. Payments are processed by our payment partners; we do not store your card or bank details.</li>
              <li>Plans renew at the end of each period unless cancelled before the renewal date. We will tell you before any price change takes effect, and it applies from your next renewal.</li>
              <li>If a payment fails or is not made, we may suspend access to the workspace after notice until the dues are cleared.</li>
            </ul>
          ),
        },
        {
          title: 'Cancellations and refunds',
          body: (
            <p>
              Cancellation and refunds are covered by our <Link href="/refund-policy">Refunds &amp; Cancellations policy</Link>, which
              forms part of these terms.
            </p>
          ),
        },
        {
          title: 'Your data',
          body: (
            <ul>
              <li>You own the business data you enter in {P}. We process it only to provide the service, as described in our <Link href="/privacy-policy">Privacy Policy</Link>.</li>
              <li>You can export your data at any time while your account is active. After an account is closed, we keep data for 30 days so it can be exported, then delete it, except where the law requires us to keep it longer.</li>
              <li>You are responsible for the accuracy of invoices, tax figures and filings made using {P}. {P} prepares reports to help you; it does not replace advice from your chartered accountant.</li>
            </ul>
          ),
        },
        {
          title: 'Acceptable use',
          body: (
            <p>
              You agree not to use {P} for any unlawful purpose, to issue fake or fraudulent invoices, to attempt to access other
              customers’ data, to disrupt or reverse-engineer the service, or to resell it without our written consent. We may
              suspend accounts that break these rules.
            </p>
          ),
        },
        {
          title: 'Availability and support',
          body: (
            <p>
              We work to keep {P} available at all times and take daily backups, but the service may be briefly unavailable for
              maintenance or for reasons outside our control. Support is available through the channels on our{' '}
              <Link href="/contact">Contact Us</Link> page during {BUSINESS.hours}.
            </p>
          ),
        },
        {
          title: 'Limitation of liability',
          body: (
            <p>
              {P} is provided “as is”. To the extent permitted by law, {CO} is not liable for indirect or consequential losses,
              including loss of profits or data, arising from your use of the service. Our total liability for any claim is limited
              to the amount you paid us for the service in the 12 months before the claim.
            </p>
          ),
        },
        {
          title: 'Changes to these terms',
          body: (
            <p>
              We may update these terms from time to time. The updated version will be posted on this page with a new “last updated”
              date. Continuing to use {P} after a change means you accept the updated terms.
            </p>
          ),
        },
        {
          title: 'Governing law',
          body: (
            <p>
              These terms are governed by the laws of India. Any dispute will be subject to the exclusive jurisdiction of the courts
              where {CO} has its registered office.
            </p>
          ),
        },
        {
          title: 'Contact',
          body: (
            <p>
              Questions about these terms can be sent to us through the <Link href="/contact">Contact Us</Link> page.
            </p>
          ),
        },
      ]}
    />
  )
}
