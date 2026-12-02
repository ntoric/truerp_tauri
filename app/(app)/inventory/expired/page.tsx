'use client'

import { can } from '@/lib/permissions'
import Allow from '@/components/Allow'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import DashboardLayout from '@/components/layout/DashboardLayout'
import SummaryStat from '@/components/widgets/SummaryStat'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import PaginationControls from '@/components/ui/pagination-controls'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import { asArray, cn, formatCurrency } from '@/lib/utils'
import { notifyError, notifySuccess } from '@/lib/notify'
import { accountingExportDateStamp, downloadCsv } from '@/lib/accountingExport'
import { AlertTriangle, CalendarClock, Download, Package, PackageX, RefreshCw, Trash2, Wallet, X } from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import BrandLoader from '@/components/BrandLoader'

const PAGE_SIZE = 50

type ExpiryView = 'expired' | 'expiring'

const WINDOW_OPTIONS = [7, 15, 30, 60, 90, 180]

interface StockRow {
  id: string
  product_id: string
  outlet_id: string
  outlet_name: string
  batch_no: string
  mfg_date?: string | null
  exp_date?: string | null
  quantity: number
  available_qty: number
  reserved_qty: number
  average_cost?: number
  product?: {
    id: string
    name: string
    sku?: string
    item_code?: string
    unit?: string
    category?: string
  }
}

interface StockSummary {
  batches: number
  products: number
  total_qty: number
  total_value?: number
}

interface StockResponse {
  data: StockRow[]
  total: number
  summary?: StockSummary
}

interface WarehouseOption {
  id: string
  name: string
}

/** Expiry dates are calendar dates; read the Y-M-D part so the timezone can't shift them. */
function ymdOf(value?: string | null): string | null {
  if (!value) return null
  const ymd = value.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd : null
}

function dateFromYmd(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function formatYmd(value?: string | null) {
  const ymd = ymdOf(value)
  if (!ymd) return '—'
  return dateFromYmd(ymd).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}

/** Days from today until expiry; negative once expired. */
function daysToExpiry(value?: string | null): number | null {
  const ymd = ymdOf(value)
  if (!ymd) return null
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((dateFromYmd(ymd).getTime() - today.getTime()) / 86_400_000)
}

function expiryLabel(days: number | null) {
  if (days === null) return 'No expiry'
  if (days < 0) {
    const ago = -days
    return `Expired ${ago} day${ago === 1 ? '' : 's'} ago`
  }
  if (days === 0) return 'Expires today'
  return `Expires in ${days} day${days === 1 ? '' : 's'}`
}

function expiryBadgeClass(days: number | null) {
  if (days === null) return 'bg-gray-50 text-gray-600 border-gray-200'
  if (days < 0) return 'bg-red-50 text-red-700 border-red-200'
  if (days <= 7) return 'bg-orange-50 text-orange-700 border-orange-200'
  return 'bg-amber-50 text-amber-700 border-amber-200'
}

function formatQty(qty: number, unit?: string) {
  const formatted = qty.toLocaleString(undefined, { maximumFractionDigits: 3 })
  return unit ? `${formatted} ${unit}` : formatted
}

function useDebounced<T>(value: T, delay = 350) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}

