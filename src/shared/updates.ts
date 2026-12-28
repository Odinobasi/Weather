export const GITHUB_OWNER = 'Odinobasi'
export const GITHUB_REPO = 'Weather'
export const GITHUB_RELEASES_LATEST = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`

export type UpdateBuildKind = 'portable' | 'setup'
export type ReleaseCheckFailure = 'no-release' | 'rate-limited' | 'unreachable' | 'invalid'

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'installing'
  | 'up-to-date'
  | 'available'
  | 'unavailable'
  | 'skipped'

export interface UpdateStatus {
  state: UpdateState
  message: string
  version?: string
  progress?: number
}

export interface GitHubReleaseAsset {
  name: string
  browser_download_url: string
  size: number
}

export interface GitHubRelease {
  tag_name: string
  draft?: boolean
  prerelease?: boolean
  assets: GitHubReleaseAsset[]
}

export type LatestReleaseResult =
  | { ok: true; release: GitHubRelease; version: string }
  | { ok: false; reason: ReleaseCheckFailure }

export interface SemVer {
  major: number
  minor: number
  patch: number
}

const PORTABLE_ASSET = /^Weather-Portable-.+\.exe$/i
const SETUP_ASSET = /^Weather-Setup-.+\.exe$/i

export function parseSemver(input: string): SemVer | null {
  const match = input.trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/)
  if (!match) return null
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3])
  }
}

export function compareSemver(left: string, right: string): number | null {
  const a = parseSemver(left)
  const b = parseSemver(right)
  if (!a || !b) return null
  if (a.major !== b.major) return a.major > b.major ? 1 : -1
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1
  return 0
}

export function isNewerVersion(candidate: string, current: string): boolean {
  return compareSemver(candidate, current) === 1
}

export function normalizeVersion(tag: string): string | null {
  const parsed = parseSemver(tag)
  if (!parsed) return null
  return `${parsed.major}.${parsed.minor}.${parsed.patch}`
}

export function isTrustedGitHubDownloadUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase()
    const trustedHost =
      host === 'github.com' ||
      host === 'objects.githubusercontent.com' ||
      host === 'release-assets.githubusercontent.com' ||
      host.endsWith('.githubusercontent.com')
    if (!trustedHost) return false
    if (host === 'github.com') {
      return parsed.pathname.toLowerCase().startsWith(`/${GITHUB_OWNER.toLowerCase()}/${GITHUB_REPO.toLowerCase()}/releases/download/`)
    }
    return true
  } catch {
    return false
  }
}

export function selectReleaseAsset(
  assets: GitHubReleaseAsset[],
  kind: UpdateBuildKind
): GitHubReleaseAsset | null {
  const pattern = kind === 'portable' ? PORTABLE_ASSET : SETUP_ASSET
  return (
    assets.find(
      (asset) =>
        pattern.test(asset.name) &&
        asset.size > 0 &&
        isTrustedGitHubDownloadUrl(asset.browser_download_url)
    ) ?? null
  )
}

export function classifyReleaseCheckFailure(input: {
  status?: number
  rateLimitRemaining?: string | null
}): ReleaseCheckFailure {
  if (input.status === 404) return 'no-release'
  if (input.status === 429) return 'rate-limited'
  if (input.status === 403 && (input.rateLimitRemaining === '0' || input.rateLimitRemaining == null)) {
    return 'rate-limited'
  }
  if (input.status === 403) return 'rate-limited'
  if (input.status && input.status >= 500) return 'unreachable'
  if (input.status && input.status >= 400) return 'unreachable'
  return 'unreachable'
}

export function statusForReleaseFailure(reason: ReleaseCheckFailure): UpdateStatus {
  if (reason === 'no-release') {
    return { state: 'unavailable', message: 'No published release yet' }
  }
  return { state: 'skipped', message: 'Update check skipped' }
}

export function downloadingMessage(version: string, percent?: number | null): string {
  if (percent == null || Number.isNaN(percent)) return `Downloading update v${version}...`
  const clamped = Math.max(0, Math.min(100, Math.round(percent)))
  return `Downloading update v${version} (${clamped}%)...`
}

export function createSingleFlight<T>(): (factory: () => Promise<T>) => Promise<T> {
  let current: Promise<T> | null = null
  return (factory) => {
    if (current) return current
    current = factory().finally(() => {
      current = null
    })
    return current
  }
}

export type UpdateCheckTrigger = 'startup' | 'refresh'

export function createUpdateCheckCoordinator<T>(check: () => Promise<T>): {
  trigger: (reason: UpdateCheckTrigger) => Promise<T>
} {
  const run = createSingleFlight<T>()
  return {
    trigger: (reason) => {
      void reason
      return run(check)
    }
  }
}

function isReleasePayload(value: unknown): value is GitHubRelease {
  if (!value || typeof value !== 'object') return false
  const release = value as GitHubRelease
  return typeof release.tag_name === 'string' && Array.isArray(release.assets)
}

export async function checkLatestRelease(
  fetchImpl: typeof fetch = fetch,
  options: { userAgent: string; timeoutMs?: number } = { userAgent: 'OdinobasiWeather' }
): Promise<LatestReleaseResult> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000)
  try {
    const response = await fetchImpl(GITHUB_RELEASES_LATEST, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': options.userAgent,
        'X-GitHub-Api-Version': '2022-11-28'
      }
    })
    if (!response.ok) {
      return {
        ok: false,
        reason: classifyReleaseCheckFailure({
          status: response.status,
          rateLimitRemaining: response.headers.get('x-ratelimit-remaining')
        })
      }
    }
    const payload: unknown = await response.json()
    if (!isReleasePayload(payload) || payload.draft || payload.prerelease) {
      return { ok: false, reason: 'invalid' }
    }
    const version = normalizeVersion(payload.tag_name)
    if (!version) return { ok: false, reason: 'invalid' }
    return { ok: true, release: payload, version }
  } catch {
    return { ok: false, reason: 'unreachable' }
  } finally {
    clearTimeout(timeout)
  }
}

export function buildPortableUpdateScript(): string {
  return [
    'param(',
    '  [Parameter(Mandatory = $true)][int]$ParentPid,',
    '  [Parameter(Mandatory = $true)][string]$Source,',
    '  [Parameter(Mandatory = $true)][string]$Target',
    ')',
    "$ErrorActionPreference = 'Stop'",
    '$deadline = (Get-Date).AddMinutes(2)',
    'while ((Get-Process -Id $ParentPid -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) {',
    '  Start-Sleep -Milliseconds 300',
    '}',
    '$copied = $false',
    'for ($i = 0; $i -lt 60; $i++) {',
    '  try {',
    '    Copy-Item -LiteralPath $Source -Destination $Target -Force',
    '    $copied = $true',
    '    break',
    '  } catch {',
    '    Start-Sleep -Milliseconds 400',
    '  }',
    '}',
    'if (-not $copied) { exit 1 }',
    'Start-Process -FilePath $Target',
    'Remove-Item -LiteralPath $Source -Force -ErrorAction SilentlyContinue',
    'Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue',
    ''
  ].join('\r\n')
}
