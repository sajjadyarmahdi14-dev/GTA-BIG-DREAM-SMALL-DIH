import type * as THREE from 'three';
import type { SaveSystem } from '../core/SaveSystem.ts';
import { MissionMarkerMesh } from './MissionMarkerMesh.ts';
import { STORY_MISSIONS } from './MissionRegistry.ts';
import { applyMissionReward } from './MissionReward.ts';
import type {
  ActiveMissionSnapshot,
  MissionDecisionOption,
  MissionDecisionPrompt,
  MissionDefinition,
  MissionDialogueLine,
  MissionObjective,
  MissionRadarMarker,
  MissionState,
} from './MissionTypes.ts';
import { StoryProgression } from './StoryProgression.ts';

export interface MissionCallbacks {
  onShowMissionIntro: (mission: MissionDefinition) => void;
  onShowStageDialogue: (lines: MissionDialogueLine[], isCompletion: boolean) => void;
  onShowMissionDecision: (decision: MissionDecisionPrompt) => void;
  onTriggerEffect: (effect: 'trigger_ambush_wanted_2') => void;
  onMissionStarted: (mission: MissionDefinition) => void;
  onObjectiveUpdated: (mission: MissionDefinition, stage: MissionObjective) => void;
  onMissionCompleted: (mission: MissionDefinition, basePaid: number, bonusPaid: number) => void;
  onMissionFailed: (mission: MissionDefinition, reason: string) => void;
  onClearWanted: () => void;
  resolveNpcPosition?: (npcId: string) => { x: number; y: number; z: number } | null;
  resolveNearestVehiclePosition?: (
    px: number,
    pz: number,
  ) => { x: number; y: number; z: number; label: string } | null;
}

export interface NearbyMissionInteraction {
  kind: 'start_marker' | 'interact_spot';
  mission: MissionDefinition;
  promptText: string;
}

