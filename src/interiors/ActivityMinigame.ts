export type MinigameMode = 'gym' | 'dance';

export interface MinigameFinishSummary {
  mode: MinigameMode;
  kind: 'weights' | 'bag' | 'pullup' | 'dance';
  repsScored: number;
  maxStreak: number;
  perfectCount: number;
  completedFullSet: boolean;
}

export class ActivityMinigame {
  private root: HTMLElement;
  private kickerEl: HTMLElement;
  private titleEl: HTMLElement;
  private streakEl: HTMLElement;
  private zoneEl: HTMLElement;
  private cursorEl: HTMLElement;
  private feedbackEl: HTMLElement;
  private tapBtn: HTMLButtonElement;
  private quitBtn: HTMLButtonElement;

  private active = false;
  private mode: MinigameMode = 'gym';
  private kind: 'weights' | 'bag' | 'pullup' | 'dance' = 'weights';
  private anchorX = 0;
  private anchorZ = 0;

  private phase = 0;
  private speed = 1.65;
  private cursorPos = 0.5;
  private zoneStart = 0.36;
  private zoneWidth = 0.28;

  private reps = 0;
  private targetReps = 5;
  private streak = 0;
  private maxStreak = 0;
  private perfectCount = 0;
  private hitLockTimer = 0;

  private onRepScored?: (
    isPerfect: boolean,
    streak: number,
    reps: number,
    targetReps: number,
    kind: 'weights' | 'bag' | 'pullup' | 'dance',
  ) => void;
  private onComplete?: (summary: MinigameFinishSummary) => void;

