export type LocationMode = 'current' | 'manual'

export type LocationSource =
  | 'windows'
  | 'ip'
  | 'saved'
  | 'zip'
  | 'state'
  | 'county'
  | 'search'
  | 'default'

export interface GeoPoint {
  latitude: number
  longitude: number
}

export interface ResolvedLocation extends GeoPoint {
  label: string
  city?: string
  state?: string
  county?: string
  zip?: string
  timezone?: string
  source: LocationSource
  mode: LocationMode
}

export interface NwsPointInfo {
  gridId: string
  gridX: number
  gridY: number
  forecastUrl: string
  forecastHourlyUrl: string
  observationStationsUrl: string
  city?: string
  state?: string
  countyUrl?: string
  timeZone?: string
  radarStation?: string
}

export interface ForecastPeriod {
  number: number
  name: string
  startTime: string
  endTime: string
  isDaytime: boolean
  temperature: number
  temperatureUnit: string
  precipitationProbability: number | null
  windSpeed: string
  windDirection: string
  icon: string
  shortForecast: string
  detailedForecast: string
}

export interface DailyForecast {
  name: string
  date: string
  high: number | null
  low: number | null
  precipitationProbability: number | null
  icon: string
  shortForecast: string
  detailedForecast: string
  wind: string
  periods: ForecastPeriod[]
}

export type PressureTrend = 'rising' | 'falling' | 'steady' | 'unknown'

export interface CurrentConditions {
  stationId: string
  stationName: string
  observedAt: string
  temperatureF: number | null
  feelsLikeF: number | null
  feelsLikeKind: 'heat-index' | 'wind-chill' | 'actual' | 'unknown'
  windSpeedMph: number | null
  windGustMph: number | null
  windDirectionDeg: number | null
  windDirectionCardinal: string
  humidity: number | null
  pressureInHg: number | null
  pressureHpa: number | null
  pressureTrend: PressureTrend
  dewPointF: number | null
  visibilityMiles: number | null
  skyCondition: string
  icon: string
  rawMessage: string
}

export interface WeatherAlert {
  id: string
  event: string
  severity: string
  urgency: string
  certainty: string
  headline: string
  description: string
  instruction: string
  effective: string
  onset: string
  expires: string
  ends: string
  areaDesc: string
  senderName: string
  geometry: GeoJsonGeometry | null
}

export type GeoJsonGeometry =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] }
  | { type: 'Point'; coordinates: number[] }
  | { type: string; coordinates: unknown }

export type AlertThemeLevel = 'normal' | 'advisory' | 'watch' | 'warning' | 'emergency'

export interface ThemeState {
  level: AlertThemeLevel
  label: string
  headline: string
}

export interface YouTubeVideo {
  id: string
  title: string
  published: string
  url: string
  thumbnail: string
}

export interface YouTubeChannelStatus {
  key: 'ryan-hall' | 'max-velocity'
  name: string
  channelId: string
  channelUrl: string
  live: boolean
  liveVideoId: string | null
  liveTitle: string | null
  liveUrl: string | null
  videos: YouTubeVideo[]
}

export interface RadarFrame {
  id: string
  time: number
  label: string
  tileUrl: string
  source: 'iem' | 'iem-mosaic' | 'iem-station' | 'rainviewer'
}

export interface SunTimes {
  sunrise: string
  sunset: string
}

export interface AppSettings {
  alertSound: boolean
  notificationsEnabled: boolean
  radarOpacity: number
}

export interface RefreshTimes {
  alerts?: string
  radar?: string
  conditions?: string
  forecast?: string
  coverage?: string
  all?: string
}

export interface DashboardSnapshot {
  location: ResolvedLocation
  currentLocation: ResolvedLocation | null
  point: NwsPointInfo | null
  conditions: CurrentConditions | null
  forecast: DailyForecast[]
  alerts: WeatherAlert[]
  theme: ThemeState
  coverage: YouTubeChannelStatus[]
  radarFrames: RadarFrame[]
  stationRadarFrames: RadarFrame[]
  radarStation: string | null
  sun: SunTimes | null
  twcUrl: string
  settings: AppSettings
  updated: RefreshTimes
  statusMessage: string
  error: string | null
}

export interface SearchResult {
  ok: boolean
  location?: ResolvedLocation
  error?: string
}
