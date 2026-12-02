'use client'

import { useEffect, useState } from 'react'
import Allow from '@/components/Allow'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import BrandLoader from '@/components/BrandLoader'
import ReportTelegramToggle from '@/components/ReportTelegramToggle'
import { formatDate } from '@/lib/utils'
import { notifyError, notifySuccess } from '@/lib/notify'
import { getServerTime, type ServerTimeInfo } from '@/lib/dailyReport'
import {
  getPartyBalanceEmailSettings,
  sendPartyBalanceEmailNow,
  updatePartyBalanceEmailSettings,
  PARTY_BALANCE_REPORT_DAY_OPTIONS,
  type PartyBalanceEmailSettings,
  type PartyBalanceReportDay,
  type PartyBalanceType,
} from '@/lib/partyBalanceReport'
import { Mail } from 'lucide-react'

const PARTY_TYPE_OPTIONS: { value: PartyBalanceType; label: string }[] = [
  { value: 'all', label: 'All parties' },
  { value: 'customer', label: 'Customers' },
  { value: 'vendor', label: 'Vendors' },
]

/** Scheduled email/Telegram delivery of the party balance report PDF. */
export default function PartyBalanceEmailCard() {
  const [settings, setSettings] = useState<PartyBalanceEmailSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [sending, setSending] = useState(false)
  const [serverTime, setServerTime] = useState<ServerTimeInfo | null>(null)

  const [isEnabled, setIsEnabled] = useState(false)
  const [recipients, setRecipients] = useState('')
  const [sendTelegram, setSendTelegram] = useState(false)
  const [reportDay, setReportDay] = useState<PartyBalanceReportDay>('today')
  const [partyType, setPartyType] = useState<PartyBalanceType>('all')
  const [sendTime, setSendTime] = useState('21:00')
  const [subject, setSubject] = useState('')

  const applySettings = (s: PartyBalanceEmailSettings) => {
    setSettings(s)
    setIsEnabled(s.is_enabled)
    setRecipients(s.recipient_emails || '')
    setSendTelegram(!!s.send_telegram)
    setReportDay(s.report_day || 'today')
    setPartyType(s.party_type || 'all')
    setSendTime(s.send_time || '21:00')
    setSubject(s.subject || '')
  }

  useEffect(() => {
    getPartyBalanceEmailSettings()
      .then(applySettings)
      .catch((err) => notifyError(err instanceof Error ? err.message : 'Failed to load email settings'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    let active = true
    const tick = () =>
      getServerTime()
        .then((info) => active && setServerTime(info))
        .catch(() => undefined)
    void tick()
    const interval = setInterval(tick, 30000)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [])

  const save = async () => {
    setSaving(true)
    try {
      applySettings(
        await updatePartyBalanceEmailSettings({
          is_enabled: isEnabled,
          recipient_emails: recipients,
          send_telegram: sendTelegram,
          report_day: reportDay,
          party_type: partyType,
          send_time: sendTime,
          subject,
        })
      )
      notifySuccess('Report email settings saved')
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const sendNow = async () => {
    setSending(true)
    try {
      const result = await sendPartyBalanceEmailNow()
      if (result.settings) setSettings(result.settings)
      if (result.warning) {
        notifyError(`Sent ${result.sent_count} of ${result.total}. ${result.warning_msg || ''}`)
      } else {
        notifySuccess(`Report sent to ${result.sent_count} recipient(s)`)
      }
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to send report email')
    } finally {
      setSending(false)
    }
  }

  const stamp = (iso?: string | null) => {
    if (!iso) return null
    const d = new Date(iso)
    return `${formatDate(d.toISOString())} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
  }
  const statusLabel =
    settings?.last_sent_status === 'success'
      ? '✓ sent'
      : settings?.last_sent_status === 'partial'
        ? '⚠ partial'
        : settings?.last_sent_status === 'failed'
          ? '✗ failed'
          : ''

  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5 text-blue-600" />
          <div>
            <CardTitle className="text-base">Auto-email report PDF</CardTitle>
            <p className="text-sm text-muted-foreground">
              Email the party balance report PDF to a list of recipients at a scheduled time each day.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">{isEnabled ? 'On' : 'Off'}</span>
          <Switch checked={isEnabled} onCheckedChange={setIsEnabled} aria-label="Enable report email" />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="flex h-24 items-center justify-center">
            <BrandLoader size={40} />
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label>Report day</Label>
                <Select value={reportDay} onValueChange={(v) => setReportDay(v as PartyBalanceReportDay)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PARTY_BALANCE_REPORT_DAY_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Parties</Label>
                <Select value={partyType} onValueChange={(v) => setPartyType(v as PartyBalanceType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PARTY_TYPE_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Send time (24h)</Label>
                <Input type="time" value={sendTime} onChange={(e) => setSendTime(e.target.value)} />
                <p className="text-xs text-gray-500">
                  {serverTime?.has_configured_timezone
                    ? `In your configured timezone (${serverTime.configured_timezone_name}).`
                    : 'In the server timezone — set a timezone in Developer Settings.'}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label>Email subject (optional)</Label>
                <Input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Defaults to &quot;Party Balance Report — Business — date&quot;"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Recipient email addresses</Label>
              <Textarea
                value={recipients}
                onChange={(e) => setRecipients(e.target.value)}
                placeholder={'Comma or newline separated, e.g.\nowner@example.com\naccountant@example.com'}
                rows={3}
              />
              <p className="text-xs text-gray-500">
                SMTP must be configured in Developer Settings for emails to send.
              </p>
            </div>

            <ReportTelegramToggle id="party-balance-report-telegram" checked={sendTelegram} onChange={setSendTelegram} />

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-gray-50 px-3 py-2">
              <div className="space-y-0.5 text-xs text-gray-600">
                <div>
                  <span className="font-medium text-gray-800">Scheduler time:</span>{' '}
                  {serverTime ? (
                    <span>
                      {serverTime.configured_time} (
                      {serverTime.configured_timezone_name || serverTime.configured_timezone || 'server-default'})
                    </span>
                  ) : (
                    <span className="text-gray-400">Loading…</span>
                  )}
                </div>
                <div>
                  <span className="font-medium text-gray-800">Last sent (any):</span>{' '}
                  {stamp(settings?.last_sent_at) ? `${stamp(settings?.last_sent_at)} · ${statusLabel}` : 'Never'}
                  {settings?.last_sent_error && (
                    <span className="ml-2 block text-red-600">{settings.last_sent_error}</span>
                  )}
                </div>
                <div>
                  <span className="font-medium text-gray-800">Last scheduled send:</span>{' '}
                  {stamp(settings?.last_scheduled_at) ?? 'Never (waiting for scheduled time)'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Allow any="settings.update"><Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void sendNow()}
                  disabled={sending || (!settings?.recipient_emails && !settings?.send_telegram)}
                >
                  <Mail className="mr-2 h-4 w-4" />
                  {sending ? 'Sending…' : 'Send now (test)'}
                </Button></Allow>
                <Button type="button" size="sm" onClick={() => void save()} disabled={saving}>
                  {saving ? 'Saving…' : 'Save settings'}
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
