import L from 'leaflet'
import {
  RADAR_PLAYBACK,
  crossfadeOpacities,
  holdMsForFrame,
  radarNativeZoom,
  shouldRemapRadarColors,
  type RadarPlaybackSpeed
} from '../shared/radar'
import { remapIemRadarImageData } from '../shared/radarColors'
import type { RadarFrame, ResolvedLocation, WeatherAlert } from '../shared/types'

interface MountedFrames {
  frames: RadarFrame[]
  layers: L.TileLayer[]
  loaded: Set<number>
}

function createRadarTileLayer(frame: RadarFrame): L.TileLayer {
  const options: L.TileLayerOptions = {
    opacity: 0,
    pane: 'radar',
    tileSize: 256,
    maxNativeZoom: radarNativeZoom(frame.source),
    maxZoom: 12,
    keepBuffer: 2,
    updateWhenIdle: false,
    updateWhenZooming: false,
    className: 'radar-tile',
    attribution: frame.source === 'rainviewer' ? 'RainViewer' : 'NEXRAD © IEM',
    crossOrigin: 'anonymous'
  }

  if (!shouldRemapRadarColors(frame.source)) {
    return L.tileLayer(frame.tileUrl, options)
  }
  return new NwsRadarTileLayer(frame.tileUrl, options)
}

class NwsRadarTileLayer extends L.TileLayer {
  protected createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const tile = document.createElement('canvas')
    const size = this.getTileSize()
    tile.width = size.x
    tile.height = size.y
    tile.className = 'radar-tile'
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      const context = tile.getContext('2d', { willReadFrequently: true })
      if (!context) {
        done(undefined, tile)
        return
      }
      context.drawImage(image, 0, 0, size.x, size.y)
      const pixels = context.getImageData(0, 0, size.x, size.y)
      remapIemRadarImageData(pixels.data)
      context.putImageData(pixels, 0, 0)
      done(undefined, tile)
    }
    image.onerror = () => {
      done(new Error('Radar tile failed to load.'), tile)
    }
    image.src = this.getTileUrl(coords)
    return tile
  }
}

export class RadarMap {
  private map: L.Map
  private mounted: MountedFrames | null = null
  private alertLayer: L.GeoJSON | null = null
  private marker: L.CircleMarker | null = null
  private index = 0
  private playing = true
  private opacity = 0.88
  private speed: RadarPlaybackSpeed = 'smooth'
  private lastLocationKey = ''
  private fadeHandle = 0
  private holdTimer = 0
  private fading = false
  private generation = 0

