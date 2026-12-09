import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { apiGet, apiSend, ApiError } from '@/shared/api/client'
import { useAuthSession } from '@/shared/auth/useAuthSession'
import { siteUrl } from '@/lib/utils'
import { TablePagination, useClientPagination } from '@/components/table'
import { PortalPageHeader } from '@/components/layout/PortalPageHeader'
import { startRegistration } from '@/features/registration/api'
import { CustomerFollowupModal } from '@/features/portal/CustomerFollowupModal'
import { CustomerFormModal } from '@/features/portal/CustomerFormModal'
import { CustomerShareModal } from '@/features/portal/CustomerShareModal'
import {
  CUSTOMER_SOURCE,
  CUSTOMER_STATUS,
  EMPTY_FORM,
  TEAM_SOURCE,
  TEAM_STATUS,
  dash,
  loadWaTemplates,
  normalizePage,
  pick,
  saveWaTemplates,
  seedWaTemplates,
  type CustomerForm,
  type CustomerRow,
  type FollowupRow,
  type PageData,
  type WaContext,
  type WaTemplatesStore,
} from '@/features/portal/customerManagerModel'


export function CustomerManagerPage() {
  const session = useAuthSession()
  const queryClient = useQueryClient()
  const email = session?.email
  const isFranchise = (session?.rolePrefix || '').toUpperCase() === 'FRP' || session?.role === 'FRANCHISEE'
  const [accountOpen, setAccountOpen] = useState(false)
  const [accountForm, setAccountForm] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '' })
  const [accountMsg, setAccountMsg] = useState<string | null>(null)
  const [page, setPage] = useState<PageData | null>(null)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [editId, setEditId] = useState<number | null>(null)
  const [form, setForm] = useState<CustomerForm>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  const [followupOpen, setFollowupOpen] = useState(false)
  const [followupCustomer, setFollowupCustomer] = useState<CustomerRow | null>(null)
  const [followups, setFollowups] = useState<FollowupRow[]>([])
  const [fuForm, setFuForm] = useState({
    followupDatetime: '',
    followupMethod: 'Call',
    followupStatus: 'Followup required',
    followupComments: '',
  })

  const [shareOpen, setShareOpen] = useState(false)
  const [shareCustomer, setShareCustomer] = useState<CustomerRow | null>(null)
  const [shareMsg, setShareMsg] = useState('')
  const [shareContext, setShareContext] = useState<WaContext>('whatsapp')
  const [waTemplates, setWaTemplates] = useState<WaTemplatesStore>(() => seedWaTemplates())
  const [selectedTemplateId, setSelectedTemplateId] = useState('default')
  const [templateNotice, setTemplateNotice] = useState<string | null>(null)

  const isTeam = page?.variant === 'team'
  const showApproached = Boolean(page?.showApproachedFor)
  const identityLocked = isTeam && editId != null
  const customers = page?.customers ?? []
  const pager = useClientPagination(customers.length, {
    resetKey: `${session?.email ?? ''}:${search}:${page?.variant ?? ''}`,
  })
  const pagedCustomers = pager.slice(customers)
  const followupPager = useClientPagination(followups.length, {
    resetKey: followupCustomer?.id ?? 0,
  })
  const pagedFollowups = followupPager.slice(followups)

  const customersQuery = useQuery({
    queryKey: ['portal-customers', email, search],
    enabled: Boolean(email),
    staleTime: 30_000,
    queryFn: async () => {
      const raw = await apiGet<unknown>('/api/v1/portal/customers', {
        email,
        ...(search.trim() ? { search: search.trim() } : {}),
      })
      return normalizePage(raw)
    },
  })

  useEffect(() => {
    if (customersQuery.data) setPage(customersQuery.data)
  }, [customersQuery.data])

  const loadError = customersQuery.isFetching
    ? null
    : customersQuery.error instanceof Error
      ? customersQuery.error.message
      : customersQuery.error
        ? 'Failed to load customers'
        : null
  const shownError = error || loadError

  async function reloadCustomers() {
    setError(null)
    await queryClient.invalidateQueries({ queryKey: ['portal-customers', email] })
  }

  function openAdd() {
    setEditId(null)
    setForm({
      ...EMPTY_FORM,
      labelTag: isTeam ? '' : 'Regular',
      status: 'Followup required',
      source: 'Direct',
    })
    setExpanded(false)
    setModalOpen(true)
  }

  function openEdit(c: CustomerRow) {
    setEditId(c.id)
    setForm({
      customerName: c.customerName,
      phoneNumber: c.phoneNumber,
      labelTag: c.labelTag || 'Regular',
      source: c.source || 'Direct',
      status: c.status || 'Followup required',
      emailId: c.emailId || '',
      companyName: c.companyName || '',
      website: c.website || '',
      addressLine1: c.addressLine1 || '',
      areaCity: c.areaCity || '',
      comments: c.comments || '',
      businessType: c.businessType || '',
      approachedFor: c.approachedFor || '',
      followupMethod: c.followupMethod || '',
    })
    setExpanded(true)
    setModalOpen(true)
  }

  async function saveCustomer(e: React.FormEvent) {
    e.preventDefault()
    if (!session?.email) return
    setSaving(true)
    setMsg(null)
    setError(null)
    try {
      const res = await apiSend('post', '/api/v1/portal/customers', {
        ownerEmail: session.email,
        id: editId,
        ...form,
      })
      setMsg(res.message || 'Customer saved.')
      setModalOpen(false)
      await reloadCustomers()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: number) {
    if (!session?.email || !confirm('Are you sure you want to delete this customer?')) return
    setError(null)
    setMsg(null)
    try {
      await apiSend('delete', `/api/v1/portal/customers/${id}?email=${encodeURIComponent(session.email)}`)
      setMsg('Customer deleted.')
      await reloadCustomers()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed')
    }
  }

  async function openFollowup(c: CustomerRow) {
    if (!session?.email) return
    setFollowupCustomer(c)
    setFuForm({
      followupDatetime: '',
      followupMethod: 'Call',
      followupStatus: 'Followup required',
      followupComments: '',
    })
    setFollowupOpen(true)
    try {
      const raw = await apiGet<unknown[]>(`/api/v1/portal/customers/${c.id}/followups`, {
        email: session.email,
      })
      const list = Array.isArray(raw) ? raw : []
      setFollowups(
        list.map((x) => {
          const r = (x ?? {}) as Record<string, unknown>
          return {
            id: Number(pick(r, 'id', 'Id') ?? 0),
            followupDatetimeDisplay: (pick(r, 'followupDatetimeDisplay', 'FollowupDatetimeDisplay') as string) ?? null,
            followupMethod: String(pick(r, 'followupMethod', 'FollowupMethod') ?? ''),
            followupStatus: String(pick(r, 'followupStatus', 'FollowupStatus') ?? ''),
            comments: (pick(r, 'comments', 'Comments') as string) ?? null,
          }
        }),
      )
    } catch {
      setFollowups([])
    }
  }

  async function saveFollowup(e: React.FormEvent) {
    e.preventDefault()
    if (!session?.email || !followupCustomer) return
    try {
      const res = await apiSend('post', '/api/v1/portal/customers/followups', {
        ownerEmail: session.email,
        customerId: followupCustomer.id,
        ...fuForm,
      })
      setMsg(res.message || 'Followup added.')
      setFollowupOpen(false)
      await reloadCustomers()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Followup failed')
    }
  }

  function openShare(c: CustomerRow, mode: 'wa' | 'offer') {
    const ctx: WaContext = mode === 'offer' ? 'share_offer' : 'whatsapp'
    const store = loadWaTemplates(page?.ownerUserId || 0)
    const allowed = ['default', 'custom_1', 'custom_2', 'custom_3']
    let pickId = store.defaultId
    if (!pickId || !allowed.includes(pickId)) pickId = 'default'
    const text =
      pickId === 'default'
        ? store.defaults[ctx]
        : store.customs.find((x) => x.id === pickId)?.text || store.defaults[ctx]

    setShareContext(ctx)
    setWaTemplates(store)
    setSelectedTemplateId(pickId)
    setShareMsg(text)
    setTemplateNotice(null)
    setShareCustomer(c)
    setShareOpen(true)
  }

  function selectTemplate(id: string) {
    setSelectedTemplateId(id)
    const text =
      id === 'default'
        ? waTemplates.defaults[shareContext]
        : waTemplates.customs.find((x) => x.id === id)?.text || ''
    setShareMsg(text)
  }

  function saveSelectedTemplate() {
    const next: WaTemplatesStore = {
      ...waTemplates,
      defaults: { ...waTemplates.defaults },
      customs: waTemplates.customs.map((c) => ({ ...c })),
    }
    if (selectedTemplateId === 'default') {
      next.defaults[shareContext] = shareMsg
    } else {
      const target = next.customs.find((x) => x.id === selectedTemplateId)
      if (!target) return
      target.text = shareMsg
    }
    setWaTemplates(next)
    saveWaTemplates(page?.ownerUserId || 0, next)
    setTemplateNotice('Template saved.')
  }

  function saveAsDefaultTemplate() {
    const next = { ...waTemplates, defaultId: selectedTemplateId || 'default' }
    setWaTemplates(next)
    saveWaTemplates(page?.ownerUserId || 0, next)
    setTemplateNotice('Default template updated.')
  }

  function sendWhatsApp() {
    if (!session?.email || !shareCustomer) return
    const digits = shareCustomer.phoneNumber.replace(/\D/g, '')
    if (!digits) {
      setError('Phone number missing.')
      return
    }
    const text = shareMsg
      .replaceAll('[Customer Name]', shareCustomer.customerName || 'Customer')
      .replaceAll('[Business Name]', 'Our Business')
      .replaceAll('[Area, City]', 'your area')
      .replaceAll('[ShareBizz Link]', siteUrl(''))
      .replaceAll('[MiniWebsite Link]', siteUrl(''))

    // Open during the click event so browsers do not block the WhatsApp tab.
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
    setShareOpen(false)

    void apiSend(
      'post',
      `/api/v1/portal/customers/${shareCustomer.id}/last-shared?email=${encodeURIComponent(session.email)}`,
    )
      .then(() => queryClient.invalidateQueries({ queryKey: ['portal-customers', email] }))
      .catch(() => {
        // Sharing already succeeded; a tracking failure should not interrupt it.
      })
  }

  const waTemplateRows = useMemo(() => {
    return [
      {
        id: 'default',
        name: 'Default Message',
        text: waTemplates.defaults[shareContext],
      },
      ...waTemplates.customs.map((c) => ({
        id: c.id,
        name: c.name,
        text: c.text,
      })),
    ]
  }, [waTemplates, shareContext])

  const sourceOpts = isTeam ? TEAM_SOURCE : CUSTOMER_SOURCE
  const statusOpts = isTeam ? TEAM_STATUS : CUSTOMER_STATUS

  const columns = useMemo(() => {
    if (isTeam) {
      const cols = [
        'SN',
        'Date Added',
        'Customer Name',
        'Phone Number',
        'Business Type',
        ...(showApproached ? ['Approached For'] : []),
        'Follow-up Method',
        'Status',
        'Source',
        'Email ID',
        'Company Name',
        'Website',
        'Address',
        'Last updated',
        'Comment',
        'Action',
      ]
      return cols
    }
    return [
      'SN',
      'Date Added',
      'Customer Name',
      'Phone Number',
      'Label',
      'Source',
      'Status',
      'Comment',
      'Email ID',
      'Company Name',
      'Website',
      'Address',
      'Last shared',
      'Action',
      'Manage',
    ]
  }, [isTeam, showApproached])

  return (
    <>
      <PortalPageHeader title="Customer Manager" />

      {shownError ? (
        <div className="mw-alert mw-alert-danger mb-3" role="alert">
          <i className="fa fa-exclamation-circle mw-alert-icon" aria-hidden />
          <div className="mw-alert-body">{shownError}</div>
        </div>
      ) : null}
      {msg ? (
        <div className="mw-alert mw-alert-success mb-3" role="alert">
          <i className="fa fa-check-circle mw-alert-icon" aria-hidden />
          <div className="mw-alert-body">{msg}</div>
        </div>
      ) : null}

      <div className="card mb-4">
        <div className="card-body">
          <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
            <button type="button" className="mw-btn mw-btn-accent" onClick={openAdd}>
              <i className="fa fa-plus" aria-hidden /> Add Customer
            </button>
            {isFranchise ? (
              <button type="button" className="mw-btn" onClick={() => setAccountOpen((open) => !open)}>
                Create Account
              </button>
            ) : null}
            <form
              id="customerTrackerSearchForm"
              className="d-flex flex-wrap align-items-center gap-2 flex-grow-1"
              onSubmit={(e) => {
                e.preventDefault()
                setError(null)
                setSearch(searchInput)
              }}
            >
              <div className="tracker-search-input-wrap">
                <input
                  className="form-control"
                  placeholder="Search customers…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
                {searchInput ? (
                  <button
                    type="button"
                    className="tracker-search-input-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchInput('')
                      setError(null)
                      setSearch('')
                    }}
                  >
                    <i className="fa fa-times" aria-hidden />
                  </button>
                ) : null}
              </div>
              <button type="submit" className="mw-btn mw-btn-secondary">
                Search
              </button>
            </form>
          </div>
          {accountOpen && isFranchise ? (
            <form
              className="d-flex flex-wrap gap-2 mb-3"
              onSubmit={(e) => {
                e.preventDefault()
                if (!session?.email) return
                void (async () => {
                  try {
                    const me = await apiGet<Record<string, unknown>>('/api/v1/portal/me', { email: session.email })
                    const code = String(me.referralCode ?? me.ReferralCode ?? '')
                    const res = await startRegistration('franchisee', {
                      ...accountForm,
                      referralCode: code || null,
                    })
                    setAccountMsg(res.message || 'OTP sent. They can verify it to finish Create Account.')
                    setAccountOpen(false)
                  } catch (err) {
                    setAccountMsg(err instanceof ApiError ? err.message : 'Could not start Create Account.')
                  }
                })()
              }}
            >
              <input className="form-control" placeholder="First name" value={accountForm.firstName} onChange={(e) => setAccountForm((f) => ({ ...f, firstName: e.target.value }))} required />
              <input className="form-control" placeholder="Last name" value={accountForm.lastName} onChange={(e) => setAccountForm((f) => ({ ...f, lastName: e.target.value }))} />
              <input className="form-control" placeholder="Email" type="email" value={accountForm.email} onChange={(e) => setAccountForm((f) => ({ ...f, email: e.target.value }))} required />
              <input className="form-control" placeholder="Phone" value={accountForm.phone} onChange={(e) => setAccountForm((f) => ({ ...f, phone: e.target.value }))} required />
              <input className="form-control" placeholder="Password" type="password" value={accountForm.password} onChange={(e) => setAccountForm((f) => ({ ...f, password: e.target.value }))} required />
              <button type="submit" className="mw-btn mw-btn-accent">Send OTP</button>
            </form>
          ) : null}
          {accountMsg ? <p className="mb-3">{accountMsg}</p> : null}

          <div className="ManageUsers">
            <h4 className="heading">Customers: </h4>
            <div id="customerTrackerTableWrap" className="table-responsive">
              <table id="customerTrackerTable" className="display table mb-0">
                <thead className="bg-secondary">
                  <tr>
                    {columns.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
              <tbody>
                {!page || customers.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length} className="text-center">
                      No customers found.
                    </td>
                  </tr>
                ) : (
                  pagedCustomers.map((c, i) => (
                    <tr key={c.id}>
                      <td>{(pager.page - 1) * pager.pageSize + i + 1}</td>
                      <td>{dash(c.createdDisplay)}</td>
                      <td>{c.customerName}</td>
                      <td>{c.phoneNumber}</td>
                      {isTeam ? (
                        <>
                          <td>{dash(c.businessType)}</td>
                          {showApproached ? <td>{dash(c.approachedFor)}</td> : null}
                          <td>{dash(c.followupMethod)}</td>
                          <td>{dash(c.status)}</td>
                          <td>{dash(c.source)}</td>
                          <td>{dash(c.emailId)}</td>
                          <td>{dash(c.companyName)}</td>
                          <td>{dash(c.website)}</td>
                          <td>{dash(c.addressDisplay)}</td>
                          <td>{dash(c.lastUpdatedDisplay)}</td>
                          <td className="ct-table-comment">{dash(c.comments)}</td>
                          <td className="ct-cell-action">
                            <button type="button" className="btn btn-sm btn-info me-1" title="Edit" onClick={() => openEdit(c)}>
                              <i className="fa fa-pen" aria-hidden />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-warning"
                              title="Add/View Followup"
                              onClick={() => void openFollowup(c)}
                            >
                              <i className="fa fa-clock" aria-hidden />
                            </button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td>{c.labelTag || 'Regular'}</td>
                          <td>{dash(c.source)}</td>
                          <td>{dash(c.status)}</td>
                          <td className="ct-table-comment">{dash(c.comments)}</td>
                          <td>{dash(c.emailId)}</td>
                          <td>{dash(c.companyName)}</td>
                          <td>{dash(c.website)}</td>
                          <td>{dash(c.addressDisplay)}</td>
                          <td>{dash(c.lastSharedDisplay)}</td>
                          <td className="ct-cell-action">
                            <a
                              className={`btn btn-sm btn-outline-secondary me-1${c.phoneNumber ? '' : ' disabled'}`}
                              href={c.phoneNumber ? `tel:${c.phoneNumber}` : undefined}
                              aria-disabled={!c.phoneNumber}
                              title={c.phoneNumber ? `Call ${c.customerName}` : 'Phone number missing'}
                            >
                              <i className="fa fa-phone" aria-hidden />
                            </a>
                            <button
                              type="button"
                              className="btn btn-sm btn-success me-1"
                              title="WhatsApp"
                              disabled={!c.phoneNumber}
                              onClick={() => openShare(c, 'wa')}
                            >
                              <i className="fa-brands fa-whatsapp" aria-hidden />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-warning"
                              title="Share Offer"
                              disabled={!c.phoneNumber}
                              onClick={() => openShare(c, 'offer')}
                            >
                              <i className="fa fa-gift" aria-hidden />
                            </button>
                          </td>
                          <td className="ct-cell-action">
                            <button type="button" className="btn btn-sm btn-info me-1" title="Edit" onClick={() => openEdit(c)}>
                              <i className="fa fa-pen" aria-hidden />
                            </button>
                            <button type="button" className="btn btn-sm btn-danger" title="Delete" onClick={() => void remove(c.id)}>
                              <i className="fa fa-trash" aria-hidden />
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            {pager.showPager ? (
              <TablePagination
                total={customers.length}
                page={pager.page}
                pageSize={pager.pageSize}
                onPageChange={pager.setPage}
                onPageSizeChange={pager.setPageSize}
              />
            ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Add / Edit modal */}
      {modalOpen ? (
      <CustomerFormModal
        open={modalOpen}
        expanded={expanded}
        setExpanded={setExpanded}
        setModalOpen={setModalOpen}
        editId={editId}
        saveCustomer={saveCustomer}
        form={form}
        setForm={setForm}
        identityLocked={identityLocked}
        isTeam={isTeam}
        page={page}
        showApproached={showApproached}
        statusOpts={statusOpts}
        sourceOpts={sourceOpts}
        saving={saving}
      />
      ) : null}
      <CustomerFollowupModal
        setFollowupOpen={setFollowupOpen}
        followupCustomer={followupOpen ? followupCustomer : null}
        saveFollowup={saveFollowup}
        fuForm={fuForm}
        setFuForm={setFuForm}
        followups={followups}
        pagedFollowups={pagedFollowups}
        followupPager={followupPager}
      />
      <CustomerShareModal
        setShareOpen={setShareOpen}
        shareContext={shareContext}
        shareMsg={shareMsg}
        setShareMsg={setShareMsg}
        templateNotice={templateNotice}
        waTemplateRows={waTemplateRows}
        selectedTemplateId={selectedTemplateId}
        waTemplates={waTemplates}
        selectTemplate={selectTemplate}
        sendWhatsApp={sendWhatsApp}
        saveSelectedTemplate={saveSelectedTemplate}
        saveAsDefaultTemplate={saveAsDefaultTemplate}
        open={shareOpen && shareCustomer != null}
      />
    </>
  )
}

export function CustomerTrackerRedirectPage() {
  return (
    <div className="mw-alert mw-alert-info">
      Customer Tracker has moved to <Link to="/customer-manager">Customer Manager</Link>.
    </div>
  )
}

export function GrowWithMwPage() {
  return (
    <>
      <PortalPageHeader title="Grow with MW" />
      <div className="mw-card">
        <div className="mw-card-body">
          <p>Documentation hub is available on the live site while the public docs API is finalized.</p>
          <a className="mw-btn mw-btn-accent" href={siteUrl('user/grow-with-mw/')}>
            Open Grow with MW
          </a>
          <Link className="btn btn-link" to="/docs">
            Public docs
          </Link>
        </div>
      </div>
    </>
  )
}
