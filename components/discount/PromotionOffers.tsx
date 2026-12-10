'use client'

import { formatCurrency } from '@/lib/utils'
import { describePromotionOffer, describePromotionTarget, type Promotion } from '@/lib/promotions'
import { Check, Tag, X } from 'lucide-react'

export interface PromotionOffer {
  promotion: Promotion
  /** Discount the offer gives (or gives now, when applied) on this bill. */
  amount: number
  /** Product offers: lines on the bill it can apply to. */
  lineCount?: number
  applied: boolean
  /** Why it cannot be applied yet (e.g. bill below the minimum). */
  hint?: string
}

/**
 * The promotions running for the current bill, each with an Apply / Remove
 * button. Used by the sales invoice form and POS.
 */
export default function PromotionOffers({
  offers,
  onApply,
  onRemove,
  disabled,
  disabledReason,
  compact,
}: {
  offers: PromotionOffer[]
  onApply: (p: Promotion) => void
  onRemove: (p: Promotion) => void
  disabled?: boolean
  disabledReason?: string
  compact?: boolean
}) {
  if (offers.length === 0) return null
  return (
    <div className={`rounded-md border border-emerald-200 bg-emerald-50/60 ${compact ? 'p-1.5' : 'p-2.5'}`}>
      <p className={`flex items-center gap-1 font-semibold text-emerald-800 ${compact ? 'text-[11px]' : 'text-xs'}`}>
        <Tag className="h-3.5 w-3.5" />
        Offers running now
      </p>
      <ul className={`mt-1 ${compact ? 'space-y-1' : 'space-y-1.5'}`}>
        {offers.map(({ promotion: p, amount, lineCount, applied, hint }) => {
          const canApply = !disabled && !applied && amount > 0
          return (
            <li
              key={p.id}
              className={`flex items-center gap-2 rounded bg-white/80 ${compact ? 'px-1.5 py-1' : 'px-2 py-1.5'}`}
            >
              <div className="min-w-0 flex-1">
                <p className={`truncate font-medium text-gray-900 ${compact ? 'text-[11px]' : 'text-xs'}`} title={p.description || p.name}>
                  {p.name}
                </p>
                <p className={`truncate text-gray-500 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
                  {describePromotionOffer(p)}
                  {p.scope === 'product' ? ` · ${describePromotionTarget(p)}` : ''}
                  {hint ? ` · ${hint}` : ''}
                  {!hint && p.scope === 'product' && lineCount ? ` · ${lineCount} line${lineCount === 1 ? '' : 's'}` : ''}
                </p>
              </div>
              {applied ? (
                <span className="flex shrink-0 items-center gap-1">
                  <span className={`flex items-center gap-0.5 font-medium text-emerald-700 ${compact ? 'text-[10px]' : 'text-xs'}`}>
                    <Check className="h-3 w-3" />−{formatCurrency(amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(p)}
                    className="rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                    aria-label={`Remove ${p.name}`}
                    title="Remove offer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={!canApply}
                  onClick={() => onApply(p)}
                  title={disabled ? disabledReason : undefined}
                  className={`shrink-0 rounded border border-dashed border-emerald-500 font-medium text-emerald-700 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent ${
                    compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-xs'
                  }`}
                >
                  {amount > 0 ? `Apply −${formatCurrency(amount)}` : 'Apply'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {disabled && disabledReason && (
        <p className="mt-1 text-[10px] text-gray-500">{disabledReason}</p>
      )}
    </div>
  )
}
