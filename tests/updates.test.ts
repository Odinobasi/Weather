import { describe, expect, it, vi } from 'vitest'
import {
  buildPortableUpdateScript,
  checkLatestRelease,
  classifyReleaseCheckFailure,
  compareSemver,
  createSingleFlight,
  createUpdateCheckCoordinator,
  downloadingMessage,
  isNewerVersion,
  isTrustedGitHubDownloadUrl,
  parseSemver,
  selectReleaseAsset,
  statusForReleaseFailure,
  type GitHubReleaseAsset
} from '../src/shared/updates'

const portableAsset: GitHubReleaseAsset = {
  name: 'Weather-Portable-1.0.3.exe',
  browser_download_url:
    'https://github.com/Odinobasi/Weather/releases/download/v1.0.3/Weather-Portable-1.0.3.exe',
  size: 80_000_000
}

const setupAsset: GitHubReleaseAsset = {
  name: 'Weather-Setup-1.0.3.exe',
  browser_download_url:
    'https://github.com/Odinobasi/Weather/releases/download/v1.0.3/Weather-Setup-1.0.3.exe',
  size: 82_000_000
}

describe('semver comparison', () => {
  it('parses plain and v-prefixed versions', () => {
    expect(parseSemver('1.0.2')).toEqual({ major: 1, minor: 0, patch: 2 })
    expect(parseSemver('v1.0.2')).toEqual({ major: 1, minor: 0, patch: 2 })
    expect(parseSemver('not-a-version')).toBeNull()
  })

  it('orders versions numerically rather than lexicographically', () => {
    expect(compareSemver('1.0.2', '1.0.1')).toBe(1)
    expect(compareSemver('v1.0.2', '1.0.2')).toBe(0)
    expect(compareSemver('1.0.9', '1.0.10')).toBe(-1)
    expect(isNewerVersion('1.1.0', '1.0.9')).toBe(true)
    expect(isNewerVersion('1.0.2', '1.0.2')).toBe(false)
    expect(isNewerVersion('1.0.1', '1.0.2')).toBe(false)
  })
})

describe('GitHub release asset selection', () => {
  it('selects the portable executable for portable builds', () => {
    expect(selectReleaseAsset([setupAsset, portableAsset], 'portable')).toEqual(portableAsset)
  })

  it('selects the setup executable for installed builds', () => {
    expect(selectReleaseAsset([portableAsset, setupAsset], 'setup')).toEqual(setupAsset)
  })

  it('ignores assets with untrusted download URLs or empty size', () => {
    expect(
      selectReleaseAsset(
        [
          {
            ...portableAsset,
            browser_download_url: 'https://example.com/Weather-Portable-1.0.3.exe'
          },
          { ...setupAsset, size: 0 }
        ],
        'portable'
      )
    ).toBeNull()
    expect(isTrustedGitHubDownloadUrl(portableAsset.browser_download_url)).toBe(true)
    expect(isTrustedGitHubDownloadUrl('http://github.com/Odinobasi/Weather/releases/download/v1/a.exe')).toBe(
      false
    )
  })
})

describe('graceful release check failures', () => {
  it('treats a missing latest release as no published release', async () => {
    expect(classifyReleaseCheckFailure({ status: 404 })).toBe('no-release')
    expect(statusForReleaseFailure('no-release')).toEqual({
      state: 'unavailable',
      message: 'No published release yet'
    })

    const fetchImpl = vi.fn(async () => new Response('{"message":"Not Found"}', { status: 404 }))
    await expect(checkLatestRelease(fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      reason: 'no-release'
    })
  })

  it('treats rate limits and network errors as skipped checks', async () => {
    expect(classifyReleaseCheckFailure({ status: 403, rateLimitRemaining: '0' })).toBe('rate-limited')
    expect(statusForReleaseFailure('rate-limited').message).toBe('Update check skipped')
    expect(statusForReleaseFailure('unreachable').message).toBe('Update check skipped')

    const limited = vi.fn(
      async () =>
        new Response('rate limited', {
          status: 403,
          headers: { 'x-ratelimit-remaining': '0' }
        })
    )
    await expect(checkLatestRelease(limited as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      reason: 'rate-limited'
    })

    const offline = vi.fn(async () => {
      throw new Error('network down')
    })
    await expect(checkLatestRelease(offline as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      reason: 'unreachable'
    })
  })

  it('accepts a published release and normalizes the tag', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            tag_name: 'v1.0.3',
            draft: false,
            prerelease: false,
            assets: [portableAsset, setupAsset]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    )
    const result = await checkLatestRelease(fetchImpl as unknown as typeof fetch)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.version).toBe('1.0.3')
      expect(selectReleaseAsset(result.release.assets, 'portable')?.name).toBe('Weather-Portable-1.0.3.exe')
    }
  })
})

describe('update check coordination', () => {
  it('starts one shared update check for startup and a Refresh click during load', async () => {
    let starts = 0
    const coordinator = createUpdateCheckCoordinator(
      () =>
        new Promise<string>((resolve) => {
          starts += 1
          setTimeout(() => resolve('checked'), 20)
        })
    )
    const startup = coordinator.trigger('startup')
    const refresh = coordinator.trigger('refresh')
    await expect(Promise.all([startup, refresh])).resolves.toEqual(['checked', 'checked'])
    expect(starts).toBe(1)
  })

  it('reuses an in-flight update check instead of starting a second one', async () => {
    const run = createSingleFlight<string>()
    let starts = 0
    const factory = () =>
      new Promise<string>((resolve) => {
        starts += 1
        setTimeout(() => resolve('done'), 20)
      })
    const [first, second] = await Promise.all([run(factory), run(factory)])
    expect(first).toBe('done')
    expect(second).toBe('done')
    expect(starts).toBe(1)
  })

  it('formats download progress and builds a portable relaunch helper', () => {
    expect(downloadingMessage('1.0.3')).toBe('Downloading update v1.0.3...')
    expect(downloadingMessage('1.0.3', 41.6)).toBe('Downloading update v1.0.3 (42%)...')
    const script = buildPortableUpdateScript()
    expect(script).toContain('Get-Process -Id $ParentPid')
    expect(script).toContain('Copy-Item -LiteralPath $Source -Destination $Target -Force')
    expect(script).toContain('Start-Process -FilePath $Target')
  })
})
