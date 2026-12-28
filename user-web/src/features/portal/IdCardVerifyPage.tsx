import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiGet } from '@/shared/api/client'
import { useSiteStyles } from '@/shared/site/useSiteStyles'
import { IdCardFront } from '@/features/portal/idCard/IdCardFront'
import { templateUrl } from '@/features/portal/idCard/idCardModel'
import '@/features/portal/idCard/id-card.css'

type PublicIdCard = {
  cardCode: string
  name: string
  roleTitle: string
  roleType: string
  accountStatus: string
  identityVerified: boolean
  profileImageUrl?: string | null
  phone?: string | null
  email?: string | null
}

function pick(raw: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const value = raw[key]
    if (value != null && String(value).trim() !== '') return value
  }
  return ''
}

export function IdCardVerifyPage() {
  useSiteStyles()
  const { token = '' } = useParams()
  const [data, setData] = useState<PublicIdCard | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Verify ShareBizz ID Card'
  }, [])

  useEffect(() => {
    let cancelled = false
    setData(null)
    setError(null)
    if (!token) {
      setError('Scan the QR code on a ShareBizz identity card to verify it.')
      return
    }
    ;(async () => {
      try {
        const raw = await apiGet<Record<string, unknown>>(
          `/api/v1/public/id-cards/${encodeURIComponent(token)}`,
        )
        if (cancelled) return
        setData({
          cardCode: String(pick(raw, 'cardCode', 'CardCode') || ''),
          name: String(pick(raw, 'name', 'Name') || ''),
          roleTitle: String(pick(raw, 'roleTitle', 'RoleTitle') || ''),
          roleType: String(pick(raw, 'roleType', 'RoleType') || ''),
          accountStatus: String(pick(raw, 'accountStatus', 'AccountStatus') || ''),
          identityVerified: Boolean(raw.identityVerified ?? raw.IdentityVerified),
          profileImageUrl: String(pick(raw, 'profileImageUrl', 'ProfileImageUrl') || '') || null,
          phone: String(pick(raw, 'phone', 'Phone') || '') || null,
          email: String(pick(raw, 'email', 'Email') || '') || null,
        })
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'This ID card could not be verified.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token])

  const live = Boolean(data && data.identityVerified && data.accountStatus === 'Active')

  return (
    <div className="sb-idverify">
      <div className="sb-idverify-bg" style={{ backgroundImage: `url(${templateUrl()})` }} aria-hidden="true" />
      <div className="sb-idverify-shell">
        <div className="sb-idverify-preview">
          {data ? (
            <IdCardFront
              name={data.name}
              cardCode={data.cardCode}
              roleTitle={data.roleTitle}
              roleType={data.roleType}
              phone={data.phone || ''}
              email={data.email || ''}
              photoUrl={data.profileImageUrl}
            />
          ) : (
            <img className="sb-idverify-template" src={templateUrl()} alt="ShareBizz identity card" />
          )}
        </div>
        <div className="sb-idverify-card">
          <p className="sb-idverify-kicker">ShareBizz identity check</p>
          <h1>Verify ID Card</h1>
          {error ? <p className="sb-idverify-copy">{error}</p> : null}
          {!error && !data ? <p className="sb-idverify-copy">Checking current status…</p> : null}
          {data ? (
            <>
              {data.profileImageUrl ? (
                <img className="sb-idverify-photo" src={data.profileImageUrl} alt="" />
              ) : null}
              <h2>{data.name}</h2>
              <p className="sb-idverify-copy">
                {data.roleTitle} · {data.roleType}
              </p>
              <p className="sb-idverify-code">ID: {data.cardCode}</p>
              <div className={`sb-idverify-status ${live ? 'is-ok' : 'is-bad'}`}>
                {live ? 'Active and verified' : `${data.accountStatus || 'InActive'} · verification not current`}
              </div>
              <p className="sb-idverify-copy">
                This live check is the current ShareBizz status for the scanned identity card.
              </p>
            </>
          ) : null}
          <p className="sb-idverify-back">
            <Link to="/">Back to ShareBizz</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
