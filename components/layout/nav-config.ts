import type { Icon } from '@phosphor-icons/react'
import {
  AddressBook,
  UsersThree,
  Tag,
  Package,
  Warehouse,
  Buildings,
  ShoppingBag,
  FileText,
  ArrowCounterClockwise,
  FileMinus,
  HandWithdraw,
  TrendUp,
  Invoice,
  ClipboardText,
  Truck,
  ReceiptX,
  Receipt,
  Wallet,
  HandCoins,
  BookOpenText,
  ChartBar,
  CalendarDots,
  SquaresFour,
  ChartLineUp,
  Scales,
  Calculator,
  FileCode,
  IdentificationCard,
  Users,
  CalendarCheck,
  Money,
  CashRegister,
  ClockClockwise,
  Megaphone,
  ChatCircleText,
  EnvelopeSimple,
  Factory,
  WhatsappLogo,
  Gift,
  ShieldCheck,
  Storefront,
  Scroll,
  Bell,
  BellRinging,
  GlobeHemisphereWest,
  GearSix,
  BracketsCurly,
  Headset,
  Ticket,
  FlagBanner,
  SealPercent,
  ShoppingCartSimple,
  ListChecks,
  ArrowsLeftRight,
  HourglassMedium,
  Flask,
  Crown,
  Trophy,
  CreditCard,
} from '@phosphor-icons/react'
import { isSuperAdmin } from '@/lib/roles'
import { canOpenPage } from '@/lib/permissions'

export interface NavItem {
  name: string
  href?: string
  icon: Icon
  /** Accent color (hex) used to tint the duotone icon and active state */
  accent?: string
  children?: NavItem[]
  /** When true, only owner / super_admin see this item */
  superAdminOnly?: boolean
}

export function filterNavForRole(items: NavItem[], role?: string | null): NavItem[] {
  const allowSuperAdmin = isSuperAdmin(role)
  return items
    .map((item) => {
      if (item.superAdminOnly && !allowSuperAdmin) return null
      if (item.children) {
        const children = filterNavForRole(item.children, role)
        if (children.length === 0) return null
        return { ...item, children }
      }
      return item
    })
    .filter((item): item is NavItem => item !== null)
}

/** Hide pages disabled in Super Admin → Pages & Menus. */
export function filterNavForPageFeatures(
  items: NavItem[],
  isPageEnabled: (pathname: string) => boolean
): NavItem[] {
  return items
    .map((item) => {
      if (item.children) {
        const children = filterNavForPageFeatures(item.children, isPageEnabled)
        if (children.length === 0) return null
        return { ...item, children }
      }
      if (item.href && !isPageEnabled(item.href)) return null
      return item
    })
    .filter((item): item is NavItem => item !== null)
}

/** Hide pages the user's role doesn't allow. */
export function filterNavForPermissions(
  items: NavItem[],
  user: Parameters<typeof canOpenPage>[0]
): NavItem[] {
  return filterNavForPageFeatures(items, (path) => canOpenPage(user, path))
}

