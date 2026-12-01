'use client'

import Allow from '@/components/Allow'
import StaffLoginDialog from '@/components/StaffLoginDialog'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import DashboardLayout from '@/components/layout/DashboardLayout'
import PageSkeleton from '@/components/layout/PageSkeleton'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { can } from '@/lib/permissions'
import { KeyRound, Plus, Pencil, Trash2, Search, MoreVertical, Power, Download, Wallet, Sparkles, Users } from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import { usePagination } from '@/hooks/usePagination'
import PaginationControls from '@/components/ui/pagination-controls'
import { accountingExportDateStamp, downloadCsv } from '@/lib/accountingExport'
import { notifyError, notifySuccess } from '@/lib/notify'
import { formatDate } from '@/lib/utils'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import PageHeaderActions from '@/components/layout/PageHeaderActions'
import {
  useBankAccounts,
  CASH_IN_HAND_ACCOUNT,
  bankAccountIdForApi,
  defaultBankAccountSelection,
} from '@/hooks/useBankAccounts'

interface Staff {
  id: string
  name: string
  phone: string
  email: string
  address?: string
  designation: string
  department: string
  salary: number
  salary_type: string
  is_active: boolean
  joining_date: string
  bank_name?: string
  account_number?: string
  ifsc_code?: string
  aadhar_number?: string
  pan_number?: string
  notes?: string
  created_at?: string
  updated_at?: string
}

