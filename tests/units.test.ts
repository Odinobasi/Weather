import { describe, expect, it } from 'vitest'
import { degreesToCardinal, nwsPoint } from '../src/shared/units'
import { buildIemFrames, iemTileUrl } from '../src/shared/radar'
import { newAlertIds } from '../src/shared/alerts'
import { sunTimes } from '../src/shared/sun'

describe('units, radar frames, and alert dedupe', () => {
  it('rounds coordinates to NWS 4-decimal points', () => {
    expect(nwsPoint(39.7456123, -97.0892987)).toBe('39.7456,-97.0893')
  })

  it('maps wind degrees to a 16-point compass', () => {
    expect(degreesToCardinal(0)).toBe('N')
    expect(degreesToCardinal(160)).toBe('SSE')
  })

  it('builds animated IEM NEXRAD frame URLs', () => {
    expect(iemTileUrl(0)).toContain('nexrad-n0q-900913/{z}/{x}/{y}.png')
    expect(iemTileUrl(10)).toContain('nexrad-n0q-900913-m10m')
    expect(buildIemFrames().length).toBe(12)
  })

  it('deduplicates alert IDs for toast notifications', () => {
    expect(
      newAlertIds(['a'], [
        { id: 'a' } as never,
        { id: 'b' } as never
      ])
    ).toEqual(['b'])
  })

  it('computes sunrise and sunset for a US coordinate', () => {
    const times = sunTimes(39.7456, -97.0892, new Date('2026-06-21T12:00:00Z'))
    expect(times.sunrise).toContain('T')
    expect(times.sunset).toContain('T')
  })
})
