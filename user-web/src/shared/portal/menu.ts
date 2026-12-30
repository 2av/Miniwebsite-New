export type PortalFlags = {
  collaborationEnabled: boolean
  saleskitEnabled: boolean
  influencer: boolean
  mwPaid: boolean
}

/** Role prefix from `roles.Prefix`. SBPU menu is dashboard-only until it is confirmed. */
export type UserTypePrefix = 'SBU' | 'SBPU' | 'FRP' | 'DMP' | 'PSP' | 'SMP' | 'FST' | 'FSP'

export type PortalFeature =
  | 'dashboard'
  | 'referral'
  | 'sales'
  | 'verification'
  | 'tax-invoice'
  | 'customers'
  | 'marketing'
  | 'id-card'
  | 'appointments'

export type PortalMenuItem = {
  id: string
  label: string
  icon: string
  url: string
  locked?: boolean
  lockTitle?: string
  children?: PortalMenuItem[]
}

const ITEMS: Record<PortalFeature, PortalMenuItem> = {
  dashboard: { id: 'dashboard', label: 'Dashboard', icon: 'fa-line-chart', url: '/dashboard' },
  referral: { id: 'referral', label: 'Referral Details', icon: 'fa-share-alt', url: '/referral' },
  sales: { id: 'sales', label: 'Sales Details', icon: 'fa-bar-chart', url: '/referral' },
  verification: {
    id: 'verification',
    label: 'Document Verification',
    icon: 'fa-check-square-o',
    url: '/verification',
  },
  'tax-invoice': {
    id: 'tax-invoice',
    label: 'Billing & Invoices',
    icon: 'fa-file-text-o',
    url: '/tax-invoice',
  },
  customers: { id: 'customers', label: 'Customer Manager', icon: 'fa-users', url: '/customer-manager' },
  appointments: { id: 'appointments', label: 'Appointment', icon: 'fa-calendar-check-o', url: '/appointments' },
  marketing: { id: 'marketing', label: 'Marketing Resources', icon: 'fa-bullhorn', url: '/kit' },
  'id-card': { id: 'id-card', label: 'ID Card', icon: 'fa-id-card', url: '/id-card' },
}

const PARTNER_MENU: PortalFeature[] = [
  'dashboard',
  'tax-invoice',
  'verification',
  'referral',
  'customers',
  'appointments',
  'id-card',
  'marketing',
]

const PARTNER_MENU_WITHOUT_ID_CARD: PortalFeature[] = [
  'dashboard',
  'tax-invoice',
  'verification',
  'referral',
  'customers',
  'appointments',
  'marketing',
]

/**
 * Single place to add or remove a menu item for a user type.
 * Must stay aligned with `PortalMenu.cs`.
 */
const MENU_BY_PREFIX: Record<UserTypePrefix, PortalFeature[]> = {
  SBU: ['dashboard', 'tax-invoice', 'verification', 'referral', 'customers', 'appointments', 'marketing'],
  SBPU: ['dashboard', 'appointments'],
  FRP: PARTNER_MENU,
  DMP: PARTNER_MENU_WITHOUT_ID_CARD,
  PSP: PARTNER_MENU_WITHOUT_ID_CARD,
  SMP: PARTNER_MENU_WITHOUT_ID_CARD,
  FSP: PARTNER_MENU,
  FST: ['dashboard', 'verification', 'sales', 'customers', 'appointments', 'id-card', 'marketing'],
}

export function normalizeRolePrefix(prefix?: string | null): UserTypePrefix | null {
  const value = (prefix || '').trim().toUpperCase()
  return value in MENU_BY_PREFIX ? (value as UserTypePrefix) : null
}

export type OnboardingGate = {
  stage?: string | null
  documentVerificationEligibleAt?: string | null
}

const STAGE_GATED = new Set<UserTypePrefix>(['SBU', 'DMP', 'FSP', 'PSP', 'FRP', 'SMP', 'FST'])

const LOCK_UNTIL_APPROVED: Record<UserTypePrefix, PortalFeature[]> = {
  SBU: ['referral', 'customers', 'marketing'],
  SBPU: [],
  FRP: ['referral', 'customers', 'id-card', 'marketing'],
  DMP: ['referral', 'customers', 'marketing'],
  PSP: ['referral', 'customers', 'marketing'],
  SMP: ['referral', 'customers', 'marketing'],
  FSP: ['referral', 'customers', 'id-card', 'marketing'],
  FST: ['sales', 'customers', 'id-card', 'marketing'],
}

