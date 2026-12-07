import type { WorldBlueprint } from '../core/Types.ts';
import type { MissionRadarMarker } from '../missions/MissionTypes.ts';
import { ENTERABLE_BUILDINGS } from '../interiors/InteriorCatalog.ts';

export class WorldMapModalUI {
  private overlay: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private districtTextEl: HTMLElement;
  private closeBtn: HTMLButtonElement;
  private blueprint: WorldBlueprint;
  private openState = false;
  private onCloseCallback: () => void;

  constructor(blueprint: WorldBlueprint, onClose: () => void) {
    this.blueprint = blueprint;
    this.onCloseCallback = onClose;
    this.overlay = this.requireEl('world-map-overlay');
    this.canvas = this.requireEl('world-map-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d');
    this.districtTextEl = this.requireEl('world-map-info');
    this.closeBtn = this.requireEl('btn-world-map-close') as HTMLButtonElement;

    this.closeBtn.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing map modal element #${id}`);
    return el;
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public open(): void {
    this.openState = true;
    this.overlay.classList.remove('hidden');
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.overlay.classList.add('hidden');
    this.onCloseCallback();
  }

  public render(
    px: number,
    pz: number,
    pyaw: number,
    districtName: string,
    missionMarker: MissionRadarMarker | null,
    weaponPickups: ReadonlyArray<{ weaponId: string; x: number; z: number; available: boolean }>,
  ): void {
    if (!this.openState || !this.ctx) return;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ext = this.blueprint.worldHalfExtent;
    const toX = (wx: number) => ((wx + ext) / (ext * 2)) * w;
    const toY = (wz: number) => ((wz + ext) / (ext * 2)) * h;
    const scale = w / (ext * 2);

    ctx.fillStyle = '#182420';
    ctx.fillRect(0, 0, w, h);

    for (const r of this.blueprint.miniMapRects) {
      if (r.kind === 'road') ctx.fillStyle = '#2d333c';
      else if (r.kind === 'park') ctx.fillStyle = '#2e5d3a';
      else if (r.kind === 'plaza') ctx.fillStyle = '#8b8373';
      else if (r.kind === 'industrial') ctx.fillStyle = '#4f463c';
      else if (r.kind === 'nightlife') ctx.fillStyle = '#3b2452';
      else if (r.kind === 'commercial') ctx.fillStyle = '#3a4b63';
      else if (r.kind === 'building') ctx.fillStyle = '#191d25';
      else ctx.fillStyle = '#474f5b';

      const rw = Math.max(1.5, r.width * scale);
      const rd = Math.max(1.5, r.depth * scale);
      ctx.fillRect(toX(r.x) - rw * 0.5, toY(r.z) - rd * 0.5, rw, rd);
    }

    // Major District Labels
    const labelZones: Array<{ text: string; x: number; z: number; color: string }> = [
      { text: 'SUNVIEW PARK', x: 0, z: 0, color: '#9cf2ae' },
      { text: 'DOWNTOWN CORE', x: 0, z: -155, color: '#a8d1ff' },
      { text: 'EMERALD PARK', x: 0, z: -256, color: '#9cf2ae' },
      { text: 'HARBORVIEW', x: 205, z: -130, color: '#ffd980' },
      { text: 'NEON QUARTER', x: 205, z: 132, color: '#ff8cd9' },
      { text: 'SOUTHPORT IND.', x: -195, z: 145, color: '#f2b872' },
      { text: 'OAKWOOD', x: -185, z: -115, color: '#cfd9ec' },
      { text: 'SOUTHBAY', x: 15, z: 255, color: '#8de4f2' },
    ];
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const lz of labelZones) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillText(lz.text, toX(lz.x) + 1, toY(lz.z) + 1);
      ctx.fillStyle = lz.color;
      ctx.fillText(lz.text, toX(lz.x), toY(lz.z));
    }

    // Enterable Building Pins
    for (const b of ENTERABLE_BUILDINGS) {
      const bx = toX(b.doorX);
      const by = toY(b.doorZ);
      ctx.fillStyle = `#${b.signColor.toString(16).padStart(6, '0')}`;
      ctx.beginPath();
      ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0d1016';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 9px system-ui, sans-serif';
      ctx.fillText(b.shortLabel, bx, by + 15);
    }

    // Weapon Pickup Icons
    for (const pk of weaponPickups) {
      if (!pk.available) continue;
      const wx = toX(pk.x);
      const wy = toY(pk.z);
      ctx.fillStyle = '#ff6a42';
      ctx.fillRect(wx - 3.5, wy - 3.5, 7, 7);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(wx - 3.5, wy - 3.5, 7, 7);
    }

    // Mission Objective / Starter Marker
    if (missionMarker) {
      const mx = toX(missionMarker.x);
      const my = toY(missionMarker.z);
      ctx.fillStyle = missionMarker.color;
      ctx.beginPath();
      ctx.arc(mx, my, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff5d6';
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.fillText(missionMarker.label.toUpperCase(), mx, my + 18);
    }

    // Player Indicator Arrow
    const pxScr = toX(px);
    const pyScr = toY(pz);
    ctx.save();
    ctx.translate(pxScr, pyScr);
    ctx.rotate(-pyaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#f2a93b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const missionText = missionMarker ? ` • Waypoint: ${missionMarker.label}` : '';
    this.districtTextEl.textContent = `District: ${districtName} (${Math.round(px)}, ${Math.round(pz)})${missionText}`;
  }
}
