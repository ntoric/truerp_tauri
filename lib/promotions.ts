import { apiFetch } from '@/hooks/useAuth'
import { parseMoney, roundMoney } from '@/lib/numbers'
import { currencyPrefix } from '@/lib/tax'

// Scheduled promotional discounts (GET /api/v1/promotions). Billing screens
// never apply them on their own: they list the promotions live for the bill
// and the biller applies the ones they want. A product promotion fills the
// line's discount percent; an invoice promotion fills the invoice discount.

export type PromotionScope = 'product' | 'invoice'
export type PromotionDiscountType = 'percent' | 'flat' | 'fixed_price'
export type PromotionRecurrence = 'none' | 'weekly' | 'monthly'

export interface Promotion {
  id: string
  name: string
  description: string
  scope: PromotionScope
  apply_to: 'all' | 'products' | 'categories'
  product_ids: string[]
  categories: string[]
  discount_type: PromotionDiscountType
  discount_value: number
  min_quantity: number
  min_amount: number
  max_discount: number
  start_date: string
  end_date: string
  recurrence: PromotionRecurrence
  weekdays: number[]
  month_days: number[]
  months: number[]
  start_time: string
  end_time: string
  is_active: boolean
  live_now?: boolean
}

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const numList = (v: unknown): number[] =>
  Array.isArray(v) ? v.map((x) => Number(x)).filter((x) => Number.isFinite(x)) : []
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : [])

export function normalizePromotion(raw: unknown): Promotion {
  const r = (raw ?? {}) as Record<string, unknown>
  const discountType = r.discount_type === 'flat' || r.discount_type === 'fixed_price' ? r.discount_type : 'percent'
  const applyTo = r.apply_to === 'products' || r.apply_to === 'categories' ? r.apply_to : 'all'
  const recurrence = r.recurrence === 'weekly' || r.recurrence === 'monthly' ? r.recurrence : 'none'
  return {
    id: String(r.id ?? ''),
    name: String(r.name ?? ''),
    description: String(r.description ?? ''),
    scope: r.scope === 'invoice' ? 'invoice' : 'product',
    apply_to: applyTo,
    product_ids: strList(r.product_ids),
    categories: strList(r.categories),
    discount_type: discountType,
    discount_value: Math.max(0, parseMoney(r.discount_value ?? 0)),
    min_quantity: Math.max(0, parseMoney(r.min_quantity ?? 0)),
    min_amount: Math.max(0, parseMoney(r.min_amount ?? 0)),
    max_discount: Math.max(0, parseMoney(r.max_discount ?? 0)),
    start_date: String(r.start_date ?? ''),
    end_date: String(r.end_date ?? ''),
    recurrence,
    weekdays: numList(r.weekdays),
    month_days: numList(r.month_days),
    months: numList(r.months),
    start_time: String(r.start_time ?? ''),
    end_time: String(r.end_time ?? ''),
    is_active: r.is_active !== false,
    live_now: r.live_now === true,
  }
}

/** Enabled promotions whose period has not ended — what billing screens need. */
export async function fetchActivePromotions(timeoutMs = 5000): Promise<Promotion[] | null> {
  try {
    const res = await apiFetch('/promotions?active=true', { timeoutMs })
    if (!res.ok) return null
    const data = await res.json()
    return Array.isArray(data?.promotions) ? data.promotions.map(normalizePromotion) : []
  } catch {
    return null
  }
}

const pad = (n: number) => String(n).padStart(2, '0')
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const localHHMM = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Whether the promotion runs at `at` (local time). Mirrors PromotionLiveAt in the backend. */
export function promotionLiveAt(p: Promotion, at: Date): boolean {
  if (!p.is_active) return false
  const day = localDay(at)
  if (p.start_date && day < p.start_date) return false
  if (p.end_date && day > p.end_date) return false
  if (p.months.length > 0 && !p.months.includes(at.getMonth() + 1)) return false
  if (p.recurrence === 'weekly' && !p.weekdays.includes(at.getDay())) return false
  if (p.recurrence === 'monthly') {
    const dom = at.getDate()
    const lastDay = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate()
    if (!p.month_days.some((d) => d === dom || (d > lastDay && dom === lastDay))) return false
  }
  if (p.start_time && p.end_time) {
    const now = localHHMM(at)
    if (p.start_time < p.end_time) {
      if (now < p.start_time || now >= p.end_time) return false
    } else if (now < p.start_time && now >= p.end_time) {
      return false
    }
  }
  return true
}

/**
 * The moment a bill dated `billDate` (YYYY-MM-DD or ISO) is evaluated at: that
 * day at the current clock time, so time-window promotions follow the clock.
 */
export function billMoment(billDate?: string | Date | null): Date {
  const now = new Date()
  if (!billDate) return now
  const raw = typeof billDate === 'string' ? billDate.slice(0, 10) : localDay(billDate)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (!m) return now
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), now.getHours(), now.getMinutes())
}

export function promotionMatchesProduct(
  p: Promotion,
  product: { id?: string | null; category?: string | null } | null | undefined
): boolean {
  if (p.scope !== 'product' || !product?.id) return false
  if (p.apply_to === 'products') return p.product_ids.includes(product.id)
  if (p.apply_to === 'categories') {
    const cat = (product.category || '').trim().toLowerCase()
    return !!cat && p.categories.some((c) => c.trim().toLowerCase() === cat)
  }
  return true
}

