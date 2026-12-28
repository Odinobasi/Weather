import type { WeatherAlert } from './types'
import { classifyAlertLevel, themeRank } from './theme'

export function sortAlerts(alerts: WeatherAlert[]): WeatherAlert[] {
  return [...alerts].sort((a, b) => {
    const rank = themeRank(classifyAlertLevel(b)) - themeRank(classifyAlertLevel(a))
    if (rank !== 0) return rank
    return (b.effective || '').localeCompare(a.effective || '')
  })
}

export function newAlertIds(previousIds: Iterable<string>, alerts: WeatherAlert[]): string[] {
  const seen = new Set(previousIds)
  return alerts.map((alert) => alert.id).filter((id) => id && !seen.has(id))
}

export function formatAlertTime(iso: string): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })
}
