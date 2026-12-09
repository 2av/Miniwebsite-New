import { TableMessageRow } from '@/shared/ui/TableMessageRow'
import { useDebouncedPageSearch } from '@/shared/lib/useDebouncedPageSearch'
import { FormField } from '@/shared/ui/FormField'
import { FilterSearch } from '@/shared/ui/FilterSearch'
import { listPageCount } from '@/shared/lib/listPage'
import { ListPager } from '@/shared/ui/ListPager'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, ExternalLink, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { deleteDocPage, fetchDocPages, fetchGrowWithMwMeta } from '@/features/grow-with-mw/api'
import type { DocPageListItem } from '@/shared/types/api'
import { ApiError } from '@/shared/api/client'
import { badgeVariantFromTone } from '@/shared/lib/badgeTone'
import { FiltersButton, FiltersDrawer } from '@/shared/ui/FiltersDrawer'
import { useToast } from '@/shared/ui/Toast'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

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

export function GrowWithMwPagesPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [sectionId, setSectionId] = useState('all')
  const [status, setStatus] = useState('all')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<DocPageListItem | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  useDebouncedPageSearch(searchInput, setSearch, setPage)

  const filters = useMemo(
    () => ({
      page,
      pageSize: 10,
      search: search || undefined,
      sectionId: sectionId === 'all' ? undefined : Number(sectionId),
      status: status === 'all' ? undefined : status,
    }),
    [page, search, sectionId, status],
  )

  const metaQuery = useQuery({
    queryKey: ['grow-with-mw-meta'],
    queryFn: fetchGrowWithMwMeta,
    staleTime: Infinity,
  })

  const listQuery = useQuery({
    queryKey: ['grow-with-mw-pages', filters],
    queryFn: () => fetchDocPages(filters),
  })

  const data = listQuery.data
  const pages = data?.pages ?? []
  const pageCount = listPageCount(data)
  const sections = metaQuery.data?.sections ?? []
  const hasSearch = Boolean(searchInput.trim())
  const activeFilterCount =
    (hasSearch ? 1 : 0) + (sectionId !== 'all' ? 1 : 0) + (status !== 'all' ? 1 : 0)

  const clearFilters = () => {
    setSearchInput('')
    setSearch('')
    setSectionId('all')
    setStatus('all')
    setPage(1)
  }

  const runDelete = async () => {
    if (!deleteTarget) return
    setDeleteBusy(true)
    try {
      const res = await deleteDocPage(deleteTarget.id)
      toast.push(res.message || 'Page deleted', 'success')
      setDeleteTarget(null)
      await qc.invalidateQueries({ queryKey: ['grow-with-mw-pages'] })
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Delete failed', 'error')
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 max-w-full flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] flex items-center gap-2 text-3xl font-semibold tracking-tight">
            <BookOpen size={28} className="text-rose-600" />
            Grow with SB
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Documentation pages · {data?.totalCount ?? '—'} total
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FiltersButton activeCount={activeFilterCount} onClick={() => setFiltersOpen(true)} />
          <Button variant="outline" onClick={() => listQuery.refetch()} disabled={listQuery.isFetching}>
            <RefreshCw size={16} /> Refresh
          </Button>
          {metaQuery.data?.publicDocsPrefix && (
            <Button variant="outline" asChild>
              <a href={metaQuery.data.publicDocsPrefix} target="_blank" rel="noreferrer">
                <ExternalLink size={16} /> View site
              </a>
            </Button>
          )}
          <Button asChild>
            <Link to="/grow-with-mw/pages/new">
              <Plus size={16} /> New page
            </Link>
          </Button>
        </div>
      </div>

      <FiltersDrawer
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        onClear={activeFilterCount > 0 ? clearFilters : undefined}
      >
        <FilterSearch
          placeholder="Title, slug, meta…"
          value={searchInput}
          onChange={setSearchInput}
          showClear={hasSearch}
        />
                <FormField label="Section">
          <Select
            value={sectionId}
            onValueChange={(v) => {
              setSectionId(v)
              setPage(1)
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sections</SelectItem>
              {sections.map((s) => (
                <SelectItem key={s.id} value={String(s.id)}>
                  {s.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
                <FormField label="Status">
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
              <SelectItem value="all">Any</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="published">Published</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
      </FiltersDrawer>

      <Card className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden py-0">
        <CardContent className="flex min-h-0 flex-1 flex-col p-0">
          <div className="min-h-0 flex-1 overflow-auto">
            <Table className="w-max min-w-full">
              <TableHeader className="sticky top-0 z-10 bg-slate-900">
                <TableRow className="border-slate-800 hover:bg-slate-900">
                  {['Page', 'Section', 'Slug', 'Status', 'Updated', 'Actions'].map((h) => (
                    <TableHead key={h} className="text-xs font-semibold tracking-wide text-slate-200 uppercase">
                      {h}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {listQuery.isLoading && <TableSkeletonRows columns={6} />}
                {listQuery.isError && (
                  <TableMessageRow columns={6} tone="danger">
{(listQuery.error as Error).message}
</TableMessageRow>
                )}
                {!listQuery.isLoading && !listQuery.isError && pages.length === 0 && (
                  <TableMessageRow columns={6} tone="muted">
No pages match your filters.
</TableMessageRow>
                )}
                {pages.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">{p.title}</TableCell>
                    <TableCell>{p.sectionTitle}</TableCell>
                    <TableCell>
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{p.slug}</code>
                    </TableCell>
                    <TableCell>
                      <Badge variant={badgeVariantFromTone(p.statusTone)}>{p.status}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{p.updatedAtDisplay}</TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button size="icon-sm" variant="ghost" asChild title="Edit">
                          <Link to={`/grow-with-mw/pages/${p.id}`}>
                            <Pencil size={14} />
                          </Link>
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title="Delete"
                          onClick={() => setDeleteTarget(p)}
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ListPager
            summary={<>Page {data?.page ?? 1} of {pageCount} · {data?.totalCount ?? 0} · 10 per page</>}
            previousLabel="Prev"
            previousDisabled={page <= 1 || listQuery.isFetching}
            nextDisabled={page >= pageCount || listQuery.isFetching}
            onPrevious={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => p + 1)}
          />
        </CardContent>
      </Card>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this page permanently?</AlertDialogTitle>
            <AlertDialogDescription>{deleteTarget?.title}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={deleteBusy} onClick={() => void runDelete()}>
              {deleteBusy ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
