import axios, { type AxiosError } from 'axios'
import { ApiError, readApiEnvelope } from '@web-shared/apiEnvelope'
import type { ApiResult } from '@/shared/types/api'

export { ApiError }
import {
  getAuthToken,
  ensureValidSessionOrRedirect,
  redirectToLogin,
  getAuthSession,
} from '@/shared/auth/session'

const baseURL = import.meta.env.VITE_API_BASE_URL || ''

export const api = axios.create({
  baseURL,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
})

api.interceptors.request.use((config) => {
  const url = String(config.url || '')
  const isAuthPublic =
    url.includes('/api/v1/auth/') ||
    url.includes('/api/v1/public/') ||
    url.includes('/api/v1/registration/')

  // Only gate when a local session exists but is expired (don't block anonymous calls).
  if (!isAuthPublic) {
    const session = getAuthSession()
    if (session && !ensureValidSessionOrRedirect()) {
      return Promise.reject(new ApiError('Your session has expired. Please log in again.', 401))
    }
  }

  const token = getAuthToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  // Browser must set multipart boundary for FormData
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    if (config.headers && typeof config.headers.set === 'function') {
      config.headers.set('Content-Type', undefined as unknown as string)
    } else if (config.headers) {
      delete (config.headers as Record<string, unknown>)['Content-Type']
    }
  }
  return config
})

api.interceptors.response.use(
  (res) => res,
  (error: AxiosError<ApiResult>) => {
    const status = error.response?.status
    if (status === 401 || status === 403) {
      redirectToLogin('unauthorized')
    }
    return Promise.reject(error)
  },
)

function unwrap<T>(payload: ApiResult<T>, status: number): T {
  const { success, message, data, errors } = readApiEnvelope(payload)
  if (!success) {
    throw new ApiError(message || 'Request failed', status, errors)
  }
  return data as T
}

export async function apiGet<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  try {
    const res = await api.get<ApiResult<T>>(url, { params })
    return unwrap(res.data, res.status)
  } catch (e) {
    throw toApiError(e)
  }
}

/** Multipart form upload (do not set JSON Content-Type). */
export async function apiUploadForm<T = unknown>(
  url: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<{ message?: string | null; data?: T }> {
  try {
    const res = await api.post<ApiResult<T>>(url, formData, {
      onUploadProgress: (event) => {
        if (!onProgress) return
        const total = event.total ?? 0
        const percent = total > 0 ? Math.min(99, Math.round((event.loaded / total) * 100)) : 0
        onProgress(percent)
      },
    })
    const { success, message, data, errors } = readApiEnvelope(res.data)
    if (!success) throw new ApiError(message || 'Upload failed', res.status, errors)
    return { message, data: data as T | undefined }
  } catch (e) {
    throw toApiError(e)
  }
}

export async function apiSend<T = unknown>(
  method: 'post' | 'put' | 'patch' | 'delete',
  url: string,
  body?: unknown,
): Promise<{ message?: string | null; data?: T }> {
  try {
    const res = await api.request<ApiResult<T>>({ method, url, data: body })
    const { success, message, data, errors } = readApiEnvelope(res.data)
    if (!success) throw new ApiError(message || 'Request failed', res.status, errors)
    return { message, data: data as T | undefined }
  } catch (e) {
    throw toApiError(e)
  }
}

function problemMessage(body: object): string | null {
  const errors = (body as { errors?: Record<string, string[]>; Errors?: Record<string, string[]> }).errors
    ?? (body as { Errors?: Record<string, string[]> }).Errors
  if (errors && typeof errors === 'object') {
    const first = Object.values(errors).flat().find((item) => typeof item === 'string' && item.trim())
    if (first) return first
  }
  const title = (body as { title?: string }).title
  return title && title !== 'One or more validation errors occurred.' ? title : null
}

function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e
  const ax = e as AxiosError<ApiResult>
  if (ax?.response?.data) {
    const d = ax.response.data
    // Proxy/HTML 500 bodies are often strings — fall back to ax.message
    const fromBody =
      typeof d === 'string'
        ? null
        : (readApiEnvelope(d).message ?? problemMessage(d))
    let message = fromBody || ax.message || 'Request failed'
    if (ax.response.status >= 500 && /status code 5\d\d/i.test(message)) {
      message = 'Server is unavailable. Please try again in a moment.'
    }
    return new ApiError(message, ax.response.status, typeof d === 'object' && d ? readApiEnvelope(d).errors : null)
  }
  if (ax?.code === 'ERR_NETWORK' || ax?.message === 'Network Error') {
    return new ApiError('Server is unavailable. Please try again in a moment.')
  }
  return new ApiError(e instanceof Error ? e.message : 'Network error', ax?.response?.status)
}
