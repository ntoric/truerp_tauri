import { formatCurrency } from '@/lib/utils'
import { downloadBlob, downloadJson } from '@/lib/accountingExport'
import { apiFetch } from '@/hooks/useAuth'
import { INITIAL_INVESTMENT_METHOD } from '@/lib/paymentSplits'

export interface DailyReportMetric {
  total_amount: number
  count: number
}

export interface PaymentMethodTotal {
  method: string
  label: string
  in: DailyReportMetric
  out: DailyReportMetric
}

export interface ExpenseLine {
  id: string
  item_id?: string
  expense_number: string
  category: string
  description: string
  item_description: string
  vendor: string
  quantity: number
  unit_price: number
  amount: number
  payment_mode: string
  date: string
  with_gst: boolean
  tax_total: number
  sub_total: number
}

export interface DailyReport {
  date: string
  business_name: string
  sales: DailyReportMetric
  purchases: DailyReportMetric
  credit_notes: DailyReportMetric
  debit_notes: DailyReportMetric
  expenses: DailyReportMetric
  payments_in: DailyReportMetric
  payments_out: DailyReportMetric
  sales_returns: DailyReportMetric
  purchase_returns: DailyReportMetric
  profit_distributions?: DailyReportMetric
  expense_lines?: ExpenseLine[]
  payments_by_method?: PaymentMethodTotal[]
  accounts_payable: DailyReportMetric
  accounts_payable_total: number
  balance_to_collect?: DailyReportMetric
  gst_collected: number
  net_cash_flow: number
  daily_profit: number
  product_profit: number
  loyalty?: LoyaltyReportSummary
}

export interface LoyaltyReportSummary {
  enabled: boolean
  points_earned: number
  points_redeemed: number
  earn_transactions: number
  redeem_transactions: number
  redemption_value: number
  /** 'cash' when the store rewards ₹ cashback; then cash_* carry the figures. */
  reward_type?: 'points' | 'cash'
  cash_earned?: number
  cash_redeemed?: number
}

export type PeriodicReportPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom'

export interface PeriodReport extends DailyReport {
  period: PeriodicReportPeriod
  start_date: string
  end_date: string
  label: string
}

export const PERIODIC_REPORT_OPTIONS: { value: PeriodicReportPeriod; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'custom', label: 'Custom range' },
]

const metricRows: { key: keyof DailyReport; label: string; help: string; onlyIfNonZero?: boolean }[] = [
  {
    key: 'sales',
    label: 'Sales (Invoices)',
    help: 'Total of all non-cancelled sales invoices dated in this period, including unpaid amounts.',
  },
  {
    key: 'purchases',
    label: 'Purchase Expense',
    help: 'Full purchase bill totals dated in this period, whether paid or still outstanding.',
  },
  {
    key: 'payments_out',
    label: 'Payment Out',
    help: 'Cash actually paid to vendors in this period. This is money leaving the business, not the full bill amount.',
  },
  {
    key: 'accounts_payable',
    label: 'Accounts Payable (period)',
    help: 'Unpaid balance on purchase bills dated in this period (bill total minus amount already paid).',
  },
  {
    key: 'credit_notes',
    label: 'Credit Notes',
    help: 'Credit notes issued to customers in this period. These reduce net sales.',
  },
  {
    key: 'debit_notes',
    label: 'Debit Notes',
    help: 'Debit notes issued to vendors in this period. These reduce net purchases.',
  },
  {
    key: 'expenses',
    label: 'Expenses',
    help: 'Operating expenses recorded in this period, such as rent, utilities or payroll. Purchase bills are counted separately.',
  },
  {
    key: 'payments_in',
    label: 'Payments Received',
    help: 'Cash actually received from customers in this period, including invoice and POS payments.',
  },
  {
    key: 'sales_returns',
    label: 'Sales Returns',
    help: 'Goods returned by customers in this period. These reduce net sales.',
  },
  {
    key: 'purchase_returns',
    label: 'Purchase Returns',
    help: 'Goods returned to vendors in this period. These reduce net purchases.',
  },
  {
    key: 'profit_distributions',
    label: 'Profit Distribution Deduction',
    help: 'Profit payouts made to partners in this period. Shown as a deduction from cash/bank, not an operating expense — it does not reduce period profit.',
    onlyIfNonZero: true,
  },
]

