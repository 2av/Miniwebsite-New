export type IdCardViewModel = {
  name: string
  email: string
  phone: string
  cardCode: string
  roleTitle: string
  roleType: string
  profileImageUrl: string
  identityVerified: boolean
  onboardingStage: string
  accountStatus: string
  verifyToken: string
}

const ROLE_LABELS: Record<string, { title: string; type: string }> = {
  FST: { title: 'Sales Team', type: 'ShareBizz Employee' },
  FSP: { title: 'Sales Team', type: 'ShareBizz Partner' },
  FRP: { title: 'Franchisee Partner', type: 'ShareBizz Partner' },
  DMP: { title: 'Digital Marketing Partner', type: 'ShareBizz Partner' },
  PSP: { title: 'Print Shop Partner', type: 'ShareBizz Partner' },
  SMP: { title: 'Social Media Partner', type: 'ShareBizz Partner' },
}

export function cardCodeFrom(raw: Record<string, unknown>, employeeId: string): string {
  const given = String(raw.cardCode ?? raw.CardCode ?? '').trim()
  if (given) return given.toUpperCase()
  const digits = employeeId.replace(/\D/g, '')
  if (!digits) return ''
  return `SB-${digits.padStart(6, '0')}`
}

export function roleLabels(prefix?: string | null, roleName?: string | null, title?: string | null, type?: string | null) {
  if (title && type) return { title, type }
  const mapped = ROLE_LABELS[(prefix || '').trim().toUpperCase()]
  if (mapped) return mapped
  return {
    title: (roleName || title || 'ShareBizz Partner').trim(),
    type: (type || 'ShareBizz Partner').trim(),
  }
}

export function verifyPath(token: string) {
  return `/id-verify/${encodeURIComponent(token)}`
}

export function verifyUrl(token: string) {
  if (typeof window === 'undefined') return verifyPath(token)
  return `${window.location.origin}${verifyPath(token)}`
}

export function policyStorageKey(email: string) {
  return `sb-id-card-policy:${email.trim().toLowerCase()}`
}

export function idCardPolicyContentType(rolePrefix?: string | null) {
  const prefix = (rolePrefix || '').trim().toUpperCase()
  if (prefix === 'FRP') return 'frp_id_card_policy'
  if (prefix === 'FSP') return 'fsp_id_card_policy'
  return null
}

export function templateUrl() {
  const base = import.meta.env.BASE_URL || '/'
  const prefix = base.endsWith('/') ? base : `${base}/`
  return `${prefix}idcard/id-card-front.jpg`
}
