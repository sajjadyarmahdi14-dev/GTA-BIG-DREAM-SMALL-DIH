import * as THREE from 'three';
import type {
  DistrictKind,
  MiniMapLandmark,
  MiniMapRect,
  RegionalNpcAnchor,
  SurfaceType,
} from '../core/Types.ts';
import {
  BLOCK_SIZE,
  ROAD_TOP_Y,
  SECONDARY_STREET_WIDTH,
  SIDEWALK_TOP_Y,
} from './WorldMapData.ts';

export type FacadeKind = 'stucco' | 'brick' | 'glass' | 'industrial';

export interface StructuredBuildingSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  facade: FacadeKind;
  roofColor: number;
  baseY?: number;
  hasParapet?: boolean;
  hasWaterTower?: boolean;
  hasHvac?: boolean;
  awningColor?: number;
  neonAccentColor?: number;
}

export interface CityBlockContext {
  sceneRoot: THREE.Group;
  miniMapRects: MiniMapRect[];
  miniMapLandmarks: MiniMapLandmark[];
  npcAnchors: RegionalNpcAnchor[];
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  getTintMat: (color: number, roughness?: number, metalness?: number) => THREE.MeshStandardMaterial;
  addStaticBox: (
    id: string,
    x: number,
    yBottom: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    surface: SurfaceType,
    castShadow?: boolean,
    receiveShadow?: boolean,
  ) => THREE.Mesh;
  addVisualBox: (
    x: number,
    yBottom: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    castShadow?: boolean,
    receiveShadow?: boolean,
  ) => THREE.Mesh;
  addStaticCylinderCollider: (
    id: string,
    x: number,
    centerY: number,
    z: number,
    radius: number,
    halfHeight: number,
  ) => void;
  buildBuilding: (spec: StructuredBuildingSpec) => void;
  placeTree: (x: number, z: number, groundY: number, scale?: number, withCollider?: boolean) => void;
  placeBench: (x: number, z: number, yaw: number, groundY: number, withCollider?: boolean) => void;
  placeCrateCluster: (x: number, z: number, groundY: number) => void;
  placeDumpster: (x: number, z: number, groundY: number) => void;
  placeTrashBin: (x: number, z: number, groundY: number) => void;
  placeFence: (x: number, z: number, groundY: number, w: number, h: number, d: number, color?: number) => void;
  placeFuelBarrel: (x: number, z: number, groundY: number) => void;
  placeRoadSign: (x: number, z: number, groundY: number, yaw: number, color: number) => void;
  materials: {
    sidewalk: THREE.MeshStandardMaterial;
    grass: THREE.MeshStandardMaterial;
    plaza: THREE.MeshStandardMaterial;
    asphalt: THREE.MeshStandardMaterial;
    concrete: THREE.MeshStandardMaterial;
    darkMetal: THREE.MeshStandardMaterial;
    crate: THREE.MeshStandardMaterial;
    water: THREE.MeshStandardMaterial;
    lampGlow: THREE.MeshStandardMaterial;
    neonPink: THREE.MeshStandardMaterial;
    neonCyan: THREE.MeshStandardMaterial;
    neonGold: THREE.MeshStandardMaterial;
  };
}

export function blockHash(bx: number, bz: number, salt = 0): number {
  let h = (bx * 73856093) ^ (bz * 19349663) ^ (salt * 83492791);
  h = ((h >>> 16) ^ h) * 0x45d9f3b;
  h = ((h >>> 16) ^ h) * 0x45d9f3b;
  h = (h >>> 16) ^ h;
  return ((h >>> 0) % 10000) / 10000;
}

function addBlockAnchors(
  ctx: CityBlockContext,
  district: DistrictKind,
  pts: Array<{
    x: number;
    z: number;
    y?: number;
    yaw?: number;
    behavior?: RegionalNpcAnchor['behavior'];
  }>,
): void {
  for (const p of pts) {
    ctx.npcAnchors.push({
      x: p.x,
      y: p.y ?? SIDEWALK_TOP_Y,
      z: p.z,
      yaw: p.yaw,
      district,
      behavior: p.behavior ?? 'walk',
    });
  }
}

export function buildExpandedDistrictBlock(
  ctx: CityBlockContext,
  bx: number,
  bz: number,
  kind: DistrictKind,
): void {
  switch (kind) {
    case 'park':
      buildParkBlock(ctx, bx, bz);
      break;
    case 'downtown':
      buildDowntownBlock(ctx, bx, bz);
      break;
    case 'commercial':
      buildCommercialBlock(ctx, bx, bz);
      break;
    case 'nightlife':
      buildNightlifeBlock(ctx, bx, bz);
      break;
    case 'industrial':
      buildIndustrialBlock(ctx, bx, bz);
      break;
    case 'residential':
      buildResidentialBlock(ctx, bx, bz);
      break;
    case 'suburbs':
      buildSuburbBlock(ctx, bx, bz);
      break;
  }
}

function buildStandardBlockPad(
  ctx: CityBlockContext,
  bx: number,
  bz: number,
  mat: THREE.Material,
  surface: SurfaceType,
  miniMapKind: MiniMapRect['kind'],
): void {
  ctx.addStaticBox(
    `pad-${bx}-${bz}`,
    bx,
    0,
    bz,
    BLOCK_SIZE,
    SIDEWALK_TOP_Y,
    BLOCK_SIZE,
    mat,
    surface,
    false,
    true,
  );
  ctx.miniMapRects.push({
    x: bx,
    z: bz,
    width: BLOCK_SIZE,
    depth: BLOCK_SIZE,
    kind: miniMapKind,
  });
}

