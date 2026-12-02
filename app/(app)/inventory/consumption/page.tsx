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
import { SearchableSelect } from '@/components/ui/searchable-select'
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
import {
  BarChart3,
  ClipboardList,
  Download,
  Package,
  Plus,
  RefreshCw,
  Trash2,
  TrendingDown,
  Wallet,
  X,
} from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import BrandLoader from '@/components/BrandLoader'

const PAGE_SIZE = 50

type View = 'entries' | 'usage'

const DEFAULT_PURPOSES = [
  'Internal use',
  'Kitchen / production',
  'Raw material',
  'Sample / giveaway',
  'Damage / wastage',
  'Staff use',
  'Other',
]

type DatePreset = 'today' | 'this_week' | 'this_month' | 'last_month' | 'last_30' | 'last_90' | 'this_year' | 'custom'

const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'last_30', label: 'Last 30 days' },
  { value: 'last_90', label: 'Last 90 days' },
  { value: 'this_year', label: 'This year' },
  { value: 'custom', label: 'Custom range' },
]

const USAGE_SORTS = [
  { value: 'usage', label: 'Highest usage' },
  { value: 'days_left', label: 'Running out soonest' },
  { value: 'consumed', label: 'Most consumed in-house' },
  { value: 'name', label: 'Item name' },
]

interface ConsumptionRow {
  id: string
  reference_id: string
  entry_date: string
  product_id: string
  product_name: string
  sku: string
  item_code: string
  unit: string
  category: string
  outlet_name: string
  batch_no: string
  quantity: number
  unit_cost?: number
  value?: number
  purpose: string
  notes: string
}

interface PurposeTotal {
  purpose: string
  entries: number
  qty: number
  value?: number
}

interface ConsumptionResponse {
  start_date: string
  end_date: string
  data: ConsumptionRow[]
  total: number
  summary: {
    entries: number
    products: number
    total_qty: number
    total_value?: number
    by_purpose: PurposeTotal[]
  }
}

interface UsageRow {
  product_id: string
  product_name: string
  sku: string
  item_code: string
  unit: string
  category: string
  sold_qty: number
  returned_qty: number
  consumed_qty: number
  other_out_qty: number
  usage_qty: number
  avg_daily_usage: number
  current_stock: number
  days_of_stock_left: number | null
  consumed_value?: number
}

interface UsageResponse {
  start_date: string
  end_date: string
  data: UsageRow[]
  total: number
  summary: {
    items: number
    days: number
    sold_qty: number
    returned_qty: number
    consumed_qty: number
    other_out_qty: number
    usage_qty: number
    consumed_value?: number
  }
}

interface InventoryItem {
  id: string
  name: string
  sku: string
  type: string
  unit: string
}

interface WarehouseOption {
  id: string
  name: string
}

interface BatchOption {
  batch_no: string
  available_qty: number
  exp_date?: string | null
}

interface DraftLine {
  key: number
  productId: string
  batchNo: string
  quantity: string
  batches: BatchOption[] | null // null while loading / not chosen
}

function localISO(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function presetRange(preset: DatePreset): { from: string; to: string } | null {
  const now = new Date()
  const daysAgo = (n: number) => {
    const d = new Date(now)
    d.setDate(now.getDate() - n)
    return d
  }
  switch (preset) {
    case 'today':
      return { from: localISO(now), to: localISO(now) }
    case 'this_week':
      return { from: localISO(daysAgo((now.getDay() + 6) % 7)), to: localISO(now) }
    case 'this_month':
      return { from: localISO(new Date(now.getFullYear(), now.getMonth(), 1)), to: localISO(now) }
    case 'last_month':
      return {
        from: localISO(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: localISO(new Date(now.getFullYear(), now.getMonth(), 0)),
      }
    case 'last_30':
      return { from: localISO(daysAgo(29)), to: localISO(now) }
    case 'last_90':
      return { from: localISO(daysAgo(89)), to: localISO(now) }
    case 'this_year':
      return { from: localISO(new Date(now.getFullYear(), 0, 1)), to: localISO(now) }
    default:
      return null
  }
}

function formatQty(qty: number, unit?: string) {
  const formatted = qty.toLocaleString(undefined, { maximumFractionDigits: 3 })
  return unit ? `${formatted} ${unit}` : formatted
}

function formatYmd(ymd: string) {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return ymd
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}

function formatDateTime(value: string) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}

function formatDays(days: number | null) {
  if (days === null) return '—'
  if (days >= 365) return '1 yr+'
  return `${days.toLocaleString(undefined, { maximumFractionDigits: days < 10 ? 1 : 0 })} d`
}

function daysLeftClass(days: number | null) {
  if (days === null) return 'text-gray-400'
  if (days < 7) return 'text-red-700'
  if (days < 30) return 'text-amber-700'
  return 'text-emerald-700'
}

function useDebounced<T>(value: T, delay = 350) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}

