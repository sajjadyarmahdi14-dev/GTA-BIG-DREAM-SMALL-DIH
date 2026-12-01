import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { Vehicle } from '../vehicles/Vehicle.ts';
import { SIDEWALK_TOP_Y } from '../world/WorldMapData.ts';
import { NPCAppearanceBuilder } from './NPCAppearance.ts';
import { NPC_BOTTOM_OFFSET, NPC_CAPSULE_HALF_HEIGHT, NPC_CAPSULE_RADIUS, NPCEntity } from './NPCEntity.ts';
import type { NPCPersonality, NPCSpawnSpec, SpecialCharacterId } from './NPCTypes.ts';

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
    appearance: {
      id: 'special-amir',
      name: 'Amir',
      specialId: 'amir',
      role: 'special',
      personality: 'street',
      heightScale: 1.03,
      bulkScale: 1.02,
      shoulderScale: 1.06,
      skinColor: 0xc58d67,
      hairColor: 0x161414,
      shirtColor: 0x2b2d34,
      jacketColor: 0x1e242c,
      pantsColor: 0x233146,
      shoeColor: 0xe6e4de,
      hasCigarette: true,
      patternedShirt: 'graphic',
    },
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
    appearance: {
      id: 'special-mersad',
      name: 'Mersad',
      specialId: 'mersad',
      role: 'special',
      personality: 'party',
      heightScale: 0.99,
      bulkScale: 0.94,
      shoulderScale: 0.96,
      skinColor: 0xd09874,
      hairColor: 0x1c1715,
      shirtColor: 0x7b2294,
      jacketColor: 0xff2f92,
      pantsColor: 0x161820,
      shoeColor: 0xffffff,
      hasShades: true,
      shadesColor: 0x14d6ff,
      hasChain: true,
      patternedShirt: 'party',
    },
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
    appearance: {
      id: 'special-sajjad',
      name: 'Sajjad',
      specialId: 'sajjad',
      role: 'special',
      personality: 'gym',
      heightScale: 1.07,
      bulkScale: 1.24,
      shoulderScale: 1.38,
      skinColor: 0xc28159,
      hairColor: 0x141212,
      shirtColor: 0xc28159,
      pantsColor: 0x20232b,
      shoeColor: 0x1b1e24,
      shirtless: true,
      hasChain: true,
    },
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

const SHIRT_COLORS = [0x3d689c, 0xc75442, 0xe4ddd0, 0x3f7a54, 0xd49b35, 0x6f4b91, 0x2b303a, 0xa83e6d];
const PANTS_COLORS = [0x243142, 0x1f2126, 0x4b4238, 0x2e3f52, 0x35373d];
const SKIN_TONES = [0xdba580, 0xc98c63, 0xa66b46, 0x7a492e, 0xe8baa0];
const HAIR_COLORS = [0x1b1715, 0x3d281b, 0x735232, 0x121215, 0x9e7d45];
const SHOE_COLORS = [0xe8e5de, 0x22252c, 0x80372b, 0x345580];

export class NPCManager {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private appearanceBuilder = new NPCAppearanceBuilder();
  private npcs: NPCEntity[] = [];
  private chatCheckTimer = 1.8;
  private policeSeq = 0;

