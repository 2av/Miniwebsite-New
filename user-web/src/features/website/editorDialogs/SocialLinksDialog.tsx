import { useState } from 'react'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import type { SocialForm } from '@/features/website/profileEditorModel'
import { SOCIAL_LINK_ERROR, SOCIAL_LINK_PLACEHOLDER, normalizeSocialLink, socialLinkError } from '@/features/website/profileFieldRules'

const SOCIAL_FIELDS = [
  ['fb', 'Facebook'],
  ['instagram', 'Instagram'],
  ['linkedin', 'LinkedIn'],
  ['twitter', 'Twitter / X'],
  ['youtube', 'YouTube'],
  ['pinterest', 'Pinterest'],
  ['google', 'Google'],
] as const

export function SocialLinksDialog({
  social,
  primaryCategory,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  social: SocialForm
  primaryCategory: string
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (next: SocialForm) => void
}) {
  const [form, setForm] = useState(social)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof SocialForm, string | null>>>({})
  const [localError, setLocalError] = useState<string | null>(null)
  const categoryName = /^\d+$/.test(primaryCategory.trim()) ? '' : primaryCategory.trim()

  return (
    <EditorDialog title="Social Links" onClose={onClose} busy={busy}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const nextErrors: Partial<Record<keyof SocialForm, string | null>> = {}
          for (const [key] of SOCIAL_FIELDS) nextErrors[key] = socialLinkError(form[key])
          setFieldErrors(nextErrors)
          if (Object.values(nextErrors).some(Boolean)) {
            setLocalError(SOCIAL_LINK_ERROR)
            return
          }
          setLocalError(null)
          const next = { ...form }
          for (const [key] of SOCIAL_FIELDS) next[key] = normalizeSocialLink(form[key])
          onSubmit(next)
        }}
      >
        {error || localError ? <p style={{ color: '#b42318' }}>{error || localError}</p> : null}
        {SOCIAL_FIELDS.map(([key, label]) => (
          <EditorField label={label} key={key}>
            <input
              placeholder={SOCIAL_LINK_PLACEHOLDER}
              value={form[key]}
              onChange={(e) => {
                const value = e.target.value
                setForm({ ...form, [key]: value })
                setFieldErrors((current) => ({ ...current, [key]: current[key] ? socialLinkError(value) : null }))
              }}
            />
            {key === 'google' ? (
              <span style={{ display: 'block', marginTop: 4, color: '#64748b', fontWeight: 500 }}>
                {categoryName ? `Google link for your ${categoryName} business` : 'Paste a Google Business, Maps, or review link'}
              </span>
            ) : null}
            {fieldErrors[key] ? <span style={{ display: 'block', color: '#b42318', fontWeight: 500, marginTop: 4 }}>{fieldErrors[key]}</span> : null}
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
