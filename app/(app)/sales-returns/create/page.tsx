'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { topLevelCategories, type ProductCategoryRow } from '@/lib/productCategories'
import { apiFetch } from '@/hooks/useAuth'
import DashboardLayout from '@/components/layout/DashboardLayout'
import PageSkeleton, { FormPageSkeleton } from '@/components/layout/PageSkeleton'
import PageHeader from '@/components/layout/PageHeader'
import PageActionBar from '@/components/layout/PageActionBar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn, formatCurrency } from '@/lib/utils'
import { Plus, Trash2, Loader2, Save, Search, Barcode, X, Package } from 'lucide-react'
import { FieldError } from '@/components/ui/field-error'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { ProductSearchSelect, type ProductSearchResult } from '@/components/ProductSearchSelect'
import { AdditionalChargeItemsInput } from '@/components/AdditionalChargeItemsInput'
import {
  type AdditionalChargeItem,
  hydrateAdditionalCharges,
  sanitizeAdditionalChargeItems,
  sumAdditionalChargeItems,
} from '@/lib/additionalCharges'
import { useFormErrors } from '@/hooks/useFormErrors'
import { notifyError } from '@/lib/notify'
import { linePayableTotal, productSaleUnitPrice, productTaxRate, isProductGstEnabled } from '@/lib/numbers'

interface Party {
  id: string
  name: string
  phone: string
  gstin: string
  state: string
  party_type: string
}

interface Invoice {
  id: string
  invoice_number: string
  party_id: string
  party?: { name: string }
  date: string
  total_amount: number
  amount_paid: number
  items: InvoiceItem[]
}

interface InvoiceItem {
  id: string
  product_id: string
  product: {
    id: string
    name: string
    sale_price: number
    tax_rate: number
    unit: string
  }
  description: string
  quantity: number
  unit_price: number
  tax_rate: number
  total: number
}

const PRODUCT_MODAL_PAGE_SIZE = 25

interface Product {
  id: string
  name: string
  sku: string
  item_code: string
  plu?: string
  hsn_code: string
  sale_price: number
  sale_price_with_tax?: boolean
  tax_rate: number
  gst_enabled?: boolean
  unit: string
  stock_qty: number
  category: string
}

interface SalesReturnItem {
  product_id: string
  description: string
  quantity: number
  unit_price: number
  tax_rate: number
  unit: string
  total: number
  reason: string
}

