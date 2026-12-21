import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { pickVal, websiteApi } from '@/features/website/websiteApi'
import { useProfileEdit, type CompanyForm } from '@/features/website/profileEditContext'
import { EditorDialog } from '@/features/website/profileEditorUi'
import { imageProblem, messageOf } from '@/features/website/profileEditorModel'
import {
  ABOUT_PLACEHOLDER,
  BUSINESS_CATEGORIES,
  BUSINESS_MODELS,
  INDIA_LOCATIONS,
  OPERATION_AREAS,
  PROFILE_TYPES,
  SAMPLE_WEBSITE,
  SELECTED_AREA,
  TIME_OPTIONS,
  WEEK_DAYS,
  aboutError,
  emailError,
  formatMobile,
  gstError,
  gstText,
  lettersOnly,
  mobileDigits,
  mobileError,
  nameError,
  parseAreaSelections,
  parseSchedule,
  pinDigits,
  pincodeError,
  serializeAreaSelections,
  serializeSchedule,
  type AreaSelection,
  type DaySchedule,
} from '@/features/website/profileFieldRules'

const STATES = Object.keys(INDIA_LOCATIONS)
const COUNTRIES = ['India']

export function CompanyProfileDialog({
  cardId,
  email,
  company,
  logoUrl,
  heroUrl,
  onClose,
  onRefresh,
}: {
  cardId: number
  email: string
  company: CompanyForm
  logoUrl: string
  heroUrl: string
  onClose: () => void
  onRefresh: () => Promise<void>
}) {
  const edit = useProfileEdit()
  const [form, setForm] = useState<CompanyForm>({ ...company, district: company.district || '' })
  const [areas, setAreas] = useState<AreaSelection[]>(() => parseAreaSelections(company.businessOperationLocations))
  const [pendingState, setPendingState] = useState('')
  const [pendingCity, setPendingCity] = useState('')
  const [hours, setHours] = useState<DaySchedule[]>(() => parseSchedule(company.businessHours || ''))
  const [images, setImages] = useState({ logo: logoUrl, hero: heroUrl })
  const [uploading, setUploading] = useState<'logo' | 'hero' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  function set<K extends keyof CompanyForm>(key: K, value: CompanyForm[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const cityState = areas[areas.length - 1]?.state || ''
  const stateChoices = STATES.filter((state) => !areas.some((row) => row.state === state))
  const cityChoices = cityOptions(cityState, areas.find((row) => row.state === cityState)?.cities ?? [])

  function addState() {
    if (!pendingState || areas.length >= 6 || areas.some((row) => row.state === pendingState)) return
    setAreas((current) => [...current, { state: pendingState, cities: [] }])
    setPendingState('')
  }

  function addCity() {
    if (!pendingCity || !cityState) return
    setAreas((current) =>
      current.map((row) =>
        row.state === cityState && row.cities.length < 4 && !row.cities.includes(pendingCity)
          ? { ...row, cities: [...row.cities, pendingCity] }
          : row,
      ),
    )
    setPendingCity('')
  }

  async function pickImage(kind: 'logo' | 'hero', file: File | null) {
    if (!file) return
    const problem = imageProblem(file)
    if (problem) {
      setError(problem)
      return
    }
    setUploading(kind)
    setError(null)
    try {
      const uploaded = await websiteApi.uploadCompanyImage(cardId, email, kind, file)
      const key = kind === 'hero' ? 'heroImageUrl' : 'logoUrl'
      const pascal = kind === 'hero' ? 'HeroImageUrl' : 'LogoUrl'
      const saved = String(pickVal(uploaded.data ?? {}, key, pascal) ?? '')
      if (!saved) throw new Error('Upload did not return an image.')
      setImages((current) => ({ ...current, [kind]: saved }))
      await onRefresh()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setUploading(null)
    }
  }

  async function persist(continueNext: boolean) {
    const next: CompanyForm = {
      ...form,
      firstName: lettersOnly(form.firstName).trim().slice(0, 30),
      lastName: lettersOnly(form.lastName).trim().slice(0, 30),
      contact: mobileDigits(form.contact),
      contact2: mobileDigits(form.contact2),
      whatsapp: mobileDigits(form.whatsapp),
      email: form.email.trim(),
      gstNumber: form.gstNumber.trim() ? gstText(form.gstNumber) : '',
      pincode: pinDigits(form.pincode),
      district: form.district.trim(),
      aboutUs: form.aboutUs.slice(0, 500),
      website: form.website.trim(),
      businessHours: serializeSchedule(hours),
      businessOperationLocations: form.businessOperationArea === SELECTED_AREA ? serializeAreaSelections(areas) : '',
    }
    const problems: Record<string, string> = {}
    const put = (key: string, message: string | null) => {
      if (message) problems[key] = message
    }
    if (!next.firstName) problems.firstName = 'First name is required.'
    else put('firstName', nameError(next.firstName))
    if (!next.lastName) problems.lastName = 'Last name is required.'
    else put('lastName', nameError(next.lastName))
    if (!next.businessProfileType) problems.businessProfileType = 'Select a business profile type.'
    if (!next.businessType) problems.businessType = 'Select a business model.'
    if (!next.businessOperationArea) problems.businessOperationArea = 'Select an operation area.'
    if (!next.positionPrimary) problems.positionPrimary = 'Select a primary category.'
    if (!next.positionSecondary) problems.positionSecondary = 'Select a secondary category.'
    put('contact', mobileError(next.contact))
    put('whatsapp', mobileError(next.whatsapp))
    put('contact2', mobileError(next.contact2))
    put('email', emailError(next.email))
    put('gstNumber', gstError(next.gstNumber))
    put('pincode', pincodeError(next.pincode))
    put('aboutUs', aboutError(next.aboutUs))
    if (next.businessOperationArea === SELECTED_AREA) {
      const picked = areas.filter((row) => row.state && row.cities.length > 0)
      if (picked.length === 0 || areas.length > 6 || areas.some((row) => row.cities.length > 4)) {
        problems.businessOperationArea = 'Select up to 6 states, and up to 4 cities in each state.'
      }
    }
    setFieldErrors(problems)
    if (Object.keys(problems).length > 0) {
      setError('Fix the highlighted fields.')
      setNotice(null)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await websiteApi.putCompany(cardId, email, next)
      await onRefresh()
      setNotice('Draft saved')
      if (continueNext) edit?.openDialog({ kind: 'catalogue', surface: 'page' })
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  const addressStates = withCurrent(STATES, form.state)
  const addressCities = withCurrent(INDIA_LOCATIONS[form.state] || [], form.city)

  return (
    <EditorDialog title="Business Information" onClose={onClose} busy={busy || uploading !== null}>
      <div className="bi">
        <style>{BUSINESS_CSS}</style>
        <p className="bi-lead">Add the details customers need to understand and contact your business.</p>
        <nav className="bi-crumbs" aria-label="breadcrumb">
          <Link to="/dashboard">My DB Profile</Link>
          <span aria-hidden="true">/</span>
          <span>Create New Profile</span>
        </nav>
        {error ? <p className="bi-error">{error}</p> : null}
        {notice ? <p className="bi-ok">{notice}</p> : null}

        <div className="bi-top">
          <section className="bi-card">
            <h2>Business Images</h2>
            <div className="bi-images">
              <ImageSlot label="Logo Image" src={images.logo} busy={uploading === 'logo'} onFile={(file) => void pickImage('logo', file)} />
              <ImageSlot label="Hero Image" src={images.hero} busy={uploading === 'hero'} onFile={(file) => void pickImage('hero', file)} />
            </div>
            <p className="bi-hint">Image requirements to be confirmed.</p>
          </section>
          <aside className="bi-note">
            <i className="fa fa-info-circle" aria-hidden="true" />
            <div>
              <strong>Keep your business information accurate.</strong>
              <p>These details will appear on your public DB Profile where applicable.</p>
            </div>
          </aside>
        </div>

        <section className="bi-card">
          <h2>Owner / Contact Person</h2>
          <div className="bi-2">
            <Field label="First Name" required error={fieldErrors.firstName} hint="Only letters allowed (max 30 characters)">
              <input maxLength={30} value={form.firstName} onChange={(event) => set('firstName', lettersOnly(event.target.value).slice(0, 30))} />
            </Field>
            <Field label="Last Name" required error={fieldErrors.lastName} hint="Only letters allowed (max 30 characters)">
              <input maxLength={30} value={form.lastName} onChange={(event) => set('lastName', lettersOnly(event.target.value).slice(0, 30))} />
            </Field>
          </div>
        </section>

        <section className="bi-card">
          <h2>Business Profile Classification</h2>
          <Field label="Business Profile Type" required error={fieldErrors.businessProfileType}>
            <div className="bi-pills">
              {PROFILE_TYPES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={form.businessProfileType === option ? 'is-on' : ''}
                  onClick={() => set('businessProfileType', option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </Field>
          <div className="bi-2">
            <Field label="Business Model" required error={fieldErrors.businessType}>
              <select value={form.businessType} onChange={(event) => set('businessType', event.target.value)}>
                <option value="">Select business model</option>
                {withCurrent([...BUSINESS_MODELS], form.businessType).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Business Operation Area" required error={fieldErrors.businessOperationArea}>
              <select value={form.businessOperationArea} onChange={(event) => set('businessOperationArea', event.target.value)}>
                <option value="">Select operation area</option>
                {withCurrent([...OPERATION_AREAS], form.businessOperationArea).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {form.businessOperationArea === SELECTED_AREA ? (
            <div className="bi-coverage">
              <strong>Selected Coverage</strong>
              <small>Applicable when &quot;Selected Cities or States&quot; is chosen.</small>
              <div className="bi-add">
                <select value={pendingState} onChange={(event) => setPendingState(event.target.value)} aria-label="Select state">
                  <option value="">Select State (Max 6)</option>
                  {stateChoices.map((state) => (
                    <option key={state} value={state}>
                      {state}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={addState} disabled={!pendingState || areas.length >= 6}>
                  + Add State
                </button>
              </div>
              <div className="bi-chips">
                {areas.map((row) => (
                  <button
                    key={row.state}
                    type="button"
                    onClick={() => setAreas((current) => current.filter((item) => item.state !== row.state))}
                  >
                    {row.state} ×
                  </button>
                ))}
              </div>
              <div className="bi-add">
                <select value={pendingCity} onChange={(event) => setPendingCity(event.target.value)} disabled={!cityState} aria-label="Select city">
                  <option value="">{cityState ? `Select cities within ${cityState} (Max 4)` : 'Select a state first'}</option>
                  {cityChoices.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={addCity} disabled={!pendingCity}>
                  + Add City
                </button>
              </div>
              <div className="bi-chips">
                {areas.flatMap((row) =>
                  row.cities.map((city) => (
                    <button
                      key={`${row.state}-${city}`}
                      type="button"
                      onClick={() =>
                        setAreas((current) =>
                          current.map((item) => (item.state === row.state ? { ...item, cities: item.cities.filter((name) => name !== city) } : item)),
                        )
                      }
                    >
                      {city} ×
                    </button>
                  )),
                )}
              </div>
            </div>
          ) : null}
        </section>

        <section className="bi-card">
          <h2>Business Categories</h2>
          <div className="bi-2">
            <Field label="Primary Business Category" required error={fieldErrors.positionPrimary}>
              <select value={form.positionPrimary} onChange={(event) => set('positionPrimary', event.target.value)}>
                <option value="">Select primary category</option>
                {categoryOptions(form.positionPrimary).map((option) => (
                  <option key={option} value={option}>
                    {/^\d+$/.test(option) ? 'Current category' : option}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Secondary Business Category" required error={fieldErrors.positionSecondary}>
              <select value={form.positionSecondary} onChange={(event) => set('positionSecondary', event.target.value)}>
                <option value="">Select secondary category</option>
                {categoryOptions(form.positionSecondary).map((option) => (
                  <option key={option} value={option}>
                    {/^\d+$/.test(option) ? 'Current category' : option}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p className="bi-hint">
            <i className="fa fa-lock" aria-hidden="true" /> Categories are managed by Sharebizz.
          </p>
        </section>

        <section className="bi-card">
          <h2>Contact Details</h2>
          <div className="bi-contacts">
            <PhoneField label="Phone Number" value={form.contact} error={fieldErrors.contact} onChange={(value) => set('contact', value)} />
            <PhoneField label="WhatsApp" value={form.whatsapp} error={fieldErrors.whatsapp} onChange={(value) => set('whatsapp', value)} />
            <PhoneField label="Alternate Number" value={form.contact2} error={fieldErrors.contact2} onChange={(value) => set('contact2', value)} />
          </div>
          <div className="bi-2">
            <Field label="Email ID" error={fieldErrors.email} hint="Optional">
              <input type="email" placeholder="Enter your email (optional)" value={form.email} onChange={(event) => set('email', event.target.value)} />
            </Field>
            <Field label="GSTIN" error={fieldErrors.gstNumber} hint="15-character GST format · Optional">
              <input placeholder="Enter GST number (optional)" value={form.gstNumber} onChange={(event) => set('gstNumber', gstText(event.target.value))} />
            </Field>
          </div>
        </section>

        <section className="bi-card">
          <h2>Business Address &amp; Online Presence</h2>
          <div className="bi-2">
            <Field label="Website Link">
              <input placeholder={SAMPLE_WEBSITE} value={form.website} onChange={(event) => set('website', event.target.value)} />
            </Field>
            <Field label="Address Line 1">
              <input placeholder="Enter address line 1" value={form.address} onChange={(event) => set('address', event.target.value)} />
            </Field>
            <Field label="Area / Locality">
              <input placeholder="Enter area / locality" value={form.address2} onChange={(event) => set('address2', event.target.value)} />
            </Field>
            <Field label="Country">
              <select value={form.country} onChange={(event) => set('country', event.target.value)}>
                <option value="">Select country</option>
                {withCurrent(COUNTRIES, form.country).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="State">
              <select
                value={form.state}
                onChange={(event) => setForm((current) => ({ ...current, state: event.target.value, city: '' }))}
              >
                <option value="">Select state</option>
                {addressStates.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="District">
              <input placeholder="Enter district" value={form.district} onChange={(event) => set('district', event.target.value)} />
            </Field>
            <Field label="City">
              {addressCities.length > 0 ? (
                <select value={form.city} onChange={(event) => set('city', event.target.value)}>
                  <option value="">Select city</option>
                  {addressCities.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ) : (
                <input placeholder="Enter city" value={form.city} onChange={(event) => set('city', event.target.value)} />
              )}
            </Field>
            <Field label="Pin Code" error={fieldErrors.pincode} hint="Enter 6 digit pin code">
              <input inputMode="numeric" placeholder="Enter 6 digit pin code" value={form.pincode} onChange={(event) => set('pincode', pinDigits(event.target.value))} />
            </Field>
          </div>
        </section>

        <section className="bi-card">
          <h2>About Us</h2>
          <textarea
            rows={4}
            maxLength={500}
            placeholder={ABOUT_PLACEHOLDER}
            value={form.aboutUs}
            onChange={(event) => set('aboutUs', event.target.value.slice(0, 500))}
          />
          <div className="bi-about-meta">
            {fieldErrors.aboutUs ? <span className="is-bad">{fieldErrors.aboutUs}</span> : <span />}
            <span>{form.aboutUs.trim().length} / 500 · minimum 30</span>
          </div>
        </section>

        <section className="bi-card">
          <h2>Business Hours</h2>
          <p className="bi-hint">Weekly off, working days and timings are required details. Select each weekday correctly before saving.</p>
          <div className="bi-hours">
            <div className="bi-hours-head">
              <span>Day</span>
              <span>Status</span>
              <span>Opening Time</span>
              <span>Closing Time</span>
            </div>
            {WEEK_DAYS.map((day) => {
              const row = hours.find((item) => item.day === day) ?? { day, off: false, open: '09:00', close: '18:00' }
              return (
                <div className="bi-hours-row" key={day}>
                  <strong>{day}</strong>
                  <div className="bi-status">
                    <button type="button" className={row.off ? '' : 'is-on'} onClick={() => setDay(setHours, day, { off: false })}>
                      Working Day
                    </button>
                    <button type="button" className={row.off ? 'is-off' : ''} onClick={() => setDay(setHours, day, { off: true })}>
                      Weekly Off
                    </button>
                  </div>
                  <select value={row.open} disabled={row.off} aria-label={`${day} opening time`} onChange={(event) => setDay(setHours, day, { open: event.target.value })}>
                    {TIME_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <select value={row.close} disabled={row.off} aria-label={`${day} closing time`} onChange={(event) => setDay(setHours, day, { close: event.target.value })}>
                    {TIME_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              )
            })}
          </div>
        </section>

        <div className="bi-foot">
          <span>Step 2 of 8</span>
          <div>
            <button type="button" className="bi-draft" disabled={busy} onClick={() => void persist(false)}>
              <i className="fa fa-save" aria-hidden="true" /> {busy ? 'Saving…' : 'Save Draft'}
            </button>
            <button type="button" className="bi-next" disabled={busy} onClick={() => void persist(true)}>
              {busy ? 'Saving…' : 'Save & Continue'} <i className="fa fa-arrow-right" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </EditorDialog>
  )
}

function setDay(setHours: (value: DaySchedule[] | ((current: DaySchedule[]) => DaySchedule[])) => void, day: string, patch: Partial<DaySchedule>) {
  setHours((current) => current.map((row) => (row.day === day ? { ...row, ...patch } : row)))
}

function ImageSlot({ label, src, busy, onFile }: { label: string; src: string; busy: boolean; onFile: (file: File | null) => void }) {
  return (
    <label className="bi-upload">
      {src ? <img src={src} alt="" /> : <i className="fa fa-upload" aria-hidden="true" />}
      <strong>{label}</strong>
      <span>{busy ? 'Uploading…' : src ? 'Change image' : 'Upload image'}</span>
      <input
        type="file"
        accept=".jpg,.jpeg,.png,.gif,.webp,image/*"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null
          event.target.value = ''
          onFile(file)
        }}
      />
    </label>
  )
}

function Field({
  label,
  required,
  error,
  hint,
  children,
}: {
  label: string
  required?: boolean
  error?: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="bi-field">
      <span>
        {label}
        {required ? <em>*</em> : null}
      </span>
      {children}
      {hint ? <small>{hint}</small> : null}
      {error ? <small className="is-bad">{error}</small> : null}
    </label>
  )
}

function PhoneField({ label, value, error, onChange }: { label: string; value: string; error?: string; onChange: (value: string) => void }) {
  return (
    <Field label={label} error={error} hint="10 digits only">
      <span className="bi-phone">
        <b>+91</b>
        <input inputMode="numeric" placeholder="Enter 10 digit mobile number" value={formatMobile(value)} onChange={(event) => onChange(mobileDigits(event.target.value))} />
      </span>
    </Field>
  )
}

function withCurrent(options: readonly string[], current: string) {
  const trimmed = current.trim()
  if (trimmed && !options.includes(trimmed)) return [trimmed, ...options]
  return [...options]
}

function categoryOptions(current: string) {
  return withCurrent(BUSINESS_CATEGORIES, /^\d+$/.test(current.trim()) ? '' : current)
}

function cityOptions(state: string, selected: string[]) {
  return (INDIA_LOCATIONS[state] || []).filter((city) => !selected.includes(city))
}

const BUSINESS_CSS = `
.bi { color: #1e1b4b; font-family: Poppins, system-ui, sans-serif; }
.bi-lead { margin: 0 0 8px; color: #64748b; font-size: 14px; }
.bi-crumbs { display: flex; gap: 8px; align-items: center; margin: 0 0 16px; color: #64748b; font-size: 13px; }
.bi-crumbs a { color: #6C2EFF; font-weight: 600; text-decoration: none; }
.bi-error { margin: 0 0 12px; color: #b91c1c; font-size: 13px; font-weight: 600; }
.bi-ok { margin: 0 0 12px; color: #15803d; font-size: 13px; font-weight: 600; }
.bi-top { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(220px, 0.7fr); gap: 16px; margin-bottom: 16px; }
.bi-card, .bi-note { border: 1px solid #ece7fb; border-radius: 18px; background: #fff; padding: 16px; }
.bi-card + .bi-card { margin-top: 16px; }
.bi-card h2 { margin: 0 0 14px; font-size: 16px; color: #312e81; }
.bi-note { display: flex; gap: 10px; align-items: flex-start; background: #f6f3ff; }
.bi-note i { color: #6C2EFF; margin-top: 2px; }
.bi-note strong { display: block; color: #312e81; }
.bi-note p, .bi-hint { margin: 4px 0 0; color: #64748b; font-size: 13px; }
.bi-images { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.bi-upload { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 140px; border: 1px dashed #d9ccff; border-radius: 16px; background: #faf8ff; color: #6C2EFF; cursor: pointer; overflow: hidden; text-align: center; }
.bi-upload img { width: 100%; height: 140px; object-fit: cover; }
.bi-upload strong { color: #312e81; }
.bi-upload span { font-size: 12px; font-weight: 600; }
.bi-upload input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.bi-2, .bi-contacts { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.bi-contacts { grid-template-columns: 1fr; }
.bi-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; font-size: 13px; font-weight: 700; color: #334155; }
.bi-field em { color: #e11d48; font-style: normal; margin-left: 3px; }
.bi-field small { color: #94a3b8; font-weight: 500; }
.bi-field small.is-bad, .bi-about-meta .is-bad { color: #dc2626; }
.bi-pills { display: flex; flex-wrap: wrap; gap: 8px; }
.bi-pills button, .bi-add button, .bi-chips button, .bi-status button, .bi-draft, .bi-next { font-family: inherit; cursor: pointer; }
.bi-pills button, .bi-status button { border: 1px solid #e9d5ff; background: #fff; color: #6C2EFF; border-radius: 999px; min-height: 34px; padding: 0 12px; font-weight: 700; }
.bi-pills button.is-on, .bi-status button.is-on { background: #6C2EFF; color: #fff; border-color: #6C2EFF; }
.bi-status button.is-off { background: #f1f5f9; color: #475569; border-color: #e2e8f0; }
.bi-coverage { border: 1px solid #ece7fb; border-radius: 14px; padding: 12px; background: #faf8ff; }
.bi-coverage strong { display: block; color: #312e81; }
.bi-coverage small { color: #64748b; }
.bi-add { display: flex; gap: 8px; margin-top: 10px; }
.bi-add select { flex: 1; }
.bi-add button { border: 0; border-radius: 12px; background: #6C2EFF; color: #fff; height: 40px; padding: 0 12px; font-weight: 700; white-space: nowrap; }
.bi-add button:disabled { opacity: 0.55; cursor: default; }
.bi-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.bi-chips button { border: 0; border-radius: 999px; background: #ede9fe; color: #5b21b6; padding: 4px 10px; font-weight: 700; }
.bi-phone { display: flex; align-items: center; gap: 8px; }
.bi-phone b { display: grid; place-items: center; height: 44px; min-width: 52px; border: 1px solid #e6e8ef; border-radius: 12px; background: #f8fafc; }
.bi-phone input { flex: 1; }
.bi-card textarea { width: 100%; border: 1px solid #e6e8ef; border-radius: 12px; min-height: 110px; padding: 10px 12px; font: inherit; color: #1e1b4b; }
.bi-about-meta { display: flex; justify-content: space-between; gap: 8px; margin-top: 6px; color: #94a3b8; font-size: 12px; }
.bi-hours { display: flex; flex-direction: column; gap: 8px; }
.bi-hours-head, .bi-hours-row { display: grid; grid-template-columns: 120px minmax(180px, 1.2fr) 1fr 1fr; gap: 8px; align-items: center; }
.bi-hours-head { color: #94a3b8; font-size: 12px; font-weight: 700; }
.bi-status { display: flex; flex-wrap: wrap; gap: 6px; }
.bi-foot { display: flex; justify-content: space-between; gap: 12px; align-items: center; margin-top: 16px; }
.bi-foot > span { color: #64748b; font-size: 13px; font-weight: 700; }
.bi-foot > div { display: flex; gap: 10px; }
.bi-draft, .bi-next { height: 44px; border-radius: 12px; padding: 0 16px; font-weight: 700; display: inline-flex; align-items: center; gap: 8px; }
.bi-draft { background: #fff; color: #6C2EFF; border: 1px solid #d9ccff; }
.bi-next { background: #6C2EFF; color: #fff; border: 0; }
.bi-draft:disabled, .bi-next:disabled { opacity: 0.55; cursor: default; }
@media (max-width: 800px) {
  .bi-top, .bi-2, .bi-images, .bi-hours-head, .bi-hours-row, .bi-foot { grid-template-columns: 1fr; display: grid; }
  .bi-hours-head { display: none; }
  .bi-foot > div, .bi-add { flex-direction: column; }
  .bi-draft, .bi-next, .bi-add button { width: 100%; justify-content: center; }
}
`
