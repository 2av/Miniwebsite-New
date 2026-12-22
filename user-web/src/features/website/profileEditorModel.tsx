import { useEffect } from 'react'
import { ApiError } from '@/shared/api/client'
import { pickVal } from '@/features/website/websiteApi'
import { ProfileSteps } from '@/features/website/profileEditorUi'
import { DesignSettings } from '@/features/website/editorDialogs/DesignSettings'
import {
  type CompanyForm,
  type OwnedGallery,
  type OwnedOffer,
  type OwnedProduct,
  type OwnedService,
} from '@/features/website/profileEditContext'

export const COMPANY_KEYS = [
  'firstName',
  'lastName',
  'positionPrimary',
  'positionSecondary',
  'position',
  'contact',
  'contact2',
  'whatsapp',
  'gstNumber',
  'address',
  'address2',
  'city',
  'district',
  'state',
  'pincode',
  'country',
  'email',
  'website',
  'location',
  'compEstDate',
  'aboutUs',
  'businessHours',
  'businessProfileType',
  'businessType',
  'businessOperationArea',
  'businessOperationLocations',
] as const

export type SocialForm = {
  fb: string
  twitter: string
  instagram: string
  linkedin: string
  youtube: string
  pinterest: string
  google: string
}

export type PaymentForm = {
  paytm: string
  googlePay: string
  phonePay: string
  paytmQr: string
  googlePayQr: string
  phonePayQr: string
  paytmQrUrl: string
  googlePayQrUrl: string
  phonePayQrUrl: string
  accountNo: string
  ifsc: string
  acName: string
  bankName: string
  acType: string
}

export type OwnerData = {
  slug: string
  company: CompanyForm
  services: OwnedService[]
  products: OwnedProduct[]
  offers: OwnedOffer[]
  gallery: OwnedGallery[]
  videos: string[]
  social: SocialForm
  payment: PaymentForm
  logoUrl: string
  heroUrl: string
  appointmentBookingEnabled: boolean
  appointmentConfig: string
}

export function textOf(value: unknown) {
  return value == null ? '' : String(value)
}

export function field(raw: Record<string, unknown>, key: string) {
  const pascal = key.charAt(0).toUpperCase() + key.slice(1)
  return textOf(pickVal(raw, key, pascal))
}

export function boolField(raw: Record<string, unknown>, key: string) {
  const pascal = key.charAt(0).toUpperCase() + key.slice(1)
  const value = pickVal(raw, key, pascal)
  return value === true || value === 1 || value === 'true' || value === '1'
}

export function dateField(raw: Record<string, unknown>, key: string) {
  const pascal = key.charAt(0).toUpperCase() + key.slice(1)
  const value = pickVal(raw, key, pascal)
  if (value == null || value === '') return null
  return typeof value === 'string' ? value : null
}

