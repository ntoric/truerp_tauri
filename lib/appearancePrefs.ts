/**
 * Layout & readability preferences (text size, corners, density, sidebar,
 * dashboard arrangement). Colour theme and light/dark mode live in
 * colorThemes.ts / themeMode.ts and sync to the server; these prefs are kept
 * per account on this device.
 *
 * Each pref is mirrored onto <html> as a data attribute so plain CSS in
 * globals.css can react without re-rendering the tree.
 */

export const APPEARANCE_STORAGE_KEY = 'truerp-appearance'

export const TEXT_SIZES = ['sm', 'md', 'lg', 'xl'] as const
export const CORNER_STYLES = ['sharp', 'default', 'round'] as const
export const DENSITIES = ['compact', 'comfortable', 'spacious'] as const
export const SIDEBAR_POSITIONS = ['left', 'right'] as const
/** expanded = fixed open · icons = collapsed rail that expands on hover · collapsed = icon rail only. */
export const SIDEBAR_STYLES = ['expanded', 'icons', 'collapsed'] as const
export const CONTENT_WIDTHS = ['full', 'boxed'] as const
export const SIDEBAR_DESIGNS = ['gradient', 'surface', 'docked', 'docked-gradient', 'ink', 'floating-icons'] as const
export const BOTTOMBAR_DESIGNS = ['glass', 'surface', 'docked', 'gradient', 'ink'] as const
export const BOTTOMBAR_SIZES = ['compact', 'standard', 'comfortable'] as const
export const TOPBAR_DESIGNS = ['floating', 'minimal', 'docked', 'glass', 'gradient', 'ink'] as const
export const CARD_STYLES = ['shadow', 'border', 'flat', 'glass'] as const
export const TABLE_STYLES = ['clean', 'tint', 'brand', 'airy'] as const
export const TAB_STYLES = ['adaptive', 'underline', 'pills', 'filled', 'cards', 'chips'] as const
export const TAB_SIZES = ['compact', 'standard', 'spacious'] as const
export const EMPTY_STYLES = ['illustrated', 'dashed', 'tint', 'minimal'] as const
export const EMPTY_ALIGNS = ['center', 'left'] as const
export const BUTTON_SIZES = ['sm', 'md', 'lg'] as const
export const TOAST_STYLES = ['surface', 'ink', 'glass', 'accent'] as const
export const TOAST_POSITIONS = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const

export type TextSize = (typeof TEXT_SIZES)[number]
export type CornerStyle = (typeof CORNER_STYLES)[number]
export type Density = (typeof DENSITIES)[number]
export type SidebarPosition = (typeof SIDEBAR_POSITIONS)[number]
export type SidebarStyle = (typeof SIDEBAR_STYLES)[number]
export type ContentWidth = (typeof CONTENT_WIDTHS)[number]
export type SidebarDesign = (typeof SIDEBAR_DESIGNS)[number]
export type TopbarDesign = (typeof TOPBAR_DESIGNS)[number]
export type BottombarDesign = (typeof BOTTOMBAR_DESIGNS)[number]
export type BottombarSize = (typeof BOTTOMBAR_SIZES)[number]
export type CardStyle = (typeof CARD_STYLES)[number]
export type TableStyle = (typeof TABLE_STYLES)[number]
export type TabStyle = (typeof TAB_STYLES)[number]
export type TabSize = (typeof TAB_SIZES)[number]
export type EmptyStyle = (typeof EMPTY_STYLES)[number]
export type EmptyAlign = (typeof EMPTY_ALIGNS)[number]
export type ButtonSize = (typeof BUTTON_SIZES)[number]
export type ToastStyle = (typeof TOAST_STYLES)[number]
export type ToastPosition = (typeof TOAST_POSITIONS)[number]

/** Fine type & icon sizes in px. Applied as rem so the overall Text size still scales them. */
export interface TypeScale {
  heading: number
  subheading: number
  body: number
  caption: number
  icon: number
}

export const TYPE_SCALE_LIMITS: Record<keyof TypeScale, { min: number; max: number; label: string; hint: string }> = {
  heading: { min: 20, max: 32, label: 'Headings', hint: 'Page and section titles' },
  subheading: { min: 15, max: 22, label: 'Subheadings', hint: 'Card and panel titles' },
  body: { min: 12, max: 16, label: 'Paragraphs & body', hint: 'Tables, forms and most text' },
  caption: { min: 10, max: 14, label: 'Captions & labels', hint: 'Hints, badges and column headers' },
  icon: { min: 16, max: 26, label: 'Navigation icons', hint: 'Sidebar menu icons' },
}

export const DEFAULT_TYPE_SCALE: TypeScale = { heading: 24, subheading: 18, body: 14, caption: 12, icon: 22 }

