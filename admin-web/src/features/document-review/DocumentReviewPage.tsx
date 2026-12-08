import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSearch, RefreshCw, Search, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { fetchDocumentReviews, NOT_APPROVED_STATUS } from '@/features/document-review/api'
import { VerificationReviewPanel } from '@/features/onboarding/VerificationReviewDialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { badgeVariantFromTone } from '@/shared/lib/badgeTone'
import { FiltersButton, FiltersDrawer } from '@/shared/ui/FiltersDrawer'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TableSkeletonRows } from '@/components/ui/table-skeleton'

const STATUS_OPTIONS = [
  { value: NOT_APPROVED_STATUS, label: 'Not Approved' },
  { value: 'all', label: 'All' },
  { value: 'Not Submitted', label: 'Not Submitted' },
  { value: 'Submitted for Verification', label: 'Submitted for Verification' },
  { value: 'Under Review', label: 'Under Review' },
  { value: 'Correction Required', label: 'Correction Required' },
  { value: 'Rejected', label: 'Rejected' },
  { value: 'Approved', label: 'Approved' },
]

export function DocumentReviewPage() {
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState(NOT_APPROVED_STATUS)
  const [type, setType] = useState('all')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [reviewUserId, setReviewUserId] = useState<number | null>(null)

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

  const filters = useMemo(
    () => ({
      page,
      pageSize: 10,
      search: search || undefined,
      status,
      type: type === 'all' ? undefined : type,
    }),
    [page, search, status, type],
  )

  const listQuery = useQuery({
    queryKey: ['document-review', filters],
    queryFn: () => fetchDocumentReviews(filters),
  })

  const data = listQuery.data
  const rows = data?.rows ?? []
  const pages = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1
  const hasSearch = Boolean(searchInput.trim())
  const activeFilterCount = (type === 'all' ? 0 : 1) + (status === NOT_APPROVED_STATUS ? 0 : 1) + (search ? 1 : 0)
  const statusLabel = STATUS_OPTIONS.find((option) => option.value === status)?.label ?? 'Not Approved'

  const clearFilters = () => {
    setSearchInput('')
    setSearch('')
    setStatus(NOT_APPROVED_STATUS)
    setType('all')
    setPage(1)
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 max-w-full flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] flex items-center gap-2 text-3xl font-semibold tracking-tight">
            <FileSearch size={28} className="text-violet-600" />
            Document Review
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {data?.totalCount ?? '—'} people · {statusLabel}. These are the PAN, address, bank, and GST details submitted on Document Verification.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FiltersButton activeCount={activeFilterCount} onClick={() => setFiltersOpen(true)} />
          <Button variant="outline" onClick={() => listQuery.refetch()}>
            <RefreshCw size={16} /> Refresh
          </Button>
        </div>
      </div>

      <FiltersDrawer
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        description="Type starts on all user types. Status starts on Not Approved: submitted, under review, correction required, and rejected."
        onClear={activeFilterCount > 0 ? clearFilters : undefined}
      >
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Search</label>
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute top-2.5 left-3 text-muted-foreground" />
            <Input
              className="pr-9 pl-9"
              placeholder="Name, email, PAN, GSTIN, or user ID…"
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
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Type</label>
          <Select
            value={type}
            onValueChange={(v) => {
              setType(v)
              setPage(1)
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {(data?.types ?? []).map((item) => (
                <SelectItem key={item.prefix} value={item.prefix}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Document status</label>
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v)
              setPage(1)
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </FiltersDrawer>

      <Card className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden py-0">
        <CardContent className="flex min-h-0 flex-1 flex-col p-0">
          <div className="min-h-0 flex-1 overflow-auto">
            <Table className="w-max min-w-full">
              <TableHeader className="sticky top-0 z-10 bg-slate-900">
                <TableRow className="border-slate-800 hover:bg-slate-900">
                  {['Review', 'User ID', 'User Email', 'User Name', 'User Number', 'User Type', 'Submitted Date', 'Status'].map((h) => (
                    <TableHead key={h} className="text-xs font-semibold tracking-wide text-slate-200">
                      {h}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {listQuery.isLoading && <TableSkeletonRows columns={8} />}
                {listQuery.isError && (
                  <TableRow>
                    <TableCell colSpan={8} className="py-10 text-center text-destructive">
                      {(listQuery.error as Error).message}
                    </TableCell>
                  </TableRow>
                )}
                {!listQuery.isLoading && !listQuery.isError && rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                      No submitted details match this filter.
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((row) => (
                  <TableRow key={row.userId}>
                    <TableCell>
                      <Button size="sm" variant="outline" onClick={() => setReviewUserId(row.userId)}>
                        Review
                      </Button>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono">{row.userCode || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.email || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.name || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.phone || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.type || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.submittedAtDisplay || '—'}</TableCell>
                    <TableCell>
                      <Badge variant={badgeVariantFromTone(row.documentStatusTone)}>
                        {row.documentStatus || 'Not Submitted'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex shrink-0 items-center justify-between border-t px-4 py-3 text-sm">
            <div className="text-muted-foreground">
              Page {data?.page ?? 1} of {pages} · {data?.totalCount ?? 0} · 10 per page
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || listQuery.isFetching}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages || listQuery.isFetching}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Drawer open={reviewUserId != null} onOpenChange={(open) => !open && setReviewUserId(null)} direction="right">
        <DrawerContent className="data-[vaul-drawer-direction=right]:h-full data-[vaul-drawer-direction=right]:w-[min(960px,94vw)] data-[vaul-drawer-direction=right]:max-w-none data-[vaul-drawer-direction=right]:sm:max-w-none data-[vaul-drawer-direction=right]:overflow-hidden">
          <DrawerHeader className="border-b">
            <DrawerTitle>Verification review</DrawerTitle>
            <DrawerDescription>Choose Approve or Resubmission. A comment is required for Resubmission.</DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            {reviewUserId ? (
              <VerificationReviewPanel
                userId={reviewUserId}
                active
                onReviewed={() => void qc.invalidateQueries({ queryKey: ['document-review'] })}
              />
            ) : null}
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  )
}
