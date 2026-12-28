import { apiGet, apiSend } from '@/shared/api/client'

export type IdCardType = {
  prefix: string
  label: string
}

export type IdCardStats = {
  total: number
  active: number
  pendingApproval: number
  inActive: number
  revoked: number
}

export type IdCardRow = {
  userId: number
  name: string
  userType: string
  typePrefix: string
  status: string
  statusTone: string
  profileImageUrl?: string | null
}

export type IdCardHistoryItem = {
  title: string
  detail: string
  atDisplay?: string | null
}

export type IdCardDetails = {
  userId: number
  cardCode: string
  fullName: string
  userType: string
  typePrefix: string
  roleTitle: string
  roleType: string
  phone?: string | null
  email: string
  websiteUrl: string
  verifyUrl: string
  documentVerification: string
  policyAcceptance: string
  policyVersion?: string | null
  acceptedOnDisplay?: string | null
  ipAddress?: string | null
  status: string
  statusTone: string
  profileImageUrl?: string | null
  history: IdCardHistoryItem[]
}

export type IdCardsPage = {
  rows: IdCardRow[]
  totalCount: number
  page: number
  pageSize: number
  stats: IdCardStats
  types: IdCardType[]
}

export function fetchIdCards(query: {
  page?: number
  pageSize?: number
  search?: string
  status?: string
  type?: string
}) {
  return apiGet<IdCardsPage>('/api/v1/admin/id-cards', query as Record<string, unknown>)
}

export function fetchIdCardDetails(userId: number) {
  return apiGet<IdCardDetails>(`/api/v1/admin/id-cards/${userId}`)
}

export async function runIdCardAction(userId: number, action: string) {
  const result = await apiSend<IdCardDetails>('post', `/api/v1/admin/id-cards/${userId}/action`, { action })
  return result
}
