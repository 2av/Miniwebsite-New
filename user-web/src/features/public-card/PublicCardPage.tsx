import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiGet } from '@/shared/api/client'
import { assetUrl, publicUrl } from '@/lib/utils'
import { useProfileEdit } from '@/features/website/profileEditContext'
import { PublicCardView } from '@/features/public-card/PublicCardView'
import {
  appointmentLink,
  assetPath,
  ensureLink,
  ensureScript,
  parseVideo,
  pick,
  releaseEditorStyles,
  withUploadVersion,
  type PublicCardViewer,
} from '@/features/public-card/publicCardParts'
export function PublicCardPage({ demo = false, forcedSlug }: { demo?: boolean; forcedSlug?: string }) {
  const params = useParams()
  const slug = forcedSlug ?? params.slug ?? ''
  const edit = useProfileEdit()
  const revision = edit?.revision ?? 0
  const [viewer, setViewer] = useState<PublicCardViewer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stylesReady, setStylesReady] = useState(false)
  const [videoModal, setVideoModal] = useState<string | null>(null)
  const [galleryIdx, setGalleryIdx] = useState<number | null>(null)
  const [waShare, setWaShare] = useState('')
  const [openSection, setOpenSection] = useState<string | null>(null)

  useEffect(() => {
    if (!slug) return
    let cancelled = false
    ;(async () => {
      try {
        const data = await apiGet<PublicCardViewer>(`/api/v1/public/cards/${encodeURIComponent(slug)}`)
        if (!cancelled) {
          setViewer(data)
          setError(null)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load card')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [slug, revision])

  useEffect(() => {
    if (!forcedSlug) return
    const previousTitle = document.title
    return () => {
      releaseEditorStyles()
      document.title = previousTitle
    }
  }, [forcedSlug])

  const status = pick(viewer?.status, viewer?.Status) || ''
  const card = pick(viewer?.card, viewer?.Card) || null

  useEffect(() => {
    if (!card) return
    let cancelled = false
    ;(async () => {
      try {
        ensureLink(
          'https://fonts.googleapis.com/css2?family=Great+Vibes&family=Inter:wght@300;400;500;600;700&family=Roboto+Condensed:wght@400;700&display=swap',
          'mw-card-fonts',
        )
        ensureLink('https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css', 'mw-card-fa')
        ensureLink('https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/v4-shims.min.css', 'mw-card-fa-shims')
        ensureLink(publicUrl('theme/css/components.css'), 'mw-card-components')
        ensureLink(
          publicUrl(pick(card.themeCssPath, card.ThemeCssPath) || 'theme/css/theme1.css'),
          'mw-card-theme',
        )
        ensureLink(
          publicUrl(pick(card.layoutCssPath, card.LayoutCssPath) || 'theme/css/layout1.css'),
          'mw-card-layout',
        )
        await ensureScript('https://cdn.tailwindcss.com', 'mw-card-tailwind')
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tw = (window as any).tailwind
        if (tw?.config) {
          tw.config = {
            theme: {
              extend: {
                colors: {
                  primary: 'var(--mw-primary-color)',
                  secondary: 'var(--mw-secondary-color)',
                  bgbase: 'var(--mw-background-color)',
                  cardbg: 'var(--mw-card-background)',
                  textmain: 'var(--mw-text-color)',
                  heading: 'var(--mw-heading-color)',
                },
                fontFamily: {
                  heading: ['var(--mw-font-heading)', 'cursive'],
                  body: ['var(--mw-font-body)', 'sans-serif'],
                },
                borderRadius: { theme: 'var(--mw-border-radius)' },
              },
            },
          }
        }
        if (!cancelled) setStylesReady(true)
      } catch {
        if (!cancelled) setStylesReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [card])

  const heroName = pick(card?.heroName, card?.HeroName) || 'ShareBizz'
  useEffect(() => {
    if (status === 'ok' && heroName) document.title = heroName
  }, [status, heroName])

  const defaultImg = pick(card?.defaultImageUrl, card?.DefaultImageUrl) || assetUrl('img/default.jpg')
  const shareUrl = pick(card?.shareUrl, card?.ShareUrl) || ''
  const services = pick(card?.services, card?.Services) || []
  const offers = pick(card?.offers, card?.Offers) || []
  const products = pick(card?.products, card?.Products) || []
  const gallery = pick(card?.galleryUrls, card?.GalleryUrls) || []
  const videos = useMemo(() => {
    const urls = pick(card?.videoUrls, card?.VideoUrls) || []
    return urls.map((u) => parseVideo(u, defaultImg))
  }, [card, defaultImg])
  const paymentQrs = pick(card?.paymentQrs, card?.PaymentQrs) || []
  const social = pick(card?.socialLinks, card?.SocialLinks) || []
  const hours = pick(card?.businessHours, card?.BusinessHours) || []
  const appointmentEnabled = Boolean(pick(card?.appointmentBookingEnabled, card?.AppointmentBookingEnabled))

  const onShareWa = useCallback(() => {
    const digits = waShare.replace(/\D/g, '')
    if (digits.length < 10) {
      window.alert('Enter a valid WhatsApp number')
      return
    }
    const text = encodeURIComponent(`Check out this ShareBizz: ${shareUrl}`)
    window.open(`https://wa.me/${digits}?text=${text}`, '_blank')
  }, [waShare, shareUrl])

  const onCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      window.alert('Link copied!')
    } catch {
      window.prompt('Copy link:', shareUrl)
    }
  }, [shareUrl])

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 text-slate-800">
        <div className="max-w-md text-center space-y-4">
          <p>{error}</p>
          <Link to="/">Go to ShareBizz</Link>
        </div>
      </div>
    )
  }

  if (!viewer) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 text-slate-600">
        Loading…
      </div>
    )
  }

  if (status === 'not_found') {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 text-slate-800">
        <div className="max-w-md text-center space-y-6">
          <p className="text-lg text-slate-600">
            {pick(viewer.message, viewer.Message) ||
              'This digital card is not available. It may have been removed or the link might be incorrect.'}
          </p>
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-lg bg-slate-900 text-white px-6 py-3 text-sm font-medium"
          >
            Go to ShareBizz
          </Link>
        </div>
      </div>
    )
  }

  if (status === 'redirect') {
    const label = pick(viewer.companyLabel, viewer.CompanyLabel) || 'Company'
    const url = pick(viewer.redirectUrl, viewer.RedirectUrl) || ''
    const newSlug = pick(viewer.redirectSlug, viewer.RedirectSlug) || ''
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 text-slate-800">
        <div className="max-w-lg w-full text-center space-y-6">
          <p className="text-lg text-slate-700 leading-relaxed">
            {label} ShareBizz URL changed to new URL.{' '}
            <Link
              to={demo ? `/demo/${newSlug}` : `/n/${newSlug}`}
              className="text-slate-900 font-medium underline underline-offset-2"
            >
              Click here to Visit: {url || newSlug}
            </Link>
          </p>
        </div>
      </div>
    )
  }

  if (status === 'expired') {
    return (
      <div className="min-h-screen flex items-center justify-center p-6" style={{ background: '#0f172a', color: '#e5e7eb' }}>
        <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#111827] shadow-2xl p-8 md:p-10 text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-red-500/20 text-red-300">
            <i className="fas fa-calendar-xmark text-2xl" />
          </div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">ShareBizz is expired</h1>
          <p className="mt-3 text-sm md:text-base text-[#9ca3af]">
            {pick(viewer.message, viewer.Message) ||
              'This ShareBizz has reached its validity end date and is no longer available.'}
          </p>
          {pick(viewer.expiryDateDisplay, viewer.ExpiryDateDisplay) && (
            <p className="mt-4 inline-flex items-center rounded-full border border-red-300/30 bg-red-500/10 px-4 py-1.5 text-sm text-red-200">
              Expired on: {pick(viewer.expiryDateDisplay, viewer.ExpiryDateDisplay)}
            </p>
          )}
        </div>
      </div>
    )
  }

  if (!card || !stylesReady) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 text-slate-600">
        Loading…
      </div>
    )
  }

  const phone = pick(card.phone, card.Phone) || ''
  const whatsapp = pick(card.whatsapp, card.Whatsapp) || ''
  const email = pick(card.email, card.Email) || ''
  const booking = appointmentLink(phone, whatsapp, email)
  const location = pick(card.location, card.Location) || ''
  const direction = pick(card.googleDirection, card.GoogleDirection) || ''
  const website = pick(card.website, card.Website) || ''
  const about = pick(card.about, card.About) || ''
  const category = pick(card.primaryCategoryTitle, card.PrimaryCategoryTitle) || ''
  const rawCover = pick(card.heroCoverUrl, card.HeroCoverUrl) || ''
  const rawLogo = pick(card.logoUrl, card.LogoUrl) || ''
  const logoFollowsCover = Boolean(rawLogo && rawCover && assetPath(rawLogo) === assetPath(rawCover))
  const cover = withUploadVersion(rawCover || defaultImg, edit?.revision ?? 0)
  const logo = withUploadVersion(logoFollowsCover ? defaultImg : rawLogo || defaultImg, edit?.revision ?? 0)
  const gst = pick(card.gstNumber, card.GstNumber) || ''
  const fullAddress = pick(card.fullAddress, card.FullAddress) || location
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(shareUrl)}`

  return (
    <PublicCardView
      demo={demo}
      edit={edit}
      card={card}
      heroName={heroName}
      defaultImg={defaultImg}
      services={services}
      offers={offers}
      products={products}
      gallery={gallery}
      videos={videos}
      paymentQrs={paymentQrs}
      social={social}
      hours={hours}
      appointmentEnabled={appointmentEnabled}
      phone={phone}
      whatsapp={whatsapp}
      email={email}
      booking={booking}
      location={location}
      direction={direction}
      website={website}
      about={about}
      category={category}
      cover={cover}
      logo={logo}
      gst={gst}
      fullAddress={fullAddress}
      qrSrc={qrSrc}
      waShare={waShare}
      setWaShare={setWaShare}
      onShareWa={onShareWa}
      onCopyLink={onCopyLink}
      openSection={openSection}
      setOpenSection={setOpenSection}
      videoModal={videoModal}
      setVideoModal={setVideoModal}
      galleryIdx={galleryIdx}
      setGalleryIdx={setGalleryIdx}
    />
  )
}
