import { useState } from 'react'
import type { CompanyForm } from '@/features/website/profileEditContext'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import { pinDigits, pincodeError } from '@/features/website/profileFieldRules'

export function AddressDialog({
  company,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  company: CompanyForm
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (patch: Partial<CompanyForm>) => void
}) {
  const [form, setForm] = useState({
    address: company.address,
    address2: company.address2,
    city: company.city,
    state: company.state,
    pincode: company.pincode,
    country: company.country,
    location: company.location,
  })
  const [localError, setLocalError] = useState<string | null>(null)
  return (
    <EditorDialog title="Address" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const pinProblem = pincodeError(form.pincode)
          if (pinProblem) {
            setLocalError(pinProblem)
            return
          }
          setLocalError(null)
          onSubmit({ ...form, pincode: pinDigits(form.pincode) })
        }}
      >
        {error || localError ? <p style={{ color: '#b42318' }}>{error || localError}</p> : null}
        {(
          [
            ['address', 'Address Line 1'],
            ['address2', 'Area/Locality'],
            ['country', 'Country'],
            ['state', 'State'],
            ['city', 'City'],
            ['pincode', 'Pin code'],
            ['location', 'Google map link'],
          ] as const
        ).map(([key, label]) => (
          <EditorField label={label} key={key}>
            <input
              inputMode={key === 'pincode' ? 'numeric' : undefined}
              placeholder={key === 'pincode' ? '6 digit pin code' : undefined}
              value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: key === 'pincode' ? pinDigits(e.target.value) : e.target.value })}
            />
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
