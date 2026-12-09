import { useEffect, useRef, useState } from 'react'
import { EditorDialog, MiniIcon } from '@/features/website/profileEditorUi'
import { imageProblem } from '@/features/website/profileEditorModel'

export function HomeImagesDialog({
  heroUrl,
  logoUrl,
  busy,
  error,
  onClose,
  onInvalid,
  onUpload,
  onRemove,
}: {
  heroUrl: string
  logoUrl: string
  busy: boolean
  error: string | null
  onClose: () => void
  onInvalid: (message: string) => void
  onUpload: (kind: 'hero' | 'logo', file: File, onProgress: (percent: number) => void) => Promise<string>
  onRemove: (kind: 'hero' | 'logo') => Promise<void>
}) {
  const [active, setActive] = useState<'hero' | 'logo' | null>(null)
  const [percent, setPercent] = useState(0)
  const [shown, setShown] = useState({ hero: heroUrl, logo: logoUrl })
  const held = useRef({ hero: false, logo: false })

  useEffect(() => {
    setShown((current) => ({
      hero: held.current.hero ? current.hero : heroUrl,
      logo: held.current.logo ? current.logo : logoUrl,
    }))
  }, [heroUrl, logoUrl])

  async function pick(kind: 'hero' | 'logo', file: File | null) {
    if (!file || busy) return
    const problem = imageProblem(file)
    if (problem) {
      onInvalid(problem)
      return
    }
    const localUrl = URL.createObjectURL(file)
    held.current = { hero: true, logo: true }
    setShown((current) => ({ ...current, [kind]: localUrl }))
    setActive(kind)
    setPercent(0)
    try {
      const savedUrl = await onUpload(kind, file, setPercent)
      setPercent(100)
      setShown((current) => ({ ...current, [kind]: savedUrl }))
      await new Promise((resolve) => window.setTimeout(resolve, 250))
    } catch {
      held.current[kind] = false
      setShown((current) => ({
        ...current,
        [kind]: kind === 'hero' ? heroUrl : logoUrl,
      }))
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(localUrl), 1000)
      setActive(null)
    }
  }

  return (
    <EditorDialog title="Profile images" onClose={onClose} busy={busy || active !== null}>
      {error ? <p style={{ color: '#b42318', marginTop: 0 }}>{error}</p> : null}
      <HomeImageSlot
        label="Cover image"
        hint="This is the large image at the top of the profile."
        src={shown.hero}
        tall
        busy={busy}
        uploading={active === 'hero'}
        percent={percent}
        onFile={(file) => void pick('hero', file)}
        onRemove={() => {
          held.current.hero = false
          return onRemove('hero')
        }}
      />
      <HomeImageSlot
        label="Logo"
        hint="This is the round image on the profile."
        src={shown.logo}
        busy={busy}
        uploading={active === 'logo'}
        percent={percent}
        onFile={(file) => void pick('logo', file)}
        onRemove={() => {
          held.current.logo = false
          return onRemove('logo')
        }}
      />
    </EditorDialog>
  )
}

function HomeImageSlot({
  label,
  hint,
  src,
  tall,
  busy,
  uploading,
  percent,
  onFile,
  onRemove,
}: {
  label: string
  hint: string
  src: string
  tall?: boolean
  busy: boolean
  uploading: boolean
  percent: number
  onFile: (file: File) => void
  onRemove: () => void
}) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>{label}</div>
      <p style={{ margin: '0 0 8px', color: '#64748b', fontSize: 13 }}>{hint}</p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <label
        style={{
          position: 'relative',
          display: 'grid',
          placeItems: 'center',
          flex: 1,
          minWidth: 0,
          height: tall ? 160 : 120,
          borderRadius: 14,
          overflow: 'hidden',
          border: '1px dashed #cbd5e1',
          background: '#f8fafc',
          cursor: busy ? 'wait' : 'pointer',
        }}
      >
        {src ? (
          <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <span style={{ color: '#64748b', fontWeight: 600 }}>Choose image</span>
        )}
        {uploading ? (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.68)',
              color: '#fff',
              display: 'grid',
              placeItems: 'center',
              padding: 16,
            }}
          >
            <div style={{ width: '100%', maxWidth: 240, textAlign: 'center' }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Uploading {percent}%</div>
              <div style={{ height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.28)', overflow: 'hidden' }}>
                <div style={{ width: `${percent}%`, height: '100%', background: '#e2c27a', transition: 'width 0.15s linear' }} />
              </div>
            </div>
          </div>
        ) : null}
        <input
          type="file"
          accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
          disabled={busy}
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null
            event.target.value = ''
            if (file) onFile(file)
          }}
        />
      </label>
      {src ? (
        <MiniIcon
          label={`Delete ${label.toLowerCase()}`}
          icon="fa-trash"
          tone="danger"
          onClick={() => {
            if (busy || uploading) return
            onRemove()
          }}
        />
      ) : null}
      </div>
    </div>
  )
}
