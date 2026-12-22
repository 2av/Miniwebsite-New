import { Pencil } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, apiGet, apiSend } from '@/shared/api/client'
import { useToast } from '@/shared/ui/Toast'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'

type HistoryItem = {
  kind: string
  label: string
  comment?: string | null
  actor?: string | null
  atDisplay: string
  fromAdmin: boolean
  attachmentUrl?: string | null
  attachmentName?: string | null
}

type ReviewDetails = {
  userId: number
  name: string
  email: string
  statusLabel: string
  canReview: boolean
  panNumber?: string | null
  panFullName?: string | null
  addressLine?: string | null
  area?: string | null
  district?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  pincode?: string | null
  accountHolder?: string | null
  accountNumber?: string | null
  ifscCode?: string | null
  upiId?: string | null
  gstNumber?: string | null
  electronicAcceptance: boolean
  agreementVersion?: string | null
  submittedAtDisplay?: string | null
  history: HistoryItem[]
}

function pick(o: Record<string, unknown>, camel: string, pascal: string) {
  return o[camel] ?? o[pascal]
}

function text(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function normalizeHistory(raw: unknown): HistoryItem[] {
  const list = Array.isArray(raw) ? raw : []
  return list.map((item) => {
    const row = (item ?? {}) as Record<string, unknown>
    return {
      kind: text(pick(row, 'kind', 'Kind')),
      label: text(pick(row, 'label', 'Label')),
      comment: (pick(row, 'comment', 'Comment') as string | null) ?? null,
      actor: (pick(row, 'actor', 'Actor') as string | null) ?? null,
      atDisplay: text(pick(row, 'atDisplay', 'AtDisplay')),
      fromAdmin: Boolean(pick(row, 'fromAdmin', 'FromAdmin')),
      attachmentUrl: (pick(row, 'attachmentUrl', 'AttachmentUrl') as string | null) ?? null,
      attachmentName: (pick(row, 'attachmentName', 'AttachmentName') as string | null) ?? null,
    }
  })
}

function normalize(raw: unknown): ReviewDetails {
  const o = (raw ?? {}) as Record<string, unknown>
  return {
    userId: Number(pick(o, 'userId', 'UserId') ?? 0),
    name: text(pick(o, 'name', 'Name')),
    email: text(pick(o, 'email', 'Email')),
    statusLabel: text(pick(o, 'statusLabel', 'StatusLabel')) || 'Not Submitted',
    canReview: Boolean(pick(o, 'canReview', 'CanReview')),
    panNumber: (pick(o, 'panNumber', 'PanNumber') as string | null) ?? null,
    panFullName: (pick(o, 'panFullName', 'PanFullName') as string | null) ?? null,
    addressLine: (pick(o, 'addressLine', 'AddressLine') as string | null) ?? null,
    area: (pick(o, 'area', 'Area') as string | null) ?? null,
    district: (pick(o, 'district', 'District') as string | null) ?? null,
    city: (pick(o, 'city', 'City') as string | null) ?? null,
    state: (pick(o, 'state', 'State') as string | null) ?? null,
    country: (pick(o, 'country', 'Country') as string | null) ?? null,
    pincode: (pick(o, 'pincode', 'Pincode') as string | null) ?? null,
    accountHolder: (pick(o, 'accountHolder', 'AccountHolder') as string | null) ?? null,
    accountNumber: (pick(o, 'accountNumber', 'AccountNumber') as string | null) ?? null,
    ifscCode: (pick(o, 'ifscCode', 'IfscCode') as string | null) ?? null,
    upiId: (pick(o, 'upiId', 'UpiId') as string | null) ?? null,
    gstNumber: (pick(o, 'gstNumber', 'GstNumber') as string | null) ?? null,
    electronicAcceptance: Boolean(pick(o, 'electronicAcceptance', 'ElectronicAcceptance')),
    agreementVersion: (pick(o, 'agreementVersion', 'AgreementVersion') as string | null) ?? null,
    submittedAtDisplay: (pick(o, 'submittedAtDisplay', 'SubmittedAtDisplay') as string | null) ?? null,
    history: normalizeHistory(pick(o, 'history', 'History')),
  }
}

function tone(kind: string) {
  if (kind === 'approved') return 'border-emerald-200 bg-emerald-50'
  if (kind === 'rejected') return 'border-red-200 bg-red-50'
  if (kind === 'resubmission') return 'border-amber-200 bg-amber-50'
  return 'border-slate-200 bg-slate-50'
}

export function VerificationReviewDialog({
  userId,
  open,
  onOpenChange,
  onReviewed,
}: {
  userId: number | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onReviewed?: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Verification review</DialogTitle>
          <DialogDescription>Choose Approve or Resubmission. A comment is required for Resubmission.</DialogDescription>
        </DialogHeader>
        {userId ? <VerificationReviewPanel userId={userId} active={open} onReviewed={onReviewed} /> : null}
      </DialogContent>
    </Dialog>
  )
}

export function VerificationReviewPanel({
  userId,
  active,
  onReviewed,
}: {
  userId: number
  active?: boolean
  onReviewed?: () => void
}) {
  const toast = useToast()
  const qc = useQueryClient()
  const [decision, setDecision] = useState<'' | 'Approved' | 'Resubmission'>('')
  const [comment, setComment] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const query = useQuery({
    queryKey: ['verification-review', userId],
    enabled: active !== false && userId > 0,
    queryFn: async () => normalize(await apiGet<unknown>(`/api/v1/admin/onboarding/${userId}/verification`)),
  })

  const latest = query.data?.history[query.data.history.length - 1]
  const editing = Boolean(latest?.fromAdmin)
  const editStamp = `${userId}|${editing ? `${latest?.kind}|${latest?.atDisplay}|${latest?.comment ?? ''}` : 'new'}`

  useEffect(() => {
    const last = query.data?.history[query.data.history.length - 1]
    if (!query.data || !last?.fromAdmin) {
      setDecision('')
      setComment('')
      return
    }
    setDecision(last.kind === 'approved' ? 'Approved' : last.kind === 'resubmission' ? 'Resubmission' : '')
    setComment(last.comment ?? '')
    setEditOpen(false)
    // editStamp changes when the saved review changes, so this does not reset the box while typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editStamp])

  useEffect(() => {
    if (!query.data) return
    const timer = window.setTimeout(() => {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }, 50)
    return () => window.clearTimeout(timer)
  }, [userId, query.data, editOpen])

  async function saveReview() {
    if (decision !== 'Approved' && decision !== 'Resubmission') {
      toast.push('Select Approve or Resubmission.', 'error')
      return
    }
    if (decision === 'Resubmission' && comment.trim().length < 3) {
      toast.push('A comment is required for Resubmission.', 'error')
      return
    }
    setBusy(true)
    try {
      const res = await apiSend('post', `/api/v1/admin/onboarding/${userId}/review`, {
        decision,
        remarks: comment.trim(),
      })
      toast.push(res.message || decision, 'success')
      setEditOpen(false)
      await qc.invalidateQueries({ queryKey: ['verification-review', userId] })
      onReviewed?.()
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Review failed', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (query.isLoading) return <p className="text-sm text-muted-foreground">Loading submitted details…</p>
  if (query.isError) return <p className="text-sm text-destructive">{(query.error as Error).message}</p>
  const data = query.data
  if (!data) return null

  const address = [data.addressLine, data.area, data.district, data.city, data.state, data.pincode, data.country]
    .filter(Boolean)
    .join(', ')

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">{data.name || data.email}</div>
          <div className="text-muted-foreground">{data.email}</div>
        </div>
        <Badge variant="outline">{data.statusLabel}</Badge>
      </div>

      {!data.canReview ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
          This user has not submitted verification details yet. Approve and Resubmission stay unavailable until they submit the form.
        </p>
      ) : (
        <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
          <Item label="PAN" value={data.panNumber} />
          <Item label="Name on PAN" value={data.panFullName} />
          <Item label="Address" value={address} wide />
          <Item label="Account holder" value={data.accountHolder} />
          <Item label="Account number" value={data.accountNumber} />
          <Item label="IFSC" value={data.ifscCode} />
          <Item label="UPI" value={data.upiId || 'Not provided'} />
          <Item label="GSTIN" value={data.gstNumber || 'Not provided'} />
          <Item label="Agreement" value={data.agreementVersion || '—'} />
          <Item label="Submitted" value={data.submittedAtDisplay || '—'} />
          <Item label="Acceptance" value={data.electronicAcceptance ? 'Accepted' : 'Not recorded'} />
        </dl>
      )}

      <div>
        <h3 className="mb-2 font-medium">Review history</h3>
        {data.history.length === 0 ? (
          <p className="text-muted-foreground">No submissions or review comments yet.</p>
        ) : (
          <ol className="space-y-2">
            {data.history.map((item, index) => (
              <li key={`${item.kind}-${item.atDisplay}-${index}`} className={`rounded-md border px-3 py-2 ${tone(item.kind)}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{item.label}</strong>
                  <span className="ml-auto flex items-center gap-2">
                    {index === data.history.length - 1 && item.fromAdmin ? (
                      <button
                        type="button"
                        className="inline-flex size-7 items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-900"
                        aria-label="Edit comment"
                        title="Edit comment"
                        onClick={() => setEditOpen(true)}
                      >
                        <Pencil size={14} />
                      </button>
                    ) : null}
                    <span className="text-xs text-muted-foreground">{item.atDisplay}</span>
                  </span>
                </div>
                {item.actor ? <div className="text-xs text-muted-foreground">{item.fromAdmin ? 'Reviewer' : 'User'}: {item.actor}</div> : null}
                {item.comment ? <p className="mt-1 whitespace-pre-wrap">{item.comment}</p> : null}
                {item.attachmentUrl ? (
                  <p className="mt-1">
                    <a href={item.attachmentUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                      {item.attachmentName || 'View attachment'}
                    </a>
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </div>

      {data.canReview && (!editing || editOpen) ? (
        <div className="space-y-3 border-t pt-3">
          <fieldset className="space-y-2">
            <legend className="font-medium">Decision</legend>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name={`review-decision-${userId}`}
                className="size-4"
                checked={decision === 'Approved'}
                onChange={() => setDecision('Approved')}
              />
              Approve
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name={`review-decision-${userId}`}
                className="size-4"
                checked={decision === 'Resubmission'}
                onChange={() => setDecision('Resubmission')}
              />
              Resubmission
            </label>
          </fieldset>
          {decision ? (
            <div className="space-y-2">
              <label className="font-medium" htmlFor={`review-comment-${userId}`}>
                Comment{decision === 'Resubmission' ? ' (required)' : ' (optional)'}
              </label>
              <Textarea
                id={`review-comment-${userId}`}
                value={comment}
                maxLength={2000}
                placeholder={decision === 'Resubmission' ? 'Explain what needs to be corrected.' : 'Optional note for this approval.'}
                onChange={(event) => setComment(event.target.value)}
              />
              {editing ? (
                <p className="text-xs text-muted-foreground">
                  You can edit this comment. Another comment can be added after the user submits again.
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy || !decision} onClick={() => void saveReview()}>
              {busy ? 'Sending…' : 'Send Email to User'}
            </Button>
            {editing ? (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      <div ref={bottomRef} />
    </div>
  )
}

function Item({ label, value, wide }: { label: string; value?: string | null; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words">{value || '—'}</dd>
    </div>
  )
}
