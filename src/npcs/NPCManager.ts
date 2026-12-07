import * as THREE from 'three';
import type { DistrictKind, RegionalNpcAnchor, TimePhase, WorldBenchAnchor } from '../core/Types.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { Vehicle } from '../vehicles/Vehicle.ts';
import { SIDEWALK_TOP_Y, getDistrictKindAt } from '../world/WorldMapData.ts';
import { NPCAppearanceBuilder } from './NPCAppearance.ts';
import { NPC_BOTTOM_OFFSET, NPC_CAPSULE_HALF_HEIGHT, NPC_CAPSULE_RADIUS, NPCEntity } from './NPCEntity.ts';
import type { NPCPersonality, NPCSpawnSpec, SpecialCharacterId } from './NPCTypes.ts';
import {
  SPECIAL_APPEARANCES,
  createDistrictPedestrianAppearance,
  createPoliceAppearance,
  createStoryCharacterAppearance,
} from './NPCVisualProfiles.ts';
import type { MissionHostileSpawnSpec } from '../missions/MissionTypes.ts';

export interface NPCMiniMapMarker {
  id: string;
  x: number;
  z: number;
  kind: 'special' | 'companion' | 'police';
  label?: string;
  color: string;
}

export interface NPCTalkCandidate {
  npc: NPCEntity;
  distance: number;
}

export interface NPCFrameEvents {
  playerHitDamage: number;
  playerHitByCop: boolean;
  attackerX?: number;
  attackerZ?: number;
  playerPushX?: number;
  playerPushZ?: number;
}

const PEDESTRIAN_FIRST_NAMES = [
  'Devon',
  'Tasha',
  'Carlos',
  'Nadia',
  'Trevor',
  'Lina',
  'Marco',
  'Kendra',
  'Sammy',
  'Jules',
  'Ollie',
  'Maya',
  'Rico',
  'Bree',
];

const PEDESTRIAN_BARKS = [
  'Nice weather out here in Jelly City.',
  'Did you see that red sports car earlier?',
  'Somebody stole my parking spot again...',
  'Bro at the park is still flexing by the fountain.',
  'Always look both ways near 32nd.',
  'Man, coffee prices jumped again.',
];

const SPECIAL_SPAWNS: NPCSpawnSpec[] = [
  {
    id: 'special-amir',
    name: 'Amir',
    specialId: 'amir',
    role: 'special',
    personality: 'street',
    x: 64,
    y: SIDEWALK_TOP_Y,
    z: -44.5,
    yaw: Math.PI,
    homeX: 64,
    homeZ: -45.5,
    patrolRadius: 5.0,
    walkSpeed: 2.05,
    maxHealth: 130,
    appearance: SPECIAL_APPEARANCES.amir,
  },
  {
    id: 'special-mersad',
    name: 'Mersad',
    specialId: 'mersad',
    role: 'special',
    personality: 'party',
    x: -46.5,
    y: SIDEWALK_TOP_Y + 0.04,
    z: 2.5,
    yaw: -Math.PI / 2,
    homeX: -46.5,
    homeZ: 2.5,
    patrolRadius: 5.5,
    walkSpeed: 2.35,
    maxHealth: 105,
    appearance: SPECIAL_APPEARANCES.mersad,
  },
  {
    id: 'special-sajjad',
    name: 'Sajjad',
    specialId: 'sajjad',
    role: 'special',
    personality: 'gym',
    x: 18.5,
    y: SIDEWALK_TOP_Y,
    z: -3.5,
    yaw: Math.PI * 0.65,
    homeX: 18.5,
    homeZ: -3.5,
    patrolRadius: 6.5,
    walkSpeed: 2.1,
    maxHealth: 155,
    appearance: SPECIAL_APPEARANCES.sajjad,
  },
];

const PEDESTRIAN_SLOTS: Array<{ x: number; z: number; personality: NPCPersonality }> = [
  // Sunview Park walkers & bench/fountain lingerers
  { x: -11.5, z: 10.5, personality: 'chill' },
  { x: 11.5, z: 12.5, personality: 'nervous' },
  { x: -13.5, z: -13.5, personality: 'chill' },
  { x: 2.5, z: -21.5, personality: 'bold' },
  // Downtown / Civic sidewalks
  { x: 41.8, z: -10, personality: 'chill' },
  { x: 41.8, z: 18, personality: 'street' },
  { x: 22.0, z: -42, personality: 'nervous' },
  { x: -21.5, z: -12, personality: 'bold' },
  // Midtown sidewalks
  { x: -41.8, z: -16, personality: 'party' },
  { x: -41.8, z: 18, personality: 'chill' },
  { x: -22, z: 42, personality: 'nervous' },
  // Southport & Commerce sidewalks
  { x: 14, z: 42, personality: 'street' },
  { x: -12, z: 86, personality: 'chill' },
  { x: 42, z: 54, personality: 'bold' },
];

const DISTRICT_LOCAL_CAP: Record<DistrictKind, Record<TimePhase, number>> = {
  downtown: { DAY: 12, EVENING: 10, NIGHT: 6 },
  commercial: { DAY: 12, EVENING: 10, NIGHT: 5 },
  nightlife: { DAY: 6, EVENING: 11, NIGHT: 14 },
  park: { DAY: 9, EVENING: 8, NIGHT: 4 },
  residential: { DAY: 6, EVENING: 5, NIGHT: 3 },
  industrial: { DAY: 6, EVENING: 4, NIGHT: 3 },
  suburbs: { DAY: 4, EVENING: 4, NIGHT: 2 },
};

const ANCHOR_PHASE_WEIGHT: Record<DistrictKind, Record<TimePhase, number>> = {
  downtown: { DAY: 1.45, EVENING: 1.15, NIGHT: 0.7 },
  commercial: { DAY: 1.5, EVENING: 1.25, NIGHT: 0.55 },
  nightlife: { DAY: 0.55, EVENING: 1.55, NIGHT: 2.0 },
  park: { DAY: 1.25, EVENING: 1.0, NIGHT: 0.45 },
  residential: { DAY: 0.65, EVENING: 0.7, NIGHT: 0.35 },
  industrial: { DAY: 0.7, EVENING: 0.5, NIGHT: 0.35 },
  suburbs: { DAY: 0.4, EVENING: 0.45, NIGHT: 0.2 },
};

