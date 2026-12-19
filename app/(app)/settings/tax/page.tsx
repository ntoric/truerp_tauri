'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Loader2, Percent, Save } from 'lucide-react'
import DashboardLayout from '@/components/layout/DashboardLayout'
import ZatcaSettingsCard from '@/components/tax/ZatcaSettingsCard'
import Allow from '@/components/Allow'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { apiFetch } from '@/hooks/useAuth'
import { useTax } from '@/hooks/useTax'
import { notifyError, notifySuccess } from '@/lib/notify'
import {
  COMPOSITION_CATEGORIES,
  DEFAULT_TAX_SETTINGS,
  type TaxRegime,
  type TaxSettings,
  type TaxSettingsResponse,
} from '@/lib/tax'

const REGIMES: { value: TaxRegime; title: string; body: string }[] = [
  {
    value: 'none',
    title: 'No tax',
    body: 'Bills are tax-free. This is how TruERP has always billed and stays the default.',
  },
  {
    value: 'gst',
    title: 'GST (India)',
    body: 'CGST + SGST within your state, IGST across states. Composition dealers issue bills of supply.',
  },
  {
    value: 'vat',
    title: 'VAT (GCC)',
    body: 'UAE, Saudi Arabia, Oman or Bahrain. One standard rate, plus zero-rated and exempt items.',
  },
]

/**
 * Settings → Tax. Chooses the business's tax regime. Documents keep the
 * regime they were issued under, so switching only affects new documents.
 */
