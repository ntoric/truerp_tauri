'use client'

import { useCallback, useEffect, useState } from 'react'
import { Copy, Delete } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

type Token = number | '+' | '-' | '*' | '/' | '(' | ')' | 'neg'

const PREC: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, neg: 3 }

function tokenize(src: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (ch === ' ') {
      i++
      continue
    }
    if (/[0-9.]/.test(ch)) {
      let j = i
      while (j < src.length && /[0-9.]/.test(src[j])) j++
      let n = Number(src.slice(i, j))
      if (Number.isNaN(n)) throw new Error('bad number')
      if (src[j] === '%') {
        n = n / 100
        j++
      }
      out.push(n)
      i = j
      continue
    }
    if ('+-*/()'.includes(ch)) {
      const prev = out[out.length - 1]
      const unary = ch === '-' && (prev === undefined || (typeof prev !== 'number' && prev !== ')'))
      if (unary) out.push('neg')
      else if (ch === '+' && (prev === undefined || (typeof prev !== 'number' && prev !== ')'))) {
        // unary plus: ignore
      } else out.push(ch as Token)
      i++
      continue
    }
    throw new Error('bad char')
  }
  return out
}

/** Evaluates + - * / ( ) and trailing % on numbers, without eval(). */
export function evaluateExpression(src: string): number {
  const tokens = tokenize(src)
  const output: Token[] = []
  const ops: Token[] = []
  for (const t of tokens) {
    if (typeof t === 'number') output.push(t)
    else if (t === '(') ops.push(t)
    else if (t === ')') {
      while (ops.length && ops[ops.length - 1] !== '(') output.push(ops.pop()!)
      if (!ops.length) throw new Error('paren')
      ops.pop()
    } else {
      while (ops.length) {
        const top = ops[ops.length - 1]
        if (top === '(') break
        const rightAssoc = t === 'neg'
        if (PREC[top as string] > PREC[t] || (!rightAssoc && PREC[top as string] === PREC[t])) {
          output.push(ops.pop()!)
        } else break
      }
      ops.push(t)
    }
  }
  while (ops.length) {
    const op = ops.pop()!
    if (op === '(') throw new Error('paren')
    output.push(op)
  }
  const stack: number[] = []
  for (const t of output) {
    if (typeof t === 'number') stack.push(t)
    else if (t === 'neg') {
      if (!stack.length) throw new Error('syntax')
      stack.push(-stack.pop()!)
    } else {
      const b = stack.pop()
      const a = stack.pop()
      if (a === undefined || b === undefined) throw new Error('syntax')
      if (t === '+') stack.push(a + b)
      else if (t === '-') stack.push(a - b)
      else if (t === '*') stack.push(a * b)
      else if (t === '/') {
        if (b === 0) throw new Error('Cannot divide by zero')
        stack.push(a / b)
      }
    }
  }
  if (stack.length !== 1 || !Number.isFinite(stack[0])) throw new Error('syntax')
  return stack[0]
}

function formatNumber(n: number): string {
  const rounded = Math.round(n * 1e10) / 1e10
  return rounded.toLocaleString('en-IN', { maximumFractionDigits: 10 })
}

const pretty = (expr: string) => expr.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−')

type HistoryEntry = { expr: string; result: string }

const KEYS: { label: string; value: string; kind?: 'op' | 'fn' | 'eq'; span?: boolean }[] = [
  { label: 'C', value: 'clear', kind: 'fn' },
  { label: '( )', value: 'paren', kind: 'fn' },
  { label: '%', value: '%', kind: 'fn' },
  { label: '÷', value: '/', kind: 'op' },
  { label: '7', value: '7' },
  { label: '8', value: '8' },
  { label: '9', value: '9' },
  { label: '×', value: '*', kind: 'op' },
  { label: '4', value: '4' },
  { label: '5', value: '5' },
  { label: '6', value: '6' },
  { label: '−', value: '-', kind: 'op' },
  { label: '1', value: '1' },
  { label: '2', value: '2' },
  { label: '3', value: '3' },
  { label: '+', value: '+', kind: 'op' },
  { label: '0', value: '0', span: true },
  { label: '.', value: '.' },
  { label: '=', value: '=', kind: 'eq' },
]

