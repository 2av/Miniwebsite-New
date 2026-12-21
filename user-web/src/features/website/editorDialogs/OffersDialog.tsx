import { useState } from 'react'
import { Link } from 'react-router-dom'
import { websiteApi } from '@/features/website/websiteApi'
import { useProfileEdit, type OwnedOffer } from '@/features/website/profileEditContext'
import { EditorDialog } from '@/features/website/profileEditorUi'
import { imageKeyFrom, imageProblem, messageOf } from '@/features/website/profileEditorModel'

const OFFER_LIMIT = 5
const BADGES = ['Buy 1 Get 1', 'Best Deal', 'Mega Deal', 'Limited Time Offer', 'Festive Offer', 'Flat 15% Off', 'Flat 20% Off']

type Panel = {
  id: number | null
  title: string
  badge: string
  description: string
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  file: File | null
  imageKey: string
  status: string
  discountPercentage: number
  displayOrder: number
}

function blankPanel(): Panel {
  return {
    id: null,
    title: '',
    badge: '',
    description: '',
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
    file: null,
    imageKey: '',
    status: 'Active',
    discountPercentage: 0,
    displayOrder: 0,
  }
}

function dateInput(value: string | null) {
  return value ? value.slice(0, 10) : ''
}

function timeInput(value: string | null) {
  return value ? value.slice(0, 5) : ''
}

