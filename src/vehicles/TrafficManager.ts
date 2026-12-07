import type { TimePhase } from '../core/Types.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { ROAD_CENTERS, ROAD_TOP_Y, getDistrictKindAt } from '../world/WorldMapData.ts';
import type { Vehicle } from './Vehicle.ts';
import type { VehicleManager } from './VehicleManager.ts';
import { stepVehiclePhysics } from './VehiclePhysics.ts';
import type { VehicleKind } from './VehicleTypes.ts';

type CardinalDir = 0 | 1 | 2 | 3; // 0: North (-Z), 1: East (+X), 2: South (+Z), 3: West (-X)

interface TrafficAgent {
  vehicle: Vehicle;
  ix: number;
  iz: number;
  dir: CardinalDir;
  targetIx: number;
  targetIz: number;
  targetX: number;
  targetZ: number;
  cruiseSpeed: number;
  stopTimer: number;
  stopsSincePause: number;
}

const LANE_OFFSET = 3.4;
const GRID_N = ROAD_CENTERS.length;

function dirVector(dir: CardinalDir): [number, number] {
  if (dir === 0) return [0, -1];
  if (dir === 1) return [1, 0];
  if (dir === 2) return [0, 1];
  return [-1, 0];
}

function dirYaw(dir: CardinalDir): number {
  if (dir === 0) return 0;
  if (dir === 1) return -Math.PI / 2;
  if (dir === 2) return Math.PI;
  return Math.PI / 2;
}

