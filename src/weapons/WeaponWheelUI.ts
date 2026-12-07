import { WEAPON_ORDER, WEAPON_SPECS, type WeaponHudSnapshot, type WeaponId } from './WeaponTypes.ts';

export class WeaponWheelUI {
  private wheelOverlay: HTMLElement;
  private wheelGrid: HTMLElement;
  private closeBtn: HTMLButtonElement;
  private crosshair: HTMLElement;
  private hitmarker: HTMLElement;
  private weaponHud: HTMLElement;
  private weaponNameEl: HTMLElement;
  private weaponAmmoEl: HTMLElement;
  private reloadBar: HTMLElement;

  private openState = false;
  private hitTimer = 0;
  private lastSnapKey = '';
  private onSelect: (id: WeaponId) => void;
  private onCloseCallback: () => void;

  constructor(onSelect: (id: WeaponId) => void, onClose: () => void) {
    this.onSelect = onSelect;
    this.onCloseCallback = onClose;

    this.wheelOverlay = this.requireEl('weapon-wheel-overlay');
    this.wheelGrid = this.requireEl('weapon-wheel-grid');
    this.closeBtn = this.requireEl('btn-weapon-wheel-close') as HTMLButtonElement;
    this.crosshair = this.requireEl('aim-crosshair');
    this.hitmarker = this.requireEl('aim-hitmarker');
    this.weaponHud = this.requireEl('hud-weapon-box');
    this.weaponNameEl = this.requireEl('hud-weapon-name');
    this.weaponAmmoEl = this.requireEl('hud-weapon-ammo');
    this.reloadBar = this.requireEl('hud-weapon-reload-fill');

    this.closeBtn.addEventListener('click', () => this.close());
    this.wheelOverlay.addEventListener('click', (e) => {
      if (e.target === this.wheelOverlay) this.close();
    });
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing weapon UI element #${id}`);
    return el;
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public open(snap: WeaponHudSnapshot): void {
    this.openState = true;
    this.renderWheel(snap);
    this.wheelOverlay.classList.remove('hidden');
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.wheelOverlay.classList.add('hidden');
    this.onCloseCallback();
  }

  public triggerHitMarker(isCritOrKill: boolean): void {
    this.hitTimer = 0.16;
    this.hitmarker.classList.remove('hidden');
    this.hitmarker.classList.toggle('is-crit', isCritOrKill);
  }

  public renderWheel(snap: WeaponHudSnapshot): void {
    this.wheelGrid.innerHTML = '';
    for (const id of WEAPON_ORDER) {
      const spec = WEAPON_SPECS[id];
      const owned = snap.ownedWeapons.includes(id);
      const selected = snap.equippedId === id;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `weapon-slot-card${selected ? ' is-selected' : ''}${!owned ? ' is-locked' : ''}`;
      card.disabled = !owned;
      card.dataset.weaponSlot = id;

      const ammoText = !owned
        ? 'NOT OWNED'
        : spec.category === 'melee'
          ? 'MELEE • ∞'
          : spec.category === 'explosive'
            ? `${(snap.magByWeapon[id] ?? 0) + (snap.reserveByWeapon[id] ?? 0)} IN PACK`
            : `${snap.magByWeapon[id] ?? 0} / ${snap.reserveByWeapon[id] ?? 0}`;

      card.innerHTML = `
        <div class="weapon-slot-top">
          <span class="weapon-slot-key">[${spec.slot}]</span>
          <span class="weapon-slot-tag">${ammoText}</span>
        </div>
        <div class="weapon-slot-name">${spec.name}</div>
        <div class="weapon-slot-desc">${spec.description}</div>
        <div class="weapon-slot-stats">DMG ${spec.damage} • RNG ${spec.range}m</div>
      `;

      if (owned) {
        card.addEventListener('click', () => {
          this.onSelect(id);
          this.close();
        });
      }
      this.wheelGrid.appendChild(card);
    }
  }

  public update(dt: number, snap: WeaponHudSnapshot, inVehicle: boolean, dialogueOpen: boolean): void {
    if (this.hitTimer > 0) {
      this.hitTimer = Math.max(0, this.hitTimer - dt);
      if (this.hitTimer === 0) this.hitmarker.classList.add('hidden');
    }

    const showWeaponHud = !inVehicle && !dialogueOpen;
    this.weaponHud.classList.toggle('hidden', !showWeaponHud);
    const showCrosshair = showWeaponHud && snap.category !== 'melee' && (snap.aiming || snap.reloading);
    this.crosshair.classList.toggle('hidden', !showCrosshair);
    this.crosshair.classList.toggle('is-aiming', snap.aiming);

    const key = `${snap.equippedId}:${snap.mag}:${snap.reserve}:${snap.reloading ? 1 : 0}:${Math.round(snap.reloadProgress * 20)}`;
    if (key !== this.lastSnapKey) {
      this.lastSnapKey = key;
      const spec = WEAPON_SPECS[snap.equippedId];
      this.weaponNameEl.textContent = spec.shortName;
      if (spec.category === 'melee') {
        this.weaponAmmoEl.textContent = spec.category === 'melee' ? 'MELEE' : `${snap.mag} / ${snap.reserve}`;
      } else if (snap.reloading) {
        this.weaponAmmoEl.textContent = 'RELOADING...';
      } else {
        this.weaponAmmoEl.textContent = `${snap.mag} / ${snap.reserve}`;
      }
      this.reloadBar.style.width = snap.reloading ? `${Math.round(snap.reloadProgress * 100)}%` : '0%';
    }
  }
}