function buildDowntownBlock(ctx: CityBlockContext, bx: number, bz: number): void {
  buildStandardBlockPad(ctx, bx, bz, ctx.materials.sidewalk, 'SIDEWALK', 'block');

  // Landmark: Financial Spire at (0, -192)
  if (bx === 0 && bz === -192) {
    ctx.buildBuilding({
      x: bx,
      z: bz,
      w: 32,
      d: 32,
      h: 9.0,
      facade: 'stucco',
      roofColor: 0x3b444f,
      hasParapet: true,
    });
    ctx.buildBuilding({
      x: bx,
      z: bz,
      w: 22,
      d: 22,
      h: 26,
      baseY: SIDEWALK_TOP_Y + 9.0,
      facade: 'glass',
      roofColor: 0x26323d,
      hasParapet: true,
    });
    ctx.buildBuilding({
      x: bx,
      z: bz,
      w: 14,
      d: 14,
      h: 19,
      baseY: SIDEWALK_TOP_Y + 35.0,
      facade: 'glass',
      roofColor: 0x1d2630,
      hasParapet: true,
      hasHvac: true,
    });
    // Crown spire antenna
    const spire = new THREE.Mesh(
      ctx.trackGeo(new THREE.CylinderGeometry(0.18, 0.45, 9.5, 6)),
      ctx.materials.darkMetal,
    );
    spire.position.set(bx, SIDEWALK_TOP_Y + 58.8, bz);
    ctx.sceneRoot.add(spire);
    const beacon = new THREE.Mesh(
      ctx.trackGeo(new THREE.SphereGeometry(0.42, 8, 6)),
      ctx.materials.neonCyan,
    );
    beacon.position.set(bx, SIDEWALK_TOP_Y + 63.6, bz);
    ctx.sceneRoot.add(beacon);

    ctx.placeBench(bx - 19, bz, Math.PI / 2, SIDEWALK_TOP_Y);
    ctx.placeBench(bx + 19, bz, -Math.PI / 2, SIDEWALK_TOP_Y);
    ctx.placeTree(bx - 19, bz + 18, SIDEWALK_TOP_Y, 1.0);
    ctx.placeTree(bx + 19, bz + 18, SIDEWALK_TOP_Y, 1.0);
    ctx.miniMapLandmarks.push({ name: 'FINANCIAL SPIRE', x: bx, z: bz, kind: 'downtown' });
    addBlockAnchors(ctx, 'downtown', [
      { x: bx - 19, z: bz + 10, behavior: 'walk' },
      { x: bx + 19, z: bz - 10, behavior: 'walk' },
      { x: bx, z: bz + 20, behavior: 'stand_chat' },
    ]);
    return;
  }

  const r1 = blockHash(bx, bz, 1);
  const r2 = blockHash(bx, bz, 2);
  if (r1 > 0.45) {
    const hMain = 26 + Math.floor(r2 * 18);
    const hSide = 16 + Math.floor(r1 * 14);
    ctx.buildBuilding({
      x: bx - 9,
      z: bz - 3,
      w: 18,
      d: 30,
      h: hMain,
      facade: r2 > 0.4 ? 'glass' : 'brick',
      roofColor: 0x2e3740,
      hasParapet: true,
      hasHvac: true,
      awningColor: 0x2b5075,
    });
    ctx.buildBuilding({
      x: bx + 11,
      z: bz + 3,
      w: 15,
      d: 26,
      h: hSide,
      facade: 'stucco',
      roofColor: 0x5c5349,
      hasParapet: true,
      hasWaterTower: r2 < 0.5,
    });
  } else {
    const hTower = 30 + Math.floor(r2 * 16);
    ctx.buildBuilding({
      x: bx,
      z: bz - 2,
      w: 30,
      d: 28,
      h: 7,
      facade: 'brick',
      roofColor: 0x453e38,
      hasParapet: true,
    });
    ctx.buildBuilding({
      x: bx,
      z: bz - 2,
      w: 20,
      d: 18,
      h: hTower,
      baseY: SIDEWALK_TOP_Y + 7,
      facade: 'glass',
      roofColor: 0x24303a,
      hasParapet: true,
      hasHvac: true,
    });
  }

  ctx.placeTree(bx - 19, bz + 19, SIDEWALK_TOP_Y, 0.95);
  ctx.placeTree(bx + 19, bz - 19, SIDEWALK_TOP_Y, 0.95);
  ctx.placeTrashBin(bx + 20, bz + 18, SIDEWALK_TOP_Y);
  addBlockAnchors(ctx, 'downtown', [
    { x: bx - 20.5, z: bz, behavior: 'walk' },
    { x: bx + 20.5, z: bz + 6, behavior: 'walk' },
    { x: bx, z: bz + 20.5, behavior: 'stand_chat' },
  ]);
}

