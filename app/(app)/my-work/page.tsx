'use client'

import { ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import {
  Banknote,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  Link2Off,
  Loader2,
  LogIn,
  LogOut,
  Receipt,
  RefreshCw,
} from 'lucide-react'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import { useStore } from '@/hooks/useStore'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { usePagination } from '@/hooks/usePagination'
import DashboardLayout from '@/components/layout/DashboardLayout'
import PageSkeleton from '@/components/layout/PageSkeleton'
import SummaryStat from '@/components/widgets/SummaryStat'
import PremiumEmpty from '@/components/ui/premium-empty'
import PaginationControls from '@/components/ui/pagination-controls'
import { Button } from '@/components/ui/button'
import { StatusBadge, type StatusBadgeTone } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ADVANCE_TEXT_MAX, advancePayoutText, type AdvanceRequest } from '@/lib/advanceRequests'
import { notifyError, notifySuccess } from '@/lib/notify'
import { formatCurrency, formatDate } from '@/lib/utils'
import { currencyMark } from '@/lib/tax'

type Section = 'attendance' | 'mark' | 'salary' | 'payroll' | 'advances' | 'request'

interface AttendanceRecord {
  id: string
  date: string
  status: string
  check_in_time: string | null
  check_out_time: string | null
  work_hours: number
}

interface Profile {
  linked: boolean
  can: Record<Section, boolean>
  today?: string
  staff?: {
    name: string
    phone: string
    email: string
    designation: string
    department: string
    joining_date: string | null
    is_active: boolean
  }
  attendance?: AttendanceRecord | null
  open_shift?: AttendanceRecord | null
}

interface AttendanceData {
  records: AttendanceRecord[]
  summary: { counts: Record<string, number>; work_hours: number; payable_days: number }
}

interface SalaryData {
  salary: number
  salary_type: string
  bank_name: string
  account_number: string
  ifsc_code: string
  balance: {
    balance: number
    payable_from_payrolls: number
    earned_unpaid: number
    uncovered_payable_days: number
    salary_paid: number
    advances_pending: number
    deductions_pending: number
    extras_add_pending: number
    extras_deduct_pending: number
  }
}

interface Payment {
  id: string
  payment_number: string
  amount: number
  payment_date: string
  payment_mode: string
  reference: string
  refunded: boolean
}

interface Payroll {
  id: string
  payment_number: string
  payment_date: string
  start_date: string
  end_date: string
  is_settlement: boolean
  basic_salary: number
  present_days: number
  absent_days: number
  half_days: number
  paid_leave_days: number
  weekly_off_days: number
  bonus: number
  deductions: number
  net_salary: number
  paid_amount: number
  due_amount: number
  status: string
  payments: Payment[]
}

interface PayrollData {
  payrolls: Payroll[]
  total_paid: number
  total_due: number
}

interface AdvancesData {
  advances: {
    id: string
    advance_number: string
    amount: number
    reason: string
    advance_date: string
    expected_recovery_date: string | null
    recovered_amount: number
    pending_amount: number
    payment_mode: string
    status: string
    cancel_reason: string
  }[]
  deductions: {
    id: string
    deduction_number: string
    deduction_type: string
    amount: number
    description: string
    deduction_date: string
    status: string
  }[]
  extras: {
    id: string
    extra_number: string
    direction: string
    amount: number
    reason: string
    entry_date: string
    is_redeemed: boolean
    status: string
  }[]
  summary: { taken: number; recovered: number; pending: number }
}

const ATTENDANCE: Record<string, { label: string; tone: StatusBadgeTone }> = {
  present: { label: 'Present', tone: 'success' },
  absent: { label: 'Absent', tone: 'danger' },
  half_day: { label: 'Half day', tone: 'warning' },
  paid_leave: { label: 'Paid leave', tone: 'info' },
  weekly_off: { label: 'Weekly off', tone: 'violet' },
}

const SALARY_PERIOD: Record<string, string> = { monthly: 'per month', daily: 'per day', hourly: 'per hour' }

const words = (value: string) => {
  const text = (value || '').replace(/_/g, ' ')
  return text ? text[0].toUpperCase() + text.slice(1) : '—'
}

const time = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—'

