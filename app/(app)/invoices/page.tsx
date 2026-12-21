'use client'

import Allow from '@/components/Allow'
import { useEffect, useState } from 'react'
import { useStatsDefaultOpen } from '@/hooks/useAppearance'
import Link from 'next/link'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import { isSuperAdmin } from '@/lib/roles'
import { can } from '@/lib/permissions'
import DashboardLayout from '@/components/layout/DashboardLayout'
import SummaryStat from '@/components/widgets/SummaryStat'
import PageHeader from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { SearchableSelect, type SearchableSelectOption } from '@/components/ui/searchable-select'
import { formatCurrency, formatDate } from '@/lib/utils'
import { PAYMENT_METHODS, formatPaymentMethod, formatPaymentSplitsLabel } from '@/lib/paymentSplits'
import { accountingExportDateStamp, downloadBlob, downloadCsv } from '@/lib/accountingExport'
import { notifyError, notifySuccess } from '@/lib/notify'
import {
  DEFAULT_BULK_DOWNLOAD_LIMIT,
  downloadInvoicePdf,
  downloadInvoicePdfsZip,
  fetchBulkDownloadLimit,
} from '@/lib/printDocument'
import { runWithExportProgress } from '@/lib/exportProgress'
import { displayAdditionalChargeRows } from '@/lib/additionalCharges'
import { Plus, Search, FileText, Download, MoreVertical, Edit, X, Trash2, Eye, Printer, Loader2, Package, BarChart3, ChevronUp, ChevronDown, ArrowUpDown, Gift } from 'lucide-react'
import { DEFAULT_PAGE_SIZE } from '@/hooks/usePagination'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { useCancelReasonDialog } from '@/hooks/useCancelReasonDialog'
import PaginationControls from '@/components/ui/pagination-controls'
import PremiumEmpty from '@/components/ui/premium-empty'
import BulkCreateProductsDialog from '@/components/BulkCreateProductsDialog'
import type { LoyaltySettings } from '@/lib/loyalty-types'
import BrandLoader from '@/components/BrandLoader'
import PrintInvoiceDialog, { type PrintInvoiceTarget } from '@/components/PrintInvoiceDialog'

interface Invoice {
  id: string
  invoice_number: string
  customer?: { name: string }
  party?: { name: string }
  total_amount: number
  status: string
  date: string
  due_date?: string
  is_pos?: boolean
  loyalty_points_earned?: number
  loyalty_points_redeemed?: number
  loyalty_discount?: number
  loyalty_cash_earned?: number
  loyalty_cash_redeemed?: number
  payment_mode?: string
  payment_splits?: { mode: string; amount: number }[]
}

interface InvoiceStats {
  total_sales: number
  paid: number
  unpaid: number
  cancelled: number
}

interface InvoiceListResponse {
  invoices: Invoice[] | null
  total: number
}

type InvoiceSortKey = 'invoice_number' | 'date' | 'status'
type SortDir = 'asc' | 'desc'

function partyLabel(inv: Invoice) {
  return inv.party?.name || inv.customer?.name || 'N/A'
}

function SortableHeader({
  label,
  column,
  sortKey,
  sortDir,
  onSort,
}: {
  label: string
  column: InvoiceSortKey
  sortKey: InvoiceSortKey
  sortDir: SortDir
  onSort: (key: InvoiceSortKey) => void
}) {
  const active = sortKey === column
  return (
    <th
      className="pb-3 font-medium"
      aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className="inline-flex items-center gap-1 hover:text-gray-800"
        title={`Sort by ${label} ${active && sortDir === 'desc' ? 'ascending' : 'descending'}`}
        aria-label={`Sort by ${label} ${active && sortDir === 'desc' ? 'ascending' : 'descending'}`}
      >
        {label}
        {active ? (
          sortDir === 'asc' ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )
        ) : (
          <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />
        )}
      </button>
    </th>
  )
}