export class NPCManager {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private appearanceBuilder = new NPCAppearanceBuilder();
  private npcs: NPCEntity[] = [];
  private regionalAnchors: RegionalNpcAnchor[] = [];
  private benchAnchors: WorldBenchAnchor[] = [];
  private exteriorHidden = false;
  private chatCheckTimer = 1.8;
  private regionalPoolTimer = 0.75;
  private lastStreamX = 0;
  private lastStreamZ = 0;
  private policeSeq = 0;

  public onVehicleStruckNpc?: (npc: NPCEntity, vehicle: Vehicle, byPlayer: boolean) => void;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    this.scene = scene;
    this.physics = physics;
  }

  public spawnInitialPopulation(
    anchors: RegionalNpcAnchor[] = [],
    benches: WorldBenchAnchor[] = [],
  ): void {
    this.regionalAnchors = anchors;
    this.benchAnchors = benches;

    for (const spec of SPECIAL_SPAWNS) {
      this.spawnFromSpec(spec);
    }

    const totalPool = 26;
    const expandedAnchors = anchors.filter((a) => Math.hypot(a.x, a.z) > 85);

    for (let idx = 0; idx < totalPool; idx++) {
      let x: number;
      let y: number;
      let z: number;
      let personality: NPCPersonality;
      let patrolRadius = 11 + (idx % 4) * 3;

      if (idx < PEDESTRIAN_SLOTS.length) {
        const slot = PEDESTRIAN_SLOTS[idx];
        x = slot.x;
        y = SIDEWALK_TOP_Y;
        z = slot.z;
        personality = slot.personality;
      } else if (expandedAnchors.length > 0) {
        const aIdx = Math.floor(((idx - PEDESTRIAN_SLOTS.length) / Math.max(1, totalPool - PEDESTRIAN_SLOTS.length)) * expandedAnchors.length);
        const anchor = expandedAnchors[aIdx % expandedAnchors.length];
        x = anchor.x;
        y = anchor.y;
        z = anchor.z;
        personality =
          anchor.district === 'nightlife'
            ? 'party'
            : anchor.district === 'industrial'
              ? 'street'
              : idx % 3 === 0
                ? 'chill'
                : 'nervous';
        if (anchor.behavior === 'bench_linger' || anchor.behavior === 'club_queue' || anchor.behavior === 'worker_idle') {
          patrolRadius = 4.5;
        }
      } else {
        const slot = PEDESTRIAN_SLOTS[idx % PEDESTRIAN_SLOTS.length];
        x = slot.x;
        y = SIDEWALK_TOP_Y;
        z = slot.z;
        personality = slot.personality;
      }

      const pedId = `ped-${idx + 1}`;
      const pedName = PEDESTRIAN_FIRST_NAMES[idx % PEDESTRIAN_FIRST_NAMES.length];
      const spawnDistrict = getDistrictKindAt(x, z);
      const spec: NPCSpawnSpec = {
        id: pedId,
        name: pedName,
        role: 'pedestrian',
        personality,
        x,
        y,
        z,
        yaw: ((idx * 1.37) % (Math.PI * 2)) - Math.PI,
        homeX: x,
        homeZ: z,
        patrolRadius,
        walkSpeed: 1.7 + (idx % 5) * 0.2,
        maxHealth: personality === 'bold' ? 110 : 85,
        appearance: createDistrictPedestrianAppearance(pedId, pedName, spawnDistrict, personality, idx * 7 + 3, 'DAY'),
      };
      this.spawnFromSpec(spec);
    }
  }

  public getPopulationStats(playerX: number, playerZ: number): {
    totalNpcs: number;
    ambientTotal: number;
    nearbyAmbient: number;
    anchorCount: number;
  } {
    let ambientTotal = 0;
    let nearbyAmbient = 0;
    for (const n of this.npcs) {
      if (n.spec.role !== 'pedestrian') continue;
      ambientTotal++;
      if (Math.hypot(n.x - playerX, n.z - playerZ) <= 95) {
        nearbyAmbient++;
      }
    }
    return {
      totalNpcs: this.npcs.length,
      ambientTotal,
      nearbyAmbient,
      anchorCount: this.regionalAnchors.length,
    };
  }

  private streamRegionalPedestrians(playerX: number, playerZ: number, timePhase: TimePhase): void {
    if (this.regionalAnchors.length === 0) return;

    const currentDistrict = getDistrictKindAt(playerX, playerZ);
    const targetLocalCap = DISTRICT_LOCAL_CAP[currentDistrict][timePhase];

    let nearbyAmbient = 0;
    const distantIdlePool: NPCEntity[] = [];

    for (const npc of this.npcs) {
      if (npc.spec.role !== 'pedestrian' || npc.isCompanion || npc.spec.isMissionActor) continue;
      const dist = Math.hypot(npc.x - playerX, npc.z - playerZ);
      if (dist <= 96) {
        nearbyAmbient++;
      } else if (
        dist > 108 &&
        npc.isAlive() &&
        npc.state !== 'Combat' &&
        npc.state !== 'Fleeing' &&
        npc.state !== 'Talking' &&
        npc.state !== 'RidingVehicle' &&
        npc.state !== 'EnteringVehicle'
      ) {
        distantIdlePool.push(npc);
      }
    }

    if (nearbyAmbient >= targetLocalCap || distantIdlePool.length === 0) return;

    const candidateAnchors: Array<{ anchor: RegionalNpcAnchor; weight: number }> = [];
    for (const anchor of this.regionalAnchors) {
      const dist = Math.hypot(anchor.x - playerX, anchor.z - playerZ);
      if (dist < 24 || dist > 94) continue;

      let occupied = false;
      for (const npc of this.npcs) {
        if (Math.hypot(npc.x - anchor.x, npc.z - anchor.z) < 5.5) {
          occupied = true;
          break;
        }
      }
      if (occupied) continue;

      const weight = ANCHOR_PHASE_WEIGHT[anchor.district][timePhase];
      candidateAnchors.push({ anchor, weight });
    }

    if (candidateAnchors.length === 0) return;

    const needed = Math.min(6, targetLocalCap - nearbyAmbient, distantIdlePool.length, candidateAnchors.length);
    let visualSwaps = 0;
    for (let k = 0; k < needed; k++) {
      let totalW = 0;
      for (const c of candidateAnchors) totalW += c.weight;
      if (totalW <= 0) break;

      let pick = Math.random() * totalW;
      let chosenIdx = 0;
      for (let i = 0; i < candidateAnchors.length; i++) {
        pick -= candidateAnchors[i].weight;
        if (pick <= 0) {
          chosenIdx = i;
          break;
        }
      }

      const [chosen] = candidateAnchors.splice(chosenIdx, 1);
      const pooledNpc = distantIdlePool.pop();
      if (!pooledNpc || !chosen) break;

      if (visualSwaps < 2 && pooledNpc.currentDistrict !== chosen.anchor.district) {
        const nextApp = createDistrictPedestrianAppearance(
          pooledNpc.spec.id,
          pooledNpc.spec.name,
          chosen.anchor.district,
          pooledNpc.spec.personality,
          Math.floor(Math.random() * 1000) + k * 37,
          timePhase,
        );
        const rebuilt = this.appearanceBuilder.build(nextApp);
        pooledNpc.replaceVisualMesh(rebuilt, nextApp, this.scene);
        visualSwaps++;
      }

      const safe = this.findSafeSpawnSpot(chosen.anchor.x, chosen.anchor.y, chosen.anchor.z);
      const idlePreferred =
        chosen.anchor.behavior === 'stand_chat' ||
        chosen.anchor.behavior === 'bench_linger' ||
        chosen.anchor.behavior === 'club_queue' ||
        chosen.anchor.behavior === 'worker_idle';
      const radius = idlePreferred ? 4.5 : 12;
      pooledNpc.relocateToAnchor(
        safe.x,
        safe.y,
        safe.z,
        chosen.anchor.yaw ?? Math.random() * Math.PI * 2 - Math.PI,
        radius,
        idlePreferred,
      );
    }
  }

  private findSafeSpawnSpot(x: number, y: number, z: number): { x: number; y: number; z: number } {
    const centerY = y + NPC_BOTTOM_OFFSET;
    if (this.physics.isCapsuleSpotClear(x, centerY, z, NPC_CAPSULE_HALF_HEIGHT, NPC_CAPSULE_RADIUS)) {
      return { x, y, z };
    }
    for (let ring = 1; ring <= 4; ring++) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const cx = x + Math.cos(a) * ring * 1.2;
        const cz = z + Math.sin(a) * ring * 1.2;
        if (this.physics.isCapsuleSpotClear(cx, centerY, cz, NPC_CAPSULE_HALF_HEIGHT, NPC_CAPSULE_RADIUS)) {
          return { x: cx, y, z: cz };
        }
      }
    }
    return { x, y, z };
  }

  public spawnFromSpec(spec: NPCSpawnSpec): NPCEntity {
    const safe = this.findSafeSpawnSpot(spec.x, spec.y, spec.z);
    const adjusted: NPCSpawnSpec = { ...spec, x: safe.x, y: safe.y, z: safe.z };
    const built = this.appearanceBuilder.build(adjusted.appearance);
    const entity = new NPCEntity(adjusted, built, this.physics, this.scene);
    const bootDist = Math.hypot(adjusted.x, adjusted.z - 19);
    entity.mesh.root.visible = adjusted.role !== 'pedestrian' || bootDist <= 68;
    entity.updateVisualLod(bootDist);
    this.npcs.push(entity);
    return entity;
  }

  public spawnPoliceOfficer(x: number, y: number, z: number): NPCEntity {
    this.policeSeq += 1;
    const id = `police-${this.policeSeq}`;
    const copName = `Officer #${this.policeSeq}`;
    const spec: NPCSpawnSpec = {
      id,
      name: copName,
      role: 'police',
      personality: 'cop',
      x,
      y,
      z,
      yaw: 0,
      homeX: x,
      homeZ: z,
      patrolRadius: 24,
      walkSpeed: 2.5,
      maxHealth: 120,
      appearance: createPoliceAppearance(id, copName, this.policeSeq),
    };
    const cop = this.spawnFromSpec(spec);
    cop.state = 'Combat';
    cop.targetHostileId = 'player';
    cop.setBark('JCPD! Freeze right there!', 3.0);
    return cop;
  }

  public spawnEjectedDriver(vehicle: Vehicle): NPCEntity | null {
    if (this.npcs.length >= 28) return null;
    this.policeSeq += 1;
    const rightX = Math.cos(vehicle.yaw);
    const rightZ = -Math.sin(vehicle.yaw);
    const dx = vehicle.x - rightX * (vehicle.spec.halfWidth + 1.0);
    const dz = vehicle.z - rightZ * (vehicle.spec.halfWidth + 1.0);
    const id = `ejected-driver-${this.policeSeq}`;
    const driverDistrict = getDistrictKindAt(dx, dz);
    const spec: NPCSpawnSpec = {
      id,
      name: 'Startled Driver',
      role: 'pedestrian',
      personality: 'nervous',
      x: dx,
      y: Math.max(0.05, vehicle.y),
      z: dz,
      yaw: vehicle.yaw + Math.PI * 0.5,
      homeX: dx,
      homeZ: dz,
      patrolRadius: 12,
      walkSpeed: 2.1,
      maxHealth: 85,
      appearance: createDistrictPedestrianAppearance(
        id,
        'Startled Driver',
        driverDistrict,
        'nervous',
        this.policeSeq * 13 + 7,
      ),
    };
    const ped = this.spawnFromSpec(spec);
    ped.triggerFlee(vehicle.x, vehicle.z, 'HEY!! Somebody just boosted my ride!!');
    return ped;
  }

  public spawnMissionHostile(h: MissionHostileSpawnSpec): NPCEntity {
    const existing = this.getNpcById(h.id);
    if (existing) {
      this.disposeNpcInstance(existing);
    }
    const spec: NPCSpawnSpec = {
      id: h.id,
      name: h.name,
      role: 'pedestrian',
      personality: 'bold',
      x: h.x,
      y: h.y,
      z: h.z,
      yaw: 0,
      homeX: h.x,
      homeZ: h.z,
      patrolRadius: 6,
      walkSpeed: h.walkSpeed ?? 4.1,
      maxHealth: h.maxHealth,
      appearance: {
        ...createStoryCharacterAppearance(h.variant),
        id: h.id,
        name: h.name,
      },
      isMissionActor: true,
      isMissionHostile: true,
    };
    const spawned = this.spawnFromSpec(spec);
    spawned.state = 'Combat';
    spawned.targetHostileId = 'player';
    spawned.stateTimer = 999;
    if (h.bark) {
      spawned.setBark(h.bark, 3.6);
    }
    return spawned;
  }

  public clearMissionActors(): void {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      if (this.npcs[i].spec.isMissionActor) {
        this.npcs[i].dispose(this.scene, this.physics);
        this.npcs.splice(i, 1);
      }
    }
  }

  private disposeNpcInstance(target: NPCEntity): void {
    const idx = this.npcs.indexOf(target);
    if (idx === -1) return;
    target.dispose(this.scene, this.physics);
    this.npcs.splice(idx, 1);
  }

  public despawnAllPolice(): void {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      if (this.npcs[i].spec.role === 'police') {
        this.npcs[i].dispose(this.scene, this.physics);
        this.npcs.splice(i, 1);
      }
    }
  }

  public getPoliceCount(): number {
    let count = 0;
    for (const n of this.npcs) {
      if (n.spec.role === 'police' && n.isAlive()) count++;
    }
    return count;
  }

  public getAllNPCs(): readonly NPCEntity[] {
    return this.npcs;
  }

  public getSpecialNPC(specialId: SpecialCharacterId): NPCEntity | undefined {
    return this.npcs.find((n) => n.spec.specialId === specialId);
  }

  public getNpcById(id: string): NPCEntity | undefined {
    return this.npcs.find((n) => n.spec.id === id);
  }

  public findNearestTalkTarget(px: number, py: number, pz: number, maxDist = 3.5): NPCTalkCandidate | null {
    let best: NPCEntity | null = null;
    let bestScore = maxDist;

    for (const npc of this.npcs) {
      if (!npc.canTalk()) continue;
      if (Math.abs(npc.y - py) > 2.6) continue;
      const dist = Math.hypot(npc.x - px, npc.z - pz);
      if (dist > maxDist) continue;
      // Slightly prioritize special friends when equally close
      const score = npc.spec.role === 'special' ? dist - 0.35 : dist;
      if (score < bestScore) {
        bestScore = score;
        best = npc;
      }
    }

    return best ? { npc: best, distance: Math.hypot(best.x - px, best.z - pz) } : null;
  }

  public findPunchTargets(
    px: number,
    py: number,
    pz: number,
    forwardX: number,
    forwardZ: number,
    range = 2.45,
  ): NPCEntity | null {
    const list = this.findMeleeTargetsInCone(px, py, pz, forwardX, forwardZ, range, 0.15, 1);
    return list[0] ?? null;
  }

  public findMeleeTargetsInCone(
    px: number,
    py: number,
    pz: number,
    forwardX: number,
    forwardZ: number,
    range = 2.45,
    minDot = 0.18,
    maxTargets = 2,
  ): NPCEntity[] {
    const scored: Array<{ npc: NPCEntity; dist: number }> = [];

    for (const npc of this.npcs) {
      if (!npc.isAlive() || npc.state === 'RidingVehicle' || npc.getupTimer > 0) continue;
      if (Math.abs(npc.y - py) > 2.2) continue;
      const dx = npc.x - px;
      const dz = npc.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist > range) continue;
      if (dist > 0.25) {
        const dot = (dx / dist) * forwardX + (dz / dist) * forwardZ;
        if (dot < minDot) continue;
      }
      scored.push({ npc, dist });
    }

    scored.sort((a, b) => a.dist - b.dist);
    return scored.slice(0, maxTargets).map((s) => s.npc);
  }

  public findBulletHit(
    originX: number,
    originY: number,
    originZ: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    maxDist: number,
  ): { npc: NPCEntity; distance: number; isHeadshot: boolean; hitZone: 'head' | 'torso' | 'legs' } | null {
    let bestNpc: NPCEntity | null = null;
    let bestT = maxDist;
    let bestHead = false;
    let bestZone: 'head' | 'torso' | 'legs' = 'torso';

    for (const npc of this.npcs) {
      if (!npc.isAlive() || npc.state === 'RidingVehicle') continue;
      const hitRadius = npc.isCompanion ? 0.42 : 0.48;
      // Vector from ray origin to NPC horizontal center
      const ocX = npc.x - originX;
      const ocZ = npc.z - originZ;
      const proj = ocX * dirX + (npc.y - originY) * dirY + ocZ * dirZ;
      if (proj < 0.25 || proj > bestT) continue;

      const closestX = originX + dirX * proj;
      const closestY = originY + dirY * proj;
      const closestZ = originZ + dirZ * proj;

      const dHoriz = Math.hypot(closestX - npc.x, closestZ - npc.z);
      if (dHoriz > hitRadius) continue;

      const feetY = npc.feetY;
      const topY = feetY + 1.82 * (npc.spec.appearance.heightScale || 1);
      if (closestY < feetY - 0.1 || closestY > topY + 0.12) continue;

      bestT = proj;
      bestNpc = npc;
      bestHead = closestY >= topY - 0.36;
      bestZone = bestHead ? 'head' : closestY < feetY + 0.78 ? 'legs' : 'torso';
    }

    return bestNpc ? { npc: bestNpc, distance: bestT, isHeadshot: bestHead, hitZone: bestZone } : null;
  }

  public affectNpcsInBlast(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    maxDamage: number,
    hasLosFn?: (tx: number, ty: number, tz: number) => boolean,
    onNpcDamaged?: (npc: NPCEntity, dmg: number, killed: boolean) => void,
  ): number {
    let count = 0;
    for (const npc of this.npcs) {
      if (!npc.isAlive() || npc.state === 'RidingVehicle') continue;
      const dx = npc.x - cx;
      const dy = npc.feetY + 0.85 - cy;
      const dz = npc.z - cz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > radius) continue;

      const occluded = hasLosFn ? !hasLosFn(npc.x, npc.feetY + 0.9, npc.z) : false;
      const falloff = Math.pow(Math.max(0, 1 - dist / radius), 1.2) * (occluded ? 0.38 : 1.0);
      const dmg = Math.max(8, Math.round(maxDamage * falloff));
      const hLen = Math.hypot(dx, dz) || 1;
      const pushHoriz = 6.5 + 9.5 * falloff;
      const pushUp = 2.8 + 5.2 * falloff;
      const hit = npc.takeDamage(dmg, cx, cz, true, 'explosion', {
        hitZone: 'torso',
        knockdown: true,
        ignoreBlock: true,
        impulseHoriz: (dx / hLen) * 0 + pushHoriz,
        impulseUp: pushUp,
      });
      count++;
      onNpcDamaged?.(npc, dmg, hit.knockedOut);
    }
    return count;
  }

  public notifyViolenceAt(x: number, z: number, offenderIsPlayer: boolean, radius = 20): void {
    for (const npc of this.npcs) {
      if (!npc.isAlive() || npc.state === 'RidingVehicle' || npc.isCompanion) continue;
      const d = Math.hypot(npc.x - x, npc.z - z);
      if (d > radius) continue;

      if (offenderIsPlayer) {
        npc.memory.witnessedTrouble = true;
      }

      if (npc.spec.role === 'police') {
        if (offenderIsPlayer) {
          npc.state = 'Combat';
          npc.targetHostileId = 'player';
        }
        continue;
      }

      if (npc.state === 'Combat' || npc.state === 'Fleeing' || npc.state === 'Talking') continue;

      const p = npc.spec.personality;
      if (p === 'nervous' || p === 'chill' || p === 'party') {
        npc.triggerFlee(
          x,
          z,
          npc.spec.specialId === 'mersad'
            ? 'YO WHOA! Nobody touch the hair, I’m out!!'
            : 'Whoa! Crazy stuff going down!',
        );
      } else if (d < 8 && npc.barkTimer <= 0) {
        npc.state = 'Reacting';
        npc.stateTimer = 2.2;
        npc.setBark(
          npc.spec.specialId === 'amir'
            ? 'Careful throwing punches around here, man.'
            : npc.spec.specialId === 'sajjad'
              ? 'Hah! Weak cardio right there!'
              : 'Yo, calm down!',
          2.6,
        );
      }
    }
  }

  public getNearestActiveBark(px: number, pz: number, maxDist = 16): { speaker: string; text: string } | null {
    let best: NPCEntity | null = null;
    let bestDist = maxDist;
    for (const npc of this.npcs) {
      if (!npc.barkText || npc.barkTimer <= 0) continue;
      const d = Math.hypot(npc.x - px, npc.z - pz);
      if (d < bestDist) {
        bestDist = d;
        best = npc;
      }
    }
    return best && best.barkText ? { speaker: best.spec.name, text: best.barkText } : null;
  }

  public getMiniMapMarkers(): NPCMiniMapMarker[] {
    const out: NPCMiniMapMarker[] = [];
    for (const npc of this.npcs) {
      if (npc.isCompanion) {
        out.push({
          id: npc.spec.id,
          x: npc.x,
          z: npc.z,
          kind: 'companion',
          label: npc.spec.name[0],
          color: '#34d890',
        });
      } else if (npc.spec.specialId) {
        const label = npc.spec.specialId === 'amir' ? 'A' : npc.spec.specialId === 'mersad' ? 'M' : 'S';
        const color =
          npc.spec.specialId === 'amir'
            ? '#f0b840'
            : npc.spec.specialId === 'mersad'
              ? '#e45cff'
              : '#ff6e42';
        out.push({
          id: npc.spec.id,
          x: npc.x,
          z: npc.z,
          kind: 'special',
          label,
          color,
        });
      } else if (npc.spec.isMissionHostile && npc.isAlive()) {
        out.push({
          id: npc.spec.id,
          x: npc.x,
          z: npc.z,
          kind: 'police',
          label: '!',
          color: '#ff4f5e',
        });
      } else if (npc.spec.role === 'police' && npc.isAlive()) {
        out.push({
          id: npc.spec.id,
          x: npc.x,
          z: npc.z,
          kind: 'police',
          color: '#4da3ff',
        });
      }
    }
    return out;
  }

  public setExteriorHidden(hidden: boolean): void {
    this.exteriorHidden = hidden;
    if (hidden) {
      for (const npc of this.npcs) {
        npc.mesh.root.visible = false;
      }
    }
  }

  public update(
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerInVehicle: boolean,
    talkingNpcId: string | null,
    vehicles: readonly Vehicle[],
    wantedLevel: number,
    timePhase: TimePhase = 'DAY',
  ): NPCFrameEvents {
    if (this.exteriorHidden) {
      return { playerHitDamage: 0, playerHitByCop: false };
    }
    let playerHitDamage = 0;
    let playerHitByCop = false;
    let attackerX: number | undefined;
    let attackerZ: number | undefined;
    let playerPushX = 0;
    let playerPushZ = 0;

    // Periodic ambient pedestrian chatter
    this.chatCheckTimer -= dt;
    if (this.chatCheckTimer <= 0) {
      this.chatCheckTimer = 3.5;
      this.triggerAmbientPedestrianInteraction(playerX, playerZ);
    }

    // Stream distant pooled pedestrians into nearby district/time-weighted sidewalk anchors
    if (Math.hypot(playerX - this.lastStreamX, playerZ - this.lastStreamZ) > 36) {
      this.regionalPoolTimer = 0;
      this.lastStreamX = playerX;
      this.lastStreamZ = playerZ;
    }
    this.regionalPoolTimer -= dt;
    if (this.regionalPoolTimer <= 0) {
      this.regionalPoolTimer = 0.5;
      this.streamRegionalPedestrians(playerX, playerZ, timePhase);
    }

    // Check speeding vehicle OBB footprints & realistic physical vehicle impacts
    for (const v of vehicles) {
      const speed = Math.abs(v.speed);
      if (speed < 2.2) continue;
      const fwdX = -Math.sin(v.yaw);
      const fwdZ = -Math.cos(v.yaw);
      const rightX = Math.cos(v.yaw);
      const rightZ = -Math.sin(v.yaw);
      const halfL = v.spec.halfLength + NPC_CAPSULE_RADIUS + 0.08;
      const halfW = v.spec.halfWidth + NPC_CAPSULE_RADIUS + 0.06;

      for (const npc of this.npcs) {
        if (!npc.isAlive() || npc.state === 'RidingVehicle' || npc.state === 'EnteringVehicle') continue;
        if (npc.isCompanion && v.occupied) continue;

        const dx = npc.x - v.x;
        const dz = npc.z - v.z;
        if (Math.abs(dx) > halfL + 7.5 && Math.abs(dz) > halfL + 7.5) continue;
        if (Math.abs(npc.feetY - v.y) > 2.1) continue;

        const localFwd = dx * fwdX + dz * fwdZ;
        const localSide = dx * rightX + dz * rightZ;

        if (Math.abs(localFwd) <= halfL && Math.abs(localSide) <= halfW && speed > 2.4) {
          const massMult = v.spec.massFactor ? THREE.MathUtils.clamp(v.spec.massFactor, 0.85, 1.55) : 1.0;
          const dmg = speed >= 14.5 ? 110 : speed > 3.2 ? Math.min(82, Math.round(speed * 5.0 * massMult)) : 8;
          const pushSign = localSide >= 0 ? 1 : -1;
          const pushVx = fwdX * speed * 0.72 + rightX * pushSign * Math.min(7.5, speed * 0.55);
          const pushVz = fwdZ * speed * 0.72 + rightZ * pushSign * Math.min(7.5, speed * 0.55);
          const pushVy = speed > 10 ? 5.1 : speed > 5.5 ? 3.2 : 1.6;
          npc.takeDamage(dmg, v.x, v.z, v.occupied, v.occupied ? 'player' : 'traffic', {
            hitZone: 'torso',
            knockdown: speed >= 3.2,
            ignoreBlock: true,
            impulseUp: pushVy,
            impulseHoriz: Math.hypot(pushVx, pushVz),
          });
          npc.vx = pushVx;
          npc.vz = pushVz;
          npc.vy = Math.max(npc.vy, pushVy);
          npc.y += 0.08;
          npc.displaceSafe(rightX * pushSign * 0.45 + fwdX * 0.25, rightZ * pushSign * 0.45 + fwdZ * 0.25, this.physics);
          v.forwardSpeed *= 0.94;
          v.velX *= 0.94;
          v.velZ *= 0.94;
          this.onVehicleStruckNpc?.(npc, v, v.occupied);
          continue;
        }

        if (localFwd > 0.5 && localFwd < halfL + 6.5 && Math.abs(localSide) < halfW + 2.2 && speed > 6.2 && !npc.isCompanion && npc.spec.role !== 'police') {
          if (npc.state !== 'Fleeing' && npc.state !== 'Combat') {
            if (npc.spec.role === 'special') {
              npc.state = 'Reacting';
              npc.stateTimer = 1.6;
              if (npc.barkTimer <= 0) {
                npc.setBark('Whoa—watch where you’re driving!', 2.2);
              }
            } else {
              npc.triggerFlee(v.x, v.z, 'Whoa! Watch where you’re driving!!');
            }
          }
        }
      }
    }

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      const distToPlayer = Math.hypot(npc.x - playerX, npc.z - playerZ);

      // Hybrid Ragdoll physics, non-lethal getup recovery & permanent death state
      if (npc.state === 'Incapacitated') {
        const ragState = npc.stepRagdollAndGetup(dt, this.physics);
        if (ragState === 'done') {
          continue;
        }
        if (npc.isLethalDeath && !npc.spec.isMissionHostile) {
          if (npc.spec.role === 'special' || npc.isCompanion) {
            npc.recoverTimer -= dt;
            if (npc.recoverTimer <= 0) {
              npc.health = npc.maxHealth;
              npc.postRecoveryState = npc.isCompanion ? 'Following' : 'Idle';
              npc.startGetupRecovery();
            }
          } else if (npc.spec.role === 'police' && distToPlayer > 78) {
            npc.dispose(this.scene, this.physics);
            this.npcs.splice(i, 1);
            i--;
          }
        }
        continue;
      }

      // Riding or Waiting or EnteringVehicle handled primarily with CompanionManager, keep idle anim ticking
      if (npc.state === 'RidingVehicle' || npc.state === 'EnteringVehicle') {
        continue;
      }

      if (talkingNpcId === npc.spec.id || npc.state === 'Talking') {
        npc.mesh.root.visible = true;
        npc.faceTowards(playerX, playerZ, dt, 10);
        npc.vx = 0;
        npc.vz = 0;
        npc.syncVisualPosition();
        npc.updateVisualAnimation(dt, 0);
        continue;
      }

      if (npc.state === 'Waiting' || npc.state === 'Following') {
        // CompanionManager steps movement for Following/Waiting cleanly
        continue;
      }

      // Distance-tiered visibility culling & AI step throttling for distant NPCs
      const highPriority =
        npc.isCompanion ||
        npc.spec.role === 'police' ||
        npc.state === 'Combat' ||
        npc.spec.role === 'special' ||
        Boolean(npc.spec.isMissionActor);
      if (!highPriority && distToPlayer > 68) {
        npc.mesh.root.visible = false;
        continue;
      }
      npc.mesh.root.visible = true;
      npc.updateVisualLod(distToPlayer);

      let stepDt = dt;
      if (!highPriority && distToPlayer > 42) {
        npc.lodAccumDt += dt;
        if (npc.lodAccumDt < 0.085) {
          continue;
        }
        stepDt = Math.min(0.14, npc.lodAccumDt);
        npc.lodAccumDt = 0;
      } else {
        npc.lodAccumDt = 0;
      }

      let horizSpeed = 0;
      npc.stateTimer -= stepDt;

      if (npc.state === 'Combat') {
        if (npc.spec.role === 'police' && wantedLevel === 0) {
          npc.state = 'Wandering';
          npc.pickNewWanderTarget();
        } else if (playerInVehicle) {
          // Chase player's car or back off cleanly when car is moving fast
          const stopDist = 3.2;
          if (distToPlayer > stopDist) {
            const res = npc.stepMovement(
              dt,
              playerX,
              playerZ,
              npc.spec.role === 'police' ? 5.6 : 4.8,
              this.physics,
              this.npcs,
              playerX,
              playerZ,
              playerInVehicle,
            );
            horizSpeed = res.horizSpeed;
          } else {
            npc.faceTowards(playerX, playerZ, dt, 12);
          }
        } else if (distToPlayer > (npc.spec.isMissionHostile ? 58 : 38) || (npc.stateTimer <= 0 && npc.spec.role !== 'police' && !npc.spec.isMissionHostile)) {
          npc.state = 'Wandering';
          npc.pickNewWanderTarget();
        } else if (distToPlayer > 1.55) {
          const chaseSpeed = npc.spec.role === 'police' ? 5.4 : 4.9;
          const res = npc.stepMovement(
            dt,
            playerX,
            playerZ,
            chaseSpeed,
            this.physics,
            this.npcs,
            playerX,
            playerZ,
            playerInVehicle,
            true,
          );
          horizSpeed = res.horizSpeed;
        } else {
          npc.faceTowards(playerX, playerZ, dt, 14);
          npc.vx *= 0.6;
          npc.vz *= 0.6;
          if (npc.punchCooldown <= 0 && Math.abs(npc.y - playerY) < 2.1) {
            const roll = Math.random();
            if (roll < 0.22 && !npc.npcBlocking && npc.health > 25) {
              npc.npcBlockTimer = 0.65;
              npc.punchCooldown = 0.65;
            } else {
              npc.meleeActionClip = roll < 0.55 ? 'melee_jab' : roll < 0.82 ? 'melee_cross' : 'melee_kick_r';
              npc.punchAnimTimer = 0.34;
              npc.punchCooldown = npc.spec.role === 'police' ? 1.0 : 1.28;
              const baseDmg = npc.spec.specialId === 'sajjad' ? 14 : npc.spec.role === 'police' ? 11 : 8;
              playerHitDamage += npc.meleeActionClip === 'melee_kick_r' ? baseDmg + 4 : baseDmg;
              if (npc.spec.role === 'police') playerHitByCop = true;
              attackerX = npc.x;
              attackerZ = npc.z;
            }
          }
        }
      } else if (npc.state === 'Fleeing') {
        const ax = npc.x - npc.fleeFromX;
        const az = npc.z - npc.fleeFromZ;
        const al = Math.hypot(ax, az) || 1;
        const fleeGoalX = npc.x + (ax / al) * 14;
        const fleeGoalZ = npc.z + (az / al) * 14;
        const res = npc.stepMovement(
          stepDt,
          fleeGoalX,
          fleeGoalZ,
          npc.spec.walkSpeed * 2.45,
          this.physics,
          this.npcs,
          playerX,
          playerZ,
          playerInVehicle,
        );
        horizSpeed = res.horizSpeed;
        if (npc.stateTimer <= 0 && distToPlayer > 18) {
          if (
            npc.spec.role === 'special' &&
            Math.hypot(npc.x - npc.spec.homeX, npc.z - npc.spec.homeZ) > 10
          ) {
            npc.state = 'Wandering';
            npc.targetX = npc.spec.homeX;
            npc.targetZ = npc.spec.homeZ;
            npc.stateTimer = 8.0;
          } else {
            npc.state = 'Idle';
            npc.stateTimer = 2.0;
          }
        }
      } else if (npc.state === 'Reacting') {
        npc.faceTowards(playerX, playerZ, stepDt, 6);
        if (npc.stateTimer <= 0) {
          npc.state = 'Idle';
          npc.stateTimer = 2.5 + Math.random() * 2.0;
        }
      } else if (npc.state === 'Wandering') {
        const distGoal = Math.hypot(npc.targetX - npc.x, npc.targetZ - npc.z);
        const res = npc.stepMovement(
          stepDt,
          npc.targetX,
          npc.targetZ,
          npc.spec.walkSpeed,
          this.physics,
          this.npcs,
          playerX,
          playerZ,
          playerInVehicle,
        );
        horizSpeed = res.horizSpeed;
        if (distGoal < 0.75 || npc.stateTimer <= 0 || res.stuck) {
          // Contextual environmental activities outdoors (bench sitting, club dancing, park calisthenics)
          let pickedContextual = false;
          if (npc.spec.role === 'pedestrian' && npc.spec.personality !== 'nervous') {
            for (const b of this.benchAnchors) {
              if (Math.hypot(b.x - npc.x, b.z - npc.z) < 3.8 && Math.random() < 0.55) {
                npc.state = 'Sitting';
                npc.stateTimer = 7.5 + Math.random() * 5.0;
                npc.collider.setEnabled(false);
                npc.setPosition(b.x, b.y + NPC_BOTTOM_OFFSET, b.z);
                npc.yaw = b.yaw + Math.PI;
                npc.vx = 0;
                npc.vz = 0;
                npc.syncVisualPosition();
                pickedContextual = true;
                break;
              }
            }
          }
          if (!pickedContextual) {
            if (
              npc.spec.role === 'pedestrian' &&
              (timePhase === 'EVENING' || timePhase === 'NIGHT') &&
              getDistrictKindAt(npc.x, npc.z) === 'nightlife' &&
              Math.random() < 0.6
            ) {
              npc.state = 'Dancing';
              npc.stateTimer = 6.0 + Math.random() * 4.5;
            } else if (npc.spec.specialId === 'sajjad' && Math.random() < 0.45) {
              npc.state = 'WorkingOut';
              npc.stateTimer = 5.0 + Math.random() * 3.0;
            } else {
              npc.state = 'Idle';
              // Sajjad poses longer at park; Amir smokes longer at alley
              npc.stateTimer =
                npc.spec.role === 'special' ? 5.5 + Math.random() * 4.5 : 2.5 + Math.random() * 4.0;
            }
          }
        }
      } else if (npc.state === 'Sitting' || npc.state === 'Dancing' || npc.state === 'WorkingOut') {
        npc.vx = 0;
        npc.vz = 0;
        if (npc.stateTimer <= 0) {
          if (npc.state === 'Sitting') {
            // Step gently forward off the bench seat onto walkable ground
            npc.collider.setEnabled(true);
            npc.setPosition(
              npc.x - Math.sin(npc.yaw) * 0.9,
              npc.y,
              npc.z - Math.cos(npc.yaw) * 0.9,
            );
          }
          npc.state = 'Wandering';
          npc.pickNewWanderTarget();
        }
      } else {
        // Idle / Reacting settle with knockback & gravity physics
        if (distToPlayer < 4.5 && !playerInVehicle && npc.state === 'Idle') {
          npc.faceTowards(playerX, playerZ, stepDt, 3.5);
        }
        npc.stepIdleSettle(stepDt, this.physics);
        if (npc.stateTimer <= 0) {
          npc.state = 'Wandering';
          npc.pickNewWanderTarget();
        }
      }

      if (distToPlayer < 78 || npc.isCompanion || npc.spec.role === 'special' || npc.spec.role === 'police') {
        npc.updateVisualAnimation(stepDt, horizSpeed);
      }
    }

    // Soft mutual shoulder resolution: Player <-> NPCs and idle/moving NPC <-> NPC within local bubble
    const activeNearby: NPCEntity[] = [];
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (!n.isAlive() || n.state === 'RidingVehicle' || n.state === 'Sitting') continue;
      const dSq = (n.x - playerX) * (n.x - playerX) + (n.z - playerZ) * (n.z - playerZ);
      if (dSq < 34 * 34) {
        activeNearby.push(n);
        if (!playerInVehicle && dSq < 0.66 * 0.66 && Math.abs(n.y - playerY) < 1.6) {
          const pd = Math.sqrt(dSq);
          const minDist = 0.64;
          const overlap = minDist - pd;
          if (overlap > 0.002) {
            const nx = pd > 0.001 ? (playerX - n.x) / pd : 1;
            const nz = pd > 0.001 ? (playerZ - n.z) / pd : 0;
            // Subtle right-hand shoulder tangent slip prevents head-on pedestrian deadlocks
            const tx = -nz * 0.24;
            const tz = nx * 0.24;
            playerPushX += (nx + tx) * overlap * 0.34;
            playerPushZ += (nz + tz) * overlap * 0.34;
            n.displaceSafe(-(nx - tx) * overlap * 0.66, -(nz - tz) * overlap * 0.66, this.physics);
          }
        }
      }
    }
    for (let i = 0; i < activeNearby.length; i++) {
      const a = activeNearby[i];
      for (let j = i + 1; j < activeNearby.length; j++) {
        const b = activeNearby[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < 0.62 * 0.62 && Math.abs(b.y - a.y) < 1.5) {
          const d = Math.sqrt(dSq);
          const nx = d > 0.001 ? dx / d : 1;
          const nz = d > 0.001 ? dz / d : 0;
          const push = (0.62 - d) * 0.45;
          a.displaceSafe(-nx * push, -nz * push, this.physics);
          b.displaceSafe(nx * push, nz * push, this.physics);
        }
      }
    }

    return { playerHitDamage, playerHitByCop, attackerX, attackerZ, playerPushX, playerPushZ };
  }

  private triggerAmbientPedestrianInteraction(playerX: number, playerZ: number): void {
    const idlePeds = this.npcs.filter(
      (n) =>
        n.spec.role === 'pedestrian' &&
        (n.state === 'Idle' || n.state === 'Wandering') &&
        Math.hypot(n.x - playerX, n.z - playerZ) < 28,
    );
    if (idlePeds.length === 0) return;

    // Occasional sidewalk remark or two pedestrians greeting briefly
    for (let i = 0; i < idlePeds.length; i++) {
      const a = idlePeds[i];
      for (let j = i + 1; j < idlePeds.length; j++) {
        const b = idlePeds[j];
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < 2.6 && a.barkTimer <= 0 && b.barkTimer <= 0) {
          a.state = 'Reacting';
          a.stateTimer = 2.6;
          b.state = 'Reacting';
          b.stateTimer = 2.6;
          a.setBark(PEDESTRIAN_BARKS[Math.floor(Math.random() * PEDESTRIAN_BARKS.length)], 3.0);
          return;
        }
      }
    }

    // Special characters occasionally deliver colorful idle street lines when player is nearby
    for (const s of this.npcs) {
      if (!s.spec.specialId || !s.isAlive() || s.barkTimer > 0 || s.state === 'RidingVehicle') continue;
      if (Math.hypot(s.x - playerX, s.z - playerZ) < 9.5) {
        if (s.spec.specialId === 'sajjad') {
          s.setBark('Check the traps. Pure symmetry. You see this?', 3.4);
          return;
        }
        if (s.spec.specialId === 'amir') {
          s.setBark('*puffs cigarette* Keep your eyes open out here.', 3.2);
          return;
        }
        if (s.spec.specialId === 'mersad') {
          s.setBark('Bro the bass from last night is STILL in my teeth.', 3.4);
          return;
        }
      }
    }
  }

  public dispose(): void {
    for (const n of this.npcs) {
      n.dispose(this.scene, this.physics);
    }
    this.npcs = [];
    this.appearanceBuilder.dispose();
  }
}
