import type { ActiveMissionSnapshot, MissionDefinition } from './MissionTypes.ts';

export class MissionUI {
  private trackerRoot: HTMLElement;
  private trackerTitleEl: HTMLElement;
  private trackerObjectiveEl: HTMLElement;
  private trackerMetaEl: HTMLElement;
  private trackerOptionalEl: HTMLElement;

  private introOverlay: HTMLElement;
  private introTitleEl: HTMLElement;
  private introSubtitleEl: HTMLElement;
  private introDescEl: HTMLElement;
  private introRewardEl: HTMLElement;
  private btnAcceptIntro: HTMLButtonElement;
  private btnDeclineIntro: HTMLButtonElement;

  private bannerEl: HTMLElement;
  private bannerTagEl: HTMLElement;
  private bannerTitleEl: HTMLElement;
  private bannerSubEl: HTMLElement;

  private promptBtn: HTMLButtonElement;
  private promptTextEl: HTMLElement;

  private pendingIntroMissionId: string | null = null;
  private onAcceptMission?: (missionId: string) => void;
  private onDeclineMission?: () => void;
  private bannerTimer = 0;
  private lastTrackerKey = '';
  private lastPromptKey = '';

  constructor(
    onAcceptMission: (missionId: string) => void,
    onDeclineMission: () => void,
    onMissionPromptClick: () => void,
  ) {
    this.onAcceptMission = onAcceptMission;
    this.onDeclineMission = onDeclineMission;

    this.trackerRoot = this.req('mission-tracker');
    this.trackerTitleEl = this.req('mission-tracker-title');
    this.trackerObjectiveEl = this.req('mission-tracker-objective');
    this.trackerMetaEl = this.req('mission-tracker-meta');
    this.trackerOptionalEl = this.req('mission-tracker-optional');

    this.introOverlay = this.req('mission-intro-overlay');
    this.introTitleEl = this.req('mission-intro-title');
    this.introSubtitleEl = this.req('mission-intro-subtitle');
    this.introDescEl = this.req('mission-intro-desc');
    this.introRewardEl = this.req('mission-intro-reward');
    this.btnAcceptIntro = this.req('btn-mission-accept') as HTMLButtonElement;
    this.btnDeclineIntro = this.req('btn-mission-decline') as HTMLButtonElement;

    this.bannerEl = this.req('mission-banner');
    this.bannerTagEl = this.req('mission-banner-tag');
    this.bannerTitleEl = this.req('mission-banner-title');
    this.bannerSubEl = this.req('mission-banner-sub');

    this.promptBtn = this.req('mission-prompt') as HTMLButtonElement;
    this.promptTextEl = this.req('prompt-mission-text');

    this.btnAcceptIntro.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = this.pendingIntroMissionId;
      this.closeIntro();
      if (id) this.onAcceptMission?.(id);
    });

    this.btnDeclineIntro.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeIntro();
      this.onDeclineMission?.();
    });

    this.promptBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onMissionPromptClick();
    });

    window.addEventListener('keydown', this.handleKeyDown, { capture: true });
  }

  private req(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing Mission UI element #${id}`);
    return el;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.isIntroOpen()) return;
    const pauseEl = document.getElementById('pause-menu');
    if (pauseEl && !pauseEl.classList.contains('hidden')) return;
    if (e.code === 'Enter' || e.code === 'KeyE') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const id = this.pendingIntroMissionId;
      this.closeIntro();
      if (id) this.onAcceptMission?.(id);
    } else if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.closeIntro();
      this.onDeclineMission?.();
    }
  };

  public isIntroOpen(): boolean {
    return this.pendingIntroMissionId !== null;
  }

  public showIntro(mission: MissionDefinition): void {
    this.pendingIntroMissionId = mission.id;
    this.introTitleEl.textContent = mission.title;
    this.introSubtitleEl.textContent = mission.subtitle;
    this.introDescEl.textContent = mission.description;
    this.introRewardEl.textContent = `REWARD: $${mission.reward.baseCash.toLocaleString()}`;
    this.introOverlay.classList.remove('hidden');
  }

  public closeIntro(): void {
    this.pendingIntroMissionId = null;
    this.introOverlay.classList.add('hidden');
  }

  public showBanner(
    kind: 'start' | 'objective' | 'complete' | 'fail',
    tag: string,
    title: string,
    sub: string,
    durationSec = 3.8,
  ): void {
    this.bannerTagEl.textContent = tag;
    this.bannerTitleEl.textContent = title;
    this.bannerSubEl.textContent = sub;
    this.bannerEl.classList.remove('is-complete', 'is-fail', 'is-objective');
    if (kind === 'complete') this.bannerEl.classList.add('is-complete');
    else if (kind === 'fail') this.bannerEl.classList.add('is-fail');
    else if (kind === 'objective') this.bannerEl.classList.add('is-objective');

    // Retrigger subtle slide-in animation cleanly only when showing a banner
    this.bannerEl.classList.add('hidden');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.remove('hidden');
    this.bannerTimer = durationSec;
  }

  public updateBannerTimer(dt: number): void {
    if (this.bannerTimer <= 0) return;
    this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.bannerTimer === 0) {
      this.bannerEl.classList.add('hidden');
    }
  }

  public setMissionPrompt(text: string | null): void {
    const key = text ?? '';
    if (key === this.lastPromptKey) return;
    this.lastPromptKey = key;
    if (!text) {
      this.promptBtn.classList.add('hidden');
      return;
    }
    this.promptTextEl.textContent = text;
    this.promptBtn.classList.remove('hidden');
  }

  public updateTracker(
    snapshot: ActiveMissionSnapshot | null,
    nextMission: MissionDefinition | null,
    storyDoneCount: number,
    storyTotalCount: number,
    nextStarterDistanceMeters: number | null = null,
    nextStarterDir: string | null = null,
    nextIsFailedRetry = false,
    endingLabel: string | null = null,
  ): void {
    let key: string;
    if (snapshot) {
      key = `A:${snapshot.missionId}:${snapshot.stageIndex}:${snapshot.distanceMeters ?? -1}:${snapshot.compassDir ?? ''}:${snapshot.progressText ?? ''}:${snapshot.optionalFailed ? 1 : 0}`;
      if (key === this.lastTrackerKey) return;
      this.lastTrackerKey = key;

      this.trackerRoot.classList.remove('hidden', 'is-idle');
      this.trackerTitleEl.textContent = `${snapshot.title} (${snapshot.stageIndex + 1}/${snapshot.stageCount})`;
      this.trackerObjectiveEl.textContent = snapshot.objectiveLabel;

      if (snapshot.progressText) {
        this.trackerMetaEl.textContent = snapshot.progressText;
      } else if (snapshot.distanceMeters !== null) {
        const dirPrefix = snapshot.compassDir ? `${snapshot.compassDir} • ` : '';
        this.trackerMetaEl.textContent = `${snapshot.waypoint?.label ?? 'Destination'} • ${dirPrefix}${snapshot.distanceMeters}m`;
      } else {
        this.trackerMetaEl.textContent = 'In Progress';
      }

      if (snapshot.optionalActive && snapshot.optionalLabel) {
        this.trackerOptionalEl.classList.remove('hidden', 'is-failed');
        if (snapshot.optionalFailed) {
          this.trackerOptionalEl.classList.add('is-failed');
          this.trackerOptionalEl.textContent = `${snapshot.optionalLabel} (Missed)`;
        } else {
          this.trackerOptionalEl.textContent = snapshot.optionalLabel;
        }
      } else {
        this.trackerOptionalEl.classList.add('hidden');
      }
      return;
    }

    if (nextMission) {
      const distBucket = nextStarterDistanceMeters ?? -1;
      key = `N:${nextMission.id}:${storyDoneCount}:${distBucket}:${nextStarterDir ?? ''}:${nextIsFailedRetry ? 1 : 0}`;
      if (key === this.lastTrackerKey) return;
      this.lastTrackerKey = key;

      this.trackerRoot.classList.remove('hidden');
      this.trackerRoot.classList.add('is-idle');
      this.trackerTitleEl.textContent = nextIsFailedRetry
        ? `RETRY MISSION (${storyDoneCount}/${storyTotalCount})`
        : `MISSION AVAILABLE (${storyDoneCount}/${storyTotalCount})`;
      this.trackerObjectiveEl.textContent = `${nextMission.title} — ${nextMission.starterPosition.label}`;
      const distStr =
        nextStarterDistanceMeters !== null
          ? ` • ${nextStarterDir ? `${nextStarterDir} ` : ''}${nextStarterDistanceMeters}m`
          : '';
      this.trackerMetaEl.textContent = `Reward: $${nextMission.reward.baseCash.toLocaleString()}${distStr}`;
      this.trackerOptionalEl.classList.add('hidden');
      return;
    }

    key = `DONE:${storyDoneCount}/${storyTotalCount}:${endingLabel ?? ''}`;
    if (key === this.lastTrackerKey) return;
    this.lastTrackerKey = key;
    this.trackerRoot.classList.remove('hidden');
    this.trackerRoot.classList.add('is-idle');
    this.trackerTitleEl.textContent = `STORY COMPLETE (${storyDoneCount}/${storyTotalCount})`;
    this.trackerObjectiveEl.textContent = 'Free Roam in Jelly City';
    this.trackerMetaEl.textContent = endingLabel ?? 'Act I & Act II Complete • Free Roam';
    this.trackerOptionalEl.classList.add('hidden');
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
  }
}
