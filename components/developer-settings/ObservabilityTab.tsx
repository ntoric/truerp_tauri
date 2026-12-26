'use client'

// Developer Settings → Observability: send the API's traces, metrics and logs
// to SigNoz (or any OpenTelemetry collector). System-wide; saving applies the
// change on the server immediately. Telemetry problems never affect the API.

import { useCallback, useEffect, useState } from 'react'
import { Activity, FlaskConical, Loader2, RefreshCw, RotateCcw, Save } from 'lucide-react'
import { apiFetch } from '@/hooks/useAuth'
import BrandLoader from '@/components/BrandLoader'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { notifyError, notifySuccess } from '@/lib/notify'

const API = '/developer-settings/observability'

interface Settings {
  is_enabled: boolean
  endpoint: string
  protocol: 'grpc' | 'http'
  insecure: boolean
  service_name: string
  environment: string
  sample_ratio: number
  export_traces: boolean
  export_metrics: boolean
  export_logs: boolean
  has_ingestion_key: boolean
  has_headers: boolean
}

interface SignalStatus {
  enabled: boolean
  last_ok_at?: string
  last_error?: string
  last_error_at?: string
}

interface Status {
  active: boolean
  source: 'settings' | 'env' | 'none'
  endpoint?: string
  protocol?: string
  service_name?: string
  traces: SignalStatus
  metrics: SignalStatus
  logs: SignalStatus
}

interface Payload {
  settings: Settings
  saved: boolean
  env_configured: boolean
  status: Status
  apply_error?: string
}

// Secrets are write-only: typed here, never read back.
interface Secrets {
  ingestion_key: string
  headers: string
  clear_ingestion_key: boolean
  clear_headers: boolean
}

const NO_SECRETS: Secrets = { ingestion_key: '', headers: '', clear_ingestion_key: false, clear_headers: false }

const PRESETS: { label: string; endpoint: string; protocol: 'grpc' | 'http' }[] = [
  { label: 'Self-hosted (same Docker network)', endpoint: 'http://signoz-otel-collector:4317', protocol: 'grpc' },
  { label: 'Self-hosted (on the Docker host)', endpoint: 'http://host.docker.internal:4317', protocol: 'grpc' },
  { label: 'SigNoz Cloud (India)', endpoint: 'https://ingest.in.signoz.cloud:443', protocol: 'grpc' },
  { label: 'SigNoz Cloud (US)', endpoint: 'https://ingest.us.signoz.cloud:443', protocol: 'grpc' },
  { label: 'SigNoz Cloud (EU)', endpoint: 'https://ingest.eu.signoz.cloud:443', protocol: 'grpc' },
]

function ago(iso?: string): string {
  if (!iso) return ''
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  return new Date(iso).toLocaleString()
}

function SignalRow({ name, s, active }: { name: string; s: SignalStatus; active: boolean }) {
  // An error newer than the last success means exports are currently failing.
  const failing = !!s.last_error_at && (!s.last_ok_at || new Date(s.last_error_at) > new Date(s.last_ok_at))
  let badge = <StatusBadge tone="neutral">Off</StatusBadge>
  let detail = ''
  if (active && s.enabled) {
    if (failing) {
      badge = <StatusBadge tone="danger">Failing</StatusBadge>
      detail = `${ago(s.last_error_at)}: ${s.last_error}`
    } else if (s.last_ok_at) {
      badge = <StatusBadge tone="success">Sending</StatusBadge>
      detail = `Last sent ${ago(s.last_ok_at)}`
    } else {
      badge = <StatusBadge tone="info">Waiting</StatusBadge>
      detail = name === 'Metrics' ? 'First batch within 30 seconds' : 'Sent with the next batch'
    }
  }
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <div className="text-sm font-medium">{name}</div>
        {detail && <div className={`text-xs break-words ${failing ? 'text-rose-700' : 'text-muted-foreground'}`}>{detail}</div>}
      </div>
      {badge}
    </div>
  )
}

