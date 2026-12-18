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

import type { SkeletalHumanoidRig } from './SkeletalRigBuilder.ts';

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
  skeletal?: SkeletalHumanoidRig;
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

export const BUILD_PRESETS: Record<BodyBuild, BuildProfile> = {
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

export interface HeadProfile {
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

export const HEAD_PROFILES: Record<FaceShape, HeadProfile> = {
  oval: { jawRx: 0.08, jawRz: 0.094, cheekRx: 0.105, cheekRz: 0.116, browRx: 0.108, browRz: 0.12, crownH: 0.298, chinForward: -0.016, squareness: 0.22 },
  square: { jawRx: 0.095, jawRz: 0.102, cheekRx: 0.111, cheekRz: 0.12, browRx: 0.112, browRz: 0.122, crownH: 0.296, chinForward: -0.018, squareness: 0.48 },
  round: { jawRx: 0.094, jawRz: 0.104, cheekRx: 0.116, cheekRz: 0.124, browRx: 0.113, browRz: 0.122, crownH: 0.292, chinForward: -0.012, squareness: 0.14 },
  angular: { jawRx: 0.077, jawRz: 0.092, cheekRx: 0.11, cheekRz: 0.119, browRx: 0.111, browRz: 0.122, crownH: 0.302, chinForward: -0.022, squareness: 0.38 },
  heavy: { jawRx: 0.105, jawRz: 0.112, cheekRx: 0.12, cheekRz: 0.128, browRx: 0.116, browRz: 0.124, crownH: 0.294, chinForward: -0.014, squareness: 0.34 },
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

export interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  offsetX?: number;
  offsetZ?: number;
  squareness?: number;
  sternumIndent?: number;
}

/**
 * Generates an indexed stylized lofted geometry from cross-sectional superellipse rings.
 */
export function createLoftedGeometry(rings: LoftRing[], radialSegs = 14, capBottom = true, capTop = true): THREE.BufferGeometry {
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
    const indent = ring.sternumIndent ?? 0;
    const v = r / Math.max(1, ringCount - 1);

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      // Start at -Z side or full loop around Y axis cleanly
      const theta = u * Math.PI * 2;
      const cs = Math.cos(theta);
      const sn = Math.sin(theta);
      const sx = Math.sign(sn) * Math.pow(Math.abs(sn), 1 - sq * 0.48);
      const sz = Math.sign(cs) * Math.pow(Math.abs(cs), 1 - sq * 0.48);
      const cleftZ = indent > 0 && cs > 0.72 ? indent * Math.pow((cs - 0.72) / 0.28, 1.4) : 0;
      positions.push(ox + sx * ring.rx, ring.y, oz - sz * ring.rz + cleftZ);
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

function sampleHeadRingAtY(hp: HeadProfile, y: number): { rx: number; rz: number; oz: number; sq: number } {
  const headRings = [
    { y: 0.036, rx: hp.jawRx * 0.72, rz: hp.jawRz * 0.74, oz: hp.chinForward * 1.15, sq: hp.squareness },
    { y: 0.078, rx: hp.jawRx, rz: hp.jawRz, oz: hp.chinForward * 0.85, sq: hp.squareness },
    { y: 0.142, rx: hp.cheekRx, rz: hp.cheekRz, oz: -0.008, sq: hp.squareness * 0.78 },
    { y: 0.204, rx: hp.browRx, rz: hp.browRz, oz: -0.012, sq: hp.squareness * 0.68 },
    { y: 0.262, rx: hp.browRx * 0.94, rz: hp.browRz * 0.96, oz: 0.0, sq: 0.22 },
  ];
  for (let i = 0; i < headRings.length - 1; i++) {
    const a = headRings[i];
    const b = headRings[i + 1];
    if (y <= b.y || i === headRings.length - 2) {
      const t = Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y)));
      return {
        rx: THREE.MathUtils.lerp(a.rx, b.rx, t),
        rz: THREE.MathUtils.lerp(a.rz, b.rz, t),
        oz: THREE.MathUtils.lerp(a.oz, b.oz, t),
        sq: THREE.MathUtils.lerp(a.sq, b.sq, t),
      };
    }
  }
  const last = headRings[headRings.length - 1];
  return { rx: last.rx, rz: last.rz, oz: last.oz, sq: last.sq };
}

/**
 * Generates a curved contoured facial overlay mesh hugging the -Z face surface of the sculpted head.
 */
