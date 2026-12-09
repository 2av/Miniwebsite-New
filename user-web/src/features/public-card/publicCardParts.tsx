import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { useProfileEdit } from '@/features/website/profileEditContext'

export type PublicCardViewer = {
  status?: string
  Status?: string
  message?: string
  Message?: string
  companyLabel?: string
  CompanyLabel?: string
  redirectSlug?: string
  RedirectSlug?: string
  redirectUrl?: string
  RedirectUrl?: string
  expiryDateDisplay?: string
  ExpiryDateDisplay?: string
  card?: PublicCard | null
  Card?: PublicCard | null
}

export type PublicCard = {
  id?: number
  Id?: number
  slug?: string
  Slug?: string
  themeNumber?: number
  ThemeNumber?: number
  themeCssPath?: string
  ThemeCssPath?: string
  layoutCssPath?: string
  LayoutCssPath?: string
  heroName?: string
  HeroName?: string
  primaryCategoryTitle?: string
  PrimaryCategoryTitle?: string
  heroCoverUrl?: string
  HeroCoverUrl?: string
  logoUrl?: string
  LogoUrl?: string
  defaultImageUrl?: string
  DefaultImageUrl?: string
  about?: string
  About?: string
  phone?: string
  Phone?: string
  whatsapp?: string
  Whatsapp?: string
  email?: string
  Email?: string
  location?: string
  Location?: string
  googleDirection?: string
  GoogleDirection?: string
  website?: string
  Website?: string
  shareUrl?: string
  ShareUrl?: string
  gstNumber?: string
  GstNumber?: string
  fullAddress?: string
  FullAddress?: string
  businessHours?: BusinessHour[]
  BusinessHours?: BusinessHour[]
  socialLinks?: SocialLink[]
  SocialLinks?: SocialLink[]
  services?: ServiceItem[]
  Services?: ServiceItem[]
  offers?: OfferItem[]
  Offers?: OfferItem[]
  products?: ProductItem[]
  Products?: ProductItem[]
  galleryUrls?: string[]
  GalleryUrls?: string[]
  videoUrls?: string[]
  VideoUrls?: string[]
  paymentQrs?: PaymentQr[]
  PaymentQrs?: PaymentQr[]
  appointmentBookingEnabled?: boolean
  AppointmentBookingEnabled?: boolean
}

export type BusinessHour = { days?: string; Days?: string; hours?: string; Hours?: string }
export type SocialLink = { icon?: string; Icon?: string; url?: string; Url?: string }
export type ServiceItem = {
  name?: string
  Name?: string
  description?: string
  Description?: string
  imageUrl?: string
  ImageUrl?: string
}
export type OfferItem = {
  title?: string
  Title?: string
  description?: string
  Description?: string
  imageUrl?: string
  ImageUrl?: string
  badge?: string
  Badge?: string
  discountPercentage?: number
  DiscountPercentage?: number
  startDate?: string
  StartDate?: string
  startTime?: string
  StartTime?: string
  endDate?: string
  EndDate?: string
  endTime?: string
  EndTime?: string
}
export type ProductItem = {
  name?: string
  Name?: string
  description?: string
  Description?: string
  imageUrl?: string
  ImageUrl?: string
  mrp?: number
  Mrp?: number
  sellingPrice?: number
  SellingPrice?: number
  priceType?: string
  PriceType?: string
  pricingUnit?: string
  PricingUnit?: string
  ctaText?: string
  CtaText?: string
  categoryLabel?: string
  CategoryLabel?: string
}
export type PaymentQr = {
  label?: string
  Label?: string
  imageDataUrl?: string
  ImageDataUrl?: string
  upi?: string
  Upi?: string
}

export function pick<T>(a: T | undefined, b: T | undefined): T | undefined {
  return a !== undefined && a !== null ? a : b
}

export function ensureLink(href: string, id: string) {
  const existing = document.getElementById(id) as HTMLLinkElement | null
  if (existing) {
    if (existing.getAttribute('href') !== href) existing.setAttribute('href', href)
    return
  }
  const link = document.createElement('link')
  link.id = id
  link.rel = 'stylesheet'
  link.href = href
  document.head.appendChild(link)
}

