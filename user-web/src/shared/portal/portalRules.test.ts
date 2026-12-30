import { describe, expect, it } from 'vitest'
import {
  emailError,
  formatMobile,
  gstError,
  mobileError,
  pincodeError,
} from '@/features/website/profileFieldRules'
import { canAccessPortalPath, getPortalMenu, hasPortalFeature, portalFeaturesFor } from '@/shared/portal/menu'
import { referralProductsFor } from '@/features/portal/referralProducts'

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
  it('keeps ShareBizz user billing open and hides later items until the eligible date', () => {
    expect(portalFeaturesFor('SBU', { stage: 'Payment due' })).toEqual(['dashboard', 'tax-invoice', 'appointments'])
    expect(hasPortalFeature('SBU', 'referral', { stage: 'Payment due' })).toBe(false)
    const menu = getPortalMenu('SBU', { stage: 'Payment due' })
    expect(menu.map((item) => item.id)).toEqual(['dashboard', 'tax-invoice', 'appointments'])
    expect(menu.find((item) => item.id === 'dashboard')?.locked).toBeFalsy()
    expect(menu.find((item) => item.id === 'tax-invoice')?.locked).toBeFalsy()
  })

  it('shows ShareBizz user later items after the eligible date and unlocks them after approval', () => {
    const waiting = portalFeaturesFor('SBU', {
      stage: 'Features',
      documentVerificationEligibleAt: '2000-01-01T00:00:00',
    })
    expect(waiting).toEqual(['dashboard', 'tax-invoice', 'verification', 'appointments'])
    expect(canAccessPortalPath('SBU', '/customer-manager', { stage: 'Features' })).toBe(false)
    expect(canAccessPortalPath('SBU', '/verification', { stage: 'Features' })).toBe(false)
    expect(
      canAccessPortalPath('SBU', '/verification', {
        stage: 'Features',
        documentVerificationEligibleAt: '2000-01-01T00:00:00',
      }),
    ).toBe(true)
    const beforeDate = getPortalMenu('SBU', { stage: 'Features' })
    expect(beforeDate.map((item) => item.id)).toEqual(['dashboard', 'tax-invoice', 'appointments'])
    const afterDate = getPortalMenu('SBU', {
      stage: 'Features',
      documentVerificationEligibleAt: '2000-01-01T00:00:00',
    })
    expect(afterDate.map((item) => item.id)).toEqual([
      'dashboard',
      'tax-invoice',
      'verification',
      'referral',
      'customers',
      'appointments',
      'marketing',
    ])
    expect(afterDate.find((item) => item.id === 'verification')?.locked).toBeFalsy()
    expect(afterDate.filter((item) => item.id === 'referral' || item.id === 'customers' || item.id === 'marketing').every((item) => item.locked)).toBe(
      true,
    )
    expect(afterDate.find((item) => item.id === 'customers')?.children).toBeUndefined()
    const open = portalFeaturesFor('SBU', { stage: 'Approved' })
    expect(open).toEqual(['dashboard', 'tax-invoice', 'verification', 'referral', 'customers', 'appointments', 'marketing'])
    const menu = getPortalMenu('SBU', { stage: 'Approved' })
    expect(menu.find((item) => item.id === 'customers')?.children?.map((item) => item.label)).toEqual([
      'My Business Customers',
      'My Referral Customers',
    ])
    expect(canAccessPortalPath('SBU', '/customer-manager/referral', { stage: 'Features' })).toBe(false)
    expect(canAccessPortalPath('SBU', '/customer-manager/referral', { stage: 'Approved' })).toBe(true)
  })

  it('keeps partner billing and verification open while later items stay locked', () => {
    expect(portalFeaturesFor('FRP', { stage: 'Waiting for review' })).toEqual([
      'dashboard',
      'tax-invoice',
      'verification',
      'appointments',
    ])
    const menu = getPortalMenu('FRP', { stage: 'Waiting for review' })
    expect(menu.map((item) => item.label)).toEqual([
      'Dashboard',
      'Billing & Invoices',
      'Document Verification',
      'Referral Details',
      'Customer Manager',
      'Appointment',
      'ID Card',
      'Marketing Resources',
    ])
    expect(menu.filter((item) => ['referral', 'customers', 'id-card', 'marketing'].includes(item.id)).every((item) => item.locked)).toBe(
      true,
    )
    expect(menu.find((item) => item.id === 'verification')?.locked).toBeFalsy()
    expect(menu.find((item) => item.id === 'tax-invoice')?.locked).toBeFalsy()
  })

  it('shows the Field Sales Partner menu in the partner order before approval', () => {
    expect(portalFeaturesFor('FSP', { stage: 'Payment due' })).toEqual(['dashboard', 'tax-invoice', 'verification', 'appointments'])
    const menu = getPortalMenu('FSP', { stage: 'Payment due' })
    expect(menu.map((item) => item.label)).toEqual([
      'Dashboard',
      'Billing & Invoices',
      'Document Verification',
      'Referral Details',
      'Customer Manager',
      'Appointment',
      'ID Card',
      'Marketing Resources',
    ])
    expect(menu.find((item) => item.id === 'dashboard')?.locked).toBeFalsy()
    expect(menu.find((item) => item.id === 'tax-invoice')?.locked).toBeFalsy()
    expect(menu.find((item) => item.id === 'verification')?.locked).toBeFalsy()
    expect(menu.filter((item) => ['referral', 'customers', 'id-card', 'marketing'].includes(item.id)).every((item) => item.locked)).toBe(
      true,
    )
  })

  it('hides the ID Card menu for SBU, DMP, PSP, and SMP, and keeps it for other roles', () => {
    for (const prefix of ['SBU', 'DMP', 'PSP', 'SMP']) {
      expect(getPortalMenu(prefix, { stage: 'Approved' }).some((item) => item.id === 'id-card')).toBe(false)
      expect(canAccessPortalPath(prefix, '/id-card', { stage: 'Approved' })).toBe(false)
    }
    for (const prefix of ['FRP', 'FSP', 'FST']) {
      expect(getPortalMenu(prefix, { stage: 'Ready to sell' }).some((item) => item.id === 'id-card')).toBe(true)
      expect(canAccessPortalPath(prefix, '/id-card', { stage: 'Ready to sell' })).toBe(true)
    }
  })

  it('shows Field Sales Team verification first and locks the remaining items until approval', () => {
    expect(portalFeaturesFor('FST', { stage: 'Document verification' })).toEqual(['dashboard', 'verification', 'appointments'])
    const menu = getPortalMenu('FST', { stage: 'Document verification' })
    expect(menu.map((item) => item.label)).toEqual([
      'Dashboard',
      'Document Verification',
      'Sales Details',
      'Customer Manager',
      'Appointment',
      'ID Card',
      'Marketing Resources',
    ])
    expect(menu.filter((item) => item.id !== 'dashboard' && item.id !== 'verification' && item.id !== 'appointments').every((item) => item.locked)).toBe(
      true,
    )
    expect(menu.find((item) => item.id === 'appointments')?.locked).toBeFalsy()
  })
})

describe('referral products by user type', () => {
  it('shows ShareBizz DB Profile and SB Franchise sales for SBU and partners', () => {
    for (const prefix of ['SBU', 'FRP', 'PSP', 'DMP', 'SMP', 'FSP']) {
      expect(referralProductsFor(prefix).map((item) => item.label)).toEqual([
        'ShareBizz DB Profile',
        'SB Franchise sales',
      ])
    }
  })

  it('adds Print Shop Partner for Field Sales Team', () => {
    expect(referralProductsFor('FST').map((item) => item.label)).toEqual([
      'ShareBizz DB Profile',
      'SB Franchise sales',
      'Print Shop Partner',
    ])
  })
})