export const DASHBOARD_PANEL_IDS = ['overview', 'kpis', 'trends', 'cashflow', 'leaders'] as const
export type DashboardPanelId = (typeof DASHBOARD_PANEL_IDS)[number]

export const DASHBOARD_PANELS: Record<DashboardPanelId, { label: string; description: string }> = {
  overview: { label: 'Greeting & receivables', description: 'Period sales, quick actions and money to collect' },
  kpis: { label: 'Key metrics', description: 'Invoices, average invoice value, cash flow, net position' },
  trends: { label: 'Sales trend & invoice status', description: 'Trend chart and paid / unpaid split' },
  cashflow: { label: 'Cash flow & payment modes', description: 'Money in and out, and how customers pay' },
  leaders: { label: 'Top debtors, products & customers', description: 'Who owes you, best sellers and best customers' },
}

export interface DashboardPanelPref {
  id: DashboardPanelId
  visible: boolean
}

export interface AppearancePrefs {
  textSize: TextSize
  corners: CornerStyle
  density: Density
  sidebarPosition: SidebarPosition
  sidebarStyle: SidebarStyle
  sidebarDesign: SidebarDesign
  topbarDesign: TopbarDesign
  topbarSticky: boolean
  topbarSearch: boolean
  topbarThemeToggle: boolean
  bottombarDesign: BottombarDesign
  bottombarSize: BottombarSize
  /** Phones always keep the bar (it carries navigation). */
  bottombarDesktop: boolean
  bottombarLabels: boolean
  bottombarNavButtons: boolean
  bottombarSupport: boolean
  bottombarShortcuts: boolean
  contentWidth: ContentWidth
  highContrast: boolean
  cardStyle: CardStyle
  tableStyle: TableStyle
  stripedRows: boolean
  tableGridlines: boolean
  tabStyle: TabStyle
  tabSize: TabSize
  tabFullWidth: boolean
  emptyStyle: EmptyStyle
  emptyAlign: EmptyAlign
  emptyIcon: boolean
  emptyAction: boolean
  buttonSize: ButtonSize
  typeScale: TypeScale
  toastStyle: ToastStyle
  toastPosition: ToastPosition
  /** Auto-dismiss in ms (2000–8000). */
  toastDuration: number
  toastProgress: boolean
  reduceMotion: boolean
  /** Stat cards at the top of list pages start expanded. */
  expandStats: boolean
  dashboard: {
    quickActions: boolean
    panels: DashboardPanelPref[]
  }
}

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  textSize: 'md',
  corners: 'default',
  density: 'comfortable',
  sidebarPosition: 'left',
  sidebarStyle: 'icons',
  sidebarDesign: 'gradient',
  topbarDesign: 'floating',
  topbarSticky: true,
  topbarSearch: true,
  topbarThemeToggle: true,
  bottombarDesign: 'glass',
  bottombarSize: 'standard',
  bottombarDesktop: true,
  bottombarLabels: false,
  bottombarNavButtons: true,
  bottombarSupport: true,
  bottombarShortcuts: true,
  contentWidth: 'full',
  highContrast: false,
  cardStyle: 'shadow',
  tableStyle: 'clean',
  stripedRows: false,
  tableGridlines: false,
  tabStyle: 'adaptive',
  tabSize: 'standard',
  tabFullWidth: false,
  emptyStyle: 'illustrated',
  emptyAlign: 'center',
  emptyIcon: true,
  emptyAction: true,
  buttonSize: 'md',
  typeScale: DEFAULT_TYPE_SCALE,
  toastStyle: 'surface',
  toastPosition: 'top-right',
  toastDuration: 5000,
  toastProgress: false,
  reduceMotion: false,
  expandStats: false,
  dashboard: {
    quickActions: true,
    panels: DASHBOARD_PANEL_IDS.map((id) => ({ id, visible: true })),
  },
}

