import type {
  CurrentConditions,
  DailyForecast,
  ForecastPeriod,
  GeoJsonGeometry,
  NwsPointInfo,
  PressureTrend,
  WeatherAlert
} from './types'
import {
  celsiusToFahrenheit,
  degreesToCardinal,
  kmhToMph,
  metersToMiles,
  pascalsToHpa,
  pascalsToInHg,
  round
} from './units'

interface Quantitative {
  unitCode?: string
  value?: number | null
}

function qValue(input: Quantitative | null | undefined): number | null {
  if (!input || input.value === null || input.value === undefined || Number.isNaN(input.value)) {
    return null
  }
  return input.value
}

export function parseNwsPoint(payload: unknown): NwsPointInfo {
  const data = payload as {
    properties?: {
      gridId?: string
      gridX?: number
      gridY?: number
      forecast?: string
      forecastHourly?: string
      observationStations?: string
      timeZone?: string
      radarStation?: string
      county?: string
      relativeLocation?: { properties?: { city?: string; state?: string } }
    }
  }
  const props = data.properties
  if (!props?.forecast || !props.observationStations || !props.gridId) {
    throw new Error('NWS point response is missing forecast metadata.')
  }
  return {
    gridId: props.gridId,
    gridX: props.gridX ?? 0,
    gridY: props.gridY ?? 0,
    forecastUrl: props.forecast,
    forecastHourlyUrl: props.forecastHourly ?? '',
    observationStationsUrl: props.observationStations,
    city: props.relativeLocation?.properties?.city,
    state: props.relativeLocation?.properties?.state,
    countyUrl: props.county,
    timeZone: props.timeZone,
    radarStation: props.radarStation
  }
}

export function parseForecastPeriods(payload: unknown): ForecastPeriod[] {
  const data = payload as {
    properties?: {
      periods?: Array<{
        number: number
        name: string
        startTime: string
        endTime: string
        isDaytime: boolean
        temperature: number
        temperatureUnit: string
        probabilityOfPrecipitation?: { value?: number | null }
        windSpeed?: string
        windDirection?: string
        icon?: string
        shortForecast?: string
        detailedForecast?: string
      }>
    }
  }
  const periods = data.properties?.periods
  if (!periods?.length) {
    throw new Error('NWS forecast response did not include periods.')
  }
  return periods.map((period) => ({
    number: period.number,
    name: period.name,
    startTime: period.startTime,
    endTime: period.endTime,
    isDaytime: period.isDaytime,
    temperature: period.temperature,
    temperatureUnit: period.temperatureUnit,
    precipitationProbability: period.probabilityOfPrecipitation?.value ?? null,
    windSpeed: period.windSpeed ?? '',
    windDirection: period.windDirection ?? '',
    icon: period.icon ?? '',
    shortForecast: period.shortForecast ?? '',
    detailedForecast: period.detailedForecast ?? ''
  }))
}

function dayKey(iso: string): string {
  return iso.slice(0, 10)
}

export function groupSevenDayForecast(periods: ForecastPeriod[]): DailyForecast[] {
  const groups = new Map<string, ForecastPeriod[]>()
  for (const period of periods) {
    const key = dayKey(period.startTime)
    const list = groups.get(key) ?? []
    list.push(period)
    groups.set(key, list)
  }

  const days: DailyForecast[] = []
  for (const [date, dayPeriods] of groups) {
    const daytime = dayPeriods.find((period) => period.isDaytime)
    const nighttime = dayPeriods.find((period) => !period.isDaytime)
    const primary = daytime ?? nighttime ?? dayPeriods[0]
    const pops = dayPeriods
      .map((period) => period.precipitationProbability)
      .filter((value): value is number => value !== null)
    days.push({
      name: daytime?.name ?? nighttime?.name ?? primary.name,
      date,
      high: daytime?.temperature ?? (primary.isDaytime ? primary.temperature : null),
      low: nighttime?.temperature ?? (!primary.isDaytime ? primary.temperature : null),
      precipitationProbability: pops.length ? Math.max(...pops) : null,
      icon: primary.icon,
      shortForecast: primary.shortForecast,
      detailedForecast: [daytime?.detailedForecast, nighttime?.detailedForecast]
        .filter(Boolean)
        .join('\n\n'),
      wind: `${primary.windDirection} ${primary.windSpeed}`.trim(),
      periods: dayPeriods
    })
  }

  return days.slice(0, 7)
}

export function parseStationList(payload: unknown): Array<{ id: string; name: string }> {
  const data = payload as {
    features?: Array<{ properties?: { stationIdentifier?: string; name?: string }; id?: string }>
    observationStations?: string[]
  }
  if (data.features?.length) {
    return data.features
      .map((feature) => ({
        id: feature.properties?.stationIdentifier ?? feature.id?.split('/').pop() ?? '',
        name: feature.properties?.name ?? feature.properties?.stationIdentifier ?? ''
      }))
      .filter((station) => station.id)
  }
  if (data.observationStations?.length) {
    return data.observationStations.map((url) => ({
      id: url.split('/').pop() ?? '',
      name: url.split('/').pop() ?? ''
    }))
  }
  return []
}

function feelsLike(tempF: number | null, heatIndexF: number | null, windChillF: number | null): {
  value: number | null
  kind: CurrentConditions['feelsLikeKind']
} {
  if (heatIndexF !== null && tempF !== null && tempF >= 80) {
    return { value: heatIndexF, kind: 'heat-index' }
  }
  if (windChillF !== null && tempF !== null && tempF <= 50) {
    return { value: windChillF, kind: 'wind-chill' }
  }
  if (tempF !== null) return { value: tempF, kind: 'actual' }
  return { value: null, kind: 'unknown' }
}

