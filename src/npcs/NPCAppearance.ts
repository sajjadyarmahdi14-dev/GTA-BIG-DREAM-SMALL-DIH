import * as THREE from 'three';
import { batchOpaquePivotToVertexColors } from '../world/GeometryBatcher.ts';
import type { NPCAppearanceConfig } from './NPCTypes.ts';

export interface BuiltNPCMesh {
  root: THREE.Group;
  hips: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftShinPivot: THREE.Group;
  rightShinPivot: THREE.Group;
  cigaretteSmokeTip?: THREE.Mesh;
  dispose: () => void;
}

function createPatternedShirtTexture(kind: 'graphic' | 'party' | 'police', baseHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const color = new THREE.Color(baseHex);
  ctx.fillStyle = `#${color.getHexString()}`;
  ctx.fillRect(0, 0, 128, 128);

  if (kind === 'graphic') {
    // Vintage 2006 streetwear graphic tee emblem
    ctx.fillStyle = '#e8dfd1';
    ctx.fillRect(26, 26, 76, 48);
    ctx.fillStyle = '#b83c2a';
    ctx.fillRect(34, 34, 60, 14);
    ctx.fillStyle = '#1d2026';
    ctx.fillRect(34, 54, 60, 12);
  } else if (kind === 'party') {
    // Chaotic flashy nightlife floral/geometric print
    const swatches = ['#ff2eb8', '#00f0ff', '#ffe600', '#ff6a00', '#8d2eff'];
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = swatches[i % swatches.length];
      const x = (i * 37) % 116;
      const y = (i * 53) % 116;
      ctx.beginPath();
      ctx.arc(x + 6, y + 6, 5 + (i % 5), 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Police uniform shirt pockets & gold badge
    ctx.fillStyle = '#182436';
    ctx.fillRect(16, 42, 34, 28);
    ctx.fillRect(78, 42, 34, 28);
    ctx.fillStyle = '#f2c144';
    ctx.beginPath();
    ctx.arc(32, 30, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class NPCAppearanceBuilder {
  private sharedMaterials: THREE.Material[] = [];
  private sharedGeometries: THREE.BufferGeometry[] = [];
  private boxCache = new Map<string, THREE.BoxGeometry>();
  private colorMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private patternTextures: THREE.CanvasTexture[] = [];
  private vertexBodyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.08,
  });

  constructor() {
    this.sharedMaterials.push(this.vertexBodyMat);
  }

  private boxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
    let g = this.boxCache.get(key);
    if (!g) {
      g = this.geo(new THREE.BoxGeometry(w, h, d));
      this.boxCache.set(key, g);
    }
    return g;
  }

  private getColorMat(color: number, roughness = 0.78, metalness = 0.05): THREE.MeshStandardMaterial {
    const key = `${color}_${roughness}_${metalness}`;
    let m = this.colorMaterials.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      this.colorMaterials.set(key, m);
      this.sharedMaterials.push(m);
    }
    return m;
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeometries.push(g);
    return g;
  }

  public build(cfg: NPCAppearanceConfig): BuiltNPCMesh {
    const root = new THREE.Group();
    const localDisposables: Array<{ dispose: () => void }> = [];

    const skinMat = this.getColorMat(cfg.skinColor, 0.72);
    const hairMat = this.getColorMat(cfg.hairColor, 0.9);
    const pantsMat = this.getColorMat(cfg.pantsColor, 0.85);
    const shoeMat = this.getColorMat(cfg.shoeColor, 0.7);
    const soleMat = this.getColorMat(0x181a1f, 0.9);

    let shirtMat: THREE.MeshStandardMaterial;
    if (cfg.patternedShirt) {
      const tex = createPatternedShirtTexture(cfg.patternedShirt, cfg.shirtColor);
      this.patternTextures.push(tex);
      shirtMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 });
      localDisposables.push(shirtMat);
    } else {
      shirtMat = this.getColorMat(cfg.shirtColor, 0.82);
    }

    const jacketMat = cfg.jacketColor !== undefined ? this.getColorMat(cfg.jacketColor, 0.8) : null;

    const b = cfg.bulkScale;
    const sh = cfg.shoulderScale;

    const hips = new THREE.Group();
    hips.position.set(0, 0.88, 0);
    root.add(hips);

    const pelvis = new THREE.Mesh(
      this.boxGeo(0.38 * b, 0.16, 0.24 * b),
      pantsMat,
    );
    pelvis.position.set(0, 0.02, 0);
    hips.add(pelvis);

    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.08, 0);
    hips.add(torsoPivot);

    // Muscular sculpted torso for shirtless Sajjad or fitted shirt for others
    const torsoMat = cfg.shirtless ? skinMat : shirtMat;
    const torsoW = 0.38 * sh;
    const torsoD = 0.23 * b;
    const torso = new THREE.Mesh(
      this.boxGeo(torsoW, 0.48, torsoD),
      torsoMat,
    );
    torso.position.set(0, 0.25, 0);
    torso.castShadow = true;
    torsoPivot.add(torso);

    if (cfg.shirtless) {
      // Sculpted pectoral blocks + ab definition for Sajjad
      const pecMat = this.getColorMat(cfg.skinColor, 0.68);
      for (const side of [-1, 1]) {
        const pec = new THREE.Mesh(
          this.boxGeo(0.18 * sh, 0.16, 0.07),
          pecMat,
        );
        pec.position.set(side * 0.1 * sh, 0.35, -torsoD / 2 - 0.015);
        torsoPivot.add(pec);
      }
      // Gym belt / shorts waistband accent
      const belt = new THREE.Mesh(
        this.boxGeo(torsoW * 0.92, 0.06, torsoD + 0.02),
        this.getColorMat(0xe5b135, 0.55),
      );
      belt.position.set(0, 0.02, 0);
      torsoPivot.add(belt);
    }

    if (jacketMat && !cfg.shirtless) {
      // Open jacket side panels + back (2006 streetwear / chaotic nightlife open shirt)
      const back = new THREE.Mesh(
        this.boxGeo(torsoW + 0.06, 0.49, 0.14),
        jacketMat,
      );
      back.position.set(0, 0.25, 0.07);
      torsoPivot.add(back);

      for (const side of [-1, 1]) {
        const lapel = new THREE.Mesh(
          this.boxGeo(0.13 * sh, 0.49, 0.15),
          jacketMat,
        );
        lapel.position.set(side * (torsoW * 0.36), 0.25, -0.055);
        torsoPivot.add(lapel);
      }
    }

    if (cfg.hasChain) {
      const chainMat = this.getColorMat(
        cfg.specialId === 'mersad' ? 0xf7c948 : 0xd9dee6,
        0.25,
        0.85,
      );
      const chain = new THREE.Mesh(
        this.geo(new THREE.BoxGeometry(0.16, 0.04, 0.03)),
        chainMat,
      );
      chain.position.set(0, 0.43, -torsoD / 2 - 0.02);
      torsoPivot.add(chain);
    }

    // Neck & Head
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.5, 0);
    torsoPivot.add(headPivot);

    const neck = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(0.068 * b, 0.08 * b, 0.1, 8)),
      skinMat,
    );
    neck.position.set(0, 0.04, 0);
    headPivot.add(neck);

    const head = new THREE.Mesh(
      this.geo(new THREE.BoxGeometry(0.24, 0.26, 0.25)),
      skinMat,
    );
    head.position.set(0, 0.19, 0);
    head.castShadow = true;
    headPivot.add(head);

    if (cfg.role === 'police') {
      // Police peaked cap
      const capMat = this.getColorMat(0x162236, 0.75);
      const cap = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.26, 0.09, 0.27)), capMat);
      cap.position.set(0, 0.32, 0);
      headPivot.add(cap);
      const visor = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.24, 0.03, 0.11)), this.getColorMat(0x111317, 0.4));
      visor.position.set(0, 0.29, -0.15);
      headPivot.add(visor);
      const badge = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.06, 0.05, 0.02)), this.getColorMat(0xf5c842, 0.3, 0.8));
      badge.position.set(0, 0.33, -0.14);
      headPivot.add(badge);
    } else if (cfg.specialId === 'mersad') {
      // Spiky messy nightlife hair
      const baseHair = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.26, 0.11, 0.26)), hairMat);
      baseHair.position.set(0, 0.3, 0.01);
      headPivot.add(baseHair);
      for (const sx of [-0.07, 0, 0.07]) {
        const spike = new THREE.Mesh(this.geo(new THREE.ConeGeometry(0.05, 0.12, 5)), hairMat);
        spike.position.set(sx, 0.39, -0.02);
        headPivot.add(spike);
      }
    } else {
      const hair = new THREE.Mesh(
        this.geo(new THREE.BoxGeometry(0.255, 0.1, 0.265)),
        hairMat,
      );
      hair.position.set(0, 0.3, 0.01);
      hair.castShadow = true;
      headPivot.add(hair);
    }

    if (cfg.hasShades) {
      const shadesMat = this.getColorMat(cfg.shadesColor ?? 0x121418, 0.22, 0.5);
      const shades = new THREE.Mesh(
        this.geo(new THREE.BoxGeometry(cfg.specialId === 'mersad' ? 0.23 : 0.21, 0.065, 0.04)),
        shadesMat,
      );
      shades.position.set(0, 0.21, -0.125);
      headPivot.add(shades);
    } else {
      // Subtle expressive eyes
      const eyeMat = this.getColorMat(0x1a1a1f, 0.5);
      for (const ex of [-0.055, 0.055]) {
        const eye = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.036, 0.028, 0.02)), eyeMat);
        eye.position.set(ex, 0.21, -0.125);
        headPivot.add(eye);
      }
    }

    // Arms
    const armThick = cfg.shirtless ? 0.155 : 0.115 * b;
    const sleeveMat = cfg.shirtless ? skinMat : (jacketMat ?? shirtMat);
    const leftArmPivot = new THREE.Group();
    const leftForearmPivot = new THREE.Group();
    const rightArmPivot = new THREE.Group();
    const rightForearmPivot = new THREE.Group();

    const armOffset = torsoW * 0.5 + armThick * 0.52;
    this.buildArm(leftArmPivot, leftForearmPivot, -armOffset, armThick, sleeveMat, skinMat, torsoPivot);
    this.buildArm(rightArmPivot, rightForearmPivot, armOffset, armThick, sleeveMat, skinMat, torsoPivot);

    // Optional wrist gym wraps for Sajjad
    if (cfg.specialId === 'sajjad') {
      const wrapMat = this.getColorMat(0xd93829, 0.8);
      for (const f of [leftForearmPivot, rightForearmPivot]) {
        const wrap = new THREE.Mesh(this.geo(new THREE.BoxGeometry(armThick * 0.92, 0.06, armThick * 0.92)), wrapMat);
        wrap.position.set(0, -0.22, 0);
        f.add(wrap);
      }
    }

    // Cigarette prop in Amir's right hand
    let cigaretteSmokeTip: THREE.Mesh | undefined;
    if (cfg.hasCigarette) {
      const cig = new THREE.Mesh(
        this.geo(new THREE.CylinderGeometry(0.011, 0.011, 0.11, 6)),
        this.getColorMat(0xf4f2eb, 0.85),
      );
      cig.rotation.x = Math.PI / 2;
      cig.position.set(0, -0.28, -0.07);
      rightForearmPivot.add(cig);

      const emberMat = this.getColorMat(0xff5a1f, 0.4);
      const ember = new THREE.Mesh(
        this.geo(new THREE.SphereGeometry(0.014, 6, 6)),
        emberMat,
      );
      ember.position.set(0, -0.28, -0.125);
      rightForearmPivot.add(ember);

      const smokeMat = new THREE.MeshStandardMaterial({
        color: 0xdcdcdc,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      localDisposables.push(smokeMat);
      cigaretteSmokeTip = new THREE.Mesh(
        this.geo(new THREE.SphereGeometry(0.032, 6, 6)),
        smokeMat,
      );
      cigaretteSmokeTip.position.set(0, -0.23, -0.125);
      cigaretteSmokeTip.visible = false;
      rightForearmPivot.add(cigaretteSmokeTip);
    }

    // Legs
    const leftLegPivot = new THREE.Group();
    const leftShinPivot = new THREE.Group();
    const rightLegPivot = new THREE.Group();
    const rightShinPivot = new THREE.Group();

    const legOffset = 0.105 * b;
    this.buildLeg(leftLegPivot, leftShinPivot, -legOffset, b, pantsMat, shoeMat, soleMat, hips);
    this.buildLeg(rightLegPivot, rightShinPivot, legOffset, b, pantsMat, shoeMat, soleMat, hips);

    root.scale.setScalar(cfg.heightScale);

    // Collapse static opaque parts inside each articulated pivot into single vertex-colored draw calls
    const mergedPivots: THREE.BufferGeometry[] = [];
    batchOpaquePivotToVertexColors(torsoPivot, this.vertexBodyMat, { castShadow: true, outMergedGeometries: mergedPivots });
    batchOpaquePivotToVertexColors(headPivot, this.vertexBodyMat, { castShadow: true, outMergedGeometries: mergedPivots });
    batchOpaquePivotToVertexColors(leftForearmPivot, this.vertexBodyMat, { castShadow: false, outMergedGeometries: mergedPivots });
    batchOpaquePivotToVertexColors(rightForearmPivot, this.vertexBodyMat, { castShadow: false, outMergedGeometries: mergedPivots });
    batchOpaquePivotToVertexColors(leftShinPivot, this.vertexBodyMat, { castShadow: false, outMergedGeometries: mergedPivots });
    batchOpaquePivotToVertexColors(rightShinPivot, this.vertexBodyMat, { castShadow: false, outMergedGeometries: mergedPivots });

    return {
      root,
      hips,
      torsoPivot,
      headPivot,
      leftArmPivot,
      rightArmPivot,
      leftForearmPivot,
      rightForearmPivot,
      leftLegPivot,
      rightLegPivot,
      leftShinPivot,
      rightShinPivot,
      cigaretteSmokeTip,
      dispose: () => {
        for (const g of mergedPivots) g.dispose();
        for (const d of localDisposables) d.dispose();
      },
    };
  }

  private buildArm(
    shoulderPivot: THREE.Group,
    forearmPivot: THREE.Group,
    offsetX: number,
    thickness: number,
    sleeveMat: THREE.Material,
    skinMat: THREE.Material,
    torsoPivot: THREE.Group,
  ): void {
    shoulderPivot.position.set(offsetX, 0.44, 0);
    torsoPivot.add(shoulderPivot);

    const upperArm = new THREE.Mesh(
      this.boxGeo(thickness, 0.28, thickness),
      sleeveMat,
    );
    upperArm.position.set(0, -0.12, 0);
    shoulderPivot.add(upperArm);

    forearmPivot.position.set(0, -0.25, 0);
    shoulderPivot.add(forearmPivot);

    const forearm = new THREE.Mesh(
      this.boxGeo(thickness * 0.85, 0.25, thickness * 0.85),
      sleeveMat,
    );
    forearm.position.set(0, -0.12, 0);
    forearmPivot.add(forearm);

    const hand = new THREE.Mesh(
      this.boxGeo(thickness * 0.78, 0.1, thickness * 0.78),
      skinMat,
    );
    hand.position.set(0, -0.27, 0);
    forearmPivot.add(hand);
  }

  private buildLeg(
    hipPivot: THREE.Group,
    shinPivot: THREE.Group,
    offsetX: number,
    bulk: number,
    pantsMat: THREE.Material,
    shoeMat: THREE.Material,
    soleMat: THREE.Material,
    hips: THREE.Group,
  ): void {
    hipPivot.position.set(offsetX, -0.02, 0);
    hips.add(hipPivot);

    const thigh = new THREE.Mesh(
      this.boxGeo(0.15 * bulk, 0.42, 0.16 * bulk),
      pantsMat,
    );
    thigh.position.set(0, -0.2, 0);
    hipPivot.add(thigh);

    shinPivot.position.set(0, -0.4, 0);
    hipPivot.add(shinPivot);

    const shin = new THREE.Mesh(
      this.boxGeo(0.135 * bulk, 0.37, 0.145 * bulk),
      pantsMat,
    );
    shin.position.set(0, -0.18, 0);
    shinPivot.add(shin);

    const shoe = new THREE.Mesh(
      this.boxGeo(0.14, 0.08, 0.24),
      shoeMat,
    );
    shoe.position.set(0, -0.4, -0.04);
    shinPivot.add(shoe);

    const sole = new THREE.Mesh(
      this.boxGeo(0.145, 0.03, 0.25),
      soleMat,
    );
    sole.position.set(0, -0.445, -0.04);
    shinPivot.add(sole);
  }

  public dispose(): void {
    for (const t of this.patternTextures) t.dispose();
    for (const m of this.sharedMaterials) m.dispose();
    for (const g of this.sharedGeometries) g.dispose();
  }
}
