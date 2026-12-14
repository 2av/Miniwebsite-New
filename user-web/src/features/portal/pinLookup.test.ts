import { describe, expect, it } from 'vitest'
import { placesFromPostalResponse } from './pinLookup'

describe('placesFromPostalResponse', () => {
  it('maps a PIN to state, city, district, and locality names', () => {
    const places = placesFromPostalResponse([
      {
        Status: 'Success',
        PostOffice: [
          { Name: 'Anai', District: 'Varanasi', State: 'Uttar Pradesh', Block: 'Pindra' },
          { Name: 'Anai', District: 'Varanasi', State: 'Uttar Pradesh', Block: 'Pindra' },
          { Name: 'Akorha', District: 'Varanasi', State: 'Uttar Pradesh', Block: 'Varanasi' },
        ],
      },
    ])

    expect(places).toEqual([
      { area: 'Anai', city: 'Varanasi', district: 'Varanasi', state: 'Uttar Pradesh' },
      { area: 'Akorha', city: 'Varanasi', district: 'Varanasi', state: 'Uttar Pradesh' },
    ])
  })

  it('returns nothing when the PIN is unknown', () => {
    expect(placesFromPostalResponse([{ Status: 'Error', PostOffice: null }])).toEqual([])
  })
})
