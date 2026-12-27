import { describe, expect, it } from 'vitest'
import { classifyAlertLevel, highestAlertLevel, themeFromAlerts } from '../src/shared/theme'
import { parseAlerts } from '../src/shared/nws'
import tornado from './fixtures/nws-alerts-tornado.json'

describe('alert severity theming', () => {
  it('uses the emergency theme for tornado warnings and PDS language', () => {
    expect(
      classifyAlertLevel({
        event: 'Tornado Warning',
        headline: 'Tornado Warning issued',
        description: 'Take cover now',
        severity: 'Extreme'
      })
    ).toBe('emergency')

    expect(
      classifyAlertLevel({
        event: 'Tornado Warning',
        headline: 'Tornado Emergency for downtown',
        description: 'This is a PARTICULARLY DANGEROUS SITUATION',
        severity: 'Extreme'
      })
    ).toBe('emergency')
  })

  it('maps warnings, watches, and advisories to the requested palettes', () => {
    expect(
      classifyAlertLevel({
        event: 'Severe Thunderstorm Warning',
        headline: '',
        description: '',
        severity: 'Severe'
      })
    ).toBe('warning')
    expect(
      classifyAlertLevel({
        event: 'Flash Flood Watch',
        headline: '',
        description: '',
        severity: 'Moderate'
      })
    ).toBe('watch')
    expect(
      classifyAlertLevel({
        event: 'Winter Weather Advisory',
        headline: '',
        description: '',
        severity: 'Minor'
      })
    ).toBe('advisory')
  })

  it('selects the highest active theme for the dashboard', () => {
    const alerts = parseAlerts(tornado)
    expect(highestAlertLevel(alerts)).toBe('emergency')
    expect(themeFromAlerts(alerts).level).toBe('emergency')
    expect(themeFromAlerts([]).level).toBe('normal')
  })
})
