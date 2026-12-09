import { useState } from 'react'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import { ABOUT_PLACEHOLDER, aboutError } from '@/features/website/profileFieldRules'

export function AboutDialog({
  about,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  about: string
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (aboutUs: string) => void
}) {
  const [value, setValue] = useState(about)
  const [localError, setLocalError] = useState<string | null>(null)

  return (
    <EditorDialog title="About" onClose={onClose} busy={busy}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const problem = aboutError(value)
          setLocalError(problem)
          if (problem) return
          onSubmit(value.trim())
        }}
      >
        {error || localError ? <p style={{ color: '#b42318' }}>{error || localError}</p> : null}
        <EditorField label="About us">
          <textarea
            rows={6}
            maxLength={500}
            value={value}
            placeholder={ABOUT_PLACEHOLDER}
            onChange={(event) => {
              setValue(event.target.value)
              setLocalError(aboutError(event.target.value))
            }}
          />
        </EditorField>
        <p style={{ margin: '-4px 0 12px', color: '#64748b', fontSize: 12, fontWeight: 500 }}>{value.trim().length}/500</p>
        <EditorActions>
          <button className="mw-editor-primary" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </EditorActions>
      </form>
    </EditorDialog>
  )
}
