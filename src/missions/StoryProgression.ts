import type { SaveDataV1 } from '../core/SaveSystem.ts';
import type { MissionDefinition, MissionState } from './MissionTypes.ts';

export class StoryProgression {
  private missions: readonly MissionDefinition[];

  constructor(missions: readonly MissionDefinition[]) {
    this.missions = missions;
  }

  public getMissionState(
    missionId: string,
    activeMissionId: string | null,
    failedRecentIds: ReadonlySet<string>,
    save: SaveDataV1,
  ): MissionState {
    if (activeMissionId === missionId) return 'Active';
    if (save.completedMissions.includes(missionId)) return 'Completed';
    if (failedRecentIds.has(missionId)) return 'Failed';

    const def = this.missions.find((m) => m.id === missionId);
    if (!def) return 'Locked';
    const unlocked = def.prerequisites.every((p) => save.completedMissions.includes(p));
    return unlocked ? 'Available' : 'Locked';
  }

  public getAllMissionStates(
    activeMissionId: string | null,
    failedRecentIds: ReadonlySet<string>,
    save: SaveDataV1,
  ): Array<{ id: string; title: string; order: number; state: MissionState }> {
    return this.missions.map((m) => ({
      id: m.id,
      title: m.title,
      order: m.order,
      state: this.getMissionState(m.id, activeMissionId, failedRecentIds, save),
    }));
  }

  public getAvailableMissionForNpc(
    npcId: string,
    activeMissionId: string | null,
    failedRecentIds: ReadonlySet<string>,
    save: SaveDataV1,
  ): MissionDefinition | null {
    if (activeMissionId) return null;
    for (const m of this.missions) {
      if (m.starterNpcId !== npcId) continue;
      const st = this.getMissionState(m.id, activeMissionId, failedRecentIds, save);
      if (st === 'Available' || st === 'Failed') return m;
    }
    return null;
  }

  public getNextStartableMission(
    activeMissionId: string | null,
    failedRecentIds: ReadonlySet<string>,
    save: SaveDataV1,
  ): MissionDefinition | null {
    if (activeMissionId) return null;
    for (const m of this.missions) {
      const st = this.getMissionState(m.id, activeMissionId, failedRecentIds, save);
      if (st === 'Available' || st === 'Failed') return m;
    }
    return null;
  }

  public getProgressSummary(save: SaveDataV1): string {
    const done = save.completedMissions.length;
    const total = this.missions.length;
    const verdict = save.storyFlags.m3_mersad_verdict;
    const arcTag =
      done >= total
        ? verdict === 'exposed'
          ? 'Chapter 3 Complete (Mersad Exposed)'
          : verdict === 'covered'
            ? 'Chapter 3 Complete (Covered for Mersad)'
            : 'Chapter 3 Complete'
        : `Chapter ${done + 1} of ${total}`;
    return `${arcTag} • ${done}/${total} Missions • Earned $${save.stats.totalEarned.toLocaleString()}`;
  }
}
