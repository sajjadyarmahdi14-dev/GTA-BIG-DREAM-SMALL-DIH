import type { InteriorId } from '../interiors/InteriorTypes.ts';
import type {
  CharacterStance,
  RelationshipDeltaMap,
  SpecialCharacterId,
} from '../npcs/NPCTypes.ts';
import type { VehicleKind } from '../vehicles/VehicleTypes.ts';

export type CampaignEndingId = 'clean_slate' | 'street_kings' | 'burned_bridges';

export interface StoryConditionSpec {
  flagKey?: string;
  flagEquals?: string;
  flagNotEquals?: string;
  minTrust?: { character: SpecialCharacterId; value: number };
  maxTrust?: { character: SpecialCharacterId; value: number };
  minRespect?: { character: SpecialCharacterId; value: number };
  minTension?: { character: SpecialCharacterId; value: number };
  maxTension?: { character: SpecialCharacterId; value: number };
  stanceIs?: { character: SpecialCharacterId; stance: CharacterStance };
  stanceNot?: { character: SpecialCharacterId; stance: CharacterStance };
  missionCompleted?: string;
  missionNotCompleted?: string;
  allOf?: StoryConditionSpec[];
  anyOf?: StoryConditionSpec[];
}

export type MissionState = 'Locked' | 'Available' | 'Active' | 'Completed' | 'Failed';

export type ObjectiveKind =
  | 'reach_location'
  | 'talk_npc'
  | 'enter_vehicle'
  | 'drive_to_location'
  | 'interact_spot'
  | 'escape_wanted'
  | 'wait_timer'
  | 'enter_interior'
  | 'exit_interior'
  | 'talk_interior_npc'
  | 'interior_activity'
  | 'defeat_hostiles';

export type MissionEffectKind =
  | 'trigger_ambush_wanted_2'
  | 'trigger_ambush_wanted_1'
  | 'ensure_evening_or_night'
  | 'ensure_day'
  | 'recruit_amir'
  | 'recruit_sajjad'
  | 'recruit_mersad'
  | 'dismiss_companion';

export interface MissionTargetCoord {
  x: number;
  y: number;
  z: number;
  radius: number;
  label: string;
}

export interface MissionHostileSpawnSpec {
  id: string;
  name: string;
  variant: 'victor' | 'kieran' | 'enforcer_a' | 'enforcer_b' | 'enforcer_c';
  x: number;
  y: number;
  z: number;
  maxHealth: number;
  walkSpeed?: number;
  bark?: string;
  optionalTrimIfFlag?: { key: string; value: string };
}

export interface OptionalObjectiveSpec {
  id: string;
  label: string;
  bonusCash: number;
  rule: 'no_wanted_during_stage' | 'no_wanted_at_completion' | 'min_health_60';
}

export interface MissionDialogueLine {
  speaker: string;
  role: string;
  text: string;
  npcId?: string;
}

export interface MissionDecisionOption {
  id: string;
  label: string;
  intentTag?: string;
  stakesHint?: string;
  bonusCash: number;
  spendCash?: number;
  storyFlagKey: string;
  storyFlagValue: string;
  relationships?: RelationshipDeltaMap;
  branchOutcome?: string;
  scheduleConsequences?: string[];
  replyDialogue: MissionDialogueLine[];
}

export interface MissionDecisionPrompt {
  id?: string;
  speaker: string;
  role: string;
  npcId?: string;
  kicker?: string;
  text: string;
  options: MissionDecisionOption[];
}

export interface MissionCinematicSpec {
  kicker: string;
  title: string;
  subtitle?: string;
  durationSec?: number;
  camOffset?: { dx: number; dy: number; dz: number; lookDy?: number; fov?: number };
  anchorPos?: { x: number; y: number; z: number };
}

export interface MissionObjective {
  id: string;
  label: string;
  kind: ObjectiveKind;
  target?: MissionTargetCoord;
  npcId?: string;
  interiorId?: InteriorId;
  activityKind?: 'workout' | 'dance' | 'shop';
  hostiles?: MissionHostileSpawnSpec[];
  waitSeconds?: number;
  timeLimitSeconds?: number;
  conditionalTimerBonusFlag?: { key: string; value: string; bonusSeconds: number };
  interactPrompt?: string;
  requiredVehicleKind?: VehicleKind;
  activeCondition?: StoryConditionSpec;
  skipIfCondition?: StoryConditionSpec;
  conditionalSpawnHostiles?: Array<{
    condition: StoryConditionSpec;
    hostiles: MissionHostileSpawnSpec[];
  }>;
  dialogueOnStart?: MissionDialogueLine[];
  conditionalDialogueOnStart?: Array<{
    flagKey?: string;
    flagValue?: string;
    condition?: StoryConditionSpec;
    lines: MissionDialogueLine[];
  }>;
  dialogueOnComplete?: MissionDialogueLine[];
  decisionOnComplete?: MissionDecisionPrompt;
  optional?: OptionalObjectiveSpec;
  onStartEffects?: MissionEffectKind[];
  conditionalStartEffects?: Array<{
    flagKey?: string;
    flagValue?: string;
    condition?: StoryConditionSpec;
    effect: MissionEffectKind;
  }>;
  onEnterEffects?: MissionEffectKind[];
  conditionalEnterEffects?: Array<{
    flagKey?: string;
    flagValue?: string;
    condition?: StoryConditionSpec;
    effect: MissionEffectKind;
  }>;
  relationshipsOnComplete?: RelationshipDeltaMap;
  cinematicCard?: MissionCinematicSpec;
  recruitCompanion?: SpecialCharacterId;
}

export interface MissionReward {
  baseCash: number;
  label: string;
}

export interface MissionDefinition {
  id: string;
  order: number;
  chapter?: number;
  title: string;
  subtitle: string;
  description: string;
  prerequisites: string[];
  isOptionalBranch?: boolean;
  unlockCondition?: StoryConditionSpec;
  lockCondition?: StoryConditionSpec;
  lockedReason?: string;
  starterKind: 'marker' | 'npc_or_marker';
  starterNpcId?: string;
  starterPosition: {
    x: number;
    y: number;
    z: number;
    radius: number;
    label: string;
  };
  introCinematic?: MissionCinematicSpec;
  introDialogues: MissionDialogueLine[];
  stages: MissionObjective[];
  completionDialogues: MissionDialogueLine[];
  completionCinematic?: MissionCinematicSpec;
  reward: MissionReward;
  relationshipsOnComplete?: RelationshipDeltaMap;
  replayable: boolean;
  failOnWasted?: boolean;
}

export interface ActiveMissionSnapshot {
  missionId: string;
  title: string;
  stageIndex: number;
  stageCount: number;
  objectiveLabel: string;
  objectiveKind: ObjectiveKind;
  progressText: string | null;
  timeRemainingSeconds: number | null;
  optionalLabel: string | null;
  optionalActive: boolean;
  optionalFailed: boolean;
  distanceMeters: number | null;
  compassDir: string | null;
  waypoint: { x: number; y: number; z: number; label: string; color: string } | null;
}

export interface MissionRadarMarker {
  x: number;
  z: number;
  label: string;
  color: string;
  isObjective: boolean;
}
