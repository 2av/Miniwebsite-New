import { useState } from 'react'
import { apiSend } from '@/shared/api/client'
import { siteUrl } from '@/lib/utils'

type Props = {
  email: string
  referralCode: string
  locked?: boolean
  lockReason?: string
}

export function ShareBizzReferralPanel({
  email,
  referralCode,
  locked = false,
  lockReason = 'Unlocks after document verification is approved.',
}: Props) {
  const link = siteUrl(`registration?ref=${encodeURIComponent(referralCode)}`)
  const [copied, setCopied] = useState(false)
  const [prospectEmail, setProspectEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setNotice({ ok: false, text: 'Could not copy the link.' })
    }
  }

  async function sendInvitation(event: React.FormEvent) {
    event.preventDefault()
    const prospect = prospectEmail.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(prospect)) {
      setNotice({ ok: false, text: 'Enter a valid email address.' })
      return
    }
    setSending(true)
    setNotice(null)
    try {
      const res = await apiSend('post', '/api/v1/portal/referral-invite', {
        email,
        prospectEmail: prospect,
      })
      setProspectEmail('')
      setNotice({ ok: true, text: res.message || 'Invitation sent.' })
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'The invitation could not be emailed.' })
    } finally {
      setSending(false)
    }
  }

  return (
    <section className={`sb-refer${locked ? ' is-locked' : ''}`} aria-disabled={locked || undefined}>
      <div className="sb-refer-head">
        <span className="sb-refer-mark" aria-hidden="true">
          <i className="fa fa-share-alt" />
        </span>
        <div>
          <h2>ShareBizz Referral</h2>
          <p>Refer ShareBizz and Earn referral rewards.</p>
        </div>
      </div>

      <div className="sb-refer-grid">
        <div className="sb-refer-card">
          <h3>
            <i className="fa fa-link" aria-hidden="true" />
            Share Referral Link
          </h3>
          <label className="sb-refer-line">
            <span>Registration Type</span>
            <select defaultValue="db-profile" aria-label="Registration type for the referral link">
              <option value="db-profile">DB Profile</option>
            </select>
          </label>
          <div className="sb-refer-line">
            <input readOnly value={locked ? '' : link} placeholder={locked ? 'Locked' : undefined} aria-label="Referral link" disabled={locked} />
            <button type="button" className="sb-refer-go" onClick={() => void copyLink()} disabled={locked}>
              <i className="fa fa-clone" aria-hidden="true" />
              {copied ? 'Copied' : 'Copy Link'}
            </button>
          </div>
        </div>

        <form className="sb-refer-card" onSubmit={(event) => void sendInvitation(event)}>
          <h3>
            <i className="fa fa-envelope" aria-hidden="true" />
            Send Email Invitation
          </h3>
          <label className="sb-refer-line">
            <span>Registration Type</span>
            <select defaultValue="db-profile" aria-label="Registration type for the invitation">
              <option value="db-profile">DB Profile</option>
            </select>
          </label>
          <div className="sb-refer-line">
            <span id="sb-refer-prospect-label">Prospect Email</span>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="Prospect email address"
              aria-labelledby="sb-refer-prospect-label"
              value={prospectEmail}
              onChange={(event) => setProspectEmail(event.target.value)}
              disabled={locked}
            />
            <button type="submit" className="sb-refer-go" disabled={locked || sending}>
              <i className="fa fa-paper-plane" aria-hidden="true" />
              {sending ? 'Sending...' : 'Send Invitation'}
            </button>
          </div>
        </form>
      </div>

      {notice ? (
        <p className={`sb-refer-status${notice.ok ? ' is-ok' : ' is-err'}`} role="status">
          {notice.text}
        </p>
      ) : null}

      <p className="sb-refer-note">
        <i className={`fa ${locked ? 'fa-lock' : 'fa-info-circle'}`} aria-hidden="true" />
        {locked
          ? lockReason
          : 'The invitation will be sent from ShareBizz Business Team (business@sharebizz.com).'}
      </p>
    </section>
  )
}
