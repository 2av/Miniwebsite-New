import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { ApiError, readApiEnvelope } from '@web-shared/apiEnvelope'
import type { ApiResult } from '@/shared/types/api'

export { ApiError }
import { getSession, setSession, type AdminSession } from '@/features/auth/session'

const baseURL = import.meta.env.VITE_API_BASE_URL || ''

export const api = axios.create({
  baseURL,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
})

api.interceptors.request.use((config) => {
  const session = getSession()
  if (session && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${session.accessToken}`
  }
  return config
})

let refreshing: Promise<AdminSession | null> | null = null

function refreshSession(): Promise<AdminSession | null> {
  const session = getSession()
  if (!session) return Promise.resolve(null)
  refreshing ??= axios
    .post<ApiResult<AdminSession>>(`${baseURL}/api/v1/auth/refresh`, {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
    })
    .then((res) => {
      const d = res.data.data
      if (!res.data.success || !d) return null
      const next: AdminSession = {
        userId: d.userId,
        email: d.email,
        name: d.name,
        accessToken: d.accessToken,
        refreshToken: d.refreshToken,
      }
      setSession(next)
      return next
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined
  const status = error.response?.status
  if (!config || (status !== 401 && status !== 403) || config.url?.includes('/api/v1/auth/')) {
    throw error
  }

  if (status === 401 && !config._retried) {
    const next = await refreshSession()
    if (next) {
      config._retried = true
      config.headers.Authorization = `Bearer ${next.accessToken}`
      return api.request(config)
    }
  }

  setSession(null)
  throw error
})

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

export function toApiError(e: unknown): ApiError {
  const ax = e as AxiosError<ApiResult>
  if (ax?.response?.data) {
    const envelope = readApiEnvelope(ax.response.data)
    const message = envelope.message ?? ax.message
    return new ApiError(message || 'Request failed', ax.response.status, envelope.errors)
  }
  if (e instanceof ApiError) return e
  return new ApiError(e instanceof Error ? e.message : 'Network error')
}
