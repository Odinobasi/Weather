import { NWS_BASE, RAINVIEWER_INDEX, REFRESH_MS, USER_AGENT, YOUTUBE_CHANNELS } from '../shared/constants'
import { newAlertIds, sortAlerts } from '../shared/alerts'
import {
  groupSevenDayForecast,
  observationPressurePa,
  parseAlerts,
  parseForecastPeriods,
  parseNwsPoint,
  parseObservation,
  parseStationList,
  twcUrlForLocation
} from '../shared/nws'
import {
  buildMosaicFrames,
  buildStationFrames,
  iemRadarSiteId,
  normalizeRadarStation,
  parseRadarScans,
  parseRainViewerFrames,
  stationTileUrl
} from '../shared/radar'
import { sunTimes } from '../shared/sun'
import { themeFromAlerts } from '../shared/theme'
import type {
  AppSettings,
  CurrentConditions,
  DailyForecast,
  DashboardSnapshot,
  NwsPointInfo,
  RadarFrame,
  RefreshTimes,
  ResolvedLocation,
  WeatherAlert,
  YouTubeChannelStatus
} from '../shared/types'
import { nwsPoint } from '../shared/units'
import { mergeChannelStatus, parseYouTubeLivePage, parseYouTubeRss } from '../shared/youtube'
import { fetchJson, fetchNws, fetchText } from './http'
import { resolveCurrentLocation, reverseLabel, searchLocation } from './location'
import { showAlertToast } from './notifications'
import { AppStore } from './store'

type RefreshScope = 'all' | 'alerts' | 'radar' | 'conditions' | 'forecast' | 'coverage'

export class WeatherService {
  private location: ResolvedLocation
  private currentLocation: ResolvedLocation | null = null
  private point: NwsPointInfo | null = null
  private conditions: CurrentConditions | null = null
  private forecast: DailyForecast[] = []
  private alerts: WeatherAlert[] = []
  private coverage: YouTubeChannelStatus[] = []
  private radarFrames: RadarFrame[] = buildMosaicFrames()
  private stationRadarFrames: RadarFrame[] = []
  private rainviewerFrames: RadarFrame[] = []
  private updated: RefreshTimes = {}
  private statusMessage = 'Starting Weather…'
  private error: string | null = null
  private timers: NodeJS.Timeout[] = []
  private listeners = new Set<(snapshot: DashboardSnapshot) => void>()
  private bootstrapped = false

  constructor(private readonly store: AppStore) {
    const saved = store.read()
    this.location = saved.lastLocation ?? saved.currentLocation ?? {
      latitude: 39.8283,
      longitude: -98.5795,
      label: 'Resolving location…',
      source: 'default',
      mode: 'current'
    }
  }

  onSnapshot(listener: (snapshot: DashboardSnapshot) => void): void {
    this.listeners.add(listener)
  }

  snapshot(): DashboardSnapshot {
    const settings = this.store.read().settings
    return {
      location: this.location,
      currentLocation: this.currentLocation,
      point: this.point,
      conditions: this.conditions,
      forecast: this.forecast,
      alerts: this.alerts,
      theme: themeFromAlerts(this.alerts),
      coverage: this.coverage,
      radarFrames: this.radarFrames.length ? this.radarFrames : this.rainviewerFrames,
      stationRadarFrames: this.stationRadarFrames,
      radarStation: normalizeRadarStation(this.point?.radarStation),
      sun: sunTimes(this.location.latitude, this.location.longitude),
      twcUrl: twcUrlForLocation(this.location.latitude, this.location.longitude, this.location.zip),
      settings,
      updated: this.updated,
      statusMessage: this.statusMessage,
      error: this.error
    }
  }

  private emit(): void {
    const snap = this.snapshot()
    for (const listener of this.listeners) listener(snap)
  }

  async bootstrap(): Promise<DashboardSnapshot> {
    this.statusMessage = 'Resolving your location…'
    this.emit()
    const saved = this.store.read()
    const current = await reverseLabel(await resolveCurrentLocation(saved.currentLocation ?? saved.lastLocation))
    this.currentLocation = current
    if (!saved.lastLocation || saved.lastLocation.mode === 'current') {
      this.location = { ...current, mode: 'current' }
    } else {
      this.location = saved.lastLocation
    }
    this.persistLocation()
    await this.refresh('all')
    this.startLoops()
    this.bootstrapped = true
    return this.snapshot()
  }

