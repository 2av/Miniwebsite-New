import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiGet, apiSend, ApiError } from '@/shared/api/client'
import { getAuthSession, LOGIN_PATH } from '@/shared/auth/session'
import {
  AgreeRow,
  BillingFields,
  BillingHeader,
  BillingShell,
  PolicyLink,
  ProceedButton,
  PromoRow,
  QuoteBox,
  TrustRow,
  quoteFromOffered,
  wholeInr,
} from '@/features/payment/BillingCheckout'

type Plan = {
  id: number
  planName: string
  validityMonths?: number | null
  originalPrice: number
  offeredPrice: number
}

type RazorpayCtor = new (options: Record<string, unknown>) => { open: () => void }

function pick<T>(obj: Record<string, unknown>, camel: string, pascal: string): T {
  return (obj[camel] ?? obj[pascal]) as T
}

function num(value: unknown) {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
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

function validityText(months?: number | null) {
  if (!months || months <= 0) return '1 Year'
  if (months % 12 === 0) {
    const years = months / 12
    return years === 1 ? '1 Year' : `${years} Years`
  }
  return `${months} Months`
}

export function MembershipPaymentPage() {
  const session = getAuthSession()
  const [params] = useSearchParams()
  const payerEmail = session?.email || params.get('email') || ''
  const [rolePrefix, setRolePrefix] = useState((session?.rolePrefix || '').toUpperCase())
  const [sellerState, setSellerState] = useState('Haryana')
  const [plans, setPlans] = useState<Plan[]>([])
  const [planId, setPlanId] = useState(0)
  const [paid, setPaid] = useState(false)
  const [loading, setLoading] = useState(Boolean(payerEmail))
  const [name, setName] = useState(session?.name ?? '')
  const [email, setEmail] = useState(session?.email ?? '')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [state, setState] = useState('')
  const [city, setCity] = useState('')
  const [pincode, setPincode] = useState('')
  const [gstNumber, setGstNumber] = useState('')
  const [promoInput, setPromoInput] = useState('')
  const [appliedPromo, setAppliedPromo] = useState('')
  const [promoDiscount, setPromoDiscount] = useState(0)
  const [promoNote, setPromoNote] = useState<string | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!payerEmail) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const raw = await apiGet<Record<string, unknown>>('/api/v1/payments/membership', { email: payerEmail })
        if (cancelled) return
        setRolePrefix(String(pick(raw, 'rolePrefix', 'RolePrefix') ?? session?.rolePrefix ?? '').toUpperCase())
        setSellerState(String(pick(raw, 'sellerState', 'SellerState') ?? 'Haryana'))
        setPaid(Boolean(pick(raw, 'alreadyPaid', 'AlreadyPaid')))
        const billing = (pick(raw, 'billing', 'Billing') ?? {}) as Record<string, unknown>
        setName(String(pick(billing, 'name', 'Name') ?? session?.name ?? ''))
        setEmail(String(pick(billing, 'email', 'Email') ?? payerEmail))
        setPhone(String(pick(billing, 'phone', 'Phone') ?? ''))
        setAddress(String(pick(billing, 'address', 'Address') ?? ''))
        setState(String(pick(billing, 'state', 'State') ?? ''))
        setCity(String(pick(billing, 'city', 'City') ?? ''))
        setPincode(String(pick(billing, 'pincode', 'Pincode') ?? ''))
        setGstNumber(String(pick(billing, 'gstNumber', 'GstNumber') ?? ''))
        const list = ((pick(raw, 'plans', 'Plans') as unknown[]) || []).map((item) => {
          const row = (item ?? {}) as Record<string, unknown>
          return {
            id: num(pick(row, 'id', 'Id')),
            planName: String(pick(row, 'planName', 'PlanName') ?? ''),
            validityMonths: pick(row, 'validityMonths', 'ValidityMonths') as number | null,
            originalPrice: num(pick(row, 'originalPrice', 'OriginalPrice')),
            offeredPrice: num(pick(row, 'offeredPrice', 'OfferedPrice')),
          }
        })
        setPlans(list)
        if (list[0]) setPlanId(list[0].id)
        setError(null)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Unable to load membership payment.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [payerEmail, session?.name, session?.rolePrefix])

  const plan = plans.find((item) => item.id === planId) ?? plans[0] ?? null
  const franchise = rolePrefix === 'FRP'
  const quote = useMemo(
    () => (plan ? quoteFromOffered(plan.offeredPrice, promoDiscount, state, sellerState) : null),
    [plan, promoDiscount, state, sellerState],
  )

  async function applyPromo() {
    if (!payerEmail || !plan) return
    const code = promoInput.trim()
    if (!code) {
      setPromoNote('Enter a promo code.')
      return
    }
    setBusy(true)
    setPromoNote(null)
    try {
      const res = await apiSend<number>('post', '/api/v1/payments/membership/promo', {
        email: payerEmail,
        planId: plan.id,
        promoCode: code,
      })
      const amount = num(res.data)
      setAppliedPromo(code)
      setPromoDiscount(amount)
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
    if (!payerEmail || !plan) return
    setBusy(true)
    setError(null)
    try {
      const res = await apiSend<Record<string, unknown>>('post', '/api/v1/payments/membership/checkout', {
        email: payerEmail,
        planId: plan.id,
        gstNumber: gstNumber.trim() || undefined,
        name: name.trim(),
        billingEmail: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        state: state.trim(),
        city: city.trim(),
        pincode: pincode.trim(),
        agreed,
        promoCode: appliedPromo || undefined,
      })
      const data = (res.data ?? {}) as Record<string, unknown>
      if (Boolean(pick(data, 'paymentCompleted', 'PaymentCompleted'))) {
        setPaid(true)
        return
      }
      const Razorpay = await loadRazorpay()
      const amount = num(pick(data, 'amount', 'Amount'))
      const invoiceId = num(pick(data, 'invoiceId', 'InvoiceId'))
      const orderId = String(pick(data, 'orderId', 'OrderId') ?? '')
      const checkout = new Razorpay({
        key: String(pick(data, 'keyId', 'KeyId') ?? ''),
        amount: Math.round(amount * 100),
        currency: 'INR',
        name: 'ShareBizz',
        description: franchise ? 'Franchise Partner Plan' : 'Annual Membership Plan',
        order_id: orderId,
        prefill: { name: name.trim(), email: email.trim(), contact: phone.trim() },
        theme: { color: '#0B1F6E' },
        handler: async (response: { razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string }) => {
          await apiSend('post', '/api/v1/payments/membership/verify', {
            email: payerEmail,
            invoiceId,
            razorpayOrderId: response.razorpay_order_id || orderId,
            razorpayPaymentId: response.razorpay_payment_id || '',
            razorpaySignature: response.razorpay_signature || '',
          })
          setPaid(true)
        },
      })
      checkout.open()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start payment.')
    } finally {
      setBusy(false)
    }
  }

  if (!payerEmail) {
    return (
      <BillingShell>
        <BillingHeader />
        <div className="space-y-4 px-6 py-10 text-center">
          <p className="text-sm text-[#4B5563]">Log in to continue to payment.</p>
          <Link to={`${LOGIN_PATH}?next=${encodeURIComponent('/payment/membership')}`} className="sb-btn-primary mx-auto w-full max-w-xs">
            Continue
          </Link>
        </div>
      </BillingShell>
    )
  }

  const save = plan ? Math.max(0, plan.originalPrice - plan.offeredPrice) : 0

  return (
    <BillingShell>
      <BillingHeader />
      {loading ? <p className="px-6 py-10 text-center text-[#6B7280]">Loading plan…</p> : null}
      {!loading && !paid && !plan ? (
        <p className="px-6 py-10 text-center text-[#4B5563]">
          {error || 'No membership plan is configured yet.'}
        </p>
      ) : null}
      {!loading && paid ? (
        <div className="px-6 py-10 text-center">
          <p className="text-lg font-semibold text-[#166534]">Payment received.</p>
          <Link className="mt-5 inline-flex h-11 items-center rounded-lg bg-[#0B1F6E] px-5 font-semibold text-white" to="/verification">
            Continue
          </Link>
        </div>
      ) : null}
      {!loading && !paid && plan ? (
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

          <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFF] px-3 py-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#DBEAFE] text-[#1D4ED8]" aria-hidden>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="9" r="5" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M8 14.5 12 21l4-6.5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#111827]">{plan.planName || (franchise ? 'Franchise Partner Plan' : 'Membership Plan')}</p>
                    {franchise ? (
                      <p className="text-xs leading-4 text-[#6B7280]">
                        Unlimited ShareBizz Profile Rights
                        <br />
                        Renewal Earning Lifelong Benefits
                      </p>
                    ) : (
                      <p className="text-xs leading-4 text-[#6B7280]">
                        Get full access to dashboard, referral links, marketing resources and exclusive partner benefits.
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    {save > 0 ? <p className="text-sm text-[#9CA3AF] line-through">{wholeInr(plan.originalPrice)}</p> : null}
                    <div className="flex items-center justify-end gap-2">
                      {save > 0 ? (
                        <span className="rounded-full bg-[#16A34A] px-2 py-0.5 text-[10px] font-bold text-white">
                          Save Rs {Math.round(save)}
                        </span>
                      ) : null}
                      <p className="text-xl font-bold text-[#0B1F6E]">{wholeInr(plan.offeredPrice)}</p>
                    </div>
                    {franchise ? (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#16A34A] px-2 py-0.5 text-[10px] font-bold text-white">
                        ★ LIFETIME PLAN
                      </span>
                    ) : (
                      <p className="text-xs text-[#6B7280]">Validity: {validityText(plan.validityMonths)}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {quote ? <QuoteBox quote={quote} /> : null}
          <PromoRow
            value={promoInput}
            onChange={setPromoInput}
            onApply={() => void applyPromo()}
            disabled={busy}
            note={promoNote}
          />
          {franchise ? (
            <AgreeRow checked={agreed} onChange={setAgreed}>
              I have read and agree to the <PolicyLink to="/terms-conditions">Terms & Conditions</PolicyLink>,{' '}
              <PolicyLink to="/franchise-agreement">Franchise Agreement & Refund Policy</PolicyLink>,{' '}
              <PolicyLink to="/mw-franchisee-operation-policy">Franchise Operational Policy</PolicyLink> and{' '}
              <PolicyLink to="/privacy-policy">Privacy Policy</PolicyLink>.
            </AgreeRow>
          ) : (
            <AgreeRow checked={agreed} onChange={setAgreed}>
              I have read and agree to the <PolicyLink to="/terms-conditions">MW Terms, Conditions & Refund Policy</PolicyLink> and{' '}
              <PolicyLink to="/privacy-policy">MW Privacy Policy</PolicyLink>.
            </AgreeRow>
          )}
          {error ? <p className="text-sm text-[#B91C1C]">{error}</p> : null}
          <ProceedButton busy={busy} disabled={busy || !agreed} onClick={() => void proceed()} />
          <TrustRow />
        </div>
      ) : null}
    </BillingShell>
  )
}