export function releaseEditorStyles() {
  for (const id of ['mw-card-theme', 'mw-card-layout', 'mw-card-components']) {
    document.getElementById(id)?.remove()
  }
}

export function ensureScript(src: string, id: string): Promise<void> {
  if (document.getElementById(id)) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.id = id
    s.src = src
    s.onload = () => resolve()
    s.onerror = () => reject(new Error(`Failed to load ${src}`))
    document.head.appendChild(s)
  })
}

export function parseVideo(url: string, fallback: string) {
  const u = url.trim()
  const watch = /^https?:\/\//i.test(u) ? u : `https://${u}`
  const yt = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/)
  if (yt) {
    return {
      title: 'YouTube Video',
      thumb: `https://img.youtube.com/vi/${yt[1]}/hqdefault.jpg`,
      playMode: 'iframe' as const,
      embedUrl: `https://www.youtube.com/embed/${yt[1]}?autoplay=1`,
      watchUrl: watch,
    }
  }
  return {
    title: 'Video',
    thumb: fallback,
    playMode: 'external' as const,
    embedUrl: '',
    watchUrl: watch,
  }
}

export function appointmentLink(phone: string, whatsapp: string, email: string) {
  const message = 'Hi, I would like to book an appointment.'
  const wa = whatsapp.replace(/\D/g, '')
  if (wa) return { href: `https://wa.me/${wa}?text=${encodeURIComponent(message)}`, external: true }
  const tel = phone.replace(/[^\d+]/g, '')
  if (tel) return { href: `tel:${tel}`, external: false }
  const mail = email.trim()
  if (mail) {
    return {
      href: `mailto:${mail}?subject=${encodeURIComponent('Appointment request')}&body=${encodeURIComponent(message)}`,
      external: false,
    }
  }
  return null
}

export function absHttp(url: string) {
  const u = url.trim()
  if (!u) return ''
  return /^https?:\/\//i.test(u) ? u : `https://${u}`
}

export const BANNER_OFFSET = 76

export function withUploadVersion(url: string, version: number) {
  if (!url || version <= 0) return url
  return `${url}${url.includes('?') ? '&' : '?'}v=${version}`
}

export function assetPath(url: string) {
  return url.split('?')[0]
}

export function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

export type BannerJump = {
  id: string
  label: string
  present: boolean
  onMissing?: () => void
}

