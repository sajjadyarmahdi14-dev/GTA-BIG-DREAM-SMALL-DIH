import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { batchOpaquePivotToVertexColors } from '../world/GeometryBatcher.ts';
import type {
  AgeAppearance,
  BodyBuild,
  BottomStyle,
  FaceShape,
  FacialExpression,
  FacialHairStyle,
  GlassesStyle,
  HairStyle,
  HatStyle,
  IrisTone,
  NPCAppearanceConfig,
  NoseShape,
  ShoeStyle,
  TopStyle,
} from '../npcs/NPCTypes.ts';

export interface RigBuildResult {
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
  setExpression: (expr: FacialExpression) => void;
  setDetailLod: (distToCameraOrPlayer: number) => void;
  dispose: () => void;
}

export interface BuildProfile {
  shoulderW: number;
  chestW: number;
  chestD: number;
  waistW: number;
  waistD: number;
  bellyBiasZ: number;
  hipW: number;
  hipD: number;
  neckR: number;
  deltoidR: number;
  upperArmR: number;
  forearmR: number;
  thighR: number;
  calfR: number;
  shoulderSlouchY: number;
}

const BUILD_PRESETS: Record<BodyBuild, BuildProfile> = {
  slim: {
    shoulderW: 0.36,
    chestW: 0.33,
    chestD: 0.2,
    waistW: 0.27,
    waistD: 0.175,
    bellyBiasZ: 0,
    hipW: 0.31,
    hipD: 0.2,
    neckR: 0.058,
    deltoidR: 0.068,
    upperArmR: 0.052,
    forearmR: 0.044,
    thighR: 0.078,
    calfR: 0.058,
    shoulderSlouchY: 0,
  },
  average: {
    shoulderW: 0.41,
    chestW: 0.375,
    chestD: 0.225,
    waistW: 0.31,
    waistD: 0.2,
    bellyBiasZ: -0.004,
    hipW: 0.345,
    hipD: 0.22,
    neckR: 0.064,
    deltoidR: 0.076,
    upperArmR: 0.059,
    forearmR: 0.05,
    thighR: 0.088,
    calfR: 0.064,
    shoulderSlouchY: 0,
  },
  athletic: {
    shoulderW: 0.46,
    chestW: 0.415,
    chestD: 0.245,
    waistW: 0.315,
    waistD: 0.195,
    bellyBiasZ: -0.004,
    hipW: 0.35,
    hipD: 0.22,
    neckR: 0.07,
    deltoidR: 0.088,
    upperArmR: 0.068,
    forearmR: 0.056,
    thighR: 0.095,
    calfR: 0.069,
    shoulderSlouchY: 0.005,
  },
  muscular: {
    shoulderW: 0.54,
    chestW: 0.485,
    chestD: 0.285,
    waistW: 0.33,
    waistD: 0.215,
    bellyBiasZ: -0.006,
    hipW: 0.375,
    hipD: 0.24,
    neckR: 0.082,
    deltoidR: 0.108,
    upperArmR: 0.086,
    forearmR: 0.068,
    thighR: 0.112,
    calfR: 0.078,
    shoulderSlouchY: 0.014,
  },
  heavyset: {
    shoulderW: 0.45,
    chestW: 0.43,
    chestD: 0.275,
    waistW: 0.43,
    waistD: 0.295,
    bellyBiasZ: -0.036,
    hipW: 0.425,
    hipD: 0.275,
    neckR: 0.078,
    deltoidR: 0.086,
    upperArmR: 0.074,
    forearmR: 0.062,
    thighR: 0.108,
    calfR: 0.075,
    shoulderSlouchY: -0.008,
  },
};

interface HeadProfile {
  jawRx: number;
  jawRz: number;
  cheekRx: number;
  cheekRz: number;
  browRx: number;
  browRz: number;
  crownH: number;
  chinForward: number;
  squareness: number;
}

const HEAD_PROFILES: Record<FaceShape, HeadProfile> = {
  oval: { jawRx: 0.082, jawRz: 0.095, cheekRx: 0.106, cheekRz: 0.118, browRx: 0.11, browRz: 0.122, crownH: 0.325, chinForward: -0.015, squareness: 0.22 },
  square: { jawRx: 0.098, jawRz: 0.104, cheekRx: 0.112, cheekRz: 0.122, browRx: 0.114, browRz: 0.124, crownH: 0.322, chinForward: -0.018, squareness: 0.52 },
  round: { jawRx: 0.096, jawRz: 0.106, cheekRx: 0.118, cheekRz: 0.126, browRx: 0.115, browRz: 0.124, crownH: 0.318, chinForward: -0.012, squareness: 0.14 },
  angular: { jawRx: 0.078, jawRz: 0.094, cheekRx: 0.112, cheekRz: 0.122, browRx: 0.113, browRz: 0.124, crownH: 0.328, chinForward: -0.022, squareness: 0.42 },
  heavy: { jawRx: 0.108, jawRz: 0.114, cheekRx: 0.122, cheekRz: 0.13, browRx: 0.118, browRz: 0.126, crownH: 0.32, chinForward: -0.014, squareness: 0.36 },
};

const EXPRESSION_INDEX: Record<FacialExpression, number> = {
  neutral: 0,
  happy: 1,
  angry: 2,
  confused: 3,
  surprised: 4,
};

const IRIS_HEX: Record<IrisTone, string> = {
  dark_brown: '#2a1b12',
  hazel: '#69522d',
  amber: '#8c5d20',
  slate_blue: '#395a7a',
  emerald: '#2d664f',
};

interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  offsetX?: number;
  offsetZ?: number;
  squareness?: number;
}

/**
 * Generates an indexed stylized lofted geometry from cross-sectional superellipse rings.
 */
