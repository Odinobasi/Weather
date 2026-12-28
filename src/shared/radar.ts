import { IEM_TILE_BASE, RAINVIEWER_INDEX } from './constants'
import type { RadarFrame } from './types'

export function iemFrameOffsets(count = 12, stepMinutes = 5): number[] {
  return Array.from({ length: count }, (_, index) => (count - 1 - index) * stepMinutes)
}

export type RadarMode = 'mosaic' | 'station'

export function iemTileUrl(minutesAgo: number): string {
  const suffix = minutesAgo <= 0 ? 'nexrad-n0q-900913' : `nexrad-n0q-900913-m${String(minutesAgo).padStart(2, '0')}m`
  return `${IEM_TILE_BASE}/${suffix}/{z}/{x}/{y}.png`
}

export function buildIemFrames(now = Date.now()): RadarFrame[] {
  return buildMosaicFrames(now)
}

export function buildMosaicFrames(now = Date.now()): RadarFrame[] {
  return iemFrameOffsets().map((minutesAgo) => {
    const time = now - minutesAgo * 60_000
    return {
      id: `mosaic-${minutesAgo}`,
      time,
      label: new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      tileUrl: iemTileUrl(minutesAgo),
      source: 'iem-mosaic' as const
    }
  })
}

export function normalizeRadarStation(station: string | null | undefined): string | null {
  const value = station?.trim().toUpperCase() ?? ''
  if (/^K[A-Z0-9]{3}$/.test(value)) return value
  if (/^[A-Z0-9]{3}$/.test(value)) return `K${value}`
  return null
}

export function iemRadarSiteId(station: string | null | undefined): string | null {
  const normalized = normalizeRadarStation(station)
  return normalized ? normalized.slice(1) : null
}

export function stationTileUrl(station: string, scanStamp: string | 0 = 0): string {
  const site = iemRadarSiteId(station)
  if (!site) throw new Error('Radar station ID is invalid.')
  const stamp = scanStamp === 0 ? '0' : scanStamp
  return `${IEM_TILE_BASE}/ridge::${site}-N0B-${stamp}/{z}/{x}/{y}.png`
}

export function scanStampFromIso(iso: string): string | null {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
  if (!match) return null
  return `${match[1]}${match[2]}${match[3]}${match[4]}${match[5]}`
}

export interface RadarScanList {
  scans?: Array<{ ts?: string }>
}

export function parseRadarScans(payload: RadarScanList): string[] {
  return (payload.scans ?? [])
    .map((scan) => scan.ts ?? '')
    .filter((stamp) => Boolean(scanStampFromIso(stamp)))
}

export function buildStationFrames(station: string, scans: string[]): RadarFrame[] {
  const normalized = normalizeRadarStation(station)
  if (!normalized) return []
  return scans.slice(-12).flatMap((scan) => {
    const stamp = scanStampFromIso(scan)
    if (!stamp) return []
    const time = Date.parse(scan.endsWith('Z') ? scan : `${scan}Z`)
    return [
      {
        id: `station-${normalized}-${stamp}`,
        time: Number.isNaN(time) ? Date.now() : time,
        label: new Date(Number.isNaN(time) ? Date.now() : time).toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit'
        }),
        tileUrl: stationTileUrl(normalized, stamp),
        source: 'iem-station' as const
      }
    ]
  })
}

export function selectRadarFrames(options: {
  mode: RadarMode
  mosaicFrames: RadarFrame[]
  stationFrames: RadarFrame[]
}): { frames: RadarFrame[]; mode: RadarMode; fellBack: boolean } {
  if (options.mode === 'station' && options.stationFrames.length > 0) {
    return { frames: options.stationFrames, mode: 'station', fellBack: false }
  }
  return {
    frames: options.mosaicFrames,
    mode: 'mosaic',
    fellBack: options.mode === 'station'
  }
}

export interface RainViewerIndex {
  host: string
  radar?: {
    past?: Array<{ time: number; path: string }>
  }
}

export function rainViewerTileUrl(host: string, path: string): string {
  const cleanHost = host.replace(/\/$/, '') || 'https://tilecache.rainviewer.com'
  return `${cleanHost}${path}/512/{z}/{x}/{y}/2/1_1.png`
}

export function parseRainViewerFrames(payload: RainViewerIndex): RadarFrame[] {
  const host = payload.host?.replace(/\/$/, '') || 'https://tilecache.rainviewer.com'
  const past = payload.radar?.past ?? []
  return past.map((frame) => ({
    id: `rv-${frame.time}`,
    time: frame.time * 1000,
    label: new Date(frame.time * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    tileUrl: rainViewerTileUrl(host, frame.path),
    source: 'rainviewer' as const
  }))
}

export type RadarPlaybackSpeed = 'smooth' | 'normal' | 'fast'

export const RADAR_PLAYBACK: Record<
  RadarPlaybackSpeed,
  { frameHoldMs: number; fadeMs: number; latestHoldMs: number }
> = {
  smooth: { frameHoldMs: 640, fadeMs: 780, latestHoldMs: 1500 },
  normal: { frameHoldMs: 380, fadeMs: 460, latestHoldMs: 980 },
  fast: { frameHoldMs: 180, fadeMs: 240, latestHoldMs: 520 }
}

export function holdMsForFrame(index: number, total: number, speed: RadarPlaybackSpeed): number {
  const timing = RADAR_PLAYBACK[speed]
  if (total <= 0) return timing.frameHoldMs
  return index >= total - 1 ? timing.latestHoldMs : timing.frameHoldMs
}

export function crossfadeOpacities(
  progress: number,
  targetOpacity: number
): { outgoing: number; incoming: number } {
  const t = Math.max(0, Math.min(1, progress))
  const eased = t * t * (3 - 2 * t)
  return {
    outgoing: targetOpacity * (1 - eased),
    incoming: targetOpacity * eased
  }
}

export function radarNativeZoom(source: RadarFrame['source']): number {
  return source === 'rainviewer' ? 7 : 7
}

export function radarAttribution(source: RadarFrame['source'] | undefined): string {
  if (source === 'iem-station') {
    return 'Radar: nearest NEXRAD station · Overlay: NWS warnings · Map: © OpenStreetMap'
  }
  if (source === 'rainviewer') {
    return 'Radar: RainViewer smoothed 512px · Overlay: NWS warnings · Map: © OpenStreetMap'
  }
  return 'Radar: merged NEXRAD mosaic · Overlay: NWS warnings · Map: © OpenStreetMap'
}

export { RAINVIEWER_INDEX }
