'use client'

// Developer Settings → Webhooks: monitor inbound webhooks (WhatsApp replies
// today). Stats over a window, a filterable log, and each request's headers,
// body and response.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Activity, AlertTriangle, Clock, Copy, Eye, EyeOff, Link2, Loader2, RefreshCw, Search, Trash2, Webhook } from 'lucide-react'
import { apiFetch } from '@/hooks/useAuth'
import { StatusBadge, type StatusBadgeTone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import PaginationControls from '@/components/ui/pagination-controls'
import PremiumEmpty from '@/components/ui/premium-empty'
import { notifyError, notifySuccess } from '@/lib/notify'

type Range = '1h' | '24h' | '7d' | '30d'

interface WebhookLogItem {
  id: string
  source: string
  provider: string
  method: string
  path: string
  query: string
  content_type: string
  remote_ip: string
  user_agent: string
  body_size: number
  body_truncated: boolean
  status_code: number
  duration_ms: number
  outcome: string
  summary: string
  error: string
  created_at: string
  store_id: string | null
  store_name: string
}

interface WebhookLogDetail extends WebhookLogItem {
  headers: Record<string, string> | null
  body: string
  response: string
}

interface StoreStat {
  store_id: string
  store_name: string
  count: number
  failed: number
  last_at: string
}

interface WebhookStats {
  range: Range
  bucket_seconds: number
  total: number
  failed: number
  unresolved: number
  capped: boolean
  last_received_at: string | null
  latency_ms: { avg: number; p50: number; p95: number; max: number }
  by_source: Record<string, number>
  by_provider: Record<string, number>
  by_outcome: Record<string, number>
  by_status: Record<string, number>
  by_store: StoreStat[]
  series: { at: string; total: number; failed: number }[]
  retention_days: number
}

interface WebhookEndpoint {
  source: string
  store_id: string
  store_name: string
  provider: string
  enabled: boolean
  method: string
  webhook_url: string
  has_public_base: boolean
  verify_token: string
  received_24h: number
  last_received_at: string | null
}

/** Hides the secret token in a webhook URL, keeping its last 4 characters. */
function maskToken(text: string, token: string) {
  if (!token || token.length < 8) return text
  return text.replace(token, `${'•'.repeat(12)}${token.slice(-4)}`)
}

const PAGE_SIZE = 50
const ALL = 'all'

const RANGES: { value: Range; label: string }[] = [
  { value: '1h', label: 'Last hour' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
]
const RANGE_MS: Record<Range, number> = { '1h': 3600e3, '24h': 86400e3, '7d': 7 * 86400e3, '30d': 30 * 86400e3 }

const OUTCOMES: Record<string, { label: string; tone: StatusBadgeTone }> = {
  opt_out: { label: 'Opted out', tone: 'warning' },
  opt_in: { label: 'Opted in', tone: 'success' },
  verified: { label: 'Verified', tone: 'info' },
  ignored: { label: 'Ignored', tone: 'neutral' },
  received: { label: 'Received', tone: 'neutral' },
  unknown_token: { label: 'Unknown URL', tone: 'danger' },
  rejected: { label: 'Rejected', tone: 'danger' },
  error: { label: 'Error', tone: 'danger' },
}
const PROVIDERS: Record<string, string> = {
  whatsapp_cloud: 'Meta Cloud API',
  fast2sms: 'Fast2SMS',
  twilio: 'Twilio',
}

const outcomeLabel = (o: string) => OUTCOMES[o]?.label ?? o.replace(/_/g, ' ')
const providerLabel = (p: string) => PROVIDERS[p] ?? (p || '—')
const statusTone = (code: number): StatusBadgeTone => (code >= 500 ? 'danger' : code >= 400 ? 'warning' : 'success')

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function fmtAgo(iso: string | null) {
  if (!iso) return 'Never'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return `${Math.round(s)}s ago`
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`
  return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`
}

/** Pretty-prints JSON bodies; form bodies become one field per line. */
function prettyBody(body: string, contentType: string) {
  if (!body) return ''
  try {
    return JSON.stringify(JSON.parse(body), null, 2)
  } catch {
    if (contentType.includes('x-www-form-urlencoded')) {
      return Array.from(new URLSearchParams(body).entries()).map(([k, v]) => `${k} = ${v}`).join('\n')
    }
    return body
  }
}

const tooltipStyle = {
  contentStyle: {
    borderRadius: 12,
    border: '1px solid var(--chart-tooltip-border)',
    background: 'var(--chart-tooltip-bg)',
    boxShadow: '0 12px 28px -12px rgba(15,23,42,0.25)',
    fontSize: 12,
    padding: '8px 12px',
  },
  labelStyle: { color: 'var(--chart-axis)', fontWeight: 600, marginBottom: 4 },
} as const
const axisTick = { fill: 'var(--chart-axis)', fontSize: 11 }

function StatTile({ icon: Icon, label, value, hint, alert }: {
  icon: typeof Activity
  label: string
  value: string
  hint?: string
  alert?: boolean
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Icon className={`h-4 w-4 ${alert ? 'text-rose-600 dark:text-rose-400' : ''}`} />
        {label}
      </div>
      <div className="mt-1.5 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}

/** A ranked list with thin single-hue bars; clicking a row filters the log. */
function Breakdown({ title, rows, onPick }: {
  title: string
  rows: { key: string; label: string; count: number; note?: string }[]
  onPick?: (key: string) => void
}) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="mb-3 text-sm font-medium">{title}</div>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nothing in this window.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                disabled={!onPick}
                onClick={() => onPick?.(r.key)}
                className="w-full text-left enabled:hover:opacity-80"
                title={onPick ? 'Show these in the log' : undefined}
              >
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="truncate">{r.label}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {r.count.toLocaleString()}{r.note ? ` · ${r.note}` : ''}
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-muted">
                  <div className="h-1.5 rounded-full bg-blue-600 dark:bg-blue-500" style={{ width: `${(r.count / max) * 100}%` }} />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function WebhooksTab() {
  const [range, setRange] = useState<Range>('24h')
  const [stats, setStats] = useState<WebhookStats | null>(null)
  const [statsLoading, setStatsLoading] = useState(true)

  const [items, setItems] = useState<WebhookLogItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [logsLoading, setLogsLoading] = useState(true)
  const [source, setSource] = useState(ALL)
  const [outcome, setOutcome] = useState(ALL)
  const [status, setStatus] = useState(ALL)
  const [store, setStore] = useState(ALL)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')

  const [endpoints, setEndpoints] = useState<WebhookEndpoint[] | null>(null)
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})

  const [detail, setDetail] = useState<WebhookLogDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const [clearing, setClearing] = useState(false)

  // Debounce the search box.
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const filterParams = useMemo(() => {
    const p = new URLSearchParams()
    if (source !== ALL) p.set('source', source)
    if (outcome !== ALL) p.set('outcome', outcome)
    if (status !== ALL) p.set('status', status)
    if (store !== ALL) p.set('store', store)
    if (query) p.set('q', query)
    p.set('from', new Date(Date.now() - RANGE_MS[range]).toISOString())
    return p
  }, [source, outcome, status, store, query, range])

  useEffect(() => setPage(1), [filterParams])

  const loadStats = useCallback(async () => {
    setStatsLoading(true)
    try {
      const res = await apiFetch(`/developer-settings/webhooks/stats?range=${range}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Failed to load webhook stats')
      setStats(body)
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to load webhook stats')
    } finally {
      setStatsLoading(false)
    }
  }, [range])

  const loadLogs = useCallback(async () => {
    setLogsLoading(true)
    try {
      const p = new URLSearchParams(filterParams)
      p.set('page', String(page))
      p.set('limit', String(PAGE_SIZE))
      const res = await apiFetch(`/developer-settings/webhooks/logs?${p}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Failed to load webhook logs')
      setItems(body.items || [])
      setTotal(body.total || 0)
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to load webhook logs')
    } finally {
      setLogsLoading(false)
    }
  }, [filterParams, page])

  const loadEndpoints = useCallback(async () => {
    try {
      const res = await apiFetch('/developer-settings/webhooks/endpoints')
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Failed to load webhook URLs')
      setEndpoints(body.endpoints || [])
    } catch (e) {
      setEndpoints([])
      notifyError(e instanceof Error ? e.message : 'Failed to load webhook URLs')
    }
  }, [])

  useEffect(() => { void loadEndpoints() }, [loadEndpoints])
  useEffect(() => { void loadStats() }, [loadStats])
  useEffect(() => { void loadLogs() }, [loadLogs])

  const refresh = () => {
    void loadEndpoints()
    void loadStats()
    void loadLogs()
  }

  const openDetail = async (id: string) => {
    setDetailLoading(true)
    setDetail(null)
    try {
      const res = await apiFetch(`/developer-settings/webhooks/logs/${id}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Failed to load webhook')
      setDetail(body)
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to load webhook')
      setDetailLoading(false)
      return
    }
    setDetailLoading(false)
  }

  const clearLogs = async () => {
    setClearing(true)
    try {
      const res = await apiFetch('/developer-settings/webhooks/logs', { method: 'DELETE' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Failed to clear logs')
      notifySuccess(`Deleted ${body.deleted ?? 0} webhook logs`)
      setClearOpen(false)
      refresh()
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to clear logs')
    } finally {
      setClearing(false)
    }
  }

  const copy = (text: string, what = 'Copied') => {
    void navigator.clipboard.writeText(text).then(() => notifySuccess(what))
  }

  /** Relative URLs (no public base configured) are completed with this site's origin. */
  const absoluteUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : `${typeof window !== 'undefined' ? window.location.origin : ''}${u}`)

  const series = useMemo(() => {
    if (!stats) return []
    const daily = stats.bucket_seconds >= 86400
    const hourly = stats.bucket_seconds >= 3600
    return stats.series.map((p) => {
      const d = new Date(p.at)
      const label = daily
        ? d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' })
        : stats.range === '7d'
          ? d.toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit' })
          : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: hourly ? undefined : '2-digit' })
      return { label, delivered: p.total - p.failed, failed: p.failed }
    })
  }, [stats])

  const failRate = stats && stats.total > 0 ? (stats.failed / stats.total) * 100 : 0
  const storeOptions = stats?.by_store ?? []
  const sourceOptions = Object.keys(stats?.by_source ?? {})

  const pickOutcome = (o: string) => { setOutcome(o); setStatus(ALL) }
  const pickStore = (s: string) => setStore(s)

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base"><Link2 className="h-5 w-5" /> Webhook URLs</CardTitle>
          <CardDescription>
            Paste a store&apos;s URL into its WhatsApp gateway (Meta, Fast2SMS or Twilio) as the incoming-message webhook.
            For Meta, the verify token is the same secret as the token in the URL. Treat both like passwords.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {endpoints === null ? (
            <div className="flex h-20 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : endpoints.length === 0 ? (
            <PremiumEmpty icon={Link2} compact className="m-4" title="No webhook URLs yet"
              hint="A store gets its WhatsApp webhook URL once its WhatsApp gateway is saved (Integrations → WhatsApp)." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-y bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Store</th>
                    <th className="px-4 py-2 font-medium">Gateway</th>
                    <th className="px-4 py-2 font-medium">Webhook URL</th>
                    <th className="px-4 py-2 text-right font-medium">Last 24 h</th>
                    <th className="px-4 py-2 font-medium">Last received</th>
                  </tr>
                </thead>
                <tbody>
                  {endpoints.map((ep) => {
                    const url = absoluteUrl(ep.webhook_url)
                    const shown = revealed[ep.store_id]
                    return (
                      <tr key={`${ep.source}-${ep.store_id}`} className="border-b align-top last:border-0">
                        <td className="px-4 py-2.5">
                          <button type="button" className="text-left hover:underline" onClick={() => setStore(ep.store_id)} title="Show this store's requests in the log">
                            {ep.store_name || ep.store_id.slice(0, 8)}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <div>{providerLabel(ep.provider)}</div>
                          {!ep.enabled && <div className="text-xs text-muted-foreground">Sending off</div>}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-start gap-1">
                            <code className="min-w-0 flex-1 break-all rounded bg-muted/60 px-2 py-1 font-mono text-xs">
                              <span className="text-muted-foreground">{ep.method} </span>{shown ? url : maskToken(url, ep.verify_token)}
                            </code>
                            <Button variant="ghost" size="sm" className="h-7 w-7 shrink-0 p-0" aria-label={shown ? 'Hide URL' : 'Show URL'}
                              onClick={() => setRevealed((r) => ({ ...r, [ep.store_id]: !r[ep.store_id] }))}>
                              {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </Button>
                            <Button variant="ghost" size="sm" className="h-7 w-7 shrink-0 p-0" aria-label="Copy URL"
                              onClick={() => copy(url, 'Webhook URL copied')}>
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            {ep.provider === 'whatsapp_cloud' && (
                              <button type="button" className="inline-flex items-center gap-1 hover:text-foreground"
                                onClick={() => copy(ep.verify_token, 'Verify token copied')}>
                                <Copy className="h-3 w-3" /> Copy verify token
                              </button>
                            )}
                            {!ep.has_public_base && (
                              <span className="text-amber-700 dark:text-amber-400">
                                No public API address is set (PUBLIC_API_BASE_URL or the store&apos;s WhatsApp settings), so this shows the address you&apos;re browsing from. Check that the gateway can reach it.
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">{ep.received_24h.toLocaleString()}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground" title={ep.last_received_at ? fmtTime(ep.last_received_at) : undefined}>
                          {fmtAgo(ep.last_received_at)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filters: one row above everything they affect. */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2"><Webhook className="h-5 w-5" /> Inbound webhooks</CardTitle>
              <CardDescription>
                Every request gateways send to this server&apos;s webhook URLs (WhatsApp replies via Meta, Fast2SMS and Twilio).
                URL tokens and credentials are masked; bodies are stored encrypted and kept {stats?.retention_days ?? 30} days.
              </CardDescription>
            </div>
            <div className="flex shrink-0 gap-2">
              <Select value={range} onValueChange={(v) => setRange(v as Range)}>
                <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {RANGES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button variant="outline" onClick={refresh} disabled={statsLoading || logsLoading}>
                <RefreshCw className={`mr-2 h-4 w-4 ${statsLoading || logsLoading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon={Activity} label="Requests" value={(stats?.total ?? 0).toLocaleString()}
              hint={stats?.capped ? 'Capped at 200,000 for this view' : RANGES.find((r) => r.value === range)?.label} />
            <StatTile icon={AlertTriangle} label="Failed (4xx/5xx)" alert={(stats?.failed ?? 0) > 0}
              value={`${failRate.toFixed(failRate > 0 && failRate < 10 ? 1 : 0)}%`}
              hint={`${(stats?.failed ?? 0).toLocaleString()} failed · ${(stats?.unresolved ?? 0).toLocaleString()} to unknown URLs`} />
            <StatTile icon={Clock} label="Latency p95" value={`${stats?.latency_ms.p95 ?? 0} ms`}
              hint={`avg ${stats?.latency_ms.avg ?? 0} ms · max ${stats?.latency_ms.max ?? 0} ms`} />
            <StatTile icon={Webhook} label="Last received" value={fmtAgo(stats?.last_received_at ?? null)}
              hint={stats?.last_received_at ? fmtTime(stats.last_received_at) : 'No webhooks in this window'} />
          </div>

          <div className="rounded-xl border bg-card p-4">
            <div className="mb-2 text-sm font-medium">Requests over time</div>
            {stats && stats.total > 0 ? (
              <div
                className="h-56 [--wh-failed:#e11d48] [--wh-ok:#2563eb] dark:[--wh-failed:#f43f5e] dark:[--wh-ok:#3b82f6]"
                role="img"
                aria-label={`Webhook requests over time: ${stats.total} total, ${stats.failed} failed`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={series} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
                    <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                    <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} minTickGap={16} />
                    <YAxis tick={axisTick} axisLine={false} tickLine={false} width={40} allowDecimals={false} />
                    <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(148,163,184,0.12)' }} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="delivered" name="Handled (2xx)" stackId="r" fill="var(--wh-ok)" stroke="hsl(var(--card))" strokeWidth={1} maxBarSize={22} />
                    <Bar dataKey="failed" name="Failed (4xx/5xx)" stackId="r" fill="var(--wh-failed)" stroke="hsl(var(--card))" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : statsLoading ? (
              <div className="flex h-56 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
            ) : (
              <PremiumEmpty icon={Webhook} compact title="No webhooks received in this window"
                hint="Point a gateway at a store's webhook URL (Marketing → WhatsApp opt-outs) and its requests will show up here." />
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <Breakdown
              title="Outcome"
              onPick={pickOutcome}
              rows={Object.entries(stats?.by_outcome ?? {}).sort((a, b) => b[1] - a[1])
                .map(([k, n]) => ({ key: k, label: outcomeLabel(k), count: n }))}
            />
            <Breakdown
              title="Stores"
              onPick={pickStore}
              rows={[
                ...(stats?.by_store ?? []).slice(0, 8).map((s) => ({
                  key: s.store_id, label: s.store_name || s.store_id.slice(0, 8), count: s.count,
                  note: s.failed ? `${s.failed} failed` : fmtAgo(s.last_at),
                })),
                ...((stats?.unresolved ?? 0) > 0 ? [{ key: 'none', label: 'Unknown URL (no store)', count: stats!.unresolved }] : []),
              ]}
            />
            <Breakdown
              title="Gateway"
              rows={Object.entries(stats?.by_provider ?? {}).sort((a, b) => b[1] - a[1])
                .map(([k, n]) => ({ key: k, label: providerLabel(k), count: n }))}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Request log</CardTitle>
              <CardDescription>{total.toLocaleString()} matching · click a row for headers, body and response</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => setClearOpen(true)}>
              <Trash2 className="mr-2 h-4 w-4" /> Clear all
            </Button>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search summary, IP, URL, error…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            {sourceOptions.length > 1 && (
              <Select value={source} onValueChange={setSource}>
                <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All sources</SelectItem>
                  {sourceOptions.map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <Select value={outcome} onValueChange={setOutcome}>
              <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All outcomes</SelectItem>
                {Object.entries(OUTCOMES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Any status</SelectItem>
                <SelectItem value="2xx">2xx success</SelectItem>
                <SelectItem value="failed">Failed (4xx/5xx)</SelectItem>
                <SelectItem value="4xx">4xx</SelectItem>
                <SelectItem value="5xx">5xx</SelectItem>
              </SelectContent>
            </Select>
            <Select value={store} onValueChange={setStore}>
              <SelectTrigger className="w-[170px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All stores</SelectItem>
                <SelectItem value="none">Unknown URL</SelectItem>
                {storeOptions.map((s) => (
                  <SelectItem key={s.store_id} value={s.store_id}>{s.store_name || s.store_id.slice(0, 8)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {(source !== ALL || outcome !== ALL || status !== ALL || store !== ALL || search) && (
              <Button variant="ghost" onClick={() => { setSource(ALL); setOutcome(ALL); setStatus(ALL); setStore(ALL); setSearch('') }}>
                Reset
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {logsLoading && items.length === 0 ? (
            <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : items.length === 0 ? (
            <PremiumEmpty icon={Webhook} compact title="No webhooks match" hint="Widen the time range or clear the filters." className="m-4" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-y bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Time</th>
                    <th className="px-4 py-2 font-medium">Store</th>
                    <th className="px-4 py-2 font-medium">Request</th>
                    <th className="px-4 py-2 font-medium">Outcome</th>
                    <th className="px-4 py-2 font-medium">Summary</th>
                    <th className="px-4 py-2 text-right font-medium">Status</th>
                    <th className="px-4 py-2 text-right font-medium">Time taken</th>
                  </tr>
                </thead>
                <tbody className={logsLoading ? 'opacity-60' : ''}>
                  {items.map((l) => (
                    <tr
                      key={l.id}
                      onClick={() => void openDetail(l.id)}
                      className="cursor-pointer border-b last:border-0 hover:bg-muted/40"
                    >
                      <td className="whitespace-nowrap px-4 py-2 tabular-nums text-muted-foreground">{fmtTime(l.created_at)}</td>
                      <td className="max-w-[160px] truncate px-4 py-2">
                        {l.store_id ? (l.store_name || l.store_id.slice(0, 8)) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2">
                        <span className="font-mono text-xs">{l.method}</span>{' '}
                        <span className="text-muted-foreground">{providerLabel(l.provider)}</span>
                      </td>
                      <td className="px-4 py-2">
                        <StatusBadge tone={OUTCOMES[l.outcome]?.tone ?? 'neutral'}>{outcomeLabel(l.outcome)}</StatusBadge>
                      </td>
                      <td className="max-w-[320px] truncate px-4 py-2 text-muted-foreground" title={l.error || l.summary}>
                        {l.error ? <span className="text-rose-700 dark:text-rose-400">{l.error}</span> : (l.summary || '—')}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <StatusBadge tone={statusTone(l.status_code)} hideDot>{l.status_code}</StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums text-muted-foreground">{l.duration_ms} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <PaginationControls
            page={page}
            totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))}
            totalItems={total}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>

      <Dialog open={detailLoading || !!detail} onOpenChange={(o) => { if (!o) { setDetail(null); setDetailLoading(false) } }}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Webhook request</DialogTitle>
            <DialogDescription>
              {detail ? `${fmtTime(detail.created_at)} · ${detail.store_name || (detail.store_id ? detail.store_id : 'Unknown URL')}` : 'Loading…'}
            </DialogDescription>
          </DialogHeader>
          {!detail ? (
            <div className="flex h-32 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={statusTone(detail.status_code)} hideDot>HTTP {detail.status_code}</StatusBadge>
                <StatusBadge tone={OUTCOMES[detail.outcome]?.tone ?? 'neutral'}>{outcomeLabel(detail.outcome)}</StatusBadge>
                <span className="text-muted-foreground">{detail.duration_ms} ms · {providerLabel(detail.provider)} · {detail.source}</span>
              </div>
              {detail.summary && <p>{detail.summary}</p>}
              {detail.error && (
                <p className="rounded-lg bg-rose-50 p-3 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{detail.error}</p>
              )}

              <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1.5 text-xs">
                <dt className="text-muted-foreground">URL</dt>
                <dd className="break-all font-mono">{detail.method} {detail.path}{detail.query ? `?${detail.query}` : ''}</dd>
                <dt className="text-muted-foreground">Content type</dt>
                <dd className="font-mono">{detail.content_type || '—'}</dd>
                <dt className="text-muted-foreground">From IP</dt>
                <dd className="font-mono">{detail.remote_ip}</dd>
                <dt className="text-muted-foreground">User agent</dt>
                <dd className="break-all font-mono">{detail.user_agent || '—'}</dd>
              </dl>

              <Section
                title={`Request body (${fmtBytes(detail.body_size)}${detail.body_truncated ? ', first 64 KB shown' : ''})`}
                text={prettyBody(detail.body, detail.content_type)}
                onCopy={() => copy(detail.body)}
              />
              <Section
                title="Response"
                text={detail.response}
                onCopy={() => copy(detail.response)}
              />
              <Section
                title="Headers"
                text={Object.entries(detail.headers ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}: ${v}`).join('\n')}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title="Clear all webhook logs?"
        description="This deletes every logged webhook request for all stores. Opt-outs and other effects of those webhooks stay as they are."
        confirmLabel="Clear logs"
        loading={clearing}
        onConfirm={clearLogs}
      />
    </div>
  )
}

function Section({ title, text, onCopy }: { title: string; text: string; onCopy?: () => void }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{title}</span>
        {onCopy && text && (
          <Button variant="ghost" size="sm" className="h-7 px-2" onClick={onCopy}>
            <Copy className="mr-1 h-3.5 w-3.5" /> Copy
          </Button>
        )}
      </div>
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted/60 p-3 font-mono text-xs">
        {text || <span className="text-muted-foreground">(empty)</span>}
      </pre>
    </div>
  )
}
