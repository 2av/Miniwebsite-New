import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { apiGet, apiSend, apiUploadForm, ApiError } from '@/shared/api/client'
import { useAuthSession } from '@/shared/auth/useAuthSession'
import { PortalPageHeader } from '@/components/layout/PortalPageHeader'
import { lookupIndianPin, type PinPlace } from '@/features/portal/pinLookup'

type VerificationData = {
  status: string
  message?: string | null
  canSubmit: boolean
  agreementPaid: boolean
  isLocked: boolean
  adminRemarks?: string | null
  gstNumber?: string | null
  accountHolder?: string | null
  accountNumber?: string | null
  ifscCode?: string | null
  upiId?: string | null
  electronicAcceptance: boolean
  panNumber?: string | null
  panFullName?: string | null
  addressLine?: string | null
  area?: string | null
  district?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  pincode?: string | null
  agreementTitle?: string | null
  agreementContentType?: string | null
  agreementVersion?: string | null
  agreementEffectiveDate?: string | null
  history: HistoryItem[]
}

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

type FormState = {
  panNumber: string
  panFullName: string
  addressLine: string
  area: string
  district: string
  city: string
  state: string
  country: string
  pincode: string
  accountHolder: string
  accountNumber: string
  confirmAccountNumber: string
  ifscCode: string
  upiId: string
  gstNumber: string
}

const EMPTY_FORM: FormState = {
  panNumber: '',
  panFullName: '',
  addressLine: '',
  area: '',
  district: '',
  city: '',
  state: '',
  country: 'India',
  pincode: '',
  accountHolder: '',
  accountNumber: '',
  confirmAccountNumber: '',
  ifscCode: '',
  upiId: '',
  gstNumber: '',
}

const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/
const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/
const PIN_PATTERN = /^[1-9][0-9]{5}$/
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

function pick(o: Record<string, unknown>, camel: string, pascal: string) {
  return o[camel] ?? o[pascal]
}

