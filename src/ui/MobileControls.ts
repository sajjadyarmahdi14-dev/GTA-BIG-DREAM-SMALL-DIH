import type { InputManager } from '../core/InputManager.ts';
import type { TouchControlsMode } from '../core/Types.ts';

export class MobileControls {
  private root: HTMLElement;
  private walkPad: HTMLElement;
  private drivePad: HTMLElement;
  private lookZone: HTMLElement;
  private joyBase: HTMLElement;
  private joyKnob: HTMLElement;
  private btnEnterCar: HTMLButtonElement;
  private btnTalk: HTMLButtonElement;
  private btnAim: HTMLButtonElement;
  private btnReload: HTMLButtonElement;
  private btnKick: HTMLButtonElement;
  private btnDodge: HTMLButtonElement;
  private btnHit: HTMLButtonElement;
  private lastWeaponCategory: 'melee' | 'handgun' | 'smg' | 'explosive' = 'melee';
  private btnSprint: HTMLButtonElement;
  private btnJump: HTMLButtonElement;
  private btnSteerLeft: HTMLButtonElement;
  private btnSteerRight: HTMLButtonElement;
  private btnGas: HTMLButtonElement;
  private btnBrake: HTMLButtonElement;
  private btnHandbrake: HTMLButtonElement;
  private btnBoost: HTMLButtonElement;
  private btnExitCar: HTMLButtonElement;
  private btnPause: HTMLButtonElement;
  private btnTopWpn: HTMLButtonElement;
  private btnTopMap: HTMLButtonElement;
  private btnTopFs: HTMLButtonElement;
  private rotateOverlay: HTMLElement;
  private btnPortraitFallback: HTMLButtonElement;

  private input: InputManager;
  private mode: TouchControlsMode = 'auto';
  private active = false;
  private driving = false;
  private portraitOverrideAccepted = false;
  private isPortrait = false;

  private joyPointerId: number | null = null;
  private lookPointerId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;

  private leftHeld = false;
  private rightHeld = false;
  private gasHeld = false;
  private brakeHeld = false;
  private sprintHeld = false;
  private handbrakeHeld = false;
  private boostHeld = false;
  private aimHeld = false;
  private fireHeld = false;

  constructor(input: InputManager) {
    this.input = input;
    this.root = this.requireEl('mobile-controls');
    this.walkPad = this.requireEl('touch-walk-controls');
    this.drivePad = this.requireEl('touch-drive-controls');
    this.lookZone = this.requireEl('touch-look-zone');
    this.joyBase = this.requireEl('touch-joystick-base');
    this.joyKnob = this.requireEl('touch-joystick-knob');

    this.btnEnterCar = this.requireEl('btn-touch-enter') as HTMLButtonElement;
    this.btnTalk = this.requireEl('btn-touch-talk') as HTMLButtonElement;
    this.btnAim = this.requireEl('btn-touch-aim') as HTMLButtonElement;
    this.btnReload = this.requireEl('btn-touch-reload') as HTMLButtonElement;
    this.btnKick = this.requireEl('btn-touch-kick') as HTMLButtonElement;
    this.btnDodge = this.requireEl('btn-touch-dodge') as HTMLButtonElement;
    this.btnHit = this.requireEl('btn-touch-hit') as HTMLButtonElement;
    this.btnSprint = this.requireEl('btn-touch-sprint') as HTMLButtonElement;
    this.btnJump = this.requireEl('btn-touch-jump') as HTMLButtonElement;
    this.btnSteerLeft = this.requireEl('btn-touch-left') as HTMLButtonElement;
    this.btnSteerRight = this.requireEl('btn-touch-right') as HTMLButtonElement;
    this.btnGas = this.requireEl('btn-touch-gas') as HTMLButtonElement;
    this.btnBrake = this.requireEl('btn-touch-brake') as HTMLButtonElement;
    this.btnHandbrake = this.requireEl('btn-touch-handbrake') as HTMLButtonElement;
    this.btnBoost = this.requireEl('btn-touch-boost') as HTMLButtonElement;
    this.btnExitCar = this.requireEl('btn-touch-exit') as HTMLButtonElement;
    this.btnPause = this.requireEl('btn-touch-pause') as HTMLButtonElement;
    this.btnTopWpn = this.requireEl('btn-touch-wpn') as HTMLButtonElement;
    this.btnTopMap = this.requireEl('btn-touch-map') as HTMLButtonElement;
    this.btnTopFs = this.requireEl('btn-touch-fs') as HTMLButtonElement;
    this.rotateOverlay = this.requireEl('rotate-device-overlay');
    this.btnPortraitFallback = this.requireEl('btn-portrait-fallback') as HTMLButtonElement;

    this.bindEvents();
    this.refreshVisibility();
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing mobile control element #${id}`);
    return el;
  }