export default function StaffPage() {
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const { confirm, confirmDialog } = useConfirmDialog()
  const [staffs, setStaffs] = useState<Staff[]>([])
  const [balances, setBalances] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [departmentFilter, setDepartmentFilter] = useState('all')
  const [designationFilter, setDesignationFilter] = useState('all')
  const [salaryTypeFilter, setSalaryTypeFilter] = useState('all')
  const [selectedStaff, setSelectedStaff] = useState<Set<string>>(new Set())
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null)
  const [advanceStaff, setAdvanceStaff] = useState<Staff | null>(null)
  const [loginStaff, setLoginStaff] = useState<Staff | null>(null)
  const [advanceDate, setAdvanceDate] = useState(new Date().toISOString().split('T')[0])
  const [advanceAmount, setAdvanceAmount] = useState('')
  const [advanceSaving, setAdvanceSaving] = useState(false)
  const [advancePaidFrom, setAdvancePaidFrom] = useState(CASH_IN_HAND_ACCOUNT)
  const [extraStaff, setExtraStaff] = useState<Staff | null>(null)
  const [extraDate, setExtraDate] = useState(new Date().toISOString().split('T')[0])
  const [extraAmount, setExtraAmount] = useState('')
  const [extraDirection, setExtraDirection] = useState<'add' | 'deduct'>('deduct')
  const [extraReason, setExtraReason] = useState('')
  const [extraPayNow, setExtraPayNow] = useState(true)
  const [extraSaving, setExtraSaving] = useState(false)
  const [extraPaidFrom, setExtraPaidFrom] = useState(CASH_IN_HAND_ACCOUNT)
  const { accounts: bankAccounts, primaryAccount, refresh: refreshBankAccounts } = useBankAccounts()
  const activeBankAccounts = bankAccounts.filter((a) => a.is_active)
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    designation: '',
    department: '',
    joining_date: '',
    salary: 0,
    salary_type: 'monthly',
    bank_name: '',
    account_number: '',
    ifsc_code: '',
    aadhar_number: '',
    pan_number: '',
    notes: ''
  })

  useEffect(() => { if (!authLoading && user) fetchStaffs() }, [authLoading, user])

  const fetchStaffs = async () => {
    try {
      const [staffRes, balanceRes] = await Promise.all([
        apiFetch('/staff'),
        apiFetch('/staff/balances'),
      ])
      if (staffRes.ok) setStaffs(await staffRes.json())
      if (balanceRes.ok) setBalances(await balanceRes.json())
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }

  const handleSubmit = async () => {
    if (!formData.name.trim()) {
      notifyError('Staff name is required')
      return
    }
    try {
      const url = editingStaff ? `/staff/${editingStaff.id}` : '/staff'
      const method = editingStaff ? 'PUT' : 'POST'
      const payload = {
        ...formData,
        name: formData.name.trim(),
        joining_date: formData.joining_date
          ? new Date(formData.joining_date).toISOString()
          : null,
        is_active: editingStaff ? editingStaff.is_active : true,
      }
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        setIsDialogOpen(false)
        setEditingStaff(null)
        resetForm()
        fetchStaffs()
        notifySuccess(editingStaff ? 'Staff updated successfully' : 'Staff created successfully')
      } else {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Failed to save staff')
      }
    } catch (err) {
      console.error(err)
      notifyError('Failed to save staff')
    }
  }

  const resetForm = () => {
    setFormData({
      name: '',
      phone: '',
      email: '',
      address: '',
      designation: '',
      department: '',
      joining_date: '',
      salary: 0,
      salary_type: 'monthly',
      bank_name: '',
      account_number: '',
      ifsc_code: '',
      aadhar_number: '',
      pan_number: '',
      notes: ''
    })
  }

  const handleEdit = (s: Staff) => {
    setEditingStaff(s)
    setFormData({
      name: s.name,
      phone: s.phone,
      email: s.email,
      address: s.address || '',
      designation: s.designation,
      department: s.department,
      joining_date: s.joining_date?.split('T')[0] || '',
      salary: s.salary,
      salary_type: s.salary_type,
      bank_name: s.bank_name || '',
      account_number: s.account_number || '',
      ifsc_code: s.ifsc_code || '',
      aadhar_number: s.aadhar_number || '',
      pan_number: s.pan_number || '',
      notes: s.notes || ''
    })
    setIsDialogOpen(true)
  }

  const handleDelete = async (id: string) => {
    if (!(await confirm({
      title: 'Delete staff member?',
      description: 'Are you sure you want to delete this staff member? This action cannot be undone.',
    }))) return
    try {
      const res = await apiFetch(`/staff/${id}`, { method: 'DELETE' })
      if (res.ok) {
        fetchStaffs()
      }
    } catch (err) { console.error(err) }
  }

  const handleToggleActive = async (s: Staff) => {
    const enabling = !s.is_active
    if (!(await confirm({
      title: enabling ? 'Enable staff?' : 'Disable staff?',
      description: enabling
        ? `Enable ${s.name}?`
        : `Disable ${s.name}?`,
      confirmLabel: enabling ? 'Enable' : 'Disable',
      variant: 'default',
    }))) return
    try {
      const res = await apiFetch('/staff/bulk/update-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: [s.id],
          is_active: enabling,
        }),
      })
      if (res.ok) {
        fetchStaffs()
      }
    } catch (err) { console.error(err) }
  }

  const openAdvanceDialog = (s: Staff) => {
    setAdvanceStaff(s)
    setAdvanceDate(new Date().toISOString().split('T')[0])
    setAdvanceAmount('')
    setAdvancePaidFrom(defaultBankAccountSelection(bankAccounts, primaryAccount))
  }

  const handlePayAdvance = async () => {
    if (!advanceStaff) return
    const amount = parseFloat(advanceAmount)
    if (!advanceDate) {
      notifyError('Advance date is required')
      return
    }
    if (!amount || amount <= 0) {
      notifyError('Enter a valid advance amount')
      return
    }
    setAdvanceSaving(true)
    try {
      const res = await apiFetch('/staff/advances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staff_id: advanceStaff.id,
          amount,
          advance_date: new Date(advanceDate).toISOString(),
          reason: 'Advance salary',
          payment_mode: advancePaidFrom === CASH_IN_HAND_ACCOUNT ? 'cash' : 'bank_transfer',
          bank_account_id: bankAccountIdForApi(advancePaidFrom),
        }),
      })
      if (res.ok) {
        notifySuccess(`Advance salary of ${formatCurrency(amount)} recorded for ${advanceStaff.name}`)
        setAdvanceStaff(null)
        refreshBankAccounts()
      } else {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Failed to record advance salary')
      }
    } catch (err) {
      console.error(err)
      notifyError('Failed to record advance salary')
    } finally {
      setAdvanceSaving(false)
    }
  }

  const openExtraDialog = (s: Staff) => {
    setExtraStaff(s)
    setExtraDate(new Date().toISOString().split('T')[0])
    setExtraAmount('')
    setExtraDirection('deduct')
    setExtraReason('')
    setExtraPayNow(true)
    setExtraPaidFrom(defaultBankAccountSelection(bankAccounts, primaryAccount))
  }

  const handleSaveExtra = async () => {
    if (!extraStaff) return
    const amount = parseFloat(extraAmount)
    if (!extraDate) {
      notifyError('Date is required')
      return
    }
    if (!amount || amount <= 0) {
      notifyError('Enter a valid amount')
      return
    }
    setExtraSaving(true)
    try {
      const res = await apiFetch('/staff/extras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staff_id: extraStaff.id,
          direction: extraDirection,
          amount,
          reason: extraReason,
          entry_date: new Date(extraDate).toISOString(),
          redeem_now: extraPayNow,
          payment_mode: extraPaidFrom === CASH_IN_HAND_ACCOUNT ? 'cash' : 'bank_transfer',
          bank_account_id: extraPayNow ? bankAccountIdForApi(extraPaidFrom) : null,
        }),
      })
      if (res.ok) {
        notifySuccess(
          extraDirection === 'add'
            ? `Extra payable of ${formatCurrency(amount)} recorded for ${extraStaff.name}`
            : `Extra amount of ${formatCurrency(amount)} recorded for ${extraStaff.name}`
        )
        setExtraStaff(null)
        fetchStaffs()
        if (extraPayNow) refreshBankAccounts()
      } else {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Failed to record extra amount')
      }
    } catch (err) {
      console.error(err)
      notifyError('Failed to record extra amount')
    } finally {
      setExtraSaving(false)
    }
  }

  const handleSelectStaff = (id: string) => {
    const next = new Set(selectedStaff)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedStaff(next)
  }

  const handleSelectAll = () => {
    if (selectedStaff.size === filteredStaffs.length) {
      setSelectedStaff(new Set())
    } else {
      setSelectedStaff(new Set(filteredStaffs.map((s) => s.id)))
    }
  }

  const handleBulkDelete = async () => {
    if (selectedStaff.size === 0) return
    if (!(await confirm({
      title: 'Delete staff members?',
      description: `Are you sure you want to delete ${selectedStaff.size} staff members? This action cannot be undone.`,
    }))) return
    try {
      const res = await apiFetch('/staff/bulk/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(selectedStaff) }),
      })
      if (res.ok) {
        setSelectedStaff(new Set())
        fetchStaffs()
      }
    } catch (err) { console.error(err) }
  }

  const handleBulkStatus = async (action: 'enable' | 'disable') => {
    if (selectedStaff.size === 0) return
    const count = selectedStaff.size
    if (!(await confirm({
      title: action === 'enable' ? 'Enable staff?' : 'Disable staff?',
      description: action === 'enable'
        ? `Enable ${count} selected staff member${count === 1 ? '' : 's'}?`
        : `Disable ${count} selected staff member${count === 1 ? '' : 's'}?`,
      confirmLabel: action === 'enable' ? 'Enable' : 'Disable',
      variant: 'default',
    }))) return
    try {
      const res = await apiFetch('/staff/bulk/update-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: Array.from(selectedStaff),
          is_active: action === 'enable',
        }),
      })
      if (res.ok) {
        setSelectedStaff(new Set())
        fetchStaffs()
      }
    } catch (err) { console.error(err) }
  }

  const formatCurrency = (val: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(val)

  const formatSalaryType = (salaryType: string) => {
    if (salaryType === 'daily') return 'Daily'
    if (salaryType === 'hourly') return 'Hourly'
    return 'Monthly'
  }

  const filteredStaffs = staffs.filter((s) => {
    const query = search.toLowerCase()
    const matchesSearch =
      !search ||
      s.name.toLowerCase().includes(query) ||
      s.phone?.includes(search) ||
      s.email?.toLowerCase().includes(query) ||
      s.designation?.toLowerCase().includes(query) ||
      s.department?.toLowerCase().includes(query)

    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && s.is_active) ||
      (statusFilter === 'inactive' && !s.is_active)

    const matchesDepartment =
      departmentFilter === 'all' || s.department === departmentFilter

    const matchesDesignation =
      designationFilter === 'all' || s.designation === designationFilter

    const matchesSalaryType =
      salaryTypeFilter === 'all' || s.salary_type === salaryTypeFilter

    return matchesSearch && matchesStatus && matchesDepartment && matchesDesignation && matchesSalaryType
  })

  const departments = [...new Set(staffs.map((s) => s.department).filter(Boolean))].sort()
  const designations = [...new Set(staffs.map((s) => s.designation).filter(Boolean))].sort()

  const handleExport = async () => {
    const exportList =
      selectedStaff.size > 0
        ? filteredStaffs.filter((s) => selectedStaff.has(s.id))
        : filteredStaffs

    const rows: (string | number)[][] = [
      [
        'Name',
        'Phone',
        'Email',
        'Designation',
        'Department',
        'Joining Date',
        'Salary',
        'Salary Type',
        'Balance Due',
        'Status',
        'Address',
        'Bank Name',
        'Account Number',
        'IFSC Code',
        'Aadhar Number',
        'PAN Number',
        'Notes',
        'Created',
        'Last Updated',
      ],
      ...exportList.map((s) => [
        s.name,
        s.phone || '',
        s.email || '',
        s.designation || '',
        s.department || '',
        s.joining_date ? formatDate(s.joining_date) : '',
        s.salary,
        formatSalaryType(s.salary_type),
        balances[s.id] ?? '',
        s.is_active ? 'Active' : 'Inactive',
        s.address || '',
        s.bank_name || '',
        s.account_number || '',
        s.ifsc_code || '',
        s.aadhar_number || '',
        s.pan_number || '',
        s.notes || '',
        s.created_at ? formatDate(s.created_at) : '',
        s.updated_at ? formatDate(s.updated_at) : '',
      ]),
    ]
    await downloadCsv(`staff_${accountingExportDateStamp()}.csv`, rows, { label: 'Exporting staff' })
  }

  const { page, setPage, totalPages, totalItems, paginatedItems, resetPage, pageSize } = usePagination(filteredStaffs)

  useEffect(() => {
    resetPage()
    setSelectedStaff(new Set())
  }, [search, statusFilter, departmentFilter, designationFilter, salaryTypeFilter])

  if (authLoading || loading) {
    return (
      <DashboardLayout>
        <PageSkeleton />
      </DashboardLayout>
    )
  }

  return (
    <DashboardLayout>
      <div className="space-y-3">
        <div className="app-page-subheader">
          <h1 className="app-page-title">Staff Management</h1>
          <PageHeaderActions>
            <Button variant="outline" onClick={handleExport} disabled={loading || filteredStaffs.length === 0}>
              <Download className="mr-2 h-4 w-4" /> Export
            </Button>
            <Allow any="staff.create"><Button onClick={() => { setEditingStaff(null); resetForm(); setIsDialogOpen(true) }}><Plus className="mr-2 h-4 w-4" /> Add Staff</Button></Allow>
          </PageHeaderActions>
        </div>

        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <div className="relative flex-1 min-w-[220px] sm:max-w-sm">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  placeholder="Search by name, phone, email..."
                  className="pl-10"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full sm:w-[150px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
              <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                <SelectTrigger className="w-full sm:w-[170px]">
                  <SelectValue placeholder="Department" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {departments.map((department) => (
                    <SelectItem key={department} value={department}>
                      {department}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={designationFilter} onValueChange={setDesignationFilter}>
                <SelectTrigger className="w-full sm:w-[170px]">
                  <SelectValue placeholder="Designation" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Designations</SelectItem>
                  {designations.map((designation) => (
                    <SelectItem key={designation} value={designation}>
                      {designation}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={salaryTypeFilter} onValueChange={setSalaryTypeFilter}>
                <SelectTrigger className="w-full sm:w-[150px]">
                  <SelectValue placeholder="Salary Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Salary Types</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="hourly">Hourly</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          {selectedStaff.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
              <span className="text-sm text-gray-600">{selectedStaff.size} selected</span>
              <Allow any="staff.update"><Button variant="outline" size="sm" onClick={() => handleBulkStatus('enable')}>
                <Power className="mr-2 h-4 w-4" /> Enable
              </Button></Allow>
              <Allow any="staff.update"><Button variant="outline" size="sm" onClick={() => handleBulkStatus('disable')}>
                <Power className="mr-2 h-4 w-4" /> Disable
              </Button></Allow>
              <Allow any="staff.delete"><Button variant="destructive" size="sm" onClick={handleBulkDelete}>
                <Trash2 className="mr-2 h-4 w-4" /> Delete
              </Button></Allow>
            </div>
          )}
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={selectedStaff.size === filteredStaffs.length && filteredStaffs.length > 0}
                      onCheckedChange={handleSelectAll}
                    />
                  </TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Designation</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Salary</TableHead>
                  <TableHead className="text-right">Balance Due</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Added Date</TableHead>
                  <TableHead>Updated Date</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedItems.map((s) => (
                  <TableRow
                    key={s.id}
                    className="cursor-pointer"
                    onClick={() => router.push(`/staff/${s.id}`)}
                  >
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selectedStaff.has(s.id)}
                        onCheckedChange={() => handleSelectStaff(s.id)}
                      />
                    </TableCell>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell>{s.phone}</TableCell>
                    <TableCell>{s.designation}</TableCell>
                    <TableCell>{s.department}</TableCell>
                    <TableCell>{formatCurrency(s.salary)}/{s.salary_type === 'monthly' ? 'mo' : s.salary_type === 'daily' ? 'day' : 'hr'}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">
                      {balances[s.id] === undefined ? (
                        '—'
                      ) : (
                        <span
                          className={
                            balances[s.id] < 0
                              ? 'font-medium text-red-600'
                              : balances[s.id] > 0
                                ? 'font-medium text-green-600'
                                : 'text-gray-500'
                          }
                        >
                          {formatCurrency(balances[s.id])}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={s.is_active ? 'active' : 'inactive'} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-gray-600">
                      {s.created_at ? formatDate(s.created_at) : '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-gray-600">
                      {s.updated_at ? formatDate(s.updated_at) : '—'}
                    </TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <Allow any="staff.update"><DropdownMenuItem onClick={() => handleEdit(s)}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem></Allow>
                          {can(user, 'staff.update') && can(user, 'staff.salary') && (
                            <DropdownMenuItem onClick={() => setLoginStaff(s)}>
                              <KeyRound className="mr-2 h-4 w-4" />
                              Login account
                            </DropdownMenuItem>
                          )}
                          <Allow any="payroll.advances"><DropdownMenuItem onClick={() => openAdvanceDialog(s)}>
                            <Wallet className="mr-2 h-4 w-4" />
                            Pay Advance Salary
                          </DropdownMenuItem></Allow>
                          <Allow any="payroll.advances"><DropdownMenuItem onClick={() => openExtraDialog(s)}>
                            <Sparkles className="mr-2 h-4 w-4" />
                            Extra Amount
                          </DropdownMenuItem></Allow>
                          <Allow any="staff.update"><DropdownMenuItem onClick={() => handleToggleActive(s)}>
                            <Power className="mr-2 h-4 w-4" />
                            {s.is_active ? 'Disable' : 'Enable'}
                          </DropdownMenuItem></Allow>
                          <Allow any="staff.delete"><DropdownMenuItem onClick={() => handleDelete(s.id)} className="text-red-600">
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </DropdownMenuItem></Allow>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredStaffs.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={11} className="px-4 py-4">
                      <PremiumEmpty
                        icon={Users}
                        title="No staff found"
                        hint="Add team members to manage attendance, payroll and extras."
                      />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <PaginationControls
              page={page}
              totalPages={totalPages}
              totalItems={totalItems}
              pageSize={pageSize}
              onPageChange={setPage}
            />
          </CardContent>
        </Card>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>{editingStaff ? 'Edit Staff' : 'Add Staff'}</DialogTitle></DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
                <div className="space-y-2"><Label>Name *</Label><Input value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} /></div>
                <div className="space-y-2"><Label>Phone</Label><Input value={formData.phone} onChange={(e) => setFormData({...formData, phone: e.target.value})} /></div>
                <div className="space-y-2"><Label>Email</Label><Input type="email" value={formData.email} onChange={(e) => setFormData({...formData, email: e.target.value})} /></div>
                <div className="space-y-2"><Label>Designation</Label><Input value={formData.designation} onChange={(e) => setFormData({...formData, designation: e.target.value})} /></div>
                <div className="space-y-2"><Label>Department</Label><Input value={formData.department} onChange={(e) => setFormData({...formData, department: e.target.value})} /></div>
                <div className="space-y-2"><Label>Joining Date</Label><Input type="date" value={formData.joining_date} onChange={(e) => setFormData({...formData, joining_date: e.target.value})} /></div>
                <div className="space-y-2"><Label>Salary</Label><Input type="number" value={formData.salary} onChange={(e) => setFormData({...formData, salary: parseFloat(e.target.value) || 0})} /></div>
                <div className="space-y-2"><Label>Salary Type</Label>
                  <Select value={formData.salary_type} onValueChange={(v) => setFormData({...formData, salary_type: v})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="monthly">Monthly</SelectItem><SelectItem value="daily">Daily</SelectItem><SelectItem value="hourly">Hourly</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2"><Label>Address</Label><Input value={formData.address} onChange={(e) => setFormData({...formData, address: e.target.value})} /></div>
              <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
                <div className="space-y-2"><Label>Bank Name</Label><Input value={formData.bank_name} onChange={(e) => setFormData({...formData, bank_name: e.target.value})} /></div>
                <div className="space-y-2"><Label>Account Number</Label><Input value={formData.account_number} onChange={(e) => setFormData({...formData, account_number: e.target.value})} /></div>
                <div className="space-y-2"><Label>IFSC Code</Label><Input value={formData.ifsc_code} onChange={(e) => setFormData({...formData, ifsc_code: e.target.value})} /></div>
                <div className="space-y-2"><Label>Aadhar Number</Label><Input value={formData.aadhar_number} onChange={(e) => setFormData({...formData, aadhar_number: e.target.value})} /></div>
                <div className="space-y-2"><Label>PAN Number</Label><Input value={formData.pan_number} onChange={(e) => setFormData({...formData, pan_number: e.target.value})} /></div>
              </div>
              <div className="space-y-2"><Label>Notes</Label><Input value={formData.notes} onChange={(e) => setFormData({...formData, notes: e.target.value})} /></div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleSubmit}>{editingStaff ? 'Update' : 'Create'}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <StaffLoginDialog staff={loginStaff} onClose={() => setLoginStaff(null)} />

        <Dialog open={advanceStaff !== null} onOpenChange={(open) => { if (!open) setAdvanceStaff(null) }}>
          <DialogContent className="max-w-md">
            <DialogHeader><DialogTitle>Pay Advance Salary — {advanceStaff?.name}</DialogTitle></DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label>Advance Date *</Label>
                <Input type="date" value={advanceDate} onChange={(e) => setAdvanceDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Amount *</Label>
                <Input type="number" min="0" step="0.01" value={advanceAmount} onChange={(e) => setAdvanceAmount(e.target.value)} placeholder="0.00" />
              </div>
              <div className="space-y-2">
                <Label>Paid From *</Label>
                <Select value={advancePaidFrom} onValueChange={setAdvancePaidFrom}>
                  <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={CASH_IN_HAND_ACCOUNT}>Cash in-hand</SelectItem>
                    {activeBankAccounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        {account.account_name}
                        {account.bank_name ? ` (${account.bank_name})` : ''}
                        {` — ${formatCurrency(account.balance)}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">
                The advance is recorded as a Staff Advance expense, deducted from the selected account&apos;s balance, and is automatically deducted from the next payroll for this staff member.
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAdvanceStaff(null)} disabled={advanceSaving}>Cancel</Button>
              <Allow any="payroll.advances"><Button onClick={handlePayAdvance} disabled={advanceSaving}>{advanceSaving ? 'Saving...' : 'Pay Advance'}</Button></Allow>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={extraStaff !== null} onOpenChange={(open) => { if (!open) setExtraStaff(null) }}>
          <DialogContent className="max-w-md">
            <DialogHeader><DialogTitle>Extra Amount — {extraStaff?.name}</DialogTitle></DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label>Direction *</Label>
                <Select value={extraDirection} onValueChange={(v: 'add' | 'deduct') => setExtraDirection(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="deduct">Deduct from next salary</SelectItem>
                    <SelectItem value="add">Add to next salary</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Date *</Label>
                <Input type="date" value={extraDate} onChange={(e) => setExtraDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Amount *</Label>
                <Input type="number" min="0" step="0.01" value={extraAmount} onChange={(e) => setExtraAmount(e.target.value)} placeholder="0.00" />
              </div>
              <div className="space-y-2">
                <Label>Reason</Label>
                <Input value={extraReason} onChange={(e) => setExtraReason(e.target.value)} placeholder="e.g. Extra draw, incentive, reimbursement" />
              </div>
              <div className="flex items-start gap-3">
                <Switch
                  id="extra-pay-now"
                  checked={extraPayNow}
                  onCheckedChange={(checked) => setExtraPayNow(checked === true)}
                />
                <div className="space-y-1">
                  <Label htmlFor="extra-pay-now" className="cursor-pointer">Pay out now</Label>
                  <p className="text-xs text-muted-foreground">
                    {extraDirection === 'add'
                      ? 'Pays immediately and settles it — no payroll adjustment. Unchecked, it stays due and is added to the next salary.'
                      : 'Pays now as a Staff Extra expense; it still stays due and is deducted from the next salary. Unchecked, it only stays due.'}
                  </p>
                </div>
              </div>
              {extraPayNow && (
                <div className="space-y-2">
                  <Label>Paid From *</Label>
                  <Select value={extraPaidFrom} onValueChange={setExtraPaidFrom}>
                    <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={CASH_IN_HAND_ACCOUNT}>Cash in-hand</SelectItem>
                      {activeBankAccounts.map((account) => (
                        <SelectItem key={account.id} value={account.id}>
                          {account.account_name}
                          {account.bank_name ? ` (${account.bank_name})` : ''}
                          {` — ${formatCurrency(account.balance)}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setExtraStaff(null)} disabled={extraSaving}>Cancel</Button>
              <Allow any="payroll.advances"><Button onClick={handleSaveExtra} disabled={extraSaving}>{extraSaving ? 'Saving...' : 'Save'}</Button></Allow>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {confirmDialog}
      </div>
    </DashboardLayout>
  )
}
