import { apiFetch } from '@/hooks/useAuth'
import type { ChannelStatus, MarketingChannel, Placeholder } from '@/lib/marketing'

/**
 * Settings → Customer Messaging → Scheduled messages: custom reminders and
 * notices sent once or on a repeating schedule to parties, staff, app users
 * and extra contacts over the store's WhatsApp, Telegram, email and SMS.
 * Backend: /api/v1/settings/scheduled-messages (controllers/scheduled_messages.go).
 */

export type Frequency = 'once' | 'daily' | 'weekly' | 'monthly'
export type PartyAudience =
  | 'none'
  | 'all_customers'
  | 'all_vendors'
  | 'all_parties'
  | 'category'
  | 'customers_due'
  | 'vendors_due'
  | 'specific'

export const PARTY_AUDIENCES: { value: PartyAudience; label: string }[] = [
  { value: 'none', label: 'No parties' },
  { value: 'customers_due', label: 'Customers with balance due' },
  { value: 'vendors_due', label: 'Vendors we owe' },
  { value: 'all_customers', label: 'All customers' },
  { value: 'all_vendors', label: 'All vendors' },
  { value: 'all_parties', label: 'All parties' },
  { value: 'category', label: 'Party category' },
  { value: 'specific', label: 'Selected parties' },
]

export const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: 'once', label: 'Once' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
]

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export interface ScheduledMessage {
  id: string
  name: string
  channels: string // comma separated
  message: string
  sms_message: string
  email_subject: string
  email_body: string
  wa_template_name: string
  wa_language: string
  wa_variables: string // JSON array
  party_audience: PartyAudience
  party_category: string
  party_ids: string // JSON array
  all_staff: boolean
  staff_ids: string // JSON array
  user_ids: string // JSON array
  extra_contacts: string
  frequency: Frequency
  run_at: string | null
  send_time: string
  weekdays: string // "1,5"
  month_day: number
  start_date: string
  end_date: string
  status: 'active' | 'paused' | 'completed'
  next_run_at: string | null
  running: boolean
  last_run_at: string | null
  last_status: '' | 'sent' | 'partial' | 'failed'
  last_error: string
  last_sent: number
  last_failed: number
  last_skipped: number
  run_count: number
  created_at: string
}

export interface ScheduledMessageForm {
  name: string
  channels: MarketingChannel[]
  message: string
  sms_message: string
  email_subject: string
  email_body: string
  wa_template_name: string
  wa_language: string
  wa_variables: string[]
  party_audience: PartyAudience
  party_category: string
  party_ids: string[]
  all_staff: boolean
  staff_ids: string[]
  user_ids: string[]
  extra_contacts: string
  frequency: Frequency
  run_at: string // datetime-local value (browser time)
  send_time: string
  weekdays: number[]
  month_day: number
  start_date: string
  end_date: string
  active: boolean
}

export interface PartyOption {
  id: string
  name: string
  phone: string
  email: string
  party_type: string
  category: string
  balance: number
  telegram: boolean
}

export interface PersonOption {
  id: string
  name: string
  phone: string
  email: string
  role?: string
}

export interface ScheduledMessageOptions {
  channels: ChannelStatus[]
  placeholders: Placeholder[]
  parties: PartyOption[]
  categories: string[]
  staff: PersonOption[]
  users: PersonOption[]
  timezone: string
  timezone_set: boolean
  now: string
}

export interface ScheduledMessagePreview {
  total: number
  by_kind: Record<string, number>
  reachable: Partial<Record<MarketingChannel, number>>
  sample: string[]
  upcoming: string[] | null
}

export interface ScheduledMessageDelivery {
  id: string
  run_id: string
  recipient_kind: 'party' | 'staff' | 'user' | 'contact'
  recipient_name: string
  channel: MarketingChannel
  recipient: string
  status: 'sent' | 'failed' | 'skipped'
  error: string
  created_at: string
}

// ---------------------------------------------------------------------------
// Generic WhatsApp template
// ---------------------------------------------------------------------------

/**
 * A general-purpose Utility template that carries any reminder text in {{3}},
 * so one approved template covers every scheduled message. Submit it once in
 * Meta Business Manager (or the Fast2SMS / Twilio console).
 */
export const GENERIC_REMINDER_TEMPLATE = {
  name: 'custom_reminder',
  category: 'UTILITY',
  language: 'en',
  languageLabel: 'English',
  /** Static text: header variables are not filled by the sender. */
  header: 'Reminder',
  body:
    'Hello {{1}},\n\n' +
    'This is a reminder from {{2}}:\n\n' +
    '{{3}}\n\n' +
    'For any questions, please call us on {{4}}.\n' +
    'Thank you!',
  footer: 'This is an automated message.',
  samples: ['Asha', 'Sharma Stores', 'Your payment of Rs 1,250.00 is due on 20 Dec 2026.', '98000 11111'],
  /** Variable mapping filled into the form by "Use this template". */
  variables: ['{{name}}', '{{store_name}}', '{{message}}', '{{store_phone}}'],
} as const