function buildCommercialBlock(ctx: CityBlockContext, bx: number, bz: number): void {
  buildStandardBlockPad(ctx, bx, bz, ctx.materials.sidewalk, 'SIDEWALK', 'commercial');

  // Landmark: Jelly Mall & Cineplex at (192, -64)
  if (bx === 192 && bz === -64) {
    ctx.buildBuilding({
      x: bx,
      z: bz - 5,
      w: 38,
      d: 24,
      h: 11,
      facade: 'glass',
      roofColor: 0x38414a,
      hasParapet: true,
      hasHvac: true,
      awningColor: 0xc94238,
      neonAccentColor: 0xffba2b,
    });
    ctx.addStaticBox(
      `mall-plaza-${bx}-${bz}`,
      bx,
      SIDEWALK_TOP_Y,
      bz + 14,
      36,
      0.06,
      14,
      ctx.materials.plaza,
      'PLAZA',
    );
    ctx.placeBench(bx - 10, bz + 14, 0, SIDEWALK_TOP_Y + 0.06);
    ctx.placeBench(bx + 10, bz + 14, 0, SIDEWALK_TOP_Y + 0.06);
    ctx.placeTree(bx - 18, bz + 18, SIDEWALK_TOP_Y, 1.05);
    ctx.placeTree(bx + 18, bz + 18, SIDEWALK_TOP_Y, 1.05);
    ctx.miniMapLandmarks.push({ name: 'JELLY MALL', x: bx, z: bz, kind: 'commercial' });
    addBlockAnchors(ctx, 'commercial', [
      { x: bx - 12, z: bz + 11, y: SIDEWALK_TOP_Y + 0.06, behavior: 'stand_chat' },
      { x: bx + 12, z: bz + 11, y: SIDEWALK_TOP_Y + 0.06, behavior: 'bench_linger' },
      { x: bx, z: bz + 18, y: SIDEWALK_TOP_Y + 0.06, behavior: 'walk' },
    ]);
    return;
  }

  // Harborview Auto Showroom at (192, -192)
  if (bx === 192 && bz === -192) {
    ctx.addStaticBox(
      `autoshow-lot-${bx}-${bz}`,
      bx,
      SIDEWALK_TOP_Y,
      bz + 9,
      40,
      0.04,
      20,
      ctx.materials.asphalt,
      'ASPHALT',
    );
    ctx.buildBuilding({
      x: bx,
      z: bz - 11,
      w: 34,
      d: 14,
      h: 7.5,
      facade: 'glass',
      roofColor: 0x333c44,
      hasParapet: true,
      awningColor: 0x2f6ba3,
    });
    ctx.miniMapLandmarks.push({ name: 'AUTO MALL', x: bx, z: bz, kind: 'commercial' });
    addBlockAnchors(ctx, 'commercial', [
      { x: bx - 16, z: bz + 20, behavior: 'walk' },
      { x: bx + 16, z: bz + 20, behavior: 'walk' },
    ]);
    return;
  }

  const r1 = blockHash(bx, bz, 3);
  const r2 = blockHash(bx, bz, 4);
  const awningPalette = [0xb24a32, 0x2e5e8a, 0x2f7053, 0xc7892e, 0x7a3a6b];
  const awningA = awningPalette[Math.floor(r1 * awningPalette.length)];
  const awningB = awningPalette[Math.floor(r2 * awningPalette.length)];

  if (r1 > 0.5) {
    ctx.buildBuilding({
      x: bx - 11,
      z: bz - 2,
      w: 15,
      d: 30,
      h: 8 + Math.floor(r2 * 5),
      facade: 'brick',
      roofColor: 0x52423c,
      hasParapet: true,
      awningColor: awningA,
    });
    ctx.buildBuilding({
      x: bx + 11,
      z: bz + 2,
      w: 15,
      d: 26,
      h: 7 + Math.floor(r1 * 6),
      facade: 'stucco',
      roofColor: 0x6f6052,
      hasParapet: true,
      hasWaterTower: r2 > 0.65,
      awningColor: awningB,
    });
    ctx.placeBench(bx, bz - 6, 0, SIDEWALK_TOP_Y);
    ctx.placeTrashBin(bx, bz + 12, SIDEWALK_TOP_Y);
    addBlockAnchors(ctx, 'commercial', [
      { x: bx, z: bz, behavior: 'stand_chat' },
      { x: bx - 20.5, z: bz + 8, behavior: 'walk' },
      { x: bx + 20.5, z: bz - 8, behavior: 'walk' },
    ]);
  } else {
    // Corner strip mall + parking forecourt
    ctx.addStaticBox(
      `shop-lot-${bx}-${bz}`,
      bx + 6,
      SIDEWALK_TOP_Y,
      bz + 8,
      26,
      0.04,
      20,
      ctx.materials.asphalt,
      'ASPHALT',
    );
    ctx.buildBuilding({
      x: bx - 3,
      z: bz - 11,
      w: 32,
      d: 14,
      h: 7.5 + Math.floor(r2 * 4),
      facade: r2 > 0.45 ? 'stucco' : 'brick',
      roofColor: 0x5c4f44,
      hasParapet: true,
      awningColor: awningA,
    });
    ctx.placeTree(bx - 19, bz + 14, SIDEWALK_TOP_Y, 1.0);
    ctx.placeDumpster(bx - 18, bz - 16, SIDEWALK_TOP_Y);
    addBlockAnchors(ctx, 'commercial', [
      { x: bx - 10, z: bz - 2, behavior: 'walk' },
      { x: bx + 12, z: bz - 2, behavior: 'stand_chat' },
    ]);
  }
}

