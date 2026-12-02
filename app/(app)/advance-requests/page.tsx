'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Clock, HandCoins, Loader2, RefreshCw, X } from 'lucide-react'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import { useStore } from '@/hooks/useStore'
import { usePagination } from '@/hooks/usePagination'
import { bankAccountIdForApi, CASH_IN_HAND_ACCOUNT, defaultBankAccountSelection, useBankAccounts } from '@/hooks/useBankAccounts'
import DashboardLayout from '@/components/layout/DashboardLayout'
import PageSkeleton from '@/components/layout/PageSkeleton'
import SummaryStat from '@/components/widgets/SummaryStat'
import PremiumEmpty from '@/components/ui/premium-empty'
import PaginationControls from '@/components/ui/pagination-controls'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { ADVANCE_TEXT_MAX, advancePayoutText, type AdvanceRequest } from '@/lib/advanceRequests'
import { notifyError, notifySuccess } from '@/lib/notify'
import { formatCurrency, formatDate } from '@/lib/utils'

interface StaffRequest extends AdvanceRequest {
  staff: { id: string; name: string; designation: string; deleted: boolean }
  can_review: boolean
}

interface Balance {
  balance: number
  advances_pending: number
}

const FILTERS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
  { value: 'all', label: 'All requests' },
]

/** `onDone` runs after every attempt, since a failed one may still have gone through. */
async function review(id: string, action: 'approve' | 'reject', body: object, message: string, onDone: () => void) {
  let ok = false
  try {
    const res = await apiFetch(`/staff/advance-requests/${id}/${action}`, { method: 'POST', body: JSON.stringify(body) })
    ok = res.ok
    if (ok) {
      notifySuccess(message)
    } else {
      const data = await res.json().catch(() => ({}))
      notifyError(data.error || 'Unable to save the decision')
    }
  } catch {
    notifyError('Unable to reach the server')
  }
  onDone()
  return ok
}

interface DialogProps {
  request: StaffRequest
  onClose: () => void
  onDone: () => void
}

