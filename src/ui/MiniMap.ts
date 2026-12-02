import type { WorldBlueprint } from '../core/Types.ts';
import { ENTERABLE_BUILDINGS } from '../interiors/InteriorCatalog.ts';
import type { MissionRadarMarker } from '../missions/MissionTypes.ts';
import type { NPCMiniMapMarker } from '../npcs/NPCManager.ts';

const RADAR_RADIUS_FOOT = 84;
const RADAR_RADIUS_VEHICLE = 122;
const WORLD_MAP_EXTENT = 480; // [-480..480] meters playable basin
const CACHE_HALF_METERS = WORLD_MAP_EXTENT + 140; // Extra outer grass margin so edge clamping is never needed
const STATIC_CACHE_PX_PER_METER = 0.52;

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
    const size = Math.round(CACHE_HALF_METERS * 2 * STATIC_CACHE_PX_PER_METER);
    this.staticCanvas.width = size;
    this.staticCanvas.height = size;
    this.bakeStaticWorld(blueprint);
  }

  private bakeStaticWorld(blueprint: WorldBlueprint): void {
    const sCtx = this.staticCanvas.getContext('2d');
    if (!sCtx) return;

    const w = this.staticCanvas.width;
    const halfWorldPx = CACHE_HALF_METERS * STATIC_CACHE_PX_PER_METER;
    sCtx.fillStyle = '#243126';
    sCtx.fillRect(0, 0, w, w);

    // Subtle playable basin border box at +-480m
    const basinOffset = halfWorldPx - WORLD_MAP_EXTENT * STATIC_CACHE_PX_PER_METER;
    const basinSpan = WORLD_MAP_EXTENT * 2 * STATIC_CACHE_PX_PER_METER;
    sCtx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    sCtx.lineWidth = 2;
    sCtx.strokeRect(basinOffset, basinOffset, basinSpan, basinSpan);

    for (const r of blueprint.miniMapRects) {
      const sx = halfWorldPx + r.x * STATIC_CACHE_PX_PER_METER;
      const sy = halfWorldPx + r.z * STATIC_CACHE_PX_PER_METER;
      const sw = r.width * STATIC_CACHE_PX_PER_METER;
      const sh = r.depth * STATIC_CACHE_PX_PER_METER;

      switch (r.kind) {
        case 'road':
          sCtx.fillStyle = '#20232a';
          break;
        case 'block':
          sCtx.fillStyle = '#454b54';
          break;
        case 'commercial':
          sCtx.fillStyle = '#485262';
          break;
        case 'nightlife':
          sCtx.fillStyle = '#3f2e4d';
          break;
        case 'industrial':
          sCtx.fillStyle = '#4c463d';
          break;
        case 'residential':
          sCtx.fillStyle = '#445047';
          break;
        case 'suburbs':
          sCtx.fillStyle = '#395434';
          break;
        case 'park':
          sCtx.fillStyle = '#366032';
          break;
        case 'plaza':
          sCtx.fillStyle = '#8b7960';
          break;
        case 'building':
          sCtx.fillStyle = '#756f67';
          break;
        case 'water':
          sCtx.fillStyle = '#2f7b96';
          break;
      }

      sCtx.fillRect(sx - sw / 2, sy - sh / 2, sw, sh);
      if (r.kind === 'building') {
        sCtx.strokeStyle = 'rgba(16, 18, 22, 0.72)';
        sCtx.lineWidth = 1;
        sCtx.strokeRect(sx - sw / 2, sy - sh / 2, sw, sh);
      }
    }

    // Baked subtle landmark badges
    sCtx.font = 'bold 6.5px system-ui, sans-serif';
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    for (const lm of blueprint.miniMapLandmarks) {
      const lx = halfWorldPx + lm.x * STATIC_CACHE_PX_PER_METER;
      const ly = halfWorldPx + lm.z * STATIC_CACHE_PX_PER_METER - 14 * STATIC_CACHE_PX_PER_METER;
      const pillW = lm.name.length * 4.0 + 6;
      sCtx.fillStyle = 'rgba(14, 17, 24, 0.7)';
      sCtx.fillRect(lx - pillW / 2, ly - 5, pillW, 10);
      sCtx.fillStyle =
        lm.kind === 'nightlife'
          ? '#ff7ad9'
          : lm.kind === 'park'
            ? '#7ef58a'
            : lm.kind === 'industrial'
              ? '#ffae52'
              : '#9cd4ff';
      sCtx.fillText(lm.name, lx, ly + 0.5);
    }
  }

  public render(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    cameraYaw: number,
    vehicles: readonly MiniMapVehicleMarker[] = [],
    npcs: readonly NPCMiniMapMarker[] = [],
    missionMarker: MissionRadarMarker | null = null,
    isDriving = false,
    interiorInfo: { title: string; roomW: number; roomD: number; localX: number; localZ: number; exitZ: number } | null = null,
  ): void {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    if (interiorInfo) {
      ctx.fillStyle = '#181c26';
      ctx.fillRect(0, 0, w, h);
      const scaleIn = Math.min((w - 36) / interiorInfo.roomW, (h - 44) / interiorInfo.roomD);
      const rw = interiorInfo.roomW * scaleIn;
      const rd = interiorInfo.roomD * scaleIn;
      ctx.fillStyle = '#262d3d';
      ctx.strokeStyle = '#f2a93b';
      ctx.lineWidth = 2;
      ctx.fillRect(cx - rw / 2, cy - rd / 2, rw, rd);
      ctx.strokeRect(cx - rw / 2, cy - rd / 2, rw, rd);

      // Exit door marker
      const ex = cx;
      const ey = cy + interiorInfo.exitZ * scaleIn;
      ctx.fillStyle = '#38e38c';
      ctx.fillRect(ex - 10, ey - 3, 20, 6);

      ctx.fillStyle = '#e7edf8';
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(interiorInfo.title.toUpperCase().slice(0, 22), cx, 13);

      const px = cx + interiorInfo.localX * scaleIn;
      const pz = cy + interiorInfo.localZ * scaleIn;
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(-playerYaw);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(5, 5);
      ctx.lineTo(0, 2);
      ctx.lineTo(-5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    const radarRadius = isDriving ? RADAR_RADIUS_VEHICLE : RADAR_RADIUS_FOOT;
    const scale = (w / 2) / radarRadius;

    ctx.fillStyle = '#243126';
    ctx.fillRect(0, 0, w, h);

    // Copy pre-baked city map window in a single drawImage call
    const worldCenterPx = CACHE_HALF_METERS * STATIC_CACHE_PX_PER_METER;
    const srcHalf = radarRadius * STATIC_CACHE_PX_PER_METER;
    const srcSize = srcHalf * 2;
    const maxSrc = Math.max(0, this.staticCanvas.width - srcSize);
    const srcX = Math.max(0, Math.min(maxSrc, worldCenterPx + playerX * STATIC_CACHE_PX_PER_METER - srcHalf));
    const srcY = Math.max(0, Math.min(maxSrc, worldCenterPx + playerZ * STATIC_CACHE_PX_PER_METER - srcHalf));
    ctx.drawImage(this.staticCanvas, srcX, srcY, srcSize, srcSize, 0, 0, w, h);

    // Enterable business door indicators
    for (const bldg of ENTERABLE_BUILDINGS) {
      const bx = cx + (bldg.doorX - playerX) * scale;
      const by = cy + (bldg.doorZ - playerZ) * scale;
      if (Math.hypot(bx - cx, by - cy) > w / 2 - 6) continue;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = `#${bldg.signColor.toString(16).padStart(6, '0')}`;
      ctx.strokeStyle = '#11141c';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.strokeRect(-4.5, -4.5, 9, 9);
      ctx.restore();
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

    // Active Mission / Starter Waypoint (always visible, clamped cleanly to radar perimeter)
    if (missionMarker) {
      let wx = cx + (missionMarker.x - playerX) * scale;
      let wy = cy + (missionMarker.z - playerZ) * scale;
      const distPx = Math.hypot(wx - cx, wy - cy);
      const maxRim = w / 2 - 11;
      if (distPx > maxRim) {
        wx = cx + ((wx - cx) / distPx) * maxRim;
        wy = cy + ((wy - cy) / distPx) * maxRim;
      }

      ctx.save();
      ctx.translate(wx, wy);
      ctx.fillStyle = missionMarker.color;
      ctx.strokeStyle = '#101218';
      ctx.lineWidth = 2;
      if (missionMarker.isObjective) {
        ctx.fillRect(-7, -7, 14, 14);
        ctx.strokeRect(-7, -7, 14, 14);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#0e1116';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(missionMarker.label, 0, 0.5);
      ctx.restore();
    }

    // Camera view cone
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