function documentsApproved(stage: string) {
  return stage === 'Approved' || stage === 'Ready to sell'
}

function sbuLaterMenuVisible(gate?: OnboardingGate | null) {
  const stage = (gate?.stage || 'Ready to sell').trim()
  if (
    stage === 'Document verification' ||
    stage === 'Waiting for review' ||
    documentsApproved(stage)
  )
    return true
  if (!gate?.documentVerificationEligibleAt) return false
  const at = Date.parse(gate.documentVerificationEligibleAt)
  return !Number.isNaN(at) && Date.now() >= at
}

function documentVerificationVisible(prefix: UserTypePrefix, gate?: OnboardingGate | null) {
  if (!MENU_BY_PREFIX[prefix].includes('verification')) return false
  if (prefix !== 'SBU') return true
  return sbuLaterMenuVisible(gate)
}

function sbuMenuItemVisible(id: PortalFeature, gate?: OnboardingGate | null) {
  if (id === 'dashboard' || id === 'tax-invoice' || id === 'appointments') return true
  return sbuLaterMenuVisible(gate)
}

function alwaysOpen(prefix: UserTypePrefix, feature: PortalFeature) {
  if (feature === 'dashboard' || feature === 'verification' || feature === 'appointments') return true
  return feature === 'tax-invoice' && prefix !== 'FST'
}

export function portalFeaturesFor(prefix?: string | null, gate?: OnboardingGate | null): PortalFeature[] {
  const key = normalizeRolePrefix(prefix)
  const catalog = key ? MENU_BY_PREFIX[key] : (['dashboard'] as PortalFeature[])
  if (!key || !STAGE_GATED.has(key)) return catalog
  const stage = (gate?.stage || 'Ready to sell').trim()
  const approved = documentsApproved(stage)
  return catalog.filter((feature) => {
    if (feature === 'verification' && !documentVerificationVisible(key, gate)) return false
    return alwaysOpen(key, feature) || approved
  })
}

export function hasPortalFeature(
  prefix: string | null | undefined,
  feature: PortalFeature,
  gate?: OnboardingGate | null,
) {
  return portalFeaturesFor(prefix, gate).includes(feature)
}

export function getPortalMenu(prefix?: string | null, gate?: OnboardingGate | null): PortalMenuItem[] {
  const key = normalizeRolePrefix(prefix)
  if (!key) return portalFeaturesFor(prefix, gate).map((id) => ITEMS[id])

  const stage = (gate?.stage || 'Ready to sell').trim()
  const approved = !STAGE_GATED.has(key) || documentsApproved(stage)
  const locked = new Set(approved ? [] : LOCK_UNTIL_APPROVED[key])
  const items = MENU_BY_PREFIX[key]
    .filter((id) => (key === 'SBU' ? sbuMenuItemVisible(id, gate) : id !== 'verification' || documentVerificationVisible(key, gate)))
    .map((id) => ({
      ...ITEMS[id],
      locked: locked.has(id),
      lockTitle: locked.has(id) ? 'Unlocks after document verification is approved.' : undefined,
    }))
  return withSbuCustomerSplit(items, prefix)
}

/** After Customer Manager unlocks, ShareBizz users see the two customer lists. */
function withSbuCustomerSplit(items: PortalMenuItem[], prefix?: string | null): PortalMenuItem[] {
  if (normalizeRolePrefix(prefix) !== 'SBU') return items
  return items.map((item) => {
    if (item.id !== 'customers' || item.locked) return item
    return {
      ...item,
      children: [
        {
          id: 'business-customers',
          label: 'My Business Customers',
          icon: 'fa-building',
          url: '/customer-manager/business',
        },
        {
          id: 'referral-customers',
          label: 'My Referral Customers',
          icon: 'fa-user-plus',
          url: '/customer-manager/referral',
        },
      ],
    }
  })
}

/** Account pages stay available. DB Profile pages are allowed in canAccessPortalPath. */
function isOpenPortalPath(pathname: string) {
  return pathname === '/change-password'
}

