import type { SettingsManager } from '../core/Settings.ts';
import type { QualityTier, TouchControlsMode } from '../core/Types.ts';

export class PauseMenu {
  private root: HTMLElement;
  private sensInput: HTMLInputElement;
  private sensVal: HTMLElement;
  private volumeInput: HTMLInputElement;
  private volumeVal: HTMLElement;
  private invertYInput: HTMLInputElement;
  private qualitySelect: HTMLSelectElement;
  private touchSelect: HTMLSelectElement;
  private perfHudInput: HTMLInputElement;
  private resumeBtn: HTMLButtonElement;
  private respawnBtn: HTMLButtonElement;

  private settings: SettingsManager;

  constructor(
    settings: SettingsManager,
    callbacks: {
      onResume: () => void;
      onRespawn: () => void;
      onInteractionSound?: () => void;
    },
  ) {
    this.settings = settings;
    this.root = this.requireEl('pause-menu');
    this.sensInput = this.requireEl('setting-sensitivity') as HTMLInputElement;
    this.sensVal = this.requireEl('val-sensitivity');
    this.volumeInput = this.requireEl('setting-volume') as HTMLInputElement;
    this.volumeVal = this.requireEl('val-volume');
    this.invertYInput = this.requireEl('setting-invert-y') as HTMLInputElement;
    this.qualitySelect = this.requireEl('setting-quality') as HTMLSelectElement;
    this.touchSelect = this.requireEl('setting-touch') as HTMLSelectElement;
    this.perfHudInput = this.requireEl('setting-perf-hud') as HTMLInputElement;
    this.resumeBtn = this.requireEl('btn-resume') as HTMLButtonElement;
    this.respawnBtn = this.requireEl('btn-respawn') as HTMLButtonElement;

    this.syncFromSettings();

    this.sensInput.addEventListener('input', () => {
      const val = parseFloat(this.sensInput.value);
      this.sensVal.textContent = `${val.toFixed(1)}x`;
      this.settings.update({ mouseSensitivity: val });
    });

    this.volumeInput.addEventListener('input', () => {
      const pct = parseInt(this.volumeInput.value, 10);
      this.volumeVal.textContent = `${pct}%`;
      this.settings.update({ masterVolume: pct / 100 });
    });

    this.invertYInput.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ invertY: this.invertYInput.checked });
    });

    this.qualitySelect.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ quality: this.qualitySelect.value as QualityTier });
    });

    this.touchSelect.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ touchControls: this.touchSelect.value as TouchControlsMode });
    });

    this.perfHudInput.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ showPerfHud: this.perfHudInput.checked });
    });

    this.resumeBtn.addEventListener('click', () => {
      callbacks.onInteractionSound?.();
      callbacks.onResume();
    });

    this.respawnBtn.addEventListener('click', () => {
      callbacks.onInteractionSound?.();
      callbacks.onRespawn();
      callbacks.onResume();
    });
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing pause menu element #${id}`);
    return el;
  }

  private syncFromSettings(): void {
    const s = this.settings.get();
    this.sensInput.value = s.mouseSensitivity.toFixed(1);
    this.sensVal.textContent = `${s.mouseSensitivity.toFixed(1)}x`;

    const pct = Math.round(s.masterVolume * 100);
    this.volumeInput.value = String(pct);
    this.volumeVal.textContent = `${pct}%`;

    this.invertYInput.checked = s.invertY;
    this.qualitySelect.value = s.quality;
    this.touchSelect.value = s.touchControls;
    this.perfHudInput.checked = s.showPerfHud;
  }

  public setVisible(visible: boolean): void {
    if (visible) {
      this.syncFromSettings();
      this.root.classList.remove('hidden');
    } else {
      this.root.classList.add('hidden');
    }
  }
}
