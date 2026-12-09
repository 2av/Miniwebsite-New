import { useEffect, useState } from 'react'
import { ApiError } from '@/shared/api/client'
import { pickVal, websiteApi } from '@/features/website/websiteApi'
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

export type ThemeChoice = { number: number; name: string; cssValue: string; previewImageUrl: string | null }

export function ThemeDrawer({
  open,
  cardId,
  email,
  onClose,
  onApplied,
}: {
  open: boolean
  cardId: number
  email: string
  onClose: () => void
  onApplied: () => Promise<void>
}) {
  const [themes, setThemes] = useState<ThemeChoice[]>([])
  const [selected, setSelected] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    ;(async () => {
      try {
        const [catalog, current] = await Promise.all([websiteApi.listThemes(), websiteApi.getTheme(cardId, email)])
        if (cancelled) return
        const list = Array.isArray(catalog) ? catalog : []
        setThemes(
          list.map((item) => {
            const row = (item ?? {}) as Record<string, unknown>
            return {
              number: Number(row.number ?? row.Number ?? 0),
              name: String(row.name ?? row.Name ?? 'Theme'),
              cssValue: String(row.cssValue ?? row.CssValue ?? ''),
              previewImageUrl: (row.previewImageUrl ?? row.PreviewImageUrl ?? null) as string | null,
            }
          }),
        )
        setSelected(String(pickVal(current, 'dCss', 'DCss') ?? ''))
        setError(null)
      } catch (e) {
        if (!cancelled) setError(messageOf(e))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open, cardId, email])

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

  async function choose(cssValue: string) {
    if (!cssValue || busy) return
    setSelected(cssValue)
    setBusy(cssValue)
    setError(null)
    try {
      await websiteApi.putTheme(cardId, email, cssValue)
      await onApplied()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(null)
    }
  }

  if (!open) return null

  return (
    <>
      <button type="button" aria-label="Close themes" onClick={onClose} style={themeBackdropStyle} />
      <aside role="dialog" aria-modal="true" aria-label="Change theme" style={themeDrawerStyle}>
        <div style={{ height: 4, background: 'linear-gradient(90deg, #6C2EFF, #FF38BD, #FF8A00)' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '16px 18px', borderBottom: '1px solid #e5e7eb' }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 650, color: '#1f2937' }}>Change theme</h2>
          <button type="button" aria-label="Close" onClick={onClose} style={themeCloseStyle}>
            <i className="fas fa-times" />
          </button>
        </div>
        <p style={{ margin: '16px 18px 12px', color: '#64748b', fontSize: 14, lineHeight: 1.5 }}>
          Pick a theme. The profile updates on this page.
        </p>
        {error ? <p style={{ margin: '0 18px 12px', color: '#b42318', fontSize: 13 }}>{error}</p> : null}
        <div style={{ overflowY: 'auto', padding: '0 18px 24px', display: 'grid', gap: 12 }}>
          {themes.map((theme) => {
            const active = selected === theme.cssValue
            return (
              <button
                key={theme.number || theme.cssValue}
                type="button"
                disabled={busy !== null}
                onClick={() => void choose(theme.cssValue)}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: 8,
                  borderRadius: 16,
                  border: active ? '2px solid #6C2EFF' : '1px solid #e5e7eb',
                  background: active ? '#f3f0ff' : '#fff',
                  color: '#1f2937',
                  cursor: busy ? 'wait' : 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {theme.previewImageUrl ? (
                  <img
                    src={theme.previewImageUrl}
                    alt=""
                    style={{ width: '100%', height: 132, objectFit: 'cover', borderRadius: 12, display: 'block' }}
                  />
                ) : (
                  <div
                    style={{
                      height: 132,
                      borderRadius: 12,
                      display: 'grid',
                      placeItems: 'center',
                      background: '#f8fafc',
                      color: '#6C2EFF',
                      fontSize: 28,
                      fontWeight: 700,
                    }}
                  >
                    {theme.number}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 6px 4px' }}>
                  <span style={{ fontWeight: 700 }}>{theme.name}</span>
                  <span style={{ fontSize: 12, fontWeight: 650, color: active ? '#6C2EFF' : '#64748b' }}>
                    {busy === theme.cssValue ? 'Applying…' : active ? 'Selected' : 'Select'}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </aside>
    </>
  )
}

export const themeBackdropStyle = {
  position: 'fixed',
  inset: 0,
  zIndex: 88,
  border: 'none',
  padding: 0,
  background: 'rgba(0, 0, 128, 0.45)',
  cursor: 'pointer',
} as const

export const themeDrawerStyle = {
  position: 'fixed',
  top: 0,
  left: 0,
  bottom: 0,
  width: 'min(380px, 90vw)',
  zIndex: 89,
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

