import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  Download,
  IdCard,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldOff,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { badgeVariantFromTone } from '@/shared/lib/badgeTone'
import { listPageCount } from '@/shared/lib/listPage'
import { ListPager } from '@/shared/ui/ListPager'
import { fetchIdCardDetails, fetchIdCards, runIdCardAction, type IdCardDetails } from './api'
import { IdCardFront } from './IdCardFront'
import { makeQrDataUrl, renderIdCardPng } from './renderIdCard'
import './id-card.css'

const STATUS_OPTIONS = [
  { value: 'all', label: 'Status: All' },
  { value: 'Active', label: 'Active' },
  { value: 'Pending Review', label: 'Pending Review' },
  { value: 'InActive', label: 'InActive' },
]

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

function statusClass(status: string) {
  if (status === 'Active') return 'bg-emerald-50 text-emerald-700'
  if (status === 'Pending Review') return 'bg-amber-50 text-amber-700'
  return 'bg-rose-50 text-rose-700'
}

export function IdCardManagementPage() {
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [type, setType] = useState('all')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [qrUrl, setQrUrl] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const filters = useMemo(
    () => ({
      page,
      pageSize: 8,
      search: search || undefined,
      status: status === 'all' ? undefined : status,
      type: type === 'all' ? undefined : type,
    }),
    [page, search, status, type],
  )

  const listQuery = useQuery({
    queryKey: ['id-cards', filters],
    queryFn: () => fetchIdCards(filters),
  })

  const rows = listQuery.data?.rows ?? []
  const stats = listQuery.data?.stats
  const types = listQuery.data?.types ?? []
  const pages = listPageCount(listQuery.data)

  useEffect(() => {
    if (rows.length === 0) {
      setSelectedId(null)
      return
    }
    if (!selectedId || !rows.some((row) => row.userId === selectedId)) {
      setSelectedId(rows[0].userId)
    }
  }, [rows, selectedId])

  const detailsQuery = useQuery({
    queryKey: ['id-card-details', selectedId],
    queryFn: () => fetchIdCardDetails(selectedId!),
    enabled: selectedId != null,
  })

  const details = detailsQuery.data

  useEffect(() => {
    let cancelled = false
    if (!details?.verifyUrl) {
      setQrUrl(null)
      return
    }
    void makeQrDataUrl(details.verifyUrl).then((url) => {
      if (!cancelled) setQrUrl(url)
    })
    return () => {
      cancelled = true
    }
  }, [details?.verifyUrl])

  const actionMutation = useMutation({
    mutationFn: ({ userId, action }: { userId: number; action: string }) => runIdCardAction(userId, action),
    onSuccess: async (result) => {
      setNotice(result.message || 'ID card updated.')
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['id-cards'] }),
        qc.invalidateQueries({ queryKey: ['id-card-details', selectedId] }),
      ])
    },
    onError: (error) => {
      setNotice(error instanceof Error ? error.message : 'Could not update this ID card.')
    },
  })

  const runAction = (action: string) => {
    if (!selectedId) {
      setNotice('Select a partner first.')
      return
    }
    setNotice(null)
    actionMutation.mutate({ userId: selectedId, action })
  }

  const downloadCard = async (card: IdCardDetails) => {
    setDownloading(true)
    setNotice(null)
    try {
      const png = await renderIdCardPng({
        name: card.fullName,
        cardCode: card.cardCode,
        roleTitle: card.roleTitle,
        roleType: card.roleType,
        phone: card.phone || '',
        email: card.email,
        photoUrl: card.profileImageUrl,
        verifyUrl: card.verifyUrl,
      })
      const link = document.createElement('a')
      link.href = png
      link.download = `${card.cardCode}.png`
      link.click()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not download this ID card.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-4 overflow-auto">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] flex items-center gap-2 text-3xl font-semibold tracking-tight">
            <IdCard size={28} className="text-violet-600" />
            Identity Card Management
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Issue, approve, suspend and manage ShareBizz Identity Cards for FRP, FSP and FST users.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name, user ID, mobile or email..."
              className="w-[280px] pl-9"
            />
          </div>
          <Select value={type} onValueChange={(value) => { setType(value); setPage(1) }}>
            <SelectTrigger className="w-[150px]">
              <SelectValue placeholder="User Type: All" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">User Type: All</SelectItem>
              {types.map((item) => (
                <SelectItem key={item.prefix} value={item.prefix}>
                  {item.prefix}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={(value) => { setStatus(value); setPage(1) }}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Status: All" />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={() => runAction('issue')} disabled={!selectedId || actionMutation.isPending}>
            <Plus size={16} /> Issue ID Card
          </Button>
        </div>
      </div>

      {notice ? (
        <div className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-800">{notice}</div>
      ) : null}

      <div className="grid shrink-0 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Total ID Cards" value={stats?.total} />
        <StatCard label="Active" value={stats?.active} tone="ok" />
        <StatCard label="Pending Approval" value={stats?.pendingApproval} tone="warn" />
        <StatCard label="Suspended" value={stats?.inActive} tone="danger" />
        <StatCard label="Revoked" value={stats?.revoked} />
      </div>

      <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(260px,1.05fr)_minmax(280px,1.15fr)_minmax(280px,1fr)]">
        <Card className="min-h-0 overflow-hidden">
          <CardContent className="flex h-full min-h-0 flex-col gap-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Partner List (ID Card)</h2>
              <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">
                {listQuery.data?.totalCount ?? 0} Users
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr>
                    <th className="pb-2 font-medium">Name</th>
                    <th className="pb-2 font-medium">User Type</th>
                    <th className="pb-2 font-medium">ID Status</th>
                  </tr>
                </thead>
                <tbody>
                  {listQuery.isLoading ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-slate-500">Loading ID cards…</td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-slate-500">No ID card users found.</td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr
                        key={row.userId}
                        className={`cursor-pointer border-t border-slate-100 ${selectedId === row.userId ? 'bg-violet-50' : 'hover:bg-slate-50'}`}
                        onClick={() => setSelectedId(row.userId)}
                      >
                        <td className="py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-violet-100 text-xs font-semibold text-violet-700">
                              {row.profileImageUrl ? (
                                <img src={row.profileImageUrl} alt="" className="h-full w-full object-cover" />
                              ) : (
                                initials(row.name)
                              )}
                            </span>
                            <span className="font-medium">{row.name}</span>
                          </div>
                        </td>
                        <td className="py-2.5">
                          <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-xs font-semibold text-violet-700">
                            {row.typePrefix}
                          </span>
                        </td>
                        <td className="py-2.5">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusClass(row.status)}`}>
                            {row.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <ListPager
              summary={`Page ${page} of ${pages}`}
              previousLabel="Previous"
              previousDisabled={page <= 1}
              nextDisabled={page >= pages}
              onPrevious={() => setPage((p) => Math.max(1, p - 1))}
              onNext={() => setPage((p) => p + 1)}
            />
          </CardContent>
        </Card>

        <Card className="min-h-0 overflow-auto">
          <CardContent className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Partner ID Details</h2>
              {details ? <Badge variant={badgeVariantFromTone(details.statusTone)}>{details.status}</Badge> : null}
            </div>
            {!details ? (
              <p className="py-10 text-center text-sm text-slate-500">
                {detailsQuery.isLoading ? 'Loading details…' : 'Select a partner to view ID card details.'}
              </p>
            ) : (
              <dl className="space-y-2 text-sm">
                <DetailRow label="Full Name" value={details.fullName} />
                <DetailRow label="User Type" value={details.userType} />
                <DetailRow label="Official Contact No." value={details.phone || '—'} />
                <DetailRow label="Official Email ID" value={details.email} />
                <DetailRow label="Website URL" value={details.websiteUrl} />
                <DetailRow
                  label="Document Verification"
                  value={details.documentVerification}
                  valueClass={details.documentVerification === 'Approved' ? 'text-emerald-700' : undefined}
                />
                <div className="flex items-start justify-between gap-3 border-t border-slate-100 pt-2">
                  <dt className="text-slate-500">Policy Acceptance</dt>
                  <dd className="text-right">
                    <span className={details.policyAcceptance === 'Accepted' ? 'font-medium text-emerald-700' : ''}>
                      {details.policyAcceptance}
                    </span>
                    <a href="/idcard/ShareBizz-ID-Card-Policy.pdf" className="ml-2 text-violet-600 hover:underline" target="_blank" rel="noreferrer">
                      View Record
                    </a>
                  </dd>
                </div>
                <DetailRow label="Policy Version" value={details.policyVersion || 'v1.0'} />
                <DetailRow label="Accepted On" value={details.acceptedOnDisplay || '—'} />
                <DetailRow label="IP Address" value={details.ipAddress || '—'} />
              </dl>
            )}
          </CardContent>
        </Card>

        <div className="flex min-h-0 flex-col gap-3 overflow-auto">
          <Card>
            <CardContent className="p-4">
              <h2 className="mb-3 text-sm font-semibold">IDENTITY CARD</h2>
              {details ? (
                <IdCardFront
                  name={details.fullName}
                  cardCode={details.cardCode}
                  roleTitle={details.roleTitle}
                  roleType={details.roleType}
                  phone={details.phone || ''}
                  email={details.email}
                  photoUrl={details.profileImageUrl}
                  qrUrl={qrUrl}
                />
              ) : (
                <p className="py-10 text-center text-sm text-slate-500">Select a partner to preview the ID card.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-4">
              <h2 className="text-sm font-semibold">ID Card Actions</h2>
              <div className="grid grid-cols-3 gap-2">
                <Button variant="outline" className="border-emerald-200 text-emerald-700" onClick={() => runAction('activate')} disabled={!details || actionMutation.isPending}>
                  <CheckCircle2 size={14} /> Approve / Activate
                </Button>
                <Button variant="outline" className="border-amber-200 text-amber-700" onClick={() => runAction('suspend')} disabled={!details || actionMutation.isPending}>
                  <PauseCircle size={14} /> Suspend
                </Button>
                <Button variant="outline" className="border-rose-200 text-rose-700" onClick={() => runAction('revoke')} disabled={!details || actionMutation.isPending}>
                  <ShieldOff size={14} /> Revoke
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => runAction('reissue')} disabled={!details || actionMutation.isPending}>
                  <RefreshCw size={14} /> Reissue ID Card
                </Button>
                <Button variant="outline" onClick={() => details && void downloadCard(details)} disabled={!details || downloading}>
                  <Download size={14} /> Download ID Card
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Activity & ID History</h2>
              </div>
              <ol className="space-y-3">
                {(details?.history ?? []).map((item) => (
                  <li key={`${item.title}-${item.atDisplay}`} className="flex gap-2 text-sm">
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" />
                    <div>
                      <div className="font-medium">{item.title}</div>
                      <div className="text-xs text-slate-500">
                        {item.detail}
                        {item.atDisplay ? ` · ${item.atDisplay}` : ''}
                      </div>
                    </div>
                  </li>
                ))}
                {!details ? <li className="text-sm text-slate-500">History appears after you select a partner.</li> : null}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function StatCard({ label, value, tone }: { label: string; value?: number; tone?: 'ok' | 'warn' | 'danger' }) {
  const color =
    tone === 'ok' ? 'text-emerald-600' : tone === 'warn' ? 'text-amber-600' : tone === 'danger' ? 'text-rose-600' : 'text-violet-600'
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <span className={`flex h-10 w-10 items-center justify-center rounded-full bg-slate-50 ${color}`}>
          <IdCard size={18} />
        </span>
        <div>
          <div className="text-xs text-slate-500">{label}</div>
          <div className="text-2xl font-semibold tracking-tight">{value ?? '—'}</div>
        </div>
      </CardContent>
    </Card>
  )
}

function DetailRow({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-t border-slate-100 pt-2 first:border-t-0 first:pt-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className={`text-right font-medium ${valueClass ?? ''}`}>{value}</dd>
    </div>
  )
}
