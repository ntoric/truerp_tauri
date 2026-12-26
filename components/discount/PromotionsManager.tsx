'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { topLevelCategories, type ProductCategoryRow } from '@/lib/productCategories'
import { apiFetch } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import PremiumEmpty from '@/components/ui/premium-empty'
import { notifyError, notifySuccess } from '@/lib/notify'
import {
  MONTH_LABELS,
  WEEKDAY_LABELS,
  describePromotionOffer,
  describePromotionSchedule,
  describePromotionTarget,
  normalizePromotion,
  type Promotion,
} from '@/lib/promotions'
import { CalendarClock, Loader2, Pencil, Plus, Search, Tag, Trash2, X } from 'lucide-react'

type Draft = Omit<Promotion, 'id' | 'live_now'> & { id?: string }

const EMPTY_DRAFT: Draft = {
  name: '',
  description: '',
  scope: 'product',
  apply_to: 'all',
  product_ids: [],
  categories: [],
  discount_type: 'percent',
  discount_value: 0,
  min_quantity: 0,
  min_amount: 0,
  max_discount: 0,
  start_date: '',
  end_date: '',
  recurrence: 'none',
  weekdays: [],
  month_days: [],
  months: [],
  start_time: '',
  end_time: '',
  is_active: true,
}

interface ProductLite {
  id: string
  name: string
  sale_price?: number
  category?: string
}

const toggle = (list: number[], v: number) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

function DayChip({ active, label, onClick, disabled }: { active: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`h-8 min-w-[2.5rem] rounded-md border px-2 text-xs font-medium transition ${
        active ? 'border-blue-600 bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'
      }`}
    >
      {label}
    </button>
  )
}

