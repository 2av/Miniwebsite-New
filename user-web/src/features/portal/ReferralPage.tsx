import { useQuery } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { apiGet } from '@/shared/api/client'
import { useAuthSession } from '@/shared/auth/useAuthSession'
import { siteUrl } from '@/lib/utils'
import { TablePagination, useClientPagination } from '@/components/table'
import { PortalPageHeader } from '@/components/layout/PortalPageHeader'
import { ShareBizzReferralPanel } from '@/features/dashboard/ShareBizzReferralPanel'

type ReferredUser = {
  userId?: number | null
  referredUserId: string
  cardId?: number | null
  dbId: string
  dbIdIsLink: boolean
  email?: string | null
  name?: string | null
  phone?: string | null
  joinedOnDisplay: string
  dateCreatedDisplay: string
  expiryDateDisplay: string
  dbProfileStatus: string
  dbProfileStatusClass: string
  orderDescription: string
  commissionStatus: string
  commissionStatusClass: string
  commissionAmount: number
  totalPayableAmount: number
  partnerInvoiceId?: number | null
  partnerInvoiceApproval: string
  partnerInvoiceApprovalClass: string
  sbPayoutStatus: string
  sbPayoutStatusClass: string
}

type ReferralData = {
  pageTitle: string
  referralCode: string
  totalEarning: number
  eligibleCommission: number
  referralCount: number
  successfulReferrals: number
  pendingReferrals: number
  hasReferralSplit: boolean
  referredUsers: ReferredUser[]
}

const COLUMNS = [
  'Referred User ID',
  'DB ID',
  'User Email',
  'User Name',
  'User Number',
  'Joined On',
  'Date Created',
  'Expiry Date',
  'DB Profile Status',
  'Order Description',
  'Referrer Commission Status',
  'Commission Amt.',
  'Total Payable Amount',
  'Partner Invoice Details',
  'Partner Invoice Admin Approval',
  'SB Payout Status',
]

function pick(o: Record<string, unknown>, camel: string, pascal: string) {
  return o[camel] ?? o[pascal]
}

function text(value: unknown, fallback = '') {
  const raw = value == null ? '' : String(value)
  return raw.length > 0 ? raw : fallback
}

function normalizeUser(raw: unknown): ReferredUser {
  const r = (raw ?? {}) as Record<string, unknown>
  const invoiceId = Number(pick(r, 'partnerInvoiceId', 'PartnerInvoiceId') ?? 0)
  return {
    userId: (pick(r, 'userId', 'UserId') as number | null) ?? null,
    referredUserId: text(pick(r, 'referredUserId', 'ReferredUserId'), 'N/A'),
    cardId: (pick(r, 'cardId', 'CardId') as number | null) ?? null,
    dbId: text(pick(r, 'dbId', 'DbId'), 'N/A'),
    dbIdIsLink: Boolean(pick(r, 'dbIdIsLink', 'DbIdIsLink')),
    email: (pick(r, 'email', 'Email') as string | null) ?? null,
    name: (pick(r, 'name', 'Name') as string | null) ?? null,
    phone: (pick(r, 'phone', 'Phone') as string | null) ?? null,
    joinedOnDisplay: text(pick(r, 'joinedOnDisplay', 'JoinedOnDisplay'), '-'),
    dateCreatedDisplay: text(pick(r, 'dateCreatedDisplay', 'DateCreatedDisplay'), '-'),
    expiryDateDisplay: text(pick(r, 'expiryDateDisplay', 'ExpiryDateDisplay'), '-'),
    dbProfileStatus: text(pick(r, 'dbProfileStatus', 'DbProfileStatus'), '-'),
    dbProfileStatusClass: text(pick(r, 'dbProfileStatusClass', 'DbProfileStatusClass')),
    orderDescription: text(pick(r, 'orderDescription', 'OrderDescription'), '-'),
    commissionStatus: text(pick(r, 'commissionStatus', 'CommissionStatus'), 'Not Eligible'),
    commissionStatusClass: text(pick(r, 'commissionStatusClass', 'CommissionStatusClass'), 'not-eligible'),
    commissionAmount: Number(pick(r, 'commissionAmount', 'CommissionAmount') ?? 0),
    totalPayableAmount: Number(pick(r, 'totalPayableAmount', 'TotalPayableAmount') ?? 0),
    partnerInvoiceId: invoiceId > 0 ? invoiceId : null,
    partnerInvoiceApproval: text(pick(r, 'partnerInvoiceApproval', 'PartnerInvoiceApproval'), 'Pending'),
    partnerInvoiceApprovalClass: text(pick(r, 'partnerInvoiceApprovalClass', 'PartnerInvoiceApprovalClass'), 'bg-pending'),
    sbPayoutStatus: text(pick(r, 'sbPayoutStatus', 'SbPayoutStatus'), 'Pending'),
    sbPayoutStatusClass: text(pick(r, 'sbPayoutStatusClass', 'SbPayoutStatusClass'), 'bg-pending'),
  }
}

