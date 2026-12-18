import { SPELL_ORDER, SPELL_SPECS, type SpellHudSnapshot, type SpellId } from '../magic/SpellTypes.ts';

export class MagicHUD {
  private root: HTMLDivElement;
  private manaFill: HTMLDivElement;
  private manaLabel: HTMLSpanElement;
  private castBtn: HTMLButtonElement;
  private buttons = new Map<SpellId, HTMLButtonElement>();
  private cdOverlays = new Map<SpellId, HTMLDivElement>();
  private onSelect: (id: SpellId) => void;
  private onCast: () => void;
  private isTouch = false;

  constructor(opts: { onSelect: (id: SpellId) => void; onCast: () => void }) {
    this.onSelect = opts.onSelect;
    this.onCast = opts.onCast;
    this.isTouch =
      typeof navigator !== 'undefined' &&
      ((navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window);

    this.injectStyles();

    this.root = document.createElement('div');
    this.root.id = 'magic-hud';
    this.root.className = 'magic-hud';
    if (this.isTouch) {
      this.root.classList.add('is-touch');
    }

    const manaRow = document.createElement('div');
    manaRow.className = 'magic-mana-row';

    const manaTrack = document.createElement('div');
    manaTrack.className = 'magic-mana-track';
    this.manaFill = document.createElement('div');
    this.manaFill.className = 'magic-mana-fill';
    manaTrack.appendChild(this.manaFill);

    this.manaLabel = document.createElement('span');
    this.manaLabel.className = 'magic-mana-label';
    this.manaLabel.textContent = '100';

    manaRow.appendChild(manaTrack);
    manaRow.appendChild(this.manaLabel);
    this.root.appendChild(manaRow);

    const bar = document.createElement('div');
    bar.className = 'magic-spell-bar';

    for (const id of SPELL_ORDER) {
      const spec = SPELL_SPECS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'magic-spell-btn';
      btn.dataset.spell = id;
      btn.title = `${spec.name} (${spec.hotkeyLabel}) • ${spec.manaCost} Mana`;
      btn.style.setProperty('--spell-accent', spec.cssColor);

      const glyph = document.createElement('span');
      glyph.className = 'magic-spell-glyph';
      glyph.textContent = spec.glyph;

      const key = document.createElement('span');
      key.className = 'magic-spell-key';
      key.textContent = spec.hotkeyLabel;

      const cd = document.createElement('div');
      cd.className = 'magic-spell-cd';

      btn.appendChild(glyph);
      btn.appendChild(key);
      btn.appendChild(cd);

      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.onSelect(id);
      });

      bar.appendChild(btn);
      this.buttons.set(id, btn);
      this.cdOverlays.set(id, cd);
    }