export default function ExpiredStockPage() {
  const { user, loading: authLoading } = useAuth()
  const canSeeCost = can(user, 'products.cost_price')
  const canAdjust = can(user, 'inventory.adjust')

  const [view, setView] = useState<ExpiryView>('expired')
  const [windowDays, setWindowDays] = useState(30)
  const [outletId, setOutletId] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)

  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([])
  const [data, setData] = useState<StockResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)

  const [writeOff, setWriteOff] = useState<StockRow | null>(null)
  const [writeOffQty, setWriteOffQty] = useState('')
  const [writeOffReason, setWriteOffReason] = useState('')
  const [writingOff, setWritingOff] = useState(false)

  const debouncedSearch = useDebounced(search.trim())

  useEffect(() => {
    if (authLoading || !user) return
    void (async () => {
      try {
        const res = await apiFetch('/warehouses?is_active=true')
        if (res.ok) setWarehouses(asArray<WarehouseOption>(await res.json()))
      } catch (err) {
        console.error(err)
      }
    })()
  }, [authLoading, user])

  const filterParams = useMemo(() => {
    const params = new URLSearchParams()
    params.set('expiry_status', view)
    if (view === 'expiring') params.set('expiring_within_days', String(windowDays))
    params.set('in_stock', 'true')
    if (outletId !== 'all') params.set('outlet_id', outletId)
    if (debouncedSearch) params.set('search', debouncedSearch)
    return params.toString()
  }, [view, windowDays, outletId, debouncedSearch])

  const buildParams = useCallback(
    (pageNum: number, perPage: number, withSummary: boolean) => {
      const params = new URLSearchParams(filterParams)
      params.set('page', String(pageNum))
      params.set('per_page', String(perPage))
      if (withSummary) params.set('include_summary', 'true')
      return params
    },
    [filterParams],
  )

  useEffect(() => {
    setPage(1)
  }, [filterParams])

  useEffect(() => {
    if (authLoading || !user) return
    let cancelled = false
    setLoading(true)
    void (async () => {
      try {
        const res = await apiFetch(`/inventory/stocks?${buildParams(page, PAGE_SIZE, true).toString()}`, {
          timeoutMs: 60000,
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({}))
          throw new Error(err.error || 'Failed to load expired stock')
        }
        const json: StockResponse = await res.json()
        if (!cancelled) setData({ ...json, data: asArray<StockRow>(json.data) })
      } catch (err) {
        if (!cancelled) {
          setData(null)
          notifyError(err instanceof Error ? err.message : 'Failed to load expired stock')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authLoading, user, buildParams, page, reloadKey])

  const hasFilters = outletId !== 'all' || !!search

  const exportCsv = async () => {
    setExporting(true)
    try {
      const res = await apiFetch(`/inventory/stocks?${buildParams(1, 0, false).toString()}`, { timeoutMs: 120000 })
      if (!res.ok) throw new Error('Failed to fetch stock')
      const json: StockResponse = await res.json()
      const rows = asArray<StockRow>(json.data)
      await downloadCsv(
        `${view === 'expired' ? 'expired' : 'expiring'}_stock_${accountingExportDateStamp()}.csv`,
        [
          [
            'Item',
            'SKU',
            'Item Code',
            'Category',
            'Batch',
            'Warehouse',
            'Mfg Date',
            'Expiry Date',
            'Status',
            'Quantity',
            'Unit',
            ...(canSeeCost ? ['Avg Cost', 'Stock Value'] : []),
          ],
          ...rows.map((r) => {
            const cost = r.average_cost ?? 0
            return [
              r.product?.name ?? '',
              r.product?.sku ?? '',
              r.product?.item_code ?? '',
              r.product?.category ?? '',
              r.batch_no,
              r.outlet_name,
              ymdOf(r.mfg_date) ?? '',
              ymdOf(r.exp_date) ?? '',
              expiryLabel(daysToExpiry(r.exp_date)),
              r.quantity,
              r.product?.unit ?? '',
              ...(canSeeCost ? [cost.toFixed(2), (Math.max(r.quantity, 0) * cost).toFixed(2)] : []),
            ]
          }),
        ],
        { label: 'Exporting stock' },
      )
      notifySuccess('Stock exported')
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to export stock')
    } finally {
      setExporting(false)
    }
  }

  const openWriteOff = (row: StockRow) => {
    setWriteOff(row)
    setWriteOffQty(String(row.quantity))
    setWriteOffReason(
      `Expired stock write-off${row.batch_no ? ` — batch ${row.batch_no}` : ''} (exp ${formatYmd(row.exp_date)})`,
    )
  }

  const writeOffQtyNum = Number(writeOffQty)
  const writeOffValid =
    !!writeOff &&
    Number.isFinite(writeOffQtyNum) &&
    writeOffQtyNum > 0 &&
    writeOffQtyNum <= writeOff.quantity &&
    !!writeOffReason.trim()

  const submitWriteOff = async () => {
    if (!writeOff || !writeOffValid) return
    setWritingOff(true)
    try {
      const res = await apiFetch('/inventory/stocks/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: writeOff.product_id,
          item_name: writeOff.product?.name ?? '',
          outlet_id: writeOff.outlet_id,
          batch_no: writeOff.batch_no,
          quantity: -writeOffQtyNum,
          reason: writeOffReason.trim(),
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to write off stock')
      }
      notifySuccess(`Wrote off ${formatQty(writeOffQtyNum, writeOff.product?.unit)} of ${writeOff.product?.name ?? 'item'}`)
      setWriteOff(null)
      setReloadKey((k) => k + 1)
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to write off stock')
    } finally {
      setWritingOff(false)
    }
  }

  const summary = data?.summary
  const rows = data?.data ?? []
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE))
  const isExpired = view === 'expired'

  return (
    <DashboardLayout>
      <div className="space-y-3">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="app-page-title">Expired Stock</h1>
          <div className="flex items-center gap-3">
            <Link href="/inventory" className="text-sm font-medium text-blue-600 hover:underline">
              Stock
            </Link>
            <Link href="/inventory/movements" className="text-sm font-medium text-blue-600 hover:underline">
              Stock movement
            </Link>
          </div>
        </div>

        <Card>
          <CardContent className="space-y-3 pt-4">
            <div className="inline-flex rounded-lg border bg-gray-50 p-1">
              {(
                [
                  { value: 'expired', label: 'Expired', icon: PackageX },
                  { value: 'expiring', label: 'Expiring soon', icon: CalendarClock },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setView(tab.value)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                    view === tab.value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900',
                  )}
                >
                  <tab.icon className="h-4 w-4" />
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {!isExpired && (
                <div className="space-y-1.5">
                  <Label>Expiring within</Label>
                  <Select value={String(windowDays)} onValueChange={(v) => setWindowDays(Number(v))}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {WINDOW_OPTIONS.map((d) => (
                        <SelectItem key={d} value={String(d)}>
                          {d} days
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Warehouse</Label>
                <Select value={outletId} onValueChange={setOutletId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All warehouses</SelectItem>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 lg:col-span-2">
                <Label>Search</Label>
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Item name, SKU or batch…"
                />
              </div>
            </div>
            {hasFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1"
                onClick={() => {
                  setOutletId('all')
                  setSearch('')
                }}
              >
                <X className="h-4 w-4" />
                Clear filters
              </Button>
            )}
          </CardContent>
        </Card>

        {summary && (
          <div
            className={cn(
              'grid grid-cols-1 gap-3 sm:grid-cols-2',
              canSeeCost ? 'lg:grid-cols-4' : 'lg:grid-cols-3',
              loading && 'opacity-60',
            )}
          >
            <SummaryStat
              tone={isExpired ? 'danger' : 'warning'}
              icon={isExpired ? AlertTriangle : CalendarClock}
              label={isExpired ? 'Expired batches' : 'Expiring batches'}
              value={summary.batches.toLocaleString()}
              hint={isExpired ? 'With stock still on hand' : `Within the next ${windowDays} days`}
            />
            <SummaryStat
              tone="brand"
              icon={Package}
              label="Items affected"
              value={summary.products.toLocaleString()}
            />
            <SummaryStat
              tone="default"
              icon={PackageX}
              label="Quantity"
              value={formatQty(summary.total_qty)}
              hint="Across all units"
            />
            {canSeeCost && summary.total_value !== undefined && (
              <SummaryStat
                tone={isExpired ? 'danger' : 'warning'}
                icon={Wallet}
                label={isExpired ? 'Value at risk' : 'Value expiring'}
                value={formatCurrency(summary.total_value)}
                hint="At weighted average cost"
              />
            )}
          </div>
        )}

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">{isExpired ? 'Expired batches' : 'Expiring batches'}</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {isExpired
                    ? 'Batches past their expiry date that still have stock, oldest first.'
                    : `Batches expiring in the next ${windowDays} days, soonest first.`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1"
                  onClick={() => setReloadKey((k) => k + 1)}
                  disabled={loading}
                >
                  <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
                  Refresh
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="gap-1"
                  onClick={() => void exportCsv()}
                  disabled={exporting || !data || data.total === 0}
                >
                  {exporting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  Export CSV
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading && !data ? (
              <div className="flex h-48 items-center justify-center">
                <BrandLoader />
              </div>
            ) : rows.length === 0 ? (
              <PremiumEmpty
                compact
                icon={isExpired ? PackageX : CalendarClock}
                title={isExpired ? 'No expired stock' : 'Nothing expiring soon'}
                hint={
                  isExpired
                    ? 'No batches with stock on hand are past their expiry date.'
                    : `No batches with stock on hand expire in the next ${windowDays} days.`
                }
              />
            ) : (
              <>
                <div className={cn('table-scroll rounded-lg border', loading && 'opacity-60')}>
                  <table className="w-full whitespace-nowrap text-sm">
                    <thead className="bg-gray-50 text-left text-gray-600">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Item</th>
                        <th className="px-3 py-2.5 font-medium">Batch</th>
                        <th className="px-3 py-2.5 font-medium">Warehouse</th>
                        <th className="px-3 py-2.5 font-medium">Mfg</th>
                        <th className="px-3 py-2.5 font-medium">Expiry</th>
                        <th className="px-3 py-2.5 font-medium">Status</th>
                        <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                        <Allow any="products.cost_price">
                          <th className="px-3 py-2.5 text-right font-medium">Avg Cost</th>
                        </Allow>
                        <Allow any="products.cost_price">
                          <th className="px-3 py-2.5 text-right font-medium">Value</th>
                        </Allow>
                        {canAdjust && <th className="px-3 py-2.5 text-right font-medium">Action</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const days = daysToExpiry(r.exp_date)
                        const cost = r.average_cost ?? 0
                        const unit = r.product?.unit
                        return (
                          <tr key={r.id} className="border-t hover:bg-gray-50/60">
                            <td className="px-3 py-2.5">
                              <div
                                className="max-w-[18rem] truncate font-medium text-gray-900"
                                title={r.product?.name}
                              >
                                {r.product?.name ?? '—'}
                              </div>
                              <div className="text-xs text-gray-500">
                                {[r.product?.item_code || r.product?.sku, r.product?.category]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-gray-700">{r.batch_no || '—'}</td>
                            <td className="px-3 py-2.5 text-gray-700">{r.outlet_name || '—'}</td>
                            <td className="px-3 py-2.5 text-gray-700">{formatYmd(r.mfg_date)}</td>
                            <td className="px-3 py-2.5 font-medium text-gray-900">{formatYmd(r.exp_date)}</td>
                            <td className="px-3 py-2.5">
                              <Badge variant="outline" className={cn('font-medium', expiryBadgeClass(days))}>
                                {expiryLabel(days)}
                              </Badge>
                            </td>
                            <td className="px-3 py-2.5 text-right font-medium text-gray-900">
                              {formatQty(r.quantity, unit)}
                              {r.reserved_qty > 0 && (
                                <div className="text-xs font-normal text-gray-500">
                                  {formatQty(r.reserved_qty)} reserved
                                </div>
                              )}
                            </td>
                            <Allow any="products.cost_price">
                              <td className="px-3 py-2.5 text-right text-gray-700">{formatCurrency(cost)}</td>
                            </Allow>
                            <Allow any="products.cost_price">
                              <td
                                className={cn(
                                  'px-3 py-2.5 text-right font-semibold',
                                  isExpired ? 'text-red-700' : 'text-gray-900',
                                )}
                              >
                                {formatCurrency(Math.max(r.quantity, 0) * cost)}
                              </td>
                            </Allow>
                            {canAdjust && (
                              <td className="px-3 py-2.5 text-right">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="gap-1 text-red-700 hover:bg-red-50 hover:text-red-800"
                                  onClick={() => openWriteOff(r)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Write off
                                </Button>
                              </td>
                            )}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <PaginationControls
                  page={page}
                  totalPages={totalPages}
                  totalItems={data?.total ?? 0}
                  pageSize={PAGE_SIZE}
                  onPageChange={setPage}
                />
              </>
            )}
            <p className="mt-4 text-xs text-gray-500">
              A batch can be sold through its expiry date and counts as expired from the next day. Only batches
              with stock on hand are listed. Writing off records a stock adjustment against the batch, so it shows
              up in Stock Movement.
            </p>
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!writeOff} onOpenChange={(open) => !open && !writingOff && setWriteOff(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Write off stock</DialogTitle>
            <DialogDescription>
              {writeOff && (
                <>
                  {writeOff.product?.name}
                  {writeOff.batch_no ? ` · batch ${writeOff.batch_no}` : ''} · {writeOff.outlet_name} · expiry{' '}
                  {formatYmd(writeOff.exp_date)}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          {writeOff && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="write-off-qty">Quantity to write off</Label>
                <Input
                  id="write-off-qty"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={writeOff.quantity}
                  step="any"
                  value={writeOffQty}
                  onChange={(e) => setWriteOffQty(e.target.value)}
                />
                <p className="text-xs text-gray-500">
                  On hand: {formatQty(writeOff.quantity, writeOff.product?.unit)}
                  {canSeeCost && Number.isFinite(writeOffQtyNum) && writeOffQtyNum > 0 && (
                    <> · value {formatCurrency(writeOffQtyNum * (writeOff.average_cost ?? 0))}</>
                  )}
                </p>
                {Number.isFinite(writeOffQtyNum) && writeOffQtyNum > writeOff.quantity && (
                  <p className="text-xs text-red-600">You can&apos;t write off more than is on hand.</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="write-off-reason">Reason</Label>
                <Input
                  id="write-off-reason"
                  value={writeOffReason}
                  onChange={(e) => setWriteOffReason(e.target.value)}
                  placeholder="Reason for the write-off"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setWriteOff(null)} disabled={writingOff}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="gap-1"
              onClick={() => void submitWriteOff()}
              disabled={!writeOffValid || writingOff}
            >
              {writingOff ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Write off
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  )
}
