import type { WeatherApi } from '../preload/index'

declare global {
  interface Window {
    weatherApi: WeatherApi
  }
}

export {}
