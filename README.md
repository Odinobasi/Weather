# Weather

Professional Windows desktop weather console with Windows Aero glass styling, live NEXRAD radar, NOAA/NWS forecasts, severe-weather alerts, and YouTube storm coverage.

The app is a standalone Electron program. End users do not install Node, Python, or a separate runtime.

## Features

- Simultaneous dashboard: current conditions, live animated radar, and 7-day forecast stay on screen together
- Smooth radar playback with preloaded frames, opacity cross-fades, a hold on the latest scan, and Smooth / Normal / Fast speeds
- Native Windows resize with a responsive layout and a 1100×720 minimum window
- Dynamic alert themes: normal glass blue, advisory gold, watch orange, warning crimson, tornado emergency magenta
- Location from Windows Location Services, with IP and last-saved fallbacks
- Search any US ZIP code, state, or county
- One-click **My Current Location** and a clear current-vs-manual indicator
- Background refresh: alerts 60s, radar 3 min, observations 5 min, forecast 15 min
- Current-conditions polling every 5 minutes updates only the fields that changed and leaves the rest of the panel steady
- Startup and Refresh both check GitHub Releases for a newer Weather build and update installed or portable Windows copies when one is published
- Native Windows toast notifications for new NWS alerts, deduplicated by alert ID
- Ryan Hall, Y'all and Max Velocity YouTube live detection via public RSS and channel live pages
- The Weather Channel cross-check link for the selected location

## Architecture

| Layer | Role |
| --- | --- |
| `src/main` | Electron main process: window, Windows location, NWS/network I/O, refresh loops, toasts |
| `src/preload` | Secure IPC bridge (`window.weatherApi`) |
| `src/renderer` | Aero-glass dashboard, Leaflet radar map, alert drawer |
| `src/shared` | Parsers and theme logic covered by unit tests |

Primary data sources:

- [NWS API](https://www.weather.gov/documentation/services-web-api) for observations, forecasts, and alerts (`User-Agent: (OdinobasiWeather/1.0, https://github.com/Odinobasi/Weather)`)
- Nearest-station NEXRAD Base Reflectivity (N0B) as the default radar when the NWS point lists a station, with a merged mosaic fallback. Tiles are remapped to the classic NWS dBZ color table so 30+ dBZ rain renders yellow/orange/red instead of IEM green
- RainViewer smoothed tiles only if the mosaic frames are unavailable
- Zippopotam.us, Nominatim, and the US Census Geocoder for location search
- YouTube channel RSS feeds and `/live` pages for coverage status

## Setup for development

Requirements: Node.js 22+ and npm.

```bash
npm install
npm test
npm run dev
```

`npm run dev` opens the Electron window. On Windows, the first launch requests Location Services. If that is denied, the app falls back to IP geolocation and then the last saved location.

## Build locally

```bash
npm test
npm run build
npm run pack:win
```

On Windows, `npm run pack:win` writes:

- `release/Weather-Portable-1.0.4.exe` — standalone portable executable
- `release/Weather-Setup-1.0.4.exe` — optional installer
- `release/latest.yml` — update metadata used by the installed build

The portable `.exe` is the simplest way to run the app: copy it to a Windows PC and launch it.

## GitHub Actions and Releases

The workflow [`.github/workflows/build-windows.yml`](.github/workflows/build-windows.yml) runs on `windows-latest` for pushes, pull requests, and version tags.

1. Open the repository **Actions** tab
2. Select the latest **Build Windows** run
3. Download the **Weather-Windows** artifact
4. Run `Weather-Portable-<version>.exe`

To publish a GitHub Release with the executables attached:

```bash
git tag v1.0.0
git push origin v1.0.0
```

The workflow builds on `windows-latest` and attaches the portable executable, setup executable, `latest.yml`, and blockmap files to the release.

The app checks `https://github.com/Odinobasi/Weather/releases/latest` on startup and whenever **Refresh** is pressed. The startup check runs in the background so the weather dashboard still loads immediately, and a Refresh click during that check reuses the same in-flight request. Installed copies use `electron-updater`. Portable copies download `Weather-Portable-<version>.exe`, replace the running portable file after exit, and relaunch. If GitHub has no release yet, is unreachable, or is rate-limited, the status chip stays subtle and the weather refresh continues.

## Tests

```bash
npm test
```

Coverage includes location query resolution, NWS parsing, alert severity theming, radar frame URLs, YouTube RSS/live-page parsing, GitHub update checks, and current-conditions diffing.

## Notes

- NWS coverage is United States land areas served by `api.weather.gov`.
- Tornado Warning, Tornado Emergency, and PDS tornado products switch the UI to the emergency theme and show the header banner.
- Alert monitoring follows the current location until a ZIP, state, or county is selected manually.
