import { apiGet } from '@/shared/api/client'

export type DocumentReviewType = {
  prefix: string
  label: string
}

export type DocumentReviewRow = {
  userId: number
  userCode: string
  name: string
  email: string
  phone?: string | null
  type: string
  typePrefix: string
  documentStatus: string
  documentStatusTone: string
  submittedAtDisplay?: string | null
  panNumber?: string | null
  panFullName?: string | null
  gstNumber?: string | null
}

export type DocumentReviewPage = {
  rows: DocumentReviewRow[]
  totalCount: number
  page: number
  pageSize: number
  types: DocumentReviewType[]
}

export const NOT_APPROVED_STATUS = 'not-approved'

export function fetchDocumentReviews(query: {
  page?: number
  pageSize?: number
  search?: string
  status?: string
  type?: string
}) {
  return apiGet<DocumentReviewPage>('/api/v1/admin/onboarding/documents', query as Record<string, unknown>)
}
