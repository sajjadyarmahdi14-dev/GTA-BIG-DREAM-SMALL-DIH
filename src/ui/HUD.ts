import type { PlayerTelemetry, WorldBlueprint } from '../core/Types.ts';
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

  private miniMap: MiniMap;

  private lastCoords = '';
  private lastDistrict = '';
  private lastSurface = '';
  private lastSpeedLine = '';
  private lastDrivingMode = false;
  private pointerLocked = false;

  constructor(blueprint: WorldBlueprint, onPromptClick?: () => void) {
    this.hudRoot = this.requireEl('hud');
    this.moneyEl = this.requireEl('hud-money');
    this.healthFill = this.requireEl('hud-health-fill');
    this.healthText = this.requireEl('hud-health-text');
    this.staminaRow = this.requireEl('hud-stamina-row');
    this.staminaFill = this.requireEl('hud-stamina-fill');
    this.staminaText = this.requireEl('hud-stamina-text');
    this.districtEl = this.requireEl('hud-district');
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

  public setPointerLockedHint(locked: boolean): void {
    this.pointerLocked = locked;
    this.refreshControlsBanner();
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
        `<span><b>Shift</b> Sprint</span><span class="sep">•</span>` +
        `<span><b>Space</b> Jump</span><span class="sep">•</span>` +
        `<span><b>F</b> Enter Car</span><span class="sep">•</span>` +
        `<span><b>Esc</b> Pause</span>`;
    }
  }

  public setInteractionPrompt(vehicleName: string | null): void {
    if (vehicleName && !this.lastDrivingMode) {
      this.promptVehicleName.textContent = vehicleName;
      this.interactionPrompt.classList.remove('hidden');
    } else {
      this.interactionPrompt.classList.add('hidden');
    }
  }

  public update(
    telemetry: PlayerTelemetry,
    driving: DrivingTelemetry | null,
    cameraYaw: number,
    fps: number,
    vehicles: readonly MiniMapVehicleMarker[] = [],
  ): void {
    const isDriving = driving !== null;
    if (isDriving !== this.lastDrivingMode) {
      this.lastDrivingMode = isDriving;
      this.drivingHud.classList.toggle('hidden', !isDriving);
      this.staminaRow.classList.toggle('hidden', isDriving);
      if (isDriving) {
        this.interactionPrompt.classList.add('hidden');
      }
      this.refreshControlsBanner();
    }

    this.moneyEl.textContent = `$${telemetry.money.toLocaleString()}`;

    const hp = Math.round(telemetry.health);
    this.healthFill.style.width = `${hp}%`;
    this.healthText.textContent = String(hp);

    if (!isDriving) {
      const stam = Math.round(telemetry.stamina);
      this.staminaFill.style.width = `${stam}%`;
      this.staminaText.textContent = String(stam);
    }

    if (telemetry.district !== this.lastDistrict) {
      this.lastDistrict = telemetry.district;
      this.districtEl.textContent = telemetry.district;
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

    this.miniMap.render(telemetry.x, telemetry.z, telemetry.yaw, cameraYaw, vehicles);
  }
}
