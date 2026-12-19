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
  '/products': ['products.read', 'products.create'],
  '/products/create': ['products.create'],
  '/products/edit': ['products.update'],
  '/categories': ['categories.manage'],
  '/inventory': ['inventory.read', 'inventory.adjust', 'inventory.transfer'],
  '/inventory/batches': ['inventory.read', 'inventory.adjust'],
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
  '/reports/party-balance': ['reports.read'],
  '/reports/top-selling': ['reports.read'],
  '/gst': ['gst.read', 'gst.file'],
  '/tax': ['gst.read', 'gst.file', 'reports.read'],
  '/e-invoicing': ['einvoice.manage'],
  '/my-work': ['my_work.attendance', 'my_work.mark', 'my_work.salary', 'my_work.payroll', 'my_work.advances', 'my_work.request'],
  '/staff': ['staff.read'],
  '/attendance': ['attendance.read', 'attendance.mark'],
  '/attendance-reminder': ['attendance.reminders'],
  '/payroll': ['payroll.read', 'payroll.run'],
  '/advance-requests': ['payroll.advances'],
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
  '/user-management': ['users.read', 'users.create', 'users.update', 'users.delete', 'roles.manage'],
  '/audit': ['audit.read'],
  '/customer-portal': ['customer_portal.manage'],
  // Settings itself stays open: it holds each user's own account and appearance.
  '/settings/ca-share': ['settings.ca_share'],
  '/settings/reminders': ['notifications.reminders', 'settings.update'],
  '/settings/invoice-template': ['settings.print'],
  '/settings/party-statement': ['parties.balances', 'settings.update'],
  '/settings/messaging': ['settings.read', 'settings.update', 'parties.balances'],
  '/settings/telegram': ['settings.read', 'settings.update'],
  '/settings/tax': ['settings.read', 'settings.update'],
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
  if (pathname.startsWith('/reports/party-balance') && !can(user, 'parties.balances')) return false
  return !key || can(user, ...PAGE_PERMISSIONS[key])
}

/** Shown next to a permission in the role editor when ticking it isn't enough. */
export const PERMISSION_NOTES: Record<string, string> = {
  'parties.import': 'API only: the import screen is for Super Admins',
  'data.import': 'API only: the import screen is for Super Admins',
  'reports.export': 'Balance and cost exports also need those permissions',
  'invoices.change_price': 'POS always uses saved prices',
}