function createFaceOverlayPatchGeometry(shape: FaceShape, expr: FacialExpression): THREE.BufferGeometry {
  const hp = HEAD_PROFILES[shape];
  const cols = 14;
  const rowSpecs: Array<{ y: number; v: number }> = [
    { y: 0.064, v: 0.04 },
    { y: 0.102, v: 0.23 },
    { y: 0.142, v: 0.44 },
    { y: 0.175, v: 0.61 },
    { y: 0.205, v: 0.77 },
    { y: 0.246, v: 0.96 },
  ];
  const rows = rowSpecs.length;
  const exprIdx = EXPRESSION_INDEX[expr];
  const uStart = exprIdx * 0.125;
  const uSpan = 0.125;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const { y, v } = rowSpecs[r];
    const ring = sampleHeadRingAtY(hp, y);
    for (let c = 0; c <= cols; c++) {
      const t = c / cols;
      const theta = (t - 0.5) * Math.PI * 0.7;
      const cs = Math.cos(theta);
      const sn = Math.sin(theta);
      const sx = Math.sign(sn) * Math.pow(Math.abs(sn), 1 - ring.sq * 0.48);
      const sz = Math.sign(cs) * Math.pow(Math.abs(cs), 1 - ring.sq * 0.48);
      const px = sx * (ring.rx + 0.0022);
      const pz = ring.oz - sz * (ring.rz + 0.0026);
      positions.push(px, y, pz);
      uvs.push(uStart + t * uSpan, v);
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
  ctx.save();
  ctx.translate(tileX, 0);
  ctx.scale(2, 2);
  const cx = 64;
  const shadowSkin = mixHex(opts.skinColor, 0x2b140d, 0.34);
  const blushSkin = mixHex(opts.skinColor, 0xb85848, 0.22);
  const browTint = mixHex(opts.skinColor, 0x3b1e14, 0.24);
  const lipMain = mixHex(opts.skinColor, 0x7c362e, 0.54);
  const lipHighlight = mixHex(opts.skinColor, 0xb8685c, 0.4);
  const lipShade = mixHex(opts.skinColor, 0x381512, 0.72);
  const hairHex = `#${new THREE.Color(opts.hairColor).getHexString()}`;
  const matureHairHex = opts.age === 'mature' ? mixHex(opts.hairColor, 0xa8aab2, 0.35) : hairHex;
  const irisHex = IRIS_HEX[opts.irisTone];

  // Soft stylized facial structure shading (subtle eye-socket shadow + warm cheek glow)
  for (const side of [-1, 1]) {
    const socketGrad = ctx.createRadialGradient(cx + side * 20, 48, 2, cx + side * 20, 48, 16);
    socketGrad.addColorStop(0, 'rgba(35, 16, 10, 0.20)');
    socketGrad.addColorStop(1, 'rgba(35, 16, 10, 0)');
    ctx.fillStyle = socketGrad;
    ctx.fillRect(cx + side * 20 - 16, 32, 32, 30);

    const cheekGrad = ctx.createRadialGradient(cx + side * 26, 68, 2, cx + side * 26, 68, 16);
    cheekGrad.addColorStop(0, `${blushSkin}44`);
    cheekGrad.addColorStop(1, `${blushSkin}00`);
    ctx.fillStyle = cheekGrad;
    ctx.fillRect(cx + side * 26 - 16, 52, 32, 30);
  }

  // Subtle philtrum + chin crease contour
  ctx.strokeStyle = `${browTint}55`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 2.5, 72);
  ctx.lineTo(cx - 2, 82);
  ctx.moveTo(cx + 2.5, 72);
  ctx.lineTo(cx + 2, 82);
  ctx.stroke();

  if (opts.age === 'mature') {
    ctx.strokeStyle = shadowSkin;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 18, 22);
    ctx.lineTo(cx + 18, 22);
    ctx.moveTo(cx - 14, 17);
    ctx.lineTo(cx + 14, 17);
    ctx.moveTo(cx - 14, 67);
    ctx.lineTo(cx - 21, 86);
    ctx.moveTo(cx + 14, 67);
    ctx.lineTo(cx + 21, 86);
    ctx.stroke();
  }

  // Facial hair under nose/around jaw
  if (opts.facialHair === 'stubble') {
    const softTone = mixHex(opts.skinColor, opts.hairColor, 0.16);
    const midTone = mixHex(opts.skinColor, opts.hairColor, 0.25);
    for (let sy = 75; sy <= 119; sy += 1.5) {
      for (let sx = -32; sx <= 32; sx += 1.5) {
        const ax = Math.abs(sx);
        if (sy < 83) {
          if (sy > 80 || ax > 16 || (sy < 77 && ax < 6)) continue;
        } else {
          if (ax < 14 && sy < 95) continue;
          if (sy > 106 && ax > 27 - (sy - 106) * 0.65) continue;
          if (ax > 29) continue;
        }
        const h = ((Math.round(sx * 2) * 73 + Math.round(sy * 2) * 139) & 0x7fffffff) % 11;
        if (h < 5) continue;
        ctx.fillStyle = h >= 9 ? midTone : softTone;
        ctx.fillRect(cx + sx, sy, 0.9, 0.9);
      }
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
    ctx.beginPath();
    ctx.moveTo(cx - 16, 77);
    ctx.quadraticCurveTo(cx, 74, cx + 16, 77);
    ctx.lineTo(cx + 17, 108);
    ctx.quadraticCurveTo(cx, 121, cx - 17, 108);
    ctx.closePath();
    ctx.moveTo(cx - 11, 82);
    ctx.lineTo(cx - 11, 99);
    ctx.quadraticCurveTo(cx, 103, cx + 11, 99);
    ctx.lineTo(cx + 11, 82);
    ctx.closePath();
    ctx.fill('evenodd');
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

  // Stylized Eyes (cx ± 19, py ~ 49)
  const eyeY = expr === 'surprised' ? 47 : 49;
  const eyeH = expr === 'surprised' ? 11.5 : expr === 'angry' ? 7.2 : opts.eyeShapeIdx === 1 ? 8.2 : 9.8;
  const eyeW = opts.eyeShapeIdx === 2 ? 15.2 : 14.2;

  for (const side of [-1, 1]) {
    const ex = cx + side * 19.5;
    // Soft lower eyelid crease
    ctx.strokeStyle = shadowSkin;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(ex - eyeW * 0.42, eyeY + eyeH * 0.56);
    ctx.quadraticCurveTo(ex, eyeY + eyeH * 0.72, ex + eyeW * 0.42, eyeY + eyeH * 0.56);
    ctx.stroke();

    // Sclera white with subtle upper lid shadow
    ctx.fillStyle = '#f3efe8';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeW * 0.5, eyeH * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Clip iris inside eye opening so angry/squint looks natural!
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeW * 0.5, eyeH * 0.5, 0, 0, Math.PI * 2);
    ctx.clip();

    const irisR = expr === 'surprised' ? 3.8 : 4.5;
    ctx.fillStyle = irisHex;
    ctx.beginPath();
    ctx.arc(ex, eyeY, irisR, 0, Math.PI * 2);
    ctx.fill();

    // Limbal ring
    ctx.strokeStyle = '#120e0c';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Pupil
    const pupilR = expr === 'surprised' ? 1.7 : 2.3;
    ctx.fillStyle = '#0f1014';
    ctx.beginPath();
    ctx.arc(ex, eyeY, pupilR, 0, Math.PI * 2);
    ctx.fill();

    // Crisp dual eye catchlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 1.4, eyeY - 1.5, 1.0, 0, Math.PI * 2);
    ctx.arc(ex + 1.2, eyeY + 1.1, 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp upper eyelid outline (GTA San Andreas DE / stylized hero aesthetic)
    ctx.strokeStyle = '#171210';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - eyeW * 0.56, eyeY + (expr === 'angry' ? 1.2 : 0.3));
    ctx.quadraticCurveTo(ex, eyeY - eyeH * 0.66, ex + eyeW * 0.56, eyeY + (expr === 'angry' ? 1.2 : 0.3));
    ctx.stroke();
  }

  // Eyebrows tailored cleanly per expression
  ctx.strokeStyle = matureHairHex;
  ctx.lineWidth = opts.eyeShapeIdx === 1 ? 4.1 : 3.3;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const bx = cx + side * 19.5;
    let yInner = 34.5;
    let yOuter = 36;
    if (expr === 'happy') {
      yInner = 31.5;
      yOuter = 34;
    } else if (expr === 'angry') {
      yInner = 39;
      yOuter = 31.5;
    } else if (expr === 'surprised') {
      yInner = 27.5;
      yOuter = 30.5;
    } else if (expr === 'confused') {
      yInner = side === -1 ? 37 : 29.5;
      yOuter = side === -1 ? 36 : 33.5;
    }
    ctx.beginPath();
    ctx.moveTo(bx - side * 8.5, yInner);
    ctx.quadraticCurveTo(bx, Math.min(yInner, yOuter) - 2.2, bx + side * 9.5, yOuter);
    ctx.stroke();
  }

  // Hairline temples & soft nostrils under 3D nose tip
  ctx.fillStyle = matureHairHex;
  ctx.beginPath();
  ctx.moveTo(cx - 46, 0);
  ctx.lineTo(cx - 42, 16);
  ctx.quadraticCurveTo(cx - 28, 7, cx, 9.5);
  ctx.quadraticCurveTo(cx + 28, 7, cx + 42, 16);
  ctx.lineTo(cx + 46, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = shadowSkin;
  ctx.beginPath();
  ctx.ellipse(cx - 4.5, 69, 2.2, 1.5, -0.2, 0, Math.PI * 2);
  ctx.ellipse(cx + 4.5, 69, 2.2, 1.5, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Expressive Mouth & Lips with Cupid's bow + lower lip highlight
  if (expr === 'happy') {
    ctx.fillStyle = '#f2efe6';
    ctx.beginPath();
    ctx.moveTo(cx - 14.5, 86);
    ctx.quadraticCurveTo(cx, 87.5, cx + 14.5, 86);
    ctx.quadraticCurveTo(cx, 99, cx - 14.5, 86);
    ctx.fill();
    ctx.strokeStyle = lipShade;
    ctx.lineWidth = 2.0;
    ctx.stroke();
  } else if (expr === 'angry') {
    ctx.fillStyle = '#ede8dc';
    ctx.fillRect(cx - 12, 87, 24, 4.5);
    ctx.strokeStyle = lipShade;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - 14, 93);
    ctx.quadraticCurveTo(cx, 85, cx + 14, 93);
    ctx.stroke();
  } else if (expr === 'confused') {
    ctx.strokeStyle = lipShade;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - 11, 91);
    ctx.quadraticCurveTo(cx, 89, cx + 12, 85);
    ctx.stroke();
  } else if (expr === 'surprised') {
    ctx.fillStyle = '#2b1315';
    ctx.beginPath();
    ctx.ellipse(cx, 91, 7.5, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = lipMain;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else {
    // Upper lip (Cupid's bow)
    ctx.fillStyle = lipMain;
    ctx.beginPath();
    ctx.moveTo(cx - 13, 88);
    ctx.quadraticCurveTo(cx - 5, 84.5, cx, 86.2);
    ctx.quadraticCurveTo(cx + 5, 84.5, cx + 13, 88);
    ctx.quadraticCurveTo(cx, 89.2, cx - 13, 88);
    ctx.fill();
    // Lower lip fuller highlight
    ctx.fillStyle = lipHighlight;
    ctx.beginPath();
    ctx.moveTo(cx - 10.5, 88.4);
    ctx.quadraticCurveTo(cx, 94.6, cx + 10.5, 88.4);
    ctx.closePath();
    ctx.fill();
    // Mouth crease line
    ctx.strokeStyle = lipShade;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(cx - 13, 88);
    ctx.quadraticCurveTo(cx, 89.0, cx + 13, 88);
    ctx.stroke();
  }
  ctx.restore();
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
      roughness: 0.58,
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

  public colorMat(color: number, roughness = 0.66, metalness = 0.08): THREE.MeshStandardMaterial {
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
    canvas.width = 2048;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 2048, 256);

    const exprs: FacialExpression[] = ['neutral', 'happy', 'angry', 'confused', 'surprised'];
    for (let i = 0; i < exprs.length; i++) {
      drawStylizedFaceTile(ctx, i * 256, exprs[i], opts);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.38,
      transparent: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      roughness: 0.54,
      metalness: 0.03,
      side: THREE.FrontSide,
    });

    this.faceAtlases.set(key, { tex, mat });
    this.trackedDisposables.push(tex, mat);
    return mat;
  }

  public getHeadGeo(shape: FaceShape): THREE.BufferGeometry {
    return this.getCachedGeo(`head2:${shape}`, () => {
      const hp = HEAD_PROFILES[shape];
      return createLoftedGeometry(
        [
          { y: 0.036, rx: hp.jawRx * 0.72, rz: hp.jawRz * 0.74, offsetZ: hp.chinForward * 1.15, squareness: hp.squareness },
          { y: 0.078, rx: hp.jawRx, rz: hp.jawRz, offsetZ: hp.chinForward * 0.85, squareness: hp.squareness },
          { y: 0.142, rx: hp.cheekRx, rz: hp.cheekRz, offsetZ: -0.008, squareness: hp.squareness * 0.78 },
          { y: 0.204, rx: hp.browRx, rz: hp.browRz, offsetZ: -0.012, squareness: hp.squareness * 0.68 },
          { y: 0.262, rx: hp.browRx * 0.94, rz: hp.browRz * 0.96, offsetZ: 0.0, squareness: 0.22 },
          { y: hp.crownH, rx: hp.browRx * 0.62, rz: hp.browRz * 0.65, offsetZ: 0.008, squareness: 0.15 },
        ],
        20,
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
    const topRingCleft = build === 'muscular' && f <= 1.01 ? 0.014 : 0;
    const pecPush = build === 'muscular' && f <= 1.01 ? -0.016 : 0;
    return createLoftedGeometry(
      [
        { y: 0.01, rx: (p.waistW * 0.52) * f, rz: (p.waistD * 0.52) * f, offsetZ: p.bellyBiasZ * 0.7, squareness: 0.42 },
        { y: 0.13, rx: (p.waistW * 0.5) * f, rz: (p.waistD * 0.54) * f, offsetZ: p.bellyBiasZ, squareness: 0.42 },
        { y: 0.28, rx: (p.chestW * 0.52) * f, rz: (p.chestD * 0.55) * f, offsetZ: p.bellyBiasZ * 0.4 + pecPush, squareness: 0.48 },
        { y: 0.41, rx: (p.shoulderW * 0.51) * f, rz: (p.chestD * 0.54) * f, offsetZ: pecPush * 0.85, squareness: 0.5, sternumIndent: topRingCleft },
        { y: 0.485, rx: (p.shoulderW * 0.44) * f, rz: (p.chestD * 0.42) * f, offsetZ: 0.005, squareness: 0.4 },
      ],
      16,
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
      // Cleanly wrapped singlet body covering full ribs/chest up to upper sternum leaving shoulders bare
      const pecPush = build === 'muscular' ? -0.016 : 0;
      const tank = new THREE.Mesh(
        this.getCachedGeo(`tank:${build}:${extraSh.toFixed(2)}`, () =>
          createLoftedGeometry(
            [
              { y: 0.012, rx: bp.waistW * 0.545 * extraSh, rz: bp.waistD * 0.55, offsetZ: bp.bellyBiasZ * 0.7, squareness: 0.42 },
              { y: 0.14, rx: bp.waistW * 0.53 * extraSh, rz: bp.waistD * 0.57, offsetZ: bp.bellyBiasZ, squareness: 0.42 },
              { y: 0.28, rx: bp.chestW * 0.545 * extraSh, rz: bp.chestD * 0.585, offsetZ: bp.bellyBiasZ * 0.4 + pecPush, squareness: 0.48 },
              { y: 0.4, rx: bp.shoulderW * 0.49 * extraSh, rz: bp.chestD * 0.57, offsetZ: pecPush * 0.85, squareness: 0.46 },
              { y: 0.445, rx: bp.shoulderW * 0.42 * extraSh, rz: bp.chestD * 0.51, offsetZ: pecPush * 0.4, squareness: 0.42 },
            ],
            12,
          ),
        ),
        shirtMat,
      );
      tank.castShadow = true;
      torsoPivot.add(tank);
    } else if (topStyle === 'shirtless') {
      // Clean trapezius neckline transition matching bare muscular deltoids without chest clutter
      const pecPush = build === 'muscular' ? -0.016 : 0;
      for (const s of [-1, 1]) {
        const trap = new THREE.Mesh(
          this.getCachedGeo(`trap:${build}:${s}`, () =>
            createLoftedGeometry(
              [
                { y: 0.0, rx: bp.shoulderW * 0.14, rz: bp.chestD * 0.24, squareness: 0.24 },
                { y: 0.036, rx: bp.neckR * 0.85, rz: bp.chestD * 0.18, squareness: 0.2 },
              ],
              8,
            ),
          ),
          skinMat,
        );
        trap.position.set(s * bp.shoulderW * 0.18 * extraSh, 0.456, pecPush * 0.15 + 0.01);
        trap.rotation.z = -s * 0.42;
        torsoPivot.add(trap);
      }
    }

    // Layered outer garments
    if (topStyle === 'jacket_open' || topStyle === 'party_shirt') {
      const coatMat = jacketMat ?? accentMat;
      const lapelColor = jacketTrimMat ?? coatMat;
      // Contoured outer jacket wrapping curved shoulders & clavicles so inner shirt never peeks through
      const jacketBackLoft = new THREE.Mesh(
        this.getCachedGeo(`jktwrap:${build}`, () =>
          createLoftedGeometry(
            [
              { y: 0.01, rx: bp.waistW * 0.545, rz: bp.waistD * 0.56, offsetZ: bp.bellyBiasZ * 0.7 + 0.014, squareness: 0.44 },
              { y: 0.14, rx: bp.waistW * 0.535, rz: bp.waistD * 0.57, offsetZ: bp.bellyBiasZ + 0.014, squareness: 0.44 },
              { y: 0.3, rx: bp.chestW * 0.555, rz: bp.chestD * 0.575, offsetZ: bp.bellyBiasZ * 0.4 + 0.012, squareness: 0.48 },
              { y: 0.42, rx: bp.shoulderW * 0.535, rz: bp.chestD * 0.565, offsetZ: 0.008, squareness: 0.46 },
              { y: 0.492, rx: bp.shoulderW * 0.485, rz: bp.chestD * 0.47, offsetZ: 0.004, squareness: 0.4 },
            ],
            12,
          ),
        ),
        coatMat,
      );
      jacketBackLoft.scale.x = extraSh;
      jacketBackLoft.castShadow = true;
      torsoPivot.add(jacketBackLoft);

      for (const s of [-1, 1]) {
        const frontPanel = new THREE.Mesh(
          this.box(bp.chestW * 0.28 * extraSh, 0.4, bp.chestD * 0.36),
          coatMat,
        );
        frontPanel.position.set(s * bp.chestW * 0.35 * extraSh, 0.23, -bp.chestD * 0.31);
        frontPanel.rotation.x = 0.08;
        frontPanel.castShadow = true;
        torsoPivot.add(frontPanel);

        if (topStyle === 'jacket_open') {
          // Subtle slim lapel strip tucked flush along chest slope (no tall spikes)
          const lapel = new THREE.Mesh(
            this.box(bp.chestW * 0.08 * extraSh, 0.115, 0.018),
            lapelColor,
          );
          lapel.position.set(s * bp.chestW * 0.19 * extraSh, 0.358, -bp.chestD * 0.485);
          lapel.rotation.set(0.24, 0, -s * 0.24);
          torsoPivot.add(lapel);
        }
      }

      // Collar stand hugging neck base & covering inner shoulder corners
      const collar = new THREE.Mesh(
        this.getCachedGeo(`jktcol:${build}`, () =>
          createLoftedGeometry(
            [
              { y: 0.462, rx: bp.neckR * 1.66, rz: bp.neckR * 1.54, offsetZ: 0.008, squareness: 0.22 },
              { y: 0.512, rx: bp.neckR * 1.48, rz: bp.neckR * 1.38, offsetZ: 0.012, squareness: 0.2 },
            ],
            10,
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
        this.box(bp.shoulderW * 0.52, 0.12, 0.14),
        jacketMat ?? shirtMat,
      );
      hoodDrape.position.set(0, 0.49, 0.075);
      hoodDrape.rotation.x = 0.28;
      torsoPivot.add(hoodDrape);

      for (const s of [-1, 1]) {
        const stringCord = new THREE.Mesh(this.box(0.012, 0.13, 0.014), sockMat);
        stringCord.position.set(s * 0.045, 0.39, -bp.chestD * 0.51);
        stringCord.rotation.x = 0.15;
        torsoPivot.add(stringCord);
      }
    } else if (topStyle === 'letterman') {
      const collarRib = new THREE.Mesh(
        this.getCachedGeo(`letcol:${build}`, () =>
          createLoftedGeometry(
            [
              { y: 0.464, rx: bp.neckR * 1.62, rz: bp.neckR * 1.48, offsetZ: 0.006, squareness: 0.2 },
              { y: 0.502, rx: bp.neckR * 1.45, rz: bp.neckR * 1.32, offsetZ: 0.008, squareness: 0.2 },
            ],
            10,
          ),
        ),
        accentMat,
      );
      torsoPivot.add(collarRib);

      const hemRib = new THREE.Mesh(
        this.getCachedGeo(`lethem:${build}`, () =>
          createLoftedGeometry(
            [
              { y: 0.012, rx: bp.waistW * 0.54, rz: bp.waistD * 0.54, offsetZ: bp.bellyBiasZ * 0.7, squareness: 0.42 },
              { y: 0.056, rx: bp.waistW * 0.545, rz: bp.waistD * 0.55, offsetZ: bp.bellyBiasZ * 0.7, squareness: 0.42 },
            ],
            12,
          ),
        ),
        accentMat,
      );
      torsoPivot.add(hemRib);

      const stripe = new THREE.Mesh(this.box(0.022, 0.36, 0.016), sockMat);
      stripe.position.set(0, 0.245, -bp.chestD * 0.518);
      stripe.rotation.x = 0.16;
      torsoPivot.add(stripe);

      const patch = new THREE.Mesh(this.box(0.07, 0.08, 0.018), accentMat);
      patch.position.set(bp.chestW * 0.22, 0.34, -bp.chestD * 0.52);
      patch.rotation.x = 0.12;
      torsoPivot.add(patch);
    } else if (topStyle === 'dress_shirt') {
      const collarMat = jacketMat ?? this.colorMat(lightenHex(cfg.shirtColor, 0.18), 0.78);
      const placketMat = this.colorMat(darkenHex(cfg.shirtColor, 0.14), 0.8);
      const neckCollarBand = new THREE.Mesh(
        this.getCachedGeo(`dscol:${build}`, () =>
          createLoftedGeometry(
            [
              { y: 0.464, rx: bp.neckR * 1.56, rz: bp.neckR * 1.44, offsetZ: 0.006, squareness: 0.2 },
              { y: 0.502, rx: bp.neckR * 1.42, rz: bp.neckR * 1.32, offsetZ: 0.008, squareness: 0.2 },
            ],
            10,
          ),
        ),
        collarMat,
      );
      torsoPivot.add(neckCollarBand);

      const placket = new THREE.Mesh(this.box(0.022, 0.36, 0.014), placketMat);
      placket.position.set(0, 0.25, -bp.chestD * 0.548);
      placket.rotation.x = 0.13;
      torsoPivot.add(placket);
      for (const s of [-1, 1]) {
        const point = new THREE.Mesh(this.box(0.044, 0.036, 0.018), collarMat);
        point.position.set(s * 0.04, 0.462, -bp.chestD * 0.462);
        point.rotation.set(0.24, 0, s * 0.38);
        torsoPivot.add(point);
      }
      if (cfg.tieColor !== undefined) {
        const tieMat = this.colorMat(cfg.tieColor, 0.62, 0.12);
        const knot = new THREE.Mesh(this.box(0.038, 0.036, 0.022), tieMat);
        knot.position.set(0, 0.448, -bp.chestD * 0.49);
        knot.rotation.x = 0.2;
        torsoPivot.add(knot);
        const tie = new THREE.Mesh(this.box(0.034, 0.29, 0.018), tieMat);
        tie.position.set(0, 0.295, -bp.chestD * 0.552);
        tie.rotation.x = 0.14;
        torsoPivot.add(tie);
      }
    } else if (topStyle === 'work_vest') {
      const vestMat = this.colorMat(cfg.jacketColor ?? 0xd87a1a, 0.78, 0.05);
      const stripeMat = this.colorMat(0xdce657, 0.5, 0.12);
      const vest = new THREE.Mesh(
        this.getCachedGeo(`vest:${build}`, () =>
          createLoftedGeometry(
            [
              { y: 0.055, rx: bp.waistW * 0.56, rz: bp.waistD * 0.59, offsetZ: bp.bellyBiasZ * 0.9, squareness: 0.44 },
              { y: 0.14, rx: bp.waistW * 0.545, rz: bp.waistD * 0.59, offsetZ: bp.bellyBiasZ, squareness: 0.44 },
              { y: 0.28, rx: bp.chestW * 0.565, rz: bp.chestD * 0.6, offsetZ: bp.bellyBiasZ * 0.42, squareness: 0.48 },
              { y: 0.42, rx: bp.shoulderW * 0.535, rz: bp.chestD * 0.58, offsetZ: 0.0, squareness: 0.48 },
            ],
            12,
          ),
        ),
        vestMat,
      );
      vest.castShadow = true;
      torsoPivot.add(vest);

      for (const y of [0.16, 0.29]) {
        const band = new THREE.Mesh(
          this.getCachedGeo(`vband:${build}:${y}`, () => {
            const t = (y - 0.14) / (0.28 - 0.14);
            const rx = THREE.MathUtils.lerp(bp.waistW * 0.56, bp.chestW * 0.58, Math.max(0, Math.min(1, t)));
            const rz = THREE.MathUtils.lerp(bp.waistD * 0.605, bp.chestD * 0.615, Math.max(0, Math.min(1, t)));
            const oz = bp.bellyBiasZ * THREE.MathUtils.lerp(1.0, 0.4, Math.max(0, Math.min(1, t)));
            return createLoftedGeometry(
              [
                { y: y - 0.018, rx, rz, offsetZ: oz, squareness: 0.46 },
                { y: y + 0.018, rx, rz, offsetZ: oz, squareness: 0.46 },
              ],
              12,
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
      const chainR = bp.neckR * (cfg.shirtless ? 1.46 : 1.38);
      const chain = new THREE.Mesh(
        this.getCachedGeo(`chain:${chainR.toFixed(3)}`, () => new THREE.TorusGeometry(chainR, 0.008, 6, 16)),
        chainMat,
      );
      chain.rotation.x = Math.PI * 0.47;
      chain.position.set(0, cfg.shirtless ? 0.486 : 0.498, cfg.shirtless ? -0.014 : 0.002);
      torsoPivot.add(chain);

      if (cfg.specialId === 'sajjad') {
        const dropStrap = new THREE.Mesh(this.box(0.016, 0.072, 0.012), goldMat);
        dropStrap.position.set(0, 0.435, -bp.chestD * 0.49);
        dropStrap.rotation.x = 0.22;
        torsoPivot.add(dropStrap);
        const medallion = new THREE.Mesh(
          this.getCachedGeo('medallion', () => new THREE.CylinderGeometry(0.024, 0.024, 0.014, 10)),
          goldMat,
        );
        medallion.rotation.x = Math.PI * 0.5 + 0.16;
        medallion.position.set(0, 0.39, -bp.chestD * 0.525);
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
    neck.rotation.x = -0.06; // Natural forward cervical angle
    headPivot.add(neck);

    const headMesh = new THREE.Mesh(this.getHeadGeo(faceShape), skinMat);
    headMesh.castShadow = true;
    headPivot.add(headMesh);

    const hp = HEAD_PROFILES[faceShape];
    // Sculpted Tapered Ears
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(
        this.getCachedGeo(`ear:${s}`, () =>
          createLoftedGeometry(
            [
              { y: -0.028, rx: 0.011, rz: 0.016, squareness: 0.2 },
              { y: 0.0, rx: 0.015, rz: 0.022, squareness: 0.2 },
              { y: 0.03, rx: 0.013, rz: 0.02, offsetZ: 0.004, squareness: 0.2 },
            ],
            6,
          ),
        ),
        skinMat,
      );
      ear.position.set(s * (hp.cheekRx + 0.008), 0.194, 0.008);
      ear.rotation.y = s * 0.28;
      headPivot.add(ear);
      const earHollow = new THREE.Mesh(this.box(0.008, 0.034, 0.018), darkSkinMat);
      earHollow.position.set(s * (hp.cheekRx + 0.017), 0.194, 0.007);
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
      const cushionMat = this.colorMat(0x1b1d22, 0.78, 0.06);
      const archR = hp.cheekRx + 0.022;
      const band = new THREE.Mesh(
        this.getCachedGeo(`hband:${archR.toFixed(3)}`, () => new THREE.TorusGeometry(archR, 0.014, 6, 16, Math.PI)),
        hpMat,
      );
      band.position.set(0, 0.228, 0.01);
      headPivot.add(band);
      for (const s of [-1, 1]) {
        const cup = new THREE.Mesh(
          this.getCachedGeo('hcup', () => new THREE.CylinderGeometry(0.042, 0.042, 0.028, 16)),
          hpMat,
        );
        cup.rotation.z = Math.PI * 0.5;
        cup.position.set(s * (hp.cheekRx + 0.022), 0.195, 0.01);
        headPivot.add(cup);
        const pad = new THREE.Mesh(
          this.getCachedGeo('hpad', () => new THREE.CylinderGeometry(0.036, 0.036, 0.014, 10)),
          cushionMat,
        );
        pad.rotation.z = Math.PI * 0.5;
        pad.position.set(s * (hp.cheekRx + 0.01), 0.195, 0.01);
        headPivot.add(pad);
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
          this.getCachedGeo(`hair2:buzz:${hp.crownH}`, () =>
            createLoftedGeometry(
              [
                { y: 0.218, rx: hp.browRx * 1.0, rz: hp.browRz * 1.0, offsetZ: 0.003, squareness: 0.25 },
                { y: 0.265, rx: hp.browRx * 0.96, rz: hp.browRz * 0.96, offsetZ: 0.005, squareness: 0.22 },
                { y: hp.crownH + 0.01, rx: hp.browRx * 0.65, rz: hp.browRz * 0.68, offsetZ: 0.008, squareness: 0.16 },
              ],
              14,
            ),
          ),
          hairMat,
        );
        headPivot.add(cap);
      } else {
        // Contoured nape hair sweeping smoothly around the back skull with zero square edges
        const backHair = new THREE.Mesh(
          this.getCachedGeo(`hair2:nape:${hp.browRx.toFixed(3)}`, () =>
            createLoftedGeometry(
              [
                { y: 0.14, rx: hp.jawRx * 0.88, rz: hp.jawRz * 0.62, offsetZ: hp.browRz * 0.45, squareness: 0.22 },
                { y: 0.198, rx: hp.browRx * 0.97, rz: hp.browRz * 0.68, offsetZ: hp.browRz * 0.42, squareness: 0.24 },
                { y: 0.256, rx: hp.browRx * 1.02, rz: hp.browRz * 0.72, offsetZ: hp.browRz * 0.35, squareness: 0.25 },
              ],
              14,
            ),
          ),
          hairMat,
        );
        headPivot.add(backHair);

        const crown = new THREE.Mesh(
          this.getCachedGeo(`hair2:crown:${hp.crownH}:${hp.browRx.toFixed(3)}`, () =>
            createLoftedGeometry(
              [
                { y: 0.228, rx: hp.browRx * 1.05, rz: hp.browRz * 1.05, offsetZ: -0.006, squareness: 0.26 },
                { y: 0.268, rx: hp.browRx * 1.06, rz: hp.browRz * 1.06, offsetZ: 0.002, squareness: 0.24 },
                { y: hp.crownH + 0.022, rx: hp.browRx * 0.75, rz: hp.browRz * 0.78, offsetZ: 0.006, squareness: 0.18 },
              ],
              14,
            ),
          ),
          hairMat,
        );
        crown.castShadow = true;
        headPivot.add(crown);

        if (hairStyle === 'pompadour' && hatStyle === 'none') {
          const wave = new THREE.Mesh(
            this.getCachedGeo(`pomp2:${hp.browRx.toFixed(3)}`, () =>
              createLoftedGeometry(
                [
                  { y: 0.278, rx: hp.browRx * 0.94, rz: hp.browRz * 1.0, offsetZ: -0.015, squareness: 0.32 },
                  { y: 0.328, rx: hp.browRx * 0.86, rz: hp.browRz * 1.02, offsetZ: -0.036, squareness: 0.28 },
                  { y: 0.368, rx: hp.browRx * 0.62, rz: hp.browRz * 0.78, offsetZ: -0.052, squareness: 0.22 },
                ],
                14,
              ),
            ),
            hairMat,
          );
          wave.castShadow = true;
          headPivot.add(wave);
          for (const s of [-1, 1]) {
            const burn = new THREE.Mesh(this.box(0.016, 0.072, 0.024), hairMat);
            burn.position.set(s * (hp.cheekRx + 0.001), 0.19, -0.012);
            headPivot.add(burn);
          }
        } else if (hairStyle === 'spiky_club' && hatStyle === 'none') {
          const sweptCrest = new THREE.Mesh(
            this.getCachedGeo(`spiky2:${hp.browRx.toFixed(3)}`, () =>
              createLoftedGeometry(
                [
                  { y: 0.258, rx: hp.browRx * 0.96, rz: hp.browRz * 1.0, offsetZ: -0.008, squareness: 0.32 },
                  { y: 0.308, rx: hp.browRx * 0.84, rz: hp.browRz * 0.96, offsetZ: -0.02, squareness: 0.36 },
                  { y: 0.352, rx: hp.browRx * 0.56, rz: hp.browRz * 0.8, offsetZ: -0.034, squareness: 0.3 },
                  { y: 0.376, rx: hp.browRx * 0.32, rz: hp.browRz * 0.54, offsetZ: -0.038, squareness: 0.22 },
                ],
                12,
              ),
            ),
            hairMat,
          );
          sweptCrest.castShadow = true;
          headPivot.add(sweptCrest);
          const lockAngles: Array<[number, number, number, number, number]> = [
            [-0.04, 0.334, -0.052, -0.45, 0.24],
            [0.0, 0.352, -0.064, -0.52, -0.04],
            [0.04, 0.334, -0.048, -0.42, -0.24],
            [-0.062, 0.312, -0.018, -0.25, 0.42],
            [0.062, 0.312, -0.018, -0.25, -0.42],
          ];
          for (const [x, y, z, rx, rz] of lockAngles) {
            const lock = new THREE.Mesh(
              this.getCachedGeo('spikelock', () => new THREE.ConeGeometry(0.026, 0.088, 6)),
              hairMat,
            );
            lock.position.set(x, y, z);
            lock.rotation.set(rx, 0, rz);
            headPivot.add(lock);
          }
        } else if (hairStyle === 'slick_undercut') {
          const ridge = new THREE.Mesh(
            this.getCachedGeo(`undercut2:${hp.browRx.toFixed(3)}`, () =>
              createLoftedGeometry(
                [
                  { y: 0.276, rx: hp.browRx * 0.84, rz: hp.browRz * 0.96, offsetZ: -0.008, squareness: 0.36 },
                  { y: 0.322, rx: hp.browRx * 0.76, rz: hp.browRz * 0.94, offsetZ: -0.012, squareness: 0.32 },
                  { y: 0.354, rx: hp.browRx * 0.54, rz: hp.browRz * 0.72, offsetZ: -0.008, squareness: 0.24 },
                ],
                12,
              ),
            ),
            hairMat,
          );
          ridge.castShadow = true;
          headPivot.add(ridge);
          for (const s of [-1, 1]) {
            const burn = new THREE.Mesh(this.box(0.016, 0.072, 0.026), hairMat);
            burn.position.set(s * (hp.cheekRx + 0.001), 0.188, -0.014);
            headPivot.add(burn);
          }
        } else if (hairStyle === 'fade_short') {
          const flatTop = new THREE.Mesh(
            this.getCachedGeo(`fade2:${hp.browRx.toFixed(3)}`, () =>
              createLoftedGeometry(
                [
                  { y: 0.268, rx: hp.browRx * 0.98, rz: hp.browRz * 0.98, offsetZ: -0.006, squareness: 0.28 },
                  { y: 0.312, rx: hp.browRx * 0.92, rz: hp.browRz * 0.96, offsetZ: -0.01, squareness: 0.28 },
                  { y: 0.336, rx: hp.browRx * 0.76, rz: hp.browRz * 0.8, offsetZ: -0.008, squareness: 0.22 },
                ],
                14,
              ),
            ),
            hairMat,
          );
          flatTop.castShadow = true;
          headPivot.add(flatTop);
          for (const s of [-1, 1]) {
            const taper = new THREE.Mesh(this.box(0.014, 0.056, 0.022), hairMat);
            taper.position.set(s * (hp.cheekRx + 0.001), 0.198, -0.01);
            headPivot.add(taper);
          }
        } else if (hairStyle === 'curly_afro') {
          if (hatStyle === 'none') {
            const puffs: Array<[number, number, number, number]> = [
              [0, 0.305, 0.01, 0.135],
              [-0.075, 0.285, -0.02, 0.095],
              [0.075, 0.285, -0.02, 0.095],
              [0, 0.28, 0.07, 0.1],
              [-0.07, 0.285, 0.055, 0.09],
              [0.07, 0.285, 0.055, 0.09],
            ];
            for (const [x, y, z, r] of puffs) {
              const puff = new THREE.Mesh(
                this.getCachedGeo(`afro2:${r}`, () => new THREE.IcosahedronGeometry(r, 1)),
                hairMat,
              );
              puff.position.set(x, y, z);
              headPivot.add(puff);
            }
          } else {
            const rimCurls = new THREE.Mesh(
              this.getCachedGeo(`afrorim2:${hp.browRx.toFixed(3)}`, () =>
                createLoftedGeometry(
                  [
                    { y: 0.19, rx: hp.cheekRx * 1.12, rz: hp.cheekRz * 0.95, offsetZ: 0.024, squareness: 0.16 },
                    { y: 0.242, rx: hp.browRx * 1.18, rz: hp.browRz * 1.06, offsetZ: 0.012, squareness: 0.16 },
                  ],
                  12,
                ),
              ),
              hairMat,
            );
            headPivot.add(rimCurls);
          }
        } else if (hairStyle === 'side_part') {
          const leftBulk = new THREE.Mesh(
            this.getCachedGeo(`sidepart2:${hp.browRx.toFixed(3)}`, () =>
              createLoftedGeometry(
                [
                  { y: 0.268, rx: hp.browRx * 0.98, rz: hp.browRz * 1.02, offsetX: -0.01, offsetZ: -0.008, squareness: 0.24 },
                  { y: 0.312, rx: hp.browRx * 0.88, rz: hp.browRz * 0.94, offsetX: -0.016, offsetZ: -0.012, squareness: 0.22 },
                  { y: 0.34, rx: hp.browRx * 0.64, rz: hp.browRz * 0.7, offsetX: -0.012, offsetZ: -0.008, squareness: 0.18 },
                ],
                12,
              ),
            ),
            hairMat,
          );
          headPivot.add(leftBulk);
        } else if (hairStyle === 'bob_cut') {
          const bobDrape = new THREE.Mesh(
            this.getCachedGeo(`bob2:${hp.browRx.toFixed(3)}`, () =>
              createLoftedGeometry(
                [
                  { y: 0.062, rx: hp.browRx * 1.12, rz: hp.browRz * 0.85, offsetZ: hp.browRz * 0.25, squareness: 0.26 },
                  { y: 0.16, rx: hp.browRx * 1.16, rz: hp.browRz * 0.92, offsetZ: hp.browRz * 0.2, squareness: 0.26 },
                  { y: 0.258, rx: hp.browRx * 1.08, rz: hp.browRz * 0.86, offsetZ: hp.browRz * 0.15, squareness: 0.24 },
                ],
                12,
              ),
            ),
            hairMat,
          );
          headPivot.add(bobDrape);
        } else if (hairStyle === 'high_ponytail') {
          const tail = new THREE.Mesh(
            this.getLimbGeo('ponytail', 0.042, 0.056, 0.028, 0.22, 0.0, 0.2),
            hairMat,
          );
          tail.position.set(0, 0.258, hp.browRz * 0.98);
          tail.rotation.x = 0.42;
          headPivot.add(tail);
        } else if (hairStyle === 'top_bun' && hatStyle === 'none') {
          const bun = new THREE.Mesh(
            this.getCachedGeo('bun', () => new THREE.SphereGeometry(0.068, 14, 10)),
            hairMat,
          );
          bun.position.set(0, 0.355, 0.025);
          headPivot.add(bun);
        } else if (hairStyle === 'long_wavy') {
          const longDrape = new THREE.Mesh(
            this.getCachedGeo(`longw2:${hp.browRx.toFixed(3)}`, () =>
              createLoftedGeometry(
                [
                  { y: 0.0, rx: hp.browRx * 1.18, rz: hp.browRz * 0.82, offsetZ: hp.browRz * 0.32, squareness: 0.24 },
                  { y: 0.124, rx: hp.browRx * 1.16, rz: hp.browRz * 0.9, offsetZ: hp.browRz * 0.24, squareness: 0.24 },
                  { y: 0.248, rx: hp.browRx * 1.08, rz: hp.browRz * 0.86, offsetZ: hp.browRz * 0.16, squareness: 0.24 },
                ],
                12,
              ),
            ),
            hairMat,
          );
          headPivot.add(longDrape);
        } else if (hairStyle === 'dreads_short') {
          for (const dx of [-0.075, -0.038, 0, 0.038, 0.075]) {
            const loc = new THREE.Mesh(
              this.getLimbGeo('dread', 0.019, 0.021, 0.015, 0.16, 0.0, 0.16),
              hairMat,
            );
            loc.position.set(dx, 0.258, hp.browRz * 0.86);
            loc.rotation.x = 0.16;
            headPivot.add(loc);
          }
          for (const s of [-1, 1]) {
            const sideLoc = new THREE.Mesh(
              this.getLimbGeo('sdread', 0.018, 0.021, 0.015, 0.14, 0.0, 0.16),
              hairMat,
            );
            sideLoc.position.set(s * (hp.browRx * 0.95), 0.258, 0.02);
            sideLoc.rotation.z = s * 0.08;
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
      const crown = new THREE.Mesh(
        this.getCachedGeo('polcap_crown2', () =>
          createLoftedGeometry(
            [
              { y: 0.252, rx: 0.116, rz: 0.124, squareness: 0.28 },
              { y: 0.296, rx: 0.13, rz: 0.14, offsetZ: -0.008, squareness: 0.3 },
              { y: 0.338, rx: 0.134, rz: 0.146, offsetZ: -0.012, squareness: 0.3 },
            ],
            12,
          ),
        ),
        capMat,
      );
      headPivot.add(crown);
      const band = new THREE.Mesh(
        this.getCachedGeo('polcap_band2', () =>
          createLoftedGeometry(
            [
              { y: 0.24, rx: 0.118, rz: 0.126, squareness: 0.28 },
              { y: 0.268, rx: 0.12, rz: 0.128, squareness: 0.28 },
            ],
            12,
          ),
        ),
        visorMat,
      );
      headPivot.add(band);
      const visor = new THREE.Mesh(
        this.getCachedGeo('cap_curved_brim', () => {
          const g = new THREE.CylinderGeometry(0.116, 0.126, 0.016, 18, 1, false, Math.PI * 0.65, Math.PI * 0.7);
          g.scale(0.95, 1, 1.38);
          return g;
        }),
        visorMat,
      );
      visor.position.set(0, 0.244, -0.055);
      visor.rotation.x = 0.16;
      headPivot.add(visor);
      const badge = new THREE.Mesh(
        this.getCachedGeo('cap_badge', () => new THREE.CylinderGeometry(0.022, 0.018, 0.014, 6)),
        capGold,
      );
      badge.rotation.x = Math.PI * 0.5;
      badge.position.set(0, 0.3, -0.14);
      headPivot.add(badge);
    } else if (hatStyle === 'cap_forward' || hatStyle === 'cap_backward') {
      const dir = hatStyle === 'cap_forward' ? -1 : 1;
      const dome = new THREE.Mesh(
        this.getCachedGeo(`capdome2:${hp.crownH}:${hp.browRx.toFixed(3)}`, () =>
          createLoftedGeometry(
            [
              { y: 0.244, rx: hp.browRx * 1.12, rz: hp.browRz * 1.12, offsetZ: 0.0, squareness: 0.26 },
              { y: 0.292, rx: hp.browRx * 1.08, rz: hp.browRz * 1.08, offsetZ: 0.0, squareness: 0.24 },
              { y: hp.crownH + 0.042, rx: hp.browRx * 0.72, rz: hp.browRz * 0.74, offsetZ: 0.0, squareness: 0.18 },
            ],
            12,
          ),
        ),
        hatMat,
      );
      dome.castShadow = true;
      headPivot.add(dome);
      const button = new THREE.Mesh(
        this.getCachedGeo('capbtn', () => new THREE.CylinderGeometry(0.012, 0.012, 0.01, 8)),
        hatAccent,
      );
      button.position.set(0, hp.crownH + 0.045, 0);
      headPivot.add(button);
      const frontPatch = new THREE.Mesh(this.box(0.046, 0.024, 0.012), hatAccent);
      frontPatch.position.set(0, 0.286, dir * (hp.browRz * 1.07));
      headPivot.add(frontPatch);
      const brim = new THREE.Mesh(
        this.getCachedGeo(`capbrim:${hp.browRx.toFixed(3)}`, () => {
          const g = new THREE.CylinderGeometry(hp.browRx * 0.96, hp.browRx * 1.05, 0.014, 12, 1, false, Math.PI * 0.65, Math.PI * 0.7);
          g.scale(0.95, 1, 1.32);
          return g;
        }),
        hatAccent,
      );
      brim.position.set(0, 0.248, dir * 0.046);
      brim.rotation.y = dir === -1 ? 0 : Math.PI;
      brim.rotation.x = dir * -0.1;
      headPivot.add(brim);
    } else if (hatStyle === 'beanie') {
      const dome = new THREE.Mesh(
        this.getLimbGeo('beanie2', hp.browRx * 0.72, hp.browRx * 1.05, hp.browRx * 1.08, 0.13, 0.362, 0.28),
        hatMat,
      );
      headPivot.add(dome);
      const cuff = new THREE.Mesh(
        this.getCachedGeo(`beaniecuff2:${hp.browRx.toFixed(3)}`, () =>
          createLoftedGeometry(
            [
              { y: 0.236, rx: hp.browRx * 1.12, rz: hp.browRz * 1.12, squareness: 0.24 },
              { y: 0.278, rx: hp.browRx * 1.11, rz: hp.browRz * 1.11, squareness: 0.24 },
            ],
            12,
          ),
        ),
        hatAccent,
      );
      headPivot.add(cuff);
    } else if (hatStyle === 'fedora') {
      const brim = new THREE.Mesh(
        this.getCachedGeo('fedbrim2', () =>
          createLoftedGeometry(
            [
              { y: 0.258, rx: 0.165, rz: 0.18, squareness: 0.2 },
              { y: 0.274, rx: 0.162, rz: 0.175, squareness: 0.2 },
            ],
            14,
          ),
        ),
        hatMat,
      );
      headPivot.add(brim);
      const crown = new THREE.Mesh(
        this.getCachedGeo('fedcrown2', () =>
          createLoftedGeometry(
            [
              { y: 0.268, rx: 0.108, rz: 0.122, squareness: 0.32 },
              { y: 0.318, rx: 0.098, rz: 0.114, squareness: 0.3 },
              { y: 0.36, rx: 0.086, rz: 0.102, squareness: 0.28 },
            ],
            12,
          ),
        ),
        hatMat,
      );
      headPivot.add(crown);
      const ribbon = new THREE.Mesh(
        this.getCachedGeo('fedrib2', () =>
          createLoftedGeometry(
            [
              { y: 0.275, rx: 0.111, rz: 0.125, squareness: 0.32 },
              { y: 0.297, rx: 0.108, rz: 0.122, squareness: 0.32 },
            ],
            12,
          ),
        ),
        hatAccent,
      );
      headPivot.add(ribbon);
    }
  }

  private buildGlasses(
    headPivot: THREE.Group,
    style: GlassesStyle,
    lensColor: number,
    hp: HeadProfile,
  ): THREE.Mesh {
    const frameMat = this.colorMat(style === 'rave_shades' ? 0x222633 : 0x1a1c22, 0.25, 0.78);
    const tintOpacity = style === 'reading' ? 0.18 : style === 'rave_shades' ? 0.42 : style === 'aviators' ? 0.34 : 0.62;
    const lensMat = this.glassMat(lensColor, tintOpacity);
    const zPos = -hp.cheekRz - 0.011;
    const yPos = 0.178;

    const bridge = new THREE.Mesh(this.box(0.024, 0.005, 0.006), frameMat);
    bridge.position.set(0, yPos + 0.005, zPos);
    headPivot.add(bridge);

    const lensW = style === 'rave_shades' ? 0.068 : 0.056;
    const lensH = style === 'aviators' ? 0.036 : style === 'reading' ? 0.024 : 0.03;
    const lensCenterOffset = 0.042;
    for (const s of [-1, 1]) {
      const lx = s * lensCenterOffset;
      const topRim = new THREE.Mesh(this.box(lensW + 0.005, 0.005, 0.007), frameMat);
      topRim.position.set(lx, yPos + lensH * 0.5 + 0.002, zPos);
      headPivot.add(topRim);

      if (style === 'rave_shades' || style === 'reading') {
        const botRim = new THREE.Mesh(this.box(lensW + 0.004, 0.004, 0.007), frameMat);
        botRim.position.set(lx, yPos - lensH * 0.5 - 0.001, zPos);
        headPivot.add(botRim);
      }

      const outerEdgeX = s * (lensCenterOffset + lensW * 0.5);
      const templeEndX = s * (hp.cheekRx * 0.96);
      const midX = (outerEdgeX + templeEndX) * 0.5;
      const dx = templeEndX - outerEdgeX;
      const dz = hp.cheekRz + 0.016;
      const armLen = Math.hypot(dx, dz);
      const templeArm = new THREE.Mesh(this.box(0.005, 0.005, armLen), frameMat);
      templeArm.position.set(midX, yPos + 0.003, zPos + dz * 0.5);
      templeArm.rotation.y = Math.atan2(dx, dz);
      headPivot.add(templeArm);
    }

    const lensGeo = this.getCachedGeo(`lenses2:${style}:${hp.cheekRz.toFixed(3)}`, () => {
      const gL = new THREE.BoxGeometry(lensW, lensH, 0.005);
      gL.translate(-lensCenterOffset, yPos, zPos);
      const gR = new THREE.BoxGeometry(lensW, lensH, 0.005);
      gR.translate(lensCenterOffset, yPos, zPos);
      const merged = mergeGeometries([gL, gR], false);
      gL.dispose();
      gR.dispose();
      return merged ?? new THREE.BoxGeometry(0.14, lensH, 0.005);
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
      this.getLimbGeo('thigh', legTopR * 0.9, legTopR * 0.98, kneeR, 0.4, -0.01, bottomStyle === 'trousers' ? 0.32 : 0.22),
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
      const hem = new THREE.Mesh(
        this.getLimbGeo('shem', kneeR * 1.05, kneeR * 1.06, kneeR * 1.04, 0.04, -0.34, 0.22),
        pantsTrimMat,
      );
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

  public buildHeadAssembly(
    targetParent: THREE.Object3D,
    cfg: NPCAppearanceConfig,
    bp: BuildProfile,
    skipNeck = false,
  ): {
    setExpression: (expr: FacialExpression) => void;
    setDetailLod: (dist: number) => void;
    mergedGeos: THREE.BufferGeometry[];
  } {
    const faceShape: FaceShape = cfg.faceShape ?? resolveDefaultFaceShape(cfg, cfg.bodyBuild ?? resolveDefaultBuild(cfg));
    const noseShape: NoseShape = cfg.noseShape ?? 'straight';
    const facialHair: FacialHairStyle = cfg.facialHair ?? 'none';
    const hairStyle: HairStyle = cfg.hairStyle ?? 'fade_short';
    const hatStyle: HatStyle = cfg.hatStyle ?? (cfg.role === 'police' ? 'police_cap' : 'none');
    const glassesStyle: GlassesStyle = cfg.glassesStyle ?? (cfg.hasShades ? 'shades' : 'none');
    const age: AgeAppearance = cfg.ageAppearance ?? 'adult';
    const irisTone: IrisTone = cfg.irisTone ?? 'dark_brown';

    const skinMat = this.colorMat(cfg.skinColor, cfg.shirtless ? 0.68 : 0.74, 0.02);
    const hairMat = this.colorMat(cfg.hairColor, 0.86, 0.04);

    const headGroup = new THREE.Group();
    headGroup.scale.setScalar(skipNeck ? 0.94 : 0.95);
    targetParent.add(headGroup);

    if (!skipNeck) {
      const neck = new THREE.Mesh(
        this.getLimbGeo('neck2', bp.neckR * 0.96, bp.neckR * 1.02, bp.neckR * 1.14, 0.095, 0.08, 0.12),
        skinMat,
      );
      neck.rotation.x = -0.06;
      headGroup.add(neck);
    }

    const headMesh = new THREE.Mesh(this.getHeadGeo(faceShape), skinMat);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    const hp = HEAD_PROFILES[faceShape];
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(
        this.getCachedGeo(`ear2:${s}`, () =>
          createLoftedGeometry(
            [
              { y: -0.025, rx: 0.011, rz: 0.016, squareness: 0.18 },
              { y: 0.0, rx: 0.015, rz: 0.021, squareness: 0.18 },
              { y: 0.026, rx: 0.012, rz: 0.018, offsetZ: 0.004, squareness: 0.18 },
            ],
            8,
          ),
        ),
        skinMat,
      );
      ear.position.set(s * (hp.cheekRx - 0.001), 0.168, 0.008);
      ear.rotation.y = s * 0.34;
      headGroup.add(ear);
    }

    const noseW = noseShape === 'broad' ? 0.02 : noseShape === 'sharp' ? 0.013 : 0.016;
    const noseL = noseShape === 'sharp' ? 0.023 : noseShape === 'button' ? 0.015 : 0.019;
    const noseGeo = this.getCachedGeo(`nose2:${noseShape}`, () =>
      createLoftedGeometry(
        [
          { y: 0.138, rx: noseW, rz: noseL * 0.9, offsetZ: -noseL * 0.44, squareness: 0.22 },
          { y: 0.164, rx: noseW * 0.72, rz: noseL * 0.65, offsetZ: -noseL * 0.24, squareness: 0.2 },
          { y: 0.194, rx: noseW * 0.5, rz: noseL * 0.34, offsetZ: 0.002, squareness: 0.18 },
        ],
        8,
      ),
    );
    const nose = new THREE.Mesh(noseGeo, skinMat);
    nose.position.set(0, 0, -hp.cheekRz + 0.001);
    headGroup.add(nose);

    if (facialHair === 'full_beard') {
      const beardBlock = new THREE.Mesh(
        this.getCachedGeo(`beard3d2:${faceShape}`, () =>
          createLoftedGeometry(
            [
              { y: 0.032, rx: hp.jawRx * 0.82, rz: hp.jawRz * 0.84, offsetZ: hp.chinForward - 0.004, squareness: 0.42 },
              { y: 0.084, rx: hp.jawRx * 1.04, rz: hp.jawRz * 1.03, offsetZ: hp.chinForward * 0.7, squareness: 0.45 },
              { y: 0.125, rx: hp.cheekRx * 0.94, rz: hp.cheekRz * 0.96, offsetZ: 0.002, squareness: 0.34 },
            ],
            12,
          ),
        ),
        hairMat,
      );
      headGroup.add(beardBlock);
    }

    this.buildHairAndHat(headGroup, hairStyle, hatStyle, hp, hairMat, cfg.hatColor ?? cfg.jacketColor ?? 0x262b35);

    if (cfg.headphoneColor !== undefined) {
      const hpMat = this.colorMat(cfg.headphoneColor, 0.45, 0.3);
      const cushionMat = this.colorMat(0x1b1d22, 0.78, 0.06);
      const archR = hp.cheekRx + 0.022;
      const band = new THREE.Mesh(
        this.getCachedGeo(`hband:${archR.toFixed(3)}`, () => new THREE.TorusGeometry(archR, 0.014, 6, 16, Math.PI)),
        hpMat,
      );
      band.position.set(0, 0.204, 0.01);
      headGroup.add(band);
      for (const s of [-1, 1]) {
        const cup = new THREE.Mesh(
          this.getCachedGeo('hcup', () => new THREE.CylinderGeometry(0.04, 0.04, 0.026, 10)),
          hpMat,
        );
        cup.rotation.z = Math.PI * 0.5;
        cup.position.set(s * (hp.cheekRx + 0.02), 0.172, 0.01);
        headGroup.add(cup);
        const pad = new THREE.Mesh(
          this.getCachedGeo('hpad', () => new THREE.CylinderGeometry(0.034, 0.034, 0.012, 10)),
          cushionMat,
        );
        pad.rotation.z = Math.PI * 0.5;
        pad.position.set(s * (hp.cheekRx + 0.008), 0.172, 0.01);
        headGroup.add(pad);
      }
    }

    const eyeShapeIdx = cfg.specialId === 'mersad' ? 2 : cfg.specialId === 'sajjad' ? 1 : (cfg.id.length % 3);
    const faceAtlasMat = this.getFaceAtlasMat({
      skinColor: cfg.skinColor,
      hairColor: cfg.hairColor,
      facialHair,
      age,
      irisTone,
      eyeShapeIdx,
    });
    const faceMesh = new THREE.Mesh(this.getFaceOverlayGeo(faceShape, 'neutral'), faceAtlasMat);
    faceMesh.name = 'face-overlay';
    headGroup.add(faceMesh);

    let lensesMesh: THREE.Mesh | undefined;
    if (glassesStyle !== 'none') {
      lensesMesh = this.buildGlasses(headGroup, glassesStyle, cfg.shadesColor ?? 0x161a20, hp);
      headGroup.add(lensesMesh);
    }

    const mergedGeos: THREE.BufferGeometry[] = [];
    batchOpaquePivotToVertexColors(headGroup, this.vertexBodyMat, {
      castShadow: true,
      receiveShadow: true,
      outMergedGeometries: mergedGeos,
    });

    let currentExpr: FacialExpression = 'neutral';
    let lastLodFar: boolean | null = null;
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
    };
    return { setExpression, setDetailLod, mergedGeos };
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

export function resolveDefaultBuild(cfg: NPCAppearanceConfig): BodyBuild {
  if (cfg.specialId === 'sajjad') return 'muscular';
  if (cfg.specialId === 'amir') return 'athletic';
  if (cfg.specialId === 'mersad') return 'slim';
  if (cfg.shirtless || cfg.bulkScale >= 1.18 || cfg.shoulderScale >= 1.24) return 'muscular';
  if (cfg.bulkScale >= 1.1) return 'heavyset';
  if (cfg.shoulderScale >= 1.06) return 'athletic';
  if (cfg.bulkScale <= 0.94) return 'slim';
  return 'average';
}

export function resolveDefaultFaceShape(cfg: NPCAppearanceConfig, build: BodyBuild): FaceShape {
  if (cfg.specialId === 'amir') return 'angular';
  if (cfg.specialId === 'mersad') return 'oval';
  if (cfg.specialId === 'sajjad') return 'square';
  if (build === 'heavyset') return 'heavy';
  if (build === 'muscular') return 'square';
  if (build === 'slim') return 'oval';
  return 'round';
}

export function resolveDefaultTopStyle(cfg: NPCAppearanceConfig): TopStyle {
  if (cfg.shirtless) return 'shirtless';
  if (cfg.role === 'police') return 'police_uniform';
  if (cfg.specialId === 'mersad') return 'party_shirt';
  if (cfg.jacketColor !== undefined) return 'jacket_open';
  return 'tshirt';
}

export function resolveDefaultBottomStyle(cfg: NPCAppearanceConfig): BottomStyle {
  if (cfg.specialId === 'sajjad') return 'shorts';
  if (cfg.role === 'police') return 'trousers';
  return 'jeans';
}
