'use client'

import { can } from '@/lib/permissions'
import Allow from '@/components/Allow'
import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import { isSuperAdmin } from '@/lib/roles'
import { useDiscount } from '@/hooks/useDiscount'
import DashboardLayout from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/button'
import { StatusBadge, type StatusBadgeTone } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import { Plus, MoreVertical, Trash2, Search, X, CreditCard } from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import { DEFAULT_PAGE_SIZE } from '@/hooks/usePagination'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { useCancelReasonDialog } from '@/hooks/useCancelReasonDialog'
import PaginationControls from '@/components/ui/pagination-controls'
import { FieldError } from '@/components/ui/field-error'
import { useFormErrors } from '@/hooks/useFormErrors'
import { Skeleton } from '@/components/ui/skeleton'
import { useBankAccounts } from '@/hooks/useBankAccounts'
import { usePaymentMethodMappings } from '@/hooks/usePaymentMethodMappings'
import { RECEIPT_PAYMENT_METHODS as PAYMENT_METHODS, formatPaymentMethod, isInitialInvestmentMethod } from '@/lib/paymentSplits'
import BrandLoader from '@/components/BrandLoader'

interface Payment {
  id: string
  amount_received: number
  payment_in_discount: number
  payment_in_number: string
  mode: string
  date: string
  reference: string
  notes: string
  status?: string
  cancel_reason?: string
  invoice?: {
    id: string
    invoice_number: string
    is_pos?: boolean
  }
  customer?: {
    id: string
    name: string
  }
  party?: {
    id: string
    name: string
  }
}

interface Party {
  id: string
  name: string
  party_type: string
}

const emptyForm = () => ({
  party_id: '',
  amount_received: '',
  payment_in_discount: '0',
  payment_in_number: '',
  mode: '',
  bank_account_id: '',
  date: new Date().toISOString().split('T')[0],
  notes: '',
})

