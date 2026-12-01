export interface PerfSnapshot {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  activeNpcs: number;
  totalNpcs: number;
  physicsBodies: number;
  physicsColliders: number;
  renderWidth: number;
  renderHeight: number;
  pixelRatio: number;
  quality: string;
}

export class PerfOverlay {
  private root: HTMLElement;
  private textEl: HTMLElement;
  private visible = false;
  private updateTimer = 0;

  constructor() {
    this.root = this.requireEl('perf-overlay');
    this.textEl = this.requireEl('perf-overlay-body');
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing perf overlay element #${id}`);
    return el;
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.classList.toggle('hidden', !visible);
    if (visible) {
      this.updateTimer = 99;
    }
  }

  public toggle(): boolean {
    this.setVisible(!this.visible);
    return this.visible;
  }

  public update(dt: number, snap: PerfSnapshot): void {
    if (!this.visible) return;
    this.updateTimer += dt;
    if (this.updateTimer < 0.18) return;
    this.updateTimer = 0;

    this.textEl.textContent =
      `FPS: ${Math.round(snap.fps)} (${snap.frameMs.toFixed(1)} ms)\n` +
      `Draw Calls: ${snap.drawCalls}  Tris: ${snap.triangles.toLocaleString()}\n` +
      `Geoms: ${snap.geometries}  Tex: ${snap.textures}\n` +
      `NPCs Active: ${snap.activeNpcs}/${snap.totalNpcs}\n` +
      `Physics: ${snap.physicsBodies} bodies / ${snap.physicsColliders} cols\n` +
      `Res: ${snap.renderWidth}x${snap.renderHeight} @ ${snap.pixelRatio.toFixed(2)}x (${snap.quality})`;
  }
}
