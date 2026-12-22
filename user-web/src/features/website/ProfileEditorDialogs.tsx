import { useState } from 'react'
import { pickVal, websiteApi } from '@/features/website/websiteApi'
import { type DialogRequest } from '@/features/website/profileEditContext'
import { CompanyProfileDialog } from '@/features/website/CompanyProfileDialog'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import { upiError } from '@/features/website/profileFieldRules'
import { imageKeyFrom, imageProblem, messageOf, squareImageProblem, visibleOffers, withName, type OwnerData } from '@/features/website/profileEditorModel'
import { AboutDialog } from '@/features/website/editorDialogs/AboutDialog'
import { AddressDialog } from '@/features/website/editorDialogs/AddressDialog'
import { AppointmentDialog } from '@/features/website/editorDialogs/AppointmentDialog'
import { ContactDialog } from '@/features/website/editorDialogs/ContactDialog'
import { MediaPortfolioDialog } from '@/features/website/editorDialogs/MediaPortfolioDialog'
import { HomeImagesDialog } from '@/features/website/editorDialogs/HomeImagesDialog'
import { ItemAddDialog } from '@/features/website/editorDialogs/ItemAddDialog'
import { OfferAddDialog } from '@/features/website/editorDialogs/OfferAddDialog'
import { PaymentDialog } from '@/features/website/editorDialogs/PaymentDialog'
import { PricingItemDialog } from '@/features/website/editorDialogs/PricingItemDialog'
import { SocialPaymentsDialog } from '@/features/website/editorDialogs/SocialPaymentsDialog'
import { IdentityDialog } from '@/features/website/editorDialogs/IdentityDialog'
import { ProductsServicesDialog } from '@/features/website/editorDialogs/ProductsServicesDialog'
import { OffersDialog } from '@/features/website/editorDialogs/OffersDialog'

