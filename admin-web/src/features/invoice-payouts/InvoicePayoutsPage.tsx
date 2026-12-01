import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { History, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import {
  fetchInvoicePayouts,
  approvePostponedInvoice,
  recordInvoicePayoutPayment,
  resendInvoicePayout,
  scheduleInvoicePayout,
  type InvoicePayoutRow,
} from '@/features/invoice-payouts/api'
import { ApiError } from '@/shared/api/client'
import { openInvoiceById } from '@/shared/lib/invoiceDownload'
import { useToast } from '@/shared/ui/Toast'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import { Textarea } from '@/components/ui/textarea'

function formatMoney(n: number) {
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function text(value?: string | null) {
  const raw = value?.trim() ?? ''
  return raw.length > 0 ? raw : '—'
}

function statusVariant(status: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (status.startsWith('Inv. Rejected') || status === 'Payment Failed' || status === 'On Hold') return 'destructive'
  if (status.startsWith('Amt Paid')) return 'default'
  if (status.startsWith('Inv. Approved') || status.startsWith('Payout Scheduled')) return 'secondary'
  return 'outline'
}

export function InvoicePayoutsPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [historyRow, setHistoryRow] = useState<InvoicePayoutRow | null>(null)
  const [paymentRow, setPaymentRow] = useState<InvoicePayoutRow | null>(null)
  const [txn, setTxn] = useState('')
  const [method, setMethod] = useState('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)

  const listQuery = useQuery({
    queryKey: ['invoice-payouts', page],
    queryFn: () => fetchInvoicePayouts(page),
  })

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['invoice-payouts'] })
  }

  const action = useMutation({
    mutationFn: async (run: () => Promise<{ message?: string | null }>) => run(),
    onSuccess: async (res) => {
      toast.push(res.message || 'Saved', 'success')
      setPaymentRow(null)
      await refresh()
    },
    onError: (e: Error) => toast.push(e instanceof ApiError ? e.message : e.message, 'error'),
  })

  const data = listQuery.data
  const rows = data?.items ?? []
  const pages = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1

  const openPayment = (row: InvoicePayoutRow) => {
    setPaymentRow(row)
    setTxn('')
    setMethod('')
    setComment('')
  }

  const savePayment = async () => {
    if (!paymentRow) return
    if (!txn.trim()) return toast.push('Transaction number is required', 'error')
    if (!method) return toast.push('Select a payment method', 'error')
    setBusy(true)
    try {
      const res = await recordInvoicePayoutPayment(paymentRow.invoiceId, {
        transactionNumber: txn.trim(),
        paymentMethod: method,
        comment: comment.trim() || undefined,
      })
      toast.push(res.message || 'Payment recorded', 'success')
      setPaymentRow(null)
      await refresh()
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Could not record the payment', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 max-w-full flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight">
            Invoice & Payout
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Referral invoices created from Generate Invoice. {data?.totalCount ?? '—'} invoices
          </p>
        </div>
        <Button variant="outline" onClick={() => listQuery.refetch()}>
          <RefreshCw size={16} /> Refresh
        </Button>
      </div>

      <Card className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden py-0">
        <CardContent className="flex min-h-0 flex-1 flex-col p-0">
          <div className="min-h-0 flex-1 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice ID</TableHead>
                  <TableHead>Bill Cycle Date</TableHead>
                  <TableHead>User ID</TableHead>
                  <TableHead>User Email</TableHead>
                  <TableHead className="text-right">Total Order Inv.</TableHead>
                  <TableHead className="text-right">Net Payable to Partner</TableHead>
                  <TableHead className="text-right">GST</TableHead>
                  <TableHead className="text-right">TDS</TableHead>
                  <TableHead>Invoice Status</TableHead>
                  <TableHead>Invoice details</TableHead>
                  <TableHead>Payment</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {listQuery.isLoading && <TableSkeletonRows columns={11} />}
                {listQuery.isError && (
                  <TableRow>
                    <TableCell colSpan={11} className="py-10 text-center text-destructive">
                      {(listQuery.error as Error).message}
                    </TableCell>
                  </TableRow>
                )}
                {!listQuery.isLoading && !listQuery.isError && rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={11} className="py-10 text-center text-muted-foreground">
                      No generated invoices yet. They appear here after Generate Invoice on Referral Commissions.
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((row) => (
                  <TableRow key={row.invoiceId}>
                    <TableCell className="whitespace-nowrap font-medium">{row.invoiceNumber}</TableCell>
                    <TableCell className="whitespace-nowrap">{text(row.billCycleDate)}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.userId}</TableCell>
                    <TableCell className="break-all">{row.userEmail}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{formatMoney(row.totalOrderAmount)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{formatMoney(row.netPayable)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{formatMoney(row.gst)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{formatMoney(row.tds)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Badge variant={statusVariant(row.status)}>{row.status}</Badge>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Status history"
                          onClick={() => setHistoryRow(row)}
                        >
                          <History size={16} />
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Button variant="outline" size="sm" onClick={() => openInvoiceById(row.invoiceId)}>
                        View
                      </Button>
                    </TableCell>
                    <TableCell>
                      <Button variant="outline" size="sm" onClick={() => openPayment(row)}>
                        View
                      </Button>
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

      <Dialog open={historyRow != null} onOpenChange={(open) => !open && setHistoryRow(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Invoice status</DialogTitle>
            <DialogDescription>{historyRow?.invoiceNumber}</DialogDescription>
          </DialogHeader>
          <div className="max-h-80 space-y-3 overflow-y-auto">
            {(historyRow?.history.length ?? 0) === 0 && (
              <p className="text-sm text-muted-foreground">No status history yet.</p>
            )}
            {historyRow?.history.map((item, index) => (
              <div key={`${item.createdAt}-${index}`} className="rounded-lg border px-3 py-2 text-sm">
                <div className="font-medium">{item.status}</div>
                <div className="text-muted-foreground">{item.createdAt} · {item.actorName}</div>
                {item.reason && <div className="mt-1">{item.reason}</div>}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={paymentRow != null} onOpenChange={(open) => !open && setPaymentRow(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Payment</DialogTitle>
            <DialogDescription>
              {paymentRow?.invoiceNumber} · {paymentRow?.userEmail}
            </DialogDescription>
          </DialogHeader>
          {paymentRow && (
            <div className="space-y-4 text-sm">
              <section className="space-y-1">
                <h2 className="font-medium">Bank details</h2>
                <div>Account holder: {text(paymentRow.payment.accountHolderName)}</div>
                <div>Account number: {text(paymentRow.payment.accountNumber)}</div>
                <div>IFSC: {text(paymentRow.payment.ifscCode)}</div>
                <div>Bank: {text(paymentRow.payment.bankName)}</div>
                <div>UPI: {text(paymentRow.payment.upiId)}</div>
                <div>UPI name: {text(paymentRow.payment.upiName)}</div>
              </section>
              <section className="space-y-1">
                <h2 className="font-medium">SB Payout Status</h2>
                <div>{paymentRow.payment.payoutStatus}</div>
              </section>
              <section className="space-y-1">
                <h2 className="font-medium">SB Payout Details</h2>
                <div>{text(paymentRow.payment.payoutDetails)}</div>
              </section>
              <section className="space-y-1">
                <h2 className="font-medium">Any Comment</h2>
                <div>{text(paymentRow.payment.comment)}</div>
              </section>
              {paymentRow.canApprovePostponed && (
                <Button
                  disabled={action.isPending}
                  onClick={() => action.mutate(() => approvePostponedInvoice(paymentRow.invoiceId))}
                >
                  Approve for next cycle
                </Button>
              )}
              {paymentRow.canResend && (
                <Button
                  disabled={action.isPending}
                  onClick={() => action.mutate(() => resendInvoicePayout(paymentRow.invoiceId))}
                >
                  Resend for review
                </Button>
              )}
              {paymentRow.canSchedule && (
                <Button
                  disabled={action.isPending}
                  onClick={() => action.mutate(() => scheduleInvoicePayout(paymentRow.invoiceId))}
                >
                  Schedule payout
                </Button>
              )}
              {paymentRow.canRecordPayment && (
                <div className="space-y-2 rounded-lg border p-3">
                  <h2 className="font-medium">Record payment</h2>
                  <Input placeholder="Transaction number" value={txn} onChange={(e) => setTxn(e.target.value)} />
                  <Select value={method || undefined} onValueChange={setMethod}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Payment method" />
                    </SelectTrigger>
                    <SelectContent>
                      {['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Other'].map((item) => (
                        <SelectItem key={item} value={item}>{item}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Textarea placeholder="Any comment" value={comment} onChange={(e) => setComment(e.target.value)} />
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentRow(null)}>Close</Button>
            {paymentRow?.canRecordPayment && (
              <Button disabled={busy} onClick={() => void savePayment()}>
                {busy ? 'Saving…' : 'Mark paid'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
