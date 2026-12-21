import { useState } from 'react'
import { Link } from 'react-router-dom'
import { websiteApi } from '@/features/website/websiteApi'
import { useProfileEdit, type CompanyForm } from '@/features/website/profileEditContext'
import { EditorDialog } from '@/features/website/profileEditorUi'
import { imageKeyFrom, imageProblem, messageOf, squareImageProblem, type PaymentForm, type SocialForm } from '@/features/website/profileEditorModel'
import { normalizeSocialLink, socialLinkError, upiError } from '@/features/website/profileFieldRules'

const SLOTS = [
  { label: 'Payment QR 1', upiKey: 'googlePay', qrKey: 'googlePayQr', urlKey: 'googlePayQrUrl' },
  { label: 'Payment QR 2', upiKey: 'phonePay', qrKey: 'phonePayQr', urlKey: 'phonePayQrUrl' },
  { label: 'Payment QR 3', upiKey: 'paytm', qrKey: 'paytmQr', urlKey: 'paytmQrUrl' },
] as const

const SOCIAL = [
  { key: 'fb', label: 'Facebook', icon: 'fab fa-facebook-f', color: '#1877F2', placeholder: 'Paste your profile link (e.g. https://facebook.com/...)' },
  { key: 'instagram', label: 'Instagram', icon: 'fab fa-instagram', color: '#E1306C', placeholder: 'Paste your profile link (e.g. https://www.instagram.com/...)' },
  { key: 'linkedin', label: 'LinkedIn', icon: 'fab fa-linkedin-in', color: '#0A66C2', placeholder: 'Paste your profile link (e.g. https://www.linkedin.com/...)' },
  { key: 'youtube', label: 'YouTube', icon: 'fab fa-youtube', color: '#FF0000', placeholder: 'Paste your profile link (e.g. https://www.youtube.com/...)' },
  { key: 'twitter', label: 'X / Twitter', icon: 'fab fa-twitter', color: '#111827', placeholder: 'Paste your profile link (e.g. https://x.com/...)' },
  { key: 'pinterest', label: 'Pinterest', icon: 'fab fa-pinterest-p', color: '#E60023', placeholder: 'Paste your profile link (e.g. https://www.pinterest.com/...)' },
] as const

function reviewsKey(cardId: number) {
  return `mw-google-reviews:${cardId}`
}

function upiState(value: string) {
  const text = value.trim()
  if (!text) return 'empty' as const
  return upiError(text) ? ('invalid' as const) : ('valid' as const)
}

