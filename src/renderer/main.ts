import { formatAlertTime } from '../shared/alerts'
import {
  conditionsEqual,
  diffConditions,
  formatConditionChangeNotice,
  metricConditionChanges
} from '../shared/conditions'
import { formatInZone, formatSunTime } from '../shared/sun'
import {
  preferredRadarMode,
  radarAttribution,
  radarFrameCaption,
  selectRadarFrames,
  type RadarMode,
  type RadarPlaybackSpeed
} from '../shared/radar'
import type { DailyForecast, DashboardSnapshot, RadarFrame, WeatherAlert } from '../shared/types'
import type { UpdateStatus } from '../shared/updates'
import { RadarMap } from './radarMap'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

let lastRadarFrame: RadarFrame | null = null

function renderRadarCaption(): void {
  $('radar-time').textContent = radarFrameCaption(
    lastRadarFrame,
    snapshot?.radarStation,
    snapshot?.point?.timeZone
  )
}

const radar = new RadarMap($('map'), (frame, index, total) => {
  lastRadarFrame = frame
  renderRadarCaption()
  const scrubber = $<HTMLInputElement>('radar-scrubber')
  scrubber.max = String(Math.max(0, total - 1))
  scrubber.value = String(index)
  $('radar-attrib').textContent = radarAttribution(frame?.source)
})

let snapshot: DashboardSnapshot | null = null
let selectedDay = 0
let lastLocationKey = ''
let renderedConditions: DashboardSnapshot['conditions'] = null
let conditionHighlightTimer = 0
let radarMode: RadarMode = 'station'
let radarModeChosen = false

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

function setTextIfChanged(id: string, value: string): boolean {
  const element = $(id)
  if (element.textContent === value) return false
  element.textContent = value
  return true
}

function telemetryRows(next: DashboardSnapshot): Array<[string, string, string]> {
  const c = next.conditions
  return [
    ['wind', 'Wind', c ? `${dash(c.windSpeedMph, ' mph')} ${c.windDirectionCardinal}` : '—'],
    ['windGustMph', 'Gusts', c ? dash(c.windGustMph, ' mph') : '—'],
    ['humidity', 'Humidity', c ? dash(c.humidity, '%') : '—'],
    ['dewPointF', 'Dew point', c ? dash(c.dewPointF, '°F') : '—'],
    ['pressure', 'Pressure', c ? `${dash(c.pressureInHg, ' inHg')} / ${dash(c.pressureHpa, ' hPa')} · ${c.pressureTrend}` : '—'],
    ['visibilityMiles', 'Visibility', c ? dash(c.visibilityMiles, ' mi') : '—'],
    ['skyCondition', 'Sky', c ? c.skyCondition : '—']
  ]
}

function ensureTelemetryShell(next: DashboardSnapshot): void {
  const telemetry = $('telemetry')
  if (telemetry.childElementCount === telemetryRows(next).length) return
  telemetry.innerHTML = telemetryRows(next)
    .map(
      ([field, label]) =>
        `<div class="${label === 'Pressure' ? 'wide' : ''}" data-metric="${field}"><dt>${label}</dt><dd>—</dd></div>`
    )
    .join('')
}

function highlightChangedMetrics(fields: string[]): void {
  document.querySelectorAll('.metric-changed').forEach((element) => element.classList.remove('metric-changed'))
  if (conditionHighlightTimer) window.clearTimeout(conditionHighlightTimer)
  for (const field of fields) {
    if (field === 'temperatureF') $('obs-temp').classList.add('metric-changed')
    else if (field === 'feelsLikeF') $('obs-feels').classList.add('metric-changed')
    else if (field === 'skyCondition') $('obs-sky').classList.add('metric-changed')
    else document.querySelector(`[data-metric="${field}"]`)?.classList.add('metric-changed')
  }
  conditionHighlightTimer = window.setTimeout(() => {
    document.querySelectorAll('.metric-changed').forEach((element) => element.classList.remove('metric-changed'))
    const notice = $('condition-change')
    notice.classList.add('hidden')
    notice.textContent = ''
  }, 2600)
}

function renderConditionNotice(changes: ReturnType<typeof diffConditions>): void {
  const notice = $('condition-change')
  const message = formatConditionChangeNotice(changes)
  if (!message) {
    notice.classList.add('hidden')
    notice.textContent = ''
    return
  }
  notice.textContent = message
  notice.classList.remove('hidden')
  highlightChangedMetrics(metricConditionChanges(changes).map((change) => change.field))
}

