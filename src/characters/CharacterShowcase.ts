import * as THREE from 'three';
import type { FacialExpression, NPCAppearanceConfig } from '../npcs/NPCTypes.ts';
import {
  PLAYER_VISUAL_SPEC,
  SHOWCASE_GENERIC_SAMPLES,
  SPECIAL_APPEARANCES,
} from '../npcs/NPCVisualProfiles.ts';
import { CharacterLibrary, type RigBuildResult } from './CharacterGeometryLib.ts';
import { SkeletalRigBuilder } from './SkeletalRigBuilder.ts';
import { wrapSkeletalAsRigResult } from '../npcs/NPCAppearance.ts';

export type ShowcaseViewMode = 'lineup_cast' | 'lineup_generic' | 'full_body' | 'face_closeup';

export interface ShowcaseEntry {
  id: string;
  label: string;
  subtitle: string;
  spec: NPCAppearanceConfig;
}

const STAGE_POS = new THREE.Vector3(0, 420, 0);

/**
 * Lazy-allocated in-game character showcase stage mounted above the city when opened.
 * Zero GPU/CPU/scene footprint while closed during normal gameplay.
 */
export class CharacterShowcase {
  private scene: THREE.Scene;
  private onCloseCallback: () => void;

  private active = false;
  private lib: CharacterLibrary | null = null;
  private skelBuilder: SkeletalRigBuilder | null = null;
  private stageGroup: THREE.Group | null = null;
  private studioCamera: THREE.PerspectiveCamera;
  private entries: ShowcaseEntry[] = [];
  private rigs: RigBuildResult[] = [];
  private overlayEl: HTMLElement | null = null;
  private titleEl: HTMLElement | null = null;
  private metaEl: HTMLElement | null = null;

  private selectedIndex = 0;
  private viewMode: ShowcaseViewMode = 'full_body';
  private expression: FacialExpression = 'neutral';
  private yawOffset = 0.22;
  private animEnabled = true;
  private animTime = 0;

  constructor(scene: THREE.Scene, aspect: number, onClose: () => void) {
    this.scene = scene;
    this.onCloseCallback = onClose;
    this.studioCamera = new THREE.PerspectiveCamera(44, aspect, 0.1, 80);

    this.entries = [
      { id: 'player', label: 'Player', subtitle: 'Protagonist • 2006 Streetwear', spec: PLAYER_VISUAL_SPEC },
      { id: 'amir', label: 'Amir', subtitle: '2006 Street Operator • Pompadour & Goatee', spec: SPECIAL_APPEARANCES.amir },
      { id: 'mersad', label: 'Mersad', subtitle: 'Nightlife Connector • Neon Bomber & Rave Shades', spec: SPECIAL_APPEARANCES.mersad },
      { id: 'sajjad', label: 'Sajjad', subtitle: 'Overconfident Bodybuilder • Shirtless V-Taper', spec: SPECIAL_APPEARANCES.sajjad },
      ...SHOWCASE_GENERIC_SAMPLES.map((g) => ({
        id: g.spec.id,
        label: g.label,
        subtitle: `${g.district} • ${g.spec.bodyBuild ?? 'average'} • ${g.spec.topStyle}`,
        spec: g.spec,
      })),
    ];
  }

  public isOpen(): boolean {
    return this.active;
  }

  public getCamera(): THREE.PerspectiveCamera {
    return this.studioCamera;
  }

  public setAspect(aspect: number): void {
    this.studioCamera.aspect = aspect;
    this.studioCamera.updateProjectionMatrix();
  }

  public open(
    index = 0,
    view: ShowcaseViewMode = 'full_body',
    expr: FacialExpression = 'neutral',
    yawOffset = 0.2,
  ): void {
    this.selectedIndex = Math.max(0, Math.min(this.entries.length - 1, index));
    this.viewMode = view;
    this.expression = expr;
    this.yawOffset = yawOffset;

    if (!this.active) {
      this.active = true;
      this.buildStage();
      this.buildOverlay();
    }

    this.layoutRigs();
    this.syncUi();
  }

  public close(): void {
    if (!this.active) return;
    this.active = false;
    this.disposeStage();
    if (this.overlayEl) {
      this.overlayEl.remove();
      this.overlayEl = null;
      this.titleEl = null;
      this.metaEl = null;
    }
    this.onCloseCallback();
  }