export function intOrNull(value: unknown) {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function asRecords(raw: unknown) {
  return Array.isArray(raw) ? raw.map((item) => (item ?? {}) as Record<string, unknown>) : []
}

export function companyFrom(raw: Record<string, unknown>): CompanyForm {
  const next = {} as CompanyForm
  for (const key of COMPANY_KEYS) next[key] = field(raw, key)
  return next
}

export function readService(raw: Record<string, unknown>): OwnedService {
  return {
    id: Number(raw.id ?? raw.Id),
    productName: field(raw, 'productName'),
    productDescription: field(raw, 'productDescription'),
    productImage: field(raw, 'productImage'),
    imageUrl: field(raw, 'productImageUrl'),
    productCategory: intOrNull(raw.productCategory ?? raw.ProductCategory),
    categorySource: field(raw, 'categorySource'),
    displayOrder: Number(raw.displayOrder ?? raw.DisplayOrder ?? 0) || 0,
  }
}

export function readProduct(raw: Record<string, unknown>): OwnedProduct {
  return {
    ...readService(raw),
    mrp: Number(raw.mrp ?? raw.Mrp ?? 0) || 0,
    sellingPrice: Number(raw.sellingPrice ?? raw.SellingPrice ?? 0) || 0,
    priceType: field(raw, 'priceType') || 'Fixed',
    pricingUnit: field(raw, 'pricingUnit'),
    ctaText: field(raw, 'ctaText') || 'Buy Now',
  }
}

export function readOffer(raw: Record<string, unknown>): OwnedOffer {
  return {
    id: Number(raw.id ?? raw.Id),
    offerTitle: field(raw, 'offerTitle'),
    offerDescription: field(raw, 'offerDescription'),
    offerImage: field(raw, 'offerImage'),
    offerImageUrl: field(raw, 'offerImageUrl'),
    badge: field(raw, 'badge') || 'Offer',
    discountPercentage: Number(raw.discountPercentage ?? raw.DiscountPercentage ?? 0) || 0,
    status: field(raw, 'status') || 'Active',
    displayOrder: Number(raw.displayOrder ?? raw.DisplayOrder ?? 0) || 0,
    startDate: dateField(raw, 'startDate'),
    startTime: dateField(raw, 'startTime'),
    endDate: dateField(raw, 'endDate'),
    endTime: dateField(raw, 'endTime'),
  }
}

export function readGallery(raw: Record<string, unknown>): OwnedGallery {
  return {
    id: Number(raw.id ?? raw.Id),
    galleryImage: field(raw, 'galleryImage'),
    galleryImageUrl: field(raw, 'galleryImageUrl'),
    displayOrder: Number(raw.displayOrder ?? raw.DisplayOrder ?? 0) || 0,
  }
}

export function withName<T extends { id: number; productName: string }>(items: T[]) {
  return items.filter((item) => item.id > 0 && item.productName.trim().length > 0)
}

export function visibleOffers(items: OwnedOffer[]) {
  return items.filter((item) => {
    if (item.id <= 0) return false
    const status = item.status.trim()
    if (!/^active$/i.test(status) && !/^inactive$/i.test(status)) return false
    if (!item.endDate) return true
    const end = new Date(`${item.endDate}T${item.endTime || '23:59:59'}`)
    if (Number.isNaN(end.getTime())) return true
    return end.getTime() >= Date.now()
  })
}

export function visibleGallery(items: OwnedGallery[]) {
  return items.filter((item) => item.id > 0 && item.galleryImageUrl.trim().length > 0)
}

export function messageOf(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message
  return 'Save failed'
}

export function ThemeDrawer({
  open,
  cardId,
  email,
  slug,
  businessName,
  onClose,
  onApplied,
}: {
  open: boolean
  cardId: number
  email: string
  slug: string
  businessName: string
  onClose: () => void
  onApplied: () => Promise<void>
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <>
      <button type="button" aria-label="Close design settings" onClick={onClose} style={themeBackdropStyle} />
      <aside role="dialog" aria-modal="true" aria-label="Design, Layout and Settings" style={themeDrawerStyle}>
        <style>{THEME_ICON_CSS}</style>
        <div style={{ height: 4, background: 'linear-gradient(90deg, #6C2EFF, #FF38BD, #FF8A00)' }} />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '16px 18px', borderBottom: '1px solid #e5e7eb' }}>
          <h2 style={{ margin: '0 148px 0 0', fontSize: 18, fontWeight: 650, color: '#1f2937' }}>Design, Layout &amp; Settings</h2>
          <button type="button" aria-label="Close" onClick={onClose} style={{ ...themeCloseStyle, position: 'absolute', top: 14, right: 108 }}>
            <i className="fas fa-times" />
          </button>
        </div>
        <div style={{ padding: '16px 18px 0', borderBottom: '1px solid #e5e7eb' }}>
          <ProfileSteps current={7} />
        </div>
        <div style={{ overflowY: 'auto', padding: '16px 18px 24px' }}>
          <DesignSettings cardId={cardId} email={email} slug={slug} businessName={businessName} onClose={onClose} onApplied={onApplied} />
        </div>
      </aside>
    </>
  )
}

const THEME_ICON_CSS = `
aside[aria-label="Design, Layout and Settings"] i.fa,
aside[aria-label="Design, Layout and Settings"] i.fas {
  font-family: "Font Awesome 6 Free";
  font-weight: 900;
}
`

export const themeBackdropStyle = {
  position: 'fixed',
  top: 'var(--mw-edit-top, 0px)',
  right: 0,
  bottom: 0,
  left: 0,
  zIndex: 84,
  border: 'none',
  padding: 0,
  background: 'rgba(15, 23, 42, 0.28)',
  cursor: 'pointer',
} as const

export const themeDrawerStyle = {
  position: 'fixed',
  top: 'var(--mw-edit-top, 0px)',
  right: 0,
  bottom: 0,
  left: 0,
  width: 'auto',
  zIndex: 85,
  display: 'flex',
  flexDirection: 'column',
  background: '#fff',
  color: '#1f2937',
  boxShadow: '16px 0 40px rgba(0, 0, 20, 0.18)',
  fontFamily: 'Poppins, Inter, sans-serif',
} as const

export const themeCloseStyle = {
  width: 36,
  height: 36,
  borderRadius: 10,
  border: '1px solid #e5e7eb',
  background: '#fff',
  color: '#1f2937',
  cursor: 'pointer',
} as const

export function imageProblem(file: File) {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp']
  const extOk = /\.(jpe?g|png|gif|webp)$/i.test(file.name)
  if (!allowed.includes(file.type) && !(file.type === '' && extOk) && !file.type.startsWith('image/')) {
    return 'Use a JPG, PNG, GIF, or WebP image.'
  }
  if (file.size > 2_500_000) return 'Image is too large (max 2.5MB).'
  return null
}

export function imageKeyFrom(data: Record<string, unknown> | undefined) {
  return String(data?.imageKey ?? data?.ImageKey ?? '')
}

export function squareImageProblem(file: File) {
  return new Promise<string | null>((resolve) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image.naturalWidth > 0 && image.naturalWidth === image.naturalHeight ? null : 'QR image must be square (1:1).')
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      resolve('Use a JPG, PNG, GIF, or WebP image.')
    }
    image.src = url
  })
}