function buildNightlifeBlock(ctx: CityBlockContext, bx: number, bz: number): void {
  buildStandardBlockPad(ctx, bx, bz, ctx.materials.plaza, 'PLAZA', 'nightlife');

  const isMirage = bx === 192 && bz === 128;
  const r1 = blockHash(bx, bz, 5);
  const r2 = blockHash(bx, bz, 6);

  if (isMirage) {
    ctx.buildBuilding({
      x: bx,
      z: bz - 4,
      w: 32,
      d: 24,
      h: 12.5,
      facade: 'brick',
      roofColor: 0x262133,
      hasParapet: true,
      awningColor: 0x8f1f58,
      neonAccentColor: 0xff3e9d,
    });
    // Framed Art-Deco illuminated rooftop marquee signboard
    const signFrame = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(16.8, 2.8, 0.95)),
      ctx.materials.darkMetal,
    );
    signFrame.position.set(bx, SIDEWALK_TOP_Y + 14.0, bz + 7.45);
    ctx.sceneRoot.add(signFrame);
    const signFace = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(15.6, 1.5, 0.16)),
      ctx.materials.neonCyan,
    );
    signFace.position.set(bx, SIDEWALK_TOP_Y + 14.0, bz + 7.95);
    ctx.sceneRoot.add(signFace);
    const signTrim = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(16.2, 0.24, 0.2)),
      ctx.materials.neonPink,
    );
    signTrim.position.set(bx, SIDEWALK_TOP_Y + 15.05, bz + 7.95);
    ctx.sceneRoot.add(signTrim);

    // Velvet queue stanchions with brass spherical tops
    const brassMat = ctx.getTintMat(0xd4a438, 0.28, 0.82);
    const velvetMat = ctx.getTintMat(0x8c183c, 0.72);
    for (const qx of [-5, -2.5, 2.5, 5]) {
      const post = new THREE.Mesh(
        ctx.trackGeo(new THREE.CylinderGeometry(0.06, 0.11, 0.92, 6)),
        brassMat,
      );
      post.position.set(bx + qx, SIDEWALK_TOP_Y + 0.46, bz + 12.5);
      ctx.sceneRoot.add(post);
      const finial = new THREE.Mesh(ctx.trackGeo(new THREE.SphereGeometry(0.085, 6, 6)), brassMat);
      finial.position.set(bx + qx, SIDEWALK_TOP_Y + 0.96, bz + 12.5);
      ctx.sceneRoot.add(finial);
    }
    for (const ropeX of [-3.75, 3.75]) {
      const rope = new THREE.Mesh(ctx.trackGeo(new THREE.BoxGeometry(2.5, 0.06, 0.06)), velvetMat);
      rope.position.set(bx + ropeX, SIDEWALK_TOP_Y + 0.78, bz + 12.5);
      ctx.sceneRoot.add(rope);
    }
    ctx.miniMapLandmarks.push({ name: 'CLUB MIRAGE', x: bx, z: bz, kind: 'nightlife' });
    addBlockAnchors(ctx, 'nightlife', [
      { x: bx - 3, z: bz + 14.5, behavior: 'club_queue' },
      { x: bx + 3.5, z: bz + 14.5, behavior: 'club_queue' },
      { x: bx - 16, z: bz + 17, behavior: 'stand_chat' },
      { x: bx + 18, z: bz + 6, behavior: 'walk' },
    ]);
    return;
  }

  const neonColors = [0xff3e9d, 0x2ef2ff, 0xffba2b];
  const neonA = neonColors[Math.floor(r1 * neonColors.length)];
  const neonB = neonColors[(Math.floor(r2 * neonColors.length) + 1) % neonColors.length];

  ctx.buildBuilding({
    x: bx - 10,
    z: bz - 2,
    w: 17,
    d: 28,
    h: 10 + Math.floor(r1 * 6),
    facade: 'brick',
    roofColor: 0x2b2430,
    hasParapet: true,
    awningColor: 0x6b204d,
    neonAccentColor: neonA,
  });
  ctx.buildBuilding({
    x: bx + 11,
    z: bz + 3,
    w: 15,
    d: 26,
    h: 9 + Math.floor(r2 * 5),
    facade: r2 > 0.5 ? 'glass' : 'stucco',
    roofColor: 0x332b3b,
    hasParapet: true,
    neonAccentColor: neonB,
  });

  // Grounded illuminated neon archway straddling the alley entrance
  for (const px of [bx - 2.35, bx + 4.35]) {
    const post = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(0.32, 4.9, 0.32)),
      ctx.materials.darkMetal,
    );
    post.position.set(px, SIDEWALK_TOP_Y + 2.45, bz + 12);
    ctx.sceneRoot.add(post);
  }
  const archFrame = new THREE.Mesh(
    ctx.trackGeo(new THREE.BoxGeometry(7.2, 0.56, 0.42)),
    ctx.materials.darkMetal,
  );
  archFrame.position.set(bx + 1, SIDEWALK_TOP_Y + 4.92, bz + 12);
  ctx.sceneRoot.add(archFrame);
  const arch = new THREE.Mesh(
    ctx.trackGeo(new THREE.BoxGeometry(6.8, 0.24, 0.46)),
    r1 > 0.5 ? ctx.materials.neonPink : ctx.materials.neonCyan,
  );
  arch.position.set(bx + 1, SIDEWALK_TOP_Y + 4.9, bz + 12);
  ctx.sceneRoot.add(arch);

  ctx.placeBench(bx + 1, bz - 16, 0, SIDEWALK_TOP_Y);
  ctx.placeTrashBin(bx - 18, bz + 18, SIDEWALK_TOP_Y);
  addBlockAnchors(ctx, 'nightlife', [
    { x: bx + 1, z: bz + 13, behavior: 'club_queue' },
    { x: bx - 20, z: bz + 8, behavior: 'walk' },
    { x: bx + 20, z: bz - 8, behavior: 'stand_chat' },
  ]);
}