export default function PromotionsManager({ canEdit }: { canEdit: boolean }) {
  const [promotions, setPromotions] = useState<Promotion[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>({ ...EMPTY_DRAFT })
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<Promotion | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const [categories, setCategories] = useState<string[]>([])
  const [productSearch, setProductSearch] = useState('')
  const [productResults, setProductResults] = useState<ProductLite[]>([])
  const [productSearching, setProductSearching] = useState(false)
  const [productNames, setProductNames] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch('/promotions')
      if (res.ok) {
        const data = await res.json()
        setPromotions(Array.isArray(data?.promotions) ? data.promotions.map(normalizePromotion) : [])
      } else {
        notifyError('Failed to load promotions')
      }
    } catch {
      notifyError('Failed to load promotions')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Categories for the category picker (loaded when the dialog first opens).
  useEffect(() => {
    if (!dialogOpen || categories.length > 0) return
    ;(async () => {
      try {
        const res = await apiFetch('/categories')
        if (!res.ok) return
        const data = await res.json()
        const list: ProductCategoryRow[] = Array.isArray(data) ? data : data?.categories || []
        setCategories(topLevelCategories(list).map((c) => String(c.name || '')).filter(Boolean))
      } catch {
        /* optional */
      }
    })()
  }, [dialogOpen, categories.length])

  // Resolve names of already-selected products when editing.
  useEffect(() => {
    if (!dialogOpen) return
    const missing = draft.product_ids.filter((id) => !productNames[id])
    if (missing.length === 0) return
    ;(async () => {
      const found: Record<string, string> = {}
      await Promise.all(
        missing.map(async (id) => {
          try {
            const res = await apiFetch(`/products/${id}`)
            if (res.ok) {
              const p = await res.json()
              found[id] = String(p?.name || p?.product?.name || 'Unknown product')
            } else {
              found[id] = 'Deleted product'
            }
          } catch {
            found[id] = 'Unknown product'
          }
        })
      )
      setProductNames((prev) => ({ ...prev, ...found }))
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialogOpen, draft.product_ids])

  // Debounced product search.
  useEffect(() => {
    if (!dialogOpen || draft.apply_to !== 'products') return
    const q = productSearch.trim()
    if (!q) {
      setProductResults([])
      return
    }
    const timer = setTimeout(async () => {
      setProductSearching(true)
      try {
        const res = await apiFetch(`/products?per_page=20&search=${encodeURIComponent(q)}`)
        if (res.ok) {
          const data = await res.json()
          const list: ProductLite[] = Array.isArray(data) ? data : data?.products || []
          setProductResults(list)
        }
      } catch {
        /* ignore */
      } finally {
        setProductSearching(false)
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [productSearch, dialogOpen, draft.apply_to])

  const openCreate = () => {
    setDraft({ ...EMPTY_DRAFT })
    setProductSearch('')
    setProductResults([])
    setDialogOpen(true)
  }

  const openEdit = (p: Promotion) => {
    const { live_now: _live, ...rest } = p
    void _live
    setDraft({ ...rest })
    setProductSearch('')
    setProductResults([])
    setDialogOpen(true)
  }

  const save = async () => {
    if (!draft.name.trim()) {
      notifyError('Enter a promotion name')
      return
    }
    setSaving(true)
    try {
      const res = await apiFetch(draft.id ? `/promotions/${draft.id}` : '/promotions', {
        method: draft.id ? 'PUT' : 'POST',
        body: JSON.stringify(draft),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        notifyError(typeof data?.error === 'string' ? data.error : 'Failed to save promotion')
        return
      }
      notifySuccess(draft.id ? 'Promotion updated' : 'Promotion created')
      setDialogOpen(false)
      load()
    } catch {
      notifyError('Failed to save promotion')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (p: Promotion, next: boolean) => {
    setPromotions((list) => list.map((x) => (x.id === p.id ? { ...x, is_active: next } : x)))
    try {
      const { live_now: _live, ...rest } = p
      void _live
      const res = await apiFetch(`/promotions/${p.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...rest, is_active: next }),
      })
      if (!res.ok) throw new Error()
      load()
    } catch {
      notifyError('Failed to update promotion')
      load()
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      const res = await apiFetch(`/promotions/${deleting.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      notifySuccess('Promotion deleted')
      setDeleting(null)
      load()
    } catch {
      notifyError('Failed to delete promotion')
    } finally {
      setDeleteBusy(false)
    }
  }

  const statusOf = (p: Promotion) => {
    if (!p.is_active) return { label: 'Paused', cls: 'bg-gray-100 text-gray-600' }
    const today = new Date()
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    if (p.end_date && p.end_date < day) return { label: 'Ended', cls: 'bg-gray-100 text-gray-600' }
    if (p.start_date && p.start_date > day) return { label: 'Scheduled', cls: 'bg-amber-50 text-amber-700' }
    if (p.live_now) return { label: 'Live now', cls: 'bg-emerald-50 text-emerald-700' }
    return { label: 'Waiting for schedule', cls: 'bg-blue-50 text-blue-700' }
  }

  const valueLabel = useMemo(() => {
    if (draft.discount_type === 'percent') return 'Discount percent'
    if (draft.discount_type === 'fixed_price') return 'Discounted price per unit'
    return draft.scope === 'product' ? 'Amount off per unit' : 'Amount off the bill'
  }, [draft.discount_type, draft.scope])

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))

  return (
    <>
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Tag className="h-5 w-5" />
              Promotional discounts
            </CardTitle>
            <CardDescription>
              Scheduled offers on products or whole bills. When an offer is running, billers see it on the
              sales invoice and POS screens and can apply it with one click.
            </CardDescription>
          </div>
          {canEdit && (
            <Button onClick={openCreate} className="shrink-0 gap-1.5">
              <Plus className="h-4 w-4" />
              New promotion
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-8 text-center">
              <Loader2 className="mx-auto h-4 w-4 animate-spin text-gray-400" />
            </div>
          ) : promotions.length === 0 ? (
            <PremiumEmpty
              compact
              icon={Tag}
              title="No promotions yet"
              hint="Create a promotion such as “10% off snacks every weekend” or “₹100 off bills over ₹2,000 in December”."
            />
          ) : (
            <div className="divide-y rounded-md border">
              {promotions.map((p) => {
                const status = statusOf(p)
                return (
                  <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{p.name}</p>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${status.cls}`}>
                          {status.label}
                        </span>
                        <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-medium text-purple-700">
                          {p.scope === 'invoice' ? 'Invoice' : 'Product'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-sm text-gray-700">
                        {describePromotionOffer(p)} · {describePromotionTarget(p)}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">
                        <CalendarClock className="h-3.5 w-3.5" />
                        {describePromotionSchedule(p)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={p.is_active}
                        disabled={!canEdit}
                        onCheckedChange={(v) => toggleActive(p, v)}
                        aria-label={p.is_active ? 'Pause promotion' : 'Activate promotion'}
                      />
                      {canEdit && (
                        <>
                          <Button variant="ghost" size="icon" onClick={() => openEdit(p)} aria-label="Edit promotion">
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleting(p)}
                            aria-label="Delete promotion"
                            className="text-red-600 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          {!canEdit && (
            <p className="mt-3 text-xs text-gray-500">You can view promotions; managing them needs the discount manage permission.</p>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{draft.id ? 'Edit promotion' : 'New promotion'}</DialogTitle>
            <DialogDescription>
              Billers are offered the promotion whenever the bill date falls inside its schedule.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Name</Label>
                <Input value={draft.name} onChange={(e) => set('name', e.target.value)} placeholder="Weekend snack sale" />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Description (optional)</Label>
                <Textarea
                  rows={2}
                  value={draft.description}
                  onChange={(e) => set('description', e.target.value)}
                  placeholder="Shown to the biller with the offer"
                />
              </div>
            </div>

            {/* What it discounts */}
            <section className="space-y-3 rounded-lg border p-3">
              <p className="text-sm font-semibold">Discount</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Applies to</Label>
                  <Select
                    value={draft.scope}
                    onValueChange={(v) =>
                      setDraft((d) => ({
                        ...d,
                        scope: v === 'invoice' ? 'invoice' : 'product',
                        discount_type: v === 'invoice' && d.discount_type === 'fixed_price' ? 'percent' : d.discount_type,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="product">Products (line discount)</SelectItem>
                      <SelectItem value="invoice">Whole invoice (bill discount)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Discount type</Label>
                  <Select
                    value={draft.discount_type}
                    onValueChange={(v) => set('discount_type', v as Draft['discount_type'])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percent">Percentage</SelectItem>
                      <SelectItem value="flat">Flat amount</SelectItem>
                      {draft.scope === 'product' && <SelectItem value="fixed_price">Discounted price per unit</SelectItem>}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>{valueLabel}</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.discount_value || ''}
                    onChange={(e) => set('discount_value', Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Maximum discount (optional)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="No limit"
                    value={draft.max_discount || ''}
                    onChange={(e) => set('max_discount', Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
                {draft.scope === 'product' ? (
                  <div className="space-y-1.5">
                    <Label>Minimum quantity per line (optional)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      placeholder="Any"
                      value={draft.min_quantity || ''}
                      onChange={(e) => set('min_quantity', Math.max(0, Number(e.target.value) || 0))}
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label>Minimum bill amount (optional)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Any"
                      value={draft.min_amount || ''}
                      onChange={(e) => set('min_amount', Math.max(0, Number(e.target.value) || 0))}
                    />
                  </div>
                )}
              </div>

              {draft.scope === 'product' && (
                <div className="space-y-2">
                  <Label>Products</Label>
                  <Select value={draft.apply_to} onValueChange={(v) => set('apply_to', v as Draft['apply_to'])}>
                    <SelectTrigger className="sm:w-64">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All products</SelectItem>
                      <SelectItem value="products">Selected products</SelectItem>
                      <SelectItem value="categories">Selected categories</SelectItem>
                    </SelectContent>
                  </Select>

                  {draft.apply_to === 'categories' && (
                    <div className="flex flex-wrap gap-1.5">
                      {categories.length === 0 && <p className="text-xs text-gray-500">No categories found.</p>}
                      {categories.map((c) => {
                        const active = draft.categories.includes(c)
                        return (
                          <DayChip
                            key={c}
                            label={c}
                            active={active}
                            onClick={() =>
                              set('categories', active ? draft.categories.filter((x) => x !== c) : [...draft.categories, c])
                            }
                          />
                        )
                      })}
                    </div>
                  )}

                  {draft.apply_to === 'products' && (
                    <div className="space-y-2">
                      {draft.product_ids.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {draft.product_ids.map((id) => (
                            <span
                              key={id}
                              className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-800"
                            >
                              {productNames[id] || '…'}
                              <button
                                type="button"
                                aria-label="Remove product"
                                onClick={() => set('product_ids', draft.product_ids.filter((x) => x !== id))}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="relative">
                        <Search className="absolute left-2 top-2.5 h-4 w-4 text-gray-400" />
                        <Input
                          className="pl-8"
                          placeholder="Search products to add…"
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                        />
                        {productSearching && (
                          <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-gray-400" />
                        )}
                      </div>
                      {productResults.length > 0 && (
                        <div className="max-h-48 divide-y overflow-y-auto rounded-md border">
                          {productResults.map((p) => {
                            const selected = draft.product_ids.includes(p.id)
                            return (
                              <button
                                key={p.id}
                                type="button"
                                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-gray-50 ${
                                  selected ? 'bg-blue-50' : ''
                                }`}
                                onClick={() => {
                                  setProductNames((n) => ({ ...n, [p.id]: p.name }))
                                  set(
                                    'product_ids',
                                    selected ? draft.product_ids.filter((x) => x !== p.id) : [...draft.product_ids, p.id]
                                  )
                                }}
                              >
                                <span>
                                  {p.name}
                                  {p.category ? <span className="ml-2 text-xs text-gray-400">{p.category}</span> : null}
                                </span>
                                <span className="text-xs text-gray-500">{selected ? 'Selected' : 'Add'}</span>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* When it runs */}
            <section className="space-y-3 rounded-lg border p-3">
              <p className="text-sm font-semibold">Schedule</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Start date (optional)</Label>
                  <Input type="date" value={draft.start_date} onChange={(e) => set('start_date', e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>End date (optional)</Label>
                  <Input type="date" value={draft.end_date} onChange={(e) => set('end_date', e.target.value)} />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Repeat</Label>
                <Select value={draft.recurrence} onValueChange={(v) => set('recurrence', v as Draft['recurrence'])}>
                  <SelectTrigger className="sm:w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Every day in the period</SelectItem>
                    <SelectItem value="weekly">Weekly on selected days</SelectItem>
                    <SelectItem value="monthly">Monthly on selected dates</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {draft.recurrence === 'weekly' && (
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_LABELS.map((label, i) => (
                    <DayChip key={label} label={label} active={draft.weekdays.includes(i)} onClick={() => set('weekdays', toggle(draft.weekdays, i))} />
                  ))}
                </div>
              )}

              {draft.recurrence === 'monthly' && (
                <div className="space-y-1">
                  <div className="grid grid-cols-7 gap-1.5 sm:w-fit">
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <DayChip key={d} label={String(d)} active={draft.month_days.includes(d)} onClick={() => set('month_days', toggle(draft.month_days, d))} />
                    ))}
                  </div>
                  <p className="text-xs text-gray-500">Days past a month&apos;s end (e.g. 31 in April) run on its last day.</p>
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Only in these months (optional)</Label>
                <div className="flex flex-wrap gap-1.5">
                  {MONTH_LABELS.map((label, i) => (
                    <DayChip key={label} label={label} active={draft.months.includes(i + 1)} onClick={() => set('months', toggle(draft.months, i + 1))} />
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>From time (optional)</Label>
                  <Input type="time" value={draft.start_time} onChange={(e) => set('start_time', e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>To time (optional)</Label>
                  <Input type="time" value={draft.end_time} onChange={(e) => set('end_time', e.target.value)} />
                </div>
              </div>
              <p className="text-xs text-gray-500">Leave times empty to run all day. A window like 22:00–02:00 runs overnight.</p>
            </section>

            <div className="flex items-center justify-between rounded-lg border px-3 py-2">
              <div>
                <p className="text-sm font-medium">Active</p>
                <p className="text-xs text-gray-500">Paused promotions are never offered.</p>
              </div>
              <Switch checked={draft.is_active} onCheckedChange={(v) => set('is_active', v)} />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {draft.id ? 'Save changes' : 'Create promotion'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete promotion?"
        description={deleting ? `“${deleting.name}” will no longer be offered while billing.` : undefined}
        loading={deleteBusy}
        onConfirm={confirmDelete}
      />
    </>
  )
}
