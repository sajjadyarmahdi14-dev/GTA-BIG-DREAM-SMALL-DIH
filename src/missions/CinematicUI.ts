export interface CinematicCardSpec {
  kicker: string;
  title: string;
  subtitle?: string;
  durationSec?: number;
  letterbox?: boolean;
  skippable?: boolean;
  camOffset?: { dx: number; dy: number; dz: number; lookDy?: number; fov?: number };
  anchorPos?: { x: number; y: number; z: number };
}

export class CinematicUI {
  private root: HTMLElement;
  private cardEl: HTMLElement;
  private kickerEl: HTMLElement;
  private titleEl: HTMLElement;
  private subEl: HTMLElement;
  private skipBtn: HTMLButtonElement;

  private active = false;
  private timer = 0;
  private currentCard: CinematicCardSpec | null = null;
  private onComplete?: () => void;
  private onClose?: () => void;

  constructor(onClose?: () => void) {
    this.onClose = onClose;
    this.root = this.req('cinematic-overlay');
    this.cardEl = this.req('cinematic-card');
    this.kickerEl = this.req('cinematic-kicker');
    this.titleEl = this.req('cinematic-title');
    this.subEl = this.req('cinematic-sub');
    this.skipBtn = this.req('btn-cinematic-skip') as HTMLButtonElement;

    this.skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.skip();
    });

    window.addEventListener('keydown', this.handleKeyDown, { capture: true });
  }

  private req(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing cinematic UI element #${id}`);
    return el;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.active || !this.currentCard || this.currentCard.skippable === false) return;
    const pauseEl = document.getElementById('pause-menu');
    if (pauseEl && !pauseEl.classList.contains('hidden')) return;
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.skip();
    }
  };

  public isActive(): boolean {
    return this.active;
  }

  public isLetterboxActive(): boolean {
    return this.active && (this.currentCard?.letterbox ?? true);
  }

  public getCameraFrame(): {
    posX: number;
    posY: number;
    posZ: number;
    lookX: number;
    lookY: number;
    lookZ: number;
    fov: number;
  } | null {
    if (!this.active || !this.currentCard?.camOffset || !this.currentCard.anchorPos) {
      return null;
    }
    const { anchorPos, camOffset } = this.currentCard;
    return {
      posX: anchorPos.x + camOffset.dx,
      posY: anchorPos.y + camOffset.dy,
      posZ: anchorPos.z + camOffset.dz,
      lookX: anchorPos.x,
      lookY: anchorPos.y + (camOffset.lookDy ?? 1.25),
      lookZ: anchorPos.z,
      fov: camOffset.fov ?? 52,
    };
  }

  public show(spec: CinematicCardSpec, onComplete?: () => void): void {
    this.currentCard = spec;
    this.onComplete = onComplete;
    this.timer = spec.durationSec ?? 2.8;
    this.active = true;

    this.kickerEl.textContent = spec.kicker;
    this.titleEl.textContent = spec.title;
    if (spec.subtitle) {
      this.subEl.textContent = spec.subtitle;
      this.subEl.classList.remove('hidden');
    } else {
      this.subEl.classList.add('hidden');
    }

    this.root.classList.toggle('is-no-bars', spec.letterbox === false);
    this.cardEl.classList.remove('hidden');
    const isTouch = document.body.classList.contains('touch-layout');
    this.skipBtn.textContent = isTouch ? 'Skip Scene' : 'Skip Scene (Space)';
    this.skipBtn.classList.toggle('hidden', spec.skippable === false);
    this.root.classList.remove('hidden');
    document.body.classList.toggle('cinematic-active', spec.letterbox !== false);
  }

  public setLetterboxOnly(show: boolean): void {
    if (this.active) return;
    this.root.classList.remove('is-no-bars');
    this.cardEl.classList.add('hidden');
    this.skipBtn.classList.add('hidden');
    this.root.classList.toggle('hidden', !show);
    document.body.classList.toggle('cinematic-active', show);
  }

  public skip(): void {
    if (!this.active) return;
    const cb = this.onComplete;
    this.clear();
    cb?.();
    this.onClose?.();
  }

  public clear(): void {
    this.active = false;
    this.timer = 0;
    this.currentCard = null;
    this.onComplete = undefined;
    this.root.classList.add('hidden');
    this.cardEl.classList.add('hidden');
    document.body.classList.remove('cinematic-active');
  }

  public update(dt: number): void {
    if (!this.active) return;
    this.timer = Math.max(0, this.timer - dt);
    if (this.timer === 0) {
      const cb = this.onComplete;
      this.clear();
      cb?.();
      this.onClose?.();
    }
  }

  public dispose(): void {
    document.body.classList.remove('cinematic-active');
    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
  }
}
