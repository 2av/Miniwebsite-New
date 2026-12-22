import { EditSaveBar, HoursField, InlineText, MiniIcon } from '@/features/website/profileEditorUi'
import { AppointmentRequestForm, readPublicAppointmentConfig } from '@/features/public-card/AppointmentRequestForm'
import { SAMPLE_WEBSITE, gstError, gstText } from '@/features/website/profileFieldRules'
import {
  BANNER_OFFSET,
  EditorBanner,
  ProductCta,
  ProductPriceLine,
  absHttp,
  appointmentLink,
  offerBadgeError,
  offerDescriptionError,
  offerTitleError,
  offerWhen,
  parseVideo,
  pick,
  pricingDescriptionError,
  pricingTitleError,
  productPriceKind,
  serviceDescriptionError,
  serviceNameError,
  type BusinessHour,
  type OfferItem,
  type PaymentQr,
  type ProductItem,
  type PublicCard,
  type ServiceItem,
  type SocialLink,
} from '@/features/public-card/publicCardParts'
import { useState, type Dispatch, type SetStateAction } from 'react'
import { useProfileEdit } from '@/features/website/profileEditContext'
import { defaultDesignLayout, designLayoutCss, navChoices, resolveDesignLayout } from '@/features/website/designLayout'

type CardVideo = ReturnType<typeof parseVideo>

