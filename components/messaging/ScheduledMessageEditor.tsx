'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { AlertTriangle, Loader2, Minus, Plus, Users } from 'lucide-react'
import PlaceholderTextarea from '@/components/marketing/PlaceholderTextarea'
import { CHANNEL_ICONS } from '@/components/marketing/ChannelStatusPanel'
import WhatsAppReminderTemplate from '@/components/messaging/WhatsAppReminderTemplate'
import { notifyError, notifySuccess } from '@/lib/notify'
import { MARKETING_CHANNELS, type MarketingChannel } from '@/lib/marketing'
import {
  FREQUENCIES,
  PARTY_AUDIENCES,
  WEEKDAYS,
  emptyForm,
  formFromMessage,
  scheduledMessagesApi,
  type PersonOption,
  type ScheduledMessage,
  type ScheduledMessageForm,
  type ScheduledMessageOptions,
  type ScheduledMessagePreview,
} from '@/lib/scheduledMessages'
import { currencyPrefix } from '@/lib/tax'

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

/** Searchable checkbox list of people (staff / users). */
function PeoplePicker({
  people,
  selected,
  onChange,
  empty,
}: {
  people: PersonOption[]
  selected: string[]
  onChange: (ids: string[]) => void
  empty: string
}) {
  if (people.length === 0) return <p className="rounded-md border border-dashed px-3 py-3 text-xs text-muted-foreground">{empty}</p>
  return (
    <div className="max-h-44 overflow-y-auto rounded-md border">
      {people.map((p) => (
        <label key={p.id} className="flex cursor-pointer items-center gap-3 border-b px-3 py-1.5 text-sm last:border-b-0 hover:bg-muted/40">
          <Checkbox
            checked={selected.includes(p.id)}
            onCheckedChange={(v) => onChange(v === true ? [...selected, p.id] : selected.filter((x) => x !== p.id))}
          />
          <span className="min-w-0 flex-1 truncate">
            {p.name}
            {p.role && <span className="ml-1.5 text-[11px] text-muted-foreground">({p.role})</span>}
          </span>
          <span className="hidden truncate text-xs text-muted-foreground sm:inline">{p.phone || p.email || 'no contact'}</span>
        </label>
      ))}
    </div>
  )
}