export function visibleMetricRows(report: DailyReport) {
  return metricRows.filter(
    (row) => !row.onlyIfNonZero || ((report[row.key] as DailyReportMetric | undefined)?.count ?? 0) > 0
  )
}

export const dailyReportSummaryHelp: Record<string, string> = {
  accounts_payable_total:
    'Unpaid vendor balance across all open purchase bills, not only bills from this period.',
  balance_to_collect:
    'Unpaid balance still to be collected on sales invoices dated in this period (invoice total − amount received so far).',
  gst_collected: 'GST collected on sales invoices in this period.',
  daily_profit:
    'Accrual profit for this period: sales − expenses − sales returns, credit notes and invoice refunds. Purchases are not deducted. This is not cash in hand.',
  product_profit:
    'Gross margin on items sold: taxable sale value minus product purchase cost, net of sales returns, credit notes and invoice refunds.',
  net_cash_flow:
    'Cash movement for this period: payments received − payment out − expenses − profit distributions.',
  loyalty_points_earned:
    'Loyalty points credited to customers from sales in this period (earn transactions).',
  loyalty_points_redeemed:
    'Loyalty points customers redeemed against bills in this period. Redemption value is the ₹ discount granted.',
  loyalty_cash_earned:
    'Loyalty cashback (₹) credited to customers from sales in this period (earn transactions).',
  loyalty_cash_redeemed:
    'Loyalty cashback (₹) customers redeemed as a discount against bills in this period.',
}

function isMetric(value: unknown): value is DailyReportMetric {
  return (
    typeof value === 'object' &&
    value !== null &&
    'total_amount' in value &&
    'count' in value
  )
}

function methodHasActivity(row: PaymentMethodTotal) {
  return (
    row.in.count > 0 ||
    row.out.count > 0 ||
    row.in.total_amount !== 0 ||
    row.out.total_amount !== 0
  )
}

export function paymentMethodsForReport(report: DailyReport): PaymentMethodTotal[] {
  return (report.payments_by_method ?? []).filter(
    (row) => row.method !== INITIAL_INVESTMENT_METHOD
  )
}

const BANK_METHODS = new Set(['upi', 'card', 'bank_transfer', 'cheque'])

export interface CashBankSummary {
  in: DailyReportMetric
  out: DailyReportMetric
}

export function paymentCashBankTotals(methods: PaymentMethodTotal[]): {
  cash: CashBankSummary
  bank: CashBankSummary
} {
  const blank = (): DailyReportMetric => ({ total_amount: 0, count: 0 })
  const cash: CashBankSummary = { in: blank(), out: blank() }
  const bank: CashBankSummary = { in: blank(), out: blank() }
  for (const row of methods) {
    const target = row.method === 'cash' ? cash : BANK_METHODS.has(row.method) ? bank : null
    if (!target) continue
    target.in.total_amount += row.in.total_amount
    target.in.count += row.in.count
    target.out.total_amount += row.out.total_amount
    target.out.count += row.out.count
  }
  return { cash, bank }
}

function appendPaymentMethodSection(lines: string[], report: DailyReport) {
  const methods = paymentMethodsForReport(report).filter(methodHasActivity)
  if (methods.length === 0) return
  lines.push('', 'Payments by method', '-------------------')
  for (const row of methods) {
    lines.push(
      `${row.label}: received ${row.in.count} txn · ${formatCurrency(row.in.total_amount)} · paid ${row.out.count} txn · ${formatCurrency(row.out.total_amount)}`
    )
  }
  const { cash, bank } = paymentCashBankTotals(methods)
  lines.push(
    `Total Cash: received ${cash.in.count} txn · ${formatCurrency(cash.in.total_amount)} · paid ${cash.out.count} txn · ${formatCurrency(cash.out.total_amount)}`
  )
  lines.push(
    `Total in Bank: received ${bank.in.count} txn · ${formatCurrency(bank.in.total_amount)} · paid ${bank.out.count} txn · ${formatCurrency(bank.out.total_amount)}`
  )
}

function appendExpenseLinesSection(lines: string[], report: DailyReport) {
  const expenses = report.expense_lines ?? []
  if (expenses.length === 0) return
  lines.push('', 'Expenses (per item)', '--------')
  for (const e of expenses) {
    const vendor = e.vendor || '-'
    const mode = e.payment_mode || '-'
    const item = e.item_description || e.description || '-'
    lines.push(
      `${e.expense_number} · ${e.date} · ${e.category || '-'} · ${item} · qty ${e.quantity} @ ${formatCurrency(e.unit_price)} · ${vendor} · ${mode} · ${formatCurrency(e.amount)}`
    )
  }
  lines.push(`Total expenses: ${formatCurrency(report.expenses.total_amount)}`)
}