function normalize(raw: unknown): ReferralData {
  const o = (raw ?? {}) as Record<string, unknown>
  const users = ((pick(o, 'referredUsers', 'ReferredUsers') as unknown[]) || []) as unknown[]
  const hasEligible = Object.prototype.hasOwnProperty.call(o, 'eligibleCommission')
    || Object.prototype.hasOwnProperty.call(o, 'EligibleCommission')
  const hasReferralSplit = Object.prototype.hasOwnProperty.call(o, 'successfulReferrals')
    || Object.prototype.hasOwnProperty.call(o, 'SuccessfulReferrals')
  return {
    pageTitle: text(pick(o, 'pageTitle', 'PageTitle'), 'Referral Details'),
    referralCode: text(pick(o, 'referralCode', 'ReferralCode')),
    totalEarning: Number(pick(o, 'totalEarning', 'TotalEarning') ?? 0),
    eligibleCommission: hasEligible
      ? Number(pick(o, 'eligibleCommission', 'EligibleCommission') ?? 0)
      : Number(pick(o, 'totalEarning', 'TotalEarning') ?? 0),
    referralCount: Number(pick(o, 'referralCount', 'ReferralCount') ?? 0),
    successfulReferrals: Number(pick(o, 'successfulReferrals', 'SuccessfulReferrals') ?? 0),
    pendingReferrals: Number(pick(o, 'pendingReferrals', 'PendingReferrals') ?? 0),
    hasReferralSplit,
    referredUsers: users.map(normalizeUser),
  }
}

function referralTotals(data: ReferralData) {
  if (data.hasReferralSplit) {
    return {
      total: data.referralCount,
      successful: data.successfulReferrals,
      pending: data.pendingReferrals,
      commission: data.eligibleCommission,
    }
  }

  const registered = data.referredUsers.filter((row) => (row.userId ?? 0) > 0)
  const successful = registered.filter(
    (row) => row.commissionStatus === 'Eligible' || /^paid\b/i.test(row.sbPayoutStatus),
  ).length
  const commission = registered
    .filter((row) => row.commissionStatus === 'Eligible')
    .reduce((sum, row) => sum + row.commissionAmount, 0)
  return {
    total: registered.length,
    successful,
    pending: registered.length - successful,
    commission,
  }
}

function formatInr(n: number) {
  return Math.round(n).toLocaleString('en-IN')
}

function Status({ label, className }: { label: string; className: string }) {
  if (!label || label === '-') return <>-</>
  return <span className={className}>{label}</span>
}

