'use client'

import Allow from '@/components/Allow'
import { useEffect, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { apiFetch } from '@/hooks/useAuth'
import DashboardLayout from '@/components/layout/DashboardLayout'
import { FormPageSkeleton } from '@/components/layout/PageSkeleton'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { formatCurrency, formatDate } from '@/lib/utils'
import { ArrowLeft, Ban, Pencil } from 'lucide-react'
import { useCancelReasonDialog } from '@/hooks/useCancelReasonDialog'
import { notifyError, notifySuccess } from '@/lib/notify'
import { displayAdditionalChargeRows } from '@/lib/additionalCharges'
import BrandLoader from '@/components/BrandLoader'

interface SalesReturnItem {
  id: string
  description: string
  quantity: number
  unit_price: number
  tax_rate: number
  total: number
  reason: string
}

interface SalesReturn {
  id: string
  return_number: string
  party?: { name: string; address?: string; city?: string; state?: string; gstin?: string }
  invoice?: { id: string; invoice_number: string }
  settle_invoice?: { id: string; invoice_number: string } | null
  date: string
  amount: number
  refund_amount: number
  deduction_items?: { label: string; amount: number }[]
  deduction_total: number
  status: string
  reason: string
  refund_mode: string
  notes: string
  items: SalesReturnItem[]
  cancel_reason?: string
  cancelled_at?: string
  cancelled_by?: string
}

function SalesReturnViewContent() {
  const searchParams = useSearchParams()
  const id = searchParams.get('id')
  const [salesReturn, setSalesReturn] = useState<SalesReturn | null>(null)
  const [loading, setLoading] = useState(true)
  const { requestCancelReason, cancelReasonDialog } = useCancelReasonDialog()

  useEffect(() => {
    if (id) fetchReturn()
    else setLoading(false)
  }, [id])

  const fetchReturn = async () => {
    try {
      const res = await apiFetch(`/sales-returns/${id}`)
      if (res.ok) setSalesReturn(await res.json())
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleCancelReturn = async () => {
    if (!salesReturn) return
    const processed = salesReturn.status === 'processed'
    const reason = await requestCancelReason({
      title: `Cancel sales return ${salesReturn.return_number}?`,
      description: processed
        ? 'The return stays on record but stops counting: returned stock is taken back out, refunds paid are cancelled, and any credit given to the customer or applied to the invoice is reversed. This cannot be undone.'
        : 'The draft stays on record as cancelled and can no longer be processed. This cannot be undone.',
      confirmLabel: 'Cancel return',
    })
    if (!reason) return
    try {
      const res = await apiFetch(`/sales-returns/${salesReturn.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      })
      if (res.ok) {
        notifySuccess('Sales return cancelled')
        await fetchReturn()
      } else {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Failed to cancel sales return')
      }
    } catch (err) {
      console.error(err)
      notifyError('Failed to cancel sales return')
    }
  }

  if (loading) {
    return (
      <DashboardLayout>
        <FormPageSkeleton />
      </DashboardLayout>
    )
  }

  if (!salesReturn) {
    return (
      <DashboardLayout>
        <div className="text-center py-12">
          <p className="text-gray-500">Sales return not found</p>
          <Link href="/sales-returns">
            <Button variant="outline" className="mt-4">
              <ArrowLeft className="mr-2 h-4 w-4" /> Back to Sales Returns
            </Button>
          </Link>
        </div>
      </DashboardLayout>
    )
  }

  const getStatusBadge = (status: string) => <StatusBadge status={status} />

  const refundModeLabel: Record<string, string> = {
    cash: 'Cash',
    bank: 'Bank',
    upi: 'UPI',
    original_payment: 'Original Payment',
    credit_note: 'Credit Note',
  }

  return (
    <DashboardLayout>
      <div className="w-full space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/sales-returns">
            <Button variant="outline">
              <ArrowLeft className="mr-2 h-4 w-4" /> Back
            </Button>
          </Link>
          <div className="flex flex-wrap gap-2">
            {salesReturn.status === 'draft' && (
              <Allow any="sales_returns.update"><Link href={`/sales-returns/create?id=${salesReturn.id}`}>
                <Button variant="outline">
                  <Pencil className="mr-2 h-4 w-4" /> Edit
                </Button>
              </Link></Allow>
            )}
            {salesReturn.status !== 'cancelled' && (
              <Allow any="sales_returns.cancel">
                <Button variant="outline" className="text-red-600 hover:bg-red-50" onClick={() => void handleCancelReturn()}>
                  <Ban className="mr-2 h-4 w-4" /> Cancel Return
                </Button>
              </Allow>
            )}
          </div>
        </div>

        {salesReturn.status === 'cancelled' && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <Ban className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <div>
              <p className="font-medium">This sales return is cancelled</p>
              <p className="mt-0.5">
                {salesReturn.cancel_reason ? `Reason: ${salesReturn.cancel_reason}` : 'No reason recorded.'}
                {salesReturn.cancelled_by ? ` · By ${salesReturn.cancelled_by}` : ''}
                {salesReturn.cancelled_at ? ` · ${formatDate(salesReturn.cancelled_at)}` : ''}
              </p>
              <p className="mt-0.5 text-red-700">It no longer counts toward stock, refunds, customer balance or reports.</p>
            </div>
          </div>
        )}

        <Card className="border-2">
          <CardContent className="p-8">
            <div className="flex justify-between items-start mb-8">
              <div>
                <h1 className="app-page-title">SALES RETURN</h1>
                <p className="text-gray-500 mt-1">{salesReturn.return_number}</p>
              </div>
              <div className="text-right">
                {getStatusBadge(salesReturn.status)}
                <p className="text-sm text-gray-500 mt-2">Date: {formatDate(salesReturn.date)}</p>
                {salesReturn.invoice?.invoice_number && (
                  <p className="text-sm text-gray-500">
                    Invoice:{' '}
                    <Link href={`/invoices/view?id=${salesReturn.invoice.id}`} className="text-blue-600 hover:underline">
                      {salesReturn.invoice.invoice_number}
                    </Link>
                  </p>
                )}
                {salesReturn.settle_invoice?.invoice_number && (
                  <p className="text-sm text-gray-500">
                    Settled against:{' '}
                    <Link href={`/invoices/view?id=${salesReturn.settle_invoice.id}`} className="text-blue-600 hover:underline">
                      {salesReturn.settle_invoice.invoice_number}
                    </Link>
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-8 mb-8 border-b pb-6 sm:grid-cols-2">
              <div>
                <p className="text-sm font-medium text-gray-500 mb-1">Customer</p>
                <p className="font-bold text-gray-900">{salesReturn.party?.name || 'N/A'}</p>
                {salesReturn.party?.address && (
                  <p className="text-sm text-gray-600">{salesReturn.party.address}</p>
                )}
                <p className="text-sm text-gray-600">
                  {salesReturn.party?.city}
                  {salesReturn.party?.city && salesReturn.party?.state ? ', ' : ''}
                  {salesReturn.party?.state}
                </p>
                {salesReturn.party?.gstin && (
                  <p className="text-sm text-gray-600 mt-1">GSTIN: {salesReturn.party.gstin}</p>
                )}
              </div>
              <div>
                {salesReturn.reason && (
                  <div className="mb-3">
                    <p className="text-sm font-medium text-gray-500 mb-1">Reason</p>
                    <p className="text-sm text-gray-900">{salesReturn.reason}</p>
                  </div>
                )}
                {salesReturn.refund_mode && (
                  <div>
                    <p className="text-sm font-medium text-gray-500 mb-1">Refund Mode</p>
                    <p className="text-sm text-gray-900">
                      {refundModeLabel[salesReturn.refund_mode] || salesReturn.refund_mode}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="mb-8 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b-2 border-gray-900">
                  <th className="text-left py-2 font-medium">Description</th>
                  <th className="text-right py-2 font-medium">Qty</th>
                  <th className="text-right py-2 font-medium">Rate</th>
                  <th className="text-right py-2 font-medium">Tax%</th>
                  <th className="text-right py-2 font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {salesReturn.items?.map((item) => (
                  <tr key={item.id} className="border-b">
                    <td className="py-2">
                      {item.description}
                      {item.reason && (
                        <p className="text-xs text-gray-500 mt-0.5">{item.reason}</p>
                      )}
                    </td>
                    <td className="text-right py-2">{item.quantity}</td>
                    <td className="text-right py-2">{formatCurrency(item.unit_price)}</td>
                    <td className="text-right py-2">{item.tax_rate}%</td>
                    <td className="text-right py-2 font-medium">{formatCurrency(item.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>

            <div className="flex justify-end">
              <div className="w-full max-w-72 space-y-2">
                {salesReturn.deduction_total > 0 && (
                  <>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Return Amount</span>
                      <span>{formatCurrency(salesReturn.amount)}</span>
                    </div>
                    {displayAdditionalChargeRows(salesReturn.deduction_items, salesReturn.deduction_total).map((row, index) => (
                      <div key={index} className="flex justify-between text-sm">
                        <span className="text-gray-600">{row.label}</span>
                        <span className="text-red-600">-{formatCurrency(row.amount)}</span>
                      </div>
                    ))}
                  </>
                )}
                <div className="border-t pt-2 mt-2">
                  <div className="flex justify-between text-lg font-bold">
                    <span>Refund Amount</span>
                    <span>{formatCurrency(salesReturn.refund_amount)}</span>
                  </div>
                </div>
              </div>
            </div>

            {salesReturn.notes && (
              <div className="mt-8 border-t pt-4">
                <p className="text-sm font-medium text-gray-500">Notes</p>
                <p className="text-sm text-gray-600 mt-1">{salesReturn.notes}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      {cancelReasonDialog}
    </DashboardLayout>
  )
}

export default function ViewSalesReturnPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-96 items-center justify-center">
          <BrandLoader />
        </div>
      }
    >
      <SalesReturnViewContent />
    </Suspense>
  )
}
