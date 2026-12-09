export type CustomerRow = {
  id: number
  customerName: string
  phoneNumber: string
  emailId?: string | null
  companyName?: string | null
  website?: string | null
  addressLine1?: string | null
  areaCity?: string | null
  addressDisplay?: string | null
  comments?: string | null
  labelTag: string
  source: string
  status: string
  businessType?: string | null
  approachedFor?: string | null
  followupMethod?: string | null
  createdDisplay?: string | null
  lastSharedDisplay?: string | null
  lastUpdatedDisplay?: string | null
}

export type FollowupRow = {
  id: number
  followupDatetimeDisplay?: string | null
  followupMethod: string
  followupStatus: string
  comments?: string | null
}

export type PageData = {
  variant: 'customer' | 'team'
  showApproachedFor: boolean
  role: string
  ownerUserId: number
  businessTypeOptions: string[]
  customers: CustomerRow[]
}

export type WaContext = 'whatsapp' | 'share_offer'

export type WaTemplatesStore = {
  defaultId: string
  defaults: { share_offer: string; whatsapp: string }
  customs: Array<{ id: string; name: string; text: string }>
}

export const DEFAULT_SHARE_TEMPLATE =
  'Hello 😊\nThis is [Business Name] from [Area, City].\n\nWe have added some latest special offers for you.👇\n👉 [ShareBizz Link]\n\nIf anything interests you, feel free to message us on WhatsApp.\n\nLimited time offers hain, jaldi check karein 👍\n\nThank you 🙏'

export const DEFAULT_WHATSAPP_TEMPLATE =
  'Hello 😊\nHope you are doing well.\n\nWe have added few new products & offers for you.👇\n👉 [ShareBizz Link]\n\nYou can check. And please let us know if any requirements.\n\nThank you 🙏'

export function seedWaTemplates(): WaTemplatesStore {
  return {
    defaultId: '',
    defaults: {
      share_offer: DEFAULT_SHARE_TEMPLATE,
      whatsapp: DEFAULT_WHATSAPP_TEMPLATE,
    },
    customs: [
      { id: 'custom_1', name: 'Custom Template 01', text: '' },
      { id: 'custom_2', name: 'Custom Template 02', text: '' },
      { id: 'custom_3', name: 'Custom Template 03', text: '' },
    ],
  }
}

export function loadWaTemplates(ownerUserId: number): WaTemplatesStore {
  const seed = seedWaTemplates()
  if (!ownerUserId || typeof localStorage === 'undefined') return seed
  try {
    const raw = localStorage.getItem(`mw_wa_templates_${ownerUserId}`)
    if (!raw) return seed
    const parsed = JSON.parse(raw) as Partial<WaTemplatesStore> & {
      items?: Array<{ id: string; text?: string }>
    }
    seed.defaultId = parsed.defaultId || ''
    if (parsed.defaults?.share_offer) seed.defaults.share_offer = parsed.defaults.share_offer
    if (parsed.defaults?.whatsapp) seed.defaults.whatsapp = parsed.defaults.whatsapp
    if (Array.isArray(parsed.customs)) {
      parsed.customs.forEach((pc, i) => {
        if (seed.customs[i] && pc && pc.text !== undefined) seed.customs[i].text = pc.text || ''
      })
    } else if (Array.isArray(parsed.items)) {
      parsed.items.forEach((x) => {
        if (x.id === 'default_share_offer') seed.defaults.share_offer = x.text || seed.defaults.share_offer
        if (x.id === 'default_whatsapp') seed.defaults.whatsapp = x.text || seed.defaults.whatsapp
        const cu = seed.customs.find((c) => c.id === x.id)
        if (cu) cu.text = x.text || ''
      })
    }
    if (seed.defaultId === 'default_share_offer' || seed.defaultId === 'default_whatsapp') {
      seed.defaultId = 'default'
    }
    if (!['default', 'custom_1', 'custom_2', 'custom_3'].includes(seed.defaultId)) {
      seed.defaultId = ''
    }
    return seed
  } catch {
    return seed
  }
}

export function saveWaTemplates(ownerUserId: number, store: WaTemplatesStore) {
  if (!ownerUserId || typeof localStorage === 'undefined') return
  localStorage.setItem(
    `mw_wa_templates_${ownerUserId}`,
    JSON.stringify({
      defaultId: store.defaultId,
      defaults: store.defaults,
      customs: store.customs,
    }),
  )
}