function renderTelemetry(next: DashboardSnapshot): void {
  const c = next.conditions
  const firstPaint = renderedConditions === null
  if (!firstPaint && conditionsEqual(renderedConditions, c)) return
  const changes = diffConditions(renderedConditions, c)
  ensureTelemetryShell(next)

  for (const [field, , value] of telemetryRows(next)) {
    const cell = document.querySelector<HTMLElement>(`[data-metric="${field}"] dd`)
    if (cell && cell.textContent !== value) cell.textContent = value
  }

  if (c) {
    setTextIfChanged('obs-temp', c.temperatureF === null ? '—' : `${c.temperatureF}°`)
    setTextIfChanged('obs-sky', c.skyCondition)
    const feelsLabel =
      c.feelsLikeKind === 'heat-index' ? 'Heat index' : c.feelsLikeKind === 'wind-chill' ? 'Wind chill' : 'Feels like'
    setTextIfChanged('obs-feels', `${feelsLabel} ${dash(c.feelsLikeF, '°F')}`)
    setTextIfChanged('obs-time', formatInZone(c.observedAt, next.point?.timeZone))
    setTextIfChanged('station-line', `${c.stationName} (${c.stationId})`)
    const icon = $<HTMLImageElement>('obs-icon')
    if (icon.getAttribute('src') !== (c.icon || '')) icon.src = c.icon || ''
    icon.style.visibility = c.icon ? 'visible' : 'hidden'
    icon.alt = c.skyCondition
  }

  if (!firstPaint) renderConditionNotice(changes)
  renderedConditions = c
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
    renderedConditions = null
    $('condition-change').classList.add('hidden')
    $('condition-change').textContent = ''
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
  applyRadarMode(next)
  radar.setAlerts(next.alerts)
  radar.setOpacity(next.settings.radarOpacity)
  renderRadarCaption()
}

function applyRadarMode(next: DashboardSnapshot): void {
  const stationButton = $<HTMLButtonElement>('radar-mode-station')
  const stationLabel = next.radarStation ? `Nearest Station (${next.radarStation})` : 'Nearest Station'
  stationButton.textContent = stationLabel
  stationButton.disabled = !next.radarStation || next.stationRadarFrames.length === 0
  text('radar-station', next.radarStation ? `Nearest NEXRAD: ${next.radarStation}` : 'Nearest NEXRAD: —')

  if (!radarModeChosen) radarMode = preferredRadarMode(next.stationRadarFrames)
  const selected = selectRadarFrames({
    mode: radarMode,
    mosaicFrames: next.radarFrames,
    stationFrames: next.stationRadarFrames
  })
  $('radar-mode-mosaic').classList.toggle('active', selected.mode === 'mosaic')
  stationButton.classList.toggle('active', selected.mode === 'station')
  radar.setFrames(selected.frames)
}

async function boot(): Promise<void> {
  if (!window.weatherApi) {
    $('error-banner').classList.remove('hidden')
    $('error-banner').textContent = 'Weather desktop bridge is unavailable. Launch the Electron app.'
    return
  }
  window.weatherApi.onSnapshot(render)
  window.weatherApi.onUpdateStatus(renderUpdateStatus)
  renderUpdateStatus(await window.weatherApi.getUpdateStatus())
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
  if (radar.isPlaying()) {
    radar.setPlaying(false)
    radar.showLatest()
    radar.setPlaying(false)
    $('radar-play').textContent = 'Play'
    return
  }
  radar.setPlaying(true)
  $('radar-play').textContent = 'Pause'
})

$('radar-scrubber').addEventListener('input', (event) => {
  radar.setPlaying(false)
  $('radar-play').textContent = 'Play'
  radar.showFrame(Number((event.target as HTMLInputElement).value))
})

document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((button) => {
  button.addEventListener('click', () => {
    const speed = button.dataset.speed as RadarPlaybackSpeed
    radar.setSpeed(speed)
    document.querySelectorAll('[data-speed]').forEach((item) => item.classList.remove('active'))
    button.classList.add('active')
  })
})

document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((button) => {
  button.addEventListener('click', () => {
    if (button.disabled || !snapshot) return
    radarMode = button.dataset.mode as RadarMode
    radarModeChosen = true
    applyRadarMode(snapshot)
  })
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