export const navItems: NavItem[] = [
  { name: 'Dashboard', href: '/dashboard', icon: SquaresFour, accent: '#4f46e5' },
  {
    name: 'Parties',
    icon: UsersThree,
    accent: '#7c3aed',
    children: [
      { name: 'All Parties', href: '/parties', icon: AddressBook },
      { name: 'Customers', href: '/parties/customers', icon: Users },
      { name: 'Vendors', href: '/parties/vendors', icon: Factory },
    ],
  },
  {
    name: 'Inventory',
    icon: Warehouse,
    accent: '#0891b2',
    children: [
      { name: 'Products', href: '/products', icon: Package },
      { name: 'Product Categories', href: '/categories', icon: Tag },
      { name: 'Stock', href: '/inventory', icon: Warehouse },
      { name: 'Stock Movement', href: '/inventory/movements', icon: ArrowsLeftRight },
      { name: 'Expired Stock', href: '/inventory/expired', icon: HourglassMedium },
      { name: 'Stock Consumption', href: '/inventory/consumption', icon: Flask },
    ],
  },
  { name: 'Warehouses', href: '/warehouses', icon: Buildings, accent: '#64748b' },
  {
    name: 'Purchases',
    icon: ShoppingBag,
    accent: '#ea580c',
    children: [
      { name: 'Purchase Invoices', href: '/purchase-invoices', icon: FileText },
      { name: 'Purchase Return', href: '/purchase-returns', icon: ArrowCounterClockwise },
    ],
  },
  {
    name: 'Sales',
    icon: TrendUp,
    accent: '#2563eb',
    children: [
      { name: 'Invoices', href: '/invoices', icon: Invoice },
      { name: 'Estimates', href: '/estimates', icon: ClipboardText },
      { name: 'Delivery Challans', href: '/delivery-challans', icon: Truck },
      { name: 'Sales Return', href: '/sales-returns', icon: ArrowCounterClockwise },
      { name: 'Discount', href: '/discount', icon: SealPercent },
    ],
  },
  {
    name: 'B2B Shop',
    icon: ShoppingCartSimple,
    accent: '#0d9488',
    children: [
      { name: 'Shop Manager', href: '/b2b-shop', icon: Storefront },
      { name: 'B2B Orders', href: '/b2b-orders', icon: ListChecks },
    ],
  },
  {
    name: 'Credit/Debit',
    icon: Scales,
    accent: '#0f766e',
    children: [
      { name: 'Credit Notes', href: '/credit-notes', icon: ReceiptX },
      { name: 'Debit Notes', href: '/debit-notes', icon: FileMinus },
    ],
  },
  {
    name: 'Payments',
    icon: Money,
    accent: '#6366f1',
    children: [
      { name: 'Payment In', href: '/payments', icon: HandCoins },
      { name: 'Payment Out', href: '/payment-outs', icon: HandWithdraw },
    ],
  },
  { name: 'Expenses', href: '/expenses', icon: Receipt, accent: '#e11d48' },
  { name: 'Cash & Bank', href: '/cash-bank', icon: Wallet, accent: '#16a34a' },
  { name: 'Profit Distribution', href: '/profit-distribution', icon: HandCoins, accent: '#65a30d' },
  { name: 'Accounting', href: '/accounting', icon: BookOpenText, accent: '#0d9488' },
  {
    name: 'Reports',
    icon: ChartBar,
    accent: '#9333ea',
    children: [
      { name: 'All Reports', href: '/reports/index', icon: SquaresFour },
      { name: 'Daily Report', href: '/reports/daily', icon: CalendarDots },
      { name: 'Daily Profit', href: '/reports/daily-profit', icon: TrendUp },
      { name: 'Profit & Loss', href: '/reports/profit-loss', icon: Scales },
      { name: 'Billwise Profit', href: '/reports/billwise-profit', icon: ReceiptX },
      { name: 'Stock Report', href: '/reports/stock', icon: Warehouse },
      { name: 'Top Selling Items', href: '/reports/top-selling', icon: Trophy },
      { name: 'Party Balances', href: '/reports/party-balance', icon: UsersThree },
      { name: 'Reports & Analytics', href: '/reports', icon: ChartLineUp },
    ],
  },
  {
    name: 'Tax',
    icon: Calculator,
    accent: '#c026d3',
    children: [
      { name: 'Tax Summary & VAT Return', href: '/tax', icon: Calculator },
      { name: 'GST Reports', href: '/gst', icon: Calculator },
      { name: 'E-Invoicing', href: '/e-invoicing', icon: FileCode },
      { name: 'Tax Settings', href: '/settings/tax', icon: GearSix },
    ],
  },
  {
    name: 'HR & Payroll',
    icon: IdentificationCard,
    accent: '#db2777',
    children: [
      { name: 'Staff', href: '/staff', icon: Users },
      { name: 'Attendance', href: '/attendance', icon: CalendarCheck },
      { name: 'Attendance Reminder', href: '/attendance-reminder', icon: BellRinging },
      { name: 'Payroll', href: '/payroll', icon: Money },
      { name: 'Advance Requests', href: '/advance-requests', icon: HandCoins },
    ],
  },
  {
    name: 'POS',
    icon: CashRegister,
    accent: '#0284c7',
    children: [
      { name: 'POS Terminal', href: '/pos', icon: CashRegister },
      { name: 'Session History', href: '/pos/sessions', icon: ClockClockwise },
    ],
  },
  {
    name: 'Marketing',
    icon: Megaphone,
    accent: '#ca8a04',
    children: [
      { name: 'Campaigns', href: '/marketing', icon: Megaphone },
      { name: 'SMS Marketing', href: '/sms-marketing', icon: ChatCircleText },
      { name: 'Email Marketing', href: '/email-marketing', icon: EnvelopeSimple },
      { name: 'WhatsApp Marketing', href: '/whatsapp-marketing', icon: WhatsappLogo },
      { name: 'Loyalty Program', href: '/loyalty', icon: Gift },
    ],
  },
  {
    name: 'Security',
    icon: ShieldCheck,
    accent: '#dc2626',
    children: [
      { name: 'Stores', href: '/stores', icon: Storefront, superAdminOnly: true },
      { name: 'User Management', href: '/user-management', icon: Users },
      { name: 'Audit Trails', href: '/audit', icon: Scroll },
    ],
  },
  { name: 'My Work', href: '/my-work', icon: CalendarCheck, accent: '#db2777' },
  { name: 'Notifications', href: '/notifications', icon: Bell, accent: '#d97706' },
  { name: 'Customer Portal', href: '/customer-portal', icon: GlobeHemisphereWest, accent: '#0e7490' },
  { name: 'Support Requests', href: '/support-requests', icon: Ticket, accent: '#be123c', superAdminOnly: true },
  { name: 'Notification Center', href: '/notification-center', icon: BellRinging, accent: '#ea580c', superAdminOnly: true },
  { name: 'Announcements', href: '/announcements', icon: FlagBanner, accent: '#7c3aed', superAdminOnly: true },
  { name: 'Subscriptions', href: '/subscriptions', icon: CreditCard, accent: '#6d28d9', superAdminOnly: true },
  { name: 'My Plan', href: '/my-plan', icon: Crown, accent: '#d97706' },
  { name: 'Support', href: '/support', icon: Headset, accent: '#0f766e' },
  { name: 'Settings', href: '/settings', icon: GearSix, accent: '#475569' },
  { name: 'Developer Settings', href: '/developer-settings', icon: BracketsCurly, accent: '#334155', superAdminOnly: true },
]

