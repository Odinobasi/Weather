import L from 'leaflet'
import type { RadarFrame, ResolvedLocation, WeatherAlert } from '../shared/types'

export class RadarMap {
  private map: L.Map
  private radarLayers: L.TileLayer[] = []
  private alertLayer: L.GeoJSON | null = null
  private marker: L.CircleMarker | null = null
  private frames: RadarFrame[] = []
  private index = 0
  private playing = true
  private opacity = 0.72
  private lastLocationKey = ''

  constructor(
    element: HTMLElement,
    private readonly onFrame: (frame: RadarFrame | null, index: number, total: number) => void
  ) {
    this.map = L.map(element, {
      zoomControl: true,
      attributionControl: true,
      fadeAnimation: false
    }).setView([39.8283, -98.5795], 6)

    this.map.createPane('basemap')
    this.map.createPane('radar')
    const basemapPane = this.map.getPane('basemap')
    const radarPane = this.map.getPane('radar')
    if (basemapPane) {
      basemapPane.style.zIndex = '200'
      basemapPane.style.filter = 'brightness(0.62) saturate(0.72) contrast(1.08)'
    }
    if (radarPane) radarPane.style.zIndex = '350'

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 12,
      pane: 'basemap'
    }).addTo(this.map)

    this.startLoop()
    window.addEventListener('resize', () => this.map.invalidateSize())
  }

  setLocation(location: ResolvedLocation): void {
    const key = `${location.latitude.toFixed(4)},${location.longitude.toFixed(4)}`
    this.map.invalidateSize()
    if (key !== this.lastLocationKey) {
      this.map.setView([location.latitude, location.longitude], 7)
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
    const same =
      frames.length === this.frames.length &&
      frames.every((frame, index) => frame.tileUrl === this.frames[index]?.tileUrl)
    this.frames = frames
    if (!same) {
      this.radarLayers.forEach((layer) => layer.remove())
      this.radarLayers = frames.map((frame) =>
        L.tileLayer(frame.tileUrl, {
          opacity: 0,
          pane: 'radar',
          maxZoom: frame.source === 'rainviewer' ? 7 : 12,
          attribution: frame.source === 'iem' ? 'NEXRAD © IEM' : 'RainViewer'
        }).addTo(this.map)
      )
    }
    if (this.index >= frames.length) this.index = Math.max(0, frames.length - 1)
    this.showFrame(this.index)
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
    this.showFrame(this.index)
  }

  setPlaying(playing: boolean): void {
    this.playing = playing
  }

  isPlaying(): boolean {
    return this.playing
  }

  showFrame(index: number): void {
    if (!this.frames.length) {
      this.onFrame(null, 0, 0)
      return
    }
    this.index = ((index % this.frames.length) + this.frames.length) % this.frames.length
    const frame = this.frames[this.index]
    this.radarLayers.forEach((layer, layerIndex) => {
      layer.setOpacity(layerIndex === this.index ? this.opacity : 0)
    })
    this.onFrame(frame, this.index, this.frames.length)
  }

  invalidate(): void {
    this.map.invalidateSize()
  }

  private startLoop(): void {
    window.setInterval(() => {
      if (!this.playing || this.frames.length < 2) return
      this.showFrame(this.index + 1)
    }, 650)
  }
}
