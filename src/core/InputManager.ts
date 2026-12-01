export interface InputAxes {
  forward: number; // +1 forward (W), -1 backward (S)
  right: number;   // +1 right (D), -1 left (A)
  sprint: boolean;
}

export class InputManager {
  private canvas: HTMLCanvasElement;
  private keys = new Set<string>();
  private jumpQueued = false;
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private isDragging = false;
  private pointerLocked = false;
  private paused = false;
  private lastPointerLockExitMs = -1000;

  private onPauseToggle?: () => void;
  private onPointerLockChange?: (locked: boolean) => void;
  private onFirstGesture?: () => void;
  private gestureNotified = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.bindEvents();
  }

  public setCallbacks(callbacks: {
    onPauseToggle?: () => void;
    onPointerLockChange?: (locked: boolean) => void;
    onFirstGesture?: () => void;
  }): void {
    this.onPauseToggle = callbacks.onPauseToggle;
    this.onPointerLockChange = callbacks.onPointerLockChange;
    this.onFirstGesture = callbacks.onFirstGesture;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.clearHeldInputs();
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock?.();
      }
    }
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public requestPointerLock(): void {
    if (this.paused) return;
    try {
      const maybePromise = this.canvas.requestPointerLock?.() as unknown;
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        (maybePromise as Promise<void>).catch(() => {
          // Pointer lock may be rejected in headless/sandbox environments; drag orbit remains active
        });
      }
    } catch {
      // Ignore pointer lock errors cleanly
    }
  }

  private notifyGesture(): void {
    if (!this.gestureNotified) {
      this.gestureNotified = true;
      this.onFirstGesture?.();
    }
  }

  private triggerPauseToggle(): void {
    this.onPauseToggle?.();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.notifyGesture();

    if (e.code === 'Escape') {
      e.preventDefault();
      if (e.repeat) return;
      // Ignore synthetic/duplicate Escape keydown immediately following pointer-lock exit pause
      if (performance.now() - this.lastPointerLockExitMs < 80) return;
      this.triggerPauseToggle();
      return;
    }

    if (this.paused) return;

    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      this.jumpQueued = true;
    }

    if (
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyD' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'ShiftLeft' ||
      e.code === 'ShiftRight'
    ) {
      this.keys.add(e.code);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.clearHeldInputs();
  };

  private handlePointerLockChange = (): void => {
    const nowLocked = document.pointerLockElement === this.canvas;
    const wasLocked = this.pointerLocked;
    this.pointerLocked = nowLocked;
    this.onPointerLockChange?.(nowLocked);

    // Pressing Escape while pointer-locked exits lock without always delivering keydown
    if (wasLocked && !nowLocked && !this.paused) {
      this.lastPointerLockExitMs = performance.now();
      this.triggerPauseToggle();
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    this.notifyGesture();
    if (this.paused) return;
    if (e.button === 0 || e.button === 2) {
      this.isDragging = true;
      if (!this.pointerLocked && e.button === 0) {
        this.requestPointerLock();
      }
    }
  };

  private handleMouseUp = (): void => {
    this.isDragging = false;
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.paused) return;
    if (this.pointerLocked || this.isDragging) {
      // Clamp extreme mouse spikes on pointer lock transitions
      const dx = Math.max(-180, Math.min(180, e.movementX));
      const dy = Math.max(-180, Math.min(180, e.movementY));
      this.lookDeltaX += dx;
      this.lookDeltaY += dy;
    }
  };

  public clearHeldInputs(): void {
    this.keys.clear();
    this.isDragging = false;
    this.jumpQueued = false;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
  }

  public getAxes(): InputAxes {
    const w = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const s = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const d = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const a = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    return {
      forward: (w ? 1 : 0) - (s ? 1 : 0),
      right: (d ? 1 : 0) - (a ? 1 : 0),
      sprint,
    };
  }

  public consumeJump(): boolean {
    const had = this.jumpQueued;
    this.jumpQueued = false;
    return had;
  }

  public consumeLookDelta(): { dx: number; dy: number } {
    const dx = this.lookDeltaX;
    const dy = this.lookDeltaY;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    return { dx, dy };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
  }
}