  public onVehicleStruckNpc?: (npc: NPCEntity, vehicle: Vehicle, byPlayer: boolean) => void;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    this.scene = scene;
    this.physics = physics;
  }

  public spawnInitialPopulation(): void {
    for (const spec of SPECIAL_SPAWNS) {
      this.spawnFromSpec(spec);
    }

    PEDESTRIAN_SLOTS.forEach((slot, idx) => {
      const shirtColor = SHIRT_COLORS[idx % SHIRT_COLORS.length];
      const spec: NPCSpawnSpec = {
        id: `ped-${idx + 1}`,
        name: PEDESTRIAN_FIRST_NAMES[idx % PEDESTRIAN_FIRST_NAMES.length],
        role: 'pedestrian',
        personality: slot.personality,
        x: slot.x,
        y: SIDEWALK_TOP_Y,
        z: slot.z,
        yaw: ((idx * 1.37) % (Math.PI * 2)) - Math.PI,
        homeX: slot.x,
        homeZ: slot.z,
        patrolRadius: 11 + (idx % 4) * 3,
        walkSpeed: 1.7 + (idx % 5) * 0.2,
        maxHealth: slot.personality === 'bold' ? 110 : 85,
        appearance: {
          id: `ped-${idx + 1}`,
          name: PEDESTRIAN_FIRST_NAMES[idx % PEDESTRIAN_FIRST_NAMES.length],
          role: 'pedestrian',
          personality: slot.personality,
          heightScale: 0.94 + (idx % 4) * 0.035,
          bulkScale: 0.92 + (idx % 3) * 0.08,
          shoulderScale: 0.95 + (idx % 3) * 0.06,
          skinColor: SKIN_TONES[idx % SKIN_TONES.length],
          hairColor: HAIR_COLORS[(idx * 2) % HAIR_COLORS.length],
          shirtColor,
          jacketColor: idx % 3 === 0 ? 0x262c36 : undefined,
          pantsColor: PANTS_COLORS[idx % PANTS_COLORS.length],
          shoeColor: SHOE_COLORS[idx % SHOE_COLORS.length],
          hasShades: idx % 5 === 1,
        },
      };
      this.spawnFromSpec(spec);
    });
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
    this.npcs.push(entity);
    return entity;
  }

  public spawnPoliceOfficer(x: number, y: number, z: number): NPCEntity {
    this.policeSeq += 1;
    const id = `police-${this.policeSeq}`;
    const spec: NPCSpawnSpec = {
      id,
      name: `Officer #${this.policeSeq}`,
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
      appearance: {
        id,
        name: `Officer #${this.policeSeq}`,
        role: 'police',
        personality: 'cop',
        heightScale: 1.03,
        bulkScale: 1.06,
        shoulderScale: 1.08,
        skinColor: SKIN_TONES[this.policeSeq % SKIN_TONES.length],
        hairColor: 0x18181b,
        shirtColor: 0x1e3554,
        pantsColor: 0x182538,
        shoeColor: 0x141518,
        patternedShirt: 'police',
        badgeColor: 0xf2c144,
        hasShades: this.policeSeq % 2 === 0,
      },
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
      appearance: {
        id,
        name: 'Startled Driver',
        role: 'pedestrian',
        personality: 'nervous',
        heightScale: 1.0,
        bulkScale: 1.0,
        shoulderScale: 1.0,
        skinColor: SKIN_TONES[this.policeSeq % SKIN_TONES.length],
        hairColor: HAIR_COLORS[this.policeSeq % HAIR_COLORS.length],
        shirtColor: SHIRT_COLORS[this.policeSeq % SHIRT_COLORS.length],
        pantsColor: PANTS_COLORS[this.policeSeq % PANTS_COLORS.length],
        shoeColor: 0x22252c,
      },
    };
    const ped = this.spawnFromSpec(spec);
    ped.triggerFlee(vehicle.x, vehicle.z, 'HEY!! Somebody just boosted my ride!!');
    return ped;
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
    let best: NPCEntity | null = null;
    let bestDist = range;

    for (const npc of this.npcs) {
      if (!npc.isAlive() || npc.state === 'RidingVehicle') continue;
      if (Math.abs(npc.y - py) > 2.2) continue;
      const dx = npc.x - px;
      const dz = npc.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist > range) continue;
      if (dist > 0.3) {
        const dot = (dx / dist) * forwardX + (dz / dist) * forwardZ;
        if (dot < 0.15) continue;
      }
      if (dist < bestDist) {
        bestDist = dist;
        best = npc;
      }
    }

    return best;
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

  public update(
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerInVehicle: boolean,
    talkingNpcId: string | null,
    vehicles: readonly Vehicle[],
    wantedLevel: number,
  ): NPCFrameEvents {
    let playerHitDamage = 0;
    let playerHitByCop = false;

    // Periodic ambient pedestrian chatter
    this.chatCheckTimer -= dt;
    if (this.chatCheckTimer <= 0) {
      this.chatCheckTimer = 3.5;
      this.triggerAmbientPedestrianInteraction(playerX, playerZ);
    }

    // Check speeding vehicle proximity & physical vehicle impacts
    for (const v of vehicles) {
      const speed = Math.abs(v.speed);
      if (speed < 3.6) continue;
      const fwdX = -Math.sin(v.yaw);
      const fwdZ = -Math.cos(v.yaw);

      for (const npc of this.npcs) {
        if (!npc.isAlive() || npc.state === 'RidingVehicle' || npc.state === 'EnteringVehicle') continue;
        // Companion shouldn't flee player's car while approaching to board!
        if (npc.isCompanion && v.occupied) continue;

        const dx = npc.x - v.x;
        const dz = npc.z - v.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 1.85 && speed > 4.5) {
          const dmg = Math.min(95, Math.round(speed * 5.2));
          npc.takeDamage(dmg, v.x, v.z, v.occupied, v.occupied ? 'player' : 'traffic');
          this.onVehicleStruckNpc?.(npc, v, v.occupied);
          continue;
        }

        if (dist < 7.5 && speed > 6.2 && !npc.isCompanion && npc.spec.role !== 'police') {
          const rightX = Math.cos(v.yaw);
          const rightZ = -Math.sin(v.yaw);
          const fwdDist = dx * fwdX + dz * fwdZ;
          const sideDist = Math.abs(dx * rightX + dz * rightZ);
          if (fwdDist > 0.5 && fwdDist < 7.5 && sideDist < 3.1 && npc.state !== 'Fleeing' && npc.state !== 'Combat') {
            npc.triggerFlee(v.x, v.z, 'Whoa! Watch where you’re driving!!');
          }
        }
      }
    }

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      const distToPlayer = Math.hypot(npc.x - playerX, npc.z - playerZ);

      // Recovery from incapacitated
      if (npc.state === 'Incapacitated') {
        npc.recoverTimer -= dt;
        npc.updateVisualAnimation(dt, 0);
        if (npc.recoverTimer <= 0) {
          if (npc.spec.role === 'police') {
            npc.dispose(this.scene, this.physics);
            this.npcs.splice(i, 1);
            i--;
            continue;
          }
          npc.health = npc.maxHealth;
          npc.collider.setEnabled(true);
          npc.mesh.root.rotation.set(0, npc.yaw, 0);
          npc.state = npc.isCompanion ? 'Following' : 'Idle';
          npc.stateTimer = 2.0;
          npc.syncVisualPosition();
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
        npc.isCompanion || npc.spec.role === 'police' || npc.state === 'Combat' || npc.spec.role === 'special';
      if (!highPriority && distToPlayer > 92) {
        npc.mesh.root.visible = false;
        continue;
      }
      npc.mesh.root.visible = true;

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
        } else if (distToPlayer > 38 || (npc.stateTimer <= 0 && npc.spec.role !== 'police')) {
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
            npc.punchAnimTimer = 0.28;
            npc.punchCooldown = npc.spec.role === 'police' ? 1.05 : 1.35;
            playerHitDamage += npc.spec.specialId === 'sajjad' ? 14 : npc.spec.role === 'police' ? 11 : 8;
            if (npc.spec.role === 'police') playerHitByCop = true;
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
          npc.state = 'Idle';
          npc.stateTimer = 2.0;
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
          npc.state = 'Idle';
          // Sajjad poses longer at park; Amir smokes longer at alley
          npc.stateTimer =
            npc.spec.role === 'special' ? 5.5 + Math.random() * 4.5 : 2.5 + Math.random() * 4.0;
        }
      } else {
        // Idle
        npc.vx = THREE.MathUtils.lerp(npc.vx, 0, Math.min(1, stepDt * 8));
        npc.vz = THREE.MathUtils.lerp(npc.vz, 0, Math.min(1, stepDt * 8));
        if (distToPlayer < 4.5 && !playerInVehicle) {
          npc.faceTowards(playerX, playerZ, stepDt, 3.5);
        }
        npc.syncVisualPosition();
        if (npc.stateTimer <= 0) {
          npc.state = 'Wandering';
          npc.pickNewWanderTarget();
        }
      }

      if (distToPlayer < 78 || npc.isCompanion || npc.spec.role === 'special' || npc.spec.role === 'police') {
        npc.updateVisualAnimation(stepDt, horizSpeed);
      }
    }

    return { playerHitDamage, playerHitByCop };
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