export default function CreateSalesReturnPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editId = searchParams.get('id')
  const invoiceParam = searchParams.get('invoice_id')
  const {
    fieldErrors,
    clearFieldError,
    setError,
    handleApiError,
    showErrorToast,
  } = useFormErrors()

  const [parties, setParties] = useState<Party[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [filteredInvoices, setFilteredInvoices] = useState<Invoice[]>([])
  const [modalProducts, setModalProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [returnNumber, setReturnNumber] = useState('')
  const [partyId, setPartyId] = useState('')
  const [invoiceId, setInvoiceId] = useState('')
  const [invoiceSearch, setInvoiceSearch] = useState('')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [reason, setReason] = useState('')
  const [refundMode, setRefundMode] = useState('cash')
  const [notes, setNotes] = useState('')
  const [deductionItems, setDeductionItems] = useState<AdditionalChargeItem[]>([])
  const [items, setItems] = useState<SalesReturnItem[]>([
    { product_id: '', description: '', quantity: 1, unit_price: 0, tax_rate: 0, unit: 'PCS', total: 0, reason: '' }
  ])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showProductModal, setShowProductModal] = useState(false)
  const [productSearch, setProductSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [modalPage, setModalPage] = useState(1)
  const [modalTotal, setModalTotal] = useState(0)
  const [modalLoading, setModalLoading] = useState(false)
  const [debouncedProductSearch, setDebouncedProductSearch] = useState('')
  const modalFetchSeqRef = useRef(0)
  const categoriesLoadedRef = useRef(false)
  const [showInvoiceDropdown, setShowInvoiceDropdown] = useState(false)
  const invoiceDropdownRef = useRef<HTMLDivElement>(null)
  const [settleInvoiceId, setSettleInvoiceId] = useState('')
  const [settleInvoiceSearch, setSettleInvoiceSearch] = useState('')
  const [showSettleDropdown, setShowSettleDropdown] = useState(false)
  const settleDropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetchData()
    if (editId) {
      fetchSalesReturn()
    }
    if (invoiceParam) {
      setInvoiceId(invoiceParam)
      loadInvoiceItems(invoiceParam)
    }
  }, [editId, invoiceParam])

  useEffect(() => {
    filterInvoices()
  }, [invoiceSearch, invoices, partyId])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedProductSearch(productSearch), 300)
    return () => clearTimeout(t)
  }, [productSearch])

  useEffect(() => {
    if (!showProductModal) return
    fetchModalProducts(1)
    if (!categoriesLoadedRef.current) {
      categoriesLoadedRef.current = true
      void (async () => {
        try {
          const res = await apiFetch('/categories')
          if (!res.ok) return
          const data = await res.json()
          const list = Array.isArray(data) ? data : data.categories || []
          setCategories(
            topLevelCategories(list as ProductCategoryRow[])
              .filter((c) => c.is_active !== false)
              .map((c) => c.name)
          )
        } catch {
          /* keep the category filter empty on failure */
        }
      })()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showProductModal, debouncedProductSearch, selectedCategory])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (invoiceDropdownRef.current && !invoiceDropdownRef.current.contains(event.target as Node)) {
        setShowInvoiceDropdown(false)
      }
      if (settleDropdownRef.current && !settleDropdownRef.current.contains(event.target as Node)) {
        setShowSettleDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const fetchData = async () => {
    try {
      const [partiesRes, invoicesRes, returnsRes] = await Promise.all([
        apiFetch('/parties?party_type=customer'),
        apiFetch('/invoices'),
        apiFetch('/sales-returns'),
      ])
      if (partiesRes.ok) {
        const data = await partiesRes.json()
        setParties(Array.isArray(data) ? data : data.data || [])
      }
      if (invoicesRes.ok) {
        const data = await invoicesRes.json()
        setInvoices(Array.isArray(data) ? data : data.data || [])
      }
      if (!editId && returnsRes.ok) {
        const data = await returnsRes.json()
        const returns = Array.isArray(data) ? data : data.data || []
        setReturnNumber(`SR-${String(returns.length + 1).padStart(4, '0')}`)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const filterInvoices = () => {
    let filtered = invoices
    if (partyId) {
      filtered = filtered.filter(inv => inv.party_id === partyId)
    }
    if (invoiceSearch) {
      const search = invoiceSearch.toLowerCase()
      filtered = filtered.filter(inv => 
        inv.invoice_number.toLowerCase().includes(search) ||
        inv.party?.name?.toLowerCase().includes(search)
      )
    }
    setFilteredInvoices(filtered)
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
      const res = await apiFetch(`/products?${params.toString()}`)
      if (!res.ok || seq !== modalFetchSeqRef.current) return
      const data = await res.json()
      const list: Product[] = Array.isArray(data) ? data : data.products || []
      setModalProducts(list)
      setModalTotal(typeof data.total === 'number' ? data.total : list.length)
      setModalPage(page)
    } catch (err) {
      console.error(err)
    } finally {
      if (seq === modalFetchSeqRef.current) setModalLoading(false)
    }
  }

  const fetchSalesReturn = async () => {
    try {
      setLoading(true)
      const res = await apiFetch(`/sales-returns/${editId}`)
      if (res.ok) {
        const data = await res.json()
        setReturnNumber(data.return_number)
        setPartyId(data.party_id)
        setInvoiceId(data.invoice_id || '')
        setSettleInvoiceId(data.settle_invoice_id || '')
        setSettleInvoiceSearch(data.settle_invoice?.invoice_number || '')
        setDate(data.date.split('T')[0])
        setReason(data.reason || '')
        setRefundMode(data.refund_mode || 'cash')
        setNotes(data.notes || '')
        setDeductionItems(hydrateAdditionalCharges(data.deduction_items, Number(data.deduction_total) || 0))
        setItems(data.items.map((item: SalesReturnItem) => ({
          product_id: item.product_id,
          description: item.description || '',
          quantity: item.quantity,
          unit_price: item.unit_price,
          tax_rate: item.tax_rate,
          unit: item.unit || 'PCS',
          total: item.total,
          reason: item.reason || ''
        })))
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const loadInvoiceItems = async (invoiceId: string) => {
    try {
      const res = await apiFetch(`/invoices/${invoiceId}`)
      if (res.ok) {
        const invoice = await res.json()
        setPartyId(invoice.party_id || '')
        setItems(invoice.items.map((item: InvoiceItem) => ({
          product_id: item.product_id,
          description: item.description || item.product?.name || '',
          quantity: item.quantity,
          unit_price: item.unit_price,
          tax_rate: item.tax_rate,
          unit: item.product?.unit || 'PCS',
          total: item.total,
          reason: ''
        })))
      }
    } catch (err) {
      console.error(err)
    }
  }

  const addProductToReturn = (product: Product) => {
    const gstEnabled = isProductGstEnabled(product)
    const taxRate = productTaxRate(product)
    const unitPrice = productSaleUnitPrice(product)
    const newItem: SalesReturnItem = {
      product_id: product.id,
      description: product.name,
      quantity: 1,
      unit_price: unitPrice,
      tax_rate: taxRate,
      unit: product.unit,
      total: linePayableTotal(
        product.sale_price,
        1,
        taxRate,
        gstEnabled ? (product.sale_price_with_tax ?? true) : false
      ),
      reason: ''
    }
    setItems([...items, newItem])
    setShowProductModal(false)
    setProductSearch('')
  }

  const handleItemCodeScan = async (code: string) => {
    try {
      const res = await apiFetch(`/products?per_page=20&search=${encodeURIComponent(code)}`)
      if (!res.ok) {
        notifyError('Failed to search products')
        return
      }
      const data = await res.json()
      const list: Product[] = Array.isArray(data) ? data : data.products || []
      const product = list.find((p) => p.item_code === code || p.plu === code)
      if (product) {
        addProductToReturn(product)
      } else {
        notifyError('Product not found with this item code')
      }
    } catch {
      notifyError('Failed to search products')
    }
  }

  const selectProduct = (index: number, product: ProductSearchResult) => {
    clearFieldError('items')
    const gstEnabled = isProductGstEnabled(product)
    const taxRate = productTaxRate(product)
    const unitPrice = productSaleUnitPrice(product)
    const newItems = [...items]
    const item = { ...newItems[index] }
    item.product_id = product.id
    item.description = product.name
    item.unit_price = unitPrice
    item.tax_rate = taxRate
    item.unit = product.unit || 'PCS'
    const taxAmount = item.unit_price * item.quantity * (item.tax_rate / 100)
    item.total = item.unit_price * item.quantity + taxAmount
    newItems[index] = item
    setItems(newItems)
  }

  const handlePartyChange = (value: string) => {
    clearFieldError('party_id')
    setPartyId(value)
    setInvoiceId('')
    setInvoiceSearch('')
    setSettleInvoiceId('')
    setSettleInvoiceSearch('')
  }

  const handleInvoiceSelect = (invoice: Invoice) => {
    setInvoiceId(invoice.id)
    setInvoiceSearch(invoice.invoice_number)
    setShowInvoiceDropdown(false)
    loadInvoiceItems(invoice.id)
  }

  const addItem = () => {
    setItems([...items, { product_id: '', description: '', quantity: 1, unit_price: 0, tax_rate: 0, unit: 'PCS', total: 0, reason: '' }])
  }

  const removeItem = (index: number) => {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== index))
    }
  }

  const updateItem = (index: number, field: keyof SalesReturnItem, value: string | number) => {
    if (field === 'product_id') clearFieldError('items')
    const newItems = [...items]
    ;(newItems[index] as any)[field] = value

    if (field === 'product_id' || field === 'quantity' || field === 'unit_price' || field === 'tax_rate') {
      const item = newItems[index]
      // unit_price is always tax-exclusive after product selection / edits
      const taxAmount = item.unit_price * item.quantity * (item.tax_rate / 100)
      item.total = item.unit_price * item.quantity + taxAmount
    }

    setItems(newItems)
  }

  const calculateTotal = () => {
    return items.reduce((sum, item) => sum + item.total, 0)
  }

  const deductionTotal = sumAdditionalChargeItems(deductionItems)
  const netRefund = Math.max(0, calculateTotal() - deductionTotal)

  const filteredSettleInvoices = invoices.filter((inv) => {
    if (partyId && inv.party_id !== partyId) return false
    if (!settleInvoiceSearch || settleInvoiceId === inv.id) return true
    const search = settleInvoiceSearch.toLowerCase()
    return inv.invoice_number.toLowerCase().includes(search) ||
      inv.party?.name?.toLowerCase().includes(search)
  })

  const handleSave = async () => {
    if (!partyId) {
      setError('party_id', 'Please select a party')
      showErrorToast('Please fill in all required fields')
      return
    }
    if (items.some(item => !item.product_id)) {
      setError('items', 'Please select a product for each item')
      showErrorToast('Please fill in all required fields')
      return
    }
    if (deductionTotal > calculateTotal()) {
      setError('deduction_items', 'Deductions cannot exceed the return amount')
      showErrorToast('Deductions cannot exceed the return amount')
      return
    }

    setSaving(true)
    try {
      const payload = {
        party_id: partyId,
        invoice_id: invoiceId || null,
        settle_invoice_id: refundMode === 'credit_note' ? (settleInvoiceId || null) : null,
        date: new Date(date).toISOString(),
        reason: reason,
        refund_mode: refundMode,
        notes: notes,
        deduction_items: sanitizeAdditionalChargeItems(deductionItems),
        items: items.map(item => ({
          product_id: item.product_id,
          quantity: item.quantity,
          unit_price: item.unit_price,
          tax_rate: item.tax_rate,
          reason: item.reason
        }))
      }

      const url = editId ? `/sales-returns/${editId}` : '/sales-returns'
      const method = editId ? 'PUT' : 'POST'

      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      if (res.ok) {
        router.push('/sales-returns')
      } else {
        await handleApiError(res)
      }
    } catch (err) {
      console.error(err)
      showErrorToast('Failed to save sales return')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <DashboardLayout>
        <FormPageSkeleton />
      </DashboardLayout>
    )
  }

  return (
    <DashboardLayout>
      <div className="space-y-4 pb-2">
        <PageHeader
          title={editId ? 'Edit Sales Return' : 'New Sales Return'}
          backHref="/sales-returns"
          actions={
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              {saving ? 'Saving...' : 'Save'}
            </Button>
          }
        />

        <div className="space-y-4">
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Basic Information</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 md:grid-cols-3">
                  <div>
                    <Label htmlFor="returnNumber">Sales Return #</Label>
                    <Input
                      id="returnNumber"
                      value={returnNumber}
                      readOnly
                      className="bg-gray-50"
                    />
                  </div>
                  <div>
                    <Label>Party Name *</Label>
                    <SearchableSelect
                      value={partyId}
                      onValueChange={handlePartyChange}
                      options={parties.map((party) => ({ value: party.id, label: party.name }))}
                      placeholder="Select Party"
                      searchPlaceholder="Search parties..."
                      emptyMessage="No parties found"
                      clearable
                      className={cn('mt-1 h-10 w-full', fieldErrors.party_id && 'border-red-500')}
                    />
                    <FieldError message={fieldErrors.party_id} />
                  </div>
                  <div className="relative" ref={invoiceDropdownRef}>
                    <Label htmlFor="invoice">Invoice (Optional)</Label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                      <Input
                        id="invoice"
                        placeholder="Search invoice..."
                        className="pl-10"
                        value={invoiceSearch}
                        onChange={(e) => {
                          setInvoiceSearch(e.target.value)
                          setShowInvoiceDropdown(true)
                        }}
                        onFocus={() => setShowInvoiceDropdown(true)}
                      />
                    </div>
                    {showInvoiceDropdown && filteredInvoices.length > 0 && (
                      <div className="absolute z-10 mt-1 w-full rounded-md border bg-white shadow-lg max-h-60 overflow-auto">
                        {filteredInvoices.map((invoice) => (
                          <div
                            key={invoice.id}
                            className="flex items-center justify-between px-3 py-2 hover:bg-gray-100 cursor-pointer"
                            onClick={() => handleInvoiceSelect(invoice)}
                          >
                            <div>
                              <div className="font-medium">{invoice.invoice_number}</div>
                              <div className="text-sm text-gray-500">{invoice.party?.name}</div>
                            </div>
                            <div className="text-sm text-gray-600">{formatCurrency(invoice.total_amount)}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <Label htmlFor="date">Date *</Label>
                    <Input
                      id="date"
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="refundMode">Refund Mode</Label>
                    <select
                      id="refundMode"
                      value={refundMode}
                      onChange={(e) => {
                        setRefundMode(e.target.value)
                        if (e.target.value !== 'credit_note') {
                          setSettleInvoiceId('')
                          setSettleInvoiceSearch('')
                        }
                      }}
                      className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3"
                    >
                      <option value="cash">Cash</option>
                      <option value="bank">Bank</option>
                      <option value="upi">UPI</option>
                      <option value="credit_note">Credit Note</option>
                    </select>
                  </div>
                  {refundMode === 'credit_note' && (
                    <div className="relative md:col-span-2" ref={settleDropdownRef}>
                      <Label htmlFor="settleInvoice">Apply Credit To Invoice (Optional)</Label>
                      <p className="mb-1 text-xs text-gray-500">
                        The credit settles this invoice's outstanding instead of the source invoice — use it for exchanges.
                      </p>
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                        <Input
                          id="settleInvoice"
                          placeholder="Search invoice..."
                          className="pl-10"
                          value={settleInvoiceSearch}
                          onChange={(e) => {
                            setSettleInvoiceSearch(e.target.value)
                            setSettleInvoiceId('')
                            setShowSettleDropdown(true)
                          }}
                          onFocus={() => setShowSettleDropdown(true)}
                        />
                      </div>
                      {showSettleDropdown && filteredSettleInvoices.length > 0 && (
                        <div className="absolute z-10 mt-1 w-full rounded-md border bg-white shadow-lg max-h-60 overflow-auto">
                          {filteredSettleInvoices.map((invoice) => (
                            <div
                              key={invoice.id}
                              className="flex items-center justify-between px-3 py-2 hover:bg-gray-100 cursor-pointer"
                              onClick={() => {
                                setSettleInvoiceId(invoice.id)
                                setSettleInvoiceSearch(invoice.invoice_number)
                                setShowSettleDropdown(false)
                              }}
                            >
                              <div>
                                <div className="font-medium">{invoice.invoice_number}</div>
                                <div className="text-sm text-gray-500">{invoice.party?.name}</div>
                              </div>
                              <div className="text-sm text-gray-600">
                                {formatCurrency(invoice.total_amount)}
                                {(invoice.total_amount - invoice.amount_paid) > 0.009 && (
                                  <span className="ml-2 text-xs text-orange-600">
                                    due {formatCurrency(invoice.total_amount - invoice.amount_paid)}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <Label>Additional Deductions</Label>
                  <p className="mb-2 text-xs text-gray-500">
                    Amounts withheld from the refund (e.g. restocking fee, damage charges).
                  </p>
                  <AdditionalChargeItemsInput
                    items={deductionItems}
                    onChange={(items) => {
                      clearFieldError('deduction_items')
                      setDeductionItems(items)
                    }}
                    addLabel="Add Deduction"
                    labelPlaceholder="Label (e.g. Restocking fee)"
                  />
                  <FieldError message={fieldErrors.deduction_items} />
                </div>
                <div>
                  <Label htmlFor="reason">Reason</Label>
                  <Input
                    id="reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason for return"
                  />
                </div>
                <div>
                  <Label htmlFor="notes">Notes</Label>
                  <textarea
                    id="notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
                    placeholder="Additional notes"
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Items</CardTitle>
              </CardHeader>
              <CardContent>
                <FieldError message={fieldErrors.items} />
                <div className="space-y-4">
                  {items.map((item, index) => (
                    <div key={index} className="rounded-lg border p-4 space-y-3">
                      <div className="flex justify-between items-start gap-2">
                        <div className="flex-1">
                          <Label>Product *</Label>
                          <div className="flex gap-2 mt-1">
                            <ProductSearchSelect
                              value={item.product_id}
                              label={item.description}
                              priceField="sale_price"
                              placeholder="Search product by name, SKU, item code..."
                              onSelect={(product) => selectProduct(index, product)}
                              onClear={() => updateItem(index, 'product_id', '')}
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              onClick={() => setShowProductModal(true)}
                              title="Search Products"
                            >
                              <Search className="h-4 w-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              onClick={() => {
                                const barcode = prompt('Enter item code:')
                                if (barcode) handleItemCodeScan(barcode)
                              }}
                              title="Scan item code"
                            >
                              <Barcode className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                        {items.length > 1 && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removeItem(index)}
                            className="text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                      <div className="grid gap-4 md:grid-cols-5">
                        <div>
                          <Label>Quantity</Label>
                          <Input
                            type="number"
                            value={item.quantity}
                            onChange={(e) => updateItem(index, 'quantity', parseFloat(e.target.value) || 0)}
                            min="0"
                            step="0.01"
                          />
                        </div>
                        <div>
                          <Label>Unit</Label>
                          <Input
                            value={item.unit}
                            onChange={(e) => updateItem(index, 'unit', e.target.value)}
                          className="bg-gray-50"
                          readOnly
                          disabled
                          placeholder="PCS"
                          />
                        </div>
                        <div>
                          <Label>Unit Price</Label>
                          <Input
                            type="number"
                            value={item.unit_price}
                            onChange={(e) => updateItem(index, 'unit_price', parseFloat(e.target.value) || 0)}
                            min="0"
                            step="0.01"
                          />
                        </div>
                        <div>
                          <Label>Tax Rate (%)</Label>
                          <Input
                            type="number"
                            value={item.tax_rate}
                            onChange={(e) => updateItem(index, 'tax_rate', parseFloat(e.target.value) || 0)}
                            min="0"
                            step="0.01"
                          />
                        </div>
                        <div>
                          <Label>Total</Label>
                          <Input
                            value={formatCurrency(item.total)}
                            readOnly
                            className="bg-gray-50"
                          />
                        </div>
                      </div>
                      <div>
                        <Label>Item Reason</Label>
                        <Input
                          value={item.reason}
                          onChange={(e) => updateItem(index, 'reason', e.target.value)}
                          placeholder="Reason for returning this item"
                        />
                      </div>
                    </div>
                  ))}
                  <Button variant="outline" onClick={addItem} className="w-full">
                    <Plus className="mr-2 h-4 w-4" /> Add Item
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-600">Total Items</span>
                  <span className="font-medium">{items.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Total Amount</span>
                  <span className="font-medium">{formatCurrency(calculateTotal())}</span>
                </div>
                {deductionTotal > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">Deductions</span>
                    <span className="font-medium text-red-600">-{formatCurrency(deductionTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-600">Refund Amount</span>
                  <span className="font-bold text-lg">{formatCurrency(netRefund)}</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Product Search Modal */}
        {showProductModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="w-full max-w-2xl rounded-lg bg-white p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-lg font-semibold">Select Product</h3>
                <Button variant="ghost" size="icon" onClick={() => setShowProductModal(false)}>
                  <X className="h-5 w-5" />
                </Button>
              </div>
              <div className="mb-4 space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <Input
                    placeholder="Search products by name, SKU, item code, or HSN code..."
                    className="pl-10"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                  />
                </div>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3"
                >
                  <option value="">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="table-scroll max-h-96">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-white">
                    <tr className="border-b">
                      <th className="pb-2 text-left font-medium">Product</th>
                      <th className="pb-2 text-left font-medium">SKU</th>
                      <th className="pb-2 text-right font-medium">Price</th>
                      <th className="pb-2 text-right font-medium">Stock</th>
                      <th className="pb-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {modalProducts.map((product) => (
                      <tr key={product.id} className="border-b hover:bg-gray-50">
                        <td className="py-2">
                          <div className="font-medium">{product.name}</div>
                          <div className="text-xs text-gray-500">{product.hsn_code}</div>
                        </td>
                        <td className="py-2 text-gray-600">{product.sku || '-'}</td>
                        <td className="py-2 text-right font-medium">{formatCurrency(product.sale_price)}</td>
                        <td className="py-2 text-right">{product.stock_qty}</td>
                        <td className="py-2 text-right">
                          <Button
                            size="sm"
                            onClick={() => addProductToReturn(product)}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {modalLoading && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-gray-500">
                          <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                          Loading items...
                        </td>
                      </tr>
                    )}
                    {!modalLoading && modalProducts.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-gray-500">
                          No products found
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
            </div>
          </div>
        )}

        <PageActionBar>
          <Button type="button" variant="outline" onClick={() => router.push('/sales-returns')}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </PageActionBar>
      </div>
    </DashboardLayout>
  )
}
