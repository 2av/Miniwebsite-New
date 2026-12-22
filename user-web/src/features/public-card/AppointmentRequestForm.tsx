import { useMemo, useState, type FormEvent } from 'react'
import {
  appointmentPriceLabel,
  bookableServices,
  defaultAppointmentConfig,
  fillAppointmentMessage,
  formatAppointmentDate,
  formatAppointmentTime,
  loadLocalAppointmentConfig,
  parseAppointmentConfig,
  type AppointmentConfig,
} from '@/features/website/appointmentConfig'
import { apiSend } from '@/shared/api/client'
import { appointmentLink } from '@/features/public-card/publicCardParts'

export function readPublicAppointmentConfig(cardId: number | undefined, raw: unknown): AppointmentConfig {
  const saved = parseAppointmentConfig(raw)
  if (saved && saved.picked.length > 0) return saved
  if (cardId && cardId > 0) {
    const local = loadLocalAppointmentConfig(cardId)
    if (local.picked.length > 0) return local
  }
  return saved ?? defaultAppointmentConfig()
}

export function AppointmentRequestForm({
  slug,
  config,
  phone,
  whatsapp,
  email,
  onClose,
}: {
  slug: string
  config: AppointmentConfig
  phone: string
  whatsapp: string
  email: string
  onClose: () => void
}) {
  const services = useMemo(() => bookableServices(config), [config])
  const [serviceId, setServiceId] = useState(services[0]?.id ?? '')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const selected = services.find((row) => row.id === serviceId) ?? services[0]
  const price = selected ? appointmentPriceLabel(selected.price) : ''

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!selected) {
      setError('No appointment services are available yet.')
      return
    }
    if (!date || !time || !name.trim() || mobile.replace(/\D/g, '').length < 10) {
      setError('Enter service, date, time, name, and a valid mobile number.')
      return
    }
    if (!slug.trim()) {
      setError('This profile cannot save appointment requests yet.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await apiSend('post', `/api/v1/public/cards/${encodeURIComponent(slug)}/appointments`, {
        customerName: name.trim(),
        mobile: mobile.trim(),
        serviceName: selected.name,
        preferredDate: formatAppointmentDate(date),
        preferredTime: formatAppointmentTime(time),
        price: config.showPricing ? price : null,
      })
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : 'Could not save this appointment request.')
      return
    }
    setBusy(false)
    const message = fillAppointmentMessage(
      config.template,
      {
        name: name.trim(),
        mobile: mobile.trim(),
        service: selected.name,
        date: formatAppointmentDate(date),
        time: formatAppointmentTime(time),
        price,
      },
      config.showPricing,
    )
    const wa = whatsapp.replace(/\D/g, '')
    if (wa) {
      window.open(`https://wa.me/${wa}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer')
      onClose()
      return
    }
    const mail = email.trim()
    if (mail) {
      window.location.href = `mailto:${mail}?subject=${encodeURIComponent('Appointment request')}&body=${encodeURIComponent(message)}`
      onClose()
      return
    }
    const fallback = appointmentLink(phone, whatsapp, email)
    if (fallback) {
      window.location.href = fallback.href
      onClose()
      return
    }
    setError('This profile has no WhatsApp, phone, or email for appointment requests.')
  }

  return (
    <div className="mw-appt-modal" role="dialog" aria-modal="true" aria-labelledby="mw-appt-title">
      <button type="button" className="mw-appt-backdrop" aria-label="Close appointment form" onClick={onClose} />
      <form className="mw-appt-card" onSubmit={submit}>
        <button type="button" className="mw-appt-close" aria-label="Close" onClick={onClose}>
          <i className="fas fa-times" />
        </button>
        <strong id="mw-appt-title">
          <i className="fas fa-calendar-check" aria-hidden="true" /> Book an Appointment
        </strong>
        {services.length === 0 ? <p className="mw-appt-empty">No appointment services are available yet.</p> : null}
        <div className="mw-appt-fields">
          <label>
            Select Service
            <select value={selected?.id ?? ''} onChange={(event) => setServiceId(event.target.value)} required disabled={services.length === 0}>
              {services.length === 0 ? <option value="">Select a service</option> : null}
              {services.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                  {config.showPricing && appointmentPriceLabel(row.price) !== 'On request' ? ` · ${appointmentPriceLabel(row.price)}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            Preferred Date
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
          </label>
          <label>
            Preferred Time
            <input type="time" value={time} onChange={(event) => setTime(event.target.value)} required />
          </label>
          <label>
            Your Name
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Your Name" required />
          </label>
          <label>
            Mobile Number
            <input value={mobile} onChange={(event) => setMobile(event.target.value)} placeholder="Mobile Number" inputMode="tel" required />
          </label>
        </div>
        {error ? <p className="mw-appt-error">{error}</p> : null}
        <button type="submit" className="mw-appt-request" disabled={services.length === 0 || busy}>
          {busy ? 'Saving…' : 'Request Appointment →'}
        </button>
        <small>Request only — business confirmation required.</small>
      </form>
      <style>{`
        .mw-appt-modal { position: fixed; inset: 0; z-index: 120; display: grid; place-items: center; padding: 16px; }
        .mw-appt-backdrop { position: absolute; inset: 0; border: 0; background: rgba(15, 23, 42, 0.55); cursor: pointer; }
        .mw-appt-card { position: relative; width: min(440px, 100%); border: 1px solid #f3d3e4; border-radius: 16px; background: #fff; padding: 18px 16px 16px; color: #1e1b4b; box-shadow: 0 18px 40px rgba(15, 23, 42, 0.22); }
        .mw-appt-card strong { display: flex; gap: 8px; align-items: center; color: #9d174d; font-size: 16px; }
        .mw-appt-close { position: absolute; top: 10px; right: 10px; width: 32px; height: 32px; border: 0; border-radius: 999px; background: #fff7fb; color: #9d174d; cursor: pointer; }
        .mw-appt-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 14px 0 12px; }
        .mw-appt-fields label { display: flex; flex-direction: column; gap: 4px; font-size: 11px; font-weight: 700; color: #64748b; }
        .mw-appt-fields label:first-child, .mw-appt-fields label:nth-child(4), .mw-appt-fields label:nth-child(5) { grid-column: 1 / -1; }
        .mw-appt-fields select, .mw-appt-fields input { min-height: 40px; border: 1px solid #f1e4ee; border-radius: 10px; background: #fff; padding: 8px 10px; color: #1e1b4b; font-size: 13px; font-weight: 600; }
        .mw-appt-request { display: block; width: 100%; text-align: center; border: 0; border-radius: 12px; background: #6C2EFF; color: #fff; font-weight: 700; padding: 10px; cursor: pointer; }
        .mw-appt-request:disabled { opacity: 0.55; cursor: default; }
        .mw-appt-card small, .mw-appt-empty { display: block; margin-top: 8px; color: #94a3b8; font-size: 12px; }
        .mw-appt-error { margin: 0 0 10px; color: #b91c1c; font-size: 13px; font-weight: 600; }
        @media (max-width: 520px) { .mw-appt-fields { grid-template-columns: 1fr; } .mw-appt-fields label { grid-column: auto; } }
      `}</style>
    </div>
  )
}
