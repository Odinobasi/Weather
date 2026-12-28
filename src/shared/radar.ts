import { IEM_TILE_BASE, RAINVIEWER_INDEX } from './constants'
import type { RadarFrame } from './types'

export function iemFrameOffsets(count = 12, stepMinutes = 5): number[] {
  return Array.from({ length: count }, (_, index) => (count - 1 - index) * stepMinutes)
}

export type RadarMode = 'mosaic' | 'station'

export function withRadarCacheBust(url: string, cacheKey: string | number): string {
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}v=${encodeURIComponent(String(cacheKey))}`
}

export function iemTileUrl(minutesAgo: number, cacheKey?: string | number): string {
  const suffix = minutesAgo <= 0 ? 'nexrad-n0q-900913' : `nexrad-n0q-900913-m${String(minutesAgo).padStart(2, '0')}m`
  const url = `${IEM_TILE_BASE}/${suffix}/{z}/{x}/{y}.png`
  return cacheKey === undefined ? url : withRadarCacheBust(url, cacheKey)
}

export function mosaicScanTileUrl(scanStamp: string | 0 = 0, cacheKey?: string | number): string {
  const stamp = scanStamp === 0 ? '0' : scanStamp
  const url = `${IEM_TILE_BASE}/ridge::USCOMP-N0Q-${stamp}/{z}/{x}/{y}.png`
  return cacheKey === undefined ? url : withRadarCacheBust(url, cacheKey)
}

export function buildIemFrames(now = Date.now()): RadarFrame[] {
  return buildMosaicFrames([], now)
}

export function buildMosaicFrames(scans: string[] = [], now = Date.now()): RadarFrame[] {
  const stamped = scans
    .map((scan) => {
      const stamp = scanStampFromIso(scan)
      if (!stamp) return null
      const time = Date.parse(scan.endsWith('Z') ? scan : `${scan}Z`)
      return { scan, stamp, time: Number.isNaN(time) ? now : time }
    })
    .filter((item): item is { scan: string; stamp: string; time: number } => item !== null)
    .sort((a, b) => a.time - b.time)
    .slice(-12)

  if (stamped.length) {
    return stamped.map((item) => ({
      id: `mosaic-${item.stamp}`,
      time: item.time,
      label: formatRadarClock(item.time),
      tileUrl: mosaicScanTileUrl(item.stamp, item.stamp),
      source: 'iem-mosaic' as const
    }))
  }

  const cacheKey = Math.floor(now / 60_000)
  return iemFrameOffsets().map((minutesAgo) => {
    const time = now - minutesAgo * 60_000
    return {
      id: `mosaic-${minutesAgo}-${cacheKey}`,
      time,
      label: formatRadarClock(time),
      tileUrl: iemTileUrl(minutesAgo, cacheKey),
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

export function stationTileUrl(station: string, scanStamp: string | 0 = 0, cacheKey?: string | number): string {
  const site = iemRadarSiteId(station)
  if (!site) throw new Error('Radar station ID is invalid.')
  const stamp = scanStamp === 0 ? '0' : scanStamp
  const url = `${IEM_TILE_BASE}/ridge::${site}-N0B-${stamp}/{z}/{x}/{y}.png`
  return cacheKey === undefined ? url : withRadarCacheBust(url, cacheKey)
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
    .sort((a, b) => {
      const left = Date.parse(a.endsWith('Z') ? a : `${a}Z`)
      const right = Date.parse(b.endsWith('Z') ? b : `${b}Z`)
      return left - right
    })
}

export function buildStationFrames(station: string, scans: string[]): RadarFrame[] {
  const normalized = normalizeRadarStation(station)
  if (!normalized) return []
  return parseRadarScans({ scans: scans.map((ts) => ({ ts })) })
    .slice(-12)
    .flatMap((scan) => {
      const stamp = scanStampFromIso(scan)
      if (!stamp) return []
      const time = Date.parse(scan.endsWith('Z') ? scan : `${scan}Z`)
      return [
        {
          id: `station-${normalized}-${stamp}`,
          time: Number.isNaN(time) ? Date.now() : time,
          label: formatRadarClock(Number.isNaN(time) ? Date.now() : time),
          tileUrl: stationTileUrl(normalized, stamp, stamp),
          source: 'iem-station' as const
        }
      ]
    })
}

export function preferredRadarMode(stationFrames: RadarFrame[]): RadarMode {
  return stationFrames.length > 0 ? 'station' : 'mosaic'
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
    label: formatRadarClock(frame.time * 1000),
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
  return source === 'rainviewer' ? 7 : 10
}

export function formatRadarClock(time: number, timeZone?: string): string {
  return new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone })
}

export function radarFrameCaption(
  frame: RadarFrame | null,
  station: string | null | undefined,
  timeZone?: string
): string {
  if (!frame) return '—'
  const clock = formatRadarClock(frame.time, timeZone)
  if (frame.source === 'iem-station') {
    return `${normalizeRadarStation(station) ?? 'NEXRAD'} · ${clock}`
  }
  if (frame.source === 'rainviewer') return `RainViewer · ${clock}`
  return `Mosaic · ${clock}`
}

export function radarAttribution(source: RadarFrame['source'] | undefined): string {
  if (source === 'iem-station') {
    return 'Radar: nearest NEXRAD Base Reflectivity 0.5° · NWS dBZ colors · Overlay: NWS warnings · Map: © OpenStreetMap'
  }
  if (source === 'rainviewer') {
    return 'Radar: RainViewer smoothed 512px · Overlay: NWS warnings · Map: © OpenStreetMap'
  }
  return 'Radar: merged NEXRAD mosaic · NWS dBZ colors · Overlay: NWS warnings · Map: © OpenStreetMap'
}

export function shouldRemapRadarColors(source: RadarFrame['source'] | undefined): boolean {
  return source === 'iem' || source === 'iem-mosaic' || source === 'iem-station'
}

export { RAINVIEWER_INDEX }
