'use client'

import Allow from '@/components/Allow'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import DashboardLayout from '@/components/layout/DashboardLayout'
import PageSkeleton from '@/components/layout/PageSkeleton'
import { Card, CardContent } from '@/components/ui/card'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Plus, Eye, Pencil, Trash2, ClipboardList } from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import { notifyError } from '@/lib/notify'
import { usePagination } from '@/hooks/usePagination'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import PaginationControls from '@/components/ui/pagination-controls'

interface Party {
  id: string
  name: string
}

interface PurchaseOrder {
  id: string
  order_number: string
  party: Party
  status: string
  order_date: string
  expected_date?: string
  total_amount: number
}

export default function PurchaseOrdersPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const { confirm, confirmDialog } = useConfirmDialog()
  const [orders, setOrders] = useState<PurchaseOrder[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { if (!authLoading && user) fetchData() }, [authLoading, user])

  const { page, setPage, totalPages, totalItems, paginatedItems, pageSize } = usePagination(orders)

  const fetchData = async () => {
    try {
      const res = await apiFetch('/purchase/orders')
      if (res.ok) {
        const data = await res.json()
        setOrders(data.data || data)
      }
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }

  const formatCurrency = (val: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(val)

  const getStatusBadge = (status: string) => <StatusBadge status={status} />

  const handleDelete = async (id: string) => {
    if (!(await confirm({
      title: 'Delete purchase order?',
      description: 'Are you sure you want to delete this purchase order? This action cannot be undone.',
    }))) return
    try {
      const res = await apiFetch(`/purchase/orders/${id}`, { method: 'DELETE' })
      if (res.ok) {
        fetchData()
      } else {
        notifyError('Failed to delete purchase order')
      }
    } catch (err) {
      notifyError('An error occurred')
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
          <h1 className="app-page-title">Purchase Orders</h1>
          <Allow any="purchases.create"><Button onClick={() => router.push('/purchase-orders/create')}>
            <Plus className="mr-2 h-4 w-4" /> New Purchase Order
          </Button></Allow>
        </div>

        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order #</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Order Date</TableHead>
                  <TableHead>Expected Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedItems.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-medium">{order.order_number}</TableCell>
                    <TableCell>{order.party?.name}</TableCell>
                    <TableCell>{new Date(order.order_date).toLocaleDateString()}</TableCell>
                    <TableCell>{order.expected_date ? new Date(order.expected_date).toLocaleDateString() : '-'}</TableCell>
                    <TableCell>{getStatusBadge(order.status)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(order.total_amount)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => router.push(`/purchase-orders/${order.id}`)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        {order.status === 'draft' && (
                          <>
                            <Allow any="purchases.update"><Button variant="ghost" size="sm" onClick={() => router.push(`/purchase-orders/${order.id}/edit`)}>
                              <Pencil className="h-4 w-4" />
                            </Button></Allow>
                            <Allow any="purchases.delete"><Button variant="ghost" size="sm" onClick={() => handleDelete(order.id)}>
                              <Trash2 className="h-4 w-4 text-red-500" />
                            </Button></Allow>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {orders.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="px-4 py-4">
                      <PremiumEmpty
                        icon={ClipboardList}
                        title="No purchase orders yet"
                        hint="Create a purchase order to request stock from suppliers."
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
      </div>
      {confirmDialog}
    </DashboardLayout>
  )
}
