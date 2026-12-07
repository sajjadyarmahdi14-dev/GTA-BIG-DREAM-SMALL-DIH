import type { DrivingInput } from '../vehicles/VehiclePhysics.ts';
import { DEFAULT_KEYBINDS } from './Settings.ts';
import type { KeybindMap } from './Types.ts';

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
  aiming: boolean;
  firing: boolean;
  blocking: boolean;
}

export class InputManager {
  private canvas: HTMLCanvasElement;
  private keybinds: KeybindMap = { ...DEFAULT_KEYBINDS };
  private keys = new Set<string>();
  private jumpQueued = false;
  private interactQueued = false;
  private talkQueued = false;
  private attackQueued = false;
  private kickQueued = false;
  private dodgeQueued = false;
  private mouseFireHeld = false;
  private aimHeld = false;
  private reloadQueued = false;
  private weaponWheelQueued = false;
  private weaponCycleDelta = 0;
  private weaponSlotQueued: number | null = null;
  private mapToggleQueued = false;
  private walkToggleQueued = false;
  private fullscreenToggleQueued = false;
  private companionToggleQueued = false;
  private inventoryToggleQueued = false;
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private zoomDelta = 0;
  private isDragging = false;
  private pointerLocked = false;
  private paused = false;
  private dialogueOpen = false;
  private uiClosedAtMs = -1000;
  private suppressNextUnlockPause = false;
  private lastPointerLockExitMs = -1000;
  private captureRebindHandler: ((code: string) => void) | null = null;

  private touchState: VirtualTouchState = {
    moveForward: 0,
    moveRight: 0,
    sprint: false,
    throttle: 0,
    steer: 0,
    handbrake: false,
    boost: false,
    aiming: false,
    firing: false,
    blocking: false,
  };

  private onPauseToggle?: () => void;
  private onPerfToggle?: () => void;
  private onPointerLockChange?: (locked: boolean) => void;
  private onFirstGesture?: () => void;
  private gestureNotified = false;

  constructor(canvas: HTMLCanvasElement, initialKeybinds?: KeybindMap) {
    this.canvas = canvas;
    if (initialKeybinds) this.keybinds = { ...initialKeybinds };
    this.bindEvents();
  }

  public setKeybinds(binds: KeybindMap): void {
    this.keybinds = { ...binds };
  }

  public getKeybinds(): KeybindMap {
    return { ...this.keybinds };
  }

