import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '@/shared/api/client'
import { pickVal, websiteApi } from '@/features/website/websiteApi'
import { useProfileEdit } from '@/features/website/profileEditContext'
import { EditorDialog } from '@/features/website/profileEditorUi'
import { siteUrl } from '@/lib/utils'

const NAME_LIMIT = 50
const NAME_CHANGES = 3

type UrlCheck = { state: 'idle' | 'checking' | 'available' | 'taken'; message: string; slug: string }

function urlFromName(name: string) {
  return name.trim().replace(/[^A-Za-z0-9\s-]/g, '').replace(/ /g, '-')
}

function publicHost() {
  const origin = (import.meta.env.VITE_SITE_URL || 'https://sharebizz.com').replace(/\/$/, '')
  try {
    return new URL(origin).host
  } catch {
    return 'sharebizz.com'
  }
}

function publicUrlForSlug(slug: string) {
  const clean = slug.replace(/^\//, '')
  const origin = (import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/$/, '')
  try {
    const u = new URL(origin)
    return `${u.protocol}//${u.host}/${encodeURIComponent(clean)}`
  } catch {
    return siteUrl(clean)
  }
}

export function IdentityDialog({
  cardId,
  email,
  onClose,
  onRefresh,
}: {
  cardId: number
  email: string
  onClose: () => void
  onRefresh: () => Promise<void>
}) {
  const edit = useProfileEdit()
  const [displayName, setDisplayName] = useState('')
  const [compName, setCompName] = useState('')
  const [slug, setSlug] = useState('')
  const [previousSlug, setPreviousSlug] = useState('')
  const [savedName, setSavedName] = useState('')
  const [nameChangesUsed, setNameChangesUsed] = useState(0)
  const [urlCheck, setUrlCheck] = useState<UrlCheck>({ state: 'idle', message: '', slug: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const raw = await websiteApi.getBusiness(cardId, email)
        if (cancelled) return
        const dn = String(pickVal(raw, 'displayName', 'DisplayName') ?? '')
        const cn = String(pickVal(raw, 'compName', 'CompName') ?? '')
        setCompName(cn)
        setDisplayName(dn || cn)
        setSavedName((dn || cn).trim())
        setSlug(String(pickVal(raw, 'slug', 'Slug') ?? ''))
        setPreviousSlug(String(pickVal(raw, 'previousSlug', 'PreviousSlug') ?? ''))
        setNameChangesUsed(Number(pickVal(raw, 'nameChangeCount', 'NameChangeCount') ?? 0))
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [cardId, email])

  const previewSlug = urlCheck.slug || urlFromName(compName) || slug
  const businessUrl = useMemo(() => (previewSlug ? publicUrlForSlug(previewSlug) : ''), [previewSlug])
  const previousUrl = previousSlug ? publicUrlForSlug(previousSlug) : ''
  const nameLength = displayName.trim().length
  const changesLeft = Math.max(0, NAME_CHANGES - nameChangesUsed)
  const shownSlug = (urlCheck.slug || previewSlug || '').replace(/^\//, '')
  const shownUrl = shownSlug ? `${publicHost()}/${shownSlug}` : ''
  const nameReady = nameLength >= 3 && nameLength <= NAME_LIMIT
  const nameChanged = displayName.trim() !== savedName
  const changesBlocked = nameChanged && changesLeft <= 0

  useEffect(() => {
    const name = compName.trim()
    if (name.length < 3) {
      setUrlCheck({ state: 'idle', message: '', slug: '' })
      return
    }
    let cancelled = false
    setUrlCheck({ state: 'checking', message: 'Checking availability…', slug: '' })
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const check = await websiteApi.checkName(name, cardId, email)
          if (cancelled) return
          const raw = check as unknown as Record<string, unknown>
          const available = Boolean(pickVal(raw, 'available', 'Available'))
          const message = String(pickVal(raw, 'message', 'Message') ?? '')
          const nextSlug = String(pickVal(raw, 'slug', 'Slug') ?? '')
          setUrlCheck({
            state: available ? 'available' : 'taken',
            message: available ? 'This business URL is available.' : message || 'This business URL is not available.',
            slug: nextSlug,
          })
        } catch (e) {
          if (!cancelled) {
            setUrlCheck({
              state: 'taken',
              message: e instanceof Error ? e.message : 'Could not check this URL.',
              slug: '',
            })
          }
        }
      })()
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [compName, cardId, email])

  function onBusinessName(value: string) {
    const next = value.slice(0, NAME_LIMIT)
    setDisplayName(next)
    setCompName(urlFromName(next))
    setNotice(null)
  }

  async function save(continueNext: boolean) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const typedName = displayName.trim()
      if (typedName.length < 3 || typedName.length > NAME_LIMIT) {
        setError(`Business name must be 3 to ${NAME_LIMIT} characters.`)
        return
      }
      if (changesBlocked) {
        setError(`You can change your business name only ${NAME_CHANGES} times.`)
        return
      }
      if (compName.trim() && urlCheck.state === 'taken') {
        setError(urlCheck.message || 'This business URL is not available.')
        return
      }
      const res = await websiteApi.putBusiness(cardId, {
        compName,
        displayName,
        ownerEmail: email,
      })
      setSavedName(typedName)
      if (nameChanged) setNameChangesUsed((count) => count + 1)
      await onRefresh()
      if (continueNext) {
        edit?.openDialog({ kind: 'company', surface: 'page' })
        return
      }
      setNotice(res.message || 'Draft saved')
    } catch (ex) {
      setError(ex instanceof ApiError ? ex.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const blocked = !nameReady || changesBlocked || urlCheck.state === 'taken' || urlCheck.state === 'checking' || urlCheck.state === 'idle'

  return (
    <EditorDialog title="Business Identity & URL" onClose={onClose} busy={busy}>
      <div className="biz-id">
        <style>{IDENTITY_CSS}</style>
        <p className="biz-id-lead">Start with your business name and create your unique public DB Profile address.</p>
        <nav className="sb-crumbs" aria-label="breadcrumb">
          <Link to="/dashboard">My DB Profile</Link>
          <span aria-hidden="true">/</span>
          <span className="is-current">Business Identity & URL</span>
        </nav>
        {loading ? <p className="biz-id-lead">Loading…</p> : null}
        {error ? <p className="biz-url-error">{error}</p> : null}
        {notice ? <p className="biz-id-notice">{notice}</p> : null}
        <div className="biz-id-grid">
          <div className="biz-id-main">
            <section className="biz-card">
              <h2>
                <i className="fa fa-building" aria-hidden="true" />
                Business Identity
              </h2>
              <label htmlFor="edit_display_name">
                Business Name <span className="req">*</span>
              </label>
              <input
                type="text"
                id="edit_display_name"
                className="biz-name-input"
                maxLength={NAME_LIMIT}
                value={displayName}
                onChange={(e) => onBusinessName(e.target.value)}
                placeholder="Enter your business name (e.g. Sharma Electronics)"
                disabled={loading || busy}
              />
              <div className="biz-name-meta">
                <span>Enter your business name (e.g. Sharma Electronics)</span>
                <span>
                  {displayName.length} / {NAME_LIMIT}
                </span>
              </div>
              <p className="biz-name-rule">
                <i className="fa fa-info-circle" aria-hidden="true" />
                Minimum 3 characters • Maximum {NAME_LIMIT} characters
              </p>
            </section>

            <section className="biz-card">
              <div className="biz-url-top">
                <h2>
                  <i className="fa fa-globe" aria-hidden="true" />
                  Your Public Profile URL
                </h2>
                {urlCheck.state === 'available' ? (
                  <span className="biz-url-badge is-ok">
                    <i className="fa fa-check" aria-hidden="true" />
                    <span>
                      <small>Availability check</small>
                      Available
                    </span>
                  </span>
                ) : null}
                {urlCheck.state === 'taken' ? (
                  <span className="biz-url-badge is-bad">
                    <i className="fa fa-times" aria-hidden="true" />
                    <span>
                      <small>Availability check</small>
                      Not available
                    </span>
                  </span>
                ) : null}
                {urlCheck.state === 'checking' ? (
                  <span className="biz-url-badge is-wait">
                    <span>
                      <small>Availability check</small>
                      Checking…
                    </span>
                  </span>
                ) : null}
              </div>
              <p className="biz-url-value">
                {shownUrl ? (
                  <a href={businessUrl || `https://${shownUrl}`} target="_blank" rel="noopener noreferrer">
                    {shownUrl}
                  </a>
                ) : (
                  <span className="is-empty">{publicHost()}/your-business-name</span>
                )}
              </p>
              {urlCheck.state === 'taken' && urlCheck.message ? <p className="biz-url-error">{urlCheck.message}</p> : null}
              {previousUrl ? (
                <p className="biz-url-prev">
                  Previous URL:{' '}
                  <a href={previousUrl} target="_blank" rel="noopener noreferrer">
                    {previousUrl}
                  </a>
                </p>
              ) : null}
              <p className="biz-name-rule">
                <i className="fa fa-info-circle" aria-hidden="true" />
                You will confirm one unique URL for your public profile.
              </p>
            </section>
          </div>

          <aside className="biz-change">
            <h2>
              <i className="fa fa-pencil" aria-hidden="true" />
              Business Name Change
            </h2>
            <span className="biz-change-icon" aria-hidden="true">
              <i className="fa fa-refresh" />
            </span>
            <p>You can change your business name up to {NAME_CHANGES} times.</p>
            <p className="biz-change-left">
              Changes remaining: <strong>{changesLeft} of {NAME_CHANGES}</strong>
            </p>
          </aside>
        </div>

        <div className="biz-id-foot">
          <span>Step 1 of 8</span>
          <div>
            <button type="button" className="biz-id-draft" disabled={busy || blocked} onClick={() => void save(false)}>
              <i className="fa fa-save" aria-hidden="true" />
              {busy ? 'Saving…' : 'Save Draft'}
            </button>
            <button type="button" className="biz-id-next" disabled={busy || blocked} onClick={() => void save(true)}>
              {busy ? 'Saving…' : 'Confirm URL & Continue'}
              <i className="fa fa-arrow-right" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </EditorDialog>
  )
}

const IDENTITY_CSS = `
.biz-id { font-family: Poppins, system-ui, sans-serif; color: #1e1b4b; }
.biz-id-lead { margin: 0 0 8px; color: #64748b; font-size: 14px; }
.biz-id .sb-crumbs { display: flex; gap: 8px; align-items: center; margin: 0 0 16px; color: #64748b; font-size: 13px; }
.biz-id .sb-crumbs a { color: #6C2EFF; text-decoration: none; font-weight: 600; }
.biz-id .sb-crumbs .is-current { color: #312e81; font-weight: 600; }
.biz-id-notice { margin: 0 0 12px; color: #15803d; font-size: 14px; font-weight: 600; }
.biz-id-grid { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(220px, 0.8fr); gap: 16px; align-items: start; }
.biz-id-main { display: flex; flex-direction: column; gap: 16px; }
.biz-card, .biz-change { border: 1px solid #ece7fb; border-radius: 18px; background: #fff; box-shadow: 0 8px 24px rgb(15 23 42 / 0.04); padding: 18px 18px 16px; }
.biz-card h2, .biz-change h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 14px; color: #312e81; font-size: 16px; font-weight: 700; }
.biz-card h2 i, .biz-change h2 i { color: #6C2EFF; }
.biz-card label { display: block; margin-bottom: 8px; color: #334155; font-size: 14px; font-weight: 600; }
.biz-card .req { color: #e11d48; }
.biz-name-input { width: 100%; height: 48px; border: 1px solid #e6e8ef; border-radius: 12px; background: #fff; padding: 0 14px; color: #1e1b4b; font-family: inherit; font-size: 15px; }
.biz-name-input:focus { outline: 2px solid rgb(108 46 255 / 0.25); border-color: #6C2EFF; }
.biz-name-meta { display: flex; justify-content: space-between; gap: 12px; margin-top: 8px; color: #94a3b8; font-size: 12px; }
.biz-name-rule { display: flex; align-items: center; gap: 8px; margin: 10px 0 0; color: #6C2EFF; font-size: 13px; font-weight: 500; }
.biz-url-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.biz-url-top h2 { margin-bottom: 0; }
.biz-url-badge { display: inline-flex; align-items: center; gap: 8px; border-radius: 12px; padding: 8px 10px; font-size: 13px; font-weight: 700; line-height: 1.2; }
.biz-url-badge small { display: block; font-size: 11px; font-weight: 500; }
.biz-url-badge.is-ok { background: #ecfdf3; color: #15803d; }
.biz-url-badge.is-bad { background: #fef2f2; color: #b91c1c; }
.biz-url-badge.is-wait { background: #f8fafc; color: #64748b; }
.biz-url-value { margin: 14px 0 0; font-size: 18px; font-weight: 700; }
.biz-url-value a { color: #6C2EFF; text-decoration: none; }
.biz-url-value .is-empty { color: #cbd5e1; font-weight: 600; }
.biz-url-error { margin: 8px 0 0; color: #b91c1c; font-size: 13px; }
.biz-url-prev { margin: 8px 0 0; color: #64748b; font-size: 13px; }
.biz-url-prev a { color: #64748b; }
.biz-change { background: #f6f3ff; text-align: center; }
.biz-change h2 { justify-content: flex-start; text-align: left; }
.biz-change-icon { display: grid; place-items: center; width: 54px; height: 54px; margin: 8px auto 12px; border-radius: 999px; background: #fff; color: #6C2EFF; font-size: 22px; }
.biz-change p { margin: 0; color: #4338ca; font-size: 14px; font-weight: 500; }
.biz-change-left { margin-top: 8px; color: #6C2EFF; }
.biz-id-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 18px; }
.biz-id-foot > span { color: #64748b; font-size: 13px; font-weight: 600; }
.biz-id-foot > div { display: flex; flex-wrap: wrap; gap: 10px; }
.biz-id-draft, .biz-id-next { height: 44px; border-radius: 12px; padding: 0 16px; font-family: inherit; font-size: 14px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; }
.biz-id-draft { background: #fff; color: #6C2EFF; border: 1px solid #d9ccff; }
.biz-id-next { background: #6C2EFF; color: #fff; border: 0; }
.biz-id-draft:disabled, .biz-id-next:disabled { opacity: 0.55; cursor: default; }
@media (max-width: 991px) { .biz-id-grid { grid-template-columns: 1fr; } }
@media (max-width: 640px) {
  .biz-url-top, .biz-id-foot, .biz-name-meta { flex-direction: column; align-items: stretch; }
  .biz-id-foot > div { width: 100%; }
  .biz-id-draft, .biz-id-next { width: 100%; justify-content: center; }
  .biz-url-value { font-size: 15px; overflow-wrap: anywhere; }
}
`