/** A calendar day (YYYY-MM-DD) without a timezone shifting it. */
const day = (value: string, options: Intl.DateTimeFormatOptions) => {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', options)
}

const hours = (value: number) => `${Math.round(value * 100) / 100} h`

function AttendanceBadge({ status }: { status: string }) {
  const known = ATTENDANCE[status]
  return <StatusBadge tone={known?.tone ?? 'neutral'}>{known?.label ?? words(status)}</StatusBadge>
}

/** Loads one section; `data` stays while it reloads. */
function useSection<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const latest = useRef(0)

  const load = useCallback(async () => {
    const request = ++latest.current
    setLoading(true)
    setError('')
    try {
      const res = await apiFetch(path)
      const body = await res.json().catch(() => null)
      if (request !== latest.current) return
      if (res.ok && body) setData(body)
      else setError(body?.error || 'Unable to load this section')
    } catch {
      if (request === latest.current) setError('Unable to reach the server')
    } finally {
      if (request === latest.current) setLoading(false)
    }
  }, [path])

  useEffect(() => {
    load()
    return () => { latest.current++ }
  }, [load])

  return { data, error, loading, reload: load }
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
      <span className="min-w-0 flex-1">{message}</span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RefreshCw className="mr-2 h-3.5 w-3.5" /> Try again
      </Button>
    </div>
  )
}

function SectionState<T>({
  section,
  children,
}: {
  section: { data: T | null; error: string; reload: () => void }
  children: (data: T) => ReactNode
}) {
  return (
    <div className="space-y-3">
      {section.error && <LoadError message={section.error} onRetry={section.reload} />}
      {section.data ? children(section.data) : !section.error && <PageSkeleton variant="table" />}
    </div>
  )
}

function Row({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2 text-sm ${strong ? 'font-semibold text-gray-900' : ''}`}>
      <dt className={strong ? '' : 'text-gray-500'}>{label}</dt>
      <dd className="text-right tabular-nums">{value}</dd>
    </div>
  )
}

function TodayCard({ profile, onChanged }: { profile: Profile; onChanged: () => void }) {
  const { confirm, confirmDialog } = useConfirmDialog()
  const [saving, setSaving] = useState('')
  const today = profile.today!
  const record = profile.attendance
  const open = profile.open_shift
  const canMark = profile.can.mark && Boolean(profile.staff?.is_active)
  const working = record?.status === 'present' || record?.status === 'half_day'
  const canCheckIn = canMark && (!record || (working && !record.check_in_time))

  const send = async (action: string, path: string, body: object, message: string) => {
    setSaving(action)
    try {
      const res = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) })
      if (res.ok) {
        notifySuccess(message)
      } else {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Unable to save attendance')
      }
    } catch {
      notifyError('Unable to reach the server')
    } finally {
      // Refresh after failures too: the request may have gone through, or a
      // manager may have marked the day meanwhile.
      onChanged()
      setSaving('')
    }
  }

  const mark = (status: string, message: string) => send(status, '/my-work/attendance', { status }, message)

  const markAbsent = async () => {
    if (!(await confirm({
      title: 'Mark yourself absent today?',
      description: 'Only your manager can change this afterwards.',
      confirmLabel: 'Mark absent',
    }))) return
    mark('absent', 'Marked absent for today')
  }

  const checkOut = async () => {
    if (!(await confirm({
      title: 'Check out now?',
      description: `You checked in at ${time(open?.check_in_time)}. You can't check in again for the same day.`,
      confirmLabel: 'Check out',
      variant: 'default',
    }))) return
    send('out', '/my-work/attendance/check-out', {}, 'Checked out')
  }

  const icon = (action: string, idle: ReactNode) =>
    saving === action ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : idle

  let summary = 'You haven’t been marked for today yet.'
  if (record?.check_in_time) {
    summary = `Checked in ${time(record.check_in_time)}`
    if (record.check_out_time) summary += ` · Checked out ${time(record.check_out_time)} · ${hours(record.work_hours)}`
  } else if (record) {
    summary = 'Marked for today.'
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-gray-900">
              {day(today, { weekday: 'long', day: 'numeric', month: 'long' })}
            </h2>
            {record && <AttendanceBadge status={record.status} />}
          </div>
          <p className="text-sm text-gray-600" aria-live="polite">{summary}</p>
          {open && open.date !== today && (
            <p className="text-sm text-amber-700">
              Your shift from {day(open.date, { day: 'numeric', month: 'short' })} is still open (in at {time(open.check_in_time)}).
            </p>
          )}
          {profile.staff && !profile.staff.is_active && (
            <p className="text-sm text-amber-700">Your staff record is inactive, so attendance can’t be marked.</p>
          )}
        </div>
        {canMark && (canCheckIn || open) && (
          <div className="flex flex-wrap gap-2">
            {canCheckIn && (
              <Button
                disabled={saving !== ''}
                onClick={() => mark(record?.status || 'present', 'Checked in')}
              >
                {icon(record?.status || 'present', <LogIn className="mr-2 h-4 w-4" />)} Check in
              </Button>
            )}
            {canCheckIn && !record && (
              <>
                <Button variant="outline" disabled={saving !== ''} onClick={() => mark('half_day', 'Checked in for a half day')}>
                  {icon('half_day', null)} Half day
                </Button>
                <Button variant="outline" disabled={saving !== ''} onClick={markAbsent}>
                  {icon('absent', null)} Absent
                </Button>
              </>
            )}
            {open && (
              <Button variant={canCheckIn ? 'outline' : 'default'} disabled={saving !== ''} onClick={checkOut}>
                {icon('out', <LogOut className="mr-2 h-4 w-4" />)} Check out
              </Button>
            )}
          </div>
        )}
      </CardContent>
      {confirmDialog}
    </Card>
  )
}

