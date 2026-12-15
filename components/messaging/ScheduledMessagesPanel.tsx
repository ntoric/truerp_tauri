'use client'

import { useCallback, useEffect, useState } from 'react'
import Allow from '@/components/Allow'
import BrandLoader from '@/components/BrandLoader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StatusBadge } from '@/components/ui/badge'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { BellRing, CalendarClock, History, Loader2, Pause, Pencil, Play, Plus, Send, Trash2 } from 'lucide-react'
import { CHANNEL_ICONS } from '@/components/marketing/ChannelStatusPanel'
import ScheduledMessageEditor from '@/components/messaging/ScheduledMessageEditor'
import WhatsAppReminderTemplate from '@/components/messaging/WhatsAppReminderTemplate'
import { notifyError, notifySuccess } from '@/lib/notify'
import { channelLabel, type MarketingChannel } from '@/lib/marketing'
import {
  PARTY_AUDIENCES,
  describeSchedule,
  scheduledMessagesApi,
  type ScheduledMessage,
  type ScheduledMessageDelivery,
  type ScheduledMessageOptions,
} from '@/lib/scheduledMessages'

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—')

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const countIDs = (s: string) => {
  try {
    const v = JSON.parse(s || '[]')
    return Array.isArray(v) ? v.length : 0
  } catch {
    return 0
  }
}

function recipientSummary(m: ScheduledMessage): string {
  const parts: string[] = []
  if (m.party_audience && m.party_audience !== 'none') {
    if (m.party_audience === 'specific') parts.push(plural(countIDs(m.party_ids), 'party', 'parties'))
    else if (m.party_audience === 'category') parts.push(`Category: ${m.party_category}`)
    else parts.push(PARTY_AUDIENCES.find((a) => a.value === m.party_audience)?.label ?? m.party_audience)
  }
  if (m.all_staff) parts.push('All staff')
  else if (countIDs(m.staff_ids)) parts.push(`${countIDs(m.staff_ids)} staff`)
  if (countIDs(m.user_ids)) parts.push(plural(countIDs(m.user_ids), 'user', 'users'))
  const extra = (m.extra_contacts || '').split('\n').filter((l) => l.trim()).length
  if (extra) parts.push(plural(extra, 'contact', 'contacts'))
  return parts.join(' · ') || '—'
}

function ChannelIcons({ channels }: { channels: string }) {
  return (
    <span className="flex items-center gap-1">
      {channels
        .split(',')
        .filter(Boolean)
        .map((c) => {
          const meta = CHANNEL_ICONS[c as MarketingChannel]
          if (!meta) return null
          const Icon = meta.icon
          return (
            <span key={c} title={c} className={`inline-flex h-6 w-6 items-center justify-center rounded-md ${meta.bg}`}>
              <Icon className={`h-3.5 w-3.5 ${meta.color}`} />
            </span>
          )
        })}
    </span>
  )
}

