'use client'

import { can } from '@/lib/permissions'
import Allow from '@/components/Allow'
import { useEffect, useState, useMemo, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { useAuth, apiFetch } from '@/hooks/useAuth'
import { usePageFeatures } from '@/hooks/usePageFeatures'
import { useOfflineSync } from '@/hooks/useOfflineSync'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatCurrency, asArray } from '@/lib/utils'
import { matchesSearch } from '@/lib/search'
import { offlineStorage, POS_META_KEYS, type POSSaleRecord } from '@/lib/offlineStorage'
import Link from 'next/link'
import { Search, Plus, Minus, Trash2, ShoppingCart, Printer, CheckCircle, AlertCircle, Save, X, FileText, Copy, Scale, History, ChevronLeft, ChevronRight, ChevronDown, Percent, Wifi, WifiOff, Eye, User, Tag } from 'lucide-react'
import { notifyError, notifySuccess } from '@/lib/notify'
import { usePaymentMethodMappings } from '@/hooks/usePaymentMethodMappings'
import { useBankAccounts } from '@/hooks/useBankAccounts'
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
import { Gift, Loader2, UserPlus } from 'lucide-react'
import { useWeighingScale } from '@/hooks/useWeighingScale'
import WeighingScalePanel from '@/components/WeighingScalePanel'
import { isWeightBasedUnit } from '@/lib/weighingScale'
import {
  resolveScaleBarcodeForPos,
  looksLikeScaleBarcode,
  findProductByExactScanCode,
  normalizeScannedBarcode,
} from '@/lib/weighingScaleBarcode'
import BarcodeScannerInput, { type BarcodeScannerInputHandle } from '@/components/ui/BarcodeScannerInput'
import { printThermalContent } from '@/lib/printDocument'
import { formatQty, linePayableTotal, lineTaxAmount, productSaleUnitPrice, productTaxRate, isProductGstEnabled, parseMoney, limitDecimalInput, roundMoney } from '@/lib/numbers'
import { fetchProductBatches, pickDefaultBatch, type ProductBatchStock } from '@/lib/productBatches'
import { KeyboardShortcutsProvider, useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { useFormKeyboardShortcuts } from '@/hooks/useFormKeyboardShortcuts'
import KeyboardShortcutsTrigger from '@/components/keyboard-shortcuts/KeyboardShortcutsTrigger'
import { Kbd } from '@/components/keyboard-shortcuts/Kbd'
import { POS_CHECKOUT_KEYS, POS_CHECKOUT_PRINT_KEYS } from '@/lib/keyboardShortcuts'
import { hydratePOSSnapshot, getCachedPrintSettings, getCachedBusiness } from '@/lib/posCatalog'
import { buildPOSReceiptContent, receiptPaperWidthMm } from '@/lib/posReceipt'
import {
  PAYMENT_METHODS,
  RECEIPT_PAYMENT_METHODS,
  UNPAID_METHOD,
  appendPaymentSplit,
  formatPaymentMethod,
  isUnpaidMethod,
  materializePaymentSplits,
  clampPaymentSplitsToTotal,
  numericSplitAmount,
  sumPaymentSplits,
} from '@/lib/paymentSplits'
import { AdditionalChargeItemsInput } from '@/components/AdditionalChargeItemsInput'
import AttendanceReminderDialog from '@/components/AttendanceReminderDialog'
import {
  type AdditionalChargeItem,
  hydrateAdditionalCharges,
  sanitizeAdditionalChargeItems,
  sumAdditionalChargeItems,
} from '@/lib/additionalCharges'
import {
  type SaleDiscountSettings,
  autoDiscountEligible,
  computeAutoDiscount,
  describeAutoDiscount,
  normalizeSaleDiscountSettings,
} from '@/lib/saleDiscount'
import {
  bestLinePromotion,
  computeInvoicePromotion,
  computeLinePromotion,
  fetchActivePromotions,
  normalizePromotion,
  promotionLiveAt,
  promotionMatchesProduct,
  type Promotion,
} from '@/lib/promotions'
import PromotionOffers, { type PromotionOffer } from '@/components/discount/PromotionOffers'
import BrandLoader from '@/components/BrandLoader'
import LoyaltyCardAssignField, {
  assignNextLoyaltyCard,
  resolveScannedLoyaltyCard,
  type LoyaltyCardAssignMode,
} from '@/components/loyalty/LoyaltyCardAssignField'

interface Product {
  id: string
  name: string
  sku: string
  item_code: string
  plu?: string
  sale_price: number
  sale_price_with_tax?: boolean
  purchase_price?: number
  mrp?: number
  stock_qty: number
  unit: string
  tax_rate: number
  gst_enabled?: boolean
  category: string
  enable_batching?: boolean
}

interface Party {
  id: string
  name: string
  phone: string
  gstin: string
  loyalty_points?: number
  loyalty_cash?: number
  loyalty_excluded?: boolean
  local_only?: boolean
}

interface CartItem {
  product: Product
  quantity: number
  total: number
  /** Line discount percent (from an applied promotion). */
  discount?: number
  promotion_id?: string
  batch_no?: string
  exp_date?: string | null
}

const cartLineKey = (productId: string, batchNo?: string) => `${productId}::${batchNo || ''}`

const NON_WEIGHT_QTY_DECIMALS = 3

const roundQty = (value: number, places: number) => {
  const factor = Math.pow(10, places)
  return Math.round(value * factor) / factor
}

interface POSSession {
  id: string
  opening_cash: number
  total_sales: number
  status: string
  local_only?: boolean
}

interface POSTab {
  id: string
  title: string
  cart: CartItem[]
  selectedParty: Party | null
  notes: string
  isDraft: boolean
  draftId?: string
  discountType: 'amount' | 'percent'
  discountValue: string
  autoDiscountApplied?: boolean
  autoDiscountValue?: string
  /** Applied invoice-level promotion (replaces the manual / auto discount). */
  invoicePromoId?: string
  additionalChargeItems: AdditionalChargeItem[]
}

interface POSDraft {
  id: string
  title: string
  cart_data: string
  party_id?: string
  notes: string
  is_active: boolean
}

function POSCheckoutShortcuts({
  enabled,
  onCheckout,
  onCheckoutAndPrint,
}: {
  enabled: boolean
  onCheckout: () => void
  onCheckoutAndPrint: () => void
}) {
  const { panelOpen } = useKeyboardShortcuts()
  useFormKeyboardShortcuts({
    onSave: () => {
      if (!enabled || panelOpen) return
      onCheckout()
    },
    onSaveAndNew: () => {
      if (!enabled || panelOpen) return
      onCheckoutAndPrint()
    },
  })
  return null
}

const WALK_IN_CUSTOMER_NAME = 'Walk-in Customer'

const findWalkInCustomer = (list: Party[]) =>
  list.find((p) => p.name?.trim().toLowerCase() === WALK_IN_CUSTOMER_NAME.toLowerCase()) || null

function CartHoverPopover({
  label,
  details,
  children,
  className = 'block min-w-0 w-full',
  side = 'left',
  align = 'start',
}: {
  label: string
  details: ReactNode
  children: ReactNode
  className?: string
  side?: 'left' | 'right' | 'top' | 'bottom'
  align?: 'start' | 'center' | 'end'
}) {
  const [open, setOpen] = useState(false)
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimers = () => {
    if (openTimer.current) {
      clearTimeout(openTimer.current)
      openTimer.current = null
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  const show = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
    if (open) return
    if (openTimer.current) clearTimeout(openTimer.current)
    openTimer.current = setTimeout(() => setOpen(true), 160)
  }

  const hide = () => {
    if (openTimer.current) {
      clearTimeout(openTimer.current)
      openTimer.current = null
    }
    closeTimer.current = setTimeout(() => setOpen(false), 80)
  }

  useEffect(() => () => clearTimers(), [])

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverAnchor asChild>
        <span
          className={className}
          onMouseEnter={show}
          onMouseLeave={hide}
        >
          {children}
        </span>
      </PopoverAnchor>
      <PopoverContent
        side={side}
        align={align}
        collisionPadding={8}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onMouseEnter={show}
        onMouseLeave={hide}
        className="w-auto max-w-[260px] p-2.5 text-xs"
      >
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        <div className="space-y-0.5 break-words text-gray-900">{details}</div>
      </PopoverContent>
    </Popover>
  )
}

const formatBatchExp = (exp?: string | null) => {
  if (!exp) return ''
  const d = new Date(exp)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN')
}

/** Cart-line batch switcher: lists the product's in-stock batches (FEFO order) and lets the cashier pick one. */
function CartBatchSelect({
  productId,
  batchNo,
  expDate,
  onSelect,
}: {
  productId: string
  batchNo?: string
  expDate?: string | null
  onSelect: (batch: ProductBatchStock) => void
}) {
  const [open, setOpen] = useState(false)
  const [batches, setBatches] = useState<ProductBatchStock[] | null>(null)

  const load = () => {
    setBatches(null)
    void fetchProductBatches(productId).then(setBatches)
  }

  const exp = formatBatchExp(expDate)
  const named = (batches ?? []).filter((b) => b.batch_no?.trim())

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) load()
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex max-w-full items-center gap-0.5 rounded text-left text-[10px] leading-snug text-amber-700 hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-500"
          aria-label="Change batch"
        >
          <span className="break-words">
            Batch: {batchNo || '—'}
            {exp ? ` · Exp ${exp}` : ''}
          </span>
          <ChevronDown className="h-3 w-3 shrink-0" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-1">
        <p className="px-2 pb-1 pt-0.5 text-[11px] font-medium text-gray-500">Select batch</p>
        <div className="max-h-60 overflow-y-auto text-xs" role="listbox">
          {batches === null && <div className="px-2 py-2 text-gray-500">Loading batches…</div>}
          {batches !== null && named.length === 0 && (
            <div className="px-2 py-2 text-gray-500">No other batches in stock.</div>
          )}
          {named.map((b) => {
            const bExp = formatBatchExp(b.exp_date)
            const qty = Number(b.available_qty ?? b.quantity ?? 0)
            const selected = b.batch_no === batchNo
            return (
              <button
                key={`${b.id}-${b.batch_no}`}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  setOpen(false)
                  if (!selected) onSelect(b)
                }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-gray-100"
              >
                <CheckCircle className={`h-3 w-3 shrink-0 text-emerald-600 ${selected ? 'opacity-100' : 'opacity-0'}`} />
                <span className="min-w-0 flex-1 truncate font-medium">{b.batch_no}</span>
                {bExp && <span className="shrink-0 text-gray-500">Exp {bExp}</span>}
                {Number(b.sale_price ?? 0) > 0 && (
                  <span className="shrink-0 tabular-nums text-gray-700">{formatCurrency(Number(b.sale_price))}</span>
                )}
                <span className={`shrink-0 tabular-nums ${qty > 0 ? 'text-emerald-600' : 'text-red-500'}`}>{qty}</span>
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function CartPurchasePriceHint({
  purchasePrice,
  quantity,
  unit,
  salePrice,
}: {
  purchasePrice?: number
  quantity: number
  unit?: string
  salePrice: number
}) {
  const [open, setOpen] = useState(false)
  const pinnedRef = useRef(false)
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimers = () => {
    if (openTimer.current) {
      clearTimeout(openTimer.current)
      openTimer.current = null
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  const show = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
    if (open || pinnedRef.current) return
    if (openTimer.current) clearTimeout(openTimer.current)
    openTimer.current = setTimeout(() => setOpen(true), 120)
  }

  const hide = () => {
    if (pinnedRef.current) return
    if (openTimer.current) {
      clearTimeout(openTimer.current)
      openTimer.current = null
    }
    closeTimer.current = setTimeout(() => setOpen(false), 80)
  }

  useEffect(() => () => clearTimers(), [])

  const unitCost = Number(purchasePrice) || 0
  const lineCost = roundMoney(unitCost * quantity)
  const unitLabel = unit ? ` / ${unit}` : ''

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) pinnedRef.current = false
      }}
      modal={false}
    >
      <PopoverAnchor asChild>
        <button
          type="button"
          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-gray-400 hover:bg-gray-200 hover:text-gray-700 ${
            open ? 'bg-gray-200 text-gray-700' : ''
          }`}
          aria-label="View purchase price"
          aria-expanded={open}
          onMouseEnter={show}
          onMouseLeave={hide}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            const nextPinned = !pinnedRef.current
            pinnedRef.current = nextPinned
            clearTimers()
            setOpen(nextPinned)
          }}
        >
          <Eye className="h-3 w-3" />
        </button>
      </PopoverAnchor>
      <PopoverContent
        side="left"
        align="start"
        collisionPadding={8}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onMouseEnter={show}
        onMouseLeave={hide}
        className="w-auto max-w-[240px] p-2.5 text-xs"
      >
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Purchase price
        </p>
        {unitCost > 0 ? (
          <div className="space-y-0.5 text-gray-900">
            <p className="font-medium tabular-nums">
              {formatCurrency(unitCost)}{unitLabel}
            </p>
            <p className="text-gray-600 tabular-nums">
              Cost for qty: {formatCurrency(lineCost)}
            </p>
            {salePrice > 0 && (
              <p className="text-gray-600 tabular-nums">
                Margin: {formatCurrency(roundMoney((salePrice - unitCost) * quantity))}
              </p>
            )}
          </div>
        ) : (
          <p className="text-gray-500">Not set</p>
        )}
      </PopoverContent>
    </Popover>
  )
}

export default function POSPage() {
  const { user } = useAuth()
  const { syncStatus, isSyncing, manualSync, checkSyncStatus, setPOSBillingActive } = useOfflineSync()
  const [products, setProducts] = useState<Product[]>([])
  const [parties, setParties] = useState<Party[]>([])
  const [walkInCustomer, setWalkInCustomer] = useState<Party | null>(null)
  const [tabs, setTabs] = useState<POSTab[]>([
    { id: 'tab-1', title: 'New Order', cart: [], selectedParty: null, notes: '', isDraft: false, discountType: 'amount', discountValue: '', autoDiscountApplied: false, autoDiscountValue: '', invoicePromoId: '', additionalChargeItems: [] }
  ])
  const [activeTabId, setActiveTabId] = useState('tab-1')
  const [searchTerm, setSearchTerm] = useState('')
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false)
  const [searchHighlight, setSearchHighlight] = useState(0)
  const barcodeInputRef = useRef<BarcodeScannerInputHandle>(null)
  const tabListRef = useRef<HTMLDivElement>(null)
  const [canScrollTabsLeft, setCanScrollTabsLeft] = useState(false)
  const [canScrollTabsRight, setCanScrollTabsRight] = useState(false)
  const [session, setSession] = useState<POSSession | null>(null)
  const [openingCash, setOpeningCash] = useState('')
  const [showSessionModal, setShowSessionModal] = useState(false)
  const [showDraftModal, setShowDraftModal] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const [drafts, setDrafts] = useState<POSDraft[]>([])
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerSuggestions, setCustomerSuggestions] = useState<Party[]>([])
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false)
  const [isEditingCustomer, setIsEditingCustomer] = useState(false)
  // Set when checkout was pressed without a customer: asks for details first.
  const [checkoutPrompt, setCheckoutPrompt] = useState<{ shouldPrint: boolean } | null>(null)
  const [promptName, setPromptName] = useState('')
  const [promptPhone, setPromptPhone] = useState('')
  const [promptBusy, setPromptBusy] = useState(false)
  const [customerPanelOpen, setCustomerPanelOpen] = useState(false)
  const [totalsExpanded, setTotalsExpanded] = useState(true)
  const [paymentSplits, setPaymentSplits] = useState<{ mode: string; amount: string }[]>([
    { mode: 'upi', amount: '' },
  ])
  const [receivedEdited, setReceivedEdited] = useState(false)
  const [loyaltySettings, setLoyaltySettings] = useState<LoyaltySettings | null>(null)
  const [saleDiscount, setSaleDiscount] = useState<SaleDiscountSettings | null>(null)
  const [promotions, setPromotions] = useState<Promotion[]>([])
  // Re-evaluates time-window promotions as the clock moves.
  const [promoClock, setPromoClock] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setPromoClock(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const [loyaltyPointsToRedeem, setLoyaltyPointsToRedeem] = useState(0)
  const [redeemPtsOpen, setRedeemPtsOpen] = useState(false)
  const [editingQty, setEditingQty] = useState<{ productId: string; value: string } | null>(null)
  const qtyEditCancelledRef = useRef(false)
  const prevLoyaltyDiscountRef = useRef(0)
  const checkoutInFlightRef = useRef(false)
  const { accounts: bankAccounts } = useBankAccounts()
  const { getDepositHint } = usePaymentMethodMappings()
  const { isPageEnabled } = usePageFeatures()
  const [mounted, setMounted] = useState(false)
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false)
  const [allowNegativeStock, setAllowNegativeStock] = useState(false)
  const {
    settings: scaleSettings,
    connectionStatus: scaleConnectionStatus,
    currentWeightKg,
    isStable: scaleStable,
    lastError: scaleError,
    connect: connectScale,
    disconnect: disconnectScale,
    getQuantityForProduct,
    clearReading: clearScaleReading,
  } = useWeighingScale()

  const activeTab = useMemo(() => tabs.find(tab => tab.id === activeTabId) || tabs[0], [tabs, activeTabId])

  useEffect(() => {
    setMounted(true)
    setPOSBillingActive(true)
    void (async () => {
      await offlineStorage.init()
      await Promise.all([
        loadProducts(),
        loadParties(),
        loadSession(),
        loadDrafts(),
        loadLoyaltySettings(),
        loadSaleDiscountSettings(),
        loadPromotions(),
        loadBusinessSettings(),
      ])
      await hydratePOSSnapshot()
    })()
    return () => setPOSBillingActive(false)
  }, [setPOSBillingActive])

  useEffect(() => {
    setLoyaltyPointsToRedeem(0)
    setRedeemPtsOpen(false)
    prevLoyaltyDiscountRef.current = 0
  }, [activeTab.selectedParty?.id])

  useEffect(() => {
    setReceivedEdited(false)
    setPaymentSplits([{ mode: 'upi', amount: '' }])
  }, [activeTabId])

  const resetPayment = () => {
    setPaymentSplits([{ mode: 'upi', amount: '' }])
    setReceivedEdited(false)
  }

  const loadLoyaltySettings = async () => {
    try {
      const res = await apiFetch('/loyalty/settings', { timeoutMs: 5000 })
      if (res.ok) {
        const data = await res.json()
        setLoyaltySettings(data)
        await offlineStorage.setMeta(POS_META_KEYS.LOYALTY, data)
        return
      }
    } catch {
      /* offline — use cache */
    }
    const cached = await offlineStorage.getMeta<LoyaltySettings>(POS_META_KEYS.LOYALTY)
    if (cached) setLoyaltySettings(cached)
    // Prime the card→customer map so scans still resolve while offline.
    void loadLoyaltyCardMap()
  }

  /** card_number → party_id map cached for offline lookups. */
  const loadLoyaltyCardMap = async () => {
    try {
      const res = await apiFetch('/loyalty/cards', { timeoutMs: 5000 })
      if (!res.ok) return
      const data = await res.json()
      const map: Record<string, string> = {}
      for (const card of data.cards || []) {
        if (card.party_id) map[card.card_number] = card.party_id
      }
      await offlineStorage.setMeta(POS_META_KEYS.LOYALTY_CARDS, map)
    } catch {
      /* offline — keep whatever is cached */
    }
  }

  const normalizeCardNumber = (raw: string) =>
    raw.trim().toUpperCase().replace(/\s+/g, '-').replace(/-+/g, '-')

  // Promotions are cached for offline billing; live status is evaluated locally.
  const loadPromotions = async () => {
    const list = await fetchActivePromotions()
    if (list) {
      setPromotions(list)
      await offlineStorage.setMeta(POS_META_KEYS.PROMOTIONS, list)
      return
    }
    const cached = await offlineStorage.getMeta<unknown[]>(POS_META_KEYS.PROMOTIONS)
    if (Array.isArray(cached)) setPromotions(cached.map(normalizePromotion))
  }

  const loadSaleDiscountSettings = async () => {
    try {
      const res = await apiFetch('/sale-discount-settings', { timeoutMs: 5000 })
      if (res.ok) {
        const settings = normalizeSaleDiscountSettings(await res.json())
        setSaleDiscount(settings)
        await offlineStorage.setMeta(POS_META_KEYS.SALE_DISCOUNT, settings)
        return
      }
    } catch {
      /* offline — use cache */
    }
    const cached = await offlineStorage.getMeta<SaleDiscountSettings>(POS_META_KEYS.SALE_DISCOUNT)
    if (cached) setSaleDiscount(normalizeSaleDiscountSettings(cached))
  }

  const loadBusinessSettings = async () => {
    try {
      const res = await apiFetch('/business', { timeoutMs: 5000 })
      if (res.ok) {
        const data = await res.json()
        setAllowNegativeStock(data?.allow_negative_stock === true)
        return
      }
    } catch {
      /* offline — use cached snapshot */
    }
    const cached = await getCachedBusiness()
    setAllowNegativeStock(cached?.allow_negative_stock === true)
  }

  const loadProducts = async () => {
    try {
      const res = await apiFetch('/products?for=pos', { timeoutMs: 8000 })
      if (res.ok) {
        const data = await res.json()
        const list = asArray<Product>(data)
        setProducts(list)
        await offlineStorage.cacheProducts(list)
        return
      }
    } catch (err) {
      console.error('Failed to load products, using cache')
    }
    const cached = await offlineStorage.getCachedProducts()
    setProducts(cached)
  }

  const applyDefaultCustomer = (party: Party | null) => {
    if (!party) return
    // Kept for the "Use Walk-in" fallback only — tabs start with no customer so
    // checkout asks for the buyer's details first.
    setWalkInCustomer(party)
  }

  const ensureWalkInCustomer = async (list: Party[]): Promise<{ party: Party | null; parties: Party[] }> => {
    const existing = findWalkInCustomer(list)
    if (existing) return { party: existing, parties: list }

    const payload = {
      name: WALK_IN_CUSTOMER_NAME,
      phone: '',
      party_type: 'customer',
    }

    try {
      const res = await apiFetch('/parties', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        const created: Party = await res.json()
        const next = [...list, created]
        await offlineStorage.cacheParties(next)
        return { party: created, parties: next }
      }
    } catch {
      /* offline — fall through */
    }

    // Offline / create failed: keep a local walk-in for this session.
    // Next online load will find-or-create the real party on the server.
    const offlineParty: Party = {
      id: crypto.randomUUID(),
      name: WALK_IN_CUSTOMER_NAME,
      phone: '',
      gstin: '',
      local_only: true,
    }
    const next = [...list, offlineParty]
    await offlineStorage.cacheParties(next)
    return { party: offlineParty, parties: next }
  }

  const loadParties = async () => {
    try {
      const res = await apiFetch('/parties?party_type=customer')
      if (res.ok) {
        const data = await res.json()
        const { party, parties: next } = await ensureWalkInCustomer(Array.isArray(data) ? data : [])
        setParties(next)
        await offlineStorage.cacheParties(next)
        applyDefaultCustomer(party)
        return
      }
    } catch (err) {
      console.error('Failed to load parties, using cache')
    }

    const cached = await offlineStorage.getCachedParties()
    const { party, parties: next } = await ensureWalkInCustomer(cached || [])
    setParties(next)
    applyDefaultCustomer(party)
  }

  const loadSession = async () => {
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true

    try {
      const res = await apiFetch('/pos/sessions/active')
      if (res.ok) {
        const data = await res.json()
        setSession(data)
        await offlineStorage.savePOSSession(data)
        return
      }

      if (res.status === 404) {
        // Server has no open session — don't reuse stale IndexedDB sessions while online.
        if (isOnline) {
          await offlineStorage.clearOpenPOSSessions()
        } else {
          const offlineSession = await offlineStorage.getActivePOSSession()
          if (offlineSession) {
            setSession(offlineSession)
            return
          }
        }
        setShowSessionModal(true)
        return
      }

      const offlineSession = await offlineStorage.getActivePOSSession()
      if (offlineSession) {
        setSession(offlineSession)
      } else {
        setShowSessionModal(true)
      }
    } catch {
      const offlineSession = await offlineStorage.getActivePOSSession()
      if (offlineSession) {
        setSession(offlineSession)
      } else {
        setShowSessionModal(true)
      }
    }
  }

  const loadDrafts = async () => {
    try {
      const res = await apiFetch('/pos/drafts', { timeoutMs: 5000 })
      if (res.ok) {
        const data = await res.json()
        const list = Array.isArray(data) ? data : []
        setDrafts(list)
        for (const draft of list) {
          await offlineStorage.saveLocalDraft(draft)
        }
        return
      }
    } catch (err) {
      console.error('Failed to load drafts')
    }
    const cached = await offlineStorage.getLocalDrafts()
    setDrafts(cached)
  }

  const openSession = async () => {
    const cash = parseFloat(openingCash) || 0
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true

    if (!isOnline) {
      const newSession: POSSession = {
        id: crypto.randomUUID(),
        opening_cash: cash,
        total_sales: 0,
        status: 'open',
        local_only: true,
      }
      await offlineStorage.savePOSSession(newSession)
      setSession(newSession)
      setShowSessionModal(false)
      return
    }

    try {
      const res = await apiFetch('/pos/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ opening_cash: cash }),
        timeoutMs: 5000,
      })
      if (res.ok) {
        const data = await res.json()
        setSession(data)
        await offlineStorage.savePOSSession(data)
        setShowSessionModal(false)
        return
      }

      const errorData = await res.json().catch(() => ({}))
      if (
        res.status === 400 &&
        typeof errorData.error === 'string' &&
        errorData.error.toLowerCase().includes('active session already exists')
      ) {
        const activeRes = await apiFetch('/pos/sessions/active')
        if (activeRes.ok) {
          const data = await activeRes.json()
          setSession(data)
          await offlineStorage.savePOSSession(data)
          setShowSessionModal(false)
          return
        }
      }
      notifyError(`Failed to open session: ${errorData.error || 'Unknown error'}`)
    } catch {
      const newSession: POSSession = {
        id: crypto.randomUUID(),
        opening_cash: cash,
        total_sales: 0,
        status: 'open',
        local_only: true,
      }
      await offlineStorage.savePOSSession(newSession)
      setSession(newSession)
      setShowSessionModal(false)
    }
  }

  const closeSession = async () => {
    if (!session) return

    const finishClose = async () => {
      await offlineStorage.closePOSSession(session.id)
      setSession(null)
      updateTab(activeTabId, { cart: [], selectedParty: null, discountType: 'amount', discountValue: '', autoDiscountApplied: false, autoDiscountValue: '', invoicePromoId: '', additionalChargeItems: [] })
      setIsEditingCustomer(false)
      resetPayment()
      window.location.href = '/dashboard'
    }

    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
    if (session.local_only || !isOnline) {
      await finishClose()
      return
    }

    try {
      const res = await apiFetch(`/pos/sessions/${session.id}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ closing_cash: session.total_sales + session.opening_cash }),
      })
      if (res.ok) {
        await finishClose()
        return
      }

      const errorData = await res.json().catch(() => ({}))
      if (res.status === 404) {
        // Session existed only in local cache (never synced to server).
        await finishClose()
        return
      }
      console.error('Close session failed:', errorData)
      notifyError(`Failed to close session: ${errorData.error || 'Unknown error'}`)
    } catch (err) {
      console.error('Close session error:', err)
      await finishClose()
    }
  }

  const cartLineGross = (product: Product, quantity: number) =>
    linePayableTotal(
      product.sale_price,
      quantity,
      productTaxRate(product),
      isProductGstEnabled(product) ? (product.sale_price_with_tax ?? true) : false
    )

  /** Payable line total after the line's discount percent (from an applied promotion). */
  const cartLineTotal = (product: Product, quantity: number, discount = 0) => {
    const gross = cartLineGross(product, quantity)
    const pct = Math.min(100, Math.max(0, Number(discount) || 0))
    return pct > 0 ? roundMoney(gross * (1 - pct / 100)) : gross
  }

  /** Re-price a cart line, keeping (or dropping) its applied promotion. */
  const repriceCartLine = (item: CartItem, quantity: number): CartItem => {
    let discount = item.discount || 0
    let promotion_id = item.promotion_id
    if (promotion_id) {
      const promo = promotions.find((p) => p.id === promotion_id)
      const res = promo ? computeLinePromotion(promo, productSaleUnitPrice(item.product), quantity) : null
      discount = res ? res.percent : 0
      if (!res) promotion_id = undefined
    }
    return { ...item, quantity, discount, promotion_id, total: cartLineTotal(item.product, quantity, discount) }
  }

  const addToCartWithQuantity = async (product: Product, quantity: number): Promise<boolean> => {
    if (!allowNegativeStock && Number(product.stock_qty || 0) <= 0) {
      notifyError(`${product.name} is out of stock`)
      return false
    }
    const q = isWeightBasedUnit(product.unit)
      ? Math.max(quantity, 0.001)
      : Math.max(1, Math.round(quantity))
    let batch_no = ''
    let exp_date: string | null = null
    // A batched line is billed at the batch's own sale price when it has one.
    let lineProduct = product

    if (product.enable_batching) {
      const batches = await fetchProductBatches(product.id)
      const picked = pickDefaultBatch(batches)
      if (!picked) {
        if (!allowNegativeStock) {
          notifyError(`No batch stock for ${product.name}. Add purchase stock with a batch first.`)
          return false
        }
      } else {
        batch_no = picked.batch_no || ''
        exp_date = picked.exp_date ?? null
        const batchPrice = Number(picked.sale_price ?? 0)
        if (batchPrice > 0) lineProduct = { ...product, sale_price: batchPrice }
      }
    }

    const key = cartLineKey(product.id, batch_no)
    const existingItem = activeTab.cart.find(
      (item) => cartLineKey(item.product.id, item.batch_no) === key
    )
    if (existingItem) {
      updateQuantity(product.id, existingItem.quantity + q, batch_no)
    } else {
      updateTab(activeTabId, {
        cart: [
          ...activeTab.cart,
          { product: lineProduct, quantity: q, total: cartLineTotal(lineProduct, q), batch_no, exp_date },
        ],
      })
    }
    return true
  }

  const addToCart = (product: Product) => {
    let quantity = 1
    if (scaleSettings.enabled && isWeightBasedUnit(product.unit)) {
      if (scaleSettings.auto_apply_on_pos && scaleConnectionStatus === 'connected') {
        const scaleQty = getQuantityForProduct(product.unit)
        if (scaleQty !== null) {
          quantity = scaleQty
        } else if (scaleSettings.require_stable_weight) {
          notifyError('Wait for a stable weight reading on the scale')
          return
        }
      }
    }
    void addToCartWithQuantity(product, quantity)
    requestAnimationFrame(() => barcodeInputRef.current?.focus())
  }

  const handlePosItemCodeScan = async (raw: string) => {
    const code = normalizeScannedBarcode(raw)
    if (!code) return

    // Retail barcodes: exact item_code/sku match — always qty 1 (never stale scale weight).
    const exactProduct = findProductByExactScanCode(code, products)
    if (exactProduct) {
      if (await addToCartWithQuantity(exactProduct, 1)) {
        notifySuccess(`Added: ${exactProduct.name}`)
      }
      barcodeInputRef.current?.clear()
      barcodeInputRef.current?.focus()
      return
    }

    if (syncStatus.isOnline) {
      try {
        const res = await apiFetch(`/inventory/stocks/search?item_code=${encodeURIComponent(code)}`, {
          timeoutMs: 3000,
        })
        if (res.ok) {
          const data = await res.json()
          const matches: Array<Record<string, unknown>> = data.data || []
          if (matches.length > 0) {
            const id = String(matches[0].product_id ?? '')
            const product = products.find((p) => p.id === id)
            if (product) {
              if (await addToCartWithQuantity(product, 1)) {
                notifySuccess(`Added: ${product.name}`)
              }
              barcodeInputRef.current?.clear()
              barcodeInputRef.current?.focus()
              return
            }
          }
        }
      } catch {
        /* offline — fall through to local-only scale / not-found */
      }
    }

    if (scaleSettings.barcode_scan_enabled) {
      const scaleHit = resolveScaleBarcodeForPos(code, scaleSettings, products)
      if (scaleHit) {
        const product = products.find((p) => p.id === scaleHit.product.id)
        if (product) {
          if (await addToCartWithQuantity(product, scaleHit.quantity)) {
            notifySuccess(`${product.name} · ${formatQty(scaleHit.quantity, scaleSettings.decimal_places)} ${product.unit}`)
          }
          barcodeInputRef.current?.clear()
          barcodeInputRef.current?.focus()
          return
        }
      }
      if (looksLikeScaleBarcode(code, scaleSettings)) {
        notifyError('Scale barcode recognized but no matching product PLU')
        barcodeInputRef.current?.clear()
        return
      }
    }

    notifyError('Product not found for scanned item code')
    barcodeInputRef.current?.clear()
  }

  useEffect(() => {
    if (showSessionModal || showDraftModal) return
    const timer = window.setTimeout(() => barcodeInputRef.current?.focus(), 50)
    return () => window.clearTimeout(timer)
  }, [activeTabId, showSessionModal, showDraftModal])

  const updateTabScrollState = () => {
    const container = tabListRef.current
    if (!container) return
    const { scrollLeft, scrollWidth, clientWidth } = container
    setCanScrollTabsLeft(scrollLeft > 1)
    setCanScrollTabsRight(scrollLeft + clientWidth < scrollWidth - 1)
  }

  const scrollTabs = (direction: 'left' | 'right') => {
    const container = tabListRef.current
    if (!container) return
    const amount = Math.max(160, Math.floor(container.clientWidth * 0.6))
    container.scrollBy({
      left: direction === 'left' ? -amount : amount,
      behavior: 'smooth',
    })
  }

  useEffect(() => {
    const container = tabListRef.current
    if (!container) return
    const activeEl = container.querySelector<HTMLElement>(`[data-tab-id="${activeTabId}"]`)
    if (!activeEl) return
    activeEl.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
  }, [activeTabId, tabs.length])

  useEffect(() => {
    const container = tabListRef.current
    if (!container) return

    updateTabScrollState()
    container.addEventListener('scroll', updateTabScrollState, { passive: true })

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(updateTabScrollState)
      : null
    resizeObserver?.observe(container)

    return () => {
      container.removeEventListener('scroll', updateTabScrollState)
      resizeObserver?.disconnect()
    }
  }, [tabs.length])

  const applyScaleWeightToCartItem = (productId: string, unit: string, batchNo?: string) => {
    const qty = getQuantityForProduct(unit)
    if (qty === null) {
      notifyError('No stable weight reading available')
      return
    }
    updateQuantity(productId, qty, batchNo)
    notifySuccess(`Applied weight: ${qty} ${unit}`)
  }

  const updateQuantity = (productId: string, quantity: number, batchNo?: string) => {
    if (quantity <= 0) {
      removeFromCart(productId, batchNo)
      return
    }
    const key = cartLineKey(productId, batchNo)
    updateTab(activeTabId, {
      cart: activeTab.cart.map((item) => {
        if (cartLineKey(item.product.id, item.batch_no) === key) {
          return repriceCartLine(item, quantity)
        }
        return item
      }),
    })
  }

  const formatCartQuantity = (item: CartItem) =>
    isWeightBasedUnit(item.product.unit)
      ? item.quantity.toFixed(scaleSettings.decimal_places)
      : String(roundQty(item.quantity, NON_WEIGHT_QTY_DECIMALS))

  const adjustCartQuantity = (item: CartItem, delta: number) => {
    updateQuantity(item.product.id, item.quantity + delta, item.batch_no)
  }

  const commitQuantityEdit = (productId: string, raw: string, unit: string, batchNo?: string) => {
    const parsed = parseFloat(raw)
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setEditingQty(null)
      removeFromCart(productId, batchNo)
      return
    }
    const quantity = isWeightBasedUnit(unit)
      ? roundQty(parsed, scaleSettings.decimal_places)
      : roundQty(parsed, NON_WEIGHT_QTY_DECIMALS)
    updateQuantity(productId, quantity, batchNo)
    setEditingQty(null)
  }

  /**
   * Move a cart line to another batch: takes that batch's expiry and own sale price
   * (or the product price when it has none), and merges into an existing line for that batch.
   */
  const changeCartLineBatch = (item: CartItem, batch: ProductBatchStock) => {
    const fromKey = cartLineKey(item.product.id, item.batch_no)
    const toKey = cartLineKey(item.product.id, batch.batch_no)
    if (fromKey === toKey) return
    const base = products.find((p) => p.id === item.product.id) ?? item.product
    const batchPrice = Number(batch.sale_price ?? 0)
    const lineProduct = batchPrice > 0 ? { ...base, sale_price: batchPrice } : base
    const existing = activeTab.cart.find((it) => cartLineKey(it.product.id, it.batch_no) === toKey)

    const cart = existing
      ? activeTab.cart
          .filter((it) => cartLineKey(it.product.id, it.batch_no) !== fromKey)
          .map((it) =>
            cartLineKey(it.product.id, it.batch_no) === toKey ? repriceCartLine(it, it.quantity + item.quantity) : it
          )
      : activeTab.cart.map((it) =>
          cartLineKey(it.product.id, it.batch_no) === fromKey
            ? repriceCartLine(
                { ...it, product: lineProduct, batch_no: batch.batch_no, exp_date: batch.exp_date ?? null },
                it.quantity
              )
            : it
        )
    updateTab(activeTabId, { cart })

    const available = Number(batch.available_qty ?? batch.quantity ?? 0)
    const newQty = (existing?.quantity ?? 0) + item.quantity
    if (newQty > available) {
      notifyError(`Batch ${batch.batch_no} has only ${formatQty(available)} in stock`)
    }
  }

  const removeFromCart = (productId: string, batchNo?: string) => {
    const key = cartLineKey(productId, batchNo)
    updateTab(activeTabId, {
      cart: activeTab.cart.filter((item) => cartLineKey(item.product.id, item.batch_no) !== key),
    })
  }

  const getCartTotal = () => {
    return activeTab.cart.reduce((sum, item) => sum + item.total, 0)
  }

  const getTaxTotal = () => {
    return activeTab.cart.reduce((sum, item) => {
      return (
        sum +
        lineTaxAmount(
          item.product.sale_price,
          item.quantity,
          productTaxRate(item.product),
          isProductGstEnabled(item.product) ? (item.product.sale_price_with_tax ?? true) : false
        ) * (1 - Math.min(100, Math.max(0, item.discount || 0)) / 100)
      )
    }, 0)
  }

  const computeSaleDiscount = (cartTotal: number, type: 'amount' | 'percent', value: string) => {
    if (cartTotal <= 0) return 0
    const raw = parseMoney(value)
    if (raw <= 0) return 0
    if (type === 'percent') {
      return Math.min(cartTotal, parseMoney(cartTotal * (Math.min(raw, 100) / 100)))
    }
    return Math.min(cartTotal, raw)
  }

  // Off when the Discount page is hidden in Pages & Menus or the store's own
  // discount switch is off.
  const discountsEnabled = saleDiscount?.is_enabled !== false && isPageEnabled('/discount')
  const autoDiscountMode = discountsEnabled && saleDiscount?.mode === 'auto'

  const livePromotions = useMemo(
    () => (discountsEnabled ? promotions.filter((p) => promotionLiveAt(p, new Date(promoClock))) : []),
    [promotions, promoClock, discountsEnabled]
  )
  const getInvoicePromo = () =>
    discountsEnabled && activeTab.invoicePromoId
      ? livePromotions.find((p) => p.id === activeTab.invoicePromoId && p.scope === 'invoice')
      : undefined
  /** Invoice promotion amount, clamped to the store's max-discount limit. */
  const invoicePromoAmount = (promo: Promotion, base: number) => {
    const amount = computeInvoicePromotion(promo, base)
    const limit = saleDiscount?.max_discount_amount ?? 0
    return limit > 0 ? Math.min(amount, limit) : amount
  }

  const getSaleDiscount = () => {
    if (!discountsEnabled) return 0
    const promo = getInvoicePromo()
    if (promo) return invoicePromoAmount(promo, getCartTotal() + getAdditionalCharges())
    if (autoDiscountMode) {
      if (!activeTab.autoDiscountApplied) return 0
      const cap = computeAutoDiscount(saleDiscount, getCartTotal() + getAdditionalCharges())
      return Math.min(parseMoney(activeTab.autoDiscountValue || '0'), cap)
    }
    return computeSaleDiscount(getCartTotal(), activeTab.discountType || 'amount', activeTab.discountValue || '')
  }

  const getAdditionalCharges = () => Math.max(0, sumAdditionalChargeItems(activeTab.additionalChargeItems || []))

  // Super-admin max-discount limit (0 = none) and the validation error shown
  // when the discount the cashier entered goes over it.
  const maxSaleDiscount = discountsEnabled ? (saleDiscount?.max_discount_amount ?? 0) : 0
  const getEnteredSaleDiscount = () => {
    if (!discountsEnabled) return 0
    if (getInvoicePromo()) return getSaleDiscount()
    if (autoDiscountMode) {
      return activeTab.autoDiscountApplied ? parseMoney(activeTab.autoDiscountValue || '0') : 0
    }
    return computeSaleDiscount(getCartTotal(), activeTab.discountType || 'amount', activeTab.discountValue || '')
  }
  const discountLimitError =
    maxSaleDiscount > 0 && getEnteredSaleDiscount() > maxSaleDiscount + 0.005
      ? `Discount cannot exceed the maximum allowed amount of ${formatCurrency(maxSaleDiscount)}`
      : ''

  /** Loyalty applies to the selected customer: program on and customer not excluded. */
  const partyLoyaltyActive = () =>
    !!(loyaltySettings?.is_enabled && activeTab.selectedParty && !activeTab.selectedParty.loyalty_excluded)

  const getLoyaltyDiscount = (saleDiscount = getSaleDiscount()) => {
    if (!partyLoyaltyActive()) return 0
    const { discount } = computeLoyaltyDiscount(
      loyaltySettings,
      loyaltyAvailable(loyaltySettings, activeTab.selectedParty),
      Math.max(0, getCartTotal() - saleDiscount + getAdditionalCharges()),
      loyaltyPointsToRedeem
    )
    return discount
  }

  const getExactTotal = () => {
    const saleDiscount = getSaleDiscount()
    return getCartTotal() - saleDiscount + getAdditionalCharges() - getLoyaltyDiscount(saleDiscount)
  }

  /** Reward the current cart earns (bill or margin basis), in the active loyalty unit. */
  const getLoyaltyEarnEstimate = (saleDiscount = getSaleDiscount()) => {
    if (!loyaltySettings?.is_enabled || activeTab.selectedParty?.loyalty_excluded) return 0
    const loyaltyDisc = getLoyaltyDiscount(saleDiscount)
    return estimateLoyaltyEarnedOnSale(
      loyaltySettings,
      Math.max(0, getCartTotal() - saleDiscount + getAdditionalCharges() - loyaltyDisc),
      activeTab.cart.map((item) => ({
        has_product: true,
        quantity: item.quantity,
        unit_price: productSaleUnitPrice(item.product),
        discount_percent: item.discount || 0,
        unit_cost: Number(item.product.purchase_price || 0),
      })),
      saleDiscount + loyaltyDisc,
      can(user, 'pos.cost_price')
    )
  }

  const getRoundedTotal = () => Math.max(0, Math.round(getExactTotal()))

  const getRoundOff = () => roundMoney(getRoundedTotal() - getExactTotal())

  const syncReceivedToPayable = (_prevPayable: number, nextPayable: number, delta = 0) => {
    if (!receivedEdited) return
    setPaymentSplits((prev) => {
      if (prev.length <= 1) {
        const n = numericSplitAmount(prev[0]?.amount)
        if (!prev[0]?.amount || Number.isNaN(n)) return prev
        return [{ ...prev[0], amount: String(Math.max(0, Math.min(n - delta, nextPayable))) }]
      }
      const others = prev.slice(0, -1)
      const last = prev[prev.length - 1]
      const lastAmount = Math.max(0, nextPayable - sumPaymentSplits(others))
      return [...others, { ...last, amount: String(lastAmount) }]
    })
  }

  const applyPosDiscountChange = (nextValue: string, nextType: 'amount' | 'percent' = activeTab.discountType || 'amount') => {
    const cartTotal = getCartTotal()
    const addCharges = getAdditionalCharges()
    const prevSale = getSaleDiscount()
    const nextSale = computeSaleDiscount(cartTotal, nextType, nextValue)
    const prevLoyalty = getLoyaltyDiscount(prevSale)
    const nextLoyalty = (() => {
      if (!partyLoyaltyActive()) return 0
      const { discount } = computeLoyaltyDiscount(
        loyaltySettings,
        loyaltyAvailable(loyaltySettings, activeTab.selectedParty),
        Math.max(0, cartTotal - nextSale + addCharges),
        loyaltyPointsToRedeem
      )
      return discount
    })()
    prevLoyaltyDiscountRef.current = nextLoyalty
    updateTab(activeTabId, { discountType: nextType, discountValue: nextValue })
    syncReceivedToPayable(
      Math.max(0, Math.round(cartTotal - prevSale + addCharges - prevLoyalty)),
      Math.max(0, Math.round(cartTotal - nextSale + addCharges - nextLoyalty)),
      nextSale - prevSale + (nextLoyalty - prevLoyalty)
    )
  }

  const toggleAutoDiscount = (applied: boolean) => {
    const cartTotal = getCartTotal()
    const addCharges = getAdditionalCharges()
    const prevSale = getSaleDiscount()
    const nextSale = applied ? computeAutoDiscount(saleDiscount, cartTotal + addCharges) : 0
    const prevLoyalty = getLoyaltyDiscount(prevSale)
    const nextLoyalty = (() => {
      if (!partyLoyaltyActive()) return 0
      const { discount } = computeLoyaltyDiscount(
        loyaltySettings,
        loyaltyAvailable(loyaltySettings, activeTab.selectedParty),
        Math.max(0, cartTotal - nextSale + addCharges),
        loyaltyPointsToRedeem
      )
      return discount
    })()
    prevLoyaltyDiscountRef.current = nextLoyalty
    updateTab(activeTabId, applied
      ? { autoDiscountApplied: true, autoDiscountValue: String(nextSale) }
      : { autoDiscountApplied: false })
    syncReceivedToPayable(
      Math.max(0, Math.round(cartTotal - prevSale + addCharges - prevLoyalty)),
      Math.max(0, Math.round(cartTotal - nextSale + addCharges - nextLoyalty)),
      nextSale - prevSale + (nextLoyalty - prevLoyalty)
    )
  }

  const updateAutoDiscountValue = (raw: string) => {
    const next = limitDecimalInput(raw)
    const cartTotal = getCartTotal()
    const addCharges = getAdditionalCharges()
    const cap = computeAutoDiscount(saleDiscount, cartTotal + addCharges)
    // Over the max-discount limit: keep as typed so validation flags it.
    const overLimit = maxSaleDiscount > 0 && parseMoney(next || '0') > maxSaleDiscount
    const clamped = !overLimit && parseMoney(next || '0') > cap ? String(cap) : next
    const prevSale = getSaleDiscount()
    const nextSale = Math.min(parseMoney(clamped || '0'), cap)
    const prevLoyalty = getLoyaltyDiscount(prevSale)
    const nextLoyalty = (() => {
      if (!partyLoyaltyActive()) return 0
      const { discount } = computeLoyaltyDiscount(
        loyaltySettings,
        loyaltyAvailable(loyaltySettings, activeTab.selectedParty),
        Math.max(0, cartTotal - nextSale + addCharges),
        loyaltyPointsToRedeem
      )
      return discount
    })()
    prevLoyaltyDiscountRef.current = nextLoyalty
    updateTab(activeTabId, { autoDiscountValue: clamped })
    syncReceivedToPayable(
      Math.max(0, Math.round(cartTotal - prevSale + addCharges - prevLoyalty)),
      Math.max(0, Math.round(cartTotal - nextSale + addCharges - nextLoyalty)),
      nextSale - prevSale + (nextLoyalty - prevLoyalty)
    )
  }

  // ── Promotions ────────────────────────────────────────────────────────
  // Billers without the discount permission see offers but cannot apply them
  // (the API would refuse the sale).
  const canGiveDiscount = can(user, 'invoices.discount')

  const setCartPromotion = (promo: Promotion | null, predicate: (item: CartItem) => boolean) => {
    updateTab(activeTabId, {
      cart: activeTab.cart.map((item) => {
        if (!predicate(item)) return item
        if (!promo) {
          return { ...item, discount: 0, promotion_id: undefined, total: cartLineTotal(item.product, item.quantity, 0) }
        }
        const res = computeLinePromotion(promo, productSaleUnitPrice(item.product), item.quantity)
        if (!res) return item
        return {
          ...item,
          discount: res.percent,
          promotion_id: promo.id,
          total: cartLineTotal(item.product, item.quantity, res.percent),
        }
      }),
    })
  }

  const setInvoicePromotion = (promo: Promotion | null) => {
    const cartTotal = getCartTotal()
    const addCharges = getAdditionalCharges()
    const prevSale = getSaleDiscount()
    const nextSale = promo ? invoicePromoAmount(promo, cartTotal + addCharges) : (() => {
      // Falls back to whatever manual / auto discount the tab still holds.
      if (autoDiscountMode) {
        if (!activeTab.autoDiscountApplied) return 0
        return Math.min(parseMoney(activeTab.autoDiscountValue || '0'), computeAutoDiscount(saleDiscount, cartTotal + addCharges))
      }
      return computeSaleDiscount(cartTotal, activeTab.discountType || 'amount', activeTab.discountValue || '')
    })()
    const prevLoyalty = getLoyaltyDiscount(prevSale)
    const nextLoyalty = (() => {
      if (!partyLoyaltyActive()) return 0
      const { discount } = computeLoyaltyDiscount(
        loyaltySettings,
        loyaltyAvailable(loyaltySettings, activeTab.selectedParty),
        Math.max(0, cartTotal - nextSale + addCharges),
        loyaltyPointsToRedeem
      )
      return discount
    })()
    prevLoyaltyDiscountRef.current = nextLoyalty
    updateTab(activeTabId, { invoicePromoId: promo?.id || '' })
    syncReceivedToPayable(
      Math.max(0, Math.round(cartTotal - prevSale + addCharges - prevLoyalty)),
      Math.max(0, Math.round(cartTotal - nextSale + addCharges - nextLoyalty)),
      nextSale - prevSale + (nextLoyalty - prevLoyalty)
    )
  }

  const applyPromotion = (promo: Promotion) => {
    if (promo.scope === 'invoice') setInvoicePromotion(promo)
    else setCartPromotion(promo, (item) => promotionMatchesProduct(promo, item.product))
  }
  const removePromotion = (promo: Promotion) => {
    if (promo.scope === 'invoice') setInvoicePromotion(null)
    else setCartPromotion(null, (item) => item.promotion_id === promo.id)
  }

  // Drop line offers on the active bill once they stop running (time window ended).
  useEffect(() => {
    const liveIds = new Set(livePromotions.map((p) => p.id))
    if (!activeTab.cart.some((item) => item.promotion_id && !liveIds.has(item.promotion_id))) return
    setCartPromotion(null, (item) => !!item.promotion_id && !liveIds.has(item.promotion_id))
    notifyError('An applied offer has ended and was removed from the bill')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [livePromotions, activeTabId])

  const promotionOffers: PromotionOffer[] = livePromotions
    .map((p): PromotionOffer => {
      if (p.scope === 'invoice') {
        const applied = activeTab.invoicePromoId === p.id
        const amount = invoicePromoAmount(p, getCartTotal() + getAdditionalCharges())
        const hint = amount <= 0 && p.min_amount > 0 ? `bill must reach ${formatCurrency(p.min_amount)}` : undefined
        return { promotion: p, amount, applied, hint }
      }
      let potential = 0
      let appliedAmount = 0
      let qualifying = 0
      let appliedLines = 0
      let matching = 0
      for (const item of activeTab.cart) {
        if (!promotionMatchesProduct(p, item.product)) continue
        matching += 1
        const res = computeLinePromotion(p, productSaleUnitPrice(item.product), item.quantity)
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
          ? 'no matching item in cart'
          : qualifying === 0
            ? p.min_quantity > 0
              ? `needs qty ≥ ${p.min_quantity}`
              : 'not applicable to these items'
            : undefined
      return { promotion: p, amount: applied ? appliedAmount : potential, lineCount: qualifying, applied, hint }
    })
    .sort((a, b) => Number(b.amount > 0 || b.applied) - Number(a.amount > 0 || a.applied))

  const applyPosLoyaltyChange = (nextPoints: number) => {
    const cartTotal = getCartTotal()
    const saleDiscount = getSaleDiscount()
    const addCharges = getAdditionalCharges()
    const billTotal = Math.max(0, cartTotal - saleDiscount + addCharges)
    const { discount: nextDiscount } = computeLoyaltyDiscount(
      loyaltySettings,
      loyaltyAvailable(loyaltySettings, activeTab.selectedParty),
      billTotal,
      nextPoints
    )
    const prevDiscount = prevLoyaltyDiscountRef.current
    const delta = nextDiscount - prevDiscount
    prevLoyaltyDiscountRef.current = nextDiscount
    setLoyaltyPointsToRedeem(nextPoints)
    syncReceivedToPayable(
      Math.max(0, Math.round(billTotal - prevDiscount)),
      Math.max(0, Math.round(billTotal - nextDiscount)),
      delta
    )
  }

  const applyPosAdditionalChargesChange = (nextItems: AdditionalChargeItem[]) => {
    const cartTotal = getCartTotal()
    const saleDiscount = getSaleDiscount()
    const prevAddCharges = getAdditionalCharges()
    const nextAddCharges = Math.max(0, sumAdditionalChargeItems(nextItems))
    const prevLoyalty = getLoyaltyDiscount(saleDiscount)
    const nextLoyalty = (() => {
      if (!partyLoyaltyActive()) return 0
      const { discount } = computeLoyaltyDiscount(
        loyaltySettings,
        loyaltyAvailable(loyaltySettings, activeTab.selectedParty),
        Math.max(0, cartTotal - saleDiscount + nextAddCharges),
        loyaltyPointsToRedeem
      )
      return discount
    })()
    prevLoyaltyDiscountRef.current = nextLoyalty
    updateTab(activeTabId, { additionalChargeItems: nextItems })
    syncReceivedToPayable(
      Math.max(0, Math.round(cartTotal - saleDiscount + prevAddCharges - prevLoyalty)),
      Math.max(0, Math.round(cartTotal - saleDiscount + nextAddCharges - nextLoyalty)),
      nextAddCharges - prevAddCharges + (nextLoyalty - prevLoyalty)
    )
  }

  const isUnpaid = paymentSplits.length === 1 && isUnpaidMethod(paymentSplits[0]?.mode)

  const getReceivedNumeric = () => {
    if (isUnpaid) return 0
    if (paymentSplits.length === 1 && !receivedEdited) return getRoundedTotal()
    return sumPaymentSplits(paymentSplits)
  }

  const getBalance = () => getRoundedTotal() - getReceivedNumeric()

  const splitAmountValue = (index: number) => {
    if (isUnpaid) return '0'
    if (paymentSplits.length === 1 && !receivedEdited) {
      const total = getRoundedTotal()
      return total > 0 ? String(total) : ''
    }
    return paymentSplits[index]?.amount ?? ''
  }

  const updatePaymentSplit = (index: number, patch: Partial<{ mode: string; amount: string }>) => {
    if (patch.mode !== undefined && isUnpaidMethod(patch.mode)) {
      // Unpaid means nothing received: collapse to a single zero split.
      setReceivedEdited(true)
      setPaymentSplits([{ mode: UNPAID_METHOD, amount: '0' }])
      return
    }
    if (patch.mode !== undefined && isUnpaid) {
      // Leaving Unpaid: default back to receiving the full amount.
      setReceivedEdited(false)
      setPaymentSplits([{ mode: patch.mode, amount: '' }])
      return
    }
    if (patch.amount !== undefined) setReceivedEdited(true)
    setPaymentSplits((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  const addPaymentSplit = () => {
    setReceivedEdited(true)
    const total = getRoundedTotal()
    setPaymentSplits((prev) => {
      const normalized = prev.map((row, i) => (
        prev.length === 1 && !receivedEdited && i === 0
          ? { ...row, amount: total > 0 ? String(total) : row.amount }
          : row
      ))
      const numbered = normalized.map((row) => ({ mode: row.mode, amount: numericSplitAmount(row.amount) }))
      return appendPaymentSplit(numbered, total, (mode, amount) => ({ mode, amount })).map((row) => ({
        mode: row.mode,
        amount: row.amount ? String(row.amount) : '',
      }))
    })
  }

  const removePaymentSplit = (index: number) => {
    setPaymentSplits((prev) => {
      if (prev.length <= 1) return prev
      const next = prev.filter((_, i) => i !== index)
      if (next.length === 1) {
        const amount = numericSplitAmount(next[0].amount)
        if (!next[0].amount || Math.abs(amount - getRoundedTotal()) <= 0.01) {
          setReceivedEdited(false)
        }
      } else {
        setReceivedEdited(true)
      }
      return next
    })
  }

  const setFullyPaid = () => {
    if (paymentSplits.length <= 1) {
      setReceivedEdited(false)
      const currentMode = paymentSplits[0]?.mode || 'upi'
      setPaymentSplits([{ mode: isUnpaidMethod(currentMode) ? 'upi' : currentMode, amount: '' }])
      return
    }
    setReceivedEdited(true)
    const total = getRoundedTotal()
    setPaymentSplits((prev) => {
      const others = prev.slice(0, -1)
      const last = Math.max(0, parseMoney(total - sumPaymentSplits(others)))
      return [...others, { ...prev[prev.length - 1], amount: String(last) }]
    })
  }

  const updateTab = (tabId: string, updates: Partial<POSTab>) => {
    setTabs(tabs.map(tab => 
      tab.id === tabId ? { ...tab, ...updates } : tab
    ))
  }

  const createNewTab = () => {
    const newTab: POSTab = {
      id: `tab-${Date.now()}`,
      title: `Order ${tabs.length + 1}`,
      cart: [],
      selectedParty: null,
      notes: '',
      isDraft: false,
      discountType: 'amount',
      discountValue: '',
      autoDiscountApplied: false, autoDiscountValue: '', invoicePromoId: '',
      additionalChargeItems: [],
    }
    setTabs([...tabs, newTab])
    setActiveTabId(newTab.id)
    setIsEditingCustomer(false)
  }

  const closeTab = (tabId: string) => {
    if (tabs.length === 1) return
    const newTabs = tabs.filter(tab => tab.id !== tabId)
    setTabs(newTabs)
    if (activeTabId === tabId) {
      setActiveTabId(newTabs[0].id)
    }
  }

  const saveAsDraft = async () => {
    if (activeTab.cart.length === 0) {
      notifyError('Cart is empty')
      return
    }
    setShowDraftModal(true)
  }

  const handleSaveDraft = async () => {
    if (!draftTitle.trim()) {
      notifyError('Please enter a draft title')
      return
    }

    const draftData = {
      id: crypto.randomUUID(),
      title: draftTitle,
      cart_data: JSON.stringify({
        items: activeTab.cart,
        discountType: activeTab.discountType || 'amount',
        discountValue: activeTab.discountValue || '',
        autoDiscountApplied: activeTab.autoDiscountApplied === true,
        autoDiscountValue: activeTab.autoDiscountValue || '',
        invoicePromoId: activeTab.invoicePromoId || '',
        additionalChargeItems: sanitizeAdditionalChargeItems(activeTab.additionalChargeItems || []),
      }),
      party_id: activeTab.selectedParty?.id,
      notes: activeTab.notes,
      session_id: session?.id,
      is_active: true,
    }

    try {
      const res = await apiFetch('/pos/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftData),
        timeoutMs: 5000,
      })
      if (res.ok) {
        await loadDrafts()
        setShowDraftModal(false)
        setDraftTitle('')
        notifySuccess('Draft saved successfully')
        return
      }
    } catch (err) {
      console.error('Failed to save draft online, saving locally')
    }

    await offlineStorage.saveLocalDraft(draftData)
    setDrafts((prev) => [...prev, draftData])
    setShowDraftModal(false)
    setDraftTitle('')
    notifySuccess('Draft saved on this device')
  }

  const loadDraft = async (draft: POSDraft) => {
    try {
      const parsed = JSON.parse(draft.cart_data) as CartItem[] | { items?: CartItem[]; discountType?: string; discountValue?: string; autoDiscountApplied?: boolean; autoDiscountValue?: string; invoicePromoId?: string; additionalCharges?: string; additionalChargeItems?: AdditionalChargeItem[] }
      const rawItems = Array.isArray(parsed) ? parsed : (parsed.items || [])
      const cartData = rawItems.map((item) => ({
        ...item,
        // Whoever saved the draft may not have been allowed to see costs.
        product: {
          ...item.product,
          purchase_price: products.find((p) => p.id === item.product.id)?.purchase_price ?? item.product.purchase_price,
        },
        total: cartLineTotal(item.product, item.quantity, item.discount),
      }))
      const party = parties.find(p => p.id === draft.party_id)
      const discountType = !Array.isArray(parsed) && parsed.discountType === 'percent' ? 'percent' as const : 'amount' as const
      const discountValue = !Array.isArray(parsed) && typeof parsed.discountValue === 'string' ? parsed.discountValue : ''
      const additionalChargeItems = !Array.isArray(parsed)
        ? hydrateAdditionalCharges(parsed.additionalChargeItems, parseMoney(parsed.additionalCharges || ''))
        : []

      const newTab: POSTab = {
        id: `draft-${draft.id}`,
        title: draft.title,
        cart: cartData,
        selectedParty: party || null,
        notes: draft.notes,
        isDraft: true,
        draftId: draft.id,
        discountType,
        discountValue,
        autoDiscountApplied: !Array.isArray(parsed) && parsed.autoDiscountApplied === true,
        autoDiscountValue: !Array.isArray(parsed) && typeof parsed.autoDiscountValue === 'string' ? parsed.autoDiscountValue : '',
        invoicePromoId: !Array.isArray(parsed) && typeof parsed.invoicePromoId === 'string' ? parsed.invoicePromoId : '',
        additionalChargeItems,
      }
      
      setTabs([...tabs, newTab])
      setActiveTabId(newTab.id)
      setIsEditingCustomer(false)
    } catch (err) {
      console.error('Failed to load draft')
      notifyError('Failed to load draft')
    }
  }

  const searchCustomers = () => {
    const query = customerName.trim() || customerPhone.trim()
    if (!query) {
      setCustomerSuggestions([])
      return
    }
    
    const filtered = parties.filter(party =>
      party.name?.toLowerCase().includes(query.toLowerCase()) ||
      party.phone?.includes(query)
    )
    setCustomerSuggestions(filtered)
  }

  const selectCustomer = (party: Party) => {
    updateTab(activeTabId, { selectedParty: party })
    setCustomerName('')
    setCustomerPhone('')
    setCustomerSuggestions([])
    setShowCustomerSuggestions(false)
    setIsEditingCustomer(false)
    setCustomerPanelOpen(false)
    setCardNumber('')
    setLinkCardCandidate(null)
  }

  // Loyalty card scan/type → resolve to linked customer
  const [cardNumber, setCardNumber] = useState('')
  const [cardLookupBusy, setCardLookupBusy] = useState(false)
  const [linkCardCandidate, setLinkCardCandidate] = useState<{ id: string; card_number: string } | null>(null)

  /** Offline path — resolve the card through the cached card→customer map. */
  const lookupLoyaltyCardOffline = async (num: string): Promise<boolean> => {
    const normalized = normalizeCardNumber(num)
    const candidates = [normalized]
    // Scanner may drop the dash — also try inserting one before the digit run.
    if (!normalized.includes('-')) {
      const m = normalized.match(/^(.*?)(\d+)$/)
      if (m) candidates.push(`${m[1]}-${m[2]}`)
    }
    const map =
      (await offlineStorage.getMeta<Record<string, string>>(POS_META_KEYS.LOYALTY_CARDS)) || {}
    const partyId = candidates.map((c) => map[c]).find(Boolean)
    if (!partyId) return false
    let party =
      parties.find((p) => p.id === partyId) ||
      (await offlineStorage.getCachedParties()).find((p) => p.id === partyId)
    if (!party) return false
    selectCustomer(party)
    notifySuccess(`Card scanned → ${party.name} (offline)`)
    setCardNumber('')
    return true
  }

  const lookupLoyaltyCard = async () => {
    const num = cardNumber.trim()
    if (!num) return
    setCardLookupBusy(true)
    setLinkCardCandidate(null)
    try {
      // 1) Try as a loyalty card number first.
      if (/^[0-9\s-]{4,}$/.test(num)) {
        try {
          const res = await apiFetch(`/loyalty/cards/lookup?number=${encodeURIComponent(num)}`, {
            timeoutMs: 5000,
          })
          const data = await res.json().catch(() => ({}))
          if (res.ok) {
            if (data.party) {
              selectCustomer(data.party as Party)
              notifySuccess(`Card ${data.card.card_number} → ${data.party.name}`)
              setCardNumber('')
              return
            }
            if (activeTab.selectedParty) {
              // Card exists but isn't linked — offer to link it to the selected customer.
              setLinkCardCandidate({ id: data.card.id, card_number: data.card.card_number })
            } else {
              notifyError(`Card ${data.card.card_number} is not linked to a customer`)
            }
            return
          }
          // 404 → fall through to customer search below.
        } catch {
          // Network failure → cached card map, then fall through to customer search.
          if (await lookupLoyaltyCardOffline(num)) return
        }
      }

      // 2) Mobile/name match — selects the customer if one exists.
      const lq = num.toLowerCase()
      const match =
        parties.find((p) => p.phone === num) ||
        parties.find((p) => p.phone?.includes(num)) ||
        parties.find((p) => p.name?.toLowerCase() === lq) ||
        parties.find((p) => p.name?.toLowerCase().includes(lq))
      if (match) {
        selectCustomer(match)
        notifySuccess(`${match.name} selected`)
        setCardNumber('')
      } else {
        notifyError('No card or customer found')
      }
    } finally {
      setCardLookupBusy(false)
    }
  }

  const linkCardToCustomer = async () => {
    if (!linkCardCandidate || !activeTab.selectedParty) return
    try {
      const res = await apiFetch(`/loyalty/cards/${linkCardCandidate.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ party_id: activeTab.selectedParty.id }),
      })
      if (res.ok) {
        notifySuccess(`Card ${linkCardCandidate.card_number} linked to ${activeTab.selectedParty.name}`)
        setLinkCardCandidate(null)
        setCardNumber('')
      } else {
        notifyError('Failed to link card')
      }
    } catch {
      notifyError('Failed to link card')
    }
  }

  // Quick customer search — card number or mobile, from the cart header icon.
  const [quickSearchOpen, setQuickSearchOpen] = useState(false)
  const [quickQuery, setQuickQuery] = useState('')
  const [quickBusy, setQuickBusy] = useState(false)
  const [quickMatches, setQuickMatches] = useState<Party[]>([])
  const [quickCardUnlinked, setQuickCardUnlinked] = useState<string | null>(null)
  const [quickSearched, setQuickSearched] = useState(false)

  const doQuickSearch = async (raw: string, autoSelect = false) => {
    const q = raw.trim()
    if (!q) {
      setQuickMatches([])
      setQuickSearched(false)
      setQuickCardUnlinked(null)
      return
    }
    setQuickBusy(true)
    setQuickCardUnlinked(null)
    setQuickSearched(true)
    try {
      const matches: Party[] = []
      const seen = new Set<string>()
      const push = (p: Party | null | undefined) => {
        if (p?.id && !seen.has(p.id)) {
          seen.add(p.id)
          matches.push(p)
        }
      }

      const isNumericish = /^[0-9\s-]{4,}$/.test(q)

      // 1) Loyalty card lookup when the input could be a card number.
      if (isNumericish && loyaltySettings?.is_enabled) {
        try {
          const res = await apiFetch(
            `/loyalty/cards/lookup?number=${encodeURIComponent(q)}`,
            { timeoutMs: 5000 }
          )
          const data = await res.json().catch(() => ({}))
          if (res.ok) {
            if (data.party) push(data.party as Party)
            else setQuickCardUnlinked(data.card?.card_number || normalizeCardNumber(q))
          }
        } catch {
          // Offline → resolve via the cached card→customer map.
          const normalized = normalizeCardNumber(q)
          const map =
            (await offlineStorage.getMeta<Record<string, string>>(POS_META_KEYS.LOYALTY_CARDS)) || {}
          const candidates = [normalized]
          if (!normalized.includes('-')) {
            const m = normalized.match(/^(.*?)(\d+)$/)
            if (m) candidates.push(`${m[1]}-${m[2]}`)
          }
          const pid = candidates.map((c) => map[c]).find(Boolean)
          if (pid) {
            const p =
              parties.find((x) => x.id === pid) ||
              (await offlineStorage.getCachedParties()).find((x) => x.id === pid)
            push(p)
          }
        }
      }

      // 2) Mobile/name matches from the loaded parties list (top 5).
      const lq = q.toLowerCase()
      parties
        .filter((p) => p.phone?.includes(q) || p.name?.toLowerCase().includes(lq))
        .slice(0, 5)
        .forEach(push)

      setQuickMatches(matches)
      // Enter pressed → pick the first (often only) match directly.
      if (autoSelect && matches.length > 0) {
        pickQuickResult(matches[0])
      }
    } finally {
      setQuickBusy(false)
    }
  }

  const quickSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const runQuickSearch = () => doQuickSearch(quickQuery, true)

  // Live search-as-you-type — debounced so card lookups don't fire per keystroke.
  const handleQuickQuery = (v: string) => {
    setQuickQuery(v)
    if (quickSearchTimer.current) clearTimeout(quickSearchTimer.current)
    if (!v.trim()) {
      setQuickMatches([])
      setQuickSearched(false)
      setQuickCardUnlinked(null)
      return
    }
    quickSearchTimer.current = setTimeout(() => doQuickSearch(v), 300)
  }

  const pickQuickResult = (party: Party) => {
    selectCustomer(party)
    setQuickQuery('')
    setQuickMatches([])
    setQuickSearched(false)
    setQuickSearchOpen(false)
  }

  const startAddFromQuick = () => {
    // Pre-fill the customer form — digits go to phone, text to name.
    const q = quickQuery.trim()
    if (/^\d+$/.test(q)) {
      setCustomerPhone(q)
      setCustomerName('')
    } else {
      setCustomerName(q)
      setCustomerPhone('')
    }
    setIsEditingCustomer(true)
    setCustomerPanelOpen(true)
    setQuickSearchOpen(false)
  }

  // "Add & link card" modal — creates the customer and links a loyalty card.
  const [linkModalOpen, setLinkModalOpen] = useState(false)
  const [linkCardInput, setLinkCardInput] = useState('')
  const [linkCardMode, setLinkCardMode] = useState<LoyaltyCardAssignMode>('scan')
  const [linkNameInput, setLinkNameInput] = useState('')
  const [linkPhoneInput, setLinkPhoneInput] = useState('')
  const [linkModalError, setLinkModalError] = useState('')
  const [linkModalBusy, setLinkModalBusy] = useState(false)
  // Inline confirm — shown when the entered mobile already belongs to a customer.
  const [linkAsk, setLinkAsk] = useState<{
    party: Party
    cardId: string | null
    cardNum: string | null
    autoAssign: boolean
  } | null>(null)

  const finishLinkFlow = (party: Party) => {
    selectCustomer(party)
    setLinkAsk(null)
    setLinkModalOpen(false)
  }

  const linkCardToParty = async (cardId: string, cardNum: string, party: Party) => {
    const res = await apiFetch(`/loyalty/cards/${cardId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ party_id: party.id }),
    })
    if (res.ok) notifySuccess(`Card ${cardNum} linked to ${party.name}`)
    else notifyError('Failed to link card')
    finishLinkFlow(party)
  }

  /** Auto-assign mode — the server hands out the next unassigned card. */
  const autoAssignCardToParty = async (party: Party) => {
    const r = await assignNextLoyaltyCard(party.id)
    if ('error' in r) notifyError(r.error)
    else notifySuccess(`Card ${r.card_number} assigned to ${party.name}`)
  }

  const submitLinkCustomer = async () => {
    const phone = linkPhoneInput.trim()
    if (!/^[0-9+\-\s]{6,15}$/.test(phone)) {
      setLinkModalError('Mobile number is required')
      return
    }
    setLinkModalBusy(true)
    setLinkModalError('')
    try {
      // Validate the card first — it must exist as a generated card.
      let cardId: string | null = null
      let cardNum: string | null = null
      const autoAssign = linkCardMode === 'auto'
      const rawCard = linkCardInput.trim()
      if (!autoAssign && rawCard) {
        if (!/^[0-9\s-]{3,}$/.test(rawCard)) {
          setLinkModalError('Card number can only contain digits')
          return
        }
        const r = await resolveScannedLoyaltyCard(rawCard)
        if ('error' in r) {
          setLinkModalError(r.error)
          return
        }
        cardId = r.card.id
        cardNum = r.card.card_number
      }

      // Customer already exists → ask before linking instead of duplicating.
      const existing = parties.find((p) => p.phone === phone)
      if (existing) {
        setLinkAsk({ party: existing, cardId, cardNum, autoAssign })
        return
      }

      let party: Party | undefined
      {
        const res = await apiFetch('/parties', {
          method: 'POST',
          body: JSON.stringify({
            name: linkNameInput.trim() || phone,
            phone,
            party_type: 'customer',
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          setLinkModalError(data.error || 'Failed to create customer')
          return
        }
        party = (data.id ? data : data.party) as Party
        setParties((prev) => [party as Party, ...prev])
      }

      if (autoAssign) {
        await autoAssignCardToParty(party)
      } else if (cardId && cardNum) {
        await apiFetch(`/loyalty/cards/${cardId}/assign`, {
          method: 'POST',
          body: JSON.stringify({ party_id: party.id }),
        })
        notifySuccess(`Card ${cardNum} linked to ${party.name}`)
      }

      notifySuccess(`${party.name} added`)
      finishLinkFlow(party as Party)
    } catch {
      setLinkModalError('Something went wrong')
    } finally {
      setLinkModalBusy(false)
    }
  }

  const cancelEditingCustomer = () => {
    setIsEditingCustomer(false)
    setCustomerName('')
    setCustomerPhone('')
    setCustomerSuggestions([])
    setShowCustomerSuggestions(false)
  }

  const useWalkInCustomer = () => {
    if (walkInCustomer) {
      selectCustomer(walkInCustomer)
      return
    }
    cancelEditingCustomer()
  }

  const createQuickCustomer = async (
    nameArg: string = customerName,
    phoneArg: string = customerPhone,
  ): Promise<Party | null> => {
    if (!phoneArg.trim()) {
      notifyError('Phone number is required')
      return null
    }

    const newCustomer = {
      name: nameArg.trim() || WALK_IN_CUSTOMER_NAME,
      phone: phoneArg.trim(),
      party_type: 'customer'
    }

    try {
      const res = await apiFetch('/parties', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newCustomer),
        timeoutMs: 5000,
      })
      if (res.ok) {
        const createdParty = await res.json()
        const next = [...parties, createdParty]
        setParties(next)
        await offlineStorage.cacheParties(next)
        selectCustomer(createdParty)
        return createdParty
      }
    } catch (err) {
      console.error('Failed to create customer online, using local party')
    }

    const localParty: Party = {
      id: crypto.randomUUID(),
      name: newCustomer.name,
      phone: newCustomer.phone,
      gstin: '',
      local_only: true,
    }
    const next = [...parties, localParty]
    setParties(next)
    await offlineStorage.putParty(localParty)
    selectCustomer(localParty)
    return localParty
  }

  const openCheckoutCustomerPrompt = (shouldPrint: boolean) => {
    setCheckoutPrompt({ shouldPrint })
    setPromptName('')
    setPromptPhone('')
  }

  const closeCheckoutCustomerPrompt = () => {
    setCheckoutPrompt(null)
    setPromptName('')
    setPromptPhone('')
  }

  const checkoutWithParty = (party: Party) => {
    const shouldPrint = checkoutPrompt?.shouldPrint ?? false
    closeCheckoutCustomerPrompt()
    selectCustomer(party)
    void handleCheckout(shouldPrint, party)
  }

  const submitCheckoutCustomer = async () => {
    if (promptBusy) return
    const phone = promptPhone.trim()
    if (!phone) {
      notifyError('Enter the customer mobile number, or use Walk-in Customer')
      return
    }
    const existing = parties.find((p) => (p.phone || '').trim() === phone)
    if (existing) {
      checkoutWithParty(existing)
      return
    }
    setPromptBusy(true)
    try {
      const created = await createQuickCustomer(promptName, phone)
      if (created) checkoutWithParty(created)
    } finally {
      setPromptBusy(false)
    }
  }

  const checkoutAsWalkIn = async () => {
    let party = walkInCustomer
    if (!party) {
      const { party: ensured, parties: next } = await ensureWalkInCustomer(parties)
      setParties(next)
      setWalkInCustomer(ensured)
      party = ensured
    }
    if (party) checkoutWithParty(party)
  }

  const promptSuggestions = useMemo(() => {
    const name = promptName.trim().toLowerCase()
    const phone = promptPhone.trim()
    if (!name && !phone) return []
    return parties
      .filter((p) => p.id !== walkInCustomer?.id)
      .filter((p) =>
        (phone && (p.phone || '').includes(phone)) ||
        (name && (p.name || '').toLowerCase().includes(name))
      )
      .slice(0, 5)
  }, [parties, promptName, promptPhone, walkInCustomer?.id])

  const handleCheckout = async (shouldPrint: boolean, partyOverride?: Party) => {
    if (activeTab.cart.length === 0) return
    const checkoutParty = partyOverride ?? activeTab.selectedParty
    if (!checkoutParty) {
      // No customer yet: ask for their details first; walk-in is the fallback.
      openCheckoutCustomerPrompt(shouldPrint)
      return
    }
    if (discountLimitError) {
      notifyError(discountLimitError)
      return
    }
    if (checkoutInFlightRef.current) return
    checkoutInFlightRef.current = true

    const roundedTotal = getRoundedTotal()
    const checkoutSplits = isUnpaid ? [] : clampPaymentSplitsToTotal(
      materializePaymentSplits(paymentSplits, {
        implicitFullAmount: roundedTotal,
        edited: receivedEdited,
      }),
      roundedTotal
    )
    const amountPaid = Math.min(Math.max(0, sumPaymentSplits(checkoutSplits)), roundedTotal)
    const paymentMode = checkoutSplits[0]?.mode || paymentSplits[0]?.mode || 'upi'
    const saleStatus = amountPaid + 0.01 >= roundedTotal ? 'paid' : (amountPaid > 0 ? 'partial' : 'sent')
    const saleDiscount = getSaleDiscount()
    const chargeItems = sanitizeAdditionalChargeItems(activeTab.additionalChargeItems || [])
    const loyaltyDiscountValue = getLoyaltyDiscount(saleDiscount)
    const loyaltyIsCash = isCashLoyalty(loyaltySettings)
    const loyaltyEarned = getLoyaltyEarnEstimate(saleDiscount)
    const loyaltyBalanceAfter =
      partyLoyaltyActive() && activeTab.selectedParty && !partyOverride
        ? Math.max(
            0,
            Math.round(
              (loyaltyAvailable(loyaltySettings, activeTab.selectedParty) - loyaltyPointsToRedeem + loyaltyEarned) * 100
            ) / 100
          )
        : undefined
    const cartSnapshot = [...activeTab.cart]
    const partySnapshot = checkoutParty
    const clientSaleId = crypto.randomUUID()

    try {
      const invoiceNumber = await offlineStorage.allocateInvoiceNumber()
      const sale: POSSaleRecord = {
        id: clientSaleId,
        client_sale_id: clientSaleId,
        invoice_number: invoiceNumber,
        party_id: partySnapshot.id,
        party: {
          id: partySnapshot.id,
          name: partySnapshot.name,
          phone: partySnapshot.phone,
          gstin: partySnapshot.gstin,
          local_only: partySnapshot.local_only,
        },
        date: new Date().toISOString(),
        status: saleStatus,
        payment_mode: paymentMode,
        payment_splits: checkoutSplits,
        amount_paid: amountPaid,
        is_pos: true,
        pos_session_id: session?.id,
        session_local_only: session?.local_only,
        session_opening_cash: session?.opening_cash,
        ...(saleDiscount > 0 ? { invoice_discount: saleDiscount } : {}),
        ...(getAdditionalCharges() > 0 ? { additional_charges: getAdditionalCharges() } : {}),
        ...(chargeItems.length > 0 ? { additional_charge_items: chargeItems } : {}),
        ...(partyLoyaltyActive() && !partyOverride ? loyaltyRedeemPayload(loyaltySettings, loyaltyPointsToRedeem) : {}),
        items: cartSnapshot.map((item) => ({
          product_id: item.product.id,
          description: item.product.name,
          quantity: item.quantity,
          unit_price: productSaleUnitPrice(item.product),
          tax_rate: productTaxRate(item.product),
          ...(item.discount ? { discount: item.discount } : {}),
          unit: item.product.unit || 'pcs',
          batch_no: item.batch_no || '',
          exp_date: item.exp_date || null,
          total: item.total,
        })),
        tax_total: getTaxTotal(),
        round_off: getRoundOff(),
        total: roundedTotal,
        sync_status: 'pending_sync',
      }

      await offlineStorage.savePendingPOSSale(sale)

      const nextProducts = products.map((product) => {
        const sold = cartSnapshot
          .filter((item) => item.product.id === product.id)
          .reduce((sum, item) => sum + item.quantity, 0)
        if (!sold) return product
        const nextStock = Number(product.stock_qty || 0) - sold
        return { ...product, stock_qty: allowNegativeStock ? nextStock : Math.max(0, nextStock) }
      })
      setProducts(nextProducts)
      for (const item of cartSnapshot) {
        await offlineStorage.decrementLocalStock(item.product.id, item.quantity, item.batch_no, allowNegativeStock)
      }

      updateTab(activeTabId, { cart: [], selectedParty: null, discountType: 'amount', discountValue: '', autoDiscountApplied: false, autoDiscountValue: '', invoicePromoId: '', additionalChargeItems: [] })
      setIsEditingCustomer(false)
      setEditingQty(null)
      setPaymentSplits([{ mode: 'upi', amount: '' }])
      setReceivedEdited(false)
      setLoyaltyPointsToRedeem(0)
      setCartDrawerOpen(false)
      clearScaleReading()
      if (session) {
        const updatedSession = { ...session, total_sales: session.total_sales + roundedTotal }
        setSession(updatedSession)
        await offlineStorage.savePOSSession(updatedSession)
      }

      notifySuccess('Sale completed')

      if (shouldPrint) {
        try {
          const printSettings = await getCachedPrintSettings()
          const business = await getCachedBusiness()
          const printSize = printSettings?.thermal_print_size || '2inch'
          const content = buildPOSReceiptContent(
            business || {},
            {
              invoice_number: invoiceNumber,
              date: sale.date,
              party_name: partySnapshot.name,
              party_phone: partySnapshot.phone,
              payment_mode: paymentMode,
              payment_splits: checkoutSplits,
              amount_paid: amountPaid,
              invoice_discount: saleDiscount,
              additional_charges: sale.additional_charges,
              additional_charge_items: sale.additional_charge_items,
              tax_total: sale.tax_total,
              round_off: sale.round_off,
              total: roundedTotal,
              items: sale.items.map((item) => ({
                description: item.description,
                quantity: item.quantity,
                unit: item.unit,
                unit_price: item.unit_price,
                tax_rate: item.tax_rate,
                total: item.total || 0,
                ...(item.discount ? { discount_amount: roundMoney(item.unit_price * item.quantity - (item.total || 0)) } : {}),
              })),
              ...(loyaltyPointsToRedeem > 0
                ? {
                    loyalty_points_redeemed: loyaltyPointsToRedeem,
                    loyalty_discount: loyaltyDiscountValue,
                  }
                : {}),
              ...(loyaltyEarned > 0 ? { loyalty_points_earned: loyaltyEarned } : {}),
              ...(loyaltyBalanceAfter !== undefined
                ? { loyalty_points_balance: loyaltyBalanceAfter }
                : {}),
              ...(loyaltyIsCash ? { loyalty_is_cash: true } : {}),
            },
            printSize
          )
          await printThermalContent({
            content,
            printerName: printSettings?.thermal_printer_name || '',
            paperWidthMm: receiptPaperWidthMm(printSize),
            title: invoiceNumber,
            logoUrl: business?.logo_data_url,
          })
        } catch (printErr) {
          console.warn('POS print failed:', printErr)
          const detail =
            printErr instanceof Error && printErr.message
              ? printErr.message
              : 'Check Print Settings (thermal printer / paper size).'
          notifyError(`Sale saved, but print failed: ${detail}`)
        }
      }

      void (async () => {
        await checkSyncStatus()
        await manualSync().catch(() => undefined)
      })()
    } catch (err) {
      console.error('POS checkout failed', err)
      notifyError('Could not save the sale on this device. Try again.')
    } finally {
      checkoutInFlightRef.current = false
      requestAnimationFrame(() => barcodeInputRef.current?.focus())
    }
  }

  const filteredProducts = products.filter(p =>
    (allowNegativeStock || Number(p.stock_qty || 0) > 0) &&
    (matchesSearch(p.name, searchTerm) ||
    p.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.item_code?.toLowerCase().includes(searchTerm.toLowerCase()))
  )
  const searchSuggestions = filteredProducts.slice(0, 12)

  const selectSearchSuggestion = (product: Product) => {
    addToCart(product)
    setSearchTerm('')
    setSearchHighlight(0)
    setSearchDropdownOpen(false)
  }

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSearchDropdownOpen(true)
      setSearchHighlight((i) => Math.min(i + 1, searchSuggestions.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSearchHighlight((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      if (!searchDropdownOpen) return
      e.preventDefault()
      const product = searchSuggestions[searchHighlight] ?? searchSuggestions[0]
      if (product) selectSearchSuggestion(product)
    } else if (e.key === 'Escape') {
      setSearchDropdownOpen(false)
    }
  }

  if (!mounted) {
    return (
      <div className="h-[100dvh] flex items-center justify-center bg-gray-50">
        <BrandLoader />
      </div>
    )
  }

  return (
    <KeyboardShortcutsProvider>
    <POSCheckoutShortcuts
      enabled={!showSessionModal && !showDraftModal && !checkoutPrompt && activeTab.cart.length > 0}
      onCheckout={() => { void handleCheckout(false) }}
      onCheckoutAndPrint={() => { void handleCheckout(true) }}
    />
    <div className="h-[100dvh] flex flex-col bg-gray-50 overflow-hidden">
      {/* Compact Toolbar */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto px-2 py-2 sm:px-4 bg-white border-b shadow-sm">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold text-gray-900">POS</h1>
          <div
            className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${
              syncStatus.authExpired
                ? 'bg-red-50 text-red-700'
                : isSyncing
                  ? 'bg-blue-50 text-blue-700'
                  : syncStatus.isOnline
                    ? 'bg-green-50 text-green-700'
                    : 'bg-amber-50 text-amber-800'
            }`}
            title={syncStatus.authExpired ? 'Sign in again to sync pending sales' : undefined}
          >
            {syncStatus.isOnline && !syncStatus.authExpired ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {syncStatus.authExpired
                ? 'Sign-in required to sync'
                : isSyncing
                  ? `Syncing ${syncStatus.pending}`
                  : syncStatus.isOnline
                    ? syncStatus.pending > 0
                      ? `Online · ${syncStatus.pending} pending`
                      : 'Online'
                    : 'Offline'}
            </span>
          </div>
          {session && (
            <div className="hidden items-center gap-4 text-sm md:flex">
              <span className="text-gray-600">Sales: <span className="font-semibold text-gray-900">{formatCurrency(session.total_sales)}</span></span>
              <span className="text-gray-600">Opening: <span className="font-semibold">{formatCurrency(session.opening_cash)}</span></span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCartDrawerOpen(true)}
            className="relative h-8 lg:hidden"
            aria-label={`Open cart (${activeTab.cart.length} items)`}
          >
            <ShoppingCart className="h-4 w-4" />
            {activeTab.cart.length > 0 && (
              <span className="ml-1 text-xs font-semibold">{activeTab.cart.length}</span>
            )}
          </Button>
          {mounted && syncStatus.pending > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { void manualSync().catch(() => undefined) }}
              disabled={isSyncing || !syncStatus.isOnline || syncStatus.authExpired}
              className="h-8 px-2"
            >
              {isSyncing ? 'Syncing...' : `Sync ${syncStatus.pending}`}
            </Button>
          )}
          <KeyboardShortcutsTrigger variant="compact" />
          <Button
            variant="ghost"
            size="sm"
            onClick={saveAsDraft}
            disabled={activeTab.cart.length === 0}
            className="h-8"
          >
            <Save className="h-4 w-4 sm:mr-1" />
            <span className="hidden sm:inline">Save Draft</span>
          </Button>
          {drafts.length > 0 && (
            <select
              className="h-8 text-xs rounded border border-gray-300 bg-white px-2"
              onChange={(e) => {
                if (e.target.value) {
                  const draft = drafts.find(d => d.id === e.target.value)
                  if (draft) loadDraft(draft)
                  e.target.value = ''
                }
              }}
              value=""
            >
              <option value="">Load Draft...</option>
              {drafts.map((draft) => (
                <option key={draft.id} value={draft.id}>
                  {draft.title}
                </option>
              ))}
            </select>
          )}
          <Button variant="ghost" size="sm" asChild className="h-8">
            <Link href="/pos/sessions">
              <History className="h-4 w-4 sm:mr-1" />
              <span className="hidden sm:inline">History</span>
            </Link>
          </Button>
          {session && (
            <Button
              variant="ghost"
              size="sm"
              onClick={closeSession}
              className="h-8 text-red-600 hover:bg-red-50 hover:text-red-700"
            >
              <span className="hidden sm:inline">Close Session</span>
              <span className="sm:hidden">Close</span>
            </Button>
          )}
        </div>
      </div>

      {/* Session Modal - Compact */}
      {showSessionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <form
            className="bg-white rounded-lg shadow-xl p-4 w-80"
            onSubmit={(e) => {
              e.preventDefault()
              void openSession()
            }}
          >
            <h3 className="font-semibold text-gray-900 mb-3">Open POS Session</h3>
            <div className="mb-3">
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Opening Cash
              </label>
              <Input
                type="number"
                placeholder="0.00"
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="h-9 text-sm"
                autoFocus
              />
            </div>
            <div className="flex flex-col gap-2">
              <Button type="submit" className="w-full h-9 text-sm">
                <CheckCircle className="mr-2 h-4 w-4" /> Open Session
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => { window.location.href = '/dashboard' }}
                className="w-full h-9 text-sm"
              >
                <X className="mr-2 h-4 w-4" /> Cancel
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Products Section */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Compact Tab Bar */}
          <div className="flex items-center gap-2 px-2 py-1 bg-white border-b min-w-0">
            <div className="flex min-w-0 flex-1 items-center gap-0.5">
              {canScrollTabsLeft && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => scrollTabs('left')}
                  className="h-7 w-7 shrink-0 p-0"
                  aria-label="Scroll tabs left"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
              )}
              <div
                ref={tabListRef}
                className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
              >
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    data-tab-id={tab.id}
                    className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-1.5 rounded text-sm transition-colors ${
                      activeTabId === tab.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                    onClick={() => setActiveTabId(tab.id)}
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-medium">{tab.title}</span>
                    {tab.cart.length > 0 && (
                      <span className="bg-white/20 text-white text-xs px-1.5 py-0.5 rounded">
                        {tab.cart.length}
                      </span>
                    )}
                    {tabs.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          closeTab(tab.id)
                        }}
                        className="ml-0.5 hover:text-red-200"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </button>
                ))}
              </div>
              {canScrollTabsRight && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => scrollTabs('right')}
                  className="h-7 w-7 shrink-0 p-0"
                  aria-label="Scroll tabs right"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={createNewTab}
                className="h-7 px-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                New
              </Button>
              <div className="relative w-36 min-w-0 sm:w-64 md:w-80 lg:w-96">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                <Input
                  placeholder="Search products..."
                  className="h-7 pl-8 text-xs"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value)
                    setSearchHighlight(0)
                    setSearchDropdownOpen(true)
                  }}
                  onFocus={() => setSearchDropdownOpen(true)}
                  onBlur={() => setSearchDropdownOpen(false)}
                  onKeyDown={handleSearchKeyDown}
                />
                {searchDropdownOpen && (
                  <div className="absolute right-0 top-full z-50 mt-1 w-[22rem] max-w-[92vw] overflow-hidden rounded-md border bg-white shadow-lg">
                    <div className="max-h-80 overflow-y-auto p-1">
                      {searchSuggestions.length === 0 ? (
                        <p className="px-2 py-4 text-center text-xs text-gray-500">No products found</p>
                      ) : (
                        searchSuggestions.map((product, i) => (
                          <button
                            key={product.id}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onMouseEnter={() => setSearchHighlight(i)}
                            onClick={() => selectSearchSuggestion(product)}
                            className={`flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left ${
                              i === searchHighlight ? 'bg-blue-50' : 'hover:bg-gray-50'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-gray-900">{product.name}</p>
                              {(product.sku || product.item_code) && (
                                <p className="truncate text-[10px] text-gray-500">
                                  {product.sku || product.item_code}
                                </p>
                              )}
                            </div>
                            <div className="shrink-0 space-y-0.5 text-right text-[10px] leading-tight text-gray-500">
                              <p>
                                MRP <span className="font-medium text-gray-800">{formatCurrency(Number(product.mrp || 0))}</span>
                                {' · '}
                                Sale <span className="font-semibold text-blue-600">{formatCurrency(product.sale_price)}</span>
                              </p>
                              <p>
                                <Allow any="pos.cost_price">
                                  Purchase <span className="font-medium text-gray-800">{formatCurrency(Number(product.purchase_price || 0))}</span>
                                  {' · '}
                                </Allow>
                                Stock <span className={Number(product.stock_qty || 0) <= 0 ? 'font-medium text-red-500' : 'font-medium text-gray-800'}>{formatQty(product.stock_qty)}</span>
                              </p>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Barcode scanner */}
          <div className="relative z-10 shrink-0 border-b bg-white p-3">
            <BarcodeScannerInput
              ref={barcodeInputRef}
              captureGlobal={!showSessionModal && !showDraftModal}
              onScan={handlePosItemCodeScan}
              placeholder={
                scaleSettings.barcode_scan_enabled
                  ? 'Scan scale or product barcode…'
                  : 'Scan product barcode…'
              }
              className="w-full"
            />
          </div>

          {/* Products Grid */}
          <div className="flex-1 overflow-y-auto p-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 2xl:grid-cols-5">
              {filteredProducts.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addToCart(product)}
                  className="p-2 bg-white border rounded hover:border-blue-400 hover:shadow-sm transition-all text-left"
                >
                  <h3 className="font-semibold text-gray-900 text-xs mb-0.5 truncate">{product.name}</h3>
                  <div className="text-xs text-gray-500 mb-1 space-y-0.5">
                    {product.sku && <p className="truncate">SKU: {product.sku}</p>}
                    {product.plu?.trim() && (
                      <p className="truncate">PLU: {product.plu.trim()}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-blue-600">
                      {formatCurrency(product.sale_price)}
                    </span>
                    <span className={`text-xs ${Number(product.stock_qty || 0) <= 0 ? 'font-medium text-red-500' : 'text-gray-500'}`}>
                      {formatQty(product.stock_qty)}
                    </span>
                  </div>
                </button>
              ))}
              {filteredProducts.length === 0 && (
                <div className="col-span-full py-12 text-center text-gray-500 text-sm">
                  No products found
                </div>
              )}
            </div>
          </div>
        </div>

        {cartDrawerOpen && (
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/40 lg:hidden"
            onClick={() => setCartDrawerOpen(false)}
            aria-label="Close cart"
          />
        )}

        {/* Cart Sidebar — 500px is 25% wider than the previous 400px */}
        <div
          className={`flex h-full shrink-0 flex-col border-l bg-white max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-50 max-lg:w-[min(100%,500px)] max-lg:shadow-2xl max-lg:transition-transform max-lg:duration-200 lg:relative lg:w-[500px] ${
            cartDrawerOpen ? 'max-lg:translate-x-0' : 'max-lg:pointer-events-none max-lg:translate-x-full'
          }`}
        >
          {/* Cart Header */}
          <div className="flex items-center justify-between px-3 py-2 border-b bg-gray-50">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-gray-600" />
              <span className="font-semibold text-sm text-gray-900">Cart ({activeTab.cart.length})</span>
              {activeTab.cart.length > 0 && (
                <span className="text-xs text-gray-500">
                  · {formatQty(activeTab.cart.reduce((sum, item) => sum + item.quantity, 0))} items
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCustomerPanelOpen((v) => !v)}
                className={`h-7 px-2 text-xs ${customerPanelOpen ? 'bg-blue-100 text-blue-700 hover:bg-blue-100 hover:text-blue-700' : activeTab.selectedParty ? 'text-blue-600' : 'text-gray-600'}`}
                aria-label="Customer"
                title={activeTab.selectedParty ? activeTab.selectedParty.name : 'Select customer'}
              >
                <User className="h-4 w-4" />
                {activeTab.selectedParty && (
                  <span className="ml-1 max-w-[120px] truncate hidden sm:inline">{activeTab.selectedParty.name}</span>
                )}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setQuickSearchOpen((v) => !v)}
                className={`h-7 w-7 p-0 ${quickSearchOpen ? 'bg-blue-100 text-blue-700' : 'text-gray-600'}`}
                aria-label={loyaltySettings?.is_enabled ? 'Search customer by card or mobile' : 'Search customer by mobile or name'}
                title={loyaltySettings?.is_enabled ? 'Search by loyalty card / mobile' : 'Search by mobile / name'}
              >
                <Search className="h-4 w-4" />
              </Button>
              {loyaltySettings?.is_enabled && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setLinkCardInput('')
                    setLinkNameInput('')
                    setLinkPhoneInput('')
                    setLinkModalError('')
                    setLinkModalOpen(true)
                  }}
                  className="h-7 w-7 p-0 text-gray-600"
                  aria-label="Add customer & link loyalty card"
                  title="Add customer & link loyalty card"
                >
                  <UserPlus className="h-4 w-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  updateTab(activeTabId, { cart: [] })
                  setReceivedEdited(false)
                  setPaymentSplits([{ mode: paymentSplits[0]?.mode || 'upi', amount: '' }])
                }}
                disabled={activeTab.cart.length === 0}
                className="h-7 px-2 text-xs"
              >
                Clear
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCartDrawerOpen(false)}
                className="h-7 w-7 p-0 lg:hidden"
                aria-label="Close cart"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Quick search — card no. / mobile, toggled from header icon */}
          {quickSearchOpen && (
            <div className="p-2 border-b space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Input
                  autoFocus
                  placeholder={loyaltySettings?.is_enabled ? 'Loyalty card no. or mobile…' : 'Mobile or Name'}
                  value={quickQuery}
                  onChange={(e) => handleQuickQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      runQuickSearch()
                    }
                  }}
                  className="h-8 text-xs"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={runQuickSearch}
                  disabled={quickBusy || !quickQuery.trim()}
                  className="h-8 px-2 text-xs"
                >
                  {quickBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Find'}
                </Button>
              </div>
              {quickMatches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pickQuickResult(p)}
                  className="w-full rounded border px-2 py-1.5 text-left hover:border-blue-300 hover:bg-blue-50"
                >
                  <p className="text-xs font-medium text-gray-900">{p.name}</p>
                  <p className="text-xs text-gray-500">
                    {p.phone || '—'}
                    {loyaltySettings?.is_enabled
                      ? p.loyalty_excluded
                        ? ' · no loyalty'
                        : ` · ${formatLoyaltyValue(loyaltySettings, loyaltyAvailable(loyaltySettings, p))}`
                      : ''}
                  </p>
                </button>
              ))}
              {quickCardUnlinked && quickMatches.length === 0 && (
                <p className="text-xs text-amber-700">
                  Card {quickCardUnlinked} exists but isn't linked to a customer
                </p>
              )}
              {quickSearched && !quickBusy && quickMatches.length === 0 && !quickCardUnlinked && (
                <div className="flex items-center justify-between rounded border border-dashed px-2 py-1.5">
                  <span className="text-xs text-gray-500">No customer found for “{quickQuery.trim()}”</span>
                  <Button size="sm" variant="outline" onClick={startAddFromQuick} className="h-6 px-2 text-xs">
                    <Plus className="mr-1 h-3 w-3" /> Add
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Customer Panel - toggled from header icon */}
          {customerPanelOpen && (
            <div className="p-2 border-b space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-gray-600">
                  {activeTab.selectedParty ? 'Customer' : 'Select customer'}
                </p>
                <div className="flex items-center gap-1">
                  {walkInCustomer && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={useWalkInCustomer}
                      className="h-6 px-1.5 text-xs text-blue-600"
                    >
                      Use Walk-in
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setCustomerPanelOpen(false)}
                    className="h-6 w-6 p-0 text-gray-500"
                    aria-label="Close customer panel"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              {walkInCustomer && (
                <button
                  type="button"
                  onClick={() => selectCustomer(walkInCustomer)}
                  className="w-full text-left p-2 rounded border border-dashed border-blue-200 bg-blue-50/50 hover:bg-blue-50 transition-colors"
                >
                  <p className="font-medium text-gray-900 text-xs">{walkInCustomer.name}</p>
                  <p className="text-xs text-gray-500">Default customer</p>
                </button>
              )}
              {loyaltySettings?.is_enabled && (
                <>
                  <div className="flex items-center gap-1.5">
                    <Input
                      placeholder="Loyalty card no. (e.g. 000142)"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          lookupLoyaltyCard()
                        }
                      }}
                      className="h-8 text-xs font-mono"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={lookupLoyaltyCard}
                      disabled={cardLookupBusy || !cardNumber.trim()}
                      className="h-8 px-2 text-xs"
                    >
                      {cardLookupBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Scan'}
                    </Button>
                  </div>
                  {linkCardCandidate && activeTab.selectedParty && (
                    <div className="flex items-center justify-between rounded border border-amber-200 bg-amber-50 px-2 py-1.5">
                      <span className="text-xs text-amber-800">
                        Link {linkCardCandidate.card_number} to {activeTab.selectedParty.name}?
                      </span>
                      <Button size="sm" onClick={linkCardToCustomer} className="h-6 px-2 text-xs">
                        Link
                      </Button>
                    </div>
                  )}
                </>
              )}
              <Input
                placeholder="Customer name"
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value)
                  searchCustomers()
                  setShowCustomerSuggestions(true)
                }}
                onFocus={() => setShowCustomerSuggestions(true)}
                className="h-8 text-xs"
              />
              <div className="relative">
                <Input
                  type="tel"
                  placeholder="Mobile *"
                  value={customerPhone}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value)
                    searchCustomers()
                    setShowCustomerSuggestions(true)
                  }}
                  onFocus={() => setShowCustomerSuggestions(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && customerPhone.trim()) {
                      void createQuickCustomer()
                    }
                  }}
                  className="h-8 text-xs"
                />
                {showCustomerSuggestions && customerSuggestions.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full border rounded bg-white shadow-lg max-h-40 overflow-y-auto">
                    {customerSuggestions.map((party) => (
                      <div
                        key={party.id}
                        className="p-2 hover:bg-gray-50 cursor-pointer border-b last:border-0"
                        onClick={() => selectCustomer(party)}
                      >
                        <p className="font-medium text-gray-900 text-xs">{party.name}</p>
                        <p className="text-xs text-gray-500">{party.phone}</p>
                      </div>
                    ))}
                  </div>
                )}
                {showCustomerSuggestions && (customerName.trim() || customerPhone.trim()) && customerSuggestions.length === 0 && (
                  <div className="absolute z-10 mt-1 w-full border rounded bg-white shadow-lg p-2">
                    <Button
                      size="sm"
                      onClick={() => { void createQuickCustomer() }}
                      className="w-full h-7 text-xs"
                      disabled={!customerPhone.trim()}
                    >
                      <Plus className="mr-1 h-3 w-3" />
                      Add New
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}

          <WeighingScalePanel
            enabled={scaleSettings.enabled}
            connectionStatus={scaleConnectionStatus}
            currentWeightKg={currentWeightKg}
            isStable={scaleStable}
            lastError={scaleError}
            compact
            onConnect={connectScale}
            onDisconnect={disconnectScale}
            className="mx-2 mt-2"
          />

          {/* Cart Items - Scrollable */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {activeTab.cart.map((item) => (
              <div key={cartLineKey(item.product.id, item.batch_no)} className="space-y-1.5 rounded border bg-gray-50 p-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <CartHoverPopover
                      label="Item"
                      className="block min-w-0 w-full cursor-help"
                      details={
                        <>
                          <p className="font-medium">{item.product.name}</p>
                          {item.product.sku && (
                            <p className="text-gray-600">SKU: {item.product.sku}</p>
                          )}
                          {item.product.item_code && (
                            <p className="text-gray-600">Code: {item.product.item_code}</p>
                          )}
                          {item.product.plu?.trim() && (
                            <p className="text-gray-600">PLU: {item.product.plu.trim()}</p>
                          )}
                          {item.product.category && (
                            <p className="text-gray-600">Category: {item.product.category}</p>
                          )}
                        </>
                      }
                    >
                      <p className="text-xs font-medium leading-snug text-gray-900 break-words">{item.product.name}</p>
                    </CartHoverPopover>
                    <CartHoverPopover
                      label="Price"
                      className="block min-w-0 w-full cursor-help"
                      details={
                        <>
                          <p>
                            Unit: {formatCurrency(item.product.sale_price)}
                            {item.product.unit ? ` / ${item.product.unit}` : ''}
                          </p>
                          <p>Qty: {formatCartQuantity(item)}{item.product.unit ? ` ${item.product.unit}` : ''}</p>
                          <p className="font-medium">Line total: {formatCurrency(item.total)}</p>
                          {isProductGstEnabled(item.product) && (
                            <p className="text-gray-600">Tax: {productTaxRate(item.product)}%</p>
                          )}
                        </>
                      }
                    >
                      <p className="text-xs text-gray-500">
                        {formatCurrency(item.product.sale_price)}
                        {item.product.unit ? ` / ${item.product.unit}` : ''}
                      </p>
                    </CartHoverPopover>
                    {item.product.enable_batching && (
                      <CartBatchSelect
                        productId={item.product.id}
                        batchNo={item.batch_no}
                        expDate={item.exp_date}
                        onSelect={(batch) => changeCartLineBatch(item, batch)}
                      />
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <CartHoverPopover
                      label="Price"
                      className="shrink-0 cursor-help"
                      details={
                        <>
                          <p className="font-medium">Line total: {formatCurrency(item.total)}</p>
                          <p className="text-gray-600">
                            {formatCurrency(item.product.sale_price)} × {formatCartQuantity(item)}
                            {item.product.unit ? ` ${item.product.unit}` : ''}
                          </p>
                        </>
                      }
                    >
                      <p className="px-0.5 text-xs font-semibold tabular-nums text-gray-900">
                        {formatCurrency(item.total)}
                      </p>
                    </CartHoverPopover>
                    <Allow any="pos.cost_price"><CartPurchasePriceHint
                      purchasePrice={item.product.purchase_price}
                      quantity={item.quantity}
                      unit={item.product.unit}
                      salePrice={item.product.sale_price}
                    /></Allow>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => removeFromCart(item.product.id, item.batch_no)}
                      className="h-6 w-6 shrink-0 p-0"
                    >
                      <Trash2 className="h-3 w-3 text-red-500" />
                    </Button>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1">
                  {(() => {
                    if (!discountsEnabled) return null
                    const applied = item.promotion_id ? livePromotions.find((p) => p.id === item.promotion_id) : undefined
                    if (applied) {
                      return (
                        <button
                          type="button"
                          onClick={() => setCartPromotion(null, (it) => cartLineKey(it.product.id, it.batch_no) === cartLineKey(item.product.id, item.batch_no))}
                          className="mr-auto flex min-w-0 items-center gap-0.5 rounded bg-emerald-50 px-1 py-0.5 text-[10px] font-medium text-emerald-700 hover:text-red-600"
                          title={`Offer applied: ${applied.name}. Click to remove.`}
                        >
                          <Tag className="h-3 w-3 shrink-0" />
                          <span className="truncate">{applied.name}</span>
                          <X className="h-3 w-3 shrink-0" />
                        </button>
                      )
                    }
                    if (!canGiveDiscount) return null
                    const best = bestLinePromotion(livePromotions, item.product, productSaleUnitPrice(item.product), item.quantity)
                    if (!best) return null
                    return (
                      <button
                        type="button"
                        onClick={() => setCartPromotion(best.promotion, (it) => cartLineKey(it.product.id, it.batch_no) === cartLineKey(item.product.id, item.batch_no))}
                        className="mr-auto flex min-w-0 items-center gap-0.5 rounded border border-dashed border-emerald-500 px-1 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-50"
                        title={`${best.promotion.name}: apply −${formatCurrency(best.result.amount)}`}
                      >
                        <Tag className="h-3 w-3 shrink-0" />
                        <span className="truncate">Offer −{formatCurrency(best.result.amount)}</span>
                      </button>
                    )
                  })()}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingQty(null)
                      adjustCartQuantity(item, -1)
                    }}
                    className="h-6 w-6 p-0"
                  >
                    <Minus className="h-3 w-3" />
                  </Button>
                  <CartHoverPopover
                    label="Quantity"
                    className="inline-flex shrink-0"
                    side="top"
                    details={
                      <>
                        <p className="font-medium">
                          {formatCartQuantity(item)}
                          {item.product.unit ? ` ${item.product.unit}` : ''}
                        </p>
                        {isWeightBasedUnit(item.product.unit) && (
                          <p className="text-gray-600">Weight-based item</p>
                        )}
                        <p className="text-gray-600">Line total: {formatCurrency(item.total)}</p>
                      </>
                    }
                  >
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={Math.pow(10, -NON_WEIGHT_QTY_DECIMALS)}
                      step={isWeightBasedUnit(item.product.unit) ? Math.pow(10, -scaleSettings.decimal_places) : 'any'}
                      value={
                        editingQty?.productId === cartLineKey(item.product.id, item.batch_no)
                          ? editingQty.value
                          : formatCartQuantity(item)
                      }
                      onFocus={(e) => {
                        setEditingQty({
                          productId: cartLineKey(item.product.id, item.batch_no),
                          value: formatCartQuantity(item),
                        })
                        e.target.select()
                      }}
                      onChange={(e) => {
                        setEditingQty({
                          productId: cartLineKey(item.product.id, item.batch_no),
                          value: e.target.value,
                        })
                      }}
                      onBlur={() => {
                        if (qtyEditCancelledRef.current) {
                          qtyEditCancelledRef.current = false
                          setEditingQty(null)
                          return
                        }
                        if (editingQty?.productId === cartLineKey(item.product.id, item.batch_no)) {
                          commitQuantityEdit(
                            item.product.id,
                            editingQty.value,
                            item.product.unit,
                            item.batch_no
                          )
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur()
                        } else if (e.key === 'Escape') {
                          qtyEditCancelledRef.current = true
                          setEditingQty(null)
                          e.currentTarget.blur()
                        }
                      }}
                      className="h-6 w-16 px-1 text-center text-xs font-medium tabular-nums"
                      aria-label={`Quantity for ${item.product.name}`}
                    />
                  </CartHoverPopover>
                  {isWeightBasedUnit(item.product.unit) && scaleSettings.enabled && (
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Apply scale weight"
                      onClick={() =>
                        applyScaleWeightToCartItem(item.product.id, item.product.unit, item.batch_no)
                      }
                      className="h-6 w-6 p-0"
                    >
                      <Scale className="h-3 w-3" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingQty(null)
                      adjustCartQuantity(item, 1)
                    }}
                    className="h-6 w-6 p-0"
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))}
            {activeTab.cart.length === 0 && (
              <div className="py-8 text-center text-gray-400 text-sm">
                Cart is empty
              </div>
            )}
          </div>

          {/* Totals - Compact */}
          {activeTab.cart.length > 0 && (
            <div className="p-2 border-t bg-gray-50 space-y-1">
              {discountsEnabled && promotionOffers.length > 0 && (
                <div className="max-h-36 overflow-y-auto">
                  <PromotionOffers
                    compact
                    offers={promotionOffers}
                    onApply={applyPromotion}
                    onRemove={removePromotion}
                    disabled={!canGiveDiscount}
                    disabledReason="You don't have permission to give discounts"
                  />
                </div>
              )}
              <button
                type="button"
                onClick={() => setTotalsExpanded((v) => !v)}
                className="flex w-full items-center justify-between text-sm font-bold pt-1 border-t"
                aria-expanded={totalsExpanded}
                aria-controls="pos-totals-breakdown"
              >
                <span className="flex items-center gap-1">
                  {totalsExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  Amount Payable
                </span>
                <span className="text-blue-600">{formatCurrency(getRoundedTotal())}</span>
              </button>
              {totalsExpanded && (
                <div id="pos-totals-breakdown" className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-600">Subtotal</span>
                    <span className="font-medium">{formatCurrency(getCartTotal() - getTaxTotal())}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-600">Total Qty</span>
                    <span className="font-medium">
                      {formatQty(activeTab.cart.reduce((sum, item) => sum + item.quantity, 0))}
                    </span>
                  </div>
                  {getSaleDiscount() > 0 && (
                    <div className="flex justify-between text-xs">
                      <span className="text-green-700">
                        {getInvoicePromo() ? `Offer: ${getInvoicePromo()!.name}` : 'Invoice Discount'}
                        {!getInvoicePromo() && !autoDiscountMode && activeTab.discountType === 'percent' ? ` (${parseMoney(activeTab.discountValue)}%)` : ''}
                      </span>
                      <span className="font-medium text-green-700">−{formatCurrency(getSaleDiscount())}</span>
                    </div>
                  )}
                  {getLoyaltyDiscount() > 0 && (
                    <div className="flex justify-between text-xs">
                      <span className="text-green-700">
                        {isCashLoyalty(loyaltySettings)
                          ? 'Cashback Used'
                          : `Points Discount${loyaltyPointsToRedeem > 0 ? ` (${loyaltyPointsToRedeem.toLocaleString()} pts)` : ''}`}
                      </span>
                      <span className="font-medium text-green-700">−{formatCurrency(getLoyaltyDiscount())}</span>
                    </div>
                  )}
                  {getTaxTotal() > 0 && (
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-600">Tax</span>
                      <span className="font-medium">{formatCurrency(getTaxTotal())}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-bold pt-1 border-t">
                    <span>Amount Payable</span>
                    <span className="text-blue-600">{formatCurrency(getRoundedTotal())}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {discountsEnabled && (
                    <div className="flex min-w-0 flex-1 items-center gap-1">
                      <span className="text-xs text-gray-600 shrink-0">Discount</span>
                      {getInvoicePromo() ? (
                        <button
                          type="button"
                          onClick={() => setInvoicePromotion(null)}
                          className="ml-auto flex min-w-0 items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 hover:text-red-600"
                          title="Remove offer"
                        >
                          <Tag className="h-3 w-3 shrink-0" />
                          <span className="truncate">{getInvoicePromo()!.name}</span>
                          <X className="h-3 w-3 shrink-0" />
                        </button>
                      ) : autoDiscountMode ? (
                        <div className="ml-auto flex items-center gap-1">
                          {autoDiscountEligible(saleDiscount, getCartTotal() + getAdditionalCharges()) ? (
                            activeTab.autoDiscountApplied ? (
                              <>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  value={activeTab.autoDiscountValue || ''}
                                  onChange={(e) => updateAutoDiscountValue(e.target.value)}
                                  className={`h-7 w-16 px-1 text-right text-xs ${discountLimitError ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                                  aria-label="Applied discount amount"
                                  aria-invalid={!!discountLimitError}
                                />
                                <button
                                  type="button"
                                  onClick={() => toggleAutoDiscount(false)}
                                  className="flex h-7 w-7 items-center justify-center rounded border border-gray-300 bg-white text-gray-500 hover:border-red-300 hover:text-red-600"
                                  aria-label="Remove discount"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleAutoDiscount(true)}
                                className="flex h-7 items-center gap-1 rounded border border-dashed border-green-500 bg-green-50 px-1.5 text-[10px] font-medium text-green-700 hover:border-green-600 hover:bg-green-100"
                                aria-label="Apply discount"
                              >
                                <Tag className="h-3 w-3" />
                                Apply −{formatCurrency(computeAutoDiscount(saleDiscount, getCartTotal() + getAdditionalCharges()))}
                              </button>
                            )
                          ) : (
                            <span className="text-[10px] text-gray-400" title={describeAutoDiscount(saleDiscount)}>
                              No discount
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="ml-auto flex items-center gap-1">
                          <div className="flex overflow-hidden rounded border border-gray-300">
                            <button
                              type="button"
                              onClick={() => applyPosDiscountChange(activeTab.discountValue || '', 'amount')}
                              className={`h-7 px-1.5 text-[10px] font-medium ${
                                (activeTab.discountType || 'amount') === 'amount' ? 'bg-blue-600 text-white' : 'bg-white text-gray-600'
                              }`}
                              aria-label="Discount as amount"
                            >
                              ₹
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPosDiscountChange(activeTab.discountValue || '', 'percent')}
                              className={`h-7 px-1.5 text-[10px] font-medium ${
                                activeTab.discountType === 'percent' ? 'bg-blue-600 text-white' : 'bg-white text-gray-600'
                              }`}
                              aria-label="Discount as percent"
                            >
                              <Percent className="h-3 w-3" />
                            </button>
                          </div>
                          <Input
                            type="text"
                            inputMode="decimal"
                            placeholder={(activeTab.discountType || 'amount') === 'percent' ? '%' : '0.00'}
                            value={activeTab.discountValue || ''}
                            onChange={(e) => applyPosDiscountChange(limitDecimalInput(e.target.value))}
                            className={`h-7 w-14 px-1 text-right text-xs ${discountLimitError ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                            aria-label="Sale discount"
                            aria-invalid={!!discountLimitError}
                            title={maxSaleDiscount > 0 ? `Max discount ${formatCurrency(maxSaleDiscount)}` : undefined}
                          />
                        </div>
                      )}
                    </div>
                    )}
                    <div className={`flex min-w-0 flex-1 items-center gap-1 ${discountsEnabled ? 'border-l border-gray-200 pl-2' : ''}`}>
                      <span className="text-xs text-gray-600 shrink-0">Charges</span>
                      <Popover modal={false}>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            className="ml-auto flex h-7 min-w-16 items-center justify-end rounded border border-gray-300 bg-white px-1.5 text-xs text-gray-800 hover:border-blue-400"
                            aria-label="Additional charges"
                          >
                            {getAdditionalCharges() > 0 ? formatCurrency(getAdditionalCharges()) : '0.00'}
                          </button>
                        </PopoverTrigger>
                        <PopoverContent align="end" side="top" className="w-80">
                          <div className="mb-2 text-xs font-medium text-gray-700">Additional Charges</div>
                          <AdditionalChargeItemsInput
                            items={activeTab.additionalChargeItems || []}
                            onChange={applyPosAdditionalChargesChange}
                          />
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>
                  {discountLimitError && (
                    <p className="text-[11px] font-medium text-red-600" role="alert">
                      {discountLimitError}
                    </p>
                  )}
                  {getAdditionalCharges() > 0 && (
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-600">Additional Charges</span>
                      <span className="text-gray-600">+{formatCurrency(getAdditionalCharges())}</span>
                    </div>
                  )}
                  {getRoundOff() !== 0 && (
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>Round Off</span>
                      <span className="font-medium">
                        {getRoundOff() > 0 ? '+' : ''}
                        {formatCurrency(getRoundOff())}
                      </span>
                    </div>
                  )}
                  {loyaltySettings?.is_enabled && activeTab.selectedParty?.loyalty_excluded && (
                    <div className="flex items-center gap-1 rounded border border-dashed px-2 py-1 text-[10px] text-gray-500">
                      <Gift className="h-3 w-3" />
                      Excluded from loyalty — no earn or redeem
                    </div>
                  )}
                  {partyLoyaltyActive() && (
                    <div className="rounded border border-amber-100 bg-amber-50/80 p-2 space-y-1">
                      <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-amber-900">
                        <span className="flex items-center gap-1">
                          <Gift className="h-3 w-3" />
                          {formatLoyaltyValue(loyaltySettings, loyaltyAvailable(loyaltySettings, activeTab.selectedParty))}
                        </span>
                        {redeemPtsOpen ? (
                          <button
                            type="button"
                            aria-label="Close redeem"
                            onClick={() => {
                              setRedeemPtsOpen(false)
                              applyPosLoyaltyChange(0)
                            }}
                            className="rounded p-0.5 text-amber-700 hover:bg-amber-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        ) : (
                          loyaltyAvailable(loyaltySettings, activeTab.selectedParty) > 0 && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setRedeemPtsOpen(true)}
                              className="h-5 px-1.5 text-[10px] border-amber-300 text-amber-800 hover:bg-amber-100"
                            >
                              Redeem
                            </Button>
                          )
                        )}
                      </div>
                      {redeemPtsOpen && (
                        <Input
                          type="number"
                          autoFocus
                          min={0}
                          step={isCashLoyalty(loyaltySettings) ? 0.01 : 1}
                          max={loyaltyAvailable(loyaltySettings, activeTab.selectedParty)}
                          placeholder={isCashLoyalty(loyaltySettings) ? 'Redeem ₹' : 'Redeem pts'}
                          className="h-7 text-xs"
                          value={loyaltyPointsToRedeem || ''}
                          onChange={(e) => applyPosLoyaltyChange(parseLoyaltyRedeemInput(loyaltySettings, e.target.value))}
                        />
                      )}
                      {getLoyaltyDiscount() > 0 && (
                        <p className="text-[10px] text-green-700">
                          −{formatCurrency(getLoyaltyDiscount())} loyalty discount
                        </p>
                      )}
                      {getLoyaltyEarnEstimate() > 0 && (
                        <p className="text-[10px] text-amber-800">
                          Earn ~{formatLoyaltyValue(loyaltySettings, getLoyaltyEarnEstimate())}
                          {isCashLoyalty(loyaltySettings) ? ' cashback' : ''}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Payment - Compact */}
          {activeTab.cart.length > 0 && (
            <div className="p-2 border-t space-y-2">
              {paymentSplits.map((split, index) => {
                const usedModes = paymentSplits.map((row) => row.mode).filter((_, i) => i !== index)
                const isLastSplit = index === paymentSplits.length - 1
                return (
                  <div key={`${split.mode}-${index}`} className="flex gap-1 items-center">
                    <select
                      className="h-8 min-w-0 flex-1 text-xs rounded border border-gray-300 bg-white px-1.5"
                      value={split.mode}
                      onChange={(e) => updatePaymentSplit(index, { mode: e.target.value })}
                    >
                      {PAYMENT_METHODS.filter((method) => method.value === split.mode || (!usedModes.includes(method.value) && (method.value !== UNPAID_METHOD || paymentSplits.length === 1))).map((method) => (
                        <option key={method.value} value={method.value}>
                          {method.label}
                        </option>
                      ))}
                    </select>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Received"
                      value={splitAmountValue(index)}
                      disabled={isUnpaidMethod(split.mode)}
                      onChange={(e) => updatePaymentSplit(index, { amount: e.target.value })}
                      className="h-8 w-20 min-w-0 text-xs"
                    />
                    {paymentSplits.length > 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 w-8 p-0"
                        onClick={() => removePaymentSplit(index)}
                        aria-label="Remove payment method"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {isLastSplit && (
                      <>
                        <Button
                          variant={getBalance() <= 0.01 ? 'default' : 'outline'}
                          size="sm"
                          onClick={setFullyPaid}
                          className="h-8 px-2 text-xs"
                        >
                          Full
                        </Button>
                        {!isUnpaid && RECEIPT_PAYMENT_METHODS.length > paymentSplits.length && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 px-2 text-xs"
                            onClick={addPaymentSplit}
                          >
                            <Plus className="h-3 w-3 mr-1" />
                            Split
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                )
              })}
              <p className="text-[10px] text-gray-500 leading-tight">
                {isUnpaid
                  ? 'Sale will be saved as unpaid; full amount stays due from the customer.'
                  : paymentSplits.length === 1
                  ? `Credited to: ${getDepositHint(paymentSplits[0]?.mode || 'upi', bankAccounts)}`
                  : paymentSplits.map((split) => `${formatPaymentMethod(split.mode)} → ${getDepositHint(split.mode, bankAccounts)}`).join(' · ')}
              </p>
              <div className="flex justify-between text-xs">
                <span className="text-gray-600">Balance</span>
                <span className={`font-medium ${getBalance() > 0.01 ? 'text-orange-600' : getBalance() < -0.01 ? 'text-red-600' : 'text-green-600'}`}>
                  {Math.abs(getBalance()) <= 0.01
                    ? 'Fully paid'
                    : `${formatCurrency(Math.abs(getBalance()))} ${getBalance() > 0 ? 'due' : 'change'}`}
                </span>
              </div>
            </div>
          )}

          <div className="flex shrink-0 gap-2 border-t bg-white px-2 py-2">
            <CartHoverPopover
              label="Checkout"
              details={<Kbd keys={POS_CHECKOUT_KEYS} size="sm" />}
              className="min-w-0 flex-1"
              side="top"
              align="center"
            >
              <Button
                variant="outline"
                className="h-11 w-full min-w-0 gap-1.5 text-xs sm:h-10 sm:text-sm"
                onClick={() => handleCheckout(false)}
                disabled={activeTab.cart.length === 0}
                aria-keyshortcuts="Alt+Enter"
              >
                <CheckCircle className="h-4 w-4 shrink-0" />
                <span className="truncate">Checkout</span>
              </Button>
            </CartHoverPopover>
            <CartHoverPopover
              label="Checkout & Print"
              details={<Kbd keys={POS_CHECKOUT_PRINT_KEYS} size="sm" />}
              className="min-w-0 flex-1"
              side="top"
              align="center"
            >
              <Button
                className="h-11 w-full min-w-0 gap-1.5 text-xs sm:h-10 sm:text-sm"
                onClick={() => handleCheckout(true)}
                disabled={activeTab.cart.length === 0}
                aria-keyshortcuts="Shift+Enter"
              >
                <Printer className="h-4 w-4 shrink-0" />
                <span className="truncate">Checkout & Print</span>
              </Button>
            </CartHoverPopover>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setCartDrawerOpen(true)}
        className="z-30 flex shrink-0 items-center justify-between gap-3 border-t bg-white px-4 py-2.5 lg:hidden"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-gray-900">
          <ShoppingCart className="h-4 w-4" />
          Cart ({activeTab.cart.length})
        </span>
        <span className="text-sm font-semibold tabular-nums text-blue-600">
          {formatCurrency(activeTab.cart.length > 0 ? getRoundedTotal() : 0)}
        </span>
      </button>

      {/* Draft Save Modal - Compact */}
      {showDraftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-lg shadow-xl p-4 w-80">
            <h3 className="font-semibold text-gray-900 mb-3">Save as Draft</h3>
            <Input
              placeholder="Draft title..."
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              className="mb-3 h-9 text-sm"
            />
            <div className="flex gap-2">
              <Button onClick={handleSaveDraft} className="flex-1 h-8 text-sm">
                Save
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setShowDraftModal(false)
                  setDraftTitle('')
                }}
                className="flex-1 h-8 text-sm"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Checkout without a customer: ask for details, walk-in only as fallback */}
      {checkoutPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="font-semibold text-gray-900">Customer details</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={closeCheckoutCustomerPrompt}
                className="h-7 w-7 p-0 text-gray-500"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <p className="mb-3 text-xs text-gray-500">
              Add the customer's details for this bill.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void submitCheckoutCustomer()
              }}
              className="space-y-2"
            >
              <Input
                autoFocus
                type="tel"
                placeholder="Mobile number *"
                value={promptPhone}
                onChange={(e) => setPromptPhone(e.target.value)}
                className="h-9 text-sm"
              />
              <Input
                placeholder="Customer name"
                value={promptName}
                onChange={(e) => setPromptName(e.target.value)}
                className="h-9 text-sm"
              />
              {promptSuggestions.length > 0 && (
                <div className="max-h-40 overflow-y-auto rounded border">
                  {promptSuggestions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => checkoutWithParty(p)}
                      className="w-full border-b px-2 py-1.5 text-left last:border-0 hover:bg-blue-50"
                    >
                      <p className="text-xs font-medium text-gray-900">{p.name}</p>
                      <p className="text-xs text-gray-500">{p.phone || '—'}</p>
                    </button>
                  ))}
                </div>
              )}
              <Button type="submit" className="h-9 w-full text-sm" disabled={promptBusy || !promptPhone.trim()}>
                {promptBusy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                {checkoutPrompt.shouldPrint ? 'Save & Checkout & Print' : 'Save & Checkout'}
              </Button>
            </form>
            <div className="mt-3 border-t pt-3 text-center">
              <p className="mb-1.5 text-xs text-gray-500">Customer didn't share details?</p>
              <Button
                variant="outline"
                onClick={() => { void checkoutAsWalkIn() }}
                disabled={promptBusy}
                className="h-8 w-full text-sm"
              >
                Use Walk-in Customer
              </Button>
            </div>
          </div>
        </div>
      )}

      <AttendanceReminderDialog />

      {linkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-semibold text-gray-900">Add customer &amp; link card</h3>
              <button onClick={() => setLinkModalOpen(false)} aria-label="Close">
                <X className="h-4 w-4 text-gray-500" />
              </button>
            </div>
            <div className="space-y-3">
              <LoyaltyCardAssignField
                compact
                mode={linkCardMode}
                onModeChange={(m) => {
                  setLinkCardMode(m)
                  setLinkModalError('')
                }}
                value={linkCardInput}
                onChange={setLinkCardInput}
                inputId="pos-link-card-number"
                label={
                  <>
                    Loyalty card number{' '}
                    {linkCardMode === 'scan' && <span className="text-gray-400">(optional)</span>}
                  </>
                }
              />
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">Name</label>
                <Input
                  value={linkNameInput}
                  onChange={(e) => setLinkNameInput(e.target.value)}
                  placeholder="Customer name"
                  className="h-9 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">
                  Mobile number <span className="text-red-500">*</span>
                </label>
                <Input
                  type="tel"
                  value={linkPhoneInput}
                  onChange={(e) => setLinkPhoneInput(e.target.value)}
                  placeholder="98765 43210"
                  className="h-9 text-sm"
                />
              </div>
              {linkModalError && <p className="text-xs text-red-600">{linkModalError}</p>}
              {linkAsk && (
                <div className="rounded border border-blue-200 bg-blue-50 px-2.5 py-2 space-y-1.5">
                  <p className="text-xs text-blue-800">
                    Customer <b>{linkAsk.party.name}</b> already exists with this mobile.
                    {linkAsk.cardNum
                      ? ` Link card ${linkAsk.cardNum} to them?`
                      : linkAsk.autoAssign
                        ? ' Assign them the next available card?'
                        : ' Select them?'}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      className="h-6 px-2 text-xs"
                      onClick={async () => {
                        if (linkAsk.cardId && linkAsk.cardNum) {
                          await linkCardToParty(linkAsk.cardId, linkAsk.cardNum, linkAsk.party)
                        } else if (linkAsk.autoAssign) {
                          await autoAssignCardToParty(linkAsk.party)
                          finishLinkFlow(linkAsk.party)
                        } else {
                          finishLinkFlow(linkAsk.party)
                        }
                      }}
                    >
                      {linkAsk.cardNum || linkAsk.autoAssign ? 'Link & select' : 'Select'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-xs"
                      onClick={() => setLinkAsk(null)}
                    >
                      Back
                    </Button>
                  </div>
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setLinkModalOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={submitLinkCustomer} disabled={linkModalBusy}>
                {linkModalBusy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Save &amp; select
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
    </KeyboardShortcutsProvider>
  )
}