function pick<T extends string>(allowed: readonly T[], value: unknown, fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function num(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback
}

function normalizeTypeScale(value: unknown): TypeScale {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof TypeScale, unknown>>
  const out = { ...DEFAULT_TYPE_SCALE }
  for (const key of Object.keys(TYPE_SCALE_LIMITS) as (keyof TypeScale)[]) {
    const { min, max } = TYPE_SCALE_LIMITS[key]
    out[key] = num(v[key], min, max, DEFAULT_TYPE_SCALE[key])
  }
  return out
}

/** Keeps saved order, drops unknown ids, appends panels added in later releases. */
function normalizePanels(value: unknown): DashboardPanelPref[] {
  const seen = new Set<DashboardPanelId>()
  const panels: DashboardPanelPref[] = []
  if (Array.isArray(value)) {
    for (const entry of value) {
      const id = pick(DASHBOARD_PANEL_IDS, (entry as DashboardPanelPref | null)?.id, 'overview')
      if ((entry as DashboardPanelPref | null)?.id !== id || seen.has(id)) continue
      seen.add(id)
      panels.push({ id, visible: bool((entry as DashboardPanelPref).visible, true) })
    }
  }
  for (const id of DASHBOARD_PANEL_IDS) {
    if (!seen.has(id)) panels.push({ id, visible: true })
  }
  return panels
}

export function normalizeAppearance(raw: unknown): AppearancePrefs {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof AppearancePrefs, unknown>>
  const d = DEFAULT_APPEARANCE
  const dash = (v.dashboard && typeof v.dashboard === 'object' ? v.dashboard : {}) as Partial<
    Record<'quickActions' | 'panels', unknown>
  >
  return {
    textSize: pick(TEXT_SIZES, v.textSize, d.textSize),
    corners: pick(CORNER_STYLES, v.corners, d.corners),
    density: pick(DENSITIES, v.density, d.density),
    sidebarPosition: pick(SIDEBAR_POSITIONS, v.sidebarPosition, d.sidebarPosition),
    sidebarStyle: pick(SIDEBAR_STYLES, v.sidebarStyle, d.sidebarStyle),
    sidebarDesign: pick(SIDEBAR_DESIGNS, v.sidebarDesign, d.sidebarDesign),
    topbarDesign: pick(TOPBAR_DESIGNS, v.topbarDesign, d.topbarDesign),
    topbarSticky: bool(v.topbarSticky, d.topbarSticky),
    topbarSearch: bool(v.topbarSearch, d.topbarSearch),
    topbarThemeToggle: bool(v.topbarThemeToggle, d.topbarThemeToggle),
    bottombarDesign: pick(BOTTOMBAR_DESIGNS, v.bottombarDesign, d.bottombarDesign),
    bottombarSize: pick(BOTTOMBAR_SIZES, v.bottombarSize, d.bottombarSize),
    bottombarDesktop: bool(v.bottombarDesktop, d.bottombarDesktop),
    bottombarLabels: bool(v.bottombarLabels, d.bottombarLabels),
    bottombarNavButtons: bool(v.bottombarNavButtons, d.bottombarNavButtons),
    bottombarSupport: bool(v.bottombarSupport, d.bottombarSupport),
    bottombarShortcuts: bool(v.bottombarShortcuts, d.bottombarShortcuts),
    contentWidth: pick(CONTENT_WIDTHS, v.contentWidth, d.contentWidth),
    highContrast: bool(v.highContrast, d.highContrast),
    cardStyle: pick(CARD_STYLES, v.cardStyle, d.cardStyle),
    tableStyle: pick(TABLE_STYLES, v.tableStyle, d.tableStyle),
    stripedRows: bool(v.stripedRows, d.stripedRows),
    tableGridlines: bool(v.tableGridlines, d.tableGridlines),
    tabStyle: pick(TAB_STYLES, v.tabStyle, d.tabStyle),
    tabSize: pick(TAB_SIZES, v.tabSize, d.tabSize),
    tabFullWidth: bool(v.tabFullWidth, d.tabFullWidth),
    emptyStyle: pick(EMPTY_STYLES, v.emptyStyle, d.emptyStyle),
    emptyAlign: pick(EMPTY_ALIGNS, v.emptyAlign, d.emptyAlign),
    emptyIcon: bool(v.emptyIcon, d.emptyIcon),
    emptyAction: bool(v.emptyAction, d.emptyAction),
    buttonSize: pick(BUTTON_SIZES, v.buttonSize, d.buttonSize),
    typeScale: normalizeTypeScale(v.typeScale),
    toastStyle: pick(TOAST_STYLES, v.toastStyle, d.toastStyle),
    toastPosition: pick(TOAST_POSITIONS, v.toastPosition, d.toastPosition),
    toastDuration: num(v.toastDuration, 2000, 8000, d.toastDuration),
    toastProgress: bool(v.toastProgress, d.toastProgress),
    reduceMotion: bool(v.reduceMotion, d.reduceMotion),
    expandStats: bool(v.expandStats, d.expandStats),
    dashboard: {
      quickActions: bool(dash.quickActions, d.dashboard.quickActions),
      panels: normalizePanels(dash.panels),
    },
  }
}

/** Data attributes on <html>; globals.css keys off these. */
export function appearanceAttributes(prefs: AppearancePrefs): Record<string, string> {
  return {
    'data-text-size': prefs.textSize,
    'data-corners': prefs.corners,
    'data-density': prefs.density,
    'data-sidebar-position': prefs.sidebarPosition,
    'data-sidebar-style': prefs.sidebarStyle,
    'data-content-width': prefs.contentWidth,
    'data-sidebar-design': prefs.sidebarDesign,
    'data-topbar-design': prefs.topbarDesign,
    'data-bottombar-size': prefs.bottombarSize,
    'data-bottombar-desktop': String(prefs.bottombarDesktop),
    'data-contrast': prefs.highContrast ? 'high' : 'normal',
    'data-card-style': prefs.cardStyle,
    'data-table-style': prefs.tableStyle,
    'data-striped': String(prefs.stripedRows),
    'data-gridlines': String(prefs.tableGridlines),
    'data-tab-style': prefs.tabStyle,
    'data-tab-size': prefs.tabSize,
    'data-tab-full': String(prefs.tabFullWidth),
    'data-empty-style': prefs.emptyStyle,
    'data-empty-align': prefs.emptyAlign,
    'data-empty-icon': String(prefs.emptyIcon),
    'data-empty-action': String(prefs.emptyAction),
    'data-button-size': prefs.buttonSize,
    'data-toast-style': prefs.toastStyle,
    'data-toast-progress': String(prefs.toastProgress),
    'data-reduce-motion': String(prefs.reduceMotion),
  }
}

/** px → rem custom properties; globals.css + tailwind.config.ts read these. */
export function appearanceVariables(prefs: AppearancePrefs): Record<string, string> {
  const rem = (px: number) => `${px / 16}rem`
  const t = prefs.typeScale
  return {
    '--fs-heading': rem(t.heading),
    '--fs-subheading': rem(t.subheading),
    '--fs-body': rem(t.body),
    '--fs-caption': rem(t.caption),
    '--nav-icon': rem(t.icon),
  }
}

export function applyAppearanceToDocument(prefs: AppearancePrefs) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  for (const [key, value] of Object.entries(appearanceAttributes(prefs))) {
    root.setAttribute(key, value)
  }
  for (const [key, value] of Object.entries(appearanceVariables(prefs))) {
    root.style.setProperty(key, value)
  }
}

