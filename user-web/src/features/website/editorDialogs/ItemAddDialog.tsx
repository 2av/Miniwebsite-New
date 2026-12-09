import { useState } from 'react'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import { imageProblem } from '@/features/website/profileEditorModel'

export function ItemAddDialog({
  title,
  fields,
  busy,
  error,
  onClose,
  onSubmit,
  nameLabel = 'Name',
  namePlaceholder,
  nameMax,
  nameRequiredMessage = 'Enter a name.',
  descriptionLabel = 'Description',
  descriptionPlaceholder,
  descriptionMax,
  imageLabel = 'Image',
}: {
  title: string
  fields: Array<'name' | 'description' | 'priceType' | 'price' | 'mrp' | 'discount' | 'image'>
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (values: { name: string; description: string; price: number; mrp: number; discount: number; priceType: string; file: File | null }) => void
  nameLabel?: string
  namePlaceholder?: string
  nameMax?: number
  nameRequiredMessage?: string
  descriptionLabel?: string
  descriptionPlaceholder?: string
  descriptionMax?: number
  imageLabel?: string
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [priceType, setPriceType] = useState('Fixed')
  const [price, setPrice] = useState('0')
  const [mrp, setMrp] = useState('0')
  const [discount, setDiscount] = useState('0')
  const [file, setFile] = useState<File | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const onRequest = fields.includes('priceType') && priceType === 'on_request'

  return (
    <EditorDialog title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) {
            setLocalError(nameRequiredMessage)
            return
          }
          if (nameMax && name.trim().length > nameMax) {
            setLocalError(`${nameLabel} can be at most ${nameMax} characters.`)
            return
          }
          if (descriptionMax && description.trim().length > descriptionMax) {
            setLocalError(`${descriptionLabel} can be at most ${descriptionMax} characters.`)
            return
          }
          const priceN = Number(price.trim().replace(/,/g, ''))
          const mrpN = Number(mrp.trim().replace(/,/g, ''))
          const discountN = Number(discount.trim().replace(/,/g, ''))
          if (fields.includes('price') && !onRequest && !Number.isFinite(priceN)) {
            setLocalError('Enter a valid price.')
            return
          }
          if (fields.includes('mrp') && !onRequest && !Number.isFinite(mrpN)) {
            setLocalError('Enter a valid MRP.')
            return
          }
          if (fields.includes('discount') && !Number.isFinite(discountN)) {
            setLocalError('Enter a valid discount.')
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
            name: name.trim(),
            description: description.trim(),
            price: Number.isFinite(priceN) ? priceN : 0,
            mrp: Number.isFinite(mrpN) ? mrpN : 0,
            discount: Number.isFinite(discountN) ? Math.round(discountN) : 0,
            priceType,
            file,
          })
        }}
      >
        {error || localError ? <p style={{ color: '#b42318' }}>{error || localError}</p> : null}
        {fields[0] === 'image' ? (
          <EditorField label={imageLabel}>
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
        ) : null}
        {fields.includes('name') ? (
          <EditorField label={nameLabel}>
            <input
              required
              maxLength={nameMax}
              placeholder={namePlaceholder}
              value={name}
              onChange={(e) => setName(nameMax ? e.target.value.slice(0, nameMax) : e.target.value)}
            />
            {nameMax ? <span style={{ display: 'block', marginTop: 4, color: '#64748b', fontWeight: 500 }}>{name.trim().length}/{nameMax}</span> : null}
          </EditorField>
        ) : null}
        {fields.includes('description') ? (
          <EditorField label={descriptionLabel}>
            <textarea
              rows={4}
              maxLength={descriptionMax}
              placeholder={descriptionPlaceholder}
              value={description}
              onChange={(e) => setDescription(descriptionMax ? e.target.value.slice(0, descriptionMax) : e.target.value)}
            />
            {descriptionMax ? <span style={{ display: 'block', marginTop: 4, color: '#64748b', fontWeight: 500 }}>{description.trim().length}/{descriptionMax}</span> : null}
          </EditorField>
        ) : null}
        {fields.includes('priceType') ? (
          <EditorField label="Price type">
            <select value={priceType} onChange={(e) => setPriceType(e.target.value)}>
              <option value="Fixed">Fixed</option>
              <option value="on_request">On Request</option>
            </select>
          </EditorField>
        ) : null}
        {fields.includes('price') && !onRequest ? (
          <EditorField label="Price">
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          </EditorField>
        ) : null}
        {fields.includes('mrp') && !onRequest ? (
          <EditorField label="MRP">
            <input inputMode="decimal" value={mrp} onChange={(e) => setMrp(e.target.value)} />
          </EditorField>
        ) : null}
        {fields.includes('discount') ? (
          <EditorField label="Discount %">
            <input inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value)} />
          </EditorField>
        ) : null}
        {fields.includes('image') && fields[0] !== 'image' ? (
          <EditorField label={imageLabel}>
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
        ) : null}
        <EditorActions>
          <button className="mw-editor-primary" type="submit" disabled={busy}>
            {busy ? 'Saving...' : 'Save'}
          </button>
        </EditorActions>
      </form>
    </EditorDialog>
  )
}