  constructor(callbacks: {
    onRepScored: (
      isPerfect: boolean,
      streak: number,
      reps: number,
      targetReps: number,
      kind: 'weights' | 'bag' | 'pullup' | 'dance',
    ) => void;
    onComplete: (summary: MinigameFinishSummary) => void;
  }) {
    this.onRepScored = callbacks.onRepScored;
    this.onComplete = callbacks.onComplete;

    this.root = this.requireEl('activity-minigame-hud');
    this.kickerEl = this.requireEl('minigame-kicker');
    this.titleEl = this.requireEl('minigame-title');
    this.streakEl = this.requireEl('minigame-streak');
    this.zoneEl = this.requireEl('minigame-zone');
    this.cursorEl = this.requireEl('minigame-cursor');
    this.feedbackEl = this.requireEl('minigame-feedback');
    this.tapBtn = this.requireEl('btn-minigame-tap') as HTMLButtonElement;
    this.quitBtn = this.requireEl('btn-minigame-quit') as HTMLButtonElement;

    this.tapBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.tryHit();
    });
    this.quitBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.stop(false);
    });
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing minigame element #${id}`);
    return el;
  }

  public isActive(): boolean {
    return this.active;
  }

  public getMode(): MinigameMode {
    return this.mode;
  }

  public start(opts: {
    mode: MinigameMode;
    kind: 'weights' | 'bag' | 'pullup' | 'dance';
    anchorX: number;
    anchorZ: number;
    targetReps?: number;
  }): void {
    this.active = true;
    this.mode = opts.mode;
    this.kind = opts.kind;
    this.anchorX = opts.anchorX;
    this.anchorZ = opts.anchorZ;
    this.targetReps = opts.targetReps ?? 5;
    this.reps = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.perfectCount = 0;
    this.phase = 0;
    this.hitLockTimer = 0;
    this.speed = opts.mode === 'dance' ? 2.15 : 1.72;
    this.recomputeZone();

    this.kickerEl.textContent = opts.mode === 'dance' ? 'CLUB MIRAGE • BEAT FLOOR' : 'IRON TEMPLE • STRENGTH SET';
    this.titleEl.textContent =
      opts.mode === 'dance'
        ? 'GROOVE RHYTHM COMBO'
        : opts.kind === 'bag'
          ? 'HEAVY BAG TIMING COMBO'
          : opts.kind === 'pullup'
            ? 'CALISTHENICS BAR REPS'
            : 'BARBELL LIFT TIMING';
    this.tapBtn.textContent = opts.mode === 'dance' ? 'HIT BEAT (Space)' : 'HIT REP (Space)';
    this.feedbackEl.textContent = 'Press SPACE or tap HIT inside the green zone!';
    this.feedbackEl.style.color = '#cfd9e8';
    this.syncHud();
    this.root.classList.remove('hidden');
  }

  private recomputeZone(): void {
    const shrink = Math.min(0.11, this.streak * 0.018);
    this.zoneWidth = Math.max(0.15, 0.28 - shrink);
    this.zoneStart = 0.5 - this.zoneWidth * 0.5;
    this.zoneEl.style.left = `${(this.zoneStart * 100).toFixed(1)}%`;
    this.zoneEl.style.width = `${(this.zoneWidth * 100).toFixed(1)}%`;
  }

  public tryHit(): boolean {
    if (!this.active || this.hitLockTimer > 0) return false;
    this.hitLockTimer = 0.16;

    const end = this.zoneStart + this.zoneWidth;
    const inside = this.cursorPos >= this.zoneStart - 0.025 && this.cursorPos <= end + 0.025;
    if (inside) {
      const perfect = Math.abs(this.cursorPos - 0.5) <= this.zoneWidth * 0.24;
      this.reps += 1;
      this.streak += 1;
      this.maxStreak = Math.max(this.maxStreak, this.streak);
      if (perfect) this.perfectCount += 1;
      this.speed = Math.min(2.85, this.speed + 0.11);
      this.recomputeZone();
      this.feedbackEl.textContent = perfect ? `PERFECT! x${this.streak} streak!` : `GOOD TIMING! Rep ${this.reps}/${this.targetReps}`;
      this.feedbackEl.style.color = '#7ef2af';
      this.onRepScored?.(perfect, this.streak, this.reps, this.targetReps, this.kind);
      this.syncHud();
      if (this.reps >= this.targetReps) {
        this.stop(true);
      }
      return true;
    }

    this.streak = 0;
    this.recomputeZone();
    this.feedbackEl.textContent = 'Missed sweet spot — watch the bar!';
    this.feedbackEl.style.color = '#ff8b85';
    this.syncHud();
    return false;
  }

  public update(dt: number, playerX: number, playerZ: number): void {
    if (!this.active) return;
    if (Math.hypot(playerX - this.anchorX, playerZ - this.anchorZ) > 3.2) {
      this.stop(false);
      return;
    }

    this.hitLockTimer = Math.max(0, this.hitLockTimer - dt);
    this.phase += dt * this.speed;
    // Ping-pong smoothly across [0.06..0.94] using sine wave
    this.cursorPos = 0.5 + Math.sin(this.phase) * 0.44;
    this.cursorEl.style.left = `${(this.cursorPos * 100).toFixed(1)}%`;
  }

  private syncHud(): void {
    const label = this.mode === 'dance' ? 'MOVES' : 'REPS';
    this.streakEl.textContent = `STREAK ${this.streak} • ${label} ${this.reps}/${this.targetReps}`;
  }

  public stop(completedFullSet: boolean): void {
    if (!this.active) return;
    this.active = false;
    this.root.classList.add('hidden');
    this.onComplete?.({
      mode: this.mode,
      kind: this.kind,
      repsScored: this.reps,
      maxStreak: this.maxStreak,
      perfectCount: this.perfectCount,
      completedFullSet,
    });
  }

  public getSnapshot(): {
    active: boolean;
    mode: MinigameMode;
    reps: number;
    targetReps: number;
    streak: number;
    cursorPos: number;
  } {
    return {
      active: this.active,
      mode: this.mode,
      reps: this.reps,
      targetReps: this.targetReps,
      streak: this.streak,
      cursorPos: Number(this.cursorPos.toFixed(3)),
    };
  }
}