function pathFeature(pathname: string): PortalFeature | 'referral-area' | null {
  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) return 'dashboard'
  if (pathname === '/referral' || pathname.startsWith('/referral/') || pathname === '/collaboration')
    return 'referral-area'
  if (pathname === '/verification' || pathname.startsWith('/verification/')) return 'verification'
  if (pathname === '/tax-invoice' || pathname.startsWith('/tax-invoice/')) return 'tax-invoice'
  if (
    pathname === '/customer-manager' ||
    pathname.startsWith('/customer-manager/') ||
    pathname === '/customer-tracker' ||
    pathname === '/grow-with-mw'
  )
    return 'customers'
  if (pathname === '/kit' || pathname.startsWith('/kit/')) return 'marketing'
  if (pathname === '/id-card' || pathname === '/idcard') return 'id-card'
  if (pathname === '/appointments' || pathname.startsWith('/appointments/')) return 'appointments'
  return null
}

/** True when this user type may open the path. Unknown portal paths are closed. */
export function canAccessPortalPath(
  prefix: string | null | undefined,
  pathname: string,
  gate?: OnboardingGate | null,
) {
  if (isOpenPortalPath(pathname)) return true
  if (pathname === '/website' || pathname.startsWith('/website/')) return true
  const feature = pathFeature(pathname)
  if (!feature) return false
  if (pathname === '/customer-manager/referral' || pathname.startsWith('/customer-manager/referral/'))
    return normalizeRolePrefix(prefix) === 'SBU' && hasPortalFeature(prefix, 'customers', gate)
  if (feature === 'referral-area')
    return hasPortalFeature(prefix, 'referral', gate) || hasPortalFeature(prefix, 'sales', gate)
  return hasPortalFeature(prefix, feature, gate)
}

/** Sidebar item for website builder (mirrors menu_config.json website_menu_items + PHP extras). */
export type WebsiteNavItem = {
  id: string
  label: string
  icon: string
  url: string
  locked?: boolean
  external?: boolean
  separatorBefore?: boolean
}

const WEBSITE_CORE: Omit<WebsiteNavItem, 'url' | 'locked'>[] = [
  { id: 'ws_dashboard', label: 'Dashboard', icon: 'tachometer' },
  { id: 'ws_business_name', label: 'Business Name', icon: 'edit', separatorBefore: true },
  { id: 'ws_select_theme', label: 'Select Theme', icon: 'paint-brush' },
  { id: 'ws_edit_profile', label: 'Edit Profile', icon: 'edit' },
]

const STEP_PATH: Record<string, string> = {
  ws_dashboard: '/dashboard',
  ws_business_name: '/website/business-name',
  ws_select_theme: '/website/select-theme',
  ws_edit_profile: '/website/edit',
}

/**
 * Same menu PHP shows when $current_dir === 'website'.
 * Steps after Business Name lock until cardId exists; Preview locks until slug exists.
 */
export function getWebsiteBuilderMenu(
  cardId: number | null,
  flags: PortalFlags,
  cardSlug?: string | null,
): WebsiteNavItem[] {
  const q = cardId ? `?card_number=${cardId}` : ''
  const lockAfterBusiness = !cardId
  let pastBusiness = false

  const items: WebsiteNavItem[] = WEBSITE_CORE.map((raw) => {
    if (raw.id === 'ws_business_name') pastBusiness = true
    const path = STEP_PATH[raw.id] || '/'
    const isDash = raw.id === 'ws_dashboard'
    return {
      ...raw,
      url: isDash ? path : `${path}${q}`,
      locked: pastBusiness && raw.id !== 'ws_business_name' && lockAfterBusiness,
    }
  })

  if (flags.collaborationEnabled) {
    items.push({
      id: 'ws_collaboration',
      label: 'Collaboration Details',
      icon: 'exchange',
      url: '/collaboration',
    })
  }
  if (flags.saleskitEnabled && !flags.collaborationEnabled) {
    items.push({ id: 'ws_sales_kit', label: 'Sales Kit', icon: 'folder-open', url: '/kit' })
  }
  if (flags.collaborationEnabled) {
    items.push({ id: 'ws_marketing_kit', label: 'Marketing Kit', icon: 'bullhorn', url: '/kit' })
  }

  const slug = (cardSlug || '').trim()
  items.push({
    id: 'ws_preview',
    label: 'Preview',
    icon: 'external-link',
    url: slug ? `/n/${encodeURIComponent(slug)}` : '#',
    external: true,
    separatorBefore: true,
    locked: lockAfterBusiness || !slug,
  })

  return items
}
