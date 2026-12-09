import { useState } from 'react'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import { imageProblem } from '@/features/website/profileEditorModel'

export function GalleryDialog({
  busy,
  error,
  onClose,
  onSubmit,
}: {
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (file: File) => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  return (
    <EditorDialog title="Add gallery image" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!file) {
            setLocalError('Choose an image.')
            return
          }
          const problem = imageProblem(file)
          if (problem) {
            setLocalError(problem)
            return
          }
          onSubmit(file)
        }}
      >
        {error || localError ? <p style={{ color: '#b42318' }}>{error || localError}</p> : null}
        <p style={{ margin: '0 0 12px', color: '#64748b', fontWeight: 500 }}>Add a general image related to your business. You can add up to 10.</p>
        <EditorField label="Image">
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null)
            }}
          />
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
