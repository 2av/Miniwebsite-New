import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { apiGet, apiUploadForm } from '@/shared/api/client'
import { useAuthSession } from '@/shared/auth/useAuthSession'
import { ProfileImageCropModal } from '@/features/portal/ProfileImageCropModal'
import { IdCardFront } from '@/features/portal/idCard/IdCardFront'
import {
  cardCodeFrom,
  policyStorageKey,
  roleLabels,
  type IdCardViewModel,
} from '@/features/portal/idCard/idCardModel'
import { makeQrDataUrl, renderIdCardPng } from '@/features/portal/idCard/renderIdCard'
import '@/features/portal/idCard/id-card.css'

function pick(raw: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = raw[k]
    if (v != null && String(v).trim() !== '') return String(v)
  }
  return ''
}

function canvasSafeUrl(url: string): string {
  if (!url || url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('/')) return url
  if (typeof window === 'undefined') return url
  const media = (import.meta.env.VITE_MEDIA_BASE_URL || '').replace(/\/$/, '')
  const site = (import.meta.env.VITE_SITE_URL || '').replace(/\/$/, '')
  for (const base of [media, site]) {
    if (base && url.startsWith(`${base}/`)) {
      return `/php-site${url.slice(base.length)}`
    }
  }
  return url
}

function profileImageFileUrl(email: string, cacheBust?: number) {
  const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
  const stamp = cacheBust ? `&t=${cacheBust}` : ''
  return `${base}/api/v1/portal/profile-image/file?email=${encodeURIComponent(email)}${stamp}`
}

function mapProfile(
  raw: Record<string, unknown>,
  fallback?: { name?: string; email?: string; rolePrefix?: string; roleName?: string },
): IdCardViewModel {
  const employeeId = pick(raw, 'employeeId', 'EmployeeId')
  const labels = roleLabels(
    pick(raw, 'rolePrefix', 'RolePrefix') || fallback?.rolePrefix,
    pick(raw, 'roleName', 'RoleName') || fallback?.roleName,
    pick(raw, 'roleTitle', 'RoleTitle'),
    pick(raw, 'roleType', 'RoleType'),
  )
  const verifiedRaw = raw.identityVerified ?? raw.IdentityVerified
  const stage = pick(raw, 'onboardingStage', 'OnboardingStage')
  return {
    name: pick(raw, 'name', 'Name') || fallback?.name || '',
    email: pick(raw, 'email', 'Email') || fallback?.email || '',
    phone: pick(raw, 'phone', 'Phone'),
    cardCode: cardCodeFrom(raw, employeeId),
    roleTitle: labels.title,
    roleType: labels.type,
    profileImageUrl: pick(raw, 'profileImageUrl', 'ProfileImageUrl'),
    identityVerified:
      verifiedRaw === true ||
      verifiedRaw === 'true' ||
      stage === 'Approved' ||
      stage === 'Ready to sell',
    onboardingStage: stage,
    accountStatus: pick(raw, 'accountStatus', 'AccountStatus') || 'Active',
    verifyToken: pick(raw, 'verifyToken', 'VerifyToken'),
  }
}

