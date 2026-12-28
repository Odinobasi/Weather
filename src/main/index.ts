import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { AppStore } from './store'
import { WeatherService } from './service'
import { checkForAppUpdates, getUpdateStatus } from './updater'

app.setAppUserModelId('com.odinobasi.weather')

let mainWindow: BrowserWindow | null = null
let service: WeatherService | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1180,
    minHeight: 780,
    backgroundColor: '#0b1524',
    title: 'Weather',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function broadcast(): void {
  if (!mainWindow || !service) return
  mainWindow.webContents.send('weather:snapshot', service.snapshot())
}

app.whenReady().then(() => {
  const store = AppStore.inUserData(app.getPath('userData'))
  service = new WeatherService(store)
  service.onSnapshot(() => broadcast())

  ipcMain.handle('weather:bootstrap', async () => service!.bootstrap())
  ipcMain.handle('weather:search', async (_event, query: string) => {
    try {
      const snapshot = await service!.search(query)
      return { ok: true, location: snapshot.location, snapshot }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Search failed.' }
    }
  })
  ipcMain.handle('weather:current-location', async () => service!.useCurrentLocation())
  ipcMain.handle('weather:refresh', async (_event, scope) => service!.refresh(scope))
  ipcMain.handle('updates:check', async () => checkForAppUpdates())
  ipcMain.handle('updates:status', async () => getUpdateStatus())
  ipcMain.handle('weather:settings', async (_event, settings) => service!.updateSettings(settings))
  ipcMain.handle('weather:open-external', async (_event, url: string) => {
    if (/^https?:\/\//i.test(url)) await shell.openExternal(url)
  })

  createWindow()
  // Start the GitHub update check after the window exists, without delaying weather load.
  void checkForAppUpdates('startup')

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
      void checkForAppUpdates('startup')
    }
  })
})

app.on('window-all-closed', () => {
  service?.stopLoops()
  if (process.platform !== 'darwin') app.quit()
})
