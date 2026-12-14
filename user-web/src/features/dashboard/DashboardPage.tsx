import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { apiGet, apiSend } from '@/shared/api/client'
import { useAuthSession } from '@/shared/auth/useAuthSession'
import { dashboardTitleForRole } from '@/shared/auth/session'
import { hasPortalFeature } from '@/shared/portal/menu'
import { DashboardProfileTable, type DashboardProfileRow } from '@/components/table'
import { PortalPageHeader } from '@/components/layout/PortalPageHeader'
import { FspSharePanel } from '@/features/portal/FspSharePanel'
import { ShareBizzReferralPanel } from '@/features/dashboard/ShareBizzReferralPanel'

type DigiCardListItem = {
  id: number
  cardSlug?: string | null
  companyName?: string | null
  paymentStatus?: string | null
  cardStatus?: string | null
  uploadedDate?: string | null
  paymentDate?: string | null
  validityDate?: string | null
  validityDisplay: string
  publicUrl: string
  dbIdDisplay: string
}

type CustomerDashboard = {
  email: string
  role: string
  referralCode: string
  refundStatus?: string | null
  refundStatusDate?: string | null
  mwReferralId?: number | null
  influencer: string
  userName: string
  phone: string
  cards: DigiCardListItem[]
}

type FranchiseeManagedUser = {
  userId: number
  name?: string | null
  phone?: string | null
  email?: string | null
  userCreatedAt?: string | null
  referralCode?: string | null
  referredBy?: string | null
  cardDbId?: number | null
  companyName?: string | null
  paymentStatus?: string | null
  cardCreatedDate?: string | null
  paymentDate?: string | null
  validityDate?: string | null
  validityDisplay: string
  cardSlug?: string | null
  dbIdDisplay: string
}

type FranchiseeDashboard = {
  email: string
  role: string
  totalCardsCreated: number
  managedUsers: FranchiseeManagedUser[]
}

function pick<T>(obj: Record<string, unknown>, camel: string, pascal: string): T {
  return (obj[camel] ?? obj[pascal]) as T
}

function normalizeCustomer(raw: unknown): CustomerDashboard {
  const o = (raw ?? {}) as Record<string, unknown>
  const cardsRaw = (pick(o, 'cards', 'Cards') as unknown[]) || []
  return {
    email: String(pick(o, 'email', 'Email') ?? ''),
    role: String(pick(o, 'role', 'Role') ?? ''),
    referralCode: String(pick(o, 'referralCode', 'ReferralCode') ?? ''),
    refundStatus: pick(o, 'refundStatus', 'RefundStatus') as string | null,
    refundStatusDate: pick(o, 'refundStatusDate', 'RefundStatusDate') as string | null,
    mwReferralId: pick(o, 'mwReferralId', 'MwReferralId') as number | null,
    influencer: String(pick(o, 'influencer', 'Influencer') ?? 'NO'),
    userName: String(pick(o, 'userName', 'UserName') ?? ''),
    phone: String(pick(o, 'phone', 'Phone') ?? ''),
    cards: cardsRaw.map((c) => {
      const r = (c ?? {}) as Record<string, unknown>
      return {
        id: Number(pick(r, 'id', 'Id')),
        cardSlug: pick(r, 'cardSlug', 'CardSlug') as string | null,
        companyName: pick(r, 'companyName', 'CompanyName') as string | null,
        paymentStatus: pick(r, 'paymentStatus', 'PaymentStatus') as string | null,
        cardStatus: pick(r, 'cardStatus', 'CardStatus') as string | null,
        uploadedDate: pick(r, 'uploadedDate', 'UploadedDate') as string | null,
        paymentDate: pick(r, 'paymentDate', 'PaymentDate') as string | null,
        validityDate: pick(r, 'validityDate', 'ValidityDate') as string | null,
        validityDisplay: String(pick(r, 'validityDisplay', 'ValidityDisplay') ?? '-'),
        publicUrl: String(pick(r, 'publicUrl', 'PublicUrl') ?? ''),
        dbIdDisplay: String(pick(r, 'dbIdDisplay', 'DbIdDisplay') ?? ''),
      }
    }),
  }
}