let lineKey = 0
const newLine = (): DraftLine => ({ key: ++lineKey, productId: '', batchNo: '', quantity: '', batches: null })

export default function StockConsumptionPage() {
  const { user, loading: authLoading } = useAuth()
  const canSeeCost = can(user, 'products.cost_price')
  const canAdjust = can(user, 'inventory.adjust')
  const initial = presetRange('this_month')!

  const [view, setView] = useState<View>('entries')
  const [preset, setPreset] = useState<DatePreset>('this_month')
  const [fromDate, setFromDate] = useState(initial.from)
  const [toDate, setToDate] = useState(initial.to)
  const [outletId, setOutletId] = useState('all')
  const [purpose, setPurpose] = useState('all')
  const [search, setSearch] = useState('')
  const [usageSort, setUsageSort] = useState('usage')
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)

  const [items, setItems] = useState<InventoryItem[]>([])
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([])
  const [usedPurposes, setUsedPurposes] = useState<string[]>([])
  const [entries, setEntries] = useState<ConsumptionResponse | null>(null)
  const [usage, setUsage] = useState<UsageResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)

  const [formOpen, setFormOpen] = useState(false)
  const [formOutlet, setFormOutlet] = useState('')
  const [formDate, setFormDate] = useState(localISO(new Date()))
  const [formPurpose, setFormPurpose] = useState(DEFAULT_PURPOSES[0])
  const [formCustomPurpose, setFormCustomPurpose] = useState('')
  const [formNotes, setFormNotes] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([newLine()])
  const [saving, setSaving] = useState(false)

  const [deleting, setDeleting] = useState<ConsumptionRow | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const debouncedSearch = useDebounced(search.trim())

  // Deep link from the reports directory: /inventory/consumption?tab=usage
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (new URLSearchParams(window.location.search).get('tab') === 'usage') setView('usage')
  }, [])

  useEffect(() => {
    if (authLoading || !user) return
    void (async () => {
      try {
        const [itemsRes, whRes] = await Promise.all([
          apiFetch('/inventory/items'),
          apiFetch('/warehouses?is_active=true'),
        ])
        if (itemsRes.ok) {
          setItems(asArray<InventoryItem>(await itemsRes.json()).filter((i) => i.type === 'product'))
        }
        if (whRes.ok) setWarehouses(asArray<WarehouseOption>(await whRes.json()))
      } catch (err) {
        console.error(err)
      }
    })()
  }, [authLoading, user])

  useEffect(() => {
    if (authLoading || !user) return
    void (async () => {
      try {
        const res = await apiFetch('/inventory/consumptions/purposes')
        if (res.ok) {
          const json = await res.json()
          setUsedPurposes(asArray<string>(json.purposes))
        }
      } catch (err) {
        console.error(err)
      }
    })()
  }, [authLoading, user, reloadKey])

  const itemOptions = useMemo(
    () => items.map((i) => ({ value: i.id, label: i.sku ? `${i.name} (${i.sku})` : i.name })),
    [items],
  )
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const purposeOptions = useMemo(
    () => Array.from(new Set([...DEFAULT_PURPOSES, ...usedPurposes])),
    [usedPurposes],
  )

  const filterParams = useMemo(() => {
    const params = new URLSearchParams()
    params.set('from_date', fromDate)
    params.set('to_date', toDate)
    if (outletId !== 'all') params.set('outlet_id', outletId)
    if (debouncedSearch) params.set('search', debouncedSearch)
    if (view === 'entries' && purpose !== 'all') params.set('purpose', purpose)
    if (view === 'usage') params.set('sort', usageSort)
    return params.toString()
  }, [fromDate, toDate, outletId, debouncedSearch, purpose, view, usageSort])

  const endpoint = view === 'entries' ? '/inventory/consumptions' : '/inventory/consumptions/usage'

  const buildUrl = useCallback(
    (pageNum: number, perPage: number) => {
      const params = new URLSearchParams(filterParams)
      params.set('page', String(pageNum))
      params.set('per_page', String(perPage))
      return `${endpoint}?${params.toString()}`
    },
    [filterParams, endpoint],
  )

  const rangeValid = !!fromDate && !!toDate && toDate >= fromDate

  useEffect(() => {
    setPage(1)
  }, [filterParams])

  useEffect(() => {
    if (authLoading || !user || !rangeValid) return
    let cancelled = false
    setLoading(true)
    void (async () => {
      try {
        const res = await apiFetch(buildUrl(page, PAGE_SIZE), { timeoutMs: 60000 })
        if (!res.ok) {
          const err = await res.json().catch(() => ({}))
          throw new Error(err.error || 'Failed to load stock consumption')
        }
        const json = await res.json()
        if (cancelled) return
        if (view === 'entries') {
          setEntries({ ...json, data: asArray<ConsumptionRow>(json.data) })
        } else {
          setUsage({ ...json, data: asArray<UsageRow>(json.data) })
        }
      } catch (err) {
        if (!cancelled) notifyError(err instanceof Error ? err.message : 'Failed to load stock consumption')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authLoading, user, buildUrl, page, rangeValid, view, reloadKey])

  const onPresetChange = (value: DatePreset) => {
    setPreset(value)
    const range = presetRange(value)
    if (range) {
      setFromDate(range.from)
      setToDate(range.to)
    }
  }

  const hasFilters = outletId !== 'all' || !!search || (view === 'entries' && purpose !== 'all')
  const clearFilters = () => {
    setOutletId('all')
    setSearch('')
    setPurpose('all')
  }

  // ---------------------------------------------------------------------
  // Export
  // ---------------------------------------------------------------------

  const exportCsv = async () => {
    setExporting(true)
    try {
      const res = await apiFetch(buildUrl(1, 0), { timeoutMs: 120000 })
      if (!res.ok) throw new Error('Failed to fetch stock consumption')
      const json = await res.json()
      if (view === 'entries') {
        const rows = asArray<ConsumptionRow>(json.data)
        await downloadCsv(
          `stock_consumption_${accountingExportDateStamp()}.csv`,
          [
            [
              'Date',
              'Item',
              'SKU',
              'Item Code',
              'Category',
              'Warehouse',
              'Batch',
              'Quantity',
              'Unit',
              ...(canSeeCost ? ['Unit Cost', 'Value'] : []),
              'Purpose',
              'Notes',
            ],
            ...rows.map((r) => [
              localISO(new Date(r.entry_date)),
              r.product_name,
              r.sku,
              r.item_code,
              r.category,
              r.outlet_name,
              r.batch_no,
              r.quantity,
              r.unit,
              ...(canSeeCost ? [(r.unit_cost ?? 0).toFixed(2), (r.value ?? 0).toFixed(2)] : []),
              r.purpose,
              r.notes,
            ]),
          ],
          { label: 'Exporting stock consumption' },
        )
      } else {
        const rows = asArray<UsageRow>(json.data)
        await downloadCsv(
          `stock_usage_${accountingExportDateStamp()}.csv`,
          [
            [
              'Item',
              'SKU',
              'Item Code',
              'Category',
              'Unit',
              'Sold',
              'Sales Returns',
              'Consumed In-house',
              ...(canSeeCost ? ['Consumed Value'] : []),
              'Total Usage',
              'Avg Daily Usage',
              'Current Stock',
              'Days of Stock Left',
              'Other Outflow',
            ],
            ...rows.map((r) => [
              r.product_name,
              r.sku,
              r.item_code,
              r.category,
              r.unit,
              r.sold_qty,
              r.returned_qty,
              r.consumed_qty,
              ...(canSeeCost ? [(r.consumed_value ?? 0).toFixed(2)] : []),
              r.usage_qty,
              r.avg_daily_usage.toFixed(3),
              r.current_stock,
              r.days_of_stock_left === null ? '' : r.days_of_stock_left.toFixed(1),
              r.other_out_qty,
            ]),
          ],
          { label: 'Exporting stock usage' },
        )
      }
      notifySuccess('Exported')
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to export')
    } finally {
      setExporting(false)
    }
  }

  // ---------------------------------------------------------------------
  // Record consumption
  // ---------------------------------------------------------------------

  const openForm = () => {
    setFormOutlet(outletId !== 'all' ? outletId : warehouses.length === 1 ? warehouses[0].id : '')
    setFormDate(localISO(new Date()))
    setFormPurpose(DEFAULT_PURPOSES[0])
    setFormCustomPurpose('')
    setFormNotes('')
    setLines([newLine()])
    setFormOpen(true)
  }

  const loadBatches = useCallback(async (key: number, productId: string, outlet: string) => {
    if (!productId || !outlet) {
      setLines((ls) => ls.map((l) => (l.key === key ? { ...l, batches: null, batchNo: '' } : l)))
      return
    }
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, batches: null } : l)))
    try {
      const params = new URLSearchParams({ product_id: productId, outlet_id: outlet, available_only: 'true' })
      const res = await apiFetch(`/inventory/stocks?${params.toString()}`)
      const batches: BatchOption[] = res.ok
        ? asArray<BatchOption>(await res.json()).map((b) => ({
            batch_no: b.batch_no || '',
            available_qty: b.available_qty,
            exp_date: b.exp_date,
          }))
        : []
      setLines((ls) =>
        ls.map((l) =>
          l.key === key && l.productId === productId
            ? {
                ...l,
                batches,
                // Batches come back earliest-expiry first; default to that one.
                batchNo: batches.some((b) => b.batch_no === l.batchNo) ? l.batchNo : (batches[0]?.batch_no ?? ''),
              }
            : l,
        ),
      )
    } catch (err) {
      console.error(err)
      setLines((ls) => ls.map((l) => (l.key === key ? { ...l, batches: [] } : l)))
    }
  }, [])

  // A new warehouse means different stock: reload every line's batches.
  useEffect(() => {
    if (!formOpen) return
    lines.forEach((l) => {
      if (l.productId) void loadBatches(l.key, l.productId, formOutlet)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOutlet, formOpen])

  const updateLine = (key: number, patch: Partial<DraftLine>) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }

  const onLineProduct = (key: number, productId: string) => {
    updateLine(key, { productId, batchNo: '', batches: null })
    void loadBatches(key, productId, formOutlet)
  }

  const lineAvailable = (l: DraftLine): number | null => {
    if (!l.batches) return null
    return l.batches.find((b) => b.batch_no === l.batchNo)?.available_qty ?? 0
  }

  const lineError = (l: DraftLine): string | null => {
    if (!l.productId) return null
    if (l.batches && l.batches.length === 0) return 'No stock in this warehouse'
    const qty = Number(l.quantity)
    if (!l.quantity) return null
    if (!Number.isFinite(qty) || qty <= 0) return 'Enter a quantity above zero'
    const avail = lineAvailable(l)
    if (avail !== null) {
      // Same item + batch on several lines draws on the same stock.
      const used = lines
        .filter((o) => o.productId === l.productId && o.batchNo === l.batchNo)
        .reduce((s, o) => s + (Number(o.quantity) || 0), 0)
      if (used > avail + 1e-9) return `Only ${formatQty(avail)} available`
    }
    return null
  }

  const effectivePurpose = formPurpose === 'Other' ? formCustomPurpose.trim() || 'Other' : formPurpose
  const filledLines = lines.filter((l) => l.productId)
  const formValid =
    !!formOutlet &&
    !!formDate &&
    !!effectivePurpose &&
    filledLines.length > 0 &&
    filledLines.every((l) => l.batches !== null && Number(l.quantity) > 0 && !lineError(l))

  const submitForm = async () => {
    if (!formValid) return
    setSaving(true)
    try {
      const res = await apiFetch('/inventory/consumptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outlet_id: formOutlet,
          entry_date: formDate,
          purpose: effectivePurpose,
          notes: formNotes.trim(),
          items: filledLines.map((l) => ({
            product_id: l.productId,
            batch_no: l.batchNo,
            quantity: Number(l.quantity),
          })),
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to record consumption')
      }
      notifySuccess(`Recorded consumption of ${filledLines.length} item${filledLines.length === 1 ? '' : 's'}`)
      setFormOpen(false)
      setView('entries')
      setReloadKey((k) => k + 1)
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to record consumption')
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      const res = await apiFetch(`/inventory/consumptions/${deleting.id}`, { method: 'DELETE' })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to delete entry')
      }
      notifySuccess('Entry deleted and stock restored')
      setDeleting(null)
      setReloadKey((k) => k + 1)
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to delete entry')
    } finally {
      setDeleteBusy(false)
    }
  }

  const data = view === 'entries' ? entries : usage
  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const entryRows = entries?.data ?? []
  const usageRows = usage?.data ?? []

  return (
    <DashboardLayout>
      <div className="space-y-3">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="app-page-title">Stock Consumption</h1>
          <div className="flex items-center gap-3">
            <Link href="/inventory" className="text-sm font-medium text-blue-600 hover:underline">
              Stock
            </Link>
            <Link href="/inventory/movements" className="text-sm font-medium text-blue-600 hover:underline">
              Stock movement
            </Link>
            {canAdjust && (
              <Button type="button" size="sm" className="gap-1" onClick={openForm}>
                <Plus className="h-4 w-4" />
                Record consumption
              </Button>
            )}
          </div>
        </div>

        <Card>
          <CardContent className="space-y-3 pt-4">
            <div className="inline-flex rounded-lg border bg-gray-50 p-1">
              {(
                [
                  { value: 'entries', label: 'Consumption entries', icon: ClipboardList },
                  { value: 'usage', label: 'Usage report', icon: BarChart3 },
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

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
              <div className="space-y-1.5">
                <Label>Period</Label>
                <Select value={preset} onValueChange={(v) => onPresetChange(v as DatePreset)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DATE_PRESETS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>From</Label>
                <Input
                  type="date"
                  value={fromDate}
                  max={toDate}
                  onChange={(e) => {
                    setPreset('custom')
                    setFromDate(e.target.value)
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label>To</Label>
                <Input
                  type="date"
                  value={toDate}
                  min={fromDate}
                  onChange={(e) => {
                    setPreset('custom')
                    setToDate(e.target.value)
                  }}
                />
              </div>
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
              {view === 'entries' ? (
                <div className="space-y-1.5">
                  <Label>Purpose</Label>
                  <Select value={purpose} onValueChange={setPurpose}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All purposes</SelectItem>
                      {purposeOptions.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label>Sort by</Label>
                  <Select value={usageSort} onValueChange={setUsageSort}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {USAGE_SORTS.map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Search</Label>
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={view === 'entries' ? 'Item, SKU, batch, notes…' : 'Item name or SKU…'}
                />
              </div>
            </div>
            {hasFilters && (
              <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={clearFilters}>
                <X className="h-4 w-4" />
                Clear filters
              </Button>
            )}
            {toDate < fromDate && (
              <p className="text-sm text-red-600">The end date must be on or after the start date.</p>
            )}
          </CardContent>
        </Card>

        {view === 'entries' && entries && (
          <>
            <div
              className={cn(
                'grid grid-cols-1 gap-3 sm:grid-cols-2',
                canSeeCost ? 'lg:grid-cols-4' : 'lg:grid-cols-3',
                loading && 'opacity-60',
              )}
            >
              <SummaryStat
                tone="brand"
                icon={ClipboardList}
                label="Entries"
                value={entries.summary.entries.toLocaleString()}
                hint={`${formatYmd(entries.start_date)} → ${formatYmd(entries.end_date)}`}
              />
              <SummaryStat
                tone="default"
                icon={Package}
                label="Items consumed"
                value={entries.summary.products.toLocaleString()}
              />
              <SummaryStat
                tone="warning"
                icon={TrendingDown}
                label="Quantity consumed"
                value={formatQty(entries.summary.total_qty)}
                hint="Across all units"
              />
              {canSeeCost && entries.summary.total_value !== undefined && (
                <SummaryStat
                  tone="danger"
                  icon={Wallet}
                  label="Consumption value"
                  value={formatCurrency(entries.summary.total_value)}
                  hint="At cost when consumed"
                />
              )}
            </div>
            {entries.summary.by_purpose.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {entries.summary.by_purpose.map((p) => (
                  <button
                    key={p.purpose || '—'}
                    type="button"
                    onClick={() => setPurpose(purpose === p.purpose ? 'all' : p.purpose)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs transition-colors',
                      purpose === p.purpose
                        ? 'border-blue-300 bg-blue-50 text-blue-800'
                        : 'bg-white text-gray-700 hover:bg-gray-50',
                    )}
                  >
                    <span className="font-medium">{p.purpose || 'Unspecified'}</span>
                    <span className="text-gray-500">
                      {' '}
                      · {p.entries} · {formatQty(p.qty)}
                      {canSeeCost && p.value !== undefined ? ` · ${formatCurrency(p.value)}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {view === 'usage' && usage && (
          <div
            className={cn(
              'grid grid-cols-1 gap-3 sm:grid-cols-2',
              canSeeCost ? 'lg:grid-cols-4' : 'lg:grid-cols-3',
              loading && 'opacity-60',
            )}
          >
            <SummaryStat
              tone="brand"
              icon={Package}
              label="Items with outflow"
              value={usage.summary.items.toLocaleString()}
              hint={`${usage.summary.days} day${usage.summary.days === 1 ? '' : 's'}`}
            />
            <SummaryStat
              tone="default"
              icon={TrendingDown}
              label="Net sold"
              value={formatQty(usage.summary.sold_qty - usage.summary.returned_qty)}
              hint={`Sold ${formatQty(usage.summary.sold_qty)} · returned ${formatQty(usage.summary.returned_qty)}`}
            />
            <SummaryStat
              tone="warning"
              icon={ClipboardList}
              label="Consumed in-house"
              value={formatQty(usage.summary.consumed_qty)}
              hint={`Other outflow ${formatQty(usage.summary.other_out_qty)}`}
            />
            {canSeeCost && usage.summary.consumed_value !== undefined && (
              <SummaryStat
                tone="danger"
                icon={Wallet}
                label="Consumption value"
                value={formatCurrency(usage.summary.consumed_value)}
                hint="At cost when consumed"
              />
            )}
          </div>
        )}

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  {view === 'entries' ? 'Consumption entries' : 'Item-wise usage'}
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {view === 'entries'
                    ? 'Stock used in-house rather than sold, newest first.'
                    : 'Net sales plus in-house consumption per item, with the daily usage rate and how long current stock lasts.'}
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
                  disabled={exporting || total === 0}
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
            ) : view === 'entries' ? (
              entryRows.length === 0 ? (
                <PremiumEmpty
                  compact
                  icon={ClipboardList}
                  title="No consumption recorded"
                  hint={
                    canAdjust
                      ? 'Record stock used in-house — kitchen or production use, samples, damage — to track it here.'
                      : 'No consumption entries match these filters.'
                  }
                />
              ) : (
                <div className={cn('table-scroll rounded-lg border', loading && 'opacity-60')}>
                  <table className="w-full whitespace-nowrap text-sm">
                    <thead className="bg-gray-50 text-left text-gray-600">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Date</th>
                        <th className="px-3 py-2.5 font-medium">Item</th>
                        <th className="px-3 py-2.5 font-medium">Warehouse</th>
                        <th className="px-3 py-2.5 font-medium">Batch</th>
                        <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                        <Allow any="products.cost_price">
                          <th className="px-3 py-2.5 text-right font-medium">Unit Cost</th>
                        </Allow>
                        <Allow any="products.cost_price">
                          <th className="px-3 py-2.5 text-right font-medium">Value</th>
                        </Allow>
                        <th className="px-3 py-2.5 font-medium">Purpose</th>
                        <th className="px-3 py-2.5 font-medium">Notes</th>
                        {canAdjust && <th className="px-3 py-2.5" />}
                      </tr>
                    </thead>
                    <tbody>
                      {entryRows.map((r) => (
                        <tr key={r.id} className="border-t hover:bg-gray-50/60">
                          <td className="px-3 py-2.5 text-gray-700">{formatDateTime(r.entry_date)}</td>
                          <td className="px-3 py-2.5">
                            <div className="max-w-[16rem] truncate font-medium text-gray-900" title={r.product_name}>
                              {r.product_name}
                            </div>
                            <div className="text-xs text-gray-500">
                              {[r.item_code || r.sku, r.category].filter(Boolean).join(' · ')}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-gray-700">{r.outlet_name || '—'}</td>
                          <td className="px-3 py-2.5 text-gray-700">{r.batch_no || '—'}</td>
                          <td className="px-3 py-2.5 text-right font-medium text-red-700">
                            −{formatQty(r.quantity, r.unit)}
                          </td>
                          <Allow any="products.cost_price">
                            <td className="px-3 py-2.5 text-right text-gray-700">{formatCurrency(r.unit_cost ?? 0)}</td>
                          </Allow>
                          <Allow any="products.cost_price">
                            <td className="px-3 py-2.5 text-right font-semibold text-gray-900">
                              {formatCurrency(r.value ?? 0)}
                            </td>
                          </Allow>
                          <td className="px-3 py-2.5">
                            <Badge variant="outline" className="border-violet-200 bg-violet-50 font-medium text-violet-700">
                              {r.purpose || 'Unspecified'}
                            </Badge>
                          </td>
                          <td className="max-w-[16rem] truncate px-3 py-2.5 text-gray-600" title={r.notes}>
                            {r.notes || '—'}
                          </td>
                          {canAdjust && (
                            <td className="px-3 py-2.5 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0 text-gray-500 hover:bg-red-50 hover:text-red-700"
                                onClick={() => setDeleting(r)}
                                aria-label="Delete entry"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : usageRows.length === 0 ? (
              <PremiumEmpty
                compact
                icon={BarChart3}
                title="No outflow in this period"
                hint="No items were sold or consumed in the selected period."
              />
            ) : (
              <div className={cn('table-scroll rounded-lg border', loading && 'opacity-60')}>
                <table className="w-full whitespace-nowrap text-sm">
                  <thead className="bg-gray-50 text-left text-gray-600">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Item</th>
                      <th className="px-3 py-2.5 text-right font-medium">Sold</th>
                      <th className="px-3 py-2.5 text-right font-medium">Returns</th>
                      <th className="px-3 py-2.5 text-right font-medium">Consumed</th>
                      <th className="px-3 py-2.5 text-right font-medium">Total usage</th>
                      <th className="px-3 py-2.5 text-right font-medium">Avg / day</th>
                      <th className="px-3 py-2.5 text-right font-medium">In stock</th>
                      <th className="px-3 py-2.5 text-right font-medium">Days left</th>
                      <th className="px-3 py-2.5 text-right font-medium">Other out</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usageRows.map((r) => (
                      <tr key={r.product_id} className="border-t hover:bg-gray-50/60">
                        <td className="px-3 py-2.5">
                          <div className="max-w-[18rem] truncate font-medium text-gray-900" title={r.product_name}>
                            {r.product_name || '—'}
                          </div>
                          <div className="text-xs text-gray-500">
                            {[r.item_code || r.sku, r.category, r.unit].filter(Boolean).join(' · ')}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right text-gray-700">{r.sold_qty ? formatQty(r.sold_qty) : '—'}</td>
                        <td className="px-3 py-2.5 text-right text-emerald-700">
                          {r.returned_qty ? `−${formatQty(r.returned_qty)}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right text-gray-700">
                          {r.consumed_qty ? formatQty(r.consumed_qty) : '—'}
                          {canSeeCost && !!r.consumed_value && (
                            <div className="text-xs text-gray-500">{formatCurrency(r.consumed_value)}</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-gray-900">
                          {formatQty(r.usage_qty, r.unit)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-gray-700">
                          {r.avg_daily_usage > 0 ? formatQty(Number(r.avg_daily_usage.toFixed(3))) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right text-gray-900">{formatQty(r.current_stock, r.unit)}</td>
                        <td className={cn('px-3 py-2.5 text-right font-semibold', daysLeftClass(r.days_of_stock_left))}>
                          {formatDays(r.days_of_stock_left)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-gray-500">
                          {r.other_out_qty ? formatQty(r.other_out_qty) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {total > 0 && (
              <PaginationControls
                page={page}
                totalPages={totalPages}
                totalItems={total}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            )}
            <p className="mt-4 text-xs text-gray-500">
              {view === 'entries' ? (
                <>
                  Each entry reduces stock in its warehouse and batch and shows in Stock Movement as Consumption.
                  Deleting an entry puts the stock back. Value uses the batch&apos;s average cost when it was consumed.
                </>
              ) : (
                <>
                  Total usage = sold − sales returns + consumed in-house. Avg / day spreads usage over every day in the
                  period; days left = current stock ÷ avg / day. Other out (negative adjustments, purchase returns,
                  transfers) is shown for reference and isn&apos;t counted as usage.
                </>
              )}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Record consumption */}
      <Dialog open={formOpen} onOpenChange={(open) => !saving && setFormOpen(open)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Record consumption</DialogTitle>
            <DialogDescription>
              Stock used in-house rather than sold. It&apos;s taken out of the chosen warehouse straight away.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Warehouse</Label>
                <Select value={formOutlet} onValueChange={setFormOutlet}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select warehouse" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="consumption-date">Date</Label>
                <Input
                  id="consumption-date"
                  type="date"
                  value={formDate}
                  max={localISO(new Date())}
                  onChange={(e) => setFormDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Purpose</Label>
                <Select value={formPurpose} onValueChange={setFormPurpose}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {purposeOptions.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {formPurpose === 'Other' && (
                <div className="space-y-1.5 sm:col-span-3">
                  <Label htmlFor="consumption-purpose">Describe the purpose</Label>
                  <Input
                    id="consumption-purpose"
                    value={formCustomPurpose}
                    maxLength={100}
                    onChange={(e) => setFormCustomPurpose(e.target.value)}
                    placeholder="e.g. Festival decoration"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label>Items</Label>
              {!formOutlet && <p className="text-xs text-amber-700">Choose a warehouse to see available stock.</p>}
              <div className="space-y-2">
                {lines.map((l) => {
                  const item = itemById.get(l.productId)
                  const avail = lineAvailable(l)
                  const err = lineError(l)
                  const multiBatch = !!l.batches && (l.batches.length > 1 || (l.batches[0]?.batch_no ?? '') !== '')
                  return (
                    <div key={l.key} className="rounded-lg border p-2.5">
                      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_11rem_8rem_auto] sm:items-start">
                        <SearchableSelect
                          value={l.productId}
                          onValueChange={(v) => onLineProduct(l.key, v)}
                          options={itemOptions}
                          placeholder="Select item"
                          searchPlaceholder="Search items…"
                          disabled={!formOutlet}
                        />
                        {multiBatch ? (
                          <Select value={l.batchNo || '__none__'} onValueChange={(v) => updateLine(l.key, { batchNo: v === '__none__' ? '' : v })}>
                            <SelectTrigger>
                              <SelectValue placeholder="Batch" />
                            </SelectTrigger>
                            <SelectContent>
                              {l.batches!.map((b) => (
                                <SelectItem key={b.batch_no || '__none__'} value={b.batch_no || '__none__'}>
                                  {b.batch_no || 'No batch'} · {formatQty(b.available_qty)}
                                  {b.exp_date ? ` · exp ${formatYmd(b.exp_date)}` : ''}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <div className="flex h-10 items-center text-xs text-gray-500">
                            {l.productId && l.batches === null
                              ? 'Checking stock…'
                              : avail !== null
                                ? `Available ${formatQty(avail, item?.unit)}`
                                : ''}
                          </div>
                        )}
                        <Input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          placeholder={item?.unit ? `Qty (${item.unit})` : 'Qty'}
                          value={l.quantity}
                          disabled={!l.productId}
                          onChange={(e) => updateLine(l.key, { quantity: e.target.value })}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-10 w-10 p-0 text-gray-500 hover:text-red-700"
                          onClick={() => setLines((ls) => (ls.length === 1 ? [newLine()] : ls.filter((o) => o.key !== l.key)))}
                          aria-label="Remove line"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
                    </div>
                  )
                })}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1"
                onClick={() => setLines((ls) => [...ls, newLine()])}
                disabled={!formOutlet}
              >
                <Plus className="h-4 w-4" />
                Add item
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="consumption-notes">Notes (optional)</Label>
              <Input
                id="consumption-notes"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="e.g. Used for the weekend catering order"
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="button" className="gap-1" onClick={() => void submitForm()} disabled={!formValid || saving}>
              {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <ClipboardList className="h-4 w-4" />}
              Record consumption
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!deleting} onOpenChange={(open) => !open && !deleteBusy && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete consumption entry?</DialogTitle>
            <DialogDescription>
              {deleting && (
                <>
                  {formatQty(deleting.quantity, deleting.unit)} of {deleting.product_name}
                  {deleting.batch_no ? ` (batch ${deleting.batch_no})` : ''} will be put back into{' '}
                  {deleting.outlet_name || 'the warehouse'}.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleting(null)} disabled={deleteBusy}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="gap-1"
              onClick={() => void confirmDelete()}
              disabled={deleteBusy}
            >
              {deleteBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  )
}
