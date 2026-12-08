'use client'

import Allow from '@/components/Allow'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import DashboardLayout from '@/components/layout/DashboardLayout'
import PageSkeleton from '@/components/layout/PageSkeleton'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Plus, Pencil, Trash2, Power, MoreVertical, ArrowLeft, Download, Search, Tags, ListPlus } from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import { Switch } from '@/components/ui/switch'
import { FieldError } from '@/components/ui/field-error'
import { useFormErrors } from '@/hooks/useFormErrors'
import { cn, formatDate } from '@/lib/utils'
import { accountingExportDateStamp, downloadCsv } from '@/lib/accountingExport'
import { usePagination } from '@/hooks/usePagination'
import PaginationControls from '@/components/ui/pagination-controls'
import PageHeaderActions from '@/components/layout/PageHeaderActions'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { notifyError, notifySuccess } from '@/lib/notify'
import BulkCategoryDialog from '@/components/BulkCategoryDialog'

interface ExpenseCategory {
  id: string
  name: string
  description: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export default function ExpenseCategoriesPage() {
  const { user, loading: authLoading } = useAuth()
  const {
    fieldErrors,
    clearFieldError,
    validateRequired,
    handleApiError,
  } = useFormErrors()
  const { confirm, confirmDialog } = useConfirmDialog()
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isBulkOpen, setIsBulkOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState<ExpenseCategory | null>(null)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [formData, setFormData] = useState({ name: '', description: '', is_active: true })

  useEffect(() => {
    if (!authLoading && user) fetchCategories()
  }, [authLoading, user])

  const query = search.trim().toLowerCase()
  const filteredCategories = query
    ? categories.filter((cat) =>
        cat.name.toLowerCase().includes(query) ||
        (cat.description || '').toLowerCase().includes(query)
      )
    : categories

  const { page, setPage, totalPages, totalItems, paginatedItems, resetPage, pageSize } = usePagination(filteredCategories)

  useEffect(() => {
    resetPage()
  }, [search])

  const fetchCategories = async () => {
    try {
      const res = await apiFetch('/expense-categories')
      if (res.ok) setCategories(await res.json())
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const openCreateDialog = () => {
    setEditingCategory(null)
    setFormData({ name: '', description: '', is_active: true })
    setIsDialogOpen(true)
  }

  const handleEdit = (cat: ExpenseCategory) => {
    setEditingCategory(cat)
    setFormData({ name: cat.name, description: cat.description || '', is_active: cat.is_active })
    setIsDialogOpen(true)
  }

  const handleSubmit = async () => {
    if (!validateRequired(formData, { name: 'Name' })) return
    setSaving(true)
    try {
      const url = editingCategory
        ? `/expense-categories/${editingCategory.id}`
        : '/expense-categories'
      const method = editingCategory ? 'PUT' : 'POST'
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      if (res.ok) {
        setIsDialogOpen(false)
        setEditingCategory(null)
        setFormData({ name: '', description: '', is_active: true })
        notifySuccess(editingCategory ? 'Expense category updated' : 'Expense category created')
        fetchCategories()
      } else {
        await handleApiError(res)
      }
    } catch (err) {
      notifyError('An error occurred')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!(await confirm({
      title: 'Delete expense category?',
      description: 'Are you sure you want to delete this expense category? This action cannot be undone.',
    }))) return
    try {
      const res = await apiFetch(`/expense-categories/${id}`, { method: 'DELETE' })
      if (res.ok) {
        notifySuccess('Expense category deleted')
        fetchCategories()
      } else {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Failed to delete expense category')
      }
    } catch (err) {
      notifyError('An error occurred')
    }
  }

  const handleToggleActive = async (cat: ExpenseCategory) => {
    const enabling = !cat.is_active
    if (!(await confirm({
      title: enabling ? 'Enable expense category?' : 'Disable expense category?',
      description: enabling
        ? 'Enable this expense category so it can be selected for new expenses?'
        : 'Disable this expense category? It will no longer appear when creating expenses.',
      confirmLabel: enabling ? 'Enable' : 'Disable',
      variant: 'default',
    }))) return
    try {
      const res = await apiFetch(`/expense-categories/${cat.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cat.name,
          description: cat.description || '',
          is_active: enabling,
        }),
      })
      if (res.ok) {
        notifySuccess(enabling ? 'Expense category enabled' : 'Expense category disabled')
        fetchCategories()
      } else {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Failed to update expense category')
      }
    } catch (err) {
      notifyError('An error occurred')
    }
  }

  const handleExport = async () => {
    if (filteredCategories.length === 0) {
      notifyError('No expense categories to export')
      return
    }
    const rows: (string | number)[][] = [
      ['Name', 'Description', 'Status', 'Created', 'Last Modified'],
      ...filteredCategories.map((cat) => [
        cat.name,
        cat.description || '',
        cat.is_active ? 'Active' : 'Inactive',
        cat.created_at ? formatDate(cat.created_at) : '',
        cat.updated_at ? formatDate(cat.updated_at) : '',
      ]),
    ]
    try {
      await downloadCsv(`expense_categories_${accountingExportDateStamp()}.csv`, rows, {
        label: 'Exporting expense categories',
      })
      notifySuccess(`Exported ${filteredCategories.length} expense categories`)
    } catch (err) {
      console.error(err)
      notifyError(err instanceof Error ? err.message : 'Failed to export expense categories')
    }
  }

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
        <div className="flex items-center justify-between gap-2">
          <div>
            <Link
              href="/expenses"
              className="mb-0.5 inline-flex items-center text-xs text-gray-500 hover:text-gray-900"
            >
              <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Back to Expenses
            </Link>
            <h1 className="app-page-title whitespace-nowrap">Expense Categories</h1>
          </div>
          <PageHeaderActions>
            <Button variant="outline" onClick={handleExport} disabled={filteredCategories.length === 0}>
              <Download className="mr-2 h-4 w-4" /> Export
            </Button>
            <Allow any="expense_categories.manage"><Button variant="outline" onClick={() => setIsBulkOpen(true)}>
              <ListPlus className="mr-2 h-4 w-4" /> Bulk Add
            </Button></Allow>
            <Allow any="expense_categories.manage"><Button onClick={openCreateDialog}>
              <Plus className="mr-2 h-4 w-4" /> Add Category
            </Button></Allow>
          </PageHeaderActions>
        </div>

        <Card>
          <CardContent className="p-0">
            <div className="border-b p-4">
              <div className="relative max-w-sm">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  placeholder="Search categories..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Last Modified</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedItems.map((cat) => (
                  <TableRow key={cat.id}>
                    <TableCell className="font-medium">{cat.name}</TableCell>
                    <TableCell>{cat.description || '—'}</TableCell>
                    <TableCell>
                      <StatusBadge status={cat.is_active ? 'active' : 'inactive'} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-gray-600">
                      {cat.created_at ? formatDate(cat.created_at) : '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-gray-600">
                      {cat.updated_at ? formatDate(cat.updated_at) : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <Allow any="expense_categories.manage"><DropdownMenuItem onClick={() => handleEdit(cat)}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem></Allow>
                          <Allow any="expense_categories.manage"><DropdownMenuItem onClick={() => handleToggleActive(cat)}>
                            <Power className="mr-2 h-4 w-4" />
                            {cat.is_active ? 'Disable' : 'Enable'}
                          </DropdownMenuItem></Allow>
                          <Allow any="expense_categories.manage"><DropdownMenuItem onClick={() => handleDelete(cat.id)} className="text-red-600">
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </DropdownMenuItem></Allow>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredCategories.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="px-4 py-4">
                      {categories.length === 0 ? (
                        <PremiumEmpty
                          icon={Tags}
                          title="No expense categories yet"
                          hint="Create categories to organise your expenses."
                        />
                      ) : (
                        <p className="py-6 text-center text-sm text-gray-500">No categories match your search</p>
                      )}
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
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingCategory ? 'Edit Expense Category' : 'Add Expense Category'}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Name *</Label>
                <Input
                  value={formData.name}
                  onChange={(e) => {
                    clearFieldError('name')
                    setFormData({ ...formData, name: e.target.value })
                  }}
                  placeholder="Category name"
                  className={cn(fieldErrors.name && 'border-red-500')}
                />
                <FieldError message={fieldErrors.name} />
              </div>
              <div className="space-y-2">
                <Label>Description</Label>
                <Input
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Description"
                />
              </div>
              <div className="flex items-center gap-2.5">
                <Switch
                  id="is_active"
                  checked={formData.is_active}
                  onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked as boolean })}
                />
                <Label htmlFor="is_active">Active</Label>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleSubmit} disabled={saving}>
                {editingCategory ? 'Update' : 'Create'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <BulkCategoryDialog
          open={isBulkOpen}
          onOpenChange={setIsBulkOpen}
          endpoint="/expense-categories/bulk/create"
          title="Bulk Add Expense Categories"
          placeholder={'Fuel\nCourier | Shipping and delivery charges\nInternet | Broadband and mobile data'}
          onCreated={fetchCategories}
        />

        {confirmDialog}
      </div>
    </DashboardLayout>
  )
}
