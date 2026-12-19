'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import PaginationControls from '@/components/ui/pagination-controls'
import { usePagination } from '@/hooks/usePagination'
import { notifyError, notifySuccess } from '@/lib/notify'
import { formatDateTime } from '@/lib/utils'
import {
  MAX_NEXT_RUN_DOWNLOAD,
  displayDate,
  downloadNextRunZip,
  fetchNextRun,
  fetchNextRunPdf,
  saveNextRunOverride,
  saveNextRunPdf,
  statementBalanceText,
  type NextRun,
  type NextRunOverrideFields,
  type NextRunParty,
  type NextRunStatus,
  type PartyStatementSchedule,
} from '@/lib/partyStatement'
import { Download, Edit, Eye, Loader2, RefreshCw } from 'lucide-react'
import { currencyMark } from '@/lib/tax'

const STATUS: Record<NextRunStatus, { label: string; className: string }> = {
  will_send: { label: 'Will send', className: 'bg-green-100 text-green-800' },
  skipped: { label: 'Skipped this run', className: 'bg-amber-100 text-amber-800' },
  no_contact: { label: 'No contact', className: 'bg-red-100 text-red-800' },
  zero_balance: { label: 'Zero balance', className: 'bg-gray-100 text-gray-700' },
  excluded: { label: 'Excluded', className: 'bg-gray-100 text-gray-700' },
}

const EMPTY: NextRunOverrideFields = {
  skip: false,
  recipient: '',
  party_name: '',
  address: '',
  gstin: '',
  from_date: '',
  to_date: '',
}

function overrideFields(p: NextRunParty, channel: string): NextRunOverrideFields {
  const o = p.override
  if (!o) return EMPTY
  return {
    skip: o.skip,
    recipient: o.channel === channel ? o.recipient : '',
    party_name: o.party_name,
    address: o.address,
    gstin: o.gstin,
    from_date: o.from_date,
    to_date: o.to_date,
  }
}

