export type SpellId =
  | 'fireball'
  | 'force_push'
  | 'lightning'
  | 'blink'
  | 'heal'
  | 'frost_nova';

export interface SpellSpec {
  id: SpellId;
  name: string;
  shortName: string;
  glyph: string;
  hotkeyLabel: string;
  manaCost: number;
  cooldownSec: number;
  range: number;
  aoeRadius: number;
  damage: number;
  impulse: number;
  colorHex: number;
  cssColor: string;
  projectileSpeed: number;
  description: string;
}

export interface SpellHudSnapshot {
  selectedId: SpellId;
  mana: number;
  maxMana: number;
  cooldowns: Record<SpellId, number>;
  maxCooldowns: Record<SpellId, number>;
}

export const SPELL_ORDER: readonly SpellId[] = [
  'fireball',
  'force_push',
  'lightning',
  'blink',
  'heal',
  'frost_nova',
];

export const SPELL_SPECS: Record<SpellId, SpellSpec> = {
  fireball: {
    id: 'fireball',
    name: 'Solar Fireball',
    shortName: 'FIRE',
    glyph: '🔥',
    hotkeyLabel: '6',
    manaCost: 22,
    cooldownSec: 0.9,
    range: 46,
    aoeRadius: 6.8,
    damage: 92,
    impulse: 18,
    colorHex: 0xff6b2b,
    cssColor: '#ff7a3d',
    projectileSpeed: 30,
    description: 'Explosive ember orb that shatters props and launches cars.',
  },
  force_push: {
    id: 'force_push',
    name: 'Kinetic Shockwave',
    shortName: 'PUSH',
    glyph: '💨',
    hotkeyLabel: '7',
    manaCost: 18,
    cooldownSec: 1.15,
    range: 14,
    aoeRadius: 9.5,
    damage: 24,
    impulse: 30,
    colorHex: 0x62d2ff,
    cssColor: '#62d2ff',
    projectileSpeed: 0,
    description: 'Wide telekinetic cone blasting crates, drums, cars, and NPCs.',
  },
  lightning: {
    id: 'lightning',
    name: 'Sky Bolt',
    shortName: 'BOLT',
    glyph: '⚡',
    hotkeyLabel: '8',
    manaCost: 28,
    cooldownSec: 1.65,
    range: 52,
    aoeRadius: 4.5,
    damage: 118,
    impulse: 15,
    colorHex: 0x9bd6ff,
    cssColor: '#9bd6ff',
    projectileSpeed: 0,
    description: 'Instant sky-to-ground arc bolt with blast stun and flash.',
  },
  blink: {
    id: 'blink',
    name: 'Phase Blink',
    shortName: 'BLINK',
    glyph: '✨',
    hotkeyLabel: '9',
    manaCost: 16,
    cooldownSec: 1.1,
    range: 10.5,
    aoeRadius: 2.2,
    damage: 0,
    impulse: 6,
    colorHex: 0xc58bff,
    cssColor: '#c58bff',
    projectileSpeed: 0,
    description: 'Fast magical forward dash with afterimage ring and FOV kick.',
  },
  heal: {
    id: 'heal',
    name: 'Vital Aura',
    shortName: 'HEAL',
    glyph: '💚',
    hotkeyLabel: '0',
    manaCost: 30,
    cooldownSec: 4.0,
    range: 0,
    aoeRadius: 3.4,
    damage: -42,
    impulse: 0,
    colorHex: 0x45f0a8,
    cssColor: '#45f0a8',
    projectileSpeed: 0,
    description: 'Restores health with rising emerald-cyan sparkles.',
  },
  frost_nova: {
    id: 'frost_nova',
    name: 'Frost Nova',
    shortName: 'FROST',
    glyph: '❄️',
    hotkeyLabel: '-',
    manaCost: 24,
    cooldownSec: 2.1,
    range: 0,
    aoeRadius: 10.5,
    damage: 36,
    impulse: 20,
    colorHex: 0x7ef3ff,
    cssColor: '#7ef3ff',
    projectileSpeed: 0,
    description: 'Radial chill wave pushing nearby threats and props back.',
  },
};
