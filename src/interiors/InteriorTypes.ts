import type { DistrictKind } from '../core/Types.ts';
import type { NPCBehaviorState } from '../npcs/NPCTypes.ts';

export type InteriorId =
  | 'jelly_mart'
  | 'harborview_bistro'
  | 'club_mirage'
  | 'iron_temple_gym'
  | 'oakwood_apartment';

export type InteriorKind = 'store' | 'restaurant' | 'nightlife' | 'gym' | 'apartment';

export type InventoryItemId =
  | 'jelly_fizz'
  | 'crunch_chips'
  | 'first_aid_patch'
  | 'gold_air_freshener';

export type MenuItemId =
  | InventoryItemId
  | 'espresso_tonic'
  | 'street_taco_plate'
  | 'harbor_burger_combo'
  | 'neon_mocktail'
  | 'vip_bottle_toast'
  | 'protein_shake'
  | 'vending_soda'
  | 'slugger_bat'
  | 'kobra_pistol'
  | 'pistol_ammo_box'
  | 'viper_smg'
  | 'smg_ammo_box'
  | 'frag_grenade';

export interface ActivityProgress {
  fitnessLevel: number;
  workoutReps: number;
  clubVisits: number;
  mealsEaten: number;
  itemsPurchased: number;
  restsTaken: number;
  benchesUsed: number;
}

export interface ShopItemDef {
  id: MenuItemId;
  name: string;
  price: number;
  description: string;
  effectLabel: string;
  healthRestore: number;
  staminaRestore: number;
  storableInventoryId?: InventoryItemId;
  maxStack?: number;
  oneTimeCollectible?: boolean;
  fitnessBonus?: boolean;
  celebrationCheering?: boolean;
  grantWeaponId?: 'bat' | 'pistol' | 'smg' | 'grenade';
  grantAmmoWeaponId?: 'pistol' | 'smg' | 'grenade';
  grantAmmoAmount?: number;
}

export interface BuildingEntranceDef {
  id: InteriorId;
  title: string;
  shortLabel: string;
  kind: InteriorKind;
  district: DistrictKind;
  // Exterior world coordinates for door trigger & return pad
  doorX: number;
  doorY: number;
  doorZ: number;
  /** Outward facing yaw when exiting to exterior street (0 = -Z, PI = +Z) */
  outwardYaw: number;
  exitSpawnX: number;
  exitSpawnY: number;
  exitSpawnZ: number;
  /** Offset & styling metadata for exterior storefront decoration */
  signColor: number;
  frameColor: number;
  /** Interior dimensions & player spawn inside (relative to INTERIOR_ORIGIN) */
  roomW: number;
  roomD: number;
  roomH: number;
  entryLocalX: number;
  entryLocalZ: number;
  entryYaw: number;
}

export type InteractableActionKind =
  | 'exit_door'
  | 'shop'
  | 'vending'
  | 'dance'
  | 'workout_weights'
  | 'workout_bag'
  | 'calisthenics'
  | 'bed_rest'
  | 'fridge'
  | 'sit'
  | 'talk_interior_npc';

export interface InteriorInteractableDef {
  id: string;
  label: string;
  promptAction: string;
  kind: InteractableActionKind;
  localX: number;
  localY: number;
  localZ: number;
  radius: number;
  seatYaw?: number;
  shopVenueId?: InteriorId;
  npcId?: string;
}

export interface InteriorNpcBlueprint {
  id: string;
  name: string;
  roleLabel: string;
  specialId?: 'amir' | 'mersad' | 'sajjad';
  localX: number;
  localY: number;
  localZ: number;
  yaw: number;
  behavior: 'tending' | 'dancing' | 'sitting' | 'workout' | 'chatting' | 'browsing';
  behaviorState?: NPCBehaviorState;
  lines: string[];
  /** Optional Story gate for cameo appearances (avoids conflicting with active Phase 4 outdoor missions) */
  requiresMissionCompleted?: string;
  requiresMissionActive?: string;
  requiresNightOrEvening?: boolean;
  seedOffset: number;
}

export interface WorldActivitySpot {
  id: string;
  label: string;
  promptAction: string;
  kind: 'sit' | 'vending' | 'calisthenics' | 'story_stash';
  x: number;
  y: number;
  z: number;
  radius: number;
  seatYaw?: number;
  requiresMissionCompleted?: string;
  sideActivityId?: string;
  rewardCash?: number;
}
