import { apiFetch } from '@/hooks/useAuth'

/** ZATCA (FATOORA) e-invoicing for Saudi VAT businesses. */

export type ZatcaEnvironment = 'developer' | 'simulation' | 'production'
export type ZatcaDocStatus = 'pending' | 'reported' | 'cleared' | 'rejected' | 'failed'

export interface ZatcaSettings {
  enabled: boolean
  environment: ZatcaEnvironment
  seller_name: string
  id_scheme: string
  id_number: string
  street: string
  building_number: string
  district: string
  city: string
  postal_code: string
  common_name: string
  serial_number: string
  branch_name: string
  invoice_types: string
  industry: string
  zero_rated_code: string
  export_code: string
  exempt_code: string
  status: 'not_onboarded' | 'onboarded' | 'failed'
  status_detail: string
  onboarded_at?: string | null
  icv: number
}

export interface ZatcaSettingsResponse {
  settings: ZatcaSettings
  available: boolean
  vat_number: string
  counts: Partial<Record<ZatcaDocStatus, number>>
}

export interface ZatcaMessage {
  type: string
  code: string
  category: string
  message: string
  status: string
}

export interface ZatcaDocument {
  id: string
  invoice_id?: string | null
  sales_return_id?: string | null
  number: string
  doc_type: '388' | '381' | '383'
  simplified: boolean
  uuid: string
  icv: number
  hash: string
  qr: string
  total: number
  vat: number
  status: ZatcaDocStatus
  messages: string
  attempts: number
  last_error: string
  submitted_at?: string | null
  created_at: string
}

export const ZATCA_ENVIRONMENTS: { value: ZatcaEnvironment; label: string; hint: string }[] = [
  { value: 'developer', label: 'Developer portal', hint: 'Free testing. Use OTP 123345; nothing reaches ZATCA records.' },
  { value: 'simulation', label: 'Simulation', hint: 'Pre-production with your real OTP from the FATOORA simulation portal.' },
  { value: 'production', label: 'Production', hint: 'Live e-invoicing. OTP from the FATOORA portal (fatoora.zatca.gov.sa).' },
]

/** VATEX exemption reason codes ZATCA accepts for 0% lines. */
export const VATEX_CODES: { code: string; label: string }[] = [
  { code: 'VATEX-SA-29', label: 'Financial services (Art. 29)' },
  { code: 'VATEX-SA-29-7', label: 'Life insurance services (Art. 29)' },
  { code: 'VATEX-SA-30', label: 'Real estate transactions (Art. 30)' },
  { code: 'VATEX-SA-32', label: 'Export of goods' },
  { code: 'VATEX-SA-33', label: 'Export of services' },
  { code: 'VATEX-SA-34-1', label: 'International transport of goods' },
  { code: 'VATEX-SA-34-2', label: 'International transport of passengers' },
  { code: 'VATEX-SA-35', label: 'Medicines and medical equipment' },
  { code: 'VATEX-SA-36', label: 'Qualifying metals' },
  { code: 'VATEX-SA-EDU', label: 'Private education to citizen' },
  { code: 'VATEX-SA-HEA', label: 'Private healthcare to citizen' },
  { code: 'VATEX-SA-MLTRY', label: 'Qualified military goods' },
]

export const ZATCA_STATUS_LABEL: Record<ZatcaDocStatus, string> = {
  pending: 'Pending submission',
  reported: 'Reported to ZATCA',
  cleared: 'Cleared by ZATCA',
  rejected: 'Rejected by ZATCA',
  failed: 'Submission failed — retrying',
}

export const ZATCA_DOC_TYPE: Record<string, string> = { '388': 'Invoice', '381': 'Credit note', '383': 'Debit note' }

async function json<T>(res: Response, fallback: string): Promise<T> {
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((body as { error?: string }).error || fallback)
  return body as T
}

const send = (path: string, method: string, body?: unknown) =>
  apiFetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })

export const getZatcaSettings = async () => json<ZatcaSettingsResponse>(await apiFetch('/zatca/settings'), 'Could not load e-invoicing settings')
export const saveZatcaSettings = async (s: Partial<ZatcaSettings>) =>
  json<ZatcaSettingsResponse>(await send('/zatca/settings', 'PUT', s), 'Could not save e-invoicing settings')
export const onboardZatca = async (otp: string) =>
  json<ZatcaSettingsResponse>(await send('/zatca/onboard', 'POST', { otp }), 'ZATCA onboarding failed')
export const resetZatca = async () => json<ZatcaSettingsResponse>(await send('/zatca/reset', 'POST'), 'Could not reset onboarding')
export const listZatcaDocuments = async (status?: string) =>
  json<ZatcaDocument[]>(await apiFetch(`/zatca/documents${status ? `?status=${status}` : ''}`), 'Could not load e-invoices')
export const retryZatcaDocument = async (id: string) =>
  json<ZatcaDocument>(await send(`/zatca/documents/${id}/retry`, 'POST'), 'Resubmission failed')
export const getInvoiceZatca = async (invoiceId: string) =>
  json<{ qr: string; document?: ZatcaDocument }>(await apiFetch(`/zatca/invoices/${invoiceId}`), 'Could not load e-invoice status')

export async function downloadZatcaXML(doc: ZatcaDocument): Promise<void> {
  const res = await apiFetch(`/zatca/documents/${doc.id}/xml`)
  if (!res.ok) throw new Error('Could not download the XML')
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = `${doc.number}.xml`
  a.click()
  URL.revokeObjectURL(url)
}

export function parseZatcaMessages(doc: ZatcaDocument): ZatcaMessage[] {
  try {
    const m = JSON.parse(doc.messages || '[]')
    return Array.isArray(m) ? m : []
  } catch {
    return []
  }
}