/** Parties of a schedule's next run: preview, download, and override for that run only. */
export default function StatementNextRunDialog({
  schedule,
  onClose,
}: {
  schedule: PartyStatementSchedule
  onClose: () => void
}) {
  const [run, setRun] = useState<NextRun | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<NextRunStatus | 'all' | 'changed'>('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState('') // "<action>:<party id>", or "zip"
  const [editing, setEditing] = useState<NextRunParty | null>(null)
  const [form, setForm] = useState<NextRunOverrideFields>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [preview, setPreview] = useState<{ party: NextRunParty; blob: Blob; url: string } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const next = await fetchNextRun(schedule.id)
      setRun(next)
      setError('')
      // Drop selections that are no longer part of the run.
      const ids = new Set(next.parties.map((p) => p.party_id))
      setSelected((sel) => new Set(Array.from(sel).filter((id) => ids.has(id))))
    } catch (e) {
      setRun(null)
      setError(e instanceof Error ? e.message : 'Failed to load the next run')
    } finally {
      setLoading(false)
    }
  }, [schedule.id])

  useEffect(() => {
    void load()
  }, [load])

  const previewUrl = preview?.url
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (run?.parties ?? []).filter(
      (p) =>
        (status === 'all' || (status === 'changed' ? !!p.override : p.status === status)) &&
        (!q ||
          [p.name, p.override?.party_name, p.phone, p.recipient].some((v) => (v ?? '').toLowerCase().includes(q)))
    )
  }, [run, search, status])
  const { page, setPage, pageSize, totalItems, totalPages, paginatedItems, resetPage } = usePagination(filtered)

  const isTelegram = run?.channel === 'telegram'
  const recipientLabel = isTelegram ? 'Telegram chat ID' : 'WhatsApp number'
  const changed = run?.parties.filter((p) => p.override).length ?? 0
  const pageSelected = paginatedItems.length > 0 && paginatedItems.every((p) => selected.has(p.party_id))

  const select = (ids: string[], on: boolean) =>
    setSelected((sel) => {
      const next = new Set(sel)
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
      return next
    })

  const openPdf = async (p: NextRunParty, action: 'view' | 'download') => {
    if (!run) return
    setBusy(`${action}:${p.party_id}`)
    try {
      const raw = await fetchNextRunPdf(schedule.id, run.run_key, p.party_id)
      if (action === 'download') await saveNextRunPdf(raw, p)
      else {
        const blob = new Blob([raw], { type: 'application/pdf' })
        setPreview({ party: p, blob, url: URL.createObjectURL(blob) })
      }
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to load statement')
    } finally {
      setBusy('')
    }
  }

  const downloadSelected = async () => {
    if (!run) return
    setBusy('zip')
    try {
      await downloadNextRunZip(schedule.id, run, Array.from(selected))
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to download statements')
    } finally {
      setBusy('')
    }
  }

  const save = async (p: NextRunParty, fields: NextRunOverrideFields) => {
    if (!run) return
    setSaving(true)
    try {
      await saveNextRunOverride(schedule.id, run.run_key, p.party_id, fields)
      notifySuccess('Saved for the next run only')
      setEditing(null)
      await load()
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to save changes')
    } finally {
      setSaving(false)
    }
  }

  const halfPeriod = !!form.from_date !== !!form.to_date
  const set = (patch: Partial<NextRunOverrideFields>) => setForm((f) => ({ ...f, ...patch }))

  const actions = (p: NextRunParty) => (
    <div className="flex justify-end gap-1">
      {(
        [
          ['view', 'Preview', Eye],
          ['download', 'Download', Download],
        ] as const
      ).map(([action, label, Icon]) => (
        <Button
          key={action}
          variant="ghost"
          size="icon"
          title={`${label} statement`}
          aria-label={`${label} ${p.name}'s statement`}
          disabled={busy !== ''}
          onClick={() => void openPdf(p, action)}
        >
          {busy === `${action}:${p.party_id}` ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Icon className="h-4 w-4" />
          )}
        </Button>
      ))}
      <Button
        variant="ghost"
        size="icon"
        title={p.status === 'excluded' ? 'Excluded from all statements' : 'Change for this run'}
        aria-label={`Change ${p.name} for this run`}
        disabled={p.status === 'excluded'}
        onClick={() => {
          setForm(overrideFields(p, run?.channel ?? ''))
          setEditing(p)
        }}
      >
        <Edit className="h-4 w-4" />
      </Button>
    </div>
  )

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Next run: {schedule.name}</DialogTitle>
            <DialogDescription>
              {run
                ? `${formatDateTime(run.run_at, schedule.effective_timezone)} · ${isTelegram ? 'Telegram' : 'WhatsApp'} · statement for ${displayDate(run.from_date)} to ${displayDate(run.to_date)}`
                : 'Parties this schedule will message next.'}
            </DialogDescription>
          </DialogHeader>

          {error && (
            <div className="space-y-2 text-sm">
              <p className="text-red-600">{error}</p>
              <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
                Try again
              </Button>
            </div>
          )}
          {!run && loading && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading parties…
            </p>
          )}

          {run && (
            <div className="min-w-0 space-y-3">
              {!run.is_enabled && (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  This schedule is paused, so nothing will be sent until you resume it. The date above is when it would
                  run next.
                </p>
              )}
              {run.channel_error && (
                <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{run.channel_error}</p>
              )}
              <p className="text-xs text-muted-foreground">
                Balances and parties are as of now; new sales and payments before the run are picked up when it sends.
                Changes made here apply to this run only and don&apos;t touch the party.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <Input
                  className="w-full sm:w-56"
                  placeholder="Search name or number"
                  aria-label="Search parties"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    resetPage()
                  }}
                />
                <Select
                  value={status}
                  onValueChange={(v) => {
                    setStatus(v as typeof status)
                    resetPage()
                  }}
                >
                  <SelectTrigger className="w-full sm:w-56" aria-label="Status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All parties ({run.parties.length})</SelectItem>
                    {(Object.keys(STATUS) as NextRunStatus[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {STATUS[k].label} ({run.counts[k] ?? 0})
                      </SelectItem>
                    ))}
                    <SelectItem value="changed">Changed for this run ({changed})</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="ghost" size="sm" onClick={() => void load()} disabled={loading}>
                  <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="sm:ml-auto"
                  disabled={selected.size === 0 || selected.size > MAX_NEXT_RUN_DOWNLOAD || busy !== ''}
                  onClick={() => void downloadSelected()}
                >
                  {busy === 'zip' ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="mr-2 h-4 w-4" />
                  )}
                  Download selected ({selected.size})
                </Button>
              </div>
              {selected.size > MAX_NEXT_RUN_DOWNLOAD && (
                <p className="text-xs text-red-600">Select at most {MAX_NEXT_RUN_DOWNLOAD} parties per download.</p>
              )}

              {filtered.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {run.parties.length === 0 ? 'No parties match this schedule right now.' : 'No parties match.'}
                </p>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="w-8 px-3 py-2">
                          <Checkbox
                            checked={pageSelected}
                            onCheckedChange={(v) => select(paginatedItems.map((p) => p.party_id), v === true)}
                            aria-label="Select all on this page"
                          />
                        </th>
                        <th className="px-2 py-2 font-medium">Party</th>
                        <th className="px-2 py-2 font-medium">Send to</th>
                        <th className="px-2 py-2 text-right font-medium">Previous ({currencyMark()})</th>
                        <th className="px-2 py-2 text-right font-medium">Current ({currencyMark()})</th>
                        <th className="px-2 py-2 font-medium">Status</th>
                        <th className="px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {paginatedItems.map((p) => {
                        const custom = overrideFields(p, run.channel)
                        return (
                          <tr key={p.party_id}>
                            <td className="px-3 py-2">
                              <Checkbox
                                checked={selected.has(p.party_id)}
                                onCheckedChange={(v) => select([p.party_id], v === true)}
                                aria-label={`Select ${p.name}`}
                              />
                            </td>
                            <td className="min-w-[10rem] px-2 py-2">
                              <p className="font-medium">{custom.party_name || p.name}</p>
                              {custom.party_name && <p className="text-xs text-muted-foreground">Party: {p.name}</p>}
                              {custom.from_date && (
                                <p className="text-xs text-muted-foreground">
                                  {displayDate(p.from_date)} to {displayDate(p.to_date)}
                                </p>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2">
                              {p.recipient || '–'}
                              {custom.recipient && (
                                <p className="text-xs text-muted-foreground">Usually {p.contact || 'none'}</p>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-right">
                              {statementBalanceText(p.opening_balance)}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-right">
                              {statementBalanceText(p.closing_balance)}
                            </td>
                            <td className="px-2 py-2">
                              <Badge className={`whitespace-nowrap ${STATUS[p.status].className}`}>
                                {STATUS[p.status].label}
                              </Badge>
                              {p.override && <p className="mt-0.5 text-xs text-muted-foreground">Changed</p>}
                            </td>
                            <td className="px-2 py-1">{actions(p)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <PaginationControls
                className="static"
                page={page}
                totalPages={totalPages}
                totalItems={totalItems}
                pageSize={pageSize}
                onPageChange={setPage}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {editing && run && (
            <>
              <DialogHeader>
                <DialogTitle>{editing.name}: this run only</DialogTitle>
                <DialogDescription>
                  Leave a field empty to use the party&apos;s own details. Later runs go back to normal.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <label className="flex items-center justify-between gap-3 text-sm">
                  <span>
                    Don&apos;t send in this run
                    <span className="block text-xs text-muted-foreground">
                      The party is included again from the following run.
                    </span>
                  </span>
                  <Switch
                    checked={form.skip}
                    onCheckedChange={(skip) => set({ skip })}
                    aria-label="Don't send in this run"
                  />
                </label>
                <div className="space-y-1.5">
                  <Label htmlFor="nr-recipient">{recipientLabel}</Label>
                  <Input
                    id="nr-recipient"
                    value={form.recipient}
                    maxLength={30}
                    placeholder={editing.contact || 'None on the party'}
                    onChange={(e) => set({ recipient: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nr-name">Name on message and statement</Label>
                  <Input
                    id="nr-name"
                    value={form.party_name}
                    maxLength={200}
                    placeholder={editing.name}
                    onChange={(e) => set({ party_name: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nr-address">Address on statement</Label>
                  <Textarea
                    id="nr-address"
                    rows={2}
                    value={form.address}
                    maxLength={500}
                    placeholder={editing.address || 'None on the party'}
                    onChange={(e) => set({ address: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nr-gstin">GSTIN on statement</Label>
                  <Input
                    id="nr-gstin"
                    value={form.gstin}
                    maxLength={20}
                    placeholder={editing.gstin || 'None on the party'}
                    onChange={(e) => set({ gstin: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Statement period</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      aria-label="From"
                      value={form.from_date}
                      onChange={(e) => set({ from_date: e.target.value })}
                    />
                    <Input
                      type="date"
                      aria-label="To"
                      value={form.to_date}
                      onChange={(e) => set({ to_date: e.target.value })}
                    />
                  </div>
                  <p className={`text-xs ${halfPeriod ? 'text-red-600' : 'text-muted-foreground'}`}>
                    {halfPeriod
                      ? 'Fill both dates, or clear both.'
                      : `Empty: ${displayDate(run.from_date)} to ${displayDate(run.to_date)}. Balances are recalculated for the period you pick.`}
                  </p>
                </div>
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                {editing.override && (
                  <Button
                    variant="ghost"
                    className="sm:mr-auto"
                    disabled={saving}
                    onClick={() => void save(editing, EMPTY)}
                  >
                    Remove changes
                  </Button>
                )}
                <Button variant="outline" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button disabled={saving || halfPeriod} onClick={() => void save(editing, form)}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save for this run
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={preview !== null} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="sm:max-w-4xl">
          {preview && (
            <>
              <DialogHeader>
                <DialogTitle>{preview.party.override?.party_name || preview.party.name}</DialogTitle>
                <DialogDescription>
                  {displayDate(preview.party.from_date)} to {displayDate(preview.party.to_date)}, as it stands now
                </DialogDescription>
              </DialogHeader>
              <iframe title="Statement preview" src={preview.url} className="h-[65vh] w-full rounded border bg-white" />
              <DialogFooter>
                <Button variant="outline" onClick={() => void saveNextRunPdf(preview.blob, preview.party)}>
                  <Download className="mr-2 h-4 w-4" /> Download
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