  public setState(opts: {
    index?: number;
    view?: ShowcaseViewMode;
    expression?: FacialExpression;
    yawOffset?: number;
    animate?: boolean;
  }): void {
    if (!this.active) this.open();
    if (opts.index !== undefined) {
      this.selectedIndex = ((opts.index % this.entries.length) + this.entries.length) % this.entries.length;
    }
    if (opts.view !== undefined) this.viewMode = opts.view;
    if (opts.expression !== undefined) this.expression = opts.expression;
    if (opts.yawOffset !== undefined) this.yawOffset = opts.yawOffset;
    if (opts.animate !== undefined) this.animEnabled = opts.animate;
    this.layoutRigs();
    this.syncUi();
  }

  public getSnapshot(): {
    open: boolean;
    index: number;
    label: string;
    view: ShowcaseViewMode;
    expression: FacialExpression;
    count: number;
  } {
    const e = this.entries[this.selectedIndex];
    return {
      open: this.active,
      index: this.selectedIndex,
      label: e?.label ?? '',
      view: this.viewMode,
      expression: this.expression,
      count: this.entries.length,
    };
  }

  private buildStage(): void {
    this.lib = new CharacterLibrary();
    const grp = new THREE.Group();
    grp.position.copy(STAGE_POS);

    // Clean warm studio pedestal floor + subtle slate backdrop wall behind characters
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x353c48, roughness: 0.84, metalness: 0.08 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.3, 10), floorMat);
    floor.position.set(0, -0.15, 0);
    floor.receiveShadow = true;
    grp.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x202736, roughness: 0.9, metalness: 0.04 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(20, 5.2, 0.25), wallMat);
    backWall.position.set(0, 2.4, 2.2);
    backWall.receiveShadow = true;
    grp.add(backWall);

    // Dedicated front key + warm fill + rim light so face details & clothing silhouettes read crisply
    const key = new THREE.DirectionalLight(0xfff5e4, 2.1);
    key.position.set(2.8, 4.2, -5.5);
    key.target.position.set(0, 1.1, 0);
    grp.add(key);
    grp.add(key.target);

    const fill = new THREE.DirectionalLight(0xc2daff, 1.05);
    fill.position.set(-4.2, 2.2, -3.5);
    fill.target.position.set(0, 1.1, 0);
    grp.add(fill);
    grp.add(fill.target);

    const rim = new THREE.DirectionalLight(0xffdfb8, 0.75);
    rim.position.set(0.5, 3.0, 4.2);
    rim.target.position.set(0, 1.1, 0);
    grp.add(rim);
    grp.add(rim.target);

    const studioAmb = new THREE.HemisphereLight(0xeef4ff, 0x524c46, 0.65);
    grp.add(studioAmb);

    this.skelBuilder = new SkeletalRigBuilder(this.lib!);
    this.rigs = this.entries.map((e) => {
      const rig = wrapSkeletalAsRigResult(this.lib!, this.skelBuilder!, e.spec);
      grp.add(rig.root);
      return rig;
    });

    this.stageGroup = grp;
    this.scene.add(grp);
  }

  private disposeStage(): void {
    for (const r of this.rigs) r.dispose();
    this.rigs = [];
    if (this.stageGroup) {
      this.stageGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) {
            for (const m of o.material) m.dispose();
          } else {
            o.material.dispose();
          }
        }
      });
      this.scene.remove(this.stageGroup);
      this.stageGroup = null;
    }
    this.skelBuilder?.dispose();
    this.skelBuilder = null;
    this.lib?.dispose();
    this.lib = null;
  }

  private layoutRigs(): void {
    for (let i = 0; i < this.rigs.length; i++) {
      const r = this.rigs[i];
      r.setDetailLod(0);
      r.setExpression(this.expression);
      r.root.visible = false;
    }

    if (this.viewMode === 'lineup_cast') {
      const spacing = 1.25;
      for (let i = 0; i < 4 && i < this.rigs.length; i++) {
        const r = this.rigs[i];
        r.root.visible = true;
        r.root.position.set((i - 1.5) * spacing, 0, 0);
        r.root.rotation.y = this.yawOffset;
      }
      this.studioCamera.fov = 44;
      this.studioCamera.updateProjectionMatrix();
      this.studioCamera.position.set(STAGE_POS.x, STAGE_POS.y + 1.06, STAGE_POS.z - 5.45);
      this.studioCamera.lookAt(STAGE_POS.x, STAGE_POS.y + 0.94, STAGE_POS.z);
    } else if (this.viewMode === 'lineup_generic') {
      const count = this.rigs.length - 4;
      const spacing = 1.18;
      for (let j = 0; j < count; j++) {
        const r = this.rigs[4 + j];
        r.root.visible = true;
        r.root.position.set((j - (count - 1) * 0.5) * spacing, 0, 0);
        r.root.rotation.y = this.yawOffset;
      }
      this.studioCamera.fov = 44;
      this.studioCamera.updateProjectionMatrix();
      this.studioCamera.position.set(STAGE_POS.x, STAGE_POS.y + 1.06, STAGE_POS.z - 6.75);
      this.studioCamera.lookAt(STAGE_POS.x, STAGE_POS.y + 0.94, STAGE_POS.z);
    } else if (this.viewMode === 'full_body') {
      const r = this.rigs[this.selectedIndex];
      const h = this.entries[this.selectedIndex].spec.heightScale;
      r.root.visible = true;
      r.root.position.set(0, 0, 0);
      r.root.rotation.y = this.yawOffset;
      this.studioCamera.fov = 44;
      this.studioCamera.updateProjectionMatrix();
      this.studioCamera.position.set(STAGE_POS.x, STAGE_POS.y + 1.0 * h, STAGE_POS.z - 2.94);
      this.studioCamera.lookAt(STAGE_POS.x, STAGE_POS.y + 0.91 * h, STAGE_POS.z);
    } else {
      const r = this.rigs[this.selectedIndex];
      const h = this.entries[this.selectedIndex].spec.heightScale;
      r.root.visible = true;
      r.root.position.set(0, 0, 0);
      r.root.rotation.y = this.yawOffset;
      this.studioCamera.fov = 38;
      this.studioCamera.updateProjectionMatrix();
      this.studioCamera.position.set(STAGE_POS.x, STAGE_POS.y + 1.645 * h, STAGE_POS.z - 1.05);
      this.studioCamera.lookAt(STAGE_POS.x, STAGE_POS.y + 1.62 * h, STAGE_POS.z);
    }
  }

  public update(dt: number): void {
    if (!this.active || !this.animEnabled) return;
    this.animTime += dt;
    const t = this.animTime;

    for (let i = 0; i < this.rigs.length; i++) {
      const r = this.rigs[i];
      if (!r.root.visible) continue;
      const spec = this.entries[i].spec;

      if (r.skeletal) {
        const clip =
          spec.specialId === 'sajjad'
            ? 'npc_sajjad_flex'
            : spec.specialId === 'amir'
              ? 'npc_amir_idle'
              : spec.specialId === 'mersad'
                ? 'npc_mersad_idle'
                : 'idle';
        r.skeletal.playLocomotion(clip, 0.2, 1.0);
        r.skeletal.updateMixer(dt);
        continue;
      }

      r.hips.position.y = 0.88 + Math.sin(t * 2.1 + i) * 0.008;
      r.leftLegPivot.rotation.set(0.03, 0, 0);
      r.rightLegPivot.rotation.set(-0.03, 0, 0);
      r.leftShinPivot.rotation.set(-0.03, 0, 0);
      r.rightShinPivot.rotation.set(-0.03, 0, 0);

      if (spec.specialId === 'sajjad') {
        // Sajjad double-bicep flex showcase: arms out, forearms curled UP beside ears!
        r.torsoPivot.rotation.set(0.05, Math.sin(t * 1.2) * 0.08, 0);
        r.headPivot.rotation.set(-0.04, Math.sin(t * 0.9) * 0.1, 0);
        r.leftArmPivot.rotation.set(0.24, 0, -1.42);
        r.rightArmPivot.rotation.set(0.24, 0, 1.42);
        r.leftForearmPivot.rotation.set(0.26, 0, -1.72);
        r.rightForearmPivot.rotation.set(0.26, 0, 1.72);
      } else if (spec.specialId === 'amir') {
        r.hips.rotation.y = -0.07;
        r.torsoPivot.rotation.set(0.02, 0.06, 0);
        r.headPivot.rotation.set(0, Math.sin(t * 0.8) * 0.08, 0);
        r.leftArmPivot.rotation.set(-0.08, 0, -0.09);
        r.leftForearmPivot.rotation.set(0.28, 0, 0);
        r.rightArmPivot.rotation.set(0.24, 0, 0.08);
        r.rightForearmPivot.rotation.set(0.86, 0, 0);
      } else if (spec.specialId === 'mersad') {
        const beat = Math.sin(t * 3.6);
        r.hips.position.y = 0.88 + Math.abs(beat) * 0.015;
        r.torsoPivot.rotation.set(-0.02, beat * 0.08, 0);
        r.headPivot.rotation.set(beat * 0.05, Math.sin(t * 1.5) * 0.16, 0);
        r.leftArmPivot.rotation.set(0.18 + beat * 0.12, 0, -0.14);
        r.rightArmPivot.rotation.set(0.2 - beat * 0.12, 0, 0.14);
        r.leftForearmPivot.rotation.set(0.58, 0, 0);
        r.rightForearmPivot.rotation.set(0.62, 0, 0);
      } else {
        r.torsoPivot.rotation.set(0.01 + Math.sin(t * 1.8) * 0.01, Math.sin(t * 0.6 + i) * 0.03, 0);
        r.headPivot.rotation.set(0, Math.sin(t * 0.7 + i) * 0.08, 0);
        r.leftArmPivot.rotation.set(-0.05, 0, -0.08);
        r.rightArmPivot.rotation.set(0.05, 0, 0.08);
        r.leftForearmPivot.rotation.set(0.22, 0, 0);
        r.rightForearmPivot.rotation.set(0.22, 0, 0);
      }
    }
  }

  private buildOverlay(): void {
    const el = document.createElement('div');
    el.id = 'character-showcase-ui';
    el.className = 'showcase-overlay';
    el.innerHTML = `
      <div class="showcase-header">
        <div>
          <div class="showcase-kicker">JELLY CITY • CHARACTER GALLERY</div>
          <h2 id="showcase-char-title" class="showcase-title">Player</h2>
          <div id="showcase-char-meta" class="showcase-meta">Details</div>
        </div>
        <button id="btn-showcase-close" class="btn-secondary showcase-close-btn" type="button">Back to Game (Esc)</button>
      </div>
      <div class="showcase-controls">
        <div class="showcase-btn-group">
          <button data-sc-action="prev" type="button">◀ Prev</button>
          <button data-sc-action="next" type="button">Next ▶</button>
        </div>
        <div class="showcase-btn-group">
          <button data-sc-view="full_body" type="button">Full Body</button>
          <button data-sc-view="face_closeup" type="button">Face Close-Up</button>
          <button data-sc-view="lineup_cast" type="button">Main Cast</button>
          <button data-sc-view="lineup_generic" type="button">District Crowd</button>
        </div>
        <div class="showcase-btn-group">
          <button data-sc-expr="neutral" type="button">Neutral</button>
          <button data-sc-expr="happy" type="button">Happy</button>
          <button data-sc-expr="angry" type="button">Angry</button>
          <button data-sc-expr="confused" type="button">Confused</button>
          <button data-sc-expr="surprised" type="button">Surprised</button>
        </div>
        <div class="showcase-btn-group">
          <button data-sc-turn="-0.45" type="button">⟲ Turn</button>
          <button data-sc-turn="0.45" type="button">Turn ⟳</button>
        </div>
      </div>
    `;
    document.getElementById('app')?.appendChild(el);
    this.overlayEl = el;
    this.titleEl = el.querySelector('#showcase-char-title');
    this.metaEl = el.querySelector('#showcase-char-meta');

    el.querySelector('#btn-showcase-close')?.addEventListener('click', () => this.close());
    el.querySelectorAll<HTMLButtonElement>('[data-sc-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = btn.dataset.scAction === 'prev' ? -1 : 1;
        this.setState({ index: this.selectedIndex + delta });
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-sc-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setState({ view: btn.dataset.scView as ShowcaseViewMode });
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-sc-expr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setState({ expression: btn.dataset.scExpr as FacialExpression });
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-sc-turn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setState({ yawOffset: this.yawOffset + Number(btn.dataset.scTurn) });
      });
    });
  }

  private syncUi(): void {
    if (!this.overlayEl || !this.titleEl || !this.metaEl) return;
    if (this.viewMode === 'lineup_cast') {
      this.titleEl.textContent = 'Main Cast Lineup (Player, Amir, Mersad, Sajjad)';
      this.metaEl.textContent = `Expression: ${this.expression.toUpperCase()} • Distinct Silhouettes & Stylized Builds`;
    } else if (this.viewMode === 'lineup_generic') {
      this.titleEl.textContent = 'District NPC Diversity Lineup (6 Archetypes)';
      this.metaEl.textContent = `Downtown • Industrial • Nightlife • Park • Commercial • Suburbs`;
    } else {
      const e = this.entries[this.selectedIndex];
      this.titleEl.textContent = `${e.label} (${this.selectedIndex + 1}/${this.entries.length})`;
      this.metaEl.textContent = `${e.subtitle} • Expression: ${this.expression.toUpperCase()}`;
    }

    this.overlayEl.querySelectorAll<HTMLButtonElement>('[data-sc-view]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.scView === this.viewMode);
    });
    this.overlayEl.querySelectorAll<HTMLButtonElement>('[data-sc-expr]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.scExpr === this.expression);
    });
  }
}
