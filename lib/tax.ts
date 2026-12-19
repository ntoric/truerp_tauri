/**
 * Client side of the Tax module. Mirrors backend/tax (the engine) so forms
 * show the same totals the server will save; the server stays authoritative.
 *
 * Regimes:
 *  - none: historical tax-free billing (the default for every store)
 *  - gst:  India GST — CGST+SGST intra-state, IGST inter-state, cess;
 *          composition dealers issue bills of supply without tax
 *  - vat:  GCC VAT (UAE first) — one standard rate per country, line
 *          categories for zero-rated / exempt / out-of-scope supplies
 */

export type TaxRegime = 'none' | 'gst' | 'vat'
export type GstScheme = 'regular' | 'composition'
export type VatCategory = 'standard' | 'zero_rated' | 'export' | 'exempt' | 'out_of_scope'

export interface TaxRegion {
  code: string
  name: string
}

export interface TaxProfile {
  country: string
  name: string
  currency: string
  standard_rate: number
  tax_label: string
  number_label: string
  number_hint: string
  regions?: TaxRegion[]
  region_label?: string
  return_form?: string
  /** KSA: VAT rounded once per rate on the document total (ZATCA). */
  document_vat_rounding?: boolean
}

export interface TaxSettings {
  regime: TaxRegime
  gst_scheme: GstScheme
  composition_category: string
  composition_from?: string | null
  country: string
  vat_number: string
  region: string
  vat_rate: number
  effective_from?: string | null
  updated_by?: string
  updated_at?: string
}

export interface TaxSettingsResponse {
  settings: TaxSettings
  currency: string
  currency_symbol: string
  tax_label: string
  number_label: string
  standard_rate: number
  profile?: TaxProfile
  profiles: TaxProfile[]
  composition_rates: Record<string, number>
  business_gstin: string
  business_state_code: string
}

export const VAT_CATEGORIES: { value: VatCategory; label: string; hint: string }[] = [
  { value: 'standard', label: 'Standard rated', hint: 'Charged at the standard VAT rate' },
  { value: 'zero_rated', label: 'Zero rated (0%)', hint: 'Domestic zero-rated supplies: some health, education, international transport' },
  { value: 'export', label: 'Export (0%)', hint: 'Goods or services exported outside the country; reported separately on KSA, Bahrain and Oman returns' },
  { value: 'exempt', label: 'Exempt', hint: 'Residential property, local passenger transport, some financial services' },
  { value: 'out_of_scope', label: 'Out of scope', hint: 'Not a supply for VAT; left off the VAT return' },
]

export const COMPOSITION_CATEGORIES: { value: string; label: string }[] = [
  { value: 'trader', label: 'Trader' },
  { value: 'manufacturer', label: 'Manufacturer' },
  { value: 'restaurant', label: 'Restaurant (not serving alcohol)' },
  { value: 'service', label: 'Service provider' },
]

export const DEFAULT_TAX_SETTINGS: TaxSettings = {
  regime: 'none',
  gst_scheme: 'regular',
  composition_category: '',
  country: '',
  vat_number: '',
  region: '',
  vat_rate: 0,
}

// ---------------------------------------------------------------------------
// Active tax state. Pure helpers (lib/numbers, line maths) read it so every
// billing screen follows the business's regime without threading props.
// TaxProvider keeps it current; it is cached for offline POS.
// ---------------------------------------------------------------------------

export interface ActiveTax {
  regime: TaxRegime
  gstScheme: GstScheme
  country: string
  standardRate: number
  currency: string
  symbol: string
  label: string
  numberLabel: string
  /** The business's VAT registration number (TRN), for receipts. */
  vatNumber: string
  decimals: number
  /** KSA: VAT rounded once per rate on the document total (ZATCA BR-S-09). */
  documentVatRounding?: boolean
}

const CACHE_KEY = 'truerp.taxSettings.v1'

export const NO_TAX: ActiveTax = {
  regime: 'none',
  gstScheme: 'regular',
  country: '',
  standardRate: 0,
  currency: 'INR',
  symbol: '₹',
  label: 'Tax',
  numberLabel: 'GSTIN',
  vatNumber: '',
  decimals: 2,
}

function readCache(): ActiveTax {
  if (typeof window === 'undefined') return NO_TAX
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    return raw ? { ...NO_TAX, ...(JSON.parse(raw) as ActiveTax) } : NO_TAX
  } catch {
    return NO_TAX
  }
}

let active: ActiveTax = readCache()

