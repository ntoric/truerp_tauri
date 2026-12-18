/*
 * Copy and sample data for the home page sections added in the redesign
 * (scroll tour, hero bill, role tabs, flow demo). Shared facts such as
 * FEATURES, INDUSTRIES, FAQS and SUPPORT live in ./content.
 *
 * Every figure shown here is sample data and is labelled as such on the page.
 */

/** Inline script for app/page.tsx: adds .hp-js to <html> before paint so reveal targets start hidden. */
export const HOME_FX_SCRIPT = `try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('hp-js')}catch(e){}`

export const HERO_STATS = [
  { value: '25+', label: 'modules in one app' },
  { value: '24 hrs', label: 'typical time to go live' },
  { value: 'GSTR-1 · 3B', label: 'ready for your CA' },
  { value: 'Web · Desktop · Mobile', label: 'one account' },
]

export const DATA_SOURCES = ['Tally', 'Vyapar', 'Busy', 'Excel', 'CSV']

export type TourStep = {
  title: string
  lead: string
  body: string
  bullets: string[]
  img: string
  url: string
  alt: string
}

export const TOUR: TourStep[] = [
  {
    title: 'Ring it up at the counter',
    lead: 'Scan a barcode or read the weight off the scale. The bill builds itself while the queue keeps moving.',
    body: 'The POS is built for a busy counter. Search thousands of items as you type, take UPI, cash and card on the same bill and print a receipt in one keystroke.',
    bullets: [
      'Barcode and weighing-scale billing',
      'Split payments across UPI, cash and card',
      '58 / 80 mm thermal and A4 printing',
      'Save drafts and reopen past bills',
    ],
    img: '/landing/pos.jpg',
    url: 'truerp.co.in/pos',
    alt: 'TruERP POS screen with a product grid and a cart',
  },
  {
    title: 'Raise a GST invoice',
    lead: 'Pick a party, add items, and TruERP works out CGST, SGST or IGST from the place of supply.',
    body: 'Tax invoices, estimates, delivery challans, credit and debit notes all share one editor, so your team learns it once.',
    bullets: [
      'HSN codes and tax rates on every item',
      'e-Invoice (IRN + QR) and e-way bills',
      'Your logo and invoice template',
      'Share the PDF on WhatsApp or email',
    ],
    img: '/landing/invoice-create.jpg',
    url: 'truerp.co.in/invoices/new',
    alt: 'Creating a GST invoice in TruERP',
  },
  {
    title: 'Stock keeps itself',
    lead: 'Every sale, purchase and transfer moves stock the moment it is saved, across every store and godown.',
    body: 'No end-of-day register. Know what is on the shelf, what is in the back room and what needs reordering.',
    bullets: [
      'Batches, expiry dates and serial numbers',
      'Transfers between warehouses',
      'Low-stock alerts',
      'Stock value that matches your reports',
    ],
    img: '/landing/inventory.jpg',
    url: 'truerp.co.in/inventory',
    alt: 'TruERP inventory screen with stock levels',
  },
  {
    title: 'Collect what you are owed',
    lead: 'Every customer and supplier has a running ledger, so dues never hide in a notebook.',
    body: 'See who owes what and for how long, set credit limits, and send a payment reminder on WhatsApp in one tap.',
    bullets: [
      'Customer and supplier ledgers',
      'Aging and credit limits',
      'One-tap WhatsApp reminders',
      'Loyalty points on every bill',
    ],
    img: '/landing/parties.jpg',
    url: 'truerp.co.in/parties',
    alt: 'TruERP parties list with balances',
  },
  {
    title: 'Books that stay CA-ready',
    lead: 'Sales, purchases and expenses post to double-entry books on their own.',
    body: 'Month-end stops being a scramble. Your CA gets GST summaries and statements straight from the app.',
    bullets: [
      'GSTR-1, 2 and 3B summaries with HSN',
      'P&L, balance sheet and trial balance',
      'Bill-wise profit and stock reports',
      'Export to Excel, CSV or PDF',
    ],
    img: '/landing/reports.jpg',
    url: 'truerp.co.in/reports',
    alt: 'TruERP reports screen',
  },
  {
    title: 'See the whole business at once',
    lead: 'The dashboard updates the moment a bill is saved at any counter.',
    body: 'Check the day from home: sales, collections, payment modes and the customers you need to call.',
    bullets: [
      'Sales trend and best days',
      'Payment-mode split',
      'Top products and outstanding dues',
      'Every outlet, or one at a time',
    ],
    img: '/landing/dashboard.jpg',
    url: 'truerp.co.in/dashboard',
    alt: 'TruERP dashboard with sales and collection charts',
  },
]

/* Hero: sample bills that build themselves line by line. */
export type BillLine = { name: string; qty: number; rate: number; gst: number }
export type SampleBill = { no: string; party: string; mode: string; lines: BillLine[] }

