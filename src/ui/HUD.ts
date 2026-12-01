import type { PlayerTelemetry, WorldBlueprint } from '../core/Types.ts';
import { MiniMap } from './MiniMap.ts';

export class HUD {
  private hudRoot: HTMLElement;
  private moneyEl: HTMLElement;
  private healthFill: HTMLElement;
  private healthText: HTMLElement;
  private staminaFill: HTMLElement;
  private staminaText: HTMLElement;
  private districtEl: HTMLElement;
  private speedEl: HTMLElement;
  private coordsEl: HTMLElement;
  private surfaceEl: HTMLElement;
  private controlsBanner: HTMLElement;
  private miniMap: MiniMap;

  private lastCoords = '';
  private lastDistrict = '';
  private lastSurface = '';
  private lastSpeedLine = '';

  constructor(blueprint: WorldBlueprint) {
    this.hudRoot = this.requireEl('hud');
    this.moneyEl = this.requireEl('hud-money');
    this.healthFill = this.requireEl('hud-health-fill');
    this.healthText = this.requireEl('hud-health-text');
    this.staminaFill = this.requireEl('hud-stamina-fill');
    this.staminaText = this.requireEl('hud-stamina-text');
    this.districtEl = this.requireEl('hud-district');
    this.speedEl = this.requireEl('hud-speed');
    this.coordsEl = this.requireEl('hud-coords');
    this.surfaceEl = this.requireEl('hud-surface');
    this.controlsBanner = this.requireEl('controls-banner');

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
    this.controlsBanner.innerHTML = locked
      ? `<span>Mouse Locked</span><span class="sep">•</span><span><b>WASD</b> Move</span><span class="sep">•</span><span><b>Shift</b> Sprint</span><span class="sep">•</span><span><b>Space</b> Jump</span><span class="sep">•</span><span><b>Esc</b> Pause</span>`
      : `<span>Click viewport to lock mouse (or drag to look)</span><span class="sep">•</span><span><b>WASD</b> Move</span><span class="sep">•</span><span><b>Shift</b> Sprint</span><span class="sep">•</span><span><b>Space</b> Jump</span><span class="sep">•</span><span><b>Esc</b> Pause</span>`;
  }

  public update(telemetry: PlayerTelemetry, cameraYaw: number, fps: number): void {
    this.moneyEl.textContent = `$${telemetry.money.toLocaleString()}`;

    const hp = Math.round(telemetry.health);
    this.healthFill.style.width = `${hp}%`;
    this.healthText.textContent = String(hp);

    const stam = Math.round(telemetry.stamina);
    this.staminaFill.style.width = `${stam}%`;
    this.staminaText.textContent = String(stam);

    if (telemetry.district !== this.lastDistrict) {
      this.lastDistrict = telemetry.district;
      this.districtEl.textContent = telemetry.district;
    }

    const speedLine = `${telemetry.speed.toFixed(1)} m/s • ${telemetry.movementState}`;
    if (speedLine !== this.lastSpeedLine) {
      this.lastSpeedLine = speedLine;
      this.speedEl.textContent = speedLine;
    }

    const coordsLine = `X ${telemetry.x.toFixed(1)} • Y ${telemetry.y.toFixed(1)} • Z ${telemetry.z.toFixed(1)} • ${Math.round(fps)} FPS`;
    if (coordsLine !== this.lastCoords) {
      this.lastCoords = coordsLine;
      this.coordsEl.textContent = coordsLine;
    }

    const surfaceLine = `SURFACE: ${telemetry.surface}`;
    if (surfaceLine !== this.lastSurface) {
      this.lastSurface = surfaceLine;
      this.surfaceEl.textContent = surfaceLine;
    }

    this.miniMap.render(telemetry.x, telemetry.z, telemetry.yaw, cameraYaw);
  }
}
