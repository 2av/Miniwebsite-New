import { describe, expect, it } from 'vitest'
import {
  emailError,
  formatMobile,
  gstError,
  mobileError,
  pincodeError,
} from '@/features/website/profileFieldRules'
import { canAccessPortalPath, getPortalMenu, hasPortalFeature, portalFeaturesFor } from '@/shared/portal/menu'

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
    expect(portalFeaturesFor('SBU', { stage: 'Payment due' })).toEqual(['dashboard', 'verification'])
    expect(hasPortalFeature('SBU', 'referral', { stage: 'Payment due' })).toBe(false)
    const menu = getPortalMenu('SBU', { stage: 'Payment due' })
    expect(menu.map((item) => item.id)).toEqual([
      'dashboard',
      'verification',
      'referral',
      'customers',
      'tax-invoice',
      'marketing',
    ])
    expect(menu.find((item) => item.id === 'dashboard')?.locked).toBeFalsy()
    expect(menu.find((item) => item.id === 'verification')?.locked).toBeFalsy()
    expect(menu.filter((item) => item.id !== 'dashboard' && item.id !== 'verification').every((item) => item.locked)).toBe(
      true,
    )
  })

  it('opens referral only after documents are approved and the eligibility time has passed', () => {
    const waiting = portalFeaturesFor('SBU', { stage: 'Features', referralEligibleAt: '2000-01-01T00:00:00' })
    expect(waiting).toEqual(['dashboard', 'verification'])
    expect(canAccessPortalPath('SBU', '/customer-manager', { stage: 'Features', referralEligibleAt: '2000-01-01T00:00:00' })).toBe(
      false,
    )
    expect(canAccessPortalPath('SBU', '/verification', { stage: 'Features' })).toBe(true)
    const before = getPortalMenu('SBU', { stage: 'Approved', referralEligibleAt: '2099-01-01T00:00:00' })
    expect(before.find((item) => item.id === 'customers')?.children).toBeUndefined()
    const open = portalFeaturesFor('SBU', { stage: 'Approved', referralEligibleAt: '2000-01-01T00:00:00' })
    expect(open).toContain('referral')
    expect(open).toContain('verification')
    const menu = getPortalMenu('SBU', { stage: 'Approved', referralEligibleAt: '2000-01-01T00:00:00' })
    expect(menu.find((item) => item.id === 'customers')?.children?.map((item) => item.label)).toEqual([
      'My Business Customers',
      'My Referral Customers',
    ])
    expect(
      canAccessPortalPath('SBU', '/customer-manager/referral', { stage: 'Approved', referralEligibleAt: '2099-01-01T00:00:00' }),
    ).toBe(false)
    expect(
      canAccessPortalPath('SBU', '/customer-manager/referral', { stage: 'Approved', referralEligibleAt: '2000-01-01T00:00:00' }),
    ).toBe(true)
  })

  it('holds a partner on dashboard and verification while documents are in review', () => {
    expect(portalFeaturesFor('FRP', { stage: 'Waiting for review' })).toEqual(['dashboard', 'verification'])
    const menu = getPortalMenu('FRP', { stage: 'Waiting for review' })
    expect(menu.map((item) => item.label)).toEqual([
      'Dashboard',
      'Document Verification',
      'ShareBizz Referral links',
      'My Referral Customers',
    ])
    expect(menu.filter((item) => item.id === 'referral' || item.id === 'customers').every((item) => item.locked)).toBe(
      true,
    )
    expect(menu.find((item) => item.id === 'verification')?.locked).toBeFalsy()
  })

  it('shows the Field Sales Partner menu locked until the plan is paid', () => {
    expect(portalFeaturesFor('FSP', { stage: 'Payment due' })).toEqual(['dashboard'])
    const menu = getPortalMenu('FSP', { stage: 'Payment due' })
    expect(menu.map((item) => item.label)).toEqual([
      'Dashboard',
      'My Customers',
      'Referral Links',
      'Document Verification',
      'Download Invoice',
    ])
    expect(menu.find((item) => item.id === 'dashboard')?.locked).toBeFalsy()
    expect(menu.filter((item) => item.id !== 'dashboard').every((item) => item.locked)).toBe(true)
  })
})
