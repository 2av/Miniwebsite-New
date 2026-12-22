export type ReferralProductId = 'db-profile' | 'franchise' | 'print-shop'

export type ReferralProduct = {
  id: ReferralProductId
  label: string
  path: string
}

const DB_PROFILE: ReferralProduct = {
  id: 'db-profile',
  label: 'ShareBizz DB Profile',
  path: 'registration/customer',
}

const FRANCHISE: ReferralProduct = {
  id: 'franchise',
  label: 'SB Franchise sales',
  path: 'registration/franchisee',
}

const PRINT_SHOP: ReferralProduct = {
  id: 'print-shop',
  label: 'Print Shop Partner',
  path: 'registration/print-shop',
}

const PARTNER_AND_SBU = new Set(['SBU', 'FRP', 'PSP', 'DMP', 'SMP', 'FSP'])

/** Products the signed-in user type can sell or refer. */
export function referralProductsFor(prefix?: string | null): ReferralProduct[] {
  const key = (prefix || '').trim().toUpperCase()
  if (key === 'FST') return [DB_PROFILE, FRANCHISE, PRINT_SHOP]
  if (PARTNER_AND_SBU.has(key) || !key) return [DB_PROFILE, FRANCHISE]
  return [DB_PROFILE, FRANCHISE]
}

export function referralProductById(prefix: string | null | undefined, id: string): ReferralProduct {
  const options = referralProductsFor(prefix)
  return options.find((item) => item.id === id) ?? options[0]
}
