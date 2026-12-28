import { STATE_NAME_TO_ABBR, US_STATES } from './constants'
import type { LocationSource, ResolvedLocation } from './types'

export type QueryKind = 'zip' | 'state' | 'county' | 'place'

export interface ParsedQuery {
  kind: QueryKind
  raw: string
  zip?: string
  stateAbbr?: string
  stateName?: string
  county?: string
  place?: string
}

function normalize(input: string): string {
  return input.trim().replace(/\s+/g, ' ')
}

export function parseLocationQuery(input: string): ParsedQuery {
  const raw = normalize(input)
  if (!raw) {
    throw new Error('Enter a US ZIP code, state, or county.')
  }

  const zipMatch = raw.match(/^(\d{5})(?:-\d{4})?$/)
  if (zipMatch) {
    return { kind: 'zip', raw, zip: zipMatch[1] }
  }

  const stateAbbr = STATE_NAME_TO_ABBR[raw.toLowerCase()]
  if (stateAbbr) {
    return {
      kind: 'state',
      raw,
      stateAbbr,
      stateName: US_STATES[stateAbbr]
    }
  }

  const countyMatch = raw.match(
    /^(.+?)\s+(county|parish|borough|census area|city and borough)(?:,?\s+(.+))?$/i
  )
  if (countyMatch) {
    const county = `${countyMatch[1].trim()} ${countyMatch[2]}`
    const region = countyMatch[3]?.trim()
    const abbr = region ? STATE_NAME_TO_ABBR[region.toLowerCase()] : undefined
    return {
      kind: 'county',
      raw,
      county,
      stateAbbr: abbr,
      stateName: abbr ? US_STATES[abbr] : region
    }
  }

  const cityState = raw.match(/^(.+?),\s*([A-Za-z]{2}|[A-Za-z .]+)$/)
  if (cityState) {
    const region = cityState[2].trim()
    const abbr = STATE_NAME_TO_ABBR[region.toLowerCase()]
    if (abbr && /county|parish|borough/i.test(cityState[1])) {
      return {
        kind: 'county',
        raw,
        county: cityState[1].trim(),
        stateAbbr: abbr,
        stateName: US_STATES[abbr]
      }
    }
  }

  return { kind: 'place', raw, place: raw }
}

export function parseZippopotam(payload: unknown, zip: string): ResolvedLocation {
  const data = payload as {
    places?: Array<{
      'place name'?: string
      longitude?: string
      latitude?: string
      state?: string
      'state abbreviation'?: string
    }>
  }
  const place = data.places?.[0]
  if (!place?.latitude || !place.longitude) {
    throw new Error(`No US location found for ZIP ${zip}.`)
  }
  const city = place['place name'] ?? zip
  const state = place['state abbreviation'] ?? ''
  return {
    latitude: Number(place.latitude),
    longitude: Number(place.longitude),
    label: `${city}, ${state} ${zip}`.trim(),
    city,
    state,
    zip,
    source: 'zip',
    mode: 'manual'
  }
}

export function parseNominatim(
  payload: unknown,
  source: LocationSource,
  fallbackLabel: string
): ResolvedLocation {
  const results = payload as Array<{
    lat?: string
    lon?: string
    display_name?: string
    name?: string
    addresstype?: string
  }>
  const hit = results?.[0]
  if (!hit?.lat || !hit.lon) {
    throw new Error(`No US match found for "${fallbackLabel}".`)
  }
  return {
    latitude: Number(hit.lat),
    longitude: Number(hit.lon),
    label: hit.display_name?.replace(/, United States$/, '') || fallbackLabel,
    source,
    mode: 'manual'
  }
}

export function parseCensus(payload: unknown, fallbackLabel: string): ResolvedLocation | null {
  const data = payload as {
    result?: {
      addressMatches?: Array<{
        matchedAddress?: string
        coordinates?: { x?: number; y?: number }
      }>
    }
  }
  const match = data.result?.addressMatches?.[0]
  if (!match?.coordinates?.x || !match.coordinates.y) return null
  return {
    latitude: match.coordinates.y,
    longitude: match.coordinates.x,
    label: match.matchedAddress || fallbackLabel,
    source: 'search',
    mode: 'manual'
  }
}

export function nominatimUrl(query: ParsedQuery): string {
  const params = new URLSearchParams({
    format: 'json',
    limit: '1',
    countrycodes: 'us',
    addressdetails: '0'
  })
  if (query.kind === 'state' && query.stateName) {
    params.set('state', query.stateName)
    params.set('country', 'USA')
  } else if (query.kind === 'county' && query.county) {
    params.set('county', query.county)
    if (query.stateName) params.set('state', query.stateName)
    params.set('country', 'USA')
  } else {
    params.set('q', `${query.raw}, USA`)
  }
  return `https://nominatim.openstreetmap.org/search?${params.toString()}`
}
