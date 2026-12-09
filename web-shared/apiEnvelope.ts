/** Response envelope shared by user-web and admin-web. Pascal and camel names both count. */
export type ApiEnvelope<T = unknown> = {
  success?: boolean
  message?: string | null
  data?: T | null
  errors?: Record<string, string[]> | null
  Success?: boolean
  Message?: string | null
  Data?: T | null
  Errors?: Record<string, string[]> | null
}

export type ApiEnvelopeFields<T> = {
  success: boolean | undefined
  message: string | null | undefined
  data: T | null | undefined
  errors: Record<string, string[]> | null | undefined
}

export class ApiError extends Error {
  status?: number
  errors?: Record<string, string[]> | null

  constructor(message: string, status?: number, errors?: Record<string, string[]> | null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }
}

export function readApiEnvelope<T>(payload: ApiEnvelope<T>): ApiEnvelopeFields<T> {
  const success = payload.Success ?? payload.success
  const message = payload.Message ?? payload.message
  const data = (payload.Data ?? payload.data) as T | null | undefined
  const errors = payload.Errors ?? payload.errors
  return { success, message, data, errors }
}
