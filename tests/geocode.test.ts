import { describe, expect, it } from 'vitest'
import {
  parseLocationQuery,
  parseNominatim,
  parseZippopotam
} from '../src/shared/geocode'
import zip from './fixtures/zip-90210.json'
import county from './fixtures/nominatim-county.json'

describe('location resolution', () => {
  it('classifies ZIP, state, and county searches', () => {
    expect(parseLocationQuery('90210')).toMatchObject({ kind: 'zip', zip: '90210' })
    expect(parseLocationQuery('90210-1234')).toMatchObject({ kind: 'zip', zip: '90210' })
    expect(parseLocationQuery('Kansas')).toMatchObject({ kind: 'state', stateAbbr: 'KS' })
    expect(parseLocationQuery('ks')).toMatchObject({ kind: 'state', stateAbbr: 'KS' })
    expect(parseLocationQuery('Sedgwick County, KS')).toMatchObject({
      kind: 'county',
      stateAbbr: 'KS'
    })
  })

  it('parses Zippopotam and Nominatim payloads', () => {
    const beverly = parseZippopotam(zip, '90210')
    expect(beverly.city).toBe('Beverly Hills')
    expect(beverly.state).toBe('CA')
    expect(beverly.latitude).toBeCloseTo(34.09, 1)

    const sedgwick = parseNominatim(county, 'county', 'Sedgwick County, KS')
    expect(sedgwick.label).toMatch(/Sedgwick County/)
    expect(sedgwick.latitude).toBeCloseTo(37.64, 1)
  })
})