/** Primary tabs shown in the mobile bottom menubar. */
export const bottomNavPrimary: {
  name: string
  href: string
  icon: Icon
  accent: string
  match: (p: string) => boolean
}[] = [
  { name: 'Home', href: '/dashboard', icon: SquaresFour, accent: '#4f46e5', match: (p) => p === '/dashboard' || p.startsWith('/dashboard/') },
  { name: 'Parties', href: '/parties', icon: UsersThree, accent: '#7c3aed', match: (p) => p.startsWith('/parties') },
  { name: 'Products', href: '/products', icon: Package, accent: '#059669', match: (p) => p.startsWith('/products') || p.startsWith('/categories') || p.startsWith('/inventory') },
  { name: 'Sales', href: '/invoices', icon: Invoice, accent: '#2563eb', match: (p) => p.startsWith('/invoices') || p.startsWith('/sales-returns') || p.startsWith('/credit-notes') || p.startsWith('/delivery-challans') || p.startsWith('/payments') },
]

export function isNavChildActive(pathname: string, href?: string): boolean {
  if (!href) return false
  if (pathname === href) return true
  // Index pages whose sub-routes are separate menu entries match exactly.
  if (href === '/reports' || href === '/parties' || href === '/inventory') return false
  return pathname.startsWith(`${href}/`)
}

export function navGroupHasActiveChild(pathname: string, children?: NavItem[]): boolean {
  return children?.some((child) => isNavChildActive(pathname, child.href)) ?? false
}
