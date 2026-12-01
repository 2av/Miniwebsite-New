import { useEffect, useState } from 'react'
import { apiGet, apiSend } from '@/shared/api/client'
import { useAuthSession } from '@/shared/auth/useAuthSession'
import { TablePagination, useClientPagination } from '@/components/table'
import { PortalPageHeader } from '@/components/layout/PortalPageHeader'

type TaxInvoiceRow = {
  invoiceId: number
  earningId: number
  invoiceNumber: string
  invoiceDate: string
  earningsPeriod: string
  payoutCycle: string
  financialYear: string
  netPayable: number
  status: string
}

function pick(o: Record<string, unknown>, camel: string, pascal: string) {
  return o[camel] ?? o[pascal]
}

function text(value: unknown, fallback = '—') {
  const raw = value == null ? '' : String(value).trim()
  return raw.length > 0 ? raw : fallback
}

const COLUMNS = [
  'Invoice No.',
  'Invoice Date',
  'Earnings Period',
  'Payout Cycle',
  'Financial Year',
  'Net Payable',
  'Status',
  'Actions',
] as const

function statusClass(status: string) {
  if (
    status === 'Paid Successfully'
    || status === 'Partner Approved'
    || status === 'Document Issued'
    || status === 'Final Approved'
    || status === 'Payout Scheduled'
    || status === 'Payment Processing'
  ) return 'bg-success'
  if (
    status === 'Correction Required'
    || status === 'Rejected'
    || status === 'Payment Failed'
    || status === 'Cancelled / Voided'
    || status === 'On Hold'
  ) return 'not-eligible'
  return 'bg-secondary'
}

function normalize(raw: unknown): TaxInvoiceRow {
  const row = (raw ?? {}) as Record<string, unknown>
  return {
    invoiceId: Number(pick(row, 'invoiceId', 'InvoiceId') ?? 0),
    earningId: Number(pick(row, 'earningId', 'EarningId') ?? 0),
    invoiceNumber: text(pick(row, 'invoiceNumber', 'InvoiceNumber')),
    invoiceDate: text(pick(row, 'invoiceDate', 'InvoiceDate')),
    earningsPeriod: text(pick(row, 'earningsPeriod', 'EarningsPeriod')),
    payoutCycle: text(pick(row, 'payoutCycle', 'PayoutCycle')),
    financialYear: text(pick(row, 'financialYear', 'FinancialYear')),
    netPayable: Number(pick(row, 'netPayable', 'NetPayable') ?? 0),
    status: text(pick(row, 'status', 'Status'), 'Pending'),
  }
}

export function TaxInvoicePage() {
  const session = useAuthSession()
  const [rows, setRows] = useState<TaxInvoiceRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [rejectFor, setRejectFor] = useState<number | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const pager = useClientPagination(rows.length, { resetKey: session?.email ?? '' })

  const email = session?.email

  useEffect(() => {
    if (!email) {
      setLoading(false)
      return
    }
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const raw = await apiGet<unknown[]>('/api/v1/portal/tax-invoices', { email })
        if (!cancelled) setRows((Array.isArray(raw) ? raw : []).map(normalize))
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load self invoices')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [email])

  async function accept(earningId: number) {
    if (!session?.email || earningId <= 0) return
    setBusyId(earningId)
    setNotice(null)
    try {
      const res = await apiSend(
        'post',
        `/api/v1/portal/payouts/${earningId}/accept?email=${encodeURIComponent(session.email)}`,
      )
      setNotice(res.message || 'Invoice approved. It is waiting for final finance approval.')
      const raw = await apiGet<unknown[]>('/api/v1/portal/tax-invoices', { email: session.email })
      setRows((Array.isArray(raw) ? raw : []).map(normalize))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept this invoice')
    } finally {
      setBusyId(null)
    }
  }

  async function reject(earningId: number) {
    if (!session?.email || earningId <= 0) return
    setBusyId(earningId)
    setNotice(null)
    try {
      const res = await apiSend(
        'post',
        `/api/v1/portal/payouts/${earningId}/reject?email=${encodeURIComponent(session.email)}`,
        { reason: rejectReason },
      )
      setNotice(res.message || 'Correction request sent.')
      setRejectFor(null)
      setRejectReason('')
      const raw = await apiGet<unknown[]>('/api/v1/portal/tax-invoices', { email: session.email })
      setRows((Array.isArray(raw) ? raw : []).map(normalize))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the correction request')
    } finally {
      setBusyId(null)
    }
  }

  const paged = pager.slice(rows)

  return (
    <>
      <PortalPageHeader
        title="Self Invoice"
        subtitle="Referral commission invoices for each payout period. Issued invoices cannot be edited."
      />
      {error && <div className="alert alert-danger">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}
      <div className="card mb-4 sb-dash-panel">
        <div className="card-body">
          <div className="table-responsive mw-table-scroll mw-table-scroll-wide mw-dashboard-table-wrap" id="dashboardTableWrap">
            <table id="ReferredUsers" className="display table mb-0" style={{ textAlign: 'center' }} aria-busy={loading || undefined}>
              <thead className="bg-secondary">
                <tr>
                  {COLUMNS.map((heading) => (
                    <th key={heading}>{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 6 }, (_, rowIndex) => (
                    <tr key={`skel-${rowIndex}`}>
                      {COLUMNS.map((heading, colIndex) => (
                        <td key={heading}>
                          <span className={`mw-skel mw-skel-${(rowIndex + colIndex) % 3}`} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={COLUMNS.length} className="text-center">
                      No referral commission invoices yet. An invoice is prepared after eligible sales are ready for a payout period.
                    </td>
                  </tr>
                ) : (
                  paged.map((row) => (
                    <tr key={row.invoiceId}>
                      <td>{row.invoiceNumber}</td>
                      <td>{row.invoiceDate}</td>
                      <td>{row.earningsPeriod}</td>
                      <td>{row.payoutCycle}</td>
                      <td>{row.financialYear}</td>
                      <td>₹ {row.netPayable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td>
                        <span className={statusClass(row.status)}>{row.status}</span>
                      </td>
                      <td>
                        <div className="mw-table-cell-inline">
                          {session?.email ? (
                            <a
                              className="btn btn-info btn-sm view_btn"
                              href={`/api/v1/portal/invoices/${row.invoiceId}/html?email=${encodeURIComponent(session.email)}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              View
                            </a>
                          ) : null}
                          {row.status === 'Awaiting Partner Approval' || row.status === 'Awaiting Partner Resubmission' ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={busyId === row.earningId}
                                onClick={() => void accept(row.earningId)}
                              >
                                {busyId === row.earningId ? 'Saving…' : 'Approve'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger"
                                disabled={busyId === row.earningId}
                                onClick={() => setRejectFor(row.earningId)}
                              >
                                Request correction
                              </button>
                              {rejectFor === row.earningId ? (
                                <>
                                  <input
                                    className="form-control form-control-sm"
                                    value={rejectReason}
                                    placeholder="Reason for the correction"
                                    onChange={(event) => setRejectReason(event.target.value)}
                                  />
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-danger"
                                    disabled={busyId === row.earningId || rejectReason.trim().length === 0}
                                    onClick={() => void reject(row.earningId)}
                                  >
                                    Send
                                  </button>
                                </>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            {!loading && pager.showPager ? (
              <TablePagination
                total={rows.length}
                page={pager.page}
                pageSize={pager.pageSize}
                onPageChange={pager.setPage}
                onPageSizeChange={pager.setPageSize}
              />
            ) : null}
          </div>
        </div>
      </div>
    </>
  )
}
