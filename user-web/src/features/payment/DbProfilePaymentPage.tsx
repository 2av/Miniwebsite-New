import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { apiGet, apiSend, ApiError } from '@/shared/api/client'
import { getAuthSession, LOGIN_PATH } from '@/shared/auth/session'
import { clearPendingProfile, readPendingProfile, setCardInProcess, stepPath } from '@/features/website/cardContext'
import {
  BillingFields,
  BillingHeader,
  BillingShell,
  ProceedButton,
  PromoRow,
  QuoteBox,
  TrustRow,
  quoteFromOffered,
  wholeInr,
} from '@/features/payment/BillingCheckout'
import { CheckoutAgreement } from '@/features/payment/CheckoutAgreement'

type Billing = {
  name: string
  email: string
  phone: string
  address: string
  state: string
  city: string
  pincode: string
  gstNumber: string
}

type Plan = {
  id: number
  planName: string
  validityMonths?: number | null
  validityLabel: string
  originalPrice: number
  offeredPrice: number
  originalPriceGst: number
  offeredPriceGst: number
  saveAmount: number
  perMonthApprox?: number | null
  badge?: string | null
  lockLabel?: string | null
  partnerDiscount: number
}

type PageData = {
  cardId: number
  companyName?: string | null
  alreadyPaid: boolean
  complimentaryFirst: boolean
  sellerState: string
  billing: Billing
  plans: Plan[]
}

type RazorpayCtor = new (options: Record<string, unknown>) => { open: () => void }

const QR_STAND = 50

function pick<T>(obj: Record<string, unknown>, camel: string, pascal: string): T {
  return (obj[camel] ?? obj[pascal]) as T
}

function num(value: unknown) {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

function normalizePlan(raw: unknown): Plan {
  const r = (raw ?? {}) as Record<string, unknown>
  return {
    id: num(pick(r, 'id', 'Id')),
    planName: String(pick(r, 'planName', 'PlanName') ?? ''),
    validityMonths: pick(r, 'validityMonths', 'ValidityMonths') as number | null,
    validityLabel: String(pick(r, 'validityLabel', 'ValidityLabel') ?? ''),
    originalPrice: num(pick(r, 'originalPrice', 'OriginalPrice')),
    offeredPrice: num(pick(r, 'offeredPrice', 'OfferedPrice')),
    originalPriceGst: num(pick(r, 'originalPriceGst', 'OriginalPriceGst')),
    offeredPriceGst: num(pick(r, 'offeredPriceGst', 'OfferedPriceGst')),
    saveAmount: num(pick(r, 'saveAmount', 'SaveAmount')),
    perMonthApprox: pick(r, 'perMonthApprox', 'PerMonthApprox') as number | null,
    badge: (pick(r, 'badge', 'Badge') as string | null) || null,
    lockLabel: (pick(r, 'lockLabel', 'LockLabel') as string | null) || null,
    partnerDiscount: num(pick(r, 'partnerDiscount', 'PartnerDiscount')),
  }
}

function normalizePage(raw: unknown): PageData {
  const o = (raw ?? {}) as Record<string, unknown>
  const billing = (pick(o, 'billing', 'Billing') ?? {}) as Record<string, unknown>
  const plans = ((pick(o, 'plans', 'Plans') as unknown[]) || []).map(normalizePlan)
  return {
    cardId: num(pick(o, 'cardId', 'CardId')),
    companyName: pick(o, 'companyName', 'CompanyName') as string | null,
    alreadyPaid: Boolean(pick(o, 'alreadyPaid', 'AlreadyPaid')),
    complimentaryFirst: Boolean(pick(o, 'complimentaryFirst', 'ComplimentaryFirst')),
    sellerState: String(pick(o, 'sellerState', 'SellerState') ?? 'Haryana'),
    billing: {
      name: String(pick(billing, 'name', 'Name') ?? ''),
      email: String(pick(billing, 'email', 'Email') ?? ''),
      phone: String(pick(billing, 'phone', 'Phone') ?? ''),
      address: String(pick(billing, 'address', 'Address') ?? ''),
      state: String(pick(billing, 'state', 'State') ?? ''),
      city: String(pick(billing, 'city', 'City') ?? ''),
      pincode: String(pick(billing, 'pincode', 'Pincode') ?? ''),
      gstNumber: String(pick(billing, 'gstNumber', 'GstNumber') ?? ''),
    },
    plans,
  }
}

function loadRazorpay() {
  const existing = (window as Window & { Razorpay?: RazorpayCtor }).Razorpay
  if (existing) return Promise.resolve(existing)
  return new Promise<RazorpayCtor>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.onload = () => {
      const ctor = (window as Window & { Razorpay?: RazorpayCtor }).Razorpay
      if (ctor) resolve(ctor)
      else reject(new Error('Unable to open the payment window.'))
    }
    script.onerror = () => reject(new Error('Unable to open the payment window.'))
    document.body.appendChild(script)
  })
}

