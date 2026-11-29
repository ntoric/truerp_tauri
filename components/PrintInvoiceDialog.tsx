'use client'

import * as React from 'react'
import { FileText, Loader2, Printer, Receipt } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  fetchPrintSettings,
  printDocumentAs,
  type InvoicePrintMode,
  type PrintableDocumentType,
} from '@/lib/printDocument'
import {
  THERMAL_PRINT_SIZE_OPTIONS,
  normalizeThermalPrintSize,
  type ThermalPrintSize,
} from '@/lib/printSizes'
import { notifyError } from '@/lib/notify'
import { cn } from '@/lib/utils'

export type PrintInvoiceTarget = {
  documentType: Extract<PrintableDocumentType, 'invoice' | 'purchase_bill'>
  documentId: string
  documentNumber?: string
}

type PrintInvoiceDialogProps = {
  target: PrintInvoiceTarget | null
  onClose: () => void
}

const FORMAT_OPTIONS: { value: InvoicePrintMode; label: string; hint: string; icon: typeof FileText }[] = [
  { value: 'a4', label: 'A4', hint: 'Full-page invoice', icon: FileText },
  { value: 'thermal', label: 'Thermal', hint: 'Receipt roll', icon: Receipt },
]

/**
 * Pick A4 or thermal (with roll width) and print a sales/purchase invoice.
 * Defaults come from Settings → Print.
 */
export default function PrintInvoiceDialog({ target, onClose }: PrintInvoiceDialogProps) {
  const [mode, setMode] = React.useState<InvoicePrintMode>('a4')
  const [printSize, setPrintSize] = React.useState<ThermalPrintSize>('2inch')
  const [printing, setPrinting] = React.useState(false)
  const open = target !== null

  React.useEffect(() => {
    if (!open) return
    let cancelled = false
    void fetchPrintSettings().then((settings) => {
      if (cancelled) return
      setMode(settings.invoice_print_mode)
      setPrintSize(settings.thermal_print_size)
    })
    return () => {
      cancelled = true
    }
  }, [open])

  const handlePrint = async () => {
    if (!target || printing) return
    setPrinting(true)
    try {
      await printDocumentAs({
        documentType: target.documentType,
        documentId: target.documentId,
        mode,
        printSize: mode === 'thermal' ? printSize : undefined,
      })
      onClose()
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Print failed')
    } finally {
      setPrinting(false)
    }
  }

  const label = target?.documentType === 'purchase_bill' ? 'purchase invoice' : 'invoice'

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !printing && onClose()}>
      <DialogContent className="sm:max-w-md" onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Printer className="h-5 w-5" />
            Print {label}
          </DialogTitle>
          {target?.documentNumber ? (
            <DialogDescription>{target.documentNumber}</DialogDescription>
          ) : null}
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Format</Label>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {FORMAT_OPTIONS.map((opt) => {
                const Icon = opt.icon
                const selected = mode === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setMode(opt.value)}
                    className={cn(
                      'flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
                      selected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                        : 'border-border hover:bg-muted'
                    )}
                  >
                    <Icon className={cn('h-5 w-5', selected ? 'text-primary' : 'text-muted-foreground')} />
                    <span>
                      <span className="block text-sm font-medium">{opt.label}</span>
                      <span className="block text-xs text-muted-foreground">{opt.hint}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {mode === 'thermal' ? (
            <div className="space-y-2">
              <Label>Roll size</Label>
              <Select value={printSize} onValueChange={(v) => setPrintSize(normalizeThermalPrintSize(v))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {THERMAL_PRINT_SIZE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={printing}>
            Cancel
          </Button>
          <Button onClick={() => void handlePrint()} disabled={printing}>
            {printing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Printer className="mr-2 h-4 w-4" />}
            Print
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
