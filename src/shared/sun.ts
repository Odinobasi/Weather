import type { SunTimes } from './types'

function toJulian(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5
}

function fromJulian(j: number): Date {
  return new Date((j - 2440587.5) * 86400000)
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI
}

/**
 * NOAA solar calculator approximation for sunrise/sunset in local clock time.
 * Returns ISO strings in the runtime timezone; the UI formats them for display.
 */
export function sunTimes(latitude: number, longitude: number, date = new Date()): SunTimes {
  const julian = toJulian(new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12)))
  const n = julian - 2451545.0 + 0.0008
  const jStar = n - longitude / 360
  const M = (357.5291 + 0.98560028 * jStar) % 360
  const C = 1.9148 * Math.sin(toRad(M)) + 0.02 * Math.sin(toRad(2 * M)) + 0.0003 * Math.sin(toRad(3 * M))
  const lambda = (M + C + 180 + 102.9372) % 360
  const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(toRad(M)) - 0.0069 * Math.sin(toRad(2 * lambda))
  const sinDec = Math.sin(toRad(lambda)) * Math.sin(toRad(23.44))
  const cosDec = Math.cos(Math.asin(sinDec))
  const cosOmega =
    (Math.sin(toRad(-0.83)) - Math.sin(toRad(latitude)) * sinDec) /
    (Math.cos(toRad(latitude)) * cosDec)

  if (cosOmega > 1) {
    return { sunrise: 'No sunrise', sunset: 'No sunset' }
  }
  if (cosOmega < -1) {
    return { sunrise: 'Midnight sun', sunset: 'Midnight sun' }
  }

  const omega = toDeg(Math.acos(cosOmega))
  const sunrise = fromJulian(jTransit - omega / 360)
  const sunset = fromJulian(jTransit + omega / 360)
  return { sunrise: sunrise.toISOString(), sunset: sunset.toISOString() }
}

export function formatSunTime(iso: string, timeZone?: string): string {
  if (!iso.includes('T')) return iso
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone })
}

export function formatInZone(iso: string, timeZone?: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString([], {
    month: 'numeric',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone
  })
}
