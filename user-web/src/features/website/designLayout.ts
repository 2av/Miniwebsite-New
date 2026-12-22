export type DesignSection = { id: string; on: boolean }

export type DesignLayout = {
  nav: string[]
  sections: DesignSection[]
}

type NavOption = {
  id: string
  label: string
  short: string
  icon: string
  href: string
  fixed?: boolean
}

type SectionDef = {
  id: string
  label: string
  icon: string
  target: string
  fixed?: boolean
}

export const NAV_OPTIONS: NavOption[] = [
  { id: 'home', label: 'Home', short: 'Home', icon: 'fa-home', href: '#mw-hero', fixed: true },
  { id: 'services', label: 'Services', short: 'Services', icon: 'fa-concierge-bell', href: '#mw-services' },
  { id: 'offers', label: 'Offers', short: 'Offers', icon: 'fa-tags', href: '#mw-offers' },
  { id: 'shop', label: 'Shop', short: 'Shop', icon: 'fa-store', href: '#mw-products' },
  { id: 'gallery', label: 'Gallery', short: 'Gallery', icon: 'fa-images', href: '#mw-gallery' },
  { id: 'appointment', label: 'Appointment', short: 'Book', icon: 'fa-calendar-check', href: '#mw-appointment' },
  { id: 'about', label: 'About', short: 'About', icon: 'fa-info-circle', href: '#mw-about' },
  { id: 'videos', label: 'Videos', short: 'Videos', icon: 'fa-play-circle', href: '#mw-videos' },
  { id: 'contact', label: 'Contact', short: 'Contact', icon: 'fa-phone', href: '#mw-contact' },
]

export const SECTION_DEFS: SectionDef[] = [
  { id: 'hero', label: 'Hero Section (Banner / Intro)', icon: 'fa-image', fixed: true, target: '#mw-hero' },
  { id: 'about', label: 'Business Intro (About Us)', icon: 'fa-align-left', target: '#mw-about' },
  { id: 'actions', label: 'Quick Action Grid (Call, WhatsApp, Direction, etc.)', icon: 'fa-th-large', fixed: true, target: '#mw-contact' },
  { id: 'services', label: 'Services Section', icon: 'fa-concierge-bell', target: '#mw-services' },
  { id: 'products', label: 'Products Section', icon: 'fa-cube', target: '#mw-products' },
  { id: 'offers', label: 'Special Offers Section', icon: 'fa-tag', target: '#mw-offers' },
  { id: 'appointment', label: 'Appointment Booking Section', icon: 'fa-calendar', target: '#mw-appointment' },
  { id: 'videos', label: 'Video Section', icon: 'fa-video-camera', target: '#mw-videos' },
  { id: 'gallery', label: 'Image Gallery', icon: 'fa-picture-o', target: '#mw-gallery' },
  { id: 'info', label: 'Business Information (Address, Hours, etc.)', icon: 'fa-info-circle', fixed: true, target: '#mw-hours' },
  { id: 'social', label: 'Social Links Section', icon: 'fa-share-alt', target: '#mw-social' },
  { id: 'payment', label: 'Payment QR Section (UPI)', icon: 'fa-qrcode', target: '#mw-pay' },
  { id: 'share', label: 'QR Share Section (Share this profile QR)', icon: 'fa-qrcode', fixed: true, target: '#mw-share' },
  { id: 'footer', label: 'Footer (Business credits, etc.)', icon: 'fa-window-minimize', fixed: true, target: '.mw-footer' },
]

const DEFAULT_NAV = ['home', 'services', 'offers', 'shop', 'gallery', 'appointment']

function storageKey(cardId: number) {
  return `mw-design:${cardId}`
}

export function defaultDesignLayout(): DesignLayout {
  return {
    nav: [...DEFAULT_NAV],
    sections: SECTION_DEFS.map((section) => ({ id: section.id, on: true })),
  }
}

export function parseDesignLayout(raw: unknown): DesignLayout | null {
  if (raw == null || raw === '') return null
  try {
    const parsed = typeof raw === 'string' ? (JSON.parse(raw) as Partial<DesignLayout>) : (raw as Partial<DesignLayout>)
    if (!parsed || typeof parsed !== 'object') return null
    return normalizeDesignLayout(parsed)
  } catch {
    return null
  }
}

export function readDesignLayout(cardId: number): DesignLayout | null {
  try {
    const raw = localStorage.getItem(storageKey(cardId))
    if (!raw) return null
    return parseDesignLayout(raw)
  } catch {
    return null
  }
}

export function resolveDesignLayout(cardId: number | undefined, remote: unknown): DesignLayout | null {
  return parseDesignLayout(remote) ?? (cardId && cardId > 0 ? readDesignLayout(cardId) : null)
}

export function writeDesignLayout(cardId: number, layout: DesignLayout) {
  localStorage.setItem(storageKey(cardId), JSON.stringify(normalizeDesignLayout(layout)))
}

export function normalizeDesignLayout(parsed: Partial<DesignLayout>): DesignLayout {
  const knownNav = new Set(NAV_OPTIONS.map((item) => item.id))
  const picked = (Array.isArray(parsed.nav) ? parsed.nav : DEFAULT_NAV).filter((id) => knownNav.has(id))
  const nav = ['home', ...picked.filter((id) => id !== 'home')].slice(0, 6)
  const saved = Array.isArray(parsed.sections) ? parsed.sections : []
  const byId = new Map(saved.map((section) => [section.id, section.on !== false]))
  const rows = SECTION_DEFS.map((section) => ({
    id: section.id,
    on: section.fixed ? true : byId.has(section.id) ? Boolean(byId.get(section.id)) : true,
  }))
  const ordered: DesignSection[] = []
  for (const section of saved) {
    const row = rows.find((item) => item.id === section.id)
    if (row && !ordered.some((item) => item.id === row.id)) ordered.push(row)
  }
  for (const row of rows) {
    if (!ordered.some((item) => item.id === row.id)) ordered.push(row)
  }
  return { nav, sections: ordered }
}

export function designLayoutCss(layout: DesignLayout) {
  const rules = ['.app-container.mw-design-ordered { display: flex; flex-direction: column; }']
  layout.sections.forEach((section, index) => {
    const def = SECTION_DEFS.find((item) => item.id === section.id)
    if (!def) return
    rules.push(`.app-container.mw-design-ordered ${def.target} { order: ${index}; }`)
    if (!section.on && !def.fixed) {
      rules.push(`${def.target} { display: none !important; }`)
    }
  })
  return rules.join('\n')
}

export function navChoices(ids: string[]) {
  const selected = new Set(ids)
  return NAV_OPTIONS.filter((item) => selected.has(item.id))
}