export function EditorBanner({ jumps }: { jumps: BannerJump[] }) {
  const edit = useProfileEdit()
  const [active, setActive] = useState('mw-hero')
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const jumpKey = jumps.map((item) => `${item.id}:${item.present ? 1 : 0}`).join('|')

  useEffect(() => {
    const ids = ['mw-hero', ...jumpKey.split('|').filter(Boolean).map((part) => part.split(':')[0])]
    const onScroll = () => {
      let current = 'mw-hero'
      for (const id of ids) {
        const node = document.getElementById(id)
        if (!node) continue
        if (node.getBoundingClientRect().top <= BANNER_OFFSET + 24) current = id
      }
      setActive(current)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [jumpKey])

  useEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const update = () => {
      const max = menu.scrollWidth - menu.clientWidth
      setCanScrollLeft(menu.scrollLeft > 4)
      setCanScrollRight(max - menu.scrollLeft > 4)
    }
    update()
    menu.addEventListener('scroll', update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(menu)
    return () => {
      menu.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [jumpKey])

  useEffect(() => {
    const menu = menuRef.current
    const chip = menu?.querySelector<HTMLElement>(`[data-jump="${active}"]`)
    if (!menu || !chip) return
    const left = chip.offsetLeft - menu.clientWidth / 2 + chip.offsetWidth / 2
    menu.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
  }, [active])

  const nudgeMenu = (direction: -1 | 1) => {
    const menu = menuRef.current
    if (!menu) return
    menu.scrollBy({ left: direction * Math.max(160, menu.clientWidth * 0.65), behavior: 'smooth' })
  }

  const go = (item: BannerJump) => {
    if (!item.present) item.onMissing?.()
    window.setTimeout(() => scrollToSection(item.id), item.present ? 0 : 80)
  }

  return (
    <header
      className="mw-editor-banner"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 64,
        display: 'block',
        minHeight: 64,
        overflow: 'visible',
        background: 'linear-gradient(180deg, rgba(22, 12, 48, 0.96), rgba(42, 22, 86, 0.94))',
        backdropFilter: 'blur(18px)',
        borderBottom: '1px solid rgba(244, 214, 154, 0.28)',
        boxShadow: '0 12px 32px rgba(16, 8, 36, 0.35)',
        fontFamily: 'Poppins, Inter, sans-serif',
      }}
    >
      <style>{'.mw-editor-jumps::-webkit-scrollbar{display:none}'}</style>
      <div
        ref={menuRef}
        className="mw-editor-jumps"
        aria-label="Profile sections"
        style={{
          display: 'flex',
          flexWrap: 'nowrap',
          alignItems: 'center',
          gap: 8,
          width: '100%',
          maxWidth: '100vw',
          minWidth: 0,
          padding: `12px ${canScrollRight ? 44 : 16}px 12px ${canScrollLeft ? 44 : 16}px`,
          boxSizing: 'border-box',
          overflowX: 'auto',
          overflowY: 'hidden',
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-x',
          overscrollBehaviorX: 'contain',
          scrollbarWidth: 'none',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'nowrap', alignItems: 'center', gap: 8, width: 'max-content', paddingRight: 8 }}>
          <Link to="/dashboard" style={bannerActionStyle}>
            Dashboard
          </Link>
          <button
            type="button"
            style={{ ...bannerActionStyle, border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
            onClick={() => edit?.openThemeDrawer()}
          >
            Change theme
          </button>
          <span style={{ width: 1, height: 22, flex: '0 0 auto', background: 'rgba(255,255,255,0.16)' }} />
          <button type="button" data-jump="mw-hero" style={jumpStyle(active === 'mw-hero')} onClick={() => scrollToSection('mw-hero')}>
            Home
          </button>
          {jumps.map((item) => (
            <button
              key={item.id}
              type="button"
              data-jump={item.id}
              style={jumpStyle(active === item.id, !item.present)}
              onClick={() => go(item)}
            >
              {item.present ? item.label : `Add ${item.label.toLowerCase()}`}
            </button>
          ))}
        </div>
      </div>
      {canScrollLeft ? (
        <button type="button" aria-label="Scroll menu left" style={menuArrowStyle('left')} onClick={() => nudgeMenu(-1)}>
          <i className="fas fa-chevron-left" />
        </button>
      ) : null}
      {canScrollRight ? (
        <button type="button" aria-label="Scroll menu right" style={menuArrowStyle('right')} onClick={() => nudgeMenu(1)}>
          <i className="fas fa-chevron-right" />
        </button>
      ) : null}
    </header>
  )
}

export function menuArrowStyle(side: 'left' | 'right'): CSSProperties {
  return {
    position: 'absolute',
    top: '50%',
    transform: 'translateY(-50%)',
    [side]: 8,
    width: 30,
    height: 30,
    borderRadius: '50%',
    border: '1px solid rgba(244, 214, 154, 0.7)',
    background: 'linear-gradient(180deg, #f8e7c0, #e2c27a)',
    color: '#2c1a08',
    display: 'grid',
    placeItems: 'center',
    cursor: 'pointer',
    zIndex: 2,
    padding: 0,
    fontSize: 12,
    boxShadow: '0 4px 14px rgba(0,0,0,0.28)',
  }
}

export const bannerActionStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  height: 36,
  padding: '0 14px',
  borderRadius: 999,
  background: 'linear-gradient(180deg, #f8e7c0, #e2c27a)',
  color: '#2c1a08',
  textDecoration: 'none',
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: '0.01em',
  whiteSpace: 'nowrap',
  flex: '0 0 auto',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.65)',
} as const

export function jumpStyle(active: boolean, missing = false): CSSProperties {
  return {
    height: 34,
    padding: '0 12px',
    borderRadius: 999,
    border: missing ? '1px solid rgba(255, 138, 138, 0.8)' : active ? '1px solid #f4d69a' : '1px solid rgba(255,255,255,0.14)',
    background: missing ? 'rgba(255, 82, 82, 0.14)' : active ? 'rgba(244, 214, 154, 0.2)' : 'rgba(255,255,255,0.06)',
    color: missing ? '#ff8d8d' : '#fff',
    fontFamily: 'Poppins, Inter, sans-serif',
    fontSize: 12.5,
    fontWeight: 600,
    letterSpacing: '0.01em',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    flex: '0 0 auto',
  }
}

export const sectionActionStyle = {
  alignSelf: 'flex-start',
  marginTop: 8,
  background: 'transparent',
  color: 'inherit',
  border: '1px solid currentColor',
  borderRadius: 8,
  padding: '4px 10px',
  font: 'inherit',
  cursor: 'pointer',
} as const

export function serviceNameError(value: string) {
  const text = value.trim()
  if (!text) return 'Service name is required.'
  if (text.length > 30) return 'Service name can be at most 30 characters.'
  return null
}

export function serviceDescriptionError(value: string) {
  if (value.trim().length > 400) return 'Service description can be at most 400 characters.'
  return null
}

export function offerTitleError(value: string) {
  if (!value.trim()) return 'Offer title is required.'
  return null
}

export function offerBadgeError(value: string) {
  if (value.trim().length > 20) return 'Offer badge can be at most 20 characters.'
  return null
}

export function offerDescriptionError(value: string) {
  if (value.trim().length > 500) return 'Offer description can be at most 500 characters.'
  return null
}

export function pricingTitleError(value: string) {
  const text = value.trim()
  if (!text) return 'Title is required.'
  if (text.length > 30) return 'Title can be at most 30 characters.'
  return null
}

export function pricingDescriptionError(value: string) {
  if (value.trim().length > 400) return 'Description can be at most 400 characters.'
  return null
}

export function productPriceKind(value: string) {
  const text = value.toLowerCase().replace(/[\s_]+/g, '')
  if (text.includes('request')) return 'request'
  if (text.includes('start')) return 'starting'
  return 'fixed'
}

export function ProductPriceLine({ kind, selling, unit }: { kind: string; selling: number; unit: string }) {
  if (kind === 'request') return <p className="text-heading font-bold mt-2">Price on Request{unit ? ` · ${unit}` : ''}</p>
  const amount = `₹${selling}${unit ? ` ${unit}` : ''}`
  return <p className="text-heading font-bold mt-2">{kind === 'starting' ? `Starting from ${amount}` : amount}</p>
}

export function ProductCta({ text }: { text: string }) {
  if (!text) return null
  return (
    <p className="mt-3">
      <span className="inline-block px-3 py-1.5 rounded-theme text-sm font-semibold" style={{ background: 'var(--mw-offer-cta-bg, var(--color-primary))', color: '#111' }}>
        {text}
      </span>
    </p>
  )
}

export function offerWhen(offer: OfferItem) {
  const startDate = pick(offer.startDate, offer.StartDate)
  const startTime = pick(offer.startTime, offer.StartTime)
  const endDate = pick(offer.endDate, offer.EndDate)
  const endTime = pick(offer.endTime, offer.EndTime)
  const start = formatOfferMoment(startDate, startTime)
  const end = formatOfferMoment(endDate, endTime)
  if (start && end) return `${start} – ${end}`
  return start || end
}

export function formatOfferMoment(date?: string, time?: string) {
  if (!date) return ''
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return date
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  let label = `${Number(match[3])} ${months[Number(match[2]) - 1]} ${match[1]}`
  const clock = (time || '').match(/^(\d{2}):(\d{2})/)
  if (clock) {
    let hour = Number(clock[1])
    const suffix = hour >= 12 ? 'PM' : 'AM'
    hour = hour % 12 || 12
    label += `, ${hour}:${clock[2]} ${suffix}`
  }
  return label
}

