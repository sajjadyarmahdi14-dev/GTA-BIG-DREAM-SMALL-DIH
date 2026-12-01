import type { WorldBlueprint } from '../core/Types.ts';

const RADAR_RADIUS_METERS = 76;

export interface MiniMapVehicleMarker {
  x: number;
  z: number;
  yaw: number;
  isTraffic: boolean;
  occupied: boolean;
}

export class MiniMap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private blueprint: WorldBlueprint;

  constructor(canvas: HTMLCanvasElement, blueprint: WorldBlueprint) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D context for MiniMap');
    }
    this.ctx = ctx;
    this.blueprint = blueprint;
  }

  public render(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    cameraYaw: number,
    vehicles: readonly MiniMapVehicleMarker[] = [],
  ): void {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = (w / 2) / RADAR_RADIUS_METERS;

    ctx.clearRect(0, 0, w, h);

    // Base basin terrain color
    ctx.fillStyle = '#253127';
    ctx.fillRect(0, 0, w, h);

    // World elements (North-up: world +X -> canvas +X, world +Z -> canvas +Y)
    for (const r of this.blueprint.miniMapRects) {
      const sx = cx + (r.x - playerX) * scale;
      const sy = cy + (r.z - playerZ) * scale;
      const sw = r.width * scale;
      const sh = r.depth * scale;

      if (sx + sw / 2 < -4 || sx - sw / 2 > w + 4 || sy + sh / 2 < -4 || sy - sh / 2 > h + 4) {
        continue;
      }

      switch (r.kind) {
        case 'road':
          ctx.fillStyle = '#24272e';
          break;
        case 'block':
          ctx.fillStyle = '#474c54';
          break;
        case 'park':
          ctx.fillStyle = '#3c6134';
          break;
        case 'plaza':
          ctx.fillStyle = '#8b7960';
          break;
        case 'building':
          ctx.fillStyle = '#736d65';
          break;
        case 'water':
          ctx.fillStyle = '#337d99';
          break;
      }

      ctx.fillRect(sx - sw / 2, sy - sh / 2, sw, sh);

      if (r.kind === 'building') {
        ctx.strokeStyle = 'rgba(20, 22, 26, 0.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx - sw / 2, sy - sh / 2, sw, sh);
      }
    }

    // Draw nearby vehicles on radar
    for (const v of vehicles) {
      if (v.occupied) continue;
      const vx = cx + (v.x - playerX) * scale;
      const vy = cy + (v.z - playerZ) * scale;
      if (Math.hypot(vx - cx, vy - cy) > w / 2 - 4) continue;

      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(-v.yaw);
      ctx.fillStyle = v.isTraffic ? '#f5b841' : '#58b8ff';
      ctx.fillRect(-2.2, -3.4, 4.4, 6.8);
      ctx.restore();
    }

    // Subtle range ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.28, 0, Math.PI * 2);
    ctx.stroke();

    // Camera view cone
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-cameraYaw);
    const coneGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
    coneGrad.addColorStop(0, 'rgba(247, 194, 82, 0.34)');
    coneGrad.addColorStop(1, 'rgba(247, 194, 82, 0)');
    ctx.fillStyle = coneGrad;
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
