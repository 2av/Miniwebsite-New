import { describe, expect, it } from 'vitest'
import { ApiError, readApiEnvelope } from '@web-shared/apiEnvelope'

describe('readApiEnvelope', () => {
  it('reads Pascal and camel names', () => {
    expect(readApiEnvelope({ Success: true, Message: 'ok', Data: 4 })).toEqual({
      success: true,
      message: 'ok',
      data: 4,
      errors: undefined,
    })
    expect(readApiEnvelope({ success: false, message: 'no', data: null, errors: { email: ['required'] } })).toEqual({
      success: false,
      message: 'no',
      data: null,
      errors: { email: ['required'] },
    })
  })

  it('lets Pascal win when both spellings are present', () => {
    expect(readApiEnvelope({ Success: false, success: true, Message: 'Pascal', message: 'camel' }).success).toBe(false)
    expect(readApiEnvelope({ Success: false, success: true, Message: 'Pascal', message: 'camel' }).message).toBe('Pascal')
  })

  it('keeps one ApiError type', () => {
    const error = new ApiError('nope', 400, { name: ['required'] })
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(400)
    expect(error.errors?.name).toEqual(['required'])
  })
})