export type WeaponId = 'fists' | 'bat' | 'pistol' | 'smg' | 'grenade';

export type WeaponCategory = 'melee' | 'handgun' | 'smg' | 'explosive';

export interface WeaponSpec {
  id: WeaponId;
  slot: number;
  name: string;
  shortName: string;
  category: WeaponCategory;
  damage: number;
  headshotMult: number;
  fireIntervalSec: number;
  range: number;
  magSize: number;
  maxReserve: number;
  reloadSec: number;
  spreadRad: number;
  automatic: boolean;
  price: number;
  ammoPackSize: number;
  ammoPackPrice: number;
  description: string;
}

export interface WeaponPickupSpawn {
  id: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  ammoAmount: number;
  respawnSec: number;
  label: string;
}

export interface WeaponHudSnapshot {
  equippedId: WeaponId;
  equippedName: string;
  category: WeaponCategory;
  mag: number;
  magSize: number;
  reserve: number;
  reloading: boolean;
  reloadProgress: number;
  aiming: boolean;
  ownedWeapons: WeaponId[];
  magByWeapon: Record<WeaponId, number>;
  reserveByWeapon: Record<WeaponId, number>;
}

export const WEAPON_ORDER: WeaponId[] = ['fists', 'bat', 'pistol', 'smg', 'grenade'];

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  fists: {
    id: 'fists',
    slot: 1,
    name: 'Street Fists',
    shortName: 'FISTS',
    category: 'melee',
    damage: 34,
    headshotMult: 1.0,
    fireIntervalSec: 0.36,
    range: 2.55,
    magSize: 0,
    maxReserve: 0,
    reloadSec: 0,
    spreadRad: 0,
    automatic: false,
    price: 0,
    ammoPackSize: 0,
    ammoPackPrice: 0,
    description: 'Fast 2-hit boxing combo with low heat.',
  },
  bat: {
    id: 'bat',
    slot: 2,
    name: 'Alloy Slugger Bat',
    shortName: 'BAT',
    category: 'melee',
    damage: 52,
    headshotMult: 1.0,
    fireIntervalSec: 0.5,
    range: 2.85,
    magSize: 0,
    maxReserve: 0,
    reloadSec: 0,
    spreadRad: 0,
    automatic: false,
    price: 120,
    ammoPackSize: 0,
    ammoPackPrice: 0,
    description: 'Heavy street bat with sweeping knockback.',
  },
  pistol: {
    id: 'pistol',
    slot: 3,
    name: 'Kobra 9mm Pistol',
    shortName: 'PISTOL 9MM',
    category: 'handgun',
    damage: 38,
    headshotMult: 2.1,
    fireIntervalSec: 0.24,
    range: 72,
    magSize: 12,
    maxReserve: 96,
    reloadSec: 0.95,
    spreadRad: 0.012,
    automatic: false,
    price: 420,
    ammoPackSize: 24,
    ammoPackPrice: 60,
    description: 'Accurate semi-auto 9mm handgun with crisp stopping power.',
  },
  smg: {
    id: 'smg',
    slot: 4,
    name: 'Viper MP-9 SMG',
    shortName: 'VIPER SMG',
    category: 'smg',
    damage: 24,
    headshotMult: 1.8,
    fireIntervalSec: 0.1,
    range: 58,
    magSize: 28,
    maxReserve: 168,
    reloadSec: 1.15,
    spreadRad: 0.028,
    automatic: true,
    price: 980,
    ammoPackSize: 56,
    ammoPackPrice: 110,
    description: 'Rapid-fire micro submachine gun built for close urban defense.',
  },
  grenade: {
    id: 'grenade',
    slot: 5,
    name: 'M67 Frag Grenade',
    shortName: 'FRAG GREN',
    category: 'explosive',
    damage: 135,
    headshotMult: 1,
    fireIntervalSec: 0.82,
    range: 22,
    magSize: 1,
    maxReserve: 6,
    reloadSec: 0.45,
    spreadRad: 0.015,
    automatic: false,
    price: 95,
    ammoPackSize: 2,
    ammoPackPrice: 95,
    description: 'Timed fragmentation grenade with arc throw & blast physics.',
  },
};
