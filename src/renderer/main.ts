import { formatAlertTime } from '../shared/alerts'
import { formatInZone, formatSunTime } from '../shared/sun'
import type { DailyForecast, DashboardSnapshot, WeatherAlert } from '../shared/types'
import type { UpdateStatus } from '../shared/updates'
import { RadarMap } from './radarMap'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const radar = new RadarMap($('map'), (frame, index, total) => {
  $('radar-time').textContent = frame ? frame.label : '—'
  const scrubber = $<HTMLInputElement>('radar-scrubber')
  scrubber.max = String(Math.max(0, total - 1))
  scrubber.value = String(index)
})

let snapshot: DashboardSnapshot | null = null
let selectedDay = 0
let lastLocationKey = ''

function text(id: string, value: string): void {
  $(id).textContent = value
}

function dash(value: string | number | null | undefined, suffix = ''): string {
  if (value === null || value === undefined || value === '') return '—'
  return `${value}${suffix}`
}

function renderUpdateStatus(status: UpdateStatus): void {
  const chip = $('update-chip')
  if (!status.message) {
    chip.classList.add('hidden')
    chip.textContent = ''
    return
  }
  chip.classList.remove('hidden')
  chip.textContent = status.message
  const busy = status.state === 'checking' || status.state === 'downloading' || status.state === 'installing'
  chip.classList.toggle('muted', !busy)
  chip.classList.toggle('update-busy', busy)
}

async function refreshDashboard(): Promise<void> {
  void window.weatherApi.checkForUpdates().catch(() => {
    renderUpdateStatus({ state: 'skipped', message: 'Update check skipped' })
  })
  render(await window.weatherApi.refresh('all'))
}

function applyTheme(next: DashboardSnapshot): void {
  const app = $('app')
  app.className = `app theme-${next.theme.level}`
  text('theme-chip', next.theme.label)
  const banner = $('emergency-banner')
  if (next.theme.level === 'emergency') {
    banner.classList.remove('hidden')
    banner.textContent = `EMERGENCY: ${next.theme.headline}`
  } else {
    banner.classList.add('hidden')
  }
}

function renderTelemetry(next: DashboardSnapshot): void {
  const c = next.conditions
  const rows: Array<[string, string]> = [
    ['Wind', c ? `${dash(c.windSpeedMph, ' mph')} ${c.windDirectionCardinal}` : '—'],
    ['Gusts', c ? dash(c.windGustMph, ' mph') : '—'],
    ['Humidity', c ? dash(c.humidity, '%') : '—'],
    ['Dew point', c ? dash(c.dewPointF, '°F') : '—'],
    ['Pressure', c ? `${dash(c.pressureInHg, ' inHg')} / ${dash(c.pressureHpa, ' hPa')} · ${c.pressureTrend}` : '—'],
    ['Visibility', c ? dash(c.visibilityMiles, ' mi') : '—'],
    ['Sky', c ? c.skyCondition : '—']
  ]
  $('telemetry').innerHTML = rows
    .map(([label, value]) => `<div class="${label === 'Pressure' ? 'wide' : ''}"><dt>${label}</dt><dd>${value}</dd></div>`)
    .join('')

  if (c) {
    text('obs-temp', c.temperatureF === null ? '—' : `${c.temperatureF}°`)
    text('obs-sky', c.skyCondition)
    const feelsLabel =
      c.feelsLikeKind === 'heat-index' ? 'Heat index' : c.feelsLikeKind === 'wind-chill' ? 'Wind chill' : 'Feels like'
    text('obs-feels', `${feelsLabel} ${dash(c.feelsLikeF, '°F')}`)
    text('obs-time', formatInZone(c.observedAt, next.point?.timeZone))
    text('station-line', `${c.stationName} (${c.stationId})`)
    const icon = $<HTMLImageElement>('obs-icon')
    icon.src = c.icon || ''
    icon.style.visibility = c.icon ? 'visible' : 'hidden'
    icon.alt = c.skyCondition
  }
}

function renderForecast(days: DailyForecast[]): void {
  const grid = $('forecast-grid')
  grid.innerHTML = days
    .map(
      (day, index) => `
      <button class="day-card ${index === selectedDay ? 'active' : ''}" data-day="${index}" type="button">
        <div class="day-name">${day.name}</div>
        <img src="${day.icon}" alt="" />
        <div class="temps">${day.high ?? '—'}° <span>/ ${day.low ?? '—'}°</span></div>
        <div class="meta">${day.precipitationProbability ?? 0}% precip</div>
        <div class="meta">${day.shortForecast}</div>
      </button>`
    )
    .join('')

  const detail = $('forecast-detail')
  const day = days[selectedDay]
  if (day) {
    detail.classList.remove('hidden')
    detail.innerHTML = `<strong>${day.name}</strong><br>${day.detailedForecast || day.shortForecast}`
  } else {
    detail.classList.add('hidden')
  }
}

function renderAlerts(alerts: WeatherAlert[]): void {
  text('alert-count', `${alerts.length} active`)
  const list = $('alert-list')
  if (!alerts.length) {
    list.innerHTML = '<div class="alert-card"><h3>No active NWS alerts</h3><p>This location currently has no watches, warnings, or advisories.</p></div>'
    return
  }
  list.innerHTML = alerts
    .map(
      (alert) => `
      <article class="alert-card">
        <h3>${alert.event}</h3>
        <p>${alert.headline}</p>
        <p>${alert.areaDesc}</p>
        <p>Expires ${formatAlertTime(alert.ends || alert.expires)} · ${alert.senderName}</p>
        <p>${alert.instruction || alert.description.slice(0, 280)}</p>
      </article>`
    )
    .join('')
}