function buildIndustrialBlock(ctx: CityBlockContext, bx: number, bz: number): void {
  buildStandardBlockPad(ctx, bx, bz, ctx.materials.asphalt, 'ASPHALT', 'industrial');

  // Active Construction Site at (-128, 192)
  if (bx === -128 && bz === 192) {
    // Concrete foundation pad & unfinished multi-level skeleton
    ctx.addStaticBox(
      `const-slab-${bx}-${bz}`,
      bx - 4,
      SIDEWALK_TOP_Y,
      bz + 2,
      24,
      0.8,
      24,
      ctx.materials.concrete,
      'PLAZA',
      true,
    );
    const craneMat = ctx.getTintMat(0xdea01e, 0.5, 0.35);
    ctx.addStaticBox(
      `crane-mast-${bx}-${bz}`,
      bx + 12,
      SIDEWALK_TOP_Y,
      bz - 12,
      2.6,
      28,
      2.6,
      craneMat,
      'PROP',
      true,
    );
    // Horizontal crane jib boom (high in sky, visual only)
    const jib = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(28, 1.8, 2.0)),
      craneMat,
    );
    jib.position.set(bx + 1, SIDEWALK_TOP_Y + 26.5, bz - 12);
    jib.castShadow = true;
    ctx.sceneRoot.add(jib);
    const counter = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(4.5, 2.4, 2.8)),
      ctx.materials.concrete,
    );
    counter.position.set(bx + 16, SIDEWALK_TOP_Y + 26.2, bz - 12);
    ctx.sceneRoot.add(counter);

    // Orange concrete jersey barriers along street edge
    const barrierMat = ctx.getTintMat(0xd46a24, 0.7);
    ctx.addStaticBox(
      `barrier-s-${bx}`,
      bx - 4,
      SIDEWALK_TOP_Y,
      bz + 20,
      22,
      1.05,
      1.1,
      barrierMat,
      'PROP',
      true,
    );
    ctx.placeCrateCluster(bx - 14, bz - 15, SIDEWALK_TOP_Y);
    ctx.placeFuelBarrel(bx - 11, bz - 15, SIDEWALK_TOP_Y);
    ctx.placeFuelBarrel(bx + 15, bz + 12, SIDEWALK_TOP_Y);
    ctx.placeFence(bx + 9, bz + 20, SIDEWALK_TOP_Y, 10, 1.05, 0.28, 0xb87638);
    ctx.miniMapLandmarks.push({ name: 'CONSTRUCTION SITE', x: bx, z: bz, kind: 'industrial' });
    addBlockAnchors(ctx, 'industrial', [
      { x: bx - 18, z: bz + 16, behavior: 'worker_idle' },
      { x: bx + 18, z: bz + 10, behavior: 'walk' },
    ]);
    return;
  }

  const r1 = blockHash(bx, bz, 7);
  const r2 = blockHash(bx, bz, 8);

  // Main factory / warehouse
  ctx.buildBuilding({
    x: bx - 6,
    z: bz - 5,
    w: 24,
    d: 22,
    h: 9 + Math.floor(r1 * 5),
    facade: 'industrial',
    roofColor: 0x454b52,
    hasHvac: true,
  });

  // Roll-up steel freight loading bay doors + yellow safety bollards along warehouse front
  const hazardMat = ctx.getTintMat(0xdca01d, 0.6);
  const shutterMat = ctx.getTintMat(0x4f565e, 0.55, 0.45);
  for (const bayX of [bx - 11.5, bx - 0.5]) {
    ctx.addVisualBox(bayX, SIDEWALK_TOP_Y, bz + 6.08, 4.6, 3.6, 0.16, ctx.materials.darkMetal, false, true);
    ctx.addVisualBox(bayX, SIDEWALK_TOP_Y + 0.08, bz + 6.14, 4.1, 3.3, 0.12, shutterMat, false, true);
    ctx.addVisualBox(bayX, SIDEWALK_TOP_Y + 3.5, bz + 6.18, 4.7, 0.22, 0.2, hazardMat, false, true);
    for (const bxOff of [-2.55, 2.55]) {
      const bollard = new THREE.Mesh(ctx.trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 1.05, 6)), hazardMat);
      bollard.position.set(bayX + bxOff, SIDEWALK_TOP_Y + 0.525, bz + 6.75);
      ctx.sceneRoot.add(bollard);
    }
  }

  if (r2 > 0.48) {
    // Cylindrical steel silos & connecting overhead pipe manifold + factory chimney stack
    const siloMat = ctx.getTintMat(0x8a929a, 0.45, 0.55);
    const collarMat = ctx.getTintMat(0xd96b27, 0.65);
    for (const sz of [bz - 12, bz - 4]) {
      const silo = new THREE.Mesh(
        ctx.trackGeo(new THREE.CylinderGeometry(2.6, 2.6, 11.5, 10)),
        siloMat,
      );
      silo.position.set(bx + 14, SIDEWALK_TOP_Y + 5.75, sz);
      silo.castShadow = true;
      ctx.sceneRoot.add(silo);
      const domeCap = new THREE.Mesh(ctx.trackGeo(new THREE.ConeGeometry(2.65, 1.1, 10)), siloMat);
      domeCap.position.set(bx + 14, SIDEWALK_TOP_Y + 12.0, sz);
      ctx.sceneRoot.add(domeCap);
      ctx.addStaticCylinderCollider(`silo-${bx}-${sz}`, bx + 14, SIDEWALK_TOP_Y + 5.75, sz, 2.7, 5.75);
    }
    const pipeBridge = new THREE.Mesh(ctx.trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 8.2, 6)), siloMat);
    pipeBridge.rotation.x = Math.PI / 2;
    pipeBridge.position.set(bx + 14, SIDEWALK_TOP_Y + 9.2, bz - 8);
    ctx.sceneRoot.add(pipeBridge);
    const stack = new THREE.Mesh(
      ctx.trackGeo(new THREE.CylinderGeometry(0.95, 1.35, 18, 10)),
      ctx.materials.darkMetal,
    );
    stack.position.set(bx - 12, SIDEWALK_TOP_Y + 13, bz - 10);
    stack.castShadow = true;
    ctx.sceneRoot.add(stack);
    const band = new THREE.Mesh(
      ctx.trackGeo(new THREE.CylinderGeometry(1.02, 1.05, 1.8, 10)),
      collarMat,
    );
    band.position.set(bx - 12, SIDEWALK_TOP_Y + 20.5, bz - 10);
    ctx.sceneRoot.add(band);
  } else {
    // Shipping containers (blue & rust red)
    const cRed = ctx.getTintMat(0x8e3a2d, 0.65);
    const cBlue = ctx.getTintMat(0x2d5478, 0.65);
    ctx.addStaticBox(
      `cont-a-${bx}-${bz}`,
      bx + 13,
      SIDEWALK_TOP_Y,
      bz + 10,
      6.4,
      2.9,
      2.6,
      cRed,
      'PROP',
      true,
    );
    ctx.addStaticBox(
      `cont-b-${bx}-${bz}`,
      bx + 13,
      SIDEWALK_TOP_Y + 2.9,
      bz + 10,
      6.4,
      2.9,
      2.6,
      cBlue,
      'PROP',
      true,
    );
  }

  ctx.placeCrateCluster(bx - 10, bz + 14, SIDEWALK_TOP_Y);
  ctx.placeFuelBarrel(bx - 7.5, bz + 14.5, SIDEWALK_TOP_Y);
  ctx.placeDumpster(bx + 14, bz + 16, SIDEWALK_TOP_Y);
  addBlockAnchors(ctx, 'industrial', [
    { x: bx - 19, z: bz + 16, behavior: 'worker_idle' },
    { x: bx + 18, z: bz - 16, behavior: 'walk' },
  ]);
}

