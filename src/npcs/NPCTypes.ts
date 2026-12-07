export type NPCBehaviorState =
  | 'Idle'
  | 'Wandering'
  | 'Talking'
  | 'Reacting'
  | 'Following'
  | 'Waiting'
  | 'Sitting'
  | 'Dancing'
  | 'WorkingOut'
  | 'TendingCounter'
  | 'EnteringVehicle'
  | 'RidingVehicle'
  | 'ExitingVehicle'
  | 'Fleeing'
  | 'Combat'
  | 'Incapacitated';

export type NPCRole = 'pedestrian' | 'special' | 'police';

export type SpecialCharacterId = 'amir' | 'mersad' | 'sajjad';

export type CharacterStance =
  | 'loyal_partner'
  | 'allied'
  | 'guarded'
  | 'strained'
  | 'estranged';

export interface CharacterRelationshipState {
  trust: number;
  respect: number;
  tension: number;
  stance: CharacterStance;
  lastReason: string;
}

export interface CharacterRelationshipDelta {
  trust?: number;
  respect?: number;
  tension?: number;
  reason?: string;
}

export type RelationshipDeltaMap = Partial<
  Record<SpecialCharacterId, CharacterRelationshipDelta>
>;

export type NPCPersonality = 'chill' | 'nervous' | 'bold' | 'party' | 'street' | 'gym' | 'cop';

export type BodyBuild = 'slim' | 'average' | 'athletic' | 'muscular' | 'heavyset';

export type FaceShape = 'oval' | 'square' | 'round' | 'angular' | 'heavy';

export type NoseShape = 'straight' | 'broad' | 'sharp' | 'button';

export type FacialHairStyle = 'none' | 'stubble' | 'goatee' | 'moustache' | 'full_beard';

export type HairStyle =
  | 'fade_short'
  | 'pompadour'
  | 'spiky_club'
  | 'slick_undercut'
  | 'curly_afro'
  | 'side_part'
  | 'buzzcut'
  | 'bob_cut'
  | 'high_ponytail'
  | 'top_bun'
  | 'long_wavy'
  | 'dreads_short'
  | 'receding_mature'
  | 'bald';

export type HatStyle = 'none' | 'cap_forward' | 'cap_backward' | 'beanie' | 'fedora' | 'police_cap';

export type TopStyle =
  | 'tshirt'
  | 'hoodie'
  | 'jacket_open'
  | 'letterman'
  | 'dress_shirt'
  | 'party_shirt'
  | 'work_vest'
  | 'tank_top'
  | 'shirtless'
  | 'police_uniform';

export type BottomStyle = 'jeans' | 'trousers' | 'cargos' | 'shorts' | 'track_pants';

export type ShoeStyle = 'sneakers' | 'boots' | 'dress_shoes' | 'high_tops';

export type GlassesStyle = 'none' | 'shades' | 'aviators' | 'rave_shades' | 'reading';

export type FacialExpression = 'neutral' | 'happy' | 'angry' | 'confused' | 'surprised';

export type AgeAppearance = 'young' | 'adult' | 'mature';

export type IrisTone = 'dark_brown' | 'hazel' | 'amber' | 'slate_blue' | 'emerald';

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
  action:
    | 'next'
    | 'recruit'
    | 'order_wait'
    | 'order_follow'
    | 'dismiss'
    | 'start_mission'
    | 'mission_decision'
    | 'mission_close'
    | 'close';
  nextNodeId?: string;
  missionId?: string;
  decisionOptionIndex?: number;
  badge?: string;
  consequenceHint?: string;
  disabled?: boolean;
  disabledReason?: string;
}

export interface DialogueTurn {
  speakerName: string;
  speakerRole: string;
  text: string;
  choices: DialogueChoice[];
  isMajorDecision?: boolean;
  decisionKicker?: string;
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
  bodyBuild?: BodyBuild;
  faceShape?: FaceShape;
  noseShape?: NoseShape;
  facialHair?: FacialHairStyle;
  ageAppearance?: AgeAppearance;
  irisTone?: IrisTone;
  hairStyle?: HairStyle;
  hatStyle?: HatStyle;
  topStyle?: TopStyle;
  bottomStyle?: BottomStyle;
  shoeStyle?: ShoeStyle;
  glassesStyle?: GlassesStyle;
  skinColor: number;
  hairColor: number;
  shirtColor: number;
  jacketColor?: number;
  pantsColor: number;
  shoeColor: number;
  accentColor?: number;
  beltColor?: number;
  tieColor?: number;
  hatColor?: number;
  headphoneColor?: number;
  hasWatch?: boolean;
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
  isMissionActor?: boolean;
  isMissionHostile?: boolean;
}