function renderCoverage(next: DashboardSnapshot): void {
  $('coverage-list').innerHTML = next.coverage
    .map((channel) => {
      const live = channel.live
        ? `<span class="live-badge">LIVE</span> <a class="video-link" href="#" data-url="${channel.liveUrl}">${channel.liveTitle ?? 'Watch live coverage'}</a>`
        : '<span class="meta">Not live right now</span>'
      const videos = channel.videos
        .slice(0, 3)
        .map((video) => `<a class="video-link" href="#" data-url="${video.url}">${video.title}</a>`)
        .join('')
      return `<article class="channel-card"><h3>${channel.name}</h3>${live}${videos}</article>`
    })
    .join('')
}

function render(next: DashboardSnapshot): void {
  const locationKey = `${next.location.latitude.toFixed(4)},${next.location.longitude.toFixed(4)}`
  if (locationKey !== lastLocationKey) {
    selectedDay = 0
    lastLocationKey = locationKey
  }
  snapshot = next
  applyTheme(next)
  text('location-chip', next.location.label)
  text('mode-chip', next.location.mode === 'current' ? 'Tracking Current Location' : 'Manual location')
  text(
    'updated-chip',
    next.updated.all ? `Last updated ${new Date(next.updated.all).toLocaleTimeString()}` : 'Last updated —'
  )
  const error = $('error-banner')
  if (next.error) {
    error.classList.remove('hidden')
    error.textContent = next.error
  } else {
    error.classList.add('hidden')
  }

  $<HTMLInputElement>('sound-toggle').checked = next.settings.alertSound
  $<HTMLInputElement>('notify-toggle').checked = next.settings.notificationsEnabled
  $<HTMLInputElement>('radar-opacity').value = String(next.settings.radarOpacity)

  renderTelemetry(next)
  renderForecast(next.forecast)
  renderAlerts(next.alerts)
  renderCoverage(next)
  if (next.sun) {
    text('sunrise', formatSunTime(next.sun.sunrise, next.point?.timeZone))
    text('sunset', formatSunTime(next.sun.sunset, next.point?.timeZone))
  }

  radar.setLocation(next.location)
  radar.setFrames(next.radarFrames)
  radar.setAlerts(next.alerts)
  radar.setOpacity(next.settings.radarOpacity)
}

async function boot(): Promise<void> {
  if (!window.weatherApi) {
    $('error-banner').classList.remove('hidden')
    $('error-banner').textContent = 'Weather desktop bridge is unavailable. Launch the Electron app.'
    return
  }
  window.weatherApi.onSnapshot(render)
  window.weatherApi.onUpdateStatus(renderUpdateStatus)
  render(await window.weatherApi.bootstrap())
  radar.invalidate()
}

$('search-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const query = $<HTMLInputElement>('search-input').value
  const result = await window.weatherApi.search(query)
  if (!result.ok) {
    $('error-banner').classList.remove('hidden')
    $('error-banner').textContent = result.error ?? 'Search failed.'
    return
  }
  if (result.snapshot) render(result.snapshot)
})

$('current-location-btn').addEventListener('click', async () => {
  $<HTMLInputElement>('search-input').value = ''
  selectedDay = 0
  render(await window.weatherApi.useCurrentLocation())
})

$('refresh-btn').addEventListener('click', () => {
  void refreshDashboard()
})

$('radar-play').addEventListener('click', () => {
  radar.setPlaying(!radar.isPlaying())
  $('radar-play').textContent = radar.isPlaying() ? 'Pause' : 'Play'
})

$('radar-scrubber').addEventListener('input', (event) => {
  radar.setPlaying(false)
  $('radar-play').textContent = 'Play'
  radar.showFrame(Number((event.target as HTMLInputElement).value))
})

$('radar-opacity').addEventListener('input', async (event) => {
  const radarOpacity = Number((event.target as HTMLInputElement).value)
  radar.setOpacity(radarOpacity)
  await window.weatherApi.updateSettings({ radarOpacity })
})

$('sound-toggle').addEventListener('change', async (event) => {
  await window.weatherApi.updateSettings({ alertSound: (event.target as HTMLInputElement).checked })
})

$('notify-toggle').addEventListener('change', async (event) => {
  await window.weatherApi.updateSettings({
    notificationsEnabled: (event.target as HTMLInputElement).checked
  })
})

$('forecast-grid').addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-day]')
  if (!button || !snapshot) return
  selectedDay = Number(button.dataset.day)
  renderForecast(snapshot.forecast)
})

document.body.addEventListener('click', (event) => {
  const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('[data-url]')
  if (!link?.dataset.url) return
  event.preventDefault()
  void window.weatherApi.openExternal(link.dataset.url)
})

$('twc-btn').addEventListener('click', () => {
  if (snapshot?.twcUrl) void window.weatherApi.openExternal(snapshot.twcUrl)
})

window.addEventListener('keydown', (event) => {
  if (event.key === 'F5') {
    event.preventDefault()
    void refreshDashboard()
  }
})

void boot()