export default function PaymentsPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { confirm, confirmDialog } = useConfirmDialog()
  const { requestCancelReason, cancelReasonDialog } = useCancelReasonDialog()
  const { user } = useAuth()
  const canDelete = can(user, 'payments.delete')
  const { isDiscountEnabled } = useDiscount()
  const { accounts: bankAccounts, loading: bankAccountsLoading } = useBankAccounts()
  const { getDepositHint } = usePaymentMethodMappings()
  const {
    fieldErrors,
    clearErrors,
    clearFieldError,
    setError,
    validateRequired,
    handleApiError,
    showErrorToast,
    showSuccessToast,
  } = useFormErrors()
  const [payments, setPayments] = useState<Payment[]>([])
  const [parties, setParties] = useState<Party[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [formData, setFormData] = useState(emptyForm)
  const [selectedPayments, setSelectedPayments] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [partyFilter, setPartyFilter] = useState('all')
  const [modeFilter, setModeFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const pageSize = DEFAULT_PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  useEffect(() => {
    fetchPayments()
  }, [debouncedSearch, partyFilter, modeFilter, dateFrom, dateTo, page])

  useEffect(() => {
    fetchParties()
  }, [])

  // Debounce the search box so each keystroke doesn't hit the API.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(1)
      setSelectedPayments(new Set())
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  const getPartyName = (payment: Payment) => {
    if (payment.party) return payment.party.name
    if (payment.customer) return payment.customer.name
    return '-'
  }

  const resetPageAndSelection = () => {
    setPage(1)
    setSelectedPayments(new Set())
  }

  const fetchPayments = async () => {
    try {
      const params = new URLSearchParams()
      if (partyFilter !== 'all') params.append('party_id', partyFilter)
      if (modeFilter !== 'all') params.append('mode', modeFilter)
      if (dateFrom) params.append('from', dateFrom)
      if (dateTo) params.append('to', dateTo)
      if (debouncedSearch) params.append('search', debouncedSearch)
      params.append('page', String(page))
      params.append('per_page', String(pageSize))
      const res = await apiFetch(`/payments?${params.toString()}`)
      if (res.ok) {
        const data = await res.json()
        const rows: Payment[] = Array.isArray(data) ? data : data?.payments ?? []
        // The current page may no longer exist after deletions or filter changes.
        const maxPage = Math.max(1, Math.ceil((data.total ?? rows.length) / pageSize))
        if (page > maxPage) {
          setPage(maxPage)
          return
        }
        setPayments(rows)
        setTotal(data.total ?? rows.length)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const fetchParties = async () => {
    try {
      const res = await apiFetch('/parties?party_type=customer')
      if (res.ok) {
        const data = await res.json()
        const list: Party[] = Array.isArray(data) ? data : []
        // When arriving from the parties page, the preselected party may not be
        // a customer — fetch it so it still appears in the dropdown.
        const preselectId = searchParams.get('party_id')
        if (preselectId && !list.some((p) => p.id === preselectId)) {
          const partyRes = await apiFetch(`/parties/${preselectId}`)
          if (partyRes.ok) {
            const party = await partyRes.json()
            if (party?.id) {
              list.unshift({ id: party.id, name: party.name, party_type: party.party_type })
            }
          }
        }
        setParties(list)
      }
    } catch (err) {
      console.error(err)
    }
  }

  const resetForm = () => {
    setFormData(emptyForm())
    clearErrors()
  }

  const handleDialogOpenChange = (open: boolean) => {
    setDialogOpen(open)
    if (!open) {
      resetForm()
      return
    }
    void fetchNextPaymentNumber()
  }

  const fetchNextPaymentNumber = async () => {
    try {
      const res = await apiFetch('/payments/next-number')
      if (!res.ok) return
      const data = await res.json()
      const nextNumber = typeof data?.payment_in_number === 'string' ? data.payment_in_number : ''
      if (!nextNumber) return
      setFormData((prev) =>
        prev.payment_in_number.trim() ? prev : { ...prev, payment_in_number: nextNumber }
      )
    } catch (err) {
      console.error(err)
    }
  }

  const autoCreateHandled = useRef(false)
  useEffect(() => {
    if (autoCreateHandled.current) return
    if (searchParams.get('create') !== 'true') return
    autoCreateHandled.current = true
    const partyId = searchParams.get('party_id')
    if (partyId) {
      setFormData((prev) => ({ ...prev, party_id: partyId }))
      void (async () => {
        try {
          const res = await apiFetch(`/parties/${partyId}`)
          if (res.ok) {
            const party = await res.json()
            if (party?.id) {
              setParties((prev) =>
                prev.some((p) => p.id === party.id)
                  ? prev
                  : [{ id: party.id, name: party.name, party_type: party.party_type }, ...prev]
              )
            }
          }
        } catch (err) {
          console.error(err)
        }
      })()
    }
    handleDialogOpenChange(true)
    router.replace('/payments', { scroll: false })
  }, [searchParams, router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (
      !validateRequired(formData, {
        party_id: 'Party',
        amount_received: 'Amount received',
        mode: 'Payment mode',
        date: 'Payment date',
      })
    ) {
      return
    }

    const amountReceived = parseFloat(formData.amount_received)
    const discount = parseFloat(formData.payment_in_discount || '0')
    if (Number.isNaN(amountReceived) || amountReceived <= 0) {
      setError('amount_received', 'Amount received must be greater than 0')
      showErrorToast('Amount received must be greater than 0', 'Invalid amount')
      return
    }
    if (Number.isNaN(discount) || discount < 0) {
      setError('payment_in_discount', 'Discount cannot be negative')
      showErrorToast('Discount cannot be negative', 'Invalid discount')
      return
    }

    setSubmitting(true)
    try {
      const res = await apiFetch('/payments', {
        method: 'POST',
        body: JSON.stringify({
          party_id: formData.party_id,
          amount_received: amountReceived,
          payment_in_discount: isDiscountEnabled ? discount : 0,
          payment_in_number: formData.payment_in_number,
          mode: formData.mode,
          bank_account_id: formData.bank_account_id || null,
          date: new Date(formData.date).toISOString(),
          notes: formData.notes,
        }),
      })
      if (res.ok) {
        showSuccessToast('Payment created successfully')
        handleDialogOpenChange(false)
        fetchPayments()
      } else {
        await handleApiError(res)
      }
    } catch (err) {
      console.error(err)
      showErrorToast('Failed to create payment. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const getModeIcon = (mode: string) => {
    const tones: Record<string, StatusBadgeTone> = {
      cash: 'success',
      upi: 'brand',
      bank_transfer: 'violet',
      cheque: 'warning',
      card: 'pink',
      initial_investment: 'warning',
    }
    return <StatusBadge tone={tones[mode] || 'neutral'}>{formatPaymentMethod(mode)}</StatusBadge>
  }

  const getPosBadge = () => <StatusBadge tone="violet">POS</StatusBadge>

  const isPosPayment = (payment: Payment) => payment.invoice?.is_pos === true

  // Resolved destination account for the form's method + explicit selection,
  // mirroring the backend's resolveBankAccountForPaymentMode order: explicit
  // account → method mapping → primary account → cash in-hand.
  const paymentInAccountLabel = formData.bank_account_id
    ? bankAccounts.find((a) => a.id === formData.bank_account_id)?.account_name || 'the selected account'
    : getDepositHint(formData.mode || 'cash', bankAccounts)

  const handleDeletePayment = async (id: string) => {
    if (!(await confirm({
      title: 'Delete payment?',
      description: 'Are you sure you want to delete this payment? This action cannot be undone.',
    }))) return
    try {
      const res = await apiFetch(`/payments/${id}`, { method: 'DELETE' })
      if (res.ok) fetchPayments()
    } catch (err) {
      console.error(err)
    }
  }

  const clearFilters = () => {
    setSearch('')
    setDebouncedSearch('')
    setPartyFilter('all')
    setModeFilter('all')
    setDateFrom('')
    setDateTo('')
    resetPageAndSelection()
  }

  const hasActiveFilters =
    search !== '' ||
    partyFilter !== 'all' ||
    modeFilter !== 'all' ||
    dateFrom !== '' ||
    dateTo !== ''

  const toggleSelectPayment = (id: string) => {
    setSelectedPayments(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAllPayments = () => {
    if (selectedPayments.size === payments.length) {
      setSelectedPayments(new Set())
    } else {
      setSelectedPayments(new Set(payments.map(p => p.id)))
    }
  }

  const handleCancelPayment = async (id: string) => {
    const reason = await requestCancelReason({
      title: 'Cancel payment?',
      description: 'The payment will be reversed and kept for reference — it will no longer count in reports or balances.',
    })
    if (!reason) return
    try {
      const res = await apiFetch(`/payments/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      })
      if (res.ok) {
        showSuccessToast('Payment cancelled')
        fetchPayments()
      } else {
        const data = await res.json().catch(() => ({}))
        showErrorToast(data.error || 'Failed to cancel payment')
      }
    } catch (err) {
      console.error(err)
      showErrorToast('Failed to cancel payment')
    }
  }

  const handleBulkCancelPayments = async () => {
    const eligible = payments.filter(
      (p) => selectedPayments.has(p.id) && p.status !== 'cancelled'
    )
    if (eligible.length === 0) return
    const reason = await requestCancelReason({
      title: `Cancel ${eligible.length} payment(s)?`,
      description: 'The payments will be reversed and kept for reference — they will no longer count in reports or balances.',
    })
    if (!reason) return
    try {
      await Promise.all(
        eligible.map((p) =>
          apiFetch(`/payments/${p.id}/cancel`, {
            method: 'POST',
            body: JSON.stringify({ reason }),
          })
        )
      )
      setSelectedPayments(new Set())
      fetchPayments()
    } catch (err) {
      console.error(err)
    }
  }

  const handleBulkDeletePayments = async () => {
    if (!(await confirm({
      title: 'Delete payments?',
      description: `Are you sure you want to delete ${selectedPayments.size} payment(s)? This action cannot be undone.`,
    }))) return
    try {
      await Promise.all(
        Array.from(selectedPayments).map(id => apiFetch(`/payments/${id}`, { method: 'DELETE' }))
      )
      setSelectedPayments(new Set())
      fetchPayments()
    } catch (err) {
      console.error(err)
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-3">
        <div className="app-page-subheader">
          <h1 className="app-page-title">Payments In</h1>
          <Dialog open={dialogOpen} onOpenChange={handleDialogOpenChange}>
            <Allow any="payments.create"><DialogTrigger asChild>
              <Button className="flex items-center gap-2">
                <Plus className="h-4 w-4" />
                Create Payment In
              </Button>
            </DialogTrigger></Allow>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Payment In</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="party">Party Name *</Label>
                  <Select
                    value={formData.party_id || undefined}
                    onValueChange={(value) => {
                      clearFieldError('party_id')
                      setFormData({ ...formData, party_id: value })
                    }}
                  >
                    <SelectTrigger className={cn(fieldErrors.party_id && 'border-red-500')}>
                      <SelectValue placeholder="Select party" />
                    </SelectTrigger>
                    <SelectContent>
                      {parties.length === 0 ? (
                        <div className="px-2 py-3 text-sm text-gray-500">No customers found</div>
                      ) : (
                        parties.map((party) => (
                          <SelectItem key={party.id} value={party.id}>
                            {party.name}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                  <FieldError message={fieldErrors.party_id || fieldErrors.PartyID} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="amount_received">Amount Received *</Label>
                  <Input
                    id="amount_received"
                    type="number"
                    step="0.01"
                    value={formData.amount_received}
                    onChange={(e) => {
                      clearFieldError('amount_received')
                      setFormData({ ...formData, amount_received: e.target.value })
                    }}
                    className={cn(fieldErrors.amount_received && 'border-red-500')}
                  />
                  <FieldError message={fieldErrors.amount_received} />
                </div>
                {isDiscountEnabled && (
                  <div className="space-y-1.5">
                    <Label htmlFor="payment_in_discount">Payment In Discount</Label>
                    <Input
                      id="payment_in_discount"
                      type="number"
                      step="0.01"
                      value={formData.payment_in_discount}
                      onChange={(e) => {
                        clearFieldError('payment_in_discount')
                        setFormData({ ...formData, payment_in_discount: e.target.value })
                      }}
                      className={cn(fieldErrors.payment_in_discount && 'border-red-500')}
                    />
                    <FieldError message={fieldErrors.payment_in_discount} />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="payment_in_number">Payment In Number</Label>
                  <Input
                    id="payment_in_number"
                    value={formData.payment_in_number}
                    onChange={(e) => {
                      clearFieldError('payment_in_number')
                      setFormData({ ...formData, payment_in_number: e.target.value })
                    }}
                    placeholder="Auto-generated"
                    className={cn(fieldErrors.payment_in_number && 'border-red-500')}
                  />
                  <p className="text-xs text-muted-foreground">Auto-generated. You can edit if needed.</p>
                  <FieldError message={fieldErrors.payment_in_number} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mode">Payment Mode *</Label>
                  <Select
                    value={formData.mode || undefined}
                    onValueChange={(value) => {
                      clearFieldError('mode')
                      setFormData({ ...formData, mode: value })
                    }}
                  >
                    <SelectTrigger className={cn(fieldErrors.mode && 'border-red-500')}>
                      <SelectValue placeholder="Select mode" />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_METHODS.map((method) => (
                        <SelectItem key={method.value} value={method.value}>
                          {method.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError message={fieldErrors.mode} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bank_account_id">Received Into</Label>
                  {isInitialInvestmentMethod(formData.mode) ? (
                    <div className="flex h-9 items-center rounded-md border border-input bg-gray-50 px-3 text-sm text-muted-foreground">
                      Owner&apos;s Equity
                    </div>
                  ) : bankAccountsLoading ? (
                    <Skeleton className="h-9" />
                  ) : (
                    <select
                      id="bank_account_id"
                      value={formData.bank_account_id}
                      onChange={(e) => setFormData({ ...formData, bank_account_id: e.target.value })}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    >
                      <option value="">
                        {!formData.mode || formData.mode === 'cash'
                          ? 'Cash in-hand'
                          : `Auto — ${getDepositHint(formData.mode, bankAccounts)}`}
                      </option>
                      {bankAccounts
                        .filter((a) => a.is_active || a.id === formData.bank_account_id)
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
                  <p className="text-xs text-muted-foreground">
                    {isInitialInvestmentMethod(formData.mode)
                      ? 'Recorded as owner\u2019s capital; does not affect cash or bank balances.'
                      : `Amount received is credited to: ${paymentInAccountLabel} (configure under Cash & Bank → Payment method accounts)`}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="date">Payment Date *</Label>
                  <Input
                    id="date"
                    type="date"
                    value={formData.date}
                    onChange={(e) => {
                      clearFieldError('date')
                      setFormData({ ...formData, date: e.target.value })
                    }}
                    className={cn(fieldErrors.date && 'border-red-500')}
                  />
                  <FieldError message={fieldErrors.date} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="notes">Notes</Label>
                  <Input
                    id="notes"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  />
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleDialogOpenChange(false)}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={submitting}>
                    {submitting ? 'Creating...' : 'Create Payment'}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="mb-4">Payment In History</CardTitle>
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  placeholder="Search payments..."
                  className="pl-10"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select
                value={partyFilter}
                onValueChange={(value) => {
                  setPartyFilter(value)
                  resetPageAndSelection()
                }}
              >
                <SelectTrigger className="w-full sm:w-[180px]">
                  <SelectValue placeholder="Party" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Parties</SelectItem>
                  {parties.map((party) => (
                    <SelectItem key={party.id} value={party.id}>
                      {party.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={modeFilter}
                onValueChange={(value) => {
                  setModeFilter(value)
                  resetPageAndSelection()
                }}
              >
                <SelectTrigger className="w-full sm:w-[170px]">
                  <SelectValue placeholder="Payment mode" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Modes</SelectItem>
                  {PAYMENT_METHODS.map((method) => (
                    <SelectItem key={method.value} value={method.value}>
                      {method.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="date"
                className="h-10 w-auto"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value)
                  resetPageAndSelection()
                }}
                aria-label="From date"
              />
              <Input
                type="date"
                className="h-10 w-auto"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value)
                  resetPageAndSelection()
                }}
                aria-label="To date"
              />
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex h-32 items-center justify-center">
                <BrandLoader />
              </div>
            ) : (
              <>
                {selectedPayments.size > 0 && (
                  <div className="mb-3 flex items-center gap-2 rounded-md border bg-gray-50 px-3 py-2">
                    <span className="text-sm text-gray-600">{selectedPayments.size} selected</span>
                    <div className="ml-auto flex gap-2">
                      <Allow any={['payments.update', 'payments.delete']}><Button variant="outline" size="sm" onClick={handleBulkCancelPayments}>
                        Cancel
                      </Button></Allow>
                      {canDelete && (
                        <Allow any="payments.delete"><Button variant="outline" size="sm" className="text-red-600 hover:bg-red-50" onClick={handleBulkDeletePayments}>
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
                          checked={payments.length > 0 && selectedPayments.size === payments.length}
                          onChange={toggleSelectAllPayments}
                        />
                      </th>
                      <th className="pb-3 font-medium">Date</th>
                      <th className="pb-3 font-medium">Payment ID</th>
                      <th className="pb-3 font-medium">Party Name</th>
                      <th className="pb-3 font-medium">Amount Received</th>
                      {isDiscountEnabled && <th className="pb-3 font-medium">Payment In Discount</th>}
                      <th className="pb-3 font-medium">Payment Mode</th>
                      <th className="pb-3 font-medium">Payment In Number</th>
                      <th className="pb-3 font-medium">Notes</th>
                      <th className="pb-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id} className="border-b last:border-0 hover:bg-gray-50">
                        <td className="py-3 pr-2">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                            checked={selectedPayments.has(p.id)}
                            onChange={() => toggleSelectPayment(p.id)}
                          />
                        </td>
                        <td className="py-3 text-gray-600">{formatDate(p.date)}</td>
                        <td className="py-3 text-gray-600 font-mono text-xs">
                          <div className="flex items-center gap-2">
                            <span>{p.id.slice(0, 8)}...</span>
                            {isPosPayment(p) && getPosBadge()}
                          </div>
                        </td>
                        <td className="py-3 font-medium text-gray-900">{getPartyName(p)}</td>
                        <td className="py-3 font-medium text-gray-900">{formatCurrency(p.amount_received)}</td>
                        {isDiscountEnabled && (
                          <td className="py-3 font-medium text-gray-900">{formatCurrency(p.payment_in_discount)}</td>
                        )}
                        <td className="py-3">{getModeIcon(p.mode)}</td>
                        <td className="py-3 text-gray-600">
                          <div className="flex items-center gap-2">
                            {p.payment_in_number || '-'}
                            {p.status === 'cancelled' && (
                              <span title={p.cancel_reason || undefined}>
                                <StatusBadge status="cancelled" />
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 text-gray-600">{p.notes || '-'}</td>
                        <td className="py-3">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {p.status !== 'cancelled' && (
                                <Allow any={['payments.update', 'payments.delete']}><DropdownMenuItem onClick={() => handleCancelPayment(p.id)}>
                                  <X className="mr-2 h-4 w-4" />
                                  Cancel
                                </DropdownMenuItem></Allow>
                              )}
                              {canDelete && (
                                <Allow any="payments.delete"><DropdownMenuItem
                                  onClick={() => handleDeletePayment(p.id)}
                                  className="text-red-600"
                                >
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  Delete
                                </DropdownMenuItem></Allow>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))}
                    {payments.length === 0 && (
                      <tr>
                        <td colSpan={isDiscountEnabled ? 10 : 9} className="px-4 py-4">
                          {hasActiveFilters ? (
                            <p className="py-6 text-center text-sm text-gray-500">No payments match your filters</p>
                          ) : (
                            <PremiumEmpty
                              icon={CreditCard}
                              title="No payments recorded yet"
                              hint="Payments received against invoices will appear here."
                            />
                          )}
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
                onPageChange={(p) => {
                  setPage(p)
                  setSelectedPayments(new Set())
                }}
              />
            )}
          </CardContent>
        </Card>
      </div>
      {confirmDialog}
      {cancelReasonDialog}
    </DashboardLayout>
  )
}
