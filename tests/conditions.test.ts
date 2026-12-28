import { describe, expect, it } from 'vitest'
import {
  conditionsEqual,
  diffConditions,
  formatConditionChangeNotice,
  metricConditionChanges
} from '../src/shared/conditions'
import type { CurrentConditions } from '../src/shared/types'

const base: CurrentConditions = {
  stationId: 'KIAD',
  stationName: 'Washington Dulles International Airport',
  observedAt: '2026-12-28T05:00:00+00:00',
  temperatureF: 48,
  feelsLikeF: 46,
  feelsLikeKind: 'wind-chill',
  windSpeedMph: 8,
  windGustMph: 12,
  windDirectionDeg: 320,
  windDirectionCardinal: 'NW',
  humidity: 71,
  pressureInHg: 30.12,
  pressureHpa: 1020.1,
  pressureTrend: 'steady',
  dewPointF: 39,
  visibilityMiles: 10,
  skyCondition: 'Overcast',
  icon: 'https://api.weather.gov/icons/land/night/ovc',
  rawMessage: 'KIAD 280500Z'
}

describe('condition diffing', () => {
  it('reports no changes when the next snapshot matches the previous one', () => {
    expect(diffConditions(base, { ...base })).toEqual([])
    expect(conditionsEqual(base, { ...base, rawMessage: 'KIAD 280500Z' })).toBe(true)
    expect(formatConditionChangeNotice([])).toBe('')
  })

  it('does not treat the first conditions snapshot as a change notice', () => {
    expect(diffConditions(null, base)).toEqual([])
  })

  it('lists only the fields whose displayed values changed', () => {
    const next = { ...base, temperatureF: 47, windSpeedMph: 10 }
    const changes = diffConditions(base, next)
    expect(changes.map((change) => change.field)).toEqual(['temperatureF', 'wind'])
    expect(formatConditionChangeNotice(changes)).toBe('Changed: Temp 48°F → 47°F, Wind 8 mph NW → 10 mph NW')
  })

  it('updates observation time without surfacing a redundant metric notice', () => {
    const next = { ...base, observedAt: '2026-12-28T05:05:00+00:00' }
    const changes = diffConditions(base, next)
    expect(changes).toEqual([
      {
        field: 'observedAt',
        label: 'Observed',
        previous: '2026-12-28T05:00:00+00:00',
        next: '2026-12-28T05:05:00+00:00',
        metric: false
      }
    ])
    expect(metricConditionChanges(changes)).toEqual([])
    expect(formatConditionChangeNotice(changes)).toBe('')
  })
})