    this.castBtn = document.createElement('button');
    this.castBtn.type = 'button';
    this.castBtn.className = 'magic-cast-btn';
    this.castBtn.textContent = this.isTouch ? 'CAST' : 'CAST (G)';
    this.castBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.onCast();
    });
    bar.appendChild(this.castBtn);

    this.root.appendChild(bar);
    document.body.appendChild(this.root);
  }

  public setVisible(visible: boolean): void {
    this.root.style.display = visible ? 'flex' : 'none';
  }

  public setDriving(driving: boolean): void {
    this.root.classList.toggle('is-driving', driving);
  }

  public update(snapshot: SpellHudSnapshot): void {
    const touchLayout =
      this.isTouch || document.body.classList.contains('touch-layout');
    this.root.classList.toggle('is-touch', touchLayout);
    this.castBtn.textContent = touchLayout ? 'CAST' : 'CAST (G)';

    const pct = Math.max(0, Math.min(100, (snapshot.mana / snapshot.maxMana) * 100));
    this.manaFill.style.width = `${pct.toFixed(1)}%`;
    this.manaLabel.textContent = `${Math.floor(snapshot.mana)}`;

    const sel = SPELL_SPECS[snapshot.selectedId];
    this.castBtn.style.setProperty('--spell-accent', sel.cssColor);
    const canCast =
      snapshot.mana >= sel.manaCost && snapshot.cooldowns[snapshot.selectedId] <= 0;
    this.castBtn.classList.toggle('ready', canCast);

    for (const id of SPELL_ORDER) {
      const btn = this.buttons.get(id);
      const cdEl = this.cdOverlays.get(id);
      if (!btn || !cdEl) continue;
      btn.classList.toggle('active', id === snapshot.selectedId);
      const rem = snapshot.cooldowns[id];
      const max = Math.max(0.01, snapshot.maxCooldowns[id]);
      const cdPct = rem > 0 ? Math.min(100, (rem / max) * 100) : 0;
      cdEl.style.height = `${cdPct.toFixed(1)}%`;
      btn.classList.toggle('low-mana', snapshot.mana < SPELL_SPECS[id].manaCost);
    }
  }

  private injectStyles(): void {
    const existing = document.getElementById('magic-hud-styles');
    if (existing) existing.remove();
    const style = document.createElement('style');
    style.id = 'magic-hud-styles';
    style.textContent = `
      .magic-hud {
        position: fixed;
        left: 50%;
        bottom: 12px;
        transform: translateX(-50%);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 5px;
        z-index: 42;
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
      }
      .magic-hud.is-touch {
        bottom: max(6px, env(safe-area-inset-bottom));
        gap: 4px;
        transform: translateX(-50%) scale(0.84);
        transform-origin: bottom center;
      }
      .magic-hud.is-touch.is-driving {
        bottom: max(6px, env(safe-area-inset-bottom));
        transform: translateX(-50%) scale(0.78);
      }
      .magic-mana-row {
        display: flex;
        align-items: center;
        gap: 6px;
        width: 184px;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(10, 14, 24, 0.76);
        border: 1px solid rgba(114, 212, 255, 0.38);
      }
      .magic-mana-track {
        flex: 1;
        height: 5px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.14);
        overflow: hidden;
      }
      .magic-mana-fill {
        height: 100%;
        width: 100%;
        background: linear-gradient(90deg, #3ea6ff, #8cf3ff);
        border-radius: 999px;
        transition: width 80ms linear;
      }
      .magic-mana-label {
        font-family: ui-monospace, SFMono-Regular, monospace;
        font-size: 10px;
        font-weight: 700;
        color: #9be4ff;
        min-width: 24px;
        text-align: right;
      }
      .magic-spell-bar {
        display: flex;
        align-items: center;
        gap: 4px;
        pointer-events: auto;
      }
      .magic-spell-btn {
        position: relative;
        width: 34px;
        height: 34px;
        border-radius: 9px;
        border: 1.5px solid rgba(255, 255, 255, 0.22);
        background: rgba(12, 16, 26, 0.8);
        color: #fff;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        cursor: pointer;
        padding: 0;
        touch-action: manipulation;
        transition: transform 90ms ease, border-color 120ms ease;
      }
      .magic-spell-btn.active {
        border-color: var(--spell-accent, #62d2ff);
        box-shadow: 0 0 10px var(--spell-accent, #62d2ff);
        transform: translateY(-2px) scale(1.06);
      }
      .magic-spell-btn.low-mana {
        opacity: 0.45;
      }
      .magic-spell-glyph {
        font-size: 16px;
        line-height: 1;
        z-index: 2;
      }
      .magic-spell-key {
        position: absolute;
        right: 3px;
        bottom: 1px;
        font-size: 9px;
        font-weight: 700;
        color: rgba(255, 255, 255, 0.72);
        z-index: 2;
      }
      .magic-hud.is-touch .magic-spell-key,
      body.touch-layout .magic-spell-key {
        display: none;
      }
      .magic-spell-cd {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 0%;
        background: rgba(8, 12, 22, 0.76);
        z-index: 1;
      }
      .magic-cast-btn {
        height: 34px;
        padding: 0 10px;
        border-radius: 9px;
        border: 1.5px solid var(--spell-accent, #62d2ff);
        background: rgba(16, 22, 34, 0.88);
        color: #e9f6ff;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.06em;
        cursor: pointer;
        touch-action: manipulation;
      }
      .magic-cast-btn.ready {
        box-shadow: 0 0 10px rgba(98, 210, 255, 0.45);
      }
    `;
    document.head.appendChild(style);
  }

  public dispose(): void {
    this.root.remove();
  }
}