function appendLoyaltySection(lines: string[], report: DailyReport) {
  const loyalty = report.loyalty
  if (!loyalty || !loyalty.enabled) return
  if (loyalty.reward_type === 'cash') {
    if (!loyalty.cash_earned && !loyalty.cash_redeemed) return
    lines.push('', 'Loyalty cashback', '--------')
    lines.push(`Cashback credited: ${loyalty.earn_transactions} txn · ${formatCurrency(loyalty.cash_earned ?? 0)}`)
    lines.push(`Cashback redeemed: ${loyalty.redeem_transactions} txn · ${formatCurrency(loyalty.cash_redeemed ?? 0)}`)
    return
  }
  if (loyalty.points_earned === 0 && loyalty.points_redeemed === 0) return
  lines.push('', 'Loyalty points', '--------')
  lines.push(
    `Points earned: ${loyalty.earn_transactions} txn · ${loyalty.points_earned.toLocaleString()} pts`
  )
  lines.push(
    `Points redeemed: ${loyalty.redeem_transactions} txn · ${loyalty.points_redeemed.toLocaleString()} pts · ${formatCurrency(loyalty.redemption_value)} discount`
  )
}

export function buildDailyReportShareText(report: DailyReport, heading = 'Daily Business Report'): string {
  const title = report.business_name
    ? `${heading} — ${report.business_name}`
    : heading

  const lines = [
    title,
    `Date: ${report.date}`,
    '',
    'Summary',
    '-------',
  ]

  for (const row of visibleMetricRows(report)) {
    const metric = report[row.key]
    if (isMetric(metric)) {
      lines.push(
        `${row.label}: ${metric.count} txn · ${formatCurrency(metric.total_amount)}`
      )
    }
  }

  appendPaymentMethodSection(lines, report)
  appendExpenseLinesSection(lines, report)
  appendLoyaltySection(lines, report)

  lines.push(
    '',
    `Accounts Payable (total outstanding): ${formatCurrency(report.accounts_payable_total || 0)}`,
    `Balance to Collect: ${formatCurrency(report.balance_to_collect?.total_amount ?? 0)} (${report.balance_to_collect?.count ?? 0} invoices)`,
    `GST Collected: ${formatCurrency(report.gst_collected)}`,
    `Period Profit: ${formatCurrency(report.daily_profit ?? 0)}`,
    `Product Profit: ${formatCurrency(report.product_profit ?? 0)}`,
    `Net Cash Flow: ${formatCurrency(report.net_cash_flow)}`,
    '',
    'Note: Purchase expense = full bill total; Payment out = amount paid; AP = unpaid balance.',
    '',
    'Generated from TruERP by Gooseroot'
  )

  return lines.join('\n')
}

export function buildPeriodReportShareText(report: PeriodReport): string {
  const title = report.business_name
    ? `Periodic Report — ${report.business_name}`
    : 'Periodic Business Report'

  const lines = [
    title,
    report.label || `${report.start_date} to ${report.end_date}`,
    `Range: ${report.start_date} → ${report.end_date}`,
    '',
    'Summary',
    '-------',
  ]

  for (const row of visibleMetricRows(report)) {
    const metric = report[row.key]
    if (isMetric(metric)) {
      lines.push(
        `${row.label}: ${metric.count} txn · ${formatCurrency(metric.total_amount)}`
      )
    }
  }

  appendPaymentMethodSection(lines, report)
  appendExpenseLinesSection(lines, report)
  appendLoyaltySection(lines, report)

  lines.push(
    '',
    `Accounts Payable (total outstanding): ${formatCurrency(report.accounts_payable_total || 0)}`,
    `Balance to Collect: ${formatCurrency(report.balance_to_collect?.total_amount ?? 0)} (${report.balance_to_collect?.count ?? 0} invoices)`,
    `GST Collected: ${formatCurrency(report.gst_collected)}`,
    `Period Profit: ${formatCurrency(report.daily_profit ?? 0)}`,
    `Product Profit: ${formatCurrency(report.product_profit ?? 0)}`,
    `Net Cash Flow: ${formatCurrency(report.net_cash_flow)}`,
    '',
    'Generated from TruERP by Gooseroot'
  )

  return lines.join('\n')
}