export interface LinePromotionResult {
  /** Discount percent to put on the line (what invoices store). */
  percent: number
  /** Rupee discount on the whole line. */
  amount: number
}

/**
 * The discount a product promotion grants on a line of `quantity` units at
 * `unitPrice`, or null when the line does not qualify (below the minimum
 * quantity, no price, or nothing to take off).
 */
export function computeLinePromotion(p: Promotion, unitPrice: number, quantity: number): LinePromotionResult | null {
  const price = Number(unitPrice) || 0
  const qty = Number(quantity) || 0
  if (p.scope !== 'product' || price <= 0 || qty <= 0) return null
  if (p.min_quantity > 0 && qty < p.min_quantity) return null
  let perUnit = 0
  if (p.discount_type === 'percent') perUnit = price * (Math.min(p.discount_value, 100) / 100)
  else if (p.discount_type === 'flat') perUnit = Math.min(price, p.discount_value)
  else perUnit = Math.max(0, price - p.discount_value)
  let amount = perUnit * qty
  if (p.max_discount > 0) amount = Math.min(amount, p.max_discount)
  if (amount <= 0.000001) return null
  const percent = Math.round(((amount / (price * qty)) * 100) * 1e6) / 1e6
  return { percent, amount: roundMoney(amount) }
}

/** Invoice-level discount a promotion grants on a bill of `billAmount`, 0 when not eligible. */
export function computeInvoicePromotion(p: Promotion, billAmount: number): number {
  const base = Number(billAmount) || 0
  if (p.scope !== 'invoice' || base <= 0) return 0
  if (p.min_amount > 0 && base < p.min_amount) return 0
  let amount =
    p.discount_type === 'percent' ? base * (Math.min(p.discount_value, 100) / 100) : Math.min(base, p.discount_value)
  if (p.max_discount > 0) amount = Math.min(amount, p.max_discount)
  return roundMoney(Math.max(0, amount))
}

/** Short label of what the promotion gives, e.g. "10% off", "₹5 off / unit", "₹49 / unit". */
export function describePromotionOffer(p: Promotion, currency = currencyPrefix()): string {
  const v = p.discount_value
  let text: string
  if (p.discount_type === 'percent') text = `${v}% off`
  else if (p.discount_type === 'fixed_price') text = `${currency}${v} / unit`
  else text = p.scope === 'product' ? `${currency}${v} off / unit` : `${currency}${v} off`
  if (p.max_discount > 0) text += ` (max ${currency}${p.max_discount})`
  if (p.scope === 'product' && p.min_quantity > 0) text += ` · min qty ${p.min_quantity}`
  if (p.scope === 'invoice' && p.min_amount > 0) text += ` · on bills ≥ ${currency}${p.min_amount}`
  return text
}

/** Human description of when the promotion runs. */
export function describePromotionSchedule(p: Promotion): string {
  const parts: string[] = []
  if (p.start_date && p.end_date) parts.push(`${p.start_date} → ${p.end_date}`)
  else if (p.start_date) parts.push(`from ${p.start_date}`)
  else if (p.end_date) parts.push(`until ${p.end_date}`)
  if (p.recurrence === 'weekly') {
    parts.push(`every ${[...p.weekdays].sort((a, b) => a - b).map((d) => WEEKDAY_LABELS[d]).join(', ')}`)
  } else if (p.recurrence === 'monthly') {
    parts.push(`monthly on day ${[...p.month_days].sort((a, b) => a - b).join(', ')}`)
  } else if (!p.start_date && !p.end_date) {
    parts.push('every day')
  }
  if (p.months.length > 0 && p.months.length < 12) {
    parts.push(`in ${[...p.months].sort((a, b) => a - b).map((m) => MONTH_LABELS[m - 1]).join(', ')}`)
  }
  if (p.start_time && p.end_time) parts.push(`${p.start_time}–${p.end_time}`)
  return parts.join(' · ')
}

/** Target description for product promotions. */
export function describePromotionTarget(p: Promotion): string {
  if (p.scope === 'invoice') return 'Whole bill'
  if (p.apply_to === 'products') return `${p.product_ids.length} product${p.product_ids.length === 1 ? '' : 's'}`
  if (p.apply_to === 'categories') return `Categories: ${p.categories.join(', ')}`
  return 'All products'
}

/**
 * The best (largest discount) live product promotion for a line, with its
 * result, or null.
 */
export function bestLinePromotion(
  promotions: Promotion[],
  product: { id?: string | null; category?: string | null } | null | undefined,
  unitPrice: number,
  quantity: number
): { promotion: Promotion; result: LinePromotionResult } | null {
  let best: { promotion: Promotion; result: LinePromotionResult } | null = null
  for (const p of promotions) {
    if (!promotionMatchesProduct(p, product)) continue
    const result = computeLinePromotion(p, unitPrice, quantity)
    if (result && (!best || result.amount > best.result.amount)) best = { promotion: p, result }
  }
  return best
}
