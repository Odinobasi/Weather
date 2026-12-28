export const APP_NAME = 'Weather'
export const APP_VERSION = '1.0.4'
export const USER_AGENT = `(OdinobasiWeather/${APP_VERSION}, https://github.com/Odinobasi/Weather)`
export const NOMINATIM_USER_AGENT = `OdinobasiWeather/${APP_VERSION} (https://github.com/Odinobasi/Weather)`

export const NWS_BASE = 'https://api.weather.gov'
export const ZIPPOPOTAM_BASE = 'https://api.zippopotam.us/us'
export const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org'
export const CENSUS_GEOCODER =
  'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress'
export const RAINVIEWER_INDEX = 'https://api.rainviewer.com/public/weather-maps.json'
export const IEM_TILE_BASE = 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0'

export const REFRESH_MS = {
  alerts: 60_000,
  radar: 3 * 60_000,
  conditions: 5 * 60_000,
  forecast: 15 * 60_000,
  coverage: 2 * 60_000
} as const

export const DEFAULT_LOCATION = {
  latitude: 39.8283,
  longitude: -98.5795,
  label: 'Geographic Center of the United States',
  city: 'Lebanon',
  state: 'KS',
  source: 'default' as const,
  mode: 'current' as const
}

export const YOUTUBE_CHANNELS = [
  {
    key: 'ryan-hall' as const,
    name: "Ryan Hall, Y'all",
    channelId: 'UCJHAT3Uvv-g3I8H3GhHWV7w',
    channelUrl: 'https://www.youtube.com/channel/UCJHAT3Uvv-g3I8H3GhHWV7w',
    liveUrl: 'https://www.youtube.com/channel/UCJHAT3Uvv-g3I8H3GhHWV7w/live',
    rssUrl: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCJHAT3Uvv-g3I8H3GhHWV7w'
  },
  {
    key: 'max-velocity' as const,
    name: 'Max Velocity',
    channelId: 'UCvBVK2ymNzPLRJrgip2GeQQ',
    channelUrl: 'https://www.youtube.com/channel/UCvBVK2ymNzPLRJrgip2GeQQ',
    liveUrl: 'https://www.youtube.com/channel/UCvBVK2ymNzPLRJrgip2GeQQ/live',
    rssUrl: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCvBVK2ymNzPLRJrgip2GeQQ'
  }
]

export const US_STATES: Record<string, string> = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
  PR: 'Puerto Rico'
}

export const STATE_NAME_TO_ABBR: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATES).flatMap(([abbr, name]) => [
    [name.toLowerCase(), abbr],
    [abbr.toLowerCase(), abbr]
  ])
)