export function SocialPaymentsDialog({
  cardId,
  email,
  social,
  payment,
  company,
  onClose,
  onRefresh,
}: {
  cardId: number
  email: string
  social: SocialForm
  payment: PaymentForm
  company: CompanyForm
  onClose: () => void
  onRefresh: () => Promise<void>
}) {
  const edit = useProfileEdit()
  const [links, setLinks] = useState(social)
  const [maps, setMaps] = useState(company.location)
  const [reviews, setReviews] = useState(() => localStorage.getItem(reviewsKey(cardId)) ?? '')
  const [linkErrors, setLinkErrors] = useState<Partial<Record<keyof SocialForm | 'maps' | 'reviews', string | null>>>({})
  const [upis, setUpis] = useState(() => SLOTS.map((slot) => payment[slot.upiKey]))
  const [files, setFiles] = useState<(File | null)[]>(() => SLOTS.map(() => null))
  const [removed, setRemoved] = useState(() => SLOTS.map(() => false))
  const [previews, setPreviews] = useState(() => SLOTS.map((slot) => payment[slot.urlKey]))
  const [slotErrors, setSlotErrors] = useState<(string | null)[]>(() => SLOTS.map(() => null))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function setLink(key: keyof SocialForm, value: string) {
    setLinks({ ...links, [key]: value })
    setLinkErrors((current) => ({ ...current, [key]: value.trim() ? socialLinkError(value) : null }))
  }

  async function pickQr(index: number, file: File | null) {
    if (!file) return
    const problem = imageProblem(file) || (await squareImageProblem(file))
    if (problem) {
      setSlotErrors((current) => current.map((item, itemIndex) => (itemIndex === index ? problem : item)))
      return
    }
    setFiles((current) => current.map((item, itemIndex) => (itemIndex === index ? file : item)))
    setRemoved((current) => current.map((item, itemIndex) => (itemIndex === index ? false : item)))
    setPreviews((current) => current.map((item, itemIndex) => (itemIndex === index ? URL.createObjectURL(file) : item)))
    setSlotErrors((current) => current.map((item, itemIndex) => (itemIndex === index ? null : item)))
  }

  function clearQr(index: number) {
    setFiles((current) => current.map((item, itemIndex) => (itemIndex === index ? null : item)))
    setRemoved((current) => current.map((item, itemIndex) => (itemIndex === index ? true : item)))
    setPreviews((current) => current.map((item, itemIndex) => (itemIndex === index ? '' : item)))
  }

  async function persist(continueNext: boolean) {
    const nextLinkErrors: Partial<Record<keyof SocialForm | 'maps' | 'reviews', string | null>> = {}
    for (const field of SOCIAL) nextLinkErrors[field.key] = socialLinkError(links[field.key])
    nextLinkErrors.google = socialLinkError(links.google)
    nextLinkErrors.maps = socialLinkError(maps)
    nextLinkErrors.reviews = socialLinkError(reviews)
    setLinkErrors(nextLinkErrors)

    const nextSlotErrors = upis.map((upi, index) => {
      const format = upiError(upi)
      if (format) return 'Invalid UPI ID format.'
      const hasImage = Boolean(files[index]) || (!removed[index] && payment[SLOTS[index].qrKey])
      if (hasImage && !upi.trim()) return 'Enter UPI ID'
      return null
    })
    setSlotErrors(nextSlotErrors)
    if (Object.values(nextLinkErrors).some(Boolean) || nextSlotErrors.some(Boolean)) {
      setError('Fix the highlighted fields before saving.')
      setNotice(null)
      return
    }

    setBusy(true)
    setError(null)
    try {
      const nextSocial: SocialForm = { ...links }
      for (const field of SOCIAL) nextSocial[field.key] = normalizeSocialLink(links[field.key])
      nextSocial.google = normalizeSocialLink(links.google)
      await websiteApi.putSocial(cardId, email, nextSocial)
      await websiteApi.putCompany(cardId, email, { ...company, location: normalizeSocialLink(maps) })
      localStorage.setItem(reviewsKey(cardId), normalizeSocialLink(reviews))

      const body: Record<string, unknown> = {
        paytm: payment.paytm,
        googlePay: payment.googlePay,
        phonePay: payment.phonePay,
        paytmQr: payment.paytmQr,
        googlePayQr: payment.googlePayQr,
        phonePayQr: payment.phonePayQr,
        accountNo: payment.accountNo,
        ifsc: payment.ifsc,
        acName: payment.acName,
        bankName: payment.bankName,
        acType: payment.acType,
      }
      for (let index = 0; index < SLOTS.length; index += 1) {
        const slot = SLOTS[index]
        let imageKey = removed[index] ? '' : payment[slot.qrKey]
        if (files[index]) {
          const uploaded = await websiteApi.uploadCardImage(cardId, email, 'payment', files[index]!)
          imageKey = imageKeyFrom(uploaded.data)
          if (!imageKey) throw new Error('Upload did not return an image.')
        }
        body[slot.upiKey] = upis[index].trim()
        body[slot.qrKey] = imageKey
      }
      await websiteApi.putPayment(cardId, email, body)
      setFiles(SLOTS.map(() => null))
      setRemoved(SLOTS.map(() => false))
      await onRefresh()
      setNotice('Draft saved')
      if (continueNext) {
        edit?.openThemeDrawer()
        onClose()
      }
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <EditorDialog title="Social Links & Payments" onClose={onClose} busy={busy}>
      <div className="sp">
        <style>{SOCIAL_CSS}</style>
        <nav className="sp-crumbs" aria-label="breadcrumb">
          <Link to="/dashboard">My DB Profile</Link>
          <span aria-hidden="true">/</span>
          <span>Create Digital Business Profile</span>
        </nav>
        <div className="sp-top">
          <p>Add your social media links, Google links and payment QR codes with UPI IDs.</p>
          <span>Step 07 of 08</span>
        </div>
        {error ? <p className="sp-error">{error}</p> : null}
        {notice ? <p className="sp-ok">{notice}</p> : null}

        <section className="sp-card">
          <header>
            <div>
              <h2>
                <i className="fa fa-qrcode" aria-hidden="true" /> Payment QR Codes
              </h2>
              <p>Upload up to 3 payment QR images (1:1 ratio) and enter the matching UPI ID for each QR.</p>
            </div>
            <em>Up to 3 QR Codes</em>
          </header>
          {SLOTS.map((slot, index) => {
            const state = upiState(upis[index])
            return (
              <div className="sp-qr" key={slot.upiKey}>
                <div className="sp-qr-photo">
                  {previews[index] ? <img src={previews[index]} alt="" /> : <i className="fa fa-qrcode" aria-hidden="true" />}
                </div>
                <div className="sp-qr-meta">
                  <strong>{slot.label}</strong>
                  <div>
                    <label className="sp-change">
                      Change Image
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
                        onChange={(event) => {
                          const file = event.target.files?.[0] ?? null
                          event.target.value = ''
                          void pickQr(index, file)
                        }}
                      />
                    </label>
                    {previews[index] ? (
                      <button type="button" aria-label={`Remove ${slot.label}`} onClick={() => clearQr(index)}>
                        <i className="fa fa-trash-o" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </div>
                <label className={`sp-upi is-${state}`}>
                  UPI ID
                  <input
                    placeholder="name@upi"
                    value={upis[index]}
                    onChange={(event) => {
                      const value = event.target.value
                      setUpis((current) => current.map((item, itemIndex) => (itemIndex === index ? value : item)))
                      setSlotErrors((current) => current.map((item, itemIndex) => (itemIndex === index ? null : item)))
                    }}
                  />
                  {state === 'valid' ? (
                    <small className="is-valid">
                      <i className="fa fa-check-circle" aria-hidden="true" /> Valid UPI ID
                    </small>
                  ) : null}
                  {state === 'invalid' || slotErrors[index] ? <small className="is-invalid">{slotErrors[index] || 'Invalid UPI ID format.'}</small> : null}
                </label>
              </div>
            )
          })}
          <div className="sp-add-row">
            <button type="button" disabled>
              + Add QR Code
            </button>
            <span>(Maximum 3 QR codes allowed.)</span>
          </div>
        </section>

        <section className="sp-card">
          <header>
            <div>
              <h2>
                <i className="fa fa-share-alt" aria-hidden="true" /> Social &amp; Google Links
              </h2>
              <p>Add your business social media links and Google links that you want to show on your public profile.</p>
            </div>
          </header>
          <div className="sp-links">
            <div>
              <h3>Social Media Links</h3>
              {SOCIAL.map((field) => (
                <label key={field.key}>
                  <span>
                    <i className={field.icon} style={{ color: field.color }} aria-hidden="true" /> {field.label}
                  </span>
                  <input placeholder={field.placeholder} value={links[field.key]} onChange={(event) => setLink(field.key, event.target.value)} />
                  {linkErrors[field.key] ? <small className="is-invalid">{linkErrors[field.key]}</small> : null}
                </label>
              ))}
            </div>
            <div>
              <h3>Google Business Links</h3>
              <label>
                <span>
                  <i className="fab fa-google" style={{ color: '#4285F4' }} aria-hidden="true" /> Google Business Profile
                </span>
                <input
                  placeholder="Paste link (e.g. https://business.google.com/...)"
                  value={links.google}
                  onChange={(event) => setLink('google', event.target.value)}
                />
                {linkErrors.google ? <small className="is-invalid">{linkErrors.google}</small> : null}
              </label>
              <label>
                <span>
                  <i className="fa fa-map-marker" style={{ color: '#34A853' }} aria-hidden="true" /> Google Maps / Directions
                </span>
                <input
                  placeholder="Paste link (e.g. https://maps.google.com/...)"
                  value={maps}
                  onChange={(event) => {
                    setMaps(event.target.value)
                    setLinkErrors((current) => ({ ...current, maps: event.target.value.trim() ? socialLinkError(event.target.value) : null }))
                  }}
                />
                {linkErrors.maps ? <small className="is-invalid">{linkErrors.maps}</small> : null}
              </label>
              <label>
                <span>
                  <i className="fa fa-star" style={{ color: '#FBBC05' }} aria-hidden="true" /> Google Reviews
                </span>
                <input
                  placeholder="Paste link (e.g. https://g.page/.../review...)"
                  value={reviews}
                  onChange={(event) => {
                    setReviews(event.target.value)
                    setLinkErrors((current) => ({ ...current, reviews: event.target.value.trim() ? socialLinkError(event.target.value) : null }))
                  }}
                />
                {linkErrors.reviews ? <small className="is-invalid">{linkErrors.reviews}</small> : null}
              </label>
            </div>
          </div>
        </section>

        <div className="sp-foot">
          <span>Step 7 of 8</span>
          <div>
            <button type="button" className="sp-draft" disabled={busy} onClick={() => void persist(false)}>
              <i className="fa fa-save" aria-hidden="true" /> {busy ? 'Saving…' : 'Save Draft'}
            </button>
            <button type="button" className="sp-next" disabled={busy} onClick={() => void persist(true)}>
              {busy ? 'Saving…' : 'Save & Continue'} <i className="fa fa-arrow-right" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </EditorDialog>
  )
}

const SOCIAL_CSS = `
.sp { color: #1e1b4b; font-family: Poppins, system-ui, sans-serif; }
.sp-crumbs { display: flex; gap: 8px; align-items: center; margin: 0 0 8px; color: #64748b; font-size: 13px; }
.sp-crumbs a { color: #6C2EFF; font-weight: 600; text-decoration: none; }
.sp-top { display: flex; justify-content: space-between; gap: 12px; align-items: center; margin-bottom: 16px; }
.sp-top p { margin: 0; color: #64748b; font-size: 14px; }
.sp-top span, .sp-foot > span { color: #6C2EFF; font-size: 13px; font-weight: 700; }
.sp-error { margin: 0 0 12px; color: #b91c1c; font-size: 13px; font-weight: 600; }
.sp-ok { margin: 0 0 12px; color: #15803d; font-size: 13px; font-weight: 600; }
.sp-card { border: 1px solid #ece7fb; border-radius: 18px; background: #fff; padding: 16px; margin-bottom: 16px; }
.sp-card header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin-bottom: 14px; }
.sp-card h2 { margin: 0; font-size: 16px; color: #312e81; }
.sp-card h2 i { color: #6C2EFF; margin-right: 6px; }
.sp-card header p { margin: 4px 0 0; color: #64748b; font-size: 13px; }
.sp-card header em { border-radius: 999px; background: #f3f0ff; color: #6C2EFF; font-style: normal; font-size: 12px; font-weight: 700; padding: 6px 10px; white-space: nowrap; }
.sp-qr { display: grid; grid-template-columns: 72px minmax(140px, 180px) minmax(0, 1fr); gap: 14px; align-items: center; border: 1px solid #f1f5f9; border-radius: 16px; padding: 12px; margin-bottom: 10px; }
.sp-qr-photo { width: 72px; height: 72px; border-radius: 12px; background: #f8fafc; border: 1px dashed #e2e8f0; display: grid; place-items: center; color: #94a3b8; overflow: hidden; }
.sp-qr-photo img { width: 100%; height: 100%; object-fit: cover; }
.sp-qr-meta strong { display: block; margin-bottom: 8px; font-size: 14px; }
.sp-qr-meta div { display: flex; gap: 8px; align-items: center; }
.sp-change, .sp-qr-meta button, .sp-draft, .sp-next, .sp-add-row button { font-family: inherit; cursor: pointer; }
.sp-change { position: relative; overflow: hidden; border: 1px solid #d9ccff; color: #6C2EFF; background: #fff; border-radius: 999px; height: 32px; padding: 0 12px; font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; }
.sp-change input { position: absolute; inset: 0; opacity: 0; cursor: pointer; height: 100% !important; }
.sp-qr-meta button { width: 32px; height: 32px; border-radius: 10px; border: 1px solid #fecdd3; background: #fff; color: #e11d48; }
.sp-upi { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 700; color: #334155; }
.sp-upi.is-valid input { border-color: #22c55e !important; }
.sp-upi.is-invalid input { border-color: #ef4444 !important; }
.sp-upi small, .sp-links small { font-weight: 600; }
.sp-upi small.is-valid, .is-valid { color: #16a34a; }
.sp small.is-invalid { color: #dc2626; }
.sp-add-row { display: flex; gap: 10px; align-items: center; margin-top: 8px; }
.sp-add-row button { border: 1px dashed #d9ccff; background: #faf8ff; color: #6C2EFF; border-radius: 12px; height: 40px; padding: 0 14px; font-weight: 700; }
.sp-add-row button:disabled { opacity: 0.55; cursor: default; }
.sp-add-row span { color: #94a3b8; font-size: 12px; }
.sp-links { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.sp-links h3 { margin: 0 0 10px; font-size: 14px; color: #312e81; }
.sp-links label { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; font-size: 13px; font-weight: 700; }
.sp-links label span { display: flex; align-items: center; gap: 8px; }
.sp-foot { display: flex; justify-content: space-between; gap: 12px; align-items: center; }
.sp-foot > div { display: flex; gap: 10px; }
.sp-draft, .sp-next { height: 44px; border-radius: 12px; padding: 0 16px; font-weight: 700; display: inline-flex; align-items: center; gap: 8px; }
.sp-draft { background: #fff; color: #6C2EFF; border: 1px solid #d9ccff; }
.sp-next { background: #6C2EFF; color: #fff; border: 0; }
.sp-draft:disabled, .sp-next:disabled { opacity: 0.55; cursor: default; }
@media (max-width: 900px) {
  .sp-qr, .sp-links, .sp-top, .sp-foot, .sp-card header { display: flex; flex-direction: column; align-items: stretch; }
}
@media (max-width: 640px) {
  .sp-foot > div { display: flex; flex-direction: column; }
  .sp-draft, .sp-next, .sp-add-row button { width: 100%; justify-content: center; }
}
`