export function getActiveTax(): ActiveTax {
  return active
}

export function currencyDecimals(currency: string): number {
  return ['OMR', 'BHD', 'KWD'].includes(currency.toUpperCase()) ? 3 : 2
}

export function activeTaxFromResponse(res: TaxSettingsResponse | null): ActiveTax {
  if (!res) return NO_TAX
  const regime = (res.settings?.regime || 'none') as TaxRegime
  return {
    regime,
    gstScheme: res.settings?.gst_scheme === 'composition' ? 'composition' : 'regular',
    country: res.settings?.country || '',
    standardRate: Number(res.standard_rate) || 0,
    currency: res.currency || 'INR',
    symbol: res.currency_symbol || '₹',
    label: res.tax_label || 'Tax',
    numberLabel: res.number_label || 'GSTIN',
    vatNumber: res.settings?.vat_number || '',
    documentVatRounding: regime === 'vat' && !!res.profile?.document_vat_rounding,
    decimals: currencyDecimals(res.currency || 'INR'),
  }
}

export function setActiveTax(next: ActiveTax): void {
  active = next
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(next))
    } catch {
      // storage full / disabled — the in-memory value still applies
    }
  }
}

/** True when sales documents carry tax (regular GST or VAT). */
export function chargesTax(tax: ActiveTax = active): boolean {
  if (tax.regime === 'vat') return true
  if (tax.regime === 'gst') return tax.gstScheme !== 'composition'
  return false
}

// ---------------------------------------------------------------------------
// Line and document maths (keep in step with backend/tax/engine.go)
// ---------------------------------------------------------------------------

export function roundTo(value: number, decimals: number): number {
  const p = 10 ** decimals
  return Math.round((Number(value) || 0) * p) / p
}

export function normalizeVatCategory(value: unknown): VatCategory | '' {
  const v = String(value ?? '').trim().toLowerCase().replace(/-/g, '_')
  if (v === 'zero_rated' || v === 'zero' || v === 'zero_rate') return 'zero_rated'
  if (v === 'exempt') return 'exempt'
  if (v === 'export' || v === 'exports' || v === 'zero_rated_export') return 'export'
  if (v === 'out_of_scope' || v === 'outside_scope' || v === 'oos') return 'out_of_scope'
  if (v === 'standard') return 'standard'
  return ''
}

/**
 * Effective tax rate for a product line under the active regime:
 *  - none / composition: 0 (tax-free billing)
 *  - gst: the product's rate when GST is enabled on it
 *  - vat: 0 for zero-rated/exempt/out-of-scope, else the standard VAT rate
 *    (product GST slabs are ignored — they are wrong as VAT)
 */
export function effectiveTaxRate(
  product: { tax_rate?: unknown; gst_enabled?: boolean | null; tax_category?: unknown },
  tax: ActiveTax = active
): number {
  if (!chargesTax(tax)) return 0
  if (tax.regime === 'vat') {
    const cat = normalizeVatCategory(product.tax_category)
    return cat && cat !== 'standard' ? 0 : tax.standardRate
  }
  if (product.gst_enabled === false) return 0
  const rate = Number(product.tax_rate) || 0
  return Math.min(Math.max(rate, 0), 100)
}

export interface LineTaxInput {
  quantity: number
  unit_price: number
  discount: number // percent
  tax_rate: number
  tax_category?: string
  cess_rate?: number
}

export interface LineTax {
  gross: number
  discount: number
  taxable: number
  tax_rate: number
  tax_category: VatCategory | ''
  tax_amount: number
  cgst: number
  sgst: number
  igst: number
  cess: number
  total: number
}

export function computeLineTax(line: LineTaxInput, interState: boolean, tax: ActiveTax = active): LineTax {
  const gross = (Number(line.quantity) || 0) * (Number(line.unit_price) || 0)
  const discount = gross * ((Number(line.discount) || 0) / 100)
  const taxable = gross - discount
  const out: LineTax = {
    gross, discount, taxable, tax_rate: 0, tax_category: '', tax_amount: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, total: taxable,
  }
  if (tax.regime === 'vat') {
    const cat = normalizeVatCategory(line.tax_category)
    out.tax_category = cat && cat !== 'standard' ? cat : 'standard'
    out.tax_rate = out.tax_category === 'standard' ? tax.standardRate : 0
    out.tax_amount = roundTo(taxable * out.tax_rate / 100, tax.decimals)
  } else if (tax.regime === 'gst' && tax.gstScheme !== 'composition') {
    out.tax_rate = Math.min(Math.max(Number(line.tax_rate) || 0, 0), 100)
    const cessRate = Math.min(Math.max(Number(line.cess_rate) || 0, 0), 100)
    out.tax_amount = taxable * out.tax_rate / 100
    out.cess = taxable * cessRate / 100
    if (interState) out.igst = out.tax_amount
    else {
      out.cgst = out.tax_amount / 2
      out.sgst = out.tax_amount / 2
    }
  } else if (tax.regime === 'none') {
    const cessRate = Math.min(Math.max(Number(line.cess_rate) || 0, 0), 100)
    out.cess = taxable * cessRate / 100
  }
  out.total = taxable + out.tax_amount + out.cess
  return out
}

