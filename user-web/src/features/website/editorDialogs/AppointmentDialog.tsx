import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { websiteApi } from '@/features/website/websiteApi'
import { useProfileEdit, type OwnedOffer, type OwnedProduct, type OwnedService } from '@/features/website/profileEditContext'
import { EditorDialog } from '@/features/website/profileEditorUi'
import { messageOf } from '@/features/website/profileEditorModel'

type Source = 'profile' | 'offer' | 'custom'

type CustomService = {
  id: string
  name: string
  price: string
  category: string
  active: boolean
  included: boolean
}

type Config = {
  showPricing: boolean
  includedOff: string[]
  inactive: string[]
  priceOverrides: Record<string, string>
  custom: CustomService[]
  template: string
}

type Row = {
  key: string
  name: string
  price: string
  source: Source
  sourceLabel: string
  category: string
  active: boolean
  included: boolean
  locked: boolean
}

type Draft = {
  key: string | null
  source: Source
  name: string
  price: string
  category: string
  active: boolean
}

const SAMPLE = {
  name: 'Priya Sharma',
  mobile: '+91 98765 43210',
  dateShort: '25 Apr 2025',
  dateLong: '25 April 2025',
  time: '11:00 AM',
}

const DEFAULT_TEMPLATE = `Hello, I would like to request an appointment.
• Name: {{name}}
• Mobile: {{mobile}}
• Service: {{service}}
• Preferred Date: {{date}}
• Preferred Time: {{time}}
• Price: {{price}}
Please confirm the availability.
Thank you!`

function storageKey(cardId: number) {
  return `mw-appt:${cardId}`
}

function defaultConfig(): Config {
  return {
    showPricing: true,
    includedOff: [],
    inactive: [],
    priceOverrides: {},
    custom: [],
    template: DEFAULT_TEMPLATE,
  }
}

function loadConfig(cardId: number): Config {
  try {
    const raw = localStorage.getItem(storageKey(cardId))
    if (!raw) return defaultConfig()
    const parsed = JSON.parse(raw) as Partial<Config>
    return {
      ...defaultConfig(),
      ...parsed,
      includedOff: Array.isArray(parsed.includedOff) ? parsed.includedOff : [],
      inactive: Array.isArray(parsed.inactive) ? parsed.inactive : [],
      priceOverrides: parsed.priceOverrides && typeof parsed.priceOverrides === 'object' ? parsed.priceOverrides : {},
      custom: Array.isArray(parsed.custom) ? parsed.custom : [],
      template: typeof parsed.template === 'string' && parsed.template.trim() ? parsed.template : DEFAULT_TEMPLATE,
    }
  } catch {
    return defaultConfig()
  }
}

function money(amount: number) {
  if (!amount) return ''
  return `₹${amount.toLocaleString('en-IN')}`
}

function priceLabel(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return 'On request'
  if (trimmed.startsWith('₹') || /[a-z]/i.test(trimmed)) return trimmed
  const amount = Number(trimmed)
  if (Number.isFinite(amount) && amount > 0) return `₹${amount.toLocaleString('en-IN')}`
  return trimmed
}

function previewMessage(template: string, service: string, price: string, showPricing: boolean) {
  const body = template
    .replaceAll('{{name}}', SAMPLE.name)
    .replaceAll('{{mobile}}', SAMPLE.mobile)
    .replaceAll('{{service}}', service || 'Service')
    .replaceAll('{{date}}', SAMPLE.dateLong)
    .replaceAll('{{time}}', SAMPLE.time)
    .replaceAll('{{price}}', showPricing ? price : '')
  if (showPricing) return body
  return body
    .split('\n')
    .filter((line) => !line.includes('Price:'))
    .join('\n')
}