export async function downloadDailyReportJson(report: DailyReport) {
  await downloadJson(`daily_report_${report.date}.json`, report, {
    label: 'Exporting daily report',
  })
}

export async function downloadPeriodReportJson(report: PeriodReport) {
  await downloadJson(
    `periodic_report_${report.period}_${report.start_date}_${report.end_date}.json`,
    report,
    { label: 'Exporting periodic report' }
  )
}

export async function downloadDailyReportPdf(date: string) {
  const res = await apiFetch(`/dashboard/daily-report/pdf?date=${date}`)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error || 'Failed to export PDF')
  }
  const blob = await res.blob()
  if (!blob.size) {
    throw new Error('PDF was empty')
  }
  await downloadBlob(`daily_report_${date}.pdf`, blob, {
    label: 'Exporting daily report PDF',
  })
}

export function buildPeriodicReportQuery(params: {
  period: PeriodicReportPeriod
  date: string
  startDate?: string
  endDate?: string
}) {
  const qs = new URLSearchParams({
    period: params.period,
    date: params.date,
  })
  if (params.period === 'custom') {
    if (params.startDate) qs.set('start_date', params.startDate)
    if (params.endDate) qs.set('end_date', params.endDate)
  }
  return qs.toString()
}

export async function downloadPeriodReportPdf(params: {
  period: PeriodicReportPeriod
  date: string
  startDate?: string
  endDate?: string
}) {
  const qs = buildPeriodicReportQuery(params)
  const res = await apiFetch(`/dashboard/periodic-report/pdf?${qs}`)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error || 'Failed to export PDF')
  }
  const blob = await res.blob()
  if (!blob.size) {
    throw new Error('PDF was empty')
  }
  await downloadBlob(`periodic_report_${params.period}.pdf`, blob, {
    label: 'Exporting periodic report PDF',
  })
}

export const dailyReportSections = metricRows

// --- Daily report email automation ---

export type ReportEmailPeriod = 'today' | 'daily' | 'weekly' | 'monthly'

export interface DailyReportEmailSettings {
  id: string
  user_id: string
  is_enabled: boolean
  recipient_emails: string
  /** Also deliver the PDF to the store's Telegram owner chats. */
  send_telegram?: boolean
  period: ReportEmailPeriod
  send_time: string
  subject: string
  last_sent_at?: string | null
  last_sent_status?: string
  last_sent_error?: string
  last_scheduled_at?: string | null
}

export const REPORT_EMAIL_PERIOD_OPTIONS: { value: ReportEmailPeriod; label: string }[] = [
  { value: 'today', label: 'Today (current day)' },
  { value: 'daily', label: 'Daily (previous day)' },
  { value: 'weekly', label: 'Weekly (last week)' },
  { value: 'monthly', label: 'Monthly (last month)' },
]

export async function getDailyReportEmailSettings(): Promise<DailyReportEmailSettings> {
  const res = await apiFetch('/dashboard/report-email-settings')
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error || 'Failed to load report email settings')
  }
  return res.json()
}

export async function updateDailyReportEmailSettings(
  payload: Partial<DailyReportEmailSettings>
): Promise<DailyReportEmailSettings> {
  const res = await apiFetch('/dashboard/report-email-settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error || 'Failed to save report email settings')
  }
  return res.json()
}

export async function sendDailyReportEmailNow(
  date?: string
): Promise<{ sent_count: number; total: number; settings: DailyReportEmailSettings; warning: boolean; warning_msg?: string }> {
  const qs = date ? `?date=${date}` : ''
  const res = await apiFetch(`/dashboard/report-email-settings/send-now${qs}`, {
    method: 'POST',
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error || 'Failed to send report email')
  }
  return res.json()
}

export interface ServerTimeInfo {
  server_time: string
  server_date: string
  server_time_hhmm: string
  timezone: string
  utc_offset_hours: number
  timezone_name: string
  // Configured timezone clock — what the scheduler actually uses.
  configured_time: string
  configured_date: string
  configured_time_hhmm: string
  configured_timezone: string
  configured_timezone_name: string
  configured_utc_offset_hours: number
  has_configured_timezone: boolean
  common_timezones?: string[]
}

export async function getServerTime(): Promise<ServerTimeInfo> {
  const res = await apiFetch('/dashboard/report-email-settings/server-time')
  if (!res.ok) {
    throw new Error('Failed to fetch server time')
  }
  return res.json()
}
