export type MissionState = 'Locked' | 'Available' | 'Active' | 'Completed' | 'Failed';

export type ObjectiveKind =
  | 'reach_location'
  | 'talk_npc'
  | 'enter_vehicle'
  | 'drive_to_location'
  | 'interact_spot'
  | 'escape_wanted'
  | 'wait_timer';

export interface MissionTargetCoord {
  x: number;
  y: number;
  z: number;
  radius: number;
  label: string;
}

export interface OptionalObjectiveSpec {
  id: string;
  label: string;
  bonusCash: number;
  rule: 'no_wanted_during_stage' | 'min_health_60';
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
  bonusCash: number;
  storyFlagKey: string;
  storyFlagValue: string;
  replyDialogue: MissionDialogueLine[];
}

export interface MissionDecisionPrompt {
  speaker: string;
  role: string;
  npcId?: string;
  text: string;
  options: MissionDecisionOption[];
}

export interface MissionObjective {
  id: string;
  label: string;
  kind: ObjectiveKind;
  target?: MissionTargetCoord;
  npcId?: string;
  waitSeconds?: number;
  interactPrompt?: string;
  dialogueOnStart?: MissionDialogueLine[];
  dialogueOnComplete?: MissionDialogueLine[];
  decisionOnComplete?: MissionDecisionPrompt;
  optional?: OptionalObjectiveSpec;
  onEnterEffects?: Array<'trigger_ambush_wanted_2'>;
}

export interface MissionReward {
  baseCash: number;
  label: string;
}

export interface MissionDefinition {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  description: string;
  prerequisites: string[];
  starterKind: 'marker' | 'npc_or_marker';
  starterNpcId?: string;
  starterPosition: {
    x: number;
    y: number;
    z: number;
    radius: number;
    label: string;
  };
  introDialogues: MissionDialogueLine[];
  stages: MissionObjective[];
  completionDialogues: MissionDialogueLine[];
  reward: MissionReward;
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
