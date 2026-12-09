import { useState } from 'react'
import { EditorActions, EditorDialog } from '@/features/website/profileEditorUi'

export function AppointmentDialog({
  enabled,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  enabled: boolean
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (enabled: boolean) => void
}) {
  const [on, setOn] = useState(enabled)

  return (
    <EditorDialog title="Appointment Booking" onClose={onClose} busy={busy}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit(on)
        }}
      >
        {error ? <p style={{ color: '#b42318', margin: '0 0 12px' }}>{error}</p> : null}
        <p style={{ margin: '0 0 16px', color: '#64748b', fontSize: 14, fontWeight: 400, lineHeight: 1.55 }}>
          Show a Book Appointment button on your profile. Visitors can request a time by WhatsApp, phone, or email.
        </p>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            padding: '14px 16px',
            border: `1px solid ${on ? '#d9ccff' : '#e5e7eb'}`,
            borderRadius: 12,
            background: on ? '#f6f3ff' : '#f8fafc',
          }}
        >
          <div>
            <div style={{ fontWeight: 650, fontSize: 15, color: '#1f2937' }}>Enable appointment booking</div>
            <div style={{ marginTop: 4, fontSize: 13, fontWeight: 500, color: '#6b7280' }}>
              {on ? 'Shown on your profile' : 'Hidden from visitors'}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label="Enable appointment booking"
            onClick={() => setOn((current) => !current)}
            style={{
              width: 46,
              height: 26,
              borderRadius: 999,
              border: 0,
              padding: 3,
              background: on ? '#6C2EFF' : '#d1d5db',
              cursor: 'pointer',
              flex: '0 0 auto',
            }}
          >
            <span
              style={{
                display: 'block',
                width: 20,
                height: 20,
                borderRadius: '50%',
                background: '#fff',
                transform: on ? 'translateX(20px)' : 'none',
                transition: 'transform 0.15s ease',
              }}
            />
          </button>
        </div>
        <EditorActions>
          <button className="mw-editor-primary" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </EditorActions>
      </form>
    </EditorDialog>
  )
}