export default function InvoicesPage() {
  const { confirm, confirmDialog } = useConfirmDialog()
  const { user } = useAuth()
  const { requestCancelReason, cancelReasonDialog } = useCancelReasonDialog()
  const canDelete = can(user, 'invoices.delete')
  // Same permission the API checks.
  const canCancelPaid = can(user, 'invoices.cancel')
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [stats, setStats] = useState<InvoiceStats>({ total_sales: 0, paid: 0, unpaid: 0, cancelled: 0 })
  const [showStats, setShowStats] = useStatsDefaultOpen()
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [partyId, setPartyId] = useState('')
  const [paymentMode, setPaymentMode] = useState('')
  const [partyOptions, setPartyOptions] = useState<SearchableSelectOption[]>([])
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortKey, setSortKey] = useState<InvoiceSortKey>('invoice_number')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const pageSize = DEFAULT_PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [printTarget, setPrintTarget] = useState<PrintInvoiceTarget | null>(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [previewData, setPreviewData] = useState<any>(null)
  const previewHasTax = (previewData?.items || []).some((item: any) => Number(item.tax_rate) > 0)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [showBulkCreateProducts, setShowBulkCreateProducts] = useState(false)
  const [selectedInvoices, setSelectedInvoices] = useState<Set<string>>(new Set())
  const [bulkDownloading, setBulkDownloading] = useState(false)
  const [bulkLimit, setBulkLimit] = useState(DEFAULT_BULK_DOWNLOAD_LIMIT)
  const [loyaltySettings, setLoyaltySettings] = useState<LoyaltySettings | null>(null)

  useEffect(() => {
    fetchInvoices()
  }, [filter, partyId, paymentMode, dateFrom, dateTo, debouncedSearch, sortKey, sortDir, page])

  useEffect(() => {
    fetchStats()
  }, [filter, partyId, paymentMode, dateFrom, dateTo])

  // Party list for the "filter by party" dropdown.
  useEffect(() => {
    apiFetch('/parties')
      .then(async (res) => {
        if (!res.ok) return
        const data = await res.json()
        const list: { id: string; name: string }[] = Array.isArray(data) ? data : []
        setPartyOptions(
          list
            .filter((p) => p?.id)
            .map((p) => ({ value: p.id, label: p.name || 'Unnamed party' }))
            .sort((a, b) => a.label.localeCompare(b.label)),
        )
      })
      .catch((err) => console.error(err))
  }, [])

  useEffect(() => {
    fetchLoyaltySettings()
  }, [])

  // Bulk download cap is configurable in Developer Settings (super admin only);
  // everyone else uses the default and the backend enforces the limit anyway.
  useEffect(() => {
    if (!isSuperAdmin(user?.role)) return
    fetchBulkDownloadLimit().then(setBulkLimit).catch(() => {})
  }, [user?.role])

  // Debounce the search box so each keystroke doesn't hit the API.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(1)
      setSelectedInvoices(new Set())
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (previewId) {
      fetchPreview(previewId)
    } else {
      setPreviewData(null)
    }
  }, [previewId])

  const buildInvoiceParams = (targetPage: number, perPage: number) => {
    const params = new URLSearchParams()
    if (filter) params.append('status', filter)
    if (partyId) params.append('party_id', partyId)
    if (paymentMode) params.append('payment_mode', paymentMode)
    if (dateFrom) params.append('from', dateFrom)
    if (dateTo) params.append('to', dateTo)
    if (debouncedSearch) params.append('search', debouncedSearch)
    params.append('sort', sortKey)
    params.append('order', sortDir)
    params.append('page', String(targetPage))
    params.append('per_page', String(perPage))
    return params
  }

  const fetchInvoices = async () => {
    try {
      const res = await apiFetch(`/invoices?${buildInvoiceParams(page, pageSize).toString()}`)
      if (res.ok) {
        const data: InvoiceListResponse = await res.json()
        const rows = data.invoices ?? []
        // The current page may no longer exist after deletions or filter changes.
        const maxPage = Math.max(1, Math.ceil((data.total ?? 0) / pageSize))
        if (page > maxPage) {
          setPage(maxPage)
          return
        }
        setInvoices(rows)
        setTotal(data.total ?? 0)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const fetchStats = async () => {
    try {
      let url = '/invoices/stats'
      const params = new URLSearchParams()
      if (filter) params.append('status', filter)
      if (partyId) params.append('party_id', partyId)
      if (paymentMode) params.append('payment_mode', paymentMode)
      if (dateFrom) params.append('from', dateFrom)
      if (dateTo) params.append('to', dateTo)
      if (params.toString()) url += `?${params.toString()}`
      const res = await apiFetch(url)
      if (res.ok) setStats(await res.json())
    } catch (err) {
      console.error(err)
    }
  }

  const fetchLoyaltySettings = async () => {
    try {
      const res = await apiFetch('/loyalty/settings', { timeoutMs: 5000 })
      if (res.ok) setLoyaltySettings(await res.json())
    } catch (err) {
      console.error(err)
    }
  }

  const resetPageAndSelection = () => {
    setPage(1)
    setSelectedInvoices(new Set())
  }

  const handleSort = (key: InvoiceSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('desc')
    }
    resetPageAndSelection()
  }

  const getStatusBadge = (status: string) => <StatusBadge status={status} />

  const getPosBadge = () => <StatusBadge tone="violet">POS</StatusBadge>

  const getDueIn = (dueDate?: string) => {
    if (!dueDate) return '-'
    const due = new Date(dueDate)
    const now = new Date()
    const diff = Math.ceil((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    if (diff < 0) return `${Math.abs(diff)} days overdue`
    if (diff === 0) return 'Today'
    return `${diff} days`
  }

  const handleExport = async () => {
    try {
      // per_page=0 returns every matching row for the export.
      const res = await apiFetch(`/invoices?${buildInvoiceParams(1, 0).toString()}`, { timeoutMs: 30000 })
      const data: InvoiceListResponse = res.ok ? await res.json() : { invoices: [], total: 0 }
      await downloadCsv(
        `invoices_${accountingExportDateStamp()}.csv`,
        [
          ['Date', 'Invoice #', 'Party Name', 'Due In', 'Amount', 'Status'],
          ...(data.invoices ?? []).map((inv) => [
            formatDate(inv.date),
            inv.invoice_number,
            partyLabel(inv),
            getDueIn(inv.due_date),
            formatCurrency(inv.total_amount),
            inv.status,
          ]),
        ],
        { label: 'Exporting invoices' }
      )
      notifySuccess('Invoices exported')
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to export invoices')
    }
  }

  const handleCancelInvoice = async (id: string) => {
    const invoiceNumber = invoices.find(inv => inv.id === id)?.invoice_number
    if (!(await confirm({
      title: 'Cancel invoice?',
      description: `Are you sure you want to cancel ${invoiceNumber || 'this invoice'}? Its stock will be returned and its payments reversed.`,
      confirmLabel: 'Yes, cancel invoice',
      cancelLabel: 'No, keep it',
      variant: 'destructive',
    }))) return
    const reason = await requestCancelReason({
      title: 'Cancel invoice?',
      description: 'The invoice will be kept for reference but no longer counts in reports, balances or stock.',
    })
    if (!reason) return
    try {
      const res = await apiFetch(`/invoices/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled', note: reason })
      })
      if (res.ok) {
        notifySuccess('Invoice cancelled')
        fetchInvoices()
        fetchStats()
        return
      }
      const data = await res.json().catch(() => ({}))
      notifyError(data.error || 'Failed to cancel invoice')
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to cancel invoice')
    }
  }

  const handleDeleteInvoice = async (id: string) => {
    if (!(await confirm({
      title: 'Delete invoice?',
      description: 'Are you sure you want to delete this invoice? Stock, payments, and accounts will be reversed. Stock transaction history is kept.',
    }))) return
    try {
      const res = await apiFetch(`/invoices/${id}`, { method: 'DELETE' })
      if (res.ok) {
        notifySuccess('Invoice deleted')
        fetchInvoices()
        fetchStats()
        return
      }
      const data = await res.json().catch(() => ({}))
      notifyError(data.error || 'Failed to delete invoice')
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to delete invoice')
    }
  }

  const fetchPreview = async (id: string) => {
    try {
      setPreviewLoading(true)
      const res = await apiFetch(`/invoices/${id}`)
      if (res.ok) {
        setPreviewData(await res.json())
      }
    } catch (err) {
      console.error(err)
    } finally {
      setPreviewLoading(false)
    }
  }

  const closePreview = () => {
    setPreviewId(null)
    setPreviewData(null)
  }

  const handleDownloadPreviewPdf = async () => {
    if (!previewId || downloadingPdf) return
    setDownloadingPdf(true)
    try {
      await downloadInvoicePdf(previewId, {
        invoiceNumber: previewData?.invoice_number,
        partyName: previewData?.party?.name || previewData?.customer?.name,
      })
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to download PDF')
    } finally {
      setDownloadingPdf(false)
    }
  }

  const toggleSelectInvoice = (id: string) => {
    setSelectedInvoices(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAllInvoices = () => {
    if (selectedInvoices.size === invoices.length) {
      setSelectedInvoices(new Set())
    } else {
      setSelectedInvoices(new Set(invoices.map(inv => inv.id)))
    }
  }

  const handleBulkExportInvoices = async () => {
    const selected = invoices.filter((inv) => selectedInvoices.has(inv.id))
    try {
      await downloadCsv(
        `selected-invoices_${accountingExportDateStamp()}.csv`,
        [
          ['Date', 'Invoice #', 'Party Name', 'Due In', 'Amount', 'Status'],
          ...selected.map((inv) => [
            formatDate(inv.date),
            inv.invoice_number,
            partyLabel(inv),
            getDueIn(inv.due_date),
            formatCurrency(inv.total_amount),
            inv.status,
          ]),
        ],
        { label: 'Exporting selected invoices' }
      )
      notifySuccess('Selected invoices exported')
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to export invoices')
    }
  }

  const handleBulkDownloadPdfs = async () => {
    const selected = invoices.filter((inv) => selectedInvoices.has(inv.id))
    if (selected.length === 0) {
      notifyError('No invoices selected')
      return
    }
    if (selected.length > bulkLimit) {
      notifyError(`You can download up to ${bulkLimit} invoices at once`)
      return
    }
    if (bulkDownloading) return
    setBulkDownloading(true)
    try {
      if (selected.length === 1) {
        await downloadInvoicePdf(selected[0].id, {
          invoiceNumber: selected[0].invoice_number,
          partyName: selected[0].party?.name || selected[0].customer?.name,
        })
        notifySuccess('Invoice PDF downloaded')
        return
      }
      await runWithExportProgress('Downloading invoice PDFs', async (update) => {
        update(10, 'Requesting PDFs from backend…')
        const blob = await downloadInvoicePdfsZip(selected.map((inv) => inv.id))
        update(75, 'Saving ZIP…')
        await downloadBlob(`invoices_${accountingExportDateStamp()}.zip`, blob, { skipProgress: true })
        update(100, 'Saved')
      })
      notifySuccess(`Downloaded ${selected.length} invoice PDFs`)
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to download invoice PDFs')
    } finally {
      setBulkDownloading(false)
    }
  }

  const handleBulkCancelInvoices = async () => {
    const eligible = invoices.filter(
      inv => selectedInvoices.has(inv.id) && inv.status !== 'cancelled' && (inv.status !== 'paid' || canCancelPaid)
    )
    if (eligible.length === 0) {
      notifyError(
        selectedInvoices.size > 0
          ? 'The selected invoices are already cancelled or cannot be cancelled'
          : 'Select invoices to cancel'
      )
      return
    }
    const skipped = selectedInvoices.size - eligible.length
    if (!(await confirm({
      title: `Cancel ${eligible.length} invoice(s)?`,
      description: `Are you sure you want to cancel ${eligible.length} invoice(s)? Their stock will be returned and their payments reversed.${
        skipped > 0 ? ` ${skipped} selected invoice(s) are already cancelled or can't be cancelled and will be skipped.` : ''
      }`,
      confirmLabel: 'Yes, cancel invoices',
      cancelLabel: 'No, keep them',
      variant: 'destructive',
    }))) return
    const reason = await requestCancelReason({
      title: `Cancel ${eligible.length} invoice(s)?`,
      description: 'The invoices will be kept for reference but no longer count in reports, balances or stock.',
    })
    if (!reason) return
    const results = await Promise.all(
      eligible.map(async inv => {
        try {
          const res = await apiFetch(`/invoices/${inv.id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'cancelled', note: reason })
          })
          if (res.ok) return { ok: true as const }
          const data = await res.json().catch(() => ({}))
          return { ok: false as const, error: `${inv.invoice_number}: ${data.error || 'Failed to cancel'}` }
        } catch (err) {
          return { ok: false as const, error: `${inv.invoice_number}: ${err instanceof Error ? err.message : 'Failed to cancel'}` }
        }
      })
    )
    const failed = results.filter(r => !r.ok) as { ok: false; error: string }[]
    const cancelledCount = results.length - failed.length
    if (cancelledCount > 0) notifySuccess(`${cancelledCount} invoice(s) cancelled`)
    if (failed.length > 0) notifyError(failed.map(f => f.error).join('\n'))
    setSelectedInvoices(new Set())
    fetchInvoices()
    fetchStats()
  }

  const handleBulkDeleteInvoices = async () => {
    if (!(await confirm({
      title: `Delete ${selectedInvoices.size} invoice(s)?`,
      description: `Are you sure you want to delete ${selectedInvoices.size} invoice(s)? Stock, payments, and accounts will be reversed for each invoice.`,
    }))) return
    try {
      const results = await Promise.all(
        Array.from(selectedInvoices).map(async (id) => {
          const res = await apiFetch(`/invoices/${id}`, { method: 'DELETE' })
          if (!res.ok) {
            const data = await res.json().catch(() => ({}))
            return data.error || 'Failed to delete invoice'
          }
          return null
        })
      )
      const errors = results.filter((msg): msg is string => Boolean(msg))
      if (errors.length === 0) {
        notifySuccess('Invoices deleted')
      } else if (errors.length < selectedInvoices.size) {
        notifyError(`${errors.length} invoice(s) could not be deleted`)
      } else {
        notifyError(errors[0] || 'Failed to delete invoices')
      }
      setSelectedInvoices(new Set())
      fetchInvoices()
      fetchStats()
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to delete invoices')
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Invoices"
          actions={
            <>
              <Button
                type="button"
                variant={showStats ? 'secondary' : 'outline'}
                className="gap-1.5"
                onClick={() => setShowStats((prev) => !prev)}
                aria-expanded={showStats}
                aria-controls="invoices-stats"
              >
                <BarChart3 className="h-4 w-4" />
                Stats
                {showStats ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </Button>
              <Allow any="products.create"><Button variant="outline" onClick={() => setShowBulkCreateProducts(true)}>
                <Package className="mr-2 h-4 w-4" /> Bulk Create Products
              </Button></Allow>
              <Button variant="outline" onClick={handleExport}>
                <Download className="mr-2 h-4 w-4" /> Export
              </Button>
              <Allow any="invoices.create"><Link href="/invoices/create">
                <Button><Plus className="mr-2 h-4 w-4" /> New Invoice</Button>
              </Link></Allow>
            </>
          }
        />

        {showStats && (
          <div id="invoices-stats" className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <SummaryStat tone="brand" label="Total Sales" value={formatCurrency(stats.total_sales)} />
            <SummaryStat tone="success" label="Paid" value={formatCurrency(stats.paid)} />
            <SummaryStat tone="warning" label="Unpaid" value={formatCurrency(stats.unpaid)} />
            <SummaryStat tone="danger" label="Cancelled" value={formatCurrency(stats.cancelled)} />
          </div>
        )}

        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  placeholder="Search invoices..."
                  className="pl-10"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                value={filter}
                onChange={(e) => { setFilter(e.target.value); resetPageAndSelection() }}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">All Status</option>
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="paid">Paid</option>
                <option value="partial">Partially paid</option>
                <option value="overdue">Overdue</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <SearchableSelect
                value={partyId}
                onValueChange={(v) => { setPartyId(v); resetPageAndSelection() }}
                options={partyOptions}
                placeholder="All Parties"
                searchPlaceholder="Search parties..."
                emptyMessage="No parties found"
                clearable
                className="h-10 w-56"
              />
              <select
                value={paymentMode}
                onChange={(e) => { setPaymentMode(e.target.value); resetPageAndSelection() }}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                aria-label="Filter by payment method"
              >
                <option value="">All Payment Methods</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
              <Input
                type="date"
                className="h-10 w-auto"
                value={dateFrom}
                onChange={(e) => { setDateFrom(e.target.value); resetPageAndSelection() }}
              />
              <Input
                type="date"
                className="h-10 w-auto"
                value={dateTo}
                onChange={(e) => { setDateTo(e.target.value); resetPageAndSelection() }}
              />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex h-32 items-center justify-center">
                <BrandLoader />
              </div>
            ) : (
              <>
                {selectedInvoices.size > 0 && (
                  <div className="mb-3 flex items-center gap-2 rounded-md border bg-gray-50 px-3 py-2">
                    <span className="text-sm text-gray-600">{selectedInvoices.size} selected</span>
                    <div className="ml-auto flex gap-2">
                      <Button variant="outline" size="sm" onClick={handleBulkExportInvoices}>
                        <Download className="mr-1 h-3.5 w-3.5" /> Export
                      </Button>
                      <Allow any="invoices.print"><Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleBulkDownloadPdfs()}
                        disabled={bulkDownloading || selectedInvoices.size > bulkLimit}
                        title={
                          selectedInvoices.size > bulkLimit
                            ? `You can download up to ${bulkLimit} invoices at once`
                            : 'Download selected invoices as a ZIP of PDFs'
                        }
                      >
                        {bulkDownloading ? (
                          <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FileText className="mr-1 h-3.5 w-3.5" />
                        )}
                        Download Invoices
                        <Badge variant="secondary" className="ml-1">{selectedInvoices.size}</Badge>
                      </Button></Allow>
                      <Allow any="invoices.cancel"><Button variant="outline" size="sm" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={handleBulkCancelInvoices}>
                        <X className="mr-1 h-3.5 w-3.5" /> Cancel
                      </Button></Allow>
                      {canDelete && (
                        <Button variant="outline" size="sm" className="text-red-600 hover:bg-red-50" onClick={handleBulkDeleteInvoices}>
                          <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                        </Button>
                      )}
                    </div>
                  </div>
                )}
                <div className="table-scroll">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-gray-500">
                      <th className="pb-3 pr-2">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          checked={invoices.length > 0 && selectedInvoices.size === invoices.length}
                          onChange={toggleSelectAllInvoices}
                        />
                      </th>
                      <SortableHeader label="Date" column="date" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                      <SortableHeader label="Invoice #" column="invoice_number" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                      <th className="pb-3 font-medium">Party Name</th>
                      <th className="pb-3 font-medium">Due In</th>
                      <th className="pb-3 font-medium">Amount</th>
                      <SortableHeader label="Status" column="status" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                      <th className="pb-3 font-medium">Payment</th>
                      <th className="pb-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((inv) => (
                      <tr key={inv.id} className="border-b last:border-0 hover:bg-gray-50">
                        <td className="py-3 pr-2">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                            checked={selectedInvoices.has(inv.id)}
                            onChange={() => toggleSelectInvoice(inv.id)}
                          />
                        </td>
                        <td className="py-3 text-gray-500">{formatDate(inv.date)}</td>
                        <td className="py-3">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => setPreviewId(inv.id)}
                              className="font-medium text-blue-600 hover:underline"
                            >
                              {inv.invoice_number}
                            </button>
                            {inv.is_pos && getPosBadge()}
                            {loyaltySettings?.is_enabled && ((inv.loyalty_cash_earned ?? 0) > 0 || (inv.loyalty_cash_redeemed ?? 0) > 0) && (
                              <StatusBadge tone="warning" title={`Cashback earned ${formatCurrency(inv.loyalty_cash_earned ?? 0)} · Redeemed ${formatCurrency(inv.loyalty_cash_redeemed ?? 0)}`}>
                                <Gift className="h-3 w-3" />
                                {(inv.loyalty_cash_earned ?? 0) > 0 ? `+₹${inv.loyalty_cash_earned}` : ''}
                                {(inv.loyalty_cash_earned ?? 0) > 0 && (inv.loyalty_cash_redeemed ?? 0) > 0 ? ' / ' : ''}
                                {(inv.loyalty_cash_redeemed ?? 0) > 0 ? `−₹${inv.loyalty_cash_redeemed}` : ''}
                              </StatusBadge>
                            )}
                            {loyaltySettings?.is_enabled && ((inv.loyalty_points_earned ?? 0) > 0 || (inv.loyalty_points_redeemed ?? 0) > 0) && (
                              <StatusBadge tone="warning" title={`Earned ${inv.loyalty_points_earned ?? 0} · Redeemed ${inv.loyalty_points_redeemed ?? 0}`}>
                                <Gift className="h-3 w-3" />
                                {(inv.loyalty_points_earned ?? 0) > 0 ? `+${inv.loyalty_points_earned}` : ''}
                                {(inv.loyalty_points_earned ?? 0) > 0 && (inv.loyalty_points_redeemed ?? 0) > 0 ? ' / ' : ''}
                                {(inv.loyalty_points_redeemed ?? 0) > 0 ? `−${inv.loyalty_points_redeemed}` : ''}
                              </StatusBadge>
                            )}
                          </div>
                        </td>
                        <td className="py-3 text-gray-600">{partyLabel(inv)}</td>
                        <td className="py-3 text-gray-500">{getDueIn(inv.due_date)}</td>
                        <td className="py-3 font-medium text-gray-900">{formatCurrency(inv.total_amount)}</td>
                        <td className="py-3">{getStatusBadge(inv.status)}</td>
                        <td className="py-3 text-gray-600">
                          {inv.status === 'paid' || inv.payment_mode || (inv.payment_splits?.length ?? 0) > 0
                            ? formatPaymentSplitsLabel(inv.payment_splits, inv.payment_mode)
                            : '—'}
                        </td>
                        <td className="py-3">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setPreviewId(inv.id)}>
                                <Eye className="mr-2 h-4 w-4" />
                                Preview
                              </DropdownMenuItem>
                              <Allow any="invoices.print"><DropdownMenuItem
                                onClick={() =>
                                  setPrintTarget({ documentType: 'invoice', documentId: inv.id, documentNumber: inv.invoice_number })
                                }
                              >
                                <Printer className="mr-2 h-4 w-4" />
                                Print
                              </DropdownMenuItem></Allow>
                              <Allow any="invoices.update"><DropdownMenuItem asChild>
                                <Link href={`/invoices/create?id=${inv.id}`} className="flex items-center">
                                  <Edit className="mr-2 h-4 w-4" />
                                  Edit
                                </Link>
                              </DropdownMenuItem></Allow>
                              {inv.status !== 'cancelled' && (inv.status !== 'paid' || canCancelPaid) && (
                                <Allow any="invoices.cancel"><DropdownMenuItem className="text-red-600 focus:bg-red-50 focus:text-red-700" onClick={() => handleCancelInvoice(inv.id)}>
                                  <X className="mr-2 h-4 w-4" />
                                  Cancel
                                </DropdownMenuItem></Allow>
                              )}
                              {canDelete && (
                                <DropdownMenuItem
                                  onClick={() => handleDeleteInvoice(inv.id)}
                                  className="text-red-600"
                                >
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  Delete
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))}
                    {invoices.length === 0 && (
                      <tr>
                        <td colSpan={9} className="px-4 py-4">
                          <PremiumEmpty
                            icon={FileText}
                            title="No invoices yet"
                            hint="Create your first invoice to start tracking sales."
                            action={
                              <Allow any="invoices.create"><Link href="/invoices/create">
                                <Button size="sm">
                                  <Plus className="mr-1.5 h-4 w-4" /> New Invoice
                                </Button>
                              </Link></Allow>
                            }
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                </div>
              </>
            )}
            {!loading && (
              <PaginationControls
                page={page}
                totalPages={totalPages}
                totalItems={total}
                pageSize={pageSize}
                onPageChange={(p) => { setPage(p); setSelectedInvoices(new Set()) }}
              />
            )}
          </CardContent>
        </Card>
      </div>
        {/* Preview Modal */}
        {previewId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="relative max-h-[min(90vh,calc(100dvh-var(--app-bottom-nav-offset)-2rem))] w-full max-w-3xl overflow-y-auto rounded-lg bg-white shadow-xl">
              <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-6 py-4">
                <h2 className="text-lg font-semibold text-gray-900">
                  {previewData?.invoice_number || 'Invoice Preview'}
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => previewId && window.open(`/invoices/${previewId}/pdf`, '_blank')}
                    className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <Eye className="h-4 w-4" />
                    Preview Invoice
                  </button>
                  <Allow any="invoices.print"><button
                    type="button"
                    onClick={() => void handleDownloadPreviewPdf()}
                    disabled={downloadingPdf}
                    className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                  >
                    {downloadingPdf ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    Download PDF
                  </button></Allow>
                  <button
                    onClick={closePreview}
                    className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {previewLoading ? (
                <div className="flex h-64 items-center justify-center">
                  <BrandLoader />
                </div>
              ) : previewData ? (
                <div className="space-y-6 p-6">
                  {/* Header */}
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-sm text-gray-500">Invoice Date</p>
                      <p className="font-medium">{formatDate(previewData.date)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-gray-500">Due Date</p>
                      <p className="font-medium">{previewData.due_date ? formatDate(previewData.due_date) : '—'}</p>
                    </div>
                  </div>

                  {/* Party */}
                  <div className="rounded-lg border bg-gray-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Bill To</p>
                    <p className="mt-1 text-lg font-semibold text-gray-900">{previewData.party?.name || 'N/A'}</p>
                    {previewData.party?.gstin && (
                      <p className="text-sm text-gray-600">GSTIN: {previewData.party.gstin}</p>
                    )}
                    {previewData.party?.address && (
                      <p className="text-sm text-gray-600">
                        {previewData.party.address}
                        {previewData.party.city && `, ${previewData.party.city}`}
                        {previewData.party.state && `, ${previewData.party.state}`}
                        {previewData.party.pincode && ` - ${previewData.party.pincode}`}
                      </p>
                    )}
                  </div>

                  {/* Status & Type */}
                  <div className="flex items-center gap-3">
                    {getStatusBadge(previewData.status)}
                    {previewData.is_inter_state && (
                      <StatusBadge tone="violet">Inter-State</StatusBadge>
                    )}
                    {(previewData.payment_splits?.length || previewData.payment_mode) && (
                      <span className="text-sm text-gray-500">
                        Mode: {formatPaymentSplitsLabel(previewData.payment_splits, previewData.payment_mode)}
                      </span>
                    )}
                  </div>

                  {previewData.status === 'cancelled' && (previewData.cancel_reason || previewData.cancelled_by) && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm">
                      <span className="font-medium text-red-700">
                        Cancelled{previewData.cancelled_by ? ` by ${previewData.cancelled_by}` : ''}
                      </span>
                      {previewData.cancel_reason && (
                        <p className="mt-1 text-red-600">Reason: {previewData.cancel_reason}</p>
                      )}
                    </div>
                  )}

                  {/* Items */}
                  <div>
                    <p className="mb-2 text-sm font-semibold text-gray-700">Items</p>
                    <div className="table-scroll rounded-lg border">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50">
                          <tr className="text-left text-gray-600">
                            <th className="px-3 py-2 font-medium">Description</th>
                            <th className="px-3 py-2 font-medium text-right">Qty</th>
                            <th className="px-3 py-2 font-medium text-right">Rate</th>
                            <th className="px-3 py-2 font-medium text-right">Disc%</th>
                            {previewHasTax && <th className="px-3 py-2 font-medium text-right">Tax%</th>}
                            <th className="px-3 py-2 font-medium text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(previewData.items || []).map((item: any, idx: number) => (
                            <tr key={idx} className="border-t">
                              <td className="px-3 py-2">{item.description}</td>
                              <td className="px-3 py-2 text-right">{item.quantity} {item.unit}</td>
                              <td className="px-3 py-2 text-right">{formatCurrency(item.unit_price)}</td>
                              <td className="px-3 py-2 text-right">{item.discount || 0}%</td>
                              {previewHasTax && <td className="px-3 py-2 text-right">{item.tax_rate || 0}%</td>}
                              <td className="px-3 py-2 text-right font-medium">{formatCurrency(item.total)}</td>
                            </tr>
                          ))}
                          {(previewData.items || []).length === 0 && (
                            <tr>
                              <td colSpan={previewHasTax ? 6 : 5} className="px-3 py-4 text-center text-gray-500">No items</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Totals */}
                  <div>
                    <div className="w-full space-y-2 text-sm border rounded-lg p-4 bg-gray-50">
                      <div className="flex justify-between">
                        <span className="text-gray-600">Sub Total</span>
                        <span className="font-medium">{formatCurrency(previewData.sub_total)}</span>
                      </div>
                      {previewData.discount_total > 0 && (
                        <div className="flex justify-between">
                          <span className="text-gray-600">Discount</span>
                          <span className="font-medium text-red-600">-{formatCurrency(previewData.discount_total)}</span>
                        </div>
                      )}
                      {previewData.invoice_discount > 0 && (
                        <div className="flex justify-between">
                          <span className="text-gray-600">Invoice Discount</span>
                          <span className="font-medium text-red-600">-{formatCurrency(previewData.invoice_discount)}</span>
                        </div>
                      )}
                      {displayAdditionalChargeRows(previewData.additional_charge_items, previewData.additional_charges).map((charge, index) => (
                        <div key={index} className="flex justify-between">
                          <span className="text-gray-600">{charge.label}</span>
                          <span className="font-medium">{formatCurrency(charge.amount)}</span>
                        </div>
                      ))}
                      {previewData.cgst_total > 0 && (
                        <div className="flex justify-between">
                          <span className="text-gray-600">CGST</span>
                          <span className="font-medium">{formatCurrency(previewData.cgst_total)}</span>
                        </div>
                      )}
                      {previewData.sgst_total > 0 && (
                        <div className="flex justify-between">
                          <span className="text-gray-600">SGST</span>
                          <span className="font-medium">{formatCurrency(previewData.sgst_total)}</span>
                        </div>
                      )}
                      {previewData.igst_total > 0 && (
                        <div className="flex justify-between">
                          <span className="text-gray-600">IGST</span>
                          <span className="font-medium">{formatCurrency(previewData.igst_total)}</span>
                        </div>
                      )}
                      {previewData.round_off !== 0 && (
                        <div className="flex justify-between">
                          <span className="text-gray-600">Round Off</span>
                          <span className="font-medium">{formatCurrency(previewData.round_off)}</span>
                        </div>
                      )}
                      <div className="flex justify-between border-t pt-2 text-base font-bold">
                        <span>Total</span>
                        <span>{formatCurrency(previewData.total_amount)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600">Amount Paid</span>
                        <span className="font-medium text-green-600">{formatCurrency(previewData.amount_paid)}</span>
                      </div>
                      {(previewData.payment_splits || []).filter((split: { amount?: number }) => Number(split.amount) > 0.009).length > 1 &&
                        previewData.payment_splits.map((split: { mode: string; amount: number }, idx: number) => (
                          Number(split.amount) > 0.009 ? (
                            <div key={`${split.mode}-${idx}`} className="flex justify-between pl-3 text-xs text-gray-500">
                              <span>{formatPaymentMethod(split.mode)}</span>
                              <span>{formatCurrency(split.amount)}</span>
                            </div>
                          ) : null
                        ))}
                      <div className="flex justify-between">
                        <span className="text-gray-600">Balance</span>
                        <span className="font-medium text-orange-600">{formatCurrency(previewData.total_amount - previewData.amount_paid)}</span>
                      </div>
                      {loyaltySettings?.is_enabled && ((previewData.loyalty_points_redeemed ?? 0) > 0 || (previewData.loyalty_points_earned ?? 0) > 0 || (previewData.loyalty_discount ?? 0) > 0 || (previewData.loyalty_cash_earned ?? 0) > 0) && (
                        <div className="mt-2 border-t pt-2">
                          <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-amber-700">
                            <Gift className="h-3.5 w-3.5" />
                            {(previewData.loyalty_cash_earned ?? 0) > 0 || (previewData.loyalty_cash_redeemed ?? 0) > 0
                              ? 'Loyalty cashback'
                              : 'Loyalty points'}
                          </div>
                          {(previewData.loyalty_points_redeemed ?? 0) > 0 && (
                            <div className="flex justify-between pl-3 text-xs text-gray-600">
                              <span>Points redeemed</span>
                              <span className="font-medium text-amber-800">{previewData.loyalty_points_redeemed} pts</span>
                            </div>
                          )}
                          {(previewData.loyalty_discount ?? 0) > 0 && (
                            <div className="flex justify-between pl-3 text-xs text-gray-600">
                              <span>Loyalty discount</span>
                              <span className="font-medium text-red-600">-{formatCurrency(previewData.loyalty_discount ?? 0)}</span>
                            </div>
                          )}
                          {(previewData.loyalty_points_earned ?? 0) > 0 && (
                            <div className="flex justify-between pl-3 text-xs text-gray-600">
                              <span>Points earned</span>
                              <span className="font-medium text-emerald-700">+{previewData.loyalty_points_earned} pts</span>
                            </div>
                          )}
                          {(previewData.loyalty_cash_earned ?? 0) > 0 && (
                            <div className="flex justify-between pl-3 text-xs text-gray-600">
                              <span>Cashback earned</span>
                              <span className="font-medium text-emerald-700">+{formatCurrency(previewData.loyalty_cash_earned ?? 0)}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Notes / Terms */}
                  {(previewData.notes || previewData.terms) && (
                    <div className="space-y-2 rounded-lg border bg-gray-50 p-4 text-sm text-gray-600">
                      {previewData.notes && <p><span className="font-medium">Notes:</span> {previewData.notes}</p>}
                      {previewData.terms && <p><span className="font-medium">Terms:</span> {previewData.terms}</p>}
                    </div>
                  )}

                  {previewData.signature && (
                    <div className="flex flex-col items-end rounded-lg border bg-gray-50 p-4">
                      <img src={previewData.signature} alt="Signature" className="max-h-20 max-w-[200px] object-contain" />
                      <p className="mt-1 text-sm text-gray-500">Authorized Signatory</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex h-64 items-center justify-center text-gray-500">Failed to load preview</div>
              )}
            </div>
          </div>
        )}

      <BulkCreateProductsDialog
        open={showBulkCreateProducts}
        onOpenChange={setShowBulkCreateProducts}
      />

      {confirmDialog}
      {cancelReasonDialog}
      <PrintInvoiceDialog target={printTarget} onClose={() => setPrintTarget(null)} />
    </DashboardLayout>
  )
}
