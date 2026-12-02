'use client'

import { can } from '@/lib/permissions'
import Allow from '@/components/Allow'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useStatsDefaultOpen } from '@/hooks/useAppearance'
import Link from 'next/link'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import DashboardLayout from '@/components/layout/DashboardLayout'
import SummaryStat from '@/components/widgets/SummaryStat'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SearchableSelect, type SearchableSelectOption } from '@/components/ui/searchable-select'
import { formatCurrency, formatDate } from '@/lib/utils'
import { accountingExportDateStamp, downloadBlob, downloadCsv, rowsToCsv } from '@/lib/accountingExport'
import { runWithExportProgress } from '@/lib/exportProgress'
import { Plus, Search, Download, MoreVertical, Edit, X, Ban, Trash2, Printer, Eye, Loader2, Package, BarChart3, ChevronUp, ChevronDown, ExternalLink, FileText } from 'lucide-react'
import BulkCreateProductsDialog from '@/components/BulkCreateProductsDialog'
import JSZip from 'jszip'
import { notifyError, notifySuccess } from '@/lib/notify'
import { isSuperAdmin } from '@/lib/roles'
import {
  DEFAULT_BULK_DOWNLOAD_LIMIT,
  downloadPurchaseBillPdf,
  downloadPurchaseBillPdfsZip,
  fetchBulkDownloadLimit,
  printHtmlDocument,
} from '@/lib/printDocument'
import { printBarcodeLabels, type BarcodeLabelsPayload } from '@/lib/barcodeLabelPrint'
import { DEFAULT_PAGE_SIZE } from '@/hooks/usePagination'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { useCancelReasonDialog } from '@/hooks/useCancelReasonDialog'
import PaginationControls from '@/components/ui/pagination-controls'
import PremiumEmpty from '@/components/ui/premium-empty'
import {
  BARCODE_LABEL_SIZE_OPTIONS,
  normalizeThermalPrintSize,
  type BarcodeLabelSize,
} from '@/lib/printSizes'
import {
  A4_LABEL_SHEET_PRESETS,
  labelsPerSheet,
  layoutFromPresetKey,
  normalizeA4SheetPreset,
  stickerPositionToRowCol,
  type A4LabelSheetLayout,
  type A4LabelSheetPresetKey,
} from '@/lib/a4LabelSheets'
import PageHeaderActions from '@/components/layout/PageHeaderActions'
import BrandLoader from '@/components/BrandLoader'
import PrintInvoiceDialog, { type PrintInvoiceTarget } from '@/components/PrintInvoiceDialog'

const THERMAL_LABEL_DIMENSIONS: Record<BarcodeLabelSize, { width: number; height: number }> = {
  '1inch': { width: 25.4, height: 15 },
  '1.5inch': { width: 38.1, height: 25 },
  '2inch': { width: 50.8, height: 30 },
  '3inch': { width: 76.2, height: 50 },
}

function isThermalLabelSize(size: string): size is BarcodeLabelSize {
  return size === '1inch' || size === '1.5inch' || size === '2inch' || size === '3inch'
}

interface PurchaseBill {
  id: string
  bill_number: string
  party: { name: string }
  total_amount: number
  status: string
  cancel_reason?: string
  stock_status?: string
  bill_date: string
  due_date?: string
  balance_due: number
  source_url?: string
  source_html_url?: string
  items?: Array<{
    id: string
    description: string
    quantity: number
    unit: string
    unit_price: number
  }>
}

interface PurchaseBillStats {
  total_purchase: number
  paid: number
  unpaid: number
}

interface PurchaseBillListResponse {
  bills: PurchaseBill[] | null
  total: number
}

