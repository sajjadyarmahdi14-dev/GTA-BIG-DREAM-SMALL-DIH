export const SAVE_VERSION = 1;
const SAVE_STORAGE_KEY = 'gta_bdsd_save_v1';

export interface SaveDataV1 {
  version: number;
  cash: number;
  storyChapter: number;
  completedMissions: string[];
  failedCounts: Record<string, number>;
  optionalCompleted: Record<string, string[]>;
  storyFlags: Record<string, string>;
  activeMissionAtExit: string | null;
  stats: {
    missionsCompleted: number;
    totalEarned: number;
  };
}

const VALID_MISSION_IDS = new Set([
  'm1_first_contact',
  'm2_loose_ends',
  'm3_wrong_place',
]);

export function createDefaultSaveData(): SaveDataV1 {
  return {
    version: SAVE_VERSION,
    cash: 0,
    storyChapter: 0,
    completedMissions: [],
    failedCounts: {},
    optionalCompleted: {},
    storyFlags: {},
    activeMissionAtExit: null,
    stats: {
      missionsCompleted: 0,
      totalEarned: 0,
    },
  };
}

function validateStringArray(val: unknown, filter?: Set<string>): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  for (const item of val) {
    if (typeof item === 'string' && (!filter || filter.has(item)) && !out.includes(item)) {
      out.push(item);
    }
  }
  return out;
}

function validateStoryFlags(val: unknown): Record<string, string> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(val)) {
    if (
      typeof k === 'string' &&
      k.length > 0 &&
      k.length <= 48 &&
      typeof v === 'string' &&
      v.length > 0 &&
      v.length <= 48
    ) {
      out[k] = v;
    }
  }
  return out;
}

export class SaveSystem {
  private data: SaveDataV1;

  constructor() {
    this.data = this.load();
  }

  public get(): SaveDataV1 {
    return this.data;
  }

  public load(): SaveDataV1 {
    try {
      const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return createDefaultSaveData();

      const parsed = JSON.parse(raw) as Partial<SaveDataV1>;
      if (!parsed || typeof parsed !== 'object' || parsed.version !== SAVE_VERSION) {
        return createDefaultSaveData();
      }

      const cash =
        typeof parsed.cash === 'number' && Number.isFinite(parsed.cash) && parsed.cash >= 0
          ? Math.round(parsed.cash)
          : 0;

      const storyChapter =
        typeof parsed.storyChapter === 'number' && Number.isFinite(parsed.storyChapter) && parsed.storyChapter >= 0
          ? Math.min(10, Math.floor(parsed.storyChapter))
          : 0;

      const completedMissions = validateStringArray(parsed.completedMissions, VALID_MISSION_IDS);

      const failedCounts: Record<string, number> = {};
      if (parsed.failedCounts && typeof parsed.failedCounts === 'object') {
        for (const [k, v] of Object.entries(parsed.failedCounts)) {
          if (VALID_MISSION_IDS.has(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
            failedCounts[k] = Math.floor(v);
          }
        }
      }

      const optionalCompleted: Record<string, string[]> = {};
      if (parsed.optionalCompleted && typeof parsed.optionalCompleted === 'object') {
        for (const [k, v] of Object.entries(parsed.optionalCompleted)) {
          if (VALID_MISSION_IDS.has(k)) {
            optionalCompleted[k] = validateStringArray(v);
          }
        }
      }

      const storyFlags = validateStoryFlags(parsed.storyFlags);

      // Transient mid-mission state resets cleanly to Available on reload to prevent softlocks
      const activeMissionAtExit: string | null = null;

      const stats = {
        missionsCompleted:
          typeof parsed.stats?.missionsCompleted === 'number' && Number.isFinite(parsed.stats.missionsCompleted)
            ? Math.max(completedMissions.length, Math.floor(parsed.stats.missionsCompleted))
            : completedMissions.length,
        totalEarned:
          typeof parsed.stats?.totalEarned === 'number' && Number.isFinite(parsed.stats.totalEarned) && parsed.stats.totalEarned >= 0
            ? Math.round(parsed.stats.totalEarned)
            : cash,
      };

      const loaded: SaveDataV1 = {
        version: SAVE_VERSION,
        cash,
        storyChapter: Math.max(storyChapter, completedMissions.length),
        completedMissions,
        failedCounts,
        optionalCompleted,
        storyFlags,
        activeMissionAtExit,
        stats,
      };

      // Clear stale transient marker if the previous session exited mid-mission
      if (parsed.activeMissionAtExit) {
        try {
          window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(loaded));
        } catch {
          // Ignore storage error
        }
      }

      return loaded;
    } catch {
      return createDefaultSaveData();
    }
  }

  public save(): void {
    try {
      window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore restricted storage or quota errors gracefully
    }
  }

  public updateCash(cash: number): void {
    const next = Math.max(0, Math.round(cash));
    if (this.data.cash === next) return;
    this.data.cash = next;
    this.save();
  }

  public setActiveMissionMarker(missionId: string | null): void {
    if (this.data.activeMissionAtExit === missionId) return;
    this.data.activeMissionAtExit = missionId;
    this.save();
  }

  public reset(): SaveDataV1 {
    this.data = createDefaultSaveData();
    try {
      window.localStorage.removeItem(SAVE_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
    this.save();
    return this.data;
  }
}
