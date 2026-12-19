/**
 * Arabic for bilingual invoices: label translations, the language rule and
 * the total in Arabic words. Mirrors backend/controllers/invoice_bilingual.go
 * and backend/arabic/words.go so the settings preview matches the PDF.
 */
import type { ActiveTax } from '@/lib/tax'
import type { InvoiceLanguage } from '@/lib/invoiceTemplateSettings'

export const INVOICE_ARABIC_LABELS: Record<string, string> = {
  'TAX INVOICE': 'فاتورة ضريبية',
  'BILL OF SUPPLY': 'فاتورة توريد',
  'ORIGINAL FOR RECIPIENT': 'أصل للمستلم',
  'BILL TO': 'فاتورة إلى',
  'Invoice No.': 'رقم الفاتورة',
  'Invoice Date': 'تاريخ الفاتورة',
  'Due Date': 'تاريخ الاستحقاق',
  Mobile: 'الجوال',
  GSTIN: 'الرقم الضريبي',
  ITEMS: 'الصنف',
  HSN: 'الرمز',
  BATCH: 'الدفعة',
  'QTY.': 'الكمية',
  RATE: 'السعر',
  'DISC.': 'الخصم',
  TAX: 'الضريبة',
  AMOUNT: 'المبلغ',
  Notes: 'ملاحظات',
  'Terms and Conditions': 'الشروط والأحكام',
  Subtotal: 'المجموع الفرعي',
  'Taxable Amount': 'المبلغ الخاضع للضريبة',
  'Total Amount': 'المبلغ الإجمالي',
  'Received Amount': 'المبلغ المستلم',
  Balance: 'الرصيد المستحق',
  'Previous Balance': 'الرصيد السابق',
  'Current Balance': 'الرصيد الحالي',
  'Total Amount (in words)': 'المبلغ الإجمالي كتابة',
}

export function arabicLabel(en: string): string {
  return INVOICE_ARABIC_LABELS[en] ?? ''
}

/** Same rule as the backend: "auto" is bilingual for Saudi VAT only. */
export function isBilingualInvoice(language: InvoiceLanguage | undefined, tax: ActiveTax): boolean {
  if (language === 'en_ar') return true
  if (language === 'en') return false
  return tax.regime === 'vat' && tax.country.toUpperCase() === 'SA'
}

const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة']
const TENS = ['', 'عشرة', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون']
const HUNDREDS = ['', 'مائة', 'مئتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة']

const joinAnd = (parts: string[]) => parts.join(' و')

function below100(n: number): string {
  if (n <= 0) return ''
  if (n <= 10) return ONES[n]
  if (n === 11) return 'أحد عشر'
  if (n === 12) return 'اثنا عشر'
  if (n < 20) return `${ONES[n - 10]} عشر`
  const t = Math.floor(n / 10)
  return n % 10 === 0 ? TENS[t] : `${ONES[n % 10]} و${TENS[t]}`
}

function below1000(n: number): string {
  const parts: string[] = []
  const h = Math.floor(n / 100)
  if (h > 0) parts.push(HUNDREDS[h])
  const r = below100(n % 100)
  if (r) parts.push(r)
  return joinAnd(parts)
}

function scaleWords(c: number, one: string, two: string, plural: string): string {
  const last = c % 100
  if (c === 1) return one
  if (c === 2) return two
  if (c > 100 && (last === 1 || last === 2)) return `${below1000(c - last)} و${last === 2 ? two : one}`
  if (last >= 3 && last <= 10) return `${below1000(c)} ${plural}`
  return `${below1000(c)} ${one}`
}

/** Whole number in Arabic words (masculine counted noun). */
export function arabicNumberWords(n: number): string {
  n = Math.floor(Math.abs(n))
  if (n === 0) return 'صفر'
  const parts: string[] = []
  const scales: [number, string, string, string][] = [
    [1_000_000_000, 'مليار', 'ملياران', 'مليارات'],
    [1_000_000, 'مليون', 'مليونان', 'ملايين'],
    [1_000, 'ألف', 'ألفان', 'آلاف'],
  ]
  for (const [div, one, two, plural] of scales) {
    const c = Math.floor(n / div)
    if (c > 0) {
      parts.push(c >= 1000 ? `${arabicNumberWords(c)} ${one}` : scaleWords(c, one, two, plural))
      n %= div
    }
  }
  const r = below1000(n)
  if (r) parts.push(r)
  return joinAnd(parts)
}

const CURRENCY_UNITS: Record<string, { major: string; minor: string; per: number }> = {
  SAR: { major: 'ريال سعودي', minor: 'هللة', per: 100 },
  AED: { major: 'درهم إماراتي', minor: 'فلس', per: 100 },
  OMR: { major: 'ريال عماني', minor: 'بيسة', per: 1000 },
  BHD: { major: 'دينار بحريني', minor: 'فلس', per: 1000 },
  INR: { major: 'روبية هندية', minor: 'بيسة', per: 100 },
}

/** "فقط ألف ومائة وخمسون ريال سعودي لا غير" */
export function arabicAmountWords(amount: number, currency: string): string {
  const u = CURRENCY_UNITS[currency.toUpperCase()] ?? CURRENCY_UNITS.INR
  const scaled = Math.round(Math.abs(amount) * u.per)
  const major = Math.floor(scaled / u.per)
  const minor = scaled % u.per
  const parts: string[] = []
  if (major > 0 || minor === 0) parts.push(`${arabicNumberWords(major)} ${u.major}`)
  if (minor > 0) parts.push(`${arabicNumberWords(minor)} ${u.minor}`)
  return `فقط ${joinAnd(parts)} لا غير`
}
