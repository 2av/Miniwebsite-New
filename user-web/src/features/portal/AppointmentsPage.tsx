import { useQuery } from '@tanstack/react-query'
import { apiGet } from '@/shared/api/client'
import { useAuthSession } from '@/shared/auth/useAuthSession'
import { TablePagination, useClientPagination } from '@/components/table'
import { PortalPageHeader } from '@/components/layout/PortalPageHeader'

type AppointmentRow = {
  id: number
  cardName: string
  customerName: string
  mobile: string
  serviceName: string
  preferredDate: string
  preferredTime: string
  price: string
  status: string
  createdAt: string
}

function pick(o: Record<string, unknown>, camel: string, pascal: string) {
  return o[camel] ?? o[pascal]
}

function text(value: unknown, fallback = '—') {
  const raw = value == null ? '' : String(value).trim()
  return raw.length > 0 ? raw : fallback
}

function formatWhen(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value || '—'
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function normalize(raw: unknown): AppointmentRow {
  const row = (raw ?? {}) as Record<string, unknown>
  return {
    id: Number(pick(row, 'id', 'Id') ?? 0),
    cardName: text(pick(row, 'cardName', 'CardName') ?? pick(row, 'cardSlug', 'CardSlug')),
    customerName: text(pick(row, 'customerName', 'CustomerName')),
    mobile: text(pick(row, 'mobile', 'Mobile')),
    serviceName: text(pick(row, 'serviceName', 'ServiceName')),
    preferredDate: text(pick(row, 'preferredDate', 'PreferredDate')),
    preferredTime: text(pick(row, 'preferredTime', 'PreferredTime')),
    price: text(pick(row, 'price', 'Price')),
    status: text(pick(row, 'status', 'Status'), 'Requested'),
    createdAt: text(pick(row, 'createdAt', 'CreatedAt'), ''),
  }
}

export function AppointmentsPage() {
  const session = useAuthSession()
  const email = session?.email
  const query = useQuery({
    queryKey: ['portal-appointments', email],
    enabled: Boolean(email),
    staleTime: 15_000,
    queryFn: async () => {
      const raw = await apiGet<unknown[]>('/api/v1/portal/appointments', { email })
      return (Array.isArray(raw) ? raw : []).map(normalize)
    },
  })
  const rows = query.data ?? []
  const pager = useClientPagination(rows.length, { resetKey: session?.email ?? '' })
  const paged = pager.slice(rows)
  const error = query.error instanceof Error ? query.error.message : query.error ? 'Could not load appointments.' : null

  return (
    <div className="sb-dash">
      <PortalPageHeader title="Appointment" subtitle="Appointment requests from your public DB Profile." />
      {error ? <p className="text-danger">{error}</p> : null}
      {query.isLoading ? <p>Loading appointments…</p> : null}
      {!query.isLoading && rows.length === 0 ? <p>No appointment requests yet.</p> : null}
      {rows.length > 0 ? (
        <div className="table-responsive">
          <table className="table table-striped">
            <thead>
              <tr>
                <th>Requested</th>
                <th>Name</th>
                <th>Mobile</th>
                <th>Service</th>
                <th>Preferred Date</th>
                <th>Preferred Time</th>
                <th>Price</th>
                <th>Profile</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((row) => (
                <tr key={row.id}>
                  <td>{formatWhen(row.createdAt)}</td>
                  <td>{row.customerName}</td>
                  <td>{row.mobile}</td>
                  <td>{row.serviceName}</td>
                  <td>{row.preferredDate}</td>
                  <td>{row.preferredTime}</td>
                  <td>{row.price}</td>
                  <td>{row.cardName}</td>
                  <td>{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <TablePagination
        total={rows.length}
        page={pager.page}
        pageSize={pager.pageSize}
        onPageChange={pager.setPage}
        onPageSizeChange={pager.setPageSize}
      />
    </div>
  )
}
