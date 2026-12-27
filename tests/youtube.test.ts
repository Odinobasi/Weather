import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseYouTubeLivePage, parseYouTubeRss } from '../src/shared/youtube'

const rss = readFileSync(resolve(__dirname, 'fixtures/youtube-ryan.xml'), 'utf8')
const liveHtml = readFileSync(resolve(__dirname, 'fixtures/youtube-live.html'), 'utf8')
const offlineHtml = readFileSync(resolve(__dirname, 'fixtures/youtube-offline.html'), 'utf8')

describe('YouTube feed and live-status parsing', () => {
  it('parses public channel RSS videos without an API key', () => {
    const videos = parseYouTubeRss(rss, 5)
    expect(videos.length).toBeGreaterThan(0)
    expect(videos[0].id).toMatch(/^[A-Za-z0-9_-]{11}$/)
    expect(videos[0].url).toContain('youtube.com/watch?v=')
    expect(videos[0].title.length).toBeGreaterThan(5)
  })

  it('detects a live channel page and ignores an offline channel page', () => {
    const live = parseYouTubeLivePage(liveHtml)
    expect(live.live).toBe(true)
    expect(live.videoId).toBe('yD2DZt0lq24')
    expect(live.title).toMatch(/Severe Weather/i)

    const offline = parseYouTubeLivePage(offlineHtml)
    expect(offline.live).toBe(false)
    expect(offline.videoId).toBeNull()
  })
})