function userKey(userId: string) {
  return `${APPEARANCE_STORAGE_KEY}:${userId}`
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/**
 * Reads this account's prefs; falls back to the device copy (last signed-in
 * account) so the first visit after an upgrade keeps what the bootstrap painted.
 */
export function readStoredAppearance(userId?: string | null): AppearancePrefs | null {
  if (typeof window === 'undefined') return null
  const raw = (userId ? readJson(userKey(userId)) : null) ?? readJson(APPEARANCE_STORAGE_KEY)
  return raw ? normalizeAppearance(raw) : null
}

export function persistAppearance(prefs: AppearancePrefs, userId?: string | null) {
  applyAppearanceToDocument(prefs)
  if (typeof window === 'undefined') return
  try {
    const json = JSON.stringify(prefs)
    localStorage.setItem(APPEARANCE_STORAGE_KEY, json)
    if (userId) localStorage.setItem(userKey(userId), json)
  } catch {
    // Storage full or blocked — prefs still apply for this session.
  }
}

/**
 * Runs before hydration so layout prefs never flash. Kept dependency-free:
 * it re-implements appearanceAttributes/appearanceVariables over raw JSON,
 * and falls back to defaults for keys older saves don't have.
 */
export const APPEARANCE_BOOTSTRAP_SCRIPT = `(function(){try{var raw=localStorage.getItem('${APPEARANCE_STORAGE_KEY}');if(!raw)return;var p=JSON.parse(raw)||{};var r=document.documentElement;var m=${JSON.stringify(
  {
    textSize: 'data-text-size',
    corners: 'data-corners',
    density: 'data-density',
    sidebarPosition: 'data-sidebar-position',
    sidebarStyle: 'data-sidebar-style',
    contentWidth: 'data-content-width',
    sidebarDesign: 'data-sidebar-design',
    topbarDesign: 'data-topbar-design',
    bottombarSize: 'data-bottombar-size',
    bottombarDesktop: 'data-bottombar-desktop',
    cardStyle: 'data-card-style',
    tableStyle: 'data-table-style',
    stripedRows: 'data-striped',
    tableGridlines: 'data-gridlines',
    tabStyle: 'data-tab-style',
    tabSize: 'data-tab-size',
    tabFullWidth: 'data-tab-full',
    emptyStyle: 'data-empty-style',
    emptyAlign: 'data-empty-align',
    emptyIcon: 'data-empty-icon',
    emptyAction: 'data-empty-action',
    buttonSize: 'data-button-size',
    toastStyle: 'data-toast-style',
    toastProgress: 'data-toast-progress',
    reduceMotion: 'data-reduce-motion',
  }
)};for(var k in m){if(p[k]!==undefined&&p[k]!==null)r.setAttribute(m[k],String(p[k]));}if(p.highContrast)r.setAttribute('data-contrast','high');var t=p.typeScale||{};var v={heading:'--fs-heading',subheading:'--fs-subheading',body:'--fs-body',caption:'--fs-caption',icon:'--nav-icon'};for(var x in v){if(typeof t[x]==='number')r.style.setProperty(v[x],(t[x]/16)+'rem');}}catch(e){}})();`
