import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { websiteApi } from '@/features/website/websiteApi'
import { useProfileEdit, type OwnedProduct, type OwnedService } from '@/features/website/profileEditContext'
import { EditorDialog } from '@/features/website/profileEditorUi'
import { imageKeyFrom, imageProblem, messageOf, withName } from '@/features/website/profileEditorModel'

const SERVICE_LIMIT = 10
const CATALOGUE_LIMIT = 60
const PRICE_TYPES = ['Fixed Price', 'Starting From', 'Price on Request']
const UNITS = ['Per item', 'Per hour', 'Per minute', 'Per day', 'Per visit', 'Per service', 'Per kg/Unit', 'Per Project']
const CTAS = ['Enquire', 'Get Details', 'Contact Now', 'Book Now', 'Schedule', 'Get Quote', 'Order Now', 'Buy Now', 'Know More']

type Entry = 'service' | 'product'

type ServiceForm = {
  id: number | null
  title: string
  description: string
  file: File | null
  imageKey: string
  preview: string
  category: string
  displayOrder: number
}

type Panel = {
  entry: Entry
  id: number | null
  category: string
  title: string
  description: string
  priceType: string
  price: string
  unit: string
  cta: string
  file: File | null
  imageKey: string
  preview: string
}

function blankPanel(entry: Entry): Panel {
  return {
    entry,
    id: null,
    category: '',
    title: '',
    description: '',
    priceType: 'Fixed Price',
    price: '',
    unit: entry === 'service' ? 'Per service' : 'Per item',
    cta: entry === 'service' ? 'Book Now' : 'Buy Now',
    file: null,
    imageKey: '',
    preview: '',
  }
}

function money(value: number) {
  return value.toLocaleString('en-IN')
}

function priceBits(item: OwnedProduct) {
  const type = /request/i.test(item.priceType) ? 'Price on Request' : /start/i.test(item.priceType) ? 'Starting From' : 'Fixed Price'
  if (type === 'Price on Request') return { type, amount: '' }
  return { type, amount: `₹${money(item.sellingPrice)}` }
}