function buildResidentialBlock(ctx: CityBlockContext, bx: number, bz: number): void {
  // Oakwood Pocket Basketball Court at (-192, -64)
  if (bx === -192 && bz === -64) {
    buildStandardBlockPad(ctx, bx, bz, ctx.materials.sidewalk, 'SIDEWALK', 'residential');
    const courtMat = ctx.getTintMat(0x3a6e7d, 0.85);
    ctx.addStaticBox(
      `bball-court-${bx}-${bz}`,
      bx,
      SIDEWALK_TOP_Y,
      bz,
      28,
      0.04,
      18,
      courtMat,
      'PLAZA',
    );
    for (const hx of [bx - 13.5, bx + 13.5]) {
      const pole = new THREE.Mesh(
        ctx.trackGeo(new THREE.CylinderGeometry(0.12, 0.14, 3.6, 6)),
        ctx.materials.darkMetal,
      );
      pole.position.set(hx, SIDEWALK_TOP_Y + 1.8, bz);
      ctx.sceneRoot.add(pole);
      const board = new THREE.Mesh(
        ctx.trackGeo(new THREE.BoxGeometry(0.18, 1.2, 1.8)),
        ctx.materials.concrete,
      );
      board.position.set(hx + (hx < bx ? 0.5 : -0.5), SIDEWALK_TOP_Y + 3.2, bz);
      ctx.sceneRoot.add(board);
    }
    ctx.placeBench(bx, bz - 14, 0, SIDEWALK_TOP_Y);
    ctx.placeBench(bx, bz + 14, Math.PI, SIDEWALK_TOP_Y);
    ctx.placeTree(bx - 19, bz - 18, SIDEWALK_TOP_Y, 1.05);
    ctx.placeTree(bx + 19, bz + 18, SIDEWALK_TOP_Y, 1.05);
    ctx.miniMapLandmarks.push({ name: 'OAKWOOD COURT', x: bx, z: bz, kind: 'residential' });
    addBlockAnchors(ctx, 'residential', [
      { x: bx - 4, z: bz, y: SIDEWALK_TOP_Y + 0.04, behavior: 'stand_chat' },
      { x: bx + 6, z: bz + 13, behavior: 'bench_linger' },
    ]);
    return;
  }

  // Split every alternate Residential block with an intimate 10m secondary side street
  const splitEw = Math.abs(bx + bz) % 128 === 0;
  if (splitEw) {
    const subDepth = (BLOCK_SIZE - SECONDARY_STREET_WIDTH) / 2; // 19m each row
    const offset = subDepth / 2 + SECONDARY_STREET_WIDTH / 2; // 14.5m
    for (const side of [-1, 1]) {
      const cz = bz + side * offset;
      ctx.addStaticBox(
        `res-subpad-${bx}-${bz}-${side}`,
        bx,
        0,
        cz,
        BLOCK_SIZE,
        SIDEWALK_TOP_Y,
        subDepth,
        ctx.materials.sidewalk,
        'SIDEWALK',
      );
      ctx.miniMapRects.push({
        x: bx,
        z: cz,
        width: BLOCK_SIZE,
        depth: subDepth,
        kind: 'residential',
      });
      // Visual secondary street lane marker at y=0.031 (ASPHALT collider already covers underneath)
      if (side === 1) {
        const lane = new THREE.Mesh(
          ctx.trackGeo(new THREE.BoxGeometry(BLOCK_SIZE, 0.008, SECONDARY_STREET_WIDTH)),
          ctx.materials.asphalt,
        );
        lane.position.set(bx, ROAD_TOP_Y + 0.002, bz);
        lane.receiveShadow = true;
        ctx.sceneRoot.add(lane);
      }
      // Twin walk-up apartment townhouses per sub-row
      ctx.buildBuilding({
        x: bx - 10,
        z: cz,
        w: 15,
        d: 11,
        h: 7.5 + (side > 0 ? 2 : 0),
        facade: side > 0 ? 'brick' : 'stucco',
        roofColor: 0x6b5344,
        hasParapet: true,
      });
      ctx.buildBuilding({
        x: bx + 10,
        z: cz,
        w: 14,
        d: 11,
        h: 8.5,
        facade: side > 0 ? 'stucco' : 'brick',
        roofColor: 0x5c4b41,
        hasParapet: true,
      });

      // Brownstone entry stoops + trimmed evergreen planters facing side street
      const hedgeMat = ctx.getTintMat(0x3a6833, 0.88);
      const streetFaceZ = cz + (side > 0 ? -5.85 : 5.85);
      for (const tx of [bx - 10, bx + 10]) {
        ctx.addVisualBox(tx, SIDEWALK_TOP_Y, streetFaceZ, 2.8, 0.34, 1.3, ctx.materials.concrete, false, true);
        for (const hSide of [-2.2, 2.2]) {
          ctx.addVisualBox(tx + hSide, SIDEWALK_TOP_Y, streetFaceZ, 1.4, 0.68, 0.9, hedgeMat, true, true);
        }
      }
    }
    ctx.placeTree(bx - 19, bz - 15, SIDEWALK_TOP_Y, 0.95);
    ctx.placeTree(bx + 19, bz + 15, SIDEWALK_TOP_Y, 0.95);
    addBlockAnchors(ctx, 'residential', [
      { x: bx - 16, z: bz + 6.5, behavior: 'walk' },
      { x: bx + 16, z: bz - 6.5, behavior: 'stand_chat' },
    ]);
    return;
  }

  // Courtyard apartment block
  buildStandardBlockPad(ctx, bx, bz, ctx.materials.sidewalk, 'SIDEWALK', 'residential');
  const r1 = blockHash(bx, bz, 9);
  ctx.buildBuilding({
    x: bx - 9,
    z: bz - 8,
    w: 20,
    d: 18,
    h: 11 + Math.floor(r1 * 5),
    facade: 'brick',
    roofColor: 0x554740,
    hasParapet: true,
    hasWaterTower: r1 > 0.6,
  });
  ctx.buildBuilding({
    x: bx + 11,
    z: bz + 9,
    w: 17,
    d: 17,
    h: 9 + Math.floor(r1 * 4),
    facade: 'stucco',
    roofColor: 0x736150,
    hasParapet: true,
  });
  ctx.placeTree(bx + 14, bz - 13, SIDEWALK_TOP_Y, 1.05);
  ctx.placeBench(bx - 13, bz + 12, Math.PI / 2, SIDEWALK_TOP_Y);
  addBlockAnchors(ctx, 'residential', [
    { x: bx - 15, z: bz + 15, behavior: 'bench_linger' },
    { x: bx + 19, z: bz - 12, behavior: 'walk' },
  ]);
}

