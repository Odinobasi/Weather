import type { AlertThemeLevel, ThemeState, WeatherAlert } from './types'

const LEVEL_RANK: Record<AlertThemeLevel, number> = {
  normal: 0,
  advisory: 1,
  watch: 2,
  warning: 3,
  emergency: 4
}

const LEVEL_LABEL: Record<AlertThemeLevel, string> = {
  normal: 'Normal conditions',
  advisory: 'Advisory / Statement',
  watch: 'Weather Watch',
  warning: 'Weather Warning',
  emergency: 'Weather Emergency'
}

function haystack(alert: Pick<WeatherAlert, 'event' | 'headline' | 'description' | 'severity'>): string {
  return `${alert.event} ${alert.headline} ${alert.description} ${alert.severity}`.toLowerCase()
}

export function classifyAlertLevel(
  alert: Pick<WeatherAlert, 'event' | 'headline' | 'description' | 'severity'>
): AlertThemeLevel {
  const text = haystack(alert)
  const event = alert.event.toLowerCase()

  const tornadoEmergency =
    text.includes('tornado emergency') ||
    (text.includes('particularly dangerous situation') && text.includes('tornado')) ||
    (/\bpds\b/.test(text) && text.includes('tornado'))

  if (tornadoEmergency || event.includes('tornado warning')) {
    return 'emergency'
  }

  if (event.includes('warning') || alert.severity.toLowerCase() === 'extreme') {
    return 'warning'
  }

  if (event.includes('watch') || alert.severity.toLowerCase() === 'severe') {
    return 'watch'
  }

  if (
    event.includes('advisory') ||
    event.includes('statement') ||
    event.includes('outlook') ||
    alert.severity.toLowerCase() === 'moderate' ||
    alert.severity.toLowerCase() === 'minor'
  ) {
    return 'advisory'
  }

  return 'advisory'
}

export function highestAlertLevel(alerts: Array<Pick<WeatherAlert, 'event' | 'headline' | 'description' | 'severity'>>): AlertThemeLevel {
  return alerts.reduce<AlertThemeLevel>((highest, alert) => {
    const level = classifyAlertLevel(alert)
    return LEVEL_RANK[level] > LEVEL_RANK[highest] ? level : highest
  }, 'normal')
}

export function themeFromAlerts(alerts: WeatherAlert[]): ThemeState {
  const level = highestAlertLevel(alerts)
  const top = [...alerts].sort(
    (a, b) => LEVEL_RANK[classifyAlertLevel(b)] - LEVEL_RANK[classifyAlertLevel(a)]
  )[0]

  return {
    level,
    label: LEVEL_LABEL[level],
    headline: top?.headline || top?.event || LEVEL_LABEL[level]
  }
}

export function themeRank(level: AlertThemeLevel): number {
  return LEVEL_RANK[level]
}
