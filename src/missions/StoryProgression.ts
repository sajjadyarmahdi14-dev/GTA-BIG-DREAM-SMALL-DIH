import type { SaveData, SaveSystem } from '../core/SaveSystem.ts';
import {
  evaluateStoryCondition,
  formatStanceLabel,
  type NarrativeSaveSlice,
} from './ConsequenceSystem.ts';
import type { MissionDefinition, MissionState } from './MissionTypes.ts';

export class StoryProgression {
  private missions: readonly MissionDefinition[];

  constructor(missions: readonly MissionDefinition[]) {
    this.missions = missions;
  }

  private toSlice(save: SaveData): NarrativeSaveSlice {
    return {
      storyFlags: save.storyFlags,
      completedMissions: save.completedMissions,
      relationships: save.relationships,
      missionBranchOutcomes: save.missionBranchOutcomes,
    };
  }

  public isLockedByChoice(def: MissionDefinition, save: SaveData): boolean {
    if (!def.lockCondition) return false;
    if (save.completedMissions.includes(def.id)) return false;
    return evaluateStoryCondition(def.lockCondition, this.toSlice(save));
  }

  public getMissionState(
    missionId: string,
    activeMissionId: string | null,
    failedRecentIds: ReadonlySet<string>,
    save: SaveData,
  ): MissionState {
    if (activeMissionId === missionId) return 'Active';
    if (save.completedMissions.includes(missionId)) return 'Completed';
    if (failedRecentIds.has(missionId)) return 'Failed';

    const def = this.missions.find((m) => m.id === missionId);
    if (!def) return 'Locked';
    if (this.isLockedByChoice(def, save)) return 'Locked';

    const prereqsMet = def.prerequisites.every((p) => save.completedMissions.includes(p));
    if (!prereqsMet) return 'Locked';

    if (def.unlockCondition && !evaluateStoryCondition(def.unlockCondition, this.toSlice(save))) {
      return 'Locked';
    }
    return 'Available';
  }

  public getAllMissionStates(
    activeMissionId: string | null,
    failedRecentIds: ReadonlySet<string>,
    save: SaveData,
  ): Array<{
    id: string;
    title: string;
    order: number;
    state: MissionState;
    isOptionalBranch: boolean;
    lockedByChoice: boolean;
    lockedReason?: string;
  }> {
    return this.missions.map((m) => {
      const state = this.getMissionState(m.id, activeMissionId, failedRecentIds, save);
      const lockedByChoice = state === 'Locked' && this.isLockedByChoice(m, save);
      return {
        id: m.id,
        title: m.title,
        order: m.order,
        state,
        isOptionalBranch: Boolean(m.isOptionalBranch),
        lockedByChoice,
        lockedReason: lockedByChoice ? m.lockedReason : undefined,
      };
    });
  }

  public syncBranchPathStates(saveSystem: SaveSystem, activeMissionId: string | null, failedRecentIds: ReadonlySet<string>): void {
    const save = saveSystem.get();
    const unlocked: string[] = [];
    const locked: string[] = [];
    for (const m of this.missions) {
      if (!m.isOptionalBranch) continue;
      const st = this.getMissionState(m.id, activeMissionId, failedRecentIds, save);
      if (st === 'Available' || st === 'Active' || st === 'Failed' || st === 'Completed') {
        unlocked.push(m.id);
      } else if (this.isLockedByChoice(m, save)) {
        locked.push(m.id);
      }
    }
    saveSystem.setPathStates(unlocked, locked);
  }

  public getAvailableMissionForNpc(
    npcId: string,
    activeMissionId: string | null,
    failedRecentIds: ReadonlySet<string>,
    save: SaveData,
  ): MissionDefinition | null {
    if (activeMissionId) return null;
    // Prioritize main story missions on shared NPCs first; fall back to available optional branch missions
    for (const m of this.missions) {
      if (m.isOptionalBranch || m.starterNpcId !== npcId) continue;
      const st = this.getMissionState(m.id, activeMissionId, failedRecentIds, save);
      if (st === 'Available' || st === 'Failed') return m;
    }
    for (const m of this.missions) {
      if (!m.isOptionalBranch || m.starterNpcId !== npcId) continue;
      const st = this.getMissionState(m.id, activeMissionId, failedRecentIds, save);
      if (st === 'Available' || st === 'Failed') return m;
    }
    return null;
  }

  public getNextStartableMission(
    activeMissionId: string | null,
    failedRecentIds: ReadonlySet<string>,
    save: SaveData,
  ): MissionDefinition | null {
    if (activeMissionId) return null;
    // Guide world marker toward next main campaign episode first, then any open branch op
    for (const m of this.missions) {
      if (m.isOptionalBranch) continue;
      const st = this.getMissionState(m.id, activeMissionId, failedRecentIds, save);
      if (st === 'Available' || st === 'Failed') return m;
    }
    for (const m of this.missions) {
      if (!m.isOptionalBranch) continue;
      const st = this.getMissionState(m.id, activeMissionId, failedRecentIds, save);
      if (st === 'Available' || st === 'Failed') return m;
    }
    return null;
  }

  public getMainMissionCounts(save: SaveData): { done: number; total: number } {
    const main = this.missions.filter((m) => !m.isOptionalBranch);
    const done = main.filter((m) => save.completedMissions.includes(m.id)).length;
    return { done, total: main.length };
  }

  public getProgressSummary(save: SaveData): string {
    const { done, total } = this.getMainMissionCounts(save);
    const ending = save.endingOutcome;
    const arcTag =
      done >= total
        ? ending === 'burned_bridges'
          ? 'Campaign Complete (Fractured Crown)'
          : ending === 'clean_slate'
            ? 'Campaign Complete (Clean Slate)'
            : ending === 'street_kings'
              ? 'Campaign Complete (Street Kings)'
              : 'Campaign Complete'
        : done >= 3
          ? `Act II • Episode ${done + 1}/${total}`
          : `Act I • Episode ${done + 1}/${total}`;
    const branchDone = this.missions.filter(
      (m) => m.isOptionalBranch && save.completedMissions.includes(m.id),
    ).length;
    const branchStr = branchDone > 0 ? ` (+${branchDone} Side Op)` : '';
    return `${arcTag} • ${done}/${total} Missions${branchStr} • Earned $${save.stats.totalEarned.toLocaleString()}`;
  }

  public getConsequenceLedgerSummary(save: SaveData): string {
    const r = save.relationships;
    const crew = `Crew — Amir: ${formatStanceLabel(r.amir.stance)} | Mersad: ${formatStanceLabel(r.mersad.stance)} | Sajjad: ${formatStanceLabel(r.sajjad.stance)}`;
    const choicesCount = save.decisionHistory.length;
    const unlockedNames = save.unlockedPaths
      .map((id) => this.missions.find((m) => m.id === id)?.title ?? id)
      .filter(Boolean);
    const lockedNames = save.lockedPaths
      .map((id) => this.missions.find((m) => m.id === id)?.title ?? id)
      .filter(Boolean);
    const pathParts: string[] = [];
    if (unlockedNames.length > 0) pathParts.push(`Unlocked Ops: ${unlockedNames.join(', ')}`);
    if (lockedNames.length > 0) pathParts.push(`Locked Out: ${lockedNames.join(', ')}`);
    const pathsLine = pathParts.length > 0 ? pathParts.join(' • ') : 'No branch ops unlocked yet';
    return `${crew}\nChoices Recorded: ${choicesCount} • Delayed Consequences Fired: ${save.triggeredConsequences.length}\n${pathsLine}`;
  }
}
