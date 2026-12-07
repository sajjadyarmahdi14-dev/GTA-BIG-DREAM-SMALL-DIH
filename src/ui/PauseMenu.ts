import type { FullscreenState } from '../core/FullscreenManager.ts';
import type { InputManager } from '../core/InputManager.ts';
import {
  formatKeyCodeLabel,
  KEYBIND_LABELS,
  type SettingsManager,
} from '../core/Settings.ts';
import type {
  BindableAction,
  EffectsIntensity,
  QualityTier,
  TimeOfDayMode,
  TouchControlsMode,
} from '../core/Types.ts';

type PauseTab = 'settings' | 'controls' | 'story';

export class PauseMenu {
  private root: HTMLElement;
  private sensInput: HTMLInputElement;
  private sensVal: HTMLElement;
  private volumeInput: HTMLInputElement;
  private volumeVal: HTMLElement;
  private mutedInput: HTMLInputElement;
  private invertYInput: HTMLInputElement;
  private qualitySelect: HTMLSelectElement;
  private effectsSelect: HTMLSelectElement;
  private touchSelect: HTMLSelectElement;
  private timeSelect: HTMLSelectElement;
  private perfHudInput: HTMLInputElement;
  private resumeBtn: HTMLButtonElement;
  private showcaseBtn: HTMLButtonElement;
  private respawnBtn: HTMLButtonElement;
  private resetStoryBtn: HTMLButtonElement;
  private fullscreenBtn: HTMLButtonElement;
  private fullscreenNoteEl: HTMLElement;
  private keybindRowsEl: HTMLElement;
  private resetKeybindsBtn: HTMLButtonElement;
  private missionSummaryEl: HTMLElement;
  private consequenceSummaryEl: HTMLElement | null;

  private tabButtons: HTMLButtonElement[];
  private panes: Record<PauseTab, HTMLElement>;
  private activeTab: PauseTab = 'settings';
  private awaitingBindAction: BindableAction | null = null;

  private onGetMissionSummary?: () => string;
  private onGetConsequenceSummary?: () => string;
  private onGetFullscreenState?: () => FullscreenState;
  private onToggleFullscreen?: () => void;
  private onInteractionSound?: () => void;

  private settings: SettingsManager;
  private input?: InputManager;

  constructor(
    settings: SettingsManager,
    callbacks: {
      onResume: () => void;
      onOpenShowcase?: () => void;
      onRespawn: () => void;
      onResetStory?: () => void;
      getMissionSummary?: () => string;
      getConsequenceSummary?: () => string;
      getFullscreenState?: () => FullscreenState;
      onToggleFullscreen?: () => void;
      onInteractionSound?: () => void;
      input?: InputManager;
    },
  ) {
    this.settings = settings;
    this.input = callbacks.input;
    this.onGetMissionSummary = callbacks.getMissionSummary;
    this.onGetConsequenceSummary = callbacks.getConsequenceSummary;
    this.onGetFullscreenState = callbacks.getFullscreenState;
    this.onToggleFullscreen = callbacks.onToggleFullscreen;
    this.onInteractionSound = callbacks.onInteractionSound;

    this.root = this.requireEl('pause-menu');
    this.sensInput = this.requireEl('setting-sensitivity') as HTMLInputElement;
    this.sensVal = this.requireEl('val-sensitivity');
    this.volumeInput = this.requireEl('setting-volume') as HTMLInputElement;
    this.volumeVal = this.requireEl('val-volume');
    this.mutedInput = this.requireEl('setting-muted') as HTMLInputElement;
    this.invertYInput = this.requireEl('setting-invert-y') as HTMLInputElement;
    this.qualitySelect = this.requireEl('setting-quality') as HTMLSelectElement;
    this.effectsSelect = this.requireEl('setting-effects-intensity') as HTMLSelectElement;
    this.touchSelect = this.requireEl('setting-touch') as HTMLSelectElement;
    this.timeSelect = this.requireEl('setting-time-of-day') as HTMLSelectElement;
    this.perfHudInput = this.requireEl('setting-perf-hud') as HTMLInputElement;
    this.resumeBtn = this.requireEl('btn-resume') as HTMLButtonElement;
    this.showcaseBtn = this.requireEl('btn-character-showcase') as HTMLButtonElement;
    this.respawnBtn = this.requireEl('btn-respawn') as HTMLButtonElement;
    this.resetStoryBtn = this.requireEl('btn-reset-save') as HTMLButtonElement;
    this.fullscreenBtn = this.requireEl('btn-pause-fullscreen') as HTMLButtonElement;
    this.fullscreenNoteEl = this.requireEl('pause-fullscreen-note');
    this.keybindRowsEl = this.requireEl('pause-keybind-rows');
    this.resetKeybindsBtn = this.requireEl('btn-reset-keybinds') as HTMLButtonElement;
    this.missionSummaryEl = this.requireEl('pause-mission-summary');
    this.consequenceSummaryEl = document.getElementById('pause-consequence-ledger');

    this.tabButtons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-pause-tab]'));
    this.panes = {
      settings: this.requireEl('pause-pane-settings'),
      controls: this.requireEl('pause-pane-controls'),
      story: this.requireEl('pause-pane-story'),
    };

    for (const btn of this.tabButtons) {
      btn.addEventListener('click', () => {
        const nextTab = (btn.dataset.pauseTab as PauseTab) ?? 'settings';
        this.onInteractionSound?.();
        this.setActiveTab(nextTab);
      });
    }

    this.syncFromSettings();
    this.renderKeybinds();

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

