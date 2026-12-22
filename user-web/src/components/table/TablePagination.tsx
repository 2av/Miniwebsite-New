import { TABLE_PAGE_SIZE_OPTIONS } from '@/components/table/useClientPagination'
import './TablePagination.css'

type Props = {
  total: number
  page: number
  pageSize: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
  /** Hide when false (e.g. total ≤ 10). Default: show when total > 0. */
  visible?: boolean
}

/**
 * Shared table footer: page-size dropdown + Previous/Next.
 * Use with `useClientPagination` on any portal table.
 */
export function TablePagination({
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  visible,
}: Props) {
  if (visible === false || total <= 0) return null

  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)
  const from = (safePage - 1) * pageSize + 1
  const to = Math.min(safePage * pageSize, total)
  const pages = pageItems(safePage, totalPages)

  return (
    <div className="mw-table-pagination" role="navigation" aria-label="Table pagination">
      <div className="mw-table-pagination__size">
        <span className="mw-table-pagination__label">Show</span>
        <select
          className="mw-table-pagination__select"
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
          aria-label="Rows per page"
        >
          {TABLE_PAGE_SIZE_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span className="mw-table-pagination__label">entries</span>
      </div>

      <div className="mw-table-pagination__info">
        Showing {from} to {to} of {total} entries
      </div>

      <div className="mw-table-pagination__nav">
        <button
          type="button"
          className="mw-table-pagination__btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          Previous
        </button>
        {pages.map((item, index) =>
          item === '…' ? (
            <span key={`gap-${index}`} className="mw-table-pagination__gap" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              className={`mw-table-pagination__num${item === safePage ? ' is-active' : ''}`}
              aria-current={item === safePage ? 'page' : undefined}
              aria-label={`Page ${item}`}
              onClick={() => onPageChange(item)}
            >
              {item}
            </button>
          ),
        )}
        <button
          type="button"
          className="mw-table-pagination__btn"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          Next
        </button>
      </div>
    </div>
  )
}

function pageItems(current: number, totalPages: number): Array<number | '…'> {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1)
  const items: Array<number | '…'> = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(totalPages - 1, current + 1)
  if (start > 2) items.push('…')
  for (let page = start; page <= end; page += 1) items.push(page)
  if (end < totalPages - 1) items.push('…')
  items.push(totalPages)
  return items
}
