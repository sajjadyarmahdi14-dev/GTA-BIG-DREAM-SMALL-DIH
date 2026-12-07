import type {
  BindableAction,
  EffectsIntensity,
  GameSettings,
  KeybindMap,
  QualityTier,
  TimeOfDayMode,
  TouchControlsMode,
} from './Types.ts';

const STORAGE_KEY = 'gta_bdsd_settings_v1';

export const DEFAULT_KEYBINDS: KeybindMap = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  walkToggle: 'AltLeft',
  jump: 'Space',
  interact: 'KeyE',
  vehicle: 'KeyF',
  reload: 'KeyR',
  kick: 'KeyQ',
  dodge: 'KeyC',
  weaponWheel: 'Tab',
  map: 'KeyM',
  inventory: 'KeyI',
  companion: 'KeyG',
  fullscreen: 'KeyH',
};

export const KEYBIND_LABELS: Array<{ action: BindableAction; label: string }> = [
  { action: 'forward', label: 'Move / Drive Forward' },
  { action: 'backward', label: 'Move / Brake Backward' },
  { action: 'left', label: 'Move / Steer Left' },
  { action: 'right', label: 'Move / Steer Right' },
  { action: 'sprint', label: 'Sprint / Vehicle Boost' },
  { action: 'walkToggle', label: 'Slow Walk Toggle' },
  { action: 'jump', label: 'Jump / Handbrake' },
  { action: 'interact', label: 'Interact / Enter / Talk' },
  { action: 'vehicle', label: 'Enter / Exit Vehicle' },
  { action: 'reload', label: 'Reload Weapon' },
  { action: 'kick', label: 'Melee Kick' },
  { action: 'dodge', label: 'Combat Dodge / Roll' },
  { action: 'weaponWheel', label: 'Weapon Selection Wheel' },
  { action: 'map', label: 'Open City Map' },
  { action: 'inventory', label: 'Open Backpack' },
  { action: 'companion', label: 'Companion Follow / Wait' },
  { action: 'fullscreen', label: 'Toggle Fullscreen' },
];

export function formatKeyCodeLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  return code;
}

function detectDefaultQuality(): QualityTier {
  if (typeof window === 'undefined') return 'medium';
  const isTouch =
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia?.('(pointer: coarse)').matches;
  return isTouch ? 'low' : 'medium';
}

const DEFAULT_SETTINGS: GameSettings = {
  mouseSensitivity: 1.0,
  masterVolume: 0.7,
  muted: false,
  invertY: false,
  quality: detectDefaultQuality(),
  effectsIntensity: 'normal',
  touchControls: 'auto',
  timeOfDay: 'auto',
  showPerfHud: false,
  keybinds: { ...DEFAULT_KEYBINDS },
};

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function isValidQuality(val: unknown): val is QualityTier {
  return val === 'high' || val === 'medium' || val === 'low';
}

function isValidEffectsIntensity(val: unknown): val is EffectsIntensity {
  return val === 'low' || val === 'normal' || val === 'high';
}

function isValidTouchMode(val: unknown): val is TouchControlsMode {
  return val === 'auto' || val === 'on' || val === 'off';
}

function isValidTimeOfDayMode(val: unknown): val is TimeOfDayMode {
  return val === 'auto' || val === 'day' || val === 'evening' || val === 'night';
}

function sanitizeKeybinds(raw: unknown): KeybindMap {
  const out: KeybindMap = { ...DEFAULT_KEYBINDS };
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    for (const k of Object.keys(DEFAULT_KEYBINDS) as BindableAction[]) {
      if (typeof obj[k] === 'string' && obj[k].length > 0 && obj[k].length < 24) {
        out[k] = obj[k];
      }
    }
  }
  return out;
}

export class SettingsManager {
  private settings: GameSettings;
  private listeners = new Set<(s: GameSettings) => void>();

  constructor() {
    this.settings = this.load();
  }

  private load(): GameSettings {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } };
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        mouseSensitivity:
          typeof parsed.mouseSensitivity === 'number'
            ? clamp(parsed.mouseSensitivity, 0.3, 2.5)
            : DEFAULT_SETTINGS.mouseSensitivity,
        masterVolume:
          typeof parsed.masterVolume === 'number'
            ? clamp(parsed.masterVolume, 0, 1)
            : DEFAULT_SETTINGS.masterVolume,
        muted:
          typeof parsed.muted === 'boolean'
            ? parsed.muted
            : DEFAULT_SETTINGS.muted,
        invertY:
          typeof parsed.invertY === 'boolean'
            ? parsed.invertY
            : DEFAULT_SETTINGS.invertY,
        quality: isValidQuality(parsed.quality)
          ? parsed.quality
          : DEFAULT_SETTINGS.quality,
        effectsIntensity: isValidEffectsIntensity(parsed.effectsIntensity)
          ? parsed.effectsIntensity
          : DEFAULT_SETTINGS.effectsIntensity,
        touchControls: isValidTouchMode(parsed.touchControls)
          ? parsed.touchControls
          : DEFAULT_SETTINGS.touchControls,
        timeOfDay: isValidTimeOfDayMode(parsed.timeOfDay)
          ? parsed.timeOfDay
          : DEFAULT_SETTINGS.timeOfDay,
        showPerfHud:
          typeof parsed.showPerfHud === 'boolean'
            ? parsed.showPerfHud
            : DEFAULT_SETTINGS.showPerfHud,
        keybinds: sanitizeKeybinds(parsed.keybinds),
      };
    } catch {
      return { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } };
    }
  }

  private persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage errors cleanly
    }
  }

  public get(): GameSettings {
    return {
      ...this.settings,
      keybinds: { ...DEFAULT_KEYBINDS, ...(this.settings.keybinds ?? {}) },
    };
  }

  public getKeybinds(): KeybindMap {
    return { ...DEFAULT_KEYBINDS, ...(this.settings.keybinds ?? {}) };
  }

  public setKeybind(action: BindableAction, code: string): KeybindMap {
    const next = this.getKeybinds();
    // Swap if another action already uses that code to avoid silent keybind conflicts!
    for (const k of Object.keys(next) as BindableAction[]) {
      if (k !== action && next[k] === code) {
        next[k] = next[action];
      }
    }
    next[action] = code;
    this.update({ keybinds: next });
    return next;
  }

  public resetKeybinds(): KeybindMap {
    const next = { ...DEFAULT_KEYBINDS };
    this.update({ keybinds: next });
    return next;
  }

  public update(patch: Partial<GameSettings>): void {
    this.settings = {
      ...this.settings,
      ...patch,
      mouseSensitivity: clamp(
        patch.mouseSensitivity ?? this.settings.mouseSensitivity,
        0.3,
        2.5,
      ),
      masterVolume: clamp(
        patch.masterVolume ?? this.settings.masterVolume,
        0,
        1,
      ),
      keybinds: patch.keybinds ? sanitizeKeybinds(patch.keybinds) : this.getKeybinds(),
    };
    this.persist();
    const snapshot = this.get();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  public onChange(listener: (s: GameSettings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
