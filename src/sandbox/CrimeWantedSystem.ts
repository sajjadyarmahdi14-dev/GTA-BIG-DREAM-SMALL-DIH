import type { AudioSystem } from '../audio/AudioSystem.ts';
import type { NPCManager } from '../npcs/NPCManager.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { stepVehiclePhysics } from '../vehicles/VehiclePhysics.ts';
import type { Vehicle } from '../vehicles/Vehicle.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import { ROAD_CENTERS, ROAD_TOP_Y } from '../world/WorldMapData.ts';

export type CrimeType = 'assault' | 'theft' | 'hit_and_run' | 'cop_assault' | 'police_theft' | 'explosion';

interface PoliceCruiserUnit {
  vehicle: Vehicle;
  stuckTimer: number;
  reverseTimer: number;
  lastX: number;
  lastZ: number;
  officerDeployed: boolean;
}

export interface WantedStatusSnapshot {
  wantedLevel: number;
  evading: boolean;
  evadeProgress: number; // 0..1 when out of sight
  justCleared: boolean;
  policeCruiserCount: number;
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export class CrimeWantedSystem {
  public wantedLevel = 0;
  public heatScore = 0;
  public evadeTimer = 0;
  public isEvading = false;

  private policeUnits: PoliceCruiserUnit[] = [];
  private cruiserSeq = 0;
  private spawnCooldown = 0;

  private getRequiredEvadeTime(): number {
    return 6 + this.wantedLevel * 2.0;
  }

  private computeLevelFromHeat(): number {
    if (this.heatScore >= 140) return 5;
    if (this.heatScore >= 100) return 4;
    if (this.heatScore >= 68) return 3;
    if (this.heatScore >= 40) return 2;
    if (this.heatScore >= 18) return 1;
    return 0;
  }

  public reportCrime(
    crime: CrimeType,
    audio: AudioSystem,
  ): number {
    const prev = this.wantedLevel;
    const add =
      crime === 'police_theft'
        ? 45
        : crime === 'cop_assault'
          ? 38
          : crime === 'explosion'
            ? 34
            : crime === 'hit_and_run'
              ? 30
              : crime === 'theft'
                ? 24
                : 20;

    this.heatScore = Math.min(180, this.heatScore + add);
    this.wantedLevel = Math.max(prev, this.computeLevelFromHeat(), 1);
    if (crime === 'police_theft' || crime === 'cop_assault') {
      this.wantedLevel = Math.max(this.wantedLevel, 2);
    }

    this.evadeTimer = 0;
    this.isEvading = false;
    if (this.wantedLevel > prev) {
      audio.playWantedAlert();
    }
    return this.wantedLevel;
  }

  public clearAll(vehicleManager: VehicleManager, npcManager: NPCManager): void {
    this.wantedLevel = 0;
    this.heatScore = 0;
    this.evadeTimer = 0;
    this.isEvading = false;
    this.spawnCooldown = 0;

    for (const unit of this.policeUnits) {
      if (vehicleManager.activeVehicle === unit.vehicle) {
        unit.vehicle.sirenActive = false;
      } else {
        vehicleManager.removeVehicle(unit.vehicle);
      }
    }
    this.policeUnits = [];
    npcManager.despawnAllPolice();
  }

  private pickPoliceSpawnRoadSpot(playerX: number, playerZ: number): { x: number; z: number; yaw: number } {
    // Pick nearest road center line orthogonal/adjacent ~38-55m away from player
    let bestX: number = ROAD_CENTERS[1];
    let bestZ: number = ROAD_CENTERS[1];
    let bestScore = Infinity;

    for (const r of ROAD_CENTERS) {
      const candidates = [
        { x: r + 3.2, z: Math.max(-352, Math.min(352, playerZ + (playerZ > 0 ? -42 : 42))) },
        { x: r - 3.2, z: Math.max(-352, Math.min(352, playerZ + (playerZ < 0 ? 42 : -42))) },
        { x: Math.max(-352, Math.min(352, playerX + (playerX > 0 ? -42 : 42))), z: r + 3.2 },
        { x: Math.max(-352, Math.min(352, playerX + (playerX < 0 ? 42 : -42))), z: r - 3.2 },
      ];
      for (const c of candidates) {
        const d = Math.hypot(c.x - playerX, c.z - playerZ);
        if (d < 28 || d > 88) continue;
        const score = Math.abs(d - 42);
        if (score < bestScore) {
          bestScore = score;
          bestX = c.x;
          bestZ = c.z;
        }
      }
    }

    const dx = playerX - bestX;
    const dz = playerZ - bestZ;
    return { x: bestX, z: bestZ, yaw: Math.atan2(-dx, -dz) };
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerInVehicle: boolean,
    playerColliderHandle: number,
    physics: PhysicsWorld,
    vehicleManager: VehicleManager,
    npcManager: NPCManager,
  ): WantedStatusSnapshot {
    let justCleared = false;
    this.spawnCooldown = Math.max(0, this.spawnCooldown - dt);

    // Prune any stolen or wrecked police vehicles from AI tracking
    for (let i = this.policeUnits.length - 1; i >= 0; i--) {
      if (this.policeUnits[i].vehicle.occupied || this.policeUnits[i].vehicle.wrecked) {
        this.policeUnits.splice(i, 1);
      }
    }

    if (this.wantedLevel === 0) {
      if (this.policeUnits.length > 0 || npcManager.getPoliceCount() > 0) {
        this.clearAll(vehicleManager, npcManager);
      }
      return {
        wantedLevel: 0,
        evading: false,
        evadeProgress: 0,
        justCleared: false,
        policeCruiserCount: 0,
      };
    }

    // Spawn Police Cruisers up to wanted tier cap
    const maxCruisers = this.wantedLevel >= 5 ? 3 : this.wantedLevel >= 3 ? 2 : 1;
    if (this.policeUnits.length < maxCruisers && this.spawnCooldown <= 0) {
      const spot = this.pickPoliceSpawnRoadSpot(playerX, playerZ);
      this.cruiserSeq += 1;
      const cruiser = vehicleManager.spawnVehicle({
        id: `police-cruiser-${this.cruiserSeq}`,
        kind: 'sedan',
        x: spot.x,
        y: ROAD_TOP_Y,
        z: spot.z,
        yaw: spot.yaw,
        color: 0x161b24,
        isPolice: true,
        maxPassengers: 1,
      });
      this.policeUnits.push({
        vehicle: cruiser,
        stuckTimer: 0,
        reverseTimer: 0,
        lastX: spot.x,
        lastZ: spot.z,
        officerDeployed: false,
      });
      this.spawnCooldown = 3.0;
    }

    // Drive AI police cruisers
    let nearestThreatDist = Infinity;

    for (const unit of this.policeUnits) {
      const v = unit.vehicle;
      v.sirenActive = true;
      const dx = playerX - v.x;
      const dz = playerZ - v.z;
      const dist = Math.hypot(dx, dz);
      nearestThreatDist = Math.min(nearestThreatDist, dist);

      // Respawn far behind player if dropped > 145m away while pursuing
      if (dist > 145) {
        const spot = this.pickPoliceSpawnRoadSpot(playerX, playerZ);
        v.x = spot.x;
        v.z = spot.z;
        v.y = ROAD_TOP_Y;
        v.yaw = spot.yaw;
        v.velX = 0;
        v.velZ = 0;
        v.forwardSpeed = 0;
        v.syncTransforms();
        continue;
      }

      const desiredYaw = Math.atan2(-dx, -dz);
      const yawErr = normalizeAngle(desiredYaw - v.yaw);
      let steer = Math.max(-1, Math.min(1, yawErr * 2.1));
      let throttle = 0;
      let handbrake = false;

      if (unit.reverseTimer > 0) {
        unit.reverseTimer -= dt;
        throttle = -0.85;
        steer = -steer;
      } else {
        const stopRadius = playerInVehicle ? 5.5 : 8.2;
        if (dist > stopRadius) {
          const pursueSpeed = playerInVehicle ? Math.min(24, 15 + this.wantedLevel * 2) : 14.5;
          const turnBrake = Math.abs(yawErr) > 0.75 ? 0.45 : 1.0;
          if (v.forwardSpeed < pursueSpeed * turnBrake) {
            throttle = Math.abs(yawErr) > 1.2 ? 0.42 : 0.88;
          } else {
            throttle = 0.05;
          }
        } else if (v.forwardSpeed > 1.0) {
          throttle = -1;
        } else {
          handbrake = true;
        }
      }

      const exclude = new Set<number>([v.collider.handle]);
      if (playerInVehicle) exclude.add(playerColliderHandle);

      stepVehiclePhysics(
        v,
        { throttle, steer, handbrake, boost: false },
        dt,
        physics,
        exclude,
        vehicleManager.getPhysicsContext(v),
      );

      // Unstick if pinned against wall while trying to pursue
      if (dist > 10 && unit.reverseTimer <= 0) {
        unit.stuckTimer += dt;
        if (unit.stuckTimer > 1.35) {
          const moved = Math.hypot(v.x - unit.lastX, v.z - unit.lastZ);
          if (moved < 0.7) {
            unit.reverseTimer = 0.95;
          }
          unit.stuckTimer = 0;
          unit.lastX = v.x;
          unit.lastZ = v.z;
        }
      }

      // Deploy police officer on foot when close enough
      const maxCops = Math.min(4, 1 + Math.floor(this.wantedLevel * 0.75));
      if (!unit.officerDeployed && dist < 24 && npcManager.getPoliceCount() < maxCops) {
        unit.officerDeployed = true;
        const rx = Math.cos(v.yaw);
        const rz = -Math.sin(v.yaw);
        npcManager.spawnPoliceOfficer(v.x - rx * 1.9, Math.max(0.05, v.y + 0.1), v.z - rz * 1.9);
      }
    }

    // Check distances from active foot officers too
    for (const npc of npcManager.getAllNPCs()) {
      if (npc.spec.role === 'police' && npc.isAlive()) {
        nearestThreatDist = Math.min(nearestThreatDist, Math.hypot(npc.x - playerX, npc.z - playerZ));
      }
    }

    // Evade / cool down when player puts distance between self and police
    const escapeDist = 42;
    const reqTime = this.getRequiredEvadeTime();
    if (nearestThreatDist > escapeDist) {
      this.isEvading = true;
      this.evadeTimer += dt;
      if (this.evadeTimer >= reqTime) {
        this.clearAll(vehicleManager, npcManager);
        justCleared = true;
      }
    } else {
      this.isEvading = false;
      this.evadeTimer = Math.max(0, this.evadeTimer - dt * 0.5);
    }

    return {
      wantedLevel: this.wantedLevel,
      evading: this.isEvading,
      evadeProgress: this.wantedLevel > 0 ? Math.min(1, this.evadeTimer / reqTime) : 0,
      justCleared,
      policeCruiserCount: this.policeUnits.length,
    };
  }
}
