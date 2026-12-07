import type { ActivityProgress, InventoryItemId } from '../interiors/InteriorTypes.ts';
import {
  applyRelationshipDelta,
  createDefaultRelationships,
  deriveCharacterStance,
  SPECIAL_CHARACTER_IDS,
} from '../missions/ConsequenceSystem.ts';
import type { CampaignEndingId } from '../missions/MissionTypes.ts';
import type {
  CharacterRelationshipState,
  RelationshipDeltaMap,
  SpecialCharacterId,
} from '../npcs/NPCTypes.ts';

export const SAVE_VERSION = 2;
const SAVE_STORAGE_KEY = 'gta_bdsd_save_v1';

export interface DecisionHistoryEntry {
  missionId: string;
  decisionId: string;
  optionId: string;
  flagKey: string;
  flagValue: string;
  branchOutcome?: string;
  chapter: number;
}

export interface WeaponSaveSlice {
  owned: string[];
  equipped: string;
  mag: Record<string, number>;
  reserve: Record<string, number>;
}

export interface SaveData {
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
  inventory: Record<InventoryItemId, number>;
  ownedCollectibles: string[];
  apartmentUnlocked: boolean;
  activityProgress: ActivityProgress;
  completedSideActivities: string[];
  relationships: Record<SpecialCharacterId, CharacterRelationshipState>;
  decisionHistory: DecisionHistoryEntry[];
  missionBranchOutcomes: Record<string, string>;
  unlockedPaths: string[];
  lockedPaths: string[];
  pendingConsequences: string[];
  triggeredConsequences: string[];
  endingOutcome: CampaignEndingId | null;
  weapons?: WeaponSaveSlice;
}

export type SaveDataV1 = SaveData;

const VALID_MISSION_IDS = new Set([
  'm1_first_contact',
  'm2_loose_ends',
  'm3_wrong_place',
  'm4_afterhours_ledger',
  'm5_heavy_diplomacy',
  'm6_cold_coffee',
  'm7_two_doors_down',
  'm8_southport_manifest',
  'm9_midnight_shift',
  'm10_concrete_and_iron',
  'm11_break_the_cage',
  'm12_big_dream_real_city',
  'm_branch_mersad_alibi',
  'm_branch_amir_audit',
]);

const VALID_ENDINGS = new Set<CampaignEndingId>([
  'clean_slate',
  'street_kings',
  'burned_bridges',
]);

const VALID_SIDE_ACTIVITIES = new Set([
  'side_sajjad_sparring',
  'side_mersad_viplist',
  'side_rafi_stash',
]);

const VALID_INVENTORY_ITEMS: InventoryItemId[] = [
  'jelly_fizz',
  'crunch_chips',
  'first_aid_patch',
  'gold_air_freshener',
];

const VALID_COLLECTIBLES = new Set(['gold_air_freshener']);

export function createDefaultInventory(): Record<InventoryItemId, number> {
  return {
    jelly_fizz: 0,
    crunch_chips: 0,
    first_aid_patch: 0,
    gold_air_freshener: 0,
  };
}

export function createDefaultActivityProgress(): ActivityProgress {
  return {
    fitnessLevel: 1,
    workoutReps: 0,
    clubVisits: 0,
    mealsEaten: 0,
    itemsPurchased: 0,
    restsTaken: 0,
    benchesUsed: 0,
  };
}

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
    inventory: createDefaultInventory(),
    ownedCollectibles: [],
    apartmentUnlocked: true,
    activityProgress: createDefaultActivityProgress(),
    completedSideActivities: [],
    relationships: createDefaultRelationships(),
    decisionHistory: [],
    missionBranchOutcomes: {},
    unlockedPaths: [],
    lockedPaths: [],
    pendingConsequences: [],
    triggeredConsequences: [],
    endingOutcome: null,
    weapons: {
      owned: ['fists'],
      equipped: 'fists',
      mag: { fists: 0, bat: 0, pistol: 12, smg: 28, grenade: 1 },
      reserve: { fists: 0, bat: 0, pistol: 24, smg: 56, grenade: 2 },
    },
  };
}

