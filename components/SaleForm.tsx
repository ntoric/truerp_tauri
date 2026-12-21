'use client'

import Allow from '@/components/Allow'
import { can } from '@/lib/permissions'
import { useEffect, useState, useRef, useMemo, Fragment } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import DashboardLayout from '@/components/layout/DashboardLayout'
import PageSkeleton, { FormPageSkeleton } from '@/components/layout/PageSkeleton'
import PageHeader from '@/components/layout/PageHeader'
import PageActionBar from '@/components/layout/PageActionBar'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { cn, formatCurrency } from '@/lib/utils'
import { limitDecimalInput, formatQty, parseItemNumber, parseMoney, productSaleUnitPrice, productTaxRate, isProductGstEnabled } from '@/lib/numbers'
import { Plus, Trash2, Loader2, Save, Search, X, Edit2, Package, FileText, Gift, Scale, Printer, Copy, ChevronRight, Tag } from 'lucide-react'
import BarcodeScannerInput from '@/components/ui/BarcodeScannerInput'
import { ProductCombobox } from '@/components/ui/ProductCombobox'
import { notifyError, notifySuccess } from '@/lib/notify'
import { fetchPrintSettings, printDocument, printHtmlDocument } from '@/lib/printDocument'
import { fetchBusinessSignature } from '@/lib/businessSignature'
import { FieldError } from '@/components/ui/field-error'
import { useFormErrors } from '@/hooks/useFormErrors'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { useBankAccounts } from '@/hooks/useBankAccounts'
import ItemsEmptyState, { type PastedItemRow } from '@/components/ItemsEmptyState'
import { usePaymentMethodMappings } from '@/hooks/usePaymentMethodMappings'
import {
  computeLoyaltyDiscount,
  estimateLoyaltyEarnedOnSale,
  formatLoyaltyValue,
  isCashLoyalty,
  loyaltyAvailable,
  loyaltyRedeemPayload,
  parseLoyaltyRedeemInput,
} from '@/lib/loyalty'
import type { LoyaltySettings } from '@/lib/loyalty-types'
import InvoiceCustomFieldsForm, {
  type InvoiceCustomFieldDefinition,
  parseCustomFieldsFromInvoice,
} from '@/components/InvoiceCustomFieldsForm'
import { useWeighingScale } from '@/hooks/useWeighingScale'
import WeighingScalePanel from '@/components/WeighingScalePanel'
import { useFormKeyboardShortcuts } from '@/hooks/useFormKeyboardShortcuts'
import CreateProductDialog, { type CreatedProduct } from '@/components/CreateProductDialog'
import BulkCreateProductsDialog from '@/components/BulkCreateProductsDialog'
import { isWeightBasedUnit } from '@/lib/weighingScale'
import { looksLikeScaleBarcode, productsMatchingScanCode, resolveScaleBarcodeForPos, normalizeScannedBarcode } from '@/lib/weighingScaleBarcode'
import { fetchBatchesForProducts, fetchProductBatches, type ProductBatchStock } from '@/lib/productBatches'
import { BatchPicker } from '@/components/ui/BatchPicker'
import {
  PAYMENT_METHODS,
  RECEIPT_PAYMENT_METHODS,
  UNPAID_METHOD,
  appendPaymentSplit,
  formatPaymentMethod,
  isInitialInvestmentMethod,
  isUnpaidMethod,
  splitsFromInvoice,
  sumPaymentSplits,
} from '@/lib/paymentSplits'
import { AdditionalChargeItemsInput } from '@/components/AdditionalChargeItemsInput'
import {
  type AdditionalChargeItem,
  hydrateAdditionalCharges,
  sanitizeAdditionalChargeItems,
  sumAdditionalChargeItems,
} from '@/lib/additionalCharges'
import {
  autoDiscountEligible,
  computeAutoDiscount,
  describeAutoDiscount,
} from '@/lib/saleDiscount'
import { useDiscount } from '@/hooks/useDiscount'
import {
  billMoment,
  computeInvoicePromotion,
  computeLinePromotion,
  fetchActivePromotions,
  promotionLiveAt,
  promotionMatchesProduct,
  bestLinePromotion,
  type Promotion,
} from '@/lib/promotions'
import PromotionOffers, { type PromotionOffer } from '@/components/discount/PromotionOffers'

interface Party {
  id: string
  name: string
  phone: string
  gstin: string
  state: string
  state_code: string
  party_type: string
  category?: string
  loyalty_points?: number
  loyalty_cash?: number
  loyalty_excluded?: boolean
}

interface Product {
  id: string
  name: string
  sku: string
  item_code: string
  plu?: string
  hsn_code: string
  sale_price: number
  purchase_price: number
  tax_rate: number
  gst_enabled?: boolean
  unit: string
  stock_qty: number
  category: string
  sale_price_with_tax: boolean
  enable_batching?: boolean
}

interface InvoiceItem {
  product_id: string
  description: string
  hsn_code: string
  quantity: number
  unit_price: number
  discount: number
  tax_rate: number
  unit: string
  cgst: number
  sgst: number
  igst: number
  total: number
  sale_price_with_tax: boolean
  batch_no: string
  exp_date: string
  enable_batching?: boolean
  /** Promotion whose discount fills this line's discount %, if one was applied. */
  promotion_id?: string
}

interface StockShortage {
  product_id: string
  product_name: string
  batch_no?: string
  available_qty: number
  requested_qty: number
  resulting_qty: number
}

const ITEM_NUMBER_FIELDS: (keyof InvoiceItem)[] = [
  'quantity',
  'unit_price',
  'discount',
  'tax_rate',
  'cgst',
  'sgst',
  'igst',
  'total',
]

const PRODUCT_MODAL_PAGE_SIZE = 25
// Unpaged GET /products returns the whole catalog with stock; give it more
// room than apiFetch's default 8s so large stores on slow links still load.
const PRODUCT_CATALOG_TIMEOUT_MS = 60_000

export type SaleFormMode = 'invoice' | 'estimate'