function normalizeFranchisee(raw: unknown): FranchiseeDashboard {
  const o = (raw ?? {}) as Record<string, unknown>
  const usersRaw = (pick(o, 'managedUsers', 'ManagedUsers') as unknown[]) || []
  return {
    email: String(pick(o, 'email', 'Email') ?? ''),
    role: String(pick(o, 'role', 'Role') ?? ''),
    totalCardsCreated: Number(pick(o, 'totalCardsCreated', 'TotalCardsCreated') ?? 0),
    managedUsers: usersRaw.map((u) => {
      const r = (u ?? {}) as Record<string, unknown>
      return {
        userId: Number(pick(r, 'userId', 'UserId')),
        name: pick(r, 'name', 'Name') as string | null,
        phone: pick(r, 'phone', 'Phone') as string | null,
        email: pick(r, 'email', 'Email') as string | null,
        userCreatedAt: pick(r, 'userCreatedAt', 'UserCreatedAt') as string | null,
        referralCode: pick(r, 'referralCode', 'ReferralCode') as string | null,
        referredBy: pick(r, 'referredBy', 'ReferredBy') as string | null,
        cardDbId: pick(r, 'cardDbId', 'CardDbId') as number | null,
        companyName: pick(r, 'companyName', 'CompanyName') as string | null,
        paymentStatus: pick(r, 'paymentStatus', 'PaymentStatus') as string | null,
        cardCreatedDate: pick(r, 'cardCreatedDate', 'CardCreatedDate') as string | null,
        paymentDate: pick(r, 'paymentDate', 'PaymentDate') as string | null,
        validityDate: pick(r, 'validityDate', 'ValidityDate') as string | null,
        validityDisplay: String(pick(r, 'validityDisplay', 'ValidityDisplay') ?? '-'),
        cardSlug: pick(r, 'cardSlug', 'CardSlug') as string | null,
        dbIdDisplay: String(pick(r, 'dbIdDisplay', 'DbIdDisplay') ?? ''),
      }
    }),
  }
}

function toFranchiseeProfileRows(users: FranchiseeManagedUser[]): DashboardProfileRow[] {
  return users.map((user) => ({
    key: `${user.userId}-${user.cardDbId ?? 0}`,
    dbId: user.dbIdDisplay || user.cardDbId,
    email: user.email,
    name: user.name,
    phone: user.phone,
    companyName: user.companyName,
    createdAt: user.cardCreatedDate || user.userCreatedAt,
    expiryDate: user.validityDate,
    expiryDisplay: user.validityDisplay,
    paymentStatus: user.paymentStatus,
    paymentDate: user.paymentDate,
    cardSlug: user.cardSlug,
    cardId: user.cardDbId,
  }))
}

function toCustomerProfileRows(
  cards: DigiCardListItem[],
  customer: CustomerDashboard,
  fallbackName?: string,
): DashboardProfileRow[] {
  return cards.map((card) => ({
    key: String(card.id),
    dbId: card.dbIdDisplay || card.id,
    email: customer.email,
    name: customer.userName || fallbackName,
    phone: customer.phone,
    companyName: card.companyName,
    createdAt: card.uploadedDate,
    expiryDate: card.validityDate,
    expiryDisplay: card.validityDisplay,
    paymentStatus: card.paymentStatus,
    cardStatus: card.cardStatus,
    paymentDate: card.paymentDate,
    cardSlug: card.cardSlug,
    cardId: card.id,
  }))
}

function membershipPayLabel(prefix: string) {
  switch (prefix) {
    case 'FRP':
      return 'Franchisee Partner Plan Fees'
    case 'DMP':
      return 'Digital Marketing Partner Plan Fees'
    case 'FSP':
      return 'Field Sales Partner Plan Fees'
    case 'PSP':
      return 'Print Shop Partner Plan Fees'
    default:
      return 'Membership Plan Fees'
  }
}