function text(value: unknown) {
  return typeof value === 'string' ? value : value == null ? '' : String(value)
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

function normalize(raw: unknown): VerificationData {
  const o = (raw ?? {}) as Record<string, unknown>
  return {
    status: text(pick(o, 'status', 'Status') ?? 'pending'),
    message: (pick(o, 'message', 'Message') as string | null) ?? null,
    canSubmit: Boolean(pick(o, 'canSubmit', 'CanSubmit')),
    agreementPaid: Boolean(pick(o, 'agreementPaid', 'AgreementPaid') ?? true),
    isLocked: Boolean(pick(o, 'isLocked', 'IsLocked')),
    adminRemarks: (pick(o, 'adminRemarks', 'AdminRemarks') as string | null) ?? null,
    gstNumber: (pick(o, 'gstNumber', 'GstNumber') as string | null) ?? null,
    accountHolder: (pick(o, 'accountHolder', 'AccountHolder') as string | null) ?? null,
    accountNumber: (pick(o, 'accountNumber', 'AccountNumber') as string | null) ?? null,
    ifscCode: (pick(o, 'ifscCode', 'IfscCode') as string | null) ?? null,
    upiId: (pick(o, 'upiId', 'UpiId') as string | null) ?? null,
    electronicAcceptance: Boolean(pick(o, 'electronicAcceptance', 'ElectronicAcceptance')),
    panNumber: (pick(o, 'panNumber', 'PanNumber') as string | null) ?? null,
    panFullName: (pick(o, 'panFullName', 'PanFullName') as string | null) ?? null,
    addressLine: (pick(o, 'addressLine', 'AddressLine') as string | null) ?? null,
    area: (pick(o, 'area', 'Area') as string | null) ?? null,
    district: (pick(o, 'district', 'District') as string | null) ?? null,
    city: (pick(o, 'city', 'City') as string | null) ?? null,
    state: (pick(o, 'state', 'State') as string | null) ?? null,
    country: (pick(o, 'country', 'Country') as string | null) ?? 'India',
    pincode: (pick(o, 'pincode', 'Pincode') as string | null) ?? null,
    agreementTitle: (pick(o, 'agreementTitle', 'AgreementTitle') as string | null) ?? null,
    agreementContentType: (pick(o, 'agreementContentType', 'AgreementContentType') as string | null) ?? null,
    agreementVersion: (pick(o, 'agreementVersion', 'AgreementVersion') as string | null) ?? null,
    agreementEffectiveDate: (pick(o, 'agreementEffectiveDate', 'AgreementEffectiveDate') as string | null) ?? null,
    history: normalizeHistory(pick(o, 'history', 'History')),
  }
}

function formFrom(page: VerificationData): FormState {
  const account = page.accountNumber || ''
  return {
    panNumber: page.panNumber || '',
    panFullName: page.panFullName || '',
    addressLine: page.addressLine || '',
    area: page.area || '',
    district: page.district || page.city || '',
    city: page.city || page.district || '',
    state: page.state || '',
    country: page.country || 'India',
    pincode: page.pincode || '',
    accountHolder: page.accountHolder || '',
    accountNumber: account,
    confirmAccountNumber: account,
    ifscCode: page.ifscCode || '',
    upiId: page.upiId || '',
    gstNumber: page.gstNumber || '',
  }
}

function statusView(status: string) {
  const key = status.trim().toLowerCase()
  if (key === 'approved' || key === 'verified') return { label: 'Approved', tone: 'ok' as const }
  if (key === 'rejected') return { label: 'Rejected', tone: 'danger' as const }
  if (key === 'resubmission' || key === 'resubmission required' || key === 'correction required' || key === 'resubmit')
    return { label: 'Correction Required', tone: 'warn' as const }
  if (key === 'under review') return { label: 'Under Review', tone: 'warn' as const }
  if (key === 'submitted' || key === 'pending review') return { label: 'Submitted for Verification', tone: 'warn' as const }
  return { label: 'Not Submitted', tone: 'neutral' as const }
}

function applyPinPlaces(form: FormState, found: PinPlace[]): FormState {
  const cities = [...new Set(found.map((place) => place.city))]
  const city = cities.includes(form.city) ? form.city : cities[0] || ''
  const inCity = found.filter((place) => place.city === city)
  const areaNames = [...new Set(inCity.map((place) => place.area))]
  const area = areaNames.includes(form.area) ? form.area : areaNames.length === 1 ? areaNames[0] : ''
  return {
    ...form,
    country: 'India',
    state: inCity[0]?.state || found[0]?.state || '',
    city,
    district: inCity[0]?.district || city,
    area,
  }
}

function validate(form: FormState, accepted: boolean, pinStatus: string, locked: boolean) {
  const errors: Partial<Record<keyof FormState | 'accepted', string>> = {}
  const pan = form.panNumber.trim().toUpperCase()
  if (!PAN_PATTERN.test(pan)) errors.panNumber = 'Enter a valid 10-character PAN (e.g. ABCDE1234F).'
  if (form.panFullName.trim().length < 2) errors.panFullName = 'Enter your full name as per PAN.'
  if (!form.addressLine.trim()) errors.addressLine = 'Address is required.'
  if (!form.area.trim()) errors.area = 'Select an area / locality.'
  if (!form.district.trim()) errors.district = 'District is required.'
  if (!form.state.trim()) errors.state = 'State is filled from the PIN code.'
  if (!form.country.trim()) errors.country = 'Country is required.'
  if (!PIN_PATTERN.test(form.pincode.trim())) errors.pincode = 'Enter a valid 6-digit PIN code.'
  else if (!locked && pinStatus !== 'ready') {
    errors.pincode = pinStatus === 'missing'
      ? 'No locality found for this PIN code.'
      : pinStatus === 'error'
        ? 'Unable to look up this PIN code. Try again.'
        : 'Looking up this PIN code…'
  }
  if (form.accountHolder.trim().length < 2) errors.accountHolder = 'Account holder name is required.'
  if (!/^\d{9,18}$/.test(form.accountNumber.trim()) && !form.accountNumber.includes('X'))
    errors.accountNumber = 'Account number should be 9 to 18 digits.'
  if (form.confirmAccountNumber.trim() !== form.accountNumber.trim())
    errors.confirmAccountNumber = 'Account numbers do not match.'
  if (!IFSC_PATTERN.test(form.ifscCode.trim().toUpperCase())) errors.ifscCode = 'Enter a valid IFSC code (e.g. SBIN0001234).'
  const upi = form.upiId.trim()
  if (upi && (upi.includes(' ') || !upi.includes('@') || upi.startsWith('@') || upi.endsWith('@')))
    errors.upiId = 'Enter a valid UPI ID (e.g. yourname@upi).'
  const gst = form.gstNumber.trim().toUpperCase()
  if (gst && !GSTIN_PATTERN.test(gst)) errors.gstNumber = 'Enter a valid 15-character GSTIN (e.g. 27ABCDE1234F1Z5).'
  if (!accepted) errors.accepted = 'Tick the box to confirm and accept the agreement.'
  return errors
}

function htmlToText(html: string) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function wrapLines(text: string, width: number) {
  const lines: string[] = []
  for (const raw of text.split('\n')) {
    const row = raw.trim()
    if (!row) {
      lines.push('')
      continue
    }
    let rest = row
    while (rest.length > width) {
      let cut = rest.lastIndexOf(' ', width)
      if (cut < 24) cut = width
      lines.push(rest.slice(0, cut).trim())
      rest = rest.slice(cut).trim()
    }
    lines.push(rest)
  }
  return lines
}

function pdfEscape(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function downloadPdf(filename: string, title: string, body: string) {
  const lines = wrapLines(`${title}\n\n${body}`, 88)
  const pageLines = 46
  const pages: string[][] = []
  for (let i = 0; i < lines.length; i += pageLines) pages.push(lines.slice(i, i + pageLines))
  if (pages.length === 0) pages.push([''])

  const objects: string[] = []
  const pageIds: number[] = []
  let nextId = 3
  const contentIds: number[] = []
  for (let p = 0; p < pages.length; p += 1) {
    pageIds.push(nextId)
    contentIds.push(nextId + 1)
    nextId += 2
  }
  const fontId = nextId
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`
  pages.forEach((page, index) => {
    const commands = ['BT', '/F1 11 Tf', '50 760 Td', '14 TL']
    page.forEach((line, lineIndex) => {
      if (lineIndex === 0) commands.push(`(${pdfEscape(line)}) Tj`)
      else commands.push(`T* (${pdfEscape(line)}) Tj`)
    })
    commands.push('ET')
    const stream = commands.join('\n')
    objects[pageIds[index]] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentIds[index]} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`
    objects[contentIds[index]] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  })
  objects[fontId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'

  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (let id = 1; id <= fontId; id += 1) {
    offsets[id] = pdf.length
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`
  }
  const xref = pdf.length
  pdf += `xref\n0 ${fontId + 1}\n`
  pdf += '0000000000 65535 f \n'
  for (let id = 1; id <= fontId; id += 1) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  pdf += `trailer << /Size ${fontId + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  const blob = new Blob([pdf], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

const FAILURE_MESSAGE =
  'Something went wrong while submitting your verification details. Please check your information and try again.'

export function VerificationPage() {
  const session = useAuthSession()
  const queryClient = useQueryClient()
  const email = session?.email
  const verificationQuery = useQuery({
    queryKey: ['portal-verification', email],
    enabled: Boolean(email),
    staleTime: 30_000,
    queryFn: async () => normalize(await apiGet<unknown>('/api/v1/portal/verification', { email })),
  })
  const [data, setData] = useState<VerificationData | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [accepted, setAccepted] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState | 'accepted', string>>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({
    pan: true,
    address: false,
    bank: false,
    gst: false,
    agreement: true,
    accept: true,
  })
  const [viewer, setViewer] = useState<{ title: string; html: string } | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [comment, setComment] = useState('')
  const [commentFile, setCommentFile] = useState<File | null>(null)
  const [commentBusy, setCommentBusy] = useState(false)
  const [commentNotice, setCommentNotice] = useState<string | null>(null)
  const [agreementBusy, setAgreementBusy] = useState<'view' | 'download' | null>(null)
  const [errorTick, setErrorTick] = useState(0)
  const [places, setPlaces] = useState<PinPlace[]>([])
  const [pinStatus, setPinStatus] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle')

  function showError(message: string) {
    setError(message)
    setErrorTick((tick) => tick + 1)
  }

  useEffect(() => {
    if (!errorTick) return
    document.getElementById('layoutSidenav_content')?.scrollTo({ top: 0, behavior: 'smooth' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [errorTick])

  useEffect(() => {
    if (!verificationQuery.data) return
    setData(verificationQuery.data)
    setForm(formFrom(verificationQuery.data))
    setAccepted(verificationQuery.data.isLocked && verificationQuery.data.electronicAcceptance)
  }, [verificationQuery.data])

  useEffect(() => {
    if (!verificationQuery.error) return
    showError(verificationQuery.error instanceof Error ? verificationQuery.error.message : 'Failed to load')
  }, [verificationQuery.error])

  const locked = Boolean(data?.isLocked)

  async function sendComment(event: React.FormEvent) {
    event.preventDefault()
    if (!session?.email || !data) return
    const statusKey = data.status.trim().toLowerCase()
    if (statusKey === 'approved' || statusKey === 'verified') return
    const text = comment.trim()
    if (!text && !commentFile) {
      setCommentNotice('Enter a comment or attach a file.')
      return
    }
    if (commentFile && commentFile.size > 2_500_000) {
      setCommentNotice('Attachment is too large (max ~2.5MB).')
      return
    }
    setCommentBusy(true)
    setCommentNotice(null)
    try {
      const body = new FormData()
      body.append('email', session.email)
      body.append('comment', text)
      if (commentFile) body.append('file', commentFile)
      const res = await apiUploadForm<unknown>('/api/v1/portal/verification-comment', body)
      setComment('')
      setCommentFile(null)
      setCommentNotice(res.message || 'Comment sent.')
      await queryClient.invalidateQueries({ queryKey: ['portal-verification', session.email] })
    } catch (err) {
      setCommentNotice(err instanceof Error ? err.message : 'Unable to send the comment.')
    } finally {
      setCommentBusy(false)
    }
  }

  useEffect(() => {
    if (locked) return
    const pin = form.pincode.trim()
    if (!PIN_PATTERN.test(pin)) {
      setPlaces([])
      setPinStatus('idle')
      return
    }
    let cancelled = false
    setPinStatus('loading')
    lookupIndianPin(pin)
      .then((found) => {
        if (cancelled) return
        setPlaces(found)
        if (!found.length) {
          setPinStatus('missing')
          setForm((current) => ({ ...current, country: 'India', state: '', city: '', district: '', area: '' }))
          return
        }
        setPinStatus('ready')
        setForm((current) => applyPinPlaces(current, found))
      })
      .catch(() => {
        if (cancelled) return
        setPlaces([])
        setPinStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [form.pincode, locked])

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => {
      if (!current[key]) return current
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  async function loadAgreement() {
    const type = data?.agreementContentType || 'franchisee_agreement'
    const raw = await apiGet<Record<string, unknown>>(`/api/v1/public/content/${encodeURIComponent(type)}`)
    const title = text(raw.title ?? raw.Title ?? data?.agreementTitle ?? 'ShareBizz Partner Agreement')
    const html = text(raw.contentHtml ?? raw.ContentHtml ?? raw.content ?? raw.Content ?? '')
    return { title, html }
  }

  async function viewAgreement() {
    setAgreementBusy('view')
    setError(null)
    try {
      setViewer(await loadAgreement())
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Unable to open the agreement.')
    } finally {
      setAgreementBusy(null)
    }
  }

  async function downloadAgreement() {
    setAgreementBusy('download')
    setError(null)
    try {
      const doc = await loadAgreement()
      const version = data?.agreementVersion || 'SB-PA-2026.1'
      const effective = data?.agreementEffectiveDate || ''
      const body = htmlToText(doc.html) || 'The agreement text is not available yet. Please contact ShareBizz.'
      downloadPdf(
        `ShareBizz-Partner-Agreement-${version}.pdf`,
        `${doc.title}\nVersion ${version}${effective ? `\nEffective ${effective}` : ''}`,
        body,
      )
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Unable to download the agreement.')
    } finally {
      setAgreementBusy(null)
    }
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!session?.email || !data || data.isLocked) return
    const problems = validate(form, accepted, pinStatus, locked)
    setErrors(problems)
    if (Object.keys(problems).length > 0) {
      showError('Please complete the required fields before submitting.')
      setOpen({ pan: true, address: true, bank: true, gst: true, agreement: true, accept: true })
      return
    }
    setBusy(true)
    setError(null)
    try {
      await apiSend<unknown>('post', '/api/v1/portal/verification', {
        email: session.email,
        panNumber: form.panNumber.trim().toUpperCase(),
        panFullName: form.panFullName.trim(),
        addressLine: form.addressLine.trim(),
        area: form.area.trim(),
        district: form.district.trim(),
        city: form.district.trim(),
        state: form.state.trim(),
        country: 'India',
        pincode: form.pincode.trim(),
        accountHolder: form.accountHolder.trim(),
        accountNumber: form.accountNumber.trim(),
        confirmAccountNumber: form.confirmAccountNumber.trim(),
        ifscCode: form.ifscCode.trim().toUpperCase(),
        upiId: form.upiId.trim(),
        gstNumber: form.gstNumber.trim().toUpperCase(),
        hasGst: Boolean(form.gstNumber.trim()),
        electronicAcceptance: true,
        agreementVersion: data.agreementVersion,
      })
      await queryClient.invalidateQueries({ queryKey: ['portal-verification', session.email] })
      const page = queryClient.getQueryData<VerificationData>(['portal-verification', session.email])
      if (page) {
        setData(page)
        setForm(formFrom(page))
        setAccepted(page.isLocked && page.electronicAcceptance)
      }
    } catch (err) {
      showError(err instanceof ApiError ? err.message || FAILURE_MESSAGE : FAILURE_MESSAGE)
    } finally {
      setBusy(false)
    }
  }

  const status = data ? statusView(data.status) : null
  const canSendComment = Boolean(data) && status?.label !== 'Approved'
  const districts = useMemo(() => {
    const list = [...new Set(places.map((place) => place.district))]
    return list.length ? list : form.district ? [form.district] : []
  }, [places, form.district])
  const areas = useMemo(() => {
    const list = [...new Set(places.filter((place) => place.district === form.district).map((place) => place.area))]
    return list.length ? list : form.area ? [form.area] : []
  }, [places, form.district, form.area])

  function onDistrictChange(district: string) {
    const inDistrict = places.filter((place) => place.district === district)
    const areaNames = [...new Set(inDistrict.map((place) => place.area))]
    setForm((current) => ({
      ...current,
      city: district,
      district,
      state: inDistrict[0]?.state || current.state,
      area: areaNames.length === 1 ? areaNames[0] : '',
    }))
    setErrors((current) => {
      const next = { ...current }
      delete next.city
      delete next.district
      delete next.area
      return next
    })
  }

  return (
    <>
      <PortalPageHeader
        title="Document Verification"
        subtitle="Complete your verification details to activate your account for all eligible features, including payouts, commissions and partner benefits."
      />

      {!data && !error ? <p className="mw-helper-text">Loading…</p> : null}
      {error ? <div className="dv-status dv-status-danger" role="alert">{error}</div> : null}

      {data ? (
        <form className="dv-page" onSubmit={onSubmit}>
          {!data.agreementPaid ? (
            <div className="dv-status dv-status-warn">
              Document verification opens after payment. <Link to="/payment/membership">Pay membership</Link>
            </div>
          ) : null}

          {status?.label === 'Approved' ? (
            <div className="dv-approved-row">
              <span className="dv-approved">
                <i className="fa fa-check-circle" aria-hidden />
                Approved
              </span>
              {data.history.length > 0 ? (
                <button type="button" className="dv-history-btn" aria-label="Review history" onClick={() => setHistoryOpen(true)}>
                  <i className="fa fa-history" aria-hidden />
                </button>
              ) : null}
            </div>
          ) : status && status.tone !== 'neutral' && data.message ? (
            <div className={`dv-status dv-status-${status.tone}`}>
              <div className="dv-status-row">
                <div>
                  <strong>{status.label}</strong>
                  <span>{data.message}</span>
                  {data.adminRemarks && data.history.length === 0 ? <div className="dv-remarks">Remarks: {data.adminRemarks}</div> : null}
                </div>
                {data.history.length > 0 ? (
                  <button type="button" className="dv-history-btn" aria-label="Review history" onClick={() => setHistoryOpen(true)}>
                    <i className="fa fa-history" aria-hidden />
                  </button>
                ) : null}
              </div>
            </div>
          ) : data.history.length > 0 ? (
            <div className="dv-approved-row">
              <button type="button" className="dv-history-btn" aria-label="Review history" onClick={() => setHistoryOpen(true)}>
                <i className="fa fa-history" aria-hidden />
              </button>
            </div>
          ) : null}

          <section className="dv-banner">
            <span className="dv-banner-icon" aria-hidden>
              <i className="fa fa-shield" />
            </span>
            <div>
              <h2>Why is this required?</h2>
              <p>
                These details help us verify your identity, maintain compliance, set up your payouts and complete the partner agreement with ShareBizz.
              </p>
            </div>
          </section>

          <Section
            id="pan"
            number="01"
            title="PAN Verification"
            icon="fa-id-card"
            badge="Mandatory"
            open={open.pan}
            onToggle={() => setOpen((current) => ({ ...current, pan: !current.pan }))}
          >
            <div className="dv-grid">
              <Field label="PAN Number" required error={errors.panNumber}>
                <input
                  value={form.panNumber}
                  maxLength={10}
                  placeholder="Enter 10-character PAN (e.g. ABCDE1234F)"
                  disabled={locked}
                  onChange={(event) => setField('panNumber', event.target.value.toUpperCase())}
                />
              </Field>
              <Field label="Full Name as per PAN" required error={errors.panFullName}>
                <input
                  value={form.panFullName}
                  placeholder="Enter your full name (e.g. Rahul Sharma)"
                  disabled={locked}
                  onChange={(event) => setField('panFullName', event.target.value)}
                />
              </Field>
            </div>
          </Section>

          <Section
            id="address"
            number="02"
            title="Address Verification"
            icon="fa-map-marker"
            badge="Mandatory"
            open={open.address}
            onToggle={() => setOpen((current) => ({ ...current, address: !current.address }))}
          >
            <div className="dv-grid dv-address">
              <Field label="Address" required error={errors.addressLine} className="dv-span-3">
                <input
                  value={form.addressLine}
                  placeholder="Enter house number, building, street, etc."
                  disabled={locked}
                  onChange={(event) => setField('addressLine', event.target.value)}
                />
              </Field>
              <Field label="Country" required error={errors.country}>
                <select value="India" disabled>
                  <option value="India">India</option>
                </select>
              </Field>
              <Field
                label="PIN Code"
                required
                error={errors.pincode}
                hint={pinStatus === 'loading' ? 'Finding state, district and localities…' : undefined}
              >
                <input
                  inputMode="numeric"
                  maxLength={6}
                  value={form.pincode}
                  placeholder="Enter 6-digit PIN code"
                  disabled={locked}
                  onChange={(event) => {
                    const pin = event.target.value.replace(/\D/g, '').slice(0, 6)
                    setForm((current) => ({ ...current, pincode: pin, state: '', city: '', district: '', area: '', country: 'India' }))
                    setPlaces([])
                    setErrors((current) => {
                      const next = { ...current }
                      delete next.pincode
                      delete next.state
                      delete next.city
                      delete next.district
                      delete next.area
                      return next
                    })
                  }}
                />
              </Field>
              <Field label="State" required error={errors.state}>
                <input value={form.state} placeholder="Auto-filled from PIN" readOnly disabled />
              </Field>
              <Field label="District" required error={errors.district}>
                {districts.length > 1 ? (
                  <select value={form.district} disabled={locked} onChange={(event) => onDistrictChange(event.target.value)}>
                    <option value="">Select district</option>
                    {districts.map((district) => (
                      <option key={district} value={district}>{district}</option>
                    ))}
                  </select>
                ) : (
                  <input value={form.district} placeholder="Auto-filled from PIN" readOnly disabled />
                )}
              </Field>
              <Field label="Area/Locality" required error={errors.area}>
                <select
                  value={form.area}
                  disabled={locked || pinStatus !== 'ready'}
                  onChange={(event) => setField('area', event.target.value)}
                >
                  <option value="">{areas.length ? 'Select area / locality' : 'Available after PIN lookup'}</option>
                  {areas.map((area) => (
                    <option key={area} value={area}>{area}</option>
                  ))}
                </select>
              </Field>
            </div>
          </Section>

          <Section
            id="bank"
            number="03"
            title="Bank / UPI Verification"
            icon="fa-university"
            badge="Mandatory"
            open={open.bank}
            onToggle={() => setOpen((current) => ({ ...current, bank: !current.bank }))}
          >
            <div className="dv-grid">
              <Field label="Account Holder Name" required error={errors.accountHolder}>
                <input
                  value={form.accountHolder}
                  placeholder="Enter bank account holder name"
                  disabled={locked}
                  onChange={(event) => setField('accountHolder', event.target.value)}
                />
              </Field>
              <Field label="Account Number" required error={errors.accountNumber}>
                <input
                  inputMode="numeric"
                  autoComplete="off"
                  value={form.accountNumber}
                  placeholder="Enter account number"
                  disabled={locked}
                  onChange={(event) => setField('accountNumber', event.target.value.replace(/[^\d]/g, ''))}
                />
              </Field>
              <Field label="Confirm Account Number" required error={errors.confirmAccountNumber}>
                <input
                  inputMode="numeric"
                  autoComplete="off"
                  value={form.confirmAccountNumber}
                  placeholder="Re-enter account number"
                  disabled={locked}
                  onChange={(event) => setField('confirmAccountNumber', event.target.value.replace(/[^\d]/g, ''))}
                />
              </Field>
              <Field label="IFSC Code" required error={errors.ifscCode}>
                <input
                  value={form.ifscCode}
                  maxLength={11}
                  placeholder="Enter IFSC code (e.g. SBIN0001234)"
                  disabled={locked}
                  onChange={(event) => setField('ifscCode', event.target.value.toUpperCase())}
                />
              </Field>
              <Field label="UPI ID (Optional)" error={errors.upiId}>
                <input
                  value={form.upiId}
                  placeholder="Enter your UPI ID (e.g. yourname@upi)"
                  disabled={locked}
                  onChange={(event) => setField('upiId', event.target.value)}
                />
              </Field>
            </div>
          </Section>

          <Section
            id="gst"
            number="04"
            title="GST Registration"
            icon="fa-file-text-o"
            badge="Optional"
            optional
            open={open.gst}
            onToggle={() => setOpen((current) => ({ ...current, gst: !current.gst }))}
          >
            <div className="dv-grid">
              <Field label="GSTIN (Optional)" error={errors.gstNumber}>
                <input
                  value={form.gstNumber}
                  maxLength={15}
                  placeholder="Enter 15-character GSTIN (e.g. 27ABCDE1234F1Z5)"
                  disabled={locked}
                  onChange={(event) => setField('gstNumber', event.target.value.toUpperCase())}
                />
              </Field>
              <div className="dv-gst-note">
                <i className="fa fa-info-circle" aria-hidden />
                <span>
                  Provide your GSTIN if you are GST-registered and wish to be considered for applicable GST benefits (e.g. Input Tax Credit), subject to applicable rules.
                </span>
              </div>
            </div>
          </Section>

          <Section
            id="agreement"
            number="05"
            title="Agreement"
            icon="fa-file-text"
            open={open.agreement}
            onToggle={() => setOpen((current) => ({ ...current, agreement: !current.agreement }))}
          >
            <p className="dv-help">
              Please read the {data.agreementTitle || 'ShareBizz Partner Agreement'} carefully before giving your acceptance.
            </p>
            <div className="dv-actions">
              <button type="button" className="dv-outline" disabled={agreementBusy !== null} onClick={() => void viewAgreement()}>
                <i className="fa fa-eye" aria-hidden /> {agreementBusy === 'view' ? 'Opening…' : 'View Agreement'}
              </button>
              <button type="button" className="dv-outline" disabled={agreementBusy !== null} onClick={() => void downloadAgreement()}>
                <i className="fa fa-download" aria-hidden /> {agreementBusy === 'download' ? 'Preparing…' : 'Download Agreement (PDF)'}
              </button>
            </div>
            <p className="dv-meta">
              Version {data.agreementVersion || 'SB-PA-2026.1'}
              {data.agreementEffectiveDate ? ` · Effective ${data.agreementEffectiveDate}` : ''}
            </p>
          </Section>

          <Section
            id="accept"
            number="06"
            title="Electronic Acceptance"
            icon="fa-shield"
            open={open.accept}
            onToggle={() => setOpen((current) => ({ ...current, accept: !current.accept }))}
          >
            <div className="dv-accept">
              <h3>I hereby confirm that:</h3>
              <ul>
                <li>All the information provided above (PAN, address, bank/UPI and GSTIN, if any) is true, correct and complete to the best of my knowledge.</li>
                <li>I have read, understood and agree to the terms and conditions of the ShareBizz Partner Agreement.</li>
                <li>I understand that incorrect or invalid bank or UPI details may result in payment failure, delay or non-receipt of payouts/commissions, and ShareBizz shall not be responsible for such errors arising from the incorrect details provided by me.</li>
                <li>I agree to notify ShareBizz of any changes in my details (e.g. address, bank, UPI or GSTIN) in a timely manner.</li>
              </ul>
              <label className="dv-check">
                <input
                  type="checkbox"
                  checked={accepted}
                  disabled={locked}
                  onChange={(event) => {
                    setAccepted(event.target.checked)
                    setErrors((current) => {
                      if (!current.accepted) return current
                      const next = { ...current }
                      delete next.accepted
                      return next
                    })
                  }}
                />
                <span>
                  I confirm that the above information is accurate and complete, and that I have read, understood and agree to the ShareBizz Partner Agreement and the declarations mentioned above.
                </span>
              </label>
              {errors.accepted ? <p className="dv-field-error">{errors.accepted}</p> : null}
            </div>
          </Section>

          {!locked ? (
            <button className="dv-submit" type="submit" disabled={busy || !data.agreementPaid || !data.canSubmit}>
              <i className="fa fa-paper-plane" aria-hidden /> {busy ? 'Submitting…' : 'Submit for Verification'}
            </button>
          ) : null}
        </form>
      ) : null}

      {data && (canSendComment || data.history.some((item) => item.kind === 'comment' || item.comment)) ? (
        <section className="dv-comment">
          <h2>Comment</h2>
          {canSendComment ? (
            <p className="dv-help">Send a message to the ShareBizz verification team. You can attach one file if needed.</p>
          ) : null}
          {data.history.some((item) => item.kind === 'comment' || item.comment) ? (
            <ol className="dv-thread-list">
              {data.history
                .filter((item) => item.kind === 'comment' || Boolean(item.comment) || Boolean(item.attachmentUrl))
                .map((item, index) => (
                  <li key={`${item.kind}-${item.atDisplay}-${index}`} className={item.fromAdmin ? `is-${item.kind}` : 'is-submitted'}>
                    <div>
                      <strong>{item.fromAdmin ? 'ShareBizz team' : 'You'}</strong>
                      <span>{item.atDisplay}</span>
                    </div>
                    {item.comment ? <p>{item.comment}</p> : null}
                    {item.attachmentUrl ? (
                      <p>
                        <a href={item.attachmentUrl} target="_blank" rel="noopener noreferrer">
                          {item.attachmentName || 'View attachment'}
                        </a>
                      </p>
                    ) : null}
                  </li>
                ))}
            </ol>
          ) : null}
          {canSendComment ? (
            <form className="dv-comment-form" onSubmit={(event) => void sendComment(event)}>
              <label htmlFor="dv-comment-text">Message</label>
              <textarea
                id="dv-comment-text"
                value={comment}
                maxLength={2000}
                rows={4}
                placeholder="Write your comment or question"
                onChange={(event) => setComment(event.target.value)}
              />
              <label className="dv-comment-file">
                <span>Attachment (optional)</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,image/jpeg,image/png,image/gif,image/webp,application/pdf"
                  onChange={(event) => setCommentFile(event.target.files?.[0] ?? null)}
                />
                {commentFile ? (
                  <em>
                    {commentFile.name}
                    <button type="button" onClick={() => setCommentFile(null)}>
                      Remove
                    </button>
                  </em>
                ) : (
                  <em>JPG, PNG, GIF, WebP, or PDF. Max 2.5MB.</em>
                )}
              </label>
              <button type="submit" className="dv-comment-send" disabled={commentBusy}>
                {commentBusy ? 'Sending…' : 'Send'}
              </button>
              {commentNotice ? <p className="dv-comment-notice">{commentNotice}</p> : null}
            </form>
          ) : null}
        </section>
      ) : null}

      {historyOpen ? (
        <div className="mw-modal is-open" role="dialog" aria-modal aria-label="Review history" onClick={() => setHistoryOpen(false)}>
          <div className="mw-modal-backdrop" />
          <div className="mw-modal-panel mw-modal-lg" onClick={(event) => event.stopPropagation()}>
            <div className="mw-modal-header">
              <h2 className="mw-modal-title">Review history</h2>
              <button type="button" className="mw-modal-close" onClick={() => setHistoryOpen(false)}>×</button>
            </div>
            <div className="mw-modal-body">
              <ol className="dv-thread-list">
                {data?.history.map((item, index) => (
                  <li key={`${item.kind}-${item.atDisplay}-${index}`} className={item.fromAdmin ? `is-${item.kind}` : 'is-submitted'}>
                    <div>
                      <strong>{item.label}</strong>
                      <span>{item.atDisplay}</span>
                    </div>
                    {item.actor ? <p className="dv-thread-actor">{item.fromAdmin ? 'Reviewer' : 'You'}: {item.actor}</p> : null}
                    {item.comment ? <p>{item.comment}</p> : null}
                    {item.attachmentUrl ? (
                      <p>
                        <a href={item.attachmentUrl} target="_blank" rel="noopener noreferrer">
                          {item.attachmentName || 'View attachment'}
                        </a>
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      ) : null}

      {viewer ? (
        <div className="mw-modal is-open" role="dialog" aria-modal aria-label={viewer.title} onClick={() => setViewer(null)}>
          <div className="mw-modal-backdrop" />
          <div className="mw-modal-panel mw-modal-lg" onClick={(event) => event.stopPropagation()}>
            <div className="mw-modal-header">
              <h2 className="mw-modal-title">{viewer.title}</h2>
              <button type="button" className="mw-modal-close" onClick={() => setViewer(null)}>×</button>
            </div>
            <div className="mw-modal-body">
              <p className="dv-meta">
                Version {data?.agreementVersion || 'SB-PA-2026.1'}
                {data?.agreementEffectiveDate ? ` · Effective ${data.agreementEffectiveDate}` : ''}
              </p>
              <div className="dv-agreement" dangerouslySetInnerHTML={{ __html: viewer.html || '<p>Agreement text is not available yet.</p>' }} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

function Section({
  number,
  title,
  icon,
  badge,
  optional,
  open,
  onToggle,
  children,
}: {
  id: string
  number: string
  title: string
  icon: string
  badge?: string
  optional?: boolean
  open: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <section className={`dv-section${open ? ' is-open' : ' is-closed'}`}>
      <button type="button" className="dv-section-head" aria-expanded={open} onClick={onToggle}>
        <span className="dv-section-icon" aria-hidden>
          <i className={`fa ${icon}`} />
        </span>
        <span className="dv-section-num">{number}</span>
        <span className="dv-section-heading">
          <span className="dv-section-title">{title}</span>
          {badge ? <span className={`dv-badge ${optional ? 'dv-badge-optional' : 'dv-badge-required'}`}>{badge}</span> : null}
        </span>
        <i className="fa fa-chevron-down dv-chevron" aria-hidden />
      </button>
      <div className="dv-section-body">{children}</div>
    </section>
  )
}

function Field({
  label,
  required,
  error,
  hint,
  className,
  children,
}: {
  label: string
  required?: boolean
  error?: string
  hint?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={className ? `dv-field ${className}` : 'dv-field'}>
      <label>
        {label} {required ? <span className="req">*</span> : null}
      </label>
      {children}
      {error ? <p className="dv-field-error">{error}</p> : hint ? <p className="dv-field-hint">{hint}</p> : null}
    </div>
  )
}
