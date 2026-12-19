'use client'

import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useTax } from '@/hooks/useTax'
import { VAT_CATEGORIES, normalizeVatCategory } from '@/lib/tax'

/**
 * VAT treatment of a product, shown instead of the GST switch when the
 * business is on VAT. The rate itself is the business's standard rate.
 */
export default function VatProductFields({
  idPrefix,
  category,
  onCategoryChange,
  pricesIncludeTax,
  onPricesIncludeTaxChange,
}: {
  idPrefix: string
  category: string | undefined
  onCategoryChange: (value: string) => void
  pricesIncludeTax: boolean
  onPricesIncludeTaxChange: (value: boolean) => void
}) {
  const { tax } = useTax()
  const value = normalizeVatCategory(category) || 'standard'
  const hint = VAT_CATEGORIES.find((c) => c.value === value)?.hint

  return (
    <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}_tax_category`}>{tax.label} category</Label>
        <Select value={value} onValueChange={onCategoryChange}>
          <SelectTrigger id={`${idPrefix}_tax_category`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VAT_CATEGORIES.map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {c.value === 'standard' ? `Standard rated (${tax.standardRate}%)` : c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <Label htmlFor={`${idPrefix}_prices_incl_tax`}>Prices include {tax.label}</Label>
          <p className="text-xs text-muted-foreground">On: the sale and purchase prices you enter already include {tax.label}.</p>
        </div>
        <Switch
          id={`${idPrefix}_prices_incl_tax`}
          checked={pricesIncludeTax}
          onCheckedChange={onPricesIncludeTaxChange}
          disabled={value !== 'standard'}
        />
      </div>
    </div>
  )
}
