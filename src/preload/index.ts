import { contextBridge, ipcRenderer } from 'electron'
import type { AppSettings, DashboardSnapshot, SearchResult } from '../shared/types'
import type { UpdateStatus } from '../shared/updates'

export interface WeatherApi {
  bootstrap: () => Promise<DashboardSnapshot>
  search: (query: string) => Promise<SearchResult & { snapshot?: DashboardSnapshot }>
  useCurrentLocation: () => Promise<DashboardSnapshot>
  refresh: (scope?: 'all' | 'alerts' | 'radar' | 'conditions' | 'forecast' | 'coverage') => Promise<DashboardSnapshot>
  updateSettings: (settings: Partial<AppSettings>) => Promise<DashboardSnapshot>
  openExternal: (url: string) => Promise<void>
  checkForUpdates: () => Promise<UpdateStatus>
  getUpdateStatus: () => Promise<UpdateStatus>
  onSnapshot: (listener: (snapshot: DashboardSnapshot) => void) => () => void
  onUpdateStatus: (listener: (status: UpdateStatus) => void) => () => void
}

const api: WeatherApi = {
  bootstrap: () => ipcRenderer.invoke('weather:bootstrap'),
  search: (query: string) => ipcRenderer.invoke('weather:search', query),
  useCurrentLocation: () => ipcRenderer.invoke('weather:current-location'),
  refresh: (scope) => ipcRenderer.invoke('weather:refresh', scope ?? 'all'),
  updateSettings: (settings) => ipcRenderer.invoke('weather:settings', settings),
  openExternal: (url: string) => ipcRenderer.invoke('weather:open-external', url),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  getUpdateStatus: () => ipcRenderer.invoke('updates:status'),
  onSnapshot: (listener) => {
    const wrapped = (_event: unknown, snapshot: DashboardSnapshot) => listener(snapshot)
    ipcRenderer.on('weather:snapshot', wrapped)
    return () => ipcRenderer.removeListener('weather:snapshot', wrapped)
  },
  onUpdateStatus: (listener) => {
    const wrapped = (_event: unknown, status: UpdateStatus) => listener(status)
    ipcRenderer.on('updates:status', wrapped)
    return () => ipcRenderer.removeListener('updates:status', wrapped)
  }
}

contextBridge.exposeInMainWorld('weatherApi', api)