export default function PurchaseInvoicesPage() {
  const { confirm, confirmDialog } = useConfirmDialog()
  const { requestCancelReason, cancelReasonDialog } = useCancelReasonDialog()
  const { user } = useAuth()
  const canMigrate = isSuperAdmin(user?.role)
  const canDelete = can(user, 'purchases.delete')
  const [bills, setBills] = useState<PurchaseBill[]>([])
  const [stats, setStats] = useState<PurchaseBillStats>({ total_purchase: 0, paid: 0, unpaid: 0 })
  const [showStats, setShowStats] = useStatsDefaultOpen()
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [partyId, setPartyId] = useState('')
  const [partyOptions, setPartyOptions] = useState<SearchableSelectOption[]>([])
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const pageSize = DEFAULT_PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const [selectedBills, setSelectedBills] = useState<Set<string>>(new Set())
  const [labelModal, setLabelModal] = useState<string | null>(null)
  const [printTarget, setPrintTarget] = useState<PrintInvoiceTarget | null>(null)
  const [labelConfig, setLabelConfig] = useState({
    paperSize: 'a4' as string,
    sheetPreset: '48.5x25.4' as A4LabelSheetPresetKey,
    labelWidth: 48.5,
    labelHeight: 25.4,
    cols: 4,
    rows: 11,
    margin: 5,
    marginTop: 8.8,
    marginLeft: 5,
    gapH: 2,
    gapV: 0,
    startPosition: 1,
  })
  const [generatingLabels, setGeneratingLabels] = useState(false)
  const [labelPreviewHtml, setLabelPreviewHtml] = useState('')
  const [labelPreviewLoading, setLabelPreviewLoading] = useState(false)
  const labelPreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [exporting, setExporting] = useState(false)
  const [bulkLimit, setBulkLimit] = useState(DEFAULT_BULK_DOWNLOAD_LIMIT)
  const [showBulkCreateProducts, setShowBulkCreateProducts] = useState(false)

  const [itemQuantities, setItemQuantities] = useState<Record<string, number>>({})
  const [labelItems, setLabelItems] = useState<NonNullable<PurchaseBill['items']>>([])

  const isThermalSelected = isThermalLabelSize(labelConfig.paperSize)
  const sheetLabelsPerPage = labelsPerSheet({ columns: labelConfig.cols, rows: labelConfig.rows })
  const startHint = stickerPositionToRowCol(labelConfig.startPosition, labelConfig.cols)

  useEffect(() => {
    fetchBills()
  }, [filter, partyId, dateFrom, dateTo, debouncedSearch, page])

  useEffect(() => {
    fetchStats()
  }, [filter, partyId, dateFrom, dateTo])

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

  // Bulk download cap is configurable in Developer Settings (super admin only);
  // everyone else uses the default and the backend enforces the limit anyway.
  useEffect(() => {
    if (!canMigrate) return
    fetchBulkDownloadLimit().then(setBulkLimit).catch(() => {})
  }, [canMigrate])

  // Debounce the search box so each keystroke doesn't hit the API.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(1)
      setSelectedBills(new Set())
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  const resetPageAndSelection = () => {
    setPage(1)
    setSelectedBills(new Set())
  }

  const buildBillParams = (targetPage: number, perPage: number) => {
    const params = new URLSearchParams()
    if (filter) params.append('status', filter)
    if (partyId) params.append('party_id', partyId)
    if (dateFrom) params.append('from_date', dateFrom)
    if (dateTo) params.append('to_date', dateTo)
    if (debouncedSearch) params.append('search', debouncedSearch)
    params.append('page', String(targetPage))
    params.append('per_page', String(perPage))
    return params
  }

  const fetchBills = async () => {
    try {
      const res = await apiFetch(`/purchase/bills?${buildBillParams(page, pageSize).toString()}`)
      if (res.ok) {
        const data: PurchaseBillListResponse = await res.json()
        const rows = data.bills ?? []
        // The current page may no longer exist after deletions or filter changes.
        const maxPage = Math.max(1, Math.ceil((data.total ?? 0) / pageSize))
        if (page > maxPage) {
          setPage(maxPage)
          return
        }
        setBills(rows)
        setTotal(data.total ?? 0)
        setSelectedBills(new Set())
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const fetchStats = async () => {
    try {
      let url = '/purchase/bills/stats'
      const params = new URLSearchParams()
      if (partyId) params.append('party_id', partyId)
      if (dateFrom) params.append('from_date', dateFrom)
      if (dateTo) params.append('to_date', dateTo)
      if (params.toString()) url += `?${params.toString()}`
      const res = await apiFetch(url)
      if (res.ok) setStats(await res.json())
    } catch (err) {
      console.error(err)
    }
  }



  const getStatusBadge = (status: string) => <StatusBadge status={status} />

  const getStockStatusBadge = (status?: string) => {
    if (!status || status === 'none') {
      return <StatusBadge tone="neutral">No stock</StatusBadge>
    }
    const labels: Record<string, string> = {
      pending: 'Stock pending',
      approved: 'Stock updated',
      rejected: 'Stock rejected',
      partial: 'Stock partial',
    }
    return (
      <StatusBadge status={status}>{labels[status] || status}</StatusBadge>
    )
  }

  const getDueIn = (dueDate?: string) => {
    if (!dueDate) return '-'
    const due = new Date(dueDate)
    const now = new Date()
    const diff = Math.ceil((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    if (diff < 0) return `${Math.abs(diff)} days overdue`
    if (diff === 0) return 'Today'
    return `${diff} days`
  }

  const buildExportRows = (list: PurchaseBill[]): (string | number)[][] => [
    ['Date', 'Purchase Invoice #', 'Party Name', 'Due In', 'Amount', 'Status'],
    ...list.map((bill) => [
      bill.bill_date ? formatDate(bill.bill_date) : '',
      bill.bill_number || '',
      bill.party?.name || 'N/A',
      getDueIn(bill.due_date),
      typeof bill.total_amount === 'number' ? bill.total_amount : Number(bill.total_amount) || 0,
      bill.status || '',
    ]),
  ]

  const handleExport = async () => {
    if (exporting) return
    setExporting(true)
    try {
      // per_page=0 returns every matching row for the export.
      const res = await apiFetch(`/purchase/bills?${buildBillParams(1, 0).toString()}`, { timeoutMs: 30000 })
      const data: PurchaseBillListResponse = res.ok ? await res.json() : { bills: [], total: 0 }
      const rows = data.bills ?? []
      if (rows.length === 0) {
        notifyError('No purchase invoices to export')
        return
      }
      await downloadCsv(
        `purchase-invoices_${accountingExportDateStamp()}.csv`,
        buildExportRows(rows),
        { label: 'Exporting purchase invoices' }
      )
      notifySuccess(`Exported ${rows.length} purchase invoice${rows.length === 1 ? '' : 's'}`)
    } catch (err) {
      console.error(err)
      notifyError(err instanceof Error ? err.message : 'Failed to export purchase invoices')
    } finally {
      setExporting(false)
    }
  }

  const handleMarkPaid = async (id: string) => {
    try {
      const res = await apiFetch(`/purchase/bills/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'paid' })
      })
      if (res.ok) {
        fetchBills()
        fetchStats()
      }
    } catch (err) {
      console.error(err)
    }
  }

  const handleCancelBill = async (bill: PurchaseBill) => {
    const reason = await requestCancelReason({
      title: `Cancel purchase invoice ${bill.bill_number}?`,
      description: 'The bill stays on record but stops counting: its stock is reversed, linked payments are cancelled and the amount comes off the vendor balance. This cannot be undone.',
      confirmLabel: 'Cancel invoice',
    })
    if (!reason) return
    try {
      const res = await apiFetch(`/purchase/bills/${bill.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      })
      if (res.ok) {
        notifySuccess('Purchase invoice cancelled')
        fetchBills()
        fetchStats()
      } else {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Failed to cancel purchase invoice')
      }
    } catch (err) {
      console.error(err)
      notifyError('Failed to cancel purchase invoice')
    }
  }

  const handleDeleteBill = async (id: string) => {
    if (!(await confirm({
      title: 'Delete purchase invoice?',
      description: 'Are you sure you want to delete this purchase invoice? This action cannot be undone.',
    }))) return
    try {
      const res = await apiFetch(`/purchase/bills/${id}`, { method: 'DELETE' })
      if (res.ok) {
        fetchBills()
        fetchStats()
      }
    } catch (err) {
      console.error(err)
    }
  }

  const toggleSelectBill = (id: string) => {
    setSelectedBills(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    if (selectedBills.size === bills.length) {
      setSelectedBills(new Set())
    } else {
      setSelectedBills(new Set(bills.map(b => b.id)))
    }
  }

  const handleBulkExport = async () => {
    const selected = bills.filter((b) => selectedBills.has(b.id))
    if (selected.length === 0) {
      notifyError('No purchase invoices selected')
      return
    }
    if (exporting) return
    setExporting(true)
    try {
      await runWithExportProgress('Exporting purchase invoices', async (update) => {
        update(10, 'Building ZIP…')
        const zip = new JSZip()
        zip.file('summary.csv', '\uFEFF' + rowsToCsv(buildExportRows(selected)))

        selected.forEach((bill, index) => {
          const safeName =
            (bill.bill_number || `invoice-${index + 1}`).replace(/[^a-zA-Z0-9-_]/g, '_') ||
            `invoice-${index + 1}`
          zip.file(`${safeName}.csv`, '\uFEFF' + rowsToCsv(buildExportRows([bill])))
        })

        update(55, 'Compressing…')
        const blob = await zip.generateAsync({ type: 'blob' })
        update(80, 'Saving…')
        await downloadBlob(`purchase-invoices_${accountingExportDateStamp()}.zip`, blob, {
          skipProgress: true,
        })
        update(100, 'Saved')
      })
      notifySuccess(`Exported ${selected.length} purchase invoice${selected.length === 1 ? '' : 's'}`)
    } catch (err) {
      console.error(err)
      notifyError(err instanceof Error ? err.message : 'Failed to export purchase invoices')
    } finally {
      setExporting(false)
    }
  }

  const handleBulkDownloadPdfs = async () => {
    const selected = bills.filter((b) => selectedBills.has(b.id))
    if (selected.length === 0) {
      notifyError('No purchase invoices selected')
      return
    }
    if (selected.length > bulkLimit) {
      notifyError(`You can download up to ${bulkLimit} invoices at once`)
      return
    }
    if (exporting) return
    setExporting(true)
    try {
      if (selected.length === 1) {
        await downloadPurchaseBillPdf(selected[0].id, { billNumber: selected[0].bill_number })
        notifySuccess('Purchase invoice PDF downloaded')
        return
      }
      await runWithExportProgress('Downloading purchase invoice PDFs', async (update) => {
        update(10, 'Requesting PDFs from backend…')
        const blob = await downloadPurchaseBillPdfsZip(selected.map((b) => b.id))
        update(75, 'Saving ZIP…')
        await downloadBlob(`purchase-invoices_${accountingExportDateStamp()}.zip`, blob, {
          skipProgress: true,
        })
        update(100, 'Saved')
      })
      notifySuccess(`Downloaded ${selected.length} purchase invoice PDFs`)
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to download purchase invoice PDFs')
    } finally {
      setExporting(false)
    }
  }

  const handleBulkDelete = async () => {
    if (!(await confirm({
      title: `Delete ${selectedBills.size} purchase invoices?`,
      description: `Are you sure you want to delete ${selectedBills.size} purchase invoices? This action cannot be undone.`,
    }))) return
    try {
      const promises = Array.from(selectedBills).map(id =>
        apiFetch(`/purchase/bills/${id}`, { method: 'DELETE' })
      )
      await Promise.all(promises)
      setSelectedBills(new Set())
      fetchBills()
      fetchStats()
    } catch (err) {
      console.error(err)
    }
  }

  const handleBulkMarkPaid = async () => {
    try {
      const promises = Array.from(selectedBills).map(id =>
        apiFetch(`/purchase/bills/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'paid' })
        })
      )
      await Promise.all(promises)
      setSelectedBills(new Set())
      fetchBills()
      fetchStats()
    } catch (err) {
      console.error(err)
    }
  }

  const handleOpenSource = (bill: PurchaseBill) => {
    const url = bill.source_html_url || bill.source_url
    if (!url) {
      notifyError('This purchase invoice has no source link')
      return
    }
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handleViewInvoice = async (bill: PurchaseBill) => {
    try {
      const res = await apiFetch(`/purchase/bills/${bill.id}/invoice-file`)
      const data = await res.json()
      if (data.found) {
        if (data.source === 'local' && data.file_url) {
          window.open(data.file_url, '_blank', 'noopener,noreferrer')
        } else if (data.source === 'mybillbook' && data.source_url) {
          window.open(data.source_url, '_blank', 'noopener,noreferrer')
        }
      } else {
        notifyError(data.error || 'No invoice file found for this purchase bill.')
      }
    } catch {
      notifyError('Failed to check for invoice file.')
    }
  }

  const applySheetLayout = (layout: A4LabelSheetLayout, preset: A4LabelSheetPresetKey) => {
    setLabelConfig((prev) => ({
      ...prev,
      paperSize: 'a4',
      sheetPreset: preset,
      labelWidth: layout.labelWidthMm,
      labelHeight: layout.labelHeightMm,
      cols: layout.columns,
      rows: layout.rows,
      margin: layout.marginLeftMm,
      marginTop: layout.marginTopMm,
      marginLeft: layout.marginLeftMm,
      gapH: layout.gapHMm,
      gapV: layout.gapVMm,
    }))
  }

  const handlePrintLabels = async (billId: string) => {
    try {
      // Items aren't loaded with the list — fetch this bill's detail on demand.
      const billRes = await apiFetch(`/purchase/bills/${billId}`)
      if (!billRes.ok) {
        notifyError('Failed to load bill items')
        return
      }
      const bill = (await billRes.json()) as PurchaseBill
      if (!bill.items?.length) {
        notifyError('No items found in this purchase invoice')
        return
      }

      try {
        const settingsRes = await apiFetch('/settings/print')
        if (settingsRes.ok) {
          const data = await settingsRes.json()
          if (data.barcode_print_mode === 'label') {
            const size = normalizeThermalPrintSize(data.barcode_label_size)
            const dims = THERMAL_LABEL_DIMENSIONS[size]
            setLabelConfig((prev) => ({
              ...prev,
              paperSize: size,
              labelWidth: dims.width,
              labelHeight: dims.height,
              cols: 1,
              rows: 1,
              margin: 0,
              startPosition: 1,
            }))
          } else {
            const preset = normalizeA4SheetPreset(data.label_sheet_preset)
            applySheetLayout(
              {
                paperSize: data.label_paper_size || 'A4',
                labelWidthMm: Number(data.label_width_mm) || 48.5,
                labelHeightMm: Number(data.label_height_mm) || 25.4,
                columns: Number(data.label_columns) || 4,
                rows: Number(data.label_rows) || 11,
                marginTopMm: Number(data.label_margin_top_mm) || 8.8,
                marginLeftMm: Number(data.label_margin_left_mm) || 5,
                gapHMm: Number(data.label_gap_h_mm) ?? 2,
                gapVMm: Number(data.label_gap_v_mm) ?? 0,
              },
              preset
            )
            setLabelConfig((prev) => ({ ...prev, startPosition: 1 }))
          }
        }
      } catch {
        /* keep current defaults */
      }

      // Initialize item quantities with default values from invoice
      const quantities: Record<string, number> = {}
      bill.items.forEach(item => {
        quantities[item.id] = Math.max(1, Math.round(Number(item.quantity) || 1))
      })
      setItemQuantities(quantities)
      setLabelItems(bill.items)
      setLabelModal(billId)
    } catch (err) {
      console.error(err)
      notifyError('Failed to load bill items')
    }
  }

  const buildLabelRequestBody = useCallback(
    (billId: string, preview = false) => {
      const thermal = isThermalLabelSize(labelConfig.paperSize)
      const quantities: Record<string, number> = {}
      Object.entries(itemQuantities).forEach(([id, qty]) => {
        quantities[id] = Math.max(0, Math.round(Number(qty) || 0))
      })
      return {
        bill_id: billId,
        item_quantities: quantities,
        preview,
        format: thermal ? 'json' : 'html',
        config: {
          paper_size: labelConfig.paperSize,
          sheet_preset: thermal ? undefined : labelConfig.sheetPreset,
          label_width: labelConfig.labelWidth,
          label_height: labelConfig.labelHeight,
          cols: thermal ? 1 : labelConfig.cols,
          rows: thermal ? 1 : labelConfig.rows,
          margin: thermal ? 0 : labelConfig.margin,
          margin_top: thermal ? 0 : labelConfig.marginTop,
          margin_left: thermal ? 0 : labelConfig.marginLeft,
          gap_h: thermal ? 0 : labelConfig.gapH,
          gap_v: thermal ? 0 : labelConfig.gapV,
          start_position: thermal ? 1 : labelConfig.startPosition,
        },
      }
    },
    [itemQuantities, labelConfig]
  )

  const refreshLabelPreview = useCallback(async () => {
    if (!labelModal) {
      setLabelPreviewHtml('')
      return
    }

    setLabelPreviewLoading(true)
    try {
      if (isThermalLabelSize(labelConfig.paperSize)) {
        const size = normalizeThermalPrintSize(labelConfig.paperSize)
        const res = await apiFetch(
          `/printer/barcode/preview?mode=label&size=${encodeURIComponent(size)}`
        )
        if (res.ok) {
          const data = await res.json()
          setLabelPreviewHtml(data.html || '')
        } else {
          setLabelPreviewHtml('')
        }
        return
      }

      const res = await apiFetch('/purchase/bills/labels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildLabelRequestBody(labelModal, true)),
      })
      if (res.ok) {
        setLabelPreviewHtml(await res.text())
      } else {
        setLabelPreviewHtml('')
      }
    } catch {
      setLabelPreviewHtml('')
    } finally {
      setLabelPreviewLoading(false)
    }
  }, [buildLabelRequestBody, labelConfig.paperSize, labelModal])

  useEffect(() => {
    if (!labelModal) {
      setLabelPreviewHtml('')
      return
    }
    if (labelPreviewTimerRef.current) {
      clearTimeout(labelPreviewTimerRef.current)
    }
    labelPreviewTimerRef.current = setTimeout(() => {
      void refreshLabelPreview()
    }, 350)
    return () => {
      if (labelPreviewTimerRef.current) {
        clearTimeout(labelPreviewTimerRef.current)
      }
    }
  }, [labelModal, refreshLabelPreview])

  const handleGenerateLabels = async () => {
    if (!labelModal || generatingLabels) return

    setGeneratingLabels(true)
    try {
      const thermal = isThermalLabelSize(labelConfig.paperSize)

      let thermalPrinterName = ''
      if (thermal) {
        try {
          const settingsRes = await apiFetch('/settings/print')
          if (settingsRes.ok) {
            const settings = await settingsRes.json()
            thermalPrinterName = settings.thermal_printer_name || ''
          }
        } catch {
          /* optional */
        }
      }

      const res = await apiFetch('/purchase/bills/labels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(thermal ? { Accept: 'application/json' } : {}),
        },
        body: JSON.stringify(buildLabelRequestBody(labelModal, false)),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Failed to generate labels')
        return
      }

      if (thermal) {
        const payload = (await res.json()) as BarcodeLabelsPayload
        if (!payload?.labels?.length) {
          notifyError('Label print returned empty content')
          return
        }
        await printBarcodeLabels(
          {
            ...payload,
            size: normalizeThermalPrintSize(payload.size || labelConfig.paperSize),
            width_mm: payload.width_mm || labelConfig.labelWidth,
            height_mm: payload.height_mm || labelConfig.labelHeight,
            title: payload.title || 'Purchase Labels',
          },
          { printerName: thermalPrinterName }
        )
        setLabelModal(null)
        return
      }

      const html = await res.text()
      if (!html.trim()) {
        notifyError('Label print returned empty content')
        return
      }
      await printHtmlDocument(html, { title: 'Purchase Labels' })
      setLabelModal(null)
    } catch (err) {
      console.error(err)
      notifyError(err instanceof Error ? err.message : 'An error occurred while generating labels')
    } finally {
      setGeneratingLabels(false)
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-3">
        <div className="app-page-subheader">
          <h1 className="app-page-title">Purchase Invoices</h1>
          <PageHeaderActions>
            <Button
              type="button"
              variant={showStats ? 'secondary' : 'outline'}
              className="gap-1.5"
              onClick={() => setShowStats((prev) => !prev)}
              aria-expanded={showStats}
              aria-controls="purchase-invoices-stats"
            >
              <BarChart3 className="h-4 w-4" />
              Stats
              {showStats ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>
            <Allow any="products.create"><Button
              type="button"
              variant="outline"
              onClick={() => setShowBulkCreateProducts(true)}
            >
              <Package className="mr-2 h-4 w-4" />
              Bulk Create Products
            </Button></Allow>
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleExport()}
              disabled={exporting || loading || total === 0}
            >
              {exporting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Download className="mr-2 h-4 w-4" />
              )}
              Export
            </Button>
            <Allow any="purchases.create"><Link href="/purchase-invoices/create">
              <Button><Plus className="mr-2 h-4 w-4" /> New Purchase Invoice</Button>
            </Link></Allow>
          </PageHeaderActions>
        </div>

        {showStats && (
          <div id="purchase-invoices-stats" className="grid gap-4 md:grid-cols-3">
            <SummaryStat tone="brand" label="Total Purchase" value={formatCurrency(stats.total_purchase)} />
            <SummaryStat tone="success" label="Paid" value={formatCurrency(stats.paid)} />
            <SummaryStat tone="warning" label="Unpaid" value={formatCurrency(stats.unpaid)} />
          </div>
        )}

        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  placeholder="Search purchase invoices..."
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
                <option value="paid">Paid</option>
                <option value="unpaid">Unpaid</option>
                <option value="partial">Partial</option>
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
              <div>
                {selectedBills.size > 0 && (
                  <div className="mb-3 flex items-center gap-2 rounded-md border bg-gray-50 px-3 py-2">
                    <span className="text-sm text-gray-600">
                      {selectedBills.size} selected
                    </span>
                    <div className="ml-auto flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleBulkExport()}
                        disabled={exporting}
                      >
                        {exporting ? (
                          <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="mr-1 h-3.5 w-3.5" />
                        )}
                        Export
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleBulkDownloadPdfs()}
                        disabled={exporting || selectedBills.size > bulkLimit}
                        title={
                          selectedBills.size > bulkLimit
                            ? `You can download up to ${bulkLimit} invoices at once`
                            : 'Download selected purchase invoices as a ZIP of PDFs'
                        }
                      >
                        {exporting ? (
                          <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FileText className="mr-1 h-3.5 w-3.5" />
                        )}
                        Download PDF
                      </Button>
                      <Allow any="purchases.update"><Button variant="outline" size="sm" onClick={handleBulkMarkPaid}>
                        Mark as Paid
                      </Button></Allow>
                      {canDelete && (
                        <Allow any="purchases.delete"><Button variant="outline" size="sm" className="text-red-600 hover:bg-red-50" onClick={handleBulkDelete}>
                          <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                        </Button></Allow>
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
                          checked={bills.length > 0 && selectedBills.size === bills.length}
                          onChange={toggleSelectAll}
                        />
                      </th>
                      <th className="pb-3 font-medium">Date</th>
                      <th className="pb-3 font-medium">Purchase Invoice #</th>
                      <th className="pb-3 font-medium">Party Name</th>
                      <th className="pb-3 font-medium">Due In</th>
                      <th className="pb-3 font-medium">Amount</th>
                      <th className="pb-3 font-medium">Status</th>
                      <th className="pb-3 font-medium">Stock</th>
                      <th className="pb-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bills.map((bill) => (
                      <tr key={bill.id} className="border-b last:border-0 hover:bg-gray-50">
                        <td className="py-3 pr-2">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                            checked={selectedBills.has(bill.id)}
                            onChange={() => toggleSelectBill(bill.id)}
                          />
                        </td>
                        <td className="py-3 text-gray-500">{formatDate(bill.bill_date)}</td>
                        <td className="py-3">
                          <Link
                            href={`/purchase-invoices/view?id=${bill.id}`}
                            className="font-medium text-blue-600 hover:underline"
                          >
                            {bill.bill_number}
                          </Link>
                        </td>
                        <td className="py-3 text-gray-600">{bill.party?.name || 'N/A'}</td>
                        <td className="py-3 text-gray-500">{getDueIn(bill.due_date)}</td>
                        <td className="py-3 font-medium text-gray-900">{formatCurrency(bill.total_amount)}</td>
                        <td className="py-3">
                          <span title={bill.status === 'cancelled' ? bill.cancel_reason || undefined : undefined}>
                            {getStatusBadge(bill.status)}
                          </span>
                        </td>
                        <td className="py-3">{getStockStatusBadge(bill.stock_status)}</td>
                        <td className="py-3">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="z-[70]">
                              <DropdownMenuItem asChild>
                                <Link href={`/purchase-invoices/view?id=${bill.id}`} className="flex items-center">
                                  <Eye className="mr-2 h-4 w-4" />
                                  View
                                </Link>
                              </DropdownMenuItem>
                              {bill.status !== 'cancelled' && (
                                <Allow any="purchases.update"><DropdownMenuItem asChild>
                                  <Link href={`/purchase-invoices/create?id=${bill.id}`} className="flex items-center">
                                    <Edit className="mr-2 h-4 w-4" />
                                    Edit
                                  </Link>
                                </DropdownMenuItem></Allow>
                              )}
                              <DropdownMenuItem
                                onClick={() =>
                                  setPrintTarget({ documentType: 'purchase_bill', documentId: bill.id, documentNumber: bill.bill_number })
                                }
                              >
                                <Printer className="mr-2 h-4 w-4" />
                                Print Invoice
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handlePrintLabels(bill.id)}>
                                <Printer className="mr-2 h-4 w-4" />
                                Print Labels
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleViewInvoice(bill)}>
                                <FileText className="mr-2 h-4 w-4" />
                                View Invoice
                              </DropdownMenuItem>
                              {bill.source_url && (
                                <DropdownMenuItem onClick={() => handleOpenSource(bill)}>
                                  <ExternalLink className="mr-2 h-4 w-4" />
                                  Open Source
                                </DropdownMenuItem>
                              )}
                              {bill.status !== 'paid' && bill.status !== 'cancelled' && (
                                <Allow any="purchases.update"><DropdownMenuItem onClick={() => handleMarkPaid(bill.id)}>
                                  <X className="mr-2 h-4 w-4" />
                                  Mark as Paid
                                </DropdownMenuItem></Allow>
                              )}
                              {bill.status !== 'cancelled' && (
                                <Allow any="purchases.cancel"><DropdownMenuItem
                                  onClick={() => handleCancelBill(bill)}
                                  className="text-red-600"
                                >
                                  <Ban className="mr-2 h-4 w-4" />
                                  Cancel Invoice
                                </DropdownMenuItem></Allow>
                              )}
                              <Allow any="purchases.delete"><DropdownMenuItem
                                onClick={() => handleDeleteBill(bill.id)}
                                className="text-red-600"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete
                              </DropdownMenuItem></Allow>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))}
                    {bills.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-4 py-4">
                          <PremiumEmpty
                            icon={FileText}
                            title="No purchase invoices yet"
                            hint="Record your first purchase invoice to track what you owe suppliers."
                            action={
                              <Allow any="purchases.create"><Link href="/purchase-invoices/create">
                                <Button size="sm">
                                  <Plus className="mr-1.5 h-4 w-4" /> New Purchase Invoice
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
              </div>
            )}
            {!loading && (
              <PaginationControls
                page={page}
                totalPages={totalPages}
                totalItems={total}
                pageSize={pageSize}
                onPageChange={(p) => { setPage(p); setSelectedBills(new Set()) }}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Label Printing Modal */}
      {labelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[min(90vh,calc(100dvh-var(--app-bottom-nav-offset)-2rem))] overflow-y-auto">
            <div className="flex items-center justify-between p-4 border-b">
              <h2 className="text-lg font-semibold">Print Item Labels</h2>
              <button
                onClick={() => setLabelModal(null)}
                className="p-1 hover:bg-gray-100 rounded"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                {isThermalSelected ? (
                  <>
                    Thermal label ·{' '}
                    <span className="font-medium text-foreground">
                      {BARCODE_LABEL_SIZE_OPTIONS.find((o) => o.value === labelConfig.paperSize)?.label ??
                        labelConfig.paperSize}
                    </span>
                    {' · '}
                    {labelConfig.labelWidth} × {labelConfig.labelHeight} mm
                  </>
                ) : (
                  <>
                    A4 sheet ·{' '}
                    <span className="font-medium text-foreground">
                      {A4_LABEL_SHEET_PRESETS.find((p) => p.key === labelConfig.sheetPreset)?.label ??
                        `${labelConfig.cols}×${labelConfig.rows} grid`}
                    </span>
                    {' · '}
                    {sheetLabelsPerPage} labels per sheet
                  </>
                )}
                <p className="mt-1 text-xs">
                  Print mode and paper size are configured in Settings → Print → Barcode.
                </p>
              </div>

              {!isThermalSelected ? (
                <div>
                  <Label className="text-sm font-medium">
                    Starting sticker (1–{sheetLabelsPerPage})
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={sheetLabelsPerPage}
                    value={labelConfig.startPosition}
                    onChange={(e) => {
                      const raw = e.target.value
                      if (raw === '') return
                      const n = Number(raw)
                      if (!Number.isFinite(n)) return
                      setLabelConfig({
                        ...labelConfig,
                        startPosition: Math.min(sheetLabelsPerPage, Math.max(1, Math.round(n))),
                      })
                    }}
                    className="mt-1"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    For partially used sheets — first label prints at row {startHint.row}, column{' '}
                    {startHint.col}.
                  </p>
                </div>
              ) : null}

              {/* Item Quantities */}
              <div>
                <Label className="text-sm font-medium">Label Quantities (default: invoice quantity)</Label>
                <div className="mt-2 space-y-2 max-h-48 overflow-y-auto border rounded-md p-2">
                  {labelItems.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-sm">
                      <span className="flex-1">{item.description}</span>
                      <Input
                        type="number"
                        value={itemQuantities[item.id] ?? item.quantity}
                        onChange={(e) => {
                          const n = Number(e.target.value)
                          setItemQuantities({
                            ...itemQuantities,
                            [item.id]: Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0,
                          })
                        }}
                        className="w-20 h-8"
                        min={0}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <Label className="text-sm font-medium">
                    {isThermalSelected ? 'Label preview' : 'A4 sheet preview'}
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={labelPreviewLoading}
                    onClick={() => void refreshLabelPreview()}
                  >
                    {labelPreviewLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      'Refresh'
                    )}
                  </Button>
                </div>
                {labelPreviewHtml ? (
                  <iframe
                    title="Label print preview"
                    srcDoc={labelPreviewHtml}
                    className="h-[360px] w-full rounded border bg-white"
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {labelPreviewLoading ? 'Loading preview…' : 'Preview unavailable'}
                  </p>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 p-4 border-t">
              <Button variant="outline" onClick={() => setLabelModal(null)} disabled={generatingLabels}>
                Cancel
              </Button>
              <Button onClick={handleGenerateLabels} disabled={generatingLabels}>
                {generatingLabels ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Printer className="mr-2 h-4 w-4" />
                )}
                Generate & Print
              </Button>
            </div>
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