export default function TaxSettingsPage() {
  const { data, apply, loading } = useTax()
  const [form, setForm] = useState<TaxSettings>({ ...DEFAULT_TAX_SETTINGS })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (data?.settings) setForm({ ...DEFAULT_TAX_SETTINGS, ...data.settings })
  }, [data])

  const profiles = data?.profiles ?? []
  const profile = useMemo(
    () => profiles.find((p) => p.country === (form.country || 'AE')),
    [profiles, form.country]
  )
  const compositionRates = data?.composition_rates ?? {}
  const regimeChanged = !!data && data.settings.regime !== form.regime

  const set = <K extends keyof TaxSettings>(key: K, value: TaxSettings[K]) => setForm((f) => ({ ...f, [key]: value }))

  const save = async () => {
    setSaving(true)
    try {
      const res = await apiFetch('/tax/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regime: form.regime,
          gst_scheme: form.gst_scheme,
          composition_category: form.composition_category,
          country: form.country || 'AE',
          vat_number: form.vat_number,
          region: form.region,
          vat_rate: Number(form.vat_rate) || 0,
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        notifyError(body.error || 'Could not save tax settings')
        return
      }
      apply(body as TaxSettingsResponse)
      notifySuccess('Tax settings saved. New documents use them from now on.')
    } catch {
      notifyError('Could not reach the server')
    } finally {
      setSaving(false)
    }
  }

  return (
    <DashboardLayout>
      <div className="w-full max-w-4xl space-y-6">
        <div className="flex items-center gap-3">
          <Link href="/settings">
            <Button variant="outline" size="sm">
              <ArrowLeft className="mr-2 h-4 w-4" /> Back
            </Button>
          </Link>
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold">
              <Percent className="h-5 w-5 text-primary" /> Tax
            </h1>
            <p className="text-sm text-muted-foreground">How sales and purchases are taxed for this business.</p>
          </div>
        </div>

        {loading && !data ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading tax settings…
          </div>
        ) : (
          <Allow any="settings.update" disable>
            <Card>
              <CardHeader>
                <CardTitle>Tax regime</CardTitle>
                <CardDescription>Switching applies to new documents only. Existing invoices keep the tax they were issued with.</CardDescription>
              </CardHeader>
              <CardContent>
                <div role="radiogroup" className="grid gap-3 sm:grid-cols-3">
                  {REGIMES.map((r) => {
                    const selected = form.regime === r.value
                    return (
                      <button
                        key={r.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => set('regime', r.value)}
                        className={`rounded-lg border p-4 text-left transition-colors ${
                          selected ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/50'
                        }`}
                      >
                        <div className="font-medium">{r.title}</div>
                        <p className="mt-1 text-xs text-muted-foreground">{r.body}</p>
                      </button>
                    )
                  })}
                </div>
                {regimeChanged && (
                  <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
                    You are changing the tax regime. Check product tax categories and party registration numbers before billing.
                  </p>
                )}
              </CardContent>
            </Card>

            {form.regime === 'gst' && (
              <Card className="mt-6">
                <CardHeader>
                  <CardTitle>GST registration</CardTitle>
                  <CardDescription>
                    GSTIN {data?.business_gstin ? <strong>{data.business_gstin}</strong> : <em>not set</em>} and state come from{' '}
                    <Link href="/settings?tab=business" className="text-primary underline">Business settings</Link>.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="gst-scheme">Scheme</Label>
                    <Select value={form.gst_scheme} onValueChange={(v) => set('gst_scheme', v as TaxSettings['gst_scheme'])}>
                      <SelectTrigger id="gst-scheme"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="regular">Regular — charge GST on tax invoices</SelectItem>
                        <SelectItem value="composition">Composition — bill of supply, tax on turnover</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {form.gst_scheme === 'composition' && (
                    <div className="space-y-2">
                      <Label htmlFor="comp-cat">Composition category</Label>
                      <Select value={form.composition_category || 'trader'} onValueChange={(v) => set('composition_category', v)}>
                        <SelectTrigger id="comp-cat"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {COMPOSITION_CATEGORIES.map((c) => (
                            <SelectItem key={c.value} value={c.value}>
                              {c.label} — {compositionRates[c.value] ?? ''}% of turnover
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">Composition dealers cannot sell outside their state or claim input tax credit.</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {form.regime === 'vat' && (
              <Card className="mt-6">
                <CardHeader>
                  <CardTitle>VAT registration</CardTitle>
                  <CardDescription>Printed on every tax invoice. Amounts are shown in {profile?.currency ?? 'the local currency'}.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="vat-country">Country</Label>
                    <Select
                      value={form.country || 'AE'}
                      onValueChange={(v) => setForm((f) => ({ ...f, country: v, region: '' }))}
                    >
                      <SelectTrigger id="vat-country"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {profiles.map((p) => (
                          <SelectItem key={p.country} value={p.country}>
                            {p.name} — {p.standard_rate}% ({p.currency})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="vat-number">{profile?.number_label ?? 'TRN'}</Label>
                    <Input
                      id="vat-number"
                      value={form.vat_number}
                      onChange={(e) => set('vat_number', e.target.value)}
                      placeholder={profile?.number_hint}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    {profile?.number_hint && <p className="text-xs text-muted-foreground">{profile.number_hint}</p>}
                  </div>
                  {profile?.regions && profile.regions.length > 0 && (
                    <div className="space-y-2">
                      <Label htmlFor="vat-region">{profile.region_label ?? 'Region'} of establishment</Label>
                      <Select value={form.region || undefined} onValueChange={(v) => set('region', v)}>
                        <SelectTrigger id="vat-region"><SelectValue placeholder="Select…" /></SelectTrigger>
                        <SelectContent>
                          {profile.regions.map((r) => (
                            <SelectItem key={r.code} value={r.code}>{r.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">Default place of supply; sales are reported by {profile.region_label?.toLowerCase()} on the {profile.return_form}.</p>
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="vat-rate">Standard rate (%)</Label>
                    <Input
                      id="vat-rate"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={form.vat_rate || ''}
                      placeholder={String(profile?.standard_rate ?? 5)}
                      onChange={(e) => set('vat_rate', Number(e.target.value))}
                    />
                    <p className="text-xs text-muted-foreground">Leave empty to use the country rate ({profile?.standard_rate ?? 5}%).</p>
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="mt-6 flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                {data?.settings.updated_by ? `Last changed by ${data.settings.updated_by}` : ''}
              </p>
              <Button onClick={save} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save tax settings
              </Button>
            </div>
            {data?.settings.regime === 'vat' && data.settings.country === 'SA' && <ZatcaSettingsCard />}
          </Allow>
        )}
      </div>
    </DashboardLayout>
  )
}