  constructor(
    element: HTMLElement,
    private readonly onFrame: (frame: RadarFrame | null, index: number, total: number) => void
  ) {
    this.map = L.map(element, {
      zoomControl: true,
      attributionControl: true,
      fadeAnimation: false,
      zoomAnimation: true,
      markerZoomAnimation: true
    }).setView([39.8283, -98.5795], 6)

    this.map.createPane('basemap')
    this.map.createPane('radar')
    const basemapPane = this.map.getPane('basemap')
    const radarPane = this.map.getPane('radar')
    if (basemapPane) {
      basemapPane.style.zIndex = '200'
      basemapPane.style.filter = 'brightness(0.62) saturate(0.72) contrast(1.08)'
    }
    if (radarPane) {
      radarPane.style.zIndex = '350'
      radarPane.classList.add('radar-overlay-pane')
    }

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 12,
      pane: 'basemap'
    }).addTo(this.map)

    this.map.on('zoomend moveend', () => this.syncVisibleOpacity())
    window.addEventListener('resize', () => this.map.invalidateSize())
  }

  setLocation(location: ResolvedLocation): void {
    const key = `${location.latitude.toFixed(4)},${location.longitude.toFixed(4)}`
    this.map.invalidateSize()
    if (key !== this.lastLocationKey) {
      this.map.setView([location.latitude, location.longitude], 8)
      this.lastLocationKey = key
    }
    if (this.marker) this.marker.remove()
    this.marker = L.circleMarker([location.latitude, location.longitude], {
      radius: 7,
      color: '#ffffff',
      weight: 2,
      fillColor: '#7eb6ff',
      fillOpacity: 0.95
    }).addTo(this.map)
  }

  setFrames(frames: RadarFrame[]): void {
    const current = this.mounted?.frames ?? []
    const same =
      frames.length === current.length &&
      frames.every((frame, index) => frame.tileUrl === current[index]?.tileUrl)
    if (same) return
    if (!frames.length) {
      this.clearFrames()
      this.onFrame(null, 0, 0)
      return
    }

    const wasLatest = current.length === 0 || this.index >= current.length - 1
    const nextIndex = wasLatest || this.playing ? frames.length - 1 : Math.min(this.index, frames.length - 1)
    const generation = ++this.generation
    const mounted = this.mountFrames(frames)
    void this.waitForFrame(mounted, nextIndex, 20000).then(() => {
      if (generation !== this.generation) {
        this.unmount(mounted)
        return
      }
      const previous = this.mounted
      this.mounted = mounted
      this.index = nextIndex
      this.stopMotion()
      this.showFrame(this.index)
      if (previous) this.unmount(previous)
      this.scheduleAdvance()
    })
  }

  setAlerts(alerts: WeatherAlert[]): void {
    if (this.alertLayer) {
      this.alertLayer.remove()
      this.alertLayer = null
    }
    const features = alerts
      .filter((alert) => alert.geometry)
      .map((alert) => ({
        type: 'Feature' as const,
        properties: { event: alert.event, headline: alert.headline },
        geometry: alert.geometry
      }))
    if (!features.length) return
    this.alertLayer = L.geoJSON(
      { type: 'FeatureCollection', features } as GeoJSON.FeatureCollection,
      {
        style: (feature) => {
          const event = String(feature?.properties?.event ?? '').toLowerCase()
          const color = event.includes('tornado')
            ? '#ff2d6a'
            : event.includes('warning')
              ? '#ff4d4d'
              : event.includes('watch')
                ? '#ff9a3c'
                : '#e0b15a'
          return { color, weight: 2, fillColor: color, fillOpacity: 0.18 }
        },
        onEachFeature: (feature, layer) => {
          layer.bindPopup(`<strong>${feature.properties.event}</strong><br>${feature.properties.headline}`)
        }
      }
    ).addTo(this.map)
  }

  setOpacity(opacity: number): void {
    this.opacity = opacity
    if (!this.fading) this.syncVisibleOpacity()
  }

  setSpeed(speed: RadarPlaybackSpeed): void {
    this.speed = speed
    if (this.playing && !this.fading) {
      this.clearHold()
      this.scheduleAdvance()
    }
  }

  setPlaying(playing: boolean): void {
    this.playing = playing
    if (!playing) {
      this.stopMotion()
      this.showFrame(this.index)
      return
    }
    this.scheduleAdvance()
  }

  isPlaying(): boolean {
    return this.playing
  }

  showLatest(): void {
    const frames = this.mounted?.frames ?? []
    if (!frames.length) return
    this.showFrame(frames.length - 1)
  }

  showFrame(index: number): void {
    const frames = this.mounted?.frames ?? []
    if (!frames.length) {
      this.onFrame(null, 0, 0)
      return
    }
    this.stopMotion()
    this.index = ((index % frames.length) + frames.length) % frames.length
    this.syncVisibleOpacity()
    this.onFrame(frames[this.index], this.index, frames.length)
    if (this.playing) this.scheduleAdvance()
  }

  invalidate(): void {
    this.map.invalidateSize()
  }

  private mountFrames(frames: RadarFrame[]): MountedFrames {
    const loaded = new Set<number>()
    const layers: L.TileLayer[] = new Array(frames.length)
    const latest = frames.length - 1
    const order = [latest, ...frames.map((_, index) => index).filter((index) => index !== latest)]
    for (const index of order) {
      const layer = createRadarTileLayer(frames[index])
      layer.on('load', () => loaded.add(index))
      layer.addTo(this.map)
      layers[index] = layer
    }
    return { frames, layers, loaded }
  }

  private waitForFrame(mounted: MountedFrames, index: number, timeoutMs: number): Promise<void> {
    if (mounted.loaded.has(index)) return Promise.resolve()
    return new Promise((resolve) => {
      const started = Date.now()
      const timer = window.setInterval(() => {
        if (mounted.loaded.has(index) || Date.now() - started >= timeoutMs) {
          window.clearInterval(timer)
          resolve()
        }
      }, 40)
    })
  }

  private scheduleAdvance(): void {
    this.clearHold()
    const frames = this.mounted?.frames ?? []
    if (!this.playing || frames.length < 2) return
    const hold = holdMsForFrame(this.index, frames.length, this.speed)
    this.holdTimer = window.setTimeout(() => {
      void this.advance()
    }, hold)
  }

  private async advance(): Promise<void> {
    const mounted = this.mounted
    if (!this.playing || !mounted || mounted.frames.length < 2) return
    const next = (this.index + 1) % mounted.frames.length
    await this.waitForFrame(mounted, next, 1800)
    if (!this.playing || this.mounted !== mounted) return
    this.crossfadeTo(next)
  }

  private crossfadeTo(next: number): void {
    const mounted = this.mounted
    if (!mounted) return
    const from = this.index
    const duration = RADAR_PLAYBACK[this.speed].fadeMs
    const started = performance.now()
    this.fading = true
    this.onFrame(mounted.frames[next], next, mounted.frames.length)

    const tick = (now: number) => {
      if (this.mounted !== mounted) return
      const progress = Math.min(1, (now - started) / duration)
      const blend = crossfadeOpacities(progress, this.opacity)
      mounted.layers.forEach((layer, layerIndex) => {
        if (layerIndex === from) layer.setOpacity(blend.outgoing)
        else if (layerIndex === next) layer.setOpacity(blend.incoming)
        else layer.setOpacity(0)
      })
      if (progress < 1) {
        this.fadeHandle = window.requestAnimationFrame(tick)
        return
      }
      this.fading = false
      this.index = next
      this.syncVisibleOpacity()
      this.scheduleAdvance()
    }

    this.fadeHandle = window.requestAnimationFrame(tick)
  }

  private syncVisibleOpacity(): void {
    const mounted = this.mounted
    if (!mounted || this.fading) return
    mounted.layers.forEach((layer, layerIndex) => {
      layer.setOpacity(layerIndex === this.index ? this.opacity : 0)
    })
  }

  private stopMotion(): void {
    this.clearHold()
    if (this.fadeHandle) window.cancelAnimationFrame(this.fadeHandle)
    this.fadeHandle = 0
    this.fading = false
  }

  private clearHold(): void {
    if (this.holdTimer) window.clearTimeout(this.holdTimer)
    this.holdTimer = 0
  }

  private clearFrames(): void {
    this.stopMotion()
    if (this.mounted) this.unmount(this.mounted)
    this.mounted = null
    this.index = 0
  }

  private unmount(mounted: MountedFrames): void {
    mounted.layers.forEach((layer) => layer.remove())
  }
}
