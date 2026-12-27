import type { YouTubeChannelStatus, YouTubeVideo } from './types'

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
}

function tag(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))
  return match ? decodeXml(match[1].trim()) : ''
}

export function parseYouTubeRss(xml: string, limit = 5): YouTubeVideo[] {
  const entries = xml.split(/<entry>/i).slice(1)
  return entries.slice(0, limit).map((entry) => {
    const id = tag(entry, 'yt:videoId') || tag(entry, 'id').replace('yt:video:', '')
    const title = tag(entry, 'title')
    const published = tag(entry, 'published')
    const thumbMatch = entry.match(/<media:thumbnail[^>]*url="([^"]+)"/i)
    return {
      id,
      title,
      published,
      url: `https://www.youtube.com/watch?v=${id}`,
      thumbnail: thumbMatch?.[1] ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
    }
  }).filter((video) => video.id)
}

export interface LivePageParse {
  live: boolean
  videoId: string | null
  title: string | null
}

export function parseYouTubeLivePage(html: string): LivePageParse {
  const live =
    /"isLive"\s*:\s*true/.test(html) ||
    /"isLiveContent"\s*:\s*true/.test(html) ||
    /watching now/i.test(html)

  if (!live) {
    return { live: false, videoId: null, title: null }
  }

  const playerId = html.match(/"videoDetails"\s*:\s*\{[^}]*"videoId"\s*:\s*"([A-Za-z0-9_-]{11})"/)
  const watchId = html.match(/watch\?v=([A-Za-z0-9_-]{11})/)
  const videoId = playerId?.[1] ?? watchId?.[1] ?? null

  const playerTitle = html.match(/"videoDetails"\s*:\s*\{[^}]*"title"\s*:\s*"([^"]+)"/)
  const infoTitle = html.match(/"videoPrimaryInfoRenderer"\s*:\s*\{\s*"title"\s*:\s*\{\s*"runs"\s*:\s*\[\s*\{\s*"text"\s*:\s*"([^"]+)"/)
  const docTitle = html.match(/<title>([^<]+)<\/title>/i)
  const title = playerTitle?.[1] ?? infoTitle?.[1] ?? docTitle?.[1]?.replace(/ - YouTube$/, '') ?? 'Live coverage'

  return { live: true, videoId, title }
}

export function mergeChannelStatus(
  base: Omit<YouTubeChannelStatus, 'live' | 'liveVideoId' | 'liveTitle' | 'liveUrl' | 'videos'>,
  videos: YouTubeVideo[],
  live: LivePageParse
): YouTubeChannelStatus {
  const liveVideoId = live.videoId
  return {
    ...base,
    live: live.live,
    liveVideoId,
    liveTitle: live.title,
    liveUrl: live.live
      ? liveVideoId
        ? `https://www.youtube.com/watch?v=${liveVideoId}`
        : `${base.channelUrl}/live`
      : null,
    videos
  }
}
