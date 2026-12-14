import { AgreeRow, PolicyLink } from '@/features/payment/BillingCheckout'

const PARTNER_AGREEMENT: Record<string, string> = {
  DMP: '/partner-agreement/dmp',
  PSP: '/partner-agreement/psp',
  SMP: '/partner-agreement/smp',
  FSP: '/partner-agreement/fsp',
}

/** Checkout consent. SBU sees the three public policies. Partners see their sales-channel agreement. */
export function CheckoutAgreement({
  prefix,
  checked,
  onChange,
}: {
  prefix?: string | null
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const role = (prefix || '').trim().toUpperCase()
  const partnerTo = PARTNER_AGREEMENT[role]

  if (role === 'FRP') {
    return (
      <AgreeRow checked={checked} onChange={onChange}>
        I have read and agree to the <PolicyLink to="/terms-conditions">Terms & Conditions</PolicyLink>,{' '}
        <PolicyLink to="/partner-agreement/frp">Franchisee Partner Agreement</PolicyLink> &{' '}
        <PolicyLink to="/privacy-policy">Privacy Policy</PolicyLink>.
      </AgreeRow>
    )
  }

  if (partnerTo) {
    return (
      <AgreeRow checked={checked} onChange={onChange}>
        I have read and agree to the <PolicyLink to="/terms-conditions">Terms & Conditions</PolicyLink>,{' '}
        <PolicyLink to={partnerTo}>User Partner Agreement</PolicyLink> &{' '}
        <PolicyLink to="/privacy-policy">Privacy Policy</PolicyLink>.
      </AgreeRow>
    )
  }

  return (
    <AgreeRow checked={checked} onChange={onChange}>
      I have read and agree to the <PolicyLink to="/terms-conditions">Terms & Conditions</PolicyLink>,{' '}
      <PolicyLink to="/refund-cancellation-renewal-policy">Refund, Cancellation & Renewal Policy</PolicyLink> &{' '}
      <PolicyLink to="/privacy-policy">Privacy Policy</PolicyLink>.
    </AgreeRow>
  )
}
