import { apiFetch } from '@/hooks/useAuth'
import { offlineStorage } from '@/lib/offlineStorage'

export interface ProductBatchStock {
  id: string
  product_id: string
  outlet_id: string
  outlet_name?: string
  batch_no: string
  mfg_date?: string | null
  exp_date?: string | null
  quantity: number
  available_qty: number
  average_cost: number
  /** Batch's own selling price (same tax basis as the product's sale price); 0/absent → use the product price. */
  sale_price?: number
  mrp?: number
}

/**
 * Batches with available qty for a product, ordered FEFO.
 * Default (POS): prefers the POS cache so billing never waits on the network.
 * `live: true` (invoice forms): asks the server first and uses the cache only when offline,
 * because the cache is only refreshed when the POS page opens and can be days old.
 */
export async function fetchProductBatches(
  productId: string,
  options: { live?: boolean } = {}
): Promise<ProductBatchStock[]> {
  if (!productId) return []
  const fromCache = async () => (await offlineStorage.getCachedBatchesForProduct(productId)) as ProductBatchStock[]

  if (!options.live) {
    const cached = await fromCache()
    if (cached.length) return cached
  }

  try {
    const res = await apiFetch(
      `/inventory/stocks?product_id=${encodeURIComponent(productId)}&available_only=true`,
      { timeoutMs: 3000 }
    )
    if (!res.ok) return options.live ? fromCache() : []
    const data = await res.json()
    return Array.isArray(data) ? data : []
  } catch {
    return options.live ? fromCache() : []
  }
}

export function formatBatchLabel(batch: ProductBatchStock): string {
  const name = batch.batch_no?.trim() || 'No batch'
  const qty = Number(batch.available_qty ?? batch.quantity ?? 0)
  const exp = batch.exp_date
    ? ` · Exp ${new Date(batch.exp_date).toLocaleDateString('en-IN')}`
    : ''
  return `${name}${exp} · ${qty}`
}

/** Prefer earliest expiry (API already sorts FEFO); fall back to first row. */
export function pickDefaultBatch(batches: ProductBatchStock[]): ProductBatchStock | null {
  if (!batches.length) return null
  return batches[0]
}

/** Batches with available qty for several products in one request, grouped by product id (FEFO order kept). */
export async function fetchBatchesForProducts(productIds: string[]): Promise<Record<string, ProductBatchStock[]>> {
  const ids = Array.from(new Set(productIds.filter(Boolean)))
  const grouped: Record<string, ProductBatchStock[]> = {}
  if (!ids.length) return grouped
  ids.forEach((id) => { grouped[id] = [] })

  try {
    const res = await apiFetch(
      `/inventory/stocks?product_ids=${encodeURIComponent(ids.join(','))}&available_only=true`,
      { timeoutMs: 5000 }
    )
    if (!res.ok) throw new Error(String(res.status))
    const data = await res.json()
    for (const row of Array.isArray(data) ? (data as ProductBatchStock[]) : []) {
      if (grouped[row.product_id]) grouped[row.product_id].push(row)
    }
  } catch {
    // Offline / older backend: fall back to the POS cache per product.
    await Promise.all(ids.map(async (id) => {
      grouped[id] = (await offlineStorage.getCachedBatchesForProduct(id)) as ProductBatchStock[]
    }))
  }
  return grouped
}
