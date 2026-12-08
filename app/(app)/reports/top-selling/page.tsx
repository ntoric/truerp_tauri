'use client'

import Allow from '@/components/Allow'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import DashboardLayout from '@/components/layout/DashboardLayout'
import SummaryStat from '@/components/widgets/SummaryStat'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatCurrency, cn } from '@/lib/utils'
import {
  downloadTopSellingExcel,
  downloadTopSellingPdf,
  fetchTopSellingItems,
  type TopSellingBy,
  type TopSellingItemsReport,
} from '@/lib/topSellingReport'
import type { PeriodicReportPeriod } from '@/lib/dailyReport'
import { notifyError, notifySuccess } from '@/lib/notify'
import { CalendarRange, Download, RefreshCw, Trophy, Package, Receipt, IndianRupee, Percent, Ruler } from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import BrandLoader from '@/components/BrandLoader'

type Preset =
  | 'today'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'last_year'
  | 'custom'

const PRESET_OPTIONS: { value: Preset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'this_week', label: 'This week' },
  { value: 'last_week', label: 'Last week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_year', label: 'This year' },
  { value: 'last_year', label: 'Last year' },
  { value: 'custom', label: 'Custom range' },
]

const BY_OPTIONS: { value: TopSellingBy; label: string }[] = [
  { value: 'amount', label: 'By amount' },
  { value: 'quantity', label: 'By quantity' },
  { value: 'unit', label: 'By unit' },
]

const TITLES: Record<TopSellingBy, string> = {
  amount: 'Top Selling Items by Amount',
  quantity: 'Top Selling Items by Quantity',
  unit: 'Top Selling Items by Unit',
}

function unitLabel(unit: string) {
  return unit || 'No unit'
}