  async useCurrentLocation(): Promise<DashboardSnapshot> {
    this.statusMessage = 'Updating current location…'
    this.emit()
    const saved = this.store.read()
    const current = await reverseLabel(await resolveCurrentLocation(saved.currentLocation))
    this.currentLocation = current
    this.location = { ...current, mode: 'current' }
    this.persistLocation()
    await this.refresh('all')
    return this.snapshot()
  }

  async search(query: string): Promise<DashboardSnapshot> {
    const found = await reverseLabel(await searchLocation(query))
    this.location = { ...found, mode: 'manual' }
    this.persistLocation()
    await this.refresh('all')
    return this.snapshot()
  }

  async updateSettings(partial: Partial<AppSettings>): Promise<DashboardSnapshot> {
    this.store.update((state) => ({
      ...state,
      settings: { ...state.settings, ...partial }
    }))
    this.emit()
    return this.snapshot()
  }

  async refresh(scope: RefreshScope = 'all'): Promise<DashboardSnapshot> {
    this.error = null
    try {
      if (scope === 'all' || scope === 'forecast' || !this.point) {
        await this.loadPointAndForecast()
      }
      const tasks: Array<Promise<void>> = []
      if (scope === 'all' || scope === 'conditions') tasks.push(this.loadConditions())
      if (scope === 'all' || scope === 'alerts') tasks.push(this.loadAlerts())
      if (scope === 'all' || scope === 'radar') tasks.push(this.loadRadar())
      if (scope === 'all' || scope === 'coverage') tasks.push(this.loadCoverage())
      await Promise.all(tasks)
      this.updated.all = new Date().toISOString()
      this.statusMessage = this.location.mode === 'current'
        ? 'Tracking current location'
        : `Showing ${this.location.label}`
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Weather refresh failed.'
      this.statusMessage = this.error
    }
    this.emit()
    return this.snapshot()
  }

  startLoops(): void {
    this.stopLoops()
    this.timers.push(setInterval(() => void this.refresh('alerts'), REFRESH_MS.alerts))
    this.timers.push(setInterval(() => void this.refresh('radar'), REFRESH_MS.radar))
    this.timers.push(setInterval(() => void this.refresh('conditions'), REFRESH_MS.conditions))
    this.timers.push(setInterval(() => void this.refresh('forecast'), REFRESH_MS.forecast))
    this.timers.push(setInterval(() => void this.refresh('coverage'), REFRESH_MS.coverage))
  }

  stopLoops(): void {
    for (const timer of this.timers) clearInterval(timer)
    this.timers = []
  }

  private persistLocation(): void {
    this.store.update((state) => ({
      ...state,
      lastLocation: this.location,
      currentLocation: this.currentLocation
    }))
  }

  private async loadPointAndForecast(): Promise<void> {
    const pointPayload = await fetchNws(`${NWS_BASE}/points/${nwsPoint(this.location.latitude, this.location.longitude)}`)
    this.point = parseNwsPoint(pointPayload)
    if (this.point.city && this.point.state && this.location.mode === 'current') {
      this.location = {
        ...this.location,
        city: this.point.city,
        state: this.point.state,
        label: `${this.point.city}, ${this.point.state}`
      }
    } else if (this.point.city && this.point.state && !this.location.city) {
      this.location = {
        ...this.location,
        city: this.point.city,
        state: this.point.state
      }
    }
    const forecastPayload = await fetchNws(this.point.forecastUrl)
    this.forecast = groupSevenDayForecast(parseForecastPeriods(forecastPayload))
    this.updated.forecast = new Date().toISOString()
  }

  private async loadConditions(): Promise<void> {
    if (!this.point) await this.loadPointAndForecast()
    if (!this.point) return
    const stationsPayload = await fetchNws(this.point.observationStationsUrl)
    const stations = parseStationList(stationsPayload)
    let lastError: unknown
    for (const station of stations.slice(0, 5)) {
      try {
        const latest = await fetchNws(`${NWS_BASE}/stations/${station.id}/observations/latest`)
        let history: Array<number | null> = []
        try {
          const recent = await fetchNws<{ features?: unknown[] }>(
            `${NWS_BASE}/stations/${station.id}/observations?limit=4`
          )
          history = (recent.features ?? []).slice(1).map((feature) => observationPressurePa(feature))
        } catch {
          history = []
        }
        const parsed = parseObservation(latest, history)
        if (!parsed.stationName && station.name) parsed.stationName = station.name
        if (parsed.temperatureF === null && station !== stations[Math.min(stations.length, 5) - 1]) {
          continue
        }
        this.conditions = parsed
        this.updated.conditions = new Date().toISOString()
        return
      } catch (error) {
        lastError = error
      }
    }
    if (lastError) throw lastError
  }

