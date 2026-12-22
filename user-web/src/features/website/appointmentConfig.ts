export type PickedService = {
  id: string
  sourceKey: string
  name: string
  price: string
  category: string
  active: boolean
  included: boolean
}

export type AppointmentConfig = {
  showPricing: boolean
  picked: PickedService[]
  template: string
}

export const DEFAULT_APPOINTMENT_TEMPLATE = `Hello, I would like to request an appointment.
• Name: {{name}}
• Mobile: {{mobile}}
• Service: {{service}}
• Preferred Date: {{date}}
• Preferred Time: {{time}}
• Price: {{price}}
Please confirm the availability.
Thank you!`

export function appointmentStorageKey(cardId: number) {
  return `mw-appt:${cardId}`
}

export function defaultAppointmentConfig(): AppointmentConfig {
  return {
    showPricing: true,
    picked: [],
    template: DEFAULT_APPOINTMENT_TEMPLATE,
  }
}

function readPicked(value: unknown): PickedService[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      const row = (item ?? {}) as Partial<PickedService>
      const name = String(row.name ?? '').trim()
      if (!name) return null
      return {
        id: String(row.id || `a:${crypto.randomUUID()}`),
        sourceKey: String(row.sourceKey ?? ''),
        name,
        price: String(row.price ?? ''),
        category: String(row.category ?? ''),
        active: row.active !== false,
        included: row.included !== false,
      }
    })
    .filter((item): item is PickedService => item != null)
}

export function parseAppointmentConfig(raw: unknown): AppointmentConfig | null {
  if (raw == null || raw === '') return null
  try {
    const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Partial<AppointmentConfig>
    if (!parsed || typeof parsed !== 'object') return null
    return {
      showPricing: parsed.showPricing !== false,
      picked: readPicked(parsed.picked),
      template: typeof parsed.template === 'string' && parsed.template.trim() ? parsed.template : DEFAULT_APPOINTMENT_TEMPLATE,
    }
  } catch {
    return null
  }
}

export function loadLocalAppointmentConfig(cardId: number): AppointmentConfig {
  try {
    return parseAppointmentConfig(localStorage.getItem(appointmentStorageKey(cardId))) ?? defaultAppointmentConfig()
  } catch {
    return defaultAppointmentConfig()
  }
}

export function saveLocalAppointmentConfig(cardId: number, config: AppointmentConfig) {
  localStorage.setItem(appointmentStorageKey(cardId), JSON.stringify(config))
}

export function bookableServices(config: AppointmentConfig) {
  return config.picked.filter((row) => row.included && row.active)
}

export function appointmentPriceLabel(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return 'On request'
  if (trimmed.startsWith('₹') || /[a-z]/i.test(trimmed)) return trimmed
  const amount = Number(trimmed)
  if (Number.isFinite(amount) && amount > 0) return `₹${amount.toLocaleString('en-IN')}`
  return trimmed
}

export function fillAppointmentMessage(
  template: string,
  values: { name: string; mobile: string; service: string; date: string; time: string; price: string },
  showPricing: boolean,
) {
  const body = template
    .replaceAll('{{name}}', values.name)
    .replaceAll('{{mobile}}', values.mobile)
    .replaceAll('{{service}}', values.service || 'Service')
    .replaceAll('{{date}}', values.date)
    .replaceAll('{{time}}', values.time)
    .replaceAll('{{price}}', showPricing ? values.price : '')
  if (showPricing) return body
  return body
    .split('\n')
    .filter((line) => !line.includes('Price:'))
    .join('\n')
}

export function formatAppointmentDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function formatAppointmentTime(value: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return value
  const hours = Number(match[1])
  const minutes = match[2]
  const suffix = hours >= 12 ? 'PM' : 'AM'
  const hour12 = hours % 12 || 12
  return `${hour12}:${minutes} ${suffix}`
}
