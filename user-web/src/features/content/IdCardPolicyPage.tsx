import { useEffect, useState } from 'react'
import { apiGet } from '@/shared/api/client'
import { useAuthSession } from '@/shared/auth/useAuthSession'
import { useSiteStyles } from '@/shared/site/useSiteStyles'
import { idCardPolicyContentType } from '@/features/portal/idCard/idCardModel'
import '@/features/portal/idCard/id-card.css'

const POLICY_PDF = '/idcard/ShareBizz-ID-Card-Policy.pdf'

type PublicContent = {
  title: string
  contentHtml: string
  lastUpdatedDisplay?: string | null
}

function normalize(raw: unknown): PublicContent {
  const o = (raw ?? {}) as Record<string, unknown>
  return {
    title: String(o.title ?? o.Title ?? 'ShareBizz Identity Card Policy'),
    contentHtml: String(o.contentHtml ?? o.ContentHtml ?? o.content ?? o.Content ?? ''),
    lastUpdatedDisplay: (o.lastUpdatedDisplay ?? o.LastUpdatedDisplay) as string | null,
  }
}

function StaticIdCardPolicy() {
  return (
    <>
      <h1>ShareBizz Identity Card Policy</h1>
      <p>Issuance, usage and misuse rules for the ShareBizz digital identity card.</p>
      <p>
        <a className="sb-idpolicy-link" href={POLICY_PDF} download>
          Download ID Card Policy (PDF)
        </a>
      </p>

      <h2>1. Issuance</h2>
      <p>
        ShareBizz issues a digital identity card only after the account holder completes the required onboarding and
        identity verification. The card shows the approved name, role, contact details and a live QR code.
      </p>

      <h2>2. Authorised use</h2>
      <ul>
        <li>Use the card only for authorised ShareBizz activities.</li>
        <li>Keep the photo, name and contact details current.</li>
        <li>Present the live QR code when a person or business asks to confirm identity.</li>
      </ul>

      <h2>3. Verification</h2>
      <p>
        A downloaded or printed card is valid only when the QR code opens the current ShareBizz status page and that
        page shows the card as active and verified.
      </p>

      <h2>4. Misuse</h2>
      <ul>
        <li>Do not transfer, lend, copy or alter the card.</li>
        <li>Do not use another person’s card or present an expired, inactive or unverified card as current.</li>
        <li>Do not use the card to misrepresent ShareBizz, collect payments without authority, or mislead customers.</li>
      </ul>

      <h2>5. Suspension</h2>
      <p>
        ShareBizz may suspend or withdraw the card if the account is inactive, verification is withdrawn, or this policy
        is breached. Misuse may also lead to account action under the applicable partner or team terms.
      </p>
    </>
  )
}

export function IdCardPolicyPage() {
  useSiteStyles()
  const session = useAuthSession()
  const contentType = idCardPolicyContentType(session?.rolePrefix)
  const [data, setData] = useState<PublicContent | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'ShareBizz Identity Card Policy'
  }, [])

  useEffect(() => {
    if (!contentType) {
      setData(null)
      setError(null)
      return
    }
    let cancelled = false
    setData(null)
    setError(null)
    ;(async () => {
      try {
        const raw = await apiGet<unknown>(`/api/v1/public/content/${encodeURIComponent(contentType)}`)
        if (!cancelled) {
          const next = normalize(raw)
          setData(next)
          document.title = `${next.title} - ShareBizz`
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load ID card policy')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [contentType])

  return (
    <article className="sb-idpolicy-page">
      {!contentType ? <StaticIdCardPolicy /> : null}
      {contentType && error ? <p>{error}</p> : null}
      {contentType && !error && !data ? <p>Loading ID card policy…</p> : null}
      {contentType && data ? (
        <>
          <h1>{data.title}</h1>
          {data.lastUpdatedDisplay ? <p className="sb-idpolicy-updated">Last updated: {data.lastUpdatedDisplay}</p> : null}
          <div className="sb-idpolicy-cms" dangerouslySetInnerHTML={{ __html: data.contentHtml }} />
        </>
      ) : null}
    </article>
  )
}
