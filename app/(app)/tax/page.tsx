'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Calculator, Download, Loader2, Settings2 } from 'lucide-react'
import DashboardLayout from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiFetch } from '@/hooks/useAuth'
import { useTax } from '@/hooks/useTax'
import { formatTaxMoney } from '@/lib/tax'
import ZatcaDocumentsCard from '@/components/tax/ZatcaDocumentsCard'

interface TaxSummary {
  regime: string
  label: string
  currency: string
  from: string
  to: string
  taxable_sales: number
  output_tax: number
  components: Record<string, number>
  sales_returns_tax: number
  taxable_purchases: number
  input_tax: number
  purchase_returns_tax: number
  reverse_charge_tax: number
  composition_rate?: number
  composition_tax?: number
  net_payable: number
  notes?: string[]
}

interface VATBox {
  box: string
  label: string
  amount: number
  vat: number
  adjustment: number
}

interface VATReturn {
  country: string
  form: string
  currency: string
  vat_number: string
  from: string
  to: string
  sales_title?: string
  expenses_title?: string
  summary_title?: string
  sales: VATBox[]
  expenses: VATBox[]
  /** Net-tax boxes of the country's form (UAE 12–14, KSA 13–16, …). */
  summary?: VATBox[]
  due_tax: number
  recoverable_tax: number
  payable: number
  notes: string[]
}

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10)
}

/** Default period: the last full calendar quarter (UAE VAT is filed quarterly). */
function defaultPeriod() {
  const now = new Date()
  const q = Math.floor(now.getMonth() / 3)
  const start = new Date(Date.UTC(now.getFullYear(), (q - 1) * 3, 1))
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 3, 0))
  return { from: isoDate(start), to: isoDate(end) }
}

