import type { NPCEntity } from '../npcs/NPCEntity.ts';

export class CompanionHUD {
  private root: HTMLElement;
  private nameEl: HTMLElement;
  private stateEl: HTMLElement;
  private btnToggle: HTMLButtonElement;
  private btnDismiss: HTMLButtonElement;

  private lastKey = '';

  constructor(onToggleWaitFollow: () => void, onDismiss: () => void) {
    this.root = this.requireEl('companion-hud');
    this.nameEl = this.requireEl('companion-name');
    this.stateEl = this.requireEl('companion-state');
    this.btnToggle = this.requireEl('btn-companion-toggle') as HTMLButtonElement;
    this.btnDismiss = this.requireEl('btn-companion-dismiss') as HTMLButtonElement;

    this.btnToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleWaitFollow();
    });
    this.btnDismiss.addEventListener('click', (e) => {
      e.stopPropagation();
      onDismiss();
    });
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing companion HUD element #${id}`);
    return el;
  }

  public update(companion: NPCEntity | null): void {
    if (!companion) {
      if (this.lastKey !== 'none') {
        this.lastKey = 'none';
        this.root.classList.add('hidden');
      }
      return;
    }

    const stateLabel =
      companion.state === 'Waiting'
        ? 'WAITING'
        : companion.state === 'RidingVehicle' || companion.state === 'EnteringVehicle'
          ? 'IN VEHICLE'
          : 'FOLLOWING';

    const key = `${companion.spec.name}:${stateLabel}:${companion.isAlive()}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    this.root.classList.remove('hidden');
    this.nameEl.textContent = companion.spec.name;
    this.stateEl.textContent = companion.isAlive() ? stateLabel : 'KO';
    this.btnToggle.textContent = companion.state === 'Waiting' ? 'Follow (G)' : 'Wait (G)';
  }
}
