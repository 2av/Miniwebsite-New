import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError, apiGet, apiSend } from '@/shared/api/client'
import { loginApi } from '@/features/auth/api'
import { setAuthSession } from '@/shared/auth/session'
import type { UserRole } from '@/shared/types/api'
import { useSiteStyles } from '@/shared/site/useSiteStyles'
import {
  INDIAN_STATES,
  resendRegistrationOtp,
  startRegistration,
  verifyRegistrationOtp,
  type RegistrationKind,
} from '@/features/registration/api'
import { DISTRICTS_BY_STATE } from '@/features/registration/indianDistricts'

type Props = { kind: RegistrationKind }

export function RegisterPage({ kind }: Props) {
  useSiteStyles()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const refFromUrl = params.get('ref') || ''
  const offerFromUrl = params.get('offer') || ''
  const [offerPreview, setOfferPreview] = useState<{
    discountAmount: number
    discountYear1: number
    discountYear2: number
    discountYear3: number
    planCategory: string
  } | null>(null)
  const token = params.get('token') || ''
  const invite = params.get('invite') || ''
  const emailFromUrl = invite ? '' : (params.get('email') ?? '')
  const emailLocked = token.length > 0 || invite.length > 0 || emailFromUrl.length > 0

  const meta = useMemo(
    () =>
      kind === 'customer'
        ? {
            title: 'Create An Account',
            subtitle: 'Create an account to create your ShareBizz',
            backTo: '/login',
            successPath: '/registration/customer/success',
            role: 'CUSTOMER' as UserRole,
            autoLogin: true,
          }
        : kind === 'print-shop'
          ? {
              title: 'Print Shop Partner Registration',
              subtitle: 'Create an account to become a Print Shop Partner',
              backTo: '/login',
              successPath: '/registration/print-shop/success',
              role: 'FRANCHISEE' as UserRole,
              autoLogin: false,
            }
          : {
              title: 'Franchisee Registration',
              subtitle: 'Create an account to become a franchise partner',
              backTo: '/login',
              successPath: '/registration/franchisee/success',
              role: 'FRANCHISEE' as UserRole,
              autoLogin: false,
            },
    [kind],
  )

  const [step, setStep] = useState<'form' | 'otp'>('form')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState(emailFromUrl)
  const [phone, setPhone] = useState('')
  const [state, setState] = useState('')
  const [district, setDistrict] = useState('')
  const arrivedByLink = Boolean(refFromUrl || token || offerFromUrl)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [referralCode, setReferralCode] = useState(refFromUrl)
  const [otp, setOtp] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resending, setResending] = useState(false)
  const [resendIn, setResendIn] = useState(0)
  const [inviteReady, setInviteReady] = useState(!token && !invite)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    ;(async () => {
      try {
        const raw = await apiGet<Record<string, unknown>>('/api/v1/registration/partner', { token })
        if (cancelled) return
        setEmail(String(raw.email ?? raw.Email ?? ''))
        setReferralCode(String(raw.referralCode ?? raw.ReferralCode ?? ''))
        setInviteReady(true)
      } catch (e) {
        if (!cancelled) setErrors([e instanceof Error ? e.message : 'This registration link is not valid.'])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => {
    if (!invite) return
    let cancelled = false
    ;(async () => {
      try {
        const raw = await apiGet<Record<string, unknown>>('/api/v1/registration/referral-invite', { token: invite })
        if (cancelled) return
        setEmail(String(raw.email ?? raw.Email ?? ''))
        const code = String(raw.referralCode ?? raw.ReferralCode ?? '')
        if (code) setReferralCode(code)
        setInviteReady(true)
      } catch (e) {
        if (!cancelled) setErrors([e instanceof Error ? e.message : 'This registration link is not valid.'])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [invite])

  useEffect(() => {
    if (!offerFromUrl) return
    let cancelled = false
    ;(async () => {
      try {
        const raw = await apiGet<Record<string, unknown>>('/api/v1/registration/offer', { code: offerFromUrl })
        if (cancelled) return
        setOfferPreview({
          discountAmount: Number(raw.discountAmount ?? raw.DiscountAmount ?? 0),
          discountYear1: Number(raw.discountYear1 ?? raw.DiscountYear1 ?? 0),
          discountYear2: Number(raw.discountYear2 ?? raw.DiscountYear2 ?? 0),
          discountYear3: Number(raw.discountYear3 ?? raw.DiscountYear3 ?? 0),
          planCategory: String(raw.planCategory ?? raw.PlanCategory ?? ''),
        })
      } catch {
        if (!cancelled) setOfferPreview(null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [offerFromUrl])

  async function onRegister(e: React.FormEvent) {
    e.preventDefault()
    setErrors([])
    setInfo(null)

    const errs: string[] = []
    if (!firstName.trim()) errs.push('First Name is required.')
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.push('Valid email is required.')
    if (!/^[0-9]{10}$/.test(phone.trim())) errs.push('Valid 10-digit mobile number is required.')
    if (kind === 'customer' && !INDIAN_STATES.includes(state as (typeof INDIAN_STATES)[number])) {
      errs.push('Please select a valid State.')
    }
    if (kind === 'customer' && !(DISTRICTS_BY_STATE[state] ?? []).includes(district)) {
      errs.push('Please select a valid District.')
    }
    if (password.length < 6) errs.push('Password must be at least 6 characters long.')
    if (errs.length) {
      setErrors(errs)
      return
    }

    setBusy(true)
    try {
      if (token) {
        if (!inviteReady) return
        const res = await apiSend('post', '/api/v1/registration/partner', {
          token,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim(),
          password,
          state,
          district: district.trim(),
          referralCode: referralCode.trim() || null,
        })
        sessionStorage.setItem(
          'mw_registration_success',
          JSON.stringify({ kind, email: email.trim(), name: `${firstName} ${lastName}`.trim(), message: res.message }),
        )
        navigate(meta.successPath, { replace: true })
        return
      }
      const body: Record<string, unknown> = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        referralCode: referralCode.trim() || null,
        offerCode: offerFromUrl || null,
        inviteToken: invite || null,
      }
      if (kind === 'customer') {
        body.state = state
        body.district = district.trim()
      }
      const res = await startRegistration(kind, body)
      setInfo(res.message || 'OTP has been sent to your email.')
      setOtp('')
      setResendIn(60)
      setStep('otp')
    } catch (err) {
      setErrors([err instanceof ApiError ? err.message : 'Registration failed.'])
    } finally {
      setBusy(false)
    }
  }

  async function onVerify(e: React.FormEvent) {
    e.preventDefault()
    setErrors([])
    setBusy(true)
    try {
      const res = await verifyRegistrationOtp(kind, email.trim(), otp.trim())
      const data = res.data
      if (meta.autoLogin && data) {
        try {
          const auth = await loginApi(email.trim(), password, meta.role)
          setAuthSession({
            token: auth.accessToken,
            refreshToken: auth.refreshToken,
            role: (auth.role as UserRole) || meta.role,
            roleName: auth.roleName || undefined,
            rolePrefix: auth.rolePrefix || undefined,
            email: auth.email,
            name: auth.name,
            userId: auth.userId,
            collaborationEnabled: auth.collaborationEnabled === 'YES',
            saleskitEnabled: auth.saleskitEnabled === 'YES',
          })
          navigate('/dashboard', { replace: true })
          return
        } catch {
          // fall through to success page
        }
      }
      sessionStorage.setItem(
        'mw_registration_success',
        JSON.stringify({ kind, email: data?.email || email, name: data?.name || `${firstName} ${lastName}`.trim() }),
      )
      navigate(meta.successPath, { replace: true })
    } catch (err) {
      setErrors([err instanceof ApiError ? err.message : 'OTP verification failed.'])
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (resendIn <= 0) return
    const timer = window.setTimeout(() => setResendIn((seconds) => seconds - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [resendIn])

  async function onResend() {
    if (resending || resendIn > 0) return
    setErrors([])
    setResending(true)
    try {
      const res = await resendRegistrationOtp(kind, email.trim())
      setOtp('')
      setResendIn(60)
      setInfo(res.message || 'OTP resent.')
    } catch (err) {
      setErrors([err instanceof ApiError ? err.message : 'Could not resend OTP.'])
    } finally {
      setResending(false)
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-container">
        <h2 className="heading">
          <Link to={meta.backTo}>
            <i className="fa fa-angle-left" aria-hidden="true" />
          </Link>
          {meta.title}
        </h2>
        <p className="text-white">{meta.subtitle}</p>
        {offerPreview &&
        (offerPreview.discountAmount > 0 ||
          offerPreview.discountYear1 > 0 ||
          offerPreview.discountYear2 > 0 ||
          offerPreview.discountYear3 > 0) ? (
          <p className="text-white">
            {kind === 'franchisee' || offerPreview.planCategory === 'Franchise'
              ? `A discount of ₹${offerPreview.discountAmount} will be applied when you pay for your Franchise Partner plan.`
              : `A discount of ₹${offerPreview.discountYear1} for 1 Year, ₹${offerPreview.discountYear2} for 2 Years, and ₹${offerPreview.discountYear3} for 3 Years will be applied when you pay for your Digital Business Profile.`}
          </p>
        ) : null}

        {step === 'otp' ? (
          <form onSubmit={onVerify} autoComplete="off">
            <div className="mb-4">
              <input
                type="text"
                className="form-control"
                placeholder="Enter OTP*"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                required
              />
            </div>
            <input type="submit" className="btn btn-login" value={busy ? 'VERIFYING...' : 'VERIFY OTP'} disabled={busy} />
            <button
              type="button"
              className="btn btn-login"
              style={{ marginTop: 10 }}
              onClick={() => void onResend()}
              disabled={resending || resendIn > 0}
            >
              {resending ? 'Sending...' : resendIn > 0 ? `Resend OTP in ${resendIn}s` : 'Resend OTP'}
            </button>
          </form>
        ) : (
          <form onSubmit={onRegister} autoComplete="off">
            <div className="mb-3" style={{ display: 'flex', gap: 10 }}>
              <input
                type="text"
                className="form-control"
                placeholder="First Name*"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
              />
              <input
                type="text"
                className="form-control"
                placeholder="Last Name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </div>
            <div className="mb-3">
              <input
                type="email"
                className="form-control"
                placeholder="Email*"
                value={email}
                onChange={(e) => {
                  if (!emailLocked) setEmail(e.target.value)
                }}
                readOnly={emailLocked}
                disabled={emailLocked}
                required
              />
            </div>
            <div className="mb-3">
              <input
                type="tel"
                inputMode="numeric"
                className="form-control"
                placeholder="Mobile Number*"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                maxLength={10}
                required
              />
            </div>
            {kind === 'customer' && (
              <div className="mb-3" style={{ display: 'flex', gap: 10 }}>
                <select
                  className="form-control"
                  style={{ flex: '1 1 0', minWidth: 0, width: 'auto' }}
                  value={state}
                  onChange={(e) => {
                    setState(e.target.value)
                    setDistrict('')
                  }}
                  required
                >
                  <option value="">Select State*</option>
                  {INDIAN_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  className="form-control"
                  style={{ flex: '1 1 0', minWidth: 0, width: 'auto' }}
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  disabled={!state}
                  required
                >
                  <option value="">Select District*</option>
                  {(DISTRICTS_BY_STATE[state] ?? []).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="mb-3">
              <div className="password-field">
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-control"
                  placeholder="Password*"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  title={showPassword ? 'Hide Password' : 'Show Password'}
                >
                  <i className={`fa ${showPassword ? 'fa-eye' : 'fa-eye-slash'}`} aria-hidden="true" />
                </button>
              </div>
            </div>
            {kind !== 'customer' || arrivedByLink ? (
              <div className="mb-3">
                <input
                  type="text"
                  className="form-control"
                  placeholder="Referral Code (Optional)"
                  value={referralCode}
                  onChange={(e) => {
                    if (!emailLocked) setReferralCode(e.target.value)
                  }}
                  readOnly={emailLocked || Boolean(refFromUrl)}
                  disabled={emailLocked}
                />
              </div>
            ) : null}
            <input
              type="submit"
              className="btn btn-login"
              value={busy ? 'PLEASE WAIT...' : 'CREATE ACCOUNT'}
              disabled={busy || (emailLocked && !inviteReady)}
            />
          </form>
        )}

        {info && <div className="alert success" style={{ marginTop: 12 }}>{info}</div>}
        {errors.length > 0 && (
          <div className="alert danger text-danger" style={{ marginTop: 12 }}>
            <ul>
              {errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="CreateAccount-wrap">
          <span className="text-white">
            Already have an account? &nbsp;
            <Link to={meta.backTo} className="create-account">
              Login
            </Link>
          </span>
        </div>
      </div>
    </div>
  )
}
