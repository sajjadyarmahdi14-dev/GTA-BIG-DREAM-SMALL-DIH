import type { SaveDataV1 } from '../core/SaveSystem.ts';
import {
  INVENTORY_DISPLAY_ORDER,
  SHOP_ITEMS,
  VENUE_MENUS,
} from '../interiors/InteriorCatalog.ts';
import type { InteriorId, InventoryItemId, MenuItemId } from '../interiors/InteriorTypes.ts';
import type { WeaponHudSnapshot } from '../weapons/WeaponTypes.ts';

export type ApartmentActionKind = 'rest_6h' | 'rest_morning' | 'rest_night' | 'save_only';

export type ActivityModalCallbacks = {
  onClose: () => void;
  onBuyItem: (venueId: InteriorId, itemId: MenuItemId) => { ok: boolean; message: string };
  onUseInventoryItem: (itemId: InventoryItemId) => { ok: boolean; message: string };
  onApartmentAction: (action: ApartmentActionKind) => { ok: boolean; message: string };
  getWeaponSnapshot?: () => WeaponHudSnapshot;
  getStateSnapshot: () => {
    cash: number;
    health: number;
    stamina: number;
    timeLabel: string;
    save: SaveDataV1;
  };
};

export class ShopModalUI {
  private overlay: HTMLElement;
  private titleEl: HTMLElement;
  private subtitleEl: HTMLElement;
  private balanceEl: HTMLElement;
  private statusEl: HTMLElement;
  private bodyEl: HTMLElement;
  private closeBtn: HTMLButtonElement;
  private callbacks: ActivityModalCallbacks;

  private activeMode: 'none' | 'shop' | 'apartment' | 'inventory' = 'none';
  private activeVenueId: InteriorId | null = null;
  private statusMsg = '';
  private statusIsError = false;
  private purchasingLock = false;

  constructor(callbacks: ActivityModalCallbacks) {
    this.callbacks = callbacks;
    this.overlay = this.requireEl('activity-modal-overlay');
    this.titleEl = this.requireEl('activity-modal-title');
    this.subtitleEl = this.requireEl('activity-modal-sub');
    this.balanceEl = this.requireEl('activity-modal-balance');
    this.statusEl = this.requireEl('activity-modal-status');
    this.bodyEl = this.requireEl('activity-modal-body');
    this.closeBtn = this.requireEl('btn-activity-close') as HTMLButtonElement;

    this.closeBtn.addEventListener('click', () => this.close());
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing activity modal element #${id}`);
    return el;
  }

  public isOpen(): boolean {
    return this.activeMode !== 'none';
  }

  public getMode(): string {
    return this.activeMode;
  }

  public openShop(venueId: InteriorId): void {
    this.activeMode = 'shop';
    this.activeVenueId = venueId;
    this.statusMsg = '';
    this.statusIsError = false;
    this.render();
    this.overlay.classList.remove('hidden');
  }

  public openApartmentRest(): void {
    this.activeMode = 'apartment';
    this.activeVenueId = null;
    this.statusMsg = '';
    this.statusIsError = false;
    this.render();
    this.overlay.classList.remove('hidden');
  }

  public openInventory(): void {
    this.activeMode = 'inventory';
    this.activeVenueId = null;
    this.statusMsg = '';
    this.statusIsError = false;
    this.render();
    this.overlay.classList.remove('hidden');
  }

  public close(): void {
    if (this.activeMode === 'none') return;
    this.activeMode = 'none';
    this.activeVenueId = null;
    this.statusMsg = '';
    this.overlay.classList.add('hidden');
    this.callbacks.onClose();
  }

  private setFeedback(ok: boolean, message: string): void {
    this.statusIsError = !ok;
    this.statusMsg = message;
    this.render();
  }

