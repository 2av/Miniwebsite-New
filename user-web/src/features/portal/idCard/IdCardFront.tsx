import { templateUrl } from '@/features/portal/idCard/idCardModel'

type Props = {
  name: string
  cardCode: string
  roleTitle: string
  roleType: string
  phone: string
  email: string
  photoUrl?: string | null
  qrUrl?: string | null
}

export function IdCardFront({ name, cardCode, roleTitle, roleType, phone, email, photoUrl, qrUrl }: Props) {
  return (
    <div className="sb-idcard" aria-label="ShareBizz identity card">
      <img className="sb-idcard-bg" src={templateUrl()} alt="" draggable={false} />
      {cardCode ? <div className="sb-idcard-id">ID: {cardCode}</div> : null}
      <div className="sb-idcard-photo">
        {photoUrl ? <img src={photoUrl} alt="" draggable={false} /> : null}
      </div>
      <div className="sb-idcard-name">{name || 'Your Name'}</div>
      <div className="sb-idcard-role">{roleTitle}</div>
      <div className="sb-idcard-type">{roleType}</div>
      {phone ? <div className="sb-idcard-phone">{phone}</div> : null}
      {email ? <div className="sb-idcard-email">{email}</div> : null}
      <div className="sb-idcard-qr">{qrUrl ? <img src={qrUrl} alt="QR code to verify this ID card" draggable={false} /> : null}</div>
    </div>
  )
}
