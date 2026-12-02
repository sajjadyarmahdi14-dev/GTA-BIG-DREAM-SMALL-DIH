import type { GameSettings, QualityTier, TimeOfDayMode, TouchControlsMode } from './Types.ts';

const STORAGE_KEY = 'gta_bdsd_settings_v1';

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
  touchControls: 'auto',
  timeOfDay: 'auto',
  showPerfHud: false,
};

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function isValidQuality(val: unknown): val is QualityTier {
  return val === 'high' || val === 'medium' || val === 'low';
}

function isValidTouchMode(val: unknown): val is TouchControlsMode {
  return val === 'auto' || val === 'on' || val === 'off';
}

function isValidTimeOfDayMode(val: unknown): val is TimeOfDayMode {
  return val === 'auto' || val === 'day' || val === 'evening' || val === 'night';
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
      if (!raw) return { ...DEFAULT_SETTINGS };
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
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  private persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota or restricted-mode errors
    }
  }

  public get(): GameSettings {
    return { ...this.settings };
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
