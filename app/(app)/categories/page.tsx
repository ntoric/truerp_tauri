'use client'

import Allow from '@/components/Allow'
import { useEffect, useState } from 'react'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import DashboardLayout from '@/components/layout/DashboardLayout'
import PageSkeleton from '@/components/layout/PageSkeleton'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Plus, Pencil, Trash2, FileText, Power, MoreVertical, Download, Search, Tags, ListPlus, CornerDownRight } from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import { accountingExportDateStamp, downloadCsv } from '@/lib/accountingExport'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { notifyError, notifySuccess } from '@/lib/notify'
import { FieldError } from '@/components/ui/field-error'
import { useFormErrors } from '@/hooks/useFormErrors'
import { asArray, cn, formatDate } from '@/lib/utils'
import { DEFAULT_PAGE_SIZE } from '@/hooks/usePagination'
import PaginationControls from '@/components/ui/pagination-controls'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import PageHeaderActions from '@/components/layout/PageHeaderActions'
import BrandLoader from '@/components/BrandLoader'
import { SearchableSelect } from '@/components/ui/searchable-select'
import BulkCategoryDialog from '@/components/BulkCategoryDialog'

interface Category {
  id: string
  name: string
  description: string
  parent_id?: string | null
  parent?: { id: string; name: string } | null
  is_active: boolean
  created_at: string
  updated_at: string
}

const emptyForm = { name: '', description: '', parent_id: '', is_active: true }

