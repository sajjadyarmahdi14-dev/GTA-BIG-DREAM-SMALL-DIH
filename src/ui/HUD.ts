import type { PlayerTelemetry, WorldBlueprint } from '../core/Types.ts';
import type { MissionRadarMarker } from '../missions/MissionTypes.ts';
import type { NPCMiniMapMarker } from '../npcs/NPCManager.ts';
import type { DrivingTelemetry } from '../vehicles/VehicleTypes.ts';
import { MiniMap, type MiniMapVehicleMarker } from './MiniMap.ts';

const SPEEDO_ARC_MAX = 100;

export class HUD {
  private hudRoot: HTMLElement;
  private moneyEl: HTMLElement;
  private healthFill: HTMLElement;
  private healthText: HTMLElement;
  private staminaRow: HTMLElement;
  private staminaFill: HTMLElement;
  private staminaText: HTMLElement;
  private districtEl: HTMLElement;
  private timeEl: HTMLElement;
  private speedEl: HTMLElement;
  private coordsEl: HTMLElement;
  private surfaceEl: HTMLElement;
  private controlsBanner: HTMLElement;

  private drivingHud: HTMLElement;
  private drivingVehicleName: HTMLElement;
  private drivingStateBadge: HTMLElement;
  private speedoArcFill: SVGPathElement;
  private drivingSpeedKmh: HTMLElement;
  private drivingGear: HTMLElement;
  private drivingBoostFill: HTMLElement;

  private interactionPrompt: HTMLButtonElement;
  private promptVehicleName: HTMLElement;
  private activityPrompt: HTMLButtonElement;
  private promptActivityText: HTMLElement;
  private talkPrompt: HTMLButtonElement;
  private promptTalkName: HTMLElement;
  private weaponsBtn: HTMLButtonElement;
  private mapBtn: HTMLButtonElement;
  private packBtn: HTMLButtonElement;
  private fullscreenBtn: HTMLButtonElement;
  private muteBtn: HTMLButtonElement;
  private transitionCurtain: HTMLElement;
  private wantedRow: HTMLElement;
  private wantedStars: HTMLElement;
  private wantedStateEl: HTMLElement;
  private barkToast: HTMLElement;
  private barkSpeaker: HTMLElement;
  private barkText: HTMLElement;

  private miniMap: MiniMap;

  private lastCoords = '';
  private lastDistrict = '';
  private lastTimeText = '';
  private lastSurface = '';
  private lastSpeedLine = '';
  private lastMoney = -1;
  private lastHp = -1;
  private lastStam = -1;
  private lastInteractKey = '';
  private lastActivityKey = '';
  private lastTalkKey = '';
  private lastWantedKey = '';
  private lastBarkKey = '';
  private lastMutedState = false;
  private lastFsActive: boolean | null = null;
  private transitionTimeoutId: number | null = null;
  private lastDrivingMode = false;
  private pointerLocked = false;

