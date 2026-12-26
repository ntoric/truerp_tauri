/**
 * Product categories are one level deep: a row with a parent is a
 * sub-category. Products store both names, `category` (always the top-level
 * one) and the optional `sub_category`.
 */
export interface ProductCategoryRow {
  id: string
  name: string
  parent_id?: string | null
  is_active?: boolean
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Categories without a parent. A row whose parent is gone counts as one. */
export function topLevelCategories<T extends ProductCategoryRow>(categories: T[]): T[] {
  const ids = new Set(categories.map((c) => c.id))
  return categories.filter((c) => !c.parent_id || !ids.has(c.parent_id))
}

/** Sub-categories of the top-level category called `categoryName`, by name. */
export function subCategoriesOf<T extends ProductCategoryRow>(categories: T[], categoryName: string): T[] {
  const parents = new Set(
    topLevelCategories(categories).filter((c) => sameName(c.name, categoryName)).map((c) => c.id)
  )
  return categories
    .filter((c) => c.parent_id && parents.has(c.parent_id))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Select options by name; `current` stays selectable even when it is not listed. */
export function categoryNameOptions(categories: ProductCategoryRow[], current = '') {
  const names = categories.map((c) => c.name)
  if (current && !names.includes(current)) names.push(current)
  return Array.from(new Set(names)).map((name) => ({ value: name, label: name }))
}

/** "Food › Snacks", or just the category. */
export function productCategoryLabel(p: { category?: string; sub_category?: string }): string {
  return [p.category, p.sub_category].filter(Boolean).join(' › ')
}
