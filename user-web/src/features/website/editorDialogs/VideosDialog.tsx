import { useState } from 'react'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import { VIDEO_LINK_ERROR, VIDEO_LINK_LIMIT, VIDEO_LINK_PLACEHOLDER, videoLinkError } from '@/features/website/profileFieldRules'

export function VideosDialog({
  urls,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  urls: string[]
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (urls: (string | null)[]) => void
}) {
  const [slots, setSlots] = useState(() => Array.from({ length: VIDEO_LINK_LIMIT }, (_, i) => urls[i] || ''))
  const [slotErrors, setSlotErrors] = useState<(string | null)[]>(() => Array.from({ length: VIDEO_LINK_LIMIT }, () => null))
  const [localError, setLocalError] = useState<string | null>(null)
  const filled = slots.filter((url) => url.trim()).length
  return (
    <EditorDialog title="Videos" onClose={onClose} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const nextErrors = slots.map((url) => videoLinkError(url))
          setSlotErrors(nextErrors)
          if (nextErrors.some(Boolean)) {
            setLocalError(VIDEO_LINK_ERROR)
            return
          }
          if (filled > VIDEO_LINK_LIMIT) {
            setLocalError('You can add up to 20 video links.')
            return
          }
          setLocalError(null)
          onSubmit(slots.map((url) => url.trim() || null))
        }}
      >
        {error || localError ? <p style={{ color: '#b42318' }}>{error || localError}</p> : null}
        <p style={{ margin: '0 0 12px', color: '#64748b', fontWeight: 500 }}>{filled}/20 links</p>
        {slots.map((url, i) => (
          <EditorField label={`Video ${i + 1}`} key={i}>
            <input
              placeholder={VIDEO_LINK_PLACEHOLDER}
              value={url}
              onChange={(e) => {
                const value = e.target.value
                setSlots((current) => current.map((item, index) => (index === i ? value : item)))
                setSlotErrors((current) =>
                  current.map((item, index) => (index === i ? (item && value.trim() ? videoLinkError(value) : null) : item)),
                )
              }}
            />
            {slotErrors[i] ? <span style={{ display: 'block', color: '#b42318', fontWeight: 500, marginTop: 4 }}>{slotErrors[i]}</span> : null}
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