type DashboardPayout = {
  earningId: number
  invoiceNumber: string
  amount: number
  referredEmail?: string | null
}

function normalizeCards(raw: unknown): DigiCardListItem[] {
  const list = Array.isArray(raw) ? raw : []
  return list.map((c) => {
    const r = (c ?? {}) as Record<string, unknown>
    return {
      id: Number(pick(r, 'id', 'Id')),
      cardSlug: pick(r, 'cardSlug', 'CardSlug') as string | null,
      companyName: pick(r, 'companyName', 'CompanyName') as string | null,
      paymentStatus: pick(r, 'paymentStatus', 'PaymentStatus') as string | null,
      cardStatus: pick(r, 'cardStatus', 'CardStatus') as string | null,
      uploadedDate: pick(r, 'uploadedDate', 'UploadedDate') as string | null,
      paymentDate: pick(r, 'paymentDate', 'PaymentDate') as string | null,
      validityDate: pick(r, 'validityDate', 'ValidityDate') as string | null,
      validityDisplay: String(pick(r, 'validityDisplay', 'ValidityDisplay') ?? '-'),
      publicUrl: String(pick(r, 'publicUrl', 'PublicUrl') ?? ''),
      dbIdDisplay: String(pick(r, 'dbIdDisplay', 'DbIdDisplay') ?? ''),
    }
  })
}

type DashboardPayload = {
  customer: CustomerDashboard | null
  franchisee: FranchiseeDashboard | null
  ownCards: DigiCardListItem[]
  mappedRoleName: string
  stage: string
  referralEligibleAt: string | null
  feeLabel: string
  payouts: DashboardPayout[]
  monthlyTarget: number | null
}

async function loadDashboard(email: string, isFranchisee: boolean, prefix: string, roleName: string): Promise<DashboardPayload> {
  const payload: DashboardPayload = {
    customer: null,
    franchisee: null,
    ownCards: [],
    mappedRoleName: roleName,
    stage: '',
    referralEligibleAt: null,
    feeLabel: membershipPayLabel(prefix),
    payouts: [],
    monthlyTarget: null,
  }

  if (isFranchisee) {
    payload.franchisee = normalizeFranchisee(await apiGet<unknown>('/api/v1/dashboard/franchisee', { email }))
    try {
      payload.ownCards = normalizeCards(await apiGet<unknown>('/api/v1/digi-cards', { userEmail: email }))
    } catch {
      payload.ownCards = []
    }
  } else {
    payload.customer = normalizeCustomer(await apiGet<unknown>('/api/v1/dashboard/customer', { email }))
  }

  try {
    const me = await apiGet<Record<string, unknown>>('/api/v1/portal/me', { email })
    const nextRole = String(me.roleName ?? me.RoleName ?? '').trim()
    if (nextRole) payload.mappedRoleName = nextRole
    payload.stage = String(me.onboardingStage ?? me.OnboardingStage ?? '')
    payload.referralEligibleAt = (me.referralEligibleAt ?? me.ReferralEligibleAt ?? null) as string | null
    payload.feeLabel = String(me.membershipFeeLabel ?? me.MembershipFeeLabel ?? membershipPayLabel(prefix))
  } catch {
    // title falls back to the login role
  }

  try {
    const raw = await apiGet<unknown[]>('/api/v1/portal/payouts', { email })
    if (Array.isArray(raw)) {
      payload.payouts = raw.map((item) => {
        const row = (item ?? {}) as Record<string, unknown>
        return {
          earningId: Number(row.earningId ?? row.EarningId ?? 0),
          invoiceNumber: String(row.invoiceNumber ?? row.InvoiceNumber ?? ''),
          amount: Number(row.amount ?? row.Amount ?? 0),
          referredEmail: (row.referredEmail ?? row.ReferredEmail) as string | null,
        }
      })
    }
  } catch {
    // payouts appear after an invoice is generated
  }

  if (prefix === 'FST') {
    try {
      const summary = await apiGet<Record<string, unknown>>('/api/v1/portal/field-sales/summary', { email })
      payload.monthlyTarget = Number(summary.monthlyTarget ?? summary.MonthlyTarget ?? 0)
    } catch {
      payload.monthlyTarget = 0
    }
  }

  return payload
}

