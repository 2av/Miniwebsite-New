import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useProfileEdit } from '@/features/website/profileEditContext'
import { PROFILE_STEPS } from '@/features/website/profileEditorUi'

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
  appointmentConfig?: string | null
  AppointmentConfig?: string | null
  designLayout?: string | null
  DesignLayout?: string | null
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

export const BANNER_OFFSET = 16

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

export function EditorBanner() {
  const edit = useProfileEdit()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    document.body.classList.add('mw-profile-editing')
    return () => {
      document.body.classList.remove('mw-profile-editing')
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [menuOpen])

  const chooseStep = (index: number) => {
    setMenuOpen(false)
    edit?.openStep(index)
  }

  return createPortal(
    <>
      <style>{`
        body.mw-profile-editing {
          --mw-edit-nav: 0px;
          --mw-edit-top: 0px;
        }
        body.mw-profile-editing .mw-sticky-nav { left: 0; right: 0; }
        .mw-edit-tools {
          position: fixed;
          top: 12px;
          right: 12px;
          z-index: 96;
          display: flex;
          gap: 8px;
          margin: 0;
          pointer-events: none;
        }
        .mw-edit-tools a,
        .mw-edit-tools button { pointer-events: auto; }
        .mw-edit-tools a,
        .mw-edit-tools button {
          width: 40px;
          height: 40px;
          display: grid;
          place-items: center;
          border-radius: 12px;
          border: 1px solid #e9e3ff;
          background: #fff;
          color: #6C2EFF;
          box-shadow: 0 8px 20px rgba(15, 23, 42, 0.16);
          cursor: pointer;
          text-decoration: none;
        }
        .mw-edit-tools button[aria-expanded="true"] { background: #6C2EFF; color: #fff; }
        .mw-step-menu-backdrop {
          position: fixed;
          inset: 0;
          z-index: 94;
          border: 0;
          padding: 0;
          background: rgba(15, 23, 42, 0.28);
          cursor: pointer;
        }
        .mw-step-menu {
          position: fixed;
          top: 64px;
          right: 12px;
          z-index: 95;
          width: min(360px, calc(100vw - 24px));
          max-height: calc(100vh - 80px);
          overflow: auto;
          padding: 12px;
          border-radius: 16px;
          background: #fff;
          box-shadow: 0 18px 48px rgba(15, 23, 42, 0.22);
          font-family: Poppins, Inter, sans-serif;
        }
        .mw-step-menu h2 { margin: 4px 8px 10px; font-size: 14px; color: #312e81; }
        .mw-step-menu button {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          width: 100%;
          margin: 0 0 6px;
          padding: 10px 12px;
          border: 1px solid transparent;
          border-radius: 12px;
          background: transparent;
          color: #334155;
          font: inherit;
          font-size: 13px;
          font-weight: 650;
          line-height: 1.35;
          text-align: left;
          cursor: pointer;
        }
        .mw-step-menu button span {
          width: 24px;
          height: 24px;
          flex: 0 0 auto;
          display: grid;
          place-items: center;
          border-radius: 999px;
          background: #f5f3ff;
          color: #6C2EFF;
          font-size: 12px;
        }
        .mw-step-menu button.is-current,
        .mw-step-menu button:hover { background: #f5f3ff; border-color: #ddd6fe; color: #5b21b6; }
      `}</style>
      <div className="mw-edit-tools">
        <button type="button" aria-label="Edit profile steps" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M13.5 6.5l3 3" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
        </button>
        <Link to="/dashboard" aria-label="Home">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-8.5z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          </svg>
        </Link>
      </div>
      {menuOpen ? (
        <>
          <button type="button" className="mw-step-menu-backdrop" aria-label="Close steps" onClick={() => setMenuOpen(false)} />
          <aside className="mw-step-menu" role="dialog" aria-label="Profile steps">
            <h2>Edit profile</h2>
            {PROFILE_STEPS.map((label, index) => (
              <button key={label} type="button" className={edit?.editorStep === index ? 'is-current' : undefined} onClick={() => chooseStep(index)}>
                <span>{index + 1}</span>
                {label}
              </button>
            ))}
          </aside>
        </>
      ) : null}
    </>,
    document.body,
  )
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