export const HERO_BILLS: SampleBill[] = [
  {
    no: 'INV-1043',
    party: 'Sharma Traders',
    mode: 'UPI',
    lines: [
      { name: 'Basmati Rice 5 kg', qty: 2, rate: 640, gst: 5 },
      { name: 'Sunflower Oil 1 L', qty: 3, rate: 165, gst: 5 },
      { name: 'Detergent 2 kg', qty: 1, rate: 310, gst: 18 },
    ],
  },
  {
    no: 'INV-1044',
    party: 'Walk-in customer',
    mode: 'Card',
    lines: [
      { name: 'Wireless Earbuds', qty: 1, rate: 1499, gst: 18 },
      { name: 'USB-C Cable 1 m', qty: 2, rate: 199, gst: 18 },
    ],
  },
  {
    no: 'INV-1045',
    party: 'Green Mart',
    mode: 'Cash + UPI',
    lines: [
      { name: 'Toor Dal 1 kg', qty: 5, rate: 148, gst: 5 },
      { name: 'Tea 500 g', qty: 4, rate: 260, gst: 5 },
      { name: 'Biscuits (box)', qty: 2, rate: 420, gst: 18 },
    ],
  },
]

/* "One bill, six things done" flow. */
export const FLOW_CHECKS = [
  { label: 'GST', value: 'CGST + SGST' },
  { label: 'Stock', value: '−6 items' },
  { label: 'Ledger', value: 'Posted' },
]

export const FLOW_OUTPUTS = [
  { label: 'Invoice sent on WhatsApp', note: 'PDF to the customer' },
  { label: 'Loyalty points added', note: '+12 points' },
  { label: 'GSTR-1 updated', note: 'B2B · this month' },
]

export const FLOW_STAGES = ['1. Scanned', '2. Billed', '3. Posted', '4. Shared']

export const SAMPLE_DAY = [
  { label: 'Bills today', value: 214 },
  { label: 'Sales', value: 148250, prefix: '₹' },
  { label: 'Average bill', value: 693, prefix: '₹' },
  { label: 'Collected', value: 92, suffix: '%', accent: true },
]

/* Collections: the WhatsApp reminder timeline. */
export const REMINDER_TIMELINE = [
  { title: 'Reminder sent', note: '₹12,480 due on INV-1042', status: 'Sent', tone: 'green' },
  { title: 'Customer replied', note: '“Will pay by UPI today.”', status: 'New', tone: 'blue' },
  { title: 'Payment recorded', note: '₹12,480 received by UPI', status: 'Paid', tone: 'green' },
  { title: 'Ledger cleared', note: 'Sharma Traders, balance ₹0', status: 'Auto', tone: 'amber' },
] as const

/* "Everyone sees what their job needs" role tabs. */
export const ROLES = [
  {
    id: 'cashier',
    label: 'Cashiers',
    title: 'A fast counter, and nothing else in the way',
    body: 'Cashiers open the POS and get to work. They see their own session and sales, not your purchase prices or margins.',
    bullets: ['Barcode, scale and quick search', 'Split tender and returns', 'Opening and closing cash for the session'],
    img: '/landing/pos.jpg',
    url: 'truerp.co.in/pos',
  },
  {
    id: 'owner',
    label: 'Owners',
    title: 'The whole business on one screen',
    body: 'Sales, collections, dues and best sellers for every outlet, updated as bills are saved. Check in from anywhere.',
    bullets: ['Live dashboard across outlets', 'Who owes you, ranked by days overdue', 'An audit log of who changed what'],
    img: '/landing/dashboard.jpg',
    url: 'truerp.co.in/dashboard',
  },
  {
    id: 'accountant',
    label: 'Accountants',
    title: 'Books your CA can file from',
    body: 'Double-entry accounts kept up to date by every bill, with GST summaries and statements ready to export.',
    bullets: ['GSTR-1, 2, 3B and HSN summaries', 'Trial balance, P&L and balance sheet', 'Excel, CSV and PDF exports'],
    img: '/landing/reports.jpg',
    url: 'truerp.co.in/reports',
  },
  {
    id: 'manager',
    label: 'Store managers',
    title: 'Stock, staff and stores under control',
    body: 'Receive purchases, move stock between godowns, mark attendance and keep an eye on low stock before it runs out.',
    bullets: ['Purchases, transfers and adjustments', 'Attendance and payroll', 'Low-stock alerts per store'],
    img: '/landing/inventory.jpg',
    url: 'truerp.co.in/inventory',
  },
]

/* Industry picker: the modules each trade tends to switch on. */
export const INDUSTRY_MODULES: Record<string, string[]> = {
  'Grocery & supermarkets': ['POS with barcode & scale', 'Loyalty points', 'Low-stock alerts', 'Thermal receipts'],
  'Pharmacy & medical': ['Batch & expiry tracking', 'HSN-ready invoices', 'Supplier ledgers', 'Purchase returns'],
  'Electronics & mobiles': ['Serial numbers', 'Split tender', 'Warranty details on bills', 'Customer history'],
  'Apparel & footwear': ['Size & colour variants', 'Barcode labels', 'Exchanges & returns', 'Loyalty campaigns'],
  'Wholesale & distribution': ['Multiple godowns', 'B2B ordering shop', 'e-Way bills', 'Credit limits & aging'],
  'Hardware & auto parts': ['Fast item search', 'Units & conversions', 'Estimates to invoices', 'Supplier purchases'],
  'Multi-outlet chains': ['Stores & warehouses', 'Stock transfers', 'Role-based staff access', 'Outlet-wise reports'],
  'Service businesses': ['Quotations', 'GST invoices', 'Payment tracking', 'Expenses'],
}

/* Offline demo: the counter app keeps billing when the internet drops. */
export const OFFLINE_BILLS = [
  { no: 'INV-2201', amt: '₹860' },
  { no: 'INV-2202', amt: '₹1,240' },
  { no: 'INV-2203', amt: '₹315' },
  { no: 'INV-2204', amt: '₹2,075' },
]
