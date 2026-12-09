import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'

export function ListPager({
  summary,
  summaryClassName = 'text-muted-foreground',
  summaryTag: SummaryTag = 'div',
  previousLabel,
  previousDisabled,
  nextDisabled,
  onPrevious,
  onNext,
}: {
  summary: ReactNode
  summaryClassName?: string
  summaryTag?: 'div' | 'span'
  previousLabel: string
  previousDisabled: boolean
  nextDisabled: boolean
  onPrevious: () => void
  onNext: () => void
}) {
  return (
    <div className="flex shrink-0 items-center justify-between border-t px-4 py-3 text-sm">
      <SummaryTag className={summaryClassName}>{summary}</SummaryTag>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={previousDisabled} onClick={onPrevious}>
          {previousLabel}
        </Button>
        <Button variant="outline" size="sm" disabled={nextDisabled} onClick={onNext}>
          Next
        </Button>
      </div>
    </div>
  )
}