export function ReferralPage({ title }: { title?: string } = {}) {
  const session = useAuthSession()
  const location = useLocation()
  const showShareReferral = location.pathname === '/referral'
  const prefixQuery = useQuery({
    queryKey: ['portal-me-prefix', session?.email],
    enabled: Boolean(session?.email) && !session?.rolePrefix,
    staleTime: 30_000,
    queryFn: async () => {
      const me = await apiGet<Record<string, unknown>>('/api/v1/portal/me', { email: session!.email })
      return String(me.rolePrefix ?? me.RolePrefix ?? '')
    },
  })
  const rolePrefix = session?.rolePrefix || prefixQuery.data || ''
  const prefixReady = Boolean(rolePrefix) || !prefixQuery.isFetching
  const query = useQuery({
    queryKey: ['portal-referral', session?.email],
    enabled: Boolean(session?.email),
    staleTime: 30_000,
    queryFn: async () => normalize(await apiGet<unknown>('/api/v1/portal/referral', { email: session!.email })),
  })
  const data = query.data ?? null
  const error = query.error instanceof Error ? query.error.message : query.error ? 'Failed to load' : null

  const pageTitle = title || data?.pageTitle || 'Referral Details'
  const referredUsers = data?.referredUsers ?? []
  const totals = data ? referralTotals(data) : null
  const pager = useClientPagination(referredUsers.length, {
    initialPageSize: 10,
    resetKey: session?.email ?? '',
  })
  const pagedUsers = pager.slice(referredUsers)

  return (
    <>
      <PortalPageHeader title={pageTitle} />

      {error ? (
        <div className="mw-alert mw-alert-danger" role="alert">
          <i className="fa fa-exclamation-circle mw-alert-icon" aria-hidden />
          <div className="mw-alert-body">{error}</div>
        </div>
      ) : null}

      {data ? (
        <div className="mw-card mb-4">
          <div className="mw-card-body">
            <div className="ref-stats">
              {[
                {
                  icon: 'fa-users',
                  tone: 'purple',
                  label: 'Total Referred',
                  value: String(totals?.total ?? 0),
                  title: 'Total users registered through your referral link or invitation.',
                },
                {
                  icon: 'fa-check',
                  tone: 'green',
                  label: 'Successful Referrals',
                  value: String(totals?.successful ?? 0),
                  title: 'Referred users who completed an eligible purchase with successful payment.',
                },
                {
                  icon: 'fa-clock-o',
                  tone: 'amber',
                  label: 'Pending Referrals',
                  value: String(totals?.pending ?? 0),
                  title: 'Referred users who have not yet completed an eligible purchase.',
                },
                {
                  icon: 'fa-database',
                  tone: 'purple',
                  label: 'Total Commission Earned',
                  value: `₹ ${formatInr(totals?.commission ?? 0)}`,
                  title: 'Total eligible referral commission calculated for successful sales.',
                },
              ].map((item) => (
                <div key={item.label} className="ref-stat" title={item.title}>
                  <span className={`ref-stat-icon is-${item.tone}`} aria-hidden="true">
                    <i className={`fa ${item.icon}`} />
                  </span>
                  <span>
                    <span className="ref-stat-label">{item.label}</span>
                    <strong>{item.value}</strong>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {showShareReferral && data?.referralCode && session?.email && prefixReady ? (
        <ShareBizzReferralPanel
          email={session.email}
          referralCode={data.referralCode}
          rolePrefix={rolePrefix}
        />
      ) : null}

      {data ? (
        <div className="mw-card mb-4">
          <div className="mw-card-body">
            <section>
              <h2 className="heading mw-section-title mb-4">Referred Users</h2>
              <div className="mw-table-scroll mw-table-scroll-xl">
                <table id="ReferredUsers" className="display table w-full mb-0">
                  <thead>
                    <tr>
                      {COLUMNS.map((heading) => (
                        <th className="text-center whitespace-nowrap" key={heading}>
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {referredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={COLUMNS.length} className="text-center">
                          No referrals found
                        </td>
                      </tr>
                    ) : (
                      pagedUsers.map((row, idx) => (
                        <tr key={`${row.email ?? 'u'}-${row.cardId ?? idx}-${idx}`}>
                          <td className="text-center whitespace-nowrap">{row.referredUserId}</td>
                          <td className="text-center whitespace-nowrap">
                            {row.dbIdIsLink && row.cardId ? (
                              <a
                                href={siteUrl(`n.php?n=${row.cardId}`)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mw-table-cell-inline text-primary hover:text-primary-dark !no-underline"
                              >
                                <i className="fa fa-eye" aria-hidden /> {row.dbId}
                              </a>
                            ) : (
                              row.dbId
                            )}
                          </td>
                          <td className="text-center">{row.email || 'N/A'}</td>
                          <td className="text-center">{row.name || 'Unknown'}</td>
                          <td className="text-center whitespace-nowrap">{row.phone || 'N/A'}</td>
                          <td className="text-center whitespace-nowrap">{row.joinedOnDisplay}</td>
                          <td className="text-center whitespace-nowrap">{row.dateCreatedDisplay}</td>
                          <td className="text-center whitespace-nowrap">{row.expiryDateDisplay}</td>
                          <td className="text-center">
                            <Status label={row.dbProfileStatus} className={row.dbProfileStatusClass} />
                          </td>
                          <td className="text-center">{row.orderDescription}</td>
                          <td className="text-center">
                            <Status label={row.commissionStatus} className={row.commissionStatusClass} />
                          </td>
                          <td className="text-center whitespace-nowrap">₹ {formatInr(row.commissionAmount)}</td>
                          <td className="text-center whitespace-nowrap">₹ {formatInr(row.totalPayableAmount)}</td>
                          <td className="text-center">
                            {row.partnerInvoiceId && session?.email ? (
                              <a
                                className="btn btn-sm btn-primary"
                                href={`/api/v1/portal/invoices/${row.partnerInvoiceId}/html?email=${encodeURIComponent(session.email)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                View
                              </a>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="text-center">
                            <Status label={row.partnerInvoiceApproval} className={row.partnerInvoiceApprovalClass} />
                          </td>
                          <td className="text-center">
                            <Status label={row.sbPayoutStatus} className={row.sbPayoutStatusClass} />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {referredUsers.length > 0 ? (
                <TablePagination
                  total={referredUsers.length}
                  page={pager.page}
                  pageSize={pager.pageSize}
                  onPageChange={pager.setPage}
                  onPageSizeChange={pager.setPageSize}
                />
              ) : null}
            </section>
          </div>
        </div>
      ) : !error ? (
        <p className="mw-helper-text">Loading…</p>
      ) : null}
    </>
  )
}
