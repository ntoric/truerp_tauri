'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Download, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/badge'
import { formatDateTime } from '@/lib/utils'
import { formatTaxMoney } from '@/lib/tax'
import { notifyError } from '@/lib/notify'
import {
  ZATCA_DOC_TYPE,
  ZATCA_STATUS_LABEL,
  downloadZatcaXML,
  listZatcaDocuments,
  retryZatcaDocument,
  type ZatcaDocument,
} from '@/lib/zatca'
import { ZATCA_TONE } from '@/components/tax/ZatcaInvoicePanel'

/** Tax page: e-invoices issued to ZATCA, with resubmission of failures. */
export default function ZatcaDocumentsCard() {
  const [docs, setDocs] = useState<ZatcaDocument[] | null>(null)
  const [status, setStatus] = useState('all')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(() => {
    listZatcaDocuments(status === 'all' ? undefined : status)
      .then(setDocs)
      .catch(() => setDocs([]))
  }, [status])

  useEffect(load, [load])

  const retry = async (d: ZatcaDocument) => {
    setBusy(d.id)
    try {
      await retryZatcaDocument(d.id)
      load()
    } catch (e) {
      notifyError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>ZATCA e-invoices</CardTitle>
          <CardDescription>Simplified invoices are reported within 24 hours; standard invoices are cleared before they reach the buyer.</CardDescription>
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-44" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {Object.entries(ZATCA_STATUS_LABEL).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {docs === null ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        ) : docs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No e-invoices yet. Onboard this unit in <Link href="/settings/tax" className="text-primary underline">Tax settings</Link> to start signing invoices.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th scope="col" className="py-2 text-left font-medium">#</th>
                  <th scope="col" className="text-left font-medium">Document</th>
                  <th scope="col" className="text-left font-medium">Type</th>
                  <th scope="col" className="text-right font-medium">Total</th>
                  <th scope="col" className="text-left font-medium pl-4">Status</th>
                  <th scope="col" className="text-left font-medium">Issued</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id} className="border-b align-top">
                    <td className="py-2 tabular-nums text-muted-foreground">{d.icv}</td>
                    <td>
                      {d.invoice_id ? <Link href={`/invoices/view?id=${d.invoice_id}`} className="text-primary hover:underline">{d.number}</Link> : d.number}
                      {d.last_error && <p className="max-w-xs text-xs text-rose-700">{d.last_error}</p>}
                    </td>
                    <td className="text-xs">{ZATCA_DOC_TYPE[d.doc_type] ?? d.doc_type} · {d.simplified ? 'B2C' : 'B2B'}</td>
                    <td className="text-right tabular-nums">{formatTaxMoney(d.total)}</td>
                    <td className="pl-4"><StatusBadge tone={ZATCA_TONE[d.status]}>{ZATCA_STATUS_LABEL[d.status]}</StatusBadge></td>
                    <td className="text-xs text-muted-foreground">{formatDateTime(d.created_at)}</td>
                    <td className="whitespace-nowrap text-right">
                      {(d.status === 'failed' || d.status === 'pending') && (
                        <Button variant="ghost" size="sm" onClick={() => retry(d)} disabled={busy === d.id} aria-label={`Resubmit ${d.number}`}>
                          {busy === d.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => downloadZatcaXML(d).catch((e) => notifyError(e.message))} aria-label={`Download XML for ${d.number}`}>
                        <Download className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
