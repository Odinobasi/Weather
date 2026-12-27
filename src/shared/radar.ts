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

export function parseRainViewerFrames(payload: RainViewerIndex): RadarFrame[] {
  const host = payload.host?.replace(/\/$/, '') || 'https://tilecache.rainviewer.com'
  const past = payload.radar?.past ?? []
  return past.map((frame) => ({
    id: `rv-${frame.time}`,
    time: frame.time * 1000,
    label: new Date(frame.time * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    tileUrl: `${host}${frame.path}/512/{z}/{x}/{y}/2/1_1.png`,
    source: 'rainviewer' as const
  }))
}

export { RAINVIEWER_INDEX }