function localISO(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function todayISO() {
  return localISO(new Date())
}

function monthStartISO(date = todayISO()) {
  return `${date.slice(0, 7)}-01`
}

/** Maps a preset to the shared period + anchor params the backend resolves. */
function presetToParams(
  preset: Preset,
  customStart: string,
  customEnd: string
): { period: PeriodicReportPeriod; date: string; startDate?: string; endDate?: string } {
  const now = new Date()
  switch (preset) {
    case 'today':
      return { period: 'daily', date: localISO(now) }
    case 'this_week':
      return { period: 'weekly', date: localISO(now) }
    case 'last_week': {
      const d = new Date(now)
      d.setDate(d.getDate() - 7)
      return { period: 'weekly', date: localISO(d) }
    }
    case 'this_month':
      return { period: 'monthly', date: localISO(now) }
    case 'last_month':
      return { period: 'monthly', date: localISO(new Date(now.getFullYear(), now.getMonth() - 1, 1)) }
    case 'this_year':
      return { period: 'yearly', date: localISO(now) }
    case 'last_year':
      return { period: 'yearly', date: localISO(new Date(now.getFullYear() - 1, 0, 1)) }
    case 'custom':
      return { period: 'custom', date: customStart || localISO(now), startDate: customStart, endDate: customEnd }
  }
}

function formatQty(qty: number, unit?: string) {
  const formatted = qty.toLocaleString(undefined, { maximumFractionDigits: 2 })
  return unit ? `${formatted} ${unit}` : formatted
}

function parseBy(value: string | null): TopSellingBy {
  return value === 'quantity' || value === 'unit' ? value : 'amount'
}

export default function TopSellingItemsPage() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const [by, setBy] = useState<TopSellingBy>(parseBy(searchParams.get('by')))
  const [preset, setPreset] = useState<Preset>('this_month')
  const [customStart, setCustomStart] = useState(monthStartISO())
  const [customEnd, setCustomEnd] = useState(todayISO)
  const [report, setReport] = useState<TopSellingItemsReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [generated, setGenerated] = useState(false)
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null)

  const generateReport = useCallback(async (p: Preset, start: string, end: string, rankBy: TopSellingBy) => {
    setLoading(true)
    try {
      setReport(await fetchTopSellingItems({ ...presetToParams(p, start, end), by: rankBy }))
    } catch (err) {
      setReport(null)
      notifyError(err instanceof Error ? err.message : 'Failed to load top selling items')
    } finally {
      setLoading(false)
      setGenerated(true)
    }
  }, [])

  useEffect(() => {
    void generateReport('this_month', monthStartISO(), todayISO(), by)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep the ranking in step with ?by= when navigating between the two directory entries.
  useEffect(() => {
    const next = parseBy(searchParams.get('by'))
    if (next !== by) {
      setBy(next)
      void generateReport(preset, customStart, customEnd, next)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const onPresetChange = (value: Preset) => {
    setPreset(value)
    if (value !== 'custom') {
      void generateReport(value, customStart, customEnd, by)
    }
  }

  const onByChange = (value: TopSellingBy) => {
    if (value === by) return
    setBy(value)
    router.replace(`/reports/top-selling?by=${value}`)
    void generateReport(preset, customStart, customEnd, value)
  }

  const exportParams = { ...presetToParams(preset, customStart, customEnd), by }
  // by=unit shows one unit's list at a time; the others are a click away.
  const groups = report?.by === 'unit' ? report.groups ?? [] : []
  const group = groups.find((g) => g.unit === selectedUnit) ?? groups[0] ?? null
  const view = group
    ? {
        items: group.items,
        itemCount: group.item_count,
        topQty: group.top_net_quantity,
        topAmt: group.top_net_amount,
        topShare: group.top_share_pct,
      }
    : {
        items: report?.items ?? [],
        itemCount: report?.item_count ?? 0,
        topQty: report?.top_net_quantity ?? 0,
        topAmt: report?.top_net_amount ?? 0,
        topShare: report?.top_share_pct ?? 0,
      }
  const items = view.items
  const rankByQty = by !== 'amount'
  const maxMetric = items.length ? (rankByQty ? items[0].net_quantity : items[0].net_amount) : 0
  const hasData = by === 'unit' ? groups.length > 0 : items.length > 0
  const title = TITLES[by]

  return (
    <DashboardLayout>
      <div className="space-y-3">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="app-page-title">{title}</h1>
          <div className="flex items-center gap-3">
            <Link href="/reports/stock" className="text-sm font-medium text-blue-600 hover:underline">
              Stock report
            </Link>
            <Link href="/reports/index" className="text-sm font-medium text-blue-600 hover:underline">
              All reports
            </Link>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Report period</CardTitle>
            <p className="text-sm text-muted-foreground">
              Your 25 best-selling items, ranked by net sale amount, by net quantity, or by quantity within each unit
              of measure.
            </p>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-1.5 lg:col-span-2">
                <Label>Rank by</Label>
                <div className="inline-flex h-8 w-full rounded-md border border-input p-0.5" role="radiogroup">
                  {BY_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={by === option.value}
                      onClick={() => onByChange(option.value)}
                      className={cn(
                        'flex-1 rounded text-sm font-medium transition-colors',
                        by === option.value ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Period</Label>
                <Select value={preset} onValueChange={(value) => onPresetChange(value as Preset)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select period" />
                  </SelectTrigger>
                  <SelectContent>
                    {PRESET_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {preset === 'custom' && (
                <>
                  <div className="space-y-1.5">
                    <Label>Start date</Label>
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>End date</Label>
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      type="button"
                      className="w-full gap-2"
                      onClick={() => void generateReport(preset, customStart, customEnd, by)}
                      disabled={loading}
                    >
                      <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
                      {loading ? 'Generating…' : 'Generate report'}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarRange className="h-5 w-5 text-blue-600" />
                <div>
                  <CardTitle className="text-lg">
                    {report?.business_name || 'Business'}
                    {report?.label ? ` · ${report.label}` : ''}
                  </CardTitle>
                  {report && (
                    <p className="text-xs text-muted-foreground">
                      {report.start_date} → {report.end_date}
                    </p>
                  )}
                </div>
              </div>
              {report && hasData && (
                <Allow any="reports.export">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" size="sm">
                        <Download className="mr-2 h-4 w-4" />
                        Export
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() =>
                          void downloadTopSellingExcel(exportParams)
                            .then(() => notifySuccess('Excel exported'))
                            .catch((err) => notifyError(err instanceof Error ? err.message : 'Excel export failed'))
                        }
                      >
                        Download Excel
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() =>
                          void downloadTopSellingPdf(exportParams)
                            .then(() => notifySuccess('PDF exported'))
                            .catch((err) => notifyError(err instanceof Error ? err.message : 'PDF export failed'))
                        }
                      >
                        Download PDF
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </Allow>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex h-48 items-center justify-center">
                <BrandLoader />
              </div>
            ) : report && hasData ? (
              <>
                <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <SummaryStat
                    tone="brand"
                    icon={IndianRupee}
                    label="Net sales"
                    value={formatCurrency(report.net_amount)}
                    hint="all items, excl. tax"
                  />
                  {by === 'unit' ? (
                    <SummaryStat
                      tone="success"
                      icon={Ruler}
                      label="Units of measure"
                      value={groups.length.toLocaleString()}
                      hint={`${report.item_count} items sold`}
                    />
                  ) : (
                    <SummaryStat
                      tone="success"
                      icon={Package}
                      label="Net quantity sold"
                      value={formatQty(report.net_quantity)}
                      hint={`${report.item_count} items sold`}
                    />
                  )}
                  <SummaryStat
                    tone="default"
                    icon={Receipt}
                    label="Bills"
                    value={report.bill_count.toLocaleString()}
                    hint="sales invoices in period"
                  />
                  <SummaryStat
                    tone="warning"
                    icon={Percent}
                    label={`Top ${items.length} share`}
                    value={`${view.topShare.toFixed(1)}%`}
                    hint={
                      group
                        ? `of ${unitLabel(group.unit)} quantity`
                        : `of ${by === 'amount' ? 'net sales' : 'net quantity'}`
                    }
                  />
                </div>

                {group && (
                  <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Unit of measure">
                    {groups.map((g) => {
                      const active = g.unit === group.unit
                      return (
                        <button
                          key={g.unit || '__none'}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedUnit(g.unit)}
                          className={cn(
                            'rounded-lg border px-3 py-2 text-left transition-colors',
                            active
                              ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                              : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                          )}
                        >
                          <div className={cn('text-sm font-semibold', active ? 'text-blue-700' : 'text-gray-900')}>
                            {unitLabel(g.unit)}
                            <span className="ml-1.5 text-xs font-normal text-gray-500">
                              {g.item_count} {g.item_count === 1 ? 'item' : 'items'}
                            </span>
                          </div>
                          <div className="text-xs text-gray-600">
                            {formatQty(g.net_quantity, g.unit)} · {formatCurrency(g.net_amount)}
                            <span className="text-gray-400"> ({g.amount_share_pct.toFixed(1)}%)</span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}

                <div className="table-scroll rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-left text-gray-600">
                      <tr>
                        <th className="w-12 px-4 py-3 font-medium">#</th>
                        <th className="px-4 py-3 font-medium">Item</th>
                        <th className="px-4 py-3 font-medium text-right">Bills</th>
                        <th className={cn('px-4 py-3 font-medium text-right', rankByQty && 'text-blue-700')}>
                          Net Qty
                        </th>
                        <th className="px-4 py-3 font-medium text-right">Avg Price</th>
                        <th className={cn('px-4 py-3 font-medium text-right', !rankByQty && 'text-blue-700')}>
                          Net Amount
                        </th>
                        <th className="w-44 px-4 py-3 font-medium">
                          {group ? `Share of ${unitLabel(group.unit)}` : 'Share'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => {
                        const metric = rankByQty ? item.net_quantity : item.net_amount
                        const barPct = maxMetric > 0 ? (metric / maxMetric) * 100 : 0
                        return (
                          <tr key={`${item.rank}-${item.product_id ?? item.product_name}`} className="border-t">
                            <td className="px-4 py-3">
                              <span
                                className={cn(
                                  'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                                  item.rank <= 3 ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600'
                                )}
                              >
                                {item.rank}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-gray-900">{item.product_name}</div>
                              <div className="text-xs text-gray-500">
                                {[item.sku, item.category].filter(Boolean).join(' · ')}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right text-gray-700">{item.bill_count}</td>
                            <td className="px-4 py-3 text-right text-gray-900">
                              <div className={cn(rankByQty && 'font-semibold')}>
                                {formatQty(item.net_quantity, item.unit)}
                              </div>
                              {item.returns_quantity > 0 && (
                                <div className="text-xs text-red-600">
                                  {formatQty(item.returns_quantity)} returned
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right text-gray-700">
                              {formatCurrency(item.avg_selling_price)}
                            </td>
                            <td className="px-4 py-3 text-right text-gray-900">
                              <div className={cn(!rankByQty && 'font-semibold')}>
                                {formatCurrency(item.net_amount)}
                              </div>
                              {item.discount + item.returns_amount > 0 && (
                                <div className="text-xs text-gray-500">
                                  of {formatCurrency(item.sale_amount)}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                                  <div className="h-full rounded-full bg-blue-500" style={{ width: `${barPct}%` }} />
                                </div>
                                <span className="w-12 text-right text-xs tabular-nums text-gray-600">
                                  {item.share_pct.toFixed(1)}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                    <tfoot className="border-t bg-gray-50 font-semibold text-gray-900">
                      <tr>
                        <td className="px-4 py-3" colSpan={3}>
                          Total (top {items.length}
                          {view.itemCount > items.length ? ` of ${view.itemCount}` : ''})
                        </td>
                        <td className="px-4 py-3 text-right">{formatQty(view.topQty, group?.unit)}</td>
                        <td />
                        <td className="px-4 py-3 text-right">{formatCurrency(view.topAmt)}</td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums">
                          {view.topShare.toFixed(1)}%
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <p className="mt-4 text-xs text-gray-500">
                  Counts non-cancelled sales invoices dated in the period. Amounts exclude tax and are after
                  line and invoice discounts, net of sales returns and credit notes against those invoices.
                  {by === 'unit'
                    ? 'Items are ranked by net quantity within their unit of measure; share is of that unit’s net quantity.'
                    : 'Share is of all items sold in the period.'}
                </p>
              </>
            ) : (
              <PremiumEmpty
                compact
                icon={Trophy}
                title={generated ? 'No sales in this period' : 'Nothing generated yet'}
                hint={generated ? 'Try a different period.' : 'Choose a period to view your best sellers.'}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  )
}
