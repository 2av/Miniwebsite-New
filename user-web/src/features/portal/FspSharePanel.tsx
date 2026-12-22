import { useEffect, useState } from 'react'
import { apiGet, apiSend } from '@/shared/api/client'
import { siteUrl } from '@/lib/utils'

type Props = { email: string }
type YearKey = 1 | 2 | 3
type YearAmounts = Record<YearKey, string>
type PlanLimit = { years: YearKey; eligibleCommission: number }

const YEAR_KEYS: YearKey[] = [1, 2, 3]
const EMPTY_YEARS: YearAmounts = { 1: '', 2: '', 3: '' }

function yearLabel(years: YearKey) {
  return years === 1 ? '1 Year' : `${years} Years`
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, '')
}

function amountOf(values: YearAmounts, years: YearKey) {
  const raw = values[years].trim()
  if (!raw) return 0
  if (!/^\d+$/.test(raw)) return NaN
  return Number(raw)
}

function readPlans(raw: unknown): PlanLimit[] {
  const rows = Array.isArray(raw) ? raw : []
  return rows
    .map((row) => {
      const item = (row ?? {}) as Record<string, unknown>
      const years = Number(item.years ?? item.Years ?? 0)
      if (years !== 1 && years !== 2 && years !== 3) return null
      return { years, eligibleCommission: Number(item.eligibleCommission ?? item.EligibleCommission ?? 0) }
    })
    .filter((item): item is PlanLimit => item != null)
}

function yearError(values: YearAmounts, plans: PlanLimit[]) {
  if (plans.length === 0) return 'The discount limit is not available yet.'
  let any = false
  for (const years of YEAR_KEYS) {
    const amount = amountOf(values, years)
    if (!Number.isFinite(amount) || amount < 0) return `Enter a whole discount amount for ${yearLabel(years)}.`
    if (amount === 0) continue
    any = true
    const max = Math.floor(plans.find((item) => item.years === years)?.eligibleCommission ?? 0)
    if (max <= 0) return `No commission is set for the ${yearLabel(years)} plan.`
    if (amount > max) return `The ${yearLabel(years)} discount cannot be more than ₹${max}.`
  }
  return any ? null : 'Enter a discount greater than zero.'
}

export function FspSharePanel({ email }: Props) {
  const [plans, setPlans] = useState<PlanLimit[]>([])
  const [verified, setVerified] = useState(false)
  const [linkYears, setLinkYears] = useState<YearAmounts>(EMPTY_YEARS)
  const [offerLink, setOfferLink] = useState<string | null>(null)
  const [offerMsg, setOfferMsg] = useState<string | null>(null)
  const [sendEmail, setSendEmail] = useState('')
  const [sendYears, setSendYears] = useState<YearAmounts>(EMPTY_YEARS)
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
        const terms = await apiGet<Record<string, unknown>>('/api/v1/portal/referral-discount', { email })
        if (!cancelled) setPlans(readPlans(terms.plans ?? terms.Plans))
      } catch {
        if (!cancelled) setPlans([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [email])

  if (!verified) return null

  return (
    <div className="fsp-share">
      <div className="referral-id">Share a discounted registration link</div>
      <p className="fsp-share-note">
        Each DB Profile plan has its own commission limit. The customer gets the amount set for the plan they pay for.
      </p>

      <div className="fsp-share-row">
        {YEAR_KEYS.map((years) => {
          const max = Math.floor(plans.find((item) => item.years === years)?.eligibleCommission ?? 0)
          return (
            <div className="fsp-share-field" key={`link-${years}`}>
              <label htmlFor={`fsp-link-discount-${years}`}>{yearLabel(years)} discount</label>
              <input
                id={`fsp-link-discount-${years}`}
                type="number"
                min={0}
                max={max || undefined}
                step={1}
                inputMode="numeric"
                className="form-control"
                placeholder={max > 0 ? `Up to ₹${max}` : 'Amount'}
                value={linkYears[years]}
                onChange={(e) => setLinkYears((current) => ({ ...current, [years]: digitsOnly(e.target.value) }))}
              />
            </div>
          )
        })}
        <button
          type="button"
          className="copy-btn"
          disabled={busy}
          onClick={() => {
            void (async () => {
              const error = yearError(linkYears, plans)
              if (error) {
                setOfferMsg(error)
                return
              }
              setBusy(true)
              setOfferMsg(null)
              try {
                const created = await apiSend<{ registrationPath?: string; RegistrationPath?: string }>(
                  'post',
                  '/api/v1/portal/referral-discount',
                  {
                    email,
                    discountAmount: 0,
                    discountYear1: amountOf(linkYears, 1),
                    discountYear2: amountOf(linkYears, 2),
                    discountYear3: amountOf(linkYears, 3),
                  },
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
        {YEAR_KEYS.map((years) => {
          const max = Math.floor(plans.find((item) => item.years === years)?.eligibleCommission ?? 0)
          return (
            <div className="fsp-share-field" key={`send-${years}`}>
              <label htmlFor={`fsp-send-discount-${years}`}>{yearLabel(years)} discount</label>
              <input
                id={`fsp-send-discount-${years}`}
                type="number"
                min={0}
                max={max || undefined}
                step={1}
                inputMode="numeric"
                className="form-control"
                placeholder={max > 0 ? `Up to ₹${max}` : 'Amount'}
                value={sendYears[years]}
                onChange={(e) => setSendYears((current) => ({ ...current, [years]: digitsOnly(e.target.value) }))}
              />
            </div>
          )
        })}
        <button
          type="button"
          className="copy-btn"
          disabled={busy}
          onClick={() => {
            void (async () => {
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sendEmail.trim())) {
                setSendMsg('Enter a valid email address.')
                return
              }
              const error = yearError(sendYears, plans)
              if (error) {
                setSendMsg(error)
                return
              }
              setBusy(true)
              setSendMsg(null)
              try {
                const res = await apiSend('post', '/api/v1/portal/referral-discount', {
                  email,
                  discountAmount: 0,
                  discountYear1: amountOf(sendYears, 1),
                  discountYear2: amountOf(sendYears, 2),
                  discountYear3: amountOf(sendYears, 3),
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
