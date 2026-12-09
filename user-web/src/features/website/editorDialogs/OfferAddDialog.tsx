import { useState } from 'react'
import { EditorActions, EditorDialog, EditorField } from '@/features/website/profileEditorUi'
import { imageProblem } from '@/features/website/profileEditorModel'

const OFFER_BADGES = ['Buy 1 Get 1', 'Best Deal', 'Mega Deal', 'Limited Time Offer', 'Festive Offer', 'Flat 15% Off']

export function OfferAddDialog({
  busy,
  error,
  onClose,
  onSubmit,
}: {
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (values: {
    title: string
    badge: string
    description: string
    startDate: string
    startTime: string
    endDate: string
    endTime: string
    file: File | null
  }) => void
}) {
  const [title, setTitle] = useState('')
  const [badge, setBadge] = useState('')
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endDate, setEndDate] = useState('')
  const [endTime, setEndTime] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  return (
    <EditorDialog title="Add special offer" onClose={onClose} busy={busy}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!title.trim()) {
            setLocalError('Offer title is required.')
            return
          }
          if (badge.trim().length > 20) {
            setLocalError('Offer badge can be at most 20 characters.')
            return
          }
          if (description.trim().length > 500) {
            setLocalError('Offer description can be at most 500 characters.')
            return
          }
          if (startDate && endDate) {
            const start = new Date(`${startDate}T${startTime || '00:00'}`)
            const end = new Date(`${endDate}T${endTime || '23:59'}`)
            if (end.getTime() < start.getTime()) {
              setLocalError('End date and time must be after the start.')
              return
            }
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
            title: title.trim(),
            badge: badge.trim(),
            description: description.trim(),
            startDate,
            startTime,
            endDate,
            endTime,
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
        <EditorField label="Offer Title">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} />
        </EditorField>
        <EditorField label="Offer Badge">
          <input
            list="offer-badge-suggestions"
            maxLength={20}
            placeholder="e.g. Flat 20% Off"
            value={badge}
            onChange={(e) => setBadge(e.target.value.slice(0, 20))}
          />
          <datalist id="offer-badge-suggestions">
            {OFFER_BADGES.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
          <span style={{ display: 'block', marginTop: 4, color: '#64748b', fontWeight: 500 }}>{badge.trim().length}/20</span>
        </EditorField>
        <EditorField label="Offer Description">
          <textarea
            rows={4}
            maxLength={500}
            placeholder="Explain the offer clearly (validity, benefits, conditions)"
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, 500))}
          />
          <span style={{ display: 'block', marginTop: 4, color: '#64748b', fontWeight: 500 }}>{description.trim().length}/500</span>
        </EditorField>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <EditorField label="Start Date">
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </EditorField>
          <EditorField label="Start Time">
            <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </EditorField>
          <EditorField label="End Date">
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </EditorField>
          <EditorField label="End Time">
            <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
          </EditorField>
        </div>
        <EditorActions>
          <button className="mw-editor-primary" type="submit" disabled={busy}>
            {busy ? 'Saving...' : 'Save'}
          </button>
        </EditorActions>
      </form>
    </EditorDialog>
  )
}