export function DashboardPage() {
  const session = useAuthSession()
  const prefix = (session?.rolePrefix || '').toUpperCase()
  const isFranchisee = prefix === 'FRP' || (!prefix && session?.role === 'FRANCHISEE')
  const dashboardQuery = useQuery({
    queryKey: ['portal-dashboard', session?.email, isFranchisee, prefix],
    enabled: Boolean(session?.email),
    staleTime: 30_000,
    queryFn: () => loadDashboard(session!.email, isFranchisee, prefix, session?.roleName ?? ''),
  })
  const loaded = dashboardQuery.data
  const loading = session?.email ? dashboardQuery.isLoading : true
  const error =
    dashboardQuery.error instanceof Error
      ? dashboardQuery.error.message
      : dashboardQuery.error
        ? 'Failed to load dashboard'
        : null
  const customer = loaded?.customer ?? null
  const franchisee = loaded?.franchisee ?? null
  const ownCards = loaded?.ownCards ?? []
  const mappedRoleName = loaded?.mappedRoleName || session?.roleName || ''
  const stage = loaded?.stage ?? ''
  const referralEligibleAt = loaded?.referralEligibleAt ?? null
  const feeLabel = loaded?.feeLabel ?? membershipPayLabel(prefix)
  const monthlyTarget = loaded?.monthlyTarget ?? null
  const [payouts, setPayouts] = useState<DashboardPayout[]>([])
  const [payoutMsg, setPayoutMsg] = useState<string | null>(null)
  const [shopForm, setShopForm] = useState({ firstName: '', lastName: '', email: '', phone: '' })
  const [shopMsg, setShopMsg] = useState<string | null>(null)
  const isFsp = prefix === 'FSP'

  useEffect(() => {
    if (loaded) setPayouts(loaded.payouts)
  }, [loaded])

  const managedUsers = franchisee?.managedUsers ?? []
  const cards = customer?.cards ?? []
  const paymentDue = stage === 'Payment due' || stage === 'Account only'
  const isSbUser = prefix === 'SBU' || (!prefix && session?.role === 'CUSTOMER')
  const fspUnlock = paymentDue && isFsp
  const pageTitle = fspUnlock
    ? 'Franchisee Partner Dashboard'
    : dashboardTitleForRole(mappedRoleName || session?.roleName, session?.role)
  const docsOnly = (stage === 'Document verification' || stage === 'Waiting for review') && !isSbUser
  const isFieldSalesTeam = prefix === 'FST'
  const gate = { stage, referralEligibleAt }
  const showReferralBox = hasPortalFeature(prefix || (isSbUser ? 'SBU' : ''), 'referral', gate)
  const docsApproved = stage === 'Approved' || stage === 'Ready to sell'
  const canSeeReferralCard = Boolean(
    customer
      && !loading
      && !error
      && customer.referralCode
      && (session?.collaborationEnabled !== true || customer.mwReferralId === 1),
  )
  const showShareReferral = canSeeReferralCard && showReferralBox
  const showLockedReferral = canSeeReferralCard && isSbUser && !showReferralBox && Boolean(stage)

  async function acceptPayout(earningId: number) {
    if (!session?.email) return
    const res = await apiSend('post', `/api/v1/portal/payouts/${earningId}/accept?email=${encodeURIComponent(session.email)}`)
    setPayoutMsg(res.message || 'Invoice accepted. Payment processed.')
    setPayouts((rows) => rows.filter((row) => row.earningId !== earningId))
  }

  async function registerPrintShop(e: React.FormEvent) {
    e.preventDefault()
    if (!session?.email) return
    setShopMsg(null)
    const res = await apiSend('post', '/api/v1/portal/print-shop-partners', {
      ownerEmail: session.email,
      ...shopForm,
    })
    setShopMsg(res.message || 'Print Shop Partner account created.')
    setShopForm({ firstName: '', lastName: '', email: '', phone: '' })
  }
  const franchiseeRows = toFranchiseeProfileRows(managedUsers)
  const dbProfileIds = new Set<number>()
  for (const card of ownCards) {
    if (card.id > 0) dbProfileIds.add(card.id)
  }
  for (const user of managedUsers) {
    if (user.cardDbId != null && user.cardDbId > 0) dbProfileIds.add(user.cardDbId)
  }
  const dbProfileCount = Math.max(dbProfileIds.size, franchisee?.totalCardsCreated ?? 0)
  const ownRows = toCustomerProfileRows(ownCards, {
    email: session?.email ?? '',
    role: '',
    referralCode: '',
    influencer: 'NO',
    userName: session?.name ?? '',
    phone: '',
    cards: ownCards,
  })
  const customerRows = customer ? toCustomerProfileRows(cards, customer, session?.name) : []

  return (
    <div className="sb-dash">
        <PortalPageHeader
          title={pageTitle}
          subtitle={
            fspUnlock
              ? 'Welcome to ShareBizz. Complete your plan payment to get started.'
              : isFranchisee
                ? 'Track the DB Profiles you created and the users you manage.'
                : 'Manage your DB Profiles, payments, and sharing from one place.'
          }
        />

        {error && <div className="alert alert-danger">{error}</div>}

        {!loading && !error && paymentDue && isSbUser && (
          <section className="sbu-unlock">
            <div className="sbu-unlock-hero">
              <h2>Create Your ShareBizz Digital Business Profile</h2>
              <p>Pay the profile creation fees to get your business online and unlock all ShareBizz features.</p>
              <div className="sbu-unlock-benefits">
                <div className="sbu-unlock-benefits-head">
                  <span className="sbu-unlock-shop" aria-hidden="true">
                    <i className="fa fa-building" />
                  </span>
                  <strong>Your Digital Business Profile helps you:</strong>
                </div>
                <ul>
                  <li><i className="fa fa-check" aria-hidden="true" /> Showcase your products/services</li>
                  <li><i className="fa fa-check" aria-hidden="true" /> Get customer enquiries</li>
                  <li><i className="fa fa-check" aria-hidden="true" /> Grow your business online</li>
                </ul>
              </div>
              <Link to="/website/business-name?new=1" className="sbu-unlock-pay">
                <i className="fa fa-plus" aria-hidden="true" />
                Create DB Profile &amp; Pay Now
              </Link>
              <p className="sbu-unlock-note">
                <i className="fa fa-shield" aria-hidden="true" />
                Secure payment · Access unlocks after successful payment
              </p>
            </div>
            <div className="sbu-unlock-grid">
              {[
                { icon: 'fa-id-card', label: 'Business Profile Page' },
                { icon: 'fa-users', label: 'Customer Management' },
                { icon: 'fa-share-alt', label: 'QR Code & Easy Sharing' },
                { icon: 'fa-line-chart', label: 'Analytics & Growth Tools' },
              ].map((item) => (
                <div key={item.label} className="sbu-unlock-tile" aria-disabled="true">
                  <span className="sbu-unlock-tile-icon" aria-hidden="true">
                    <i className={`fa ${item.icon}`} />
                  </span>
                  <span>{item.label}</span>
                  <i className="fa fa-lock" aria-hidden="true" />
                </div>
              ))}
            </div>
          </section>
        )}

        {!loading && !error && fspUnlock && (
          <section className="sbu-unlock">
            <div className="sbu-unlock-hero">
              <h2>Activate your Franchisee Partner Plan</h2>
              <p>Pay your Franchisee Partner Plan Fees to continue and unlock your partner dashboard.</p>
              <div className="sbu-unlock-gift">
                <span className="sbu-unlock-shop" aria-hidden="true">
                  <i className="fa fa-gift" />
                </span>
                <p>
                  You&apos;ll also receive a complimentary ShareBizz Digital Business Profile with{' '}
                  <em>lifetime validity</em>, along with access to your Franchisee Partner features.
                </p>
              </div>
              <Link to="/payment/membership" className="sbu-unlock-pay">
                <i className="fa fa-credit-card" aria-hidden="true" />
                Pay Franchisee Partner Plan Fees
              </Link>
              <p className="sbu-unlock-note">
                <i className="fa fa-shield" aria-hidden="true" />
                Secure payment · Access unlocks after successful payment
              </p>
            </div>
            <div className="sbu-unlock-grid is-three">
              {[
                { icon: 'fa-laptop', label: 'Lifetime Digital Business Profile' },
                { icon: 'fa-users', label: 'Partner Customer Management' },
                { icon: 'fa-bar-chart', label: 'Referral & Sales Tools' },
              ].map((item) => (
                <div key={item.label} className="sbu-unlock-tile" aria-disabled="true">
                  <span className="sbu-unlock-tile-icon" aria-hidden="true">
                    <i className={`fa ${item.icon}`} />
                  </span>
                  <span>{item.label}</span>
                  <i className="fa fa-lock" aria-hidden="true" />
                </div>
              ))}
            </div>
          </section>
        )}

        {!loading && !error && paymentDue && !isSbUser && !isFsp && (
          <div className="card mb-4 sb-dash-panel">
            <div className="card-body flex justify-center">
              <Link to="/payment/membership" className="sb-btn-primary">
                Pay {feeLabel}
              </Link>
            </div>
          </div>
        )}

        {!loading && !error && payouts.length > 0 && (
          <div className="card mb-4 sb-dash-panel">
            <div className="card-body">
              <h2 className="h5">Payout invoices</h2>
              {payoutMsg && <p>{payoutMsg}</p>}
              {payouts.map((row) => (
                <div key={row.earningId} className="d-flex flex-wrap align-items-center gap-2 mb-2">
                  <span>
                    {row.invoiceNumber} · ₹ {row.amount.toLocaleString('en-IN')}
                    {row.referredEmail ? ` · ${row.referredEmail}` : ''}
                  </span>
                  <button type="button" className="sb-btn-primary" onClick={() => void acceptPayout(row.earningId)}>
                    Accept
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {!loading && !error && isFieldSalesTeam && (
          <div className="card mb-4 sb-dash-panel">
            <div className="card-body">
              <p>Monthly target from deals: ₹ {(monthlyTarget ?? 0).toLocaleString('en-IN')}</p>
              <h2 className="h5">Register Print Shop Partner</h2>
              {shopMsg && <p>{shopMsg}</p>}
              <form className="d-flex flex-wrap gap-2" onSubmit={(e) => void registerPrintShop(e)}>
                <input className="form-control" placeholder="First name" value={shopForm.firstName} onChange={(e) => setShopForm((f) => ({ ...f, firstName: e.target.value }))} required />
                <input className="form-control" placeholder="Last name" value={shopForm.lastName} onChange={(e) => setShopForm((f) => ({ ...f, lastName: e.target.value }))} />
                <input className="form-control" placeholder="Email" type="email" value={shopForm.email} onChange={(e) => setShopForm((f) => ({ ...f, email: e.target.value }))} required />
                <input className="form-control" placeholder="Phone" value={shopForm.phone} onChange={(e) => setShopForm((f) => ({ ...f, phone: e.target.value }))} />
                <button type="submit" className="sb-btn-primary">Create account</button>
              </form>
            </div>
          </div>
        )}

        {!loading && !error && docsOnly && (
          <div className="card mb-4 sb-dash-panel">
            <div className="card-body">
              <p>Submit KYC documents. Dashboard features unlock after the SB team marks them Approved.</p>
              <Link to="/verification" className="sb-btn-primary">Document verification</Link>
            </div>
          </div>
        )}

        {!error && isFranchisee && (loading || franchisee) && !paymentDue && !docsOnly && (
          <div className="card mb-4 sb-dash-panel">
            <div className="card-body">
              <div className="FranchiseeDashboard-head">
                <div className="mw-dash-card-grid">
                  <div className="card_area">
                    <Link to="/website/business-name?new=1">
                      <div className="card">
                        <div className="img mw-dash-card-icon mw-dash-card-icon--blue" aria-hidden="true">
                          <i className="fa-solid fa-pen-to-square" />
                        </div>
                        <div className="content">
                          <p>
                            Create New
                            <br />
                            DB Profile
                          </p>
                        </div>
                      </div>
                    </Link>
                  </div>
                  <div className="card_area">
                    <div className="card">
                      <div className="img mw-dash-card-icon mw-dash-card-icon--blue" aria-hidden="true">
                        <i className="fa-solid fa-circle-check" />
                      </div>
                      <div className="content">
                        <p>DB Profiles</p>
                        <h4 className="marginbottom5">
                          {loading || !franchisee ? <span className="mw-skel mw-skel-count" /> : dbProfileCount}
                        </h4>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mb-4">
                <DashboardProfileTable
                  title="DB Profile"
                  rows={ownRows}
                  resetKey={`${session?.email ?? ''}-own`}
                  emptyMessage="No DB Profiles found. Create your first one!"
                  hideAccountColumns
                  loading={loading}
                />
              </div>

              <DashboardProfileTable
                title="Manage Users: "
                rows={franchiseeRows}
                resetKey={session?.email ?? ''}
                emptyMessage="No users found."
                loading={loading}
              />
            </div>
          </div>
        )}

        {!error && !isFranchisee && (loading || customer) && !paymentDue && !docsOnly && (
          <div className="card mb-4 sb-dash-panel">
            <div className="card-body">
              <div className="CustomerDashboard-head">
                <div className="mw-dash-card-grid">
                  <div className="card_area top_section">
                    {isSbUser && stage && !docsApproved ? (
                      <div className="card" aria-disabled="true" title="Unlocks after document verification is approved.">
                        <div className="img mw-dash-card-icon mw-dash-card-icon--blue" aria-hidden="true">
                          <i className="fa fa-lock" />
                        </div>
                        <div className="content">
                          <p>
                            Create New
                            <br />
                            DB Profile
                          </p>
                        </div>
                      </div>
                    ) : (
                      <Link to="/website/business-name?new=1">
                        <div className="card">
                          <div className="img mw-dash-card-icon mw-dash-card-icon--blue" aria-hidden="true">
                            <i className="fa-solid fa-pen-to-square" />
                          </div>
                          <div className="content">
                            <p>
                              Create New
                              <br />
                              DB Profile
                            </p>
                          </div>
                        </div>
                      </Link>
                    )}
                  </div>
                </div>
              </div>

              <DashboardProfileTable
                rows={customerRows}
                resetKey={session?.email ?? ''}
                emptyMessage="No DB Profiles found. Create your first one!"
                hideAccountColumns
                loading={loading}
              />

            </div>
          </div>
        )}

        {(showShareReferral || showLockedReferral) && customer?.referralCode ? (
          <>
            <ShareBizzReferralPanel
              email={session?.email ?? customer.email}
              referralCode={customer.referralCode}
              locked={showLockedReferral}
              lockReason={
                docsApproved
                  ? 'Referral opens after the waiting period for this account.'
                  : 'Unlocks after document verification is approved.'
              }
            />
            {showShareReferral && isFsp && session?.email ? <FspSharePanel email={session.email} /> : null}
          </>
        ) : null}
    </div>
  )
}
