import type { DrivingInput } from '../vehicles/VehiclePhysics.ts';

export interface InputAxes {
  forward: number; // +1 forward (W), -1 backward (S)
  right: number;   // +1 right (D), -1 left (A)
  sprint: boolean;
}

export interface VirtualTouchState {
  moveForward: number;
  moveRight: number;
  sprint: boolean;
  throttle: number;
  steer: number;
  handbrake: boolean;
  boost: boolean;
}

export class InputManager {
  private canvas: HTMLCanvasElement;
  private keys = new Set<string>();
  private jumpQueued = false;
  private interactQueued = false;
  private talkQueued = false;
  private attackQueued = false;
  private companionToggleQueued = false;
  private inventoryToggleQueued = false;
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private zoomDelta = 0;
  private isDragging = false;
  private pointerLocked = false;
  private paused = false;
  private dialogueOpen = false;
  private suppressNextUnlockPause = false;
  private lastPointerLockExitMs = -1000;

  private touchState: VirtualTouchState = {
    moveForward: 0,
    moveRight: 0,
    sprint: false,
    throttle: 0,
    steer: 0,
    handbrake: false,
    boost: false,
  };

  private onPauseToggle?: () => void;
  private onPerfToggle?: () => void;
  private onPointerLockChange?: (locked: boolean) => void;
  private onFirstGesture?: () => void;
  private gestureNotified = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.bindEvents();
  }

  public setCallbacks(callbacks: {
    onPauseToggle?: () => void;
    onPerfToggle?: () => void;
    onPointerLockChange?: (locked: boolean) => void;
    onFirstGesture?: () => void;
  }): void {
    this.onPauseToggle = callbacks.onPauseToggle;
    this.onPerfToggle = callbacks.onPerfToggle;
    this.onPointerLockChange = callbacks.onPointerLockChange;
    this.onFirstGesture = callbacks.onFirstGesture;
  }

  public notifyUserGesture(): void {
    if (!this.gestureNotified) {
      this.gestureNotified = true;
      this.onFirstGesture?.();
    }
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

  public setDialogueOpen(open: boolean): void {
    this.dialogueOpen = open;
    if (open) {
      this.clearHeldInputs();
      if (document.pointerLockElement === this.canvas) {
        this.suppressNextUnlockPause = true;
        document.exitPointerLock?.();
      }
    }
  }

  public isDialogueOpen(): boolean {
    return this.dialogueOpen;
  }

  public requestPointerLock(): void {
    if (this.paused || this.dialogueOpen) return;
    try {
      const maybePromise = this.canvas.requestPointerLock?.() as unknown;
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        (maybePromise as Promise<void>).catch(() => {
          // Pointer lock may be rejected on mobile or headless environments
        });
      }
    } catch {
      // Ignore pointer lock errors cleanly
    }
  }

  public setTouchState(patch: Partial<VirtualTouchState>): void {
    this.touchState = { ...this.touchState, ...patch };
  }

  public addTouchLook(dx: number, dy: number): void {
    if (this.paused || this.dialogueOpen) return;
    this.lookDeltaX += dx;
    this.lookDeltaY += dy;
  }

  public queueJump(): void {
    if (!this.paused && !this.dialogueOpen) this.jumpQueued = true;
  }

  public queueInteract(): void {
    if (!this.paused && !this.dialogueOpen) this.interactQueued = true;
  }

  public queueTalk(): void {
    if (!this.paused && !this.dialogueOpen) this.talkQueued = true;
  }

  public queueAttack(): void {
    if (!this.paused && !this.dialogueOpen) this.attackQueued = true;
  }

  public queueCompanionToggle(): void {
    if (!this.paused && !this.dialogueOpen) this.companionToggleQueued = true;
  }

  public queueInventoryToggle(): void {
    if (!this.paused) this.inventoryToggleQueued = true;
  }

  public triggerPause(): void {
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
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: true });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.notifyUserGesture();

    if (e.code === 'Escape') {
      e.preventDefault();
      if (e.repeat) return;
      if (this.dialogueOpen && !this.paused) return;
      if (performance.now() - this.lastPointerLockExitMs < 80) return;
      this.triggerPause();
      return;
    }

    if ((e.code === 'F3' || e.code === 'Backquote') && !e.repeat) {
      e.preventDefault();
      this.onPerfToggle?.();
      return;
    }

    if (this.paused || this.dialogueOpen) return;

    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      this.jumpQueued = true;
    }

    if (e.code === 'KeyF' && !e.repeat) {
      e.preventDefault();
      this.interactQueued = true;
    }

    if (e.code === 'KeyE' && !e.repeat) {
      e.preventDefault();
      this.talkQueued = true;
    }

    if (e.code === 'KeyQ' && !e.repeat) {
      e.preventDefault();
      this.attackQueued = true;
    }

    if (e.code === 'KeyG' && !e.repeat) {
      e.preventDefault();
      this.companionToggleQueued = true;
    }

    if (e.code === 'KeyI' && !e.repeat) {
      e.preventDefault();
      this.inventoryToggleQueued = true;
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
      e.code === 'ShiftRight' ||
      e.code === 'Space'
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

    if (wasLocked && !nowLocked && !this.paused) {
      this.lastPointerLockExitMs = performance.now();
      if (this.suppressNextUnlockPause) {
        this.suppressNextUnlockPause = false;
      } else {
        this.triggerPause();
      }
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    this.notifyUserGesture();
    if (this.paused || this.dialogueOpen) return;
    if (e.button === 0 && this.pointerLocked) {
      this.attackQueued = true;
    }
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
      const dx = Math.max(-180, Math.min(180, e.movementX));
      const dy = Math.max(-180, Math.min(180, e.movementY));
      this.lookDeltaX += dx;
      this.lookDeltaY += dy;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.paused) return;
    this.zoomDelta += Math.sign(e.deltaY) * 0.65;
  };

  public clearHeldInputs(): void {
    this.keys.clear();
    this.isDragging = false;
    this.jumpQueued = false;
    this.interactQueued = false;
    this.talkQueued = false;
    this.attackQueued = false;
    this.companionToggleQueued = false;
    this.inventoryToggleQueued = false;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.zoomDelta = 0;
    this.touchState = {
      moveForward: 0,
      moveRight: 0,
      sprint: false,
      throttle: 0,
      steer: 0,
      handbrake: false,
      boost: false,
    };
  }

  public getAxes(): InputAxes {
    const w = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const s = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const d = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const a = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const kbForward = (w ? 1 : 0) - (s ? 1 : 0);
    const kbRight = (d ? 1 : 0) - (a ? 1 : 0);

    return {
      forward: Math.max(-1, Math.min(1, kbForward + this.touchState.moveForward)),
      right: Math.max(-1, Math.min(1, kbRight + this.touchState.moveRight)),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchState.sprint,
    };
  }

  public getDrivingInput(): DrivingInput {
    const w = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const s = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const a = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const d = this.keys.has('KeyD') || this.keys.has('ArrowRight');

    const kbThrottle = (w ? 1 : 0) - (s ? 1 : 0);
    // +1 steer = left (A), -1 steer = right (D)
    const kbSteer = (a ? 1 : 0) - (d ? 1 : 0);

    return {
      throttle: Math.max(-1, Math.min(1, kbThrottle + this.touchState.throttle)),
      steer: Math.max(-1, Math.min(1, kbSteer + this.touchState.steer)),
      handbrake: this.keys.has('Space') || this.touchState.handbrake,
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchState.boost,
    };
  }

  public consumeJump(): boolean {
    const had = this.jumpQueued;
    this.jumpQueued = false;
    return had;
  }

  public consumeInteract(): boolean {
    const had = this.interactQueued;
    this.interactQueued = false;
    return had;
  }

  public consumeTalk(): boolean {
    const had = this.talkQueued;
    this.talkQueued = false;
    return had;
  }

  public consumeAttack(): boolean {
    const had = this.attackQueued;
    this.attackQueued = false;
    return had;
  }

  public consumeCompanionToggle(): boolean {
    const had = this.companionToggleQueued;
    this.companionToggleQueued = false;
    return had;
  }

  public consumeInventoryToggle(): boolean {
    const had = this.inventoryToggleQueued;
    this.inventoryToggleQueued = false;
    return had;
  }

  public consumeLookDelta(): { dx: number; dy: number } {
    const dx = this.lookDeltaX;
    const dy = this.lookDeltaY;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    return { dx, dy };
  }

  public consumeZoomDelta(): number {
    const z = this.zoomDelta;
    this.zoomDelta = 0;
    return z;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('wheel', this.handleWheel);
  }
}
