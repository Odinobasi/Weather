import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { DEFAULT_LOCATION, NOMINATIM_USER_AGENT } from '../shared/constants'
import {
  nominatimUrl,
  parseCensus,
  parseLocationQuery,
  parseNominatim,
  parseZippopotam
} from '../shared/geocode'
import type { ResolvedLocation } from '../shared/types'
import { fetchJson } from './http'

const execFileAsync = promisify(execFile)

const WINDOWS_LOCATION_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null
$null = [Windows.Devices.Geolocation.Geolocator,Windows.Devices.Geolocation,ContentType=WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}
$geo = New-Object Windows.Devices.Geolocation.Geolocator
$geo.DesiredAccuracy = [Windows.Devices.Geolocation.PositionAccuracy]::High
$access = Await ([Windows.Devices.Geolocation.Geolocator]::RequestAccessAsync()) ([Windows.Devices.Geolocation.GeolocationAccessStatus])
if ($access.ToString() -ne 'Allowed') { throw "Windows location access: $access" }
$pos = Await ($geo.GetGeopositionAsync()) ([Windows.Devices.Geolocation.Geoposition])
$coord = $pos.Coordinate.Point.Position
Write-Output ("{0},{1}" -f $coord.Latitude, $coord.Longitude)
`

export async function getWindowsLocation(): Promise<ResolvedLocation | null> {
  if (process.platform !== 'win32') return null
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WINDOWS_LOCATION_SCRIPT],
      { timeout: 20000, windowsHide: true }
    )
    const [latText, lonText] = stdout.trim().split(',')
    const latitude = Number(latText)
    const longitude = Number(lonText)
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
    return {
      latitude,
      longitude,
      label: 'Current Location',
      source: 'windows',
      mode: 'current'
    }
  } catch {
    return null
  }
}

export async function getIpLocation(): Promise<ResolvedLocation | null> {
  const endpoints = [
    'http://ip-api.com/json/?fields=status,country,countryCode,region,regionName,city,zip,lat,lon',
    'https://ipwho.is/'
  ]

  for (const url of endpoints) {
    try {
      const data = await fetchJson<Record<string, unknown>>(url, { timeoutMs: 8000 })
      const latitude = Number(data.lat ?? data.latitude)
      const longitude = Number(data.lon ?? data.longitude)
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue
      const city = String(data.city ?? '')
      const region = String(data.regionName ?? data.region ?? data.region_code ?? '')
      const zip = String(data.zip ?? data.postal ?? '')
      const label = [city, region].filter(Boolean).join(', ') || 'Approximate IP location'
      return {
        latitude,
        longitude,
        label: `${label} (IP)`,
        city: city || undefined,
        state: region || undefined,
        zip: zip || undefined,
        source: 'ip',
        mode: 'current'
      }
    } catch {
      // try next provider
    }
  }
  return null
}

export async function resolveCurrentLocation(saved: ResolvedLocation | null): Promise<ResolvedLocation> {
  const windows = await getWindowsLocation()
  if (windows) return windows
  const ip = await getIpLocation()
  if (ip) return ip
  if (saved) {
    return { ...saved, mode: 'current', source: saved.source === 'windows' ? 'saved' : saved.source }
  }
  return { ...DEFAULT_LOCATION }
}

export async function searchLocation(query: string): Promise<ResolvedLocation> {
  const parsed = parseLocationQuery(query)

  if (parsed.kind === 'zip' && parsed.zip) {
    const payload = await fetchJson(`https://api.zippopotam.us/us/${parsed.zip}`)
    return parseZippopotam(payload, parsed.zip)
  }

  try {
    const nominatim = await fetchJson<unknown>(nominatimUrl(parsed), {
      headers: { 'User-Agent': NOMINATIM_USER_AGENT }
    })
    const source = parsed.kind === 'state' ? 'state' : parsed.kind === 'county' ? 'county' : 'search'
    return parseNominatim(nominatim, source, parsed.raw)
  } catch (error) {
    const censusUrl =
      'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?' +
      new URLSearchParams({
        address: parsed.raw,
        benchmark: 'Public_AR_Current',
        format: 'json'
      }).toString()
    const census = parseCensus(await fetchJson(censusUrl), parsed.raw)
    if (census) return census
    throw error instanceof Error ? error : new Error('Location search failed.')
  }
}

export async function reverseLabel(location: ResolvedLocation): Promise<ResolvedLocation> {
  if (location.city && location.state && location.source !== 'windows' && location.source !== 'ip') {
    return location
  }
  try {
    const url =
      'https://nominatim.openstreetmap.org/reverse?' +
      new URLSearchParams({
        format: 'json',
        lat: String(location.latitude),
        lon: String(location.longitude),
        zoom: '10'
      }).toString()
    const data = await fetchJson<{
      display_name?: string
      address?: { city?: string; town?: string; village?: string; county?: string; state?: string; postcode?: string }
    }>(url, { headers: { 'User-Agent': NOMINATIM_USER_AGENT } })
    const city = data.address?.city || data.address?.town || data.address?.village
    const state = data.address?.state
    const county = data.address?.county
    const zip = data.address?.postcode
    const prettyState = state && state.length > 2 ? state : location.state
    const label =
      location.mode === 'current'
        ? [city, prettyState].filter(Boolean).join(', ') || location.label
        : location.label
    return {
      ...location,
      label: location.mode === 'current' ? `${label}` : location.label,
      city: city || location.city,
      state: state || location.state,
      county: county || location.county,
      zip: zip || location.zip
    }
  } catch {
    return location
  }
}