export function IdCardPage() {
  const session = useAuthSession()
  const email = session?.email
  const fileInputRef = useRef<HTMLInputElement>(null)
  const idCardQuery = useQuery({
    queryKey: ['portal-id-card', email, session?.name, session?.rolePrefix],
    enabled: Boolean(email),
    staleTime: 30_000,
    queryFn: async () => {
      const raw = await apiGet<Record<string, unknown>>('/api/v1/portal/id-card', { email })
      return mapProfile(raw, {
        name: session?.name,
        email,
        rolePrefix: session?.rolePrefix,
        roleName: session?.roleName,
      })
    },
  })

  const [alert, setAlert] = useState<{ type: 'success' | 'danger'; text: string } | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [cropOpen, setCropOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [qrUrl, setQrUrl] = useState<string | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [downloading, setDownloading] = useState(false)

  const profile = idCardQuery.data ?? null

  useEffect(() => {
    document.title = 'My ShareBizz ID Card'
  }, [])

  useEffect(() => {
    if (alert?.type !== 'success') return
    const timer = window.setTimeout(() => setAlert(null), 3500)
    return () => window.clearTimeout(timer)
  }, [alert])

  useEffect(() => {
    if (!email) return
    const alreadyAccepted = window.localStorage.getItem(policyStorageKey(email)) === '1'
    setAccepted(alreadyAccepted)
    setAgreed(alreadyAccepted)
  }, [email])

  useEffect(() => {
    if (!profile || !email) return
    if (profile.profileImageUrl) setPreviewUrl(profileImageFileUrl(email, Date.now()))
    else setPreviewUrl(null)
  }, [profile, email])

  useEffect(() => {
    if (!profile?.verifyToken) {
      setQrUrl(null)
      return
    }
    let cancelled = false
    makeQrDataUrl(profile.verifyToken)
      .then((url) => {
        if (!cancelled) setQrUrl(url)
      })
      .catch(() => {
        if (!cancelled) setQrUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [profile?.verifyToken])

  const photoSrc = useMemo(() => (previewUrl ? canvasSafeUrl(previewUrl) : null), [previewUrl])

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const type = file.type.toLowerCase()
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/jpg'].includes(type)) {
      setAlert({ type: 'danger', text: 'Please choose a JPG, PNG or WEBP image.' })
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setAlert({ type: 'danger', text: 'Image must be 2 MB or less.' })
      return
    }
    setAlert(null)
    setCropFile(file)
    setCropOpen(true)
  }

  const uploadPhoto = async (blob: Blob, fileName: string) => {
    if (!session?.email) return
    setUploading(true)
    setAlert(null)
    const localUrl = URL.createObjectURL(blob)
    setPreviewUrl(localUrl)
    try {
      const fd = new FormData()
      fd.append('email', session.email)
      fd.append('profile_image', blob, fileName)
      const res = await apiUploadForm<{ profileImageUrl?: string; ProfileImageUrl?: string }>(
        '/api/v1/portal/profile-image',
        fd,
      )
      setPreviewUrl(profileImageFileUrl(session.email, Date.now()))
      setAlert({ type: 'success', text: res.message || 'Profile photo updated.' })
      await idCardQuery.refetch()
    } catch (err) {
      setAlert({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Error uploading profile picture',
      })
    } finally {
      URL.revokeObjectURL(localUrl)
      setUploading(false)
      setCropOpen(false)
      setCropFile(null)
    }
  }

  const onAgreeChange = (checked: boolean) => {
    if (accepted) return
    setAgreed(checked)
  }

  const acceptPolicy = () => {
    if (!agreed || !email) return
    window.localStorage.setItem(policyStorageKey(email), '1')
    setAccepted(true)
  }

  const downloadIdCard = async () => {
    if (!profile || !accepted) return
    setDownloading(true)
    setAlert(null)
    try {
      const href = await renderIdCardPng({
        name: profile.name,
        cardCode: profile.cardCode,
        roleTitle: profile.roleTitle,
        roleType: profile.roleType,
        phone: profile.phone,
        email: profile.email,
        photoUrl: photoSrc,
        verifyToken: profile.verifyToken,
      })
      const link = document.createElement('a')
      link.download = `ShareBizz_ID_${profile.cardCode || 'card'}.png`
      link.href = href
      link.click()
    } catch {
      setAlert({
        type: 'danger',
        text: 'Could not download ID card image. Try again after the preview finishes loading.',
      })
    } finally {
      setDownloading(false)
    }
  }

  const verified = Boolean(profile?.identityVerified)

  return (
    <div className="sb-idpage">
      <div className="sb-idpage-head">
        <div>
          <h1 className="sb-idpage-title">My ShareBizz ID Card</h1>
          <p className="sb-idpage-sub">Your verified identity card for authorised ShareBizz activities.</p>
        </div>
        {profile ? (
          <div className={`sb-idpage-badge${verified ? '' : ' is-warn'}`}>
            <i className={`fa ${verified ? 'fa-check-circle' : 'fa-clock-o'}`} aria-hidden />
            {verified ? 'Identity verification approved' : 'Identity verification pending'}
          </div>
        ) : null}
      </div>

      {(idCardQuery.error || alert) && (
        <div className={`alert alert-${alert?.type || 'danger'}`} role="alert">
          {alert?.text ||
            (idCardQuery.error instanceof Error ? idCardQuery.error.message : 'Failed to load ID card')}
        </div>
      )}

      <div className="sb-idpage-grid">
        <section
          className="sb-idpage-preview"
          onContextMenu={(e) => e.preventDefault()}
          onCopy={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
        >
          {profile ? (
            <div className={`sb-idcard-lock${accepted ? '' : ' is-locked'}`}>
              <IdCardFront
                name={profile.name}
                cardCode={profile.cardCode}
                roleTitle={profile.roleTitle}
                roleType={profile.roleType}
                phone={profile.phone}
                email={profile.email}
                photoUrl={photoSrc}
                qrUrl={qrUrl}
              />
              {!accepted ? (
                <div className="sb-idcard-lock-msg">
                  Accept the policy to view a clear card
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-muted mb-0">Loading ID card…</p>
          )}
          <p className="sb-idpage-note">
            <i className="fa fa-info-circle" aria-hidden />
            {accepted
              ? 'Downloaded or printed cards must be verified using the live QR code.'
              : 'The preview stays blurred until you accept the ID card policy. Then you can download a clear card.'}
          </p>
        </section>

        <div className="sb-idpage-side">
          <section className="sb-idcard-panel">
            <h2>Profile photo</h2>
            <p className="sb-idpage-sub" style={{ marginTop: 0, marginBottom: '0.85rem' }}>
              Used on your ID card.
            </p>
            <div className="sb-idphoto-row">
              <div className="sb-idphoto-thumb">
                {photoSrc ? <img src={photoSrc} alt="" /> : <i className="fa fa-user" aria-hidden />}
              </div>
              <div>
                <button
                  type="button"
                  className="sb-idphoto-btn"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <i className="fa fa-upload" aria-hidden />
                  {uploading ? 'Uploading…' : 'Upload / Change Photo'}
                </button>
                <p className="sb-idphoto-help">JPG, PNG or WEBP • Max 2 MB • Square image (1:1) recommended</p>
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={onFileChange}
            />
          </section>

          <section className="sb-idcard-panel">
            <h2>Card details</h2>
            <p className="sb-idinfo">
              <i className="fa fa-info-circle" aria-hidden />
              Details are populated from your approved account information.
            </p>
          </section>

          <section className="sb-idcard-panel">
            <h2>ID Card Policy Acceptance</h2>
            {!accepted ? (
              <>
                <label className="sb-idpolicy-check">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => onAgreeChange(e.target.checked)}
                  />
                  <span>
                    I have read, understood and agree to comply with the ShareBizz Identity Card issuance, Usage
                    &amp; Misuse Policy.
                  </span>
                </label>
                <Link className="sb-idpolicy-link" to="/id-card-policy" target="_blank" rel="noreferrer">
                  <i className="fa fa-file-text-o" aria-hidden />
                  View ID Card Policy
                </Link>
                <p className="sb-idpolicy-req">
                  <i className="fa fa-info-circle" aria-hidden />
                  Tick the checkbox and click Accept to download your ID card.
                </p>
                <button
                  type="button"
                  className={`sb-idaccept${agreed ? ' is-ready' : ''}`}
                  disabled={!agreed}
                  onClick={acceptPolicy}
                >
                  Accept
                </button>
              </>
            ) : (
              <>
                <Link className="sb-idpolicy-link" to="/id-card-policy" target="_blank" rel="noreferrer">
                  <i className="fa fa-file-text-o" aria-hidden />
                  View ID Card Policy
                </Link>
                <button
                  type="button"
                  className={`sb-iddownload${profile ? ' is-ready' : ''}`}
                  disabled={!profile || downloading}
                  onClick={() => void downloadIdCard()}
                >
                  <i className="fa fa-download" aria-hidden />
                  {downloading ? 'Preparing download…' : 'Download ID Card'}
                </button>
              </>
            )}
          </section>
        </div>
      </div>

      <ProfileImageCropModal
        file={cropFile}
        open={cropOpen}
        busy={uploading}
        onClose={() => {
          if (uploading) return
          setCropOpen(false)
          setCropFile(null)
        }}
        onCropped={(blob, fileName) => {
          void uploadPhoto(blob, fileName)
        }}
      />
    </div>
  )
}
