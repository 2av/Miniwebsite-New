import { useQuery, useQueryClient } from '@tanstack/react-query'
import { IndianRupee, Info, RefreshCw, Repeat, Search, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  fetchGenerateInvoicePreview,
  fetchManageReferrals,
  generateReferralInvoices,
  type GenerateInvoicePreview,
} from '@/features/manage-referrals/api'
import { fetchDashboardDetails } from '@/features/manage-users/api'
import type { ManageReferralRow } from '@/shared/types/api'
import { ApiError } from '@/shared/api/client'
import { badgeVariantFromTone } from '@/shared/lib/badgeTone'
import { openInvoiceById } from '@/shared/lib/invoiceDownload'
import { FiltersButton, FiltersDrawer } from '@/shared/ui/FiltersDrawer'
import { useToast } from '@/shared/ui/Toast'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Checkbox } from '@/components/ui/checkbox'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TableSkeleton, TableSkeletonRows } from '@/components/ui/table-skeleton'

function formatMoney(n: number) {
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

const COLUMNS = [
  'User ID',
  'User Email',
  'User Dashboard',
  'Referred User',
  'Referred User Dashboard',
  'Order Description',
  'Total Amount',
  'Documents Status',
  'Total Payable Amount',
  'Invoice & Payout Status',
]

export function ReferralCommissionsPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [dashboardEmail, setDashboardEmail] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [preview, setPreview] = useState<GenerateInvoicePreview | null>(null)
  const [selectedIds, setSelectedIds] = useState<number[]>([])

  useEffect(() => {
    const t = window.setTimeout(() => {
      const next = searchInput.trim()
      setSearch((prev) => {
        if (prev === next) return prev
        setPage(1)
        return next
      })
    }, 350)
    return () => window.clearTimeout(t)
  }, [searchInput])

  const filters = useMemo(() => ({ page, pageSize: 10, search: search || undefined }), [page, search])
  const listQuery = useQuery({
    queryKey: ['referral-commissions', filters],
    queryFn: () => fetchManageReferrals(filters),
  })
  const dashboardQuery = useQuery({
    queryKey: ['dashboard-details', dashboardEmail],
    queryFn: () => fetchDashboardDetails(dashboardEmail!),
    enabled: !!dashboardEmail,
  })
  const data = listQuery.data
  const rows = data?.referrals ?? []
  const pages = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1
  const hasSearch = Boolean(searchInput.trim())

  const openGeneratePreview = async () => {
    setPreviewOpen(true)
    setPreviewLoading(true)
    setPreview(null)
    setSelectedIds([])
    try {
      const next = await fetchGenerateInvoicePreview()
      setPreview(next)
      setSelectedIds(next.lines.map((line) => line.referralId))
    } catch (e) {
      setPreviewOpen(false)
      toast.push(e instanceof ApiError ? e.message : 'Could not prepare the invoice summary', 'error')
    } finally {
      setPreviewLoading(false)
    }
  }

  const selectedLines = useMemo(
    () => preview?.lines.filter((line) => selectedIds.includes(line.referralId)) ?? [],
    [preview, selectedIds],
  )
  const selectedPartners = useMemo(
    () => new Set(selectedLines.map((line) => line.partnerEmail.toLowerCase())).size,
    [selectedLines],
  )
  const repeatedPartners = useMemo(() => {
    const counts = new Map<string, number>()
    for (const line of preview?.lines ?? []) {
      const key = line.partnerEmail.toLowerCase()
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }, [preview])

  const toggleInvoiceLine = (referralId: number, checked: boolean) => {
    setSelectedIds((current) =>
      checked ? [...current, referralId] : current.filter((id) => id !== referralId),
    )
  }

  const generateInvoices = async () => {
    if (selectedIds.length === 0) return toast.push('Select at least one partner', 'error')
    setGenerating(true)
    try {
      const res = await generateReferralInvoices(selectedIds)
      toast.push(res.message || 'Invoices generated', 'success')
      setPreviewOpen(false)
      await qc.invalidateQueries({ queryKey: ['referral-commissions'] })
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Could not generate invoices', 'error')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 max-w-full flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight">
            Referral Commissions Management
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{data?.totalCount ?? '—'} commissions</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={generating || previewLoading} onClick={() => void openGeneratePreview()}>
            Generate Invoice
          </Button>
          <FiltersButton activeCount={hasSearch ? 1 : 0} onClick={() => setFiltersOpen(true)} />
          <Button variant="outline" onClick={() => listQuery.refetch()}>
            <RefreshCw size={16} /> Refresh
          </Button>
        </div>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-4xl">
          <DialogHeader className="border-b px-5 py-4 pr-12">
            <DialogTitle>Generate Invoice</DialogTitle>
            <DialogDescription>
              One invoice is created for each selected partner and date range. Clear a checkbox to leave that row out.
            </DialogDescription>
          </DialogHeader>
          <div className="min-w-0 max-h-[70vh] space-y-4 overflow-y-auto px-5 py-4">
            {previewLoading && <TableSkeleton columns={6} rows={4} />}
            {preview?.emptyReason && preview.invoiceCount === 0 && (
              <p className="text-sm">{preview.emptyReason}</p>
            )}
            {preview && preview.invoiceCount === 0 && !preview.emptyReason && (
              <p className="text-sm">No paid referral sale is ready for an invoice.</p>
            )}
            {preview && preview.invoiceCount > 0 && (
              <>
                <div className="rounded-lg border bg-muted/40 px-3 py-2.5">
                  <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Date range</div>
                  <div className="mt-1 space-y-0.5 text-sm font-semibold">
                    {(preview.dateRanges.length > 0 ? preview.dateRanges : selectedLines.map((line) => line.period)).map((range) => (
                      <div key={range}>{range}</div>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div className="rounded-lg border px-3 py-2.5">
                    <div className="text-muted-foreground">Total Commission Amt.</div>
                    <div className="mt-0.5 text-base font-semibold">
                      {formatMoney(selectedLines.reduce((sum, line) => sum + line.commission, 0))}
                    </div>
                  </div>
                  <div className="rounded-lg border px-3 py-2.5">
                    <div className="text-muted-foreground">Total Payable Amt.</div>
                    <div className="mt-0.5 text-base font-semibold">
                      {formatMoney(selectedLines.reduce((sum, line) => sum + line.payable, 0))}
                    </div>
                  </div>
                  <div className="rounded-lg border px-3 py-2.5">
                    <div className="text-muted-foreground">Partners</div>
                    <div className="mt-0.5 text-base font-semibold">{selectedPartners}</div>
                  </div>
                  <div className="rounded-lg border px-3 py-2.5">
                    <div className="text-muted-foreground">Users</div>
                    <div className="mt-0.5 text-base font-semibold">
                      {selectedLines.reduce((sum, line) => sum + line.userCount, 0)}
                    </div>
                  </div>
                </div>
                <div className="min-w-0 overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <Checkbox
                            aria-label="Select all partners"
                            checked={
                              preview.lines.length > 0 && selectedIds.length === preview.lines.length
                                ? true
                                : selectedIds.length > 0
                                  ? 'indeterminate'
                                  : false
                            }
                            onCheckedChange={(checked) =>
                              setSelectedIds(checked === true ? preview.lines.map((line) => line.referralId) : [])
                            }
                          />
                        </TableHead>
                        <TableHead>Partner</TableHead>
                        <TableHead className="text-right">Commission/Renewal Amt.</TableHead>
                        <TableHead className="text-right">GST</TableHead>
                        <TableHead className="text-right">TDS Deduction (2%)</TableHead>
                        <TableHead className="text-right">Payable Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {preview.lines.map((line) => {
                        const checked = selectedIds.includes(line.referralId)
                        const showPeriod = (repeatedPartners.get(line.partnerEmail.toLowerCase()) ?? 0) > 1
                        return (
                          <TableRow key={line.referralId} data-state={checked ? 'selected' : undefined}>
                            <TableCell>
                              <Checkbox
                                aria-label={`Include ${line.partnerEmail}`}
                                checked={checked}
                                onCheckedChange={(value) => toggleInvoiceLine(line.referralId, value === true)}
                              />
                            </TableCell>
                            <TableCell className="break-all">
                              {line.partnerEmail}
                              {showPeriod && (
                                <div className="mt-0.5 text-xs font-normal text-muted-foreground">{line.period}</div>
                              )}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">{formatMoney(line.commission)}</TableCell>
                            <TableCell className="text-right whitespace-nowrap">{formatMoney(line.gst)}</TableCell>
                            <TableCell className="text-right whitespace-nowrap">{formatMoney(line.tds)}</TableCell>
                            <TableCell className="text-right whitespace-nowrap">{formatMoney(line.payable)}</TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </div>
          <DialogFooter className="mx-0 mb-0">
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>Cancel</Button>
            <Button
              disabled={generating || previewLoading || selectedIds.length === 0}
              onClick={() => void generateInvoices()}
            >
              {generating ? 'Generating…' : 'Generate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <FiltersDrawer
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        onClear={hasSearch ? () => { setSearchInput(''); setSearch(''); setPage(1) } : undefined}
      >
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Search</label>
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute top-2.5 left-3 text-muted-foreground" />
            <Input
              className="pr-9 pl-9"
              placeholder="Invoice ID / User ID / email…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            {hasSearch && (
              <button
                type="button"
                className="absolute top-2 right-2 rounded-md p-1 text-muted-foreground hover:bg-muted"
                onClick={() => setSearchInput('')}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      </FiltersDrawer>

      <Card className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden py-0">
        <CardContent className="flex min-h-0 flex-1 flex-col p-0">
          <div className="min-h-0 flex-1 overflow-auto">
            <Table className="w-max min-w-full">
              <TableHeader className="sticky top-0 z-10 bg-slate-900">
                <TableRow className="border-slate-800 hover:bg-slate-900">
                  {COLUMNS.map((h) => (
                    <TableHead key={h} className="px-3 text-xs font-semibold tracking-wide whitespace-nowrap text-slate-200 uppercase">
                      {h}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {listQuery.isLoading && <TableSkeletonRows columns={COLUMNS.length} />}
                {listQuery.isError && (
                  <TableRow>
                    <TableCell colSpan={COLUMNS.length} className="py-10 text-center text-destructive">
                      {(listQuery.error as Error).message}
                    </TableCell>
                  </TableRow>
                )}
                {!listQuery.isLoading && !listQuery.isError && rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={COLUMNS.length} className="py-10 text-center text-muted-foreground">
                      No commissions found
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((r) => (
                  <CommissionRow key={r.referralId} row={r} onDashboard={setDashboardEmail} />
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex shrink-0 items-center justify-between border-t px-4 py-3 text-sm">
            <div className="text-muted-foreground">
              Page {data?.page ?? 1} of {pages} · {data?.totalCount ?? 0} · 10 per page
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1 || listQuery.isFetching} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Prev
              </Button>
              <Button variant="outline" size="sm" disabled={page >= pages || listQuery.isFetching} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!dashboardEmail} onOpenChange={(open) => !open && setDashboardEmail(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Dashboard — {dashboardEmail ?? ''}</DialogTitle>
            <DialogDescription>DB profiles for this user.</DialogDescription>
          </DialogHeader>
          {dashboardQuery.isLoading && <TableSkeleton columns={6} rows={4} />}
          {dashboardQuery.isError && <p className="text-destructive">{(dashboardQuery.error as Error).message}</p>}
          {dashboardQuery.data && (
            dashboardQuery.data.websites.length === 0 ? (
              <p className="rounded-xl bg-sky-50 px-4 py-3 text-sky-900">No DB profiles created yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    {['DB ID', 'Company', 'Created', 'Validity', 'Status', 'Payment'].map((heading) => (
                      <TableHead key={heading}>{heading}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dashboardQuery.data.websites.map((w) => (
                    <TableRow key={w.id}>
                      <TableCell>{w.id}</TableCell>
                      <TableCell>{w.companyName || 'Unnamed'}</TableCell>
                      <TableCell>{w.uploadedDate ? w.uploadedDate.slice(0, 10) : ''}</TableCell>
                      <TableCell>{w.validityDisplay}</TableCell>
                      <TableCell>{w.statusText}</TableCell>
                      <TableCell>{w.paymentLabel}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          )}
        </DialogContent>
      </Dialog>

    </div>
  )
}

function isRenewalCommission(row: ManageReferralRow) {
  const renewal = (row.renewalAmountDisplay ?? '').trim()
  return renewal.length > 0 && renewal !== 'Not Applicable'
}

function shownAmount(value?: string | null) {
  const text = (value ?? '').trim()
  return text.length > 0 ? text : '—'
}

function AmountBreakdown({
  amount,
  title,
  label,
  icon,
  rows,
}: {
  amount: string
  title: string
  label: string
  icon: ReactNode
  rows: [string, string | null | undefined][]
}) {
  return (
    <div className="flex items-center gap-1">
      <span className="font-semibold">{amount}</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" title={label} aria-label={label}>
            {icon}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72 p-3">
          <div className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</div>
          <dl className="space-y-1.5 text-sm">
            {rows.map(([name, value]) => (
              <div key={name} className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="font-medium whitespace-nowrap">{shownAmount(value)}</dd>
              </div>
            ))}
          </dl>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function CommissionRow({
  row: r,
  onDashboard,
}: {
  row: ManageReferralRow
  onDashboard: (email: string) => void
}) {
  return (
    <TableRow>
      <TableCell className="px-3 whitespace-nowrap">{r.userIdDisplay}</TableCell>
      <TableCell className="max-w-[200px] truncate px-3">{r.referrerEmail}</TableCell>
      <TableCell className="px-3">
        <Button size="sm" variant="outline" disabled={!r.referrerEmail} onClick={() => onDashboard(r.referrerEmail)}>View</Button>
      </TableCell>
      <TableCell className="px-3 whitespace-nowrap" title={r.referredEmail}>{r.referredCustomer}</TableCell>
      <TableCell className="px-3">
        <Button size="sm" variant="outline" disabled={!r.referredEmail} onClick={() => onDashboard(r.referredEmail)}>View</Button>
      </TableCell>
      <TableCell className="px-3 whitespace-nowrap">{r.orderDescription}</TableCell>
      <TableCell className="px-3 whitespace-nowrap">
        <AmountBreakdown
          amount={r.totalAmountDisplay || '₹ 0'}
          title="Total Amount"
          label="Sale amount details"
          icon={<Info size={14} />}
          rows={[
            ['Product Price', r.listPriceDisplay],
            ['Promo Discount', r.promoDiscountDisplay],
            ['Net Price', r.netPriceDisplay],
            ['CGST @ 9%', r.cgstDisplay],
            ['SGST @ 9%', r.sgstDisplay],
            ['IGST @ 18%', r.igstDisplay],
          ]}
        />
      </TableCell>
      <TableCell className="px-3 whitespace-nowrap">
        <Badge variant={badgeVariantFromTone(r.documentStatusTone)}>{r.documentStatus || 'Not Submitted'}</Badge>
      </TableCell>
      <TableCell className="px-3 whitespace-nowrap">
        <AmountBreakdown
          amount={r.totalPayableDisplay || '₹ 0'}
          title={isRenewalCommission(r) ? 'Renewal' : 'Commission'}
          label={isRenewalCommission(r) ? 'Renewal payout details' : 'Commission payout details'}
          icon={isRenewalCommission(r) ? <Repeat size={14} /> : <IndianRupee size={14} />}
          rows={[
            ['Commission Amt.', r.referralAmountDisplay],
            ['Renewal Amount', r.renewalAmountDisplay],
            ['GST', r.commissionGstDisplay],
            ['TDS Deduction (2%)', r.tdsDisplay],
          ]}
        />
      </TableCell>
      <TableCell className="px-3 whitespace-nowrap">
        <div className="flex flex-col items-start gap-1">
          <Badge variant={badgeVariantFromTone(r.partnerInvoiceApprovalTone)}>{r.partnerInvoiceApproval || 'Pending'}</Badge>
          {r.partnerInvoiceNumber ? (
            <span className="font-mono text-xs">{r.partnerInvoiceNumber}</span>
          ) : r.partnerInvoiceId ? (
            <span className="font-mono text-xs">{r.partnerInvoiceId}</span>
          ) : null}
          {r.payoutPeriod ? <span className="text-xs text-muted-foreground">{r.payoutPeriod}</span> : null}
          <Button
            size="sm"
            variant="outline"
            disabled={!r.partnerInvoiceId}
            onClick={() => r.partnerInvoiceId && openInvoiceById(r.partnerInvoiceId)}
          >
            View Invoice
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
}
