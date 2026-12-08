'use client'

import { useCallback, useEffect, useState } from 'react'
import Allow from '@/components/Allow'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Copy, Loader2, Plus, Search, UserX } from 'lucide-react'
import { notifyError, notifySuccess } from '@/lib/notify'
import { formatDate } from '@/lib/utils'
import { marketingApi, type MarketingOptOut, type WhatsAppInbound } from '@/lib/marketing'

const SOURCE_LABELS: Record<string, string> = {
  whatsapp_reply: 'Replied on WhatsApp',
  customer_agent: 'Asked the assistant',
  manual: 'Added by staff',
}

const PROVIDER_STEPS: Record<string, string> = {
  whatsapp_cloud:
    'Meta → your app → WhatsApp → Configuration → Webhook: paste the callback URL and verify token, then subscribe to the "messages" field.',
  fast2sms: 'Fast2SMS → WhatsApp → Webhook: paste the URL as the webhook for incoming messages.',
  twilio: 'Twilio → your WhatsApp sender → "When a message comes in": paste the URL (HTTP POST).',
}

function copy(text: string) {
  navigator.clipboard?.writeText(text).then(
    () => notifySuccess('Copied'),
    () => notifyError('Could not copy'),
  )
}

/** Formats 919876543210 as +91 98765 43210 (Indian numbers), else +digits. */
function formatNumber(n: string) {
  if (n.length === 12 && n.startsWith('91')) return `+91 ${n.slice(2, 7)} ${n.slice(7)}`
  return `+${n}`
}

/**
 * WhatsApp opt-outs: numbers that replied STOP to a campaign are never sent
 * WhatsApp marketing again. Shows the inbound webhook to connect and the list.
 */
export default function WhatsAppOptOutPanel() {
  const [inbound, setInbound] = useState<WhatsAppInbound | null>(null)
  const [rows, setRows] = useState<MarketingOptOut[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async (q: string) => {
    try {
      const res = await marketingApi.optOuts(q)
      setRows(res.opt_outs)
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to load unsubscribed numbers')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    marketingApi.whatsappInbound().then(setInbound).catch(() => setInbound(null))
  }, [])

  useEffect(() => {
    const t = setTimeout(() => load(search), 250)
    return () => clearTimeout(t)
  }, [search, load])

  const add = async () => {
    if (!phone.trim()) return
    setBusy('add')
    try {
      await marketingApi.addOptOut(phone.trim())
      setPhone('')
      notifySuccess('Number unsubscribed from WhatsApp marketing')
      load(search)
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to unsubscribe')
    } finally {
      setBusy(null)
    }
  }

  const resubscribe = async (r: MarketingOptOut) => {
    setBusy(r.id)
    try {
      await marketingApi.removeOptOut(r.id)
      setRows((prev) => prev.filter((x) => x.id !== r.id))
      notifySuccess('Subscribed again')
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card className="mt-4">
      <CardContent className="space-y-4 pt-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50">
            <UserX className="h-5 w-5 text-rose-600" />
          </span>
          <div>
            <div className="font-semibold">WhatsApp unsubscribes</div>
            <p className="text-sm text-muted-foreground">
              Customers who reply <b>STOP</b> (or tap “Stop promotions”) are skipped by every WhatsApp campaign. Replying{' '}
              <b>START</b> subscribes them again. Invoices and statements are still sent.
            </p>
          </div>
        </div>

        {inbound?.configured && inbound.webhook_url && (
          <div className="space-y-2 rounded-lg bg-muted/40 p-3 text-sm">
            <div className="font-medium">Connect replies</div>
            <p className="text-xs text-muted-foreground">
              {PROVIDER_STEPS[inbound.provider ?? ''] ?? PROVIDER_STEPS.whatsapp_cloud} If your number is connected to the
              customer assistant instead, it records STOP replies itself.
            </p>
            <div className="flex items-center gap-2">
              <Input readOnly value={inbound.webhook_url} className="font-mono text-xs" />
              <Button variant="outline" size="icon" onClick={() => copy(inbound.webhook_url!)} aria-label="Copy webhook URL">
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            {inbound.provider === 'whatsapp_cloud' && inbound.verify_token && (
              <div className="flex items-center gap-2">
                <Input readOnly value={inbound.verify_token} className="font-mono text-xs" aria-label="Verify token" />
                <Button variant="outline" size="icon" onClick={() => copy(inbound.verify_token!)} aria-label="Copy verify token">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            )}
            {!inbound.has_public_base && (
              <p className="text-xs text-rose-700">
                Set the public API URL in the WhatsApp invoice settings so this link includes your server’s address.
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Search name or number" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Allow any="marketing.send">
            <div className="flex items-center gap-2">
              <Input
                className="w-44"
                placeholder="Mobile number"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && add()}
              />
              <Button variant="outline" onClick={add} disabled={busy === 'add' || !phone.trim()}>
                {busy === 'add' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />}
                Unsubscribe
              </Button>
            </div>
          </Allow>
        </div>

        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {search ? 'No match.' : 'No one has unsubscribed yet.'}
          </p>
        ) : (
          <div className="divide-y rounded-lg border">
            {rows.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <div>
                  <div className="font-medium">{r.party_name || formatNumber(r.recipient)}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.party_name && <>{formatNumber(r.recipient)} · </>}
                    {SOURCE_LABELS[r.source] ?? r.source}
                    {r.keyword && <> (“{r.keyword}”)</>} · {formatDate(r.created_at)}
                  </div>
                </div>
                <Allow any="marketing.send">
                  <Button variant="ghost" size="sm" onClick={() => resubscribe(r)} disabled={busy === r.id}>
                    {busy === r.id && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                    Subscribe again
                  </Button>
                </Allow>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