  public static isTouchCapable(): boolean {
    return (
      typeof window !== 'undefined' &&
      ('ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia?.('(pointer: coarse)').matches)
    );
  }

  public setTouchMode(mode: TouchControlsMode): void {
    this.mode = mode;
    this.refreshVisibility();
  }

  public isActive(): boolean {
    return this.active;
  }

  public setDrivingMode(driving: boolean): void {
    if (this.driving === driving) return;
    this.driving = driving;
    document.body.classList.toggle('touch-driving', driving && this.active);
    this.resetTouchButtons();
    if (driving) {
      this.walkPad.classList.add('hidden');
      this.drivePad.classList.remove('hidden');
    } else {
      this.drivePad.classList.add('hidden');
      this.walkPad.classList.remove('hidden');
    }
  }

  public setFullscreenState(active: boolean): void {
    this.btnTopFs.classList.toggle('is-pressed', active);
    this.btnTopFs.textContent = active ? 'EXIT FS' : 'FS';
  }

  public setPaused(paused: boolean): void {
    if (paused) {
      this.resetTouchButtons();
      this.root.classList.add('hidden');
    } else if (this.active) {
      this.root.classList.remove('hidden');
    }
  }

  public setWeaponCategory(category: 'melee' | 'handgun' | 'smg' | 'explosive'): void {
    if (this.lastWeaponCategory === category) return;
    this.lastWeaponCategory = category;
    const isGun = category === 'handgun' || category === 'smg';
    this.btnHit.textContent = isGun ? 'FIRE' : category === 'explosive' ? 'TOSS' : 'HIT';
    this.btnAim.textContent = isGun ? 'AIM' : 'BLK';
    this.btnReload.classList.toggle('hidden', !isGun);
  }

  public setCanEnterVehicle(canEnter: boolean): void {
    this.btnEnterCar.classList.toggle('hidden', !canEnter || this.driving);
  }

  public setCanTalk(canTalk: boolean, speakerName?: string, isMission = false): void {
    this.btnTalk.classList.toggle('hidden', !canTalk || this.driving);
    this.btnTalk.classList.toggle('is-mission', isMission);
    if (speakerName) {
      this.btnTalk.textContent = isMission
        ? speakerName.toUpperCase()
        : `TALK: ${speakerName.toUpperCase()}`;
    }
  }

  private refreshVisibility(): void {
    const shouldShow =
      this.mode === 'on' || (this.mode === 'auto' && MobileControls.isTouchCapable());
    this.active = shouldShow;
    document.body.classList.toggle('touch-layout', shouldShow);
    document.body.classList.toggle('touch-driving', shouldShow && this.driving);
    this.root.classList.toggle('hidden', !shouldShow);
    if (!shouldShow) {
      this.resetTouchButtons();
    }
    this.updateOrientation();
  }

  public getIsPortrait(): boolean {
    return this.isPortrait;
  }

  public isRotatePromptVisible(): boolean {
    return !this.rotateOverlay.classList.contains('hidden');
  }

  public updateOrientation(): void {
    const portrait = window.innerHeight > window.innerWidth;
    this.isPortrait = portrait;
    document.body.classList.toggle('touch-landscape', this.active && !portrait);
    document.body.classList.toggle('touch-portrait', this.active && portrait);
    if (!portrait) {
      this.portraitOverrideAccepted = false;
    }
    const showRotate = this.active && portrait && !this.portraitOverrideAccepted;
    this.rotateOverlay.classList.toggle('hidden', !showRotate);
  }

  public tryLockLandscape(): void {
    if (!this.active) return;
    try {
      const ori = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
      if (ori && typeof ori.lock === 'function') {
        void ori.lock('landscape').catch(() => {
          // Many mobile browsers restrict orientation.lock outside fullscreen; rotate prompt handles fallback
        });
      }
    } catch {
      // Orientation lock unsupported
    }
  }

  private bindEvents(): void {
    // Portrait fallback accept button
    this.btnPortraitFallback.addEventListener('click', (e) => {
      e.stopPropagation();
      this.portraitOverrideAccepted = true;
      this.updateOrientation();
    });

    // Virtual Joystick for Walking
    this.joyBase.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      if (this.joyPointerId !== null) return;
      this.joyPointerId = e.pointerId;
      try { this.joyBase.setPointerCapture?.(e.pointerId); } catch {}
      this.updateJoystick(e.clientX, e.clientY);
    });