export function genericTemplateAsText(): string {
  const t = GENERIC_REMINDER_TEMPLATE
  return [
    `Template name: ${t.name}`,
    `Category: ${t.category}`,
    `Language: ${t.languageLabel} (${t.language})`,
    '',
    `Header (text): ${t.header}`,
    '',
    'Body:',
    t.body,
    '',
    'Body samples:',
    ...t.samples.map((s, i) => `  {{${i + 1}}}: ${s}`),
    '',
    `Footer: ${t.footer}`,
  ].join('\n')
}

// ---------------------------------------------------------------------------
// Form helpers
// ---------------------------------------------------------------------------

const parseIDs = (s: string): string[] => {
  try {
    const v = JSON.parse(s || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** ISO → value for <input type="datetime-local"> in browser time. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function emptyForm(): ScheduledMessageForm {
  const inAnHour = new Date(Date.now() + 60 * 60 * 1000)
  inAnHour.setMinutes(0, 0, 0)
  return {
    name: '',
    channels: ['whatsapp'],
    message: '',
    sms_message: '',
    email_subject: '',
    email_body: '',
    wa_template_name: '',
    wa_language: 'en',
    wa_variables: [],
    party_audience: 'customers_due',
    party_category: '',
    party_ids: [],
    all_staff: false,
    staff_ids: [],
    user_ids: [],
    extra_contacts: '',
    frequency: 'once',
    run_at: toLocalInput(inAnHour.toISOString()),
    send_time: '09:00',
    weekdays: [1],
    month_day: 1,
    start_date: '',
    end_date: '',
    active: true,
  }
}

export function formFromMessage(m: ScheduledMessage): ScheduledMessageForm {
  let vars: string[] = []
  try {
    const v = JSON.parse(m.wa_variables || '[]')
    if (Array.isArray(v)) vars = v
  } catch {
    // keep empty
  }
  return {
    name: m.name,
    channels: (m.channels || '').split(',').filter(Boolean) as MarketingChannel[],
    message: m.message,
    sms_message: m.sms_message,
    email_subject: m.email_subject,
    email_body: m.email_body,
    wa_template_name: m.wa_template_name,
    wa_language: m.wa_language || 'en',
    wa_variables: vars,
    party_audience: m.party_audience || 'none',
    party_category: m.party_category,
    party_ids: parseIDs(m.party_ids),
    all_staff: m.all_staff,
    staff_ids: parseIDs(m.staff_ids),
    user_ids: parseIDs(m.user_ids),
    extra_contacts: m.extra_contacts,
    frequency: m.frequency || 'once',
    run_at: toLocalInput(m.run_at) || emptyForm().run_at,
    send_time: m.send_time || '09:00',
    weekdays: (m.weekdays || '')
      .split(',')
      .filter((x) => x !== '')
      .map(Number),
    month_day: m.month_day || 1,
    start_date: m.start_date,
    end_date: m.end_date,
    active: m.status !== 'paused',
  }
}

/** Request body: datetime-local → ISO; unused fields are left to the server. */
function payload(f: ScheduledMessageForm) {
  return {
    ...f,
    run_at: f.frequency === 'once' && f.run_at ? new Date(f.run_at).toISOString() : null,
  }
}

/** Human-readable schedule, e.g. "Every Mon, Fri at 18:30". */
export function describeSchedule(m: Pick<ScheduledMessage, 'frequency' | 'run_at' | 'send_time' | 'weekdays' | 'month_day' | 'end_date'>): string {
  switch (m.frequency) {
    case 'daily':
      return `Every day at ${m.send_time}${m.end_date ? ` until ${m.end_date}` : ''}`
    case 'weekly': {
      const days = (m.weekdays || '')
        .split(',')
        .filter((x) => x !== '')
        .map((d) => WEEKDAYS[Number(d)])
        .join(', ')
      return `Every ${days || '—'} at ${m.send_time}${m.end_date ? ` until ${m.end_date}` : ''}`
    }
    case 'monthly':
      return `Monthly on day ${m.month_day} at ${m.send_time}${m.end_date ? ` until ${m.end_date}` : ''}`
    default:
      return m.run_at ? `Once on ${new Date(m.run_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Once'
  }
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(`/settings/scheduled-messages${path}`, init)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`)
  return body as T
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})

export const scheduledMessagesApi = {
  list: () => call<{ messages: ScheduledMessage[] }>(''),
  options: () => call<ScheduledMessageOptions>('/options'),
  create: (f: ScheduledMessageForm) => call<ScheduledMessage>('', json('POST', payload(f))),
  update: (id: string, f: ScheduledMessageForm) => call<ScheduledMessage>(`/${id}`, json('PUT', payload(f))),
  setActive: (id: string, active: boolean) => call<ScheduledMessage>(`/${id}/active`, json('PUT', { active })),
  remove: (id: string) => call<{ message: string }>(`/${id}`, { method: 'DELETE' }),
  sendNow: (id: string) => call<{ message: string; run_id: string }>(`/${id}/send-now`, json('POST')),
  preview: (f: ScheduledMessageForm) => call<ScheduledMessagePreview>('/preview', json('POST', payload(f))),
  deliveries: (id: string) =>
    call<{ deliveries: ScheduledMessageDelivery[]; message: ScheduledMessage }>(`/${id}/deliveries`),
}