export default function ObservabilityTab() {
  const [data, setData] = useState<Payload | null>(null)
  const [form, setForm] = useState<Settings | null>(null)
  const [secrets, setSecrets] = useState<Secrets>(NO_SECRETS)
  const [busy, setBusy] = useState<'save' | 'test' | 'reset' | 'refresh' | null>(null)
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async (keepForm = false) => {
    const res = await apiFetch(API)
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Failed to load observability settings')
    const payload: Payload = await res.json()
    setLoadError(null)
    setData(payload)
    if (!keepForm) setForm(payload.settings)
  }, [])

  useEffect(() => {
    load().catch((e) => setLoadError(e.message))
  }, [load])

  // Keep the status fresh while the tab is open.
  useEffect(() => {
    const id = setInterval(() => load(true).catch(() => {}), 15000)
    return () => clearInterval(id)
  }, [load])

  if (!form || !data) {
    if (loadError) {
      return (
        <div className="flex flex-col items-center gap-3 py-20 text-center">
          <p className="text-sm text-muted-foreground">{loadError}</p>
          <Button variant="outline" onClick={() => { setLoadError(null); load().catch((e) => setLoadError(e.message)) }}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Retry
          </Button>
        </div>
      )
    }
    return (
      <div className="flex justify-center py-20">
        <BrandLoader />
      </div>
    )
  }

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setForm({ ...form, [k]: v })
  const body = () => ({ ...form, ...secrets })
  const anySignal = form.export_traces || form.export_metrics || form.export_logs
  const endpointOk = /^https?:\/\/[^/\s]+/i.test(form.endpoint.trim())
  const problem = form.is_enabled && !endpointOk
    ? 'Enter the collector address, e.g. http://signoz-otel-collector:4317'
    : form.is_enabled && !anySignal ? 'Turn on at least one of traces, metrics or logs' : null

  const save = async () => {
    setBusy('save')
    try {
      const res = await apiFetch(API, { method: 'PUT', body: JSON.stringify(body()) })
      const payload = await res.json()
      if (!res.ok) throw new Error(payload.error || 'Failed to save')
      setData(payload)
      setForm(payload.settings)
      setSecrets(NO_SECRETS)
      if (payload.apply_error) notifyError(`Saved, but not applied: ${payload.apply_error}`)
      else notifySuccess(form.is_enabled ? 'Saved. Telemetry is being sent now.' : 'Saved. Telemetry is off.')
    } catch (e) {
      notifyError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const test = async () => {
    setBusy('test')
    setTestResult(null)
    try {
      const res = await apiFetch(`${API}/test`, { method: 'POST', body: JSON.stringify(body()) })
      const payload = await res.json()
      setTestResult(res.ok ? payload : { success: false, message: payload.error || 'Test failed' })
    } catch (e) {
      setTestResult({ success: false, message: (e as Error).message })
    } finally {
      setBusy(null)
    }
  }

  const reset = async () => {
    setBusy('reset')
    try {
      const res = await apiFetch(API, { method: 'DELETE' })
      const payload = await res.json()
      if (!res.ok) throw new Error(payload.error || 'Failed to reset')
      setData(payload)
      setForm(payload.settings)
      setSecrets(NO_SECRETS)
      setConfirmReset(false)
      notifySuccess(payload.env_configured ? 'Reset. Using the server environment settings.' : 'Reset. Telemetry is off.')
    } catch (e) {
      notifyError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const refresh = async () => {
    setBusy('refresh')
    await load(true).catch((e) => notifyError(e.message))
    setBusy(null)
  }

  const { status } = data
  const sourceText = status.source === 'settings' ? 'these settings' : status.source === 'env' ? 'server environment variables' : 'nothing (off)'

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            SigNoz / OpenTelemetry
          </CardTitle>
          <CardDescription>
            Send API request traces, metrics and server logs to SigNoz or any OpenTelemetry collector.
            Saving applies immediately. If the collector is down or misconfigured, the API keeps working and the data is dropped.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {!data.saved && data.env_configured && (
            <div className="rounded-lg bg-sky-50 p-3 text-sm text-sky-800">
              Currently configured by the server environment (OTEL_* variables). Saving here takes over from them.
            </div>
          )}

          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label htmlFor="obs-enabled" className="text-sm font-medium">Send telemetry</Label>
              <p className="text-xs text-muted-foreground">When off, nothing is recorded or sent.</p>
            </div>
            <Switch id="obs-enabled" checked={form.is_enabled} onCheckedChange={(v) => set('is_enabled', v)} />
          </div>

          <div className="space-y-2">
            <Label>Quick setup</Label>
            <Select
              value=""
              onValueChange={(label) => {
                const p = PRESETS.find((x) => x.label === label)
                if (p) setForm({ ...form, endpoint: p.endpoint, protocol: p.protocol, insecure: false })
              }}
            >
              <SelectTrigger><SelectValue placeholder="Fill in a common SigNoz address…" /></SelectTrigger>
              <SelectContent>
                {PRESETS.map((p) => <SelectItem key={p.label} value={p.label}>{p.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
            <div className="space-y-2">
              <Label htmlFor="obs-endpoint">Collector endpoint</Label>
              <Input id="obs-endpoint" value={form.endpoint} placeholder="http://signoz-otel-collector:4317"
                onChange={(e) => set('endpoint', e.target.value)} />
              <p className="text-xs text-muted-foreground">Port 4317 for gRPC, 4318 for HTTP. https:// is encrypted; http:// is plain text (only for a private network).</p>
            </div>
            <div className="space-y-2">
              <Label>Protocol</Label>
              <Select value={form.protocol} onValueChange={(v) => set('protocol', v as Settings['protocol'])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="grpc">gRPC</SelectItem>
                  <SelectItem value="http">HTTP</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="obs-key">SigNoz ingestion key</Label>
            <Input id="obs-key" type="password" autoComplete="off" value={secrets.ingestion_key}
              placeholder={form.has_ingestion_key && !secrets.clear_ingestion_key ? '•••••••• saved (type to replace)' : 'Only for SigNoz Cloud'}
              onChange={(e) => setSecrets({ ...secrets, ingestion_key: e.target.value, clear_ingestion_key: false })} />
            {form.has_ingestion_key && (
              <button type="button" className="text-xs text-rose-700 hover:underline"
                onClick={() => setSecrets({ ...secrets, ingestion_key: '', clear_ingestion_key: !secrets.clear_ingestion_key })}>
                {secrets.clear_ingestion_key ? 'Keep the saved key' : 'Remove the saved key'}
              </button>
            )}
          </div>

          <details className="rounded-lg border p-3 text-sm">
            <summary className="cursor-pointer font-medium">Advanced</summary>
            <div className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="obs-service">Service name</Label>
                  <Input id="obs-service" value={form.service_name} placeholder="truerp-api"
                    onChange={(e) => set('service_name', e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="obs-env">Environment</Label>
                  <Input id="obs-env" value={form.environment} placeholder="production"
                    onChange={(e) => set('environment', e.target.value)} />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="obs-sample">Requests traced: {Math.round(form.sample_ratio * 100)}%</Label>
                <input id="obs-sample" type="range" min={0} max={100} step={5} className="w-full accent-blue-600"
                  value={Math.round(form.sample_ratio * 100)}
                  onChange={(e) => set('sample_ratio', Number(e.target.value) / 100)} />
                <p className="text-xs text-muted-foreground">Lower this on busy servers to reduce data volume. Metrics and logs are not sampled.</p>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                {([['export_traces', 'Traces'], ['export_metrics', 'Metrics'], ['export_logs', 'Logs']] as const).map(([k, label]) => (
                  <label key={k} className="flex items-center justify-between rounded-md border px-3 py-2">
                    <span>{label}</span>
                    <Switch checked={form[k]} onCheckedChange={(v) => set(k, v)} />
                  </label>
                ))}
              </div>


              <div className="space-y-2">
                <Label htmlFor="obs-headers">Extra headers</Label>
                <Textarea id="obs-headers" rows={2} value={secrets.headers}
                  placeholder={form.has_headers && !secrets.clear_headers ? '•••••••• saved (type to replace)' : 'key=value, one per line or comma-separated'}
                  onChange={(e) => setSecrets({ ...secrets, headers: e.target.value, clear_headers: false })} />
                {form.has_headers && (
                  <button type="button" className="text-xs text-rose-700 hover:underline"
                    onClick={() => setSecrets({ ...secrets, headers: '', clear_headers: !secrets.clear_headers })}>
                    {secrets.clear_headers ? 'Keep the saved headers' : 'Remove the saved headers'}
                  </button>
                )}
              </div>
            </div>
          </details>

          {testResult && (
            <div className={`rounded-lg p-3 text-sm break-words ${testResult.success ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>
              {testResult.message}
            </div>
          )}
          {problem && <p className="text-sm text-amber-700">{problem}</p>}

          <div className="flex flex-wrap gap-2">
            <Button onClick={save} disabled={busy !== null || !!problem}>
              {busy === 'save' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save
            </Button>
            <Button variant="outline" onClick={test} disabled={busy !== null || !endpointOk}>
              {busy === 'test' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FlaskConical className="mr-2 h-4 w-4" />}
              Test connection
            </Button>
            {data.saved && (
              <Button variant="ghost" onClick={() => setConfirmReset(true)} disabled={busy !== null}>
                <RotateCcw className="mr-2 h-4 w-4" />
                Reset
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="h-fit">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-base">
            Live status
            <Button variant="ghost" size="sm" onClick={refresh} disabled={busy !== null} aria-label="Refresh status">
              <RefreshCw className={`h-4 w-4 ${busy === 'refresh' ? 'animate-spin' : ''}`} />
            </Button>
          </CardTitle>
          <CardDescription>
            {status.active
              ? <>Sending to <span className="break-all font-mono text-xs">{status.endpoint}</span> as <span className="font-mono text-xs">{status.service_name}</span>.</>
              : 'Not sending anything.'}
            {' '}Configured by {sourceText}.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          <SignalRow name="Traces" s={status.traces} active={status.active} />
          <SignalRow name="Metrics" s={status.metrics} active={status.active} />
          <SignalRow name="Logs" s={status.logs} active={status.active} />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset observability settings?"
        description={data.env_configured
          ? 'The saved settings are deleted and the server goes back to its environment variables (OTEL_*).'
          : 'The saved settings are deleted and telemetry is turned off.'}
        onConfirm={reset}
      />
    </div>
  )
}
