'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { can } from '@/lib/permissions'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import { useFormErrors } from '@/hooks/useFormErrors'
import DashboardLayout from '@/components/layout/DashboardLayout'
import { FormPageSkeleton } from '@/components/layout/PageSkeleton'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FieldError } from '@/components/ui/field-error'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn, formatCurrency } from '@/lib/utils'
import { ArrowLeft, Loader2, Save } from 'lucide-react'

interface CreditNote {
  id: string
  credit_note_number: string
  party?: { name: string }
  invoice?: { invoice_number: string }
  status: string
  date: string
  total_amount: number
  reason: string
  refund_mode: string
  items: {
    id: string
    description: string
    quantity: number
    unit_price: number
    tax_rate: number
    total: number
  }[]
}

const REFUND_MODES: Record<string, string> = {
  cash: 'Cash',
  original_payment: 'Original Payment',
  credit_note: 'Credit Note',
}

export default function EditCreditNotePage() {
  const router = useRouter()
  const params = useParams()
  const { user } = useAuth()
  const { fieldErrors, clearFieldError, handleApiError, showErrorToast, validateRequired } = useFormErrors()
  const [creditNote, setCreditNote] = useState<CreditNote | null>(null)
  const [form, setForm] = useState({ date: '', reason: '', refund_mode: '' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const detailUrl = `/credit-notes/${params.id}`

  useEffect(() => {
    const fetchCreditNote = async () => {
      try {
        const res = await apiFetch(`/credit-notes/${params.id}`)
        if (res.ok) {
          const data: CreditNote = await res.json()
          setCreditNote(data)
          setForm({
            date: data.date.split('T')[0],
            reason: data.reason || '',
            refund_mode: data.refund_mode || '',
          })
        }
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }
    fetchCreditNote()
  }, [params.id])

  const handleChange = (field: string, value: string) => {
    clearFieldError(field)
    setForm(prev => ({ ...prev, [field]: value }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validateRequired({ date: form.date }, { date: 'Date' })) return
    setSaving(true)
    try {
      const res = await apiFetch(`/credit-notes/${params.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, date: new Date(form.date).toISOString() }),
      })
      if (res.ok) {
        router.push(detailUrl)
      } else {
        await handleApiError(res)
      }
    } catch (err) {
      showErrorToast('An error occurred')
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

  const blocked = !creditNote
    ? 'Credit note not found'
    : creditNote.status !== 'draft'
      ? 'Only draft credit notes can be edited'
      : !can(user, 'credit_notes.update')
        ? 'You do not have permission to edit credit notes'
        : ''

  if (!creditNote || blocked) {
    return (
      <DashboardLayout>
        <div className="py-12 text-center">
          <p className="text-gray-500">{blocked}</p>
          <Button variant="outline" className="mt-4" onClick={() => router.push(creditNote ? detailUrl : '/credit-notes')}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Back
          </Button>
        </div>
      </DashboardLayout>
    )
  }

  return (
    <DashboardLayout>
      <div className="w-full space-y-6">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => router.push(detailUrl)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="app-page-title">Edit {creditNote.credit_note_number}</h1>
        </div>

        <form onSubmit={handleSubmit}>
          <Card>
            <CardHeader>
              <CardTitle>Credit Note Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Party</Label>
                  <Input value={creditNote.party?.name || '-'} disabled />
                </div>
                <div className="space-y-2">
                  <Label>Sales Invoice</Label>
                  <Input value={creditNote.invoice?.invoice_number || '-'} disabled />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="date">Date *</Label>
                  <Input
                    id="date"
                    type="date"
                    value={form.date}
                    onChange={(e) => handleChange('date', e.target.value)}
                    className={cn(fieldErrors.date && 'border-red-500')}
                    required
                  />
                  <FieldError message={fieldErrors.date} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="refund_mode">Refund Mode</Label>
                  <select
                    id="refund_mode"
                    value={form.refund_mode}
                    onChange={(e) => handleChange('refund_mode', e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    {/* Keep a stored mode outside the standard list selectable. */}
                    {!REFUND_MODES[creditNote.refund_mode] && (
                      <option value={creditNote.refund_mode || ''}>{creditNote.refund_mode || 'Not set'}</option>
                    )}
                    {Object.entries(REFUND_MODES).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="reason">Reason for Credit Note</Label>
                <Input
                  id="reason"
                  value={form.reason}
                  onChange={(e) => handleChange('reason', e.target.value)}
                  placeholder="Reason for issuing credit note..."
                />
              </div>

              <div>
                <h3 className="text-lg font-semibold">Items</h3>
                <p className="text-sm text-gray-500">Items and amounts cannot be changed after creation.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="border-b text-gray-500">
                      <th className="py-2 text-left font-medium">Description</th>
                      <th className="py-2 text-right font-medium">Qty</th>
                      <th className="py-2 text-right font-medium">Rate</th>
                      <th className="py-2 text-right font-medium">Tax%</th>
                      <th className="py-2 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {creditNote.items?.map((item) => (
                      <tr key={item.id} className="border-b">
                        <td className="py-2">{item.description}</td>
                        <td className="py-2 text-right">{item.quantity}</td>
                        <td className="py-2 text-right">{formatCurrency(item.unit_price)}</td>
                        <td className="py-2 text-right">{item.tax_rate}%</td>
                        <td className="py-2 text-right font-medium">{formatCurrency(item.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-between text-lg font-bold">
                <span>Total Credit Amount:</span>
                <span>{formatCurrency(creditNote.total_amount)}</span>
              </div>

              <Button type="submit" disabled={saving} className="w-full">
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Changes
              </Button>
            </CardContent>
          </Card>
        </form>
      </div>
    </DashboardLayout>
  )
}