export default function SaleForm({ mode = 'invoice' }: { mode?: SaleFormMode }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editId = searchParams.get('id')
  const isEstimate = mode === 'estimate'
  // "Mark as Sale" — enabled by default. When on, the estimate is saved as a
  // regular sales invoice; when off, it is stored as an estimate (quotation).
  const [markAsSale, setMarkAsSale] = useState(true)
  const isEstimateOnly = isEstimate && (editId ? true : !markAsSale)
  const docName = isEstimate ? 'Estimate' : 'Invoice'
  const listPath = isEstimate ? '/estimates' : '/invoices'
  const { confirm, confirmDialog } = useConfirmDialog()
  const {
    fieldErrors,
    clearFieldError,
    setError,
    handleApiError,
    showErrorToast,
  } = useFormErrors()
  
  const [parties, setParties] = useState<Party[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [filteredProducts, setFilteredProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [partyId, setPartyId] = useState('')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [paymentTerms, setPaymentTerms] = useState(30)
  const [dueDate, setDueDate] = useState('')
  const [isInterState, setIsInterState] = useState(false)
  const [notes, setNotes] = useState('')
  const [terms, setTerms] = useState('')
  const [invoiceDiscount, setInvoiceDiscount] = useState(0)
  // Discount already saved on the document being edited. Kept allowed even
  // when it exceeds the max-discount limit set after it was created.
  const [storedInvoiceDiscount, setStoredInvoiceDiscount] = useState(0)
  const { settings: saleDiscount, isDiscountEnabled } = useDiscount()
  const [autoDiscountApplied, setAutoDiscountApplied] = useState(false)
  const [autoDiscountValue, setAutoDiscountValue] = useState('')
  // Scheduled promotions offered while billing; the biller applies them.
  const [promotions, setPromotions] = useState<Promotion[]>([])
  const [appliedInvoicePromoId, setAppliedInvoicePromoId] = useState('')
  const [chargeItems, setChargeItems] = useState<AdditionalChargeItem[]>([])
  const [autoRoundOff, setAutoRoundOff] = useState(true)
  const [amountPaidEdited, setAmountPaidEdited] = useState(false)
  const [paymentSplits, setPaymentSplits] = useState<{ mode: string; amount: number; bank_account_id: string | null }[]>([
    { mode: 'cash', amount: 0, bank_account_id: null },
  ])
  const { accounts: bankAccounts, loading: bankAccountsLoading } = useBankAccounts()
  const { getDepositHint } = usePaymentMethodMappings()
  const [signature, setSignature] = useState('')
  const [businessSignature, setBusinessSignature] = useState('')
  const [items, setItems] = useState<InvoiceItem[]>([
    { product_id: '', description: '', hsn_code: '', quantity: 1, unit_price: 0, discount: 0, tax_rate: 0, unit: 'PCS', cgst: 0, sgst: 0, igst: 0, total: 0, sale_price_with_tax: false, batch_no: '', exp_date: '', enable_batching: false }
  ] as InvoiceItem[])
  // Batches per product (FEFO-ordered), keyed by product id so line removal/reorder can't desync them.
  const [productBatches, setProductBatches] = useState<Record<string, ProductBatchStock[]>>({})
  /** Edit mode: qty the saved invoice took per `product_id|batch_no` (server stock already excludes it). */
  const [savedBatchQty, setSavedBatchQty] = useState<Record<string, number>>({})
  const batchRequestsRef = useRef<Record<string, Promise<ProductBatchStock[]>>>({})
  // Batch chosen per product in the Select Product modal, applied when the product is added.
  const [modalBatches, setModalBatches] = useState<Record<string, string>>({})
  // Edit mode shows the skeleton until the document itself has loaded.
  const [loading, setLoading] = useState(Boolean(editId))
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [showProductModal, setShowProductModal] = useState(false)
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set())
  const [productAddQuantities, setProductAddQuantities] = useState<Record<string, string>>({})
  const [selectedLineIndices, setSelectedLineIndices] = useState<Set<number>>(new Set())
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set())
  const [showCreateProduct, setShowCreateProduct] = useState(false)
  const [createItemTarget, setCreateItemTarget] = useState<{ index: number; name: string } | null>(null)
  const [showBulkCreateProducts, setShowBulkCreateProducts] = useState(false)
  const [barcodeScannerEnabled, setBarcodeScannerEnabled] = useState(false)
  const [productSearch, setProductSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  // "<field>:<asc|desc>" understood by GET /products; '' = newest first.
  const [modalSort, setModalSort] = useState('')
  const [debouncedProductSearch, setDebouncedProductSearch] = useState('')
  const [modalPage, setModalPage] = useState(1)
  const [modalTotal, setModalTotal] = useState(0)
  const [modalLoading, setModalLoading] = useState(false)
  const [selectedProductMap, setSelectedProductMap] = useState<Record<string, Product>>({})
  const modalFetchSeqRef = useRef(0)
  const [showAddParty, setShowAddParty] = useState(false)
  const [showDraftsModal, setShowDraftsModal] = useState(false)
  const [drafts, setDrafts] = useState<any[]>([])
  const [loadingDraft, setLoadingDraft] = useState(false)
  const [loyaltySettings, setLoyaltySettings] = useState<LoyaltySettings | null>(null)
  const [loyaltyPointsToRedeem, setLoyaltyPointsToRedeem] = useState(0)
  const [savedTemplates, setSavedTemplates] = useState<{ id: string; name: string; payload: string; is_default: boolean }[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState('')
  const [pdfTemplate, setPdfTemplate] = useState('')
  const [customFieldDefs, setCustomFieldDefs] = useState<InvoiceCustomFieldDefinition[]>([])
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string | number | boolean>>({})
  const [activeWeightLineIndex, setActiveWeightLineIndex] = useState<number | null>(null)
  const {
    settings: scaleSettings,
    connectionStatus: scaleConnectionStatus,
    currentWeightKg,
    isStable: scaleStable,
    lastError: scaleError,
    connect: connectScale,
    disconnect: disconnectScale,
    getQuantityForProduct,
  } = useWeighingScale()
  const [partyFormData, setPartyFormData] = useState({
    name: '',
    phone: '',
    email: '',
    category: '',
    party_type: 'customer',
    opening_balance: 0,
    credit_limit: 0,
    gstin: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    tan: '',
    pan: '',
    notes: ''
  })
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const prevLoyaltyDiscountRef = useRef(0)
  const [isDrawing, setIsDrawing] = useState(false)
  const { user: currentUser } = useAuth()
  const canSeeCost = can(currentUser, 'products.cost_price')
  const canChangePrice = can(currentUser, 'invoices.change_price')
  // Estimates keep free pricing; on invoices the API checks the same rule.
  const priceLocked = (item: { product_id: string }) => !canChangePrice && !isEstimateOnly && !!item.product_id
  const [focusTarget, setFocusTarget] = useState<{ lineIndex: number; field: 'description' | 'quantity' | 'unit_price' } | null>(null)
  const lineInputRefs = useRef<Record<string, HTMLInputElement>>({})

  const setLineInputRef = (index: number, field: string) => (el: HTMLInputElement | null) => {
    const key = `${index}-${field}`
    if (el) lineInputRefs.current[key] = el
    else delete lineInputRefs.current[key]
  }

  useEffect(() => {
    if (focusTarget) {
      const key = `${focusTarget.lineIndex}-${focusTarget.field}`
      const el = lineInputRefs.current[key]
      if (el) {
        el.focus()
        el.select()
      }
      setFocusTarget(null)
    }
  }, [focusTarget, items])

  const partyCategories = useMemo(
    () => Array.from(new Set(parties.map(p => p.category).filter(Boolean))) as string[],
    [parties]
  )

  useEffect(() => {
    // Aborting on unmount stops the (large) catalog download when the user
    // leaves mid-load, and drops the duplicate fetch of a StrictMode remount.
    const controller = new AbortController()
    void fetchData(controller.signal)
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Drop per-split account selections that no longer resolve to a known
  // account (e.g. deleted since the draft was saved).
  useEffect(() => {
    if (bankAccountsLoading) return
    setPaymentSplits((prev) =>
      prev.map((split) =>
        split.bank_account_id && !bankAccounts.some((a) => a.id === split.bank_account_id)
          ? { ...split, bank_account_id: null }
          : split
      )
    )
  }, [bankAccounts, bankAccountsLoading])

  useEffect(() => {
    if (date && paymentTerms) {
      const due = new Date(date)
      due.setDate(due.getDate() + paymentTerms)
      setDueDate(due.toISOString().split('T')[0])
    }
  }, [date, paymentTerms])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedProductSearch(productSearch), 300)
    return () => clearTimeout(t)
  }, [productSearch])

  useEffect(() => {
    if (!showProductModal) return
    fetchModalProducts(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showProductModal, debouncedProductSearch, selectedCategory, modalSort])

  useEffect(() => { if (showDraftsModal) fetchDrafts() }, [showDraftsModal])

  // The document being edited loads on its own, in parallel with the form's
  // lookups: its lines carry their product, so it never waits on the catalog
  // (which may be slow, empty, or fail). Runs once per document, so catalog
  // changes (e.g. creating a product) don't reload it over the user's edits.
  useEffect(() => {
    if (!editId) return
    const controller = new AbortController()
    void fetchInvoiceData(controller.signal)
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId])

  // Estimate mode: switching "Mark as Sale" swaps the numbering series.
  const fetchNextNumber = async () => {
    try {
      const res = await apiFetch(isEstimateOnly ? '/quotations/next-number' : '/invoices/next-number')
      if (res.ok) {
        const data = await res.json()
        setInvoiceNumber(data.invoice_number || data.quotation_number || '')
      }
    } catch (err) {
      console.error(err)
    }
  }

  useEffect(() => {
    if (isEstimate && !editId) {
      fetchNextNumber()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markAsSale])

  // Loads the form's lookups. Each request is applied as soon as it lands and
  // fails on its own, so a slow or failing one (typically the full product
  // catalog) never holds back or wipes out the others.
  const fetchData = async (signal?: AbortSignal) => {
    const load = async <T,>(path: string, apply: (data: T) => void, timeoutMs?: number) => {
      try {
        const res = await apiFetch(path, { signal, ...(timeoutMs ? { timeoutMs } : {}) })
        if (!res.ok || signal?.aborted) return
        const data = (await res.json()) as T
        if (!signal?.aborted) apply(data)
      } catch (err) {
        if (!signal?.aborted) console.error(`Failed to load ${path}`, err)
      }
    }

    await Promise.all([
      load<Party[] | { parties?: Party[] }>('/parties', (data) => {
        const list = Array.isArray(data) ? data : data.parties || []
        setParties(list.filter((p) => p.party_type === 'customer'))
      }),
      // The whole catalog (search, scan, pricing): large stores need longer
      // than the default 8s request timeout.
      load<Product[] | { products?: Product[] }>('/products', (data) => {
        const list = Array.isArray(data) ? data : data.products || []
        setProducts(list)
        setCategories(Array.from(new Set(list.map((p) => p.category).filter(Boolean))) as string[])
      }, PRODUCT_CATALOG_TIMEOUT_MS),
      editId
        ? Promise.resolve()
        : load<{ invoice_number?: string; quotation_number?: string }>(
            isEstimateOnly ? '/quotations/next-number' : '/invoices/next-number',
            (d) => setInvoiceNumber(d.invoice_number || d.quotation_number || ''),
          ),
      load<LoyaltySettings>('/loyalty/settings', setLoyaltySettings),
      load<{ id: string; name: string; payload: string; is_default: boolean }[]>('/invoice-templates', (tpls) => {
        setSavedTemplates(tpls)
        const def = tpls.find((t) => t.is_default)
        if (def && !editId) setSelectedTemplateId(def.id)
      }),
      load<InvoiceCustomFieldDefinition[]>('/settings/invoice-custom-fields', setCustomFieldDefs),
      load<{ template?: string; default_terms?: string }>('/settings/invoice', (s) => {
        // Defaults only: never override what an edited document carries,
        // whichever of the two requests finishes first.
        setPdfTemplate((prev) => prev || s.template || 'classic')
        if (!editId && s.default_terms) setTerms((prev) => prev || s.default_terms || '')
      }),
      (async () => {
        const bizSig = await fetchBusinessSignature()
        if (signal?.aborted) return
        setBusinessSignature(bizSig)
        if (bizSig && !editId) setSignature(prev => prev || bizSig)
      })(),
    ])
  }

  const fetchModalProducts = async (page: number) => {
    const seq = ++modalFetchSeqRef.current
    setModalLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        per_page: String(PRODUCT_MODAL_PAGE_SIZE),
      })
      if (debouncedProductSearch.trim()) params.set('search', debouncedProductSearch.trim())
      if (selectedCategory) params.set('category', selectedCategory)
      if (modalSort) {
        const [sortField, sortOrder] = modalSort.split(':')
        params.set('sort', sortField)
        params.set('order', sortOrder)
      }
      const res = await apiFetch(`/products?${params.toString()}`)
      if (!res.ok || seq !== modalFetchSeqRef.current) return
      const data = await res.json()
      const list: Product[] = Array.isArray(data) ? data : data.products || []
      setFilteredProducts(list)
      setModalTotal(typeof data.total === 'number' ? data.total : list.length)
      setModalPage(page)
    } catch (err) {
      console.error(err)
    } finally {
      if (seq === modalFetchSeqRef.current) setModalLoading(false)
    }
  }

  const selectedParty = parties.find(p => p.id === partyId)

  useEffect(() => {
    if (selectedParty) {
      const businessState = 'same' // In real app, compare with business state
      setIsInterState(selectedParty.state !== businessState && selectedParty.state !== '')
    }
    setLoyaltyPointsToRedeem(0)
    prevLoyaltyDiscountRef.current = 0
  }, [partyId, selectedParty])

  const buildInvoiceItemFromProduct = (product: Product, overrideQuantity?: number): InvoiceItem | null => {
    let quantity = overrideQuantity ?? 1
    if (
      overrideQuantity === undefined &&
      scaleSettings.enabled &&
      isWeightBasedUnit(product.unit) &&
      scaleSettings.auto_apply_on_invoice &&
      scaleConnectionStatus === 'connected'
    ) {
      const scaleQty = getQuantityForProduct(product.unit)
      if (scaleQty !== null) {
        quantity = scaleQty
      } else if (scaleSettings.require_stable_weight) {
        notifyError('Wait for a stable weight reading on the scale')
        return null
      }
    }

    return {
      product_id: product.id,
      description: product.name,
      hsn_code: product.hsn_code || '',
      quantity: parseItemNumber(quantity, 1),
      unit_price: batchSaleUnitPrice(product, modalBatchStock(product.id)),
      discount: 0,
      tax_rate: productTaxRate(product),
      unit: product.unit,
      cgst: 0,
      sgst: 0,
      igst: 0,
      total: 0,
      sale_price_with_tax: isProductGstEnabled(product) ? (product.sale_price_with_tax ?? false) : false,
      ...modalBatchFields(product.id),
      enable_batching: product.enable_batching ?? false,
    }
  }

  const modalBatchStock = (productId: string): ProductBatchStock | null => {
    const batchNo = modalBatches[productId] || ''
    return batchNo ? (productBatches[productId] ?? []).find((b) => b.batch_no === batchNo) ?? null : null
  }

  const modalBatchFields = (productId: string): Pick<InvoiceItem, 'batch_no' | 'exp_date'> => {
    const batchNo = modalBatches[productId] || ''
    const batch = modalBatchStock(productId)
    return { batch_no: batchNo, exp_date: batch?.exp_date ? String(batch.exp_date).slice(0, 10) : '' }
  }

  /**
   * Line unit price for a product sold from a batch: the batch's own sale price when it has one
   * (same tax-inclusive/exclusive basis as the product's price), else the product's sale price.
   */
  const batchSaleUnitPrice = (product: Product, batch: ProductBatchStock | null | undefined): number => {
    const batchPrice = Number(batch?.sale_price ?? 0)
    if (batch && batchPrice > 0) return productSaleUnitPrice({ ...product, sale_price: batchPrice })
    return productSaleUnitPrice(product)
  }

  const applyTaxToInvoiceItem = (item: InvoiceItem, interState: boolean): InvoiceItem => {
    const qty = parseItemNumber(item.quantity)
    const price = parseMoney(item.unit_price)
    const disc = parseItemNumber(item.discount)
    // Billing is tax-free: the line tax rate is ignored.
    const tax = 0
    const itemTotal = qty * price
    const itemDiscount = itemTotal * (disc / 100)
    const taxable = itemTotal - itemDiscount
    const itemTax = taxable * (tax / 100)
    const next = { ...item, quantity: qty, unit_price: price, discount: disc, tax_rate: tax }
    if (interState) {
      next.igst = itemTax
      next.cgst = 0
      next.sgst = 0
    } else {
      next.cgst = itemTax / 2
      next.sgst = itemTax / 2
      next.igst = 0
    }
    next.total = taxable + next.cgst + next.sgst + next.igst
    return next
  }

  const loadProductBatches = (productId: string, force = false): Promise<ProductBatchStock[]> => {
    if (!productId) return Promise.resolve([])
    const pending = batchRequestsRef.current[productId]
    if (pending && !force) return pending
    const req = fetchProductBatches(productId, { live: true }).then((batches) => {
      setProductBatches((prev) => ({ ...prev, [productId]: batches }))
      return batches
    })
    batchRequestsRef.current[productId] = req
    return req
  }

  /** Batch-tracked products get their earliest-expiry (FEFO) batch preselected; the user can change or add one. */
  /**
   * A product's batches with available qty net of this invoice: minus what the other lines
   * already take from each batch, plus (when editing an invoice) what it had saved, since
   * server stock already excludes that. `excludeIndex` is the line being edited (-1: none).
   */
  const batchesNetOfInvoice = (productId: string, excludeIndex: number): ProductBatchStock[] => {
    const list = productBatches[productId] ?? []
    const used = new Map<string, number>()
    items.forEach((it, i) => {
      if (i === excludeIndex || it.product_id !== productId || !it.batch_no) return
      used.set(it.batch_no, (used.get(it.batch_no) ?? 0) + parseItemNumber(it.quantity))
    })
    return list.map((b) => {
      const delta = (savedBatchQty[`${productId}|${b.batch_no}`] ?? 0) - (used.get(b.batch_no) ?? 0)
      return delta ? { ...b, available_qty: Number(b.available_qty ?? b.quantity ?? 0) + delta } : b
    })
  }

  const applyBatchDefaults = (product: Product, lineIndex: number) => {
    void loadProductBatches(product.id).then((batches) => {
      if (!product.enable_batching) return
      setItems((prev) => {
        const line = prev[lineIndex]
        if (!line || line.product_id !== product.id || line.batch_no) return prev
        // FEFO, skipping batches the invoice's other lines have already used up.
        const named = batches.filter((b) => b.batch_no?.trim())
        const used = new Map<string, number>()
        prev.forEach((it, i) => {
          if (i !== lineIndex && it.product_id === product.id && it.batch_no) {
            used.set(it.batch_no, (used.get(it.batch_no) ?? 0) + parseItemNumber(it.quantity))
          }
        })
        const remaining = (b: ProductBatchStock) =>
          Number(b.available_qty ?? b.quantity ?? 0) + (savedBatchQty[`${product.id}|${b.batch_no}`] ?? 0) - (used.get(b.batch_no) ?? 0)
        const first = named.find((b) => remaining(b) > 0) ?? named[0]
        if (!first) return prev
        const copy = [...prev]
        copy[lineIndex] = applyTaxToInvoiceItem(
          {
            ...line,
            batch_no: first.batch_no,
            exp_date: first.exp_date ? String(first.exp_date).slice(0, 10) : '',
            enable_batching: true,
            unit_price: batchSaleUnitPrice(product, first),
          },
          isInterState
        )
        return copy
      })
    })
  }

  const setLineBatch = (index: number, batchNo: string, batch: ProductBatchStock | null) => {
    setItems((prev) => {
      if (!prev[index]) return prev
      const next = [...prev]
      const line = next[index]
      const product = products.find((p) => p.id === line.product_id)
      // Existing batch → its own sale price; cleared → back to the product price;
      // a newly typed batch has no price yet, so keep whatever the line has.
      const unitPrice = product && (batch || !batchNo) ? batchSaleUnitPrice(product, batch) : line.unit_price
      next[index] = applyTaxToInvoiceItem(
        {
          ...line,
          batch_no: batchNo,
          // Existing batch → its expiry; new batch → keep what the user entered; cleared → none.
          exp_date: batch
            ? batch.exp_date ? String(batch.exp_date).slice(0, 10) : ''
            : batchNo ? line.exp_date : '',
          unit_price: unitPrice,
        },
        isInterState
      )
      return next
    })
  }

  const lineShowsBatch = (item: InvoiceItem) => {
    if (!item.product_id) return false
    if (item.enable_batching || item.batch_no) return true
    if (products.find((p) => p.id === item.product_id)?.enable_batching) return true
    return (productBatches[item.product_id] ?? []).some((b) => b.batch_no?.trim())
  }

  const modalProductIds = showProductModal ? filteredProducts.map((p) => p.id).join(',') : ''
  useEffect(() => {
    const missing = modalProductIds.split(',').filter((id) => id && !batchRequestsRef.current[id])
    if (!missing.length) return
    const req = fetchBatchesForProducts(missing)
    missing.forEach((id) => { batchRequestsRef.current[id] = req.then((g) => g[id] ?? []) })
    void req.then((grouped) => setProductBatches((prev) => ({ ...prev, ...grouped })))
  }, [modalProductIds])

  const lineProductIds = items.map((it) => it.product_id).filter(Boolean).join(',')
  useEffect(() => {
    // Load batches for every product on the invoice (incl. lines loaded for edit/duplicate).
    lineProductIds.split(',').filter(Boolean).forEach((id) => void loadProductBatches(id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineProductIds])

  const addProductsToInvoice = (products: Product[], options?: { closeModal?: boolean }) => {
    if (products.length === 0) return

    const builtItems = products
      .map((product) => buildInvoiceItemFromProduct(product, resolveProductAddQuantity(product.id)))
      .filter((item): item is InvoiceItem => item !== null)
    if (builtItems.length === 0) return

    let startIndex = 0
    setItems((prev) => {
      startIndex = prev.length
      return [...prev, ...builtItems.map((item) => applyTaxToInvoiceItem(item, isInterState))]
    })
    products.forEach((product, offset) => {
      applyBatchDefaults(product, startIndex + offset)
    })

    if (options?.closeModal !== false) {
      setShowProductModal(false)
      setProductSearch('')
      setSelectedProductIds(new Set())
      setSelectedProductMap({})
      setProductAddQuantities({})
      setModalBatches({})
    }
    setFocusTarget({ lineIndex: startIndex, field: 'quantity' })
  }

  const addProductToInvoice = (product: Product, overrideQuantity?: number) => {
    const item = buildInvoiceItemFromProduct(product, overrideQuantity)
    if (!item) return

    const newLineIndex = items.length
    setItems((prev) => [...prev, applyTaxToInvoiceItem(item, isInterState)])
    applyBatchDefaults(product, newLineIndex)
    setShowProductModal(false)
    setProductSearch('')
    setSelectedProductIds(new Set())
    setSelectedProductMap({})
    setProductAddQuantities({})
    setModalBatches({})
    setFocusTarget({ lineIndex: newLineIndex, field: 'quantity' })
  }

  /** Fill an existing line from a picked/created product (same rules as updateItem's product_id branch). */
  const applyProductToLine = (index: number, product: Product) => {
    setItems((prev) => {
      const current = prev[index]
      if (!current) return prev
      const next = [...prev]
      next[index] = applyTaxToInvoiceItem(
        {
          ...current,
          product_id: product.id,
          description: product.name,
          unit_price: productSaleUnitPrice(product),
          tax_rate: productTaxRate(product),
          unit: product.unit,
          sale_price_with_tax: isProductGstEnabled(product) ? (product.sale_price_with_tax ?? false) : false,
          ...(current.product_id !== product.id ? { batch_no: '', exp_date: '' } : {}),
        },
        isInterState
      )
      return next
    })
    applyBatchDefaults(product, index)
    setFocusTarget({ lineIndex: index, field: 'quantity' })
  }

  const handleItemNameChange = (index: number, productId: string) => {
    updateItem(index, 'product_id', productId)
    const product = products.find((p) => p.id === productId)
    if (product) applyBatchDefaults(product, index)
    if (productId) setFocusTarget({ lineIndex: index, field: 'quantity' })
  }

  const handleCreateItemForLine = (index: number, name: string) => {
    setCreateItemTarget({ index, name: name.trim() })
    setShowCreateProduct(true)
  }

  const addCustomItemToInvoice = (description: string) => {
    const trimmed = description.trim()
    if (!trimmed) return
    const item = applyTaxToInvoiceItem({
      product_id: '',
      description: trimmed,
      hsn_code: '',
      quantity: 1,
      unit_price: 0,
      discount: 0,
      tax_rate: 0,
      unit: 'PCS',
      cgst: 0,
      sgst: 0,
      igst: 0,
      total: 0,
      sale_price_with_tax: false,
      batch_no: '',
      exp_date: '',
      enable_batching: false,
    }, isInterState)
    const newLineIndex = items.length
    setItems((prev) => [...prev, item])
    setShowProductModal(false)
    setProductSearch('')
    setSelectedProductIds(new Set())
    setSelectedProductMap({})
    setProductAddQuantities({})
    setModalBatches({})
    notifySuccess(`Added custom item: ${trimmed}`)
    setFocusTarget({ lineIndex: newLineIndex, field: 'quantity' })
  }

  /** Explicit modal qty, or undefined so scale auto-apply can still run. */
  const resolveProductAddQuantity = (productId: string): number | undefined => {
    const raw = productAddQuantities[productId]
    if (raw === undefined || raw.trim() === '') return undefined
    const parsed = parseItemNumber(raw, 1)
    return parsed > 0 ? parsed : undefined
  }

  const setProductAddQuantity = (productId: string, value: string) => {
    setProductAddQuantities((prev) => ({ ...prev, [productId]: value }))
  }

  const toggleProductSelection = (product: Product) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev)
      if (next.has(product.id)) next.delete(product.id)
      else next.add(product.id)
      return next
    })
    setSelectedProductMap((prev) => {
      const next = { ...prev }
      if (next[product.id]) delete next[product.id]
      else next[product.id] = product
      return next
    })
  }

  const allModalProductsSelected =
    filteredProducts.length > 0 && filteredProducts.every((p) => selectedProductIds.has(p.id))

  const toggleSelectAllProducts = () => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev)
      filteredProducts.forEach((p) => {
        if (allModalProductsSelected) next.delete(p.id)
        else next.add(p.id)
      })
      return next
    })
    setSelectedProductMap((prev) => {
      const next = { ...prev }
      filteredProducts.forEach((p) => {
        if (allModalProductsSelected) delete next[p.id]
        else next[p.id] = p
      })
      return next
    })
  }

  const handleAddSelectedProducts = () => {
    const selected = Object.values(selectedProductMap).filter((p) => selectedProductIds.has(p.id))
    addProductsToInvoice(selected, { closeModal: true })
    if (selected.length > 1) {
      notifySuccess(`Added ${selected.length} items to invoice`)
    }
  }

  const openProductModal = () => {
    setSelectedProductIds(new Set())
    setSelectedProductMap({})
    setProductAddQuantities({})
    setModalBatches({})
    setModalPage(1)
    setShowProductModal(true)
  }

  const closeProductModal = () => {
    setShowProductModal(false)
    setSelectedProductIds(new Set())
    setSelectedProductMap({})
    setProductAddQuantities({})
    setModalBatches({})
  }

  const applyScaleWeightToInvoiceLine = (index: number, unit: string) => {
    const qty = getQuantityForProduct(unit)
    if (qty === null) {
      notifyError('No stable weight reading available')
      return
    }
    updateItem(index, 'quantity', qty)
    notifySuccess(`Applied weight: ${qty} ${unit}`)
  }

  const findProductsByItemCodeOrSku = (code: string) => {
    return productsMatchingScanCode(code, products)
  }

  const productFromStockMatch = (match: Record<string, unknown>): Product | undefined => {
    const id = String(match.product_id ?? '')
    const fromList = products.find(p => p.id === id)
    if (fromList) return fromList
    if (!id) return undefined
    return {
      id,
      name: String(match.product_name ?? ''),
      sku: String(match.sku ?? ''),
      item_code: String(match.item_code ?? ''),
      hsn_code: String(match.hsn_code ?? ''),
      sale_price: Number(match.sale_price ?? 0),
      purchase_price: Number(match.purchase_price ?? 0),
      tax_rate: Number(match.tax_rate ?? 0),
      gst_enabled: typeof match.gst_enabled === 'boolean' ? match.gst_enabled : Number(match.tax_rate ?? 0) > 0,
      unit: String(match.unit ?? 'PCS'),
      stock_qty: Number(match.stock_qty ?? match.quantity ?? 0),
      category: '',
      sale_price_with_tax: true,
    }
  }

  const handleItemCodeScan = async (rawScannedCode: string) => {
    const code = normalizeScannedBarcode(rawScannedCode)
    if (!code) return

    const localMatches = findProductsByItemCodeOrSku(code)
    if (localMatches.length === 1) {
      addProductToInvoice(localMatches[0], 1)
      notifySuccess(`Added: ${localMatches[0].name}`)
      return
    }
    if (localMatches.length > 1) {
      setProductSearch(code)
      setShowProductModal(true)
      notifyError('Multiple products match. Please select the correct item.')
      return
    }

    try {
      const res = await apiFetch(`/inventory/stocks/search?item_code=${encodeURIComponent(code)}`)
      if (res.ok) {
        const data = await res.json()
        const stockMatches: Record<string, unknown>[] = data.data || []
        if (stockMatches.length === 1) {
          const product = productFromStockMatch(stockMatches[0])
          if (product) {
            addProductToInvoice(product, 1)
            notifySuccess(`Added: ${product.name}`)
            return
          }
        }
        if (stockMatches.length > 1) {
          setProductSearch(code)
          setShowProductModal(true)
          notifyError('Multiple products match. Please select the correct item.')
          return
        }
      }
    } catch (err) {
      console.error(err)
    }

    if (scaleSettings.barcode_scan_enabled) {
      const scaleHit = resolveScaleBarcodeForPos(code, scaleSettings, products)
      if (scaleHit) {
        const product = products.find((p) => p.id === scaleHit.product.id)
        if (product) {
          addProductToInvoice(product, scaleHit.quantity)
          notifySuccess(`Added: ${product.name} · ${scaleHit.quantity} ${product.unit}`)
          return
        }
      }
      if (looksLikeScaleBarcode(code, scaleSettings)) {
        notifyError('Scale barcode recognized but no matching product PLU')
        return
      }
    }

    notifyError('Product not found with this item code/SKU')
  }

  // Map a pointer position to bitmap coordinates — the canvas is CSS-scaled
  // down on narrow screens, so raw offsets would draw in the wrong place.
  const signaturePoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    }
  }

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    const { clientX, clientY } =
      'touches' in e.nativeEvent ? e.nativeEvent.touches[0] : e.nativeEvent
    const point = signaturePoint(clientX, clientY)
    if (!point) return
    setIsDrawing(true)
    const canvas = canvasRef.current
    if (canvas) {
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.beginPath()
        ctx.moveTo(point.x, point.y)
      }
    }
  }

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return
    const { clientX, clientY } =
      'touches' in e.nativeEvent ? e.nativeEvent.touches[0] : e.nativeEvent
    const point = signaturePoint(clientX, clientY)
    if (!point) return
    const canvas = canvasRef.current
    if (canvas) {
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.lineTo(point.x, point.y)
        ctx.stroke()
      }
    }
  }

  const stopDrawing = () => {
    setIsDrawing(false)
    const canvas = canvasRef.current
    if (canvas) {
      setSignature(canvas.toDataURL())
    }
  }

  const clearSignature = () => {
    const canvas = canvasRef.current
    if (canvas) {
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
      }
    }
    setSignature('')
  }

  const updateItem = (index: number, field: keyof InvoiceItem, value: unknown) => {
    if (field === 'description') clearFieldError('items')
    const newItems = [...items]
    if (field === 'unit_price') {
      // Keep at most 2 decimal places for unit price
      const limited = limitDecimalInput(String(value ?? ''), 2)
      newItems[index] = { ...newItems[index], unit_price: parseMoney(limited) }
    } else if (ITEM_NUMBER_FIELDS.includes(field)) {
      newItems[index] = { ...newItems[index], [field]: parseItemNumber(value) }
    } else {
      newItems[index] = { ...newItems[index], [field]: value as InvoiceItem[typeof field] }
    }

    if (field === 'product_id') {
      if (items[index]?.product_id !== value) {
        newItems[index].batch_no = ''
        newItems[index].exp_date = ''
      }
      const product = products.find(p => p.id === value)
      if (product) {
        newItems[index].description = product.name
        newItems[index].unit_price = productSaleUnitPrice(product)
        newItems[index].tax_rate = productTaxRate(product)
        newItems[index].unit = product.unit
        newItems[index].sale_price_with_tax = isProductGstEnabled(product) ? (product.sale_price_with_tax ?? false) : false
      }
    }

    // Promotion discounts: typing a discount or switching the product drops
    // the promotion; quantity/price changes recompute it.
    const linePromoId = newItems[index].promotion_id
    if (linePromoId) {
      if (field === 'discount') {
        newItems[index].promotion_id = undefined
      } else if (field === 'product_id' && items[index]?.product_id !== value) {
        newItems[index].promotion_id = undefined
        newItems[index].discount = 0
      } else if (field === 'quantity' || field === 'unit_price') {
        const promo = promotions.find((p) => p.id === linePromoId)
        const res = promo
          ? computeLinePromotion(promo, parseMoney(newItems[index].unit_price), parseItemNumber(newItems[index].quantity))
          : null
        newItems[index].discount = res ? res.percent : 0
        if (!res) newItems[index].promotion_id = undefined
      }
    }

    // Recalculate totals - always tax on top of unit_price
    const qty = parseItemNumber(newItems[index].quantity)
    const price = parseMoney(newItems[index].unit_price)
    const disc = parseItemNumber(newItems[index].discount)
    // Billing is tax-free: the line tax rate is ignored.
    const tax = 0

    const itemTotal = qty * price
    const itemDiscount = itemTotal * (disc / 100)
    const taxable = itemTotal - itemDiscount
    const itemTax = taxable * (tax / 100)

    newItems[index].quantity = qty
    newItems[index].unit_price = price
    newItems[index].discount = disc
    newItems[index].tax_rate = tax

    if (isInterState) {
      newItems[index].igst = itemTax
      newItems[index].cgst = 0
      newItems[index].sgst = 0
    } else {
      newItems[index].cgst = itemTax / 2
      newItems[index].sgst = itemTax / 2
      newItems[index].igst = 0
    }
    newItems[index].total = taxable + newItems[index].cgst + newItems[index].sgst + newItems[index].igst

    setItems(newItems)
  }

  const addItem = () => {
    const newIndex = items.length
    setItems([...items, { product_id: '', description: '', hsn_code: '', quantity: 1, unit_price: 0, discount: 0, tax_rate: 0, unit: 'PCS', cgst: 0, sgst: 0, igst: 0, total: 0, sale_price_with_tax: false, batch_no: '', exp_date: '', enable_batching: false }])
    setFocusTarget({ lineIndex: newIndex, field: 'description' })
  }

  const handlePasteFromExcel = (rows: PastedItemRow[]) => {
    const newItems = rows.map((row) =>
      applyTaxToInvoiceItem({
        product_id: '',
        description: row.description,
        hsn_code: row.hsnCode,
        quantity: parseItemNumber(row.quantity, 1),
        unit_price: parseMoney(row.unitPrice),
        discount: 0,
        tax_rate: parseItemNumber(row.taxRate, 0),
        unit: 'PCS',
        cgst: 0,
        sgst: 0,
        igst: 0,
        total: 0,
        sale_price_with_tax: false,
        batch_no: '',
        exp_date: '',
        enable_batching: false,
      }, isInterState)
    )
    setItems((prev) => [...prev, ...newItems])
    notifySuccess(`Added ${newItems.length} item(s) from clipboard`)
  }

  const removeItem = (index: number) => {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== index))
      setSelectedLineIndices((prev) => {
        const next = new Set<number>()
        prev.forEach((i) => {
          if (i < index) next.add(i)
          else if (i > index) next.add(i - 1)
        })
        return next
      })
    }
  }

  const duplicateItem = (index: number) => {
    const newItem = { ...items[index] }
    const newItems = [...items]
    newItems.splice(index + 1, 0, newItem)
    setItems(newItems)
    setSelectedLineIndices((prev) => {
      const next = new Set<number>()
      prev.forEach((i) => {
        if (i <= index) next.add(i)
        else next.add(i + 1)
      })
      return next
    })
  }

  const toggleLineItemSelection = (index: number) => {
    setSelectedLineIndices((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const toggleSelectAllLineItems = () => {
    if (selectedLineIndices.size === items.length) {
      setSelectedLineIndices(new Set())
    } else {
      setSelectedLineIndices(new Set(items.map((_, index) => index)))
    }
  }

  const removeSelectedLineItems = () => {
    if (selectedLineIndices.size === 0) return
    if (items.length - selectedLineIndices.size < 1) {
      notifyError('At least one line item is required')
      return
    }
    setItems(items.filter((_, index) => !selectedLineIndices.has(index)))
    setSelectedLineIndices(new Set())
  }

  // Bottom menubar buttons and Alt+1/2/3 dispatch these. A ref keeps the listeners
  // bound once while still calling the latest handlers (they close over items).
  const itemActionsRef = useRef({ openProductModal, addItem, removeSelectedLineItems })
  itemActionsRef.current = { openProductModal, addItem, removeSelectedLineItems }
  useEffect(() => {
    const handlers: Record<string, () => void> = {
      'pi-action:add-item': () => itemActionsRef.current.openProductModal(),
      'pi-action:add-row': () => itemActionsRef.current.addItem(),
      'pi-action:scan-barcode': () => setBarcodeScannerEnabled(true),
      'pi-action:remove-selected': () => itemActionsRef.current.removeSelectedLineItems(),
    }
    Object.entries(handlers).forEach(([name, fn]) => window.addEventListener(name, fn))
    return () => Object.entries(handlers).forEach(([name, fn]) => window.removeEventListener(name, fn))
  }, [])

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('pi-action:selection-changed', { detail: selectedLineIndices.size }))
  }, [selectedLineIndices])
  useEffect(() => () => {
    window.dispatchEvent(new CustomEvent('pi-action:selection-changed', { detail: 0 }))
  }, [])

  // A line with zero/negative quantity must never be saved: the backend would
  // persist it as 1 (column default), so the PDF and stock would disagree with
  // the 0 total. Shown live under each quantity field and enforced on save.
  // Blank rows (no item picked or typed) are ignored on save rather than blocking it.
  const isBlankLine = (item: { description?: string; product_id?: string }) =>
    !item.description?.trim() && !item.product_id
  const filledItems = items.filter((item) => !isBlankLine(item))
  const zeroQtyLineIndexes = items
    .map((item, index) => (isBlankLine(item) || parseItemNumber(item.quantity) > 0 ? -1 : index))
    .filter((index) => index >= 0)
  const zeroQtyMessage = 'Quantity must be greater than 0'
  // ── Promotions ────────────────────────────────────────────────────────
  // Invoices are evaluated on their bill date at the current clock time.
  const livePromotions = useMemo(
    () => (isDiscountEnabled ? promotions.filter((p) => promotionLiveAt(p, billMoment(date))) : []),
    [promotions, date, isDiscountEnabled]
  )
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const lineProduct = (item: InvoiceItem) =>
    item.product_id ? { id: item.product_id, category: productById.get(item.product_id)?.category } : null
  // The API refuses discounts from users without this permission (estimates excepted).
  const canGiveDiscount = isEstimateOnly || can(currentUser, 'invoices.discount')

  const setLinesPromotion = (promo: Promotion | null, predicate: (item: InvoiceItem, index: number) => boolean) => {
    setItems((prev) =>
      prev.map((item, index) => {
        if (!predicate(item, index)) return item
        if (!promo) return applyTaxToInvoiceItem({ ...item, discount: 0, promotion_id: undefined }, isInterState)
        const res = computeLinePromotion(promo, parseMoney(item.unit_price), parseItemNumber(item.quantity))
        if (!res) return item
        return applyTaxToInvoiceItem({ ...item, discount: res.percent, promotion_id: promo.id }, isInterState)
      })
    )
  }
  const applyPromotion = (promo: Promotion) => {
    if (promo.scope === 'invoice') {
      setAppliedInvoicePromoId(promo.id)
      return
    }
    setLinesPromotion(promo, (item) => promotionMatchesProduct(promo, lineProduct(item)))
  }
  const removePromotion = (promo: Promotion) => {
    if (promo.scope === 'invoice') {
      setAppliedInvoicePromoId('')
      return
    }
    setLinesPromotion(null, (item) => item.promotion_id === promo.id)
  }

  useEffect(() => {
    if (!isDiscountEnabled) return
    let cancelled = false
    fetchActivePromotions().then((list) => {
      if (!cancelled && list) setPromotions(list)
    })
    return () => {
      cancelled = true
    }
  }, [isDiscountEnabled])

  // Drop line promotions that no longer run on the bill date (date changed).
  useEffect(() => {
    if (promotions.length === 0) return
    const liveIds = new Set(livePromotions.map((p) => p.id))
    if (!items.some((item) => item.promotion_id && !liveIds.has(item.promotion_id))) return
    setLinesPromotion(null, (item) => !!item.promotion_id && !liveIds.has(item.promotion_id))
    notifyError('Some applied offers do not run on this date and were removed')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [livePromotions])

  const subTotal = items.reduce((sum, item) => sum + (item.quantity * item.unit_price), 0)
  const discountTotal = isDiscountEnabled
    ? items.reduce((sum, item) => sum + (item.quantity * item.unit_price * (item.discount / 100)), 0)
    : 0
  const cgstTotal = items.reduce((sum, item) => sum + item.cgst, 0)
  const sgstTotal = items.reduce((sum, item) => sum + item.sgst, 0)
  const igstTotal = items.reduce((sum, item) => sum + item.igst, 0)
  const taxTotal = cgstTotal + sgstTotal + igstTotal
  const additionalCharges = sumAdditionalChargeItems(chargeItems)

  const discountModeAuto = isDiscountEnabled && saleDiscount?.mode === 'auto'
  const saleDiscountBase = subTotal - discountTotal + taxTotal + additionalCharges
  const autoDiscountCap = computeAutoDiscount(saleDiscount, saleDiscountBase)
  const effectiveInvoiceDiscountRaw = !isDiscountEnabled
    ? 0
    : discountModeAuto
      ? (autoDiscountApplied ? Math.min(parseMoney(autoDiscountValue || '0'), autoDiscountCap) : 0)
      : invoiceDiscount
  const maxInvoiceDiscount =
    (saleDiscount?.max_discount_amount ?? 0) > 0
      ? Math.max(saleDiscount.max_discount_amount, storedInvoiceDiscount)
      : 0
  // An applied invoice promotion replaces the manual / auto invoice discount.
  // It is clamped to the max-discount limit rather than flagged.
  const appliedInvoicePromo = appliedInvoicePromoId
    ? livePromotions.find((p) => p.id === appliedInvoicePromoId && p.scope === 'invoice')
    : undefined
  const invoicePromoAmount = appliedInvoicePromo ? computeInvoicePromotion(appliedInvoicePromo, saleDiscountBase) : 0
  const invoicePromoDiscount = maxInvoiceDiscount > 0 ? Math.min(invoicePromoAmount, maxInvoiceDiscount) : invoicePromoAmount
  const effectiveInvoiceDiscount = appliedInvoicePromo ? invoicePromoDiscount : effectiveInvoiceDiscountRaw
  // Discount the user typed (before any clamping), checked against the
  // super-admin max-discount limit so we can show a validation error.
  const enteredInvoiceDiscount = !isDiscountEnabled
    ? 0
    : appliedInvoicePromo
      ? invoicePromoDiscount
    : discountModeAuto
      ? (autoDiscountApplied ? parseMoney(autoDiscountValue || '0') : 0)
      : invoiceDiscount
  const discountLimitError =
    maxInvoiceDiscount > 0 && enteredInvoiceDiscount > maxInvoiceDiscount + 0.005
      ? `Discount cannot exceed the maximum allowed amount of ${formatCurrency(maxInvoiceDiscount)}`
      : ''

  const promotionOffers: PromotionOffer[] = livePromotions
    .map((p): PromotionOffer => {
      if (p.scope === 'invoice') {
        const applied = appliedInvoicePromo?.id === p.id
        const raw = applied ? effectiveInvoiceDiscount : computeInvoicePromotion(p, saleDiscountBase)
        const amount = maxInvoiceDiscount > 0 ? Math.min(raw, maxInvoiceDiscount) : raw
        const hint = amount <= 0 && p.min_amount > 0 ? `bill must reach ${formatCurrency(p.min_amount)}` : undefined
        return { promotion: p, amount, applied, hint }
      }
      let potential = 0
      let appliedAmount = 0
      let qualifying = 0
      let appliedLines = 0
      let matching = 0
      for (const item of items) {
        if (!promotionMatchesProduct(p, lineProduct(item))) continue
        matching += 1
        const res = computeLinePromotion(p, parseMoney(item.unit_price), parseItemNumber(item.quantity))
        if (!res) continue
        qualifying += 1
        potential += res.amount
        if (item.promotion_id === p.id) {
          appliedLines += 1
          appliedAmount += res.amount
        }
      }
      const applied = qualifying > 0 && appliedLines === qualifying
      const hint =
        matching === 0
          ? 'no matching item on this bill'
          : qualifying === 0
            ? p.min_quantity > 0
              ? `needs qty ≥ ${p.min_quantity}`
              : 'not applicable to these items'
            : undefined
      return { promotion: p, amount: applied ? appliedAmount : potential, lineCount: qualifying, applied, hint }
    })
    .sort((a, b) => Number(b.amount > 0 || b.applied) - Number(a.amount > 0 || a.applied))

  const applyAutoDiscount = () => {
    setAutoDiscountApplied(true)
    setAutoDiscountValue(String(autoDiscountCap))
  }
  const changeAutoDiscountValue = (raw: string) => {
    const next = limitDecimalInput(raw)
    setAutoDiscountValue(clampAutoDiscountValue(next))
  }
  // Clamp to the auto rule's grant, except when the value is over the
  // max-discount limit — that is left as typed so validation can flag it.
  function clampAutoDiscountValue(next: string) {
    const value = parseMoney(next || '0')
    if (maxInvoiceDiscount > 0 && value > maxInvoiceDiscount) return next
    return value > autoDiscountCap ? String(autoDiscountCap) : next
  }

  const preLoyaltyTotal = saleDiscountBase - effectiveInvoiceDiscount
  const loyaltyIsCash = isCashLoyalty(loyaltySettings)
  // Excluded customers neither earn nor redeem: treat loyalty as off for them.
  const partyLoyaltyExcluded = !!selectedParty?.loyalty_excluded
  const partyLoyaltySettings = partyLoyaltyExcluded ? null : loyaltySettings
  const loyaltyBalance = loyaltyAvailable(loyaltySettings, selectedParty)
  const { discount: loyaltyDiscount } = computeLoyaltyDiscount(
    partyLoyaltySettings,
    loyaltyBalance,
    preLoyaltyTotal,
    loyaltyPointsToRedeem
  )
  const pointsToEarn = estimateLoyaltyEarnedOnSale(
    partyLoyaltySettings,
    Math.max(0, preLoyaltyTotal - loyaltyDiscount),
    items.map((item) => ({
      has_product: !!item.product_id,
      quantity: Number(parseItemNumber(item.quantity, 1)),
      unit_price: parseMoney(item.unit_price),
      discount_percent: isDiscountEnabled ? Number(parseItemNumber(item.discount)) : 0,
      unit_cost: Number(products.find((p) => p.id === item.product_id)?.purchase_price ?? 0),
    })),
    parseMoney(effectiveInvoiceDiscount) + loyaltyDiscount,
    canSeeCost
  )

  let totalBeforeRound = preLoyaltyTotal - loyaltyDiscount
  let roundOff = 0
  if (autoRoundOff) {
    const rounded = Math.round(totalBeforeRound)
    roundOff = rounded - totalBeforeRound
    totalBeforeRound = rounded
  }
  const totalAmount = totalBeforeRound
  const paymentMode = paymentSplits[0]?.mode || 'cash'
  const isUnpaid = paymentSplits.length === 1 && isUnpaidMethod(paymentSplits[0]?.mode)
  const effectiveAmountPaid = isUnpaid
    ? 0
    : !amountPaidEdited && paymentSplits.length === 1
    ? totalAmount
    : sumPaymentSplits(paymentSplits)
  const balance = totalAmount - effectiveAmountPaid
  const isFullyPaid = effectiveAmountPaid >= totalAmount

  const splitAmountValue = (index: number) => {
    if (isUnpaid) return 0
    if (paymentSplits.length === 1 && !amountPaidEdited) return totalAmount
    return paymentSplits[index]?.amount || 0
  }

  const updateSplit = (index: number, patch: Partial<{ mode: string; amount: number; bank_account_id: string | null }>) => {
    if (patch.mode !== undefined && isUnpaidMethod(patch.mode)) {
      // Unpaid means nothing received: collapse to a single zero split.
      setAmountPaidEdited(true)
      setPaymentSplits([{ mode: UNPAID_METHOD, amount: 0, bank_account_id: null }])
      return
    }
    if (patch.mode !== undefined && isUnpaidMethod(paymentSplits[index]?.mode) && paymentSplits.length === 1) {
      // Leaving Unpaid: default back to receiving the full amount.
      setAmountPaidEdited(false)
      setPaymentSplits([{ mode: patch.mode, amount: totalAmount, bank_account_id: null }])
      return
    }
    if (patch.amount !== undefined) setAmountPaidEdited(true)
    setPaymentSplits((prev) => prev.map((row, i) => {
      if (i !== index) return row
      // A new method must not inherit the old method's account: an edited
      // UPI → Cash line would otherwise keep the UPI bank and post cash there.
      const modeChanged = patch.mode !== undefined && patch.mode !== row.mode && !('bank_account_id' in patch)
      return { ...row, ...patch, ...(modeChanged ? { bank_account_id: null } : {}) }
    }))
  }

  const addPaymentSplit = () => {
    setAmountPaidEdited(true)
    setPaymentSplits((prev) => {
      const normalized = prev.map((row, i) => (
        prev.length === 1 && !amountPaidEdited && i === 0
          ? { ...row, amount: totalAmount }
          : row
      ))
      return appendPaymentSplit(normalized, totalAmount, (mode, amount) => ({ mode, amount, bank_account_id: null }))
    })
  }

  const removePaymentSplit = (index: number) => {
    setPaymentSplits((prev) => {
      if (prev.length <= 1) return prev
      const next = prev.filter((_, i) => i !== index)
      if (next.length === 1 && Math.abs((next[0].amount || 0) - totalAmount) <= 0.01) {
        setAmountPaidEdited(false)
      } else {
        setAmountPaidEdited(true)
      }
      return next
    })
  }

  const markFullyPaid = () => {
    if (paymentSplits.length <= 1) {
      setAmountPaidEdited(false)
      const currentMode = paymentSplits[0]?.mode || 'cash'
      setPaymentSplits([{
        mode: isUnpaidMethod(currentMode) ? 'cash' : currentMode,
        amount: totalAmount,
        bank_account_id: paymentSplits[0]?.bank_account_id ?? null,
      }])
      return
    }
    setAmountPaidEdited(true)
    setPaymentSplits((prev) => {
      const others = prev.slice(0, -1)
      const last = Math.max(0, parseMoney(totalAmount - sumPaymentSplits(others)))
      return [...others, { ...prev[prev.length - 1], amount: last }]
    })
  }

  const handleFullyPaidToggle = (checked: boolean) => {
    if (checked) {
      markFullyPaid()
      return
    }
    setAmountPaidEdited(true)
    setPaymentSplits((prev) => prev.map((row) => ({ ...row, amount: 0 })))
  }

  // Human-readable destination for a split: explicit account, method-mapped
  // account/primary, or Cash in hand — matching the backend resolver.
  const splitAccountLabel = (split: { mode: string; bank_account_id: string | null }) => {
    if (isInitialInvestmentMethod(split.mode)) return "Owner's Equity"
    if (split.bank_account_id) {
      return bankAccounts.find((a) => a.id === split.bank_account_id)?.account_name || 'the selected account'
    }
    return getDepositHint(split.mode, bankAccounts)
  }

  const applyLoyaltyRedemptionChange = (nextPoints: number) => {
    const { discount: nextDiscount } = computeLoyaltyDiscount(
      partyLoyaltySettings,
      loyaltyBalance,
      preLoyaltyTotal,
      nextPoints
    )
    const prevDiscount = prevLoyaltyDiscountRef.current
    const delta = nextDiscount - prevDiscount
    prevLoyaltyDiscountRef.current = nextDiscount
    setLoyaltyPointsToRedeem(nextPoints)
    if (delta === 0) return

    let payableAfter = preLoyaltyTotal - nextDiscount
    if (autoRoundOff) {
      payableAfter = Math.round(payableAfter)
    }

    if (!amountPaidEdited || paymentSplits.length <= 1) return
    setPaymentSplits((prev) => {
      const sum = sumPaymentSplits(prev)
      if (sum <= payableAfter) return prev
      let remaining = payableAfter
      return prev.map((row) => {
        if (remaining <= 0) return { ...row, amount: 0 }
        const nextAmount = Math.min(row.amount || 0, remaining)
        remaining = Math.max(0, remaining - nextAmount)
        return { ...row, amount: nextAmount }
      })
    })
  }

  const applySavedTemplate = (templateId: string) => {
    const tpl = savedTemplates.find((t) => t.id === templateId)
    if (!tpl) return
    try {
      const data = JSON.parse(tpl.payload)
      if (data.payment_terms != null) setPaymentTerms(Number(data.payment_terms))
      if (data.notes != null) setNotes(String(data.notes))
      if (data.terms != null) setTerms(String(data.terms))
      if (data.invoice_discount != null) setInvoiceDiscount(Number(data.invoice_discount))
      if (data.additional_charge_items != null || data.additional_charges != null) {
        setChargeItems(hydrateAdditionalCharges(data.additional_charge_items, Number(data.additional_charges) || 0))
      }
      if (Array.isArray(data.items) && data.items.length > 0) {
        setItems(
          data.items.map((item: InvoiceItem) => ({
            product_id: item.product_id || '',
            description: item.description || '',
            hsn_code: item.hsn_code || '',
            quantity: item.quantity || 1,
            unit_price: item.unit_price || 0,
            discount: item.discount || 0,
            tax_rate: item.tax_rate ?? 0,
            unit: item.unit || 'PCS',
            cgst: item.cgst || 0,
            sgst: item.sgst || 0,
            igst: item.igst || 0,
            total: item.total || 0,
            sale_price_with_tax: item.sale_price_with_tax ?? false,
          }))
        )
      }
      notifySuccess(`Applied template "${tpl.name}"`)
    } catch {
      notifyError('Template payload is invalid JSON')
    }
  }

  const fetchInvoiceData = async (signal?: AbortSignal) => {
    setLoading(true)
    setLoadError('')
    try {
      const res = await apiFetch(isEstimate ? `/quotations/${editId}` : `/invoices/${editId}`, { signal })
      if (signal?.aborted) return
      if (!res.ok) {
        const message = res.status === 404 ? `${docName} not found` : `Could not load ${docName.toLowerCase()}`
        setLoadError(message)
        notifyError(message)
        return
      }
      const invoice = await res.json()
      if (signal?.aborted) return
      setInvoiceNumber(invoice.invoice_number || invoice.quotation_number || '')
      setPartyId(invoice.party_id || invoice.customer_id || '')
      setDate(invoice.date?.split('T')[0] || new Date().toISOString().split('T')[0])
      setPaymentTerms(invoice.payment_terms || 30)
      setDueDate((invoice.due_date || invoice.valid_until)?.split('T')[0] || '')
      setIsInterState(invoice.is_inter_state || false)
      setNotes(invoice.notes || '')
      setTerms(invoice.terms || '')
      const storedDiscount = invoice.invoice_discount ?? invoice.quotation_discount ?? 0
      setInvoiceDiscount(storedDiscount)
      setStoredInvoiceDiscount(storedDiscount)
      setAutoDiscountApplied(storedDiscount > 0)
      setAutoDiscountValue(storedDiscount > 0 ? String(storedDiscount) : '')
      setChargeItems(hydrateAdditionalCharges(invoice.additional_charge_items, invoice.additional_charges || 0))
      const loadedPaid = invoice.amount_paid || 0
      const loadedTotal = invoice.total_amount || 0
      const loadedSplits = splitsFromInvoice(invoice)
      setPaymentSplits(
        loadedSplits.length
          ? loadedSplits.map((s) => ({ mode: s.mode, amount: s.amount, bank_account_id: s.bank_account_id ?? null }))
          : [{ mode: invoice.payment_mode || 'cash', amount: loadedPaid, bank_account_id: invoice.bank_account_id ?? null }]
      )
      setAmountPaidEdited(loadedPaid + 0.01 < loadedTotal || loadedSplits.length > 1)
      setSignature(invoice.signature || '')
      // Older documents store no layout: keep the business default then.
      if (invoice.pdf_template) setPdfTemplate(invoice.pdf_template)
      setCustomFieldValues(parseCustomFieldsFromInvoice(invoice.custom_fields))
      // Estimates don't move stock; a saved invoice's lines are already out of batch stock.
      const saved: Record<string, number> = {}
      if (!isEstimate) {
        for (const item of invoice.items || []) {
          if (!item.product_id || !item.batch_no) continue
          const key = `${item.product_id}|${item.batch_no}`
          saved[key] = (saved[key] ?? 0) + (Number(item.quantity) || 0)
        }
      }
      setSavedBatchQty(saved)
      setItems(
        (invoice.items || []).map((item: any) => {
          // Each line carries its product (preloaded by the API), so the
          // catalog isn't needed to restore these flags.
          const prod: Partial<Product> | undefined = item.product?.id ? item.product : productById.get(item.product_id)
          return {
            product_id: item.product_id || '',
            description: item.description || '',
            hsn_code: item.hsn_code || '',
            quantity: item.quantity || 0,
            unit_price: item.unit_price || 0,
            discount: item.discount || 0,
            tax_rate: item.tax_rate || 0,
            unit: item.unit || 'PCS',
            cgst: item.cgst || 0,
            sgst: item.sgst || 0,
            igst: item.igst || 0,
            total: item.total || 0,
            sale_price_with_tax: prod?.sale_price_with_tax ?? false,
            batch_no: item.batch_no || '',
            exp_date: item.exp_date ? String(item.exp_date).slice(0, 10) : '',
            enable_batching: prod?.enable_batching ?? false,
          }
        })
      )
    } catch (err) {
      if (signal?.aborted) return
      console.error(err)
      const message = `Could not load ${docName.toLowerCase()}. Check your connection and try again.`
      setLoadError(message)
      notifyError(message)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }

  const printEstimate = async (estimateId: string) => {
    try {
      const res = await apiFetch(`/quotations/${estimateId}/pdf`)
      if (!res.ok) throw new Error('Failed to load estimate print')
      const html = await res.text()
      await printHtmlDocument(html, { title: 'Estimate' })
    } catch (printErr) {
      console.warn('Estimate print failed:', printErr)
      notifyError('Estimate saved, but print failed.')
    }
  }

  const printInvoice = async (invoiceId: string) => {
    try {
      const printSettings = await fetchPrintSettings()
      await printDocument({
        documentType: 'invoice',
        documentId: invoiceId,
        mode: printSettings.invoice_print_mode,
        printSize: printSettings.thermal_print_size,
      })
    } catch (printErr) {
      console.warn('Invoice print failed:', printErr)
      notifyError('Invoice saved, but print/PDF failed. Check Print Settings.')
    }
  }

  const saveEstimate = async (shouldPrint = false) => {
    if (!invoiceNumber.trim()) {
      setError('invoice_number', 'Estimate number is required')
      showErrorToast('Estimate number is required')
      return
    }
    if (!partyId) {
      setError('party_id', 'Please select a party')
      showErrorToast('Please select a party')
      return
    }
    if (filledItems.length === 0) {
      setError('items', 'Please add at least one item')
      showErrorToast('Please add at least one item')
      return
    }
    if (zeroQtyLineIndexes.length > 0) {
      const lineNos = zeroQtyLineIndexes.map((i) => i + 1).join(', ')
      showErrorToast(`${zeroQtyMessage} (line ${lineNos})`)
      setFocusTarget({ lineIndex: zeroQtyLineIndexes[0], field: 'quantity' })
      return
    }
    if (discountLimitError) {
      showErrorToast(discountLimitError)
      return
    }
    setSaving(true)
    try {
      const url = editId ? `/quotations/${editId}` : '/quotations'
      const method = editId ? 'PUT' : 'POST'
      const res = await apiFetch(url, {
        method,
        body: JSON.stringify({
          quotation_number: invoiceNumber.trim(),
          party_id: partyId,
          date: new Date(date).toISOString(),
          valid_until: dueDate ? new Date(dueDate).toISOString() : null,
          payment_terms: Number(paymentTerms) || 0,
          is_inter_state: isInterState,
          notes,
          terms,
          quotation_discount: isDiscountEnabled ? parseMoney(effectiveInvoiceDiscount) : 0,
          additional_charges: parseMoney(additionalCharges),
          additional_charge_items: sanitizeAdditionalChargeItems(chargeItems),
          signature,
          items: filledItems.map(item => ({
            product_id: item.product_id || undefined,
            description: item.description,
            hsn_code: item.hsn_code,
            quantity: Number(parseItemNumber(item.quantity, 1)),
            unit_price: parseMoney(item.unit_price),
            discount: isDiscountEnabled ? parseItemNumber(item.discount) : 0,
            tax_rate: parseItemNumber(item.tax_rate),
            unit: item.unit,
            batch_no: item.batch_no || '',
            exp_date: item.exp_date || null,
          })),
        })
      })
      if (res.ok) {
        const saved = await res.json().catch(() => null)
        const estimateId = (saved?.id || editId) as string | undefined
        notifySuccess(editId ? 'Estimate updated successfully' : 'Estimate saved successfully')
        if (shouldPrint && estimateId) {
          await printEstimate(estimateId)
        }
        router.push('/estimates')
      } else {
        const { message } = await handleApiError(res)
        if (/estimate|quotation/i.test(message || '')) {
          setError('invoice_number', message)
        }
      }
    } catch (err) {
      showErrorToast('An error occurred')
    } finally {
      setSaving(false)
    }
  }

  const checkStockShortages = async (): Promise<StockShortage[]> => {
    try {
      const res = await apiFetch('/invoices/check-stock', {
        method: 'POST',
        body: JSON.stringify({
          invoice_id: editId || undefined,
          items: items
            .filter((item) => item.product_id)
            .map((item) => ({
              product_id: item.product_id,
              quantity: Number(parseItemNumber(item.quantity, 1)),
              batch_no: item.batch_no || '',
            })),
        }),
      })
      if (!res.ok) return []
      const data = await res.json().catch(() => null)
      return Array.isArray(data?.warnings) ? data.warnings : []
    } catch {
      // The check is advisory — never block a save because it could not run.
      return []
    }
  }

  const saveInvoice = async (shouldPrint = false) => {
    if (isEstimateOnly) {
      await saveEstimate(shouldPrint)
      return
    }
    if (!invoiceNumber.trim()) {
      setError('invoice_number', `${docName} number is required`)
      showErrorToast(`${docName} number is required`)
      return
    }
    if (!partyId) {
      setError('party_id', 'Please select a party')
      showErrorToast('Please select a party')
      return
    }
    if (filledItems.length === 0) {
      setError('items', 'Please add at least one item')
      showErrorToast('Please add at least one item')
      return
    }
    if (zeroQtyLineIndexes.length > 0) {
      const lineNos = zeroQtyLineIndexes.map((i) => i + 1).join(', ')
      showErrorToast(`${zeroQtyMessage} (line ${lineNos})`)
      setFocusTarget({ lineIndex: zeroQtyLineIndexes[0], field: 'quantity' })
      return
    }
    if (discountLimitError) {
      showErrorToast(discountLimitError)
      return
    }
    setSaving(true)
    try {
      const shortages = await checkStockShortages()
      if (shortages.length > 0) {
        const proceed = await confirm({
          title: 'Stock will go negative',
          description: (
            <div className="space-y-2">
              <p>Saving will push stock below zero for:</p>
              <ul className="list-disc space-y-1 pl-5">
                {shortages.map((s) => (
                  <li key={`${s.product_id}-${s.batch_no || ''}`}>
                    <span className="font-medium text-foreground">{s.product_name || 'Item'}</span>
                    {s.batch_no ? ` (batch ${s.batch_no})` : ''}
                    {`: need ${formatQty(s.requested_qty)}, have ${formatQty(s.available_qty)} → ${formatQty(s.resulting_qty)}`}
                  </li>
                ))}
              </ul>
            </div>
          ),
          confirmLabel: 'Save anyway',
          cancelLabel: 'Go back',
          variant: 'destructive',
        })
        if (!proceed) return
      }
      const url = editId ? `/invoices/${editId}` : '/invoices'
      const method = editId ? 'PUT' : 'POST'
      const res = await apiFetch(url, {
        method,
        body: JSON.stringify({
          invoice_number: invoiceNumber.trim(),
          party_id: partyId,
          customer_id: partyId,
          date: new Date(date).toISOString(),
          due_date: dueDate ? new Date(dueDate).toISOString() : null,
          payment_terms: Number(paymentTerms) || 0,
          status: effectiveAmountPaid >= totalAmount ? 'paid' : 'sent',
          is_inter_state: isInterState,
          payment_mode: paymentMode,
          amount_paid: parseMoney(Math.min(Math.max(0, effectiveAmountPaid), totalAmount)),
          bank_account_id: paymentSplits.find((s) => s.bank_account_id)?.bank_account_id ?? null,
          payment_splits: paymentSplits
            .map((split, index) => ({
              mode: split.mode,
              amount: parseMoney(
                isUnpaid
                  ? 0
                  : paymentSplits.length === 1 && !amountPaidEdited && index === 0
                  ? Math.min(Math.max(0, totalAmount), totalAmount)
                  : split.amount
              ),
              bank_account_id: split.bank_account_id || null,
            }))
            .filter((split) => split.amount > 0),
          notes,
          terms,
          invoice_discount: isDiscountEnabled ? parseMoney(effectiveInvoiceDiscount) : 0,
          additional_charges: parseMoney(additionalCharges),
          additional_charge_items: sanitizeAdditionalChargeItems(chargeItems),
          ...(!editId && partyLoyaltySettings ? loyaltyRedeemPayload(partyLoyaltySettings, loyaltyPointsToRedeem) : {}),
          items: filledItems.map(item => ({
            product_id: item.product_id || undefined,
            description: item.description,
            hsn_code: item.hsn_code,
            quantity: Number(parseItemNumber(item.quantity, 1)),
            unit_price: parseMoney(item.unit_price),
            discount: isDiscountEnabled ? parseItemNumber(item.discount) : 0,
            tax_rate: parseItemNumber(item.tax_rate),
            unit: item.unit,
            batch_no: item.batch_no || '',
            exp_date: item.exp_date || null,
          })),
          custom_fields: customFieldValues,
          pdf_template: pdfTemplate,
        })
      })
      if (res.ok) {
        const saved = await res.json().catch(() => null)
        const invoiceId = (saved?.id || editId) as string | undefined
        notifySuccess(editId ? 'Invoice updated successfully' : 'Invoice saved successfully')
        if (shouldPrint && invoiceId) {
          await printInvoice(invoiceId)
        }
        router.push('/invoices')
      } else {
        const { message } = await handleApiError(res)
        if (/invoice number/i.test(message || '')) {
          setError('invoice_number', message)
        }
      }
    } catch (err) {
      showErrorToast('An error occurred')
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await saveInvoice(false)
  }

  useFormKeyboardShortcuts({
    onSave: () => saveInvoice(false),
    onCancel: () => router.push(listPath),
  })

  const fetchDrafts = async () => {
    try {
      setLoadingDraft(true)
      const res = await apiFetch(`/drafts?entity_type=${isEstimate ? 'estimate' : 'invoice'}`)
      if (res.ok) {
        const d = await res.json()
        setDrafts(Array.isArray(d) ? d : Array.isArray(d.data) ? d.data : [])
      }
    } catch (err) { console.error(err) }
    finally { setLoadingDraft(false) }
  }

  const handleSaveDraft = async () => {
    try {
      const title = `${docName} - ${parties.find(p => p.id === partyId)?.name || 'Untitled'}`
      const formData = {
        invoiceNumber, partyId, date, paymentTerms, dueDate, isInterState,
        notes, terms, invoiceDiscount, autoDiscountApplied, autoDiscountValue, appliedInvoicePromoId, additionalCharges, additionalChargeItems: chargeItems, autoRoundOff,
        amountPaid: effectiveAmountPaid, amountPaidEdited, paymentMode, paymentSplits, signature, items
      }
      const res = await apiFetch('/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity_type: isEstimate ? 'estimate' : 'invoice',
          title: title,
          data: JSON.stringify(formData)
        })
      })
      if (res.ok) {
        notifySuccess('Draft saved successfully')
      }
    } catch (err) { console.error(err) }
  }

  const handleLoadDraft = async (draftId: string) => {
    try {
      const res = await apiFetch(`/drafts/${draftId}`)
      if (res.ok) {
        const d = await res.json()
        const draftData = JSON.parse(d.data)
        setInvoiceNumber(draftData.invoiceNumber || '')
        setPartyId(draftData.partyId || '')
        setDate(draftData.date || new Date().toISOString().split('T')[0])
        setPaymentTerms(draftData.paymentTerms || 30)
        setDueDate(draftData.dueDate || '')
        setIsInterState(draftData.isInterState || false)
        setNotes(draftData.notes || '')
        setTerms(draftData.terms || '')
        setInvoiceDiscount(draftData.invoiceDiscount || 0)
        setAutoDiscountApplied(draftData.autoDiscountApplied === true)
        setAutoDiscountValue(draftData.autoDiscountValue || '')
        setAppliedInvoicePromoId(typeof draftData.appliedInvoicePromoId === 'string' ? draftData.appliedInvoicePromoId : '')
        setChargeItems(hydrateAdditionalCharges(draftData.additionalChargeItems, draftData.additionalCharges || 0))
        setAutoRoundOff(draftData.autoRoundOff !== undefined ? draftData.autoRoundOff : true)
        const draftSplits = Array.isArray(draftData.paymentSplits) && draftData.paymentSplits.length
          ? draftData.paymentSplits.map((s: { mode?: string; amount?: number; bank_account_id?: string | null }) => ({
              mode: s.mode || 'cash',
              amount: s.amount ?? 0,
              bank_account_id: s.bank_account_id ?? null,
            }))
          : [{ mode: draftData.paymentMode || 'cash', amount: draftData.amountPaid || 0, bank_account_id: null }]
        setPaymentSplits(draftSplits)
        setAmountPaidEdited(
          typeof draftData.amountPaidEdited === 'boolean'
            ? draftData.amountPaidEdited
            : draftSplits.length > 1 || (draftData.amountPaid || 0) > 0
        )
        setSignature(draftData.signature || businessSignature || '')
        setItems(draftData.items || [])
        setShowDraftsModal(false)
      }
    } catch (err) { console.error(err) }
  }

  const handleDeleteDraft = async (draftId: string) => {
    if (!(await confirm({
      title: 'Delete draft?',
      description: 'Are you sure you want to delete this draft? This action cannot be undone.',
    }))) return
    try {
      await apiFetch(`/drafts/${draftId}`, { method: 'DELETE' })
      fetchDrafts()
    } catch (err) { console.error(err) }
  }

  if (loading) {
    return (
      <DashboardLayout>
        <FormPageSkeleton />
      </DashboardLayout>
    )
  }

  // Never fall through to an empty form that looks like a fresh document:
  // saving it would overwrite the original.
  if (editId && loadError) {
    return (
      <DashboardLayout>
        <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-24 text-center">
          <p className="text-sm text-gray-600">{loadError}</p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => router.push(listPath)}>Back to {docName === 'Invoice' ? 'invoices' : 'estimates'}</Button>
            <Button onClick={() => void fetchInvoiceData()}>Retry</Button>
          </div>
        </div>
      </DashboardLayout>
    )
  }

  return (
    <DashboardLayout>
      <div className="w-full min-w-0 space-y-4 pb-2">
        <PageHeader
          title={isEstimate ? (editId ? 'Edit Estimate' : 'Create Estimate') : (editId ? 'Edit Sales Invoice' : 'Create Sales Invoice')}
          actions={
            <Button variant="outline" onClick={() => router.push(listPath)}>
              Cancel
            </Button>
          }
        />

        <form onSubmit={handleSubmit} className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{docName} Details</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {isEstimate && !editId && (
                <div className="space-y-2 md:col-span-2 xl:col-span-4">
                  <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer select-none">
                    <Switch
                      checked={markAsSale}
                      onCheckedChange={(checked) => setMarkAsSale(checked === true)}
                    />
                    Mark as Sale
                    <span className="text-xs font-normal text-gray-500">
                      {markAsSale
                        ? '— saved directly to Sales Invoices with payment details'
                        : '— saved to Estimates; can be converted to a sale later'}
                    </span>
                  </label>
                </div>
              )}
              <div className="space-y-2">
                <Label>{docName} Number</Label>
                <Input
                  value={invoiceNumber}
                  onChange={(e) => {
                    clearFieldError('invoice_number')
                    setInvoiceNumber(e.target.value)
                  }}
                  className={cn(fieldErrors.invoice_number && 'border-red-500')}
                  required
                />
                <FieldError message={fieldErrors.invoice_number} />
              </div>
              <div className="space-y-2 md:col-span-2 xl:col-span-1">
                <Label>Party *</Label>
                <div className="flex min-w-0 items-center gap-2">
                  <SearchableSelect
                    value={partyId}
                    onValueChange={(value) => {
                      clearFieldError('party_id')
                      setPartyId(value)
                    }}
                    options={parties.map((p) => ({ value: p.id, label: p.name }))}
                    placeholder="Select Party"
                    searchPlaceholder="Search parties..."
                    emptyMessage="No parties found"
                    clearable
                    className={cn('h-10 flex-1', fieldErrors.party_id && 'border-red-500')}
                  />
                  <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={() => setShowAddParty(true)}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                <FieldError message={fieldErrors.party_id} />
              </div>
              <div className="space-y-2">
                <Label>{docName} Date</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label>Payment Term (Days)</Label>
                <Input type="number" value={paymentTerms} onChange={(e) => setPaymentTerms(Number(e.target.value))} min="0" />
              </div>
              <div className="space-y-2">
                <Label>{isEstimateOnly ? 'Valid Until' : 'Due Date'}</Label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
              {savedTemplates.length > 0 && (
                <div className="space-y-2 md:col-span-2">
                  <Label>Apply template</Label>
                  <div className="flex gap-2">
                    <Select value={selectedTemplateId} onValueChange={setSelectedTemplateId}>
                      <SelectTrigger className="flex-1">
                        <SelectValue placeholder="Choose a saved template" />
                      </SelectTrigger>
                      <SelectContent>
                        {savedTemplates.map((t) => (
                          <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!selectedTemplateId}
                      onClick={() => applySavedTemplate(selectedTemplateId)}
                    >
                      Apply
                    </Button>
                  </div>
                </div>
              )}
              {!isEstimateOnly && (
              <div className="space-y-2">
                <Label>PDF layout</Label>
                <Select value={pdfTemplate} onValueChange={setPdfTemplate}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="classic">Classic</SelectItem>
                    <SelectItem value="modern">Modern</SelectItem>
                    <SelectItem value="minimal">Minimal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              )}
            </CardContent>
          </Card>

          {customFieldDefs.length > 0 && !isEstimateOnly && (
            <Card>
              <CardContent className="pt-6">
                <InvoiceCustomFieldsForm
                  definitions={customFieldDefs}
                  values={customFieldValues}
                  onChange={(key, val) => setCustomFieldValues((p) => ({ ...p, [key]: val }))}
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Items</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={openProductModal}>
                    <Package className="mr-2 h-4 w-4" /> Add Item to Bill
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={addItem}>
                    <Plus className="mr-2 h-4 w-4" /> New Row
                  </Button>
                  <BarcodeScannerInput
                    showToggle
                    enabled={barcodeScannerEnabled}
                    onEnabledChange={setBarcodeScannerEnabled}
                    onScan={handleItemCodeScan}
                    placeholder={
                      scaleSettings.barcode_scan_enabled
                        ? 'Scan scale or product barcode…'
                        : 'Scan product barcode…'
                    }
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <WeighingScalePanel
                enabled={scaleSettings.enabled}
                connectionStatus={scaleConnectionStatus}
                currentWeightKg={currentWeightKg}
                isStable={scaleStable}
                lastError={scaleError}
                onConnect={connectScale}
                onDisconnect={disconnectScale}
                onApplyWeight={() => {
                  if (activeWeightLineIndex === null) {
                    notifyError('Select a KG/GM line item first')
                    return
                  }
                  applyScaleWeightToInvoiceLine(activeWeightLineIndex, items[activeWeightLineIndex].unit)
                }}
                applyDisabled={
                  activeWeightLineIndex === null ||
                  !isWeightBasedUnit(items[activeWeightLineIndex]?.unit)
                }
              />
              <FieldError message={fieldErrors.items} />
              {selectedLineIndices.size > 0 && (
                <div className="flex items-center gap-2 rounded-md border bg-gray-50 px-3 py-2">
                  <span className="text-sm text-gray-600">{selectedLineIndices.size} line item(s) selected</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ml-auto text-red-600 hover:bg-red-50"
                    onClick={removeSelectedLineItems}
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" /> Remove Selected
                  </Button>
                </div>
              )}
              <div className="hidden md:block table-scroll">
                <table className="w-full text-sm min-w-[44rem]">
                  <thead>
                    <tr className="border-b text-left text-gray-500">
                      <th className="w-8 min-w-8 whitespace-nowrap pb-2 pr-0"></th>
                      <th className="w-10 min-w-10 whitespace-nowrap pb-2 pr-2">
                        <Checkbox
                          checked={items.length > 0 && selectedLineIndices.size === items.length}
                          onCheckedChange={toggleSelectAllLineItems}
                          aria-label="Select all line items"
                        />
                      </th>
                      <th className="min-w-[12rem] whitespace-nowrap pb-2 pr-2 font-medium">Item</th>
                      <th className="min-w-[6rem] whitespace-nowrap pb-2 px-1 font-medium text-right">Quantity</th>
                      <th className="min-w-[7rem] whitespace-nowrap pb-2 px-1 font-medium text-right">Unit Price</th>
                      {isDiscountEnabled && (
                        <th className="min-w-[6.5rem] whitespace-nowrap pb-2 px-1 font-medium text-right">Discount %</th>
                      )}
                      <th className="min-w-[5rem] whitespace-nowrap pb-2 px-1 font-medium text-right">Tax %</th>
                      <th className="min-w-[7rem] whitespace-nowrap pb-2 px-1 font-medium text-right">Amount</th>
                      <th className="w-12 min-w-12 pb-2 pl-1 font-medium"></th>
                    </tr>
                  </thead>
                  {items.length === 0 ? (
                    <ItemsEmptyState
                      onAddProduct={openProductModal}
                      onScanBarcode={() => setBarcodeScannerEnabled(true)}
                      onPasteFromExcel={handlePasteFromExcel}
                    />
                  ) : (
                  <tbody>
                    {items.map((item, index) => {
                      const needsBatch = lineShowsBatch(item)
                      const isExpanded = expandedRows.has(index)
                      const toggleExpand = () => {
                        setExpandedRows((prev) => {
                          const next = new Set(prev)
                          if (next.has(index)) next.delete(index)
                          else next.add(index)
                          return next
                        })
                      }
                      const detailColSpan = isDiscountEnabled ? 9 : 8
                      return (
                        <Fragment key={index}>
                        <tr className="border-b">
                          <td className="py-2 pr-0">
                            <button
                              type="button"
                              onClick={toggleExpand}
                              className="flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:text-gray-600"
                              aria-label={isExpanded ? 'Collapse details' : 'Expand details'}
                            >
                              <ChevronRight className={cn('h-4 w-4 transition-transform', isExpanded && 'rotate-90')} />
                            </button>
                          </td>
                          <td className="py-2 pr-2">
                            <Checkbox
                              checked={selectedLineIndices.has(index)}
                              onCheckedChange={() => toggleLineItemSelection(index)}
                              aria-label={`Select line item ${index + 1}`}
                            />
                          </td>
                          <td className="py-2 pr-2">
                            <ProductCombobox
                              ref={setLineInputRef(index, 'description')}
                              products={products}
                              value={item.product_id}
                              displayLabel={item.description}
                              priceField="sale_price"
                              onChange={(productId) => handleItemNameChange(index, productId)}
                              onCreateNew={(query) => handleCreateItemForLine(index, query)}
                              className="w-full min-w-0"
                            />
                            {needsBatch && (
                              <BatchPicker
                                batches={batchesNetOfInvoice(item.product_id, index)}
                                value={item.batch_no}
                                loading={productBatches[item.product_id] === undefined}
                                onOpen={() => void loadProductBatches(item.product_id, true)}
                                onChange={(batchNo, batch) => setLineBatch(index, batchNo, batch)}
                                className="mt-1 w-full max-w-[16rem]"
                              />
                            )}
                          </td>
                          <td className="px-1 py-2">
                            <div className="flex items-center justify-end gap-1">
                              <Input
                                ref={setLineInputRef(index, 'quantity')}
                                type="number"
                                min="0"
                                step="0.001"
                                value={item.quantity}
                                onChange={(e) => updateItem(index, 'quantity', e.target.value)}
                                onFocus={() => setActiveWeightLineIndex(index)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault()
                                    setFocusTarget({ lineIndex: index, field: 'unit_price' })
                                  }
                                }}
                                className={cn('h-8 w-full min-w-0 text-right', zeroQtyLineIndexes.includes(index) && 'border-red-500 focus-visible:ring-red-500')}
                                aria-invalid={zeroQtyLineIndexes.includes(index)}
                                required
                              />
                              {isWeightBasedUnit(item.unit) && scaleSettings.enabled && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-8 w-8 shrink-0 p-0"
                                  title="Apply scale weight"
                                  onClick={() => applyScaleWeightToInvoiceLine(index, item.unit)}
                                >
                                  <Scale className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                            {zeroQtyLineIndexes.includes(index) && (
                              <p className="mt-1 text-right text-xs text-red-600">{zeroQtyMessage}</p>
                            )}
                          </td>
                          <td className="px-1 py-2">
                            <Input
                              ref={setLineInputRef(index, 'unit_price')}
                              type="number"
                              min="0"
                              step="0.01"
                              inputMode="decimal"
                              value={item.unit_price}
                              readOnly={priceLocked(item)}
                              onChange={(e) => updateItem(index, 'unit_price', limitDecimalInput(e.target.value, 2))}
                              onBlur={() => updateItem(index, 'unit_price', parseMoney(item.unit_price))}
                              className="h-8 w-full min-w-0 text-right"
                              required
                            />
                          </td>
                          {isDiscountEnabled && (
                            <td className="px-1 py-2">
                              <Input
                                type="number"
                                min="0"
                                max="100"
                                value={item.discount}
                                onChange={(e) => updateItem(index, 'discount', e.target.value)}
                                className="h-8 w-full min-w-0 text-right"
                              />
                              {(() => {
                                if (!canGiveDiscount) return null
                                const applied = item.promotion_id ? livePromotions.find((p) => p.id === item.promotion_id) : undefined
                                if (applied) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => setLinesPromotion(null, (_it, i) => i === index)}
                                      className="mt-0.5 flex w-full items-center justify-end gap-0.5 text-[10px] font-medium text-emerald-700 hover:text-red-600"
                                      title={`Offer applied: ${applied.name}. Click to remove.`}
                                    >
                                      <Tag className="h-3 w-3 shrink-0" />
                                      <span className="truncate">{applied.name}</span>
                                      <X className="h-3 w-3 shrink-0" />
                                    </button>
                                  )
                                }
                                const best = bestLinePromotion(livePromotions, lineProduct(item), parseMoney(item.unit_price), parseItemNumber(item.quantity))
                                if (!best) return null
                                return (
                                  <button
                                    type="button"
                                    onClick={() => setLinesPromotion(best.promotion, (_it, i) => i === index)}
                                    className="mt-0.5 flex w-full items-center justify-end gap-0.5 text-[10px] font-medium text-emerald-700 hover:underline"
                                    title={`${best.promotion.name}: apply −${formatCurrency(best.result.amount)}`}
                                  >
                                    <Tag className="h-3 w-3 shrink-0" />
                                    <span className="truncate">Offer −{formatCurrency(best.result.amount)}</span>
                                  </button>
                                )
                              })()}
                            </td>
                          )}
                          <td className="px-1 py-2">
                            <Input
                              type="number"
                              value={item.tax_rate}
                              onChange={(e) => updateItem(index, 'tax_rate', e.target.value)}
                              className="h-8 w-full min-w-0 text-right"
                              required
                            />
                          </td>
                          <td className="whitespace-nowrap px-1 py-2 text-right font-medium tabular-nums">
                            {formatCurrency(item.total)}
                          </td>
                          <td className="py-2 pl-1">
                            <div className="flex items-center gap-1">
                              <button type="button" onClick={() => duplicateItem(index)} className="text-gray-500 hover:text-gray-700" title="Duplicate line item">
                                <Copy className="h-4 w-4" />
                              </button>
                              <button type="button" onClick={() => removeItem(index)} className="text-red-500 hover:text-red-700">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="border-b bg-gray-50/50">
                            <td colSpan={detailColSpan} className="px-4 pb-3 pt-1">
                              <div className="flex flex-wrap items-end gap-4">
                                <div className="space-y-1">
                                  <Label className="text-xs text-gray-500">HSN Code</Label>
                                  <Input
                                    value={item.hsn_code}
                                    onChange={(e) => updateItem(index, 'hsn_code', e.target.value)}
                                    className="h-8 w-32"
                                  />
                                </div>
                                {needsBatch && (
                                  <div className="space-y-1">
                                    <Label className="text-xs text-gray-500">Expiry Date</Label>
                                    <Input
                                      type="date"
                                      value={item.exp_date}
                                      onChange={(e) => updateItem(index, 'exp_date', e.target.value)}
                                      className="h-8 w-40"
                                    />
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                        </Fragment>
                      )
                    })}
                  </tbody>
                  )}
                </table>
              </div>
              {/* Mobile card layout */}
              {items.length > 0 && (
                <div className="block md:hidden space-y-3">
                  {items.map((item, index) => {
                    const needsBatch = lineShowsBatch(item)
                    return (
                      <div key={index} className="rounded-lg border p-3 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <Checkbox
                              checked={selectedLineIndices.has(index)}
                              onCheckedChange={() => toggleLineItemSelection(index)}
                              aria-label={`Select line item ${index + 1}`}
                            />
                            <ProductCombobox
                              ref={setLineInputRef(index, 'description')}
                              products={products}
                              value={item.product_id}
                              displayLabel={item.description}
                              priceField="sale_price"
                              onChange={(productId) => handleItemNameChange(index, productId)}
                              onCreateNew={(query) => handleCreateItemForLine(index, query)}
                              className="w-full min-w-0"
                            />
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button type="button" onClick={() => duplicateItem(index)} className="text-gray-500 hover:text-gray-700" title="Duplicate line item">
                              <Copy className="h-4 w-4" />
                            </button>
                            <button type="button" onClick={() => removeItem(index)} className="text-red-500 hover:text-red-700">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-xs text-gray-500">Quantity</Label>
                            <div className="flex items-center gap-1">
                              <Input
                                ref={setLineInputRef(index, 'quantity')}
                                type="number"
                                min="0"
                                step="0.001"
                                value={item.quantity}
                                onChange={(e) => updateItem(index, 'quantity', e.target.value)}
                                onFocus={() => setActiveWeightLineIndex(index)}
                                className={cn('h-8 w-full text-right', zeroQtyLineIndexes.includes(index) && 'border-red-500 focus-visible:ring-red-500')}
                                aria-invalid={zeroQtyLineIndexes.includes(index)}
                              />
                              {isWeightBasedUnit(item.unit) && scaleSettings.enabled && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-8 w-8 shrink-0 p-0"
                                  title="Apply scale weight"
                                  onClick={() => applyScaleWeightToInvoiceLine(index, item.unit)}
                                >
                                  <Scale className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                            {zeroQtyLineIndexes.includes(index) && (
                              <p className="text-xs text-red-600">{zeroQtyMessage}</p>
                            )}
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-gray-500">Unit Price</Label>
                            <Input
                              ref={setLineInputRef(index, 'unit_price')}
                              type="number"
                              min="0"
                              step="0.01"
                              inputMode="decimal"
                              value={item.unit_price}
                              readOnly={priceLocked(item)}
                              onChange={(e) => updateItem(index, 'unit_price', limitDecimalInput(e.target.value, 2))}
                              onBlur={() => updateItem(index, 'unit_price', parseMoney(item.unit_price))}
                              className="h-8 w-full text-right"
                            />
                          </div>
                          {isDiscountEnabled && (
                            <div className="space-y-1">
                              <Label className="text-xs text-gray-500">Discount %</Label>
                              <Input
                                type="number"
                                min="0"
                                max="100"
                                value={item.discount}
                                onChange={(e) => updateItem(index, 'discount', e.target.value)}
                                className="h-8 w-full text-right"
                              />
                              {(() => {
                                if (!canGiveDiscount) return null
                                const applied = item.promotion_id ? livePromotions.find((p) => p.id === item.promotion_id) : undefined
                                if (applied) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => setLinesPromotion(null, (_it, i) => i === index)}
                                      className="flex w-full items-center gap-0.5 text-[11px] font-medium text-emerald-700 hover:text-red-600"
                                      title={`Offer applied: ${applied.name}. Click to remove.`}
                                    >
                                      <Tag className="h-3 w-3 shrink-0" />
                                      <span className="truncate">{applied.name}</span>
                                      <X className="h-3 w-3 shrink-0" />
                                    </button>
                                  )
                                }
                                const best = bestLinePromotion(livePromotions, lineProduct(item), parseMoney(item.unit_price), parseItemNumber(item.quantity))
                                if (!best) return null
                                return (
                                  <button
                                    type="button"
                                    onClick={() => setLinesPromotion(best.promotion, (_it, i) => i === index)}
                                    className="flex w-full items-center gap-0.5 text-[11px] font-medium text-emerald-700 hover:underline"
                                    title={`${best.promotion.name}: apply −${formatCurrency(best.result.amount)}`}
                                  >
                                    <Tag className="h-3 w-3 shrink-0" />
                                    <span className="truncate">Offer −{formatCurrency(best.result.amount)}</span>
                                  </button>
                                )
                              })()}
                            </div>
                          )}
                          <div className="space-y-1">
                            <Label className="text-xs text-gray-500">Tax %</Label>
                            <Input
                              type="number"
                              value={item.tax_rate}
                              onChange={(e) => updateItem(index, 'tax_rate', e.target.value)}
                              className="h-8 w-full text-right"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between border-t pt-2">
                          <span className="text-xs text-gray-500">Amount</span>
                          <span className="font-medium tabular-nums">{formatCurrency(item.total)}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 border-t pt-2">
                          <div className="space-y-1">
                            <Label className="text-xs text-gray-500">HSN Code</Label>
                            <Input
                              value={item.hsn_code}
                              onChange={(e) => updateItem(index, 'hsn_code', e.target.value)}
                              className="h-8 w-full"
                            />
                          </div>
                          {needsBatch && (
                            <>
                              <div className="space-y-1">
                                <Label className="text-xs text-gray-500">Batch</Label>
                                <BatchPicker
                                  batches={batchesNetOfInvoice(item.product_id, index)}
                                  value={item.batch_no}
                                  loading={productBatches[item.product_id] === undefined}
                                  onOpen={() => void loadProductBatches(item.product_id, true)}
                                  onChange={(batchNo, batch) => setLineBatch(index, batchNo, batch)}
                                  className="h-8 w-full"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs text-gray-500">Expiry Date</Label>
                                <Input
                                  type="date"
                                  value={item.exp_date}
                                  onChange={(e) => updateItem(index, 'exp_date', e.target.value)}
                                  className="h-8 w-full"
                                />
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2 space-y-4">
              <CardHeader>
                <CardTitle>Signature</CardTitle>
              </CardHeader>
              <CardContent>
                {signature ? (
                  <img src={signature} alt="Signature" className="max-h-[150px] max-w-full rounded border bg-white object-contain" />
                ) : (
                  <canvas
                    ref={canvasRef}
                    width={400}
                    height={150}
                    className="max-w-full cursor-crosshair touch-none rounded border"
                    onMouseDown={startDrawing}
                    onMouseMove={draw}
                    onMouseUp={stopDrawing}
                    onMouseLeave={stopDrawing}
                    onTouchStart={startDrawing}
                    onTouchMove={draw}
                    onTouchEnd={stopDrawing}
                  />
                )}
                <div className="mt-2 flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={clearSignature}>Clear</Button>
                  {businessSignature && signature !== businessSignature && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setSignature(businessSignature)}>Use Business Signature</Button>
                  )}
                </div>
              </CardContent>

              <CardHeader>
                <CardTitle>Notes & Terms</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Notes</Label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="min-h-[60px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="Additional notes..."
                  />
                </div>
                <div className="space-y-2">
                  <Label>Terms & Conditions</Label>
                  <textarea
                    value={terms}
                    onChange={(e) => setTerms(e.target.value)}
                    className="min-h-[60px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="Terms and conditions..."
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle>{isDiscountEnabled ? 'Charges & Discount' : 'Charges'}</CardTitle>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1"
                  onClick={() => setChargeItems([...chargeItems, { label: '', amount: 0 }])}
                >
                  <Plus className="h-4 w-4" />
                  Add Charge
                </Button>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4">
                {chargeItems.length > 0 && (
                  <div className="space-y-2">
                    <Label>Additional Charges</Label>
                    <AdditionalChargeItemsInput items={chargeItems} onChange={setChargeItems} hideAddButton />
                  </div>
                )}
                {isDiscountEnabled && promotionOffers.length > 0 && (
                  <PromotionOffers
                    offers={promotionOffers}
                    onApply={applyPromotion}
                    onRemove={removePromotion}
                    disabled={!canGiveDiscount}
                    disabledReason="You don't have permission to give discounts"
                  />
                )}
                {isDiscountEnabled && (
                <div className="space-y-2">
                  <Label>{docName} Discount</Label>
                  {appliedInvoicePromo ? (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1 truncate text-sm font-medium text-emerald-800">
                          <Tag className="h-3.5 w-3.5 shrink-0" />
                          {appliedInvoicePromo.name}
                        </p>
                        <p className="text-xs text-emerald-700">−{formatCurrency(invoicePromoDiscount)}</p>
                      </div>
                      <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setAppliedInvoicePromoId('')}>
                        Remove
                      </Button>
                    </div>
                  ) : discountModeAuto ? (
                    <div className="space-y-1.5">
                      {autoDiscountEligible(saleDiscount, saleDiscountBase) ? (
                        autoDiscountApplied ? (
                          <div className="flex items-center gap-2">
                            <Input
                              type="text"
                              inputMode="decimal"
                              value={autoDiscountValue}
                              onChange={(e) => changeAutoDiscountValue(e.target.value)}
                              onBlur={() => setAutoDiscountValue(clampAutoDiscountValue(autoDiscountValue))}
                              aria-label="Applied discount amount"
                              aria-invalid={!!discountLimitError}
                              className={`h-9 ${discountLimitError ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="shrink-0"
                              onClick={() => setAutoDiscountApplied(false)}
                            >
                              Remove
                            </Button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={applyAutoDiscount}
                            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-green-500 bg-green-50 px-3 py-2 text-sm font-medium text-green-700 transition-colors hover:border-green-600 hover:bg-green-100"
                          >
                            <Tag className="h-3.5 w-3.5" />
                            Apply {formatCurrency(autoDiscountCap)} discount
                          </button>
                        )
                      ) : (
                        <p className="text-xs text-muted-foreground">No discount available</p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {describeAutoDiscount(saleDiscount)}
                        {autoDiscountApplied ? ` · max ${formatCurrency(autoDiscountCap)}` : ''}
                      </p>
                    </div>
                  ) : (
                    <>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={invoiceDiscount}
                        aria-invalid={!!discountLimitError}
                        className={discountLimitError ? 'border-red-500 focus-visible:ring-red-500' : ''}
                        onChange={(e) => setInvoiceDiscount(Math.max(0, Number(e.target.value) || 0))}
                      />
                      {maxInvoiceDiscount > 0 && !discountLimitError && (
                        <p className="text-xs text-muted-foreground">
                          Max discount {formatCurrency(maxInvoiceDiscount)}
                        </p>
                      )}
                    </>
                  )}
                  {discountLimitError && (
                    <p className="text-xs font-medium text-red-600" role="alert">
                      {discountLimitError}
                    </p>
                  )}
                </div>
                )}
                <div className="flex items-center justify-between">
                  <Label htmlFor="auto-round-off">Auto Round Off</Label>
                  <Switch
                    id="auto-round-off"
                    checked={autoRoundOff}
                    onCheckedChange={setAutoRoundOff}
                  />
                </div>
              </CardContent>
              <CardContent className="space-y-3 p-6">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Subtotal</span>
                  <span className="font-medium">{formatCurrency(subTotal)}</span>
                </div>
                {discountTotal > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Item Discount</span>
                    <span className="font-medium text-red-600">-{formatCurrency(discountTotal)}</span>
                  </div>
                )}
                {effectiveInvoiceDiscount > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">{docName} Discount</span>
                    <span className="font-medium text-red-600">-{formatCurrency(effectiveInvoiceDiscount)}</span>
                  </div>
                )}
                {chargeItems.filter((c) => Number(c.amount) > 0).map((charge, index) => (
                  <div key={index} className="flex justify-between text-sm">
                    <span className="text-gray-600">{charge.label.trim() || 'Additional Charge'}</span>
                    <span className="font-medium">{formatCurrency(charge.amount)}</span>
                  </div>
                ))}
                {!editId && !isEstimateOnly && loyaltySettings?.is_enabled && selectedParty && partyLoyaltyExcluded && (
                  <div className="flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs text-gray-500">
                    <Gift className="h-3.5 w-3.5" />
                    Excluded from the loyalty program — no earning or redemption on this bill.
                  </div>
                )}
                {!editId && !isEstimateOnly && loyaltySettings?.is_enabled && selectedParty && !partyLoyaltyExcluded && (
                  <div className="rounded-lg border border-amber-100 bg-amber-50/50 p-3 space-y-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-amber-900">
                      <Gift className="h-4 w-4" />
                      Loyalty — {formatLoyaltyValue(loyaltySettings, loyaltyBalance)}{' '}
                      {loyaltyIsCash ? 'cashback' : ''} available
                    </div>
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={0}
                        step={loyaltyIsCash ? 0.01 : 1}
                        max={loyaltyBalance}
                        placeholder={loyaltyIsCash ? 'Cashback to redeem (₹)' : 'Points to redeem'}
                        value={loyaltyPointsToRedeem || ''}
                        onChange={(e) =>
                          applyLoyaltyRedemptionChange(parseLoyaltyRedeemInput(loyaltySettings, e.target.value))
                        }
                        className="h-8 bg-white"
                      />
                    </div>
                    {loyaltyDiscount > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">Loyalty discount</span>
                        <span className="font-medium text-green-600">-{formatCurrency(loyaltyDiscount)}</span>
                      </div>
                    )}
                    {pointsToEarn > 0 && (
                      <p className="text-xs text-amber-800">
                        Earn ~{formatLoyaltyValue(loyaltySettings, pointsToEarn)}
                        {loyaltyIsCash ? ' cashback' : ''} on this bill
                      </p>
                    )}
                  </div>
                )}
                {isInterState ? (
                  igstTotal > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">IGST</span>
                      <span className="font-medium">{formatCurrency(igstTotal)}</span>
                    </div>
                  )
                ) : (
                  <>
                    {cgstTotal > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">CGST</span>
                        <span className="font-medium">{formatCurrency(cgstTotal)}</span>
                      </div>
                    )}
                    {sgstTotal > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">SGST</span>
                        <span className="font-medium">{formatCurrency(sgstTotal)}</span>
                      </div>
                    )}
                  </>
                )}
                {autoRoundOff && roundOff !== 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Round Off</span>
                    <span className="font-medium">{formatCurrency(roundOff)}</span>
                  </div>
                )}
                <div className="border-t pt-3">
                  <div className="flex justify-between text-lg font-bold">
                    <span>Total Amount</span>
                    <span>{formatCurrency(totalAmount)}</span>
                  </div>
                </div>
              </CardContent>
              {!isEstimateOnly && (
                <>
                  <CardHeader className="flex-row items-center justify-between space-y-0 border-t">
                    <CardTitle>Payment Details</CardTitle>
                    {!isUnpaid && RECEIPT_PAYMENT_METHODS.length > paymentSplits.length && (
                      <Button type="button" variant="outline" size="sm" onClick={addPaymentSplit} className="gap-1">
                        <Plus className="h-4 w-4" />
                        Split Payment
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {paymentSplits.map((split, index) => {
                      const usedModes = paymentSplits.map((row) => row.mode).filter((_, i) => i !== index)
                      const initialInvestment = isInitialInvestmentMethod(split.mode)
                      return (
                        <div key={`${split.mode}-${index}`} className="space-y-3">
                          <div className="space-y-2">
                            <Label>{index === 0 ? 'Payment Method' : `Method ${index + 1}`}</Label>
                            <select
                              value={split.mode}
                              onChange={(e) => updateSplit(index, { mode: e.target.value })}
                              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                            >
                              {PAYMENT_METHODS.filter((method) => method.value === split.mode || (!usedModes.includes(method.value) && (method.value !== UNPAID_METHOD || paymentSplits.length === 1))).map((method) => (
                                <option key={method.value} value={method.value}>
                                  {method.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-2">
                            <Label>Received Into</Label>
                            {initialInvestment || isUnpaidMethod(split.mode) ? (
                              <div className="flex h-10 items-center rounded-md border border-input bg-gray-50 px-3 text-sm text-muted-foreground">
                                {initialInvestment ? <>Owner&apos;s Equity</> : 'Not applicable — nothing received'}
                              </div>
                            ) : bankAccountsLoading ? (
                              <Skeleton className="h-10" />
                            ) : (
                              <select
                                value={split.bank_account_id || ''}
                                onChange={(e) => updateSplit(index, { bank_account_id: e.target.value || null })}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                              >
                                <option value="">
                                  {split.mode === 'cash' ? 'Cash in-hand' : `Auto — ${getDepositHint(split.mode, bankAccounts)}`}
                                </option>
                                {bankAccounts
                                  .filter((a) => a.is_active || a.id === split.bank_account_id)
                                  .map((account) => (
                                    <option key={account.id} value={account.id}>
                                      {account.account_name}
                                      {account.bank_name ? ` (${account.bank_name})` : ''}
                                      {' — '}
                                      {formatCurrency(account.balance)}
                                    </option>
                                  ))}
                              </select>
                            )}
                          </div>
                          <div className="flex items-end gap-3">
                            <div className="flex-1 space-y-2">
                              <Label>{index === 0 ? 'Amount Received' : 'Amount'}</Label>
                              <Input
                                type="number"
                                min="0"
                                step="0.01"
                                value={splitAmountValue(index)}
                                disabled={isUnpaidMethod(split.mode)}
                                onChange={(e) => updateSplit(index, { amount: Number(e.target.value) })}
                              />
                            </div>
                            {paymentSplits.length > 1 && (
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-10 w-10 shrink-0"
                                onClick={() => removePaymentSplit(index)}
                                aria-label="Remove payment method"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                    <p className="text-xs text-muted-foreground">
                      {isUnpaid
                        ? 'Invoice will be saved as unpaid; the full amount stays outstanding against the party.'
                        : paymentSplits.length === 1
                        ? isInitialInvestmentMethod(paymentMode)
                          ? 'Amount received is recorded against Owner\'s Equity and will not affect cash or bank balances.'
                          : `Amount received is credited to: ${splitAccountLabel(paymentSplits[0] || { mode: paymentMode, bank_account_id: null })} (configure under Cash & Bank → Payment method accounts)`
                        : paymentSplits.map((split) => `${formatPaymentMethod(split.mode)} → ${splitAccountLabel(split)}`).join(' · ')}
                    </p>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="fully-paid-toggle">Mark as Fully Paid</Label>
                        <Switch
                          id="fully-paid-toggle"
                          checked={isFullyPaid}
                          onCheckedChange={handleFullyPaidToggle}
                        />
                      </div>
                      {!isFullyPaid && (
                        <div className="space-y-2">
                          <Label>Balance</Label>
                          <Input value={formatCurrency(balance)} readOnly className="bg-gray-50" />
                        </div>
                      )}
                    </div>
                  </CardContent>
                </>
              )}
            </Card>
          </div>

          <PageActionBar meta={<span className="font-semibold text-slate-800">Total {formatCurrency(totalAmount)}</span>}>
            <Button type="button" variant="outline" onClick={() => router.push(listPath)}>
              Cancel
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => saveInvoice(true)}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Printer className="mr-2 h-4 w-4" />}
              Save & Print
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              {isEstimateOnly ? 'Save Estimate' : isEstimate ? 'Save as Sale' : 'Save Invoice'}
            </Button>
          </PageActionBar>
        </form>

        {/* Product Selection Modal */}
        {showProductModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <Card className="max-h-[80vh] w-full max-w-5xl overflow-auto">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Select Product</CardTitle>
                  <Button type="button" variant="ghost" size="icon" onClick={closeProductModal}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                {selectedProductIds.size > 0 && (
                  <div className="mt-3 flex items-center gap-2 rounded-md border bg-gray-50 px-3 py-2">
                    <span className="text-sm text-gray-600">{selectedProductIds.size} selected</span>
                    <Button type="button" size="sm" className="ml-auto" onClick={handleAddSelectedProducts}>
                      Add Selected ({selectedProductIds.size})
                    </Button>
                  </div>
                )}
                <div className="flex gap-4">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <Input
                      placeholder="Search by name, SKU, item code, HSN..."
                      className="pl-10"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                    />
                  </div>
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">All Categories</option>
                    {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                  </select>
                  <select
                    value={modalSort}
                    onChange={(e) => setModalSort(e.target.value)}
                    aria-label="Sort products"
                    className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Sort: Newest first</option>
                    <option value="name:asc">Name (A–Z)</option>
                    <option value="name:desc">Name (Z–A)</option>
                    <option value="plu:asc">PLU (low–high)</option>
                    <option value="plu:desc">PLU (high–low)</option>
                    <option value="stock:desc">Stock (high–low)</option>
                    <option value="stock:asc">Stock (low–high)</option>
                    <option value="sale_price:asc">Sale price (low–high)</option>
                    <option value="sale_price:desc">Sale price (high–low)</option>
                    <Allow any="products.cost_price"><option value="purchase_price:asc">Purchase price (low–high)</option></Allow>
                    <Allow any="products.cost_price"><option value="purchase_price:desc">Purchase price (high–low)</option></Allow>
                  </select>
                </div>
              </CardHeader>
              <CardContent>
                <div className="table-scroll max-h-[60vh]">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-gray-500">
                        <th className="pb-2 pr-2">
                          <Checkbox
                            checked={allModalProductsSelected}
                            onCheckedChange={toggleSelectAllProducts}
                            aria-label="Select all products on this page"
                          />
                        </th>
                        <th className="pb-2 font-medium">Item Name</th>
                        <th className="pb-2 font-medium">Item Code/SKU</th>
                        <th className="pb-2 font-medium">PLU</th>
                        <th className="pb-2 font-medium text-right">Stock</th>
                        <th className="pb-2 pl-4 font-medium">Batch</th>
                        <th className="pb-2 font-medium text-right">Sale Price</th>
                        <Allow any="products.cost_price"><th className="pb-2 font-medium text-right">Purchase Price</th></Allow>
                        <th className="pb-2 font-medium text-right">Qty</th>
                        <th className="pb-2 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProducts.map(product => (
                        <tr key={product.id} className="border-b hover:bg-gray-50">
                          <td className="py-2 pr-2">
                            <Checkbox
                              checked={selectedProductIds.has(product.id)}
                              onCheckedChange={() => toggleProductSelection(product)}
                              aria-label={`Select ${product.name}`}
                            />
                          </td>
                          <td className="py-2 font-medium">{product.name}</td>
                          <td className="py-2 text-gray-600">{product.sku || product.item_code || '-'}</td>
                          <td className="py-2 text-gray-600">{product.plu || '-'}</td>
                          <td className="py-2 text-right">{product.stock_qty} {product.unit}</td>
                          <td className="py-2 pl-4">
                            {(() => {
                              const batches = productBatches[product.id]
                              const named = (batches ?? []).filter((b) => b.batch_no?.trim())
                              if (batches === undefined) return <span className="text-xs text-gray-400">…</span>
                              if (!product.enable_batching && named.length === 0) return <span className="text-gray-400">-</span>
                              return (
                                <div className="space-y-0.5">
                                  <BatchPicker
                                    batches={batchesNetOfInvoice(product.id, -1)}
                                    value={modalBatches[product.id] || ''}
                                    placeholder={product.enable_batching && named.length ? 'Auto (FEFO)' : 'Select / add'}
                                    onChange={(batchNo) => setModalBatches((prev) => ({ ...prev, [product.id]: batchNo }))}
                                    className="w-44"
                                  />
                                  {named.length > 0 && (
                                    <div className="text-[11px] text-gray-500">
                                      {named.length} batch{named.length > 1 ? 'es' : ''} in stock
                                    </div>
                                  )}
                                </div>
                              )
                            })()}
                          </td>
                          <td className="py-2 text-right">{formatCurrency(product.sale_price)}</td>
                          <Allow any="products.cost_price"><td className="py-2 text-right text-gray-500">{formatCurrency(product.purchase_price)}</td></Allow>
                          <td className="py-2 text-right">
                            <Input
                              type="number"
                              min="0.001"
                              step="any"
                              className="ml-auto h-8 w-20 text-right"
                              value={productAddQuantities[product.id] ?? '1'}
                              onChange={(e) => setProductAddQuantity(product.id, e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Quantity for ${product.name}`}
                            />
                          </td>
                          <td className="py-2">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => addProductToInvoice(product, resolveProductAddQuantity(product.id))}
                            >
                              Add
                            </Button>
                          </td>
                        </tr>
                      ))}
                      {modalLoading && (
                        <tr>
                          <td colSpan={canSeeCost ? 10 : 9} className="py-8 text-center text-gray-500">
                            <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                            Loading items…
                          </td>
                        </tr>
                      )}
                      {!modalLoading && filteredProducts.length === 0 && (
                        <tr>
                          <td colSpan={canSeeCost ? 10 : 9} className="py-8 text-center">
                            {productSearch.trim() ? (
                              <button
                                type="button"
                                onClick={() => addCustomItemToInvoice(productSearch)}
                                className="inline-flex items-center gap-2 rounded-md border border-dashed border-blue-400 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-700 hover:bg-blue-100"
                              >
                                <Plus className="h-4 w-4" />
                                Add as custom item: '{productSearch.trim()}'
                              </button>
                            ) : (
                              <span className="text-gray-500">No products found</span>
                            )}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {modalTotal > 0 && (
                  <div className="mt-3 flex items-center justify-between text-sm text-gray-600">
                    <span>
                      Showing {(modalPage - 1) * PRODUCT_MODAL_PAGE_SIZE + 1}–
                      {Math.min(modalPage * PRODUCT_MODAL_PAGE_SIZE, modalTotal)} of {modalTotal}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={modalPage <= 1 || modalLoading}
                        onClick={() => fetchModalProducts(modalPage - 1)}
                      >
                        Prev
                      </Button>
                      <span>
                        Page {modalPage} of {Math.max(1, Math.ceil(modalTotal / PRODUCT_MODAL_PAGE_SIZE))}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={modalPage * PRODUCT_MODAL_PAGE_SIZE >= modalTotal || modalLoading}
                        onClick={() => fetchModalProducts(modalPage + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowProductModal(false)
                      setShowBulkCreateProducts(true)
                    }}
                  >
                    <Plus className="mr-2 h-4 w-4" /> Bulk Create
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setCreateItemTarget(null)
                      setShowProductModal(false)
                      setShowCreateProduct(true)
                    }}
                  >
                    <Plus className="mr-2 h-4 w-4" /> Create New Item
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        <CreateProductDialog
          open={showCreateProduct}
          onOpenChange={setShowCreateProduct}
          showDraftButton={false}
          initialValues={createItemTarget ? { name: createItemTarget.name } : null}
          onCreated={(created: CreatedProduct) => {
            const product: Product = {
              id: created.id,
              name: created.name,
              sku: created.sku,
              item_code: created.item_code,
              plu: created.plu,
              hsn_code: created.hsn_code,
              sale_price: created.sale_price,
              purchase_price: created.purchase_price,
              tax_rate: created.tax_rate,
              gst_enabled: created.gst_enabled,
              unit: created.unit,
              stock_qty: created.stock_qty,
              category: created.category,
              sale_price_with_tax: created.sale_price_with_tax,
              enable_batching: created.enable_batching ?? false,
            }
            setProducts((prev) => [product, ...prev.filter((p) => p.id !== product.id)])
            if (created.category && !categories.includes(created.category)) {
              setCategories((prev) => [...prev, created.category].sort())
            }
            if (createItemTarget && items[createItemTarget.index]) {
              applyProductToLine(createItemTarget.index, product)
            } else {
              addProductToInvoice(product)
            }
            setCreateItemTarget(null)
          }}
        />

        <BulkCreateProductsDialog
          open={showBulkCreateProducts}
          onOpenChange={setShowBulkCreateProducts}
          onCreated={(createdList) => {
            if (createdList.length === 0) {
              // File import — refresh product catalog
              void (async () => {
                try {
                  const res = await apiFetch('/products')
                  if (res.ok) {
                    const data = await res.json()
                    setProducts(Array.isArray(data) ? data : data.products || [])
                  }
                } catch {
                  /* ignore */
                }
              })()
              return
            }
            const mapped: Product[] = createdList.map((created) => ({
              id: created.id,
              name: created.name,
              sku: created.sku,
              item_code: created.item_code,
              plu: created.plu,
              hsn_code: created.hsn_code,
              sale_price: created.sale_price,
              purchase_price: created.purchase_price,
              tax_rate: created.tax_rate,
              unit: created.unit,
              stock_qty: created.stock_qty,
              category: created.category,
              sale_price_with_tax: created.sale_price_with_tax,
              enable_batching: created.enable_batching ?? false,
            }))
            setProducts((prev) => {
              const next = [...mapped]
              for (const p of prev) {
                if (!next.some((n) => n.id === p.id)) next.push(p)
              }
              return next
            })
            setCategories((prev) => {
              const next = new Set(prev)
              for (const created of createdList) {
                if (created.category) next.add(created.category)
              }
              return Array.from(next).sort()
            })
            for (const product of mapped) {
              addProductToInvoice(product)
            }
          }}
        />

        {/* Add Party Modal */}
        {showAddParty && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <Card className="w-full max-w-3xl max-h-[90vh] overflow-auto">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Create New Customer</CardTitle>
                  <Button type="button" variant="ghost" size="icon" onClick={() => setShowAddParty(false)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid gap-4 py-4">
                  <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
                    <div>
                      <Label htmlFor="new_party_name">Name *</Label>
                      <Input 
                        id="new_party_name" 
                        value={partyFormData.name} 
                        onChange={e => {
                          clearFieldError('name')
                          setPartyFormData({ ...partyFormData, name: e.target.value })
                        }}
                        className={cn(fieldErrors.name && 'border-red-500')}
                      />
                      <FieldError message={fieldErrors.name} />
                    </div>
                    <div>
                      <Label htmlFor="new_party_phone">Mobile</Label>
                      <Input 
                        id="new_party_phone" 
                        value={partyFormData.phone} 
                        onChange={e => setPartyFormData({ ...partyFormData, phone: e.target.value })} 
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
                    <div>
                      <Label htmlFor="new_party_email">Email</Label>
                      <Input 
                        id="new_party_email" 
                        type="email" 
                        value={partyFormData.email} 
                        onChange={e => setPartyFormData({ ...partyFormData, email: e.target.value })} 
                      />
                    </div>
                    <div>
                      <Label htmlFor="new_party_category">Category</Label>
                      <Select
                        value={partyFormData.category || undefined}
                        onValueChange={v => setPartyFormData({ ...partyFormData, category: v })}
                      >
                        <SelectTrigger id="new_party_category">
                          <SelectValue placeholder="Select category" />
                        </SelectTrigger>
                        <SelectContent>
                          {partyCategories.map(cat => (
                            <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="new_party_gstin">GSTIN</Label>
                    <Input 
                      id="new_party_gstin" 
                      value={partyFormData.gstin} 
                      onChange={e => setPartyFormData({ ...partyFormData, gstin: e.target.value })} 
                    />
                  </div>
                  <div>
                    <Label htmlFor="new_party_address">Address</Label>
                    <Input 
                      id="new_party_address" 
                      value={partyFormData.address} 
                      onChange={e => setPartyFormData({ ...partyFormData, address: e.target.value })} 
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 sm:grid-cols-3">
                    <div>
                      <Label htmlFor="new_party_city">City</Label>
                      <Input 
                        id="new_party_city" 
                        value={partyFormData.city} 
                        onChange={e => setPartyFormData({ ...partyFormData, city: e.target.value })} 
                      />
                    </div>
                    <div>
                      <Label htmlFor="new_party_state">State</Label>
                      <Input 
                        id="new_party_state" 
                        value={partyFormData.state} 
                        onChange={e => setPartyFormData({ ...partyFormData, state: e.target.value })} 
                      />
                    </div>
                    <div>
                      <Label htmlFor="new_party_pincode">Pincode</Label>
                      <Input 
                        id="new_party_pincode" 
                        value={partyFormData.pincode} 
                        onChange={e => setPartyFormData({ ...partyFormData, pincode: e.target.value })} 
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
                    <Allow any="parties.balances"><div>
                      <Label htmlFor="new_party_opening_balance">Opening Balance</Label>
                      <Input 
                        id="new_party_opening_balance" 
                        type="number" 
                        value={partyFormData.opening_balance} 
                        onChange={e => setPartyFormData({ ...partyFormData, opening_balance: parseFloat(e.target.value) || 0 })} 
                      />
                    </div></Allow>
                    <div>
                      <Label htmlFor="new_party_credit_limit">Credit Limit</Label>
                      <Input 
                        id="new_party_credit_limit" 
                        type="number" 
                        value={partyFormData.credit_limit} 
                        onChange={e => setPartyFormData({ ...partyFormData, credit_limit: parseFloat(e.target.value) || 0 })} 
                      />
                    </div>
                  </div>
                </div>
                <div className="flex gap-2 mt-4">
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => setShowAddParty(false)}
                  >
                    Cancel
                  </Button>
                  <Button 
                    type="button" 
                    className="flex-1"
                    onClick={async () => {
                      if (!partyFormData.name) {
                        setError('name', 'Name is required')
                        showErrorToast('Name is required')
                        return
                      }
                      try {
                        const res = await apiFetch('/parties', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            ...partyFormData,
                            party_type: 'customer'
                          })
                        })
                        if (res.ok) {
                          const newParty = await res.json()
                          setParties([...parties, newParty])
                          setPartyId(newParty.id)
                          setPartyFormData({
                            name: '', phone: '', email: '', category: '', party_type: 'customer',
                            opening_balance: 0, credit_limit: 0, gstin: '', address: '', city: '',
                            state: '', pincode: '', tan: '', pan: '', notes: ''
                          })
                          setShowAddParty(false)
                        } else {
                          await handleApiError(res)
                        }
                      } catch (err) {
                        showErrorToast('An error occurred')
                      }
                    }}
                  >
                    Create Customer
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

      </div>
      {confirmDialog}
    </DashboardLayout>
  )
}