function getCompassLabel(dx: number, dz: number): string {
  // -Z = North, +X = East
  const angle = Math.atan2(dx, -dz); // 0 = N, +PI/2 = E
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((angle + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return dirs[idx];
}

export class MissionManager {
  private saveSystem: SaveSystem;
  private markerMesh: MissionMarkerMesh;
  private callbacks: MissionCallbacks;
  private progression = new StoryProgression(STORY_MISSIONS);

  private activeMission: MissionDefinition | null = null;
  private activeStageIndex = 0;
  private stageOptionalFailed = false;
  private stageWaitElapsed = 0;
  private earnedOptionalIds = new Set<string>();
  private optionalCashById = new Map<string, number>();
  private selectedDecision: {
    bonusCash: number;
    storyFlagKey: string;
    storyFlagValue: string;
  } | null = null;
  private pendingCompletionDialogue = false;
  private pendingDecisionPrompt: MissionDecisionPrompt | null = null;
  private failedRecentIds = new Set<string>();
  private lastWantedStatus: { evading: boolean; evadeProgress: number; wantedLevel: number } = {
    evading: false,
    evadeProgress: 0,
    wantedLevel: 0,
  };
  private markersDirty = true;

  constructor(scene: THREE.Scene, saveSystem: SaveSystem, callbacks: MissionCallbacks) {
    this.saveSystem = saveSystem;
    this.markerMesh = new MissionMarkerMesh(scene);
    this.callbacks = callbacks;
    this.syncMarkers();
  }

  public getMissionState(missionId: string): MissionState {
    return this.progression.getMissionState(
      missionId,
      this.activeMission?.id ?? null,
      this.failedRecentIds,
      this.saveSystem.get(),
    );
  }

  public getAllMissionStates(): Array<{ id: string; title: string; order: number; state: MissionState }> {
    return this.progression.getAllMissionStates(
      this.activeMission?.id ?? null,
      this.failedRecentIds,
      this.saveSystem.get(),
    );
  }

  public getAvailableMissionForNpc(npcId: string): MissionDefinition | null {
    return this.progression.getAvailableMissionForNpc(
      npcId,
      this.activeMission?.id ?? null,
      this.failedRecentIds,
      this.saveSystem.get(),
    );
  }

  public getNextStartableMission(): MissionDefinition | null {
    return this.progression.getNextStartableMission(
      this.activeMission?.id ?? null,
      this.failedRecentIds,
      this.saveSystem.get(),
    );
  }

  public getStorySummary(): string {
    return this.progression.getProgressSummary(this.saveSystem.get());
  }

  public getNextStarterInfo(
    playerX: number,
    playerZ: number,
  ): { mission: MissionDefinition; distanceMeters: number; compassDir: string | null } | null {
    const next = this.getNextStartableMission();
    if (!next) return null;
    const pos = this.resolveStarterPos(next);
    const dx = pos.x - playerX;
    const dz = pos.z - playerZ;
    const dist = Math.round(Math.hypot(dx, dz));
    return {
      mission: next,
      distanceMeters: dist,
      compassDir: dist > 2 ? getCompassLabel(dx, dz) : null,
    };
  }

  public getActiveMission(): MissionDefinition | null {
    return this.activeMission;
  }

  public getCurrentStage(): MissionObjective | null {
    if (!this.activeMission) return null;
    return this.activeMission.stages[this.activeStageIndex] ?? null;
  }

  public getActiveTalkObjectiveForNpc(npcId: string): {
    mission: MissionDefinition;
    stage: MissionObjective;
  } | null {
    const stage = this.getCurrentStage();
    if (!this.activeMission || !stage) return null;
    if (stage.kind === 'talk_npc' && stage.npcId === npcId) {
      return { mission: this.activeMission, stage };
    }
    return null;
  }

  public findNearbyInteraction(
    px: number,
    py: number,
    pz: number,
    inVehicle: boolean,
  ): NearbyMissionInteraction | null {
    if (inVehicle || this.pendingCompletionDialogue || this.pendingDecisionPrompt) return null;

    const stage = this.getCurrentStage();
    if (this.activeMission && stage && stage.kind === 'interact_spot' && stage.target) {
      const dy = Math.abs(py - stage.target.y);
      const d = Math.hypot(px - stage.target.x, pz - stage.target.z);
      if (dy <= 2.6 && d <= stage.target.radius) {
        return {
          kind: 'interact_spot',
          mission: this.activeMission,
          promptText: stage.interactPrompt ?? stage.target.label,
        };
      }
    }

    if (!this.activeMission) {
      const next = this.getNextStartableMission();
      if (next && next.starterKind === 'marker') {
        const dy = Math.abs(py - next.starterPosition.y);
        const d = Math.hypot(px - next.starterPosition.x, pz - next.starterPosition.z);
        if (dy <= 2.6 && d <= next.starterPosition.radius) {
          return {
            kind: 'start_marker',
            mission: next,
            promptText: `Start Mission: ${next.title}`,
          };
        }
      }
    }

    return null;
  }

  public startMission(missionId: string): boolean {
    if (this.activeMission) return false;
    const def = STORY_MISSIONS.find((m) => m.id === missionId);
    if (!def) return false;
    const st = this.getMissionState(missionId);
    if (st === 'Locked' || (st === 'Completed' && !def.replayable)) {
      return false;
    }

    this.failedRecentIds.delete(missionId);
    this.activeMission = def;
    this.activeStageIndex = 0;
    this.stageOptionalFailed = false;
    this.stageWaitElapsed = 0;
    this.earnedOptionalIds.clear();
    this.optionalCashById.clear();
    this.selectedDecision = null;
    this.pendingCompletionDialogue = false;
    this.pendingDecisionPrompt = null;
    this.markersDirty = true;

    this.saveSystem.setActiveMissionMarker(missionId);
    this.callbacks.onMissionStarted(def);

    if (def.introDialogues.length > 0) {
      this.callbacks.onShowStageDialogue(def.introDialogues, false);
    } else if (def.stages[0]?.dialogueOnStart?.length) {
      this.callbacks.onShowStageDialogue(def.stages[0].dialogueOnStart, false);
    }
    this.syncMarkers();
    return true;
  }

  public handleInteractTrigger(px: number, py: number, pz: number, inVehicle: boolean): boolean {
    const nearby = this.findNearbyInteraction(px, py, pz, inVehicle);
    if (!nearby) return false;

    if (nearby.kind === 'start_marker') {
      this.callbacks.onShowMissionIntro(nearby.mission);
      return true;
    }

    if (nearby.kind === 'interact_spot') {
      this.completeCurrentStage();
      return true;
    }

    return false;
  }

  public handleNpcTalkCompleted(npcId: string): boolean {
    if (this.pendingCompletionDialogue || this.pendingDecisionPrompt) return false;
    const match = this.getActiveTalkObjectiveForNpc(npcId);
    if (!match) return false;
    this.completeCurrentStage();
    return true;
  }

  public handleDecisionSelected(option: MissionDecisionOption): void {
    if (!this.activeMission || !this.pendingDecisionPrompt) return;
    this.pendingDecisionPrompt = null;
    this.selectedDecision = {
      bonusCash: option.bonusCash,
      storyFlagKey: option.storyFlagKey,
      storyFlagValue: option.storyFlagValue,
    };

    const isLastStage = this.activeStageIndex + 1 >= this.activeMission.stages.length;
    if (isLastStage) {
      if (option.replyDialogue.length > 0) {
        this.pendingCompletionDialogue = true;
        this.callbacks.onShowStageDialogue(option.replyDialogue, true);
      } else {
        this.finalizeMissionCompletion();
      }
      return;
    }

    this.advanceToNextStage(option.replyDialogue);
  }

  public handlePlayerWasted(): void {
    if (!this.activeMission) return;
    if (this.activeMission.failOnWasted) {
      this.failActiveMission('You were knocked out during the ambush.');
    }
  }

  public failActiveMission(reason: string): void {
    const m = this.activeMission;
    if (!m) return;
    const save = this.saveSystem.get();
    save.failedCounts[m.id] = (save.failedCounts[m.id] ?? 0) + 1;
    save.activeMissionAtExit = null;
    this.saveSystem.save();

    this.failedRecentIds.add(m.id);
    this.activeMission = null;
    this.activeStageIndex = 0;
    this.stageWaitElapsed = 0;
    this.pendingCompletionDialogue = false;
    this.pendingDecisionPrompt = null;
    this.selectedDecision = null;
    this.markersDirty = true;
    this.callbacks.onClearWanted();
    this.syncMarkers();
    this.callbacks.onMissionFailed(m, reason);
  }

  public resetAllProgress(): void {
    this.activeMission = null;
    this.activeStageIndex = 0;
    this.stageOptionalFailed = false;
    this.stageWaitElapsed = 0;
    this.earnedOptionalIds.clear();
    this.optionalCashById.clear();
    this.selectedDecision = null;
    this.pendingCompletionDialogue = false;
    this.pendingDecisionPrompt = null;
    this.failedRecentIds.clear();
    this.markersDirty = true;
    this.saveSystem.reset();
    this.syncMarkers();
  }

  private completeCurrentStage(): void {
    if (!this.activeMission || this.pendingCompletionDialogue || this.pendingDecisionPrompt) return;
    const stage = this.getCurrentStage();
    if (!stage) return;

    if (stage.optional && !this.stageOptionalFailed) {
      const save = this.saveSystem.get();
      const recorded = save.optionalCompleted[this.activeMission.id] ?? [];
      if (!recorded.includes(stage.optional.id) && !this.earnedOptionalIds.has(stage.optional.id)) {
        this.earnedOptionalIds.add(stage.optional.id);
        this.optionalCashById.set(stage.optional.id, stage.optional.bonusCash);
      }
    }

    if (stage.onEnterEffects) {
      for (const eff of stage.onEnterEffects) {
        this.callbacks.onTriggerEffect(eff);
      }
    }

    if (stage.decisionOnComplete) {
      this.pendingDecisionPrompt = stage.decisionOnComplete;
      this.callbacks.onShowMissionDecision(stage.decisionOnComplete);
      return;
    }

    const stageDialogue = stage.dialogueOnComplete;
    const isLastStage = this.activeStageIndex + 1 >= this.activeMission.stages.length;

    if (isLastStage) {
      if (this.activeMission.completionDialogues.length > 0) {
        this.pendingCompletionDialogue = true;
        this.callbacks.onShowStageDialogue(this.activeMission.completionDialogues, true);
      } else {
        this.finalizeMissionCompletion();
      }
      return;
    }

    this.advanceToNextStage(stageDialogue);
  }

  private advanceToNextStage(stageDialogue?: MissionDialogueLine[]): void {
    if (!this.activeMission) return;
    this.activeStageIndex += 1;
    this.stageOptionalFailed = false;
    this.stageWaitElapsed = 0;
    this.markersDirty = true;

    const nextStage = this.getCurrentStage();
    if (nextStage) {
      this.callbacks.onObjectiveUpdated(this.activeMission, nextStage);
    }
    const lines = stageDialogue && stageDialogue.length > 0
      ? stageDialogue
      : nextStage?.dialogueOnStart;
    if (lines && lines.length > 0) {
      this.callbacks.onShowStageDialogue(lines, false);
    }
    this.syncMarkers();
  }

  public handleDialogueClosed(): void {
    if (this.pendingCompletionDialogue && this.activeMission) {
      this.pendingCompletionDialogue = false;
      this.finalizeMissionCompletion();
    }
  }

  private finalizeMissionCompletion(): void {
    const m = this.activeMission;
    if (!m) return;

    const save = this.saveSystem.get();
    const payout = applyMissionReward(
      m,
      this.earnedOptionalIds,
      this.optionalCashById,
      this.selectedDecision,
      save,
    );
    save.activeMissionAtExit = null;
    this.saveSystem.save();

    this.activeMission = null;
    this.activeStageIndex = 0;
    this.stageWaitElapsed = 0;
    this.earnedOptionalIds.clear();
    this.optionalCashById.clear();
    this.selectedDecision = null;
    this.pendingDecisionPrompt = null;
    this.markersDirty = true;
    this.syncMarkers();

    this.callbacks.onMissionCompleted(m, payout.basePaid, payout.totalBonusPaid);
  }

  public update(
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerHealth: number,
    inVehicle: boolean,
    wantedStatus: { wantedLevel: number; evading: boolean; evadeProgress: number },
    dialogueOpen: boolean,
  ): void {
    this.lastWantedStatus = wantedStatus;
    this.markerMesh.update(dt);

    // Refresh moving NPC beacon coordinates only when target is an NPC, or on state transitions
    const stage = this.getCurrentStage();
    const nextStarter = !this.activeMission ? this.getNextStartableMission() : null;
    if (
      this.markersDirty ||
      stage?.kind === 'talk_npc' ||
      (nextStarter && nextStarter.starterKind === 'npc_or_marker')
    ) {
      this.syncMarkers();
    }

    const m = this.activeMission;
    if (!m || !stage || dialogueOpen || this.pendingCompletionDialogue || this.pendingDecisionPrompt) {
      return;
    }

    if (stage.optional && !this.stageOptionalFailed) {
      if (stage.optional.rule === 'no_wanted_during_stage' && wantedStatus.wantedLevel > 0) {
        this.stageOptionalFailed = true;
      } else if (stage.optional.rule === 'min_health_60' && playerHealth < 60) {
        this.stageOptionalFailed = true;
      }
    }

    if (stage.kind === 'enter_vehicle' && inVehicle) {
      this.completeCurrentStage();
      return;
    }

    if (stage.kind === 'escape_wanted' && wantedStatus.wantedLevel === 0) {
      this.completeCurrentStage();
      return;
    }

    if (stage.kind === 'wait_timer') {
      this.stageWaitElapsed += dt;
      if (this.stageWaitElapsed >= (stage.waitSeconds ?? 3)) {
        this.completeCurrentStage();
      }
      return;
    }

    if (stage.kind === 'drive_to_location' && stage.target) {
      const dist = Math.hypot(playerX - stage.target.x, playerZ - stage.target.z);
      if (dist <= stage.target.radius && (inVehicle || dist <= 5.0)) {
        this.completeCurrentStage();
        return;
      }
    }

    if (stage.kind === 'reach_location' && stage.target) {
      const dist = Math.hypot(playerX - stage.target.x, playerZ - stage.target.z);
      const dy = Math.abs(playerY - stage.target.y);
      if (dist <= stage.target.radius && dy <= 2.6) {
        this.completeCurrentStage();
      }
    }
  }

  private resolveStarterPos(mission: MissionDefinition): { x: number; y: number; z: number } {
    if (mission.starterKind === 'npc_or_marker' && mission.starterNpcId && this.callbacks.resolveNpcPosition) {
      const live = this.callbacks.resolveNpcPosition(mission.starterNpcId);
      if (live) {
        return { x: live.x, y: live.y - 0.86, z: live.z };
      }
    }
    return mission.starterPosition;
  }

  private syncMarkers(): void {
    this.markersDirty = false;
    const stage = this.getCurrentStage();
    if (this.activeMission && stage) {
      this.markerMesh.setStartMarker(null);
      if (stage.kind === 'talk_npc' && stage.npcId && this.callbacks.resolveNpcPosition) {
        const live = this.callbacks.resolveNpcPosition(stage.npcId);
        if (live) {
          this.markerMesh.setObjectiveMarker(
            { x: live.x, y: live.y - 0.86, z: live.z },
            { overheadOnly: true },
          );
          return;
        }
      }
      if (
        stage.target &&
        (stage.kind === 'reach_location' ||
          stage.kind === 'drive_to_location' ||
          stage.kind === 'interact_spot')
      ) {
        this.markerMesh.setObjectiveMarker(stage.target, {
          overheadOnly: false,
          showProp: stage.kind === 'interact_spot',
        });
      } else {
        this.markerMesh.setObjectiveMarker(null);
      }
      return;
    }

    this.markerMesh.setObjectiveMarker(null);
    const next = this.getNextStartableMission();
    if (!next) {
      this.markerMesh.setStartMarker(null);
      return;
    }
    const starterPos = this.resolveStarterPos(next);
    this.markerMesh.setStartMarker(starterPos, next.starterKind === 'npc_or_marker');
  }

  private resolveStageTarget(
    stage: MissionObjective,
    playerX: number,
    playerZ: number,
  ): { x: number; y: number; z: number; label: string } | null {
    if (stage.kind === 'talk_npc' && stage.npcId && this.callbacks.resolveNpcPosition) {
      const live = this.callbacks.resolveNpcPosition(stage.npcId);
      if (live) {
        return {
          x: live.x,
          y: live.y,
          z: live.z,
          label: stage.target?.label ?? stage.label,
        };
      }
    }
    if (stage.kind === 'enter_vehicle' && this.callbacks.resolveNearestVehiclePosition) {
      const nearest = this.callbacks.resolveNearestVehiclePosition(playerX, playerZ);
      if (nearest) {
        return nearest;
      }
    }
    if (!stage.target) return null;
    return {
      x: stage.target.x,
      y: stage.target.y,
      z: stage.target.z,
      label: stage.target.label,
    };
  }

  public getSnapshot(playerX: number, playerZ: number): ActiveMissionSnapshot | null {
    if (!this.activeMission) return null;
    const stage = this.getCurrentStage();
    if (!stage) return null;

    const target = this.resolveStageTarget(stage, playerX, playerZ);
    const dist = target ? Math.round(Math.hypot(playerX - target.x, playerZ - target.z)) : null;
    const compassDir =
      target && dist !== null && dist > 2
        ? getCompassLabel(target.x - playerX, target.z - playerZ)
        : null;

    let progressText: string | null = null;
    if (stage.kind === 'escape_wanted') {
      if (this.lastWantedStatus.wantedLevel === 0) {
        progressText = 'Wanted Cleared';
      } else if (this.lastWantedStatus.evading) {
        progressText = `Evading Police • ${Math.round(this.lastWantedStatus.evadeProgress * 100)}%`;
      } else {
        progressText = 'Pursuit Active • Break Line of Sight';
      }
    } else if (stage.kind === 'wait_timer') {
      const rem = Math.max(0, Math.ceil((stage.waitSeconds ?? 3) - this.stageWaitElapsed));
      progressText = `Hold Position • ${rem}s`;
    }

    return {
      missionId: this.activeMission.id,
      title: this.activeMission.title,
      stageIndex: this.activeStageIndex,
      stageCount: this.activeMission.stages.length,
      objectiveLabel: stage.label,
      objectiveKind: stage.kind,
      progressText,
      optionalLabel: stage.optional ? stage.optional.label : null,
      optionalActive: Boolean(stage.optional),
      optionalFailed: this.stageOptionalFailed,
      distanceMeters: dist,
      compassDir,
      waypoint: target
        ? { x: target.x, y: target.y, z: target.z, label: target.label, color: '#34d890' }
        : null,
    };
  }

  public getRadarMarker(playerX: number, playerZ: number): MissionRadarMarker | null {
    const stage = this.getCurrentStage();
    if (this.activeMission && stage) {
      const target = this.resolveStageTarget(stage, playerX, playerZ);
      if (target) {
        return {
          x: target.x,
          z: target.z,
          label: stage.kind === 'enter_vehicle' ? 'C' : '★',
          color:
            stage.kind === 'talk_npc'
              ? '#f7c252'
              : stage.kind === 'enter_vehicle'
                ? '#58c0ff'
                : '#34d890',
          isObjective: true,
        };
      }
    }

    const next = this.getNextStartableMission();
    if (next) {
      const pos = this.resolveStarterPos(next);
      return {
        x: pos.x,
        z: pos.z,
        label: String(next.order),
        color: '#f2a93b',
        isObjective: false,
      };
    }
    return null;
  }

  public dispose(scene: THREE.Scene): void {
    this.markerMesh.dispose(scene);
  }
}
