import { describe, expect, it } from 'vitest'
import {
  groupSevenDayForecast,
  parseAlerts,
  parseForecastPeriods,
  parseNwsPoint,
  parseObservation,
  pressureTrendFromHistory
} from '../src/shared/nws'
import points from './fixtures/nws-points.json'
import forecast from './fixtures/nws-forecast.json'
import observation from './fixtures/nws-observation.json'
import tornado from './fixtures/nws-alerts-tornado.json'

describe('NWS API parsing', () => {
  it('reads point metadata used for forecast and station lookups', () => {
    const point = parseNwsPoint(points)
    expect(point.gridId).toBe('TOP')
    expect(point.forecastUrl).toContain('/gridpoints/TOP/')
    expect(point.observationStationsUrl).toContain('/stations')
    expect(point.city).toBeTruthy()
    expect(point.radarStation).toBe('KTWX')
  })

  it('parses forecast periods and groups a 7-day outlook', () => {
    const periods = parseForecastPeriods(forecast)
    expect(periods.length).toBeGreaterThanOrEqual(7)
    const days = groupSevenDayForecast(periods)
    expect(days.length).toBeGreaterThan(0)
    expect(days.length).toBeLessThanOrEqual(7)
    expect(days[0].shortForecast).toBeTruthy()
    expect(days[0].detailedForecast).toBeTruthy()
  })

  it('converts observation telemetry into US display units', () => {
    const current = parseObservation(observation)
    expect(current.stationId).toBe('KMYZ')
    expect(current.temperatureF).toBe(45)
    expect(current.dewPointF).toBe(28)
    expect(current.windDirectionCardinal).toBe('SSE')
    expect(current.pressureInHg).toBeGreaterThan(29)
    expect(current.pressureHpa).toBeGreaterThan(1000)
    expect(current.visibilityMiles).toBe(10)
    expect(current.skyCondition).toBe('Clear')
  })

  it('parses alert polygons and identifiers', () => {
    const alerts = parseAlerts(tornado)
    expect(alerts).toHaveLength(1)
    expect(alerts[0].id).toContain('tornado')
    expect(alerts[0].event).toBe('Tornado Warning')
    expect(alerts[0].geometry?.type).toBe('Polygon')
    expect(alerts[0].instruction).toMatch(/TAKE COVER/i)
  })

  it('falls back to METAR sky cover when text description is empty', () => {
    const current = parseObservation({
      properties: {
        ...observation.properties,
        textDescription: '',
        rawMessage: 'KNYC 272251Z AUTO VRB04KT 10SM SCT120 07/01 A3031'
      }
    })
    expect(current.skyCondition).toBe('Partly Cloudy')
  })

  it('detects pressure trend from recent observations', () => {
    expect(pressureTrendFromHistory([102400, 102200])).toBe('rising')
    expect(pressureTrendFromHistory([102000, 102300])).toBe('falling')
    expect(pressureTrendFromHistory([102300, 102310])).toBe('steady')
  })
})