export default function ScheduledMessageEditor({
  open,
  onOpenChange,
  editing,
  options,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editing: ScheduledMessage | null
  options: ScheduledMessageOptions
  onSaved: () => void
}) {
  const [form, setForm] = useState<ScheduledMessageForm>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [partySearch, setPartySearch] = useState('')
  const [preview, setPreview] = useState<ScheduledMessagePreview | null>(null)
  const [previewError, setPreviewError] = useState('')

  useEffect(() => {
    if (!open) return
    setForm(editing ? formFromMessage(editing) : emptyForm())
    setPartySearch('')
    setPreview(null)
  }, [open, editing])

  const set = <K extends keyof ScheduledMessageForm>(key: K, value: ScheduledMessageForm[K]) => setForm((f) => ({ ...f, [key]: value }))

  const channelStatus = useMemo(() => Object.fromEntries(options.channels.map((c) => [c.key, c])), [options.channels])
  const has = (ch: MarketingChannel) => form.channels.includes(ch)
  const toggleChannel = (ch: MarketingChannel, on: boolean) =>
    set('channels', on ? [...form.channels.filter((c) => c !== ch), ch] : form.channels.filter((c) => c !== ch))

  // Live recipient / schedule preview (debounced).
  const previewKey = JSON.stringify([
    form.party_audience,
    form.party_category,
    form.party_ids,
    form.all_staff,
    form.staff_ids,
    form.user_ids,
    form.extra_contacts,
    form.frequency,
    form.run_at,
    form.send_time,
    form.weekdays,
    form.month_day,
    form.start_date,
    form.end_date,
  ])
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => {
      scheduledMessagesApi
        .preview(form)
        .then((p) => {
          setPreview(p)
          setPreviewError('')
        })
        .catch((e) => {
          setPreview(null)
          setPreviewError(e instanceof Error ? e.message : 'Preview failed')
        })
    }, 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, previewKey])

  const filteredParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase()
    const list = q
      ? options.parties.filter((p) => [p.name, p.phone, p.email].some((s) => (s || '').toLowerCase().includes(q)))
      : options.parties
    return list.slice(0, 300)
  }, [options.parties, partySearch])

  const save = async () => {
    setSaving(true)
    try {
      if (editing) await scheduledMessagesApi.update(editing.id, form)
      else await scheduledMessagesApi.create(form)
      notifySuccess(editing ? 'Scheduled message updated' : 'Scheduled message created')
      onSaved()
      onOpenChange(false)
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const setVar = (i: number, v: string) => set('wa_variables', form.wa_variables.map((x, j) => (j === i ? v : x)))
  const placeholders = options.placeholders
  const notReady = form.channels.filter((c) => channelStatus[c] && !channelStatus[c].ready)
  const tzLabel = options.timezone_set ? options.timezone : `${options.timezone} (server default)`

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit scheduled message' : 'New scheduled message'}</DialogTitle>
          <DialogDescription>
            Send a reminder or notice once or on a repeating schedule, through the store&apos;s connected channels.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="sm-name">Name</Label>
            <Input
              id="sm-name"
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. Monthly payment reminder"
            />
          </div>

          {/* Channels */}
          <Section title="Channels" hint="Each recipient gets the message on every selected channel they can be reached on.">
            <div className="grid gap-2 sm:grid-cols-2">
              {MARKETING_CHANNELS.map((ch) => {
                const meta = CHANNEL_ICONS[ch.value]
                const Icon = meta.icon
                const st = channelStatus[ch.value]
                return (
                  <label
                    key={ch.value}
                    className={`flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2 ${has(ch.value) ? 'border-primary bg-primary/5' : ''}`}
                  >
                    <Checkbox checked={has(ch.value)} onCheckedChange={(v) => toggleChannel(ch.value, v === true)} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm font-medium">
                        <Icon className={`h-4 w-4 ${meta.color}`} /> {ch.label}
                      </span>
                      <span className={`block text-[11px] ${st?.ready ? 'text-muted-foreground' : 'text-amber-700'}`}>
                        {st?.ready ? `Connected${st.provider ? ` · ${st.provider}` : ''}` : st?.reason || 'Not connected'}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
            {notReady.length > 0 && (
              <p className="flex items-start gap-1.5 text-xs text-amber-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {notReady.map((c) => channelStatus[c].label).join(', ')} not connected yet: you can save, but those sends will fail
                  until it is set up ({' '}
                  {notReady.map((c, i) => (
                    <span key={c}>
                      {i > 0 && ', '}
                      <Link href={channelStatus[c].setup_url} className="underline">
                        {channelStatus[c].label}
                      </Link>
                    </span>
                  ))}
                  ).
                </span>
              </p>
            )}
          </Section>

          {/* Recipients */}
          <Section title="Recipients" hint="Combine parties, staff, app users and extra contacts. Each address gets one message per run.">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Customers / vendors</Label>
                <Select value={form.party_audience} onValueChange={(v) => set('party_audience', v as ScheduledMessageForm['party_audience'])}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PARTY_AUDIENCES.map((a) => (
                      <SelectItem key={a.value} value={a.value}>
                        {a.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {form.party_audience === 'category' && (
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <Select value={form.party_category} onValueChange={(v) => set('party_category', v)}>
                    <SelectTrigger>
                      <SelectValue placeholder={options.categories.length ? 'Pick a category' : 'No categories on parties yet'} />
                    </SelectTrigger>
                    <SelectContent>
                      {options.categories.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {form.party_audience === 'specific' && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Input value={partySearch} onChange={(e) => setPartySearch(e.target.value)} placeholder="Search parties" className="h-9 max-w-xs" />
                  <span className="text-xs text-muted-foreground">{form.party_ids.length} selected</span>
                </div>
                <div className="max-h-56 overflow-y-auto rounded-md border">
                  {filteredParties.map((p) => (
                    <label key={p.id} className="flex cursor-pointer items-center gap-3 border-b px-3 py-1.5 text-sm last:border-b-0 hover:bg-muted/40">
                      <Checkbox
                        checked={form.party_ids.includes(p.id)}
                        onCheckedChange={(v) =>
                          set('party_ids', v === true ? [...form.party_ids, p.id] : form.party_ids.filter((x) => x !== p.id))
                        }
                      />
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      <span className="hidden truncate text-xs text-muted-foreground sm:inline">{p.phone || p.email || 'no contact'}</span>
                      <span className="text-[11px] capitalize text-muted-foreground">{p.party_type}</span>
                    </label>
                  ))}
                  {filteredParties.length === 0 && <p className="px-3 py-3 text-sm text-muted-foreground">No parties found.</p>}
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Staff</Label>
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox checked={form.all_staff} onCheckedChange={(v) => set('all_staff', v === true)} /> All active staff
                  </label>
                </div>
                {!form.all_staff && (
                  <PeoplePicker
                    people={options.staff}
                    selected={form.staff_ids}
                    onChange={(ids) => set('staff_ids', ids)}
                    empty="No staff members yet."
                  />
                )}
              </div>
              <div className="space-y-2">
                <Label>App users</Label>
                <PeoplePicker
                  people={options.users}
                  selected={form.user_ids}
                  onChange={(ids) => set('user_ids', ids)}
                  empty="No app users for this store."
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sm-extra">Extra contacts</Label>
              <Textarea
                id="sm-extra"
                rows={3}
                value={form.extra_contacts}
                onChange={(e) => set('extra_contacts', e.target.value)}
                placeholder={'One per line, optionally "Name, contact":\nRavi Kumar, 98765 43210\naccounts@example.com\ntg:123456789'}
              />
              <p className="text-xs text-muted-foreground">
                Mobile numbers (WhatsApp / SMS), email addresses, or <span className="font-mono">tg:&lt;chat id&gt;</span> for Telegram.
                Staff and users are reached by their phone and email. Telegram reaches only parties linked to the store bot and
                tg: contacts.
              </p>
            </div>

            <div className="rounded-md bg-muted/40 px-3 py-2 text-xs">
              {previewError ? (
                <span className="text-amber-700">{previewError}</span>
              ) : preview ? (
                <div className="space-y-1">
                  <p className="flex items-center gap-1.5 font-medium">
                    <Users className="h-3.5 w-3.5" /> {preview.total} recipient{preview.total === 1 ? '' : 's'}
                    {preview.total > 0 && (
                      <span className="font-normal text-muted-foreground">
                        (
                        {Object.entries(preview.by_kind)
                          .map(([k, n]) => `${n} ${k === 'staff' ? 'staff' : (n === 1 ? { party: 'party', user: 'user' }[k] ?? 'contact' : { party: 'parties', user: 'users' }[k] ?? 'contacts')}`)
                          .join(', ')}
                        )
                      </span>
                    )}
                  </p>
                  {form.channels.length > 0 && (
                    <p className="text-muted-foreground">
                      Reachable:{' '}
                      {form.channels.map((c, i) => (
                        <span key={c}>
                          {i > 0 && ' · '}
                          {channelStatus[c]?.label ?? c} {preview.reachable[c] ?? 0}
                        </span>
                      ))}
                    </p>
                  )}
                  {preview.sample.length > 0 && (
                    <p className="truncate text-muted-foreground">
                      e.g. {preview.sample.join(', ')}
                      {preview.total > preview.sample.length ? '…' : ''}
                    </p>
                  )}
                </div>
              ) : (
                <span className="text-muted-foreground">Counting recipients…</span>
              )}
            </div>
          </Section>

          {/* Schedule */}
          <Section title="Schedule" hint={`Repeating times use the store timezone: ${tzLabel}.`}>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Repeat</Label>
                <Select value={form.frequency} onValueChange={(v) => set('frequency', v as ScheduledMessageForm['frequency'])}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FREQUENCIES.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {form.frequency === 'once' ? (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="sm-runat">Send on</Label>
                  <Input id="sm-runat" type="datetime-local" value={form.run_at} onChange={(e) => set('run_at', e.target.value)} />
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="sm-time">Time (24h)</Label>
                    <Input id="sm-time" type="time" value={form.send_time} onChange={(e) => set('send_time', e.target.value)} />
                  </div>
                  {form.frequency === 'monthly' && (
                    <div className="space-y-1.5">
                      <Label htmlFor="sm-mday">Day of month</Label>
                      <Input
                        id="sm-mday"
                        type="number"
                        min={1}
                        max={31}
                        value={form.month_day}
                        onChange={(e) => set('month_day', Math.max(1, Math.min(31, Number(e.target.value) || 1)))}
                      />
                      <p className="text-[11px] text-muted-foreground">29–31 fall back to the month&apos;s last day.</p>
                    </div>
                  )}
                </>
              )}
            </div>
            {form.frequency === 'weekly' && (
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((d, i) => {
                  const on = form.weekdays.includes(i)
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => set('weekdays', on ? form.weekdays.filter((x) => x !== i) : [...form.weekdays, i].sort())}
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
                    >
                      {d}
                    </button>
                  )
                })}
              </div>
            )}
            {form.frequency !== 'once' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sm-start">Starts (optional)</Label>
                  <Input id="sm-start" type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sm-end">Ends (optional)</Label>
                  <Input id="sm-end" type="date" value={form.end_date} onChange={(e) => set('end_date', e.target.value)} />
                </div>
              </div>
            )}
            {preview?.upcoming && preview.upcoming.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Next: {preview.upcoming.map((u) => new Date(u).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })).join(' · ')}
              </p>
            )}
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={form.active} onCheckedChange={(v) => set('active', v)} /> Active (turn off to save it paused)
            </label>
          </Section>

          {/* Content */}
          <Section title="Message">
            <div className="space-y-1.5">
              <Label htmlFor="sm-message">Message</Label>
              <PlaceholderTextarea
                id="sm-message"
                value={form.message}
                onChange={(v) => set('message', v)}
                placeholders={placeholders.filter((p) => p.key !== 'message')}
                rows={4}
                placeholder={`e.g. Hi {{first_name}}, a gentle reminder that ${currencyPrefix()}{{balance}} is due to {{store_name}}. Please pay at your earliest convenience.`}
              />
              <p className="text-xs text-muted-foreground">
                Sent as-is on Telegram and SMS, as the email body when no HTML body is set, and through{' '}
                <span className="font-mono">{'{{message}}'}</span> in the WhatsApp template. <span className="font-mono">{'{{balance}}'}</span> is
                empty for staff, users and extra contacts.
              </p>
            </div>

            {has('whatsapp') && (
              <div className="space-y-3 rounded-md border border-green-200 bg-green-50/40 p-3">
                <p className="text-sm font-medium text-green-800">WhatsApp template</p>
                <WhatsAppReminderTemplate
                  onUse={(name, lang, vars) => setForm((f) => ({ ...f, wa_template_name: name, wa_language: lang, wa_variables: vars }))}
                />
                <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                  <div className="space-y-1.5">
                    <Label htmlFor="sm-wa-name">Approved template name (or Twilio Content SID)</Label>
                    <Input
                      id="sm-wa-name"
                      value={form.wa_template_name}
                      onChange={(e) => set('wa_template_name', e.target.value)}
                      placeholder="custom_reminder"
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sm-wa-lang">Language</Label>
                    <Input id="sm-wa-lang" value={form.wa_language} onChange={(e) => set('wa_language', e.target.value)} className="font-mono" />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Body variables</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1"
                      disabled={form.wa_variables.length >= 20}
                      onClick={() => set('wa_variables', [...form.wa_variables, ''])}
                    >
                      <Plus className="h-3.5 w-3.5" /> Variable
                    </Button>
                  </div>
                  {form.wa_variables.length === 0 && (
                    <p className="text-xs text-muted-foreground">The template has no variables, or add one row per {'{{n}}'} in its body.</p>
                  )}
                  {form.wa_variables.map((v, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <span className="mt-2 w-10 shrink-0 font-mono text-xs text-emerald-700">{`{{${i + 1}}}`}</span>
                      <div className="min-w-0 flex-1">
                        <PlaceholderTextarea singleLine value={v} onChange={(x) => setVar(i, x)} placeholders={placeholders} />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 shrink-0"
                        aria-label={`Remove variable ${i + 1}`}
                        onClick={() => set('wa_variables', form.wa_variables.filter((_, j) => j !== i))}
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {has('email') && (
              <div className="space-y-3 rounded-md border border-violet-200 bg-violet-50/40 p-3">
                <p className="text-sm font-medium text-violet-800">Email</p>
                <div className="space-y-1.5">
                  <Label>Subject</Label>
                  <PlaceholderTextarea
                    singleLine
                    value={form.email_subject}
                    onChange={(v) => set('email_subject', v)}
                    placeholders={placeholders}
                    placeholder="Reminder from {{store_name}}"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>HTML body (optional)</Label>
                  <PlaceholderTextarea
                    value={form.email_body}
                    onChange={(v) => set('email_body', v)}
                    placeholders={placeholders}
                    rows={3}
                    placeholder="Leave empty to send the message above"
                  />
                </div>
              </div>
            )}

            {has('sms') && (
              <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50/40 p-3">
                <Label className="text-amber-800">SMS text (optional, keep it short)</Label>
                <PlaceholderTextarea
                  value={form.sms_message}
                  onChange={(v) => set('sms_message', v)}
                  placeholders={placeholders}
                  rows={2}
                  placeholder="Leave empty to send the message above"
                />
              </div>
            )}
          </Section>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {editing ? 'Save changes' : 'Create schedule'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
