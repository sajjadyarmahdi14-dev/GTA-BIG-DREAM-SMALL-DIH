export interface FullscreenState {
  supported: boolean;
  active: boolean;
  note: string;
}

export class FullscreenManager {
  private targetEl: HTMLElement;
  private onChange?: (state: FullscreenState) => void;
  private resizeTimer: number | null = null;

  constructor(targetEl: HTMLElement, onChange?: (state: FullscreenState) => void) {
    this.targetEl = targetEl;
    this.onChange = onChange;
    document.addEventListener('fullscreenchange', this.handleFsChange);
    document.addEventListener('webkitfullscreenchange', this.handleFsChange as EventListener);
  }

  public isSupported(): boolean {
    const doc = document as Document & {
      webkitFullscreenEnabled?: boolean;
    };
    const el = this.targetEl as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    return Boolean(
      doc.fullscreenEnabled ||
        doc.webkitFullscreenEnabled ||
        typeof el.requestFullscreen === 'function' ||
        typeof el.webkitRequestFullscreen === 'function',
    );
  }

  public isFullscreen(): boolean {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  }

  public getState(): FullscreenState {
    const supported = this.isSupported();
    const active = this.isFullscreen();
    const isIosUa =
      typeof navigator !== 'undefined' &&
      /iPad|iPhone|iPod/.test(navigator.userAgent) &&
      !(window as unknown as { MSStream?: unknown }).MSStream;
    const note = !supported || isIosUa
      ? 'Browser fullscreen is restricted on this platform; using full-viewport scaling.'
      : active
        ? 'Fullscreen active (Esc to exit).'
        : 'Click Fullscreen or press H / F11.';
    return { supported: supported && !isIosUa, active, note };
  }

  public async toggle(): Promise<FullscreenState> {
    if (this.isFullscreen()) {
      await this.exit();
    } else {
      await this.enter();
    }
    return this.getState();
  }

  public async enter(): Promise<boolean> {
    if (!this.isSupported()) {
      this.onChange?.(this.getState());
      return false;
    }
    const el = this.targetEl as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen();
      }
      this.syncClassesAndResize();
      return this.isFullscreen();
    } catch {
      this.syncClassesAndResize();
      return false;
    }
  }

  public async exit(): Promise<void> {
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
      webkitFullscreenElement?: Element | null;
    };
    try {
      if (typeof doc.exitFullscreen === 'function' && doc.fullscreenElement) {
        await doc.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function' && doc.webkitFullscreenElement) {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // Ignore browser exit errors
    }
    this.syncClassesAndResize();
  }

  private syncClassesAndResize(): void {
    const active = this.isFullscreen();
    document.body.classList.toggle('is-fullscreen', active);
    this.onChange?.(this.getState());
    window.dispatchEvent(new Event('resize'));
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
      this.resizeTimer = null;
    }, 90);
  }

  private handleFsChange = (): void => {
    this.syncClassesAndResize();
  };

  public dispose(): void {
    document.removeEventListener('fullscreenchange', this.handleFsChange);
    document.removeEventListener('webkitfullscreenchange', this.handleFsChange as EventListener);
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
    }
  }
}