export interface DocumentTax {
  lines: LineTax[]
  subTotal: number
  discountTotal: number
  taxableTotal: number
  taxTotal: number
  cgstTotal: number
  sgstTotal: number
  igstTotal: number
  cessTotal: number
  chargesTax: number
  /** Total before round-off and loyalty. */
  grandTotal: number
}

/**
 * Whole-document tax. GST and tax-free keep TruERP's historical arithmetic
 * (invoice discount and charges applied after tax). VAT taxes the actual
 * consideration: the invoice discount is apportioned to lines before VAT and
 * additional charges are standard-rated.
 */
export function computeDocumentTax(
  inputs: LineTaxInput[],
  interState: boolean,
  docDiscount: number,
  charges: number,
  tax: ActiveTax = active
): DocumentTax {
  let lines = inputs.map((l) => computeLineTax(l, interState, tax))
  const sum = (f: (l: LineTax) => number) => lines.reduce((s, l) => s + f(l), 0)
  const taxable0 = sum((l) => l.taxable)
  let chargesTax = 0

  if (tax.regime === 'vat') {
    let disc = Math.max(0, Number(docDiscount) || 0)
    if (disc > 0 && taxable0 > 0) {
      disc = Math.min(disc, taxable0)
      let last = -1
      lines.forEach((l, i) => { if (l.taxable > 0) last = i })
      let allocated = 0
      lines = lines.map((l, i) => {
        if (l.taxable <= 0) return l
        const share = i === last ? disc - allocated : roundTo(disc * l.taxable / taxable0, tax.decimals)
        allocated += share
        const taxable = l.taxable - share
        const tax_amount = roundTo(taxable * l.tax_rate / 100, tax.decimals)
        return { ...l, taxable, tax_amount, total: taxable + tax_amount + l.cess }
      })
    }
    if (charges > 0) chargesTax = roundTo(charges * tax.standardRate / 100, tax.decimals)
    if (tax.documentVatRounding) {
      // KSA: round line values to halalas, then VAT once per rate on the
      // document's taxable total (lines + charges), as ZATCA validates.
      lines = lines.map((l) => {
        const taxable = roundTo(l.taxable, tax.decimals)
        const tax_amount = roundTo(taxable * l.tax_rate / 100, tax.decimals)
        return { ...l, taxable, tax_amount, total: taxable + tax_amount + l.cess }
      })
      const byRate = new Map<number, number>()
      for (const l of lines) if (l.tax_rate > 0) byRate.set(l.tax_rate, (byRate.get(l.tax_rate) ?? 0) + l.taxable)
      const ch = roundTo(charges, tax.decimals)
      if (ch > 0) byRate.set(tax.standardRate, (byRate.get(tax.standardRate) ?? 0) + ch)
      let taxTotal = 0
      byRate.forEach((taxable, rate) => { taxTotal += roundTo(taxable * rate / 100, tax.decimals) })
      taxTotal = roundTo(taxTotal, tax.decimals)
      const taxableTotal = sum((l) => l.taxable)
      return {
        lines,
        subTotal: sum((l) => l.gross),
        discountTotal: sum((l) => l.discount),
        taxableTotal,
        taxTotal,
        cgstTotal: 0, sgstTotal: 0, igstTotal: 0,
        cessTotal: sum((l) => l.cess),
        chargesTax: roundTo(taxTotal - sum((l) => l.tax_amount), tax.decimals),
        grandTotal: roundTo(taxableTotal + ch + taxTotal + sum((l) => l.cess), tax.decimals),
      }
    }
    const linesTotal = sum((l) => l.total)
    return {
      lines,
      subTotal: sum((l) => l.gross),
      discountTotal: sum((l) => l.discount),
      taxableTotal: sum((l) => l.taxable),
      taxTotal: sum((l) => l.tax_amount) + chargesTax,
      cgstTotal: 0, sgstTotal: 0, igstTotal: 0,
      cessTotal: sum((l) => l.cess),
      chargesTax,
      grandTotal: linesTotal + charges + chargesTax,
    }
  }

  const linesTotal = sum((l) => l.total)
  return {
    lines,
    subTotal: sum((l) => l.gross),
    discountTotal: sum((l) => l.discount),
    taxableTotal: taxable0,
    taxTotal: sum((l) => l.tax_amount),
    cgstTotal: sum((l) => l.cgst),
    sgstTotal: sum((l) => l.sgst),
    igstTotal: sum((l) => l.igst),
    cessTotal: sum((l) => l.cess),
    chargesTax: 0,
    grandTotal: linesTotal - (Number(docDiscount) || 0) + (Number(charges) || 0),
  }
}