function buildSuburbHouse(
  ctx: CityBlockContext,
  id: string,
  x: number,
  z: number,
  groundY: number,
  w: number,
  d: number,
  h: number,
  wallColor: number,
  roofColor: number,
): void {
  const wallMat = ctx.getTintMat(wallColor, 0.88);
  const roofMat = ctx.getTintMat(roofColor, 0.82);
  const trimMat = ctx.getTintMat(0xf0ece3, 0.82);
  const stoneMat = ctx.getTintMat(0x9a9387, 0.88);
  const glassMat = ctx.getTintMat(0x273949, 0.24, 0.35);

  // Subtle foundation plinth + main clapboard body
  ctx.addStaticBox(id, x, groundY, z, w, h, d, wallMat, 'PROP', true, true);
  ctx.addVisualBox(x, groundY, z, w + 0.22, 0.32, d + 0.22, stoneMat, false, true);

  // White corner trim boards for crisp suburban siding silhouette
  for (const cx of [-1, 1]) {
    for (const cz of [-1, 1]) {
      ctx.addVisualBox(
        x + cx * (w * 0.5 - 0.08),
        groundY + 0.3,
        z + cz * (d * 0.5 - 0.08),
        0.26,
        h - 0.32,
        0.26,
        trimMat,
        false,
        true,
      );
    }
  }

  ctx.miniMapRects.push({
    x,
    z,
    width: w,
    depth: d,
    kind: 'building',
  });

  // Pitched 4-sided hip roof with overhanging white fascia eaves + brick chimney
  const radius = Math.max(w, d) * 0.79;
  const roofH = Math.max(2.2, h * 0.58);
  const roof = new THREE.Mesh(
    ctx.trackGeo(new THREE.ConeGeometry(radius, roofH, 4)),
    roofMat,
  );
  roof.position.set(x, groundY + h + roofH / 2 - 0.1, z);
  roof.rotation.y = Math.PI * 0.25;
  roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
  roof.castShadow = true;
  ctx.sceneRoot.add(roof);
  ctx.addVisualBox(x, groundY + h - 0.16, z, w + 0.56, 0.22, d + 0.56, trimMat, false, true);

  const chimney = new THREE.Mesh(ctx.trackGeo(new THREE.BoxGeometry(0.9, roofH * 0.72, 0.9)), ctx.getTintMat(0x7c4638, 0.9));
  chimney.position.set(x + w * 0.28, groundY + h + roofH * 0.36, z - d * 0.22);
  ctx.sceneRoot.add(chimney);

  // Front concrete porch apron + twin white columns + overhead porch canopy
  const porchZ = z + d / 2 + 1.05;
  ctx.addVisualBox(x - 0.8, groundY, porchZ, 4.4, 0.26, 2.1, ctx.materials.concrete, false, true);
  ctx.addVisualBox(x - 0.8, groundY + 2.75, porchZ, 4.5, 0.22, 2.2, roofMat, true, true);
  for (const colX of [x - 2.75, x + 1.15]) {
    ctx.addVisualBox(colX, groundY + 0.26, porchZ + 0.82, 0.2, 2.5, 0.2, trimMat, true, true);
  }

  // Front entry door + crisp white-framed windows with central mullions & sills on both front & rear
  ctx.placeFence(x - 0.8, z + d / 2 + 0.09, groundY + 0.26, 1.35, 2.24, 0.14, 0x523424);

  // Sectional white garage door on the right bay (only when wide enough)
  if (w >= 11) {
    ctx.addVisualBox(x + w * 0.28, groundY + 0.05, z + d / 2 + 0.05, 3.2, 2.35, 0.12, trimMat, false, true);
    ctx.addVisualBox(x + w * 0.28, groundY + 1.18, z + d / 2 + 0.12, 3.05, 0.06, 0.06, stoneMat, false, false);
    ctx.addVisualBox(x + w * 0.28, groundY + 1.75, z + d / 2 + 0.12, 3.05, 0.06, 0.06, stoneMat, false, false);
  }

  for (const wx of [-w * 0.31, w * 0.08, w * 0.31]) {
    if (wx > 0 && w >= 11 && wx < w * 0.25) continue;
    const winH = h * 0.44;
    for (const faceZ of [z + d / 2 + 0.04, z - d / 2 - 0.04]) {
      if (faceZ > z && wx > 0 && w >= 11) continue;
      const signZ = faceZ > z ? 1 : -1;
      ctx.addVisualBox(x + wx, groundY + winH - 0.08, faceZ, 1.88, 1.48, 0.1, trimMat, false, false);
      ctx.addVisualBox(x + wx, groundY + winH, faceZ + signZ * 0.03, 1.62, 1.28, 0.09, glassMat, false, false);
      ctx.addVisualBox(x + wx, groundY + winH, faceZ + signZ * 0.05, 0.08, 1.28, 0.09, trimMat, false, false);
      ctx.addVisualBox(x + wx, groundY + winH - 0.16, faceZ + signZ * 0.06, 1.98, 0.1, 0.16, stoneMat, false, true);
    }
  }
}

function buildSuburbBlock(ctx: CityBlockContext, bx: number, bz: number): void {
  // Green suburban lawn pad flush above curb (GRASS surface)
  buildStandardBlockPad(ctx, bx, bz, ctx.materials.grass, 'GRASS', 'suburbs');

  const r1 = blockHash(bx, bz, 11);
  const r2 = blockHash(bx, bz, 12);
  const wallColors = [0xdfd4bf, 0xc9d7df, 0xdfc4b5, 0xd4dec4];
  const roofColors = [0x7c4435, 0x454f59, 0x5c4738, 0x3b4d44];
  const wallA = wallColors[Math.floor(r1 * wallColors.length)];
  const wallB = wallColors[Math.floor(r2 * wallColors.length)];
  const roofA = roofColors[Math.floor(r1 * roofColors.length)];
  const roofB = roofColors[Math.floor(r2 * roofColors.length)];

  // Two spacious single-family houses with yards & low white fence segments
  buildSuburbHouse(ctx, `house-a-${bx}-${bz}`, bx - 10, bz - 7, SIDEWALK_TOP_Y, 12, 10, 4.4, wallA, roofA);
  buildSuburbHouse(ctx, `house-b-${bx}-${bz}`, bx + 10, bz + 8, SIDEWALK_TOP_Y, 11, 10, 4.2, wallB, roofB);

  ctx.placeFence(bx + 10, bz - 19, SIDEWALK_TOP_Y, 18, 0.95, 0.28, 0xe8e5dc);
  ctx.placeFence(bx - 10, bz + 19, SIDEWALK_TOP_Y, 18, 0.95, 0.28, 0xe8e5dc);

  // Driveway pad visual
  ctx.addVisualBox(
    bx - 11,
    SIDEWALK_TOP_Y,
    bz + 10,
    5.5,
    0.04,
    14,
    ctx.materials.concrete,
    false,
    true,
  );

  ctx.placeTree(bx + 15, bz - 10, SIDEWALK_TOP_Y, 1.15);
  ctx.placeTree(bx - 16, bz + 14, SIDEWALK_TOP_Y, 1.0);
  addBlockAnchors(ctx, 'suburbs', [
    { x: bx + 18, z: bz - 2, behavior: 'walk' },
    { x: bx - 18, z: bz + 16, behavior: 'stand_chat' },
  ]);
}