export default function CalculatorModal({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [expr, setExpr] = useState('')
  const [lastEval, setLastEval] = useState<HistoryEntry | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [copied, setCopied] = useState(false)

  let preview: string | null = null
  if (expr && !error) {
    try {
      preview = formatNumber(evaluateExpression(expr))
    } catch {
      preview = null
    }
  }

  const press = useCallback(
    (value: string) => {
      setError(null)
      setCopied(false)
      if (value === 'clear') {
        setExpr('')
        setLastEval(null)
        return
      }
      if (value === 'back') {
        setExpr((e) => e.slice(0, -1))
        return
      }
      if (value === '=') {
        if (!expr) return
        try {
          const result = evaluateExpression(expr)
          const entry = { expr, result: formatNumber(result) }
          setLastEval(entry)
          setHistory((h) => [entry, ...h].slice(0, 20))
          setExpr(String(Math.round(result * 1e10) / 1e10))
        } catch (e) {
          setError(e instanceof Error && e.message.startsWith('Cannot') ? e.message : 'Invalid expression')
        }
        return
      }
      if (value === 'paren') {
        const open = (expr.match(/\(/g) || []).length
        const close = (expr.match(/\)/g) || []).length
        const last = expr.slice(-1)
        const shouldClose = open > close && /[0-9.%)]/.test(last)
        setExpr(expr + (shouldClose ? ')' : '('))
        return
      }
      setLastEval(null)
      setExpr((e) => {
        const last = e.slice(-1)
        // Replace a trailing binary operator instead of stacking them (allow "*-" for negatives).
        if ('+*/'.includes(value) && '+-*/'.includes(last) && last !== '') {
          if (e.length === 1 && last === '-') return e
          return e.slice(0, -1) + value
        }
        if (value === '-' && last === '-') return e
        if (value === '.') {
          const seg = e.split(/[+\-*/()]/).pop() ?? ''
          if (seg.includes('.')) return e
          if (seg === '') return e + '0.'
        }
        if (value === '%' && !/[0-9.]/.test(last)) return e
        return e + value
      })
    },
    [expr]
  )

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key
      let v: string | null = null
      if (/^[0-9.+\-*/()%]$/.test(k)) v = k
      else if (k === 'x' || k === 'X') v = '*'
      else if (k === 'Enter' || k === '=') v = '='
      else if (k === 'Backspace') v = 'back'
      else if (k === 'Delete' || k === 'c' || k === 'C') v = 'clear'
      if (v === null) return
      e.preventDefault()
      if (v === '(' || v === ')') {
        setError(null)
        setExpr((x) => x + v)
      } else press(v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, press])

  const copyResult = async () => {
    const text = lastEval?.result ?? preview
    if (!text) return
    try {
      await navigator.clipboard.writeText(text.replace(/,/g, ''))
      setCopied(true)
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle>Calculator</DialogTitle>
          <DialogDescription className="sr-only">
            Type with the keyboard or use the keypad. Enter calculates, Backspace deletes, C clears.
          </DialogDescription>
        </DialogHeader>

        {/* Display: expression on top, result below */}
        <div className="rounded-xl border bg-muted/40 px-4 py-3 text-right">
          <div className="min-h-[1.25rem] break-all text-sm text-muted-foreground">
            {lastEval ? `${pretty(lastEval.expr)} =` : pretty(expr) || '\u00a0'}
          </div>
          <div className="mt-1 flex items-center justify-end gap-2">
            <div
              className={cn(
                'min-w-0 break-all text-3xl font-semibold tabular-nums',
                error ? 'text-base text-red-600' : 'text-foreground'
              )}
              aria-live="polite"
            >
              {error ?? lastEval?.result ?? (preview !== null ? preview : expr ? pretty(expr) : '0')}
            </div>
          </div>
          <div className="mt-1 flex justify-between">
            <button
              type="button"
              onClick={copyResult}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              title="Copy result"
            >
              <Copy className="h-3 w-3" />
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => press('back')}
              className="inline-flex items-center text-muted-foreground hover:text-foreground"
              aria-label="Backspace"
              title="Backspace"
            >
              <Delete className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {KEYS.map((k) => (
            <button
              key={k.label}
              type="button"
              onClick={() => press(k.value)}
              className={cn(
                'h-12 rounded-lg text-lg font-medium transition-colors active:scale-[0.97]',
                k.span && 'col-span-2',
                k.kind === 'op' && 'bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300',
                k.kind === 'fn' && 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200',
                k.kind === 'eq' &&
                  'bg-[linear-gradient(135deg,hsl(var(--theme-500))_0%,hsl(var(--theme-700))_100%)] text-white hover:opacity-90',
                !k.kind && 'border bg-card hover:bg-muted'
              )}
            >
              {k.label}
            </button>
          ))}
        </div>

        {history.length > 0 && (
          <div className="border-t pt-2">
            <div className="mb-1 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">History</p>
              <button
                type="button"
                onClick={() => setHistory([])}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            </div>
            <ul className="max-h-28 space-y-0.5 overflow-y-auto text-right text-sm">
              {history.map((h, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null)
                      setLastEval(null)
                      setExpr(h.result.replace(/,/g, ''))
                    }}
                    className="w-full rounded px-1 py-0.5 text-right hover:bg-muted"
                    title="Use this result"
                  >
                    <span className="text-muted-foreground">{pretty(h.expr)} = </span>
                    <span className="font-medium tabular-nums">{h.result}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
