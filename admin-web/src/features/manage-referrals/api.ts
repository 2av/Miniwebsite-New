import type {
  ManageReferralBankDetails,
  ManageReferralsPage,
  ReferralPaymentHistory,
  ReferrerPaymentDetails,
} from '@/shared/types/api'
import { apiGet, apiSend } from '@/shared/api/client'

const BASE = '/api/v1/admin/manage-referrals'

export function fetchManageReferrals(query: {
  page?: number
  pageSize?: number
  search?: string
}) {
  return apiGet<ManageReferralsPage>(BASE, query as Record<string, unknown>)
}

export function fetchReferrerPaymentDetails(referrerEmail: string) {
  return apiGet<ReferrerPaymentDetails>(`${BASE}/referrer-details`, { referrerEmail })
}

export function fetchReferralPaymentHistory(referralId: number) {
  return apiGet<ReferralPaymentHistory>(`${BASE}/${referralId}/payment-history`)
}

export function processReferralPayment(payload: {
  referralId: number
  amount: number
  transactionNumber: string
  paymentMethod: string
  paymentNotes?: string
  processedBy?: string
}) {
  return apiSend('post', `${BASE}/payments`, payload)
}

export function updateReferralComment(referralId: number, comment: string) {
  return apiSend('patch', `${BASE}/${referralId}/comment`, { comment })
}

export type GenerateInvoiceLine = {
  referralId: number
  partnerEmail: string
  period: string
  userCount: number
  commission: number
  gst: number
  tds: number
  payable: number
}

export type GenerateInvoicePreview = {
  invoiceCount: number
  partnerCount: number
  userCount: number
  totalCommission: number
  totalPayable: number
  dateRanges: string[]
  lines: GenerateInvoiceLine[]
  emptyReason?: string | null
}

export function fetchGenerateInvoicePreview() {
  return apiGet<GenerateInvoicePreview>(`${BASE}/generate-invoices/preview`)
}

export function generateReferralInvoices(referralIds: number[]) {
  return apiSend('post', `${BASE}/generate-invoices`, { referralIds })
}

export function fetchReferralBankDetails(userEmail: string) {
  return apiGet<ManageReferralBankDetails>(`${BASE}/bank-details`, { userEmail })
}
