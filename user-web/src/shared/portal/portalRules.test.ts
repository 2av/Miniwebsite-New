import { describe, expect, it } from 'vitest'
import {
  emailError,
  formatMobile,
  gstError,
  mobileError,
  pincodeError,
} from '@/features/website/profileFieldRules'
import { hasPortalFeature, portalFeaturesFor } from '@/shared/portal/menu'

describe('profile field rules', () => {
  it('formats a 10-digit mobile and rejects a short one', () => {
    expect(formatMobile('9876543210')).toBe('98765 43210')
    expect(mobileError('98765')).toBe('Enter a valid 10-digit mobile number.')
    expect(mobileError('9876543210')).toBeNull()
    expect(mobileError('')).toBeNull()
  })

  it('checks email, GST, and pin with the same messages the form shows', () => {
    expect(emailError('not-an-email')).toBe('Invalid email format')
    expect(emailError('a@b.co')).toBeNull()
    expect(gstError('12abc')).toBe('GST number should be 15 characters')
    expect(gstError('')).toBeNull()
    expect(pincodeError('12100')).toBe('Enter valid 6 digit pin code')
    expect(pincodeError('121005')).toBeNull()
  })
})

describe('portal menu', () => {
  it('keeps a ShareBizz user on the dashboard until payment is done', () => {
    expect(portalFeaturesFor('SBU', { stage: 'Payment due' })).toEqual(['dashboard'])
    expect(hasPortalFeature('SBU', 'referral', { stage: 'Payment due' })).toBe(false)
  })

  it('opens referral only after the eligibility time', () => {
    const locked = portalFeaturesFor('sbu', { stage: 'Features', referralEligibleAt: '2099-01-01T00:00:00' })
    expect(locked).not.toContain('referral')
    const open = portalFeaturesFor('SBU', { stage: 'Features', referralEligibleAt: '2000-01-01T00:00:00' })
    expect(open).toContain('referral')
    expect(open).toContain('verification')
  })

  it('holds a partner on dashboard and verification while documents are in review', () => {
    expect(portalFeaturesFor('FRP', { stage: 'Waiting for review' })).toEqual(['dashboard', 'verification'])
  })
})