function ApproveDialog({ request, today, onClose, onDone }: DialogProps & { today: string }) {
  const { accounts, primaryAccount, loading } = useBankAccounts()
  const [amount, setAmount] = useState(String(request.amount))
  const [date, setDate] = useState(today)
  const [account, setAccount] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [balance, setBalance] = useState<Balance | null>(null)
  const paidFrom = account || defaultBankAccountSelection(accounts.filter((a) => a.is_active), primaryAccount)

  useEffect(() => {
    let stale = false
    apiFetch(`/staff/${request.staff.id}/balance`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (!stale && data) setBalance(data) })
      .catch(() => {}) // only background information
    return () => { stale = true }
  }, [request.staff.id])

  const submit = async () => {
    const value = Number(amount)
    if (!(value > 0) || value > request.amount) {
      notifyError(`Enter an amount up to ${formatCurrency(request.amount)}`)
      return
    }
    if (!date) {
      notifyError('Choose the payment date')
      return
    }
    setSaving(true)
    const body = { amount: value, advance_date: date, bank_account_id: bankAccountIdForApi(paidFrom), note }
    const ok = await review(request.id, 'approve', body, `Advance of ${formatCurrency(value)} paid to ${request.staff.name}`, onDone)
    setSaving(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Approve advance for {request.staff.name}</DialogTitle>
          <DialogDescription className="break-words">
            Asked for {formatCurrency(request.amount)}: {request.reason}
          </DialogDescription>
        </DialogHeader>
        {balance && (
          <dl className="grid grid-cols-2 gap-3 rounded-xl border p-3 text-sm">
            <div>
              <dt className="text-xs text-gray-500">{balance.balance < 0 ? 'Staff owes' : 'Balance due to staff'}</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(Math.abs(balance.balance))}</dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Advances to be recovered</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(balance.advances_pending)}</dd>
            </div>
          </dl>
        )}
        <div className="grid gap-4">
          <div className="space-y-2">
            <Label htmlFor="approve-amount">Amount to pay *</Label>
            <Input id="approve-amount" type="number" min="0.01" max={request.amount} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="approve-date">Payment date *</Label>
            <Input id="approve-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Paid from *</Label>
            <Select value={paidFrom} onValueChange={setAccount} disabled={loading}>
              <SelectTrigger aria-label="Paid from"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={CASH_IN_HAND_ACCOUNT}>Cash in-hand</SelectItem>
                {accounts.filter((a) => a.is_active).map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.account_name}{a.bank_name ? ` (${a.bank_name})` : ''} — {formatCurrency(a.balance)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="approve-note">Note (optional)</Label>
            <Textarea id="approve-note" rows={2} maxLength={ADVANCE_TEXT_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Shown to the staff member" />
          </div>
          <p className="text-xs text-muted-foreground">
            Approving records the payment as a Staff Advance expense from the selected account. It is deducted from the next payroll.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={submit} disabled={saving || loading}>{saving ? 'Saving…' : 'Approve and pay'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function RejectDialog({ request, onClose, onDone }: DialogProps) {
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    setSaving(true)
    const ok = await review(request.id, 'reject', { note: note.trim() }, `Request from ${request.staff.name} rejected`, onDone)
    setSaving(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Reject request from {request.staff.name}</DialogTitle>
          <DialogDescription className="break-words">
            Asked for {formatCurrency(request.amount)}: {request.reason}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="reject-note">Note *</Label>
          <Textarea id="reject-note" rows={3} maxLength={ADVANCE_TEXT_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why it is rejected. Shown to the staff member." />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="destructive" onClick={submit} disabled={saving || !note.trim()}>{saving ? 'Saving…' : 'Reject request'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AdvanceRequests() {
  const [data, setData] = useState<{ requests: StaffRequest[]; today: string } | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('pending')
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState<{ action: 'approve' | 'reject'; request: StaffRequest } | null>(null)
  const latest = useRef(0)

  const load = useCallback(async () => {
    const request = ++latest.current
    setLoading(true)
    setError('')
    try {
      const res = await apiFetch('/staff/advance-requests')
      const body = await res.json().catch(() => null)
      if (request !== latest.current) return
      if (res.ok && body) setData(body)
      else setError(body?.error || 'Unable to load advance requests')
    } catch {
      if (request === latest.current) setError('Unable to reach the server')
    } finally {
      if (request === latest.current) setLoading(false)
    }
  }, [])

  // New requests may arrive while this is open in another tab.
  useEffect(() => {
    load()
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      latest.current++
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  const all = data?.requests ?? []
  const pending = all.filter((r) => r.status === 'pending')
  const approved = all.filter((r) => r.status === 'approved' && r.advance && r.advance.status !== 'cancelled')
  const words = search.trim().toLowerCase()
  const shown = all.filter((r) =>
    (filter === 'all' || r.status === filter) &&
    (!words || `${r.staff.name} ${r.reason}`.toLowerCase().includes(words)))
  const { page, setPage, totalPages, totalItems, paginatedItems, pageSize } = usePagination(shown)

  return (
    <div className="space-y-3">
      <div className="app-page-subheader">
        <h1 className="app-page-title">Advance Requests</h1>
      </div>
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span className="min-w-0 flex-1">{error}</span>
          <Button variant="outline" size="sm" onClick={load}><RefreshCw className="mr-2 h-3.5 w-3.5" /> Try again</Button>
        </div>
      )}
      {!data ? !error && <PageSkeleton variant="table" /> : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SummaryStat label="Waiting for a decision" value={pending.length} tone="warning" icon={Clock} />
            <SummaryStat label="Amount requested" value={formatCurrency(pending.reduce((sum, r) => sum + r.amount, 0))} hint="In pending requests" icon={HandCoins} />
            <SummaryStat label="Paid on requests" value={formatCurrency(approved.reduce((sum, r) => sum + r.approved_amount, 0))} tone="success" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={filter} onValueChange={(value) => { setFilter(value); setPage(1) }}>
              <SelectTrigger className="w-44" aria-label="Status"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FILTERS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input
              className="w-full sm:w-64"
              aria-label="Search by staff or reason"
              placeholder="Search staff or reason"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            />
            {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
          </div>
          <Card>
            <CardContent className="p-0">
              {totalItems === 0 ? (
                <PremiumEmpty
                  icon={HandCoins}
                  title={words ? 'No matching requests' : filter === 'pending' ? 'No requests waiting' : 'No requests'}
                  hint="Staff send requests from the Advances tab of My Work."
                />
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Requested</TableHead>
                        <TableHead>Staff</TableHead>
                        <TableHead>Reason</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Decision</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedItems.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="whitespace-nowrap">{formatDate(r.created_at)}</TableCell>
                          <TableCell>
                            <span className="block font-medium">{r.staff.name || '—'}</span>
                            <span className="block text-xs text-gray-500">{r.staff.deleted ? 'Deleted staff record' : r.staff.designation}</span>
                          </TableCell>
                          <TableCell className="min-w-[12rem] max-w-xs whitespace-pre-wrap break-words">{r.reason}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            <span className="block">{formatCurrency(r.amount)}</span>
                            {r.status === 'approved' && r.approved_amount !== r.amount && (
                              <span className="block text-xs text-gray-500">{formatCurrency(r.approved_amount)} approved</span>
                            )}
                          </TableCell>
                          <TableCell><StatusBadge status={r.status} /></TableCell>
                          <TableCell className="min-w-[10rem] max-w-xs break-words text-xs text-gray-600">
                            {r.reviewed_at ? (
                              <>
                                <span className="block">{[r.reviewed_by, formatDate(r.reviewed_at)].filter(Boolean).join(' · ')}</span>
                                {r.status === 'approved' && <span className="block">{advancePayoutText(r)}</span>}
                                {r.review_note && <span className="block whitespace-pre-wrap">{r.review_note}</span>}
                              </>
                            ) : '—'}
                          </TableCell>
                          <TableCell>
                            {r.status === 'pending' && (r.can_review ? (
                              <div className="flex justify-end gap-2">
                                <Button size="sm" disabled={r.staff.deleted} onClick={() => setDialog({ action: 'approve', request: r })}>
                                  <Check className="mr-1.5 h-3.5 w-3.5" /> Approve
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setDialog({ action: 'reject', request: r })}>
                                  <X className="mr-1.5 h-3.5 w-3.5" /> Reject
                                </Button>
                              </div>
                            ) : (
                              <p className="text-right text-xs text-gray-500">Your own request</p>
                            ))}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <PaginationControls page={page} totalPages={totalPages} totalItems={totalItems} pageSize={pageSize} onPageChange={setPage} />
                </>
              )}
            </CardContent>
          </Card>
          {dialog?.action === 'approve' && (
            <ApproveDialog key={dialog.request.id} request={dialog.request} today={data.today} onClose={() => setDialog(null)} onDone={load} />
          )}
          {dialog?.action === 'reject' && (
            <RejectDialog key={dialog.request.id} request={dialog.request} onClose={() => setDialog(null)} onDone={load} />
          )}
        </>
      )}
    </div>
  )
}

export default function AdvanceRequestsPage() {
  const { user, loading } = useAuth()
  const { activeStore, loading: storeLoading } = useStore()
  return (
    <DashboardLayout>
      {loading || storeLoading || !user ? <PageSkeleton variant="table" /> : <AdvanceRequests key={`${user.id}:${activeStore?.id ?? ''}`} />}
    </DashboardLayout>
  )
}
