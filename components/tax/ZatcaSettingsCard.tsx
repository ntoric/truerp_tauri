'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, RotateCcw, Save, ShieldCheck } from 'lucide-react'
import Allow from '@/components/Allow'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { StatusBadge } from '@/components/ui/badge'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { notifyError, notifySuccess } from '@/lib/notify'
import {
  VATEX_CODES,
  ZATCA_ENVIRONMENTS,
  getZatcaSettings,
  onboardZatca,
  resetZatca,
  saveZatcaSettings,
  type ZatcaSettings,
  type ZatcaSettingsResponse,
} from '@/lib/zatca'

/**
 * Saudi Arabia: ZATCA (FATOORA) e-invoicing. Phase 1 (QR on invoices) works
 * as soon as VAT is set to Saudi Arabia; Phase 2 needs the seller's national
 * address and a one-time onboarding of this e-invoicing unit with an OTP.
 */
export default function ZatcaSettingsCard() {
  const [data, setData] = useState<ZatcaSettingsResponse | null>(null)
  const [form, setForm] = useState<Partial<ZatcaSettings>>({})
  const [otp, setOtp] = useState('')
  const [saving, setSaving] = useState(false)
  const [onboarding, setOnboarding] = useState(false)
  const { confirm, confirmDialog } = useConfirmDialog()

  const apply = (res: ZatcaSettingsResponse) => {
    setData(res)
    setForm(res.settings)
  }

  useEffect(() => {
    getZatcaSettings().then(apply).catch((e) => notifyError(e.message))
  }, [])

  if (!data) {
    return (
      <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading e-invoicing…
      </div>
    )
  }
  if (!data.available) return null

  const s = data.settings
  const onboarded = s.status === 'onboarded'
  const set = <K extends keyof ZatcaSettings>(k: K, v: ZatcaSettings[K]) => setForm((f) => ({ ...f, [k]: v }))
  const text = (k: keyof ZatcaSettings, label: string, opts: { placeholder?: string; disabled?: boolean; inputMode?: 'numeric' } = {}) => (
    <div className="space-y-2">
      <Label htmlFor={`zatca-${k}`}>{label}</Label>
      <Input
        id={`zatca-${k}`}
        value={String(form[k] ?? '')}
        onChange={(e) => set(k, e.target.value as never)}
        placeholder={opts.placeholder}
        disabled={opts.disabled}
        inputMode={opts.inputMode}
      />
    </div>
  )

  const save = async () => {
    setSaving(true)
    try {
      apply(await saveZatcaSettings(form))
      notifySuccess('E-invoicing settings saved')
    } catch (e) {
      notifyError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const onboard = async () => {
    setOnboarding(true)
    try {
      await saveZatcaSettings(form)
      apply(await onboardZatca(otp.trim()))
      setOtp('')
      notifySuccess('This unit is onboarded. New invoices are now signed and sent to ZATCA.')
    } catch (e) {
      notifyError((e as Error).message)
      getZatcaSettings().then(apply).catch(() => {})
    } finally {
      setOnboarding(false)
    }
  }

  const reset = async () => {
    const ok = await confirm({
      title: 'Reset ZATCA onboarding?',
      description: 'This unit stops signing invoices until it is onboarded again with a new OTP. Issued documents and the invoice chain are kept.',
      confirmLabel: 'Reset',
      variant: 'destructive',
    })
    if (!ok) return
    try {
      apply(await resetZatca())
      notifySuccess('Onboarding reset')
    } catch (e) {
      notifyError((e as Error).message)
    }
  }

  const env = ZATCA_ENVIRONMENTS.find((e) => e.value === (form.environment || 'developer'))
  const counts = data.counts

  return (
    <Allow any="settings.update" disable>
      {confirmDialog}
      <Card className="mt-6">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" /> ZATCA e-invoicing (FATOORA)
            </CardTitle>
            <CardDescription>
              Every invoice already prints the ZATCA QR code (Phase 1). Onboard this unit to sign each invoice and report
              or clear it with ZATCA (Phase 2).
            </CardDescription>
          </div>
          <StatusBadge tone={onboarded ? 'success' : s.status === 'failed' ? 'danger' : 'neutral'}>
            {onboarded ? `Onboarded · ${env?.label}` : s.status === 'failed' ? 'Onboarding failed' : 'Not onboarded'}
          </StatusBadge>
        </CardHeader>
        <CardContent className="space-y-6">
          {s.status === 'failed' && s.status_detail && (
            <p role="alert" className="rounded-md bg-rose-50 p-3 text-sm text-rose-800">{s.status_detail}</p>
          )}

          <section className="space-y-3">
            <h3 className="text-sm font-medium">Seller (as printed on e-invoices)</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              {text('seller_name', 'Legal name')}
              <div className="grid grid-cols-[7rem_1fr] gap-2">
                <div className="space-y-2">
                  <Label htmlFor="zatca-id_scheme">ID type</Label>
                  <Select value={form.id_scheme || 'CRN'} onValueChange={(v) => set('id_scheme', v)}>
                    <SelectTrigger id="zatca-id_scheme"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {[['CRN', 'Commercial registration'], ['MOM', 'MOMRA license'], ['MLS', 'MLSD license'], ['SAG', 'SAGIA license'], ['700', '700 number'], ['OTH', 'Other']].map(([v, l]) => (
                        <SelectItem key={v} value={v}>{v} — {l}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {text('id_number', 'ID number')}
              </div>
              {text('street', 'Street')}
              {text('building_number', 'Building number', { placeholder: '4 digits', inputMode: 'numeric' })}
              {text('district', 'District')}
              {text('city', 'City')}
              {text('postal_code', 'Postal code', { placeholder: '5 digits', inputMode: 'numeric' })}
              <div className="space-y-2">
                <Label>VAT number</Label>
                <Input value={data.vat_number} disabled />
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-medium">E-invoicing unit</h3>
            <div className="grid gap-4 sm:grid-cols-3">
              {text('common_name', 'Unit name', { placeholder: 'e.g. TruERP-Riyadh-1', disabled: onboarded })}
              {text('branch_name', 'Branch name', { disabled: onboarded })}
              {text('industry', 'Business category', { placeholder: 'e.g. Retail' })}
              <div className="space-y-2 sm:col-span-3">
                <Label htmlFor="zatca-env">Environment</Label>
                <Select value={form.environment || 'developer'} onValueChange={(v) => set('environment', v as ZatcaSettings['environment'])} disabled={onboarded}>
                  <SelectTrigger id="zatca-env" className="sm:w-80"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ZATCA_ENVIRONMENTS.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                {env && <p className="text-xs text-muted-foreground">{env.hint}</p>}
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-medium">Exemption reasons for 0% lines</h3>
            <div className="grid gap-4 sm:grid-cols-3">
              {([['zero_rated_code', 'Zero-rated items'], ['export_code', 'Exports'], ['exempt_code', 'Exempt items']] as const).map(([k, label]) => (
                <div key={k} className="space-y-2">
                  <Label htmlFor={`zatca-${k}`}>{label}</Label>
                  <Select value={String(form[k] || '')} onValueChange={(v) => set(k, v)}>
                    <SelectTrigger id={`zatca-${k}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {VATEX_CODES.map((c) => <SelectItem key={c.code} value={c.code}>{c.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </section>

          <div className="flex justify-end">
            <Button variant="outline" onClick={save} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save e-invoicing details
            </Button>
          </div>

          {!onboarded ? (
            <section className="space-y-3 rounded-lg border p-4">
              <h3 className="text-sm font-medium">Onboard this unit</h3>
              <p className="text-sm text-muted-foreground">
                Get a one-time password from the FATOORA portal ({env?.label}), then onboard. TruERP generates the unit&apos;s
                key, requests its certificate, runs ZATCA&apos;s compliance checks and activates signing.
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-2">
                  <Label htmlFor="zatca-otp">OTP</Label>
                  <Input id="zatca-otp" className="w-40" inputMode="numeric" maxLength={6} value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} placeholder="6 digits" />
                </div>
                <Button onClick={onboard} disabled={onboarding || otp.length !== 6}>
                  {onboarding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                  {onboarding ? 'Onboarding…' : 'Onboard with ZATCA'}
                </Button>
              </div>
            </section>
          ) : (
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
                <div>
                  <p className="text-sm font-medium">Signing and submitting invoices</p>
                  <p className="text-xs text-muted-foreground">
                    {s.icv} documents issued · {counts.reported ?? 0} reported · {counts.cleared ?? 0} cleared
                    {(counts.rejected ?? 0) > 0 && ` · ${counts.rejected} rejected`}
                    {(counts.failed ?? 0) + (counts.pending ?? 0) > 0 && ` · ${(counts.failed ?? 0) + (counts.pending ?? 0)} waiting`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <Switch id="zatca-enabled" checked={!!form.enabled} onCheckedChange={(v) => set('enabled', v)} />
                  <Label htmlFor="zatca-enabled">Active</Label>
                </div>
                <Button variant="ghost" size="sm" onClick={reset}>
                  <RotateCcw className="mr-2 h-4 w-4" /> Reset onboarding
                </Button>
              </div>
            </section>
          )}
        </CardContent>
      </Card>
    </Allow>
  )
}
