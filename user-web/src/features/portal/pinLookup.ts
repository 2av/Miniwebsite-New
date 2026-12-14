export type PinPlace = {
  area: string
  city: string
  district: string
  state: string
}

const PIN_API = 'https://api.postalpincode.in/pincode/'

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Reads India Post office rows into unique area, city, district, and state values. */
export function placesFromPostalResponse(payload: unknown): PinPlace[] {
  const rows = Array.isArray(payload) ? payload : []
  const first = (rows[0] ?? {}) as { Status?: string; PostOffice?: unknown }
  if (String(first.Status || '').toLowerCase() !== 'success' || !Array.isArray(first.PostOffice)) return []

  const seen = new Set<string>()
  const places: PinPlace[] = []
  for (const item of first.PostOffice) {
    const office = (item ?? {}) as Record<string, unknown>
    const area = text(office.Name)
    const district = text(office.District)
    const state = text(office.State)
    const city = district || text(office.Block)
    if (!area || !state || !city) continue
    const key = `${area}|${city}|${state}`.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    places.push({ area, city, district: district || city, state })
  }
  return places
}

export async function lookupIndianPin(pin: string): Promise<PinPlace[]> {
  const response = await fetch(`${PIN_API}${encodeURIComponent(pin)}`)
  if (!response.ok) throw new Error('PIN lookup failed')
  return placesFromPostalResponse(await response.json())
}