/** Format an amount in the active currency ("₹1,234.00" / "AED 1,234.00"). */
export function formatTaxMoney(amount: number, tax: ActiveTax = active): string {
  const n = Number(amount) || 0
  if (tax.currency === 'INR') {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 }).format(n)
  }
  return `${tax.currency} ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: tax.decimals,
    maximumFractionDigits: tax.decimals,
  }).format(n)}`
}

/** Label for the tax registration number field of parties. */
export function partyTaxIdLabel(tax: ActiveTax = active): string {
  return tax.regime === 'vat' ? tax.numberLabel : 'GSTIN'
}

/**
 * POS enters the bill discount against the tax-inclusive cart total. Under VAT
 * the server applies the invoice discount before tax, apportioned by taxable
 * value; sending `inclusive × taxable / payable` makes the server's total
 * reduction equal the inclusive discount the cashier entered.
 */
export function vatExclusiveDiscount(inclusive: number, taxable: number, payable: number, tax: ActiveTax = active): number {
  if (tax.regime !== 'vat' || inclusive <= 0 || payable <= 0) return inclusive
  return roundTo(inclusive * taxable / payable, tax.decimals)
}

/** Net-of-VAT value of a tax-inclusive charge (server adds standard VAT back). */
export function vatExclusiveCharge(inclusive: number, tax: ActiveTax = active): number {
  if (tax.regime !== 'vat' || tax.standardRate <= 0) return inclusive
  return roundTo(inclusive / (1 + tax.standardRate / 100), tax.decimals)
}

/** Round a payable total: whole units for INR billing, minor units under VAT. */
export function roundPayable(value: number, tax: ActiveTax = active): number {
  return tax.regime === 'vat' ? roundTo(value, tax.decimals) : Math.round(value)
}

// ---------------------------------------------------------------------------
// Currency text for labels, hints and amounts. INR (the default for every
// store that is not on VAT) gives exactly the strings TruERP always showed.
// ---------------------------------------------------------------------------

function isINR(tax: ActiveTax): boolean {
  return !tax.currency || tax.currency === 'INR'
}

/** Bare currency marker for labels: "₹" / "AED" — e.g. `Amount (${currencyMark()})`. */
export function currencyMark(tax: ActiveTax = active): string {
  return isINR(tax) ? '₹' : tax.currency
}

/** Prefix written directly before a number: "₹" / "AED " — e.g. `${currencyPrefix()}100`. */
export function currencyPrefix(tax: ActiveTax = active): string {
  return isINR(tax) ? '₹' : `${tax.currency} `
}

/** Prefix for barcode-printer fonts that cannot draw "₹": "Rs." / "AED ". */
export function printerCurrencyPrefix(tax: ActiveTax = active): string {
  return isINR(tax) ? 'Rs.' : `${tax.currency} `
}

/** Grouped number without symbol: "1,23,456.00" (INR) / "123,456.00". */
export function formatAmount(value: number, tax: ActiveTax = active): string {
  const n = Number(value) || 0
  if (isINR(tax)) return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return n.toLocaleString('en-US', { minimumFractionDigits: tax.decimals, maximumFractionDigits: tax.decimals })
}

/** Compact amount for charts and tiles: "₹1.2L" / "AED 120K". */
export function formatCompactMoney(value: number, tax: ActiveTax = active): string {
  const n = Number(value) || 0
  if (isINR(tax)) {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 }).format(n)
  }
  return `${tax.currency} ${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n)}`
}

/** "MRP" is India's printed maximum retail price; elsewhere labels say "RRP". */
export function retailPriceLabel(tax: ActiveTax = active): string {
  return isINR(tax) ? 'MRP' : 'RRP'
}