  constructor(
    blueprint: WorldBlueprint,
    onPromptClick?: () => void,
    onTalkPromptClick?: () => void,
    onPackClick?: () => void,
    onMuteClick?: () => void,
    onMapClick?: () => void,
    onWeaponsClick?: () => void,
    onFullscreenClick?: () => void,
  ) {
    this.hudRoot = this.requireEl('hud');
    this.moneyEl = this.requireEl('hud-money');
    this.healthFill = this.requireEl('hud-health-fill');
    this.healthText = this.requireEl('hud-health-text');
    this.staminaRow = this.requireEl('hud-stamina-row');
    this.staminaFill = this.requireEl('hud-stamina-fill');
    this.staminaText = this.requireEl('hud-stamina-text');
    this.districtEl = this.requireEl('hud-district');
    this.timeEl = this.requireEl('hud-time');
    this.speedEl = this.requireEl('hud-speed');
    this.coordsEl = this.requireEl('hud-coords');
    this.surfaceEl = this.requireEl('hud-surface');
    this.controlsBanner = this.requireEl('controls-banner');

    this.drivingHud = this.requireEl('driving-hud');
    this.drivingVehicleName = this.requireEl('driving-vehicle-name');
    this.drivingStateBadge = this.requireEl('driving-state-badge');
    this.speedoArcFill = this.requireEl('speedo-arc-fill') as unknown as SVGPathElement;
    this.drivingSpeedKmh = this.requireEl('driving-speed-kmh');
    this.drivingGear = this.requireEl('driving-gear');
    this.drivingBoostFill = this.requireEl('driving-boost-fill');

    this.interactionPrompt = this.requireEl('interaction-prompt') as HTMLButtonElement;
    this.promptVehicleName = this.requireEl('prompt-vehicle-name');
    if (onPromptClick) {
      this.interactionPrompt.addEventListener('click', onPromptClick);
    }

    this.talkPrompt = this.requireEl('talk-prompt') as HTMLButtonElement;
    this.promptTalkName = this.requireEl('prompt-talk-name');
    if (onTalkPromptClick) {
      this.talkPrompt.addEventListener('click', onTalkPromptClick);
    }

    this.activityPrompt = this.requireEl('activity-prompt') as HTMLButtonElement;
    this.promptActivityText = this.requireEl('prompt-activity-text');
    if (onTalkPromptClick) {
      this.activityPrompt.addEventListener('click', onTalkPromptClick);
    }

    this.weaponsBtn = this.requireEl('btn-hud-weapons') as HTMLButtonElement;
    if (onWeaponsClick) {
      this.weaponsBtn.addEventListener('click', onWeaponsClick);
    }

    this.mapBtn = this.requireEl('btn-hud-map') as HTMLButtonElement;
    if (onMapClick) {
      this.mapBtn.addEventListener('click', onMapClick);
    }

    this.packBtn = this.requireEl('btn-hud-pack') as HTMLButtonElement;
    if (onPackClick) {
      this.packBtn.addEventListener('click', onPackClick);
    }

    this.fullscreenBtn = this.requireEl('btn-hud-fs') as HTMLButtonElement;
    if (onFullscreenClick) {
      this.fullscreenBtn.addEventListener('click', onFullscreenClick);
    }

    this.muteBtn = this.requireEl('btn-hud-mute') as HTMLButtonElement;
    if (onMuteClick) {
      this.muteBtn.addEventListener('click', onMuteClick);
    }

    this.transitionCurtain = this.requireEl('transition-curtain');

    this.wantedRow = this.requireEl('hud-wanted-row');
    this.wantedStars = this.requireEl('hud-wanted-stars');
    this.wantedStateEl = this.requireEl('hud-wanted-state');
    this.barkToast = this.requireEl('bark-toast');
    this.barkSpeaker = this.requireEl('bark-speaker');
    this.barkText = this.requireEl('bark-text');

    const mapCanvas = this.requireEl('minimap-canvas') as HTMLCanvasElement;
    this.miniMap = new MiniMap(mapCanvas, blueprint);
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) {
      throw new Error(`Missing required HUD element #${id}`);
    }
    return el;
  }

  public show(): void {
    this.hudRoot.classList.remove('hidden');
  }

  public hide(): void {
    this.hudRoot.classList.add('hidden');
  }

  public setPointerLockedHint(locked: boolean): void {
    this.pointerLocked = locked;
    this.refreshControlsBanner();
  }

  public setDialogueOpen(open: boolean): void {
    this.controlsBanner.classList.toggle('hidden', open);
  }

  private refreshControlsBanner(): void {
    if (this.lastDrivingMode) {
      this.controlsBanner.innerHTML =
        `<span><b>W/S</b> Gas / Brake</span><span class="sep">•</span>` +
        `<span><b>A/D</b> Steer</span><span class="sep">•</span>` +
        `<span><b>Space</b> Handbrake</span><span class="sep">•</span>` +
        `<span><b>Shift</b> Boost</span><span class="sep">•</span>` +
        `<span><b>F</b> Exit</span><span class="sep">•</span>` +
        `<span><b>Esc</b> Pause</span>`;
    } else {
      const lookHint = this.pointerLocked
        ? 'Mouse Locked'
        : 'Click viewport to lock mouse (or drag to look)';
      this.controlsBanner.innerHTML =
        `<span>${lookHint}</span><span class="sep">•</span>` +
        `<span><b>WASD</b> Move</span><span class="sep">•</span>` +
        `<span><b>RMB</b> Aim</span><span class="sep">•</span>` +
        `<span><b>LMB</b> Fire/Hit</span><span class="sep">•</span>` +
        `<span><b>R</b> Reload</span><span class="sep">•</span>` +
        `<span><b>Tab</b> Wpn</span><span class="sep">•</span>` +
        `<span><b>M</b> Map</span><span class="sep">•</span>` +
        `<span><b>E</b> Interact</span><span class="sep">•</span>` +
        `<span><b>F</b> Car</span><span class="sep">•</span>` +
        `<span><b>H</b> Fullscr</span><span class="sep">•</span>` +
        `<span><b>Esc</b> Pause</span>`;
    }
  }

  public setInteractionPrompt(vehicleName: string | null): void {
    const next = vehicleName && !this.lastDrivingMode ? vehicleName : '';
    if (next === this.lastInteractKey) return;
    this.lastInteractKey = next;
    if (next) {
      this.promptVehicleName.textContent = next;
      this.interactionPrompt.classList.remove('hidden');
    } else {
      this.interactionPrompt.classList.add('hidden');
    }
  }

  public setTalkPrompt(npcName: string | null): void {
    const next = npcName && !this.lastDrivingMode ? npcName : '';
    if (next === this.lastTalkKey) return;
    this.lastTalkKey = next;
    if (next) {
      this.promptTalkName.textContent = next;
      this.talkPrompt.classList.remove('hidden');
    } else {
      this.talkPrompt.classList.add('hidden');
    }
  }

  public setActivityPrompt(actionText: string | null): void {
    const next = actionText && !this.lastDrivingMode ? actionText : '';
    if (next === this.lastActivityKey) return;
    this.lastActivityKey = next;
    if (next) {
      this.promptActivityText.textContent = next;
      this.activityPrompt.classList.remove('hidden');
    } else {
      this.activityPrompt.classList.add('hidden');
    }
  }

  public setMutedState(muted: boolean): void {
    if (muted === this.lastMutedState && this.muteBtn.textContent) return;
    this.lastMutedState = muted;
    this.muteBtn.textContent = muted ? 'MUTED' : 'AUDIO ON';
    this.muteBtn.classList.toggle('is-muted', muted);
  }

  public setFullscreenState(active: boolean, supported: boolean): void {
    if (this.lastFsActive === active) return;
    this.lastFsActive = active;
    this.fullscreenBtn.textContent = active ? 'EXIT FS (H)' : supported ? 'FULLSCREEN' : 'VIEW FIT';
    this.fullscreenBtn.classList.toggle('is-fs-active', active);
  }

  public flashTransition(holdMs = 240): void {
    if (this.transitionTimeoutId !== null) {
      window.clearTimeout(this.transitionTimeoutId);
    }
    this.transitionCurtain.classList.add('is-active');
    this.transitionTimeoutId = window.setTimeout(() => {
      this.transitionCurtain.classList.remove('is-active');
      this.transitionTimeoutId = null;
    }, holdMs);
  }

  public setWantedState(level: number, evading: boolean): void {
    const key = level <= 0 ? '0' : `${level}:${evading ? 1 : 0}`;
    if (key === this.lastWantedKey) return;
    this.lastWantedKey = key;
    if (level <= 0) {
      this.wantedRow.classList.add('hidden');
      this.wantedRow.classList.remove('is-evading');
      return;
    }
    this.wantedRow.classList.remove('hidden');
    this.wantedRow.classList.toggle('is-evading', evading);
    this.wantedStars.textContent = '★'.repeat(level) + '☆'.repeat(5 - level);
    this.wantedStateEl.textContent = evading ? 'EVADING' : 'WANTED';
  }

  public setBarkBanner(bark: { speaker: string; text: string } | null): void {
    const key = bark ? `${bark.speaker}:${bark.text}` : '';
    if (key === this.lastBarkKey) return;
    this.lastBarkKey = key;
    if (!bark) {
      this.barkToast.classList.add('hidden');
      return;
    }
    this.barkSpeaker.textContent = bark.speaker;
    this.barkText.textContent = bark.text;
    this.barkToast.classList.remove('hidden');
  }

  public update(
    telemetry: PlayerTelemetry,
    driving: DrivingTelemetry | null,
    cameraYaw: number,
    fps: number,
    vehicles: readonly MiniMapVehicleMarker[] = [],
    npcs: readonly NPCMiniMapMarker[] = [],
    missionMarker: MissionRadarMarker | null = null,
    timeLabel = '15:30 • DAY',
    interiorInfo: { title: string; roomW: number; roomD: number; localX: number; localZ: number; exitZ: number } | null = null,
  ): void {
    const isDriving = driving !== null;
    if (isDriving !== this.lastDrivingMode) {
      this.lastDrivingMode = isDriving;
      this.drivingHud.classList.toggle('hidden', !isDriving);
      this.staminaRow.classList.toggle('hidden', isDriving);
      if (isDriving) {
        this.interactionPrompt.classList.add('hidden');
        this.activityPrompt.classList.add('hidden');
        this.talkPrompt.classList.add('hidden');
      }
      this.refreshControlsBanner();
    }

    const cash = Math.round(telemetry.money);
    if (cash !== this.lastMoney) {
      const gained = this.lastMoney >= 0 && cash > this.lastMoney;
      this.lastMoney = cash;
      this.moneyEl.textContent = `$${cash.toLocaleString()}`;
      if (gained) {
        this.moneyEl.classList.remove('is-gain');
        void this.moneyEl.offsetWidth;
        this.moneyEl.classList.add('is-gain');
      }
    }

    const hp = Math.round(telemetry.health);
    if (hp !== this.lastHp) {
      this.lastHp = hp;
      this.healthFill.style.width = `${hp}%`;
      this.healthText.textContent = String(hp);
    }

    if (!isDriving) {
      const stam = Math.round(telemetry.stamina);
      if (stam !== this.lastStam) {
        this.lastStam = stam;
        this.staminaFill.style.width = `${stam}%`;
        this.staminaText.textContent = String(stam);
      }
    }

    const districtLabel = interiorInfo ? interiorInfo.title.toUpperCase() : telemetry.district;
    if (districtLabel !== this.lastDistrict) {
      this.lastDistrict = districtLabel;
      this.districtEl.textContent = districtLabel;
    }

    if (timeLabel !== this.lastTimeText) {
      this.lastTimeText = timeLabel;
      this.timeEl.textContent = timeLabel;
    }

    const speedLine = isDriving
      ? `${driving.speedKmh} KM/H • DRIVING`
      : `${telemetry.speed.toFixed(1)} m/s • ${telemetry.movementState}`;
    if (speedLine !== this.lastSpeedLine) {
      this.lastSpeedLine = speedLine;
      this.speedEl.textContent = speedLine;
    }

    const coordsLine = `X ${telemetry.x.toFixed(1)} • Y ${telemetry.y.toFixed(1)} • Z ${telemetry.z.toFixed(1)} • ${Math.round(fps)} FPS`;
    if (coordsLine !== this.lastCoords) {
      this.lastCoords = coordsLine;
      this.coordsEl.textContent = coordsLine;
    }

    const surfaceLine = isDriving ? `VEHICLE: ${driving.kind.toUpperCase()}` : `SURFACE: ${telemetry.surface}`;
    if (surfaceLine !== this.lastSurface) {
      this.lastSurface = surfaceLine;
      this.surfaceEl.textContent = surfaceLine;
    }

    if (driving) {
      this.drivingVehicleName.textContent = driving.vehicleName;
      this.drivingSpeedKmh.textContent = String(driving.speedKmh);
      this.drivingGear.textContent = driving.gearLabel;
      this.drivingBoostFill.style.width = `${Math.round(driving.boostFuel)}%`;

      const ratio = Math.min(1, driving.speedKmh / 150);
      this.speedoArcFill.style.strokeDashoffset = String(SPEEDO_ARC_MAX * (1 - ratio));
      this.speedoArcFill.style.stroke = driving.boosting
        ? '#58c0ff'
        : driving.isDrifting
          ? '#ff5f57'
          : '#f2a93b';

      if (driving.boosting) {
        this.drivingStateBadge.textContent = 'BOOST';
        this.drivingStateBadge.classList.add('is-boost');
        this.drivingStateBadge.classList.remove('hidden');
      } else if (driving.isDrifting) {
        this.drivingStateBadge.textContent = 'DRIFT';
        this.drivingStateBadge.classList.remove('is-boost');
        this.drivingStateBadge.classList.remove('hidden');
      } else {
        this.drivingStateBadge.classList.add('hidden');
      }
    }

    this.miniMap.render(telemetry.x, telemetry.z, telemetry.yaw, cameraYaw, vehicles, npcs, missionMarker, isDriving, interiorInfo);
  }
}
