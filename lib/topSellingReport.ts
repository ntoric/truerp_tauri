import { apiFetch } from '@/hooks/useAuth'
import { downloadBlob } from '@/lib/accountingExport'
import { buildPeriodicReportQuery, type PeriodicReportPeriod } from '@/lib/dailyReport'

export type TopSellingBy = 'amount' | 'quantity' | 'unit'

export interface TopSellingItem {
  rank: number
  product_id?: string
  product_name: string
  sku: string
  category: string
  unit: string
  bill_count: number
  quantity_sold: number
  returns_quantity: number
  net_quantity: number
  sale_amount: number
  discount: number
  returns_amount: number
  net_amount: number
  avg_selling_price: number
  share_pct: number
}

/** Top items sold in one unit of measure (by=unit). */
export interface TopSellingUnitGroup {
  unit: string // '' for items without a unit
  item_count: number
  net_quantity: number
  net_amount: number
  amount_share_pct: number
  top_net_quantity: number
  top_net_amount: number
  top_share_pct: number
  items: TopSellingItem[]
}

export interface TopSellingItemsReport {
  business_name: string
  period: PeriodicReportPeriod
  start_date: string
  end_date: string
  label: string
  by: TopSellingBy
  limit: number
  bill_count: number
  item_count: number
  net_quantity: number
  net_amount: number
  top_net_quantity: number
  top_net_amount: number
  top_share_pct: number
  items: TopSellingItem[]
  groups: TopSellingUnitGroup[]
}

export type TopSellingParams = {
  period: PeriodicReportPeriod
  date: string
  startDate?: string
  endDate?: string
  by: TopSellingBy
}

function query(params: TopSellingParams) {
  return `${buildPeriodicReportQuery(params)}&by=${params.by}`
}

export async function fetchTopSellingItems(params: TopSellingParams): Promise<TopSellingItemsReport> {
  const res = await apiFetch(`/dashboard/top-selling-items?${query(params)}`)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error || 'Failed to load top selling items')
  }
  return res.json()
}

async function downloadTopSellingFile(params: TopSellingParams, kind: 'excel' | 'pdf') {
  const res = await apiFetch(`/dashboard/top-selling-items/${kind}?${query(params)}`)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(
      (err as { error?: string }).error || `Failed to export ${kind === 'excel' ? 'Excel' : 'PDF'}`
    )
  }
  const blob = await res.blob()
  if (!blob.size) {
    throw new Error('Export was empty')
  }
  const ext = kind === 'excel' ? 'xlsx' : 'pdf'
  await downloadBlob(
    `top_selling_items_by_${params.by}_${params.startDate ?? params.date}_${params.endDate ?? params.date}.${ext}`,
    blob,
    { label: `Exporting top selling items ${ext.toUpperCase()}` }
  )
}

export function downloadTopSellingExcel(params: TopSellingParams) {
  return downloadTopSellingFile(params, 'excel')
}

export function downloadTopSellingPdf(params: TopSellingParams) {
  return downloadTopSellingFile(params, 'pdf')
}