function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` }
}

function AttendanceSection({ today, version }: { today: string; version: number }) {
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const { start, end } = monthRange(month)
  const section = useSection<AttendanceData>(`/my-work/attendance?start_date=${start}&end_date=${end}`)
  const { page, setPage, totalPages, totalItems, paginatedItems, pageSize } = usePagination(section.data?.records ?? [], 31)

  // Reload after checking in or out.
  const seen = useRef(version)
  const { reload } = section
  useEffect(() => {
    if (seen.current === version) return
    seen.current = version
    reload()
  }, [version, reload])

  const shift = (by: number) => {
    const [y, m] = month.split('-').map(Number)
    const d = new Date(y, m - 1 + by, 1)
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" aria-label="Previous month" onClick={() => shift(-1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Label htmlFor="my-work-month" className="sr-only">Month</Label>
        <Input
          id="my-work-month"
          type="month"
          className="w-44"
          value={month}
          max={thisMonth}
          onChange={(e) => {
            if (/^\d{4}-\d{2}$/.test(e.target.value) && e.target.value <= thisMonth) setMonth(e.target.value)
          }}
        />
        <Button variant="outline" size="sm" aria-label="Next month" disabled={month >= thisMonth} onClick={() => shift(1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
        {section.loading && section.data && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
      </div>
      <SectionState section={section}>
        {({ summary }) => (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <SummaryStat size="sm" label="Present" value={summary.counts.present ?? 0} tone="success" />
              <SummaryStat size="sm" label="Half day" value={summary.counts.half_day ?? 0} tone="warning" />
              <SummaryStat size="sm" label="Absent" value={summary.counts.absent ?? 0} />
              <SummaryStat size="sm" label="Paid leave" value={summary.counts.paid_leave ?? 0} />
              <SummaryStat size="sm" label="Weekly off" value={summary.counts.weekly_off ?? 0} />
              <SummaryStat size="sm" label="Payable days" value={summary.payable_days} hint={`${hours(summary.work_hours)} worked`} icon={CalendarCheck} />
            </div>
            <Card>
              <CardContent className="p-0">
                {totalItems === 0 ? (
                  <PremiumEmpty icon={CalendarDays} title="No attendance this month" hint="Days appear here once they’re marked." />
                ) : (
                  <>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Check in</TableHead>
                          <TableHead>Check out</TableHead>
                          <TableHead className="text-right">Hours</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedItems.map((a) => (
                          <TableRow key={a.id}>
                            <TableCell className="whitespace-nowrap">{day(a.date, { weekday: 'short', day: '2-digit', month: 'short' })}</TableCell>
                            <TableCell><AttendanceBadge status={a.status} /></TableCell>
                            <TableCell className="whitespace-nowrap">{time(a.check_in_time)}</TableCell>
                            <TableCell className="whitespace-nowrap">{time(a.check_out_time)}</TableCell>
                            <TableCell className="text-right tabular-nums">{a.work_hours ? hours(a.work_hours) : '—'}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    <PaginationControls page={page} totalPages={totalPages} totalItems={totalItems} pageSize={pageSize} onPageChange={setPage} />
                  </>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </SectionState>
    </div>
  )
}

function SalarySection({ staff }: { staff: NonNullable<Profile['staff']> }) {
  const section = useSection<SalaryData>('/my-work/salary')
  return (
    <SectionState section={section}>
      {(s) => {
        const b = s.balance
        return (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <SummaryStat label="Salary" value={formatCurrency(s.salary)} hint={SALARY_PERIOD[s.salary_type] ?? words(s.salary_type)} />
              <SummaryStat label="Paid so far" value={formatCurrency(b.salary_paid)} tone="success" />
              <SummaryStat
                label={b.balance < 0 ? 'You owe' : 'Balance due to you'}
                value={formatCurrency(Math.abs(b.balance))}
                tone={b.balance < 0 ? 'danger' : 'warning'}
                icon={HandCoins}
              />
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">How your balance is worked out</CardTitle></CardHeader>
                <CardContent>
                  <dl className="divide-y">
                    <Row label="Earned in payrolls" value={formatCurrency(b.payable_from_payrolls)} />
                    <Row label={`Earned, not in a payroll yet (${b.uncovered_payable_days} days)`} value={formatCurrency(b.earned_unpaid)} />
                    <Row label="Extra amounts to receive" value={formatCurrency(b.extras_add_pending)} />
                    <Row label="Salary paid" value={`− ${formatCurrency(b.salary_paid)}`} />
                    <Row label="Advances to be recovered" value={`− ${formatCurrency(b.advances_pending)}`} />
                    <Row label="Deductions pending" value={`− ${formatCurrency(b.deductions_pending)}`} />
                    <Row label="Extra amounts to be recovered" value={`− ${formatCurrency(b.extras_deduct_pending)}`} />
                    <Row strong label="Balance" value={formatCurrency(b.balance)} />
                  </dl>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Details on file</CardTitle></CardHeader>
                <CardContent>
                  <dl className="divide-y">
                    <Row label="Designation" value={staff.designation || '—'} />
                    <Row label="Department" value={staff.department || '—'} />
                    <Row label="Joined" value={formatDate(staff.joining_date) || '—'} />
                    <Row label="Phone" value={staff.phone || '—'} />
                    <Row label="Email" value={staff.email || '—'} />
                    <Row label="Bank" value={s.bank_name || '—'} />
                    <Row label="Account number" value={s.account_number || '—'} />
                    <Row label="IFSC" value={s.ifsc_code || '—'} />
                  </dl>
                </CardContent>
              </Card>
            </div>
          </>
        )
      }}
    </SectionState>
  )
}

function PayrollCard({ payroll: p }: { payroll: Payroll }) {
  const days = [
    [p.present_days, 'present'],
    [p.half_days, 'half day'],
    [p.absent_days, 'absent'],
    [p.paid_leave_days, 'paid leave'],
    [p.weekly_off_days, 'weekly off'],
  ].filter(([n]) => n)
  return (
    <Card>
      <CardContent className="p-0">
        <details>
          <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl p-4">
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-gray-900">
                {p.is_settlement ? 'Dues settlement' : `${formatDate(p.start_date)} – ${formatDate(p.end_date)}`}
              </span>
              <span className="block text-xs text-gray-500">{p.payment_number} · {formatDate(p.payment_date)}</span>
            </span>
            <span className="text-right">
              <span className="block font-semibold tabular-nums">{formatCurrency(p.net_salary)}</span>
              {p.due_amount > 0 && <span className="block text-xs tabular-nums text-amber-700">{formatCurrency(p.due_amount)} due</span>}
            </span>
            <StatusBadge status={p.status} />
          </summary>
          <div className="grid gap-4 border-t p-4 lg:grid-cols-2">
            <dl className="divide-y">
              <Row label="Basic salary" value={formatCurrency(p.basic_salary)} />
              {days.length > 0 && <Row label="Days" value={days.map(([n, label]) => `${n} ${label}`).join(', ')} />}
              <Row label="Bonus and additions" value={formatCurrency(p.bonus)} />
              <Row label="Deductions and recoveries" value={`− ${formatCurrency(p.deductions)}`} />
              <Row strong label="Net salary" value={formatCurrency(p.net_salary)} />
              <Row label="Paid" value={formatCurrency(p.paid_amount)} />
            </dl>
            <div>
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Payments</h3>
              {p.payments.length === 0 ? (
                <p className="text-sm text-gray-500">No payments recorded.</p>
              ) : (
                <ul className="divide-y">
                  {p.payments.map((pay) => (
                    <li key={pay.id} className="flex items-baseline justify-between gap-4 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block">{formatDate(pay.payment_date)} · {words(pay.payment_mode)}</span>
                        <span className="block break-words text-xs text-gray-500">
                          {pay.payment_number}{pay.reference ? ` · ${pay.reference}` : ''}{pay.refunded ? ' · Reversed' : ''}
                        </span>
                      </span>
                      <span className={`tabular-nums ${pay.refunded ? 'text-gray-400 line-through' : ''}`}>{formatCurrency(pay.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </details>
      </CardContent>
    </Card>
  )
}

function PayrollSection() {
  const section = useSection<PayrollData>('/my-work/payroll')
  const { page, setPage, totalPages, totalItems, paginatedItems, pageSize } = usePagination(section.data?.payrolls ?? [], 12)
  return (
    <SectionState section={section}>
      {(data) => (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SummaryStat label="Payrolls" value={data.payrolls.length} />
            <SummaryStat label="Total paid" value={formatCurrency(data.total_paid)} tone="success" />
            <SummaryStat label="Due on payrolls" value={formatCurrency(data.total_due)} tone="warning" />
          </div>
          {totalItems === 0 && <PremiumEmpty icon={Receipt} title="No payrolls yet" hint="Your payrolls and the payments on them appear here." />}
          {paginatedItems.map((p) => <PayrollCard key={p.id} payroll={p} />)}
          <PaginationControls page={page} totalPages={totalPages} totalItems={totalItems} pageSize={pageSize} onPageChange={setPage} />
        </>
      )}
    </SectionState>
  )
}

function ListCard({ title, head, rows, empty }: { title: string; head: string[]; rows: { id: string; cells: ReactNode[] }[]; empty: string }) {
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-gray-500">{empty}</p>
        ) : (
          <Table>
            <TableHeader><TableRow>{head.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>{r.cells.map((cell, i) => <TableCell key={head[i]}>{cell}</TableCell>)}</TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

function AdvancesSection() {
  const section = useSection<AdvancesData>('/my-work/advances')
  return (
    <SectionState section={section}>
      {(data) => (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SummaryStat label="Advance taken" value={formatCurrency(data.summary.taken)} />
            <SummaryStat label="Recovered" value={formatCurrency(data.summary.recovered)} tone="success" icon={HandCoins} />
            <SummaryStat label="Still to be recovered" value={formatCurrency(data.summary.pending)} tone="warning" icon={HandCoins} />
          </div>
          <ListCard
            title="Salary advances"
            empty="You haven’t taken any advances."
            head={['Date', 'Number', 'Reason', 'Paid by', 'Amount', 'Recovered', 'Pending', 'Status']}
            rows={data.advances.map((a) => ({
              id: a.id,
              cells: [
                formatDate(a.advance_date), a.advance_number,
                a.status === 'cancelled' && a.cancel_reason ? `${a.reason || 'Advance'} (cancelled: ${a.cancel_reason})` : a.reason || '—',
                words(a.payment_mode), formatCurrency(a.amount), formatCurrency(a.recovered_amount),
                a.status === 'cancelled' ? '—' : formatCurrency(a.pending_amount), <StatusBadge key="s" status={a.status} />,
              ],
            }))}
          />
          <ListCard
            title="Deductions"
            empty="No deductions."
            head={['Date', 'Number', 'Type', 'Description', 'Amount', 'Status']}
            rows={data.deductions.map((d) => ({
              id: d.id,
              cells: [formatDate(d.deduction_date), d.deduction_number, words(d.deduction_type), d.description || '—', formatCurrency(d.amount), <StatusBadge key="s" status={d.status} />],
            }))}
          />
          <ListCard
            title="Extra amounts"
            empty="No extra amounts."
            head={['Date', 'Number', 'Type', 'Reason', 'Amount', 'Paid out', 'Status']}
            rows={data.extras.map((e) => ({
              id: e.id,
              cells: [
                formatDate(e.entry_date), e.extra_number, e.direction === 'add' ? 'Added to salary' : 'Deducted from salary',
                e.reason || '—', formatCurrency(e.amount), e.is_redeemed ? 'Yes' : 'No', <StatusBadge key="s" status={e.status} />,
              ],
            }))}
          />
        </>
      )}
    </SectionState>
  )
}

function AdvanceRequestsSection({ canRequest, canWithdraw }: { canRequest: boolean; canWithdraw: boolean }) {
  const section = useSection<{ requests: AdvanceRequest[] }>('/my-work/advance-requests')
  const { confirm, confirmDialog } = useConfirmDialog()
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)

  const send = async (path: string, body: object, message: string) => {
    setSaving(true)
    let ok = false
    try {
      const res = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) })
      ok = res.ok
      if (ok) {
        notifySuccess(message)
      } else {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Unable to save your request')
      }
    } catch {
      notifyError('Unable to reach the server')
    } finally {
      // After failures too: it may have gone through, or been decided meanwhile.
      section.reload()
      setSaving(false)
    }
    return ok
  }

  const request = async () => {
    const value = Number(amount)
    if (!(value > 0)) {
      notifyError('Enter the amount you need')
      return
    }
    if (!reason.trim()) {
      notifyError('Enter a reason for the advance')
      return
    }
    if (await send('/my-work/advance-requests', { amount: value, reason: reason.trim() }, 'Request sent')) {
      setAmount('')
      setReason('')
    }
  }

  const withdraw = async (r: AdvanceRequest) => {
    if (!(await confirm({
      title: 'Withdraw this request?',
      description: `Your request for ${formatCurrency(r.amount)} will not be considered.`,
      confirmLabel: 'Withdraw',
    }))) return
    send(`/my-work/advance-requests/${r.id}/withdraw`, {}, 'Request withdrawn')
  }

  return (
    <SectionState section={section}>
      {({ requests }) => {
        const waiting = requests.some((r) => r.status === 'pending')
        return (
          <>
            {canRequest && !waiting && (
              <Card>
                <CardHeader className="pb-4">
                  <CardTitle className="text-base">Request a salary advance</CardTitle>
                  <p className="text-sm text-gray-500">If approved, it is deducted from your next payroll.</p>
                </CardHeader>
                <CardContent>
                  <form
                    noValidate
                    className="grid gap-4 sm:grid-cols-[11rem_minmax(0,1fr)] lg:grid-cols-[11rem_minmax(0,1fr)_auto] lg:items-end"
                    onSubmit={(e) => { e.preventDefault(); request() }}
                  >
                    <div className="space-y-2">
                      <Label htmlFor="advance-amount">Amount *</Label>
                      <div className="relative">
                        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 z-10 flex items-center text-sm text-gray-500">{currencyMark()}</span>
                        <Input
                          id="advance-amount"
                          type="number"
                          min="0.01"
                          step="0.01"
                          inputMode="decimal"
                          placeholder="0.00"
                          className="pl-8 tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="advance-reason">Reason *</Label>
                      <Input
                        id="advance-reason"
                        maxLength={ADVANCE_TEXT_MAX}
                        placeholder="What you need the advance for"
                        autoComplete="off"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={saving} className="w-full sm:col-span-2 sm:w-auto sm:justify-self-start lg:col-span-1">
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <HandCoins className="h-4 w-4" />} Send request
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}
            <ListCard
              title="Advance requests"
              empty="You haven’t requested any advances."
              head={['Requested', 'Amount', 'Reason', 'Status', 'Decision', 'Action']}
              rows={requests.map((r) => ({
                id: r.id,
                cells: [
                  formatDate(r.created_at),
                  r.status === 'approved' && r.approved_amount !== r.amount
                    ? `${formatCurrency(r.amount)} (${formatCurrency(r.approved_amount)} approved)`
                    : formatCurrency(r.amount),
                  <span key="r" className="block min-w-[10rem] whitespace-pre-wrap break-words">{r.reason}</span>,
                  <StatusBadge key="s" status={r.status} />,
                  <span key="d" className="block min-w-[10rem] whitespace-pre-wrap break-words">
                    {r.reviewed_at
                      ? [[r.reviewed_by, formatDate(r.reviewed_at), advancePayoutText(r)].filter(Boolean).join(' · '), r.review_note].filter(Boolean).join('\n')
                      : r.status === 'pending' ? 'Waiting for a decision' : '—'}
                  </span>,
                  r.status === 'pending' && canWithdraw
                    ? <Button key="w" variant="outline" size="sm" disabled={saving} onClick={() => withdraw(r)}>Withdraw</Button>
                    : '—',
                ],
              }))}
            />
            {confirmDialog}
          </>
        )
      }}
    </SectionState>
  )
}

function MyWork() {
  const section = useSection<Profile>('/my-work')
  const [version, setVersion] = useState(0)
  const [tab, setTab] = useState('')
  const { data: profile, reload } = section

  // Someone else may mark the day, or it may become tomorrow, while this is open.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload])

  const onChanged = () => {
    reload()
    setVersion((v) => v + 1)
  }

  return (
    <div className="space-y-3">
      <div className="app-page-subheader">
        <h1 className="app-page-title">My Work</h1>
      </div>
      <SectionState section={section}>
        {(data) => {
          if (!data.linked || !data.staff || !data.today) {
            return (
              <PremiumEmpty
                icon={Link2Off}
                title="Your login isn’t linked to a staff record"
                hint="Ask your administrator to open Staff, choose Login account on your record, and pick your login."
              />
            )
          }
          const tabs = [
            { key: 'attendance', label: 'Attendance', icon: CalendarCheck, body: <AttendanceSection today={data.today} version={version} /> },
            { key: 'salary', label: 'Salary', icon: Banknote, body: <SalarySection staff={data.staff} /> },
            { key: 'payroll', label: 'Payroll & payments', icon: Receipt, body: <PayrollSection /> },
            { key: 'advances', label: 'Advances', icon: HandCoins, body: (
              <div className="space-y-3">
                <AdvanceRequestsSection canRequest={data.can.request && data.staff.is_active} canWithdraw={data.can.request} />
                {data.can.advances && <AdvancesSection />}
              </div>
            ) },
          ].filter((t) => data.can[t.key as Section] || (t.key === 'advances' && data.can.request))
          const current = tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key
          return (
            <>
              <p className="text-sm text-gray-600">
                {[data.staff.name, data.staff.designation, data.staff.department].filter(Boolean).join(' · ')}
              </p>
              {(data.can.attendance || data.can.mark) && <TodayCard profile={data} onChanged={onChanged} />}
              {current && (
                <Tabs value={current} onValueChange={setTab}>
                  <TabsList>
                    {tabs.map((t) => (
                      <TabsTrigger key={t.key} value={t.key}><t.icon aria-hidden="true" /> {t.label}</TabsTrigger>
                    ))}
                  </TabsList>
                  {tabs.map((t) => (
                    <TabsContent key={t.key} value={t.key} className="mt-3">{t.body}</TabsContent>
                  ))}
                </Tabs>
              )}
            </>
          )
        }}
      </SectionState>
    </div>
  )
}

export default function MyWorkPage() {
  const { user, loading } = useAuth()
  const { activeStore, loading: storeLoading } = useStore()
  return (
    <DashboardLayout>
      {loading || storeLoading || !user ? (
        <PageSkeleton variant="table" />
      ) : (
        // Each store has its own staff record: start over when it changes.
        <MyWork key={`${user.id}:${activeStore?.id ?? ''}`} />
      )}
    </DashboardLayout>
  )
}
