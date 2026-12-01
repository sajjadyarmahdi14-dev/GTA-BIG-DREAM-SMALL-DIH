export type NPCBehaviorState =
  | 'Idle'
  | 'Wandering'
  | 'Talking'
  | 'Reacting'
  | 'Following'
  | 'Waiting'
  | 'EnteringVehicle'
  | 'RidingVehicle'
  | 'ExitingVehicle'
  | 'Fleeing'
  | 'Combat'
  | 'Incapacitated';

export type NPCRole = 'pedestrian' | 'special' | 'police';

export type SpecialCharacterId = 'amir' | 'mersad' | 'sajjad';

export type NPCPersonality = 'chill' | 'nervous' | 'bold' | 'party' | 'street' | 'gym' | 'cop';

export interface CharacterMemory {
  talkCount: number;
  hasMet: boolean;
  suspicionStage: number;
  trustedPlayer: boolean;
  wasRecruited: boolean;
  wasDismissedOrAbandoned: boolean;
  witnessedTrouble: boolean;
  attackedByPlayer: boolean;
  recentLineIds: string[];
}

export interface DialogueChoice {
  id: string;
  label: string;
  action: 'next' | 'recruit' | 'order_wait' | 'order_follow' | 'dismiss' | 'close';
  nextNodeId?: string;
}

export interface DialogueTurn {
  speakerName: string;
  speakerRole: string;
  text: string;
  choices: DialogueChoice[];
}

export interface NPCAppearanceConfig {
  id: string;
  name: string;
  specialId?: SpecialCharacterId;
  role: NPCRole;
  personality: NPCPersonality;
  heightScale: number;
  bulkScale: number;
  shoulderScale: number;
  skinColor: number;
  hairColor: number;
  shirtColor: number;
  jacketColor?: number;
  pantsColor: number;
  shoeColor: number;
  shirtless?: boolean;
  hasShades?: boolean;
  shadesColor?: number;
  hasCigarette?: boolean;
  hasChain?: boolean;
  patternedShirt?: 'graphic' | 'party' | 'police';
  badgeColor?: number;
}

export interface NPCSpawnSpec {
  id: string;
  name: string;
  specialId?: SpecialCharacterId;
  role: NPCRole;
  personality: NPCPersonality;
  x: number;
  y: number;
  z: number;
  yaw: number;
  homeX: number;
  homeZ: number;
  patrolRadius: number;
  walkSpeed: number;
  maxHealth: number;
  appearance: NPCAppearanceConfig;
}
