import { app, BrowserWindow } from 'electron'
import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { autoUpdater } from 'electron-updater'
import { APP_VERSION, USER_AGENT } from '../shared/constants'
import {
  buildPortableUpdateScript,
  checkLatestRelease,
  createUpdateCheckCoordinator,
  downloadingMessage,
  isNewerVersion,
  isTrustedGitHubDownloadUrl,
  selectReleaseAsset,
  statusForReleaseFailure,
  type GitHubReleaseAsset,
  type UpdateCheckTrigger,
  type UpdateStatus
} from '../shared/updates'

const updateChecks = createUpdateCheckCoordinator(() => runUpdateCheck())

let lastStatus: UpdateStatus = { state: 'idle', message: '' }
let updaterConfigured = false
let pendingVersion = APP_VERSION

function emit(status: UpdateStatus): UpdateStatus {
  lastStatus = status
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send('updates:status', status)
  }
  return status
}

export function getUpdateStatus(): UpdateStatus {
  return lastStatus
}

function configureAutoUpdater(): void {
  if (updaterConfigured) return
  updaterConfigured = true
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowDowngrade = false
  autoUpdater.allowPrerelease = false
  autoUpdater.logger = null
  autoUpdater.on('download-progress', (progress) => {
    emit({
      state: 'downloading',
      message: downloadingMessage(pendingVersion, progress.percent),
      version: pendingVersion,
      progress: progress.percent
    })
  })
  autoUpdater.on('error', () => {
    // The check promise handles the failure and keeps the status subtle.
  })
}

function portableExecutablePath(): string | null {
  const portable = process.env.PORTABLE_EXECUTABLE_FILE?.trim()
  return portable ? portable : null
}

async function downloadAsset(
  asset: GitHubReleaseAsset,
  destination: string,
  version: string
): Promise<void> {
  if (!isTrustedGitHubDownloadUrl(asset.browser_download_url)) {
    throw new Error('Untrusted update URL')
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10 * 60_000)
  try {
    const response = await fetch(asset.browser_download_url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        Accept: 'application/octet-stream',
        'User-Agent': USER_AGENT
      }
    })
    if (!response.ok || !response.body) {
      throw new Error(`Download failed (${response.status})`)
    }
    const finalUrl = response.url || asset.browser_download_url
    if (!finalUrl.startsWith('https://') || !isTrustedGitHubDownloadUrl(finalUrl)) {
      throw new Error('Untrusted update redirect')
    }

    await mkdir(dirname(destination), { recursive: true })
    const total = Number(response.headers.get('content-length') || asset.size || 0)
    const reader = response.body.getReader()
    const file = createWriteStream(destination)
    let received = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        received += value.byteLength
        if (!file.write(Buffer.from(value))) {
          await new Promise<void>((resolve, reject) => {
            file.once('drain', resolve)
            file.once('error', reject)
          })
        }
        emit({
          state: 'downloading',
          message: downloadingMessage(version, total > 0 ? (received / total) * 100 : null),
          version,
          progress: total > 0 ? (received / total) * 100 : undefined
        })
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        file.end(() => resolve())
        file.once('error', reject)
      })
    }
    if (received <= 0 || (asset.size > 0 && received !== asset.size)) {
      throw new Error('Downloaded update size mismatch')
    }
  } finally {
    clearTimeout(timeout)
  }
}

async function applyPortableUpdate(
  asset: GitHubReleaseAsset,
  version: string,
  portablePath: string
): Promise<UpdateStatus> {
  if (process.platform !== 'win32') {
    return emit({
      state: 'available',
      message: `Update v${version} available`,
      version
    })
  }

  const downloadPath = join(dirname(portablePath), `.Weather-Portable-${version}.download.exe`)
  emit({
    state: 'downloading',
    message: downloadingMessage(version),
    version
  })
  await downloadAsset(asset, downloadPath, version)

  const scriptPath = join(app.getPath('temp'), 'weather-portable-update.ps1')
  await writeFile(scriptPath, buildPortableUpdateScript(), 'utf8')
  emit({
    state: 'installing',
    message: 'Installing update & restarting...',
    version
  })

  const child = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-File',
      scriptPath,
      '-ParentPid',
      String(process.pid),
      '-Source',
      downloadPath,
      '-Target',
      portablePath
    ],
    {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    }
  )
  child.unref()
  setTimeout(() => app.quit(), 400)
  return lastStatus
}

async function applyInstalledUpdate(version: string): Promise<UpdateStatus> {
  configureAutoUpdater()
  pendingVersion = version
  emit({
    state: 'downloading',
    message: downloadingMessage(version),
    version
  })

  const result = await autoUpdater.checkForUpdates()
  const remoteVersion = result?.updateInfo?.version
  if (!remoteVersion || !isNewerVersion(remoteVersion, APP_VERSION)) {
    return emit({ state: 'up-to-date', message: 'Up to date' })
  }

  pendingVersion = remoteVersion.replace(/^v/i, '')
  await autoUpdater.downloadUpdate()
  emit({
    state: 'installing',
    message: 'Installing update & restarting...',
    version: pendingVersion
  })
  setTimeout(() => autoUpdater.quitAndInstall(false, true), 400)
  return lastStatus
}

async function runUpdateCheck(): Promise<UpdateStatus> {
  emit({ state: 'checking', message: 'Checking for updates...' })
  const latest = await checkLatestRelease(fetch, { userAgent: USER_AGENT })
  if (!latest.ok) {
    return emit(statusForReleaseFailure(latest.reason))
  }
  if (!isNewerVersion(latest.version, APP_VERSION)) {
    return emit({ state: 'up-to-date', message: 'Up to date', version: APP_VERSION })
  }

  try {
    const portablePath = portableExecutablePath()
    if (portablePath) {
      const asset = selectReleaseAsset(latest.release.assets, 'portable')
      if (!asset) {
        return emit({ state: 'skipped', message: 'Update check skipped', version: latest.version })
      }
      return await applyPortableUpdate(asset, latest.version, portablePath)
    }

    if (!app.isPackaged) {
      return emit({
        state: 'available',
        message: `Update v${latest.version} available`,
        version: latest.version
      })
    }

    return await applyInstalledUpdate(latest.version)
  } catch {
    return emit({ state: 'skipped', message: 'Update check skipped', version: latest.version })
  }
}

export function checkForAppUpdates(trigger: UpdateCheckTrigger = 'refresh'): Promise<UpdateStatus> {
  return updateChecks.trigger(trigger)
}
