import { Notification } from 'electron'
import type { WeatherAlert } from '../shared/types'
import { classifyAlertLevel } from '../shared/theme'

export function showAlertToast(alert: WeatherAlert, silent: boolean): void {
  if (!Notification.isSupported()) return
  const level = classifyAlertLevel(alert)
  const toast = new Notification({
    title: `${alert.event}${level === 'emergency' ? ' — EMERGENCY' : ''}`,
    body: alert.headline || alert.areaDesc,
    silent,
    urgency: level === 'emergency' || level === 'warning' ? 'critical' : 'normal',
    timeoutType: level === 'emergency' ? 'never' : 'default'
  })
  toast.show()
}
