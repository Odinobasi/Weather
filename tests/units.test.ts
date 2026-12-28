import { describe, expect, it } from 'vitest'
import { degreesToCardinal, nwsPoint } from '../src/shared/units'
import {
  buildIemFrames,
  buildMosaicFrames,
  buildStationFrames,
  crossfadeOpacities,
  holdMsForFrame,
  iemRadarSiteId,
  iemTileUrl,
  normalizeRadarStation,
  parseRadarScans,
  parseRainViewerFrames,
  formatRadarClock,
  preferredRadarMode,
  radarNativeZoom,
  rainViewerTileUrl,
  selectRadarFrames,
  stationTileUrl
} from '../src/shared/radar'
import { iemRgbToDbz, nwsReflectivityRgba, remapIemPixelToNws } from '../src/shared/radarColors'
import { IEM_NEXRAD_PALETTE } from '../src/shared/iemPalette'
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
    expect(iemTileUrl(0, 123)).toContain('?v=123')
    expect(buildIemFrames().length).toBe(12)
    expect(buildIemFrames()[0]?.source).toBe('iem-mosaic')
    expect(buildIemFrames()[0]?.tileUrl).toContain('?v=')
  })

  it('builds timestamped mosaic frames from USCOMP scan lists', () => {
    const frames = buildMosaicFrames(['2026-12-28T00:20Z', '2026-12-28T00:25Z'])
    expect(frames).toHaveLength(2)
    expect(frames[1]?.tileUrl).toContain('ridge::USCOMP-N0Q-202612280025')
    expect(frames[1]?.tileUrl).toContain('?v=202612280025')
    expect(frames[1]?.source).toBe('iem-mosaic')
  })

  it('normalizes the nearest NEXRAD station and builds single-site tile URLs', () => {
    expect(normalizeRadarStation('ktwx')).toBe('KTWX')
    expect(iemRadarSiteId('KTWX')).toBe('TWX')
    expect(stationTileUrl('KFCX', 0)).toContain('ridge::FCX-N0B-0/{z}/{x}/{y}.png')
    expect(stationTileUrl('KICT', '202612280009')).toContain('ridge::ICT-N0B-202612280009/{z}/{x}/{y}.png')
    const frames = buildStationFrames('KLWX', ['2026-12-28T00:03Z', '2026-12-28T00:09Z'])
    expect(frames).toHaveLength(2)
    expect(frames[1]?.source).toBe('iem-station')
    expect(frames[1]?.tileUrl).toContain('ridge::LWX-N0B-202612280009')
    expect(frames[1]?.tileUrl).toContain('?v=202612280009')
  })

  it('falls back to the merged mosaic when nearest-station frames are unavailable', () => {
    const mosaic = buildIemFrames()
    const selected = selectRadarFrames({ mode: 'station', mosaicFrames: mosaic, stationFrames: [] })
    expect(selected.mode).toBe('mosaic')
    expect(selected.fellBack).toBe(true)
    expect(selected.frames[0]?.tileUrl).toContain('nexrad-n0q-900913')
    const station = selectRadarFrames({
      mode: 'station',
      mosaicFrames: mosaic,
      stationFrames: buildStationFrames('KICT', ['2026-12-28T00:09Z'])
    })
    expect(station.mode).toBe('station')
    expect(station.frames[0]?.source).toBe('iem-station')
  })

  it('builds smoothed 512px RainViewer radar tiles', () => {
    expect(rainViewerTileUrl('https://tilecache.rainviewer.com', '/v2/radar/abc')).toBe(
      'https://tilecache.rainviewer.com/v2/radar/abc/512/{z}/{x}/{y}/2/1_1.png'
    )
    const frames = parseRainViewerFrames({
      host: 'https://tilecache.rainviewer.com',
      radar: { past: [{ time: 1_700_000_000, path: '/v2/radar/abc' }] }
    })
    expect(frames[0]?.tileUrl).toContain('/512/{z}/{x}/{y}/2/1_1.png')
    expect(frames[0]?.source).toBe('rainviewer')
  })

  it('sorts radar scans and prefers the nearest station loop when it is available', () => {
    expect(parseRadarScans({ scans: [{ ts: '2026-12-28T00:09Z' }, { ts: '2026-12-28T00:03Z' }] })).toEqual([
      '2026-12-28T00:03Z',
      '2026-12-28T00:09Z'
    ])
    expect(preferredRadarMode(buildStationFrames('KAKQ', ['2026-12-28T00:23Z']))).toBe('station')
    expect(preferredRadarMode([])).toBe('mosaic')
    expect(radarNativeZoom('iem-station')).toBe(10)
    expect(radarNativeZoom('iem-mosaic')).toBe(10)
    expect(radarNativeZoom('rainviewer')).toBe(7)
    expect(formatRadarClock(Date.parse('2026-12-28T00:41:00Z'), 'America/New_York')).toMatch(/7:41/)
  })

  it('remaps IEM 30 dBZ green to the classic NWS yellow reflectivity color', () => {
    const iem30 = IEM_NEXRAD_PALETTE[125]
    expect(iemRgbToDbz(iem30[0], iem30[1], iem30[2])).toBe(30)
    expect(nwsReflectivityRgba(30)).toEqual([255, 255, 0, 255])
    expect(remapIemPixelToNws(iem30[0], iem30[1], iem30[2], 255)).toEqual([255, 255, 0, 255])
    const iem40 = IEM_NEXRAD_PALETTE[145]
    expect(remapIemPixelToNws(iem40[0], iem40[1], iem40[2], 255)).toEqual([255, 144, 0, 255])
    expect(remapIemPixelToNws(0, 0, 0, 0)).toEqual([0, 0, 0, 0])
  })

  it('holds the latest radar frame longer and crossfades neighboring frames', () => {
    expect(holdMsForFrame(11, 12, 'smooth')).toBeGreaterThan(holdMsForFrame(3, 12, 'smooth'))
    expect(holdMsForFrame(3, 12, 'fast')).toBeLessThan(holdMsForFrame(3, 12, 'smooth'))
    expect(crossfadeOpacities(0, 0.8)).toEqual({ outgoing: 0.8, incoming: 0 })
    expect(crossfadeOpacities(1, 0.8)).toEqual({ outgoing: 0, incoming: 0.8 })
    const mid = crossfadeOpacities(0.5, 0.8)
    expect(mid.outgoing).toBeCloseTo(0.4)
    expect(mid.incoming).toBeCloseTo(0.4)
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