  private alertMonitorLocation(): ResolvedLocation {
    if (this.location.mode === 'manual') return this.location
    return this.currentLocation ?? this.location
  }

  private async loadAlerts(): Promise<void> {
    const target = this.alertMonitorLocation()
    const payload = await fetchNws(
      `${NWS_BASE}/alerts/active?point=${nwsPoint(target.latitude, target.longitude)}`
    )
    const alerts = sortAlerts(parseAlerts(payload))
    const settings = this.store.read()
    const fresh = newAlertIds(settings.notifiedAlertIds, alerts)
    if (this.bootstrapped && settings.settings.notificationsEnabled) {
      for (const alert of alerts.filter((item) => fresh.includes(item.id))) {
        showAlertToast(alert, !settings.settings.alertSound)
      }
    }
    const keep = new Set([...settings.notifiedAlertIds, ...alerts.map((alert) => alert.id)])
    this.store.update((state) => ({
      ...state,
      notifiedAlertIds: [...keep].slice(-200)
    }))
    this.alerts = alerts
    this.updated.alerts = new Date().toISOString()
  }

  private radarListUrl(site: string, product: string): string {
    const end = new Date()
    const start = new Date(end.getTime() - 90 * 60_000)
    return (
      `https://mesonet.agron.iastate.edu/json/radar.py?operation=list&radar=${site}&product=${product}` +
      `&start=${start.toISOString().slice(0, 16)}Z&end=${end.toISOString().slice(0, 16)}Z`
    )
  }

  private async loadRadar(): Promise<void> {
    this.stationRadarFrames = []
    try {
      const payload = await fetchJson<{ scans?: Array<{ ts?: string }> }>(this.radarListUrl('USCOMP', 'N0Q'), {
        timeoutMs: 8000
      })
      this.radarFrames = buildMosaicFrames(parseRadarScans(payload))
    } catch {
      this.radarFrames = buildMosaicFrames()
    }

    try {
      const index = await fetchJson<{ host: string; radar?: { past?: Array<{ time: number; path: string }> } }>(
        RAINVIEWER_INDEX,
        { timeoutMs: 8000 }
      )
      this.rainviewerFrames = parseRainViewerFrames(index)
    } catch {
      this.rainviewerFrames = []
    }

    const station = normalizeRadarStation(this.point?.radarStation)
    const site = iemRadarSiteId(station)
    if (station && site) {
      try {
        const payload = await fetchJson<{ scans?: Array<{ ts?: string }> }>(this.radarListUrl(site, 'N0B'), {
          timeoutMs: 8000
        })
        const frames = buildStationFrames(station, parseRadarScans(payload))
        if (frames.length && (await this.stationFeedAvailable(station))) {
          this.stationRadarFrames = frames
        }
      } catch {
        this.stationRadarFrames = []
      }
    }
    this.updated.radar = new Date().toISOString()
  }

  private async stationFeedAvailable(station: string): Promise<boolean> {
    const probeUrl = stationTileUrl(station, 0).replace('{z}/{x}/{y}', '4/4/6')
    try {
      const response = await fetch(probeUrl, {
        method: 'GET',
        headers: { 'User-Agent': USER_AGENT }
      })
      return response.ok
    } catch {
      return false
    }
  }

  private async loadCoverage(): Promise<void> {
    const channels = await Promise.all(
      YOUTUBE_CHANNELS.map(async (channel) => {
        let videos = [] as ReturnType<typeof parseYouTubeRss>
        try {
          videos = parseYouTubeRss(await fetchText(channel.rssUrl, { timeoutMs: 10000 }))
        } catch {
          videos = []
        }
        let live = { live: false, videoId: null as string | null, title: null as string | null }
        try {
          live = parseYouTubeLivePage(
            await fetchText(channel.liveUrl, {
              timeoutMs: 12000,
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
                'Accept-Language': 'en-US,en;q=0.9'
              }
            })
          )
        } catch {
          live = { live: false, videoId: null, title: null }
        }
        return mergeChannelStatus(
          {
            key: channel.key,
            name: channel.name,
            channelId: channel.channelId,
            channelUrl: channel.channelUrl
          },
          videos,
          live
        )
      })
    )
    this.coverage = channels
    this.updated.coverage = new Date().toISOString()
  }
}