/** Tax → Summary & returns. Regime-aware: GST summary or the VAT return. */
export default function TaxReportsPage() {
  const { tax } = useTax()
  const [{ from, to }, setPeriod] = useState(defaultPeriod)
  const [summary, setSummary] = useState<TaxSummary | null>(null)
  const [vatReturn, setVatReturn] = useState<VATReturn | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const money = (v: number) => formatTaxMoney(v, tax)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const qs = `from=${from}&to=${to}`
      const res = await apiFetch(`/tax/summary?${qs}`)
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || 'Could not load the tax summary')
      setSummary(body)
      if (body.regime === 'vat') {
        const vr = await apiFetch(`/tax/vat-return?${qs}`)
        const vb = await vr.json()
        if (!vr.ok) throw new Error(vb.error || 'Could not load the VAT return')
        setVatReturn(vb)
      } else {
        setVatReturn(null)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load tax data')
    } finally {
      setLoading(false)
    }
  }, [from, to])

  useEffect(() => {
    load()
  }, [load])

  const exportCSV = () => {
    if (!vatReturn) return
    const d = tax.decimals
    const rows = [
      ['Box', 'Description', 'Amount', 'VAT', 'Adjustment'],
      ...[...vatReturn.sales, ...vatReturn.expenses, ...(vatReturn.summary ?? [])].map((b) => [
        b.box,
        b.label,
        b.amount.toFixed(d),
        b.vat.toFixed(d),
        b.adjustment.toFixed(d),
      ]),
    ]
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${vatReturn.form}-${vatReturn.from}-to-${vatReturn.to}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <DashboardLayout>
      <div className="w-full space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold">
              <Calculator className="h-5 w-5 text-primary" /> {tax.regime === 'vat' ? `${tax.label} return` : 'Tax summary'}
            </h1>
            <p className="text-sm text-muted-foreground">Output tax on sales less input tax on purchases for the period.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="tax-from" className="text-xs">From</Label>
              <Input id="tax-from" type="date" value={from} onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))} className="h-9 w-40" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tax-to" className="text-xs">To</Label>
              <Input id="tax-to" type="date" value={to} onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))} className="h-9 w-40" />
            </div>
            {vatReturn && (
              <Button variant="outline" size="sm" onClick={exportCSV}>
                <Download className="mr-2 h-4 w-4" /> CSV
              </Button>
            )}
            <Link href="/settings/tax">
              <Button variant="outline" size="sm"><Settings2 className="mr-2 h-4 w-4" /> Tax settings</Button>
            </Link>
          </div>
        </div>

        {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {loading && !summary && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        )}

        {summary && summary.regime === 'none' && (
          <Card>
            <CardHeader>
              <CardTitle>Tax is not enabled</CardTitle>
              <CardDescription>Sales are billed tax-free. Choose GST or VAT in Tax settings to start charging tax.</CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/settings/tax"><Button>Open tax settings</Button></Link>
            </CardContent>
          </Card>
        )}

        {summary && summary.regime !== 'none' && (
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label={`Output ${summary.label}`} value={money(summary.output_tax)} hint={`On taxable sales of ${money(summary.taxable_sales)}`} />
            <Stat
              label={`Input ${summary.label}`}
              value={money(summary.input_tax)}
              hint={summary.composition_rate ? 'Not claimable under composition' : `On purchases of ${money(summary.taxable_purchases)}`}
            />
            <Stat
              label={summary.net_payable >= 0 ? 'Net payable' : 'Net refundable'}
              value={money(Math.abs(summary.net_payable))}
              hint={summary.composition_rate ? `Composition tax at ${summary.composition_rate}% of turnover` : undefined}
              emphasis
            />
          </div>
        )}

        {summary && summary.regime === 'gst' && (
          <Card>
            <CardHeader><CardTitle>Breakdown</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                {Object.entries(summary.components).map(([k, v]) => (
                  <div key={k} className="flex justify-between border-b py-1"><dt className="text-muted-foreground">{k}</dt><dd className="tabular-nums">{money(v)}</dd></div>
                ))}
                <div className="flex justify-between border-b py-1"><dt className="text-muted-foreground">Tax on sales returns</dt><dd className="tabular-nums">−{money(summary.sales_returns_tax)}</dd></div>
                <div className="flex justify-between border-b py-1"><dt className="text-muted-foreground">Tax on purchase returns</dt><dd className="tabular-nums">−{money(summary.purchase_returns_tax)}</dd></div>
                <div className="flex justify-between border-b py-1"><dt className="text-muted-foreground">Reverse charge (pay in cash)</dt><dd className="tabular-nums">{money(summary.reverse_charge_tax)}</dd></div>
                {summary.composition_tax != null && summary.composition_rate ? (
                  <div className="flex justify-between border-b py-1"><dt className="text-muted-foreground">Composition tax (CMP-08)</dt><dd className="tabular-nums">{money(summary.composition_tax)}</dd></div>
                ) : null}
              </dl>
              <p className="mt-4 text-xs text-muted-foreground">
                Filing views (GSTR-1, GSTR-3B) are in <Link href="/gst" className="text-primary underline">GST Reports</Link>.
              </p>
            </CardContent>
          </Card>
        )}

        {vatReturn && (
          <Card>
            <CardHeader>
              <CardTitle>{vatReturn.form}</CardTitle>
              <CardDescription>
                {vatReturn.vat_number ? `TRN ${vatReturn.vat_number} · ` : ''}
                {vatReturn.from} to {vatReturn.to} · amounts in {vatReturn.currency}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <BoxTable title={vatReturn.sales_title || 'VAT on sales and all other outputs'} boxes={vatReturn.sales} money={money} />
              <BoxTable title={vatReturn.expenses_title || 'VAT on expenses and all other inputs'} boxes={vatReturn.expenses} money={money} />
              <table className="w-full text-sm">
                <caption className="mb-2 text-left font-medium">{vatReturn.summary_title || 'Net VAT due'}</caption>
                <tbody>
                  {(vatReturn.summary ?? []).map((b, i, all) => {
                    const last = i === all.length - 1
                    return (
                      <tr key={b.box + b.label} className={last ? 'font-semibold' : 'border-b'}>
                        <td className="w-12 py-2 font-mono text-xs text-muted-foreground">{b.box}</td>
                        <td>{b.label}</td>
                        <td className="text-right tabular-nums">{money(b.vat)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                {vatReturn.notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            </CardContent>
          </Card>
        )}

        {tax.regime === 'vat' && tax.country === 'SA' && <ZatcaDocumentsCard />}

        {summary?.notes && summary.regime === 'gst' && (
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {summary.notes.map((n) => <li key={n}>{n}</li>)}
          </ul>
        )}
      </div>
    </DashboardLayout>
  )
}

function Stat({ label, value, hint, emphasis }: { label: string; value: string; hint?: string; emphasis?: boolean }) {
  return (
    <Card className={emphasis ? 'border-primary/40' : undefined}>
      <CardContent className="pt-6">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className={`mt-1 tabular-nums ${emphasis ? 'text-2xl font-semibold' : 'text-xl font-medium'}`}>{value}</div>
        {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  )
}

function BoxTable({ title, boxes, money }: { title: string; boxes: VATBox[]; money: (v: number) => string }) {
  return (
    <table className="w-full text-sm">
      <caption className="mb-2 text-left font-medium">{title}</caption>
      <thead>
        <tr className="border-b text-xs text-muted-foreground">
          <th scope="col" className="w-12 py-2 text-left font-medium">Box</th>
          <th scope="col" className="text-left font-medium">Description</th>
          <th scope="col" className="text-right font-medium">Amount</th>
          <th scope="col" className="text-right font-medium">VAT</th>
          <th scope="col" className="text-right font-medium">Adjustment</th>
        </tr>
      </thead>
      <tbody>
        {boxes.map((b) => {
          const total = /total/i.test(b.label)
          return (
            <tr key={b.box + b.label} className={`border-b ${total ? 'font-semibold' : ''}`}>
              <td className="py-2 font-mono text-xs text-muted-foreground">{b.box}</td>
              <td>{b.label}</td>
              <td className="text-right tabular-nums">{money(b.amount)}</td>
              <td className="text-right tabular-nums">{money(b.vat)}</td>
              <td className="text-right tabular-nums">{b.adjustment ? money(b.adjustment) : '—'}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
