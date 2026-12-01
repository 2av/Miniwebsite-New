import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

function barWidth(column: number) {
  return `${column % 3 === 0 ? 72 : column % 3 === 1 ? 88 : 56}%`
}

export function TableSkeletonRows({
  columns,
  rows = 8,
}: {
  columns: number
  rows?: number
}) {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <TableRow key={row} className="hover:bg-transparent">
          {Array.from({ length: columns }, (_, column) => (
            <TableCell key={column} className="px-3 py-3">
              <div
                className="h-4 max-w-40 animate-pulse rounded-md bg-muted"
                style={{ width: barWidth(column) }}
              />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  )
}

export function TableSkeleton({
  columns,
  rows = 6,
}: {
  columns: number
  rows?: number
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {Array.from({ length: columns }, (_, column) => (
            <TableHead key={column}>
              <div className="h-3 w-16 animate-pulse rounded bg-muted" />
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableSkeletonRows columns={columns} rows={rows} />
      </TableBody>
    </Table>
  )
}