export default function CategoriesPage() {
  const { user, loading: authLoading } = useAuth()
  const {
    fieldErrors,
    clearFieldError,
    validateRequired,
    handleApiError,
  } = useFormErrors()
  const { confirm, confirmDialog } = useConfirmDialog()
  const [categories, setCategories] = useState<Category[]>([])
  const [parentOptions, setParentOptions] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [showDraftsModal, setShowDraftsModal] = useState(false)
  const [drafts, setDrafts] = useState<any[]>([])
  const [loadingDraft, setLoadingDraft] = useState(false)
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(new Set())
  const [formData, setFormData] = useState(emptyForm)
  const [isBulkOpen, setIsBulkOpen] = useState(false)

  const [searchQuery, setSearchQuery] = useState<string>('')
  const [debouncedSearch, setDebouncedSearch] = useState<string>('')

  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const pageSize = DEFAULT_PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  useEffect(() => {
    if (!authLoading && user) fetchCategories()
  }, [authLoading, user, page, debouncedSearch])

  // Debounce the search box so each keystroke doesn't hit the API.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim())
      setPage(1)
      setSelectedCategories(new Set())
    }, 300)
    return () => clearTimeout(timer)
  }, [searchQuery])
  useEffect(() => { if (showDraftsModal && user) fetchDrafts() }, [showDraftsModal, user])

  const fetchParentOptions = async () => {
    try {
      const res = await apiFetch('/categories?parent_id=none')
      if (res.ok) setParentOptions(asArray<Category>(await res.json()))
    } catch (err) { console.error(err) }
  }

  const fetchCategories = async () => {
    void fetchParentOptions()
    try {
      const params = new URLSearchParams({ page: String(page), per_page: String(pageSize), sort: 'tree' })
      if (debouncedSearch) params.append('search', debouncedSearch)
      const res = await apiFetch(`/categories?${params}`)
      if (res.ok) {
        const data = await res.json()
        // The current page may no longer exist after deletions.
        const maxPage = Math.max(1, Math.ceil((data.total ?? 0) / pageSize))
        if (page > maxPage) {
          setPage(maxPage)
          return
        }
        setCategories(asArray<Category>(data.categories))
        setTotal(data.total ?? 0)
      }
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }

  const handleSubmit = async () => {
    if (!validateRequired(formData, { name: 'Name' })) return
    if (
      editingCategory &&
      formData.is_active !== editingCategory.is_active
    ) {
      const enabling = formData.is_active
      if (!(await confirm({
        title: enabling ? 'Enable category?' : 'Disable category?',
        description: enabling
          ? 'Enable this category? This will also enable its sub-categories and all products in it.'
          : 'Disable this category? This will also disable its sub-categories and all products in it.',
        confirmLabel: enabling ? 'Enable' : 'Disable',
        variant: 'default',
      }))) return
    }
    try {
      const url = editingCategory ? `/categories/${editingCategory.id}` : '/categories'
      const method = editingCategory ? 'PUT' : 'POST'
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, parent_id: formData.parent_id || null })
      })
      if (res.ok) {
        setIsDialogOpen(false)
        setEditingCategory(null)
        setFormData(emptyForm)
        fetchCategories()
      } else {
        await handleApiError(res)
      }
    } catch (err) { console.error(err) }
  }

  const handleEdit = (cat: Category) => {
    setEditingCategory(cat)
    setFormData({ name: cat.name, description: cat.description, parent_id: cat.parent_id || '', is_active: cat.is_active })
    setIsDialogOpen(true)
  }

  const openAddDialog = (parentId = '') => {
    setEditingCategory(null)
    setFormData({ ...emptyForm, parent_id: parentId })
    setIsDialogOpen(true)
  }

  const handleDelete = async (id: string) => {
    if (!(await confirm({
      title: 'Delete category?',
      description: 'Are you sure you want to delete this category? This action cannot be undone.',
    }))) return
    try {
      const res = await apiFetch(`/categories/${id}`, { method: 'DELETE' })
      if (res.ok) {
        fetchCategories()
      } else {
        await handleApiError(res)
      }
    } catch (err) { console.error(err) }
  }

  const fetchDrafts = async () => {
    try {
      setLoadingDraft(true)
      const res = await apiFetch('/drafts?entity_type=category')
      if (res.ok) {
        const d = await res.json()
        setDrafts(Array.isArray(d) ? d : Array.isArray(d.data) ? d.data : [])
      }
    } catch (err) { console.error(err) }
    finally { setLoadingDraft(false) }
  }

  const handleSaveDraft = async () => {
    try {
      const title = formData.name || 'Untitled Category'
      const res = await apiFetch('/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity_type: 'category',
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
        setFormData({ ...emptyForm, ...draftData })
        setShowDraftsModal(false)
        setIsDialogOpen(true)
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

  const handleToggleActive = async (categoryId: string, currentStatus: boolean) => {
    const category = categories.find(c => c.id === categoryId)
    if (!category) return
    const enabling = category.is_active
    if (!(await confirm({
      title: enabling ? 'Disable category?' : 'Enable category?',
      description: enabling
        ? 'Are you sure you want to disable this category? This will also disable its sub-categories and all products in it.'
        : 'Are you sure you want to enable this category? This will also enable its sub-categories and all products in it.',
      confirmLabel: enabling ? 'Disable' : 'Enable',
      variant: 'default',
    }))) return
    try {
      const res = await apiFetch(`/categories/${categoryId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: category.name,
          description: category.description,
          parent_id: category.parent_id || null,
          is_active: !category.is_active
        })
      })
      if (res.ok) {
        fetchCategories()
      }
    } catch (err) { console.error(err) }
  }

  const handleExport = async () => {
    // The paginated fetch only holds the current page; exports need every row.
    let allCategories: Category[] = []
    try {
      const res = await apiFetch('/categories?sort=tree')
      if (res.ok) allCategories = asArray<Category>(await res.json())
    } catch (err) { console.error(err) }
    const exportList =
      selectedCategories.size > 0
        ? allCategories.filter((cat) => selectedCategories.has(cat.id))
        : allCategories
    if (exportList.length === 0) {
      notifyError('No categories to export')
      return
    }
    const rows: (string | number)[][] = [
      ['Name', 'Parent Category', 'Description', 'Status', 'Created', 'Last Modified'],
      ...exportList.map((cat) => [
        cat.name,
        cat.parent?.name || '',
        cat.description || '',
        cat.is_active ? 'Active' : 'Inactive',
        cat.created_at ? formatDate(cat.created_at) : '',
        cat.updated_at ? formatDate(cat.updated_at) : '',
      ]),
    ]
    try {
      await downloadCsv(`categories_${accountingExportDateStamp()}.csv`, rows, {
        label: 'Exporting categories',
      })
      notifySuccess(
        selectedCategories.size > 0
          ? `Exported ${exportList.length} selected categories`
          : `Exported ${exportList.length} categories`
      )
    } catch (err) {
      console.error(err)
      notifyError(err instanceof Error ? err.message : 'Failed to export categories')
    }
  }

  const handleSelectCategory = (id: string) => {
    const next = new Set(selectedCategories)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedCategories(next)
  }

  const handleSelectAll = () => {
    if (selectedCategories.size === categories.length) {
      setSelectedCategories(new Set())
    } else {
      setSelectedCategories(new Set(categories.map((cat) => cat.id)))
    }
  }

  const handleBulkDelete = async () => {
    if (selectedCategories.size === 0) return
    if (!(await confirm({
      title: 'Delete categories?',
      description: `Are you sure you want to delete ${selectedCategories.size} categories? This action cannot be undone.`,
    }))) return
    try {
      const res = await apiFetch('/categories/bulk/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(selectedCategories) }),
      })
      if (res.ok) {
        setSelectedCategories(new Set())
        fetchCategories()
      } else {
        await handleApiError(res)
      }
    } catch (err) {
      console.error(err)
    }
  }

  const handleBulkStatus = async (action: 'enable' | 'disable') => {
    if (selectedCategories.size === 0) return
    const count = selectedCategories.size
    if (!(await confirm({
      title: action === 'enable' ? 'Enable categories?' : 'Disable categories?',
      description: action === 'enable'
        ? `Enable ${count} selected categor${count === 1 ? 'y' : 'ies'} and their products?`
        : `Disable ${count} selected categor${count === 1 ? 'y' : 'ies'} and their products?`,
      confirmLabel: action === 'enable' ? 'Enable' : 'Disable',
      variant: 'default',
    }))) return
    try {
      const res = await apiFetch('/categories/bulk/update-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: Array.from(selectedCategories),
          is_active: action === 'enable',
        }),
      })
      if (res.ok) {
        setSelectedCategories(new Set())
        fetchCategories()
      }
    } catch (err) {
      console.error(err)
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
        <div className="app-page-subheader">
          <h1 className="app-page-title">Product Categories</h1>
          <PageHeaderActions>
            <Button variant="outline" onClick={handleExport} disabled={categories.length === 0}>
              <Download className="mr-2 h-4 w-4" /> Export
            </Button>
            <Button variant="outline" onClick={() => setShowDraftsModal(true)}>
              <FileText className="mr-2 h-4 w-4" /> Drafts
            </Button>
            <Allow any="categories.manage"><Button variant="outline" onClick={() => setIsBulkOpen(true)}>
              <ListPlus className="mr-2 h-4 w-4" /> Bulk Add
            </Button></Allow>
            <Allow any="categories.manage"><Button onClick={() => openAddDialog()}>
              <Plus className="mr-2 h-4 w-4" /> Add Category
            </Button></Allow>
          </PageHeaderActions>
        </div>

        <Card>
          {selectedCategories.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
              <span className="text-sm text-gray-600">{selectedCategories.size} selected</span>
              <Allow any="categories.manage"><Button variant="outline" size="sm" onClick={() => handleBulkStatus('enable')}>
                <Power className="mr-2 h-4 w-4" /> Enable
              </Button></Allow>
              <Allow any="categories.manage"><Button variant="outline" size="sm" onClick={() => handleBulkStatus('disable')}>
                <Power className="mr-2 h-4 w-4" /> Disable
              </Button></Allow>
              <Allow any="categories.manage"><Button variant="destructive" size="sm" onClick={handleBulkDelete}>
                <Trash2 className="mr-2 h-4 w-4" /> Delete
              </Button></Allow>
            </div>
          )}
          <CardContent className="p-0">
            <div className="p-4 border-b">
              <div className="relative max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Search categories..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={selectedCategories.size === categories.length && categories.length > 0}
                      onCheckedChange={handleSelectAll}
                    />
                  </TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Last Modified</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {categories.map((cat) => (
                  <TableRow key={cat.id}>
                    <TableCell>
                      <Checkbox
                        checked={selectedCategories.has(cat.id)}
                        onCheckedChange={() => handleSelectCategory(cat.id)}
                      />
                    </TableCell>
                    <TableCell className="font-medium">
                      {cat.parent ? (
                        <span className="flex items-center gap-1.5 pl-5">
                          <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                          <span>
                            {cat.name}
                            <span className="block text-xs font-normal text-gray-500">in {cat.parent.name}</span>
                          </span>
                        </span>
                      ) : (
                        cat.name
                      )}
                    </TableCell>
                    <TableCell>{cat.description}</TableCell>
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
                          <Allow any="categories.manage"><DropdownMenuItem onClick={() => handleEdit(cat)}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem></Allow>
                          {!cat.parent && (
                            <Allow any="categories.manage"><DropdownMenuItem onClick={() => openAddDialog(cat.id)}>
                              <Plus className="mr-2 h-4 w-4" />
                              Add Sub-category
                            </DropdownMenuItem></Allow>
                          )}
                          <Allow any="categories.manage"><DropdownMenuItem onClick={() => handleToggleActive(cat.id, cat.is_active)}>
                            <Power className="mr-2 h-4 w-4" />
                            {cat.is_active ? 'Disable' : 'Enable'}
                          </DropdownMenuItem></Allow>
                          <Allow any="categories.manage"><DropdownMenuItem onClick={() => handleDelete(cat.id)} className="text-red-600">
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </DropdownMenuItem></Allow>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {categories.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="px-4 py-4">
                      <PremiumEmpty
                        icon={Tags}
                        title="No categories yet"
                        hint="Create categories to organise your products."
                      />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <PaginationControls
              page={page}
              totalPages={totalPages}
              totalItems={total}
              pageSize={pageSize}
              onPageChange={(p) => { setPage(p); setSelectedCategories(new Set()) }}
            />
          </CardContent>
        </Card>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editingCategory ? 'Edit Category' : 'Add Category'}</DialogTitle></DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Name</Label>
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
                <Label>Parent category</Label>
                <SearchableSelect
                  value={formData.parent_id}
                  onValueChange={(value) => setFormData({ ...formData, parent_id: value })}
                  options={parentOptions
                    .filter((c) => c.id !== editingCategory?.id)
                    .map((c) => ({ value: c.id, label: c.name }))}
                  placeholder="None (top-level category)"
                  searchPlaceholder="Search categories..."
                  emptyMessage="No categories found"
                  clearable
                />
                <p className="text-xs text-gray-500">Choose a parent to make this a sub-category.</p>
              </div>
              <div className="space-y-2">
                <Label>Description</Label>
                <Input value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder="Description" />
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
              {!editingCategory && <Button variant="outline" onClick={handleSaveDraft}>Save as Draft</Button>}
              <Button onClick={handleSubmit}>{editingCategory ? 'Update' : 'Create'}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <BulkCategoryDialog
          open={isBulkOpen}
          onOpenChange={setIsBulkOpen}
          endpoint="/categories/bulk/create"
          title="Bulk Add Categories"
          placeholder={'Snacks\nBeverages | Soft drinks and juices\nDairy | Milk, curd, paneer'}
          parents={parentOptions}
          onCreated={fetchCategories}
        />

        <Dialog open={showDraftsModal} onOpenChange={setShowDraftsModal}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Saved Drafts</DialogTitle>
            </DialogHeader>
            {loadingDraft ? (
              <div className="flex justify-center py-8">
                <BrandLoader />
              </div>
            ) : drafts.length === 0 ? (
              <div className="text-center py-8 text-gray-500">No drafts saved</div>
            ) : (
              <div className="space-y-2">
                {drafts.map((draft) => (
                  <div key={draft.id} className="flex items-center justify-between p-4 border rounded-md">
                    <div>
                      <div className="font-medium">{draft.title}</div>
                      <div className="text-sm text-gray-500">
                        {new Date(draft.updated_at).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => handleLoadDraft(draft.id)}>Load</Button>
                      <Button size="sm" variant="destructive" onClick={() => handleDeleteDraft(draft.id)}>Delete</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </DialogContent>
        </Dialog>

        {confirmDialog}
      </div>
    </DashboardLayout>
  )
}
