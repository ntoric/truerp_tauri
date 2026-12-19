'use client'

import { useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Download, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StatusBadge, type StatusBadgeTone } from '@/components/ui/badge'
import { notifyError, notifySuccess } from '@/lib/notify'
import {
  ZATCA_STATUS_LABEL,
  downloadZatcaXML,
  getInvoiceZatca,
  parseZatcaMessages,
  retryZatcaDocument,
  type ZatcaDocStatus,
  type ZatcaDocument,
} from '@/lib/zatca'

export const ZATCA_TONE: Record<ZatcaDocStatus, StatusBadgeTone> = {
  pending: 'info',
  reported: 'success',
  cleared: 'success',
  rejected: 'danger',
  failed: 'warning',
}

/** Invoice sidebar card: ZATCA QR code and e-invoice status (Saudi VAT). */
export default function ZatcaInvoicePanel({ invoiceId }: { invoiceId: string }) {
  const [qr, setQr] = useState('')
  const [doc, setDoc] = useState<ZatcaDocument | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await getInvoiceZatca(invoiceId)
      setQr(res.qr)
      setDoc(res.document ?? null)
    } catch {
      // Not a Saudi VAT invoice or no access: show nothing.
    } finally {
      setLoading(false)
    }
  }, [invoiceId])

  useEffect(() => {
    load()
  }, [load])

  // Submission runs in the background: refresh while it is in flight.
  useEffect(() => {
    if (doc?.status !== 'pending') return
    const t = setTimeout(load, 4000)
    return () => clearTimeout(t)
  }, [doc, load])

  if (loading || (!qr && !doc)) return null

  const retry = async () => {
    if (!doc) return
    setBusy(true)
    try {
      const d = await retryZatcaDocument(doc.id)
      setDoc(d)
      if (d.status === 'reported' || d.status === 'cleared') notifySuccess(ZATCA_STATUS_LABEL[d.status])
    } catch (e) {
      notifyError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const messages = doc ? parseZatcaMessages(doc) : []

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">ZATCA e-invoice</CardTitle>
        {doc ? (
          <StatusBadge tone={ZATCA_TONE[doc.status]}>{ZATCA_STATUS_LABEL[doc.status]}</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">Phase 1 QR</StatusBadge>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {qr && (
          <div className="flex justify-center rounded-md border bg-white p-3">
            <QRCodeSVG value={qr} size={148} aria-label="ZATCA e-invoice QR code" />
          </div>
        )}
        {doc && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt className="text-muted-foreground">Type</dt>
            <dd>{doc.simplified ? 'Simplified (B2C) — reported' : 'Standard (B2B) — cleared'}</dd>
            <dt className="text-muted-foreground">Counter</dt>
            <dd className="tabular-nums">#{doc.icv}</dd>
            <dt className="text-muted-foreground">UUID</dt>
            <dd className="truncate font-mono" title={doc.uuid}>{doc.uuid}</dd>
          </dl>
        )}
        {doc?.last_error && (
          <p role="alert" className="rounded-md bg-rose-50 p-2 text-xs text-rose-800">{doc.last_error}</p>
        )}
        {messages.length > 0 && (
          <ul className="space-y-1 text-xs">
            {messages.map((m, i) => (
              <li key={i} className={m.type === 'ERROR' ? 'text-rose-700' : 'text-amber-800'}>
                <span className="font-mono">{m.code}</span> {m.message}
              </li>
            ))}
          </ul>
        )}
        {doc && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => downloadZatcaXML(doc).catch((e) => notifyError(e.message))}>
              <Download className="mr-2 h-4 w-4" /> XML
            </Button>
            {(doc.status === 'failed' || doc.status === 'pending') && (
              <Button variant="outline" size="sm" onClick={retry} disabled={busy}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                Resubmit now
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
