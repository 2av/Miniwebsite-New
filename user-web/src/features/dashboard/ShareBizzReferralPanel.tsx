import { useEffect, useMemo, useState } from 'react'
import { apiGet, apiSend } from '@/shared/api/client'
import { siteUrl } from '@/lib/utils'
import { referralProductById, referralProductsFor, type ReferralProductId } from '@/features/portal/referralProducts'

type Props = {
  email: string
  referralCode: string
  rolePrefix?: string | null
  locked?: boolean
  lockReason?: string
}

type YearKey = 1 | 2 | 3
type YearAmounts = Record<YearKey, string>
type PlanLimit = { years: YearKey; planName: string; eligibleCommission: number }

const YEAR_KEYS: YearKey[] = [1, 2, 3]
const EMPTY_YEARS: YearAmounts = { 1: '', 2: '', 3: '' }

function money(amount: number) {
  return `₹${Math.floor(amount).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function parseDiscount(value: string) {
  if (!value.trim()) return 0
  if (!/^\d+$/.test(value.trim())) return NaN
  return Number(value)
}

function wholeLimit(limit: number | null) {
  return limit == null ? null : Math.floor(limit)
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, '')
}

function yearLabel(years: YearKey) {
  return years === 1 ? '1 Year' : `${years} Years`
}

function yearAmount(values: YearAmounts, years: YearKey) {
  return parseDiscount(values[years] || '0')
}

function anyYearAmount(values: YearAmounts) {
  return YEAR_KEYS.some((years) => yearAmount(values, years) > 0)
}

function yearSummary(values: YearAmounts) {
  return YEAR_KEYS.map((years) => `${yearLabel(years)} ${money(yearAmount(values, years) || 0)}`).join(', ')
}

function readPlans(raw: unknown): PlanLimit[] {
  const rows = Array.isArray(raw) ? raw : []
  return rows
    .map((row) => {
      const item = (row ?? {}) as Record<string, unknown>
      const years = Number(item.years ?? item.Years ?? 0)
      if (years !== 1 && years !== 2 && years !== 3) return null
      return {
        years,
        planName: String(item.planName ?? item.PlanName ?? yearLabel(years)),
        eligibleCommission: Number(item.eligibleCommission ?? item.EligibleCommission ?? 0),
      } satisfies PlanLimit
    })
    .filter((item): item is PlanLimit => item != null)
}

export function ShareBizzReferralPanel({
  email,
  referralCode,
  rolePrefix,
  locked = false,
  lockReason = 'Unlocks after document verification is approved.',
}: Props) {
  const products = useMemo(() => referralProductsFor(rolePrefix), [rolePrefix])
  const canOfferDiscount = (rolePrefix || '').trim().toUpperCase() === 'FRP'
  const [linkType, setLinkType] = useState<ReferralProductId>(products[0].id)
  const [inviteType, setInviteType] = useState<ReferralProductId>(products[0].id)
  const selectedLink = referralProductById(rolePrefix, linkType)
  const link = siteUrl(`${selectedLink.path}?ref=${encodeURIComponent(referralCode)}`)
  const [copied, setCopied] = useState(false)
  const [copiedLink, setCopiedLink] = useState<string | null>(null)
  const [prospectEmail, setProspectEmail] = useState('')
  const [linkDiscount, setLinkDiscount] = useState('')
  const [inviteDiscount, setInviteDiscount] = useState('')
  const [linkYears, setLinkYears] = useState<YearAmounts>(EMPTY_YEARS)
  const [inviteYears, setInviteYears] = useState<YearAmounts>(EMPTY_YEARS)
  const [linkLimit, setLinkLimit] = useState<number | null>(null)
  const [inviteLimit, setInviteLimit] = useState<number | null>(null)
  const [linkPlans, setLinkPlans] = useState<PlanLimit[]>([])
  const [invitePlans, setInvitePlans] = useState<PlanLimit[]>([])
  const [sending, setSending] = useState(false)
  const [copying, setCopying] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const linkIsDbProfile = linkType === 'db-profile'
  const inviteIsDbProfile = inviteType === 'db-profile'

  useEffect(() => {
    if (!canOfferDiscount || locked) {
      setLinkLimit(null)
      setLinkPlans([])
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const terms = await apiGet<Record<string, unknown>>('/api/v1/portal/referral-discount', {
          email,
          registrationType: linkType,
        })
        if (cancelled) return
        setLinkLimit(Number(terms.eligibleCommission ?? terms.EligibleCommission ?? 0))
        setLinkPlans(readPlans(terms.plans ?? terms.Plans))
      } catch {
        if (!cancelled) {
          setLinkLimit(null)
          setLinkPlans([])
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [canOfferDiscount, email, linkType, locked])

  useEffect(() => {
    if (!canOfferDiscount || locked) {
      setInviteLimit(null)
      setInvitePlans([])
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const terms = await apiGet<Record<string, unknown>>('/api/v1/portal/referral-discount', {
          email,
          registrationType: inviteType,
        })
        if (cancelled) return
        setInviteLimit(Number(terms.eligibleCommission ?? terms.EligibleCommission ?? 0))
        setInvitePlans(readPlans(terms.plans ?? terms.Plans))
      } catch {
        if (!cancelled) {
          setInviteLimit(null)
          setInvitePlans([])
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [canOfferDiscount, email, inviteType, locked])

  function discountError(raw: string, limit: number | null) {
    if (!raw.trim()) return null
    const amount = parseDiscount(raw)
    if (!Number.isFinite(amount) || amount < 0) return 'Enter a whole discount amount.'
    if (amount === 0) return null
    const max = wholeLimit(limit)
    if (max == null) return 'The discount limit is not available yet.'
    if (max <= 0) return 'No commission is set for this registration type, so a discount cannot be offered.'
    if (amount > max) return `The discount cannot be more than your eligible commission of ${money(max)}.`
    return null
  }

  function yearDiscountError(values: YearAmounts, plans: PlanLimit[]) {
    if (plans.length === 0) return 'The discount limit is not available yet.'
    for (const years of YEAR_KEYS) {
      const amount = yearAmount(values, years)
      if (!Number.isFinite(amount) || amount < 0) return `Enter a whole discount amount for ${yearLabel(years)}.`
      if (amount === 0) continue
      const plan = plans.find((item) => item.years === years)
      const max = wholeLimit(plan?.eligibleCommission ?? 0)
      if (max == null || max <= 0) return `No commission is set for the ${yearLabel(years)} plan.`
      if (amount > max) return `The ${yearLabel(years)} discount cannot be more than ${money(max)}.`
    }
    return null
  }

  async function copyLink() {
    const error = !canOfferDiscount
      ? null
      : linkIsDbProfile
        ? anyYearAmount(linkYears)
          ? yearDiscountError(linkYears, linkPlans)
          : null
        : discountError(linkDiscount, linkLimit)
    if (error) {
      setNotice({ ok: false, text: error })
      return
    }
    const amount = canOfferDiscount && !linkIsDbProfile ? parseDiscount(linkDiscount || '0') : 0
    const useYears = canOfferDiscount && linkIsDbProfile && anyYearAmount(linkYears)
    setCopying(true)
    setNotice(null)
    try {
      let shareLink = link
      if (amount > 0 || useYears) {
        const created = await apiSend<{ registrationPath?: string; RegistrationPath?: string }>(
          'post',
          '/api/v1/portal/referral-discount',
          {
            email,
            discountAmount: amount > 0 ? amount : 0,
            discountYear1: useYears ? yearAmount(linkYears, 1) : 0,
            discountYear2: useYears ? yearAmount(linkYears, 2) : 0,
            discountYear3: useYears ? yearAmount(linkYears, 3) : 0,
            registrationType: linkType,
            notifyRecipient: false,
          },
        )
        const path = created.data?.registrationPath ?? created.data?.RegistrationPath ?? ''
        if (!path) {
          setNotice({ ok: false, text: 'The discount link was not returned.' })
          return
        }
        shareLink = siteUrl(path)
      }
      await navigator.clipboard.writeText(shareLink)
      setCopiedLink(shareLink)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
      setNotice({
        ok: true,
        text: useYears
          ? `Link copied. The referred user will get ${yearSummary(linkYears)} when they register and pay for that plan.`
          : amount > 0
            ? `Link copied. The referred user will get a discount of ${money(amount)} when they register and pay.`
            : 'Link copied.',
      })
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Could not copy the link.' })
    } finally {
      setCopying(false)
    }
  }

  async function sendInvitation(event: React.FormEvent) {
    event.preventDefault()
    const prospect = prospectEmail.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(prospect)) {
      setNotice({ ok: false, text: 'Enter a valid email address.' })
      return
    }
    const error = !canOfferDiscount
      ? null
      : inviteIsDbProfile
        ? anyYearAmount(inviteYears)
          ? yearDiscountError(inviteYears, invitePlans)
          : null
        : discountError(inviteDiscount, inviteLimit)
    if (error) {
      setNotice({ ok: false, text: error })
      return
    }
    const amount = canOfferDiscount && !inviteIsDbProfile ? parseDiscount(inviteDiscount || '0') : 0
    const useYears = canOfferDiscount && inviteIsDbProfile && anyYearAmount(inviteYears)
    setSending(true)
    setNotice(null)
    try {
      const res = await apiSend('post', '/api/v1/portal/referral-invite', {
        email,
        prospectEmail: prospect,
        registrationType: inviteType,
        discountAmount: amount > 0 ? amount : 0,
        discountYear1: useYears ? yearAmount(inviteYears, 1) : 0,
        discountYear2: useYears ? yearAmount(inviteYears, 2) : 0,
        discountYear3: useYears ? yearAmount(inviteYears, 3) : 0,
      })
      setProspectEmail('')
      setNotice({
        ok: true,
        text: useYears
          ? `${res.message || 'Invitation sent.'} The referred user will get ${yearSummary(inviteYears)} when they register and pay for that plan.`
          : amount > 0
            ? `${res.message || 'Invitation sent.'} The referred user will get a discount of ${money(amount)} when they register and pay.`
            : res.message || 'Invitation sent.',
      })
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'The invitation could not be emailed.' })
    } finally {
      setSending(false)
    }
  }

  return (
    <section className={`sb-refer${locked ? ' is-locked' : ''}`} aria-disabled={locked || undefined}>
      <div className="sb-refer-head">
        <span className="sb-refer-mark" aria-hidden="true">
          <i className="fa fa-share-alt" />
        </span>
        <div>
          <h2>ShareBizz Referral</h2>
          <p>Refer ShareBizz and Earn referral rewards.</p>
        </div>
      </div>

      <div className="sb-refer-grid">
        <div className="sb-refer-card">
          <h3>
            <i className="fa fa-link" aria-hidden="true" />
            Share Referral Link
          </h3>
          <label className="sb-refer-line">
            <span>Registration Type</span>
            <select
              value={products.some((item) => item.id === linkType) ? linkType : products[0].id}
              aria-label="Registration type for the referral link"
              onChange={(event) => {
                setLinkType(event.target.value as ReferralProductId)
                setCopiedLink(null)
              }}
              disabled={locked}
            >
              {products.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {canOfferDiscount && linkIsDbProfile
            ? YEAR_KEYS.map((years) => {
                const plan = linkPlans.find((item) => item.years === years)
                const limit = plan ? wholeLimit(plan.eligibleCommission) : null
                return (
                  <label className="sb-refer-line" key={`link-${years}`}>
                    <span>{yearLabel(years)}</span>
                    <input
                      type="number"
                      min={0}
                      max={limit ?? undefined}
                      step={1}
                      inputMode="numeric"
                      placeholder={limit == null ? 'Amount' : `Up to ${money(limit)}`}
                      aria-label={`Discount amount for the ${yearLabel(years)} referral link`}
                      value={linkYears[years]}
                      onChange={(event) => {
                        setLinkYears((current) => ({ ...current, [years]: digitsOnly(event.target.value) }))
                        setCopiedLink(null)
                      }}
                      disabled={locked}
                    />
                  </label>
                )
              })
            : null}
          {canOfferDiscount && !linkIsDbProfile ? (
            <label className="sb-refer-line">
              <span>Discount amount</span>
              <input
                type="number"
                min={0}
                max={wholeLimit(linkLimit) ?? undefined}
                step={1}
                inputMode="numeric"
                placeholder={linkLimit == null ? 'Amount' : `Up to ${money(linkLimit)}`}
                aria-label="Discount amount for the referral link"
                value={linkDiscount}
                onChange={(event) => {
                  setLinkDiscount(digitsOnly(event.target.value))
                  setCopiedLink(null)
                }}
                disabled={locked}
              />
            </label>
          ) : null}
          {canOfferDiscount && linkIsDbProfile ? (
            <p className="sb-refer-limit">
              Each plan has its own commission limit. The referred user gets the amount set for the plan they pay for.
            </p>
          ) : null}
          {canOfferDiscount && !linkIsDbProfile ? (
            <p className="sb-refer-limit">
              Discount limit: {linkLimit == null ? '…' : money(linkLimit)}. This comes from your Franchise Partner commission.
            </p>
          ) : null}
          <div className="sb-refer-line">
            <input readOnly value={locked ? '' : copiedLink || link} placeholder={locked ? 'Locked' : undefined} aria-label="Referral link" disabled={locked} />
            <button type="button" className="sb-refer-go" onClick={() => void copyLink()} disabled={locked || copying}>
              <i className="fa fa-clone" aria-hidden="true" />
              {copying ? 'Copying...' : copied ? 'Copied' : 'Copy Link'}
            </button>
          </div>
        </div>

        <form className="sb-refer-card" onSubmit={(event) => void sendInvitation(event)}>
          <h3>
            <i className="fa fa-envelope" aria-hidden="true" />
            Send Email Invitation
          </h3>
          <label className="sb-refer-line">
            <span>Registration Type</span>
            <select
              value={products.some((item) => item.id === inviteType) ? inviteType : products[0].id}
              aria-label="Registration type for the invitation"
              onChange={(event) => setInviteType(event.target.value as ReferralProductId)}
              disabled={locked}
            >
              {products.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {canOfferDiscount && inviteIsDbProfile
            ? YEAR_KEYS.map((years) => {
                const plan = invitePlans.find((item) => item.years === years)
                const limit = plan ? wholeLimit(plan.eligibleCommission) : null
                return (
                  <label className="sb-refer-line" key={`invite-${years}`}>
                    <span>{yearLabel(years)}</span>
                    <input
                      type="number"
                      min={0}
                      max={limit ?? undefined}
                      step={1}
                      inputMode="numeric"
                      placeholder={limit == null ? 'Amount' : `Up to ${money(limit)}`}
                      aria-label={`Discount amount for the ${yearLabel(years)} invitation`}
                      value={inviteYears[years]}
                      onChange={(event) =>
                        setInviteYears((current) => ({ ...current, [years]: digitsOnly(event.target.value) }))
                      }
                      disabled={locked}
                    />
                  </label>
                )
              })
            : null}
          {canOfferDiscount && !inviteIsDbProfile ? (
            <label className="sb-refer-line">
              <span>Discount amount</span>
              <input
                type="number"
                min={0}
                max={wholeLimit(inviteLimit) ?? undefined}
                step={1}
                inputMode="numeric"
                placeholder={inviteLimit == null ? 'Amount' : `Up to ${money(inviteLimit)}`}
                aria-label="Discount amount for the invitation"
                value={inviteDiscount}
                onChange={(event) => setInviteDiscount(digitsOnly(event.target.value))}
                disabled={locked}
              />
            </label>
          ) : null}
          {canOfferDiscount && inviteIsDbProfile ? (
            <p className="sb-refer-limit">
              Each plan has its own commission limit. The referred user gets the amount set for the plan they pay for.
            </p>
          ) : null}
          {canOfferDiscount && !inviteIsDbProfile ? (
            <p className="sb-refer-limit">
              Discount limit: {inviteLimit == null ? '…' : money(inviteLimit)}. This comes from your Franchise Partner commission.
            </p>
          ) : null}
          <div className="sb-refer-line">
            <span id="sb-refer-prospect-label">Prospect Email</span>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="Prospect email address"
              aria-labelledby="sb-refer-prospect-label"
              value={prospectEmail}
              onChange={(event) => setProspectEmail(event.target.value)}
              disabled={locked}
            />
            <button type="submit" className="sb-refer-go" disabled={locked || sending}>
              <i className="fa fa-paper-plane" aria-hidden="true" />
              {sending ? 'Sending...' : 'Send Invitation'}
            </button>
          </div>
        </form>
      </div>

      {notice ? (
        <p className={`sb-refer-status${notice.ok ? ' is-ok' : ' is-err'}`} role="status">
          {notice.text}
        </p>
      ) : null}

      <p className="sb-refer-note">
        <i className={`fa ${locked ? 'fa-lock' : 'fa-info-circle'}`} aria-hidden="true" />
        {locked
          ? lockReason
          : 'The invitation will be sent from ShareBizz Business Team (business@sharebizz.com).'}
      </p>
    </section>
  )
}
