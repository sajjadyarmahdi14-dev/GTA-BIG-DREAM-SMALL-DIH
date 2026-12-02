import type { SaveDataV1 } from '../core/SaveSystem.ts';
import type { MissionDefinition } from './MissionTypes.ts';

export interface MissionPayoutResult {
  basePaid: number;
  optionalBonusPaid: number;
  decisionBonusPaid: number;
  totalBonusPaid: number;
  totalPaid: number;
}

export function applyMissionReward(
  mission: MissionDefinition,
  earnedOptionalIds: ReadonlySet<string>,
  optionalCashById: ReadonlyMap<string, number>,
  pendingDecision: {
    bonusCash: number;
    storyFlagKey: string;
    storyFlagValue: string;
  } | null,
  save: SaveDataV1,
): MissionPayoutResult {
  const alreadyCompleted = save.completedMissions.includes(mission.id);
  const basePaid = alreadyCompleted ? 0 : mission.reward.baseCash;

  if (!alreadyCompleted) {
    save.completedMissions.push(mission.id);
    save.stats.missionsCompleted = save.completedMissions.length;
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

  let decisionBonusPaid = 0;
  if (pendingDecision) {
    const alreadyRecordedFlag = Boolean(save.storyFlags[pendingDecision.storyFlagKey]);
    if (!alreadyCompleted && !alreadyRecordedFlag && pendingDecision.bonusCash > 0) {
      decisionBonusPaid = pendingDecision.bonusCash;
    }
    if (!alreadyRecordedFlag) {
      save.storyFlags[pendingDecision.storyFlagKey] = pendingDecision.storyFlagValue;
    }
  }

  const totalBonusPaid = optionalBonusPaid + decisionBonusPaid;
  const totalPaid = basePaid + totalBonusPaid;
  save.storyChapter = Math.max(save.storyChapter, mission.order);
  save.stats.totalEarned += totalPaid;

  return {
    basePaid,
    optionalBonusPaid,
    decisionBonusPaid,
    totalBonusPaid,
    totalPaid,
  };
}
