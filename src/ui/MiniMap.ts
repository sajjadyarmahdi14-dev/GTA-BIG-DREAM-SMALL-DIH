import type { WorldBlueprint } from '../core/Types.ts';
import type { NPCMiniMapMarker } from '../npcs/NPCManager.ts';

const RADAR_RADIUS_METERS = 76;
const WORLD_MAP_EXTENT = 240; // covers [-240..240] meters cleanly
const STATIC_CACHE_PX_PER_METER = 1.25;

export interface MiniMapVehicleMarker {
  x: number;
  z: number;
  yaw: number;
  isTraffic: boolean;
  isPolice?: boolean;
  occupied: boolean;
}

export class MiniMap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private staticCanvas: HTMLCanvasElement;
  private coneGradient: CanvasGradient;

  constructor(canvas: HTMLCanvasElement, blueprint: WorldBlueprint) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D context for MiniMap');
    }
    this.ctx = ctx;

    this.coneGradient = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
    this.coneGradient.addColorStop(0, 'rgba(247, 194, 82, 0.34)');
    this.coneGradient.addColorStop(1, 'rgba(247, 194, 82, 0)');

    this.staticCanvas = document.createElement('canvas');
    const size = Math.round(WORLD_MAP_EXTENT * 2 * STATIC_CACHE_PX_PER_METER);
    this.staticCanvas.width = size;
    this.staticCanvas.height = size;
    this.bakeStaticWorld(blueprint);
  }

  private bakeStaticWorld(blueprint: WorldBlueprint): void {
    const sCtx = this.staticCanvas.getContext('2d');
    if (!sCtx) return;

    const w = this.staticCanvas.width;
    const halfWorldPx = WORLD_MAP_EXTENT * STATIC_CACHE_PX_PER_METER;
    sCtx.fillStyle = '#253127';
    sCtx.fillRect(0, 0, w, w);

    for (const r of blueprint.miniMapRects) {
      const sx = halfWorldPx + r.x * STATIC_CACHE_PX_PER_METER;
      const sy = halfWorldPx + r.z * STATIC_CACHE_PX_PER_METER;
      const sw = r.width * STATIC_CACHE_PX_PER_METER;
      const sh = r.depth * STATIC_CACHE_PX_PER_METER;

      switch (r.kind) {
        case 'road':
          sCtx.fillStyle = '#24272e';
          break;
        case 'block':
          sCtx.fillStyle = '#474c54';
          break;
        case 'park':
          sCtx.fillStyle = '#3c6134';
          break;
        case 'plaza':
          sCtx.fillStyle = '#8b7960';
          break;
        case 'building':
          sCtx.fillStyle = '#736d65';
          break;
        case 'water':
          sCtx.fillStyle = '#337d99';
          break;
      }

      sCtx.fillRect(sx - sw / 2, sy - sh / 2, sw, sh);
      if (r.kind === 'building') {
        sCtx.strokeStyle = 'rgba(20, 22, 26, 0.7)';
        sCtx.lineWidth = 1;
        sCtx.strokeRect(sx - sw / 2, sy - sh / 2, sw, sh);
      }
    }
  }

  public render(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    cameraYaw: number,
    vehicles: readonly MiniMapVehicleMarker[] = [],
    npcs: readonly NPCMiniMapMarker[] = [],
  ): void {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = (w / 2) / RADAR_RADIUS_METERS;

    ctx.fillStyle = '#253127';
    ctx.fillRect(0, 0, w, h);

    // Copy pre-baked city map window in a single drawImage call
    const worldCenterPx = WORLD_MAP_EXTENT * STATIC_CACHE_PX_PER_METER;
    const srcHalf = RADAR_RADIUS_METERS * STATIC_CACHE_PX_PER_METER;
    const srcX = worldCenterPx + playerX * STATIC_CACHE_PX_PER_METER - srcHalf;
    const srcY = worldCenterPx + playerZ * STATIC_CACHE_PX_PER_METER - srcHalf;
    const srcSize = srcHalf * 2;
    ctx.drawImage(this.staticCanvas, srcX, srcY, srcSize, srcSize, 0, 0, w, h);

    // Draw nearby vehicles on radar
    for (const v of vehicles) {
      if (v.occupied) continue;
      const vx = cx + (v.x - playerX) * scale;
      const vy = cy + (v.z - playerZ) * scale;
      if (Math.hypot(vx - cx, vy - cy) > w / 2 - 4) continue;

      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(-v.yaw);
      ctx.fillStyle = v.isPolice
        ? Math.floor(performance.now() * 0.008) % 2 === 0
          ? '#ff4757'
          : '#3898ff'
        : v.isTraffic
          ? '#f5b841'
          : '#58b8ff';
      ctx.fillRect(-2.2, -3.4, 4.4, 6.8);
      ctx.restore();
    }

    // Draw special characters (clamped to radar edge if out of range), companion, & police officers
    for (const marker of npcs) {
      let mx = cx + (marker.x - playerX) * scale;
      let my = cy + (marker.z - playerZ) * scale;
      const distPx = Math.hypot(mx - cx, my - cy);
      const maxRim = w / 2 - 11;

      if (distPx > maxRim) {
        if (marker.kind === 'police') continue;
        mx = cx + ((mx - cx) / distPx) * maxRim;
        my = cy + ((my - cy) / distPx) * maxRim;
      }

      if (marker.kind === 'special' && marker.label) {
        ctx.save();
        ctx.fillStyle = marker.color;
        ctx.strokeStyle = '#12141a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mx, my, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#12141a';
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(marker.label, mx, my + 0.5);
        ctx.restore();
      } else {
        ctx.save();
        ctx.fillStyle =
          marker.kind === 'police'
            ? Math.floor(performance.now() * 0.008) % 2 === 0
              ? '#4da3ff'
              : '#ff4e5b'
            : marker.color;
        ctx.strokeStyle = '#12141a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx, my, marker.kind === 'companion' ? 5 : 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Subtle range ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.28, 0, Math.PI * 2);
    ctx.stroke();

    // Camera view cone (uses pre-created gradient)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-cameraYaw);
    ctx.fillStyle = this.coneGradient;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 34, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Player directional chevron
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-playerYaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#14161b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