export function ProductsServicesDialog({
  cardId,
  email,
  services,
  products,
  onClose,
  onRefresh,
}: {
  cardId: number
  email: string
  services: OwnedService[]
  products: OwnedProduct[]
  onClose: () => void
  onRefresh: () => Promise<void>
}) {
  const edit = useProfileEdit()
  const showcase = withName(services)
  const catalogue = withName(products)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [serviceForm, setServiceForm] = useState<ServiceForm | null>(null)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const categories = useMemo(() => {
    const names = new Set<string>()
    for (const item of [...showcase, ...catalogue]) {
      const name = item.categorySource.trim()
      if (name && !/^\d+$/.test(name)) names.add(name)
    }
    return [...names]
  }, [showcase, catalogue])

  const rows = catalogue.filter((item) => {
    const text = `${item.productName} ${item.productDescription}`.toLowerCase()
    if (query.trim() && !text.includes(query.trim().toLowerCase())) return false
    if (category !== 'All' && item.categorySource.trim() !== category) return false
    return true
  })

  function closeServiceForm() {
    setServiceForm((current) => {
      if (current?.preview.startsWith('blob:')) URL.revokeObjectURL(current.preview)
      return null
    })
  }

  function openNew(entry: Entry) {
    setError(null)
    if (entry === 'service') {
      if (serviceForm && serviceForm.id == null) {
        closeServiceForm()
        return
      }
      closeServiceForm()
      setServiceForm({
        id: null,
        title: '',
        description: '',
        file: null,
        imageKey: '',
        preview: '',
        category: '',
        displayOrder: showcase.length,
      })
      return
    }
    if (panel && panel.id == null) {
      closePanel()
      return
    }
    closePanel()
    setPanel(blankPanel('product'))
  }

  function closePanel() {
    setPanel((current) => {
      if (current?.preview.startsWith('blob:')) URL.revokeObjectURL(current.preview)
      return null
    })
  }

  function openService(item: OwnedService) {
    setError(null)
    closeServiceForm()
    setServiceForm({
      id: item.id,
      title: item.productName,
      description: item.productDescription,
      file: null,
      imageKey: item.productImage,
      preview: item.imageUrl,
      category: item.categorySource,
      displayOrder: item.displayOrder,
    })
  }

  function openProduct(item: OwnedProduct) {
    setError(null)
    closePanel()
    setPanel({
      entry: 'product',
      id: item.id,
      category: item.categorySource,
      title: item.productName,
      description: item.productDescription,
      priceType: priceBits(item).type,
      price: item.sellingPrice ? String(item.sellingPrice) : '',
      unit: item.pricingUnit || 'Per item',
      cta: item.ctaText || 'Buy Now',
      file: null,
      imageKey: item.productImage,
      preview: item.imageUrl,
    })
  }

  function pickCatalogueImage(file: File | null) {
    setPanel((current) => {
      if (!current) return current
      if (current.preview.startsWith('blob:')) URL.revokeObjectURL(current.preview)
      return { ...current, file, preview: file ? URL.createObjectURL(file) : current.imageKey ? current.preview : '' }
    })
  }

  async function removeService(item: OwnedService) {
    if (!window.confirm(`Remove ${item.productName}?`)) return
    setBusy(true)
    setError(null)
    try {
      await websiteApi.deleteService(cardId, item.id, email)
      await onRefresh()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  async function removeProduct(item: OwnedProduct) {
    if (!window.confirm(`Remove ${item.productName}?`)) return
    setBusy(true)
    setError(null)
    try {
      await websiteApi.deleteProduct(cardId, item.id, email)
      await onRefresh()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  function pickServiceImage(file: File | null) {
    setServiceForm((current) => {
      if (!current) return current
      if (current.preview.startsWith('blob:')) URL.revokeObjectURL(current.preview)
      return { ...current, file, preview: file ? URL.createObjectURL(file) : current.imageKey ? current.preview : '' }
    })
  }

  async function saveServiceForm() {
    if (!serviceForm) return false
    const title = serviceForm.title.trim()
    const description = serviceForm.description.trim()
    if (!title) {
      setError('Title is required.')
      return false
    }
    if (title.length > 30) {
      setError('Title can be at most 30 characters.')
      return false
    }
    if (description.length > 400) {
      setError('Description can be at most 400 characters.')
      return false
    }
    if (serviceForm.file) {
      const problem = imageProblem(serviceForm.file)
      if (problem) {
        setError(problem)
        return false
      }
    }
    if (serviceForm.id == null && showcase.length >= SERVICE_LIMIT) {
      setError(`You can add up to ${SERVICE_LIMIT} key services.`)
      return false
    }
    setBusy(true)
    setError(null)
    try {
      let imageKey = serviceForm.imageKey
      if (serviceForm.file) {
        const uploaded = await websiteApi.uploadServiceImage(cardId, email, serviceForm.file)
        imageKey = imageKeyFrom(uploaded.data) || imageKey
      }
      const body = {
        productName: title,
        productDescription: description,
        productImage: imageKey || null,
        productCategory: null,
        categorySource: serviceForm.category || null,
        displayOrder: serviceForm.displayOrder,
      }
      if (serviceForm.id == null) await websiteApi.createService(cardId, email, body)
      else await websiteApi.updateService(cardId, serviceForm.id, email, body)
      closeServiceForm()
      await onRefresh()
      return true
    } catch (e) {
      setError(messageOf(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function savePanel() {
    if (!panel) return false
    const title = panel.title.trim()
    const description = panel.description.trim()
    const categoryName = panel.category.trim()
    if (!categoryName) {
      setError('Product / Service category is required.')
      return false
    }
    if (categoryName.length > 30) {
      setError('Category can be at most 30 characters.')
      return false
    }
    if (!title) {
      setError('Title is required.')
      return false
    }
    if (title.length > 30) {
      setError('Title can be at most 30 characters.')
      return false
    }
    if (description.length > 400) {
      setError('Description can be at most 400 characters.')
      return false
    }
    if (panel.file) {
      const problem = imageProblem(panel.file)
      if (problem) {
        setError(problem)
        return false
      }
    }
    const onRequest = panel.priceType === 'Price on Request'
    if (panel.entry === 'product' && !onRequest && !/^\d{1,7}$/.test(panel.price.trim())) {
      setError('Enter a price up to 7 digits.')
      return false
    }
    if (panel.entry === 'service' && panel.id == null && showcase.length >= SERVICE_LIMIT) {
      setError(`You can add up to ${SERVICE_LIMIT} key services.`)
      return false
    }
    if (panel.entry === 'product' && panel.id == null && catalogue.length >= CATALOGUE_LIMIT) {
      setError(`You can add up to ${CATALOGUE_LIMIT} catalogue items.`)
      return false
    }

    setBusy(true)
    setError(null)
    try {
      let imageKey = panel.imageKey
      if (panel.file) {
        const uploaded =
          panel.entry === 'service'
            ? await websiteApi.uploadServiceImage(cardId, email, panel.file)
            : await websiteApi.uploadCardImage(cardId, email, 'product', panel.file)
        imageKey = imageKeyFrom(uploaded.data) || imageKey
      }
      if (panel.entry === 'service') {
        const body = {
          productName: title,
          productDescription: description,
          productImage: imageKey || null,
          productCategory: null,
          categorySource: categoryName,
          displayOrder: panel.id == null ? showcase.length : showcase.find((item) => item.id === panel.id)?.displayOrder ?? 0,
        }
        if (panel.id == null) await websiteApi.createService(cardId, email, body)
        else await websiteApi.updateService(cardId, panel.id, email, body)
      } else {
        const body = {
          productName: title,
          productDescription: description,
          productImage: imageKey || null,
          productCategory: null,
          categorySource: categoryName,
          mrp: 0,
          sellingPrice: onRequest ? 0 : Number(panel.price),
          priceType: panel.priceType,
          pricingUnit: panel.unit,
          ctaText: panel.cta,
          displayOrder: panel.id == null ? catalogue.length : catalogue.find((item) => item.id === panel.id)?.displayOrder ?? 0,
        }
        if (panel.id == null) await websiteApi.createProduct(cardId, email, body)
        else await websiteApi.updateProduct(cardId, panel.id, email, body)
      }
      closePanel()
      await onRefresh()
      return true
    } catch (e) {
      setError(messageOf(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function saveDraft() {
    if (serviceForm?.title.trim()) {
      const saved = await saveServiceForm()
      if (!saved) return
    } else if (panel?.title.trim()) {
      const saved = await savePanel()
      if (!saved) return
    } else {
      await onRefresh()
    }
    setNotice('Draft saved')
  }

  async function continueNext() {
    if (serviceForm?.title.trim()) {
      const saved = await saveServiceForm()
      if (!saved) return
    } else if (panel?.title.trim()) {
      const saved = await savePanel()
      if (!saved) return
    }
    edit?.openDialog({ kind: 'offers', surface: 'page' })
  }

  return (
    <EditorDialog title="Products & Services" onClose={onClose} busy={busy}>
      <div className="ps">
        <style>{PRODUCTS_CSS}</style>
        <div className="ps-main">
          <p className="ps-lead">Showcase your key services and detailed catalogue.</p>
          <nav className="ps-crumbs" aria-label="breadcrumb">
            <Link to="/dashboard">My DB Profile</Link>
            <span aria-hidden="true">/</span>
            <span>Products & Services</span>
          </nav>
          {error ? <p className="ps-error">{error}</p> : null}
          {notice ? <p className="ps-ok">{notice}</p> : null}

          <section className="ps-card">
            <header>
              <div>
                <h2>Services Showcase (Key Services)</h2>
                <p>Add up to {SERVICE_LIMIT} key services to highlight on your DB Profile.</p>
              </div>
              <div className="ps-head-actions">
                <span>
                  {showcase.length} / {SERVICE_LIMIT} Services
                </span>
                <button type="button" onClick={() => openNew('service')} disabled={busy || showcase.length >= SERVICE_LIMIT}>
                  + Add Service
                </button>
              </div>
            </header>
            <div className={`ps-slide${serviceForm ? ' is-open' : ''}`}>
              <div>
                {serviceForm ? (
                  <div className="ps-services ps-service-edit">
                    <label className="ps-pick">
                      {serviceForm.preview ? <img className="ps-thumb" src={serviceForm.preview} alt="" /> : <span className="ps-thumb is-empty" />}
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
                        aria-label="Service image"
                        onChange={(event) => pickServiceImage(event.target.files?.[0] ?? null)}
                      />
                    </label>
                    <input
                      maxLength={30}
                      placeholder="Title"
                      aria-label="Service title"
                      value={serviceForm.title}
                      onChange={(event) => setServiceForm({ ...serviceForm, title: event.target.value })}
                    />
                    <textarea
                      maxLength={400}
                      rows={1}
                      placeholder="Description"
                      aria-label="Service description"
                      value={serviceForm.description}
                      onChange={(event) => setServiceForm({ ...serviceForm, description: event.target.value })}
                    />
                    <div className="ps-row-actions">
                      <button type="button" className="ps-icon" aria-label="Cancel" onClick={closeServiceForm} disabled={busy}>
                        <i className="fa fa-times" />
                      </button>
                      <button type="button" className="ps-icon is-add" aria-label={serviceForm.id == null ? 'Add' : 'Save'} onClick={() => void saveServiceForm()} disabled={busy}>
                        <i className={serviceForm.id == null ? 'fa fa-plus' : 'fa fa-check'} />
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
            <div className="ps-services ps-service-head" role="row">
              <span>Image</span>
              <span>Title</span>
              <span>Description</span>
              <span>Action</span>
            </div>
            {showcase.length === 0 ? <p className="ps-empty">No key services yet.</p> : null}
            {showcase.map((item) => (
              <div className="ps-services" role="row" key={item.id}>
                <Thumb src={item.imageUrl} alt={item.productName} />
                <strong>{item.productName}</strong>
                <span className="ps-desc">{item.productDescription || 'No description yet.'}</span>
                <div className="ps-row-actions">
                  <button type="button" className="ps-edit" onClick={() => openService(item)} disabled={busy}>
                    Edit
                  </button>
                  <button type="button" className="ps-remove" onClick={() => void removeService(item)} disabled={busy}>
                    Remove
                  </button>
                </div>
              </div>
            ))}
            <p className="ps-note">JPG, PNG, GIF, or WebP. Maximum 2.5MB.</p>
          </section>

          <section className="ps-card">
            <header>
              <div>
                <h2>Detailed Products / Services Catalogue</h2>
                <p>Add and manage your complete list of products and services (up to {CATALOGUE_LIMIT} entries).</p>
              </div>
              <div className="ps-head-actions">
                <span>
                  {catalogue.length} / {CATALOGUE_LIMIT} Items
                </span>
                <button type="button" onClick={() => openNew('product')} disabled={busy || catalogue.length >= CATALOGUE_LIMIT}>
                  + Add Catalogue Item
                </button>
              </div>
            </header>
            <div className="ps-filters">
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by title or keyword..." aria-label="Search catalogue" />
              <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category">
                <option value="All">All Categories</option>
                {categories.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="ps-table" role="table">
              <div className="ps-tr ps-th" role="row">
                <span>Image</span>
                <span>Category</span>
                <span>Title</span>
                <span>Description</span>
                <span>Price</span>
                <span>Unit</span>
                <span>CTA</span>
                <span>Action</span>
              </div>
              {panel ? (
                <div className="ps-tr ps-catalogue-edit">
                  <label className="ps-pick">
                    {panel.preview ? <img className="ps-thumb" src={panel.preview} alt="" /> : <span className="ps-thumb is-empty" />}
                    <input type="file" accept=".jpg,.jpeg,.png,.gif,.webp,image/*" aria-label="Item image" onChange={(event) => pickCatalogueImage(event.target.files?.[0] ?? null)} />
                  </label>
                  <input list="ps-categories" maxLength={30} placeholder="Category" aria-label="Category" value={panel.category} onChange={(event) => setPanel({ ...panel, category: event.target.value })} />
                  <datalist id="ps-categories">
                    {categories.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                  <input maxLength={30} placeholder="Title" aria-label="Title" value={panel.title} onChange={(event) => setPanel({ ...panel, title: event.target.value })} />
                  <textarea rows={1} maxLength={400} placeholder="Description" aria-label="Description" value={panel.description} onChange={(event) => setPanel({ ...panel, description: event.target.value })} />
                  <span className="ps-price">
                    <select aria-label="Price type" value={panel.priceType} onChange={(event) => setPanel({ ...panel, priceType: event.target.value })}>
                      {PRICE_TYPES.map((type) => (
                        <option key={type}>{type}</option>
                      ))}
                    </select>
                    <input
                      inputMode="numeric"
                      maxLength={7}
                      placeholder="Price"
                      aria-label="Price"
                      disabled={panel.priceType === 'Price on Request'}
                      value={panel.priceType === 'Price on Request' ? '' : panel.price}
                      onChange={(event) => setPanel({ ...panel, price: event.target.value.replace(/\D/g, '').slice(0, 7) })}
                    />
                  </span>
                  <select aria-label="Pricing unit" value={panel.unit} onChange={(event) => setPanel({ ...panel, unit: event.target.value })}>
                    {UNITS.map((unit) => (
                      <option key={unit}>{unit}</option>
                    ))}
                  </select>
                  <select aria-label="Call to action" value={panel.cta} onChange={(event) => setPanel({ ...panel, cta: event.target.value })}>
                    {CTAS.map((cta) => (
                      <option key={cta}>{cta}</option>
                    ))}
                  </select>
                  <span className="ps-row-actions">
                    <button type="button" className="ps-icon" aria-label="Cancel" onClick={closePanel} disabled={busy}>
                      <i className="fa fa-times" />
                    </button>
                    <button type="button" className="ps-icon is-add" aria-label={panel.id == null ? 'Add' : 'Save'} onClick={() => void savePanel()} disabled={busy}>
                      <i className={panel.id == null ? 'fa fa-plus' : 'fa fa-check'} />
                    </button>
                  </span>
                </div>
              ) : null}
              {rows.length === 0 ? <p className="ps-empty">No catalogue items found.</p> : null}
              {rows.map((item) => {
                const price = priceBits(item)
                return (
                  <div className="ps-tr" role="row" key={item.id}>
                    <Thumb src={item.imageUrl} alt={item.productName} />
                    <span className="ps-cat">{item.categorySource || '—'}</span>
                    <span>{item.productName}</span>
                    <span className="ps-desc">{item.productDescription || '—'}</span>
                    <span className="ps-price">
                      <em>{price.type}</em>
                      {price.amount}
                    </span>
                    <span>{item.pricingUnit || '—'}</span>
                    <span className="ps-cta">{item.ctaText || '—'}</span>
                    <span className="ps-row-actions">
                      <button type="button" className="ps-icon" aria-label={`Edit ${item.productName}`} onClick={() => openProduct(item)} disabled={busy}>
                        <i className="fa fa-pencil" />
                      </button>
                      <button type="button" className="ps-icon is-danger" aria-label={`Remove ${item.productName}`} onClick={() => void removeProduct(item)} disabled={busy}>
                        <i className="fa fa-trash" />
                      </button>
                    </span>
                  </div>
                )
              })}
            </div>
            <p className="ps-note">You can add a maximum of {CATALOGUE_LIMIT} product entries in the catalogue.</p>
          </section>

          <div className="ps-foot">
            <span>Step 3 of 8</span>
            <div>
              <button type="button" className="ps-draft" disabled={busy} onClick={() => void saveDraft()}>
                <i className="fa fa-save" aria-hidden="true" />
                {busy ? 'Saving…' : 'Save Draft'}
              </button>
              <button type="button" className="ps-next" disabled={busy} onClick={() => void continueNext()}>
                {busy ? 'Saving…' : 'Save & Continue'}
                <i className="fa fa-arrow-right" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </EditorDialog>
  )
}

function Thumb({ src, alt }: { src: string; alt: string }) {
  return src ? <img className="ps-thumb" src={src} alt={alt} /> : <span className="ps-thumb is-empty" aria-hidden="true" />
}

const PRODUCTS_CSS = `
.ps { display: flex; align-items: stretch; gap: 16px; color: #1e1b4b; font-family: Poppins, system-ui, sans-serif; }
.ps-main { flex: 1; min-width: 0; }
.ps-lead { margin: 0 0 8px; color: #64748b; font-size: 14px; }
.ps-crumbs { display: flex; gap: 8px; align-items: center; margin: 0 0 16px; color: #64748b; font-size: 13px; }
.ps-crumbs a { color: #6C2EFF; font-weight: 600; text-decoration: none; }
.ps-error { margin: 0 0 12px; color: #b91c1c; font-size: 13px; font-weight: 600; }
.ps-ok { margin: 0 0 12px; color: #15803d; font-size: 13px; font-weight: 600; }
.ps-card { border: 1px solid #8b6fe0; border-radius: 18px; background: #fff; padding: 16px; margin-bottom: 28px; }
.ps-card header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin-bottom: 12px; }
.ps-card h2 { margin: 0; font-size: 16px; color: #312e81; }
.ps-card header p, .ps-note, .ps-empty { margin: 4px 0 0; color: #64748b; font-size: 13px; }
.ps-head-actions { display: flex; align-items: center; gap: 10px; color: #6C2EFF; font-size: 13px; font-weight: 700; white-space: nowrap; }
.ps-head-actions button, .ps-edit, .ps-remove, .ps-draft, .ps-next, .ps-icon, .ps-toggle button { font-family: inherit; cursor: pointer; }
.ps-head-actions button { border: 0; border-radius: 999px; background: #6C2EFF; color: #fff; height: 34px; padding: 0 12px; font-weight: 700; }
.ps-slide { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.28s ease; }
.ps-slide > div { overflow: hidden; }
.ps-slide.is-open { grid-template-rows: 1fr; }
.ps-services { display: grid; grid-template-columns: 72px minmax(140px, 0.8fr) minmax(180px, 1.4fr) auto; gap: 12px; align-items: center; padding: 8px 0; border-top: 1px solid #f1f5f9; }
.ps-service-head { color: #94a3b8; font-size: 12px; font-weight: 700; border-top: 0; }
.ps-service-edit { margin: 8px 0; padding: 10px; border: 1px solid #ddd6fe; border-radius: 14px; background: #faf8ff; }
.ps-service-edit input, .ps-service-edit textarea { width: 100%; box-sizing: border-box; border: 1px solid #e6e8ef; border-radius: 10px; height: 40px; min-height: 40px; padding: 8px 10px; font: inherit; color: #1e1b4b; background: #fff; }
.ps-service-edit textarea { resize: vertical; overflow: auto; }
.ps-pick { position: relative; width: 56px; height: 56px; cursor: pointer; }
.ps-pick input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.ps-next.ps-mini { height: 32px; width: auto; padding: 0 12px; border-radius: 999px; }
.ps-card li, .ps-tr { display: grid; grid-template-columns: 56px minmax(0, 1fr) auto; gap: 12px; align-items: center; }
.ps-thumb { width: 56px; height: 56px; border-radius: 12px; object-fit: cover; background: #f3f0ff; }
.ps-thumb.is-empty { display: block; }
.ps-card li strong { display: block; color: #1e1b4b; }
.ps-card li p { margin: 2px 0 0; color: #64748b; font-size: 13px; }
.ps-row-actions { display: flex; gap: 8px; }
.ps-edit, .ps-remove { height: 32px; border-radius: 999px; padding: 0 12px; background: #fff; font-weight: 700; font-size: 13px; }
.ps-edit { border: 1px solid #e9d5ff; color: #7c3aed; }
.ps-remove { border: 1px solid #fecdd3; color: #e11d48; }
.ps-filters { display: flex; gap: 10px; margin-bottom: 12px; }
.ps-filters input, .ps-filters select, .ps-panel input, .ps-panel select, .ps-panel textarea { width: 100%; border: 1px solid #e6e8ef; border-radius: 10px; min-height: 40px; padding: 8px 10px; font: inherit; color: #1e1b4b; background: #fff; }
.ps-filters input { flex: 1; }
.ps-table { overflow-x: auto; }
.ps-catalogue-edit { background: #faf8ff; border: 1px solid #ddd6fe; border-radius: 14px; margin: 8px 0; padding: 8px; }
.ps-catalogue-edit input, .ps-catalogue-edit select, .ps-catalogue-edit textarea { width: 100%; box-sizing: border-box; height: 40px; min-height: 40px; border: 1px solid #e6e8ef; border-radius: 10px; padding: 8px 10px; font: inherit; color: #1e1b4b; background: #fff; }
.ps-catalogue-edit textarea { resize: vertical; overflow: auto; }
.ps-catalogue-edit .ps-price select, .ps-catalogue-edit .ps-price input { height: 32px; min-height: 32px; }
.ps-tr { grid-template-columns: 72px 140px minmax(140px, 1fr) minmax(160px, 1.3fr) 150px 130px 130px 76px; min-width: 1080px; padding: 8px 0; border-top: 1px solid #f1f5f9; font-size: 13px; }
.ps-th { color: #94a3b8; font-size: 12px; font-weight: 700; border-top: 0; }
.ps-desc { color: #64748b; }
.ps-cat, .ps-cta, .ps-price em { display: inline-flex; border-radius: 999px; background: #f3f0ff; color: #6C2EFF; padding: 2px 8px; font-style: normal; font-weight: 700; font-size: 12px; }
.ps-price { display: flex; flex-direction: column; gap: 4px; font-weight: 700; }
.ps-icon { width: 32px; height: 32px; border-radius: 8px; border: 1px solid #e9d5ff; background: #fff; color: #7c3aed; display: inline-grid; place-items: center; padding: 0; }
.ps-icon.is-add { background: #6C2EFF; border-color: #6C2EFF; color: #fff; }
.ps-icon:disabled { opacity: 0.55; cursor: default; }
.ps-icon.is-danger { border-color: #fecdd3; color: #e11d48; }
.ps-foot, .ps-panel-actions { display: flex; justify-content: space-between; gap: 10px; align-items: center; margin-top: 8px; }
.ps-foot > span { color: #64748b; font-size: 13px; font-weight: 600; }
.ps-foot > div, .ps-panel-actions { display: flex; gap: 10px; }
.ps-draft, .ps-next { height: 44px; border-radius: 12px; padding: 0 16px; font-weight: 700; display: inline-flex; align-items: center; gap: 8px; }
.ps-draft { background: #fff; color: #6C2EFF; border: 1px solid #d9ccff; }
.ps-next { background: #6C2EFF; color: #fff; border: 0; }
.ps-draft:disabled, .ps-next:disabled, .ps-head-actions button:disabled { opacity: 0.55; cursor: default; }
.ps-panel { width: min(360px, 100%); flex: 0 0 360px; border: 1px solid #ece7fb; border-radius: 18px; background: #fff; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.ps-panel header { display: flex; justify-content: space-between; align-items: center; }
.ps-panel h2 { margin: 0; font-size: 16px; color: #312e81; }
.ps-panel header button { border: 0; background: transparent; font-size: 22px; line-height: 1; cursor: pointer; }
.ps-panel label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 600; color: #334155; }
.ps-panel label span { color: #e11d48; }
.ps-panel small { color: #94a3b8; font-weight: 500; text-align: right; }
.ps-toggle { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.ps-toggle button { height: 38px; border-radius: 10px; border: 1px solid #e6e8ef; background: #fff; font-weight: 700; }
.ps-toggle button.is-on { background: #6C2EFF; color: #fff; border-color: #6C2EFF; }
.ps-split { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
@media (max-width: 1100px) { .ps { flex-direction: column; } }
@media (max-width: 640px) {
  .ps-card header, .ps-filters, .ps-foot { flex-direction: column; align-items: stretch; }
  .ps-head-actions, .ps-foot > div { flex-wrap: wrap; width: 100%; }
  .ps-foot .ps-draft, .ps-foot .ps-next { width: 100%; justify-content: center; }
  .ps-services { grid-template-columns: 56px minmax(0, 1fr); }
  .ps-service-head { display: none; }
  .ps-service-edit .ps-row-actions, .ps-services .ps-row-actions { grid-column: 1 / -1; }
}
`
