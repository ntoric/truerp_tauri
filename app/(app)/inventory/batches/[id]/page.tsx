'use client'

import { can } from '@/lib/permissions'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import DashboardLayout from '@/components/layout/DashboardLayout'
import SummaryStat from '@/components/widgets/SummaryStat'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import { cn, formatCurrency } from '@/lib/utils'
import { notifyError } from '@/lib/notify'
import { accountingExportDateStamp, downloadCsv } from '@/lib/accountingExport'
import { ArrowLeft, Boxes, Download, Layers, Package, RefreshCw, Wallet } from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import BrandLoader from '@/components/BrandLoader'

interface ProductInfo {
  id: string
  name: string
  sku?: string
  item_code?: string
  unit?: string
  category?: string
  enable_batching?: boolean
  sale_price?: number
  mrp?: number
}

interface BatchRow {
  id: string
  product_id: string
  outlet_id: string
  outlet_name?: string
  batch_no: string
  mfg_date?: string | null
  exp_date?: string | null
  quantity: number
  initial_quantity?: number
  reserved_qty?: number
  available_qty: number
  average_cost?: number
  sale_price?: number
  mrp?: number
  last_updated?: string
  updated_at?: string
  product?: ProductInfo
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

function formatDateTime(value?: string) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 2000) return '—'
  return d.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Days from today until expiry; negative once expired. */
function daysToExpiry(value?: string | null): number | null {
  const ymd = ymdOf(value)
  if (!ymd) return null
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((dateFromYmd(ymd).getTime() - today.getTime()) / 86_400_000)
}

