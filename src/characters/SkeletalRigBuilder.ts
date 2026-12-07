import * as THREE from 'three';
import type {
  BottomStyle,
  FacialExpression,
  NPCAppearanceConfig,
  ShoeStyle,
  TopStyle,
} from '../npcs/NPCTypes.ts';
import {
  ALL_BONE_NAMES,
  BONE_CHEST,
  BONE_CLAVICLE_L,
  BONE_CLAVICLE_R,
  BONE_FOOT_L,
  BONE_FOOT_R,
  BONE_FOREARM_L,
  BONE_FOREARM_R,
  BONE_HAND_L,
  BONE_HAND_R,
  BONE_HEAD,
  BONE_HIPS,
  BONE_NECK,
  BONE_SHIN_L,
  BONE_SHIN_R,
  BONE_SPINE,
  BONE_THIGH_L,
  BONE_THIGH_R,
  BONE_TOE_L,
  BONE_TOE_R,
  BONE_UPPER_ARM_L,
  BONE_UPPER_ARM_R,
  CLIP_NOMINAL_SPEEDS,
  createSharedCharacterClips,
  HIP_REST_Y,
  type SkeletalClipName,
  UPPER_BODY_BONES,
} from './CharacterAnimationClips.ts';
import {
  BUILD_PRESETS,
  type BuildProfile,
  CharacterLibrary,
  darkenHex,
  lightenHex,
  resolveDefaultBottomStyle,
  resolveDefaultBuild,
  resolveDefaultTopStyle,
} from './CharacterGeometryLib.ts';

type SkinTuple = [number, number, number, number];

interface SkinnedRingSpec {
  y: number;
  rx: number;
  rz: number;
  offsetX?: number;
  offsetZ?: number;
  squareness?: number;
  sternumIndent?: number;
  abContour?: number;
  boneIdx: SkinTuple;
  boneWt: SkinTuple;
  colorHex: number;
  colorResolver?: (theta: number, cs: number, sn: number) => number;
}

interface MeshAccumulator {
  positions: number[];
  colors: number[];
  uvs: number[];
  skinIndices: number[];
  skinWeights: number[];
  indices: number[];
}

const _tmpColor = new THREE.Color();
const _tmpShade = new THREE.Color();
const UPPER_BODY_BONE_SET = new Set<string>(UPPER_BODY_BONES);

function createMeshAcc(): MeshAccumulator {
  return {
    positions: [],
    colors: [],
    uvs: [],
    skinIndices: [],
    skinWeights: [],
    indices: [],
  };
}

function shadeHex(hex: number, mul: number): number {
  _tmpShade.setHex(hex);
  _tmpShade.multiplyScalar(mul);
  return _tmpShade.getHex();
}

function blendHex(aHex: number, bHex: number, alpha: number): number {
  _tmpColor.setHex(aHex);
  _tmpShade.setHex(bHex);
  _tmpColor.lerp(_tmpShade, alpha);
  return _tmpColor.getHex();
}

function appendSkinnedBox(
  acc: MeshAccumulator,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  colorHex: number,
  boneIdx: SkinTuple,
  boneWt: SkinTuple,
  rotX = 0,
  rotZ = 0,
): void {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const hd = d * 0.5;
  _tmpColor.setHex(colorHex);
  const startVert = acc.positions.length / 3;

  const cxRot = Math.cos(rotX);
  const sxRot = Math.sin(rotX);
  const czRot = Math.cos(rotZ);
  const szRot = Math.sin(rotZ);

  const corners: Array<[number, number, number]> = [
    [-hw, -hh, -hd],
    [hw, -hh, -hd],
    [hw, hh, -hd],
    [-hw, hh, -hd],
    [-hw, -hh, hd],
    [hw, -hh, hd],
    [hw, hh, hd],
    [-hw, hh, hd],
  ];
  for (const [lx, ly, lz] of corners) {
    // Rotate X then Z around box center
    const y1 = ly * cxRot - lz * sxRot;
    const z1 = ly * sxRot + lz * cxRot;
    const x2 = lx * czRot - y1 * szRot;
    const y2 = lx * szRot + y1 * czRot;
    acc.positions.push(cx + x2, cy + y2, cz + z1);
    acc.colors.push(_tmpColor.r, _tmpColor.g, _tmpColor.b);
    acc.uvs.push(0.5, 0.5);
    acc.skinIndices.push(boneIdx[0], boneIdx[1], boneIdx[2], boneIdx[3]);
    acc.skinWeights.push(boneWt[0], boneWt[1], boneWt[2], boneWt[3]);
  }
  const tris = [
    [0, 2, 1], [0, 3, 2],
    [4, 5, 6], [4, 6, 7],
    [0, 4, 7], [0, 7, 3],
    [1, 2, 6], [1, 6, 5],
    [3, 7, 6], [3, 6, 2],
    [0, 1, 5], [0, 5, 4],
  ];
  for (const [a, b, c] of tris) {
    acc.indices.push(startVert + a, startVert + b, startVert + c);
  }
}

/**
 * Appends an outward-facing skinned loft ordered strictly bottom-to-top (ascending Y).
 * If a caller passes descending Y rings, automatically reverses to prevent inside-out normals.
 */
function appendSkinnedLoft(
  acc: MeshAccumulator,
  rawRings: SkinnedRingSpec[],
  radialSegs = 14,
  capBottom = true,
  capTop = true,
  thetaStart = 0,
  thetaSpan = Math.PI * 2,
): void {
  if (rawRings.length === 0) return;
  const rings =
    rawRings.length >= 2 && rawRings[rawRings.length - 1].y < rawRings[0].y
      ? [...rawRings].reverse()
      : rawRings;
  const cols = radialSegs;
  const vertsPerRing = cols + 1;
  const baseVert = acc.positions.length / 3;
  const fullCircle = Math.abs(thetaSpan - Math.PI * 2) < 0.001;

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    const sq = ring.squareness ?? 0.26;
    const ox = ring.offsetX ?? 0;
    const oz = ring.offsetZ ?? 0;
    const indent = ring.sternumIndent ?? 0;
    const ab = ring.abContour ?? 0;
    const v = r / Math.max(1, rings.length - 1);

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const theta = thetaStart + u * thetaSpan;
      const cs = Math.cos(theta);
      const sn = Math.sin(theta);
      const sx = Math.sign(sn) * Math.pow(Math.abs(sn), 1 - sq * 0.48);
      const sz = Math.sign(cs) * Math.pow(Math.abs(cs), 1 - sq * 0.48);
      // Natural pectoral sternum cleft + subtle rectus abdominis rib contour for athletic/muscular shirtless
      let reliefZ = 0;
      if (indent > 0 && cs > 0.68) {
        reliefZ += indent * Math.pow((cs - 0.68) / 0.32, 1.45);
      }
      if (ab > 0 && cs > 0.55) {
        const abWave = Math.cos(sn * Math.PI * 3.2);
        reliefZ -= ab * Math.max(0, abWave) * Math.pow((cs - 0.55) / 0.45, 1.1);
      }

      acc.positions.push(ox + sx * ring.rx, ring.y, oz - sz * ring.rz + reliefZ);
      acc.uvs.push(u, v);

      const hex = ring.colorResolver ? ring.colorResolver(theta, cs, sn) : ring.colorHex;
      _tmpColor.setHex(hex);
      acc.colors.push(_tmpColor.r, _tmpColor.g, _tmpColor.b);

      acc.skinIndices.push(ring.boneIdx[0], ring.boneIdx[1], ring.boneIdx[2], ring.boneIdx[3]);
      acc.skinWeights.push(ring.boneWt[0], ring.boneWt[1], ring.boneWt[2], ring.boneWt[3]);
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const a = baseVert + r * vertsPerRing + c;
      const b = a + vertsPerRing;
      const d = a + 1;
      const e = b + 1;
      acc.indices.push(a, b, d);
      acc.indices.push(d, b, e);
    }
  }

  if (capBottom && fullCircle) {
    const first = rings[0];
    const centerIdx = acc.positions.length / 3;
    acc.positions.push(first.offsetX ?? 0, first.y, first.offsetZ ?? 0);
    acc.uvs.push(0.5, 0);
    _tmpColor.setHex(first.colorHex);
    acc.colors.push(_tmpColor.r, _tmpColor.g, _tmpColor.b);
    acc.skinIndices.push(first.boneIdx[0], first.boneIdx[1], first.boneIdx[2], first.boneIdx[3]);
    acc.skinWeights.push(first.boneWt[0], first.boneWt[1], first.boneWt[2], first.boneWt[3]);
    for (let c = 0; c < cols; c++) {
      acc.indices.push(centerIdx, baseVert + c, baseVert + c + 1);
    }
  }

  if (capTop && fullCircle) {
    const last = rings[rings.length - 1];
    const lastRingOffset = baseVert + (rings.length - 1) * vertsPerRing;
    const centerIdx = acc.positions.length / 3;
    acc.positions.push(last.offsetX ?? 0, last.y, last.offsetZ ?? 0);
    acc.uvs.push(0.5, 1);
    _tmpColor.setHex(last.colorHex);
    acc.colors.push(_tmpColor.r, _tmpColor.g, _tmpColor.b);
    acc.skinIndices.push(last.boneIdx[0], last.boneIdx[1], last.boneIdx[2], last.boneIdx[3]);
    acc.skinWeights.push(last.boneWt[0], last.boneWt[1], last.boneWt[2], last.boneWt[3]);
    for (let c = 0; c < cols; c++) {
      acc.indices.push(centerIdx, lastRingOffset + c + 1, lastRingOffset + c);
    }
  }
}

