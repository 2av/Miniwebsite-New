import { useState } from 'react'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import { imageProblem } from '@/features/website/profileEditorModel'

const PRICE_TYPES = ['Fixed Price', 'Starting From', 'Price on Request'] as const
const PRICING_UNITS = ['Per item', 'Per hour', 'Per minute', 'Per day', 'Per visit', 'Per service', 'Per kg/Unit', 'Per Project']
const CTA_OPTIONS = ['Enquire', 'Get Details', 'Contact Now', 'Book Now', 'Schedule', 'Get Quote', 'Order Now', 'Buy Now', 'Know More']
const DIGITAL_CATEGORIES = ['SEO Service', 'Social Media', 'Website Design', 'Content Writing', 'Online Ads', 'Branding']

export function PricingItemDialog({
  busy,
  error,
  primaryCategory,
  onClose,
  onSubmit,
}: {
  busy: boolean
  error: string | null
  primaryCategory: string
  onClose: () => void
  onSubmit: (values: {
    category: string
    title: string
    description: string
    priceType: string
    price: string
    pricingUnit: string
    cta: string
    file: File | null
  }) => void
}) {
  const [category, setCategory] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priceType, setPriceType] = useState('Fixed Price')
  const [price, setPrice] = useState('')
  const [priceError, setPriceError] = useState<string | null>(null)
  const [unitChoice, setUnitChoice] = useState('')
  const [customUnit, setCustomUnit] = useState('')
  const [ctaChoice, setCtaChoice] = useState('')
  const [customCta, setCustomCta] = useState('')
  const [ctaError, setCtaError] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const onRequest = priceType === 'Price on Request'
  const categoryName = /^\d+$/.test(primaryCategory.trim()) ? '' : primaryCategory.trim()
  const suggestions = categoryName === 'Digital Marketing' ? DIGITAL_CATEGORIES : categoryName ? [categoryName] : []

  return (
    <EditorDialog title="Details & Pricing" onClose={onClose} busy={busy}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const unit = unitChoice === 'custom' ? customUnit.trim() : unitChoice
          const cta = ctaChoice === 'custom' ? customCta.trim() : ctaChoice
          if (!category.trim()) {
            setLocalError('Product/Service category is required.')
            return
          }
          if (category.trim().length > 30) {
            setLocalError('Category can be at most 30 characters.')
            return
          }
          if (!title.trim()) {
            setLocalError('Title is required.')
            return
          }
          if (title.trim().length > 30) {
            setLocalError('Title can be at most 30 characters.')
            return
          }
          if (description.trim().length > 400) {
            setLocalError('Description can be at most 400 characters.')
            return
          }
          if (!onRequest) {
            if (!price) {
              setLocalError('Enter price')
              return
            }
            if (!/^\d{1,7}$/.test(price)) {
              setLocalError('Only numbers allowed')
              return
            }
          }
          if (!unit) {
            setLocalError('Pricing unit is required.')
            return
          }
          if (unit.length > 20) {
            setLocalError('Pricing unit can be at most 20 characters.')
            return
          }
          if (!cta) {
            setLocalError('Select button text.')
            return
          }
          if (cta.length > 20) {
            setLocalError('Button text can be at most 20 characters.')
            return
          }
          if (!/^[A-Za-z0-9 &]+$/.test(cta)) {
            setLocalError('Button text can only use letters, numbers, spaces, and &.')
            return
          }
          if (file) {
            const problem = imageProblem(file)
            if (problem) {
              setLocalError(problem)
              return
            }
          }
          setLocalError(null)
          onSubmit({
            category: category.trim(),
            title: title.trim(),
            description: description.trim(),
            priceType,
            price,
            pricingUnit: unit,
            cta,
            file,
          })
        }}
      >
        {error || localError ? <p style={{ color: '#b42318' }}>{error || localError}</p> : null}
        <EditorField label="Image">
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />
          {file ? <span style={{ fontWeight: 500 }}>{file.name}</span> : null}
        </EditorField>
        <EditorField label="Product/Service Category">
          <input
            list="pricing-category-suggestions"
            maxLength={30}
            value={category}
            onChange={(e) => setCategory(e.target.value.slice(0, 30))}
          />
          <datalist id="pricing-category-suggestions">
            {suggestions.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
          <span style={{ display: 'block', marginTop: 4, color: '#64748b', fontWeight: 500 }}>
            {categoryName ? `Based on your primary category: ${categoryName}` : 'Choose a primary business category in Business profile first.'} {category.trim().length}/30
          </span>
        </EditorField>
        <EditorField label="Title">
          <input
            required
            maxLength={30}
            placeholder="Enter item/service name"
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 30))}
          />
          <span style={{ display: 'block', marginTop: 4, color: '#64748b', fontWeight: 500 }}>{title.trim().length}/30</span>
        </EditorField>
        <EditorField label="Description">
          <textarea
            rows={4}
            maxLength={400}
            placeholder="Add short details (features, usage, service info)"
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, 400))}
          />
          <span style={{ display: 'block', marginTop: 4, color: '#64748b', fontWeight: 500 }}>{description.trim().length}/400</span>
        </EditorField>
        <EditorField label="Price Type">
          <select value={priceType} onChange={(e) => setPriceType(e.target.value)}>
            {PRICE_TYPES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </EditorField>
        {onRequest ? null : (
          <EditorField label="Price">
            <input
              inputMode="numeric"
              placeholder="Enter price"
              value={price}
              onChange={(e) => {
                if (/\D/.test(e.target.value)) setPriceError('Only numbers allowed')
                else setPriceError(null)
                setPrice(e.target.value.replace(/\D/g, '').slice(0, 7))
              }}
            />
            {priceError ? <span style={{ display: 'block', color: '#b42318', fontWeight: 500, marginTop: 4 }}>{priceError}</span> : null}
          </EditorField>
        )}
        <EditorField label="Pricing Unit">
          <select value={unitChoice} onChange={(e) => setUnitChoice(e.target.value)}>
            <option value="">Select pricing unit</option>
            {PRICING_UNITS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
            <option value="custom">Custom</option>
          </select>
          {unitChoice === 'custom' ? (
            <input
              style={{ marginTop: 8 }}
              maxLength={20}
              placeholder="e.g. Per Room, Per Person"
              value={customUnit}
              onChange={(e) => setCustomUnit(e.target.value.slice(0, 20))}
            />
          ) : null}
        </EditorField>
        <EditorField label="Button Text">
          <select value={ctaChoice} onChange={(e) => setCtaChoice(e.target.value)}>
            <option value="">Select button text (e.g. Enquire, Book Now)</option>
            {CTA_OPTIONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
            <option value="custom">Custom CTA</option>
          </select>
          {ctaChoice === 'custom' ? (
            <>
              <input
                style={{ marginTop: 8 }}
                maxLength={20}
                placeholder="Write your own button text"
                value={customCta}
                onChange={(e) => {
                  if (/[^A-Za-z0-9 &]/.test(e.target.value)) setCtaError('Button text can only use letters, numbers, spaces, and &.')
                  else setCtaError(null)
                  setCustomCta(e.target.value.replace(/[^A-Za-z0-9 &]/g, '').slice(0, 20))
                }}
              />
              {ctaError ? <span style={{ display: 'block', color: '#b42318', fontWeight: 500, marginTop: 4 }}>{ctaError}</span> : null}
            </>
          ) : null}
        </EditorField>
        <EditorActions>
          <button className="mw-editor-primary" type="submit" disabled={busy}>
            {busy ? 'Saving...' : 'Save'}
          </button>
        </EditorActions>
      </form>
    </EditorDialog>
  )
}