function sanitizeRelationships(
  raw: unknown,
  completedMissions: readonly string[],
  storyFlags: Readonly<Record<string, string>>,
  fromLegacyV1: boolean,
): Record<SpecialCharacterId, CharacterRelationshipState> {
  const out = createDefaultRelationships();
  const rawObj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;

  if (rawObj) {
    for (const charId of SPECIAL_CHARACTER_IDS) {
      const entry = rawObj[charId] as Partial<CharacterRelationshipState> | undefined;
      if (!entry || typeof entry !== 'object') continue;
      const clampInt = (n: unknown, min: number, max: number, fallback: number) =>
        typeof n === 'number' && Number.isFinite(n)
          ? Math.max(min, Math.min(max, Math.round(n)))
          : fallback;
      const trust = clampInt(entry.trust, -5, 5, 0);
      const respect = clampInt(entry.respect, -5, 5, 0);
      const tension = clampInt(entry.tension, 0, 5, 0);
      const lastReason =
        typeof entry.lastReason === 'string' && entry.lastReason.length > 0
          ? entry.lastReason.slice(0, 96)
          : out[charId].lastReason;
      out[charId] = {
        trust,
        respect,
        tension,
        stance: deriveCharacterStance(charId, { trust, respect, tension }),
        lastReason,
      };
    }
    return out;
  }

  // Backfill legacy v1 Phase 1–8 save smoothly from completedMissions & storyFlags
  if (fromLegacyV1 || completedMissions.length > 0 || Object.keys(storyFlags).length > 0) {
    if (completedMissions.includes('m1_first_contact')) {
      applyRelationshipDelta(out, {
        amir: { trust: 2, respect: 1, reason: 'Delivered Commerce burner parcel cleanly' },
        sajjad: { respect: 1, reason: 'Met on Sunview lawn' },
      });
    }
    if (storyFlags.m3_mersad_verdict === 'covered') {
      applyRelationshipDelta(out, {
        mersad: { trust: 2, respect: 1, reason: 'Covered after Sunbelt sting' },
        amir: { tension: 1, reason: 'Covered for Mersad' },
      });
    } else if (storyFlags.m3_mersad_verdict === 'exposed') {
      applyRelationshipDelta(out, {
        amir: { trust: 2, respect: 1, reason: 'Exposed Sunbelt leak cleanly' },
        mersad: { trust: -2, tension: 2, reason: 'Exposed tipster to Amir' },
      });
    }
    if (completedMissions.includes('m5_heavy_diplomacy')) {
      applyRelationshipDelta(out, {
        sajjad: { trust: 2, respect: 2, reason: 'Cleared Kieran for Iron Temple' },
      });
    }
    if (storyFlags.m6_rafi_deal === 'cut_deal') {
      applyRelationshipDelta(out, {
        amir: { trust: 1, respect: 1, reason: 'Turned Rafi into Southport informant' },
      });
    } else if (storyFlags.m6_rafi_deal === 'squeeze') {
      applyRelationshipDelta(out, {
        sajjad: { respect: 1, reason: 'Squeezed Victor bookkeeper hard' },
        amir: { tension: 1, reason: 'Spooked Southport books' },
      });
    }
    if (completedMissions.includes('m7_two_doors_down')) {
      applyRelationshipDelta(out, {
        mersad: { trust: 2, reason: 'Saved at Oakwood Court' },
      });
    }
    if (storyFlags.m10_victor_evidence === 'leak_police') {
      applyRelationshipDelta(out, {
        amir: { respect: 1, reason: 'Leaked Victor dirty badge logs' },
        sajjad: { trust: 1, reason: 'Protected Iron Temple cleanly' },
      });
    } else if (storyFlags.m10_victor_evidence === 'blackmail_victor') {
      applyRelationshipDelta(out, {
        amir: { tension: 2, reason: 'Chased buyer blackmail heat' },
        sajjad: { tension: 1, reason: 'Risked heat near Iron Temple' },
      });
    }
  }
  return out;
}

