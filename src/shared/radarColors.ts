import { IEM_NEXRAD_PALETTE } from './iemPalette'

export type Rgba = readonly [number, number, number, number]

const EXACT_DBZ = new Map<number, number>()
for (let index = 1; index < IEM_NEXRAD_PALETTE.length; index += 1) {
  const [r, g, b] = IEM_NEXRAD_PALETTE[index]
  EXACT_DBZ.set(packRgb(r, g, b), dbzFromPaletteIndex(index))
}

export function dbzFromPaletteIndex(index: number): number {
  return -32 + (index - 1) * 0.5
}

export function packRgb(r: number, g: number, b: number): number {
  return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255)
}

export function iemRgbToDbz(r: number, g: number, b: number): number | null {
  if (r + g + b <= 8) return null
  const exact = EXACT_DBZ.get(packRgb(r, g, b))
  if (exact !== undefined) return exact

  let bestIndex = -1
  let bestDistance = 28 * 28
  for (let index = 1; index < IEM_NEXRAD_PALETTE.length; index += 1) {
    const [pr, pg, pb] = IEM_NEXRAD_PALETTE[index]
    const distance = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2
    if (distance < bestDistance) {
      bestDistance = distance
      bestIndex = index
    }
  }
  return bestIndex > 0 ? dbzFromPaletteIndex(bestIndex) : null
}

/** Classic NWS RIDGE / N0R reflectivity colors used by most phone radar apps. */
export function nwsReflectivityRgba(dbz: number): Rgba {
  if (!Number.isFinite(dbz) || dbz < 5) return [0, 0, 0, 0]
  if (dbz < 10) return [1, 160, 246, 255]
  if (dbz < 15) return [0, 0, 246, 255]
  if (dbz < 20) return [0, 255, 0, 255]
  if (dbz < 25) return [0, 200, 0, 255]
  if (dbz < 30) return [0, 144, 0, 255]
  if (dbz < 35) return [255, 255, 0, 255]
  if (dbz < 40) return [231, 192, 0, 255]
  if (dbz < 45) return [255, 144, 0, 255]
  if (dbz < 50) return [255, 0, 0, 255]
  if (dbz < 55) return [214, 0, 0, 255]
  if (dbz < 60) return [192, 0, 0, 255]
  if (dbz < 65) return [255, 0, 255, 255]
  if (dbz < 70) return [153, 85, 201, 255]
  return [255, 255, 255, 255]
}

export function remapIemPixelToNws(r: number, g: number, b: number, a: number): Rgba {
  if (a < 16) return [0, 0, 0, 0]
  const dbz = iemRgbToDbz(r, g, b)
  if (dbz === null) return [0, 0, 0, 0]
  return nwsReflectivityRgba(dbz)
}

export function remapIemRadarImageData(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = remapIemPixelToNws(data[i], data[i + 1], data[i + 2], data[i + 3])
    data[i] = r
    data[i + 1] = g
    data[i + 2] = b
    data[i + 3] = a
  }
}

export const NWS_LEGEND_STOPS: ReadonlyArray<{ label: string; color: string }> = [
  { label: 'Light', color: '#00c800' },
  { label: 'Mod', color: '#ffff00' },
  { label: 'Heavy', color: '#ff9000' },
  { label: 'Severe', color: '#ff0000' }
]
