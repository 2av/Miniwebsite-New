import { useEffect, useState } from 'react'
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
          <DialogDescription>Read the submitted details, then approve, reject, or ask for a resubmission.</DialogDescription>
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
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const query = useQuery({
    queryKey: ['verification-review', userId],
    enabled: active !== false && userId > 0,
    queryFn: async () => normalize(await apiGet<unknown>(`/api/v1/admin/onboarding/${userId}/verification`)),
  })

  useEffect(() => {
    setComment('')
  }, [userId])

  async function decide(decision: 'Approved' | 'Resubmission' | 'Rejected') {
    if ((decision === 'Rejected' || decision === 'Resubmission') && comment.trim().length < 3) {
      toast.push('Add a comment explaining this decision.', 'error')
      return
    }
    setBusy(decision)
    try {
      const res = await apiSend('post', `/api/v1/admin/onboarding/${userId}/review`, {
        decision,
        remarks: comment.trim(),
      })
      toast.push(res.message || decision, 'success')
      setComment('')
      await qc.invalidateQueries({ queryKey: ['verification-review', userId] })
      onReviewed?.()
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Review failed', 'error')
    } finally {
      setBusy(null)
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
          This user has not submitted verification details yet. Approve and reject stay unavailable until they submit the form.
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
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <strong>{item.label}</strong>
                  <span className="text-xs text-muted-foreground">{item.atDisplay}</span>
                </div>
                {item.actor ? <div className="text-xs text-muted-foreground">{item.fromAdmin ? 'Reviewer' : 'User'}: {item.actor}</div> : null}
                {item.comment ? <p className="mt-1 whitespace-pre-wrap">{item.comment}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </div>

      {data.canReview ? (
        <div className="space-y-2 border-t pt-3">
          <label className="font-medium" htmlFor={`review-comment-${userId}`}>Comment</label>
          <Textarea
            id={`review-comment-${userId}`}
            value={comment}
            maxLength={2000}
            placeholder="Required for resubmission and rejection. Optional for approval."
            onChange={(event) => setComment(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy !== null} onClick={() => void decide('Approved')}>
              {busy === 'Approved' ? 'Saving…' : 'Approve'}
            </Button>
            <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void decide('Resubmission')}>
              {busy === 'Resubmission' ? 'Saving…' : 'Resubmission'}
            </Button>
            <Button size="sm" variant="destructive" disabled={busy !== null} onClick={() => void decide('Rejected')}>
              {busy === 'Rejected' ? 'Saving…' : 'Reject'}
            </Button>
          </div>
        </div>
      ) : null}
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
