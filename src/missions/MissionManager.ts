import type * as THREE from 'three';
import type { SaveSystem } from '../core/SaveSystem.ts';
import type { InteriorId } from '../interiors/InteriorTypes.ts';
import type { VehicleKind } from '../vehicles/VehicleTypes.ts';
import {
  applyRelationshipDelta,
  createDefaultRelationships,
  DELAYED_CONSEQUENCES,
  evaluateCampaignEnding,
  evaluateStoryCondition,
  type CampaignEndingEvaluation,
  type NarrativeSaveSlice,
} from './ConsequenceSystem.ts';
import { MissionMarkerMesh } from './MissionMarkerMesh.ts';
import { STORY_MISSIONS } from './MissionRegistry.ts';
import { applyMissionReward, type PendingDecisionRecord } from './MissionReward.ts';
import type {
  ActiveMissionSnapshot,
  MissionCinematicSpec,
  MissionDecisionOption,
  MissionDecisionPrompt,
  MissionDefinition,
  MissionDialogueLine,
  MissionEffectKind,
  MissionHostileSpawnSpec,
  MissionObjective,
  MissionRadarMarker,
  MissionState,
  StoryConditionSpec,
} from './MissionTypes.ts';
import { StoryProgression } from './StoryProgression.ts';

export interface MissionCallbacks {
  onShowMissionIntro: (mission: MissionDefinition) => void;
  onShowStageDialogue: (lines: MissionDialogueLine[], isCompletion: boolean) => void;
  onShowMissionDecision: (decision: MissionDecisionPrompt) => void;
  onShowCinematic?: (card: MissionCinematicSpec, onDone?: () => void) => void;
  onTriggerEffect: (effect: MissionEffectKind) => void;
  onSpawnMissionHostile?: (spec: MissionHostileSpawnSpec) => void;
  onClearMissionActors?: () => void;
  isNpcAlive?: (npcId: string) => boolean;
  onMissionStarted: (mission: MissionDefinition) => void;
  onObjectiveUpdated: (mission: MissionDefinition, stage: MissionObjective) => void;
  onMissionCompleted: (mission: MissionDefinition, basePaid: number, bonusPaid: number) => void;
  onMissionFailed: (mission: MissionDefinition, reason: string) => void;
  onSpendCash?: (amount: number) => boolean;
  onRefundCash?: (amount: number) => void;
  onConsequenceTriggered?: (title: string, detail: string) => void;
  onEndingResolved?: (ending: CampaignEndingEvaluation) => void;
  onClearWanted: () => void;
  onReturnSpecialNpcsHome?: () => void;
  getActiveVehicleKind?: () => VehicleKind | null;
  resolveNpcPosition?: (npcId: string) => { x: number; y: number; z: number } | null;
  resolveInteriorNpcPosition?: (npcId: string) => { x: number; y: number; z: number } | null;
  resolveInteriorDoorPosition?: (
    interiorId: InteriorId,
  ) => { x: number; y: number; z: number; label: string } | null;
  resolveExitDoorPosition?: () => { x: number; y: number; z: number; label: string } | null;
  resolveNearestVehiclePosition?: (
    px: number,
    pz: number,
    kind?: VehicleKind,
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
  private stageTimeRemaining: number | null = null;
  private activeHostileIds: string[] = [];
  private activeHostileTotal = 0;
  private earnedOptionalIds = new Set<string>();
  private optionalCashById = new Map<string, number>();
  private pendingDecisions: PendingDecisionRecord[] = [];
  private pendingSpentCash = 0;
  private pendingStoryFlags: Record<string, string> = {};
  private pendingTriggeredConsequences: string[] = [];
  private pendingEndingEvaluation: CampaignEndingEvaluation | null = null;
  private missionRecruitedCompanion = false;
  private pendingCompletionDialogue = false;
  private pendingDecisionPrompt: MissionDecisionPrompt | null = null;
  private failedRecentIds = new Set<string>();
  private lastWantedStatus: { evading: boolean; evadeProgress: number; wantedLevel: number } = {
    evading: false,
    evadeProgress: 0,
    wantedLevel: 0,
  };
  private lastInteriorId: InteriorId | null = null;
  private markersDirty = true;

  constructor(scene: THREE.Scene, saveSystem: SaveSystem, callbacks: MissionCallbacks) {
    this.saveSystem = saveSystem;
    this.markerMesh = new MissionMarkerMesh(scene);
    this.callbacks = callbacks;
    this.progression.syncBranchPathStates(this.saveSystem, null, this.failedRecentIds);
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

  public getAllMissionStates(): Array<{
    id: string;
    title: string;
    order: number;
    state: MissionState;
    isOptionalBranch: boolean;
    lockedByChoice: boolean;
    lockedReason?: string;
  }> {
    return this.progression.getAllMissionStates(
      this.activeMission?.id ?? null,
      this.failedRecentIds,
      this.saveSystem.get(),
    );
  }

  public getMainMissionCounts(): { done: number; total: number } {
    return this.progression.getMainMissionCounts(this.saveSystem.get());
  }

  public getConsequenceLedgerSummary(): string {
    return this.progression.getConsequenceLedgerSummary(this.saveSystem.get());
  }

  public getAvailableBranchMissions(): MissionDefinition[] {
    const save = this.saveSystem.get();
    return STORY_MISSIONS.filter(
      (m) =>
        Boolean(m.isOptionalBranch) &&
        this.progression.getMissionState(m.id, this.activeMission?.id ?? null, this.failedRecentIds, save) === 'Available',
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
  ): { mission: MissionDefinition; distanceMeters: number; compassDir: string | null; isFailed: boolean } | null {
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
      isFailed: this.failedRecentIds.has(next.id),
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
    if ((stage.kind === 'talk_npc' || stage.kind === 'talk_interior_npc') && stage.npcId === npcId) {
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
      if (dy <= 2.8 && d <= stage.target.radius) {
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
    this.stageTimeRemaining = null;
    this.activeHostileIds = [];
    this.activeHostileTotal = 0;
    this.earnedOptionalIds.clear();
    this.optionalCashById.clear();
    this.pendingDecisions = [];
    this.pendingSpentCash = 0;
    this.pendingStoryFlags = {};
    this.pendingTriggeredConsequences = [];
    this.pendingEndingEvaluation = null;
    this.missionRecruitedCompanion = false;
    this.pendingCompletionDialogue = false;
    this.pendingDecisionPrompt = null;
    this.markersDirty = true;

    this.saveSystem.setActiveMissionMarker(missionId);
    this.callbacks.onMissionStarted(def);

    const slice = this.getEffectiveNarrativeSlice();
    const firstIdx = this.findNextEligibleStageIndex(def, 0, slice);
    this.activeStageIndex = firstIdx >= 0 ? firstIdx : 0;
    const firstStage = def.stages[this.activeStageIndex];

    const missionConseqLines = this.evaluateDelayedConsequences('mission_start', def.id);
    const stageConseqLines = firstStage
      ? this.evaluateDelayedConsequences('stage_start', firstStage.id)
      : [];
    const stageStartLines = this.pickStageStartDialogue(firstStage, []);
    const startLines = [
      ...def.introDialogues,
      ...missionConseqLines,
      ...stageConseqLines,
      ...stageStartLines,
    ];
    this.setupStageState(firstStage, startLines, def.introCinematic ?? firstStage?.cinematicCard);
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
    const stage = this.getCurrentStage();
    if (!this.activeMission || !stage || stage.kind !== 'talk_npc' || stage.npcId !== npcId) {
      return false;
    }
    this.completeCurrentStage();
    return true;
  }

  public handleInteriorNpcTalk(npcId: string): boolean {
    if (this.pendingCompletionDialogue || this.pendingDecisionPrompt) return false;
    const stage = this.getCurrentStage();
    if (!this.activeMission || !stage || stage.kind !== 'talk_interior_npc' || stage.npcId !== npcId) {
      return false;
    }
    this.completeCurrentStage();
    return true;
  }

  public handleInteriorActivity(activityKind: 'workout' | 'dance' | 'shop'): boolean {
    if (this.pendingCompletionDialogue || this.pendingDecisionPrompt) return false;
    const stage = this.getCurrentStage();
    if (!this.activeMission || !stage || stage.kind !== 'interior_activity') return false;
    if (stage.activityKind && stage.activityKind !== activityKind) return false;
    this.completeCurrentStage();
    return true;
  }

  public handleDecisionSelected(option: MissionDecisionOption): void {
    if (!this.activeMission || !this.pendingDecisionPrompt) return;
    const promptId = this.pendingDecisionPrompt.id ?? `${this.activeMission.id}_dec_${this.activeStageIndex}`;
    this.pendingDecisionPrompt = null;

    if (option.spendCash && option.spendCash > 0) {
      if (this.callbacks.onSpendCash?.(option.spendCash)) {
        this.pendingSpentCash += option.spendCash;
      }
    }

    this.pendingDecisions.push({
      decisionId: promptId,
      optionId: option.id,
      bonusCash: option.bonusCash,
      storyFlagKey: option.storyFlagKey,
      storyFlagValue: option.storyFlagValue,
      branchOutcome: option.branchOutcome ?? option.storyFlagValue,
      relationships: option.relationships,
      scheduleConsequences: option.scheduleConsequences,
    });
    this.pendingStoryFlags[option.storyFlagKey] = option.storyFlagValue;

    let replyLines = option.replyDialogue;
    if (
      this.activeMission.id === 'm12_big_dream_real_city' &&
      option.storyFlagKey === 'm12_ending_choice'
    ) {
      const endingEval = evaluateCampaignEnding(
        this.getEffectiveNarrativeSlice(),
        option.storyFlagValue,
      );
      this.pendingEndingEvaluation = endingEval;
      replyLines = endingEval.finalDialogue;
    }

    const slice = this.getEffectiveNarrativeSlice();
    const nextIdx = this.findNextEligibleStageIndex(
      this.activeMission,
      this.activeStageIndex + 1,
      slice,
    );
    if (nextIdx === -1) {
      if (replyLines.length > 0) {
        this.pendingCompletionDialogue = true;
        this.callbacks.onShowStageDialogue(replyLines, true);
      } else {
        this.finalizeMissionCompletion();
      }
      return;
    }

    this.advanceToNextStage(replyLines);
  }

  public handlePlayerWasted(): void {
    if (!this.activeMission) return;
    if (this.activeMission.failOnWasted) {
      this.failActiveMission('You were knocked out during the mission.');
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
    this.stageTimeRemaining = null;
    this.activeHostileIds = [];
    this.activeHostileTotal = 0;
    if (this.pendingSpentCash > 0) {
      this.callbacks.onRefundCash?.(this.pendingSpentCash);
      this.pendingSpentCash = 0;
    }
    this.pendingCompletionDialogue = false;
    this.pendingDecisionPrompt = null;
    this.pendingDecisions = [];
    this.pendingStoryFlags = {};
    this.pendingTriggeredConsequences = [];
    this.pendingEndingEvaluation = null;
    if (this.missionRecruitedCompanion) {
      this.missionRecruitedCompanion = false;
      this.callbacks.onTriggerEffect('dismiss_companion');
    }
    this.markersDirty = true;
    this.callbacks.onClearMissionActors?.();
    this.callbacks.onClearWanted();
    this.callbacks.onReturnSpecialNpcsHome?.();
    this.progression.syncBranchPathStates(this.saveSystem, null, this.failedRecentIds);
    this.syncMarkers();
    this.callbacks.onMissionFailed(m, reason);
  }

  public resetAllProgress(): void {
    this.activeMission = null;
    this.activeStageIndex = 0;
    this.stageOptionalFailed = false;
    this.stageWaitElapsed = 0;
    this.stageTimeRemaining = null;
    this.activeHostileIds = [];
    this.activeHostileTotal = 0;
    this.pendingDecisions = [];
    this.pendingSpentCash = 0;
    this.pendingStoryFlags = {};
    this.pendingTriggeredConsequences = [];
    this.pendingEndingEvaluation = null;
    this.missionRecruitedCompanion = false;
    this.pendingCompletionDialogue = false;
    this.pendingDecisionPrompt = null;
    this.earnedOptionalIds.clear();
    this.optionalCashById.clear();
    this.failedRecentIds.clear();
    this.markersDirty = true;
    this.callbacks.onClearMissionActors?.();
    this.saveSystem.reset();
    this.progression.syncBranchPathStates(this.saveSystem, null, this.failedRecentIds);
    this.callbacks.onReturnSpecialNpcsHome?.();
    this.syncMarkers();
  }

  private getEffectiveStoryFlags(): Record<string, string> {
    return {
      ...this.saveSystem.get().storyFlags,
      ...this.pendingStoryFlags,
    };
  }

  private getEffectiveNarrativeSlice(): NarrativeSaveSlice {
    const save = this.saveSystem.get();
    const relClone = createDefaultRelationships();
    for (const k of ['amir', 'mersad', 'sajjad'] as const) {
      relClone[k] = { ...save.relationships[k] };
    }
    for (const dec of this.pendingDecisions) {
      if (dec.relationships) {
        applyRelationshipDelta(relClone, dec.relationships);
      }
    }
    return {
      storyFlags: this.getEffectiveStoryFlags(),
      completedMissions: save.completedMissions,
      relationships: relClone,
      missionBranchOutcomes: save.missionBranchOutcomes,
    };
  }

  private matchesStageEntryCondition(
    entry: { flagKey?: string; flagValue?: string; condition?: StoryConditionSpec },
    slice: NarrativeSaveSlice,
  ): boolean {
    if (entry.condition) {
      return evaluateStoryCondition(entry.condition, slice);
    }
    if (entry.flagKey && entry.flagValue !== undefined) {
      return slice.storyFlags[entry.flagKey] === entry.flagValue;
    }
    return false;
  }

  private isStageEligible(stage: MissionObjective, slice: NarrativeSaveSlice): boolean {
    if (stage.activeCondition && !evaluateStoryCondition(stage.activeCondition, slice)) {
      return false;
    }
    if (stage.skipIfCondition && evaluateStoryCondition(stage.skipIfCondition, slice)) {
      return false;
    }
    return true;
  }

  private findNextEligibleStageIndex(
    mission: MissionDefinition,
    startIdx: number,
    slice: NarrativeSaveSlice,
  ): number {
    for (let i = startIdx; i < mission.stages.length; i++) {
      if (this.isStageEligible(mission.stages[i], slice)) return i;
    }
    return -1;
  }

  private evaluateDelayedConsequences(
    triggerPoint: 'mission_start' | 'stage_start',
    targetId: string,
  ): MissionDialogueLine[] {
    const save = this.saveSystem.get();
    const slice = this.getEffectiveNarrativeSlice();
    const lines: MissionDialogueLine[] = [];
    for (const conseq of DELAYED_CONSEQUENCES) {
      if (conseq.triggerPoint !== triggerPoint || conseq.targetId !== targetId) continue;
      if (
        save.triggeredConsequences.includes(conseq.id) ||
        this.pendingTriggeredConsequences.includes(conseq.id)
      ) {
        continue;
      }
      if (!evaluateStoryCondition(conseq.condition, slice)) continue;
      this.pendingTriggeredConsequences.push(conseq.id);
      this.callbacks.onConsequenceTriggered?.(conseq.toastTitle, conseq.toastText);
      if (conseq.dialogueLines && conseq.dialogueLines.length > 0) {
        lines.push(...conseq.dialogueLines);
      }
    }
    return lines;
  }

  private pickStageStartDialogue(
    stage: MissionObjective | undefined,
    fallback: MissionDialogueLine[] = [],
  ): MissionDialogueLine[] {
    if (!stage) return fallback;
    const slice = this.getEffectiveNarrativeSlice();
    if (stage.conditionalDialogueOnStart) {
      for (const cond of stage.conditionalDialogueOnStart) {
        if (this.matchesStageEntryCondition(cond, slice) && cond.lines.length > 0) {
          return cond.lines;
        }
      }
    }
    if (stage.dialogueOnStart && stage.dialogueOnStart.length > 0) {
      return stage.dialogueOnStart;
    }
    return fallback;
  }

  private setupStageState(
    stage: MissionObjective | undefined,
    dialogueLines?: MissionDialogueLine[],
    cinematic?: MissionCinematicSpec,
  ): void {
    this.callbacks.onClearMissionActors?.();
    this.activeHostileIds = [];
    this.activeHostileTotal = 0;
    this.stageTimeRemaining = null;

    if (!stage) {
      if (dialogueLines && dialogueLines.length > 0) {
        this.callbacks.onShowStageDialogue(dialogueLines, false);
      }
      return;
    }

    const flags = this.getEffectiveStoryFlags();
    const slice = this.getEffectiveNarrativeSlice();

    if (stage.recruitCompanion) {
      this.missionRecruitedCompanion = true;
      this.callbacks.onTriggerEffect(`recruit_${stage.recruitCompanion}`);
    }
    if (stage.onStartEffects) {
      for (const eff of stage.onStartEffects) {
        if (eff.startsWith('recruit_')) this.missionRecruitedCompanion = true;
        else if (eff === 'dismiss_companion') this.missionRecruitedCompanion = false;
        this.callbacks.onTriggerEffect(eff);
      }
    }
    if (stage.conditionalStartEffects) {
      for (const cond of stage.conditionalStartEffects) {
        if (this.matchesStageEntryCondition(cond, slice)) {
          if (cond.effect.startsWith('recruit_')) this.missionRecruitedCompanion = true;
          else if (cond.effect === 'dismiss_companion') this.missionRecruitedCompanion = false;
          this.callbacks.onTriggerEffect(cond.effect);
        }
      }
    }

    if (typeof stage.timeLimitSeconds === 'number' && stage.timeLimitSeconds > 0) {
      let limit = stage.timeLimitSeconds;
      if (
        stage.conditionalTimerBonusFlag &&
        flags[stage.conditionalTimerBonusFlag.key] === stage.conditionalTimerBonusFlag.value
      ) {
        limit += stage.conditionalTimerBonusFlag.bonusSeconds;
      }
      this.stageTimeRemaining = limit;
    }

    if (this.callbacks.onSpawnMissionHostile) {
      if (stage.hostiles && stage.hostiles.length > 0) {
        for (const h of stage.hostiles) {
          if (
            h.optionalTrimIfFlag &&
            flags[h.optionalTrimIfFlag.key] === h.optionalTrimIfFlag.value
          ) {
            continue;
          }
          this.callbacks.onSpawnMissionHostile(h);
          this.activeHostileIds.push(h.id);
        }
      }
      if (stage.conditionalSpawnHostiles) {
        for (const extra of stage.conditionalSpawnHostiles) {
          if (!evaluateStoryCondition(extra.condition, slice)) continue;
          for (const h of extra.hostiles) {
            if (this.activeHostileIds.includes(h.id)) continue;
            this.callbacks.onSpawnMissionHostile(h);
            this.activeHostileIds.push(h.id);
          }
        }
      }
      this.activeHostileTotal = this.activeHostileIds.length;
    }

    const showLines = () => {
      if (dialogueLines && dialogueLines.length > 0) {
        this.callbacks.onShowStageDialogue(dialogueLines, false);
      }
    };

    if (cinematic && this.callbacks.onShowCinematic) {
      this.callbacks.onShowCinematic(cinematic, showLines);
    } else {
      showLines();
    }
  }

  private completeCurrentStage(): void {
    if (!this.activeMission || this.pendingCompletionDialogue || this.pendingDecisionPrompt) return;
    const stage = this.getCurrentStage();
    if (!stage) return;

    const slice = this.getEffectiveNarrativeSlice();

    if (stage.optional && !this.stageOptionalFailed) {
      const completionCheckPassed =
        stage.optional.rule !== 'no_wanted_at_completion' || this.lastWantedStatus.wantedLevel === 0;
      const save = this.saveSystem.get();
      const recorded = save.optionalCompleted[this.activeMission.id] ?? [];
      if (
        completionCheckPassed &&
        !recorded.includes(stage.optional.id) &&
        !this.earnedOptionalIds.has(stage.optional.id)
      ) {
        this.earnedOptionalIds.add(stage.optional.id);
        this.optionalCashById.set(stage.optional.id, stage.optional.bonusCash);
      } else if (!completionCheckPassed) {
        this.stageOptionalFailed = true;
      }
    }

    if (stage.onEnterEffects) {
      for (const eff of stage.onEnterEffects) {
        if (eff.startsWith('recruit_')) this.missionRecruitedCompanion = true;
        else if (eff === 'dismiss_companion') this.missionRecruitedCompanion = false;
        this.callbacks.onTriggerEffect(eff);
      }
    }
    if (stage.conditionalEnterEffects) {
      for (const cond of stage.conditionalEnterEffects) {
        if (this.matchesStageEntryCondition(cond, slice)) {
          if (cond.effect.startsWith('recruit_')) this.missionRecruitedCompanion = true;
          else if (cond.effect === 'dismiss_companion') this.missionRecruitedCompanion = false;
          this.callbacks.onTriggerEffect(cond.effect);
        }
      }
    }
    if (stage.relationshipsOnComplete) {
      this.saveSystem.adjustRelationships(stage.relationshipsOnComplete);
    }

    if (stage.decisionOnComplete) {
      this.pendingDecisionPrompt = stage.decisionOnComplete;
      this.callbacks.onShowMissionDecision(stage.decisionOnComplete);
      return;
    }

    const stageDialogue = stage.dialogueOnComplete;
    const nextIdx = this.findNextEligibleStageIndex(
      this.activeMission,
      this.activeStageIndex + 1,
      slice,
    );

    if (nextIdx === -1) {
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
    const slice = this.getEffectiveNarrativeSlice();
    const nextIdx = this.findNextEligibleStageIndex(
      this.activeMission,
      this.activeStageIndex + 1,
      slice,
    );
    if (nextIdx === -1) {
      this.finalizeMissionCompletion();
      return;
    }

    this.activeStageIndex = nextIdx;
    this.stageOptionalFailed = false;
    this.stageWaitElapsed = 0;
    this.markersDirty = true;

    const nextStage = this.getCurrentStage();
    if (nextStage) {
      this.callbacks.onObjectiveUpdated(this.activeMission, nextStage);
    }
    const stageConseqLines = nextStage
      ? this.evaluateDelayedConsequences('stage_start', nextStage.id)
      : [];
    const nextStartLines = this.pickStageStartDialogue(nextStage ?? undefined, []);
    const lines = [...(stageDialogue ?? []), ...stageConseqLines, ...nextStartLines];
    this.setupStageState(nextStage ?? undefined, lines, nextStage?.cinematicCard);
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
      this.pendingDecisions,
      save,
      this.pendingStoryFlags,
      this.pendingTriggeredConsequences,
    );
    save.activeMissionAtExit = null;
    this.saveSystem.save();
    this.progression.syncBranchPathStates(this.saveSystem, null, this.failedRecentIds);

    const endingEval = this.pendingEndingEvaluation ?? payout.endingEvaluation;
    this.activeMission = null;
    this.activeStageIndex = 0;
    this.stageWaitElapsed = 0;
    this.stageTimeRemaining = null;
    this.activeHostileIds = [];
    this.activeHostileTotal = 0;
    this.earnedOptionalIds.clear();
    this.optionalCashById.clear();
    this.pendingDecisions = [];
    this.pendingSpentCash = 0;
    this.pendingStoryFlags = {};
    this.pendingTriggeredConsequences = [];
    this.pendingEndingEvaluation = null;
    this.missionRecruitedCompanion = false;
    this.pendingDecisionPrompt = null;
    this.markersDirty = true;
    this.callbacks.onClearMissionActors?.();
    this.callbacks.onReturnSpecialNpcsHome?.();
    this.syncMarkers();

    this.callbacks.onMissionCompleted(m, payout.basePaid, payout.totalBonusPaid);
    if (endingEval) {
      this.callbacks.onEndingResolved?.(endingEval);
    }
    if (m.completionCinematic && this.callbacks.onShowCinematic) {
      const card: MissionCinematicSpec = endingEval
        ? {
            ...m.completionCinematic,
            kicker: `JELLY CITY CAMPAIGN COMPLETE • ${endingEval.title}`,
            subtitle: endingEval.subtitle,
          }
        : m.completionCinematic;
      this.callbacks.onShowCinematic(card);
    }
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
    currentInteriorId: InteriorId | null = null,
  ): void {
    this.lastWantedStatus = wantedStatus;
    this.lastInteriorId = currentInteriorId;
    this.markerMesh.update(dt);

    const stage = this.getCurrentStage();
    const nextStarter = !this.activeMission ? this.getNextStartableMission() : null;
    if (
      this.markersDirty ||
      stage?.kind === 'talk_npc' ||
      stage?.kind === 'defeat_hostiles' ||
      stage?.kind === 'exit_interior' ||
      stage?.kind === 'enter_vehicle' ||
      (nextStarter && nextStarter.starterKind === 'npc_or_marker')
    ) {
      this.syncMarkers(playerX, playerZ);
    }

    const m = this.activeMission;
    if (!m || !stage || dialogueOpen || this.pendingCompletionDialogue || this.pendingDecisionPrompt) {
      return;
    }

    if (this.stageTimeRemaining !== null) {
      this.stageTimeRemaining = Math.max(0, this.stageTimeRemaining - dt);
      if (this.stageTimeRemaining === 0) {
        this.failActiveMission('Time ran out before reaching the objective.');
        return;
      }
    }

    if (stage.optional && !this.stageOptionalFailed) {
      if (stage.optional.rule === 'no_wanted_during_stage' && wantedStatus.wantedLevel > 0) {
        this.stageOptionalFailed = true;
      } else if (stage.optional.rule === 'min_health_60' && playerHealth < 60) {
        this.stageOptionalFailed = true;
      }
    }

    if (stage.kind === 'enter_interior' && stage.interiorId && currentInteriorId === stage.interiorId) {
      this.completeCurrentStage();
      return;
    }

    if (stage.kind === 'exit_interior' && currentInteriorId === null) {
      this.completeCurrentStage();
      return;
    }

    if (stage.kind === 'defeat_hostiles') {
      const checkAlive = this.callbacks.isNpcAlive;
      const remaining = checkAlive
        ? this.activeHostileIds.filter((id) => checkAlive(id)).length
        : 0;
      if (remaining === 0) {
        this.completeCurrentStage();
      }
      return;
    }

    if (stage.kind === 'enter_vehicle' && inVehicle) {
      if (
        !stage.requiredVehicleKind ||
        this.callbacks.getActiveVehicleKind?.() === stage.requiredVehicleKind
      ) {
        this.completeCurrentStage();
        return;
      }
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

  private syncMarkers(playerX = 0, playerZ = 0): void {
    this.markersDirty = false;
    const stage = this.getCurrentStage();
    if (this.activeMission && stage) {
      this.markerMesh.setStartMarker(null);
      if (this.lastInteriorId) {
        this.markerMesh.setObjectiveMarker(null);
        return;
      }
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
      if (stage.kind === 'enter_interior' && stage.interiorId && this.callbacks.resolveInteriorDoorPosition) {
        const door = this.callbacks.resolveInteriorDoorPosition(stage.interiorId);
        if (door) {
          this.markerMesh.setObjectiveMarker({ x: door.x, y: door.y, z: door.z }, { overheadOnly: false });
          return;
        }
      }
      if (stage.kind === 'enter_vehicle' && (stage.requiredVehicleKind || stage.target)) {
        const veh = this.callbacks.resolveNearestVehiclePosition?.(
          playerX,
          playerZ,
          stage.requiredVehicleKind,
        );
        const targetPos = veh ?? stage.target;
        if (targetPos) {
          this.markerMesh.setObjectiveMarker(targetPos, { overheadOnly: true });
          return;
        }
      }
      if (
        stage.target &&
        (stage.kind === 'reach_location' ||
          stage.kind === 'drive_to_location' ||
          stage.kind === 'interact_spot' ||
          stage.kind === 'defeat_hostiles')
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
    if (this.lastInteriorId) {
      this.markerMesh.setStartMarker(null);
      return;
    }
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
    if (stage.kind === 'exit_interior' && this.callbacks.resolveExitDoorPosition) {
      const ex = this.callbacks.resolveExitDoorPosition();
      if (ex) return ex;
    }
    if (stage.kind === 'enter_interior' && stage.interiorId && this.callbacks.resolveInteriorDoorPosition) {
      const door = this.callbacks.resolveInteriorDoorPosition(stage.interiorId);
      if (door) return door;
    }
    if (stage.kind === 'talk_interior_npc' && stage.npcId) {
      if (this.lastInteriorId && this.callbacks.resolveInteriorNpcPosition) {
        const iNpc = this.callbacks.resolveInteriorNpcPosition(stage.npcId);
        if (iNpc) {
          return { x: iNpc.x, y: iNpc.y, z: iNpc.z, label: stage.target?.label ?? stage.label };
        }
      }
      if (!this.lastInteriorId && stage.interiorId && this.callbacks.resolveInteriorDoorPosition) {
        const door = this.callbacks.resolveInteriorDoorPosition(stage.interiorId);
        if (door) return door;
      }
    }
    if (stage.kind === 'defeat_hostiles') {
      const checkAlive = this.callbacks.isNpcAlive;
      for (const hid of this.activeHostileIds) {
        if (checkAlive && !checkAlive(hid)) continue;
        const pos = this.callbacks.resolveNpcPosition?.(hid);
        if (pos) {
          return { x: pos.x, y: pos.y, z: pos.z, label: stage.target?.label ?? 'Hostiles' };
        }
      }
    }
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
      const nearest = this.callbacks.resolveNearestVehiclePosition(
        playerX,
        playerZ,
        stage.requiredVehicleKind,
      );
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
    } else if (stage.kind === 'defeat_hostiles') {
      const checkAlive = this.callbacks.isNpcAlive;
      const rem = checkAlive
        ? this.activeHostileIds.filter((id) => checkAlive(id)).length
        : this.activeHostileIds.length;
      const defeated = Math.max(0, this.activeHostileTotal - rem);
      progressText = `Targets Neutralized • ${defeated}/${this.activeHostileTotal}`;
    }

    const timeRemainingSeconds =
      this.stageTimeRemaining !== null ? Math.ceil(this.stageTimeRemaining) : null;
    if (timeRemainingSeconds !== null) {
      progressText = progressText
        ? `${progressText} • ${timeRemainingSeconds}s`
        : `Time Left • ${timeRemainingSeconds}s`;
    }

    return {
      missionId: this.activeMission.id,
      title: this.activeMission.title,
      stageIndex: this.activeStageIndex,
      stageCount: this.activeMission.stages.length,
      objectiveLabel: stage.label,
      objectiveKind: stage.kind,
      progressText,
      timeRemainingSeconds,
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
          label: stage.kind === 'enter_vehicle' ? 'C' : stage.kind === 'defeat_hostiles' ? 'X' : '★',
          color:
            stage.kind === 'talk_npc' || stage.kind === 'talk_interior_npc'
              ? '#f7c252'
              : stage.kind === 'defeat_hostiles'
                ? '#ff4f5e'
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