  public render(): void {
    if (this.activeMode === 'none') return;
    const snap = this.callbacks.getStateSnapshot();
    this.balanceEl.textContent = `$${snap.cash.toLocaleString()} • HP ${Math.round(snap.health)}`;

    if (this.statusMsg) {
      this.statusEl.textContent = this.statusMsg;
      this.statusEl.classList.remove('hidden');
      this.statusEl.classList.toggle('is-error', this.statusIsError);
    } else {
      this.statusEl.classList.add('hidden');
    }

    this.bodyEl.innerHTML = '';

    if (this.activeMode === 'shop' && this.activeVenueId) {
      const menu = VENUE_MENUS[this.activeVenueId];
      if (!menu) return;
      this.titleEl.textContent = menu.heading;
      this.subtitleEl.textContent = menu.subtitle;

      for (const itemId of menu.items) {
        const item = SHOP_ITEMS[itemId];
        const wpnSnap = this.callbacks.getWeaponSnapshot?.();
        const isExplosiveItem = item.grantWeaponId === 'grenade';
        const grenadeStock =
          isExplosiveItem && wpnSnap
            ? (wpnSnap.magByWeapon.grenade ?? 0) + (wpnSnap.reserveByWeapon.grenade ?? 0)
            : 0;
        const ownedWeapon = Boolean(
          item.grantWeaponId && !isExplosiveItem && wpnSnap?.ownedWeapons.includes(item.grantWeaponId),
        );
        const atMaxGrenades = isExplosiveItem && grenadeStock >= 7;
        const missingBaseWeapon = Boolean(
          item.grantAmmoWeaponId && wpnSnap && !wpnSnap.ownedWeapons.includes(item.grantAmmoWeaponId),
        );
        const ownedQty = item.storableInventoryId ? (snap.save.inventory[item.storableInventoryId] ?? 0) : 0;
        const ownedCollectible = Boolean(
          item.oneTimeCollectible && snap.save.ownedCollectibles.includes(item.id),
        );
        const atMaxStack = Boolean(
          atMaxGrenades ||
          (item.storableInventoryId && item.maxStack && ownedQty >= item.maxStack && !item.oneTimeCollectible),
        );
        const cantAfford = snap.cash < item.price;

        const row = document.createElement('div');
        row.className = 'activity-row';
        row.dataset.itemId = item.id;

        const info = document.createElement('div');
        info.className = 'activity-row-info';
        const stackTag = ownedCollectible || ownedWeapon
          ? 'OWNED'
          : isExplosiveItem
            ? `Stock: ${grenadeStock}/7`
            : item.grantAmmoWeaponId && wpnSnap
              ? `Reserve: ${wpnSnap.reserveByWeapon[item.grantAmmoWeaponId] ?? 0}`
              : item.grantWeaponId
                ? 'Arsenal Gear'
                : item.storableInventoryId
                  ? `Bag: ${ownedQty}/${item.maxStack ?? 9}`
                  : 'Immediate Use';
        info.innerHTML = `
          <div class="activity-row-title">${item.name} <span class="activity-tag">${stackTag}</span></div>
          <div class="activity-row-desc">${item.description}</div>
          <div class="activity-row-effect">${item.effectLabel}</div>
        `;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'activity-buy-btn';
        btn.dataset.buyItem = item.id;

        if (ownedCollectible || ownedWeapon) {
          btn.textContent = 'Owned';
          btn.disabled = true;
        } else if (missingBaseWeapon) {
          btn.textContent = 'Need Gun';
          btn.disabled = true;
        } else if (atMaxStack) {
          btn.textContent = 'Full';
          btn.disabled = true;
        } else if (cantAfford) {
          btn.textContent = `$${item.price} (Need Cash)`;
          btn.disabled = true;
        } else {
          btn.textContent = ownedWeapon ? `Ammo $${item.price}` : `Buy $${item.price}`;
          btn.addEventListener('click', () => {
            if (this.purchasingLock || !this.activeVenueId) return;
            this.purchasingLock = true;
            try {
              const res = this.callbacks.onBuyItem(this.activeVenueId, item.id);
              this.setFeedback(res.ok, res.message);
            } finally {
              this.purchasingLock = false;
            }
          });
        }

        row.appendChild(info);
        row.appendChild(btn);
        this.bodyEl.appendChild(row);
      }
      return;
    }

    if (this.activeMode === 'apartment') {
      this.titleEl.textContent = 'OAKWOOD APARTMENT #4B • SAFE HOUSE';
      this.subtitleEl.textContent = `Current Clock: ${snap.timeLabel} • Restores full Health/Stamina & saves progress.`;

      const actions: Array<{ id: ApartmentActionKind; title: string; desc: string; btnLabel: string }> = [
        {
          id: 'rest_6h',
          title: 'Quick Nap (+6 Hours)',
          desc: 'Restores 100% Health & Stamina, advances clock 6 hours, and saves progress.',
          btnLabel: 'Rest (+6h)',
        },
        {
          id: 'rest_morning',
          title: 'Sleep Until Morning (08:00)',
          desc: 'Wake up fresh in clear daylight and save progress cleanly.',
          btnLabel: 'Sleep -> 08:00',
        },
        {
          id: 'rest_night',
          title: 'Rest Until Nightlife Hours (22:00)',
          desc: 'Fast-forward to Neon Quarter hours and save progress.',
          btnLabel: 'Sleep -> 22:00',
        },
        {
          id: 'save_only',
          title: 'Manual Safe-House Save',
          desc: 'Lock cash, story progression, inventory, and activity stats without shifting time.',
          btnLabel: 'Save Now',
        },
      ];

      for (const a of actions) {
        const row = document.createElement('div');
        row.className = 'activity-row';
        const info = document.createElement('div');
        info.className = 'activity-row-info';
        info.innerHTML = `
          <div class="activity-row-title">${a.title}</div>
          <div class="activity-row-desc">${a.desc}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'activity-buy-btn';
        btn.dataset.aptAction = a.id;
        btn.textContent = a.btnLabel;
        btn.addEventListener('click', () => {
          const res = this.callbacks.onApartmentAction(a.id);
          this.setFeedback(res.ok, res.message);
        });
        row.appendChild(info);
        row.appendChild(btn);
        this.bodyEl.appendChild(row);
      }
      return;
    }

    // Backpack / Inventory + Urban Life Progress
    this.titleEl.textContent = 'PLAYER PACK & CITY ACTIVITIES (I)';
    this.subtitleEl.textContent = `Fitness Lv.${snap.save.activityProgress.fitnessLevel} (${snap.save.activityProgress.workoutReps} reps) • Meals ${snap.save.activityProgress.mealsEaten} • Club Visits ${snap.save.activityProgress.clubVisits}`;

    for (const itemId of INVENTORY_DISPLAY_ORDER) {
      const def = SHOP_ITEMS[itemId];
      const count = snap.save.inventory[itemId] ?? 0;
      const ownedCol = def.oneTimeCollectible && snap.save.ownedCollectibles.includes(itemId);
      const row = document.createElement('div');
      row.className = 'activity-row';
      const info = document.createElement('div');
      info.className = 'activity-row-info';
      const badge = ownedCol ? 'COLLECTIBLE OWNED' : `Qty: ${count}`;
      info.innerHTML = `
        <div class="activity-row-title">${def.name} <span class="activity-tag">${badge}</span></div>
        <div class="activity-row-desc">${def.description}</div>
        <div class="activity-row-effect">${def.effectLabel}</div>
      `;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'activity-buy-btn';
      btn.dataset.useItem = itemId;
      if (def.oneTimeCollectible) {
        btn.textContent = ownedCol ? 'Displayed in Apt' : 'Not Owned';
        btn.disabled = true;
      } else if (count <= 0) {
        btn.textContent = 'Empty';
        btn.disabled = true;
      } else {
        btn.textContent = 'Consume';
        btn.addEventListener('click', () => {
          const res = this.callbacks.onUseInventoryItem(itemId);
          this.setFeedback(res.ok, res.message);
        });
      }
      row.appendChild(info);
      row.appendChild(btn);
      this.bodyEl.appendChild(row);
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.activeMode === 'none') return;
    if (e.code === 'Escape' || (e.code === 'KeyI' && this.activeMode === 'inventory')) {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    }
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }
}