export function DbProfilePaymentPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const isNew = params.get('new') === '1'
  const pending = isNew ? readPendingProfile() : null
  const hasPending = Boolean(pending)
  const cardId = isNew ? 0 : Number(params.get('id') || 0)
  const session = getAuthSession()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState<PageData | null>(null)
  const [gstNumber, setGstNumber] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [state, setState] = useState('')
  const [city, setCity] = useState('')
  const [pincode, setPincode] = useState('')
  const [planId, setPlanId] = useState<number | null>(null)
  const [promoInput, setPromoInput] = useState('')
  const [appliedPromo, setAppliedPromo] = useState('')
  const [promoDiscount, setPromoDiscount] = useState(0)
  const [promoNote, setPromoNote] = useState<string | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [qrStand, setQrStand] = useState(false)
  const [busy, setBusy] = useState(false)
  const [paid, setPaid] = useState(false)

  useEffect(() => {
    if (!session?.email || (!cardId && !isNew)) {
      setLoading(false)
      return
    }
    if (isNew && !pending) {
      setLoading(false)
      return
    }
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const data = normalizePage(
          await apiGet<unknown>('/api/v1/payments/db-profile', { email: session.email, cardId }),
        )
        if (cancelled) return
        setPage(data)
        setGstNumber(data.billing.gstNumber)
        setName(data.billing.name)
        setEmail(data.billing.email)
        setPhone(data.billing.phone)
        setAddress(data.billing.address)
        setState(data.billing.state)
        setCity(data.billing.city)
        setPincode(data.billing.pincode)
        setPlanId(data.plans[0]?.id ?? null)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Unable to load payment details.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [session?.email, cardId, isNew, hasPending])

  const plan = page?.plans.find((p) => p.id === planId) ?? null
  const sellerState = page?.sellerState || 'Haryana'
  const quote = useMemo(
    () =>
      plan
        ? quoteFromOffered(
            plan.offeredPrice,
            promoDiscount + plan.partnerDiscount,
            state,
            sellerState,
            qrStand ? QR_STAND : 0,
          )
        : null,
    [plan, promoDiscount, state, sellerState, qrStand],
  )

  async function applyPromo() {
    if (!session?.email || !plan) return
    const code = promoInput.trim()
    if (!code) {
      setPromoNote('Enter a promo code.')
      return
    }
    setBusy(true)
    setPromoNote(null)
    try {
      const res = await apiSend<Record<string, unknown>>('post', '/api/v1/payments/db-profile/promo', {
        email: session.email,
        cardId,
        planId: plan.id,
        promoCode: code,
        state,
      })
      const payload = (res.data ?? {}) as Record<string, unknown>
      const serverQuote = (pick(payload, 'quote', 'Quote') ?? {}) as Record<string, unknown>
      setAppliedPromo(code)
      setPromoDiscount(num(pick(serverQuote, 'promoDiscount', 'PromoDiscount')))
      setPromoNote(res.message || 'Promo code applied.')
    } catch (e) {
      setAppliedPromo('')
      setPromoDiscount(0)
      setPromoNote(e instanceof ApiError ? e.message : 'Unable to apply this promo code.')
    } finally {
      setBusy(false)
    }
  }

  async function proceed() {
    if (!session?.email || !plan || !quote) return
    setBusy(true)
    setError(null)
    try {
      const res = await apiSend<Record<string, unknown>>('post', '/api/v1/payments/db-profile/checkout', {
        email: session.email,
        cardId,
        planId: plan.id,
        promoCode: appliedPromo || undefined,
        gstNumber: gstNumber.trim() || undefined,
        name: name.trim(),
        billingEmail: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        state: state.trim(),
        city: city.trim(),
        pincode: pincode.trim(),
        agreed,
        compName: pending?.compName,
        displayName: pending?.displayName,
        includeQrStand: qrStand,
      })
      const data = (res.data ?? {}) as Record<string, unknown>
      if (Boolean(pick(data, 'paymentCompleted', 'PaymentCompleted'))) {
        finishPaid(num(pick(data, 'cardId', 'CardId')) || cardId)
        return
      }
      const Razorpay = await loadRazorpay()
      const amount = num(pick(data, 'amount', 'Amount'))
      const invoiceId = num(pick(data, 'invoiceId', 'InvoiceId'))
      const orderId = String(pick(data, 'orderId', 'OrderId') ?? '')
      const checkout = new Razorpay({
        key: String(pick(data, 'keyId', 'KeyId') ?? ''),
        amount: Math.round(amount * 100),
        currency: String(pick(data, 'currency', 'Currency') ?? 'INR'),
        name: 'ShareBizz',
        description: String(pick(data, 'planName', 'PlanName') ?? 'DB Profile'),
        order_id: orderId,
        prefill: { name: name.trim(), email: email.trim(), contact: phone.trim() },
        theme: { color: '#0B1F6E' },
        handler: async (response: { razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string }) => {
          try {
            const verified = await apiSend<Record<string, unknown>>('post', '/api/v1/payments/db-profile/verify', {
              email: session.email,
              cardId,
              invoiceId,
              razorpayOrderId: response.razorpay_order_id || orderId,
              razorpayPaymentId: response.razorpay_payment_id || '',
              razorpaySignature: response.razorpay_signature || '',
            })
            const verifiedData = (verified.data ?? {}) as Record<string, unknown>
            finishPaid(num(pick(verifiedData, 'cardId', 'CardId')) || cardId)
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Payment could not be verified.')
          }
        },
      })
      checkout.open()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start payment.')
    } finally {
      setBusy(false)
    }
  }

  if (!session?.email) {
    return (
      <BillingShell>
        <p className="px-6 py-10 text-center text-[#4B5563]">
          Please log in to pay for your DB Profile.{' '}
          <Link className="font-semibold text-[#0B1F6E]" to={LOGIN_PATH}>
            Log in
          </Link>
        </p>
      </BillingShell>
    )
  }

  function finishPaid(id: number) {
    if (isNew) {
      if (id <= 0) {
        setError('Payment was received, but the DB Profile could not be saved.')
        return
      }
      clearPendingProfile()
      setCardInProcess(id)
      navigate(stepPath('/website/select-theme', id))
      return
    }
    setPaid(true)
  }

  if (isNew && !pending) {
    return (
      <BillingShell>
        <p className="px-6 py-10 text-center text-[#4B5563]">
          Enter the business name and business URL before payment.{' '}
          <Link className="font-semibold text-[#0B1F6E]" to="/website/business-name?new=1">
            Back to Business Name
          </Link>
        </p>
      </BillingShell>
    )
  }

  if (!cardId && !isNew) {
    return (
      <BillingShell>
        <p className="px-6 py-10 text-center text-[#4B5563]">
          Open Pay Now from your DB Profile to continue.{' '}
          <Link className="font-semibold text-[#0B1F6E]" to="/dashboard">
            Back to dashboard
          </Link>
        </p>
      </BillingShell>
    )
  }

  return (
    <BillingShell>
      <BillingHeader />

      {loading ? <p className="px-6 py-10 text-center text-[#6B7280]">Loading plans…</p> : null}

      {!loading && error && !page ? (
        <p className="px-6 py-10 text-center text-[#B91C1C]">{error}</p>
      ) : null}

      {!loading && page?.complimentaryFirst && !page.alreadyPaid ? (
        <div className="px-6 py-10 text-center">
          <p className="text-[#166534]">
            Your first DB Profile is complimentary for one year. No payment is required.
          </p>
          {error ? <p className="mt-3 text-sm text-[#B91C1C]">{error}</p> : null}
          <button
            type="button"
            className="mt-4 rounded-lg bg-[#0B1F6E] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            disabled={busy}
            onClick={() => {
              if (!session.email) return
              setBusy(true)
              setError(null)
              void apiSend<{ cardId?: number; CardId?: number }>('post', '/api/v1/payments/db-profile/complimentary', {
                email: session.email,
                cardId,
                compName: pending?.compName,
                displayName: pending?.displayName,
              })
                .then((res) => {
                  const payload = (res.data ?? {}) as { cardId?: number; CardId?: number }
                  finishPaid(num(payload.cardId ?? payload.CardId) || cardId)
                })
                .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to create the complimentary DB Profile.'))
                .finally(() => setBusy(false))
            }}
          >
            {busy ? 'Creating…' : 'Continue without payment'}
          </button>
        </div>
      ) : null}

      {!loading && page?.alreadyPaid ? (
        <div className="px-6 py-10 text-center">
          <p className="text-[#166534]">This DB Profile is already paid.</p>
          <Link className="mt-4 inline-block font-semibold text-[#0B1F6E]" to="/dashboard">
            Back to dashboard
          </Link>
        </div>
      ) : null}

      {!loading && page && !page.alreadyPaid && paid ? (
        <div className="px-6 py-10 text-center">
          <p className="text-lg font-semibold text-[#166534]">Payment received</p>
          <p className="mt-2 text-sm text-[#4B5563]">Your DB Profile payment is confirmed.</p>
          <Link className="mt-5 inline-flex h-11 items-center rounded-lg bg-[#0B1F6E] px-5 font-semibold text-white" to="/dashboard">
            Go to dashboard
          </Link>
        </div>
      ) : null}

      {!loading && page && !page.alreadyPaid && !page.complimentaryFirst && !paid ? (
        <div className="space-y-4 px-4 py-5 sm:px-5">
          <BillingFields
            values={{ gstNumber, name, email, phone, address, state, city, pincode }}
            onChange={(patch) => {
              if (patch.gstNumber != null) setGstNumber(patch.gstNumber)
              if (patch.name != null) setName(patch.name)
              if (patch.email != null) setEmail(patch.email)
              if (patch.phone != null) setPhone(patch.phone)
              if (patch.address != null) setAddress(patch.address)
              if (patch.state != null) setState(patch.state)
              if (patch.city != null) setCity(patch.city)
              if (patch.pincode != null) setPincode(patch.pincode)
            }}
          />

          <div className="pt-2 text-center">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[#9CA3AF]">CHOOSE YOUR PLAN</p>
          </div>

          <div className="flex items-start gap-2 rounded-lg bg-[#FFF7ED] px-3 py-2 text-sm text-[#C2410C]">
            <span aria-hidden>🎁</span>
            <p>
              <span className="font-semibold">Special Launch Pricing.</span> Prices may be revised in future.
            </p>
          </div>

          {page.plans.length === 0 ? (
            <p className="text-center text-sm text-[#6B7280]">No DB Profile plans are available right now.</p>
          ) : (
            <div className="space-y-3">
              {page.plans.map((item) => {
                const selected = item.id === planId
                const months = item.validityMonths && item.validityMonths > 0 ? item.validityMonths : 0
                const perMonth = months > 0 ? Math.round(item.offeredPrice / months) : null
                const save = Math.max(0, item.originalPrice - item.offeredPrice)
                return (
                  <label
                    key={item.id}
                    className={`block cursor-pointer rounded-xl border px-3 py-3 ${selected ? 'border-[#0B1F6E] bg-[#F8FAFF] shadow-sm' : 'border-[#E5E7EB] bg-white'}`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        className="mt-1 h-4 w-4 accent-[#0B1F6E]"
                        name="db-profile-plan"
                        checked={selected}
                        onChange={() => {
                          setPlanId(item.id)
                          setAppliedPromo('')
                          setPromoDiscount(0)
                          setPromoNote(null)
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-[#111827]">{item.validityLabel}</p>
                            {perMonth != null ? (
                              <p className="text-xs text-[#6B7280]">Rs {perMonth}/month approx.</p>
                            ) : null}
                            {item.lockLabel ? (
                              <span className="mt-1 inline-flex items-center gap-1 rounded bg-[#1D4ED8] px-2 py-0.5 text-[10px] font-bold tracking-wide text-white">
                                <span aria-hidden>🔖</span>
                                {item.lockLabel}
                              </span>
                            ) : null}
                          </div>
                          <div className="text-right">
                            {item.badge === 'BEST VALUE' ? (
                              <span className="mb-1 inline-flex items-center gap-1 rounded bg-[#F97316] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">
                                ★ BEST VALUE
                              </span>
                            ) : null}
                            {save > 0 ? (
                              <p className="text-sm text-[#9CA3AF] line-through">{wholeInr(item.originalPrice)}</p>
                            ) : null}
                            <div className="flex items-center justify-end gap-2">
                              {save > 0 ? (
                                <span className="rounded-full bg-[#16A34A] px-2 py-0.5 text-[10px] font-bold text-white">
                                  Save Rs {Math.round(save)}
                                </span>
                              ) : null}
                              <p className="text-xl font-bold text-[#EA580C]">{wholeInr(item.offeredPrice)}</p>
                            </div>
                            {item.badge === 'MAXIMUM SAVINGS' ? (
                              <p className="text-[10px] font-bold tracking-wide text-[#16A34A]">MAXIMUM SAVINGS</p>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </div>
                  </label>
                )
              })}
            </div>
          )}

          <label className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 ${qrStand ? 'border-[#16A34A] bg-[#F0FDF4]' : 'border-[#86EFAC] bg-white'}`}>
            <QrStandArt />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-[#16A34A]">Optional Add-on</p>
              <p className="font-semibold text-[#111827]">Get 2 Personalised QR Stands for Your Business</p>
              <p className="text-xs text-[#6B7280]">Display your business QR code at your shop, counter or office.</p>
              <p className="mt-1 text-sm font-semibold text-[#111827]">₹ 50 + applicable taxes</p>
            </div>
            <span className="flex shrink-0 flex-col items-center gap-1 text-center text-[11px] font-semibold text-[#374151]">
              <input type="checkbox" className="h-4 w-4 accent-[#16A34A]" checked={qrStand} onChange={(e) => setQrStand(e.target.checked)} />
              Add to
              <br />
              My Order
            </span>
          </label>

          {plan && plan.partnerDiscount > 0 ? (
            <p className="text-sm text-[#166534]">
              A referral discount of {wholeInr(plan.partnerDiscount)} is included for the {plan.validityLabel} plan.
            </p>
          ) : null}

          {quote ? <QuoteBox quote={quote} /> : null}

          <PromoRow
            value={promoInput}
            onChange={setPromoInput}
            onApply={() => void applyPromo()}
            disabled={busy || !plan}
            note={promoNote}
          />

          <CheckoutAgreement prefix={session?.rolePrefix} checked={agreed} onChange={setAgreed} />

          {error ? <p className="text-sm text-[#B91C1C]">{error}</p> : null}

          <ProceedButton busy={busy} disabled={busy || !plan || !agreed} onClick={() => void proceed()} />
          <TrustRow />
        </div>
      ) : null}
    </BillingShell>
  )
}

function QrStandArt() {
  return (
    <svg width="72" height="56" viewBox="0 0 72 56" aria-hidden className="shrink-0">
      <rect x="4" y="10" width="28" height="36" rx="3" fill="#E0F2FE" stroke="#0284C7" />
      <rect x="8" y="16" width="8" height="8" fill="#0F172A" />
      <rect x="18" y="16" width="8" height="8" fill="#0F172A" />
      <rect x="8" y="28" width="8" height="8" fill="#0F172A" />
      <rect x="18" y="28" width="4" height="4" fill="#0F172A" />
      <path d="M18 46h28l6-30H24l-6 30Z" fill="#F8FAFC" stroke="#0284C7" />
      <rect x="30" y="22" width="7" height="7" fill="#0F172A" />
      <rect x="40" y="22" width="7" height="7" fill="#0F172A" />
      <rect x="30" y="32" width="7" height="7" fill="#0F172A" />
    </svg>
  )
}