export function buildOuterSuburbRimLots(ctx: CityBlockContext): void {
  // Suburban houses along the outer perimeter lawn ring (at +-398m) so the outer loop feels alive
  const ringLots: Array<[number, number]> = [
    [-256, -398], [-128, -398], [0, -398], [128, -398], [256, -398],
    [-256, 398], [-128, 398], [0, 398], [128, 398], [256, 398],
    [-398, -256], [-398, -128], [-398, 0], [-398, 128], [-398, 256],
    [398, -256], [398, -128], [398, 0], [398, 128], [398, 256],
  ];
  const wallColors = [0xe0d6c3, 0xc8d8e0, 0xdcc3b2, 0xd5dec6];
  const roofColors = [0x784333, 0x454e57, 0x594538];

  for (let i = 0; i < ringLots.length; i++) {
    const [lx, lz] = ringLots[i];
    buildSuburbHouse(
      ctx,
      `rim-house-${lx}-${lz}`,
      lx,
      lz,
      0,
      13,
      11,
      4.5,
      wallColors[i % wallColors.length],
      roofColors[i % roofColors.length],
    );
    ctx.placeTree(lx + (lx < 0 ? 11 : -11), lz + 7, 0, 1.25, false);
  }
}

function buildParkBlock(ctx: CityBlockContext, bx: number, bz: number): void {
  buildStandardBlockPad(ctx, bx, bz, ctx.materials.grass, 'GRASS', 'park');

  // Emerald Central Park (-64..64, -256)
  if (bz === -256) {
    // East-west promenade path
    ctx.addStaticBox(
      `epark-path-${bx}-${bz}`,
      bx,
      SIDEWALK_TOP_Y,
      bz,
      BLOCK_SIZE,
      0.06,
      8,
      ctx.materials.plaza,
      'PLAZA',
    );
    if (bx === 0) {
      // Reflecting pond + stone rim + octagon gazebo
      const rimMat = ctx.materials.concrete;
      ctx.addStaticBox('epark-pond-rim', 0, SIDEWALK_TOP_Y, bz - 11, 22, 0.3, 12, rimMat, 'PLAZA');
      const pond = new THREE.Mesh(
        ctx.trackGeo(new THREE.BoxGeometry(19.5, 0.14, 9.5)),
        ctx.materials.water,
      );
      pond.position.set(0, SIDEWALK_TOP_Y + 0.28, bz - 11);
      ctx.sceneRoot.add(pond);

      // Park gazebo on south edge of promenade
      ctx.addStaticBox('epark-gazebo-base', 0, SIDEWALK_TOP_Y, bz + 12, 8.5, 0.35, 8.5, rimMat, 'PLAZA');
      const roof = new THREE.Mesh(
        ctx.trackGeo(new THREE.ConeGeometry(6.2, 2.4, 8)),
        ctx.getTintMat(0x3a6144, 0.75),
      );
      roof.position.set(0, SIDEWALK_TOP_Y + 4.4, bz + 12);
      roof.castShadow = true;
      ctx.sceneRoot.add(roof);
      for (const [px, pz] of [[-3, 9], [3, 9], [-3, 15], [3, 15]]) {
        const post = new THREE.Mesh(
          ctx.trackGeo(new THREE.CylinderGeometry(0.16, 0.18, 3.2, 6)),
          ctx.materials.darkMetal,
        );
        post.position.set(px, SIDEWALK_TOP_Y + 1.9, bz + pz);
        ctx.sceneRoot.add(post);
      }
      ctx.miniMapLandmarks.push({ name: 'EMERALD PARK', x: 0, z: -256, kind: 'park' });
    }
    ctx.placeBench(bx - 10, bz - 4.5, 0, SIDEWALK_TOP_Y + 0.06);
    ctx.placeBench(bx + 10, bz + 4.5, Math.PI, SIDEWALK_TOP_Y + 0.06);
    ctx.placeTree(bx - 17, bz - 17, SIDEWALK_TOP_Y, 1.2);
    ctx.placeTree(bx + 17, bz + 17, SIDEWALK_TOP_Y, 1.25);
    addBlockAnchors(ctx, 'park', [
      { x: bx - 12, z: bz, y: SIDEWALK_TOP_Y + 0.06, behavior: 'park_stroll' },
      { x: bx + 10, z: bz + 3.2, y: SIDEWALK_TOP_Y + 0.06, behavior: 'bench_linger' },
    ]);
    return;
  }

  // Southbay Greenbelt (-64..64, 192)
  ctx.addStaticBox(
    `sbpark-path-${bx}-${bz}`,
    bx,
    SIDEWALK_TOP_Y,
    bz,
    BLOCK_SIZE,
    0.06,
    7.5,
    ctx.materials.plaza,
    'PLAZA',
  );
  if (bx === 0) {
    // Central Civic Obelisk
    ctx.addStaticBox('sb-obelisk-plinth', 0, SIDEWALK_TOP_Y, bz, 12, 0.45, 12, ctx.materials.concrete, 'PLAZA', true);
    ctx.addStaticBox('sb-obelisk-shaft', 0, SIDEWALK_TOP_Y + 0.45, bz, 2.2, 9.5, 2.2, ctx.materials.concrete, 'PROP', true);
    ctx.miniMapLandmarks.push({ name: 'SOUTHBAY PARK', x: 0, z: 192, kind: 'park' });
  } else if (bx === -64) {
    // Skate & parkour ledges
    ctx.addStaticBox('sb-skate-a', bx - 8, SIDEWALK_TOP_Y, bz - 10, 10, 0.75, 2.2, ctx.materials.concrete, 'PLAZA', true);
    ctx.addStaticBox('sb-skate-b', bx + 8, SIDEWALK_TOP_Y, bz + 10, 10, 0.95, 2.2, ctx.materials.concrete, 'PLAZA', true);
  }
  ctx.placeBench(bx - 8, bz + 5, Math.PI, SIDEWALK_TOP_Y + 0.06);
  ctx.placeTree(bx - 16, bz - 16, SIDEWALK_TOP_Y, 1.15);
  ctx.placeTree(bx + 16, bz - 16, SIDEWALK_TOP_Y, 1.2);
  ctx.placeTree(bx + 16, bz + 16, SIDEWALK_TOP_Y, 1.15);
  addBlockAnchors(ctx, 'park', [
    { x: bx - 10, z: bz, y: SIDEWALK_TOP_Y + 0.06, behavior: 'park_stroll' },
    { x: bx + 12, z: bz + 1.5, y: SIDEWALK_TOP_Y + 0.06, behavior: 'stand_chat' },
  ]);
}