    this.joyBase.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.updateJoystick(e.clientX, e.clientY);
    });

    const releaseJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.joyKnob.style.transform = 'translate(-50%, -50%)';
      this.input.setTouchState({ moveForward: 0, moveRight: 0 });
    };
    this.joyBase.addEventListener('pointerup', releaseJoy);
    this.joyBase.addEventListener('pointercancel', releaseJoy);

    // Camera Touch Orbit on free screen area (immediate 1:1 angular response)
    this.lookZone.addEventListener('pointerdown', (e) => {
      this.input.notifyUserGesture();
      if (this.lookPointerId !== null) return;
      this.lookPointerId = e.pointerId;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      try { this.lookZone.setPointerCapture?.(e.pointerId); } catch {}
    });

    this.lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      const dx = Math.max(-120, Math.min(120, e.clientX - this.lookLastX));
      const dy = Math.max(-120, Math.min(120, e.clientY - this.lookLastY));
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.input.addTouchLook(dx * 2.4, dy * 2.1);
    });

    const releaseLook = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointerId) return;
      this.lookPointerId = null;
    };
    this.lookZone.addEventListener('pointerup', releaseLook);
    this.lookZone.addEventListener('pointercancel', releaseLook);

    // Action tap buttons
    this.btnJump.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.queueJump();
    });

    this.btnEnterCar.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.queueInteract();
    });

    this.btnTalk.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.queueTalk();
    });

    this.btnPause.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.triggerPause();
    });

    this.btnTopWpn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.queueWeaponWheel();
    });

    this.btnTopMap.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.queueMapToggle();
    });

    this.btnTopFs.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.queueFullscreenToggle();
    });

    this.btnReload.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.queueReload();
    });

    this.btnKick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.queueKick();
    });

    this.btnDodge.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.queueDodge();
    });

    this.bindHoldButton(this.btnAim, (held) => {
      this.aimHeld = held;
      this.syncTouchAxes();
    });

    // Hold buttons
    this.bindHoldButton(this.btnHit, (held) => {
      if (held) this.input.queueAttack();
      this.fireHeld = held;
      this.syncTouchAxes();
    });
    this.bindHoldButton(this.btnSprint, (held) => {
      this.sprintHeld = held;
      this.syncTouchAxes();
    });
    this.bindHoldButton(this.btnSteerLeft, (held) => {
      this.leftHeld = held;
      this.syncTouchAxes();
    });
    this.bindHoldButton(this.btnSteerRight, (held) => {
      this.rightHeld = held;
      this.syncTouchAxes();
    });
    this.bindHoldButton(this.btnGas, (held) => {
      this.gasHeld = held;
      this.syncTouchAxes();
    });
    this.bindHoldButton(this.btnBrake, (held) => {
      this.brakeHeld = held;
      this.syncTouchAxes();
    });
    this.bindHoldButton(this.btnHandbrake, (held) => {
      this.handbrakeHeld = held;
      this.syncTouchAxes();
    });
    this.btnExitCar.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.notifyUserGesture();
      this.input.queueInteract();
    });
    this.bindHoldButton(this.btnBoost, (held) => {
      this.boostHeld = held;
      this.syncTouchAxes();
    });
  }

  private bindHoldButton(btn: HTMLButtonElement, onChange: (held: boolean) => void): void {
    let activePointer: number | null = null;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.input.notifyUserGesture();
      activePointer = e.pointerId;
      try { btn.setPointerCapture?.(e.pointerId); } catch {}
      btn.classList.add('is-pressed');
      onChange(true);
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId !== activePointer) return;
      activePointer = null;
      btn.classList.remove('is-pressed');
      onChange(false);
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  }

  private updateJoystick(clientX: number, clientY: number): void {
    const rect = this.joyBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }

    this.joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    const normX = dx / maxR;
    const normY = dy / maxR;
    // Screen up (-dy) = forward (+1); screen right (+dx) = right (+1)
    this.input.setTouchState({
      moveRight: Math.abs(normX) < 0.12 ? 0 : normX,
      moveForward: Math.abs(normY) < 0.12 ? 0 : -normY,
    });
  }

  private syncTouchAxes(): void {
    this.input.setTouchState({
      sprint: this.sprintHeld,
      throttle: (this.gasHeld ? 1 : 0) - (this.brakeHeld ? 1 : 0),
      steer: (this.leftHeld ? 1 : 0) - (this.rightHeld ? 1 : 0),
      handbrake: this.handbrakeHeld,
      boost: this.boostHeld,
      aiming: this.aimHeld,
      firing: this.fireHeld,
      blocking:
        this.aimHeld &&
        (this.lastWeaponCategory === 'melee' || this.lastWeaponCategory === 'explosive'),
    });
  }

  private resetTouchButtons(): void {
    this.joyPointerId = null;
    this.lookPointerId = null;
    this.leftHeld = false;
    this.rightHeld = false;
    this.gasHeld = false;
    this.brakeHeld = false;
    this.sprintHeld = false;
    this.handbrakeHeld = false;
    this.boostHeld = false;
    this.aimHeld = false;
    this.fireHeld = false;
    this.joyKnob.style.transform = 'translate(-50%, -50%)';
    for (const b of [
      this.btnSprint,
      this.btnAim,
      this.btnHit,
      this.btnSteerLeft,
      this.btnSteerRight,
      this.btnGas,
      this.btnBrake,
      this.btnHandbrake,
      this.btnBoost,
    ]) {
      b.classList.remove('is-pressed');
    }
    this.input.setTouchState({
      moveForward: 0,
      moveRight: 0,
      sprint: false,
      throttle: 0,
      steer: 0,
      handbrake: false,
      boost: false,
      aiming: false,
      firing: false,
    });
  }
}
