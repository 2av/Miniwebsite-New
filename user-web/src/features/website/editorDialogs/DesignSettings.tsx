import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '@/shared/api/client'
import { pickVal, websiteApi } from '@/features/website/websiteApi'
import {
  NAV_OPTIONS,
  SECTION_DEFS,
  defaultDesignLayout,
  navChoices,
  normalizeDesignLayout,
  parseDesignLayout,
  readDesignLayout,
  writeDesignLayout,
  type DesignSection,
} from '@/features/website/designLayout'

const GROUPS = ['Professional', 'Modern', 'Elegant', 'Creative', 'Minimal'] as const
const PAGE_SIZE = 5

type ThemeChoice = { number: number; name: string; cssValue: string; previewImageUrl: string | null; group: (typeof GROUPS)[number] }

function messageOf(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message
  return 'Save failed'
}

export function DesignSettings({
  cardId,
  email,
  slug,
  businessName,
  onClose,
  onApplied,
}: {
  cardId: number
  email: string
  slug: string
  businessName: string
  onClose: () => void
  onApplied: () => Promise<void>
}) {
  const stored = useMemo(() => readDesignLayout(cardId) ?? defaultDesignLayout(), [cardId])
  const [themes, setThemes] = useState<ThemeChoice[]>([])
  const [selected, setSelected] = useState('')
  const [group, setGroup] = useState<string>('all')
  const [page, setPage] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [nav, setNav] = useState(stored.nav)
  const [sections, setSections] = useState<DesignSection[]>(stored.sections)
  const [dragId, setDragId] = useState<string | null>(null)
  const [navNote, setNavNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [catalog, current, layoutRaw] = await Promise.all([
          websiteApi.listThemes(),
          websiteApi.getTheme(cardId, email),
          websiteApi.getDesignLayout(cardId, email).catch(() => ({})),
        ])
        if (cancelled) return
        const remoteLayout = parseDesignLayout(pickVal(layoutRaw, 'designLayout', 'DesignLayout'))
        const nextLayout = remoteLayout ?? readDesignLayout(cardId) ?? defaultDesignLayout()
        setNav(nextLayout.nav)
        setSections(nextLayout.sections)
        if (remoteLayout) writeDesignLayout(cardId, remoteLayout)
        const list = Array.isArray(catalog) ? catalog : []
        setThemes(
          list.map((item, index) => {
            const row = (item ?? {}) as Record<string, unknown>
            const number = Number(row.number ?? row.Number ?? index + 1)
            return {
              number,
              name: String(row.name ?? row.Name ?? `Theme ${String(number).padStart(2, '0')}`),
              cssValue: String(row.cssValue ?? row.CssValue ?? ''),
              previewImageUrl: (row.previewImageUrl ?? row.PreviewImageUrl ?? null) as string | null,
              group: GROUPS[index % GROUPS.length],
            }
          }),
        )
        setSelected(String(pickVal(current, 'dCss', 'DCss') ?? ''))
      } catch (e) {
        if (!cancelled) setError(messageOf(e))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [cardId, email])

  const filtered = themes.filter((theme) => group === 'all' || theme.group === group)
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pages - 1)
  const visible = expanded ? filtered : filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE)
  const previewNav = navChoices(nav)

  function toggleNav(id: string) {
    if (id === 'home') return
    setNavNote(null)
    setNav((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id)
      if (current.length >= 6) {
        setNavNote('Exactly 6 options will be shown. Turn one off before adding another.')
        return current
      }
      return [...current, id]
    })
  }

  function moveSection(targetId: string) {
    if (!dragId || dragId === targetId) return
    setSections((current) => {
      const next = [...current]
      const from = next.findIndex((item) => item.id === dragId)
      const to = next.findIndex((item) => item.id === targetId)
      if (from < 0 || to < 0) return current
      const [row] = next.splice(from, 1)
      next.splice(to, 0, row)
      return next
    })
  }

  async function persist(continueNext: boolean) {
    if (nav.length !== 6) {
      setNavNote('Exactly 6 options will be shown. Home is fixed and cannot be removed.')
      setNotice(null)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const layout = normalizeDesignLayout({ nav, sections })
      writeDesignLayout(cardId, layout)
      if (selected) await websiteApi.putTheme(cardId, email, selected)
      await websiteApi.putDesignLayout(cardId, email, JSON.stringify(layout))
      setNotice('Draft saved')
      if (continueNext) onClose()
      else await onApplied()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ds">
      <style>{DESIGN_CSS}</style>
      <p className="ds-lead">Choose a theme, set your bottom navigation and manage how sections appear on your public DB Profile.</p>
      <p className="ds-crumbs">
        <Link to="/dashboard">My DB Profile</Link>
        <span>/</span>
        <span>Create New Profile</span>
      </p>
      {error ? <p className="ds-error">{error}</p> : null}
      {notice ? <p className="ds-ok">{notice}</p> : null}

      <section className="ds-card">
        <header>
          <div>
            <h2>1. Choose Your Profile Theme</h2>
            <p>Pick a mobile-friendly theme for your public DB Profile. You can change it later if needed.</p>
          </div>
        </header>
        <div className="ds-filters">
          <button type="button" className={group === 'all' ? 'on' : ''} onClick={() => { setGroup('all'); setPage(0); setExpanded(false) }}>
            <i className="fa fa-th" aria-hidden="true" /> All Themes ({themes.length})
          </button>
          {GROUPS.map((name) => (
            <button key={name} type="button" className={group === name ? 'on' : ''} onClick={() => { setGroup(name); setPage(0); setExpanded(false) }}>
              <i className={`fa ${groupIcon(name)}`} aria-hidden="true" /> {name}
            </button>
          ))}
        </div>
        <div className="ds-carousel">
          <button type="button" aria-label="Previous themes" disabled={expanded || safePage === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>
            <i className="fa fa-chevron-left" aria-hidden="true" />
          </button>
          <div className="ds-phones">
            {visible.map((theme) => {
              const active = selected === theme.cssValue
              const label = /^theme\s+\d+$/i.test(theme.name) ? `Theme ${String(theme.number).padStart(2, '0')}` : theme.name
              return (
                <button key={theme.cssValue || theme.number} type="button" className={active ? 'on' : ''} onClick={() => setSelected(theme.cssValue)}>
                  <span className="ds-phone" style={{ background: phoneTone(theme.number) }}>
                    {active ? <em>Selected</em> : null}
                    {theme.previewImageUrl ? <img src={theme.previewImageUrl} alt="" /> : <strong>{String(theme.number).padStart(2, '0')}</strong>}
                  </span>
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
          <button type="button" aria-label="Next themes" disabled={expanded || safePage >= pages - 1} onClick={() => setPage((current) => Math.min(pages - 1, current + 1))}>
            <i className="fa fa-chevron-right" aria-hidden="true" />
          </button>
        </div>
        {expanded ? null : (
          <div className="ds-dots">
            {Array.from({ length: pages }, (_, index) => (
              <button key={index} type="button" className={index === safePage ? 'on' : ''} aria-label={`Theme page ${index + 1}`} onClick={() => setPage(index)} />
            ))}
          </div>
        )}
        {filtered.length > PAGE_SIZE ? (
          <button type="button" className="ds-more" onClick={() => setExpanded((current) => !current)}>
            <i className="fa fa-th" aria-hidden="true" /> {expanded ? 'Show fewer themes' : `View More Themes (${filtered.length - PAGE_SIZE}+)`}
          </button>
        ) : null}
      </section>

      <section className="ds-card">
        <header>
          <div>
            <h2>2. Sticky Bottom Navigation (Mobile Only)</h2>
            <p>Choose 6 options to show in the fixed bottom navigation on your mobile DB Profile.</p>
          </div>
          <em>Exactly 6 options will be shown. Home is fixed and cannot be removed.</em>
        </header>
        <div className="ds-nav-layout">
          <div className="ds-nav-preview" aria-hidden="true">
            {previewNav.map((item) => (
              <span key={item.id}>
                <i className={`fa ${item.icon}`} />
                {item.short}
              </span>
            ))}
          </div>
          <div>
            <h3>Select Your Navigation Options</h3>
            <div className="ds-nav-grid">
              {NAV_OPTIONS.map((item) => {
                const on = nav.includes(item.id)
                return (
                  <button key={item.id} type="button" className={on ? 'on' : ''} disabled={item.fixed} onClick={() => toggleNav(item.id)}>
                    <span className={on ? 'ds-box on' : 'ds-box'} />
                    <i className={`fa ${item.icon}`} aria-hidden="true" />
                    {item.label}
                    {item.fixed ? <small>(Fixed)</small> : null}
                  </button>
                )
              })}
            </div>
            {navNote ? <p className="ds-note">{navNote}</p> : null}
          </div>
        </div>
      </section>

      <section className="ds-card">
        <header>
          <div>
            <h2>3. Layout &amp; Section Visibility</h2>
            <p>Choose which sections appear on your public profile and set their display order.</p>
          </div>
        </header>
        <div className="ds-layout">
          <aside>
            <h3><i className="fa fa-info-circle" aria-hidden="true" /> Instructions</h3>
            <p><i className="fa fa-toggle-on" aria-hidden="true" /> Turn sections ON or OFF to show or hide them on your profile.</p>
            <p><i className="fa fa-arrows" aria-hidden="true" /> Drag and drop to change the display order.</p>
            <p><i className="fa fa-lock" aria-hidden="true" /> Some key sections are fixed and always visible.</p>
            <p><i className="fa fa-eye-slash" aria-hidden="true" /> Sections with no content will automatically stay hidden.</p>
          </aside>
          <ul>
            {sections.map((section) => {
              const def = SECTION_DEFS.find((item) => item.id === section.id)
              if (!def) return null
              return (
                <li
                  key={section.id}
                  draggable
                  onDragStart={() => setDragId(section.id)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => moveSection(section.id)}
                  onDragEnd={() => setDragId(null)}
                >
                  <i className="fa fa-bars" aria-hidden="true" />
                  <i className={`fa ${def.icon}`} aria-hidden="true" />
                  <span>{def.label}</span>
                  {def.fixed ? (
                    <b>Required (Fixed)</b>
                  ) : (
                    <button type="button" className={section.on ? 'ds-switch on' : 'ds-switch'} aria-pressed={section.on} aria-label={section.on ? 'On' : 'Off'} onClick={() => setSections((current) => current.map((item) => (item.id === section.id ? { ...item, on: !item.on } : item)))}>
                      <span />
                      {section.on ? 'ON' : 'OFF'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </section>

      <div className="ds-foot">
        <a className="ds-public" href={`/n/${slug}`} target="_blank" rel="noopener noreferrer">
          <strong>{businessName || 'Public profile'}</strong>
          <span><i className="fa fa-external-link" aria-hidden="true" /> View Public Profile</span>
        </a>
        <span>Step 8 of 8</span>
        <div>
          <button type="button" className="ds-draft" disabled={busy} onClick={() => void persist(false)}>
            <i className="fa fa-save" aria-hidden="true" /> {busy ? 'Saving…' : 'Save Draft'}
          </button>
          <button type="button" className="ds-next" disabled={busy} onClick={() => void persist(true)}>
            {busy ? 'Saving…' : 'Save & Continue'} <small>(Final Review)</small> <i className="fa fa-arrow-right" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}

function groupIcon(name: (typeof GROUPS)[number]) {
  if (name === 'Professional') return 'fa-briefcase'
  if (name === 'Modern') return 'fa-circle'
  if (name === 'Elegant') return 'fa-heart'
  if (name === 'Creative') return 'fa-pencil'
  return 'fa-leaf'
}

function phoneTone(number: number) {
  const tones = ['linear-gradient(180deg,#fde68a,#fb7185)', 'linear-gradient(180deg,#111827,#334155)', 'linear-gradient(180deg,#fef3c7,#f59e0b)', 'linear-gradient(180deg,#064e3b,#34d399)', 'linear-gradient(180deg,#6d28d9,#f472b6)']
  return tones[(Math.max(number, 1) - 1) % tones.length]
}

const DESIGN_CSS = `
.ds { color: #1e1b4b; font-family: Poppins, system-ui, sans-serif; }
.ds i.fa, .ds i.fas { font-family: "Font Awesome 6 Free"; font-weight: 900; }
.ds i.fab { font-family: "Font Awesome 6 Brands"; font-weight: 400; }
.ds-lead, .ds-card header p, .ds-note { margin: 0 0 8px; color: #64748b; font-size: 13px; line-height: 1.5; }
.ds-crumbs { display: flex; gap: 8px; align-items: center; margin: 0 0 16px; color: #64748b; font-size: 13px; }
.ds-crumbs a { color: #6C2EFF; font-weight: 600; text-decoration: none; }
.ds-error { margin: 0 0 12px; color: #b91c1c; font-size: 13px; font-weight: 600; }
.ds-ok { margin: 0 0 12px; color: #15803d; font-size: 13px; font-weight: 600; }
.ds-card { border: 1px solid #ece7fb; border-radius: 18px; background: #fff; padding: 16px; margin-bottom: 16px; }
.ds-card h2, .ds-card h3 { margin: 0; font-size: 16px; color: #312e81; }
.ds-card header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin-bottom: 14px; }
.ds-card header em { max-width: 280px; border-radius: 12px; background: #f5f3ff; color: #6d28d9; font-style: normal; font-size: 12px; font-weight: 650; padding: 8px 10px; }
.ds-filters, .ds-phones, .ds-dots, .ds-nav-grid, .ds-foot, .ds-foot > div { display: flex; gap: 8px; flex-wrap: wrap; }
.ds-filters { margin-bottom: 14px; }
.ds-filters button, .ds-more, .ds-draft, .ds-next, .ds-nav-grid button, .ds-carousel > button, .ds-dots button, .ds-switch { font-family: inherit; cursor: pointer; }
.ds-filters button { border: 1px solid #e9e3ff; background: #fff; color: #475569; border-radius: 999px; padding: 8px 12px; font-weight: 650; font-size: 13px; }
.ds-filters button.on { background: #6C2EFF; color: #fff; border-color: #6C2EFF; }
.ds-carousel { display: grid; grid-template-columns: 36px minmax(0, 1fr) 36px; gap: 8px; align-items: center; }
.ds-carousel > button, .ds-dots button { border: 1px solid #e9e3ff; background: #fff; color: #6C2EFF; border-radius: 999px; }
.ds-carousel > button { width: 36px; height: 36px; }
.ds-carousel > button:disabled { opacity: 0.35; cursor: default; }
.ds-phones { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
.ds-phones > button { border: 0; background: transparent; padding: 0; text-align: center; color: #334155; font-weight: 700; font-size: 13px; }
.ds-phone { position: relative; display: grid; place-items: center; height: 210px; border-radius: 22px; overflow: hidden; border: 3px solid transparent; box-shadow: 0 8px 20px rgba(76, 29, 149, 0.12); }
.ds-phones > button.on .ds-phone { border-color: #6C2EFF; }
.ds-phone img, .ds-phone strong { width: 100%; height: 100%; object-fit: cover; }
.ds-phone strong { display: grid; place-items: center; color: #fff; font-size: 28px; }
.ds-phone em { position: absolute; top: 8px; right: 8px; border-radius: 999px; background: #6C2EFF; color: #fff; font-style: normal; font-size: 10px; padding: 3px 7px; }
.ds-dots { justify-content: center; margin-top: 10px; }
.ds-dots button { width: 8px; height: 8px; padding: 0; background: #ddd6fe; }
.ds-dots button.on { background: #6C2EFF; }
.ds-more { display: block; margin: 12px 0 0 auto; border: 1px solid #d9ccff; background: #fff; color: #6C2EFF; border-radius: 999px; padding: 8px 12px; font-weight: 700; }
.ds-nav-layout, .ds-layout { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 16px; align-items: start; }
.ds-nav-preview { display: flex; justify-content: space-around; gap: 4px; min-height: 72px; padding: 10px; border-radius: 18px; background: #111827; color: #fff; }
.ds-nav-preview span { display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 10px; }
.ds-nav-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.ds-nav-grid button { display: flex; align-items: center; gap: 8px; border: 1px solid #e9e3ff; background: #fff; border-radius: 12px; padding: 10px; color: #334155; font-weight: 650; }
.ds-nav-grid button.on { border-color: #c4b5fd; background: #f5f3ff; color: #5b21b6; }
.ds-nav-grid button:disabled { cursor: default; }
.ds-box { width: 16px; height: 16px; border: 2px solid #c4b5fd; border-radius: 4px; background: #fff; flex: 0 0 auto; }
.ds-box.on { background: #6C2EFF; box-shadow: inset 0 0 0 2px #fff; }
.ds-nav-grid small { color: #94a3b8; font-weight: 600; }
.ds-layout aside { border: 1px solid #ece7fb; border-radius: 14px; padding: 12px; background: #faf8ff; }
.ds-layout aside h3 { font-size: 14px; margin-bottom: 8px; }
.ds-layout aside p { display: flex; gap: 8px; margin: 0 0 8px; color: #64748b; font-size: 12px; line-height: 1.4; }
.ds-layout aside i { color: #6C2EFF; margin-top: 2px; }
.ds-layout ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.ds-layout li { display: grid; grid-template-columns: 18px 18px minmax(0, 1fr) auto; gap: 10px; align-items: center; border: 1px solid #f1f5f9; border-radius: 12px; padding: 10px 12px; background: #fff; }
.ds-layout li span { font-size: 14px; font-weight: 600; }
.ds-layout li b { color: #94a3b8; font-size: 12px; font-weight: 700; }
.ds-switch { position: relative; width: 74px; height: 28px; border: 0; border-radius: 999px; background: #e5e7eb; color: transparent; text-align: left; padding-left: 8px; font-size: 11px; font-weight: 800; }
.ds-switch span { position: absolute; top: 4px; left: 4px; width: 20px; height: 20px; border-radius: 50%; background: #fff; }
.ds-switch.on { background: #22c55e; color: #fff; }
.ds-switch.on span { left: 50px; }
.ds-foot { align-items: center; justify-content: space-between; gap: 12px; margin-top: 8px; }
.ds-public { display: flex; flex-direction: column; gap: 2px; color: #6C2EFF; font-weight: 700; text-decoration: none; }
.ds-public strong { color: #312e81; }
.ds-public span { font-size: 13px; }
.ds-foot > span { color: #64748b; font-size: 13px; font-weight: 700; }
.ds-draft, .ds-next { height: 44px; border-radius: 12px; padding: 0 16px; font-weight: 700; display: inline-flex; align-items: center; gap: 8px; }
.ds-draft { background: #fff; color: #6C2EFF; border: 1px solid #d9ccff; }
.ds-next { border: 0; background: #6C2EFF; color: #fff; }
.ds-next small { font-weight: 600; opacity: 0.85; }
.ds-draft:disabled, .ds-next:disabled { opacity: 0.55; cursor: default; }
@media (max-width: 900px) {
  .ds-phones { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ds-nav-layout, .ds-layout, .ds-card header, .ds-foot { grid-template-columns: 1fr; display: grid; }
  .ds-nav-grid { grid-template-columns: 1fr 1fr; }
  .ds-foot > div { display: flex; }
  .ds-draft, .ds-next { width: 100%; justify-content: center; }
}
`
