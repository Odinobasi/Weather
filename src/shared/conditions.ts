import type { CurrentConditions } from './types'

export interface ConditionChange {
  field: string
  label: string
  previous: string
  next: string
  metric: boolean
}

interface ConditionField {
  field: string
  label: string
  metric: boolean
  read: (conditions: CurrentConditions) => string
}

function dash(value: string | number | null | undefined, suffix = ''): string {
  if (value === null || value === undefined || value === '') return '—'
  return `${value}${suffix}`
}

const CONDITION_FIELDS: ConditionField[] = [
  {
    field: 'temperatureF',
    label: 'Temp',
    metric: true,
    read: (conditions) => (conditions.temperatureF === null ? '—' : `${conditions.temperatureF}°F`)
  },
  {
    field: 'feelsLikeF',
    label: 'Feels like',
    metric: true,
    read: (conditions) => dash(conditions.feelsLikeF, '°F')
  },
  {
    field: 'skyCondition',
    label: 'Sky',
    metric: true,
    read: (conditions) => conditions.skyCondition || '—'
  },
  {
    field: 'wind',
    label: 'Wind',
    metric: true,
    read: (conditions) => `${dash(conditions.windSpeedMph, ' mph')} ${conditions.windDirectionCardinal}`.trim()
  },
  {
    field: 'windGustMph',
    label: 'Gusts',
    metric: true,
    read: (conditions) => dash(conditions.windGustMph, ' mph')
  },
  {
    field: 'humidity',
    label: 'Humidity',
    metric: true,
    read: (conditions) => dash(conditions.humidity, '%')
  },
  {
    field: 'dewPointF',
    label: 'Dew point',
    metric: true,
    read: (conditions) => dash(conditions.dewPointF, '°F')
  },
  {
    field: 'pressure',
    label: 'Pressure',
    metric: true,
    read: (conditions) =>
      `${dash(conditions.pressureInHg, ' inHg')} / ${dash(conditions.pressureHpa, ' hPa')} · ${conditions.pressureTrend}`
  },
  {
    field: 'visibilityMiles',
    label: 'Visibility',
    metric: true,
    read: (conditions) => dash(conditions.visibilityMiles, ' mi')
  },
  {
    field: 'observedAt',
    label: 'Observed',
    metric: false,
    read: (conditions) => conditions.observedAt || '—'
  },
  {
    field: 'station',
    label: 'Station',
    metric: false,
    read: (conditions) => `${conditions.stationName} (${conditions.stationId})`
  },
  {
    field: 'icon',
    label: 'Icon',
    metric: false,
    read: (conditions) => conditions.icon || ''
  }
]

export function diffConditions(
  previous: CurrentConditions | null,
  next: CurrentConditions | null
): ConditionChange[] {
  if (!previous || !next) return []
  const changes: ConditionChange[] = []
  for (const field of CONDITION_FIELDS) {
    const before = field.read(previous)
    const after = field.read(next)
    if (before !== after) {
      changes.push({
        field: field.field,
        label: field.label,
        previous: before,
        next: after,
        metric: field.metric
      })
    }
  }
  return changes
}

export function metricConditionChanges(changes: ConditionChange[]): ConditionChange[] {
  return changes.filter((change) => change.metric)
}

export function formatConditionChangeNotice(changes: ConditionChange[]): string {
  const metrics = metricConditionChanges(changes)
  if (!metrics.length) return ''
  return `Changed: ${metrics.map((change) => `${change.label} ${change.previous} → ${change.next}`).join(', ')}`
}

export function conditionsEqual(previous: CurrentConditions | null, next: CurrentConditions | null): boolean {
  if (previous === next) return true
  if (!previous || !next) return false
  return diffConditions(previous, next).length === 0
}
