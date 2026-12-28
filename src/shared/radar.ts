import { IEM_TILE_BASE, RAINVIEWER_INDEX } from './constants'
import type { RadarFrame } from './types'

export function iemFrameOffsets(count = 12, stepMinutes = 5): number[] {
  return Array.from({ length: count }, (_, index) => (count - 1 - index) * stepMinutes)
}

export function iemTileUrl(minutesAgo: number): string {
  const suffix = minutesAgo <= 0 ? 'nexrad-n0q-900913' : `nexrad-n0q-900913-m${String(minutesAgo).padStart(2, '0')}m`
  return `${IEM_TILE_BASE}/${suffix}/{z}/{x}/{y}.png`
}

export function buildIemFrames(now = Date.now()): RadarFrame[] {
  return iemFrameOffsets().map((minutesAgo) => {
    const time = now - minutesAgo * 60_000
    return {
      id: `iem-${minutesAgo}`,
      time,
      label: new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      tileUrl: iemTileUrl(minutesAgo),
      source: 'iem' as const
    }
  })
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
  return source === 'rainviewer' ? 7 : 8
}

export { RAINVIEWER_INDEX }
