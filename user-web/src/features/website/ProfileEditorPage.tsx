import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { websiteApi } from '@/features/website/websiteApi'
import { loadLocalAppointmentConfig } from '@/features/website/appointmentConfig'
import type { WebsiteOutletContext } from '@/features/website/WebsiteBuilderLayout'
import { PublicCardPage } from '@/features/public-card/PublicCardPage'
import {
  ProfileEditProvider,
  type DialogRequest,
  type ProfileEditApi,
} from '@/features/website/profileEditContext'

import type { OwnerData } from '@/features/website/profileEditorModel'
import { textOf, field, boolField, asRecords, companyFrom, readService, readProduct, readOffer, readGallery, withName, visibleOffers, visibleGallery, messageOf, ThemeDrawer } from '@/features/website/profileEditorModel'
import { EditorDialogs } from '@/features/website/ProfileEditorDialogs'
import { EditorChrome, stepForDialogKind } from '@/features/website/profileEditorUi'
export function ProfileEditorPage() {
  const { cardId, email } = useOutletContext<WebsiteOutletContext>()
  const [data, setData] = useState<OwnerData | null>(null)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogRequest | null>(null)
  const [themeOpen, setThemeOpen] = useState(false)
  const [editorStep, setEditorStep] = useState<number | null>(null)
  const dataRef = useRef<OwnerData | null>(null)
  const chain = useRef(Promise.resolve())
  dataRef.current = data

  const load = useCallback(async () => {
    if (!cardId) return
    const [business, companyRaw, serviceRaw, productRaw, offerRaw, galleryRaw, videoRaw, socialRaw, paymentRaw] =
      await Promise.all([
        websiteApi.getBusiness(cardId, email),
        websiteApi.getCompany(cardId, email),
        websiteApi.listServices(cardId, email),
        websiteApi.listProducts(cardId, email),
        websiteApi.listOffers(cardId, email),
        websiteApi.listGallery(cardId, email),
        websiteApi.getVideos(cardId, email),
        websiteApi.getSocial(cardId, email),
        websiteApi.getPayment(cardId, email),
      ])
    const urls = ((videoRaw.urls ?? videoRaw.Urls) as unknown[]) || []
    let appointmentConfig = field(companyRaw, 'appointmentConfig')
    if (!appointmentConfig) {
      const local = loadLocalAppointmentConfig(cardId)
      if (local.picked.length > 0) {
        appointmentConfig = JSON.stringify(local)
        try {
          await websiteApi.putAppointmentBooking(cardId, email, { config: appointmentConfig })
        } catch {
          /* Public card can still read this browser's saved appointment list. */
        }
      }
    }
    const next: OwnerData = {
      slug: field(business, 'slug') || String(cardId),
      company: companyFrom(companyRaw),
      services: asRecords(serviceRaw).map(readService),
      products: asRecords(productRaw).map(readProduct),
      offers: asRecords(offerRaw).map(readOffer),
      gallery: asRecords(galleryRaw).map(readGallery),
      videos: urls.map((url) => textOf(url)),
      social: {
        fb: field(socialRaw, 'fb'),
        twitter: field(socialRaw, 'twitter'),
        instagram: field(socialRaw, 'instagram'),
        linkedin: field(socialRaw, 'linkedin'),
        youtube: field(socialRaw, 'youtube'),
        pinterest: field(socialRaw, 'pinterest'),
        google: field(socialRaw, 'google'),
      },
      payment: {
        paytm: field(paymentRaw, 'paytm'),
        googlePay: field(paymentRaw, 'googlePay'),
        phonePay: field(paymentRaw, 'phonePay'),
        paytmQr: field(paymentRaw, 'paytmQr'),
        googlePayQr: field(paymentRaw, 'googlePayQr'),
        phonePayQr: field(paymentRaw, 'phonePayQr'),
        paytmQrUrl: field(paymentRaw, 'paytmQrUrl'),
        googlePayQrUrl: field(paymentRaw, 'googlePayQrUrl'),
        phonePayQrUrl: field(paymentRaw, 'phonePayQrUrl'),
        accountNo: field(paymentRaw, 'accountNo'),
        ifsc: field(paymentRaw, 'ifsc'),
        acName: field(paymentRaw, 'acName'),
        bankName: field(paymentRaw, 'bankName'),
        acType: field(paymentRaw, 'acType'),
      },
      logoUrl: field(companyRaw, 'logoUrl'),
      heroUrl: field(companyRaw, 'heroImageUrl'),
      appointmentBookingEnabled: boolField(companyRaw, 'appointmentBookingEnabled'),
      appointmentConfig,
    }
    dataRef.current = next
    setData(next)
  }, [cardId, email])

  useEffect(() => {
    if (!cardId) return
    let cancelled = false
    ;(async () => {
      try {
        await load()
      } catch (e) {
        if (!cancelled) setError(messageOf(e))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [cardId, load])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 3200)
    return () => window.clearTimeout(timer)
  }, [notice])

  function runExclusive<T>(task: () => Promise<T>) {
    const run = chain.current.then(task, task)
    chain.current = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  async function refresh() {
    await load()
    setRevision((n) => n + 1)
  }

  const api = useMemo<ProfileEditApi | null>(() => {
    if (!cardId || !data) return null
    const missing = (): never => {
      throw new Error('Could not match this item. Reload the page.')
    }
    return {
      revision,
      cardId,
      company: data.company,
      offerCount: data.offers.length,
      productCount: data.products.length,
      galleryCount: data.gallery.length,
      editorStep,
      openDialog: (request) => {
        setEditorStep(stepForDialogKind(request.kind))
        setThemeOpen(false)
        setDialog(request)
      },
      openThemeDrawer: () => {
        setEditorStep(7)
        setDialog(null)
        setThemeOpen(true)
      },
      openStep: (index) => {
        const step = Math.min(7, Math.max(0, index))
        setEditorStep(step)
        if (step === 7) {
          setDialog(null)
          setThemeOpen(true)
          return
        }
        const kind = (['identity', 'company', 'catalogue', 'offers', 'appointment', 'gallery-add', 'social'] as const)[step]
        setThemeOpen(false)
        setDialog((current) => (current?.kind === kind && current.surface === 'page' ? current : { kind, surface: 'page' }))
      },
      uploadCompanyImage: (kind, file, onProgress) =>
        runExclusive(async () => {
          await websiteApi.uploadCompanyImage(cardId, email, kind, file, onProgress)
          await refresh()
        }),
      patchCompany: (patch) =>
        runExclusive(async () => {
          const current = dataRef.current
          if (!current) return
          const next = { ...current.company, ...patch }
          await websiteApi.putCompany(cardId, email, next)
          await refresh()
        }),
      patchService: (index, patch) =>
        runExclusive(async () => {
          const row = withName(dataRef.current?.services || [])[index]
          if (!row) missing()
          await websiteApi.updateService(cardId, row.id, email, {
            productName: patch.productName ?? row.productName,
            productDescription: patch.productDescription ?? row.productDescription,
            productImage: row.productImage || null,
            productCategory: row.productCategory,
            categorySource: row.categorySource || null,
            displayOrder: row.displayOrder,
          })
          await refresh()
        }),
      patchProduct: (index, patch) =>
        runExclusive(async () => {
          const row = withName(dataRef.current?.products || [])[index]
          if (!row) missing()
          await websiteApi.updateProduct(cardId, row.id, email, {
            productName: patch.productName ?? row.productName,
            productDescription: patch.productDescription ?? row.productDescription,
            productImage: row.productImage || null,
            productCategory: row.productCategory,
            categorySource: row.categorySource || null,
            mrp: patch.mrp ?? row.mrp,
            sellingPrice: patch.sellingPrice ?? row.sellingPrice,
            priceType: row.priceType || null,
            pricingUnit: row.pricingUnit,
            ctaText: row.ctaText,
            displayOrder: row.displayOrder,
          })
          await refresh()
        }),
      patchOffer: (index, patch) =>
        runExclusive(async () => {
          const row = visibleOffers(dataRef.current?.offers || [])[index]
          if (!row) missing()
          await websiteApi.updateOffer(cardId, row.id, email, {
            offerTitle: patch.offerTitle ?? row.offerTitle,
            offerDescription: patch.offerDescription ?? row.offerDescription,
            offerImage: row.offerImage || null,
            badge: (patch.badge ?? row.badge) || null,
            discountPercentage: patch.discountPercentage ?? row.discountPercentage,
            status: row.status,
            displayOrder: row.displayOrder,
            startDate: row.startDate,
            startTime: row.startTime,
            endDate: row.endDate,
            endTime: row.endTime,
          })
          await refresh()
        }),
      removeService: async (index) => {
        const row = withName(dataRef.current?.services || [])[index]
        if (!row) return setNotice('Could not match this service.')
        if (!window.confirm(`Delete ${row.productName}?`)) return
        try {
          await websiteApi.deleteService(cardId, row.id, email)
          await refresh()
        } catch (e) {
          setNotice(messageOf(e))
        }
      },
      removeProduct: async (index) => {
        const row = withName(dataRef.current?.products || [])[index]
        if (!row) return setNotice('Could not match this product.')
        if (!window.confirm(`Delete ${row.productName}?`)) return
        try {
          await websiteApi.deleteProduct(cardId, row.id, email)
          await refresh()
        } catch (e) {
          setNotice(messageOf(e))
        }
      },
      removeOffer: async (index) => {
        const row = visibleOffers(dataRef.current?.offers || [])[index]
        if (!row) return setNotice('Could not match this offer.')
        if (!window.confirm(`Delete ${row.offerTitle}?`)) return
        try {
          await websiteApi.deleteOffer(cardId, row.id, email)
          await refresh()
        } catch (e) {
          setNotice(messageOf(e))
        }
      },
      removeGallery: async (index) => {
        const row = visibleGallery(dataRef.current?.gallery || [])[index]
        if (!row) return setNotice('Could not match this image.')
        if (!window.confirm('Delete this image?')) return
        try {
          await websiteApi.deleteGallery(cardId, row.id, email)
          await refresh()
        } catch (e) {
          setNotice(messageOf(e))
        }
      },
    }
    // refresh closes over load, which is stable for cardId/email
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId, email, data, revision, editorStep])

  if (!cardId) return null
  if (error) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, fontFamily: 'Poppins, Inter, sans-serif' }}>
        <p>{error}</p>
      </div>
    )
  }
  if (!data || !api) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, color: '#64748b' }}>
        Loading profile…
      </div>
    )
  }

  return (
    <ProfileEditProvider value={api}>
      <PublicCardPage forcedSlug={data.slug} />
      <ThemeDrawer
        open={themeOpen}
        cardId={cardId}
        email={email}
        slug={data.slug}
        businessName={[data.company.firstName, data.company.lastName].filter(Boolean).join(' ') || data.slug}
        onClose={() => {
          setThemeOpen(false)
          void refresh()
        }}
        onApplied={refresh}
      />
      {notice ? (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 70,
            background: '#111827',
            color: '#fff',
            borderRadius: 10,
            padding: '10px 14px',
            fontFamily: 'Poppins, Inter, sans-serif',
            fontSize: 14,
          }}
        >
          {notice}
        </div>
      ) : null}
      {dialog ? (
        <EditorChrome mode={dialog.surface === 'page' ? 'page' : 'modal'} step={stepForDialogKind(dialog.kind)}>
          <EditorDialogs
            key={`${dialog.kind}-${'index' in dialog ? dialog.index : ''}`}
            request={dialog}
            cardId={cardId}
            email={email}
            data={data}
            onClose={() => {
              setDialog(null)
              void refresh()
            }}
            onSaved={async () => {
              setDialog(null)
              await refresh()
            }}
            onRefresh={refresh}
            onError={(message) => setNotice(message)}
          />
        </EditorChrome>
      ) : null}
    </ProfileEditProvider>
  )
}