export function pressureTrendFromHistory(pressuresPa: Array<number | null>): PressureTrend {
  const values = pressuresPa.filter((value): value is number => value !== null)
  if (values.length < 2) return 'unknown'
  const latest = values[0]
  const previous = values[Math.min(values.length - 1, 3)]
  const delta = latest - previous
  if (Math.abs(delta) < 40) return 'steady'
  return delta > 0 ? 'rising' : 'falling'
}

export function skyFromMetar(raw: string | undefined): string {
  if (!raw) return ''
  if (/\bOVC\d{3}\b/.test(raw)) return 'Overcast'
  if (/\bBKN\d{3}\b/.test(raw)) return 'Mostly Cloudy'
  if (/\bSCT\d{3}\b/.test(raw)) return 'Partly Cloudy'
  if (/\bFEW\d{3}\b/.test(raw)) return 'Mostly Clear'
  if (/\b(CLR|SKC|NSC|NCD)\b/.test(raw)) return 'Clear'
  return ''
}

export function parseObservation(
  payload: unknown,
  historyPressuresPa: Array<number | null> = []
): CurrentConditions {
  const data = payload as {
    properties?: {
      stationId?: string
      stationName?: string
      timestamp?: string
      textDescription?: string
      icon?: string
      rawMessage?: string
      temperature?: Quantitative
      dewpoint?: Quantitative
      windDirection?: Quantitative
      windSpeed?: Quantitative
      windGust?: Quantitative
      barometricPressure?: Quantitative
      seaLevelPressure?: Quantitative
      visibility?: Quantitative
      relativeHumidity?: Quantitative
      heatIndex?: Quantitative
      windChill?: Quantitative
    }
  }
  const props = data.properties
  if (!props?.timestamp) {
    throw new Error('NWS observation response is missing a timestamp.')
  }

  const tempF = round(celsiusToFahrenheit(qValue(props.temperature)), 0)
  const heatIndexF = round(celsiusToFahrenheit(qValue(props.heatIndex)), 0)
  const windChillF = round(celsiusToFahrenheit(qValue(props.windChill)), 0)
  const feels = feelsLike(tempF, heatIndexF, windChillF)
  const pressurePa = qValue(props.seaLevelPressure) ?? qValue(props.barometricPressure)
  const windDeg = qValue(props.windDirection)

  return {
    stationId: props.stationId ?? '',
    stationName: props.stationName ?? props.stationId ?? 'Unknown station',
    observedAt: props.timestamp,
    temperatureF: tempF,
    feelsLikeF: feels.value,
    feelsLikeKind: feels.kind,
    windSpeedMph: round(kmhToMph(qValue(props.windSpeed)), 0),
    windGustMph: round(kmhToMph(qValue(props.windGust)), 0),
    windDirectionDeg: windDeg,
    windDirectionCardinal: degreesToCardinal(windDeg),
    humidity: round(qValue(props.relativeHumidity), 0),
    pressureInHg: round(pascalsToInHg(pressurePa), 2),
    pressureHpa: round(pascalsToHpa(pressurePa), 1),
    pressureTrend: pressureTrendFromHistory([pressurePa, ...historyPressuresPa]),
    dewPointF: round(celsiusToFahrenheit(qValue(props.dewpoint)), 0),
    visibilityMiles: round(metersToMiles(qValue(props.visibility)), 1),
    skyCondition: props.textDescription || skyFromMetar(props.rawMessage) || 'Not reported',
    icon: props.icon ?? '',
    rawMessage: props.rawMessage ?? ''
  }
}

export function observationPressurePa(payload: unknown): number | null {
  const data = payload as {
    properties?: { seaLevelPressure?: Quantitative; barometricPressure?: Quantitative }
  }
  return qValue(data.properties?.seaLevelPressure) ?? qValue(data.properties?.barometricPressure)
}

export function parseAlerts(payload: unknown): WeatherAlert[] {
  const data = payload as {
    features?: Array<{
      id?: string
      geometry?: GeoJsonGeometry | null
      properties?: Record<string, unknown>
    }>
  }
  return (data.features ?? []).map((feature) => {
    const props = feature.properties ?? {}
    return {
      id: String(props.id ?? feature.id ?? ''),
      event: String(props.event ?? 'Weather Alert'),
      severity: String(props.severity ?? 'Unknown'),
      urgency: String(props.urgency ?? 'Unknown'),
      certainty: String(props.certainty ?? 'Unknown'),
      headline: String(props.headline ?? props.event ?? 'Weather Alert'),
      description: String(props.description ?? ''),
      instruction: String(props.instruction ?? ''),
      effective: String(props.effective ?? ''),
      onset: String(props.onset ?? ''),
      expires: String(props.expires ?? ''),
      ends: String(props.ends ?? props.expires ?? ''),
      areaDesc: String(props.areaDesc ?? ''),
      senderName: String(props.senderName ?? 'NWS'),
      geometry: feature.geometry ?? null
    }
  })
}

export function twcUrlForLocation(lat: number, lon: number, zip?: string): string {
  if (zip) return `https://weather.com/weather/today/l/${zip}:4:US`
  return `https://weather.com/weather/today/l/${lat.toFixed(2)},${lon.toFixed(2)}`
}
