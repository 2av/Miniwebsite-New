import { useState } from 'react'
import type { CompanyForm } from '@/features/website/profileEditContext'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import { emailError, formatMobile, mobileDigits, mobileError } from '@/features/website/profileFieldRules'

export function ContactDialog({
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
  const [email, setEmail] = useState(company.email)
  const [phone, setPhone] = useState(formatMobile(company.contact))
  const [whatsapp, setWhatsapp] = useState(formatMobile(company.whatsapp))
  const [alternate, setAlternate] = useState(formatMobile(company.contact2))
  const [location, setLocation] = useState(company.location)
  const [localError, setLocalError] = useState<string | null>(null)

  return (
    <EditorDialog title="Contact" onClose={onClose} busy={busy}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const problem = emailError(email) || mobileError(phone) || mobileError(whatsapp) || mobileError(alternate)
          setLocalError(problem)
          if (problem) return
          onSubmit({
            email: email.trim(),
            contact: mobileDigits(phone),
            whatsapp: mobileDigits(whatsapp),
            contact2: mobileDigits(alternate),
            location: location.trim(),
          })
        }}
      >
        {error || localError ? <p style={{ color: '#b42318', margin: '0 0 12px' }}>{error || localError}</p> : null}
        <EditorField label="Email address">
          <input type="email" value={email} placeholder="Enter your email (optional)" onChange={(event) => setEmail(event.target.value)} />
        </EditorField>
        <EditorField label="Phone number">
          <input inputMode="numeric" value={phone} placeholder="10-digit mobile number" onChange={(event) => setPhone(formatMobile(event.target.value))} />
        </EditorField>
        <EditorField label="WhatsApp">
          <input inputMode="numeric" value={whatsapp} placeholder="10-digit mobile number" onChange={(event) => setWhatsapp(formatMobile(event.target.value))} />
        </EditorField>
        <EditorField label="Alternate number">
          <input inputMode="numeric" value={alternate} placeholder="10-digit mobile number" onChange={(event) => setAlternate(formatMobile(event.target.value))} />
        </EditorField>
        <EditorField label="Google map link">
          <input value={location} placeholder="https://maps.google.com/..." onChange={(event) => setLocation(event.target.value)} />
        </EditorField>
        <EditorActions>
          <button className="mw-editor-primary" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </EditorActions>
      </form>
    </EditorDialog>
  )
}
