import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import { apiGet, apiSend, ApiError } from '@/shared/api/client'
import { getAuthSession } from '@/shared/auth/session'
import { clearCardInProcess, clearPendingProfile, savePendingProfile, setCardInProcess, stepPath } from '@/features/website/cardContext'
import { pickVal, websiteApi } from '@/features/website/websiteApi'
import type { WebsiteOutletContext } from '@/features/website/WebsiteBuilderLayout'
import { siteUrl } from '@/lib/utils'
import { MwAlert, MwStepActions } from '@/components/form/MwControls'

const NAME_LIMIT = 50
const NAME_CHANGES = 3

const PROFILE_STEPS = [
  'Business Identity & URL',
  'Business Information',
  'Products & Services',
  'Offers & Promotions',
  'Appointment Booking',
  'Media & Portfolio',
  'Social Links & Payments',
  'Design & Preview',
]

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

type UrlCheck = { state: 'idle' | 'checking' | 'available' | 'taken'; message: string; slug: string }

function publicUrlForSlug(slug: string) {
  const clean = slug.replace(/^\//, '')
  // PHP uses host root: http://localhost/cd1 — siteUrl points at miniwebsite base
  const origin = (import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/$/, '')
  // Public cards live at origin/{slug} via .htaccess / n.php — mirror PHP host URL
  try {
    const u = new URL(origin)
    return `${u.protocol}//${u.host}/${encodeURIComponent(clean)}`
  } catch {
    return siteUrl(clean)
  }
}

export function BusinessNamePage() {
  const { cardId, email } = useOutletContext<WebsiteOutletContext>()
  const [params] = useSearchParams()
  const isNew = params.get('new') === '1'
  const navigate = useNavigate()
  const [compName, setCompName] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [slug, setSlug] = useState('')
  const [previousSlug, setPreviousSlug] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [firstFree, setFirstFree] = useState(() =>
    ['FRP', 'DMP', 'PSP', 'SMP', 'FST', 'FSP'].includes((getAuthSession()?.rolePrefix || '').toUpperCase()),
  )
  const [urlCheck, setUrlCheck] = useState<UrlCheck>({ state: 'idle', message: '', slug: '' })
  const [nameChangesUsed, setNameChangesUsed] = useState(0)
  const activeId = isNew ? null : cardId

  useEffect(() => {
    if (!activeId) {
      if (isNew) clearCardInProcess()
      return
    }
    ;(async () => {
      try {
        const raw = await websiteApi.getBusiness(activeId, email)
        const dn = String(pickVal(raw, 'displayName', 'DisplayName') ?? '')
        const cn = String(pickVal(raw, 'compName', 'CompName') ?? '')
        setCompName(cn)
        setDisplayName(dn || cn)
        setSlug(String(pickVal(raw, 'slug', 'Slug') ?? ''))
        setPreviousSlug(String(pickVal(raw, 'previousSlug', 'PreviousSlug') ?? ''))
        setNameChangesUsed(Number(pickVal(raw, 'nameChangeCount', 'NameChangeCount') ?? 0))
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Failed to load')
      }
    })()
  }, [activeId, email, isNew])

  useEffect(() => {
    if (activeId || !email) return
    let cancelled = false
    void apiGet<Record<string, unknown>>('/api/v1/payments/db-profile', { email, cardId: 0 })
      .then((page) => {
        if (!cancelled) setFirstFree(Boolean(pickVal(page, 'complimentaryFirst', 'ComplimentaryFirst')))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [activeId, email])

  const previewSlug = urlCheck.slug || urlFromName(compName) || slug
  const businessUrl = useMemo(() => (previewSlug ? publicUrlForSlug(previewSlug) : ''), [previewSlug])
  const previousUrl = previousSlug ? publicUrlForSlug(previousSlug) : ''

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
          const check = await websiteApi.checkName(name, activeId, email)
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
  }, [compName, activeId, email])

  function onBusinessName(value: string) {
    const next = value.slice(0, NAME_LIMIT)
    setDisplayName(next)
    setCompName(urlFromName(next))
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    setMsg(null)
    try {
      const typedName = displayName.trim()
      if (typedName.length < 3 || typedName.length > NAME_LIMIT) {
        setErr(`Business name must be 3 to ${NAME_LIMIT} characters.`)
        return
      }
      if (compName.trim() && urlCheck.state === 'taken') {
        setErr(urlCheck.message || 'This business URL is not available.')
        return
      }
      if (activeId) {
        const res = await websiteApi.putBusiness(activeId, {
          compName,
          displayName,
          ownerEmail: email,
        })
        setMsg(res.message || 'Saved')
        navigate(stepPath('/website/select-theme', activeId))
      } else {
        const name = displayName.trim()
        const urlName = compName.trim()
        if (!urlName) {
          setErr('Enter the business name and business URL.')
          return
        }
        if (urlCheck.state === 'taken') {
          setErr(urlCheck.message || 'This business URL is not available.')
          return
        }
        const check = await websiteApi.checkName(urlName, null, email)
        const available = Boolean(pickVal(check as unknown as Record<string, unknown>, 'available', 'Available'))
        if (!available) {
          const message = String(pickVal(check as unknown as Record<string, unknown>, 'message', 'Message') || 'This business URL is not available.')
          setUrlCheck({ state: 'taken', message, slug: String(pickVal(check as unknown as Record<string, unknown>, 'slug', 'Slug') ?? '') })
          setErr(message)
          return
        }
        if (firstFree) {
          try {
            const claimed = await apiSend<{ cardId?: number; CardId?: number }>(
              'post',
              '/api/v1/payments/db-profile/complimentary',
              { email, compName: urlName, displayName: name },
            )
            const payload = (claimed.data ?? {}) as { cardId?: number; CardId?: number }
            const cardId = Number(payload.cardId ?? payload.CardId ?? 0)
            if (cardId > 0) {
              clearPendingProfile()
              setCardInProcess(cardId)
              navigate(stepPath('/website/select-theme', cardId))
              return
            }
          } catch (claimError) {
            const message = claimError instanceof ApiError ? claimError.message : ''
            if (!message.toLowerCase().includes('already been used')) throw claimError
          }
        }
        savePendingProfile({ compName: urlName, displayName: name })
        navigate('/payment/db-profile?new=1')
      }
    } catch (ex) {
      setErr(ex instanceof ApiError ? ex.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const nextHref = stepPath('/website/select-theme', activeId)
  const nameLength = displayName.trim().length
  const changesLeft = Math.max(0, NAME_CHANGES - nameChangesUsed)
  const shownSlug = (urlCheck.slug || previewSlug || '').replace(/^\//, '')
  const shownUrl = shownSlug ? `${publicHost()}/${shownSlug}` : ''
  const nameReady = nameLength >= 3 && nameLength <= NAME_LIMIT

  useEffect(() => {
    document.title = 'Business Identity & URL'
  }, [])

  return (
    <div className="biz-id">
      <div className="biz-id-head">
        <div>
          <h1>Business Identity &amp; URL</h1>
          <p>Start with your business name and create your unique public DB Profile address.</p>
        </div>
        <nav className="sb-crumbs" aria-label="breadcrumb">
          <Link to="/dashboard">My DB Profile</Link>
          <span aria-hidden="true">/</span>
          <span className="is-current">{isNew || !activeId ? 'Create New Profile' : 'Business Identity & URL'}</span>
        </nav>
      </div>

      <ol className="biz-steps">
        {PROFILE_STEPS.map((label, index) => (
          <li key={label} className={index === 0 ? 'is-current' : 'is-upcoming'} aria-current={index === 0 ? 'step' : undefined}>
            <span>{index + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      {err ? <MwAlert tone="danger">{err}</MwAlert> : null}
      {msg ? <MwAlert tone="success">{msg}</MwAlert> : null}

      <form
        className="business_name_form mw-form"
        data-card-number={activeId ?? ''}
        onSubmit={(e) => void save(e)}
      >
        <div className="biz-id-grid">
          <div className="biz-id-main">
            <section className="biz-card">
              <h2>
                <i className="fa fa-building" aria-hidden="true" />
                Business Identity
              </h2>
              <label htmlFor="d_display_name">
                Business Name <span className="req">*</span>
              </label>
              <input
                type="text"
                id="d_display_name"
                name="d_display_name"
                className="biz-name-input"
                maxLength={NAME_LIMIT}
                value={displayName}
                onChange={(e) => onBusinessName(e.target.value)}
                placeholder="Enter your business name (e.g. Sharma Electronics)"
                required
              />
              <div className="biz-name-meta">
                <span>Enter your business name (e.g. Sharma Electronics)</span>
                <span>{displayName.length} / {NAME_LIMIT}</span>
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
                  Previous URL: <a href={previousUrl} target="_blank" rel="noopener noreferrer">{previousUrl}</a>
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

        <MwStepActions
          back="/dashboard"
          next={activeId ? nextHref : undefined}
          saveLabel={activeId ? 'Save' : firstFree ? 'Continue' : 'Payment'}
          busyLabel={activeId || firstFree ? 'Saving...' : 'Please wait...'}
          busy={busy}
          disabled={!nameReady || urlCheck.state === 'taken' || urlCheck.state === 'checking' || urlCheck.state === 'idle'}
        />
      </form>
    </div>
  )
}