export type CustomerForm = {
  customerName: string
  phoneNumber: string
  labelTag: string
  source: string
  status: string
  emailId: string
  companyName: string
  website: string
  addressLine1: string
  areaCity: string
  comments: string
  businessType: string
  approachedFor: string
  followupMethod: string
}

export const EMPTY_FORM: CustomerForm = {
  customerName: '',
  phoneNumber: '',
  labelTag: 'Regular',
  source: 'Direct',
  status: 'Followup required',
  emailId: '',
  companyName: '',
  website: '',
  addressLine1: '',
  areaCity: '',
  comments: '',
  businessType: '',
  approachedFor: '',
  followupMethod: '',
}

export const LABEL_OPTS = ['Regular', 'New', 'High Value', 'Repeat Customer']
export const CUSTOMER_SOURCE = ['Direct', 'WhatsApp', 'Referral', 'Existing Contact', 'Walk-In', 'Website']
export const TEAM_SOURCE = ['Direct', 'WhatsApp', 'Referral']
export const CUSTOMER_STATUS = [
  'Followup required',
  'Phone Busy/Not Picked',
  'Important',
  'Deal Done',
  'Profile Shared',
  'Interested',
  'Not Interested',
]
export const TEAM_STATUS = [
  'Followup required',
  'Phone Busy/Not Picked',
  'Important',
  'Joined',
  'Interested',
  'Not Interested',
]
export const FOLLOWUP_METHODS = ['Call', 'Visited', 'WhatsApp', 'Email']
export const APPROACHED_FOR = ['MW Sales', 'Franchise Sale']

export function pick(o: Record<string, unknown>, camel: string, pascal: string) {
  return o[camel] ?? o[pascal]
}

export function normalizePage(raw: unknown): PageData {
  const o = (raw ?? {}) as Record<string, unknown>
  const variant = String(pick(o, 'variant', 'Variant') ?? 'customer') === 'team' ? 'team' : 'customer'
  const customers = ((pick(o, 'customers', 'Customers') as unknown[]) || []).map((x) => {
    const r = (x ?? {}) as Record<string, unknown>
    return {
      id: Number(pick(r, 'id', 'Id') ?? 0),
      customerName: String(pick(r, 'customerName', 'CustomerName') ?? ''),
      phoneNumber: String(pick(r, 'phoneNumber', 'PhoneNumber') ?? ''),
      emailId: (pick(r, 'emailId', 'EmailId') as string | null) ?? null,
      companyName: (pick(r, 'companyName', 'CompanyName') as string | null) ?? null,
      website: (pick(r, 'website', 'Website') as string | null) ?? null,
      addressLine1: (pick(r, 'addressLine1', 'AddressLine1') as string | null) ?? null,
      areaCity: (pick(r, 'areaCity', 'AreaCity') as string | null) ?? null,
      addressDisplay: (pick(r, 'addressDisplay', 'AddressDisplay') as string | null) ?? null,
      comments: (pick(r, 'comments', 'Comments') as string | null) ?? null,
      labelTag: String(pick(r, 'labelTag', 'LabelTag') ?? 'Regular'),
      source: String(pick(r, 'source', 'Source') ?? 'Direct'),
      status: String(pick(r, 'status', 'Status') ?? 'Followup required'),
      businessType: (pick(r, 'businessType', 'BusinessType') as string | null) ?? null,
      approachedFor: (pick(r, 'approachedFor', 'ApproachedFor') as string | null) ?? null,
      followupMethod: (pick(r, 'followupMethod', 'FollowupMethod') as string | null) ?? null,
      createdDisplay: (pick(r, 'createdDisplay', 'CreatedDisplay') as string | null) ?? null,
      lastSharedDisplay: (pick(r, 'lastSharedDisplay', 'LastSharedDisplay') as string | null) ?? null,
      lastUpdatedDisplay: (pick(r, 'lastUpdatedDisplay', 'LastUpdatedDisplay') as string | null) ?? null,
    } satisfies CustomerRow
  })
  const biz = ((pick(o, 'businessTypeOptions', 'BusinessTypeOptions') as unknown[]) || []).map(String)
  return {
    variant,
    showApproachedFor: Boolean(pick(o, 'showApproachedFor', 'ShowApproachedFor')),
    role: String(pick(o, 'role', 'Role') ?? ''),
    ownerUserId: Number(pick(o, 'ownerUserId', 'OwnerUserId') ?? 0),
    businessTypeOptions: biz.length ? biz : ['Retail', 'Wholesale', 'Service', 'Online', 'Manufacturing', 'Other'],
    customers,
  }
}

export function dash(v?: string | null) {
  const t = (v ?? '').trim()
  return t || '-'
}