function expiryStatus(days: number | null): { label: string; className: string } {
  if (days === null) return { label: 'No expiry', className: 'bg-gray-50 text-gray-600 border-gray-200' }
  if (days < 0) return { label: 'Expired', className: 'bg-red-50 text-red-700 border-red-200' }
  if (days === 0) return { label: 'Expires today', className: 'bg-orange-50 text-orange-700 border-orange-200' }
  if (days <= 30) {
    return {
      label: `Expires in ${days} day${days === 1 ? '' : 's'}`,
      className: days <= 7 ? 'bg-orange-50 text-orange-700 border-orange-200' : 'bg-amber-50 text-amber-700 border-amber-200',
    }
  }
  return { label: 'Good', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
}

function formatQty(qty: number | undefined, unit?: string) {
  const formatted = Number(qty ?? 0).toLocaleString(undefined, { maximumFractionDigits: 3 })
  return unit ? `${formatted} ${unit}` : formatted
}

export default function ProductBatchStockPage() {
  const params = useParams<{ id: string }>()
  const productId = String(params?.id ?? '')
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const canSeeCost = can(user, 'products.cost_price')

  const [product, setProduct] = useState<ProductInfo | null>(null)
  const [rows, setRows] = useState<BatchRow[]>([])
  const [loading, setLoading] = useState(true)
  const [outletId, setOutletId] = useState('all')
  const [search, setSearch] = useState('')
  const [hideEmpty, setHideEmpty] = useState(true)

  const load = useCallback(async () => {
    if (!productId) return
    setLoading(true)
    try {
      const [stockRes, productRes] = await Promise.all([
        apiFetch(`/inventory/stocks?product_id=${encodeURIComponent(productId)}`),
        apiFetch(`/products/${encodeURIComponent(productId)}`).catch(() => null),
      ])
      if (!stockRes.ok) throw new Error('Failed to load batch stock')
      const data = await stockRes.json()
      const list: BatchRow[] = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : []
      setRows(list)

      let info: ProductInfo | null = null
      if (productRes && productRes.ok) {
        const p = await productRes.json()
        info = (p?.data ?? p) as ProductInfo
      }
      // Fall back to the product preloaded on stock rows (e.g. no products.read permission).
      if (!info?.name) info = list.find((r) => r.product?.name)?.product ?? null
      setProduct(info)
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to load batch stock')
    } finally {
      setLoading(false)
    }
  }, [productId])

  useEffect(() => {
    if (!authLoading && user) void load()
  }, [authLoading, user, load])

  const warehouses = useMemo(() => {
    const map = new Map<string, string>()
    rows.forEach((r) => map.set(r.outlet_id, r.outlet_name || 'Unnamed warehouse'))
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [rows])

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (outletId !== 'all' && r.outlet_id !== outletId) return false
      if (hideEmpty && Number(r.quantity ?? 0) === 0) return false
      if (term && !(r.batch_no || '').toLowerCase().includes(term)) return false
      return true
    })
  }, [rows, outletId, hideEmpty, search])

  const summary = useMemo(() => {
    let qty = 0
    let available = 0
    let value = 0
    let expired = 0
    const batches = new Set<string>()
    visibleRows.forEach((r) => {
      const q = Number(r.quantity ?? 0)
      qty += q
      available += Number(r.available_qty ?? 0)
      if (q > 0) value += q * Number(r.average_cost ?? 0)
      batches.add((r.batch_no || '').trim() || '—')
      const days = daysToExpiry(r.exp_date)
      if (days !== null && days < 0 && q > 0) expired += q
    })
    return { batches: batches.size, qty, available, value, expired }
  }, [visibleRows])

  const unit = product?.unit
  const isBatched = product?.enable_batching !== false

  const exportCsv = () => {
    if (!visibleRows.length) return
    const header = [
      'Batch No', 'Warehouse', 'Mfg Date', 'Expiry Date', 'Status',
      'Initial Qty', 'Quantity', 'Reserved', 'Available',
      ...(canSeeCost ? ['Avg Cost', 'Stock Value'] : []),
      'Sale Price', 'MRP', 'Last Updated',
    ]
    const body = visibleRows.map((r) => {
      const q = Number(r.quantity ?? 0)
      return [
        r.batch_no || '',
        r.outlet_name || '',
        ymdOf(r.mfg_date) ?? '',
        ymdOf(r.exp_date) ?? '',
        expiryStatus(daysToExpiry(r.exp_date)).label,
        String(r.initial_quantity ?? ''),
        String(q),
        String(r.reserved_qty ?? 0),
        String(r.available_qty ?? 0),
        ...(canSeeCost ? [String(r.average_cost ?? 0), String(q > 0 ? q * Number(r.average_cost ?? 0) : 0)] : []),
        String(r.sale_price || product?.sale_price || ''),
        String(r.mrp || product?.mrp || ''),
        r.last_updated || r.updated_at || '',
      ]
    })
    const safeName = (product?.name || 'product').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()
    downloadCsv(`batch-stock-${safeName}-${accountingExportDateStamp()}.csv`, [header, ...body])
  }

  return (
    <DashboardLayout>
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <Button variant="ghost" size="sm" className="mt-0.5 h-8 w-8 p-0" onClick={() => router.back()} aria-label="Back">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="app-page-title">Batch Stock</h1>
              <p className="text-sm text-gray-600">
                {product?.name ?? (loading ? 'Loading…' : 'Product')}
                {[product?.item_code || product?.sku, product?.category].filter(Boolean).length > 0 && (
                  <span className="text-gray-400">
                    {' · '}
                    {[product?.item_code || product?.sku, product?.category].filter(Boolean).join(' · ')}
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/products" className="text-sm font-medium text-blue-600 hover:underline">
              Products
            </Link>
            <Link href="/inventory/expired" className="text-sm font-medium text-blue-600 hover:underline">
              Expired stock
            </Link>
          </div>
        </div>

        {product && !isBatched && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Batching is not enabled for this product. Stock is shown per warehouse without batch numbers.
          </div>
        )}

        <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', canSeeCost ? 'lg:grid-cols-4' : 'lg:grid-cols-3', loading && 'opacity-60')}>
          <SummaryStat tone="brand" icon={Layers} label="Batches" value={summary.batches.toLocaleString()} hint={`${visibleRows.length} batch-warehouse row${visibleRows.length === 1 ? '' : 's'}`} />
          <SummaryStat tone="default" icon={Package} label="Total quantity" value={formatQty(summary.qty, unit)} hint={`Available ${formatQty(summary.available, unit)}`} />
          <SummaryStat
            tone={summary.expired > 0 ? 'danger' : 'success'}
            icon={Boxes}
            label="Expired quantity"
            value={formatQty(summary.expired, unit)}
            hint={summary.expired > 0 ? 'Still on hand past expiry' : 'No expired stock on hand'}
          />
          {canSeeCost && (
            <SummaryStat tone="default" icon={Wallet} label="Stock value" value={formatCurrency(summary.value)} hint="At weighted average cost" />
          )}
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <CardTitle className="text-base">Stock by batch</CardTitle>
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-48 space-y-1.5">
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
                <div className="w-48 space-y-1.5">
                  <Label>Batch</Label>
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search batch no…" />
                </div>
                <div className="flex h-10 items-center gap-2">
                  <Switch id="hide-empty" checked={hideEmpty} onCheckedChange={setHideEmpty} />
                  <Label htmlFor="hide-empty" className="cursor-pointer">Hide zero stock</Label>
                </div>
                <Button variant="outline" size="sm" className="h-10 gap-1.5" onClick={() => void load()} disabled={loading}>
                  <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
                  Refresh
                </Button>
                <Button variant="outline" size="sm" className="h-10 gap-1.5" onClick={exportCsv} disabled={!visibleRows.length}>
                  <Download className="h-4 w-4" />
                  Export CSV
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading && rows.length === 0 ? (
              <div className="flex h-48 items-center justify-center">
                <BrandLoader />
              </div>
            ) : visibleRows.length === 0 ? (
              <PremiumEmpty
                compact
                icon={Layers}
                title="No batch stock"
                hint={rows.length ? 'No batches match the current filters.' : 'This product has no stock recorded in any batch yet.'}
              />
            ) : (
              <div className={cn('table-scroll rounded-lg border', loading && 'opacity-60')}>
                <table className="w-full whitespace-nowrap text-sm">
                  <thead className="bg-gray-50 text-left text-gray-600">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Batch</th>
                      <th className="px-3 py-2.5 font-medium">Warehouse</th>
                      <th className="px-3 py-2.5 font-medium">Mfg</th>
                      <th className="px-3 py-2.5 font-medium">Expiry</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                      <th className="px-3 py-2.5 text-right font-medium">Initial</th>
                      <th className="px-3 py-2.5 text-right font-medium">Quantity</th>
                      <th className="px-3 py-2.5 text-right font-medium">Reserved</th>
                      <th className="px-3 py-2.5 text-right font-medium">Available</th>
                      {canSeeCost && <th className="px-3 py-2.5 text-right font-medium">Avg Cost</th>}
                      {canSeeCost && <th className="px-3 py-2.5 text-right font-medium">Value</th>}
                      <th className="px-3 py-2.5 text-right font-medium">Sale Price</th>
                      <th className="px-3 py-2.5 text-right font-medium">MRP</th>
                      <th className="px-3 py-2.5 font-medium">Last Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((r) => {
                      const q = Number(r.quantity ?? 0)
                      const cost = Number(r.average_cost ?? 0)
                      const status = expiryStatus(daysToExpiry(r.exp_date))
                      const salePrice = Number(r.sale_price || product?.sale_price || 0)
                      const mrp = Number(r.mrp || product?.mrp || 0)
                      return (
                        <tr key={r.id} className="border-t hover:bg-gray-50/60">
                          <td className="px-3 py-2.5 font-medium text-gray-900">{r.batch_no || '—'}</td>
                          <td className="px-3 py-2.5 text-gray-700">{r.outlet_name || '—'}</td>
                          <td className="px-3 py-2.5 text-gray-700">{formatYmd(r.mfg_date)}</td>
                          <td className="px-3 py-2.5 text-gray-700">{formatYmd(r.exp_date)}</td>
                          <td className="px-3 py-2.5">
                            <Badge variant="outline" className={cn('font-medium', status.className)}>
                              {status.label}
                            </Badge>
                          </td>
                          <td className="px-3 py-2.5 text-right text-gray-700">
                            {r.initial_quantity ? formatQty(r.initial_quantity) : '—'}
                          </td>
                          <td className={cn('px-3 py-2.5 text-right font-medium', q < 0 ? 'text-red-600' : 'text-gray-900')}>
                            {formatQty(q, unit)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-gray-700">{formatQty(r.reserved_qty)}</td>
                          <td className="px-3 py-2.5 text-right text-gray-700">{formatQty(r.available_qty)}</td>
                          {canSeeCost && <td className="px-3 py-2.5 text-right text-gray-700">{formatCurrency(cost)}</td>}
                          {canSeeCost && (
                            <td className="px-3 py-2.5 text-right text-gray-900">{formatCurrency(q > 0 ? q * cost : 0)}</td>
                          )}
                          <td className="px-3 py-2.5 text-right text-gray-700">{salePrice ? formatCurrency(salePrice) : '—'}</td>
                          <td className="px-3 py-2.5 text-right text-gray-700">{mrp ? formatCurrency(mrp) : '—'}</td>
                          <td className="px-3 py-2.5 text-gray-500">{formatDateTime(r.last_updated || r.updated_at)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  )
}
