import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AppSettings, ResolvedLocation } from '../shared/types'

export interface PersistedState {
  lastLocation: ResolvedLocation | null
  currentLocation: ResolvedLocation | null
  notifiedAlertIds: string[]
  settings: AppSettings
}

const DEFAULT_STATE: PersistedState = {
  lastLocation: null,
  currentLocation: null,
  notifiedAlertIds: [],
  settings: {
    alertSound: true,
    notificationsEnabled: true,
    radarOpacity: 0.88
  }
}

export class AppStore {
  constructor(private readonly filePath: string) {}

  static inUserData(userDataPath: string): AppStore {
    return new AppStore(join(userDataPath, 'weather-state.json'))
  }

  read(): PersistedState {
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as Partial<PersistedState>
      return {
        ...DEFAULT_STATE,
        ...parsed,
        settings: {
          ...DEFAULT_STATE.settings,
          ...parsed.settings,
          radarOpacity:
            parsed.settings?.radarOpacity === 0.72 ? DEFAULT_STATE.settings.radarOpacity : (parsed.settings?.radarOpacity ?? DEFAULT_STATE.settings.radarOpacity)
        },
        notifiedAlertIds: parsed.notifiedAlertIds ?? []
      }
    } catch {
      return { ...DEFAULT_STATE }
    }
  }

  write(state: PersistedState): void {
    mkdirSync(dirname(this.filePath), { recursive: true })
    writeFileSync(this.filePath, JSON.stringify(state, null, 2), 'utf8')
  }

  update(mutator: (state: PersistedState) => PersistedState): PersistedState {
    const next = mutator(this.read())
    this.write(next)
    return next
  }
}
