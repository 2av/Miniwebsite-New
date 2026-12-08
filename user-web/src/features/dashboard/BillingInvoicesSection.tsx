import { useEffect, useState } from 'react'
import { apiGet } from '@/shared/api/client'
import { useAuthSession } from '@/shared/auth/useAuthSession'

type MembershipInvoice = {
  invoiceId: number
  year: number
  invoiceNumber: string
  invoiceDate: string
  planName: string
  amount: number
  status: string
}

type SelfInvoice = {
  invoiceId: number
  invoiceNumber: string
  invoiceDate: string
  earningsPeriod: string
  financialYear: string
  amount: number
  status: string
}

function pick(row: Record<string, unknown>, camel: string, pascal: string) {
  return row[camel] ?? row[pascal]
}

function text(value: unknown, fallback = '—') {
  const raw = value == null ? '' : String(value).trim()
  return raw.length > 0 ? raw : fallback
}

function money(value: number) {
  return `₹ ${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function statusClass(status: string) {
  if (status === 'Paid' || status === 'Paid Successfully' || status === 'Partner Approved' || status === 'Final Approved' || status === 'Payout Scheduled' || status === 'Payment Processing' || status === 'Document Issued')
    return 'bg-success'
  if (status === 'Failed' || status === 'Rejected' || status === 'Refunded' || status === 'Payment Failed' || status === 'Cancelled / Voided' || status === 'Correction Required' || status === 'On Hold')
    return 'not-eligible'
  return 'bg-secondary'
}

function downloadHref(invoiceId: number, email: string) {
  return `/api/v1/portal/invoices/${invoiceId}/html?email=${encodeURIComponent(email)}&download=true`
}

export function BillingInvoicesSection() {
  const session = useAuthSession()
  const email = session?.email ?? ''
  const [membership, setMembership] = useState<MembershipInvoice[]>([])
  const [selfInvoices, setSelfInvoices] = useState<SelfInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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
        const raw = await apiGet<Record<string, unknown>>('/api/v1/portal/billing-invoices', { email })
        const membershipRaw = (pick(raw, 'membership', 'Membership') as unknown[]) || []
        const selfRaw = (pick(raw, 'selfInvoices', 'SelfInvoices') as unknown[]) || []
        if (cancelled) return
        setMembership(
          membershipRaw.map((item) => {
            const row = (item ?? {}) as Record<string, unknown>
            return {
              invoiceId: Number(pick(row, 'invoiceId', 'InvoiceId') ?? 0),
              year: Number(pick(row, 'year', 'Year') ?? 0),
              invoiceNumber: text(pick(row, 'invoiceNumber', 'InvoiceNumber')),
              invoiceDate: text(pick(row, 'invoiceDate', 'InvoiceDate')),
              planName: text(pick(row, 'planName', 'PlanName')),
              amount: Number(pick(row, 'amount', 'Amount') ?? 0),
              status: text(pick(row, 'status', 'Status'), 'Pending'),
            }
          }),
        )
        setSelfInvoices(
          selfRaw.map((item) => {
            const row = (item ?? {}) as Record<string, unknown>
            return {
              invoiceId: Number(pick(row, 'invoiceId', 'InvoiceId') ?? 0),
              invoiceNumber: text(pick(row, 'invoiceNumber', 'InvoiceNumber')),
              invoiceDate: text(pick(row, 'invoiceDate', 'InvoiceDate')),
              earningsPeriod: text(pick(row, 'earningsPeriod', 'EarningsPeriod')),
              financialYear: text(pick(row, 'financialYear', 'FinancialYear')),
              amount: Number(pick(row, 'amount', 'Amount') ?? 0),
              status: text(pick(row, 'status', 'Status'), 'Pending'),
            }
          }),
        )
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load billing invoices')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [email])

  const years = [...new Set(membership.map((row) => row.year))].sort((a, b) => b - a)

  return (
    <div className="card mb-4 sb-dash-panel">
      <div className="card-body">
        <h2 className="h5 mb-1">Billing &amp; Invoices</h2>
        <p className="text-muted mb-3">Membership invoices for each year, and the invoices you raise through Self Invoice.</p>
        {error && <div className="alert alert-danger">{error}</div>}

        <h3 className="h6">Membership Invoices</h3>
        {loading ? (
          <p><span className="mw-skel mw-skel-2" /></p>
        ) : membership.length === 0 ? (
          <p className="text-muted">No membership invoices yet.</p>
        ) : (
          years.map((year) => (
            <div key={year} className="mb-3">
              <div className="fw-semibold mb-2">{year}</div>
              <div className="table-responsive">
                <table className="table table-bordered mb-0">
                  <thead className="bg-secondary">
                    <tr>
                      <th>Invoice No.</th>
                      <th>Invoice Date</th>
                      <th>Plan</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Bill</th>
                    </tr>
                  </thead>
                  <tbody>
                    {membership.filter((row) => row.year === year).map((row) => (
                      <tr key={row.invoiceId}>
                        <td>{row.invoiceNumber}</td>
                        <td>{row.invoiceDate}</td>
                        <td>{row.planName}</td>
                        <td>{money(row.amount)}</td>
                        <td><span className={statusClass(row.status)}>{row.status}</span></td>
                        <td>
                          {email ? (
                            <a className="btn btn-info btn-sm" href={downloadHref(row.invoiceId, email)}>
                              Download Bill
                            </a>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}

        <h3 className="h6 mt-4">Self Invoices</h3>
        {loading ? (
          <p><span className="mw-skel mw-skel-2" /></p>
        ) : selfInvoices.length === 0 ? (
          <p className="text-muted">No self invoices yet. Invoices you raise from Self Invoice appear here.</p>
        ) : (
          <div className="table-responsive">
            <table className="table table-bordered mb-0">
              <thead className="bg-secondary">
                <tr>
                  <th>Invoice No.</th>
                  <th>Invoice Date</th>
                  <th>Earnings Period</th>
                  <th>Financial Year</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Bill</th>
                </tr>
              </thead>
              <tbody>
                {selfInvoices.map((row) => (
                  <tr key={row.invoiceId}>
                    <td>{row.invoiceNumber}</td>
                    <td>{row.invoiceDate}</td>
                    <td>{row.earningsPeriod}</td>
                    <td>{row.financialYear}</td>
                    <td>{money(row.amount)}</td>
                    <td><span className={statusClass(row.status)}>{row.status}</span></td>
                    <td>
                      {email ? (
                        <a className="btn btn-info btn-sm" href={downloadHref(row.invoiceId, email)}>
                          Download Bill
                        </a>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