  public setRebindCapture(cb: ((code: string) => void) | null): void {
    this.captureRebindHandler = cb;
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
    const wasPaused = this.paused;
    this.paused = paused;
    if (paused) {
      this.clearHeldInputs();
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock?.();
      }
    } else if (wasPaused) {
      this.uiClosedAtMs = performance.now();
    }
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public setDialogueOpen(open: boolean): void {
    const wasOpen = this.dialogueOpen;
    this.dialogueOpen = open;
    if (open) {
      this.clearHeldInputs();
      if (document.pointerLockElement === this.canvas) {
        this.suppressNextUnlockPause = true;
        document.exitPointerLock?.();
      }
    } else if (wasOpen) {
      this.uiClosedAtMs = performance.now();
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

  public queueKick(): void {
    if (!this.paused && !this.dialogueOpen) this.kickQueued = true;
  }

  public queueDodge(): void {
    if (!this.paused && !this.dialogueOpen) this.dodgeQueued = true;
  }

  public queueReload(): void {
    if (!this.paused && !this.dialogueOpen) this.reloadQueued = true;
  }

  public queueWeaponCycle(delta = 1): void {
    if (!this.paused && !this.dialogueOpen) this.weaponCycleDelta += delta;
  }

  public queueWeaponWheel(): void {
    if (!this.paused) this.weaponWheelQueued = true;
  }

  public queueMapToggle(): void {
    if (!this.paused) this.mapToggleQueued = true;
  }

  public queueFullscreenToggle(): void {
    this.fullscreenToggleQueued = true;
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

    if (this.captureRebindHandler && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      const handler = this.captureRebindHandler;
      this.captureRebindHandler = null;
      if (e.code !== 'Escape') {
        handler(e.code);
      } else {
        handler('');
      }
      return;
    }

    if (e.code === 'Escape') {
      e.preventDefault();
      if (e.repeat) return;
      if (this.dialogueOpen && !this.paused) return;
      if (performance.now() - this.lastPointerLockExitMs < 80) return;
      this.triggerPause();
      return;
    }

    if (e.code === 'F11' && !e.repeat) {
      e.preventDefault();
      this.fullscreenToggleQueued = true;
      return;
    }

    if ((e.code === 'F3' || e.code === 'Backquote') && !e.repeat) {
      e.preventDefault();
      this.onPerfToggle?.();
      return;
    }

    const kb = this.keybinds;

    // Allow toggling Weapon Wheel (Tab), Map (M), Fullscreen (H) even when their own modal is open so closing by same key works!
    if (!this.paused && !e.repeat) {
      if (e.code === kb.weaponWheel) {
        e.preventDefault();
        this.weaponWheelQueued = true;
        return;
      }
      if (e.code === kb.map) {
        e.preventDefault();
        this.mapToggleQueued = true;
        return;
      }
      if (e.code === kb.fullscreen) {
        e.preventDefault();
        this.fullscreenToggleQueued = true;
        return;
      }
    }

    if (this.paused || this.dialogueOpen) return;

    if (e.code === kb.jump && !e.repeat) {
      e.preventDefault();
      this.jumpQueued = true;
    }
    if (e.code === kb.vehicle && !e.repeat) {
      e.preventDefault();
      this.interactQueued = true;
    }
    if (e.code === kb.interact && !e.repeat) {
      e.preventDefault();
      this.talkQueued = true;
    }
    if (e.code === kb.reload && !e.repeat) {
      e.preventDefault();
      this.reloadQueued = true;
    }
    if (e.code === kb.walkToggle && !e.repeat) {
      e.preventDefault();
      this.walkToggleQueued = true;
    }
    if (e.code === kb.companion && !e.repeat) {
      e.preventDefault();
      this.companionToggleQueued = true;
    }
    if (e.code === kb.inventory && !e.repeat) {
      e.preventDefault();
      this.inventoryToggleQueued = true;
    }
    if (e.code === kb.kick && !e.repeat) {
      e.preventDefault();
      this.kickQueued = true;
    }
    if (e.code === kb.dodge && !e.repeat) {
      e.preventDefault();
      this.dodgeQueued = true;
    }
    if (!e.repeat && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4' || e.code === 'Digit5')) {
      this.weaponSlotQueued = parseInt(e.code.slice(5), 10) - 1;
    }

    this.keys.add(e.code);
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
    if (e.target !== this.canvas) return;
    if (performance.now() - this.uiClosedAtMs < 160) return;

    if (e.button === 0) {
      this.attackQueued = true;
      this.mouseFireHeld = true;
      this.isDragging = true;
      if (!this.pointerLocked) {
        this.requestPointerLock();
      }
    } else if (e.button === 2) {
      this.aimHeld = true;
      this.isDragging = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseFireHeld = false;
    } else if (e.button === 2) {
      this.aimHeld = false;
    }
    if (!this.mouseFireHeld && !this.aimHeld) {
      this.isDragging = false;
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.paused) return;
    if (this.pointerLocked || this.isDragging || this.aimHeld) {
      const dx = Math.max(-180, Math.min(180, e.movementX));
      const dy = Math.max(-180, Math.min(180, e.movementY));
      this.lookDeltaX += dx;
      this.lookDeltaY += dy;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.paused || this.dialogueOpen) return;
    this.zoomDelta += Math.sign(e.deltaY) * 0.65;
  };

  public clearHeldInputs(): void {
    this.keys.clear();
    this.isDragging = false;
    this.mouseFireHeld = false;
    this.aimHeld = false;
    this.jumpQueued = false;
    this.interactQueued = false;
    this.talkQueued = false;
    this.attackQueued = false;
    this.kickQueued = false;
    this.dodgeQueued = false;
    this.reloadQueued = false;
    this.weaponWheelQueued = false;
    this.weaponCycleDelta = 0;
    this.weaponSlotQueued = null;
    this.mapToggleQueued = false;
    this.walkToggleQueued = false;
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
      aiming: false,
      firing: false,
      blocking: false,
    };
  }

  public isAiming(): boolean {
    if (this.paused || this.dialogueOpen) return false;
    return this.aimHeld || this.touchState.aiming;
  }

  public isFiringHeld(): boolean {
    if (this.paused || this.dialogueOpen) return false;
    return this.mouseFireHeld || this.touchState.firing;
  }

  public isBlockHeld(): boolean {
    if (this.paused || this.dialogueOpen) return false;
    return this.aimHeld || this.touchState.aiming || this.touchState.blocking;
  }

  public getAxes(): InputAxes {
    const kb = this.keybinds;
    const w = this.keys.has(kb.forward) || this.keys.has('ArrowUp');
    const s = this.keys.has(kb.backward) || this.keys.has('ArrowDown');
    const d = this.keys.has(kb.right) || this.keys.has('ArrowRight');
    const a = this.keys.has(kb.left) || this.keys.has('ArrowLeft');
    const kbForward = (w ? 1 : 0) - (s ? 1 : 0);
    const kbRight = (d ? 1 : 0) - (a ? 1 : 0);

    return {
      forward: Math.max(-1, Math.min(1, kbForward + this.touchState.moveForward)),
      right: Math.max(-1, Math.min(1, kbRight + this.touchState.moveRight)),
      sprint:
        this.keys.has(kb.sprint) ||
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.touchState.sprint,
    };
  }

  public getDrivingInput(): DrivingInput {
    const kb = this.keybinds;
    const w = this.keys.has(kb.forward) || this.keys.has('ArrowUp');
    const s = this.keys.has(kb.backward) || this.keys.has('ArrowDown');
    const a = this.keys.has(kb.left) || this.keys.has('ArrowLeft');
    const d = this.keys.has(kb.right) || this.keys.has('ArrowRight');

    const kbThrottle = (w ? 1 : 0) - (s ? 1 : 0);
    const kbSteer = (a ? 1 : 0) - (d ? 1 : 0);

    return {
      throttle: Math.max(-1, Math.min(1, kbThrottle + this.touchState.throttle)),
      steer: Math.max(-1, Math.min(1, kbSteer + this.touchState.steer)),
      handbrake: this.keys.has(kb.jump) || this.keys.has('Space') || this.touchState.handbrake,
      boost:
        this.keys.has(kb.sprint) ||
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.touchState.boost,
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

  public consumeKick(): boolean {
    const had = this.kickQueued;
    this.kickQueued = false;
    return had;
  }

  public consumeDodge(): boolean {
    const had = this.dodgeQueued;
    this.dodgeQueued = false;
    return had;
  }

  public consumeReload(): boolean {
    const had = this.reloadQueued;
    this.reloadQueued = false;
    return had;
  }

  public consumeWeaponWheel(): boolean {
    const had = this.weaponWheelQueued;
    this.weaponWheelQueued = false;
    return had;
  }

  public consumeWeaponSlot(): number | null {
    const slot = this.weaponSlotQueued;
    this.weaponSlotQueued = null;
    return slot;
  }

  public consumeWeaponCycleDelta(): number {
    const d = this.weaponCycleDelta;
    this.weaponCycleDelta = 0;
    return d;
  }

  public consumeMapToggle(): boolean {
    const had = this.mapToggleQueued;
    this.mapToggleQueued = false;
    return had;
  }

  public consumeWalkToggle(): boolean {
    const had = this.walkToggleQueued;
    this.walkToggleQueued = false;
    return had;
  }

  public consumeFullscreenToggle(): boolean {
    const had = this.fullscreenToggleQueued;
    this.fullscreenToggleQueued = false;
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
