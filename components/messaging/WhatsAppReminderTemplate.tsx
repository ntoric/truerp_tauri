'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Check, ChevronDown, Copy, FileText, Sparkles } from 'lucide-react'
import { notifyError } from '@/lib/notify'
import { copyText } from '@/lib/marketing'
import { GENERIC_REMINDER_TEMPLATE as T, genericTemplateAsText } from '@/lib/scheduledMessages'

function CopyIcon({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      title={`Copy ${label}`}
      aria-label={`Copy ${label}`}
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        } else notifyError('Could not copy to the clipboard')
      }}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  )
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
        <CopyIcon text={value} label={label.toLowerCase()} />
      </div>
      <div className={`whitespace-pre-wrap break-words rounded-md border bg-muted/40 px-3 py-2 text-sm ${mono ? 'font-mono' : ''}`}>{value}</div>
    </div>
  )
}

/** Renders *bold* and {{n}} chips like a WhatsApp bubble. */
function bubble(text: string) {
  return text.split(/(\{\{\d+\}\})/g).map((part, i) =>
    /^\{\{\d+\}\}$/.test(part) ? (
      <span key={i} className="rounded bg-emerald-100 px-1 font-mono text-[11px] text-emerald-800">
        {part}
      </span>
    ) : (
      <span key={i}>{part}</span>
    )
  )
}

/**
 * Collapsible card with a generic WhatsApp Utility template that carries any
 * reminder text, ready to submit to Meta / Fast2SMS / Twilio. `onUse` fills the
 * template name and variable mapping into the editor.
 */
export default function WhatsAppReminderTemplate({
  onUse,
  defaultOpen = false,
}: {
  onUse?: (name: string, language: string, variables: string[]) => void
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const sampleText = T.samples.reduce((acc, v, i) => acc.split(`{{${i + 1}}}`).join(v), T.body as string)

  return (
    <div className="rounded-lg border bg-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40"
      >
        <FileText className="h-4 w-4 shrink-0 text-green-600" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">Generic WhatsApp reminder template</span>
          <span className="block text-xs text-muted-foreground">
            One approved Utility template (<span className="font-mono">{T.name}</span>) that works for any scheduled message.
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="space-y-4 border-t px-4 py-4">
          <p className="text-xs text-muted-foreground">
            WhatsApp only allows business-initiated messages through an approved template. Create this template once in Meta
            Business Manager → WhatsApp Manager → Message templates (or your Fast2SMS / Twilio console), wait for approval, then
            use it in any scheduled message. Variable <span className="font-mono">{'{{3}}'}</span> carries your message text, so
            the same template works for payment reminders, delivery updates, meetings and notices.
          </p>

          <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Row label="Template name" value={T.name} mono />
                <Row label="Category" value={T.category} mono />
                <Row label="Language" value={`${T.languageLabel} (${T.language})`} />
              </div>
              <Row label="Header (text)" value={T.header} />
              <Row label="Body" value={T.body} />
              <Row label="Footer" value={T.footer} />
              <div className="space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Variables: sample values for Meta review → what the app fills in
                </span>
                <div className="overflow-hidden rounded-md border text-sm">
                  {T.samples.map((s, i) => (
                    <div key={i} className="grid grid-cols-[48px_1fr_140px] items-center gap-2 border-b px-3 py-1.5 last:border-b-0">
                      <span className="font-mono text-xs text-emerald-700">{`{{${i + 1}}}`}</span>
                      <span className="truncate text-muted-foreground" title={s}>
                        {s}
                      </span>
                      <span className="truncate font-mono text-xs">{T.variables[i]}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Phone preview */}
            <div className="rounded-xl bg-[#e5ddd5] p-3">
              <div className="rounded-lg bg-white p-2.5 text-[13px] leading-snug shadow-sm">
                <p className="mb-1 font-semibold">{T.header}</p>
                <p className="whitespace-pre-wrap">{bubble(T.body)}</p>
                <p className="mt-1.5 text-[11px] text-muted-foreground">{T.footer}</p>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">With samples:</p>
              <div className="mt-1 rounded-lg bg-white p-2.5 text-[12px] leading-snug shadow-sm">
                <p className="whitespace-pre-wrap">{sampleText}</p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <CopyAllButton />
            {onUse && (
              <Button type="button" size="sm" className="gap-1.5" onClick={() => onUse(T.name, T.language, [...T.variables])}>
                <Sparkles className="h-3.5 w-3.5" /> Use this template
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function CopyAllButton() {
  const [done, setDone] = useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="gap-1.5"
      onClick={async () => {
        if (await copyText(genericTemplateAsText())) {
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        } else notifyError('Could not copy to the clipboard')
      }}
    >
      {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      {done ? 'Copied' : 'Copy all'}
    </Button>
  )
}