function sanitizeDecisionHistory(
  raw: unknown,
  storyFlags: Readonly<Record<string, string>>,
): { history: DecisionHistoryEntry[]; branchOutcomes: Record<string, string> } {
  const history: DecisionHistoryEntry[] = [];
  const branchOutcomes: Record<string, string> = {};

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const e = item as Partial<DecisionHistoryEntry>;
      if (
        typeof e.missionId === 'string' &&
        VALID_MISSION_IDS.has(e.missionId) &&
        typeof e.flagKey === 'string' &&
        typeof e.flagValue === 'string'
      ) {
        const entry: DecisionHistoryEntry = {
          missionId: e.missionId,
          decisionId: typeof e.decisionId === 'string' ? e.decisionId : e.flagKey,
          optionId: typeof e.optionId === 'string' ? e.optionId : e.flagValue,
          flagKey: e.flagKey,
          flagValue: e.flagValue,
          branchOutcome: typeof e.branchOutcome === 'string' ? e.branchOutcome : e.flagValue,
          chapter: typeof e.chapter === 'number' && Number.isFinite(e.chapter) ? e.chapter : 1,
        };
        if (!history.some((h) => h.missionId === entry.missionId && h.flagKey === entry.flagKey)) {
          history.push(entry);
          branchOutcomes[entry.missionId] = entry.branchOutcome ?? entry.flagValue;
        }
      }
    }
    return { history, branchOutcomes };
  }

  // Legacy backfill from v1 storyFlags
  const legacyMap: Array<{ key: string; missionId: string; chapter: number }> = [
    { key: 'm3_mersad_verdict', missionId: 'm3_wrong_place', chapter: 3 },
    { key: 'm6_rafi_deal', missionId: 'm6_cold_coffee', chapter: 6 },
    { key: 'm10_victor_evidence', missionId: 'm10_concrete_and_iron', chapter: 10 },
    { key: 'm12_ending_choice', missionId: 'm12_big_dream_real_city', chapter: 12 },
  ];
  for (const m of legacyMap) {
    const val = storyFlags[m.key];
    if (val) {
      history.push({
        missionId: m.missionId,
        decisionId: `${m.missionId}_legacy`,
        optionId: val,
        flagKey: m.key,
        flagValue: val,
        branchOutcome: val,
        chapter: m.chapter,
      });
      branchOutcomes[m.missionId] = val;
    }
  }
  return { history, branchOutcomes };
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

      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        (parsed.version !== 1 && parsed.version !== SAVE_VERSION)
      ) {
        return createDefaultSaveData();
      }
      const fromLegacyV1 = parsed.version === 1;

      const cash =
        typeof parsed.cash === 'number' && Number.isFinite(parsed.cash) && parsed.cash >= 0
          ? Math.round(parsed.cash)
          : 0;

      const storyChapter =
        typeof parsed.storyChapter === 'number' && Number.isFinite(parsed.storyChapter) && parsed.storyChapter >= 0
          ? Math.min(20, Math.floor(parsed.storyChapter))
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

      const inventory = createDefaultInventory();
      if (parsed.inventory && typeof parsed.inventory === 'object') {
        const rawInv = parsed.inventory as Record<string, unknown>;
        for (const itemId of VALID_INVENTORY_ITEMS) {
          const val = rawInv[itemId];
          if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
            inventory[itemId] = Math.min(99, Math.floor(val));
          }
        }
      }

      const ownedCollectibles = validateStringArray(parsed.ownedCollectibles, VALID_COLLECTIBLES);
      const completedSideActivities = validateStringArray(
        parsed.completedSideActivities,
        VALID_SIDE_ACTIVITIES,
      );
      const apartmentUnlocked =
        typeof parsed.apartmentUnlocked === 'boolean' ? parsed.apartmentUnlocked : true;

      const apRaw = (parsed.activityProgress ?? {}) as Partial<ActivityProgress>;
      const numField = (v: unknown, def: number, min: number, max: number) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : def;
      const activityProgress: ActivityProgress = {
        fitnessLevel: numField(apRaw.fitnessLevel, 1, 1, 20),
        workoutReps: numField(apRaw.workoutReps, 0, 0, 9999),
        clubVisits: numField(apRaw.clubVisits, 0, 0, 9999),
        mealsEaten: numField(apRaw.mealsEaten, 0, 0, 9999),
        itemsPurchased: numField(apRaw.itemsPurchased, 0, 0, 9999),
        restsTaken: numField(apRaw.restsTaken, 0, 0, 9999),
        benchesUsed: numField(apRaw.benchesUsed, 0, 0, 9999),
      };

      const relationships = sanitizeRelationships(
        parsed.relationships,
        completedMissions,
        storyFlags,
        fromLegacyV1,
      );
      const { history: decisionHistory, branchOutcomes: sanitizedBranches } =
        sanitizeDecisionHistory(parsed.decisionHistory, storyFlags);
      const missionBranchOutcomes: Record<string, string> = { ...sanitizedBranches };
      if (
        parsed.missionBranchOutcomes &&
        typeof parsed.missionBranchOutcomes === 'object' &&
        !Array.isArray(parsed.missionBranchOutcomes)
      ) {
        for (const [k, v] of Object.entries(parsed.missionBranchOutcomes)) {
          if (VALID_MISSION_IDS.has(k) && typeof v === 'string' && v.length > 0 && v.length <= 48) {
            missionBranchOutcomes[k] = v;
          }
        }
      }
      const unlockedPaths = validateStringArray(parsed.unlockedPaths, VALID_MISSION_IDS);
      const lockedPaths = validateStringArray(parsed.lockedPaths, VALID_MISSION_IDS);
      const pendingConsequences = validateStringArray(parsed.pendingConsequences);
      const triggeredConsequences = validateStringArray(parsed.triggeredConsequences);
      let endingOutcome: CampaignEndingId | null =
        typeof parsed.endingOutcome === 'string' &&
        VALID_ENDINGS.has(parsed.endingOutcome as CampaignEndingId)
          ? (parsed.endingOutcome as CampaignEndingId)
          : null;
      if (!endingOutcome && completedMissions.includes('m12_big_dream_real_city')) {
        endingOutcome =
          storyFlags.m12_ending_choice === 'run_the_city' ? 'street_kings' : 'clean_slate';
      }

      const validWeaponIds = new Set(['fists', 'bat', 'pistol', 'smg', 'grenade']);
      const rawWeapons =
        parsed.weapons && typeof parsed.weapons === 'object' ? parsed.weapons : null;
      const ownedW = rawWeapons?.owned
        ? Array.from(new Set(['fists', ...rawWeapons.owned.filter((w) => validWeaponIds.has(w))]))
        : ['fists'];
      const equippedW =
        typeof rawWeapons?.equipped === 'string' && ownedW.includes(rawWeapons.equipped)
          ? rawWeapons.equipped
          : 'fists';
      const sanitizeAmmoRec = (
        rec: unknown,
        defs: Record<string, number>,
      ): Record<string, number> => {
        const out = { ...defs };
        if (rec && typeof rec === 'object' && !Array.isArray(rec)) {
          for (const id of Object.keys(defs)) {
            const v = (rec as Record<string, unknown>)[id];
            if (typeof v === 'number' && Number.isFinite(v)) {
              out[id] = Math.max(0, Math.min(999, Math.floor(v)));
            }
          }
        }
        return out;
      };

      const loaded: SaveData = {
        version: SAVE_VERSION,
        cash,
        storyChapter: Math.max(storyChapter, completedMissions.length),
        completedMissions,
        failedCounts,
        optionalCompleted,
        storyFlags,
        activeMissionAtExit,
        stats,
        inventory,
        ownedCollectibles,
        apartmentUnlocked,
        activityProgress,
        completedSideActivities,
        relationships,
        decisionHistory,
        missionBranchOutcomes,
        unlockedPaths,
        lockedPaths,
        pendingConsequences,
        triggeredConsequences,
        endingOutcome,
        weapons: {
          owned: ownedW,
          equipped: equippedW,
          mag: sanitizeAmmoRec(rawWeapons?.mag, { fists: 0, bat: 0, pistol: 12, smg: 28, grenade: 1 }),
          reserve: sanitizeAmmoRec(rawWeapons?.reserve, { fists: 0, bat: 0, pistol: 24, smg: 56, grenade: 2 }),
        },
      };

      // Clear stale transient marker or persist v1->v2 migration immediately
      if (parsed.activeMissionAtExit || fromLegacyV1) {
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

  public addInventoryItem(itemId: InventoryItemId, maxStack = 9): boolean {
    const cur = this.data.inventory[itemId] ?? 0;
    if (cur >= maxStack) return false;
    this.data.inventory[itemId] = cur + 1;
    this.save();
    return true;
  }

  public consumeInventoryItem(itemId: InventoryItemId): boolean {
    const cur = this.data.inventory[itemId] ?? 0;
    if (cur <= 0) return false;
    this.data.inventory[itemId] = cur - 1;
    this.save();
    return true;
  }

  public addCollectible(itemId: string): boolean {
    if (this.data.ownedCollectibles.includes(itemId)) return false;
    this.data.ownedCollectibles.push(itemId);
    this.save();
    return true;
  }

  public recordWorkoutRep(): number {
    this.data.activityProgress.workoutReps += 1;
    this.data.activityProgress.fitnessLevel = Math.min(
      20,
      1 + Math.floor(this.data.activityProgress.workoutReps / 3),
    );
    this.save();
    return this.data.activityProgress.fitnessLevel;
  }

  public completeSideActivity(sideId: string): boolean {
    if (!VALID_SIDE_ACTIVITIES.has(sideId)) return false;
    if (this.data.completedSideActivities.includes(sideId)) return false;
    this.data.completedSideActivities.push(sideId);
    this.save();
    return true;
  }

  public adjustRelationships(deltas: RelationshipDeltaMap): Array<{
    character: SpecialCharacterId;
    prevStance: CharacterRelationshipState['stance'];
    nextStance: CharacterRelationshipState['stance'];
  }> {
    const changes = applyRelationshipDelta(this.data.relationships, deltas);
    if (changes.length > 0) this.save();
    return changes;
  }

  public recordDecisionEntry(entry: DecisionHistoryEntry): void {
    const existingIdx = this.data.decisionHistory.findIndex(
      (d) => d.missionId === entry.missionId && d.flagKey === entry.flagKey,
    );
    if (existingIdx >= 0) {
      this.data.decisionHistory[existingIdx] = entry;
    } else {
      this.data.decisionHistory.push(entry);
    }
    this.data.missionBranchOutcomes[entry.missionId] = entry.branchOutcome ?? entry.flagValue;
    this.save();
  }

  public queueConsequence(id: string): void {
    if (
      !id ||
      this.data.triggeredConsequences.includes(id) ||
      this.data.pendingConsequences.includes(id)
    ) {
      return;
    }
    this.data.pendingConsequences.push(id);
    this.save();
  }

  public markConsequenceTriggered(id: string): boolean {
    if (!id || this.data.triggeredConsequences.includes(id)) return false;
    this.data.triggeredConsequences.push(id);
    this.data.pendingConsequences = this.data.pendingConsequences.filter((c) => c !== id);
    this.save();
    return true;
  }

  public setPathStates(unlockedPaths: string[], lockedPaths: string[]): void {
    const sameUnlocked =
      unlockedPaths.length === this.data.unlockedPaths.length &&
      unlockedPaths.every((p, idx) => this.data.unlockedPaths[idx] === p);
    const sameLocked =
      lockedPaths.length === this.data.lockedPaths.length &&
      lockedPaths.every((p, idx) => this.data.lockedPaths[idx] === p);
    if (sameUnlocked && sameLocked) return;
    this.data.unlockedPaths = [...unlockedPaths];
    this.data.lockedPaths = [...lockedPaths];
    this.save();
  }

  public setEndingOutcome(endingId: CampaignEndingId): void {
    if (this.data.endingOutcome === endingId) return;
    this.data.endingOutcome = endingId;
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
