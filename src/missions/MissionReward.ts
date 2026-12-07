import type { SaveData } from '../core/SaveSystem.ts';
import type { RelationshipDeltaMap } from '../npcs/NPCTypes.ts';
import {
  applyRelationshipDelta,
  evaluateCampaignEnding,
  type CampaignEndingEvaluation,
} from './ConsequenceSystem.ts';
import type { MissionDefinition } from './MissionTypes.ts';

export interface PendingDecisionRecord {
  decisionId: string;
  optionId: string;
  bonusCash: number;
  storyFlagKey: string;
  storyFlagValue: string;
  branchOutcome?: string;
  relationships?: RelationshipDeltaMap;
  scheduleConsequences?: string[];
}

export interface MissionPayoutResult {
  basePaid: number;
  optionalBonusPaid: number;
  decisionBonusPaid: number;
  totalBonusPaid: number;
  totalPaid: number;
  endingEvaluation?: CampaignEndingEvaluation;
}

export function applyMissionReward(
  mission: MissionDefinition,
  earnedOptionalIds: ReadonlySet<string>,
  optionalCashById: ReadonlyMap<string, number>,
  pendingDecisions: readonly PendingDecisionRecord[],
  save: SaveData,
  pendingStoryFlags: Readonly<Record<string, string>> = {},
  pendingTriggeredConsequences: readonly string[] = [],
): MissionPayoutResult {
  const alreadyCompleted = save.completedMissions.includes(mission.id);
  const basePaid = alreadyCompleted ? 0 : mission.reward.baseCash;

  if (!alreadyCompleted) {
    save.completedMissions.push(mission.id);
    const mainCount = save.completedMissions.filter((id) => !id.startsWith('m_branch_')).length;
    save.stats.missionsCompleted = mainCount;
  }

  const existingOptional = save.optionalCompleted[mission.id] ?? [];
  let optionalBonusPaid = 0;
  for (const optId of earnedOptionalIds) {
    if (!existingOptional.includes(optId)) {
      existingOptional.push(optId);
      optionalBonusPaid += optionalCashById.get(optId) ?? 0;
    }
  }
  if (existingOptional.length > 0) {
    save.optionalCompleted[mission.id] = existingOptional;
  }

  for (const [k, v] of Object.entries(pendingStoryFlags)) {
    if (!save.storyFlags[k]) {
      save.storyFlags[k] = v;
    }
  }

  let decisionBonusPaid = 0;
  for (const dec of pendingDecisions) {
    if (!alreadyCompleted && dec.bonusCash > 0) {
      decisionBonusPaid += dec.bonusCash;
    }
    if (!save.storyFlags[dec.storyFlagKey]) {
      save.storyFlags[dec.storyFlagKey] = dec.storyFlagValue;
    }
    if (!alreadyCompleted) {
      const existingEntry = save.decisionHistory.find(
        (d) => d.missionId === mission.id && d.flagKey === dec.storyFlagKey,
      );
      if (!existingEntry) {
        save.decisionHistory.push({
          missionId: mission.id,
          decisionId: dec.decisionId,
          optionId: dec.optionId,
          flagKey: dec.storyFlagKey,
          flagValue: dec.storyFlagValue,
          branchOutcome: dec.branchOutcome ?? dec.storyFlagValue,
          chapter: mission.chapter ?? Math.floor(mission.order),
        });
      }
      if (!save.missionBranchOutcomes[mission.id]) {
        save.missionBranchOutcomes[mission.id] = dec.branchOutcome ?? dec.storyFlagValue;
      }
      if (dec.relationships) {
        applyRelationshipDelta(save.relationships, dec.relationships);
      }
      if (dec.scheduleConsequences) {
        for (const cid of dec.scheduleConsequences) {
          if (
            !save.triggeredConsequences.includes(cid) &&
            !save.pendingConsequences.includes(cid)
          ) {
            save.pendingConsequences.push(cid);
          }
        }
      }
    }
  }

  if (!alreadyCompleted && mission.relationshipsOnComplete) {
    applyRelationshipDelta(save.relationships, mission.relationshipsOnComplete);
  }

  for (const cid of pendingTriggeredConsequences) {
    if (!save.triggeredConsequences.includes(cid)) {
      save.triggeredConsequences.push(cid);
    }
    save.pendingConsequences = save.pendingConsequences.filter((p) => p !== cid);
  }

  let endingEvaluation: CampaignEndingEvaluation | undefined;
  if (mission.id === 'm12_big_dream_real_city') {
    const finalChoice = save.storyFlags.m12_ending_choice ?? 'clean_slate';
    endingEvaluation = evaluateCampaignEnding(
      {
        storyFlags: save.storyFlags,
        completedMissions: save.completedMissions,
        relationships: save.relationships,
        missionBranchOutcomes: save.missionBranchOutcomes,
      },
      finalChoice,
    );
    save.endingOutcome = endingEvaluation.endingId;
  }

  const totalBonusPaid = optionalBonusPaid + decisionBonusPaid;
  const totalPaid = basePaid + totalBonusPaid;
  if (!mission.isOptionalBranch) {
    save.storyChapter = Math.max(save.storyChapter, Math.floor(mission.order));
  }
  save.stats.totalEarned += totalPaid;

  return {
    basePaid,
    optionalBonusPaid,
    decisionBonusPaid,
    totalBonusPaid,
    totalPaid,
    endingEvaluation,
  };
}