export function EditorDialogs({
  request,
  cardId,
  email,
  data,
  onClose,
  onSaved,
  onRefresh,
  onError,
}: {
  request: DialogRequest
  cardId: number
  email: string
  data: OwnerData
  onClose: () => void
  onSaved: () => Promise<void>
  onRefresh: () => Promise<void>
  onError: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  async function run(task: () => Promise<void>, close = true) {
    setBusy(true)
    setFormError(null)
    try {
      await task()
      if (close) await onSaved()
      else await onRefresh()
    } catch (e) {
      const message = messageOf(e)
      setFormError(message)
      onError(message)
    } finally {
      setBusy(false)
    }
  }

  if (request.kind === 'identity') {
    return <IdentityDialog cardId={cardId} email={email} onClose={onClose} onRefresh={onRefresh} />
  }

  if (request.kind === 'offers') {
    return (
      <OffersDialog
        cardId={cardId}
        email={email}
        offers={data.offers}
        onClose={onClose}
        onRefresh={onRefresh}
      />
    )
  }

  if (request.kind === 'catalogue') {
    return (
      <ProductsServicesDialog
        cardId={cardId}
        email={email}
        services={data.services}
        products={data.products}
        onClose={onClose}
        onRefresh={onRefresh}
      />
    )
  }

  if (request.kind === 'images') {
    return (
      <HomeImagesDialog
        heroUrl={data.heroUrl}
        logoUrl={data.logoUrl}
        busy={busy}
        error={formError}
        onClose={onClose}
        onInvalid={setFormError}
        onUpload={async (kind, file, onProgress) => {
          let savedUrl = ''
          await run(async () => {
            const uploaded = await websiteApi.uploadCompanyImage(cardId, email, kind, file, onProgress)
            const key = kind === 'hero' ? 'heroImageUrl' : 'logoUrl'
            const pascal = kind === 'hero' ? 'HeroImageUrl' : 'LogoUrl'
            savedUrl = String(pickVal(uploaded.data ?? {}, key, pascal) ?? '')
            if (!savedUrl) throw new Error('Upload did not return an image.')
          }, false)
          if (!savedUrl) throw new Error('Upload failed.')
          return savedUrl
        }}
        onRemove={(kind) => run(() => websiteApi.deleteCompanyImage(cardId, email, kind).then(() => undefined), false)}
      />
    )
  }

  if (request.kind === 'logo' || request.kind === 'hero') {
    return (
      <EditorDialog title={request.kind === 'logo' ? 'Logo' : 'Cover image'} onClose={onClose}>
        {formError ? <p style={{ color: '#b42318' }}>{formError}</p> : null}
        <EditorField label="Upload image">
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              const problem = imageProblem(file)
              if (problem) {
                setFormError(problem)
                return
              }
              void run(() => websiteApi.uploadCompanyImage(cardId, email, request.kind as 'logo' | 'hero', file).then(() => undefined))
            }}
          />
        </EditorField>
        <EditorActions>
          <button
            type="button"
            className="mw-editor-ghost"
            disabled={busy}
            onClick={() => void run(() => websiteApi.deleteCompanyImage(cardId, email, request.kind as 'logo' | 'hero').then(() => undefined))}
          >
            Remove
          </button>
        </EditorActions>
      </EditorDialog>
    )
  }

  if (request.kind === 'service-image' || request.kind === 'product-image' || request.kind === 'offer-image') {
    const index = request.index
    return (
      <EditorDialog title="Change image" onClose={onClose}>
        {formError ? <p style={{ color: '#b42318' }}>{formError}</p> : null}
        <EditorField label="Upload image">
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              const problem = imageProblem(file)
              if (problem) {
                setFormError(problem)
                return
              }
              void run(async () => {
                if (request.kind === 'service-image') {
                  const row = withName(data.services)[index]
                  if (!row) throw new Error('Could not match this service.')
                  const uploaded = await websiteApi.uploadServiceImage(cardId, email, file)
                  const key = imageKeyFrom(uploaded.data)
                  if (!key) throw new Error('Upload did not return an image.')
                  await websiteApi.updateService(cardId, row.id, email, {
                    productName: row.productName,
                    productDescription: row.productDescription,
                    productImage: key,
                    productCategory: row.productCategory,
                    categorySource: row.categorySource || null,
                    displayOrder: row.displayOrder,
                  })
                  return
                }
                if (request.kind === 'product-image') {
                  const row = withName(data.products)[index]
                  if (!row) throw new Error('Could not match this product.')
                  const uploaded = await websiteApi.uploadCardImage(cardId, email, 'product', file)
                  const key = imageKeyFrom(uploaded.data)
                  if (!key) throw new Error('Upload did not return an image.')
                  await websiteApi.updateProduct(cardId, row.id, email, {
                    productName: row.productName,
                    productDescription: row.productDescription,
                    productImage: key,
                    productCategory: row.productCategory,
                    categorySource: row.categorySource || null,
                    mrp: row.mrp,
                    sellingPrice: row.sellingPrice,
                    priceType: row.priceType || null,
                    pricingUnit: row.pricingUnit,
                    ctaText: row.ctaText,
                    displayOrder: row.displayOrder,
                  })
                  return
                }
                const row = visibleOffers(data.offers)[index]
                if (!row) throw new Error('Could not match this offer.')
                const uploaded = await websiteApi.uploadCardImage(cardId, email, 'offer', file)
                const key = imageKeyFrom(uploaded.data)
                if (!key) throw new Error('Upload did not return an image.')
                await websiteApi.updateOffer(cardId, row.id, email, {
                  offerTitle: row.offerTitle,
                  offerDescription: row.offerDescription,
                  offerImage: key,
                  badge: row.badge || null,
                  discountPercentage: row.discountPercentage,
                  status: row.status,
                  displayOrder: row.displayOrder,
                  startDate: row.startDate,
                  startTime: row.startTime,
                  endDate: row.endDate,
                  endTime: row.endTime,
                })
              })
            }}
          />
        </EditorField>
      </EditorDialog>
    )
  }

  if (request.kind === 'address') {
    return <AddressDialog company={data.company} busy={busy} error={formError} onClose={onClose} onSubmit={(patch) => void run(() => websiteApi.putCompany(cardId, email, { ...data.company, ...patch }).then(() => undefined))} />
  }

  if (request.kind === 'company') {
    return (
      <CompanyProfileDialog
        cardId={cardId}
        email={email}
        company={data.company}
        logoUrl={data.logoUrl}
        heroUrl={data.heroUrl}
        onClose={onClose}
        onRefresh={onRefresh}
      />
    )
  }

  if (request.kind === 'service-add') {
    return (
      <ItemAddDialog
        title="Add service"
        busy={busy}
        error={formError}
        onClose={onClose}
        fields={['image', 'name', 'description']}
        imageLabel="Service Image"
        nameLabel="Service Name"
        namePlaceholder="Enter service name (e.g. Haircut, AC Repair)"
        nameMax={30}
        nameRequiredMessage="Service name is required."
        descriptionLabel="Service Description"
        descriptionPlaceholder="Describe your service in short (features, benefits, pricing idea)"
        descriptionMax={400}
        onSubmit={(values) =>
          void run(async () => {
            if (withName(data.services).length >= 10) throw new Error('You can add up to 10 services.')
            let productImage: string | null = null
            if (values.file) {
              const uploaded = await websiteApi.uploadServiceImage(cardId, email, values.file)
              productImage = imageKeyFrom(uploaded.data) || null
            }
            await websiteApi.createService(cardId, email, {
              productName: values.name,
              productDescription: values.description,
              productImage,
            })
          })
        }
      />
    )
  }

  if (request.kind === 'product-add') {
    return (
      <PricingItemDialog
        busy={busy}
        error={formError}
        primaryCategory={data.company.positionPrimary}
        onClose={onClose}
        onSubmit={(values) =>
          void run(async () => {
            if (data.products.length >= 60) throw new Error('You can add up to 60 products or services.')
            let productImage: string | null = null
            if (values.file) {
              const uploaded = await websiteApi.uploadCardImage(cardId, email, 'product', values.file)
              productImage = imageKeyFrom(uploaded.data) || null
            }
            const onRequest = values.priceType === 'Price on Request'
            await websiteApi.createProduct(cardId, email, {
              productName: values.title,
              productDescription: values.description,
              productImage,
              productCategory: null,
              categorySource: values.category,
              mrp: 0,
              sellingPrice: onRequest ? 0 : Number(values.price),
              priceType: values.priceType,
              pricingUnit: values.pricingUnit,
              ctaText: values.cta,
            })
          })
        }
      />
    )
  }

  if (request.kind === 'offer-add') {
    return (
      <OfferAddDialog
        busy={busy}
        error={formError}
        onClose={onClose}
        onSubmit={(values) =>
          void run(async () => {
            if (data.offers.length >= 5) throw new Error('You can add up to 5 special offers.')
            let offerImage: string | null = null
            if (values.file) {
              const uploaded = await websiteApi.uploadCardImage(cardId, email, 'offer', values.file)
              offerImage = imageKeyFrom(uploaded.data) || null
            }
            await websiteApi.createOffer(cardId, email, {
              offerTitle: values.title,
              offerDescription: values.description,
              offerImage,
              badge: values.badge || null,
              discountPercentage: 0,
              status: 'Active',
              startDate: values.startDate || null,
              startTime: values.startTime || null,
              endDate: values.endDate || null,
              endTime: values.endTime || null,
            })
          })
        }
      />
    )
  }

  if (request.kind === 'gallery-add' || request.kind === 'videos') {
    return (
      <MediaPortfolioDialog
        cardId={cardId}
        email={email}
        videos={data.videos}
        gallery={data.gallery}
        onClose={onClose}
        onRefresh={onRefresh}
      />
    )
  }

  if (request.kind === 'contact') {
    return (
      <ContactDialog
        company={data.company}
        busy={busy}
        error={formError}
        onClose={onClose}
        onSubmit={(patch) => void run(() => websiteApi.putCompany(cardId, email, { ...data.company, ...patch }).then(() => undefined))}
      />
    )
  }

  if (request.kind === 'about') {
    return (
      <AboutDialog
        about={data.company.aboutUs}
        busy={busy}
        error={formError}
        onClose={onClose}
        onSubmit={(aboutUs) => void run(() => websiteApi.putCompany(cardId, email, { ...data.company, aboutUs }).then(() => undefined))}
      />
    )
  }

  if (request.kind === 'appointment') {
    return (
      <AppointmentDialog
        cardId={cardId}
        email={email}
        enabled={data.appointmentBookingEnabled}
        savedConfig={data.appointmentConfig}
        services={data.services}
        products={data.products}
        offers={data.offers}
        onClose={onClose}
        onRefresh={onRefresh}
      />
    )
  }

  if (request.kind === 'social' || request.kind === 'payment') {
    return (
      <SocialPaymentsDialog
        cardId={cardId}
        email={email}
        social={data.social}
        payment={data.payment}
        company={data.company}
        onClose={onClose}
        onRefresh={onRefresh}
      />
    )
  }

  return (
    <PaymentDialog
      payment={data.payment}
      busy={busy}
      error={formError}
      onClose={onClose}
      onSubmit={(slots) =>
        void run(async () => {
          const body: Record<string, unknown> = {
            paytm: data.payment.paytm,
            googlePay: data.payment.googlePay,
            phonePay: data.payment.phonePay,
            paytmQr: data.payment.paytmQr,
            googlePayQr: data.payment.googlePayQr,
            phonePayQr: data.payment.phonePayQr,
            accountNo: data.payment.accountNo,
            ifsc: data.payment.ifsc,
            acName: data.payment.acName,
            bankName: data.payment.bankName,
            acType: data.payment.acType,
          }
          for (const slot of slots) {
            const format = upiError(slot.upi)
            if (format) throw new Error(format)
            let imageKey = slot.removed ? '' : slot.imageKey
            if (slot.file) {
              const problem = imageProblem(slot.file) || (await squareImageProblem(slot.file))
              if (problem) throw new Error(problem)
              const uploaded = await websiteApi.uploadCardImage(cardId, email, 'payment', slot.file)
              imageKey = imageKeyFrom(uploaded.data)
              if (!imageKey) throw new Error('Upload did not return an image.')
            }
            if (imageKey && !slot.upi.trim()) throw new Error('Enter UPI ID')
            body[slot.upiKey] = slot.upi.trim()
            body[slot.qrKey] = imageKey
          }
          await websiteApi.putPayment(cardId, email, body)
        })
      }
    />
  )
}
