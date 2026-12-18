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

  constructor(opts: { onSelect: (id: SpellId) => void; onCast: () => void }) {
    this.onSelect = opts.onSelect;
    this.onCast = opts.onCast;

    this.injectStyles();

    this.root = document.createElement('div');
    this.root.id = 'magic-hud';
    this.root.className = 'magic-hud';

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
    this.castBtn.textContent = 'CAST (G)';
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

  public update(snapshot: SpellHudSnapshot): void {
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
    if (document.getElementById('magic-hud-styles')) return;
    const style = document.createElement('style');
    style.id = 'magic-hud-styles';
    style.textContent = `
      .magic-hud {
        position: fixed;
        left: 50%;
        bottom: 14px;
        transform: translateX(-50%);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        z-index: 42;
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
      }
      .magic-mana-row {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 220px;
        padding: 3px 8px;
        border-radius: 999px;
        background: rgba(10, 14, 24, 0.72);
        border: 1px solid rgba(114, 212, 255, 0.35);
        backdrop-filter: blur(6px);
      }
      .magic-mana-track {
        flex: 1;
        height: 6px;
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
        font-size: 11px;
        font-weight: 700;
        color: #9be4ff;
        min-width: 26px;
        text-align: right;
      }
      .magic-spell-bar {
        display: flex;
        align-items: center;
        gap: 5px;
        pointer-events: auto;
      }
      .magic-spell-btn {
        position: relative;
        width: 38px;
        height: 38px;
        border-radius: 10px;
        border: 1.5px solid rgba(255, 255, 255, 0.22);
        background: rgba(12, 16, 26, 0.78);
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
        box-shadow: 0 0 12px var(--spell-accent, #62d2ff);
        transform: translateY(-2px) scale(1.06);
      }
      .magic-spell-btn.low-mana {
        opacity: 0.5;
      }
      .magic-spell-glyph {
        font-size: 17px;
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
      .magic-spell-cd {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 0%;
        background: rgba(8, 12, 22, 0.74);
        z-index: 1;
      }
      .magic-cast-btn {
        height: 38px;
        padding: 0 12px;
        border-radius: 10px;
        border: 1.5px solid var(--spell-accent, #62d2ff);
        background: rgba(16, 22, 34, 0.85);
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
      @media (max-width: 720px) {
        .magic-hud {
          top: 10px;
          bottom: auto;
          transform: translateX(-50%) scale(0.88);
          transform-origin: top center;
        }
      }
    `;
    document.head.appendChild(style);
  }

  public dispose(): void {
    this.root.remove();
  }
}
