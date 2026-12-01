import { useEffect, useState } from 'react'
import { apiGet, apiSend } from '@/shared/api/client'
import { siteUrl } from '@/lib/utils'

type Props = { email: string }

export function FspSharePanel({ email }: Props) {
  const [eligibleCommission, setEligibleCommission] = useState<number | null>(null)
  const [verified, setVerified] = useState(false)
  const [linkDiscount, setLinkDiscount] = useState('')
  const [offerLink, setOfferLink] = useState<string | null>(null)
  const [offerMsg, setOfferMsg] = useState<string | null>(null)
  const [sendEmail, setSendEmail] = useState('')
  const [sendDiscount, setSendDiscount] = useState('')
  const [sendMsg, setSendMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const me = await apiGet<Record<string, unknown>>('/api/v1/portal/me', { email })
        const stage = String(me.onboardingStage ?? me.OnboardingStage ?? '')
        if (!cancelled) setVerified(stage === 'Ready to sell')
      } catch {
        if (!cancelled) setVerified(false)
      }
      try {
        const terms = await apiGet<{ eligibleCommission?: number; EligibleCommission?: number }>(
          '/api/v1/portal/referral-discount',
          { email },
        )
        if (!cancelled) setEligibleCommission(Number(terms.eligibleCommission ?? terms.EligibleCommission ?? 0))
      } catch {
        if (!cancelled) setEligibleCommission(null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [email])

  if (!verified) return null

  const commissionLabel = eligibleCommission == null ? '…' : `₹${eligibleCommission}`

  return (
    <div className="fsp-share">
      <div className="referral-id">Share a discounted registration link</div>
      <p className="fsp-share-note">
        Eligible commission: {commissionLabel}. The discount is taken from this commission.
      </p>

      <div className="fsp-share-row">
        <div className="fsp-share-field">
          <label htmlFor="fsp-link-discount">Discount amount</label>
          <input
            id="fsp-link-discount"
            type="number"
            min={0}
            max={eligibleCommission ?? undefined}
            className="form-control"
            placeholder="Amount"
            value={linkDiscount}
            onChange={(e) => setLinkDiscount(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="copy-btn"
          disabled={busy}
          onClick={() => {
            void (async () => {
              const amount = Number(linkDiscount)
              if (!Number.isFinite(amount) || amount <= 0) {
                setOfferMsg('Enter a discount greater than zero.')
                return
              }
              setBusy(true)
              setOfferMsg(null)
              try {
                const created = await apiSend<{ registrationPath?: string; RegistrationPath?: string }>(
                  'post',
                  '/api/v1/portal/referral-discount',
                  { email, discountAmount: amount },
                )
                const path = created.data?.registrationPath ?? created.data?.RegistrationPath ?? ''
                setOfferLink(path ? siteUrl(path) : null)
                setOfferMsg(path ? 'This link now includes your discount.' : 'The discount link was not returned.')
              } catch (err) {
                setOfferMsg(err instanceof Error ? err.message : 'Could not add the discount.')
              } finally {
                setBusy(false)
              }
            })()
          }}
        >
          Add discount to link
        </button>
      </div>
      {offerMsg ? <p className="fsp-share-note">{offerMsg}</p> : null}
      {offerLink ? <p className="fsp-share-link">{offerLink}</p> : null}

      <div className="fsp-share-row">
        <div className="fsp-share-field">
          <label htmlFor="fsp-send-email">Customer email</label>
          <input
            id="fsp-send-email"
            type="email"
            className="form-control"
            placeholder="name@email.com"
            value={sendEmail}
            onChange={(e) => setSendEmail(e.target.value)}
          />
        </div>
        <div className="fsp-share-field">
          <label htmlFor="fsp-send-discount">Discount amount</label>
          <input
            id="fsp-send-discount"
            type="number"
            min={0}
            max={eligibleCommission ?? undefined}
            className="form-control"
            placeholder="Amount"
            value={sendDiscount}
            onChange={(e) => setSendDiscount(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="copy-btn"
          disabled={busy}
          onClick={() => {
            void (async () => {
              const amount = Number(sendDiscount)
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sendEmail.trim())) {
                setSendMsg('Enter a valid email address.')
                return
              }
              if (!Number.isFinite(amount) || amount <= 0) {
                setSendMsg('Enter a discount greater than zero.')
                return
              }
              setBusy(true)
              setSendMsg(null)
              try {
                const res = await apiSend('post', '/api/v1/portal/referral-discount', {
                  email,
                  discountAmount: amount,
                  recipientEmail: sendEmail.trim(),
                })
                setSendMsg(res.message || 'The registration link was sent.')
              } catch (err) {
                setSendMsg(err instanceof Error ? err.message : 'Could not send the email.')
              } finally {
                setBusy(false)
              }
            })()
          }}
        >
          Send link on email
        </button>
      </div>
      {sendMsg ? <p className="fsp-share-note">{sendMsg}</p> : null}
    </div>
  )
}
