'use client'

import { can } from '@/lib/permissions'
import Allow from '@/components/Allow'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import DashboardLayout from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { formatCurrency, formatDate } from '@/lib/utils'
import { accountingExportDateStamp, downloadCsv } from '@/lib/accountingExport'
import { notifyError, notifySuccess } from '@/lib/notify'
import { isSuperAdmin } from '@/lib/roles'
import { Plus, Search, FileText, Download, MoreVertical, Edit, X, Trash2, Truck } from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import { usePagination } from '@/hooks/usePagination'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import PaginationControls from '@/components/ui/pagination-controls'
import PageHeaderActions from '@/components/layout/PageHeaderActions'
import BrandLoader from '@/components/BrandLoader'

interface DeliveryChallan {
  id: string
  challan_number: string
  party: { name: string }
  total_quantity: number
  sub_total: number
  status: string
  date: string
  due_date?: string
}

export default function DeliveryChallansPage() {
  const { confirm, confirmDialog } = useConfirmDialog()
  const { user } = useAuth()
  const canDelete = can(user, 'delivery_challans.delete')
  const [challans, setChallans] = useState<DeliveryChallan[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [selectedChallans, setSelectedChallans] = useState<Set<string>>(new Set())

  useEffect(() => {
    fetchChallans()
  }, [filter, dateFrom, dateTo])

  const fetchChallans = async () => {
    try {
      let url = '/delivery-challans'
      const params = new URLSearchParams()
      if (filter) params.append('status', filter)
      if (dateFrom) params.append('from', dateFrom)
      if (dateTo) params.append('to', dateTo)
      if (params.toString()) url += `?${params.toString()}`
      const res = await apiFetch(url)
      if (res.ok) setChallans(await res.json())
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const filteredChallans = challans.filter(challan =>
    challan.challan_number.toLowerCase().includes(search.toLowerCase()) ||
    challan.party?.name?.toLowerCase().includes(search.toLowerCase())
  )

  const { page, setPage, totalPages, totalItems, paginatedItems, resetPage, pageSize } = usePagination(filteredChallans)

  useEffect(() => {
    resetPage()
    setSelectedChallans(new Set())
  }, [search, filter, dateFrom, dateTo])

  const getStatusBadge = (status: string) => <StatusBadge status={status} />

  const handleExport = async () => {
    try {
      await downloadCsv(
        `delivery-challans_${accountingExportDateStamp()}.csv`,
        [
          ['Date', 'Challan #', 'Party Name', 'Quantity', 'Amount', 'Status'],
          ...filteredChallans.map((challan) => [
            formatDate(challan.date),
            challan.challan_number,
            challan.party?.name || 'N/A',
            challan.total_quantity,
            formatCurrency(challan.sub_total),
            challan.status,
          ]),
        ],
        { label: 'Exporting delivery challans' }
      )
      notifySuccess('Delivery challans exported')
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to export delivery challans')
    }
  }

  const handleCancelChallan = async (id: string) => {
    try {
      const res = await apiFetch(`/delivery-challans/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled' })
      })
      if (res.ok) {
        fetchChallans()
      }
    } catch (err) {
      console.error(err)
    }
  }

  const handleDeleteChallan = async (id: string) => {
    if (!(await confirm({
      title: 'Delete delivery challan?',
      description: 'Are you sure you want to delete this delivery challan? This action cannot be undone.',
    }))) return
    try {
      const res = await apiFetch(`/delivery-challans/${id}`, { method: 'DELETE' })
      if (res.ok) {
        fetchChallans()
      }
    } catch (err) {
      console.error(err)
    }
  }

  const toggleSelectChallan = (id: string) => {
    setSelectedChallans(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAllChallans = () => {
    if (selectedChallans.size === filteredChallans.length) {
      setSelectedChallans(new Set())
    } else {
      setSelectedChallans(new Set(filteredChallans.map(ch => ch.id)))
    }
  }

  const handleBulkExportChallans = async () => {
    const selected = filteredChallans.filter((ch) => selectedChallans.has(ch.id))
    try {
      await downloadCsv(
        `selected-delivery-challans_${accountingExportDateStamp()}.csv`,
        [
          ['Date', 'Challan #', 'Party Name', 'Quantity', 'Amount', 'Status'],
          ...selected.map((challan) => [
            formatDate(challan.date),
            challan.challan_number,
            challan.party?.name || 'N/A',
            challan.total_quantity,
            formatCurrency(challan.sub_total),
            challan.status,
          ]),
        ],
        { label: 'Exporting selected challans' }
      )
      notifySuccess('Selected delivery challans exported')
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to export delivery challans')
    }
  }

  const handleBulkCancelChallans = async () => {
    const eligible = filteredChallans.filter(
      ch => selectedChallans.has(ch.id) && ch.status !== 'cancelled' && ch.status !== 'delivered'
    )
    if (eligible.length === 0) return
    try {
      await Promise.all(
        eligible.map(ch =>
          apiFetch(`/delivery-challans/${ch.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'cancelled' })
          })
        )
      )
      setSelectedChallans(new Set())
      fetchChallans()
    } catch (err) {
      console.error(err)
    }
  }

  const handleBulkDeleteChallans = async () => {
    if (!(await confirm({
      title: 'Delete delivery challans?',
      description: `Are you sure you want to delete ${selectedChallans.size} delivery challan(s)? This action cannot be undone.`,
    }))) return
    try {
      await Promise.all(
        Array.from(selectedChallans).map(id => apiFetch(`/delivery-challans/${id}`, { method: 'DELETE' }))
      )
      setSelectedChallans(new Set())
      fetchChallans()
    } catch (err) {
      console.error(err)
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-3">
        <div className="app-page-subheader">
          <h1 className="app-page-title">Delivery Challans</h1>
          <PageHeaderActions>
            <Button variant="outline" onClick={handleExport}>
              <Download className="mr-2 h-4 w-4" /> Export
            </Button>
            <Allow any="delivery_challans.create"><Link href="/delivery-challans/create">
              <Button><Plus className="mr-2 h-4 w-4" /> New Delivery Challan</Button>
            </Link></Allow>
          </PageHeaderActions>
        </div>

        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  placeholder="Search challans..."
                  className="pl-10"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">All Status</option>
                <option value="draft">Draft</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <Input
                type="date"
                className="h-10 w-auto"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
              <Input
                type="date"
                className="h-10 w-auto"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex h-32 items-center justify-center">
                <BrandLoader />
              </div>
            ) : (
              <>
                {selectedChallans.size > 0 && (
                  <div className="mb-3 flex items-center gap-2 rounded-md border bg-gray-50 px-3 py-2">
                    <span className="text-sm text-gray-600">{selectedChallans.size} selected</span>
                    <div className="ml-auto flex gap-2">
                      <Button variant="outline" size="sm" onClick={handleBulkExportChallans}>
                        <Download className="mr-1 h-3.5 w-3.5" /> Export
                      </Button>
                      <Allow any={['delivery_challans.update', 'delivery_challans.delete']}><Button variant="outline" size="sm" onClick={handleBulkCancelChallans}>
                        Cancel
                      </Button></Allow>
                      {canDelete && (
                        <Allow any="delivery_challans.delete"><Button variant="outline" size="sm" className="text-red-600 hover:bg-red-50" onClick={handleBulkDeleteChallans}>
                          <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                        </Button></Allow>
                      )}
                    </div>
                  </div>
                )}
                {filteredChallans.length === 0 ? (
                  challans.length === 0 ? (
                    <PremiumEmpty
                      icon={Truck}
                      title="No delivery challans yet"
                      hint="Create your first delivery challan to track goods on their way to customers."
                      action={
                        <Allow any="delivery_challans.create"><Link href="/delivery-challans/create">
                          <Button size="sm">
                            <Plus className="mr-1.5 h-4 w-4" /> New Delivery Challan
                          </Button>
                        </Link></Allow>
                      }
                    />
                  ) : (
                    <div className="py-10 text-center text-sm text-gray-500">
                      No challans match the current filters.
                    </div>
                  )
                ) : (
                <div className="table-scroll">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-gray-500">
                      <th className="pb-3 pr-2">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          checked={filteredChallans.length > 0 && selectedChallans.size === filteredChallans.length}
                          onChange={toggleSelectAllChallans}
                        />
                      </th>
                      <th className="pb-3 font-medium">Date</th>
                      <th className="pb-3 font-medium">Challan #</th>
                      <th className="pb-3 font-medium">Party Name</th>
                      <th className="pb-3 font-medium">Quantity</th>
                      <th className="pb-3 font-medium">Amount</th>
                      <th className="pb-3 font-medium">Status</th>
                      <th className="pb-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedItems.map((challan) => (
                      <tr key={challan.id} className="border-b last:border-0 hover:bg-gray-50">
                        <td className="py-3 pr-2">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                            checked={selectedChallans.has(challan.id)}
                            onChange={() => toggleSelectChallan(challan.id)}
                          />
                        </td>
                        <td className="py-3 text-gray-500">{formatDate(challan.date)}</td>
                        <td className="py-3">
                          <Link href={`/delivery-challans/view?id=${challan.id}`} className="font-medium text-blue-600 hover:underline">
                            {challan.challan_number}
                          </Link>
                        </td>
                        <td className="py-3 text-gray-600">{challan.party?.name || 'N/A'}</td>
                        <td className="py-3 text-gray-500">{challan.total_quantity}</td>
                        <td className="py-3 font-medium text-gray-900">{formatCurrency(challan.sub_total)}</td>
                        <td className="py-3">{getStatusBadge(challan.status)}</td>
                        <td className="py-3">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <Allow any="delivery_challans.update"><DropdownMenuItem asChild>
                                <Link href={`/delivery-challans/create?id=${challan.id}`} className="flex items-center">
                                  <Edit className="mr-2 h-4 w-4" />
                                  Edit
                                </Link>
                              </DropdownMenuItem></Allow>
                              {challan.status !== 'cancelled' && challan.status !== 'delivered' && (
                                <Allow any={['delivery_challans.update', 'delivery_challans.delete']}><DropdownMenuItem onClick={() => handleCancelChallan(challan.id)}>
                                  <X className="mr-2 h-4 w-4" />
                                  Cancel
                                </DropdownMenuItem></Allow>
                              )}
                              <Allow any="delivery_challans.delete"><DropdownMenuItem
                                onClick={() => handleDeleteChallan(challan.id)}
                                className="text-red-600"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete
                              </DropdownMenuItem></Allow>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                )}
              </>
            )}
            {!loading && (
              <PaginationControls
                page={page}
                totalPages={totalPages}
                totalItems={totalItems}
                pageSize={pageSize}
                onPageChange={setPage}
              />
            )}
          </CardContent>
        </Card>
      </div>
      {confirmDialog}
    </DashboardLayout>
  )
}