export function AppointmentDialog({
  cardId,
  email,
  enabled,
  services,
  products,
  offers,
  onClose,
  onRefresh,
}: {
  cardId: number
  email: string
  enabled: boolean
  services: OwnedService[]
  products: OwnedProduct[]
  offers: OwnedOffer[]
  onClose: () => void
  onRefresh: () => Promise<void>
}) {
  const edit = useProfileEdit()
  const [on, setOn] = useState(enabled)
  const [config, setConfig] = useState<Config>(() => loadConfig(cardId))
  const [tab, setTab] = useState<Source>('profile')
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [editingMessage, setEditingMessage] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    localStorage.setItem(storageKey(cardId), JSON.stringify(config))
  }, [cardId, config])

  const rows = useMemo(() => buildRows(services, products, offers, config), [services, products, offers, config])
  const counts = {
    profile: rows.filter((row) => row.source === 'profile').length,
    offer: rows.filter((row) => row.source === 'offer').length,
    custom: rows.filter((row) => row.source === 'custom').length,
  }
  const visible = rows.filter((row) => {
    if (row.source !== tab) return false
    const q = query.trim().toLowerCase()
    return !q || row.name.toLowerCase().includes(q)
  })
  const previewRow = rows.find((row) => row.included && row.active) ?? rows[0]
  const previewPrice = previewRow ? priceLabel(previewRow.price) : ''
  const previewService = previewRow?.name ?? 'Select a service'
  const message = previewMessage(config.template, previewRow?.name ?? '', previewPrice, config.showPricing)

  function patchRow(key: string, patch: { included?: boolean; active?: boolean; price?: string }) {
    const custom = config.custom.find((item) => item.id === key)
    if (custom) {
      setConfig({
        ...config,
        custom: config.custom.map((item) => (item.id === key ? { ...item, ...patch } : item)),
      })
      return
    }
    setConfig({
      ...config,
      includedOff:
        patch.included == null ? config.includedOff : patch.included ? config.includedOff.filter((id) => id !== key) : [...new Set([...config.includedOff, key])],
      inactive:
        patch.active == null ? config.inactive : patch.active ? config.inactive.filter((id) => id !== key) : [...new Set([...config.inactive, key])],
      priceOverrides: patch.price == null ? config.priceOverrides : { ...config.priceOverrides, [key]: patch.price },
    })
  }

  function openDraft(row?: Row) {
    setError(null)
    if (!row) {
      setTab('custom')
      setDraft({ key: null, source: 'custom', name: '', price: '', category: '', active: true })
      return
    }
    setDraft({
      key: row.key,
      source: row.source,
      name: row.name,
      price: row.price === 'On request' ? '' : row.price.replace(/^₹/, ''),
      category: row.category === '—' ? '' : row.category,
      active: row.active,
    })
  }

  function saveDraft() {
    if (!draft) return
    const name = draft.name.trim()
    if (!name) {
      setError('Service name is required.')
      return
    }
    if (draft.source === 'custom' && draft.key == null) {
      const id = `c:${crypto.randomUUID()}`
      setConfig({
        ...config,
        custom: [...config.custom, { id, name, price: draft.price.trim(), category: draft.category.trim(), active: draft.active, included: true }],
      })
    } else if (draft.source === 'custom' && draft.key) {
      setConfig({
        ...config,
        custom: config.custom.map((item) =>
          item.id === draft.key ? { ...item, name, price: draft.price.trim(), category: draft.category.trim(), active: draft.active } : item,
        ),
      })
    } else if (draft.key) {
      patchRow(draft.key, { price: draft.price.trim(), active: draft.active })
    }
    setDraft(null)
    setError(null)
  }

  async function persist(next: 'offers' | 'gallery' | null) {
    setBusy(true)
    setError(null)
    try {
      await websiteApi.putAppointmentBooking(cardId, email, on)
      await onRefresh()
      setNotice('Saved')
      if (next === 'offers') edit?.openDialog({ kind: 'offers', surface: 'page' })
      if (next === 'gallery') edit?.openDialog({ kind: 'gallery-add', surface: 'page' })
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <EditorDialog title="Appointment Booking" onClose={onClose} busy={busy}>
      <div className="ap">
        <style>{APPOINTMENT_CSS}</style>
        <p className="ap-lead">Configure how customers can request appointments from your public DB Profile.</p>
        <nav className="ap-crumbs" aria-label="breadcrumb">
          <Link to="/dashboard">My DB Profile</Link>
          <span aria-hidden="true">/</span>
          <span>Create Profile</span>
        </nav>
        {error ? <p className="ap-error">{error}</p> : null}
        {notice ? <p className="ap-ok">{notice}</p> : null}

        <div className="ap-grid">
          <div className="ap-main">
            <section className="ap-card ap-toggle">
              <span className="ap-ico" aria-hidden="true">
                <i className="fa fa-calendar" />
              </span>
              <div>
                <h2>Enable Appointment Booking</h2>
                <p>Show an appointment request form on your public DB Profile.</p>
              </div>
              <Switch on={on} label="Enable appointment booking" onClick={() => setOn((value) => !value)} />
            </section>

            <section className="ap-card ap-toggle">
              <span className="ap-ico" aria-hidden="true">
                <i className="fa fa-tag" />
              </span>
              <div>
                <h2>Show Service Pricing</h2>
                <p>When ON, the selected service&apos;s saved price is shown in the appointment form and WhatsApp request. When OFF, prices are hidden only in appointment booking.</p>
              </div>
              <Switch on={config.showPricing} label="Show service pricing" onClick={() => setConfig({ ...config, showPricing: !config.showPricing })} />
            </section>

            <section className="ap-card">
              <header className="ap-services-head">
                <span className="ap-ico" aria-hidden="true">
                  <i className="fa fa-list-ul" />
                </span>
                <div>
                  <h2>Services Available for Appointment</h2>
                  <p>Select the services to be shown in the appointment service dropdown. You can include services from your DB Profile, Special Offers and add custom services.</p>
                </div>
              </header>
              <div className="ap-tabs" role="tablist">
                <button type="button" className={tab === 'profile' ? 'is-on' : ''} onClick={() => setTab('profile')}>
                  DB Profile Services ({counts.profile})
                </button>
                <button type="button" className={tab === 'offer' ? 'is-on' : ''} onClick={() => setTab('offer')}>
                  Special Offer Services ({counts.offer})
                </button>
                <button type="button" className={tab === 'custom' ? 'is-on' : ''} onClick={() => setTab('custom')}>
                  + Custom Services ({counts.custom})
                </button>
              </div>
              <div className="ap-tools">
                <input
                  placeholder="Search service by name..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="Search service by name"
                />
                <button type="button" className="ap-add" onClick={() => openDraft()}>
                  + Add Custom Service
                </button>
              </div>
              {draft ? (
                <div className="ap-draft">
                  <label>
                    Service name
                    <input value={draft.name} disabled={draft.source !== 'custom'} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
                  </label>
                  <label>
                    Price (₹)
                    <input value={draft.price} inputMode="decimal" onChange={(event) => setDraft({ ...draft, price: event.target.value })} />
                  </label>
                  <label>
                    Category
                    <input value={draft.category} disabled={draft.source !== 'custom'} onChange={(event) => setDraft({ ...draft, category: event.target.value })} />
                  </label>
                  <label className="ap-check">
                    <input type="checkbox" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} />
                    Active
                  </label>
                  <div className="ap-draft-actions">
                    <button type="button" onClick={() => setDraft(null)}>
                      Cancel
                    </button>
                    <button type="button" className="ap-next" onClick={saveDraft}>
                      Save
                    </button>
                  </div>
                </div>
              ) : null}
              {visible.length === 0 ? <p className="ap-empty">No services in this list yet.</p> : null}
              {visible.length > 0 ? (
                <div className="ap-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th aria-label="Include" />
                        <th>Service Name</th>
                        <th>Pricing</th>
                        <th>Source / Type</th>
                        <th>Category</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((row) => (
                        <tr key={row.key}>
                          <td>
                            <input
                              type="checkbox"
                              checked={row.included}
                              aria-label={`Include ${row.name}`}
                              onChange={(event) => patchRow(row.key, { included: event.target.checked })}
                            />
                          </td>
                          <td>{row.name}</td>
                          <td>{priceLabel(row.price)}</td>
                          <td>
                            <span className={`ap-source is-${row.source}`}>{row.sourceLabel}</span>
                          </td>
                          <td>{row.category}</td>
                          <td>
                            <span className={row.active ? 'ap-status is-on' : 'ap-status'}>{row.active ? 'Active' : 'Inactive'}</span>
                          </td>
                          <td>
                            <button type="button" className="ap-edit" onClick={() => openDraft(row)}>
                              Edit
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          </div>

          <aside className="ap-side">
            <section className="ap-preview ap-form">
              <h2>Customer Form Preview ({config.showPricing ? 'With Pricing' : 'Without Pricing'})</h2>
              <div className="ap-form-card">
                <strong>
                  <i className="fa fa-calendar-check-o" aria-hidden="true" /> Book an Appointment
                </strong>
                <div className="ap-fields">
                  <label>
                    Select Service
                    <span className="ap-fake">
                      {previewRow ? (
                        <>
                          {previewService}
                          {config.showPricing && previewPrice !== 'On request' ? ` · ${previewPrice}` : ''}
                        </>
                      ) : (
                        'Select a service'
                      )}
                    </span>
                  </label>
                  <label>
                    Preferred Date
                    <span className="ap-fake">{SAMPLE.dateShort}</span>
                  </label>
                  <label>
                    Preferred Time
                    <span className="ap-fake">{SAMPLE.time}</span>
                  </label>
                  <label>
                    Your Name
                    <span className="ap-fake">{SAMPLE.name}</span>
                  </label>
                  <label>
                    Mobile Number
                    <span className="ap-fake">{SAMPLE.mobile}</span>
                  </label>
                </div>
                <span className="ap-request">Request Appointment →</span>
                <small>Request only — business confirmation required.</small>
              </div>
            </section>

            <section className="ap-preview ap-wa">
              <h2>WhatsApp Request Preview</h2>
              <p>This is the message your customer will see on WhatsApp (prefilled).</p>
              {editingMessage ? (
                <textarea
                  rows={8}
                  value={config.template}
                  onChange={(event) => setConfig({ ...config, template: event.target.value })}
                  aria-label="WhatsApp message"
                />
              ) : (
                <pre>{message}</pre>
              )}
              <button type="button" className="ap-edit" onClick={() => setEditingMessage((value) => !value)}>
                {editingMessage ? 'Done' : 'Edit'}
              </button>
              <small>Opens WhatsApp with a prefilled message, customer taps Send.</small>
            </section>
          </aside>
        </div>

        <div className="ap-foot">
          <p>
            <i className="fa fa-info-circle" aria-hidden="true" /> Appointment requests are not auto-confirmed. The business checks availability and confirms by WhatsApp or call.
          </p>
          <div>
            <button type="button" className="ap-back" disabled={busy} onClick={() => void persist('offers')}>
              ← Back: Special Offers
            </button>
            <button type="button" className="ap-next" disabled={busy} onClick={() => void persist('gallery')}>
              {busy ? 'Saving…' : 'Save & Continue: Media & Portfolio'}
            </button>
          </div>
        </div>
      </div>
    </EditorDialog>
  )
}

function Switch({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={on ? 'ap-switch is-on' : 'ap-switch'} onClick={onClick}>
      <span>{on ? 'ON' : 'OFF'}</span>
    </button>
  )
}

function profileRow(key: string, name: string, category: string, price: string, config: Config): Row {
  return {
    key,
    name,
    price: config.priceOverrides[key] || price,
    source: 'profile',
    sourceLabel: 'DB Profile Service',
    category: category.trim() || '—',
    active: !config.inactive.includes(key),
    included: !config.includedOff.includes(key),
    locked: true,
  }
}

function buildRows(services: OwnedService[], products: OwnedProduct[], offers: OwnedOffer[], config: Config): Row[] {
  const namedServices = services.filter((item) => item.id > 0 && item.productName.trim())
  const serviceNames = new Set(namedServices.map((item) => item.productName.trim().toLowerCase()))
  const profileRows: Row[] = namedServices.map((item) => {
    const match = products.find((product) => product.productName.trim().toLowerCase() === item.productName.trim().toLowerCase())
    return profileRow(`s:${item.id}`, item.productName, item.categorySource, match ? money(match.sellingPrice) : '', config)
  })
  for (const item of products) {
    if (item.id <= 0 || !item.productName.trim() || serviceNames.has(item.productName.trim().toLowerCase())) continue
    profileRows.push(profileRow(`p:${item.id}`, item.productName, item.categorySource, money(item.sellingPrice), config))
  }
  const offerRows: Row[] = offers
    .filter((item) => item.id > 0 && item.offerTitle.trim())
    .map((item) => {
      const key = `o:${item.id}`
      return {
        key,
        name: item.offerTitle,
        price: config.priceOverrides[key] || '',
        source: 'offer',
        sourceLabel: 'Special Offer (Linked)',
        category: item.badge && item.badge !== 'Offer' ? item.badge : '—',
        active: !config.inactive.includes(key),
        included: !config.includedOff.includes(key),
        locked: true,
      }
    })
  const customRows: Row[] = config.custom.map((item) => ({
    key: item.id,
    name: item.name,
    price: item.price,
    source: 'custom',
    sourceLabel: 'Custom Service',
    category: item.category.trim() || '—',
    active: item.active,
    included: item.included,
    locked: false,
  }))
  return [...profileRows, ...offerRows, ...customRows]
}

const APPOINTMENT_CSS = `
.ap { color: #1e1b4b; font-family: Poppins, system-ui, sans-serif; }
.ap-lead { margin: 0 0 8px; color: #64748b; font-size: 14px; }
.ap-crumbs { display: flex; gap: 8px; align-items: center; margin: 0 0 16px; color: #64748b; font-size: 13px; }
.ap-crumbs a { color: #6C2EFF; font-weight: 600; text-decoration: none; }
.ap-error { margin: 0 0 12px; color: #b91c1c; font-size: 13px; font-weight: 600; }
.ap-ok { margin: 0 0 12px; color: #15803d; font-size: 13px; font-weight: 600; }
.ap-grid { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(280px, 0.8fr); gap: 16px; align-items: start; }
.ap-card, .ap-preview { border: 1px solid #ece7fb; border-radius: 18px; background: #fff; padding: 16px; }
.ap-card + .ap-card { margin-top: 12px; }
.ap-card h2, .ap-preview h2 { margin: 0; font-size: 15px; color: #312e81; }
.ap-card p, .ap-preview p, .ap-empty { margin: 4px 0 0; color: #64748b; font-size: 13px; line-height: 1.5; }
.ap-toggle { display: grid; grid-template-columns: 42px minmax(0, 1fr) auto; gap: 12px; align-items: center; }
.ap-ico { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; background: #f3f0ff; color: #6C2EFF; }
.ap-services-head { display: flex; gap: 12px; align-items: flex-start; }
.ap-switch { width: 64px; height: 30px; border: 0; border-radius: 999px; background: #e5e7eb; color: #64748b; font-size: 11px; font-weight: 800; cursor: pointer; position: relative; }
.ap-switch span { position: absolute; right: 8px; top: 7px; }
.ap-switch.is-on { background: #22c55e; color: #fff; }
.ap-switch.is-on span { right: auto; left: 7px; }
.ap-switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; transition: transform 0.15s ease; }
.ap-switch.is-on::after { transform: translateX(34px); }
.ap-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; }
.ap-tabs button, .ap-add, .ap-edit, .ap-back, .ap-next, .ap-draft-actions button { font-family: inherit; cursor: pointer; }
.ap-tabs button { border: 0; background: #f8fafc; color: #475569; border-radius: 999px; height: 34px; padding: 0 12px; font-weight: 700; font-size: 13px; }
.ap-tabs button.is-on { background: #6C2EFF; color: #fff; }
.ap-tools { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; }
.ap-tools input { flex: 1; }
.ap-add, .ap-next { border: 0; border-radius: 12px; background: #6C2EFF; color: #fff; height: 40px; padding: 0 14px; font-weight: 700; }
.ap-draft { display: grid; grid-template-columns: 1.4fr 0.8fr 1fr auto; gap: 10px; align-items: end; margin-bottom: 12px; padding: 12px; border: 1px solid #ece7fb; border-radius: 14px; background: #faf8ff; }
.ap-draft label, .ap-check { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 700; color: #334155; }
.ap-check { flex-direction: row; align-items: center; height: 44px; }
.ap-draft-actions { display: flex; gap: 8px; }
.ap-draft-actions button { height: 40px; border-radius: 12px; padding: 0 12px; background: #fff; border: 1px solid #d9ccff; color: #6C2EFF; font-weight: 700; }
.ap-table-wrap { overflow-x: auto; }
.ap table { width: 100%; border-collapse: collapse; font-size: 13px; }
.ap th { text-align: left; color: #94a3b8; font-size: 12px; font-weight: 700; padding: 8px; border-bottom: 1px solid #f1f5f9; }
.ap td { padding: 10px 8px; border-bottom: 1px solid #f8fafc; vertical-align: middle; }
.ap-source, .ap-status { display: inline-flex; align-items: center; border-radius: 999px; padding: 3px 8px; font-size: 12px; font-weight: 700; }
.ap-source.is-profile { background: #f3f0ff; color: #6C2EFF; }
.ap-source.is-offer { background: #fce7f3; color: #be185d; }
.ap-source.is-custom { background: #e0f2fe; color: #0369a1; }
.ap-status { color: #94a3b8; }
.ap-status.is-on { color: #16a34a; }
.ap-status.is-on::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: #22c55e; margin-right: 6px; }
.ap-edit { border: 0; background: transparent; color: #6C2EFF; font-weight: 700; padding: 0; }
.ap-side { display: flex; flex-direction: column; gap: 12px; }
.ap-form { background: #fff7fb; border-color: #f5d0e6; }
.ap-form-card { margin-top: 12px; border: 1px solid #f3d3e4; border-radius: 16px; background: #fff; padding: 12px; }
.ap-form-card strong { display: flex; gap: 8px; align-items: center; color: #9d174d; }
.ap-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0; }
.ap-fields label { display: flex; flex-direction: column; gap: 4px; font-size: 11px; font-weight: 700; color: #64748b; }
.ap-fake { min-height: 36px; border: 1px solid #f1e4ee; border-radius: 10px; background: #fff; padding: 8px; color: #1e1b4b; font-size: 13px; font-weight: 600; }
.ap-request { display: block; text-align: center; border-radius: 12px; background: #6C2EFF; color: #fff; font-weight: 700; padding: 10px; }
.ap-form small, .ap-wa small { display: block; margin-top: 8px; color: #94a3b8; font-size: 12px; }
.ap-wa { background: #f3fbf6; border-color: #bbf7d0; }
.ap-wa pre { margin: 12px 0; white-space: pre-wrap; font-family: inherit; font-size: 13px; line-height: 1.55; color: #14532d; }
.ap-wa textarea { margin-top: 12px; }
.ap-foot { display: flex; justify-content: space-between; gap: 12px; align-items: center; margin-top: 16px; }
.ap-foot p { margin: 0; color: #64748b; font-size: 13px; display: flex; gap: 8px; align-items: flex-start; }
.ap-foot p i { color: #6C2EFF; margin-top: 2px; }
.ap-foot > div { display: flex; gap: 10px; flex: 0 0 auto; }
.ap-back { height: 44px; border-radius: 12px; padding: 0 14px; background: #fff; color: #6C2EFF; border: 1px solid #d9ccff; font-weight: 700; }
.ap-back:disabled, .ap-next:disabled { opacity: 0.55; cursor: default; }
@media (max-width: 1100px) {
  .ap-grid, .ap-draft, .ap-foot { grid-template-columns: 1fr; display: grid; }
  .ap-foot > div { flex-wrap: wrap; }
  .ap-fields { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .ap-toggle { grid-template-columns: 36px minmax(0, 1fr); }
  .ap-switch { grid-column: 1 / -1; justify-self: start; }
  .ap-tabs { flex-direction: column; }
  .ap-tabs button, .ap-add, .ap-back, .ap-next { width: 100%; }
  .ap-tools, .ap-foot > div { flex-direction: column; align-items: stretch; }
  .ap-draft { grid-template-columns: 1fr; }
}
`
