export function celsiusToFahrenheit(c: number | null | undefined): number | null {
  if (c === null || c === undefined || Number.isNaN(c)) return null
  return (c * 9) / 5 + 32
}

export function kmhToMph(kmh: number | null | undefined): number | null {
  if (kmh === null || kmh === undefined || Number.isNaN(kmh)) return null
  return kmh * 0.621371
}

export function metersToMiles(meters: number | null | undefined): number | null {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return null
  return meters / 1609.344
}

export function pascalsToHpa(pa: number | null | undefined): number | null {
  if (pa === null || pa === undefined || Number.isNaN(pa)) return null
  return pa / 100
}

export function pascalsToInHg(pa: number | null | undefined): number | null {
  if (pa === null || pa === undefined || Number.isNaN(pa)) return null
  return pa * 0.000295299830714
}

export function round(value: number | null, digits = 0): number | null {
  if (value === null || Number.isNaN(value)) return null
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function degreesToCardinal(degrees: number | null | undefined): string {
  if (degrees === null || degrees === undefined || Number.isNaN(degrees)) return '—'
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
  const index = Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16
  return dirs[index]
}

export function formatCoord(value: number): string {
  return value.toFixed(4)
}

export function nwsPoint(lat: number, lon: number): string {
  return `${formatCoord(lat)},${formatCoord(lon)}`
}
