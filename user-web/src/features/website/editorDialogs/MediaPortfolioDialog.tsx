import { useState } from 'react'
import { Link } from 'react-router-dom'
import { websiteApi } from '@/features/website/websiteApi'
import { useProfileEdit, type OwnedGallery } from '@/features/website/profileEditContext'
import { EditorDialog } from '@/features/website/profileEditorUi'
import { imageKeyFrom, imageProblem, messageOf } from '@/features/website/profileEditorModel'
import { VIDEO_LINK_LIMIT, videoLinkError } from '@/features/website/profileFieldRules'

const GALLERY_LIMIT = 10

export function MediaPortfolioDialog({
  cardId,
  email,
  videos,
  gallery,
  onClose,
  onRefresh,
}: {
  cardId: number
  email: string
  videos: string[]
  gallery: OwnedGallery[]
  onClose: () => void
  onRefresh: () => Promise<void>
}) {
  const edit = useProfileEdit()
  const [links, setLinks] = useState(() => videos.map((url) => url.trim()).filter(Boolean))
  const [draft, setDraft] = useState('')
  const [draftError, setDraftError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const images = gallery.filter((item) => item.id > 0 && item.galleryImageUrl)

  async function saveVideos(next: string[], continueNext: boolean) {
    setBusy(true)
    setError(null)
    try {
      await websiteApi.putVideos(cardId, email, next.map((url) => url.trim() || null))
      setLinks(next)
      await onRefresh()
      setNotice('Draft saved')
      if (continueNext) edit?.openDialog({ kind: 'social', surface: 'page' })
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  function addVideo() {
    const text = draft.trim()
    const problem = videoLinkError(text) || hostError(text)
    if (!text || problem) {
      setDraftError(problem || 'Paste a video link.')
      return
    }
    if (links.length >= VIDEO_LINK_LIMIT) {
      setDraftError('You can add up to 20 video links.')
      return
    }
    setDraft('')
    setDraftError(null)
    void saveVideos([...links, text], false)
  }

  async function addImages(files: File[]) {
    const room = GALLERY_LIMIT - images.length
    if (room <= 0) {
      setError('You can upload up to 10 images.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      for (const file of files.slice(0, room)) {
        const problem = galleryFileProblem(file)
        if (problem) throw new Error(problem)
        const uploaded = await websiteApi.uploadCardImage(cardId, email, 'gallery', file)
        const key = imageKeyFrom(uploaded.data)
        if (!key) throw new Error('Upload did not return an image.')
        await websiteApi.createGallery(cardId, email, { galleryImage: key })
      }
      await onRefresh()
      setNotice('Draft saved')
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  async function removeImage(id: number) {
    setBusy(true)
    setError(null)
    try {
      await websiteApi.deleteGallery(cardId, id, email)
      await onRefresh()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <EditorDialog title="Media & Portfolio" onClose={onClose} busy={busy}>
      <div className="mp">
        <style>{MEDIA_CSS}</style>
        <p className="mp-lead">Showcase your business through videos and a photo gallery.</p>
        <nav className="mp-crumbs" aria-label="breadcrumb">
          <Link to="/dashboard">My DB Profile</Link>
          <span aria-hidden="true">/</span>
          <span>Create New Profile</span>
        </nav>
        {error ? <p className="mp-error">{error}</p> : null}
        {notice ? <p className="mp-ok">{notice}</p> : null}

        <section className="mp-card">
          <header>
            <h2>
              <i className="fa fa-play-circle" aria-hidden="true" /> Business Videos
            </h2>
            <em>
              {links.length} / {VIDEO_LINK_LIMIT} videos
            </em>
          </header>
          <div className="mp-add">
            <input
              placeholder="Paste YouTube / Instagram / Facebook video link"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                setDraftError(event.target.value.trim() ? hostError(event.target.value) || videoLinkError(event.target.value) : null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addVideo()
                }
              }}
            />
            <button type="button" onClick={addVideo} disabled={busy || links.length >= VIDEO_LINK_LIMIT}>
              + Add Video
            </button>
          </div>
          {draftError ? <p className="mp-error">{draftError}</p> : null}
          <h3>Added Videos ({links.length})</h3>
          {links.length === 0 ? <p className="mp-empty">No videos yet.</p> : null}
          <ul>
            {links.map((url, index) => (
              <li key={`${url}-${index}`}>
                <i className={hostIcon(url)} aria-hidden="true" />
                <span>{url}</span>
                <em>
                  <i className="fa fa-check" aria-hidden="true" /> Valid
                </em>
                <button type="button" aria-label="Remove video" disabled={busy} onClick={() => void saveVideos(links.filter((_, item) => item !== index), false)}>
                  <i className="fa fa-trash-o" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <p className="mp-note">You can add up to 20 video links from YouTube, Instagram or Facebook.</p>
        </section>

        <section className="mp-card">
          <header>
            <div>
              <h2>
                <i className="fa fa-picture-o" aria-hidden="true" /> Image Gallery
              </h2>
              <p>Upload general images related to your business.</p>
            </div>
            <em>
              {images.length} / {GALLERY_LIMIT} images
            </em>
          </header>
          <label
            className="mp-drop"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              void addImages([...event.dataTransfer.files])
            }}
          >
            <i className="fa fa-cloud-upload" aria-hidden="true" />
            <strong>Drag &amp; drop files here</strong>
            <span>or</span>
            <b>Choose Files</b>
            <small>JPG, PNG, WEBP</small>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              multiple
              disabled={busy || images.length >= GALLERY_LIMIT}
              onChange={(event) => {
                const files = [...(event.target.files ?? [])]
                event.target.value = ''
                void addImages(files)
              }}
            />
          </label>
          <h3>Uploaded Images ({images.length})</h3>
          {images.length === 0 ? <p className="mp-empty">No images yet.</p> : null}
          <div className="mp-grid">
            {images.map((item) => (
              <figure key={item.id}>
                <img src={item.galleryImageUrl} alt="" />
                <button type="button" aria-label="Remove image" disabled={busy} onClick={() => void removeImage(item.id)}>
                  <i className="fa fa-trash-o" aria-hidden="true" />
                </button>
              </figure>
            ))}
          </div>
          <p className="mp-note">You can upload up to 10 images (JPG, PNG or WebP).</p>
        </section>

        <div className="mp-foot">
          <span>Step 6 of 8</span>
          <div>
            <button type="button" className="mp-draft" disabled={busy} onClick={() => void saveVideos(links, false)}>
              <i className="fa fa-save" aria-hidden="true" /> {busy ? 'Saving…' : 'Save Draft'}
            </button>
            <button type="button" className="mp-next" disabled={busy} onClick={() => void saveVideos(links, true)}>
              {busy ? 'Saving…' : 'Save & Continue'} <i className="fa fa-arrow-right" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </EditorDialog>
  )
}

function hostError(value: string) {
  const text = value.trim()
  if (!text || videoLinkError(text)) return videoLinkError(text)
  return hostOf(text) ? null : 'Use a YouTube, Instagram, or Facebook link.'
}

function hostOf(value: string) {
  try {
    const host = new URL(value.trim()).hostname.toLowerCase()
    if (host.includes('youtu')) return 'youtube'
    if (host.includes('instagram') || host.includes('instagr.am')) return 'instagram'
    if (host.includes('facebook') || host.includes('fb.watch') || host === 'fb.com') return 'facebook'
    return ''
  } catch {
    return ''
  }
}

function hostIcon(value: string) {
  const host = hostOf(value)
  if (host === 'youtube') return 'fab fa-youtube'
  if (host === 'instagram') return 'fab fa-instagram'
  if (host === 'facebook') return 'fab fa-facebook-f'
  return 'fa fa-link'
}

function galleryFileProblem(file: File) {
  if (file.type === 'image/gif' || /\.gif$/i.test(file.name)) return 'Use a JPG, PNG, or WebP image.'
  return imageProblem(file)
}

const MEDIA_CSS = `
.mp { color: #1e1b4b; font-family: Poppins, system-ui, sans-serif; }
.mp-lead { margin: 0 0 8px; color: #64748b; font-size: 14px; }
.mp-crumbs { display: flex; gap: 8px; align-items: center; margin: 0 0 16px; color: #64748b; font-size: 13px; }
.mp-crumbs a { color: #6C2EFF; font-weight: 600; text-decoration: none; }
.mp-error { margin: 0 0 12px; color: #b91c1c; font-size: 13px; font-weight: 600; }
.mp-ok { margin: 0 0 12px; color: #15803d; font-size: 13px; font-weight: 600; }
.mp-card { border: 1px solid #ece7fb; border-radius: 18px; background: #fff; padding: 16px; margin-bottom: 16px; }
.mp-card header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
.mp-card h2 { margin: 0; font-size: 16px; color: #312e81; }
.mp-card h2 i { color: #6C2EFF; margin-right: 6px; }
.mp-card header p, .mp-note, .mp-empty { margin: 4px 0 0; color: #64748b; font-size: 13px; }
.mp-card header em { border-radius: 999px; background: #f3f0ff; color: #6C2EFF; font-style: normal; font-size: 12px; font-weight: 700; padding: 6px 10px; white-space: nowrap; }
.mp-card h3 { margin: 14px 0 8px; font-size: 14px; color: #312e81; }
.mp-add { display: flex; gap: 10px; margin-top: 12px; }
.mp-add input { flex: 1; }
.mp-add button, .mp-draft, .mp-next, .mp-card li button, .mp-grid button { font-family: inherit; cursor: pointer; }
.mp-add button, .mp-next { border: 0; border-radius: 12px; background: #6C2EFF; color: #fff; height: 44px; padding: 0 14px; font-weight: 700; white-space: nowrap; }
.mp-card ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.mp-card li { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto auto; gap: 10px; align-items: center; border: 1px solid #f1f5f9; border-radius: 12px; padding: 8px 10px; }
.mp-card li span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.mp-card li em { display: inline-flex; align-items: center; gap: 4px; color: #16a34a; font-style: normal; font-size: 12px; font-weight: 700; }
.mp-card li .fa-youtube { color: #FF0000; }
.mp-card li .fa-instagram { color: #E1306C; }
.mp-card li .fa-facebook-f { color: #1877F2; }
.mp-card li button, .mp-grid button { width: 32px; height: 32px; border-radius: 10px; border: 1px solid #fecdd3; background: #fff; color: #e11d48; }
.mp-drop { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 160px; margin-top: 12px; border: 1px dashed #d9ccff; border-radius: 16px; background: #faf8ff; color: #6C2EFF; text-align: center; cursor: pointer; }
.mp-drop strong { color: #312e81; }
.mp-drop b { border-radius: 999px; background: #6C2EFF; color: #fff; padding: 6px 12px; }
.mp-drop small { color: #94a3b8; }
.mp-drop input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.mp-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-top: 8px; }
.mp-grid figure { position: relative; margin: 0; }
.mp-grid img { width: 100%; height: 120px; object-fit: cover; border-radius: 12px; display: block; background: #f3f0ff; }
.mp-grid button { position: absolute; top: 8px; right: 8px; }
.mp-foot { display: flex; justify-content: space-between; gap: 12px; align-items: center; }
.mp-foot > span { color: #64748b; font-size: 13px; font-weight: 700; }
.mp-foot > div { display: flex; gap: 10px; }
.mp-draft { height: 44px; border-radius: 12px; padding: 0 16px; background: #fff; color: #6C2EFF; border: 1px solid #d9ccff; font-weight: 700; display: inline-flex; align-items: center; gap: 8px; }
.mp-add button:disabled, .mp-draft:disabled, .mp-next:disabled { opacity: 0.55; cursor: default; }
@media (max-width: 800px) {
  .mp-add, .mp-foot, .mp-card header { flex-direction: column; align-items: stretch; }
  .mp-add button, .mp-draft, .mp-next { width: 100%; justify-content: center; }
  .mp-grid { grid-template-columns: 1fr 1fr; }
  .mp-card li { grid-template-columns: 28px minmax(0, 1fr) auto; }
  .mp-card li em { grid-column: 2; }
}
`
