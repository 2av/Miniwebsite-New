import type { ReactNode } from 'react'
import { TableCell, TableRow } from '@/components/ui/table'

/** Empty or error line used by the admin lists. */
export function TableMessageRow({
  columns,
  tone,
  padded = false,
  children,
}: {
  columns: number
  tone: 'muted' | 'danger'
  padded?: boolean
  children: ReactNode
}) {
  const className =
    tone === 'danger'
      ? padded
        ? 'px-4 py-10 text-center text-destructive'
        : 'py-10 text-center text-destructive'
      : padded
        ? 'px-4 py-10 text-center text-muted-foreground'
        : 'py-10 text-center text-muted-foreground'
  return (
    <TableRow>
      <TableCell colSpan={columns} className={className}>
        {children}
      </TableCell>
    </TableRow>
  )
}
