import { useState } from 'react'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import { imageProblem, squareImageProblem, type PaymentForm } from '@/features/website/profileEditorModel'
import { UPI_ERROR, UPI_PLACEHOLDER, upiError } from '@/features/website/profileFieldRules'

const PAYMENT_SLOTS = [
  { label: 'Google Pay', upiKey: 'googlePay', qrKey: 'googlePayQr', urlKey: 'googlePayQrUrl' },
  { label: 'PhonePe', upiKey: 'phonePay', qrKey: 'phonePayQr', urlKey: 'phonePayQrUrl' },
  { label: 'Paytm', upiKey: 'paytm', qrKey: 'paytmQr', urlKey: 'paytmQrUrl' },
] as const

export function PaymentDialog({
  payment,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  payment: PaymentForm
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (slots: Array<{ upiKey: string; qrKey: string; upi: string; imageKey: string; file: File | null; removed: boolean }>) => void
}) {
  const [upis, setUpis] = useState(() => PAYMENT_SLOTS.map((slot) => payment[slot.upiKey]))
  const [files, setFiles] = useState<(File | null)[]>(() => PAYMENT_SLOTS.map(() => null))
  const [removed, setRemoved] = useState(() => PAYMENT_SLOTS.map(() => false))
  const [previews, setPreviews] = useState(() => PAYMENT_SLOTS.map((slot) => payment[slot.urlKey]))
  const [slotErrors, setSlotErrors] = useState<(string | null)[]>(() => PAYMENT_SLOTS.map(() => null))
  const [localError, setLocalError] = useState<string | null>(null)

  return (
    <EditorDialog title="Payment Details" onClose={onClose} busy={busy}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const nextErrors = upis.map((upi, index) => {
            const format = upiError(upi)
            if (format) return format
            const hasImage = Boolean(files[index]) || (!removed[index] && payment[PAYMENT_SLOTS[index].qrKey])
            if (hasImage && !upi.trim()) return 'Enter UPI ID'
            return null
          })
          setSlotErrors(nextErrors)
          if (nextErrors.some(Boolean)) {
            setLocalError(nextErrors.find(Boolean) || UPI_ERROR)
            return
          }
          setLocalError(null)
          onSubmit(
            PAYMENT_SLOTS.map((slot, index) => ({
              upiKey: slot.upiKey,
              qrKey: slot.qrKey,
              upi: upis[index],
              imageKey: removed[index] ? '' : payment[slot.qrKey],
              file: files[index],
              removed: removed[index],
            })),
          )
        }}
      >
        {error || localError ? <p style={{ color: '#b42318' }}>{error || localError}</p> : null}
        <p style={{ margin: '0 0 12px', color: '#64748b', fontWeight: 500 }}>Add up to 3 square payment QR codes, each with its UPI ID.</p>
        {PAYMENT_SLOTS.map((slot, index) => (
          <EditorField label={slot.label} key={slot.upiKey}>
            {previews[index] ? (
              <img src={previews[index]} alt={`${slot.label} QR`} style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 8, display: 'block', marginBottom: 8 }} />
            ) : null}
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null
                e.target.value = ''
                if (!file) return
                void (async () => {
                  const problem = imageProblem(file) || (await squareImageProblem(file))
                  if (problem) {
                    setSlotErrors((current) => current.map((item, itemIndex) => (itemIndex === index ? problem : item)))
                    return
                  }
                  setFiles((current) => current.map((item, itemIndex) => (itemIndex === index ? file : item)))
                  setRemoved((current) => current.map((item, itemIndex) => (itemIndex === index ? false : item)))
                  setPreviews((current) => current.map((item, itemIndex) => (itemIndex === index ? URL.createObjectURL(file) : item)))
                  setSlotErrors((current) => current.map((item, itemIndex) => (itemIndex === index ? null : item)))
                })()
              }}
            />
            {previews[index] ? (
              <button
                type="button"
                className="mw-editor-ghost"
                style={{ marginTop: 8 }}
                onClick={() => {
                  setFiles((current) => current.map((item, itemIndex) => (itemIndex === index ? null : item)))
                  setRemoved((current) => current.map((item, itemIndex) => (itemIndex === index ? true : item)))
                  setPreviews((current) => current.map((item, itemIndex) => (itemIndex === index ? '' : item)))
                }}
              >
                Remove QR
              </button>
            ) : null}
            <input
              style={{ marginTop: 8 }}
              placeholder={UPI_PLACEHOLDER}
              value={upis[index]}
              onChange={(e) => {
                const value = e.target.value
                setUpis((current) => current.map((item, itemIndex) => (itemIndex === index ? value : item)))
                setSlotErrors((current) => current.map((item, itemIndex) => (itemIndex === index ? (item ? upiError(value) : null) : item)))
              }}
            />
            {slotErrors[index] ? <span style={{ display: 'block', color: '#b42318', fontWeight: 500, marginTop: 4 }}>{slotErrors[index]}</span> : null}
          </EditorField>
        ))}
        <EditorActions>
          <button className="mw-editor-primary" type="submit" disabled={busy}>
            {busy ? 'Saving...' : 'Save'}
          </button>
        </EditorActions>
      </form>
    </EditorDialog>
  )
}