function dayLabel(value: string | null) {
  if (!value) return ''
  const date = new Date(value.length <= 10 ? `${value.slice(0, 10)}T00:00:00` : value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function timeLabel(value: string | null) {
  const match = (value || '').match(/^(\d{2}):(\d{2})/)
  if (!match) return value || ''
  let hour = Number(match[1])
  const suffix = hour >= 12 ? 'PM' : 'AM'
  hour = hour % 12 || 12
  return `${hour}:${match[2]} ${suffix}`
}

export function OffersDialog({
  cardId,
  email,
  offers,
  onClose,
  onRefresh,
}: {
  cardId: number
  email: string
  offers: OwnedOffer[]
  onClose: () => void
  onRefresh: () => Promise<void>
}) {
  const edit = useProfileEdit()
  const rows = offers.filter((item) => item.id > 0 && item.offerTitle.trim())
  const [panel, setPanel] = useState<Panel | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function openOffer(item?: OwnedOffer) {
    setError(null)
    if (!item) {
      setPanel(blankPanel())
      return
    }
    setPanel({
      id: item.id,
      title: item.offerTitle,
      badge: item.badge === 'Offer' ? '' : item.badge,
      description: item.offerDescription,
      startDate: dateInput(item.startDate),
      startTime: timeInput(item.startTime),
      endDate: dateInput(item.endDate),
      endTime: timeInput(item.endTime),
      file: null,
      imageKey: item.offerImage,
      status: item.status || 'Active',
      discountPercentage: item.discountPercentage,
      displayOrder: item.displayOrder,
    })
  }

  async function removeOffer(item: OwnedOffer) {
    if (!window.confirm(`Remove ${item.offerTitle}?`)) return
    setBusy(true)
    setError(null)
    try {
      await websiteApi.deleteOffer(cardId, item.id, email)
      await onRefresh()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  async function savePanel() {
    if (!panel) return false
    const title = panel.title.trim()
    const badge = panel.badge.trim()
    const description = panel.description.trim()
    if (!title) {
      setError('Offer title is required.')
      return false
    }
    if (badge.length > 20) {
      setError('Offer badge can be at most 20 characters.')
      return false
    }
    if (!description) {
      setError('Offer description is required.')
      return false
    }
    if (description.length > 500) {
      setError('Offer description can be at most 500 characters.')
      return false
    }
    if (!panel.startDate || !panel.startTime || !panel.endDate || !panel.endTime) {
      setError('Start and end date and time are required.')
      return false
    }
    const start = new Date(`${panel.startDate}T${panel.startTime}`)
    const end = new Date(`${panel.endDate}T${panel.endTime}`)
    if (end.getTime() < start.getTime()) {
      setError('End date and time must be after the start.')
      return false
    }
    if (panel.id == null && !panel.file) {
      setError('Offer image is required.')
      return false
    }
    if (panel.file) {
      const problem = imageProblem(panel.file)
      if (problem) {
        setError(problem)
        return false
      }
    }
    if (panel.id == null && rows.length >= OFFER_LIMIT) {
      setError(`You can add up to ${OFFER_LIMIT} special offers.`)
      return false
    }

    setBusy(true)
    setError(null)
    try {
      let imageKey = panel.imageKey
      if (panel.file) {
        const uploaded = await websiteApi.uploadCardImage(cardId, email, 'offer', panel.file)
        imageKey = imageKeyFrom(uploaded.data) || imageKey
      }
      const body = {
        offerTitle: title,
        offerDescription: description,
        offerImage: imageKey || null,
        badge: badge || null,
        discountPercentage: panel.discountPercentage,
        status: panel.status || 'Active',
        displayOrder: panel.id == null ? rows.length : panel.displayOrder,
        startDate: panel.startDate,
        startTime: panel.startTime,
        endDate: panel.endDate,
        endTime: panel.endTime,
      }
      if (panel.id == null) await websiteApi.createOffer(cardId, email, body)
      else await websiteApi.updateOffer(cardId, panel.id, email, body)
      setPanel(null)
      await onRefresh()
      return true
    } catch (e) {
      setError(messageOf(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function saveDraft() {
    if (panel?.title.trim()) {
      const saved = await savePanel()
      if (!saved) return
    } else {
      await onRefresh()
    }
    setNotice('Draft saved')
  }

  async function continueNext() {
    if (panel?.title.trim()) {
      const saved = await savePanel()
      if (!saved) return
    }
    edit?.openDialog({ kind: 'appointment', surface: 'page' })
  }

  return (
    <EditorDialog title="Offers & Promotions" onClose={onClose} busy={busy}>
      <div className={`of${panel ? ' has-panel' : ''}`}>
        <style>{OFFERS_CSS}</style>
        <div className="of-main">
          <p className="of-lead">Add special offers and promotions to attract more customers to your business.</p>
          <nav className="of-crumbs" aria-label="breadcrumb">
            <Link to="/dashboard">My DB Profile</Link>
            <span aria-hidden="true">/</span>
            <span>Offers & Promotions</span>
          </nav>
          {error ? <p className="of-error">{error}</p> : null}
          {notice ? <p className="of-ok">{notice}</p> : null}

          <section className="of-card">
            <header>
              <div>
                <h2>
                  <i className="fa fa-gift" aria-hidden="true" /> Special Offers
                </h2>
                <p>Add up to {OFFER_LIMIT} special offers to highlight your best deals and promotions.</p>
              </div>
              <div className="of-head-actions">
                <span>
                  {rows.length} / {OFFER_LIMIT} Offers
                </span>
                <button type="button" onClick={() => openOffer()} disabled={busy || rows.length >= OFFER_LIMIT}>
                  + Add New Offer
                </button>
              </div>
            </header>
            {rows.length === 0 ? <p className="of-empty">No special offers yet.</p> : null}
            <ul>
              {rows.map((item) => (
                <li key={item.id}>
                  {item.offerImageUrl ? (
                    <img src={item.offerImageUrl} alt="" />
                  ) : (
                    <span className="of-photo" aria-hidden="true" />
                  )}
                  <div>
                    <div className="of-title">
                      <strong>{item.offerTitle}</strong>
                      {item.badge ? <em>{item.badge}</em> : null}
                    </div>
                    <p>{item.offerDescription}</p>
                    <p className="of-when">
                      {item.startDate || item.endDate ? (
                        <span>
                          <i className="fa fa-calendar" aria-hidden="true" /> Valid: {dayLabel(item.startDate)}
                          {item.endDate ? ` – ${dayLabel(item.endDate)}` : ''}
                        </span>
                      ) : null}
                      {item.startTime || item.endTime ? (
                        <span>
                          <i className="fa fa-clock-o" aria-hidden="true" /> Time: {timeLabel(item.startTime)}
                          {item.endTime ? ` – ${timeLabel(item.endTime)}` : ''}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="of-row-actions">
                    <button type="button" className="of-edit" onClick={() => openOffer(item)} disabled={busy}>
                      Edit
                    </button>
                    <button type="button" className="of-remove" onClick={() => void removeOffer(item)} disabled={busy}>
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="of-note">You can add a maximum of {OFFER_LIMIT} special offers.</p>
          </section>

          <div className="of-foot">
            <span>Step 4 of 8</span>
            <div>
              <button type="button" className="of-draft" disabled={busy} onClick={() => void saveDraft()}>
                <i className="fa fa-save" aria-hidden="true" />
                {busy ? 'Saving…' : 'Save Draft'}
              </button>
              <button type="button" className="of-next" disabled={busy} onClick={() => void continueNext()}>
                {busy ? 'Saving…' : 'Save & Continue'}
                <i className="fa fa-arrow-right" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {panel ? (
          <aside className="of-panel" aria-label={panel.id == null ? 'Add special offer' : 'Edit special offer'}>
            <header>
              <h2>{panel.id == null ? 'Add Special Offer' : 'Edit Special Offer'}</h2>
              <button type="button" aria-label="Close" onClick={() => setPanel(null)} disabled={busy}>
                ×
              </button>
            </header>
            <label>
              Offer Image <span>*</span>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
                onChange={(event) => setPanel({ ...panel, file: event.target.files?.[0] ?? null })}
              />
              <small>{panel.file ? panel.file.name : 'JPG, PNG, WebP (1 image)'}</small>
            </label>
            <label>
              Offer Title <span>*</span>
              <input
                maxLength={120}
                placeholder="Enter offer title (e.g. Summer Hair Care Combo)"
                value={panel.title}
                onChange={(event) => setPanel({ ...panel, title: event.target.value })}
              />
            </label>
            <label>
              Offer Badge
              <input
                list="offer-badge-suggestions"
                maxLength={20}
                placeholder="e.g. Flat 20% Off"
                value={panel.badge}
                onChange={(event) => setPanel({ ...panel, badge: event.target.value.slice(0, 20) })}
              />
              <datalist id="offer-badge-suggestions">
                {BADGES.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
              <small>{panel.badge.trim().length} / 20</small>
            </label>
            <label>
              Offer Description <span>*</span>
              <textarea
                rows={4}
                maxLength={500}
                placeholder="Explain the offer clearly (validity, benefits, conditions)"
                value={panel.description}
                onChange={(event) => setPanel({ ...panel, description: event.target.value.slice(0, 500) })}
              />
              <small>{panel.description.length} / 500</small>
            </label>
            <div className="of-split">
              <label>
                Start Date <span>*</span>
                <input type="date" value={panel.startDate} onChange={(event) => setPanel({ ...panel, startDate: event.target.value })} />
              </label>
              <label>
                Start Time <span>*</span>
                <input type="time" value={panel.startTime} onChange={(event) => setPanel({ ...panel, startTime: event.target.value })} />
              </label>
              <label>
                End Date <span>*</span>
                <input type="date" value={panel.endDate} onChange={(event) => setPanel({ ...panel, endDate: event.target.value })} />
              </label>
              <label>
                End Time <span>*</span>
                <input type="time" value={panel.endTime} onChange={(event) => setPanel({ ...panel, endTime: event.target.value })} />
              </label>
            </div>
            <div className="of-panel-actions">
              <button type="button" className="of-draft" onClick={() => setPanel(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="of-next" onClick={() => void savePanel()} disabled={busy}>
                {panel.id == null ? 'Add Offer' : 'Save Offer'}
              </button>
            </div>
          </aside>
        ) : null}
      </div>
    </EditorDialog>
  )
}

const OFFERS_CSS = `
.of { display: flex; align-items: stretch; gap: 16px; color: #1e1b4b; font-family: Poppins, system-ui, sans-serif; }
.of-main { flex: 1; min-width: 0; }
.of-lead { margin: 0 0 8px; color: #64748b; font-size: 14px; }
.of-crumbs { display: flex; gap: 8px; align-items: center; margin: 0 0 16px; color: #64748b; font-size: 13px; }
.of-crumbs a { color: #6C2EFF; font-weight: 600; text-decoration: none; }
.of-error { margin: 0 0 12px; color: #b91c1c; font-size: 13px; font-weight: 600; }
.of-ok { margin: 0 0 12px; color: #15803d; font-size: 13px; font-weight: 600; }
.of-card { border: 1px solid #ece7fb; border-radius: 18px; background: #fff; padding: 16px; }
.of-card header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin-bottom: 12px; }
.of-card h2 { margin: 0; font-size: 16px; color: #312e81; }
.of-card h2 i { color: #6C2EFF; margin-right: 6px; }
.of-card header p, .of-note, .of-empty { margin: 4px 0 0; color: #64748b; font-size: 13px; }
.of-head-actions { display: flex; align-items: center; gap: 10px; color: #6C2EFF; font-size: 13px; font-weight: 700; white-space: nowrap; }
.of-head-actions button, .of-edit, .of-remove, .of-draft, .of-next { font-family: inherit; cursor: pointer; }
.of-head-actions button { border: 0; border-radius: 999px; background: #6C2EFF; color: #fff; height: 34px; padding: 0 12px; font-weight: 700; }
.of-card ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.of-card li { display: grid; grid-template-columns: 148px minmax(0, 1fr) auto; gap: 14px; align-items: center; border: 1px solid #f1f5f9; border-radius: 16px; padding: 10px; }
.of-card li img, .of-photo { width: 148px; height: 96px; border-radius: 12px; object-fit: cover; background: #f3f0ff; display: block; }
.of-title { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.of-title em { border-radius: 999px; background: #f3f0ff; color: #6C2EFF; padding: 2px 8px; font-style: normal; font-size: 12px; font-weight: 700; }
.of-card li p { margin: 4px 0 0; color: #64748b; font-size: 13px; }
.of-when { display: flex; flex-wrap: wrap; gap: 12px; }
.of-row-actions { display: flex; flex-direction: column; gap: 8px; }
.of-edit, .of-remove { height: 32px; border-radius: 999px; padding: 0 12px; background: #fff; font-weight: 700; font-size: 13px; }
.of-edit { border: 1px solid #e9d5ff; color: #7c3aed; }
.of-remove { border: 1px solid #fecdd3; color: #e11d48; }
.of-foot, .of-panel-actions { display: flex; justify-content: space-between; gap: 10px; align-items: center; margin-top: 16px; }
.of-foot > span { color: #64748b; font-size: 13px; font-weight: 600; }
.of-foot > div { display: flex; gap: 10px; }
.of-draft, .of-next { height: 44px; border-radius: 12px; padding: 0 16px; font-weight: 700; display: inline-flex; align-items: center; gap: 8px; }
.of-draft { background: #fff; color: #6C2EFF; border: 1px solid #d9ccff; }
.of-next { background: #6C2EFF; color: #fff; border: 0; }
.of-draft:disabled, .of-next:disabled, .of-head-actions button:disabled { opacity: 0.55; cursor: default; }
.of-panel { width: min(360px, 100%); flex: 0 0 360px; border: 1px solid #ece7fb; border-radius: 18px; background: #fff; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.of-panel header { display: flex; justify-content: space-between; align-items: center; }
.of-panel h2 { margin: 0; font-size: 16px; color: #312e81; }
.of-panel header button { border: 0; background: transparent; font-size: 22px; line-height: 1; cursor: pointer; }
.of-panel label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 600; color: #334155; }
.of-panel label span { color: #e11d48; }
.of-panel small { color: #94a3b8; font-weight: 500; text-align: right; }
.of-panel input, .of-panel textarea { width: 100%; border: 1px solid #e6e8ef; border-radius: 10px; min-height: 40px; padding: 8px 10px; font: inherit; color: #1e1b4b; background: #fff; }
.of-split { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.of-panel-actions { margin-top: 0; }
@media (max-width: 1100px) { .of { flex-direction: column; } .of-panel { width: 100%; flex-basis: auto; } .of-card li { grid-template-columns: 96px minmax(0, 1fr); } .of-row-actions { grid-column: 1 / -1; flex-direction: row; } }
@media (max-width: 640px) {
  .of-card header, .of-foot, .of-head-actions { flex-direction: column; align-items: stretch; }
  .of-card li { grid-template-columns: 1fr; }
  .of-card li img, .of-photo { width: 100%; height: 140px; }
  .of-draft, .of-next { width: 100%; justify-content: center; }
  .of-split { grid-template-columns: 1fr; }
}
`