function lanePointAtIntersection(ix: number, iz: number, dir: CardinalDir): { x: number; z: number } {
  const rx = ROAD_CENTERS[ix];
  const rz = ROAD_CENTERS[iz];
  if (dir === 0) return { x: rx + LANE_OFFSET, z: rz };
  if (dir === 1) return { x: rx, z: rz + LANE_OFFSET };
  if (dir === 2) return { x: rx - LANE_OFFSET, z: rz };
  return { x: rx, z: rz - LANE_OFFSET };
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function getDistrictTrafficDesirability(x: number, z: number, phase: TimePhase): number {
  const kind = getDistrictKindAt(x, z);
  if (kind === 'downtown') return phase === 'NIGHT' ? 0.85 : 1.35;
  if (kind === 'commercial') return phase === 'NIGHT' ? 0.65 : 1.25;
  if (kind === 'nightlife') return phase === 'NIGHT' ? 1.55 : phase === 'EVENING' ? 1.3 : 0.7;
  if (kind === 'industrial') return phase === 'NIGHT' ? 0.55 : 1.05;
  if (kind === 'park') return 0.75;
  if (kind === 'residential') return 0.45;
  return 0.35;
}

export class TrafficManager {
  private vehicleManager: VehicleManager;
  private physics: PhysicsWorld;
  private agents: TrafficAgent[] = [];
  private recycleTimer = 0.6;

  constructor(vehicleManager: VehicleManager, physics: PhysicsWorld) {
    this.vehicleManager = vehicleManager;
    this.physics = physics;
  }

  public spawnInitialTraffic(): void {
    const specs: Array<{
      id: string;
      kind: VehicleKind;
      color: number;
      ix: number;
      iz: number;
      dir: CardinalDir;
      cruiseSpeed: number;
    }> = [
      // Central urban traffic (4 vehicles visible early in play)
      { id: 'traffic-1', kind: 'taxi', color: 0xe8b523, ix: 5, iz: 6, dir: 0, cruiseSpeed: 10.6 },
      { id: 'traffic-2', kind: 'sedan', color: 0x627a96, ix: 6, iz: 5, dir: 2, cruiseSpeed: 10.2 },
      { id: 'traffic-3', kind: 'suv', color: 0x385e4d, ix: 4, iz: 4, dir: 1, cruiseSpeed: 9.8 },
      { id: 'traffic-4', kind: 'sports', color: 0xc94238, ix: 7, iz: 7, dir: 3, cruiseSpeed: 11.4 },

      // Downtown / Emerald Park arterial traffic
      { id: 'traffic-5', kind: 'taxi', color: 0xe8b523, ix: 6, iz: 2, dir: 2, cruiseSpeed: 10.8 },
      { id: 'traffic-6', kind: 'sedan', color: 0xc9cbd1, ix: 5, iz: 3, dir: 1, cruiseSpeed: 10.0 },

      // Commercial / Harborview traffic
      { id: 'traffic-7', kind: 'sedan', color: 0x4b7087, ix: 8, iz: 4, dir: 2, cruiseSpeed: 10.2 },
      { id: 'traffic-8', kind: 'suv', color: 0x78503c, ix: 9, iz: 5, dir: 3, cruiseSpeed: 9.6 },

      // Nightlife Neon Quarter
      { id: 'traffic-9', kind: 'sports', color: 0x8f2e6e, ix: 8, iz: 7, dir: 1, cruiseSpeed: 11.2 },
      { id: 'traffic-10', kind: 'taxi', color: 0xe8b523, ix: 9, iz: 8, dir: 0, cruiseSpeed: 10.4 },

      // Southport Industrial trucks & pickups
      { id: 'traffic-11', kind: 'truck', color: 0x3b5c7a, ix: 3, iz: 8, dir: 1, cruiseSpeed: 8.8 },
      { id: 'traffic-12', kind: 'truck', color: 0xb86628, ix: 4, iz: 9, dir: 0, cruiseSpeed: 8.5 },
      { id: 'traffic-13', kind: 'pickup', color: 0x59626b, ix: 2, iz: 7, dir: 2, cruiseSpeed: 9.5 },

      // Oakwood Residential / Outer Ring
      { id: 'traffic-14', kind: 'sedan', color: 0x5c7560, ix: 2, iz: 4, dir: 2, cruiseSpeed: 9.2 },
    ];

    for (const s of specs) {
      const pt = lanePointAtIntersection(s.ix, s.iz, s.dir);
      const [dx, dz] = dirVector(s.dir);
      const vehicle = this.vehicleManager.spawnVehicle({
        id: s.id,
        kind: s.kind,
        x: pt.x + dx * 22,
        y: ROAD_TOP_Y + 0.16,
        z: pt.z + dz * 22,
        yaw: dirYaw(s.dir),
        color: s.color,
        isTraffic: true,
        maxPassengers: 0,
      });

      const next = this.pickNextIntersection(s.ix, s.iz, s.dir);
      const targetPt = lanePointAtIntersection(next.ix, next.iz, next.dir);
      this.agents.push({
        vehicle,
        ix: s.ix,
        iz: s.iz,
        dir: next.dir,
        targetIx: next.ix,
        targetIz: next.iz,
        targetX: targetPt.x,
        targetZ: targetPt.z,
        cruiseSpeed: s.cruiseSpeed,
        stopTimer: 0,
        stopsSincePause: 0,
      });
    }
  }

  public getActiveCount(): number {
    return this.agents.length;
  }

  public releaseVehicleForTheft(vehicle: Vehicle): boolean {
    const idx = this.agents.findIndex((a) => a.vehicle === vehicle);
    if (idx === -1) return false;
    this.agents.splice(idx, 1);
    vehicle.isTraffic = false;
    return true;
  }

  private pickNextIntersection(
    ix: number,
    iz: number,
    curDir: CardinalDir,
  ): { ix: number; iz: number; dir: CardinalDir } {
    const candidates: Array<{ ix: number; iz: number; dir: CardinalDir; weight: number }> = [];
    const reverseDir = ((curDir + 2) % 4) as CardinalDir;

    for (let d = 0 as CardinalDir; d < 4; d = (d + 1) as CardinalDir) {
      if (d === reverseDir) continue;
      const [vx, vz] = dirVector(d);
      const nix = ix + vx;
      const niz = iz + vz;
      if (nix < 0 || nix >= GRID_N || niz < 0 || niz >= GRID_N) continue;
      const weight = d === curDir ? 2.6 : 1.0;
      candidates.push({ ix: nix, iz: niz, dir: d, weight });
    }

    if (candidates.length === 0) {
      const [vx, vz] = dirVector(reverseDir);
      return {
        ix: Math.max(0, Math.min(GRID_N - 1, ix + vx)),
        iz: Math.max(0, Math.min(GRID_N - 1, iz + vz)),
        dir: reverseDir,
      };
    }

    let total = 0;
    for (const c of candidates) total += c.weight;
    let pick = Math.random() * total;
    for (const c of candidates) {
      pick -= c.weight;
      if (pick <= 0) return { ix: c.ix, iz: c.iz, dir: c.dir };
    }
    return { ix: candidates[0].ix, iz: candidates[0].iz, dir: candidates[0].dir };
  }

  private tryRecycleDistantAgent(
    agent: TrafficAgent,
    playerX: number,
    playerZ: number,
    allVehicles: readonly Vehicle[],
    timePhase: TimePhase,
  ): void {
    const bestCandidates: Array<{ ix: number; iz: number; dir: CardinalDir; score: number }> = [];

    for (let attempt = 0; attempt < 18; attempt++) {
      const ix = Math.floor(Math.random() * GRID_N);
      const iz = Math.floor(Math.random() * GRID_N);
      const rx = ROAD_CENTERS[ix];
      const rz = ROAD_CENTERS[iz];
      const dist = Math.hypot(rx - playerX, rz - playerZ);
      if (dist < 88 || dist > 168) continue;

      const dir = Math.floor(Math.random() * 4) as CardinalDir;
      const [vx, vz] = dirVector(dir);
      const nix = ix + vx;
      const niz = iz + vz;
      if (nix < 0 || nix >= GRID_N || niz < 0 || niz >= GRID_N) continue;

      let desirability = getDistrictTrafficDesirability(rx, rz, timePhase);
      if (agent.vehicle.kind === 'truck' && getDistrictKindAt(rx, rz) === 'industrial') {
        desirability *= 2.0;
      }
      bestCandidates.push({ ix, iz, dir, score: desirability * Math.random() });
    }

    if (bestCandidates.length === 0) return;
    bestCandidates.sort((a, b) => b.score - a.score);

    for (const c of bestCandidates.slice(0, 4)) {
      const pt = lanePointAtIntersection(c.ix, c.iz, c.dir);
      const [vx, vz] = dirVector(c.dir);
      const sx = pt.x + vx * 20;
      const sz = pt.z + vz * 20;

      let clear = true;
      for (const other of allVehicles) {
        if (other === agent.vehicle) continue;
        if (Math.hypot(other.x - sx, other.z - sz) < 16) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;

      agent.vehicle.teleportPose(sx, ROAD_TOP_Y + 0.16, sz, dirYaw(c.dir));
      const [nix, niz] = [c.ix + vx, c.iz + vz];
      const targetPt = lanePointAtIntersection(nix, niz, c.dir);
      agent.ix = c.ix;
      agent.iz = c.iz;
      agent.dir = c.dir;
      agent.targetIx = nix;
      agent.targetIz = niz;
      agent.targetX = targetPt.x;
      agent.targetZ = targetPt.z;
      agent.stopTimer = 0;
      return;
    }
  }

  public update(
    dt: number,
    playerPos: { x: number; y: number; z: number },
    playerInVehicle: boolean,
    playerColliderHandle: number,
    timePhase: TimePhase = 'DAY',
    onBumpPlayer?: (
      pushVx: number,
      pushVz: number,
      impactSpeed: number,
      depenX: number,
      depenZ: number,
    ) => void,
  ): void {
    const allVehicles = this.vehicleManager.getAllVehicles();

    this.recycleTimer -= dt;
    const doRecycleCheck = this.recycleTimer <= 0;
    if (doRecycleCheck) {
      this.recycleTimer = 0.85;
    }

    for (let i = this.agents.length - 1; i >= 0; i--) {
      const agent = this.agents[i];
      const v = agent.vehicle;

      // Release from traffic AI permanently if player hijacks it or it's wrecked
      if (v.occupied || v.wrecked) {
        if (v.wrecked) v.isTraffic = false;
        this.agents.splice(i, 1);
        continue;
      }

      const distToPlayer = Math.hypot(v.x - playerPos.x, v.z - playerPos.z);
      if (distToPlayer > 210) {
        if (doRecycleCheck) {
          this.tryRecycleDistantAgent(agent, playerPos.x, playerPos.z, allVehicles, timePhase);
        }
        continue;
      }

      // Lightweight cull skip beyond render bubble (172m)
      if (distToPlayer > 172) continue;

      const dx = agent.targetX - v.x;
      const dz = agent.targetZ - v.z;
      const distToWp = Math.hypot(dx, dz);

      if (distToWp < 4.5) {
        agent.stopsSincePause += 1;
        if (agent.stopsSincePause >= 2) {
          agent.stopTimer = 1.0 + Math.random() * 0.6;
          agent.stopsSincePause = 0;
        }
        const curIx = agent.targetIx;
        const curIz = agent.targetIz;
        const next = this.pickNextIntersection(curIx, curIz, agent.dir);
        const targetPt = lanePointAtIntersection(next.ix, next.iz, next.dir);
        agent.ix = curIx;
        agent.iz = curIz;
        agent.dir = next.dir;
        agent.targetIx = next.ix;
        agent.targetIz = next.iz;
        agent.targetX = targetPt.x;
        agent.targetZ = targetPt.z;
      }

      const tdx = agent.targetX - v.x;
      const tdz = agent.targetZ - v.z;
      const desiredYaw = Math.atan2(-tdx, -tdz);
      const yawErr = normalizeAngle(desiredYaw - v.yaw);
      const steer = Math.max(-1, Math.min(1, yawErr * 1.95));

      const fx = -Math.sin(v.yaw);
      const fz = -Math.cos(v.yaw);
      const rx = Math.cos(v.yaw);
      const rz = -Math.sin(v.yaw);

      let targetSpeed = agent.cruiseSpeed;
      if (Math.abs(yawErr) > 0.35) {
        targetSpeed = Math.min(targetSpeed, 6.8);
      }

      if (agent.stopTimer > 0) {
        agent.stopTimer -= dt;
        targetSpeed = 0;
      }

      if (!playerInVehicle) {
        const px = playerPos.x - v.x;
        const pz = playerPos.z - v.z;
        const fwdDist = px * fx + pz * fz;
        const sideDist = Math.abs(px * rx + pz * rz);
        if (fwdDist > 0 && fwdDist < 11.5 && sideDist < 1.95) {
          targetSpeed = 0;
        }
      }

      for (const other of allVehicles) {
        if (other === v) continue;
        const ox = other.x - v.x;
        const oz = other.z - v.z;
        const fwdDist = ox * fx + oz * fz;
        const sideDist = Math.abs(ox * rx + oz * rz);
        if (fwdDist > 0 && fwdDist < 15.5 && sideDist < 2.25) {
          if (fwdDist < 7.5) {
            targetSpeed = 0;
            break;
          } else {
            const ratio = (fwdDist - 7.5) / (15.5 - 7.5);
            targetSpeed = Math.min(targetSpeed, agent.cruiseSpeed * ratio);
          }
        }
      }

      const currentFwd = v.forwardSpeed;
      let throttle = 0;
      let handbrake = false;
      if (targetSpeed <= 0.1) {
        if (currentFwd > 0.6) throttle = -1;
        else handbrake = true;
      } else if (currentFwd < targetSpeed - 0.6) {
        throttle = 0.72;
      } else if (currentFwd > targetSpeed + 1.2) {
        throttle = -0.5;
      }

      const exclude = new Set<number>([v.collider.handle]);
      if (playerInVehicle) {
        exclude.add(playerColliderHandle);
      }

      let bumpedThisStep = false;
      stepVehiclePhysics(
        v,
        { throttle, steer, handbrake, boost: false },
        dt,
        this.physics,
        exclude,
        this.vehicleManager.getPhysicsContext(v, (hitHandle, pushX, pushZ, impact) => {
          if (!playerInVehicle && hitHandle === playerColliderHandle && impact > 1.8) {
            bumpedThisStep = true;
            const knockScale = Math.min(11.5, impact * 0.88);
            const pushVx = pushX * knockScale + v.velX * 0.42;
            const pushVz = pushZ * knockScale + v.velZ * 0.42;
            onBumpPlayer?.(pushVx, pushVz, impact, pushX * 0.16, pushZ * 0.16);
            return true;
          }
          return false;
        }),
      );

      // Post-sweep OBB overlap guard so fast turning/braking traffic cars never clip inside an on-foot player
      if (!playerInVehicle && !bumpedThisStep && Math.abs(v.y - (playerPos.y - 0.9)) < 1.9) {
        const pdx = playerPos.x - v.x;
        const pdz = playerPos.z - v.z;
        const halfL = v.spec.halfLength + 0.36;
        const halfW = v.spec.halfWidth + 0.36;
        if (Math.abs(pdx) < halfL + 1.0 && Math.abs(pdz) < halfL + 1.0) {
          const nfx = -Math.sin(v.yaw);
          const nfz = -Math.cos(v.yaw);
          const nrx = Math.cos(v.yaw);
          const nrz = -Math.sin(v.yaw);
          const localFwd = pdx * nfx + pdz * nfz;
          const localSide = pdx * nrx + pdz * nrz;
          const penFwd = halfL - Math.abs(localFwd);
          const penSide = halfW - Math.abs(localSide);
          if (penFwd > 0 && penSide > 0) {
            let ux = 0;
            let uz = 0;
            let pen = 0;
            if (penSide < penFwd) {
              const s = localSide >= 0 ? 1 : -1;
              ux = nrx * s;
              uz = nrz * s;
              pen = penSide + 0.04;
            } else {
              const f = localFwd >= 0 ? 1 : -1;
              ux = nfx * f;
              uz = nfz * f;
              pen = penFwd + 0.04;
            }
            const carSpeed = Math.abs(v.speed);
            const pushVx = carSpeed > 1.8 ? ux * Math.min(9.5, carSpeed * 0.72) + v.velX * 0.38 : 0;
            const pushVz = carSpeed > 1.8 ? uz * Math.min(9.5, carSpeed * 0.72) + v.velZ * 0.38 : 0;
            onBumpPlayer?.(pushVx, pushVz, carSpeed, ux * pen, uz * pen);
          }
        }
      }
    }
  }
}