function createLoftedGeometry(rings: LoftRing[], radialSegs = 10, capBottom = true, capTop = true): THREE.BufferGeometry {
  const cols = radialSegs;
  const ringCount = rings.length;
  const vertsPerRing = cols + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const sq = ring.squareness ?? 0.28;
    const ox = ring.offsetX ?? 0;
    const oz = ring.offsetZ ?? 0;
    const v = r / Math.max(1, ringCount - 1);

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      // Start at -Z side or full loop around Y axis cleanly
      const theta = u * Math.PI * 2;
      const cs = Math.cos(theta);
      const sn = Math.sin(theta);
      const sx = Math.sign(sn) * Math.pow(Math.abs(sn), 1 - sq * 0.48);
      const sz = Math.sign(cs) * Math.pow(Math.abs(cs), 1 - sq * 0.48);
      positions.push(ox + sx * ring.rx, ring.y, oz - sz * ring.rz);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * vertsPerRing + c;
      const b = a + vertsPerRing;
      const d = a + 1;
      const e = b + 1;
      indices.push(a, b, d);
      indices.push(d, b, e);
    }
  }

  if (capBottom && ringCount > 0) {
    const first = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(first.offsetX ?? 0, first.y, first.offsetZ ?? 0);
    uvs.push(0.5, 0);
    for (let c = 0; c < cols; c++) {
      indices.push(centerIdx, c, c + 1);
    }
  }

  if (capTop && ringCount > 0) {
    const last = rings[ringCount - 1];
    const baseOffset = (ringCount - 1) * vertsPerRing;
    const centerIdx = positions.length / 3;
    positions.push(last.offsetX ?? 0, last.y, last.offsetZ ?? 0);
    uvs.push(0.5, 1);
    for (let c = 0; c < cols; c++) {
      indices.push(centerIdx, baseOffset + c + 1, baseOffset + c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved contoured facial overlay mesh hugging the -Z face surface of the sculpted head.
 */
function createFaceOverlayPatchGeometry(shape: FaceShape, expr: FacialExpression): THREE.BufferGeometry {
  const hp = HEAD_PROFILES[shape];
  const cols = 8;
  const rows = 5;
  const exprIdx = EXPRESSION_INDEX[expr];
  const uStart = exprIdx * 0.125;
  const uSpan = 0.125;

  const rowRings: Array<{ y: number; rx: number; rz: number; oz: number; sq: number; v: number }> = [
    { y: 0.088, rx: hp.jawRx * 0.88, rz: hp.jawRz * 0.96, oz: hp.chinForward * 0.9, sq: hp.squareness, v: 0.04 },
    { y: 0.128, rx: hp.jawRx * 0.98, rz: hp.jawRz * 1.03, oz: hp.chinForward * 0.8, sq: hp.squareness, v: 0.25 },
    { y: 0.175, rx: hp.cheekRx * 1.0, rz: hp.cheekRz * 1.0, oz: -0.008, sq: hp.squareness * 0.85, v: 0.5 },
    { y: 0.222, rx: hp.browRx * 1.0, rz: hp.browRz * 1.01, oz: -0.012, sq: hp.squareness * 0.75, v: 0.76 },
    { y: 0.268, rx: hp.browRx * 0.94, rz: hp.browRz * 0.96, oz: -0.006, sq: hp.squareness * 0.55, v: 0.96 },
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const ring = rowRings[r];
    for (let c = 0; c <= cols; c++) {
      const t = c / cols;
      // Cover -64deg .. +64deg around front -Z
      const theta = (t - 0.5) * Math.PI * 0.72;
      const cs = Math.cos(theta);
      const sn = Math.sin(theta);
      const sx = Math.sign(sn) * Math.pow(Math.abs(sn), 1 - ring.sq * 0.48);
      const sz = Math.sign(cs) * Math.pow(Math.abs(cs), 1 - ring.sq * 0.48);
      const px = sx * (ring.rx + 0.0026);
      const pz = ring.oz - sz * (ring.rz + 0.0028);
      positions.push(px, ring.y, pz);
      uvs.push(uStart + t * uSpan, ring.v);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + (cols + 1);
      const d = a + 1;
      const e = b + 1;
      indices.push(a, b, d);
      indices.push(d, b, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function mixHex(c1: number, c2: number, alpha: number): string {
  const a = new THREE.Color(c1);
  const b = new THREE.Color(c2);
  a.lerp(b, alpha);
  return `#${a.getHexString()}`;
}

export function darkenHex(hex: number, factor: number): number {
  const c = new THREE.Color(hex);
  c.multiplyScalar(Math.max(0, 1 - factor));
  return c.getHex();
}

export function lightenHex(hex: number, factor: number): number {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(0xffffff), Math.min(1, factor));
  return c.getHex();
}

function drawStylizedFaceTile(
  ctx: CanvasRenderingContext2D,
  tileX: number,
  expr: FacialExpression,
  opts: {
    skinColor: number;
    hairColor: number;
    facialHair: FacialHairStyle;
    age: AgeAppearance;
    irisTone: IrisTone;
    eyeShapeIdx: number;
  },
): void {
  const W = 128;
  const cx = tileX + W * 0.5;
  const shadowSkin = mixHex(opts.skinColor, 0x2b140d, 0.36);
  const lipMain = mixHex(opts.skinColor, 0x72312a, 0.56);
  const lipShade = mixHex(opts.skinColor, 0x3b1815, 0.68);
  const hairHex = `#${new THREE.Color(opts.hairColor).getHexString()}`;
  const matureHairHex = opts.age === 'mature' ? mixHex(opts.hairColor, 0xa8aab2, 0.35) : hairHex;
  const stubbleMix = mixHex(opts.skinColor, opts.hairColor, 0.45);
  const irisHex = IRIS_HEX[opts.irisTone];

  if (opts.age === 'mature') {
    ctx.strokeStyle = shadowSkin;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 18, 22);
    ctx.lineTo(cx + 18, 22);
    ctx.moveTo(cx - 14, 17);
    ctx.lineTo(cx + 14, 17);
    ctx.stroke();

    // Laugh / nasolabial creases
    ctx.beginPath();
    ctx.moveTo(cx - 14, 67);
    ctx.lineTo(cx - 21, 86);
    ctx.moveTo(cx + 14, 67);
    ctx.lineTo(cx + 21, 86);
    ctx.stroke();
  }

  // Facial hair under nose/around jaw
  if (opts.facialHair === 'stubble') {
    ctx.fillStyle = stubbleMix;
    for (let sy = 84; sy <= 118; sy += 4) {
      for (let sx = -32; sx <= 30; sx += 5) {
        if (Math.abs(sx) < 12 && sy < 94) continue;
        if (sy > 106 && Math.abs(sx) > 22) continue;
        ctx.fillRect(cx + sx + ((sy >> 2) % 2) * 2, sy, 2, 2);
      }
    }
    // Upper lip light stubble
    for (let sx = -14; sx <= 14; sx += 4) {
      ctx.fillRect(cx + sx, 76, 2, 2);
      ctx.fillRect(cx + sx + 1, 79, 2, 2);
    }
  } else if (opts.facialHair === 'moustache') {
    ctx.fillStyle = matureHairHex;
    ctx.beginPath();
    ctx.moveTo(cx, 74);
    ctx.quadraticCurveTo(cx - 14, 71, cx - 22, 81);
    ctx.lineTo(cx - 16, 83);
    ctx.quadraticCurveTo(cx - 8, 78, cx, 79);
    ctx.quadraticCurveTo(cx + 8, 78, cx + 16, 83);
    ctx.lineTo(cx + 22, 81);
    ctx.quadraticCurveTo(cx + 14, 71, cx, 74);
    ctx.fill();
  } else if (opts.facialHair === 'goatee') {
    ctx.fillStyle = matureHairHex;
    // Crisp trimmed moustache connecting down around chin
    ctx.fillRect(cx - 15, 76, 30, 5);
    ctx.fillRect(cx - 17, 79, 5, 28);
    ctx.fillRect(cx + 12, 79, 5, 28);
    ctx.fillRect(cx - 14, 102, 28, 17);
  } else if (opts.facialHair === 'full_beard') {
    ctx.fillStyle = matureHairHex;
    ctx.beginPath();
    ctx.moveTo(cx - 38, 66);
    ctx.lineTo(cx - 34, 106);
    ctx.quadraticCurveTo(cx, 127, cx + 34, 106);
    ctx.lineTo(cx + 38, 66);
    ctx.lineTo(cx + 29, 68);
    ctx.lineTo(cx + 25, 86);
    ctx.quadraticCurveTo(cx, 81, cx - 25, 86);
    ctx.lineTo(cx - 29, 68);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 18, 74, 36, 7);
  }

  // Stylized Eyes (cx ± 20, py ~ 49)
  const eyeY = expr === 'surprised' ? 47 : 49;
  const eyeH = expr === 'surprised' ? 12 : expr === 'angry' ? 7 : opts.eyeShapeIdx === 1 ? 8 : 10;
  const eyeW = opts.eyeShapeIdx === 2 ? 15 : 14;

  for (const side of [-1, 1]) {
    const ex = cx + side * 20;
    // Under-eye crease
    ctx.fillStyle = shadowSkin;
    ctx.fillRect(ex - eyeW * 0.5, eyeY + eyeH * 0.5 + 1, eyeW, 2);

    // Sclera white
    ctx.fillStyle = '#f2efe9';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeW * 0.5, eyeH * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Colored Iris
    const irisR = expr === 'surprised' ? 3.8 : 4.4;
    ctx.fillStyle = irisHex;
    ctx.beginPath();
    ctx.arc(ex, eyeY, irisR, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    const pupilR = expr === 'surprised' ? 1.8 : 2.3;
    ctx.fillStyle = '#111116';
    ctx.beginPath();
    ctx.arc(ex, eyeY, pupilR, 0, Math.PI * 2);
    ctx.fill();

    // Specular eye catchlight
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ex - 1.5, eyeY - 2.2, 2, 2);

    // Crisp upper eyelid outline (PS2 / GTA San Andreas style)
    ctx.strokeStyle = '#191412';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(ex - eyeW * 0.56, eyeY + (expr === 'angry' ? 1 : 0));
    ctx.quadraticCurveTo(ex, eyeY - eyeH * 0.65, ex + eyeW * 0.56, eyeY + (expr === 'angry' ? 1 : 0));
    ctx.stroke();
  }

  // Eyebrows tailored cleanly per expression
  ctx.strokeStyle = matureHairHex;
  ctx.lineWidth = opts.eyeShapeIdx === 1 ? 4.4 : 3.6;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const bx = cx + side * 20;
    let yInner = 34;
    let yOuter = 36;
    if (expr === 'happy') {
      yInner = 31;
      yOuter = 34;
    } else if (expr === 'angry') {
      yInner = 39;
      yOuter = 31;
    } else if (expr === 'surprised') {
      yInner = 27;
      yOuter = 30;
    } else if (expr === 'confused') {
      yInner = side === -1 ? 37 : 29;
      yOuter = side === -1 ? 36 : 33;
    }
    ctx.beginPath();
    ctx.moveTo(bx - side * 9, yInner);
    ctx.quadraticCurveTo(bx, Math.min(yInner, yOuter) - 2, bx + side * 10, yOuter);
    ctx.stroke();
  }

  // Subtle nostrils right under 3D nose tip zone (y ~ 68..71)
  ctx.fillStyle = shadowSkin;
  ctx.fillRect(cx - 6, 68, 4, 3);
  ctx.fillRect(cx + 2, 68, 4, 3);

  // Expressive Mouth & Lips
  if (expr === 'happy') {
    // Open confident teeth smile
    ctx.fillStyle = '#f2efe6';
    ctx.beginPath();
    ctx.moveTo(cx - 15, 86);
    ctx.quadraticCurveTo(cx, 88, cx + 15, 86);
    ctx.quadraticCurveTo(cx, 100, cx - 15, 86);
    ctx.fill();
    ctx.strokeStyle = lipShade;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else if (expr === 'angry') {
    // Fierce clenched grimace / scowl
    ctx.fillStyle = '#ede8dc';
    ctx.fillRect(cx - 12, 87, 24, 5);
    ctx.strokeStyle = lipShade;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 14, 93);
    ctx.quadraticCurveTo(cx, 85, cx + 14, 93);
    ctx.stroke();
  } else if (expr === 'confused') {
    // Crooked skeptical line
    ctx.strokeStyle = lipShade;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 11, 91);
    ctx.quadraticCurveTo(cx, 89, cx + 12, 85);
    ctx.stroke();
  } else if (expr === 'surprised') {
    // Rounded startled mouth
    ctx.fillStyle = '#2b1315';
    ctx.beginPath();
    ctx.ellipse(cx, 91, 8, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = lipMain;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  } else {
    // Neutral stylized upper & lower lip contour
    ctx.fillStyle = lipMain;
    ctx.beginPath();
    ctx.moveTo(cx - 13, 88);
    ctx.quadraticCurveTo(cx, 85, cx + 13, 88);
    ctx.quadraticCurveTo(cx, 94, cx - 13, 88);
    ctx.fill();
    ctx.strokeStyle = lipShade;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 13, 88);
    ctx.lineTo(cx + 13, 88);
    ctx.stroke();
  }
}

export class CharacterLibrary {
  private geos = new Map<string, THREE.BufferGeometry>();
  private mats = new Map<string, THREE.Material>();
  private faceAtlases = new Map<string, { tex: THREE.CanvasTexture; mat: THREE.MeshStandardMaterial }>();
  private patternTextures: THREE.CanvasTexture[] = [];
  private trackedDisposables: Array<{ dispose: () => void }> = [];

  public readonly vertexBodyMat: THREE.MeshStandardMaterial;

  constructor() {
    this.vertexBodyMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.06,
    });
    this.trackedDisposables.push(this.vertexBodyMat);
  }

  public getCachedGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let g = this.geos.get(key);
    if (!g) {
      g = factory();
      this.geos.set(key, g);
      this.trackedDisposables.push(g);
    }
    return g;
  }

  public box(w: number, h: number, d: number): THREE.BufferGeometry {
    return this.getCachedGeo(`box:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}`, () =>
      new THREE.BoxGeometry(w, h, d),
    );
  }

  public colorMat(color: number, roughness = 0.78, metalness = 0.05): THREE.MeshStandardMaterial {
    const key = `col:${color}:${roughness.toFixed(2)}:${metalness.toFixed(2)}`;
    let m = this.mats.get(key) as THREE.MeshStandardMaterial | undefined;
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      this.mats.set(key, m);
      this.trackedDisposables.push(m);
    }
    return m;
  }

  public glassMat(color: number, opacity = 0.45): THREE.MeshStandardMaterial {
    const key = `glass:${color}:${opacity.toFixed(2)}`;
    let m = this.mats.get(key) as THREE.MeshStandardMaterial | undefined;
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.14,
        metalness: 0.6,
        transparent: true,
        opacity,
      });
      this.mats.set(key, m);
      this.trackedDisposables.push(m);
    }
    return m;
  }

  public patternMat(kind: 'graphic' | 'party' | 'police', baseHex: number): THREE.MeshStandardMaterial {
    const key = `pat:${kind}:${baseHex}`;
    let m = this.mats.get(key) as THREE.MeshStandardMaterial | undefined;
    if (m) return m;

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const color = new THREE.Color(baseHex);
    ctx.fillStyle = `#${color.getHexString()}`;
    ctx.fillRect(0, 0, 128, 128);

    if (kind === 'graphic') {
      ctx.fillStyle = '#e8dfd1';
      ctx.fillRect(24, 24, 80, 52);
      ctx.fillStyle = '#bf3b29';
      ctx.fillRect(32, 32, 64, 14);
      ctx.fillStyle = '#1c1f26';
      ctx.fillRect(32, 52, 64, 14);
      ctx.fillStyle = '#e0a938';
      ctx.fillRect(46, 70, 36, 4);
    } else if (kind === 'party') {
      const swatches = ['#ff2eb8', '#00f0ff', '#ffe600', '#ff6a00', '#9230ff'];
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = swatches[i % swatches.length];
        const x = (i * 37) % 116;
        const y = (i * 53) % 116;
        ctx.beginPath();
        ctx.arc(x + 6, y + 6, 4 + (i % 5), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Crisply pocketed police duty shirt & shield
      ctx.fillStyle = '#152236';
      ctx.fillRect(14, 42, 36, 30);
      ctx.fillRect(78, 42, 36, 30);
      ctx.fillStyle = '#0e1726';
      ctx.fillRect(14, 42, 36, 7);
      ctx.fillRect(78, 42, 36, 7);
      ctx.fillStyle = '#f2c144';
      ctx.beginPath();
      ctx.arc(32, 27, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff5cf';
      ctx.fillRect(28, 25, 8, 4);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.patternTextures.push(tex);
    m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.04 });
    this.mats.set(key, m);
    this.trackedDisposables.push(m);
    this.trackedDisposables.push(tex);
    return m;
  }

  public getFaceAtlasMat(opts: {
    skinColor: number;
    hairColor: number;
    facialHair: FacialHairStyle;
    age: AgeAppearance;
    irisTone: IrisTone;
    eyeShapeIdx: number;
  }): THREE.MeshStandardMaterial {
    const key = `face:${opts.skinColor}:${opts.hairColor}:${opts.facialHair}:${opts.age}:${opts.irisTone}:${opts.eyeShapeIdx}`;
    const existing = this.faceAtlases.get(key);
    if (existing) return existing.mat;

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 1024, 128);

    const exprs: FacialExpression[] = ['neutral', 'happy', 'angry', 'confused', 'surprised'];
    for (let i = 0; i < exprs.length; i++) {
      drawStylizedFaceTile(ctx, i * 128, exprs[i], opts);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.42,
      transparent: false,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.FrontSide,
    });

    this.faceAtlases.set(key, { tex, mat });
    this.trackedDisposables.push(tex, mat);
    return mat;
  }

  public getHeadGeo(shape: FaceShape): THREE.BufferGeometry {
    return this.getCachedGeo(`head:${shape}`, () => {
      const hp = HEAD_PROFILES[shape];
      return createLoftedGeometry(
        [
          { y: 0.056, rx: hp.jawRx * 0.78, rz: hp.jawRz * 0.8, offsetZ: hp.chinForward, squareness: hp.squareness },
          { y: 0.095, rx: hp.jawRx, rz: hp.jawRz, offsetZ: hp.chinForward * 0.85, squareness: hp.squareness },
          { y: 0.162, rx: hp.cheekRx, rz: hp.cheekRz, offsetZ: -0.008, squareness: hp.squareness * 0.82 },
          { y: 0.222, rx: hp.browRx, rz: hp.browRz, offsetZ: -0.012, squareness: hp.squareness * 0.72 },
          { y: 0.285, rx: hp.browRx * 0.94, rz: hp.browRz * 0.96, offsetZ: 0.0, squareness: 0.24 },
          { y: hp.crownH, rx: hp.browRx * 0.62, rz: hp.browRz * 0.65, offsetZ: 0.008, squareness: 0.15 },
        ],
        10,
      );
    });
  }

  public getFaceOverlayGeo(shape: FaceShape, expr: FacialExpression): THREE.BufferGeometry {
    return this.getCachedGeo(`facegeo:${shape}:${expr}`, () =>
      createFaceOverlayPatchGeometry(shape, expr),
    );
  }

  public getTorsoGeo(build: BodyBuild, looseFactor = 1.0): THREE.BufferGeometry {
    return this.getCachedGeo(`torso:${build}:${looseFactor.toFixed(2)}`, () => {
      const p = BUILD_PRESETS[build];
      const f = looseFactor;
      return createLoftedGeometry(
        [
          { y: 0.01, rx: (p.waistW * 0.52) * f, rz: (p.waistD * 0.52) * f, offsetZ: p.bellyBiasZ * 0.7, squareness: 0.42 },
          { y: 0.13, rx: (p.waistW * 0.5) * f, rz: (p.waistD * 0.54) * f, offsetZ: p.bellyBiasZ, squareness: 0.42 },
          { y: 0.28, rx: (p.chestW * 0.52) * f, rz: (p.chestD * 0.54) * f, offsetZ: p.bellyBiasZ * 0.4, squareness: 0.46 },
          { y: 0.41, rx: (p.shoulderW * 0.51) * f, rz: (p.chestD * 0.53) * f, offsetZ: 0, squareness: 0.48 },
          { y: 0.485, rx: (p.shoulderW * 0.44) * f, rz: (p.chestD * 0.42) * f, offsetZ: 0.005, squareness: 0.4 },
        ],
        10,
      );
    });
  }

  public getPelvisGeo(build: BodyBuild, scaleW = 1.0): THREE.BufferGeometry {
    return this.getCachedGeo(`pelvis:${build}:${scaleW.toFixed(2)}`, () => {
      const p = BUILD_PRESETS[build];
      return createLoftedGeometry(
        [
          { y: -0.06, rx: p.hipW * 0.48 * scaleW, rz: p.hipD * 0.48, squareness: 0.38 },
          { y: 0.02, rx: p.hipW * 0.53 * scaleW, rz: p.hipD * 0.54, squareness: 0.44 },
          { y: 0.095, rx: p.waistW * 0.53 * scaleW, rz: p.waistD * 0.53, offsetZ: p.bellyBiasZ * 0.65, squareness: 0.44 },
        ],
        10,
      );
    });
  }

  public getLimbGeo(key: string, rTop: number, rMid: number, rBot: number, len: number, yTop: number, sq = 0.22): THREE.BufferGeometry {
    return this.getCachedGeo(
      `limb:${key}:${rTop.toFixed(3)}:${rMid.toFixed(3)}:${rBot.toFixed(3)}:${len.toFixed(3)}:${yTop.toFixed(3)}:${sq.toFixed(2)}`,
      () =>
        createLoftedGeometry(
          [
            { y: yTop - len, rx: rBot, rz: rBot * 0.98, squareness: sq },
            { y: yTop - len * 0.48, rx: rMid, rz: rMid * 0.98, squareness: sq },
            { y: yTop, rx: rTop, rz: rTop * 0.98, squareness: sq },
          ],
          8,
        ),
    );
  }

  public getShoeGeo(style: ShoeStyle): THREE.BufferGeometry {
    return this.getCachedGeo(`shoe:${style}`, () => {
      if (style === 'boots') {
        return createLoftedGeometry(
          [
            { y: -0.43, rx: 0.078, rz: 0.132, offsetZ: -0.04, squareness: 0.52 },
            { y: -0.37, rx: 0.072, rz: 0.12, offsetZ: -0.032, squareness: 0.48 },
            { y: -0.28, rx: 0.066, rz: 0.072, offsetZ: 0.002, squareness: 0.35 },
          ],
          8,
        );
      }
      if (style === 'dress_shoes') {
        return createLoftedGeometry(
          [
            { y: -0.435, rx: 0.066, rz: 0.135, offsetZ: -0.046, squareness: 0.45 },
            { y: -0.39, rx: 0.062, rz: 0.105, offsetZ: -0.025, squareness: 0.38 },
            { y: -0.355, rx: 0.056, rz: 0.065, offsetZ: 0.0, squareness: 0.3 },
          ],
          8,
        );
      }
      const heightTop = style === 'high_tops' ? -0.315 : -0.35;
      return createLoftedGeometry(
        [
          { y: -0.43, rx: 0.074, rz: 0.128, offsetZ: -0.042, squareness: 0.48 },
          { y: -0.38, rx: 0.07, rz: 0.112, offsetZ: -0.028, squareness: 0.42 },
          { y: heightTop, rx: 0.062, rz: 0.068, offsetZ: 0.0, squareness: 0.32 },
        ],
        8,
      );
    });
  }

  /**
   * Builds a complete articulated, batched humanoid character rig shared cleanly by Player & NPCs.
   */
  public buildHumanoidRig(cfg: NPCAppearanceConfig): RigBuildResult {
    const root = new THREE.Group();
    const hips = new THREE.Group();
    const torsoPivot = new THREE.Group();
    const headPivot = new THREE.Group();
    const leftArmPivot = new THREE.Group();
    const rightArmPivot = new THREE.Group();
    const leftForearmPivot = new THREE.Group();
    const rightForearmPivot = new THREE.Group();
    const leftLegPivot = new THREE.Group();
    const rightLegPivot = new THREE.Group();
    const leftShinPivot = new THREE.Group();
    const rightShinPivot = new THREE.Group();

    const build: BodyBuild = cfg.bodyBuild ?? resolveDefaultBuild(cfg);
    const bp = BUILD_PRESETS[build];
    const faceShape: FaceShape = cfg.faceShape ?? resolveDefaultFaceShape(cfg, build);
    const noseShape: NoseShape = cfg.noseShape ?? 'straight';
    const facialHair: FacialHairStyle = cfg.facialHair ?? 'none';
    const hairStyle: HairStyle = cfg.hairStyle ?? 'fade_short';
    const hatStyle: HatStyle = cfg.hatStyle ?? (cfg.role === 'police' ? 'police_cap' : 'none');
    const topStyle: TopStyle = cfg.topStyle ?? resolveDefaultTopStyle(cfg);
    const bottomStyle: BottomStyle = cfg.bottomStyle ?? resolveDefaultBottomStyle(cfg);
    const shoeStyle: ShoeStyle = cfg.shoeStyle ?? (cfg.role === 'police' ? 'boots' : 'sneakers');
    const glassesStyle: GlassesStyle = cfg.glassesStyle ?? (cfg.hasShades ? 'shades' : 'none');
    const age: AgeAppearance = cfg.ageAppearance ?? 'adult';
    const irisTone: IrisTone = cfg.irisTone ?? 'dark_brown';

    // Keep subtle explicit shoulderScale/bulkScale tuning for backwards compatibility
    const extraSh = Math.max(0.88, Math.min(1.18, cfg.shoulderScale / (build === 'muscular' ? 1.3 : 1.0)));

    const skinMat = this.colorMat(cfg.skinColor, cfg.shirtless ? 0.56 : 0.72, cfg.shirtless ? 0.08 : 0.02);
    const darkSkinMat = this.colorMat(darkenHex(cfg.skinColor, 0.16), 0.76, 0.02);
    const hairMat = this.colorMat(cfg.hairColor, 0.88, 0.04);
    const pantsMat = this.colorMat(cfg.pantsColor, 0.86, 0.03);
    const pantsTrimMat = this.colorMat(darkenHex(cfg.pantsColor, 0.2), 0.86, 0.03);
    const shoeMat = this.colorMat(cfg.shoeColor, shoeStyle === 'dress_shoes' ? 0.42 : 0.68, 0.08);
    const soleMat = this.colorMat(0x16181d, 0.9, 0.02);
    const beltMat = this.colorMat(cfg.beltColor ?? 0x221b16, 0.62, 0.08);
    const metalMat = this.colorMat(0xd5dae2, 0.25, 0.85);
    const goldMat = this.colorMat(0xf4c445, 0.24, 0.88);
    const accentMat = this.colorMat(cfg.accentColor ?? lightenHex(cfg.shirtColor, 0.25), 0.75, 0.08);
    const sockMat = this.colorMat(0xebe8e0, 0.88, 0.02);

    const shirtMat = cfg.patternedShirt
      ? this.patternMat(cfg.patternedShirt, cfg.shirtColor)
      : this.colorMat(cfg.shirtColor, 0.82, 0.04);
    const jacketMat = cfg.jacketColor !== undefined ? this.colorMat(cfg.jacketColor, 0.78, 0.06) : null;
    const jacketTrimMat = cfg.jacketColor !== undefined ? this.colorMat(darkenHex(cfg.jacketColor, 0.22), 0.82, 0.05) : null;

    // ── Hips & Pelvis ────────────────────────────────────────────────────────
    hips.position.set(0, 0.88, 0);
    root.add(hips);

    const pelvis = new THREE.Mesh(this.getPelvisGeo(build), pantsMat);
    pelvis.position.set(0, 0.02, 0);
    pelvis.castShadow = true;
    hips.add(pelvis);

    const waistband = new THREE.Mesh(
      this.getCachedGeo(`belt:${build}`, () =>
        createLoftedGeometry(
          [
            { y: 0.062, rx: bp.waistW * 0.55, rz: bp.waistD * 0.55, offsetZ: bp.bellyBiasZ * 0.7, squareness: 0.45 },
            { y: 0.112, rx: bp.waistW * 0.55, rz: bp.waistD * 0.55, offsetZ: bp.bellyBiasZ * 0.7, squareness: 0.45 },
          ],
          10,
        ),
      ),
      cfg.specialId === 'sajjad' ? goldMat : beltMat,
    );
    hips.add(waistband);

    if (topStyle !== 'tshirt' && topStyle !== 'hoodie') {
      const buckle = new THREE.Mesh(this.box(0.055, 0.042, 0.024), cfg.role === 'police' ? metalMat : goldMat);
      buckle.position.set(0, 0.088, -bp.waistD * 0.54 + bp.bellyBiasZ * 0.7);
      hips.add(buckle);
    }

    // ── Torso Pivot & Anatomy/Clothing Layering ──────────────────────────────
    torsoPivot.position.set(0, 0.08, 0);
    hips.add(torsoPivot);

    const baseTorsoMat = topStyle === 'shirtless' || topStyle === 'tank_top' ? skinMat : shirtMat;
    const torsoMesh = new THREE.Mesh(
      this.getTorsoGeo(build, topStyle === 'hoodie' ? 1.07 : topStyle === 'tshirt' ? 1.02 : 1.0),
      baseTorsoMat,
    );
    torsoMesh.scale.x = extraSh;
    torsoMesh.castShadow = true;
    torsoPivot.add(torsoMesh);

    if (topStyle === 'tank_top') {
      // Tank body covering chest & waist leaving shoulders bare
      const tank = new THREE.Mesh(this.getTorsoGeo(build, 1.035), shirtMat);
      tank.scale.set(0.82 * extraSh, 0.88, 1.02);
      tank.position.set(0, 0.01, 0);
      torsoPivot.add(tank);
      for (const s of [-1, 1]) {
        const strap = new THREE.Mesh(this.box(0.045, 0.13, bp.chestD * 0.82), shirtMat);
        strap.position.set(s * bp.chestW * 0.24, 0.415, 0);
        torsoPivot.add(strap);
      }
    } else if (topStyle === 'shirtless') {
      // Sculpted pectoral plates flush against athletic chest taper + trim abs & traps
      for (const s of [-1, 1]) {
        const pec = new THREE.Mesh(
          this.getCachedGeo(`pec:${build}`, () =>
            createLoftedGeometry(
              [
                { y: 0, rx: bp.chestW * 0.20, rz: 0.022, squareness: 0.5 },
                { y: 0.055, rx: bp.chestW * 0.22, rz: 0.024, squareness: 0.48 },
                { y: 0.115, rx: bp.chestW * 0.18, rz: 0.015, squareness: 0.44 },
              ],
              8,
            ),
          ),
          skinMat,
        );
        pec.position.set(s * bp.chestW * 0.225 * extraSh, 0.285, -bp.chestD * 0.515);
        torsoPivot.add(pec);
      }
      for (let row = 0; row < 3; row++) {
        for (const s of [-1, 1]) {
          const ab = new THREE.Mesh(this.box(bp.waistW * 0.19, 0.05, 0.016), skinMat);
          ab.position.set(s * bp.waistW * 0.135, 0.215 - row * 0.064, -bp.waistD * 0.52);
          torsoPivot.add(ab);
        }
      }
      for (const s of [-1, 1]) {
        const trap = new THREE.Mesh(this.box(bp.shoulderW * 0.18, 0.06, bp.chestD * 0.42), skinMat);
        trap.position.set(s * bp.shoulderW * 0.16 * extraSh, 0.48, 0.012);
        trap.rotation.z = -s * 0.36;
        torsoPivot.add(trap);
      }
    }

    // Layered outer garments
    if (topStyle === 'jacket_open' || topStyle === 'party_shirt') {
      const coatMat = jacketMat ?? accentMat;
      const lapelColor = jacketTrimMat ?? coatMat;
      // Contoured outer jacket wrapping curved shoulders & back while leaving front open chest V
      const jacketBackLoft = new THREE.Mesh(
        this.getCachedGeo(`jktwrap:${build}`, () =>
          createLoftedGeometry(
            [
              { y: 0.01, rx: bp.waistW * 0.54, rz: bp.waistD * 0.55, offsetZ: bp.bellyBiasZ * 0.7 + 0.016, squareness: 0.44 },
              { y: 0.14, rx: bp.waistW * 0.53, rz: bp.waistD * 0.56, offsetZ: bp.bellyBiasZ + 0.016, squareness: 0.44 },
              { y: 0.3, rx: bp.chestW * 0.55, rz: bp.chestD * 0.56, offsetZ: bp.bellyBiasZ * 0.4 + 0.016, squareness: 0.48 },
              { y: 0.43, rx: bp.shoulderW * 0.525, rz: bp.chestD * 0.55, offsetZ: 0.014, squareness: 0.46 },
              { y: 0.489, rx: bp.shoulderW * 0.465, rz: bp.chestD * 0.45, offsetZ: 0.014, squareness: 0.4 },
            ],
            10,
          ),
        ),
        coatMat,
      );
      jacketBackLoft.scale.x = extraSh;
      jacketBackLoft.castShadow = true;
      torsoPivot.add(jacketBackLoft);

      for (const s of [-1, 1]) {
        const frontPanel = new THREE.Mesh(
          this.box(bp.chestW * 0.29 * extraSh, 0.44, bp.chestD * 0.42),
          coatMat,
        );
        frontPanel.position.set(s * bp.chestW * 0.35 * extraSh, 0.245, -bp.chestD * 0.3);
        frontPanel.castShadow = true;
        torsoPivot.add(frontPanel);

        // Notched folded lapel collar
        const lapel = new THREE.Mesh(
          this.box(bp.chestW * 0.11 * extraSh, 0.165, 0.028),
          topStyle === 'party_shirt' ? shirtMat : lapelColor,
        );
        lapel.position.set(s * bp.chestW * 0.2 * extraSh, 0.4, -bp.chestD * 0.52);
        lapel.rotation.z = -s * 0.28;
        torsoPivot.add(lapel);
      }

      // Collar stand hugging neck base
      const collar = new THREE.Mesh(
        this.getCachedGeo(`jktcol:${build}`, () =>
          createLoftedGeometry(
            [
              { y: 0.468, rx: bp.neckR * 1.48, rz: bp.neckR * 1.38, offsetZ: 0.01, squareness: 0.2 },
              { y: 0.515, rx: bp.neckR * 1.44, rz: bp.neckR * 1.32, offsetZ: 0.015, squareness: 0.2 },
            ],
            8,
          ),
        ),
        lapelColor,
      );
      torsoPivot.add(collar);
    } else if (topStyle === 'hoodie') {
      // Kangaroo pocket pouch & draped back hood
      const pocket = new THREE.Mesh(this.box(bp.waistW * 0.72, 0.15, 0.04), accentMat);
      pocket.position.set(0, 0.12, -bp.waistD * 0.52 + bp.bellyBiasZ * 0.5);
      torsoPivot.add(pocket);

      const hoodDrape = new THREE.Mesh(
        this.box(bp.shoulderW * 0.54, 0.13, 0.15),
        jacketMat ?? shirtMat,
      );
      hoodDrape.position.set(0, 0.49, 0.075);
      hoodDrape.rotation.x = 0.28;
      torsoPivot.add(hoodDrape);

      for (const s of [-1, 1]) {
        const stringCord = new THREE.Mesh(this.box(0.012, 0.14, 0.014), sockMat);
        stringCord.position.set(s * 0.045, 0.4, -bp.chestD * 0.54);
        torsoPivot.add(stringCord);
      }
    } else if (topStyle === 'letterman') {
      const collarRib = new THREE.Mesh(this.box(bp.neckR * 2.8, 0.045, bp.neckR * 2.7), accentMat);
      collarRib.position.set(0, 0.485, 0);
      torsoPivot.add(collarRib);

      const hemRib = new THREE.Mesh(this.box(bp.waistW * 1.03, 0.055, bp.waistD * 1.05), accentMat);
      hemRib.position.set(0, 0.03, bp.bellyBiasZ * 0.6);
      torsoPivot.add(hemRib);

      const stripe = new THREE.Mesh(this.box(0.026, 0.44, 0.025), sockMat);
      stripe.position.set(0, 0.25, -bp.chestD * 0.52);
      torsoPivot.add(stripe);

      const patch = new THREE.Mesh(this.box(0.075, 0.085, 0.024), accentMat);
      patch.position.set(bp.chestW * 0.22, 0.34, -bp.chestD * 0.52);
      torsoPivot.add(patch);
    } else if (topStyle === 'dress_shirt') {
      const collarMat = jacketMat ?? this.colorMat(lightenHex(cfg.shirtColor, 0.18), 0.8);
      for (const s of [-1, 1]) {
        const point = new THREE.Mesh(this.box(0.065, 0.055, 0.035), collarMat);
        point.position.set(s * 0.055, 0.47, -bp.chestD * 0.48);
        point.rotation.z = s * 0.32;
        torsoPivot.add(point);
      }
      if (cfg.tieColor !== undefined) {
        const tieMat = this.colorMat(cfg.tieColor, 0.68, 0.1);
        const tie = new THREE.Mesh(this.box(0.044, 0.34, 0.026), tieMat);
        tie.position.set(0, 0.29, -bp.chestD * 0.53);
        torsoPivot.add(tie);
      }
    } else if (topStyle === 'work_vest') {
      const vestMat = this.colorMat(cfg.jacketColor ?? 0xd87a1a, 0.78, 0.05);
      const stripeMat = this.colorMat(0xdce657, 0.5, 0.12);
      const vest = new THREE.Mesh(
        this.getCachedGeo(`vest:${build}`, () =>
          createLoftedGeometry(
            [
              { y: 0.055, rx: bp.waistW * 0.54, rz: bp.waistD * 0.57, offsetZ: bp.bellyBiasZ * 0.9, squareness: 0.44 },
              { y: 0.24, rx: bp.chestW * 0.55, rz: bp.chestD * 0.58, offsetZ: bp.bellyBiasZ * 0.48, squareness: 0.48 },
              { y: 0.42, rx: bp.shoulderW * 0.49, rz: bp.chestD * 0.55, offsetZ: 0, squareness: 0.48 },
            ],
            10,
          ),
        ),
        vestMat,
      );
      vest.castShadow = true;
      torsoPivot.add(vest);

      for (const y of [0.16, 0.29]) {
        const band = new THREE.Mesh(
          this.getCachedGeo(`vband:${build}:${y}`, () => {
            const t = (y - 0.055) / (0.42 - 0.055);
            const rx = THREE.MathUtils.lerp(bp.waistW * 0.548, bp.chestW * 0.556, t);
            const rz = THREE.MathUtils.lerp(bp.waistD * 0.578, bp.chestD * 0.586, t);
            const oz = bp.bellyBiasZ * THREE.MathUtils.lerp(0.9, 0.25, t);
            return createLoftedGeometry(
              [
                { y: y - 0.018, rx, rz, offsetZ: oz, squareness: 0.46 },
                { y: y + 0.018, rx, rz, offsetZ: oz, squareness: 0.46 },
              ],
              10,
            );
          }),
          stripeMat,
        );
        torsoPivot.add(band);
      }
    } else if (topStyle === 'tshirt') {
      const trimMat = this.colorMat(darkenHex(cfg.shirtColor, 0.16), 0.85);
      const crewCollar = new THREE.Mesh(this.box(bp.neckR * 2.5, 0.034, bp.neckR * 2.5), trimMat);
      crewCollar.position.set(0, 0.488, -0.006);
      torsoPivot.add(crewCollar);
    } else if (topStyle === 'police_uniform') {
      const beltEquipMat = this.colorMat(0x111318, 0.65, 0.15);
      const pouch = new THREE.Mesh(this.box(0.08, 0.1, 0.07), beltEquipMat);
      pouch.position.set(-bp.waistW * 0.52, 0.04, 0);
      torsoPivot.add(pouch);
      const radio = new THREE.Mesh(this.box(0.05, 0.09, 0.04), beltEquipMat);
      radio.position.set(-bp.chestW * 0.28, 0.43, -bp.chestD * 0.51);
      torsoPivot.add(radio);
      const star = new THREE.Mesh(this.box(0.055, 0.06, 0.025), goldMat);
      star.position.set(bp.chestW * 0.24, 0.36, -bp.chestD * 0.53);
      torsoPivot.add(star);
    }

    if (cfg.hasChain) {
      const chainMat = cfg.specialId === 'mersad' || cfg.specialId === 'sajjad' ? goldMat : metalMat;
      const chainR = bp.neckR * 1.48;
      const chain = new THREE.Mesh(
        this.getCachedGeo(`chain:${chainR.toFixed(3)}`, () => new THREE.TorusGeometry(chainR, 0.009, 5, 14)),
        chainMat,
      );
      chain.rotation.x = Math.PI * 0.44;
      chain.position.set(0, 0.482, -0.018);
      torsoPivot.add(chain);

      if (cfg.specialId === 'sajjad') {
        const dropStrap = new THREE.Mesh(this.box(0.018, 0.082, 0.014), goldMat);
        dropStrap.position.set(0, 0.425, -bp.chestD * 0.52);
        dropStrap.rotation.x = 0.26;
        torsoPivot.add(dropStrap);
        const medallion = new THREE.Mesh(this.box(0.052, 0.058, 0.016), goldMat);
        medallion.position.set(0, 0.382, -bp.chestD * 0.548);
        torsoPivot.add(medallion);
      }
    }

    // ── Neck, Sculpted Head, Hair, Hat, Face Atlas & Glasses ─────────────────
    headPivot.position.set(0, 0.5, 0);
    torsoPivot.add(headPivot);

    const neck = new THREE.Mesh(
      this.getLimbGeo('neck', bp.neckR * 0.92, bp.neckR * 0.98, bp.neckR * 1.12, 0.105, 0.095, 0.12),
      skinMat,
    );
    neck.rotation.x = 0.09; // Natural forward cervical angle
    headPivot.add(neck);

    const headMesh = new THREE.Mesh(this.getHeadGeo(faceShape), skinMat);
    headMesh.castShadow = true;
    headPivot.add(headMesh);

    const hp = HEAD_PROFILES[faceShape];
    // Sculpted Ears
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(this.box(0.028, 0.066, 0.042), skinMat);
      ear.position.set(s * (hp.cheekRx + 0.008), 0.195, 0.008);
      ear.rotation.y = s * 0.28;
      headPivot.add(ear);
      const earHollow = new THREE.Mesh(this.box(0.012, 0.04, 0.022), darkSkinMat);
      earHollow.position.set(s * (hp.cheekRx + 0.017), 0.195, 0.006);
      headPivot.add(earHollow);
    }

    // 3D Sculpted Tapered Nose by NoseShape (clean bridge melting smoothly into brow)
    const noseW = noseShape === 'broad' ? 0.022 : noseShape === 'sharp' ? 0.014 : 0.017;
    const noseL = noseShape === 'sharp' ? 0.024 : noseShape === 'button' ? 0.016 : 0.02;
    const noseGeo = this.getCachedGeo(`nose:${noseShape}`, () =>
      createLoftedGeometry(
        [
          { y: 0.16, rx: noseW, rz: noseL * 0.9, offsetZ: -noseL * 0.45, squareness: 0.22 },
          { y: 0.185, rx: noseW * 0.72, rz: noseL * 0.65, offsetZ: -noseL * 0.25, squareness: 0.2 },
          { y: 0.214, rx: noseW * 0.5, rz: noseL * 0.35, offsetZ: 0, squareness: 0.18 },
        ],
        6,
      ),
    );
    const nose = new THREE.Mesh(noseGeo, skinMat);
    nose.position.set(0, 0, -hp.cheekRz - 0.002);
    headPivot.add(nose);

    // 3D Chin beard volume for full beard so profile silhouette is solid
    if (facialHair === 'full_beard') {
      const beardBlock = new THREE.Mesh(
        this.getCachedGeo(`beard3d:${faceShape}`, () =>
          createLoftedGeometry(
            [
              { y: 0.052, rx: hp.jawRx * 0.85, rz: hp.jawRz * 0.88, offsetZ: hp.chinForward - 0.005, squareness: 0.45 },
              { y: 0.105, rx: hp.jawRx * 1.05, rz: hp.jawRz * 1.04, offsetZ: hp.chinForward * 0.7, squareness: 0.48 },
              { y: 0.145, rx: hp.cheekRx * 0.94, rz: hp.cheekRz * 0.96, offsetZ: 0.002, squareness: 0.35 },
            ],
            10,
          ),
        ),
        hairMat,
      );
      headPivot.add(beardBlock);
    }

    // Hair & Headwear geometries
    this.buildHairAndHat(headPivot, hairStyle, hatStyle, hp, hairMat, cfg.hatColor ?? cfg.jacketColor ?? 0x262b35);

    if (cfg.headphoneColor !== undefined) {
      const hpMat = this.colorMat(cfg.headphoneColor, 0.45, 0.3);
      const band = new THREE.Mesh(this.box(hp.browRx * 2.28, 0.032, 0.042), hpMat);
      band.position.set(0, hp.crownH + 0.028, 0);
      headPivot.add(band);
      for (const s of [-1, 1]) {
        const cup = new THREE.Mesh(this.box(0.038, 0.088, 0.082), hpMat);
        cup.position.set(s * (hp.cheekRx + 0.02), 0.195, 0.01);
        headPivot.add(cup);
      }
    }

    // Dynamic Expressive Face Overlay (skips vertex batching because mat has `.map`)
    const irisSelect = irisTone;
    const eyeShapeIdx = cfg.specialId === 'mersad' ? 2 : cfg.specialId === 'sajjad' ? 1 : (cfg.id.length % 3);
    const faceAtlasMat = this.getFaceAtlasMat({
      skinColor: cfg.skinColor,
      hairColor: cfg.hairColor,
      facialHair,
      age,
      irisTone: irisSelect,
      eyeShapeIdx,
    });
    const faceMesh = new THREE.Mesh(this.getFaceOverlayGeo(faceShape, 'neutral'), faceAtlasMat);
    faceMesh.name = 'face-overlay';
    headPivot.add(faceMesh);

    // Stylized Glasses / Shades: opaque frame merges into headPivot (0 extra DCs), 1 combined lens mesh!
    let lensesMesh: THREE.Mesh | undefined;
    if (glassesStyle !== 'none') {
      lensesMesh = this.buildGlasses(headPivot, glassesStyle, cfg.shadesColor ?? 0x161a20, hp);
      headPivot.add(lensesMesh);
    }

    // ── Arms (Deltoid + Upper Arm + Sleeve Cuff + Forearm + Watch + Hands) ─
    const sleeveStyle: 'none' | 'short' | 'long' =
      topStyle === 'shirtless' || topStyle === 'tank_top'
        ? 'none'
        : topStyle === 'tshirt' || topStyle === 'police_uniform' || topStyle === 'work_vest'
          ? 'short'
          : 'long';
    const sleeveMainMat =
      topStyle === 'letterman'
        ? accentMat
        : topStyle === 'jacket_open' || topStyle === 'party_shirt'
          ? (jacketMat ?? shirtMat)
          : topStyle === 'work_vest' || topStyle === 'dress_shirt' || topStyle === 'police_uniform' || topStyle === 'tshirt' || topStyle === 'hoodie'
            ? shirtMat
            : skinMat;

    const armOffsetX = (bp.shoulderW * 0.39 * extraSh) + bp.upperArmR * 0.36;
    const armY = 0.422 + bp.shoulderSlouchY;
    this.buildStylizedArm(
      leftArmPivot,
      leftForearmPivot,
      -armOffsetX,
      armY,
      bp,
      sleeveStyle,
      sleeveMainMat,
      skinMat,
      accentMat,
      metalMat,
      cfg.hasWatch ?? (cfg.role === 'special' || cfg.id === 'player'),
      cfg.specialId === 'sajjad',
      torsoPivot,
    );
    this.buildStylizedArm(
      rightArmPivot,
      rightForearmPivot,
      armOffsetX,
      armY,
      bp,
      sleeveStyle,
      sleeveMainMat,
      skinMat,
      accentMat,
      metalMat,
      false,
      cfg.specialId === 'sajjad',
      torsoPivot,
    );

    // Optional Cigarette in right hand (Amir)
    let cigaretteSmokeTip: THREE.Mesh | undefined;
    if (cfg.hasCigarette) {
      const cig = new THREE.Mesh(
        this.getCachedGeo('cig', () => new THREE.CylinderGeometry(0.01, 0.01, 0.105, 6)),
        this.colorMat(0xf4f2eb, 0.85),
      );
      cig.rotation.x = Math.PI / 2;
      cig.position.set(0, -0.275, -0.075);
      rightForearmPivot.add(cig);

      const ember = new THREE.Mesh(
        this.getCachedGeo('ember', () => new THREE.SphereGeometry(0.013, 6, 6)),
        this.colorMat(0xff5a1f, 0.4),
      );
      ember.position.set(0, -0.275, -0.128);
      rightForearmPivot.add(ember);

      const smokeMat = new THREE.MeshStandardMaterial({
        color: 0xdcdcdc,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      this.trackedDisposables.push(smokeMat);
      cigaretteSmokeTip = new THREE.Mesh(
        this.getCachedGeo('smoke', () => new THREE.SphereGeometry(0.03, 6, 6)),
        smokeMat,
      );
      cigaretteSmokeTip.position.set(0, -0.225, -0.128);
      cigaretteSmokeTip.visible = false;
      rightForearmPivot.add(cigaretteSmokeTip);
    }

    // ── Legs & Stylized Footwear ─────────────────────────────────────────────
    const legOffsetX = bp.hipW * 0.31;
    this.buildStylizedLeg(
      leftLegPivot,
      leftShinPivot,
      -legOffsetX,
      bp,
      bottomStyle,
      shoeStyle,
      pantsMat,
      pantsTrimMat,
      skinMat,
      sockMat,
      shoeMat,
      soleMat,
      accentMat,
      hips,
    );
    this.buildStylizedLeg(
      rightLegPivot,
      rightShinPivot,
      legOffsetX,
      bp,
      bottomStyle,
      shoeStyle,
      pantsMat,
      pantsTrimMat,
      skinMat,
      sockMat,
      shoeMat,
      soleMat,
      accentMat,
      hips,
    );

    root.scale.setScalar(cfg.heightScale);

    const isPlayer = cfg.id === 'player';
    const mergedGeos: THREE.BufferGeometry[] = [];
    const batchOpts = (castShadow: boolean) => ({
      castShadow,
      receiveShadow: true,
      outMergedGeometries: mergedGeos,
    });
    batchOpaquePivotToVertexColors(hips, this.vertexBodyMat, batchOpts(false));
    batchOpaquePivotToVertexColors(torsoPivot, this.vertexBodyMat, batchOpts(true));
    batchOpaquePivotToVertexColors(headPivot, this.vertexBodyMat, batchOpts(true));
    batchOpaquePivotToVertexColors(leftArmPivot, this.vertexBodyMat, batchOpts(isPlayer));
    batchOpaquePivotToVertexColors(rightArmPivot, this.vertexBodyMat, batchOpts(isPlayer));
    batchOpaquePivotToVertexColors(leftForearmPivot, this.vertexBodyMat, batchOpts(false));
    batchOpaquePivotToVertexColors(rightForearmPivot, this.vertexBodyMat, batchOpts(false));
    batchOpaquePivotToVertexColors(leftLegPivot, this.vertexBodyMat, batchOpts(isPlayer));
    batchOpaquePivotToVertexColors(rightLegPivot, this.vertexBodyMat, batchOpts(isPlayer));
    batchOpaquePivotToVertexColors(leftShinPivot, this.vertexBodyMat, batchOpts(false));
    batchOpaquePivotToVertexColors(rightShinPivot, this.vertexBodyMat, batchOpts(false));

    let currentExpr: FacialExpression = 'neutral';
    let lastLodFar: boolean | null = null;
    let lastShadowOff: boolean | null = null;

    const setExpression = (expr: FacialExpression) => {
      if (currentExpr === expr) return;
      currentExpr = expr;
      faceMesh.geometry = this.getFaceOverlayGeo(faceShape, expr);
    };

    const setDetailLod = (dist: number) => {
      const farFace = dist > 26;
      if (lastLodFar !== farFace) {
        lastLodFar = farFace;
        faceMesh.visible = !farFace;
        if (lensesMesh) lensesMesh.visible = !farFace;
      }
      const noShadow = !isPlayer && dist > 26;
      if (lastShadowOff !== noShadow) {
        lastShadowOff = noShadow;
        torsoPivot.traverse((o) => {
          if (o instanceof THREE.Mesh && o !== faceMesh && o !== lensesMesh) o.castShadow = !noShadow;
        });
        headPivot.traverse((o) => {
          if (o instanceof THREE.Mesh && o !== faceMesh && o !== lensesMesh) o.castShadow = !noShadow;
        });
      }
    };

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
      setExpression,
      setDetailLod,
      dispose: () => {
        for (const g of mergedGeos) g.dispose();
      },
    };
  }

  private buildHairAndHat(
    headPivot: THREE.Group,
    hairStyle: HairStyle,
    hatStyle: HatStyle,
    hp: HeadProfile,
    hairMat: THREE.Material,
    hatColor: number,
  ): void {
    const hatMat = this.colorMat(hatColor, 0.8, 0.05);
    const hatAccent = this.colorMat(darkenHex(hatColor, 0.35), 0.72, 0.06);

    if (hairStyle !== 'bald') {
      if (hairStyle === 'buzzcut') {
        const cap = new THREE.Mesh(
          this.getCachedGeo(`hair:buzz:${hp.crownH}`, () =>
            createLoftedGeometry(
              [
                { y: 0.245, rx: hp.browRx * 0.99, rz: hp.browRz * 0.99, offsetZ: 0.004, squareness: 0.25 },
                { y: 0.295, rx: hp.browRx * 0.96, rz: hp.browRz * 0.96, offsetZ: 0.006, squareness: 0.22 },
                { y: hp.crownH + 0.008, rx: hp.browRx * 0.65, rz: hp.browRz * 0.68, offsetZ: 0.01, squareness: 0.16 },
              ],
              10,
            ),
          ),
          hairMat,
        );
        headPivot.add(cap);
      } else {
        // Contoured nape hair sweeping smoothly around the back skull with zero square edges
        const backHair = new THREE.Mesh(
          this.getCachedGeo(`hair:nape:${hp.browRx.toFixed(3)}`, () =>
            createLoftedGeometry(
              [
                { y: 0.165, rx: hp.jawRx * 0.86, rz: hp.jawRz * 0.62, offsetZ: hp.browRz * 0.46, squareness: 0.22 },
                { y: 0.225, rx: hp.browRx * 0.96, rz: hp.browRz * 0.68, offsetZ: hp.browRz * 0.42, squareness: 0.24 },
                { y: 0.285, rx: hp.browRx * 1.0, rz: hp.browRz * 0.72, offsetZ: hp.browRz * 0.36, squareness: 0.25 },
              ],
              10,
            ),
          ),
          hairMat,
        );
        headPivot.add(backHair);

        const crown = new THREE.Mesh(
          this.getCachedGeo(`hair:crown:${hp.crownH}:${hp.browRx.toFixed(3)}`, () =>
            createLoftedGeometry(
              [
                { y: 0.254, rx: hp.browRx * 1.05, rz: hp.browRz * 1.05, offsetZ: -0.008, squareness: 0.28 },
                { y: 0.296, rx: hp.browRx * 1.06, rz: hp.browRz * 1.06, offsetZ: 0.0, squareness: 0.26 },
                { y: hp.crownH + 0.022, rx: hp.browRx * 0.74, rz: hp.browRz * 0.78, offsetZ: 0.006, squareness: 0.2 },
              ],
              10,
            ),
          ),
          hairMat,
        );
        crown.castShadow = true;
        headPivot.add(crown);

        if (hairStyle === 'pompadour') {
          const wave = new THREE.Mesh(
            this.getCachedGeo(`pomp:${hp.browRx.toFixed(3)}`, () =>
              createLoftedGeometry(
                [
                  { y: 0.31, rx: hp.browRx * 0.92, rz: hp.browRz * 0.98, offsetZ: -0.015, squareness: 0.34 },
                  { y: 0.355, rx: hp.browRx * 0.84, rz: hp.browRz * 0.96, offsetZ: -0.032, squareness: 0.3 },
                  { y: 0.395, rx: hp.browRx * 0.62, rz: hp.browRz * 0.72, offsetZ: -0.045, squareness: 0.24 },
                ],
                10,
              ),
            ),
            hairMat,
          );
          wave.castShadow = true;
          headPivot.add(wave);
        } else if (hairStyle === 'spiky_club') {
          const spikeOffsets: Array<[number, number, number, number, number]> = [
            [-0.072, 0.385, -0.045, -0.25, 0.22],
            [0.0, 0.405, -0.055, -0.35, 0],
            [0.072, 0.385, -0.035, -0.22, -0.24],
            [-0.045, 0.38, 0.045, 0.22, 0.18],
            [0.05, 0.382, 0.05, 0.25, -0.18],
          ];
          for (const [x, y, z, rx, rz] of spikeOffsets) {
            const sp = new THREE.Mesh(
              this.getCachedGeo('hairspike', () => new THREE.ConeGeometry(0.046, 0.13, 5)),
              hairMat,
            );
            sp.position.set(x, y, z);
            sp.rotation.set(rx, 0, rz);
            headPivot.add(sp);
          }
        } else if (hairStyle === 'slick_undercut') {
          const ridge = new THREE.Mesh(
            this.getCachedGeo(`undercut:${hp.browRx.toFixed(3)}`, () =>
              createLoftedGeometry(
                [
                  { y: 0.305, rx: hp.browRx * 0.86, rz: hp.browRz * 0.96, offsetZ: -0.008, squareness: 0.36 },
                  { y: 0.35, rx: hp.browRx * 0.78, rz: hp.browRz * 0.94, offsetZ: -0.015, squareness: 0.32 },
                  { y: 0.382, rx: hp.browRx * 0.56, rz: hp.browRz * 0.72, offsetZ: -0.012, squareness: 0.25 },
                ],
                10,
              ),
            ),
            hairMat,
          );
          ridge.castShadow = true;
          headPivot.add(ridge);
          for (const s of [-1, 1]) {
            const burn = new THREE.Mesh(this.box(0.02, 0.085, 0.032), hairMat);
            burn.position.set(s * (hp.cheekRx + 0.002), 0.215, -0.015);
            headPivot.add(burn);
          }
        } else if (hairStyle === 'fade_short') {
          const flatTop = new THREE.Mesh(this.box(hp.browRx * 1.65, 0.052, hp.browRz * 1.75), hairMat);
          flatTop.position.set(0, 0.345, -0.004);
          headPivot.add(flatTop);
        } else if (hairStyle === 'curly_afro') {
          const puffs: Array<[number, number, number, number]> = [
            [0, 0.33, 0.01, 0.135],
            [-0.075, 0.31, -0.02, 0.095],
            [0.075, 0.31, -0.02, 0.095],
            [0, 0.305, 0.07, 0.1],
            [-0.07, 0.31, 0.055, 0.09],
            [0.07, 0.31, 0.055, 0.09],
          ];
          for (const [x, y, z, r] of puffs) {
            const puff = new THREE.Mesh(
              this.getCachedGeo(`afro:${r}`, () => new THREE.DodecahedronGeometry(r, 0)),
              hairMat,
            );
            puff.position.set(x, y, z);
            headPivot.add(puff);
          }
        } else if (hairStyle === 'side_part') {
          const leftBulk = new THREE.Mesh(this.box(hp.browRx * 1.25, 0.055, hp.browRz * 1.85), hairMat);
          leftBulk.position.set(-0.026, 0.345, -0.008);
          leftBulk.rotation.z = 0.08;
          headPivot.add(leftBulk);
        } else if (hairStyle === 'bob_cut') {
          for (const s of [-1, 1]) {
            const curtain = new THREE.Mesh(this.box(0.055, 0.2, 0.155), hairMat);
            curtain.position.set(s * (hp.browRx + 0.008), 0.195, 0.022);
            headPivot.add(curtain);
          }
          const napeCurtain = new THREE.Mesh(this.box(hp.browRx * 2.04, 0.21, 0.085), hairMat);
          napeCurtain.position.set(0, 0.185, hp.browRz * 0.78);
          headPivot.add(napeCurtain);
        } else if (hairStyle === 'high_ponytail') {
          const tail = new THREE.Mesh(
            this.getLimbGeo('ponytail', 0.044, 0.058, 0.032, 0.22, 0.22, 0.2),
            hairMat,
          );
          tail.position.set(0, 0.27, hp.browRz * 0.98);
          tail.rotation.x = 0.45;
          headPivot.add(tail);
        } else if (hairStyle === 'top_bun') {
          const bun = new THREE.Mesh(
            this.getCachedGeo('bun', () => new THREE.SphereGeometry(0.068, 8, 7)),
            hairMat,
          );
          bun.position.set(0, 0.385, 0.025);
          headPivot.add(bun);
        } else if (hairStyle === 'long_wavy') {
          for (const s of [-1, 1]) {
            const sideLock = new THREE.Mesh(this.box(0.052, 0.255, 0.14), hairMat);
            sideLock.position.set(s * (hp.browRx + 0.01), 0.175, 0.032);
            headPivot.add(sideLock);
          }
          const backCurtain = new THREE.Mesh(this.box(hp.browRx * 2.08, 0.26, 0.095), hairMat);
          backCurtain.position.set(0, 0.175, hp.browRz * 0.8);
          headPivot.add(backCurtain);
        } else if (hairStyle === 'dreads_short') {
          for (const dx of [-0.085, -0.042, 0, 0.042, 0.085]) {
            const loc = new THREE.Mesh(this.box(0.034, 0.16, 0.045), hairMat);
            loc.position.set(dx, 0.23, hp.browRz * 0.92);
            loc.rotation.x = 0.14;
            headPivot.add(loc);
          }
          for (const s of [-1, 1]) {
            const sideLoc = new THREE.Mesh(this.box(0.036, 0.14, 0.11), hairMat);
            sideLoc.position.set(s * (hp.browRx + 0.008), 0.235, 0.01);
            headPivot.add(sideLoc);
          }
        } else if (hairStyle === 'receding_mature') {
          crown.position.set(0, 0.0, 0.024);
          crown.scale.z = 0.86;
        }
      }
    }

    if (hatStyle === 'police_cap') {
      const capMat = this.colorMat(0x16243a, 0.72, 0.08);
      const visorMat = this.colorMat(0x111317, 0.35, 0.2);
      const capGold = this.colorMat(0xf5c842, 0.26, 0.85);
      const crown = new THREE.Mesh(this.box(0.265, 0.088, 0.28), capMat);
      crown.position.set(0, 0.325, -0.005);
      headPivot.add(crown);
      const band = new THREE.Mesh(this.box(0.245, 0.024, 0.255), visorMat);
      band.position.set(0, 0.282, 0);
      headPivot.add(band);
      const visor = new THREE.Mesh(this.box(0.23, 0.022, 0.11), visorMat);
      visor.position.set(0, 0.278, -0.155);
      visor.rotation.x = 0.14;
      headPivot.add(visor);
      const badge = new THREE.Mesh(this.box(0.048, 0.05, 0.022), capGold);
      badge.position.set(0, 0.325, -0.148);
      headPivot.add(badge);
    } else if (hatStyle === 'cap_forward' || hatStyle === 'cap_backward') {
      const dir = hatStyle === 'cap_forward' ? -1 : 1;
      const dome = new THREE.Mesh(
        this.getCachedGeo(`capdome:${hp.crownH}:${hp.browRx.toFixed(3)}`, () =>
          createLoftedGeometry(
            [
              { y: 0.27, rx: hp.browRx * 1.12, rz: hp.browRz * 1.12, offsetZ: 0.0, squareness: 0.28 },
              { y: 0.318, rx: hp.browRx * 1.08, rz: hp.browRz * 1.08, offsetZ: 0.0, squareness: 0.24 },
              { y: hp.crownH + 0.042, rx: hp.browRx * 0.72, rz: hp.browRz * 0.74, offsetZ: 0.0, squareness: 0.18 },
            ],
            10,
          ),
        ),
        hatMat,
      );
      dome.castShadow = true;
      headPivot.add(dome);
      const frontPatch = new THREE.Mesh(this.box(0.078, 0.044, 0.018), hatAccent);
      frontPatch.position.set(0, 0.322, dir * (hp.browRz * 1.11));
      headPivot.add(frontPatch);
      const brim = new THREE.Mesh(this.box(0.215, 0.02, 0.115), hatAccent);
      brim.position.set(0, 0.28, dir * (hp.browRz + 0.044));
      brim.rotation.x = dir * -0.1;
      headPivot.add(brim);
    } else if (hatStyle === 'beanie') {
      const dome = new THREE.Mesh(
        this.getLimbGeo('beanie', hp.browRx * 0.72, hp.browRx * 1.05, hp.browRx * 1.08, 0.13, 0.39, 0.28),
        hatMat,
      );
      headPivot.add(dome);
      const cuff = new THREE.Mesh(this.box(hp.browRx * 2.2, 0.048, hp.browRz * 2.16), hatAccent);
      cuff.position.set(0, 0.286, 0);
      headPivot.add(cuff);
    } else if (hatStyle === 'fedora') {
      const brim = new THREE.Mesh(this.box(0.32, 0.02, 0.35), hatMat);
      brim.position.set(0, 0.295, -0.005);
      headPivot.add(brim);
      const crown = new THREE.Mesh(this.box(0.205, 0.095, 0.235), hatMat);
      crown.position.set(0, 0.345, 0);
      headPivot.add(crown);
      const ribbon = new THREE.Mesh(this.box(0.212, 0.024, 0.242), hatAccent);
      ribbon.position.set(0, 0.312, 0);
      headPivot.add(ribbon);
    }
  }

  private buildGlasses(
    headPivot: THREE.Group,
    style: GlassesStyle,
    lensColor: number,
    hp: HeadProfile,
  ): THREE.Mesh {
    const frameMat = this.colorMat(style === 'rave_shades' ? 0xf2f4f8 : 0x1a1c22, 0.3, 0.7);
    const tintOpacity = style === 'reading' ? 0.18 : style === 'rave_shades' ? 0.42 : style === 'aviators' ? 0.48 : 0.65;
    const lensMat = this.glassMat(lensColor, tintOpacity);
    const zPos = -hp.browRz - 0.015;
    const yPos = 0.21;

    const bridge = new THREE.Mesh(this.box(0.045, 0.012, 0.014), frameMat);
    bridge.position.set(0, yPos + 0.008, zPos);
    headPivot.add(bridge);

    const lensW = style === 'rave_shades' ? 0.088 : 0.072;
    const lensH = style === 'aviators' ? 0.048 : style === 'reading' ? 0.032 : 0.04;
    for (const s of [-1, 1]) {
      const lx = s * 0.056;
      const topRim = new THREE.Mesh(this.box(lensW + 0.008, 0.01, 0.014), frameMat);
      topRim.position.set(lx, yPos + lensH * 0.5 + 0.003, zPos);
      headPivot.add(topRim);

      const templeArm = new THREE.Mesh(this.box(0.01, 0.01, hp.browRz * 1.1), frameMat);
      templeArm.position.set(s * (hp.cheekRx + 0.006), yPos + 0.004, zPos + hp.browRz * 0.55);
      headPivot.add(templeArm);
    }

    const lensGeo = this.getCachedGeo(`lenses:${style}:${hp.browRz.toFixed(3)}`, () => {
      const gL = new THREE.BoxGeometry(lensW, lensH, 0.012);
      gL.translate(-0.056, yPos, zPos);
      const gR = new THREE.BoxGeometry(lensW, lensH, 0.012);
      gR.translate(0.056, yPos, zPos);
      const merged = mergeGeometries([gL, gR], false);
      gL.dispose();
      gR.dispose();
      return merged ?? new THREE.BoxGeometry(0.18, lensH, 0.012);
    });
    const lensesMesh = new THREE.Mesh(lensGeo, lensMat);
    lensesMesh.name = 'glasses-lenses';
    return lensesMesh;
  }

  private buildStylizedArm(
    shoulderPivot: THREE.Group,
    forearmPivot: THREE.Group,
    offsetX: number,
    shoulderY: number,
    bp: BuildProfile,
    sleeveStyle: 'none' | 'short' | 'long',
    sleeveMat: THREE.Material,
    skinMat: THREE.Material,
    cuffAccentMat: THREE.Material,
    metalMat: THREE.Material,
    hasWatch: boolean,
    hasGymWrap: boolean,
    torsoPivot: THREE.Group,
  ): void {
    shoulderPivot.position.set(offsetX, shoulderY, 0);
    torsoPivot.add(shoulderPivot);

    const upperMat = sleeveStyle === 'none' ? skinMat : sleeveMat;
    const forearmMat = sleeveStyle === 'long' ? sleeveMat : skinMat;

    // Sleek shoulder socket cap seamlessly overlapping upper shoulder
    const deltoid = new THREE.Mesh(
      this.getCachedGeo(`delt:${bp.upperArmR.toFixed(3)}`, () => new THREE.SphereGeometry(bp.upperArmR * 1.12, 8, 6)),
      upperMat,
    );
    deltoid.position.set(offsetX < 0 ? 0.01 : -0.01, -0.016, 0);
    deltoid.scale.set(0.84, 0.96, 0.92);
    shoulderPivot.add(deltoid);

    const upperArm = new THREE.Mesh(
      this.getLimbGeo(
        'uarm',
        bp.upperArmR * 1.08,
        bp.upperArmR * 1.12,
        bp.forearmR * 1.06,
        0.24,
        -0.015,
        0.22,
      ),
      upperMat,
    );
    shoulderPivot.add(upperArm);

    if (sleeveStyle === 'short') {
      const cuff = new THREE.Mesh(
        this.getLimbGeo('scuff', bp.forearmR * 1.18, bp.forearmR * 1.18, bp.forearmR * 1.15, 0.04, -0.2, 0.2),
        cuffAccentMat,
      );
      shoulderPivot.add(cuff);
    }

    forearmPivot.position.set(0, -0.25, 0);
    shoulderPivot.add(forearmPivot);

    const forearm = new THREE.Mesh(
      this.getLimbGeo('farm', bp.forearmR * 1.08, bp.forearmR * 0.98, bp.forearmR * 0.74, 0.225, 0.0, 0.2),
      forearmMat,
    );
    forearmPivot.add(forearm);

    if (sleeveStyle === 'long') {
      const cuff = new THREE.Mesh(
        this.getLimbGeo('lcuff', bp.forearmR * 0.85, bp.forearmR * 0.85, bp.forearmR * 0.82, 0.036, -0.19, 0.25),
        cuffAccentMat,
      );
      forearmPivot.add(cuff);
    }

    if (hasGymWrap) {
      const wrapMat = this.colorMat(0xd93829, 0.8);
      const wrap = new THREE.Mesh(this.box(bp.forearmR * 1.78, 0.056, bp.forearmR * 1.78), wrapMat);
      wrap.position.set(0, -0.205, 0);
      forearmPivot.add(wrap);
    } else if (hasWatch) {
      const strap = new THREE.Mesh(this.box(bp.forearmR * 1.72, 0.028, bp.forearmR * 1.72), metalMat);
      strap.position.set(0, -0.205, 0);
      forearmPivot.add(strap);
    }

    // Stylized Hand with subtle thumb & tapered fingers
    const hw = bp.forearmR * 1.45;
    const palm = new THREE.Mesh(this.box(hw * 0.82, 0.092, hw * 0.98), skinMat);
    palm.position.set(0, -0.265, 0);
    forearmPivot.add(palm);

    const thumbSide = offsetX < 0 ? 1 : -1;
    const thumb = new THREE.Mesh(this.box(hw * 0.36, 0.052, hw * 0.42), skinMat);
    thumb.position.set(thumbSide * hw * 0.42, -0.245, -hw * 0.32);
    thumb.rotation.x = 0.28;
    forearmPivot.add(thumb);
  }

  private buildStylizedLeg(
    hipPivot: THREE.Group,
    shinPivot: THREE.Group,
    offsetX: number,
    bp: BuildProfile,
    bottomStyle: BottomStyle,
    shoeStyle: ShoeStyle,
    pantsMat: THREE.Material,
    pantsTrimMat: THREE.Material,
    skinMat: THREE.Material,
    sockMat: THREE.Material,
    shoeMat: THREE.Material,
    soleMat: THREE.Material,
    accentMat: THREE.Material,
    hips: THREE.Group,
  ): void {
    hipPivot.position.set(offsetX, -0.02, 0);
    hips.add(hipPivot);

    const shortsMode = bottomStyle === 'shorts';
    const legTopR = bp.thighR * (bottomStyle === 'cargos' ? 1.1 : bottomStyle === 'jeans' ? 1.04 : 1.0);
    const kneeR = bp.calfR * (shortsMode ? 1.02 : 1.12);

    const thigh = new THREE.Mesh(
      this.getLimbGeo('thigh', legTopR * 1.06, legTopR * 0.96, kneeR, 0.4, -0.01, bottomStyle === 'trousers' ? 0.32 : 0.22),
      pantsMat,
    );
    hipPivot.add(thigh);

    if (bottomStyle === 'cargos') {
      const pocket = new THREE.Mesh(this.box(0.036, 0.14, 0.115), pantsTrimMat);
      pocket.position.set(offsetX < 0 ? -legTopR * 0.95 : legTopR * 0.95, -0.21, 0);
      hipPivot.add(pocket);
    } else if (bottomStyle === 'track_pants') {
      const sideStripe = new THREE.Mesh(this.box(0.018, 0.38, 0.035), accentMat);
      sideStripe.position.set(offsetX < 0 ? -legTopR * 0.96 : legTopR * 0.96, -0.2, 0);
      hipPivot.add(sideStripe);
    }

    if (shortsMode) {
      const hem = new THREE.Mesh(this.box(kneeR * 2.15, 0.035, kneeR * 2.15), pantsTrimMat);
      hem.position.set(0, -0.355, 0);
      hipPivot.add(hem);
    }

    shinPivot.position.set(0, -0.4, 0);
    hipPivot.add(shinPivot);

    if (shortsMode) {
      // Exposed calf muscles + athletic socks down into sneaker!
      const calf = new THREE.Mesh(
        this.getLimbGeo('calf', bp.calfR * 0.98, bp.calfR * 1.06, bp.calfR * 0.72, 0.25, 0.0, 0.18),
        skinMat,
      );
      shinPivot.add(calf);
      const sock = new THREE.Mesh(
        this.getLimbGeo('sock', bp.calfR * 0.76, bp.calfR * 0.74, bp.calfR * 0.72, 0.115, -0.245, 0.18),
        sockMat,
      );
      shinPivot.add(sock);
    } else {
      const shin = new THREE.Mesh(
        this.getLimbGeo(
          'shin',
          kneeR * 0.98,
          bp.calfR * 1.15,
          bp.calfR * 0.94,
          0.36,
          0.0,
          bottomStyle === 'trousers' ? 0.32 : 0.22,
        ),
        pantsMat,
      );
      shinPivot.add(shin);

      if (bottomStyle === 'track_pants') {
        const sideStripe = new THREE.Mesh(this.box(0.018, 0.34, 0.035), accentMat);
        sideStripe.position.set(offsetX < 0 ? -bp.calfR * 1.08 : bp.calfR * 1.08, -0.17, 0);
        shinPivot.add(sideStripe);
      }
    }

    // Stylized sculpted shoe + contrast midsole/sole
    const shoe = new THREE.Mesh(this.getShoeGeo(shoeStyle), shoeMat);
    shinPivot.add(shoe);

    const sole = new THREE.Mesh(
      this.getCachedGeo(`sole:${shoeStyle}`, () => new THREE.BoxGeometry(0.148, 0.028, 0.256)),
      soleMat,
    );
    sole.position.set(0, -0.446, -0.042);
    shinPivot.add(sole);

    if (shoeStyle === 'sneakers' || shoeStyle === 'high_tops') {
      const trim = new THREE.Mesh(this.box(0.144, 0.022, 0.08), accentMat);
      trim.position.set(0, -0.39, -0.018);
      shinPivot.add(trim);
    }
  }

  public dispose(): void {
    for (const d of this.trackedDisposables) {
      d.dispose();
    }
    this.trackedDisposables = [];
    this.geos.clear();
    this.mats.clear();
    this.faceAtlases.clear();
  }
}

