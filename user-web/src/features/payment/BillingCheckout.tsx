import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export const billingFieldClass =
  'h-11 w-full rounded-lg border border-[#D9DEE7] bg-white px-3 text-[15px] text-[#1F2937] outline-none placeholder:text-[#9CA3AF] focus:border-[#1E3A8A] focus:ring-2 focus:ring-[#1E3A8A]/15'

export type BillingQuote = {
  original: number
  discount: number
  subTotal: number
  cgst: number
  sgst: number
  igst: number
  total: number
}

export function rupees(value: number) {
  return Math.round(value * 100) / 100
}

export function inr(value: number) {
  return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function wholeInr(value: number) {
  return `₹${Math.round(value).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

/** Offered price is the breakdown's original. A promo reduces it. GST is calculated on that subtotal. */
export function quoteFromOffered(offered: number, discount: number, state: string, sellerState: string, extra = 0): BillingQuote {
  const base = rupees(offered)
  let off = rupees(discount)
  if (off < 0) off = 0
  if (off > base) off = base
  const addOn = rupees(extra)
  const subTotal = rupees(base - off + addOn)
  const intra = state.trim().toLowerCase() === sellerState.trim().toLowerCase()
  const cgst = intra ? rupees(subTotal * 0.09) : 0
  const sgst = intra ? rupees(subTotal * 0.09) : 0
  const igst = intra ? 0 : rupees(subTotal * 0.18)
  return {
    original: rupees(base + addOn),
    discount: off,
    subTotal,
    cgst,
    sgst,
    igst,
    total: rupees(subTotal + cgst + sgst + igst),
  }
}

export function BillingShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#E4EFE3] px-3 py-6 font-[Poppins,sans-serif] text-[#1F2937]">
      <div className="mx-auto w-full max-w-[460px] overflow-hidden rounded-[22px] bg-white shadow-[0_16px_40px_rgba(15,23,42,0.14)]">
        {children}
      </div>
    </div>
  )
}

export function BillingHeader() {
  return (
    <header className="bg-[#0B1F6E] px-5 pt-6 pb-7 text-center text-white">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#0B1F6E]">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M7 3.5h7.2L19 8.2V20.5H7V3.5Z" stroke="currentColor" strokeWidth="1.6" />
          <path d="M14 3.8V8.4H18.6" stroke="currentColor" strokeWidth="1.6" />
          <path d="M9.5 12h5M9.5 15.2h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </div>
      <h1 className="text-[22px] font-bold leading-tight">
        Billing & GST Details
        <span className="mx-auto mt-1 block h-1 w-14 rounded-full bg-[#F5B400]" />
      </h1>
      <p className="mt-2 text-sm text-white/80">Please fill in your details to proceed with the payment.</p>
    </header>
  )
}

export type BillingFormValues = {
  gstNumber: string
  name: string
  email: string
  phone: string
  address: string
  state: string
  city: string
  pincode: string
}

export function BillingFields({
  values,
  onChange,
}: {
  values: BillingFormValues
  onChange: (patch: Partial<BillingFormValues>) => void
}) {
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-[11px] font-semibold tracking-wide text-[#6B7280]">ENTER GST NUMBER (OPTIONAL)</span>
        <input
          className={billingFieldClass}
          value={values.gstNumber}
          onChange={(e) => onChange({ gstNumber: e.target.value.toUpperCase() })}
        />
      </label>
      <input className={billingFieldClass} placeholder="Name" value={values.name} onChange={(e) => onChange({ name: e.target.value })} />
      <input className={billingFieldClass} placeholder="Email" type="email" value={values.email} onChange={(e) => onChange({ email: e.target.value })} />
      <input className={billingFieldClass} placeholder="Phone" inputMode="tel" value={values.phone} onChange={(e) => onChange({ phone: e.target.value })} />
      <input className={billingFieldClass} placeholder="Address" value={values.address} onChange={(e) => onChange({ address: e.target.value })} />
      <div className="grid grid-cols-2 gap-3">
        <input className={billingFieldClass} placeholder="State" value={values.state} onChange={(e) => onChange({ state: e.target.value })} />
        <input className={billingFieldClass} placeholder="City" value={values.city} onChange={(e) => onChange({ city: e.target.value })} />
      </div>
      <input className={billingFieldClass} placeholder="Pin Code" inputMode="numeric" value={values.pincode} onChange={(e) => onChange({ pincode: e.target.value })} />
    </div>
  )
}

export function QuoteBox({ quote }: { quote: BillingQuote }) {
  return (
    <div className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm">
      <QuoteRow label="Original Price:" value={inr(quote.original)} />
      <QuoteRow label="Discount:" value={inr(quote.discount)} />
      <QuoteRow label="Sub Total:" value={inr(quote.subTotal)} />
      <QuoteRow label="CGST (9%):" value={inr(quote.cgst)} />
      <QuoteRow label="SGST (9%):" value={inr(quote.sgst)} />
      <QuoteRow label="IGST (18%):" value={inr(quote.igst)} />
      <div className="mt-2 flex items-center justify-between border-t border-dashed border-[#CBD5E1] pt-2 text-[16px] font-bold text-[#0B1F6E]">
        <span>Final Total:</span>
        <span>{inr(quote.total)}</span>
      </div>
    </div>
  )
}

function QuoteRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-1 text-[#374151]">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  )
}

export function PromoRow({
  value,
  onChange,
  onApply,
  disabled,
  note,
}: {
  value: string
  onChange: (value: string) => void
  onApply: () => void
  disabled?: boolean
  note?: string | null
}) {
  return (
    <div>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#64748B]" aria-hidden>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path d="M20 13.5 12.5 21 4 12.5V4h8.5L20 11.5v2Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              <circle cx="8.2" cy="8.2" r="1.1" fill="currentColor" />
            </svg>
          </span>
          <input
            className={`${billingFieldClass} pl-9`}
            placeholder="Enter promo code"
            value={value}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
          />
        </div>
        <button
          type="button"
          className="h-11 shrink-0 rounded-lg bg-[#0B1F6E] px-5 text-sm font-semibold text-white disabled:opacity-60"
          disabled={disabled}
          onClick={onApply}
        >
          Apply
        </button>
      </div>
      {note ? <p className="mt-2 text-sm text-[#4B5563]">{note}</p> : null}
    </div>
  )
}

export function AgreeRow({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}) {
  return (
    <label className="flex items-start gap-2 text-[13px] leading-5 text-[#374151]">
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#0B1F6E]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

export function PolicyLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="font-semibold text-[#0B1F6E] underline" to={to} target="_blank">
      {children}
    </Link>
  )
}

export function ProceedButton({ busy, disabled, onClick }: { busy: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#F5B400] text-sm font-bold tracking-wide text-[#1F2937] disabled:opacity-60"
      disabled={disabled}
      onClick={onClick}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
        <rect x="5" y="11" width="14" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.8" />
      </svg>
      {busy ? 'PLEASE WAIT…' : 'PROCEED TO PAY'}
    </button>
  )
}

export function TrustRow() {
  return (
    <div className="grid grid-cols-3 gap-2 pt-1 text-center text-[11px] text-[#4B5563]">
      <p className="flex flex-col items-center gap-1">
        <ShieldIcon />
        100% Secure Payments
      </p>
      <p className="flex flex-col items-center gap-1">
        <LockIcon />
        SSL Encrypted
      </p>
      <p className="flex flex-col items-center gap-1">
        <ShieldIcon />
        Your Data is Safe
      </p>
    </div>
  )
}

function ShieldIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden className="text-[#0B1F6E]">
      <path d="M12 3 5 6v6c0 4.2 2.8 7.2 7 9 4.2-1.8 7-4.8 7-9V6l-7-3Z" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden className="text-[#0B1F6E]">
      <rect x="5" y="11" width="14" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}