    this.mutedInput.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ muted: this.mutedInput.checked });
    });

    this.invertYInput.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ invertY: this.invertYInput.checked });
    });

    this.qualitySelect.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ quality: this.qualitySelect.value as QualityTier });
    });

    this.effectsSelect.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ effectsIntensity: this.effectsSelect.value as EffectsIntensity });
    });

    this.touchSelect.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ touchControls: this.touchSelect.value as TouchControlsMode });
    });

    this.timeSelect.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ timeOfDay: this.timeSelect.value as TimeOfDayMode });
    });

    this.perfHudInput.addEventListener('change', () => {
      callbacks.onInteractionSound?.();
      this.settings.update({ showPerfHud: this.perfHudInput.checked });
    });

    this.fullscreenBtn.addEventListener('click', () => {
      callbacks.onInteractionSound?.();
      this.onToggleFullscreen?.();
      window.setTimeout(() => this.syncFullscreenState(), 120);
    });

    this.resetKeybindsBtn.addEventListener('click', () => {
      callbacks.onInteractionSound?.();
      this.cancelRebind();
      const next = this.settings.resetKeybinds();
      this.input?.setKeybinds(next);
      this.renderKeybinds();
    });

    this.resumeBtn.addEventListener('click', () => {
      this.cancelRebind();
      callbacks.onInteractionSound?.();
      callbacks.onResume();
    });

    this.showcaseBtn.addEventListener('click', () => {
      this.cancelRebind();
      callbacks.onInteractionSound?.();
      callbacks.onOpenShowcase?.();
    });

    this.respawnBtn.addEventListener('click', () => {
      this.cancelRebind();
      callbacks.onInteractionSound?.();
      callbacks.onRespawn();
      callbacks.onResume();
    });

    this.resetStoryBtn.addEventListener('click', () => {
      this.cancelRebind();
      callbacks.onInteractionSound?.();
      callbacks.onResetStory?.();
      this.syncFromSettings();
    });
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing pause menu element #${id}`);
    return el;
  }

  public setActiveTab(tab: PauseTab): void {
    this.activeTab = tab;
    this.cancelRebind();
    for (const btn of this.tabButtons) {
      btn.classList.toggle('is-active', btn.dataset.pauseTab === tab);
    }
    (Object.keys(this.panes) as PauseTab[]).forEach((k) => {
      this.panes[k].classList.toggle('hidden', k !== tab);
    });
    if (tab === 'controls') {
      this.renderKeybinds();
    } else if (tab === 'story') {
      this.syncStoryLabels();
    } else {
      this.syncFullscreenState();
    }
  }

  private cancelRebind(): void {
    if (!this.awaitingBindAction) return;
    this.awaitingBindAction = null;
    this.input?.setRebindCapture(null);
    this.renderKeybinds();
  }

  public syncFullscreenState(): void {
    if (!this.onGetFullscreenState) return;
    const st = this.onGetFullscreenState();
    this.fullscreenNoteEl.textContent = st.note;
    this.fullscreenBtn.textContent = st.active ? 'Exit Fullscreen' : st.supported ? 'Enter Fullscreen' : 'Fit Viewport';
  }

  private renderKeybinds(): void {
    const map = this.settings.getKeybinds();
    this.keybindRowsEl.innerHTML = '';
    for (const item of KEYBIND_LABELS) {
      const row = document.createElement('div');
      row.className = 'keybind-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'keybind-label';
      nameEl.textContent = item.label;

      const btn = document.createElement('button');
      btn.type = 'button';
      const listening = this.awaitingBindAction === item.action;
      btn.className = `keybind-btn${listening ? ' is-listening' : ''}`;
      btn.dataset.action = item.action;
      btn.textContent = listening ? 'Press Key...' : formatKeyCodeLabel(map[item.action]);

      btn.addEventListener('click', () => {
        this.onInteractionSound?.();
        if (!this.input) return;
        this.awaitingBindAction = item.action;
        this.renderKeybinds();
        this.input.setRebindCapture((code) => {
          this.awaitingBindAction = null;
          if (code) {
            const updated = this.settings.setKeybind(item.action, code);
            this.input?.setKeybinds(updated);
          }
          this.renderKeybinds();
        });
      });

      row.appendChild(nameEl);
      row.appendChild(btn);
      this.keybindRowsEl.appendChild(row);
    }
  }

  private syncStoryLabels(): void {
    if (this.onGetMissionSummary) {
      this.missionSummaryEl.textContent = this.onGetMissionSummary();
    }
    if (this.consequenceSummaryEl && this.onGetConsequenceSummary) {
      this.consequenceSummaryEl.textContent = this.onGetConsequenceSummary();
    }
  }

  private syncFromSettings(): void {
    const s = this.settings.get();
    this.sensInput.value = s.mouseSensitivity.toFixed(1);
    this.sensVal.textContent = `${s.mouseSensitivity.toFixed(1)}x`;

    const pct = Math.round(s.masterVolume * 100);
    this.volumeInput.value = String(pct);
    this.volumeVal.textContent = `${pct}%`;

    this.mutedInput.checked = s.muted;
    this.invertYInput.checked = s.invertY;
    this.qualitySelect.value = s.quality;
    this.effectsSelect.value = s.effectsIntensity;
    this.touchSelect.value = s.touchControls;
    this.timeSelect.value = s.timeOfDay;
    this.perfHudInput.checked = s.showPerfHud;
    this.syncStoryLabels();
    this.syncFullscreenState();
  }

  public setVisible(visible: boolean): void {
    if (visible) {
      this.syncFromSettings();
      this.renderKeybinds();
      this.setActiveTab(this.activeTab);
      this.root.classList.remove('hidden');
    } else {
      this.cancelRebind();
      this.root.classList.add('hidden');
    }
  }
}
