import { apiGet, apiSend } from '@/shared/api/client'

const BASE = '/api/v1/admin/invoice-payouts'

export type InvoicePayoutHistory = {
  status: string
  actorName: string
  reason?: string | null
  createdAt: string
}

export type InvoicePayoutPayment = {
  accountHolderName?: string | null
  accountNumber?: string | null
  ifscCode?: string | null
  bankName?: string | null
  upiId?: string | null
  upiName?: string | null
  payoutStatus: string
  payoutDetails?: string | null
  comment?: string | null
}

export type InvoicePayoutRow = {
  invoiceId: number
  invoiceNumber: string
  billCycleDate: string
  userId: string
  userEmail: string
  totalOrderAmount: number
  netPayable: number
  gst: number
  tds: number
  status: string
  canResend: boolean
  canSchedule: boolean
  canRecordPayment: boolean
  canApprovePostponed: boolean
  history: InvoicePayoutHistory[]
  payment: InvoicePayoutPayment
}

export type InvoicePayoutPage = {
  items: InvoicePayoutRow[]
  totalCount: number
  page: number
  pageSize: number
}

export function fetchInvoicePayouts(page: number, pageSize = 10) {
  return apiGet<InvoicePayoutPage>(BASE, { page, pageSize })
}

export function resendInvoicePayout(invoiceId: number) {
  return apiSend('post', `${BASE}/${invoiceId}/resend`)
}

export function scheduleInvoicePayout(invoiceId: number) {
  return apiSend('post', `${BASE}/${invoiceId}/schedule`)
}

export function approvePostponedInvoice(invoiceId: number) {
  return apiSend('post', `${BASE}/${invoiceId}/approve-cycle`)
}

export function recordInvoicePayoutPayment(
  invoiceId: number,
  payload: { transactionNumber: string; paymentMethod: string; comment?: string },
) {
  return apiSend('post', `${BASE}/${invoiceId}/payment`, payload)
}