export function PublicCardView({
  demo,
  edit,
  card,
  heroName,
  defaultImg,
  services,
  offers,
  products,
  gallery,
  videos,
  paymentQrs,
  social,
  hours,
  appointmentEnabled,
  phone,
  whatsapp,
  email,
  booking,
  location,
  direction,
  website,
  about,
  category,
  cover,
  logo,
  gst,
  fullAddress,
  qrSrc,
  waShare,
  setWaShare,
  onShareWa,
  onCopyLink,
  openSection,
  setOpenSection,
  videoModal,
  setVideoModal,
  galleryIdx,
  setGalleryIdx,
}: {
  demo: boolean
  edit: ReturnType<typeof useProfileEdit>
  card: PublicCard
  heroName: string
  defaultImg: string
  services: ServiceItem[]
  offers: OfferItem[]
  products: ProductItem[]
  gallery: string[]
  videos: CardVideo[]
  paymentQrs: PaymentQr[]
  social: SocialLink[]
  hours: BusinessHour[]
  appointmentEnabled: boolean
  phone: string
  whatsapp: string
  email: string
  booking: ReturnType<typeof appointmentLink>
  location: string
  direction: string
  website: string
  about: string
  category: string
  cover: string
  logo: string
  gst: string
  fullAddress: string
  qrSrc: string
  waShare: string
  setWaShare: Dispatch<SetStateAction<string>>
  onShareWa: () => void
  onCopyLink: () => void | Promise<void>
  openSection: string | null
  setOpenSection: Dispatch<SetStateAction<string | null>>
  videoModal: string | null
  setVideoModal: Dispatch<SetStateAction<string | null>>
  galleryIdx: number | null
  setGalleryIdx: Dispatch<SetStateAction<number | null>>
}) {
  const cardId = Number(pick(card.id, card.Id) ?? edit?.cardId ?? 0)
  const savedLayout = resolveDesignLayout(cardId || undefined, pick(card.designLayout, card.DesignLayout))
  const layout = savedLayout ?? defaultDesignLayout()
  const navItems = navChoices(layout.nav).filter((item) => {
    if (item.id === 'services') return services.length > 0
    if (item.id === 'offers') return offers.length > 0
    if (item.id === 'shop') return products.length > 0
    if (item.id === 'gallery') return gallery.length > 0
    if (item.id === 'appointment') return appointmentEnabled
    if (item.id === 'about') return Boolean(about)
    if (item.id === 'videos') return videos.length > 0
    if (item.id === 'contact') return Boolean(email || phone || whatsapp || location || direction)
    return true
  })
  const [bookingOpen, setBookingOpen] = useState(false)
  const [copiedUpi, setCopiedUpi] = useState<string | null>(null)
  const appointmentConfig = readPublicAppointmentConfig(
    pick(card.id, card.Id) ?? edit?.cardId,
    pick(card.appointmentConfig, card.AppointmentConfig),
  )

  async function copyUpi(key: string, value: string) {
    const upi = value.trim()
    if (!upi) return
    try {
      await navigator.clipboard.writeText(upi)
    } catch {
      const area = document.createElement('textarea')
      area.value = upi
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.left = '-9999px'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
    }
    setCopiedUpi(key)
    window.setTimeout(() => setCopiedUpi((current) => (current === key ? null : current)), 1600)
  }
  return (
    <>
      {edit ? <EditorBanner /> : null}
      {savedLayout ? <style>{designLayoutCss(savedLayout)}</style> : null}
      <div className={savedLayout ? 'app-container mw-design-ordered' : 'app-container'}>
        <section id="mw-hero" className="mw-hero relative" style={edit ? { scrollMarginTop: BANNER_OFFSET } : undefined}>
          <div className="h-64 md:h-80 w-full overflow-hidden relative">
            <img
              src={cover}
              alt="Cover"
              className="w-full h-full object-cover opacity-60"
              onError={(e) => {
                ;(e.target as HTMLImageElement).src = defaultImg
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-bgbase to-transparent" style={{ pointerEvents: 'none' }} />
          </div>
          <div className="mw-section-padding relative -mt-24 text-center z-10 flex flex-col items-center">
            <div className="w-32 h-32 rounded-full border-4 border-bgbase shadow-card overflow-hidden mb-4 relative">
              <img
                src={logo}
                alt="Logo"
                className="w-full h-full object-cover"
                onError={(e) => {
                  ;(e.target as HTMLImageElement).src = defaultImg
                }}
              />
            </div>
            <h1 className="text-3xl md:text-4xl font-bold mb-1">{heroName}</h1>
            {category ? (
              <p className="text-heading font-semibold text-base md:text-lg mb-3 mt-0">{category}</p>
            ) : null}
            <div className="flex gap-4 w-full max-w-sm justify-center">
              {phone ? (
                <a
                  href={`tel:${phone}`}
                  className="flex-1 bg-cardbg border border-primary text-primary py-3 px-4 rounded-theme hover:bg-primary hover:text-bgbase transition-colors flex items-center justify-center gap-2 font-medium"
                >
                  <i className="fas fa-phone-alt" /> Call Now
                </a>
              ) : null}
              {whatsapp ? (
                <a
                  href={`https://wa.me/${whatsapp.replace(/\D/g, '')}`}
                  className="flex-1 bg-cardbg border border-primary text-primary py-3 px-4 rounded-theme hover:bg-primary hover:text-bgbase transition-colors flex items-center justify-center gap-2 font-medium"
                >
                  <i className="fab fa-whatsapp" /> WhatsApp
                </a>
              ) : null}
            </div>
          </div>
        </section>

        {social.length > 0 && (
          <section id="mw-social" className="mw-social-links pb-6 flex justify-center gap-5" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
            {social.map((s, i) => (
              <a
                key={i}
                href={pick(s.url, s.Url)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 rounded-full bg-cardbg flex items-center justify-center text-primary hover:bg-primary hover:text-bgbase transition"
              >
                <i className={`fab fa-${pick(s.icon, s.Icon)}`} />
              </a>
            ))}
          </section>
        )}

        {about ? (
          <section id="mw-about" className="mw-business-intro mw-section-padding text-center" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
            <p className="text-sm md:text-base leading-relaxed max-w-3xl mx-auto whitespace-pre-line">{about}</p>
          </section>
        ) : null}

        {(email || phone || whatsapp || location || direction) && (
          <section id="mw-contact" className="mw-action-grid mw-section-padding" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
            <h2 className="mw-section-title">Contact</h2>
            <div className="grid grid-cols-2 gap-4 max-w-4xl mx-auto">
              {email ? (
                <div className="mw-card p-4 flex flex-col gap-2">
                  <span className="mw-contact-icon inline-flex w-10 h-10 items-center justify-center rounded-theme text-primary">
                    <i className="fas fa-envelope text-xl" />
                  </span>
                  <h3 className="text-xs uppercase tracking-wider text-textmain mt-2">Email Address</h3>
                  <p className="text-heading font-medium text-sm truncate">{email}</p>
                </div>
              ) : null}
              {phone ? (
                <div className="mw-card p-4 flex flex-col gap-2">
                  <span className="mw-contact-icon inline-flex w-10 h-10 items-center justify-center rounded-theme text-primary">
                    <i className="fas fa-phone-alt text-xl" />
                  </span>
                  <h3 className="text-xs uppercase tracking-wider text-textmain mt-2">Phone Number</h3>
                  <p className="text-heading font-medium text-sm">{phone}</p>
                </div>
              ) : null}
              {location ? (
                <div className="mw-card p-4 flex flex-col gap-2">
                  <span className="mw-contact-icon inline-flex w-10 h-10 items-center justify-center rounded-theme text-primary">
                    <i className="fas fa-map-marker-alt text-xl" />
                  </span>
                  <h3 className="text-xs uppercase tracking-wider text-textmain mt-2">Location</h3>
                  <p className="text-heading font-medium text-sm">{location}</p>
                </div>
              ) : null}
              {direction ? (
                <div className="mw-card p-4 flex flex-col gap-2">
                  <span className="mw-contact-icon inline-flex w-10 h-10 items-center justify-center rounded-theme text-primary">
                    <i className="fas fa-directions text-xl" />
                  </span>
                  <h3 className="text-xs uppercase tracking-wider text-textmain mt-2">Google Direction</h3>
                  <a
                    href={absHttp(direction)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-heading font-medium text-sm truncate hover:underline"
                  >
                    Get Directions
                  </a>
                </div>
              ) : null}
            </div>
          </section>
        )}

        {appointmentEnabled ? (
          <section id="mw-appointment" className="mw-appointment mw-section-padding" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
            <h2 className="mw-section-title">Appointment Booking</h2>
            <div className="max-w-md mx-auto text-center">
              <p className="text-sm md:text-base mb-4">Choose a time that works for you. We will confirm your appointment.</p>
              {booking ? (
                <button
                  type="button"
                  onClick={() => setBookingOpen(true)}
                  className="inline-flex items-center justify-center gap-2 bg-cardbg border border-primary text-primary py-3 px-6 rounded-theme hover:bg-primary hover:text-bgbase transition-colors font-medium"
                >
                  <i className="fas fa-calendar-check" /> Book Appointment
                </button>
              ) : (
                <p className="text-sm">
                  {edit
                    ? 'Add a phone, WhatsApp number, or email so visitors can request an appointment.'
                    : 'Contact us to book an appointment.'}
                </p>
              )}
            </div>
          </section>
        ) : null}

        <section id="mw-share" className="mw-qr-share mw-section-padding bg-cardbg/50">
          <h2 className="mw-section-title">Share Profile</h2>
          <div className="max-w-md mx-auto mw-card p-6 text-center">
            <div className="bg-white p-2 w-40 h-40 mx-auto rounded-lg mb-6">
              <img src={qrSrc} alt="QR Code" className="w-full h-full" />
            </div>
            <div className="space-y-4">
              <input
                type="tel"
                placeholder="Enter WhatsApp Number"
                className="mw-input"
                maxLength={15}
                value={waShare}
                onChange={(e) => setWaShare(e.target.value)}
              />
              <div className="flex gap-3 items-center">
                <button
                  type="button"
                  onClick={onShareWa}
                  style={{ background: 'var(--mw-offer-cta-bg)', color: '#111' }}
                  className="mw-share-btn flex-1 bg-cardbg border border-primary text-primary py-3 px-4 rounded-theme flex items-center justify-center gap-2 font-medium cursor-pointer"
                >
                  <i className="fab fa-whatsapp" /> Share on WhatsApp
                </button>
              </div>
              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={onCopyLink}
                  className="mw-share-btn flex-1 bg-cardbg border border-primary text-primary py-3 px-4 rounded-theme flex items-center justify-center gap-2 font-medium cursor-pointer"
                >
                  Share Link
                </button>
              </div>
            </div>
          </div>
        </section>

        {services.length > 0 && (
          <section id="mw-services" className="mw-services mw-section-padding bg-cardbg/30" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
            <EditSaveBar
              enabled={false}
              editing={openSection === 'services'}
              editLabel="Edit services"
              onEdit={() => setOpenSection((current) => (current === 'services' ? null : 'services'))}
            >
            <h2 className="mw-section-title">Our Services</h2>
            {services.length === 0 ? (
              <p className="text-sm text-textmain text-center">No services yet.</p>
            ) : (
              <div className="mw-grid-services">
                {services.map((svc, i) => (
                  <div key={i} className="mw-card mw-offer-card mw-service-card bg-cardbg rounded-theme overflow-hidden relative">
                    <div className="mw-service-image-wrap" style={{ position: 'relative' }}>
                      <img
                        src={pick(svc.imageUrl, svc.ImageUrl) || defaultImg}
                        alt={pick(svc.name, svc.Name) || ''}
                        onError={(e) => {
                          ;(e.target as HTMLImageElement).src = defaultImg
                        }}
                      />
                    </div>
                    <div className="p-5">
                      {edit && openSection === 'services' ? (
                        <>
                          <h3 className="text-heading font-semibold text-lg mb-1">
                            <InlineText
                              draftId={`service-${i}-name`}
                              block
                              maxLength={30}
                              value={pick(svc.name, svc.Name) || ''}
                              placeholder="Enter service name (e.g. Haircut, AC Repair)"
                              validate={serviceNameError}
                              onSave={(value) => edit.patchService(i, { productName: value.trim().slice(0, 30) })}
                            />
                          </h3>
                          <InlineText
                            draftId={`service-${i}-description`}
                            block
                            multiline
                            maxLength={400}
                            className="mw-service-desc-preview text-sm text-textmain"
                            value={pick(svc.description, svc.Description) || ''}
                            placeholder="Describe your service in short (features, benefits, pricing idea)"
                            validate={serviceDescriptionError}
                            onSave={(value) => edit.patchService(i, { productDescription: value.trim().slice(0, 400) })}
                          />
                        </>
                      ) : (
                        <>
                          <h3 className="text-heading font-semibold text-lg mb-1">{pick(svc.name, svc.Name)}</h3>
                          <p className="mw-service-desc-preview text-sm text-textmain line-clamp-3">
                            {pick(svc.description, svc.Description) || 'Contact us for details.'}
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            </EditSaveBar>
          </section>
        )}

        {offers.length > 0 && (
          <section id="mw-offers" className="mw-offers mw-section-padding" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
            <EditSaveBar
              enabled={false}
              editing={openSection === 'offers'}
              editLabel="Edit offers"
              onEdit={() => setOpenSection((current) => (current === 'offers' ? null : 'offers'))}
            >
            <h2 className="mw-section-title">Special Offers</h2>
            {offers.length === 0 ? (
              <p className="text-sm text-textmain text-center">No offers yet.</p>
            ) : (
              <div className="mw-grid-offers">
                {offers.map((o, i) => {
                  const discount = pick(o.discountPercentage, o.DiscountPercentage) || 0
                  return (
                    <div key={i} className="mw-card mw-offer-card bg-cardbg rounded-theme overflow-hidden" style={{ position: 'relative' }}>
                      <img
                        src={pick(o.imageUrl, o.ImageUrl) || defaultImg}
                        alt={pick(o.title, o.Title) || ''}
                        className="w-full aspect-video object-cover"
                        onError={(e) => {
                          ;(e.target as HTMLImageElement).src = defaultImg
                        }}
                      />
                      {edit && openSection === 'offers' ? (
                        <span style={{ position: 'absolute', top: 8, right: 8, display: 'flex', gap: 6, zIndex: 2 }}>
                          <MiniIcon label="Delete offer" icon="fa-trash" tone="danger" onClick={() => void edit.removeOffer(i)} />
                        </span>
                      ) : null}
                      <div className="p-5">
                        {!(edit && openSection === 'offers') && pick(o.badge, o.Badge) ? (
                          <span className="text-xs uppercase tracking-wider text-primary">{pick(o.badge, o.Badge)}</span>
                        ) : null}
                        {edit && openSection === 'offers' ? (
                          <>
                            <InlineText
                              draftId={`offer-${i}-badge`}
                              value={pick(o.badge, o.Badge) || ''}
                              placeholder="e.g. Flat 20% Off"
                              maxLength={20}
                              validate={offerBadgeError}
                              className="text-xs uppercase tracking-wider text-primary"
                              onSave={(value) => edit.patchOffer(i, { badge: value.trim().slice(0, 20) })}
                            />
                            <h3 className="text-heading font-semibold text-lg">
                              <InlineText
                                draftId={`offer-${i}-title`}
                                block
                                value={pick(o.title, o.Title) || ''}
                                placeholder="Offer title"
                                validate={offerTitleError}
                                onSave={(value) => edit.patchOffer(i, { offerTitle: value.trim() })}
                              />
                            </h3>
                            <InlineText
                              draftId={`offer-${i}-description`}
                              block
                              multiline
                              maxLength={500}
                              className="text-sm text-textmain mt-1"
                              value={pick(o.description, o.Description) || ''}
                              placeholder="Explain the offer clearly (validity, benefits, conditions)"
                              validate={offerDescriptionError}
                              onSave={(value) => edit.patchOffer(i, { offerDescription: value.trim().slice(0, 500) })}
                            />
                            {offerWhen(o) ? <p className="text-sm text-textmain mt-2">{offerWhen(o)}</p> : null}
                          </>
                        ) : (
                          <>
                            <h3 className="text-heading font-semibold text-lg">{pick(o.title, o.Title)}</h3>
                            <p className="text-sm text-textmain mt-1">{pick(o.description, o.Description)}</p>
                            {discount > 0 ? <p className="text-primary font-semibold mt-2">{discount}% OFF</p> : null}
                            {offerWhen(o) ? <p className="text-sm text-textmain mt-2">{offerWhen(o)}</p> : null}
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            </EditSaveBar>
          </section>
        )}

        {products.length > 0 && (
          <section id="mw-products" className="mw-products mw-section-padding bg-cardbg/20" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
            <EditSaveBar
              enabled={false}
              editing={openSection === 'products'}
              editLabel="Edit products"
              onEdit={() => setOpenSection((current) => (current === 'products' ? null : 'products'))}
            >
            <h2 className="mw-section-title">Details &amp; Pricing</h2>
            {products.length === 0 ? (
              <p className="text-sm text-textmain text-center">No products yet.</p>
            ) : (
              <div className="mw-grid-products">
                {products.map((p, i) => {
                  const selling = pick(p.sellingPrice, p.SellingPrice) ?? 0
                  const kind = productPriceKind(String(pick(p.priceType, p.PriceType) || ''))
                  const unit = pick(p.pricingUnit, p.PricingUnit) || ''
                  const cta = pick(p.ctaText, p.CtaText) || ''
                  const category = pick(p.categoryLabel, p.CategoryLabel) || ''
                  return (
                    <div key={i} className="mw-card p-4" style={{ position: 'relative' }}>
                      <img
                        src={pick(p.imageUrl, p.ImageUrl) || defaultImg}
                        alt={pick(p.name, p.Name) || ''}
                        className="w-full aspect-square object-cover rounded-theme mb-3"
                        onError={(e) => {
                          ;(e.target as HTMLImageElement).src = defaultImg
                        }}
                      />
                      {edit && openSection === 'products' ? (
                        <span style={{ position: 'absolute', top: 16, right: 16, display: 'flex', gap: 6 }}>
                          <MiniIcon label="Delete product" icon="fa-trash" tone="danger" onClick={() => void edit.removeProduct(i)} />
                        </span>
                      ) : null}
                      {edit && openSection === 'products' ? (
                        <>
                          {category ? <p className="text-xs uppercase tracking-wider text-primary mb-1">{category}</p> : null}
                          <h3 className="text-heading font-semibold">
                            <InlineText
                              draftId={`product-${i}-name`}
                              block
                              maxLength={30}
                              value={pick(p.name, p.Name) || ''}
                              placeholder="Enter item/service name"
                              validate={pricingTitleError}
                              onSave={(value) => edit.patchProduct(i, { productName: value.trim().slice(0, 30) })}
                            />
                          </h3>
                          <InlineText
                            draftId={`product-${i}-description`}
                            block
                            multiline
                            maxLength={400}
                            className="text-sm text-textmain"
                            value={pick(p.description, p.Description) || ''}
                            placeholder="Add short details (features, usage, service info)"
                            validate={pricingDescriptionError}
                            onSave={(value) => edit.patchProduct(i, { productDescription: value.trim().slice(0, 400) })}
                          />
                          <ProductPriceLine kind={kind} selling={selling} unit={unit} />
                          <ProductCta text={cta} />
                        </>
                      ) : (
                        <>
                          {category ? <p className="text-xs uppercase tracking-wider text-primary mb-1">{category}</p> : null}
                          <h3 className="text-heading font-semibold">{pick(p.name, p.Name)}</h3>
                          <p className="text-sm text-textmain line-clamp-2">{pick(p.description, p.Description)}</p>
                          <ProductPriceLine kind={kind} selling={selling} unit={unit} />
                          <ProductCta text={cta} />
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            </EditSaveBar>
          </section>
        )}

        {videos.length > 0 && (
          <section id="mw-videos" className="mw-video-gallery mw-section-padding bg-cardbg/20" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
            <h2 className="mw-section-title">Videos</h2>
            <div className="mw-grid-videos">
              {videos.map((v, idx) =>
                v.playMode === 'iframe' ? (
                  <button
                    type="button"
                    key={idx}
                    className="mw-video-item mw-card aspect-video relative group cursor-pointer overflow-hidden block w-full"
                    onClick={() => setVideoModal(v.embedUrl)}
                  >
                    <img src={v.thumb} className="w-full h-full object-cover opacity-60" alt={v.title} />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-12 h-12 bg-primary/90 text-bgbase rounded-full flex items-center justify-center text-xl shadow-lg">
                        <i className="fas fa-play ml-1" />
                      </div>
                    </div>
                  </button>
                ) : (
                  <a
                    key={idx}
                    href={v.watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mw-video-item mw-card aspect-video relative group cursor-pointer overflow-hidden block no-underline"
                  >
                    <img src={v.thumb} className="w-full h-full object-cover opacity-60" alt={v.title} />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-12 h-12 bg-primary/90 text-bgbase rounded-full flex items-center justify-center text-xl shadow-lg">
                        <i className="fas fa-external-link-alt ml-0.5" />
                      </div>
                    </div>
                  </a>
                ),
              )}
            </div>
          </section>
        )}

        {gallery.length > 0 && (
          <section id="mw-gallery" className="mw-image-gallery mw-section-padding" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
            <h2 className="mw-section-title">Image Gallery</h2>
            <div className="mw-grid-gallery">
              {gallery.map((src, i) =>
                edit && openSection === 'gallery' ? (
                  <div key={i} style={{ position: 'relative' }}>
                    <button
                      type="button"
                      className="aspect-square rounded-lg overflow-hidden border border-white/5 mw-gallery-item cursor-pointer group w-full"
                      onClick={() => setGalleryIdx(i)}
                    >
                      <img
                        src={src}
                        className="w-full h-full object-cover group-hover:scale-110 transition duration-300"
                        alt="Gallery"
                        onError={(e) => {
                          ;(e.target as HTMLImageElement).src = defaultImg
                        }}
                      />
                    </button>
                    <span style={{ position: 'absolute', top: 8, right: 8, zIndex: 2 }}>
                      <MiniIcon label="Delete image" icon="fa-trash" tone="danger" onClick={() => void edit.removeGallery(i)} />
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    key={i}
                    className="aspect-square rounded-lg overflow-hidden border border-white/5 mw-gallery-item cursor-pointer group"
                    onClick={() => setGalleryIdx(i)}
                  >
                    <img
                      src={src}
                      className="w-full h-full object-cover group-hover:scale-110 transition duration-300"
                      alt="Gallery"
                      onError={(e) => {
                        ;(e.target as HTMLImageElement).src = defaultImg
                      }}
                    />
                  </button>
                ),
              )}
            </div>
          </section>
        )}

        {paymentQrs.length > 0 && (
          <section id="mw-pay" className="mw-payment-qr mw-section-padding" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
            <h2 className="mw-section-title">Payment Details</h2>
            <div className="max-w-2xl mx-auto">
              <div className={`grid grid-cols-1 sm:grid-cols-2 ${paymentQrs.length >= 3 ? 'md:grid-cols-3' : ''} gap-6`}>
                {paymentQrs.map((qr, i) => {
                  const upi = pick(qr.upi, qr.Upi) || ''
                  const copyKey = `${i}:${upi}`
                  const copied = copiedUpi === copyKey
                  return (
                  <div key={i} className="mw-card p-6 text-center">
                    <h3 className="text-heading font-medium mb-4 uppercase tracking-widest text-sm">
                      {pick(qr.label, qr.Label)}
                    </h3>
                    {pick(qr.imageDataUrl, qr.ImageDataUrl) ? (
                      <div className="bg-white p-2 rounded-lg aspect-square w-40 mx-auto overflow-hidden">
                        <img
                          src={pick(qr.imageDataUrl, qr.ImageDataUrl)}
                          alt={`${pick(qr.label, qr.Label)} QR`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : null}
                    {upi ? (
                      <div className="mt-3 flex items-center justify-center gap-2">
                        <p className="text-heading font-medium text-sm break-all">{upi}</p>
                        <button
                          type="button"
                          className="inline-flex items-center justify-center w-8 h-8 shrink-0 rounded-theme border border-primary text-primary hover:bg-primary hover:text-bgbase transition-colors"
                          aria-label={copied ? 'UPI ID copied' : `Copy UPI ID ${upi}`}
                          title={copied ? 'Copied' : 'Copy UPI ID'}
                          onClick={() => void copyUpi(copyKey, upi)}
                        >
                          <i className={copied ? 'fas fa-check' : 'fas fa-copy'} />
                        </button>
                      </div>
                    ) : null}
                  </div>
                  )
                })}
              </div>
            </div>
          </section>
        )}

        <section id="mw-hours" className="mw-business-info mw-section-padding bg-cardbg/20" style={edit ? { position: 'relative', scrollMarginTop: BANNER_OFFSET } : undefined}>
          <EditSaveBar
            enabled={false}
            editing={openSection === 'business'}
            editLabel="Edit business details"
            onEdit={() => setOpenSection((current) => (current === 'business' ? null : 'business'))}
          >
          <h2 className="mw-section-title">Business Hours</h2>
          <div className="max-w-lg mx-auto">
            {edit && openSection === 'business' ? (
              <HoursField
                draftId="business-hours"
                active
                raw={edit.company.businessHours}
                rows={hours.map((bh) => ({ days: pick(bh.days, bh.Days) || '', hours: pick(bh.hours, bh.Hours) || '' }))}
                onSave={(value) => edit.patchCompany({ businessHours: value })}
              />
            ) : (
              <div className="space-y-3 text-sm md:text-base border-t border-b border-white/10 py-6">
                {hours.map((bh, i) => (
                  <div key={i} className="flex justify-between items-center">
                    <span className="text-textmain">{pick(bh.days, bh.Days)}</span>
                    <span className="text-heading font-medium">{pick(bh.hours, bh.Hours)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-8 text-center space-y-2 text-sm text-textmain">
              <p>
                <span className="text-heading">{heroName}</span>
              </p>
              {fullAddress || (edit && openSection === 'business') ? (
                <p>
                  Address: {fullAddress || 'Add address'}
                </p>
              ) : null}
              {(edit && openSection === 'business') || gst ? (
                <p>
                  GST No:{' '}
                  {edit && openSection === 'business' ? (
                    <InlineText
                      draftId="business-gst"
                      value={edit.company.gstNumber}
                      placeholder="Enter GST number (optional)"
                      className="text-heading"
                      maxLength={15}
                      normalize={gstText}
                      validate={gstError}
                      onSave={(value) => edit.patchCompany({ gstNumber: gstText(value) })}
                    />
                  ) : (
                    <span className="text-heading">{gst}</span>
                  )}
                </p>
              ) : null}
              {edit && openSection === 'business' ? (
                <div className="text-primary flex items-center justify-center gap-2 mt-2">
                  <i className="fas fa-globe" />
                  <InlineText
                    draftId="business-website"
                    value={edit.company.website}
                    placeholder={SAMPLE_WEBSITE}
                    onSave={(value) => edit.patchCompany({ website: value })}
                  />
                </div>
              ) : website ? (
                <a
                  href={absHttp(website)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline flex items-center justify-center gap-2 mt-2"
                >
                  <i className="fas fa-globe" /> {website.replace(/^https?:\/\//i, '')}
                </a>
              ) : null}
            </div>
          </div>
          </EditSaveBar>
        </section>

        <footer className="mw-footer mw-section-padding text-center border-t border-white/5 mt-8">
          <p className="text-xs text-textmain mb-2">
            &copy; {new Date().getFullYear()} {heroName}. All rights reserved.
          </p>
          <p className="text-[10px] uppercase tracking-widest text-textmain/50">
            Powered by <span className="text-primary">ShareBizz</span>
            {demo ? ' · Demo' : ''}
          </p>
        </footer>
      </div>

      <nav className="mw-sticky-nav">
        {navItems.map((item) => (
          <a key={item.id} href={item.href} className={`mw-nav-item${item.id === 'home' ? ' active' : ''}`} data-section={item.href.slice(1)}>
            <i className={`fas ${item.icon} mw-nav-icon`} />
            <span>{item.short}</span>
          </a>
        ))}
      </nav>

      {whatsapp ? (
        <a
          href={`https://wa.me/${whatsapp.replace(/\D/g, '')}`}
          className="mw-whatsapp-float"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="WhatsApp"
        >
          <i className="fab fa-whatsapp" />
        </a>
      ) : null}

      {bookingOpen ? (
        <AppointmentRequestForm
          slug={pick(card.slug, card.Slug) || String(pick(card.id, card.Id) || '')}
          config={appointmentConfig}
          phone={phone}
          whatsapp={whatsapp}
          email={email}
          onClose={() => setBookingOpen(false)}
        />
      ) : null}

      {videoModal ? (
        <div className="mw-video-modal open" aria-hidden="false">
          <button type="button" className="mw-video-modal-close" aria-label="Close" onClick={() => setVideoModal(null)}>
            <i className="fas fa-times" />
          </button>
          <div className="mw-video-modal-content">
            <iframe src={videoModal} title="Video" allow="autoplay; encrypted-media" allowFullScreen />
          </div>
        </div>
      ) : null}

      {galleryIdx !== null && gallery[galleryIdx] ? (
        <div className="mw-gallery-modal open" role="dialog" aria-modal="true">
          <button type="button" className="mw-gallery-modal-backdrop" aria-label="Close" onClick={() => setGalleryIdx(null)} />
          <div className="mw-gallery-modal-panel">
            <button type="button" className="mw-gallery-modal-close" onClick={() => setGalleryIdx(null)}>
              <i className="fas fa-times" />
            </button>
            <button
              type="button"
              className="mw-gallery-modal-prev"
              onClick={() => setGalleryIdx((galleryIdx - 1 + gallery.length) % gallery.length)}
            >
              <i className="fas fa-chevron-left" />
            </button>
            <button
              type="button"
              className="mw-gallery-modal-next"
              onClick={() => setGalleryIdx((galleryIdx + 1) % gallery.length)}
            >
              <i className="fas fa-chevron-right" />
            </button>
            <div className="mw-gallery-modal-stage">
              <img src={gallery[galleryIdx]} alt="Gallery" className="mw-gallery-modal-img" />
            </div>
            <div className="mw-gallery-modal-counter">
              {galleryIdx + 1} / {gallery.length}
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
