import { isSuperAdmin } from '@/lib/roles'

/**
 * Permissions that open each page; any one is enough. The longest matching
 * prefix wins and pages not listed need none. The API enforces the same rules
 * (backend/middleware/permissions.go); this only decides what to show.
 */
const PAGE_PERMISSIONS: Record<string, string[]> = {
  '/dashboard': ['dashboard.read'],
  '/parties': ['parties.read'],
  '/parties/create': ['parties.create', 'parties.update'],
  '/parties/ledger': ['parties.balances'],
  '/products': ['products.read'],
  '/products/create': ['products.create'],
  '/products/edit': ['products.update'],
  '/categories': ['categories.manage'],
  '/inventory': ['inventory.read', 'inventory.adjust', 'inventory.transfer'],
  '/warehouses': ['warehouses.manage', 'inventory.read'],
  '/warehouses/create': ['warehouses.manage'],
  '/purchase-invoices': ['purchases.read'],
  '/purchase-invoices/create': ['purchases.create', 'purchases.update'],
  '/purchase-invoices/ai-parse': ['purchases.create'],
  '/purchases': ['purchases.read'],
  '/purchase-orders': ['purchases.read'],
  '/purchase-orders/create': ['purchases.create', 'purchases.update'],
  '/purchase-returns': ['purchase_returns.read'],
  '/purchase-returns/create': ['purchase_returns.create', 'purchase_returns.update'],
  '/purchase-returns/ai-parse': ['purchase_returns.create'],
  '/invoices': ['invoices.read'],
  '/invoices/create': ['invoices.create', 'invoices.update'],
  '/invoices/templates': ['settings.print'],
  '/estimates': ['estimates.read'],
  '/estimates/create': ['estimates.create', 'estimates.update'],
  '/delivery-challans': ['delivery_challans.read'],
  '/delivery-challans/create': ['delivery_challans.create', 'delivery_challans.update'],
  '/sales-returns': ['sales_returns.read'],
  '/sales-returns/create': ['sales_returns.create', 'sales_returns.update'],
  '/discount': ['discounts.read', 'discounts.manage'],
  '/b2b-shop': ['b2b_shop.manage'],
  '/b2b-orders': ['b2b_orders.read', 'b2b_orders.manage'],
  '/credit-notes': ['credit_notes.read'],
  '/credit-notes/create': ['credit_notes.create', 'credit_notes.update'],
  '/debit-notes': ['debit_notes.read'],
  '/debit-notes/create': ['debit_notes.create', 'debit_notes.update'],
  '/payments': ['payments.read'],
  '/payment-outs': ['payment_outs.read'],
  '/expenses': ['expenses.read'],
  '/expenses/create': ['expenses.create'],
  '/expenses/edit': ['expenses.update'],
  '/expense-categories': ['expense_categories.manage'],
  '/cash-bank': ['cash_bank.read', 'cash_bank.manage'],
  '/profit-distribution': ['profit_distribution.read', 'profit_distribution.manage'],
  '/accounting': ['accounting.read', 'accounting.manage'],
  '/reports': ['reports.read'],
  '/reports/index': ['reports.read', 'reports.profit'],
  '/reports/daily-profit': ['reports.profit'],
  '/reports/profit-loss': ['reports.profit'],
  '/reports/billwise-profit': ['reports.profit'],
  '/gst': ['gst.read', 'gst.file'],
  '/e-invoicing': ['einvoice.manage'],
  '/staff': ['staff.read'],
  '/attendance': ['attendance.read', 'attendance.mark'],
  '/attendance-reminder': ['attendance.reminders'],
  '/payroll': ['payroll.read', 'payroll.run'],
  '/pos': ['pos.use'],
  '/pos/sessions': ['pos.sessions'],
  '/marketing': ['marketing.read', 'marketing.send'],
  '/marketing/editor': ['marketing.send'],
  '/sms-marketing': ['marketing.read', 'marketing.send'],
  '/email-marketing': ['marketing.read', 'marketing.send'],
  '/whatsapp-marketing': ['marketing.read', 'marketing.send'],
  '/loyalty': ['loyalty.read', 'loyalty.manage'],
  '/notifications': ['notifications.read'],
  '/my-plan': ['plan.manage'],
  // Settings itself stays open: it holds each user's own account and appearance.
  '/settings/ca-share': ['settings.ca_share'],
  '/settings/reminders': ['notifications.reminders', 'settings.update'],
  '/settings/invoice-template': ['settings.print'],
  '/settings/party-statement': ['parties.balances', 'settings.update'],
  '/settings/messaging': ['settings.read', 'settings.update'],
  '/settings/telegram': ['settings.read', 'settings.update'],
  '/settings/whatsapp-invoice': ['settings.read', 'settings.update'],
}

const PAGE_KEYS = Object.keys(PAGE_PERMISSIONS).sort((a, b) => b.length - a.length)

type PermissionUser = { role?: string | null; permissions?: string[] } | null | undefined

/** True when the user holds at least one of the permissions. */
export function can(user: PermissionUser, ...keys: string[]): boolean {
  if (!user) return false
  if (isSuperAdmin(user.role)) return true
  // Not loaded yet (right after login): the API still enforces.
  if (!user.permissions) return true
  return keys.some((k) => user.permissions!.includes(k))
}

export function canOpenPage(user: PermissionUser, pathname: string): boolean {
  const key = PAGE_KEYS.find((k) => pathname === k || pathname.startsWith(`${k}/`))
  return !key || can(user, ...PAGE_PERMISSIONS[key])
}

/**
 * Permissions the picker should annotate: ticking them doesn't (fully) decide
 * what happens.
 */
export const PERMISSION_NOTES: Record<string, string> = {
  ...Object.fromEntries(
    [
      'invoices.delete', 'payments.delete', 'payment_outs.delete', 'expenses.delete', 'credit_notes.delete',
      'debit_notes.delete', 'discounts.manage', 'parties.import', 'customer_portal.manage', 'roles.manage',
      'stores.manage', 'audit.read', 'settings.developer', 'data.import',
    ].map((k) => [k, 'Super Admin only'])
  ),
  ...Object.fromEntries(
    ['users.read', 'users.create', 'users.update', 'users.delete'].map((k) => [k, 'Admin role only'])
  ),
  ...Object.fromEntries(
    ['invoices.change_price', 'products.cost_price', 'staff.salary', 'pos.close_any', 'parties.balances'].map((k) => [
      k,
      k === 'parties.balances' || k === 'staff.salary' ? 'Partly enforced' : 'Not enforced yet',
    ])
  ),
}