function resolveDefaultBuild(cfg: NPCAppearanceConfig): BodyBuild {
  if (cfg.specialId === 'sajjad') return 'muscular';
  if (cfg.specialId === 'amir') return 'athletic';
  if (cfg.specialId === 'mersad') return 'slim';
  if (cfg.shirtless || cfg.bulkScale >= 1.18 || cfg.shoulderScale >= 1.24) return 'muscular';
  if (cfg.bulkScale >= 1.1) return 'heavyset';
  if (cfg.shoulderScale >= 1.06) return 'athletic';
  if (cfg.bulkScale <= 0.94) return 'slim';
  return 'average';
}

function resolveDefaultFaceShape(cfg: NPCAppearanceConfig, build: BodyBuild): FaceShape {
  if (cfg.specialId === 'amir') return 'angular';
  if (cfg.specialId === 'mersad') return 'oval';
  if (cfg.specialId === 'sajjad') return 'square';
  if (build === 'heavyset') return 'heavy';
  if (build === 'muscular') return 'square';
  if (build === 'slim') return 'oval';
  return 'round';
}

function resolveDefaultTopStyle(cfg: NPCAppearanceConfig): TopStyle {
  if (cfg.shirtless) return 'shirtless';
  if (cfg.role === 'police') return 'police_uniform';
  if (cfg.specialId === 'mersad') return 'party_shirt';
  if (cfg.jacketColor !== undefined) return 'jacket_open';
  return 'tshirt';
}

function resolveDefaultBottomStyle(cfg: NPCAppearanceConfig): BottomStyle {
  if (cfg.specialId === 'sajjad') return 'shorts';
  if (cfg.role === 'police') return 'trousers';
  return 'jeans';
}