/**
 * Appends a thick open-front jacket shell (outer surface + inner thickness edge) around the torso
 * so open jackets & party shirts have crisp 3D depth, lapels, and collars instead of blurry paint or floating bars.
 */
function appendOpenJacketShell(
  acc: MeshAccumulator,
  rings: Array<{
    y: number;
    rx: number;
    rz: number;
    offsetZ: number;
    squareness: number;
    openHalfAngle: number;
    boneIdx: SkinTuple;
    boneWt: SkinTuple;
  }>,
  outerColor: number,
  edgeTrimColor: number,
  shellThickness = 0.009,
  cols = 18,
): void {
  if (rings.length < 2) return;
  const rows = rings.length;
  const stride = cols + 1;
  const outerBase = acc.positions.length / 3;

  // Outer jacket surface wrapping from +openHalfAngle around the back (+Z) to 2*PI - openHalfAngle
  for (let r = 0; r < rows; r++) {
    const ring = rings[r];
    const startTheta = ring.openHalfAngle;
    const span = Math.PI * 2 - ring.openHalfAngle * 2;
    const v = r / (rows - 1);
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const theta = startTheta + u * span;
      const cs = Math.cos(theta);
      const sn = Math.sin(theta);
      const sx = Math.sign(sn) * Math.pow(Math.abs(sn), 1 - ring.squareness * 0.48);
      const sz = Math.sign(cs) * Math.pow(Math.abs(cs), 1 - ring.squareness * 0.48);
      acc.positions.push(sx * ring.rx, ring.y, ring.offsetZ - sz * ring.rz);
      acc.uvs.push(u, v);
      const isFrontEdge = c <= 1 || c >= cols - 1;
      const hex = isFrontEdge ? edgeTrimColor : r === 0 ? shadeHex(outerColor, 0.88) : outerColor;
      _tmpColor.setHex(hex);
      acc.colors.push(_tmpColor.r, _tmpColor.g, _tmpColor.b);
      acc.skinIndices.push(ring.boneIdx[0], ring.boneIdx[1], ring.boneIdx[2], ring.boneIdx[3]);
      acc.skinWeights.push(ring.boneWt[0], ring.boneWt[1], ring.boneWt[2], ring.boneWt[3]);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const a = outerBase + r * stride + c;
      const b = a + stride;
      const d = a + 1;
      const e = b + 1;
      acc.indices.push(a, b, d);
      acc.indices.push(d, b, e);
    }
  }

  // Front vertical placket edges returning inward to close the jacket thickness cleanly
  for (const edgeSide of [-1, 1] as const) {
    const edgeBase = acc.positions.length / 3;
    for (let r = 0; r < rows; r++) {
      const ring = rings[r];
      const theta = edgeSide > 0 ? ring.openHalfAngle : Math.PI * 2 - ring.openHalfAngle;
      const cs = Math.cos(theta);
      const sn = Math.sin(theta);
      const sx = Math.sign(sn) * Math.pow(Math.abs(sn), 1 - ring.squareness * 0.48);
      const sz = Math.sign(cs) * Math.pow(Math.abs(cs), 1 - ring.squareness * 0.48);
      const ox = sx * ring.rx;
      const oz = ring.offsetZ - sz * ring.rz;
      const ix = sx * (ring.rx - shellThickness);
      const iz = ring.offsetZ - sz * (ring.rz - shellThickness);

      _tmpColor.setHex(edgeTrimColor);
      acc.positions.push(ox, ring.y, oz);
      acc.colors.push(_tmpColor.r, _tmpColor.g, _tmpColor.b);
      acc.uvs.push(0, r / (rows - 1));
      acc.skinIndices.push(ring.boneIdx[0], ring.boneIdx[1], ring.boneIdx[2], ring.boneIdx[3]);
      acc.skinWeights.push(ring.boneWt[0], ring.boneWt[1], ring.boneWt[2], ring.boneWt[3]);

      acc.positions.push(ix, ring.y, iz);
      acc.colors.push(_tmpColor.r, _tmpColor.g, _tmpColor.b);
      acc.uvs.push(1, r / (rows - 1));
      acc.skinIndices.push(ring.boneIdx[0], ring.boneIdx[1], ring.boneIdx[2], ring.boneIdx[3]);
      acc.skinWeights.push(ring.boneWt[0], ring.boneWt[1], ring.boneWt[2], ring.boneWt[3]);
    }
    for (let r = 0; r < rows - 1; r++) {
      const a = edgeBase + r * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (edgeSide > 0) {
        acc.indices.push(a, b, c);
        acc.indices.push(c, b, d);
      } else {
        acc.indices.push(a, c, b);
        acc.indices.push(c, d, b);
      }
    }
  }
}

function finalizeSkinnedGeo(acc: MeshAccumulator): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(acc.skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(acc.skinWeights, 4));
  geo.setIndex(acc.indices);
  geo.computeVertexNormals();
  return geo;
}

export interface SkeletalHumanoidRig {
  root: THREE.Group;
  skinnedMesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  mixer: THREE.AnimationMixer;
  bonesByName: Record<string, THREE.Bone>;
  weaponMount: THREE.Group;
  cigaretteSmokeTip?: THREE.Mesh;
  playLocomotion: (
    primaryClip: SkeletalClipName,
    blendSec?: number,
    timeScale?: number,
    secondary?: { clip: SkeletalClipName; weight: number } | null,
  ) => void;
  setUpperBodyLayer: (clip: SkeletalClipName | null, weight?: number, blendSec?: number) => void;
  triggerAction: (
    clip: SkeletalClipName,
    opts?: { blendIn?: number; blendOut?: number; timeScale?: number; clampEnd?: boolean },
  ) => void;
  stopAction: (clip: SkeletalClipName, fadeSec?: number) => void;
  setPostMixerHook: (hook: ((bonesByName: Record<string, THREE.Bone>) => void) | null) => void;
  updateMixer: (dt: number) => void;
  getPhaseNormalized: () => number;
  setExpression: (expr: FacialExpression) => void;
  setDetailLod: (distToCamera: number) => void;
  dispose: () => void;
}

function createBodyMicroTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#fbfbfb';
    ctx.fillRect(0, 0, 128, 128);
    // Subtle isotropic fine weave/grain so surfaces look tactile without noisy vertical bars
    for (let y = 0; y < 128; y += 2) {
      for (let x = 0; x < 128; x += 2) {
        const n = (((x * 37 + y * 91) ^ (x * y)) & 7) / 7;
        const v = Math.round(240 + n * 15);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLowerOnlyClip(clip: THREE.AnimationClip): THREE.AnimationClip {
  const lowerTracks = clip.tracks.filter((track) => {
    const boneName = track.name.split('.')[0];
    return !UPPER_BODY_BONE_SET.has(boneName);
  });
  return new THREE.AnimationClip(`${clip.name}__lower`, clip.duration, lowerTracks);
}

export class SkeletalRigBuilder {
  private static sharedClips: Record<SkeletalClipName, THREE.AnimationClip> | null = null;
  private static sharedLowerClips: Partial<Record<SkeletalClipName, THREE.AnimationClip>> | null = null;
  private lib: CharacterLibrary;
  private bodyTex: THREE.CanvasTexture;
  private bodyMat: THREE.MeshStandardMaterial;

  constructor(lib: CharacterLibrary) {
    this.lib = lib;
    this.bodyTex = createBodyMicroTexture();
    this.bodyMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.bodyTex,
      roughness: 0.72,
      metalness: 0.03,
    });
  }

  public static getClips(): Record<SkeletalClipName, THREE.AnimationClip> {
    if (!this.sharedClips) {
      this.sharedClips = createSharedCharacterClips();
      this.sharedLowerClips = {};
      for (const [k, clip] of Object.entries(this.sharedClips) as Array<[SkeletalClipName, THREE.AnimationClip]>) {
        // Generate lower-body masked tracks for locomotion clips so upper-body aim/fire/melee overrides cleanly!
        if (clip.tracks.some((t) => t.name.startsWith(`${BONE_THIGH_L}.`))) {
          this.sharedLowerClips[k] = makeLowerOnlyClip(clip);
        }
      }
    }
    return this.sharedClips;
  }

  private static getLowerClips(): Partial<Record<SkeletalClipName, THREE.AnimationClip>> {
    this.getClips();
    return this.sharedLowerClips!;
  }

  public build(cfg: NPCAppearanceConfig): SkeletalHumanoidRig {
    const build = cfg.bodyBuild ?? resolveDefaultBuild(cfg);
    const bp: BuildProfile = BUILD_PRESETS[build];
    const topStyle: TopStyle = cfg.topStyle ?? resolveDefaultTopStyle(cfg);
    const bottomStyle: BottomStyle = cfg.bottomStyle ?? resolveDefaultBottomStyle(cfg);
    const shoeStyle: ShoeStyle = cfg.shoeStyle ?? (cfg.role === 'police' ? 'boots' : 'sneakers');
    const extraSh = Math.max(
      0.9,
      Math.min(1.16, cfg.shoulderScale / (build === 'muscular' ? 1.3 : 1.0)),
    );

    const skinHex = cfg.skinColor;
    const skinShadowHex = blendHex(skinHex, 0x3b1a10, 0.16);
    const pantsHex = cfg.pantsColor;
    const pantsTrimHex = darkenHex(pantsHex, 0.22);
    const shirtHex = cfg.shirtColor;
    const shirtTrimHex = darkenHex(shirtHex, 0.16);
    const jacketHex = cfg.jacketColor ?? cfg.accentColor ?? 0x262e38;
    const jacketTrimHex = darkenHex(jacketHex, 0.22);
    const shoeHex = cfg.shoeColor;
    const midsoleHex = shoeStyle === 'dress_shoes' ? 0x1c1816 : 0xebe8e0;
    const soleHex = 0x17191e;
    const beltHex = topStyle === 'shirtless' ? darkenHex(pantsHex, 0.16) : (cfg.beltColor ?? 0x201814);
    const sockHex = 0xebe8e0;
    const accentHex = cfg.accentColor ?? lightenHex(shirtHex, 0.24);

    // Joint Coordinates in rest bind space (root = (0,0,0), ground = 0)
    const shoulderHalfX = Math.max(0.175, bp.shoulderW * 0.43 * extraSh + bp.upperArmR * 0.22);
    const hipX = bp.hipW * 0.285;
    const root = new THREE.Group();

    const bones: THREE.Bone[] = [];
    const bonesByName: Record<string, THREE.Bone> = {};
    const makeBone = (name: string, parent: THREE.Object3D, lx: number, ly: number, lz: number) => {
      const b = new THREE.Bone();
      b.name = name;
      b.position.set(lx, ly, lz);
      parent.add(b);
      bones.push(b);
      bonesByName[name] = b;
      return b;
    };

    const boneIndexOf = (name: string): number => ALL_BONE_NAMES.indexOf(name as (typeof ALL_BONE_NAMES)[number]);

    const hips = makeBone(BONE_HIPS, root, 0, HIP_REST_Y, 0);
    const spine = makeBone(BONE_SPINE, hips, 0, 0.12, 0);
    const chest = makeBone(BONE_CHEST, spine, 0, 0.22, 0);
    const neck = makeBone(BONE_NECK, chest, 0, 0.17, 0);
    const head = makeBone(BONE_HEAD, neck, 0, 0.055, 0); // World Y = 1.445 matching upgraded head jaw height

    const clavL = makeBone(BONE_CLAVICLE_L, chest, -0.055, 0.145, 0);
    const uArmL = makeBone(BONE_UPPER_ARM_L, clavL, -(shoulderHalfX - 0.055), -0.025, 0);
    const fArmL = makeBone(BONE_FOREARM_L, uArmL, 0, -0.24, 0);
    makeBone(BONE_HAND_L, fArmL, 0, -0.22, 0);

    const clavR = makeBone(BONE_CLAVICLE_R, chest, 0.055, 0.145, 0);
    const uArmR = makeBone(BONE_UPPER_ARM_R, clavR, shoulderHalfX - 0.055, -0.025, 0);
    const fArmR = makeBone(BONE_FOREARM_R, uArmR, 0, -0.24, 0);
    const handR = makeBone(BONE_HAND_R, fArmR, 0, -0.22, 0);

    const thighL = makeBone(BONE_THIGH_L, hips, -hipX, -0.02, 0);
    const shinL = makeBone(BONE_SHIN_L, thighL, 0, -0.4, 0);
    const footL = makeBone(BONE_FOOT_L, shinL, 0, -0.37, 0);
    makeBone(BONE_TOE_L, footL, 0, -0.06, -0.095);

    const thighR = makeBone(BONE_THIGH_R, hips, hipX, -0.02, 0);
    const shinR = makeBone(BONE_SHIN_R, thighR, 0, -0.4, 0);
    const footR = makeBone(BONE_FOOT_R, shinR, 0, -0.37, 0);
    makeBone(BONE_TOE_R, footR, 0, -0.06, -0.095);

    const orderedBones = ALL_BONE_NAMES.map((n) => bonesByName[n]);
    const acc = createMeshAcc();

    const HIPS = boneIndexOf(BONE_HIPS);
    const SPINE = boneIndexOf(BONE_SPINE);
    const CHEST = boneIndexOf(BONE_CHEST);
    const NECK = boneIndexOf(BONE_NECK);
    const CLAVL = boneIndexOf(BONE_CLAVICLE_L);
    const CLAVR = boneIndexOf(BONE_CLAVICLE_R);

    // ── 1. Sculpted Continuous Pelvis -> Waist -> Torso -> Traps -> Neck ──────
    const loose = topStyle === 'hoodie' ? 1.06 : topStyle === 'jacket_open' || topStyle === 'party_shirt' ? 1.01 : 1.0;
    const isOpenFrontCoat = topStyle === 'jacket_open' || topStyle === 'party_shirt';
    const torsoBaseHex =
      topStyle === 'shirtless'
        ? skinHex
        : topStyle === 'tank_top'
          ? shirtHex
          : shirtHex;
    const pecPush = build === 'muscular' ? -0.018 : build === 'athletic' ? -0.008 : -0.004;
    const sternum = build === 'muscular' && topStyle === 'shirtless' ? 0.02 : 0;
    const abDepth = build === 'muscular' && topStyle === 'shirtless' ? 0.009 : 0;

    const resolveTorsoColor = (yNorm: number, theta: number, cs: number): number => {
      if (topStyle === 'dress_shirt' && cfg.tieColor !== undefined && cs > 0.93 && yNorm > 0.16 && yNorm < 0.85) {
        return cfg.tieColor;
      }
      if (topStyle === 'letterman' && yNorm < 0.14) {
        return accentHex;
      }
      if (topStyle === 'shirtless') {
        // Subtle anatomical skin shading: slightly warmer shadow under pecs & side obliques
        if (Math.abs(Math.cos(theta)) < 0.45) return blendHex(skinHex, skinShadowHex, 0.28);
        return yNorm > 0.45 && yNorm < 0.56 && cs > 0.6 ? blendHex(skinHex, skinShadowHex, 0.34) : skinHex;
      }
      return shadeHex(torsoBaseHex, 0.95 + Math.max(0, cs) * 0.05);
    };

    const wScale = extraSh;
    const shoulderSocketRx = Math.max(bp.shoulderW * 0.38 * wScale, shoulderHalfX - bp.upperArmR * 0.18);
    appendSkinnedLoft(
      acc,
      [
        {
          y: 0.79,
          rx: bp.hipW * 0.47,
          rz: bp.hipD * 0.47,
          squareness: 0.28,
          boneIdx: [HIPS, 0, 0, 0],
          boneWt: [1, 0, 0, 0],
          colorHex: shadeHex(pantsHex, 0.95),
        },
        {
          y: 0.885,
          rx: bp.hipW * 0.525,
          rz: bp.hipD * 0.525,
          squareness: 0.3,
          boneIdx: [HIPS, SPINE, 0, 0],
          boneWt: [0.85, 0.15, 0, 0],
          colorHex: pantsHex,
        },
        {
          y: 0.928,
          rx: bp.waistW * 0.53 * loose,
          rz: bp.waistD * 0.535 * loose,
          offsetZ: bp.bellyBiasZ * 0.7,
          squareness: 0.3,
          boneIdx: [HIPS, SPINE, 0, 0],
          boneWt: [0.65, 0.35, 0, 0],
          colorHex: beltHex,
        },
        {
          y: 0.98,
          rx: bp.waistW * 0.525 * loose,
          rz: bp.waistD * 0.535 * loose,
          offsetZ: bp.bellyBiasZ * 0.75,
          squareness: 0.32,
          boneIdx: [HIPS, SPINE, 0, 0],
          boneWt: [0.35, 0.65, 0, 0],
          colorHex: torsoBaseHex,
          colorResolver: (th, cs) => resolveTorsoColor(0.05, th, cs),
        },
        {
          y: 1.11,
          rx: bp.waistW * 0.52 * loose * wScale,
          rz: bp.waistD * 0.545 * loose,
          offsetZ: bp.bellyBiasZ,
          squareness: 0.32,
          sternumIndent: sternum * 0.4,
          abContour: abDepth,
          boneIdx: [SPINE, CHEST, HIPS, 0],
          boneWt: [0.62, 0.28, 0.1, 0],
          colorHex: torsoBaseHex,
          colorResolver: (th, cs) => resolveTorsoColor(0.35, th, cs),
        },
        {
          y: 1.24,
          rx: bp.chestW * 0.53 * loose * wScale,
          rz: bp.chestD * 0.565 * loose,
          offsetZ: bp.bellyBiasZ * 0.4 + pecPush,
          squareness: 0.28,
          sternumIndent: sternum,
          abContour: abDepth * 0.4,
          boneIdx: [CHEST, SPINE, 0, 0],
          boneWt: [0.75, 0.25, 0, 0],
          colorHex: torsoBaseHex,
          colorResolver: (th, cs) => resolveTorsoColor(0.65, th, cs),
        },
        {
          y: 1.34,
          rx: shoulderSocketRx * 0.94 * loose,
          rz: bp.chestD * 0.51 * loose,
          offsetZ: pecPush * 0.75,
          squareness: 0.14,
          sternumIndent: sternum * 0.85,
          boneIdx: [CHEST, CLAVL, CLAVR, 0],
          boneWt: [0.84, 0.08, 0.08, 0],
          colorHex: torsoBaseHex,
          colorResolver: (th, cs) =>
            topStyle === 'tank_top' && Math.abs(Math.sin(th)) > 0.62
              ? skinHex
              : resolveTorsoColor(0.88, th, cs),
        },
        {
          y: 1.398,
          rx: bp.shoulderW * 0.275 * wScale,
          rz: bp.chestD * 0.37,
          offsetZ: 0.002,
          squareness: 0.12,
          boneIdx: [CHEST, NECK, 0, 0],
          boneWt: [0.74, 0.26, 0, 0],
          colorHex: topStyle === 'shirtless' || topStyle === 'tank_top' ? skinHex : shirtTrimHex,
        },
        {
          y: 1.432,
          rx: bp.neckR * 1.14,
          rz: bp.neckR * 1.08,
          offsetZ: 0.002,
          squareness: 0.14,
          boneIdx: [NECK, CHEST, 0, 0],
          boneWt: [0.72, 0.28, 0, 0],
          colorHex: skinHex,
        },
        {
          y: 1.525,
          rx: bp.neckR * 0.94,
          rz: bp.neckR * 0.96,
          offsetZ: -0.004,
          squareness: 0.14,
          boneIdx: [NECK, boneIndexOf(BONE_HEAD), 0, 0],
          boneWt: [0.45, 0.55, 0, 0],
          colorHex: skinHex,
        },
      ],
      28,
      true,
      true,
    );

    // Sculpted Open Jacket / Party Shirt / Work Vest Outer Shell (crisp V-opening, collar & angled lapels!)
    if (isOpenFrontCoat) {
      const coatEdgeHex = topStyle === 'party_shirt' ? accentHex : jacketTrimHex;
      appendOpenJacketShell(
        acc,
        [
          {
            y: 0.922,
            rx: bp.waistW * 0.558,
            rz: bp.waistD * 0.568,
            offsetZ: bp.bellyBiasZ * 0.72,
            squareness: 0.28,
            openHalfAngle: 0.46,
            boneIdx: [HIPS, SPINE, 0, 0],
            boneWt: [0.48, 0.52, 0, 0],
          },
          {
            y: 0.99,
            rx: bp.waistW * 0.554,
            rz: bp.waistD * 0.572,
            offsetZ: bp.bellyBiasZ * 0.8,
            squareness: 0.28,
            openHalfAngle: 0.44,
            boneIdx: [HIPS, SPINE, 0, 0],
            boneWt: [0.25, 0.75, 0, 0],
          },
          {
            y: 1.11,
            rx: bp.waistW * 0.555 * wScale,
            rz: bp.waistD * 0.575,
            offsetZ: bp.bellyBiasZ,
            squareness: 0.28,
            openHalfAngle: 0.41,
            boneIdx: [SPINE, CHEST, HIPS, 0],
            boneWt: [0.62, 0.28, 0.1, 0],
          },
          {
            y: 1.245,
            rx: bp.chestW * 0.562 * wScale,
            rz: bp.chestD * 0.592,
            offsetZ: bp.bellyBiasZ * 0.4 + pecPush,
            squareness: 0.24,
            openHalfAngle: 0.37,
            boneIdx: [CHEST, SPINE, 0, 0],
            boneWt: [0.75, 0.25, 0, 0],
          },
          {
            y: 1.35,
            rx: shoulderSocketRx * 0.97,
            rz: bp.chestD * 0.545,
            offsetZ: pecPush * 0.75,
            squareness: 0.15,
            openHalfAngle: 0.48,
            boneIdx: [CHEST, CLAVL, CLAVR, 0],
            boneWt: [0.84, 0.08, 0.08, 0],
          },
          {
            y: 1.406,
            rx: bp.shoulderW * 0.29 * wScale,
            rz: bp.chestD * 0.39,
            offsetZ: 0.002,
            squareness: 0.14,
            openHalfAngle: 0.62,
            boneIdx: [CHEST, NECK, 0, 0],
            boneWt: [0.74, 0.26, 0, 0],
          },
        ],
        jacketHex,
        coatEdgeHex,
        0.01,
        18,
      );

      // Sculpted upturned jacket collar stand hugging the back & sides of the neck cleanly
      appendOpenJacketShell(
        acc,
        [
          {
            y: 1.384,
            rx: bp.neckR * 1.62,
            rz: bp.neckR * 1.54,
            offsetZ: 0.006,
            squareness: 0.18,
            openHalfAngle: 0.74,
            boneIdx: [CHEST, NECK, 0, 0],
            boneWt: [0.68, 0.32, 0, 0],
          },
          {
            y: 1.452,
            rx: bp.neckR * 1.42,
            rz: bp.neckR * 1.34,
            offsetZ: 0.01,
            squareness: 0.18,
            openHalfAngle: 0.88,
            boneIdx: [NECK, CHEST, 0, 0],
            boneWt: [0.6, 0.4, 0, 0],
          },
        ],
        jacketTrimHex,
        jacketHex,
        0.008,
        12,
      );
    } else if (topStyle === 'work_vest') {
      const vestHex = cfg.jacketColor ?? 0xe07b18;
      appendOpenJacketShell(
        acc,
        [
          {
            y: 0.99,
            rx: bp.waistW * 0.565,
            rz: bp.waistD * 0.58,
            offsetZ: bp.bellyBiasZ * 0.75,
            squareness: 0.34,
            openHalfAngle: 0.2,
            boneIdx: [HIPS, SPINE, 0, 0],
            boneWt: [0.35, 0.65, 0, 0],
          },
          {
            y: 1.15,
            rx: bp.waistW * 0.565 * wScale,
            rz: bp.waistD * 0.585,
            offsetZ: bp.bellyBiasZ,
            squareness: 0.32,
            openHalfAngle: 0.22,
            boneIdx: [SPINE, CHEST, 0, 0],
            boneWt: [0.65, 0.35, 0, 0],
          },
          {
            y: 1.32,
            rx: bp.chestW * 0.545 * wScale,
            rz: bp.chestD * 0.58,
            offsetZ: pecPush * 0.5,
            squareness: 0.26,
            openHalfAngle: 0.44,
            boneIdx: [CHEST, SPINE, 0, 0],
            boneWt: [0.8, 0.2, 0, 0],
          },
        ],
        vestHex,
        0xdde655,
        0.009,
        16,
      );
    } else if (topStyle === 'hoodie') {
      // Draped back hood + kangaroo front pocket + drawstrings
      appendSkinnedLoft(
        acc,
        [
          {
            y: 1.39,
            rx: bp.neckR * 1.68,
            rz: bp.neckR * 1.62,
            offsetZ: 0.025,
            squareness: 0.24,
            boneIdx: [CHEST, NECK, 0, 0],
            boneWt: [0.7, 0.3, 0, 0],
            colorHex: jacketTrimHex,
          },
          {
            y: 1.46,
            rx: bp.neckR * 1.56,
            rz: bp.neckR * 1.58,
            offsetZ: 0.042,
            squareness: 0.24,
            boneIdx: [NECK, CHEST, 0, 0],
            boneWt: [0.55, 0.45, 0, 0],
            colorHex: shirtHex,
          },
        ],
        12,
        false,
        true,
      );
      appendSkinnedBox(
        acc,
        0,
        1.07,
        -bp.waistD * 0.535 + bp.bellyBiasZ * 0.65,
        bp.waistW * 0.64,
        0.13,
        0.028,
        shirtTrimHex,
        [SPINE, HIPS, 0, 0],
        [0.7, 0.3, 0, 0],
      );
    } else if (topStyle === 'dress_shirt') {
      // Crisp shirt collar band + flush tie knot
      appendSkinnedLoft(
        acc,
        [
          {
            y: 1.402,
            rx: bp.neckR * 1.45,
            rz: bp.neckR * 1.38,
            offsetZ: 0.004,
            squareness: 0.18,
            boneIdx: [CHEST, NECK, 0, 0],
            boneWt: [0.65, 0.35, 0, 0],
            colorHex: lightenHex(shirtHex, 0.12),
          },
          {
            y: 1.445,
            rx: bp.neckR * 1.34,
            rz: bp.neckR * 1.28,
            offsetZ: 0.006,
            squareness: 0.18,
            boneIdx: [NECK, CHEST, 0, 0],
            boneWt: [0.65, 0.35, 0, 0],
            colorHex: shirtHex,
          },
        ],
        14,
        false,
        true,
      );
    }

    // Belt buckle (refined smaller buckle or athletic drawstring on shorts)
    if (topStyle !== 'tshirt' && topStyle !== 'hoodie' && topStyle !== 'shirtless') {
      appendSkinnedBox(
        acc,
        0,
        0.942,
        -bp.waistD * 0.545 + bp.bellyBiasZ * 0.7,
        0.044,
        0.032,
        0.015,
        cfg.role === 'police' ? 0xcfd5de : 0xcca14a,
        [HIPS, SPINE, 0, 0],
        [0.7, 0.3, 0, 0],
      );
    } else if (topStyle === 'shirtless') {
      appendSkinnedBox(
        acc,
        0,
        0.94,
        -bp.waistD * 0.542,
        0.044,
        0.016,
        0.01,
        accentHex,
        [HIPS, SPINE, 0, 0],
        [0.75, 0.25, 0, 0],
      );
    }

    // ── 2. Seamless Outward-Facing Arms & Articulated Hands ──────────────────
    const sleeveStyle: 'none' | 'short' | 'long' =
      topStyle === 'shirtless' || topStyle === 'tank_top'
        ? 'none'
        : topStyle === 'tshirt' || topStyle === 'police_uniform' || topStyle === 'work_vest'
          ? 'short'
          : 'long';
    const sleeveHex =
      topStyle === 'letterman'
        ? accentHex
        : isOpenFrontCoat
          ? jacketHex
          : shirtHex;
    const upperArmHex = sleeveStyle === 'none' ? skinHex : sleeveHex;
    const forearmHex = sleeveStyle === 'long' ? sleeveHex : skinHex;

    for (const side of [-1, 1] as const) {
      const sign = side;
      const sx = sign * shoulderHalfX;
      const CLAV = boneIndexOf(side < 0 ? BONE_CLAVICLE_L : BONE_CLAVICLE_R);
      const UARM = boneIndexOf(side < 0 ? BONE_UPPER_ARM_L : BONE_UPPER_ARM_R);
      const FARM = boneIndexOf(side < 0 ? BONE_FOREARM_L : BONE_FOREARM_R);
      const HAND = boneIndexOf(side < 0 ? BONE_HAND_L : BONE_HAND_R);

      // Strictly ascending Y rings so every arm triangle faces outward!
      appendSkinnedLoft(
        acc,
        [
          {
            y: 0.75,
            offsetX: sx,
            rx: bp.forearmR * 0.34,
            rz: bp.forearmR * 0.5,
            offsetZ: -0.016,
            squareness: 0.28,
            boneIdx: [HAND, 0, 0, 0],
            boneWt: [1, 0, 0, 0],
            colorHex: skinShadowHex,
          },
          {
            y: 0.785,
            offsetX: sx,
            rx: bp.forearmR * 0.44,
            rz: bp.forearmR * 0.74,
            offsetZ: -0.008,
            squareness: 0.34,
            boneIdx: [HAND, 0, 0, 0],
            boneWt: [1, 0, 0, 0],
            colorHex: skinHex,
          },
          {
            y: 0.84,
            offsetX: sx,
            rx: bp.forearmR * 0.56,
            rz: bp.forearmR * 0.84,
            squareness: 0.38,
            boneIdx: [HAND, FARM, 0, 0],
            boneWt: [0.85, 0.15, 0, 0],
            colorHex: skinHex,
          },
          {
            y: 0.88,
            offsetX: sx,
            rx: bp.forearmR * 0.74,
            rz: bp.forearmR * 0.76,
            squareness: 0.24,
            boneIdx: [FARM, HAND, 0, 0],
            boneWt: [0.6, 0.4, 0, 0],
            colorHex:
              topStyle === 'shirtless'
                ? skinHex
                : side < 0 && (cfg.hasWatch ?? (cfg.role === 'special' || cfg.id === 'player'))
                  ? 0xd5dae2
                  : sleeveStyle === 'long'
                    ? jacketTrimHex
                    : skinHex,
          },
          {
            y: 0.94,
            offsetX: sx,
            rx: bp.forearmR * 0.8,
            rz: bp.forearmR * 0.8,
            squareness: 0.22,
            boneIdx: [FARM, 0, 0, 0],
            boneWt: [1, 0, 0, 0],
            colorHex: forearmHex,
          },
          {
            y: 1.045,
            offsetX: sx,
            rx: bp.forearmR * 1.02,
            rz: bp.forearmR * 1.0,
            squareness: 0.22,
            boneIdx: [FARM, UARM, 0, 0],
            boneWt: [0.88, 0.12, 0, 0],
            colorHex: forearmHex,
          },
          {
            y: 1.10,
            offsetX: sx,
            rx: bp.forearmR * 1.03,
            rz: bp.forearmR * 1.01,
            squareness: 0.22,
            boneIdx: [UARM, FARM, 0, 0],
            boneWt: [0.5, 0.5, 0, 0],
            colorHex: forearmHex,
          },
          {
            y: 1.16,
            offsetX: sx,
            rx: bp.forearmR * 1.03,
            rz: bp.forearmR * 1.0,
            squareness: 0.22,
            boneIdx: [UARM, FARM, 0, 0],
            boneWt: [0.92, 0.08, 0, 0],
            colorHex: sleeveStyle === 'none' || sleeveStyle === 'short' ? skinHex : upperArmHex,
          },
          {
            y: 1.188,
            offsetX: sx,
            rx: bp.upperArmR * 1.04,
            rz: bp.upperArmR * 1.02,
            squareness: 0.22,
            boneIdx: [UARM, 0, 0, 0],
            boneWt: [1, 0, 0, 0],
            colorHex: sleeveStyle === 'short' ? accentHex : upperArmHex,
          },
          {
            y: 1.255,
            offsetX: sx,
            rx: bp.upperArmR * 1.06,
            rz: bp.upperArmR * 1.04,
            squareness: 0.2,
            boneIdx: [UARM, 0, 0, 0],
            boneWt: [1, 0, 0, 0],
            colorHex: upperArmHex,
          },
          {
            y: 1.314,
            offsetX: sign * (shoulderHalfX - 0.012),
            rx: bp.deltoidR * 0.88,
            rz: bp.deltoidR * 0.88,
            squareness: 0.12,
            boneIdx: [UARM, CLAV, 0, 0],
            boneWt: [0.74, 0.26, 0, 0],
            colorHex: upperArmHex,
          },
          {
            y: 1.35,
            offsetX: sign * (shoulderHalfX - 0.044),
            rx: bp.upperArmR * 0.78,
            rz: bp.upperArmR * 0.82,
            squareness: 0.12,
            boneIdx: [CLAV, UARM, CHEST, 0],
            boneWt: [0.46, 0.32, 0.22, 0],
            colorHex: upperArmHex,
          },
          {
            y: 1.376,
            offsetX: sign * (shoulderHalfX - 0.082),
            rx: bp.upperArmR * 0.6,
            rz: bp.upperArmR * 0.66,
            squareness: 0.12,
            boneIdx: [CHEST, CLAV, 0, 0],
            boneWt: [0.64, 0.36, 0, 0],
            colorHex: upperArmHex,
          },
        ],
        12,
        true,
        false,
      );

      // Sculpted Thumb anchored cleanly on palm inner edge
      appendSkinnedBox(
        acc,
        sx - sign * bp.forearmR * 0.52,
        0.818,
        -bp.forearmR * 0.68,
        bp.forearmR * 0.34,
        0.048,
        bp.forearmR * 0.44,
        skinHex,
        [HAND, 0, 0, 0],
        [1, 0, 0, 0],
        0.24,
        0,
      );
    }

    // ── 3. Continuous Seamless Legs + Sleek Anatomical Footwear ──────────────
    const shortsMode = bottomStyle === 'shorts';
    const shinColorHex = shortsMode ? skinHex : pantsHex;
    const sockAreaHex = shortsMode ? sockHex : pantsHex;

    for (const side of [-1, 1] as const) {
      const lx = side * hipX;
      const THIGH = boneIndexOf(side < 0 ? BONE_THIGH_L : BONE_THIGH_R);
      const SHIN = boneIndexOf(side < 0 ? BONE_SHIN_L : BONE_SHIN_R);
      const FOOT = boneIndexOf(side < 0 ? BONE_FOOT_L : BONE_FOOT_R);
      const TOE = boneIndexOf(side < 0 ? BONE_TOE_L : BONE_TOE_R);

      appendSkinnedLoft(
        acc,
        [
          {
            y: 0.078,
            offsetX: lx,
            rx: bp.calfR * 0.88,
            rz: bp.calfR * 0.92,
            squareness: 0.28,
            boneIdx: [FOOT, SHIN, 0, 0],
            boneWt: [0.55, 0.45, 0, 0],
            colorHex: shoeStyle === 'boots' || shoeStyle === 'high_tops' ? shoeHex : sockAreaHex,
          },
          {
            y: 0.135,
            offsetX: lx,
            rx: bp.calfR * 0.95,
            rz: bp.calfR * 0.98,
            squareness: 0.24,
            boneIdx: [SHIN, FOOT, 0, 0],
            boneWt: [0.85, 0.15, 0, 0],
            colorHex: sockAreaHex,
          },
          {
            y: 0.15,
            offsetX: lx,
            rx: bp.calfR * 0.98,
            rz: bp.calfR * 1.0,
            squareness: 0.22,
            boneIdx: [SHIN, 0, 0, 0],
            boneWt: [1, 0, 0, 0],
            colorHex: shinColorHex,
          },
          {
            y: 0.34,
            offsetX: lx,
            rx: bp.calfR * 1.14,
            rz: bp.calfR * 1.12,
            squareness: 0.22,
            boneIdx: [SHIN, 0, 0, 0],
            boneWt: [1, 0, 0, 0],
            colorHex: shinColorHex,
          },
          {
            y: 0.435,
            offsetX: lx,
            rx: bp.calfR * 1.1,
            rz: bp.calfR * 1.1,
            squareness: 0.24,
            boneIdx: [SHIN, THIGH, 0, 0],
            boneWt: [0.7, 0.3, 0, 0],
            colorHex: shinColorHex,
          },
          {
            y: 0.452,
            offsetX: lx,
            rx: bp.calfR * 1.15,
            rz: bp.calfR * 1.15,
            squareness: 0.24,
            boneIdx: [SHIN, THIGH, 0, 0],
            boneWt: [0.64, 0.36, 0, 0],
            colorHex: shortsMode ? pantsTrimHex : pantsHex,
          },
          {
            y: 0.488,
            offsetX: lx,
            rx: bp.calfR * 1.13,
            rz: bp.calfR * 1.13,
            squareness: 0.24,
            boneIdx: [THIGH, SHIN, 0, 0],
            boneWt: [0.68, 0.32, 0, 0],
            colorHex: shortsMode ? pantsTrimHex : pantsHex,
          },
          {
            y: 0.68,
            offsetX: lx,
            rx: bp.thighR * 1.03,
            rz: bp.thighR * 1.03,
            squareness: 0.24,
            boneIdx: [THIGH, 0, 0, 0],
            boneWt: [1, 0, 0, 0],
            colorHex: pantsHex,
          },
          {
            y: 0.84,
            offsetX: lx * 0.95,
            rx: bp.thighR * 1.02,
            rz: bp.thighR * 1.02,
            squareness: 0.26,
            boneIdx: [THIGH, HIPS, 0, 0],
            boneWt: [0.74, 0.26, 0, 0],
            colorHex: pantsHex,
          },
          {
            y: 0.885,
            offsetX: lx * 0.84,
            rx: bp.thighR * 0.9,
            rz: bp.thighR * 0.9,
            squareness: 0.28,
            boneIdx: [HIPS, THIGH, 0, 0],
            boneWt: [0.7, 0.3, 0, 0],
            colorHex: shadeHex(pantsHex, 0.95),
          },
        ],
        12,
        true,
        false,
      );

      // Sleek Sculpted Shoe (Heel -> Midsole -> Upper -> Ankle Collar) + Tapered Toe Box
      appendSkinnedLoft(
        acc,
        [
          {
            y: 0.0,
            offsetX: lx,
            rx: 0.055,
            rz: 0.098,
            offsetZ: -0.025,
            squareness: 0.4,
            boneIdx: [FOOT, TOE, 0, 0],
            boneWt: [0.7, 0.3, 0, 0],
            colorHex: soleHex,
          },
          {
            y: 0.016,
            offsetX: lx,
            rx: 0.057,
            rz: 0.1,
            offsetZ: -0.025,
            squareness: 0.4,
            boneIdx: [FOOT, TOE, 0, 0],
            boneWt: [0.7, 0.3, 0, 0],
            colorHex: midsoleHex,
          },
          {
            y: 0.048,
            offsetX: lx,
            rx: 0.055,
            rz: 0.092,
            offsetZ: -0.02,
            squareness: 0.36,
            boneIdx: [FOOT, TOE, 0, 0],
            boneWt: [0.74, 0.26, 0, 0],
            colorHex: shoeHex,
          },
          {
            y: 0.088,
            offsetX: lx,
            rx: bp.calfR * 0.92,
            rz: 0.064,
            offsetZ: -0.002,
            squareness: 0.28,
            boneIdx: [FOOT, SHIN, 0, 0],
            boneWt: [0.78, 0.22, 0, 0],
            colorHex: shoeHex,
          },
        ],
        12,
        true,
        true,
      );

      // Tapered rounded toe box weighted strongly to TOE bone
      appendSkinnedLoft(
        acc,
        [
          {
            y: 0.0,
            offsetX: lx,
            rx: 0.051,
            rz: 0.052,
            offsetZ: -0.128,
            squareness: 0.34,
            boneIdx: [TOE, FOOT, 0, 0],
            boneWt: [0.85, 0.15, 0, 0],
            colorHex: soleHex,
          },
          {
            y: 0.015,
            offsetX: lx,
            rx: 0.052,
            rz: 0.053,
            offsetZ: -0.128,
            squareness: 0.34,
            boneIdx: [TOE, FOOT, 0, 0],
            boneWt: [0.85, 0.15, 0, 0],
            colorHex: midsoleHex,
          },
          {
            y: 0.042,
            offsetX: lx,
            rx: 0.046,
            rz: 0.046,
            offsetZ: -0.118,
            squareness: 0.28,
            boneIdx: [TOE, FOOT, 0, 0],
            boneWt: [0.85, 0.15, 0, 0],
            colorHex: shoeHex,
          },
        ],
        10,
        true,
        true,
      );
    }

    const bodyGeo = finalizeSkinnedGeo(acc);
    const skinnedMesh = new THREE.SkinnedMesh(bodyGeo, this.bodyMat);
    skinnedMesh.castShadow = true;
    skinnedMesh.receiveShadow = true;
    skinnedMesh.frustumCulled = false;

    root.add(hips);
    root.add(skinnedMesh);
    root.updateMatrixWorld(true);

    const skeleton = new THREE.Skeleton(orderedBones);
    skinnedMesh.bind(skeleton);
    skeleton.pose();

    // Attach contoured head + hair + glasses + facial expression atlas directly to Head Bone
    const headResult = this.lib.buildHeadAssembly(head, cfg, bp, true);

    // Optional front collar chain seated strictly along front collarbone
    if (cfg.hasChain) {
      const chainMat = this.lib.colorMat(
        cfg.specialId === 'mersad' || cfg.specialId === 'sajjad' ? 0xd8ad44 : 0xc0c8d2,
        0.26,
        0.85,
      );
      const chainR = bp.neckR * (cfg.shirtless ? 1.15 : 1.06);
      const chain = new THREE.Mesh(
        this.lib.getCachedGeo(`chainarc:${chainR.toFixed(3)}`, () => new THREE.TorusGeometry(chainR, 0.006, 6, 14, Math.PI)),
        chainMat,
      );
      chain.rotation.set(-Math.PI * 0.28, Math.PI, Math.PI);
      chain.position.set(0, 0.188, -bp.chestD * 0.18);
      chest.add(chain);
    }

    // Optional Cigarette in Amir's right hand bone
    let cigaretteSmokeTip: THREE.Mesh | undefined;
    if (cfg.hasCigarette) {
      const cig = new THREE.Mesh(
        this.lib.getCachedGeo('cig', () => new THREE.CylinderGeometry(0.01, 0.01, 0.105, 6)),
        this.lib.colorMat(0xf4f2eb, 0.85),
      );
      cig.rotation.x = Math.PI / 2;
      cig.position.set(0, -0.055, -0.068);
      handR.add(cig);
      const ember = new THREE.Mesh(
        this.lib.getCachedGeo('ember', () => new THREE.SphereGeometry(0.013, 6, 6)),
        this.lib.colorMat(0xff5a1f, 0.4),
      );
      ember.position.set(0, -0.055, -0.12);
      handR.add(ember);
      cigaretteSmokeTip = new THREE.Mesh(
        this.lib.getCachedGeo('smoke', () => new THREE.SphereGeometry(0.03, 6, 6)),
        this.lib.colorMat(0xdcdcdc, 0.9),
      );
      cigaretteSmokeTip.position.set(0, -0.015, -0.12);
      cigaretteSmokeTip.visible = false;
      handR.add(cigaretteSmokeTip);
    }

    // Dedicated Weapon Socket on Right Hand
    const weaponMount = new THREE.Group();
    weaponMount.name = 'weapon-mount';
    weaponMount.position.set(0, -0.065, -0.024);
    handR.add(weaponMount);

    root.scale.setScalar(cfg.heightScale);

    // ── THREE.AnimationMixer State & Upper-Body Masked Blending Graph ────────
    const clips = SkeletalRigBuilder.getClips();
    const lowerClips = SkeletalRigBuilder.getLowerClips();
    const mixer = new THREE.AnimationMixer(root);
    const fullActions = new Map<SkeletalClipName, THREE.AnimationAction>();
    const lowerActions = new Map<SkeletalClipName, THREE.AnimationAction>();
    for (const [k, clip] of Object.entries(clips) as Array<[SkeletalClipName, THREE.AnimationClip]>) {
      const act = mixer.clipAction(clip);
      act.enabled = true;
      fullActions.set(k, act);
      const lClip = lowerClips[k];
      if (lClip) {
        const lAct = mixer.clipAction(lClip);
        lAct.enabled = true;
        lowerActions.set(k, lAct);
      }
    }

    let activePrimary: SkeletalClipName = 'idle';
    let activeSecondary: SkeletalClipName | null = null;
    let activeUpperClip: SkeletalClipName | null = null;
    let postMixerHook: ((bonesByName: Record<string, THREE.Bone>) => void) | null = null;
    let activeUpperWeight = 0;
    let activeUpperTargetWeight = 0;
    let upperFadeRate = 10;

    interface RunningOneShot {
      clip: SkeletalClipName;
      action: THREE.AnimationAction;
      elapsed: number;
      fadeOutStart: number;
      fadeOutSec: number;
      fadingOut: boolean;
      clampEnd: boolean;
    }
    const oneShots = new Map<SkeletalClipName, RunningOneShot>();

    const baseAction = fullActions.get('idle')!;
    baseAction.reset().setEffectiveWeight(1).play();
    const baseLower = lowerActions.get('idle');
    if (baseLower) {
      baseLower.reset().setEffectiveWeight(0).play();
    }

    const CYCLIC_GAITS = new Set<SkeletalClipName>([
      'walk_fwd',
      'run_fwd',
      'sprint_fwd',
      'walk_back',
      'strafe_left',
      'strafe_right',
      'npc_walk_casual',
      'npc_walk_swagger',
    ]);

    const syncClipPair = (
      clipName: SkeletalClipName,
      totalWeight: number,
      timeScale: number,
      upperMaskAmt: number,
      resetTime = false,
      matchNormalizedPhase: number | null = null,
    ) => {
      const fAct = fullActions.get(clipName);
      if (!fAct) return;
      const lAct = lowerActions.get(clipName);
      if (resetTime) {
        fAct.reset();
        if (matchNormalizedPhase !== null) {
          const dur = fAct.getClip().duration;
          if (dur > 0.01) fAct.time = (matchNormalizedPhase % 1) * dur;
        }
        fAct.play();
        if (lAct) {
          lAct.reset();
          lAct.time = fAct.time;
          lAct.play();
        }
      } else if (matchNormalizedPhase !== null && CYCLIC_GAITS.has(clipName)) {
        const dur = fAct.getClip().duration;
        if (dur > 0.01) {
          const targetT = (matchNormalizedPhase % 1) * dur;
          // Gently lock phase when acting as secondary blend layer so legs never scissor out of phase
          fAct.time = targetT;
        }
      }
      fAct.setEffectiveTimeScale(timeScale);
      if (lAct) {
        // Keep exact phase locked between full-body and lower-body masked action
        if (!fAct.isRunning()) fAct.play();
        if (!lAct.isRunning()) lAct.play();
        lAct.time = fAct.time;
        lAct.setEffectiveTimeScale(timeScale);
        fAct.setEffectiveWeight(totalWeight * (1 - upperMaskAmt));
        lAct.setEffectiveWeight(totalWeight * upperMaskAmt);
      } else {
        if (!fAct.isRunning()) fAct.play();
        fAct.setEffectiveWeight(totalWeight);
      }
    };

    const getUpperOverrideFactor = (): number => {
      let maxActionWeight = activeUpperWeight;
      for (const shot of oneShots.values()) {
        if (shot.action.isRunning()) {
          maxActionWeight = Math.max(maxActionWeight, shot.action.getEffectiveWeight());
        }
      }
      return THREE.MathUtils.clamp(maxActionWeight, 0, 1);
    };

    let lastPrimaryWeight = 1;
    let lastPrimaryScale = 1;
    let lastSecWeight = 0;
    let lastSecScale = 1;

    const playLocomotion = (
      primaryClip: SkeletalClipName,
      blendSec = 0.14,
      timeScale = 1.0,
      secondary: { clip: SkeletalClipName; weight: number } | null = null,
    ) => {
      const fAct = fullActions.get(primaryClip);
      if (!fAct) return;

      const secWeight = secondary && secondary.weight > 0.02 && secondary.clip !== primaryClip ? Math.min(0.95, secondary.weight) : 0;
      const priWeight = secWeight > 0 ? Math.max(0.05, 1 - secWeight) : 1;
      const mask = getUpperOverrideFactor();

      if (primaryClip !== activePrimary) {
        const prevFull = fullActions.get(activePrimary);
        const prevLower = lowerActions.get(activePrimary);
        const fadeDur = Math.max(0.04, blendSec);
        let phaseToCarry: number | null = null;
        if (CYCLIC_GAITS.has(activePrimary) && CYCLIC_GAITS.has(primaryClip) && prevFull) {
          const prevDur = prevFull.getClip().duration;
          if (prevDur > 0.01) phaseToCarry = prevFull.time / prevDur;
        }
        syncClipPair(primaryClip, priWeight, timeScale, mask, true, phaseToCarry);
        if (prevFull && prevFull !== fAct) {
          prevFull.fadeOut(fadeDur);
          prevLower?.fadeOut(fadeDur);
        }
        fAct.fadeIn(fadeDur);
        lowerActions.get(primaryClip)?.fadeIn(fadeDur);
        activePrimary = primaryClip;
      } else {
        syncClipPair(primaryClip, priWeight, timeScale, mask, false, null);
      }
      lastPrimaryWeight = priWeight;
      lastPrimaryScale = timeScale;

      if (secWeight > 0 && secondary) {
        const nomPri = CLIP_NOMINAL_SPEEDS[primaryClip];
        const nomSec = CLIP_NOMINAL_SPEEDS[secondary.clip];
        const secScale = nomPri && nomSec ? timeScale * (nomPri / nomSec) : timeScale;
        const resetSec = activeSecondary !== secondary.clip;
        if (resetSec && activeSecondary) {
          fullActions.get(activeSecondary)?.fadeOut(0.12);
          lowerActions.get(activeSecondary)?.fadeOut(0.12);
        }
        let secPhaseMatch: number | null = null;
        if (CYCLIC_GAITS.has(primaryClip) && CYCLIC_GAITS.has(secondary.clip)) {
          const priDur = fAct.getClip().duration;
          if (priDur > 0.01) secPhaseMatch = fAct.time / priDur;
        }
        syncClipPair(secondary.clip, secWeight, secScale, mask, resetSec, secPhaseMatch);
        activeSecondary = secondary.clip;
        lastSecWeight = secWeight;
        lastSecScale = secScale;
      } else if (activeSecondary) {
        fullActions.get(activeSecondary)?.fadeOut(0.12);
        lowerActions.get(activeSecondary)?.fadeOut(0.12);
        activeSecondary = null;
        lastSecWeight = 0;
      }
    };

    const setUpperBodyLayer = (clip: SkeletalClipName | null, weight = 1.0, blendSec = 0.12) => {
      upperFadeRate = 1 / Math.max(0.03, blendSec);
      if (clip === null) {
        if (activeUpperClip) {
          fullActions.get(activeUpperClip)?.fadeOut(blendSec);
          activeUpperClip = null;
        }
        activeUpperTargetWeight = 0;
        return;
      }
      const nextAct = fullActions.get(clip);
      if (!nextAct) return;
      activeUpperTargetWeight = THREE.MathUtils.clamp(weight, 0, 1);
      if (activeUpperClip !== clip) {
        if (activeUpperClip) {
          fullActions.get(activeUpperClip)?.fadeOut(blendSec);
        }
        nextAct.reset().setEffectiveWeight(activeUpperTargetWeight).fadeIn(blendSec).play();
        activeUpperClip = clip;
        activeUpperWeight = activeUpperTargetWeight;
      } else {
        nextAct.setEffectiveWeight(activeUpperTargetWeight);
        activeUpperWeight = activeUpperTargetWeight;
      }
    };

    const triggerAction = (
      clip: SkeletalClipName,
      opts?: { blendIn?: number; blendOut?: number; timeScale?: number; clampEnd?: boolean },
    ) => {
      const act = fullActions.get(clip);
      if (!act) return;
      const ts = opts?.timeScale ?? 1.0;
      const blendOut = opts?.blendOut ?? 0.12;
      const clampEnd = Boolean(opts?.clampEnd);
      act.stop();
      act.reset();
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = clampEnd;
      act.setEffectiveTimeScale(ts);
      act.setEffectiveWeight(1.0);
      act.fadeIn(opts?.blendIn ?? 0.05);
      act.play();

      oneShots.set(clip, {
        clip,
        action: act,
        elapsed: 0,
        fadeOutStart: (act.getClip().duration / Math.max(0.1, ts)) * 0.78,
        fadeOutSec: blendOut,
        fadingOut: false,
        clampEnd,
      });
    };

    const stopAction = (clip: SkeletalClipName, fadeSec = 0.1) => {
      const act = fullActions.get(clip);
      if (act && act.isRunning()) {
        act.fadeOut(fadeSec);
      }
      oneShots.delete(clip);
    };

    const setPostMixerHook = (hook: ((bonesByName: Record<string, THREE.Bone>) => void) | null) => {
      postMixerHook = hook;
    };

    const updateMixer = (dt: number) => {
      if (activeUpperClip === null && activeUpperWeight > 0) {
        activeUpperWeight = Math.max(0, activeUpperWeight - dt * upperFadeRate);
      }

      for (const [k, shot] of oneShots.entries()) {
        shot.elapsed += dt;
        if (!shot.clampEnd && !shot.fadingOut && shot.elapsed >= shot.fadeOutStart) {
          shot.fadingOut = true;
          if (shot.action.isRunning()) {
            shot.action.fadeOut(shot.fadeOutSec);
          }
        }
        if (!shot.action.isRunning() && shot.elapsed > 0.08) {
          oneShots.delete(k);
        }
      }

      // Keep locomotion lower-body mask synchronized every frame as actions fade in/out
      const mask = getUpperOverrideFactor();
      if (lowerActions.has(activePrimary)) {
        const fAct = fullActions.get(activePrimary)!;
        const lAct = lowerActions.get(activePrimary)!;
        if (fAct.isRunning() || lAct.isRunning()) {
          syncClipPair(activePrimary, lastPrimaryWeight, lastPrimaryScale, mask, false);
        }
      }
      if (activeSecondary && lowerActions.has(activeSecondary)) {
        syncClipPair(activeSecondary, lastSecWeight, lastSecScale, mask, false);
      }

      mixer.update(dt);
      postMixerHook?.(bonesByName);
      skeleton.update();
    };

    const getPhaseNormalized = () => {
      const act = fullActions.get(activePrimary);
      if (!act) return 0;
      const d = act.getClip().duration || 1;
      return (act.time % d) / d;
    };

    return {
      root,
      skinnedMesh,
      skeleton,
      mixer,
      bonesByName,
      weaponMount,
      cigaretteSmokeTip,
      playLocomotion,
      setUpperBodyLayer,
      triggerAction,
      stopAction,
      setPostMixerHook,
      updateMixer,
      getPhaseNormalized,
      setExpression: headResult.setExpression,
      setDetailLod: headResult.setDetailLod,
      dispose: () => {
        oneShots.clear();
        mixer.stopAllAction();
        skeleton.dispose();
        bodyGeo.dispose();
        for (const g of headResult.mergedGeos) g.dispose();
      },
    };
  }

  public dispose(): void {
    this.bodyMat.dispose();
    this.bodyTex.dispose();
  }
}