/** Settings → Customer Messaging → Scheduled messages. */
export default function ScheduledMessagesPanel() {
  const [messages, setMessages] = useState<ScheduledMessage[] | null>(null)
  const [options, setOptions] = useState<ScheduledMessageOptions | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<ScheduledMessage | null>(null)
  const [deleting, setDeleting] = useState<ScheduledMessage | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [logFor, setLogFor] = useState<ScheduledMessage | null>(null)

  const load = useCallback(async () => {
    try {
      const { messages } = await scheduledMessagesApi.list()
      setMessages(messages ?? [])
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Failed to load scheduled messages')
      setMessages([])
    }
  }, [])

  useEffect(() => {
    void load()
    scheduledMessagesApi
      .options()
      .then(setOptions)
      .catch((e) => notifyError(e instanceof Error ? e.message : 'Failed to load recipients'))
  }, [load])

  // Refresh while a send is in progress.
  const anyRunning = messages?.some((m) => m.running)
  useEffect(() => {
    if (!anyRunning) return
    const t = setInterval(() => void load(), 4000)
    return () => clearInterval(t)
  }, [anyRunning, load])

  const act = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id)
    try {
      await fn()
      notifySuccess(ok)
      await load()
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Action failed')
    } finally {
      setBusy(null)
    }
  }

  const openEditor = (m: ScheduledMessage | null) => {
    setEditing(m)
    setEditorOpen(true)
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <BellRing className="h-5 w-5 text-primary" />
            <div>
              <CardTitle className="text-base">Scheduled messages</CardTitle>
              <p className="text-sm text-muted-foreground">
                Custom reminders and notices for customers, vendors, staff, app users or any contact, sent once or on a repeating
                schedule over WhatsApp, Telegram, email and SMS.
              </p>
            </div>
          </div>
          <Allow any="settings.update">
            <Button onClick={() => openEditor(null)} disabled={!options} className="shrink-0 gap-1.5">
              <Plus className="h-4 w-4" /> New scheduled message
            </Button>
          </Allow>
        </CardHeader>
        <CardContent>
          {messages === null ? (
            <div className="flex h-24 items-center justify-center">
              <BrandLoader size={40} />
            </div>
          ) : messages.length === 0 ? (
            <div className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              <CalendarClock className="mx-auto mb-2 h-6 w-6" />
              No scheduled messages yet. Create one for payment reminders, delivery or meeting reminders, festival greetings or
              staff notices.
            </div>
          ) : (
            <div className="divide-y rounded-md border">
              {messages.map((m) => (
                <div key={m.id} className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{m.name}</span>
                      <StatusBadge status={m.running ? 'pending' : m.status}>{m.running ? 'sending…' : m.status}</StatusBadge>
                      <ChannelIcons channels={m.channels} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {describeSchedule(m)} · {recipientSummary(m)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {m.status === 'active' && m.next_run_at && (
                        <>
                          Next: <span className="font-medium text-foreground">{fmt(m.next_run_at)}</span>
                          {' · '}
                        </>
                      )}
                      Last:{' '}
                      {m.last_run_at ? (
                        <>
                          {fmt(m.last_run_at)}{' '}
                          <span
                            className={
                              m.last_status === 'failed' ? 'text-rose-600' : m.last_status === 'partial' ? 'text-amber-700' : 'text-emerald-700'
                            }
                          >
                            ({m.last_sent} sent, {m.last_failed} failed, {m.last_skipped} skipped)
                          </span>
                        </>
                      ) : (
                        'never'
                      )}
                    </p>
                    {m.last_error && <p className="whitespace-pre-line text-xs text-rose-600">{m.last_error}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button variant="ghost" size="sm" className="gap-1" onClick={() => setLogFor(m)}>
                      <History className="h-4 w-4" /> Log
                    </Button>
                    <Allow any="settings.update">
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1"
                        disabled={busy === m.id || m.running}
                        onClick={() => void act(m.id, () => scheduledMessagesApi.sendNow(m.id), 'Sending started')}
                      >
                        {busy === m.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send now
                      </Button>
                      {m.status !== 'completed' && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1"
                          disabled={busy === m.id}
                          onClick={() =>
                            void act(
                              m.id,
                              () => scheduledMessagesApi.setActive(m.id, m.status !== 'active'),
                              m.status === 'active' ? 'Paused' : 'Resumed'
                            )
                          }
                        >
                          {m.status === 'active' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                          {m.status === 'active' ? 'Pause' : 'Resume'}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Edit"
                        disabled={!options || m.running}
                        onClick={() => openEditor(m)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => setDeleting(m)}>
                        <Trash2 className="h-4 w-4 text-rose-600" />
                      </Button>
                    </Allow>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <WhatsAppReminderTemplate />

      {options && (
        <ScheduledMessageEditor open={editorOpen} onOpenChange={setEditorOpen} editing={editing} options={options} onSaved={() => void load()} />
      )}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete scheduled message?"
        description={deleting ? `“${deleting.name}” will stop sending. Its delivery log is kept.` : undefined}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (!deleting) return
          const id = deleting.id
          setDeleting(null)
          await act(id, () => scheduledMessagesApi.remove(id), 'Deleted')
        }}
      />

      <DeliveryLogDialog message={logFor} onClose={() => setLogFor(null)} />
    </div>
  )
}

function DeliveryLogDialog({ message, onClose }: { message: ScheduledMessage | null; onClose: () => void }) {
  const [rows, setRows] = useState<ScheduledMessageDelivery[] | null>(null)

  useEffect(() => {
    if (!message) return
    setRows(null)
    scheduledMessagesApi
      .deliveries(message.id)
      .then((r) => setRows(r.deliveries ?? []))
      .catch((e) => {
        notifyError(e instanceof Error ? e.message : 'Failed to load the log')
        setRows([])
      })
  }, [message])

  return (
    <Dialog open={!!message} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Delivery log</DialogTitle>
          <DialogDescription>{message?.name} · latest 300 deliveries</DialogDescription>
        </DialogHeader>
        {rows === null ? (
          <div className="flex h-24 items-center justify-center">
            <BrandLoader size={36} />
          </div>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing sent yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Time</th>
                  <th className="px-3 py-2 font-medium">Recipient</th>
                  <th className="px-3 py-2 font-medium">Channel</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id} className="border-t align-top">
                    <td className="whitespace-nowrap px-3 py-1.5 text-xs text-muted-foreground">{fmt(d.created_at)}</td>
                    <td className="px-3 py-1.5">
                      <span className="block">{d.recipient_name}</span>
                      <span className="text-[11px] capitalize text-muted-foreground">
                        {d.recipient_kind}
                        {d.recipient ? ` · ${d.recipient}` : ''}
                      </span>
                    </td>
                    <td className="px-3 py-1.5">{channelLabel(d.channel)}</td>
                    <td className="px-3 py-1.5">
                      <StatusBadge status={d.status === 'skipped' ? undefined : d.status}>{d.status}</StatusBadge>
                      {d.error && <span className="mt-0.5 block text-[11px] text-muted-foreground">{d.error}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
