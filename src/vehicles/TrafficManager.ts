import { ROAD_TOP_Y } from '../world/WorldMapData.ts';
import type { Vehicle } from './Vehicle.ts';
import type { VehicleManager } from './VehicleManager.ts';
import { stepVehiclePhysics } from './VehiclePhysics.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { VehicleKind } from './VehicleTypes.ts';

interface Waypoint {
  x: number;
  z: number;
  stopCheck?: boolean;
}

interface TrafficAgent {
  vehicle: Vehicle;
  route: Waypoint[];
  waypointIndex: number;
  cruiseSpeed: number;
  stopTimer: number;
  lastStopWaypoint: number;
}

const LANE_OFFSET = 3.4;

function buildClockwiseLoop(radius: number, stops: number[]): Waypoint[] {
  const c = radius - LANE_OFFSET;
  // Corners: SW -> NW -> NE -> SE
  const pts: Waypoint[] = [];
  // West side going North
  for (const z of [...stops].sort((a, b) => b - a)) {
    if (z < c && z > -c) pts.push({ x: -c, z, stopCheck: true });
  }
  pts.push({ x: -c, z: -c, stopCheck: true });
  // North side going East
  for (const x of [...stops].sort((a, b) => a - b)) {
    if (x > -c && x < c) pts.push({ x, z: -c, stopCheck: true });
  }
  pts.push({ x: c, z: -c, stopCheck: true });
  // East side going South
  for (const z of [...stops].sort((a, b) => a - b)) {
    if (z > -c && z < c) pts.push({ x: c, z, stopCheck: true });
  }
  pts.push({ x: c, z: c, stopCheck: true });
  // South side going West
  for (const x of [...stops].sort((a, b) => b - a)) {
    if (x < c && x > -c) pts.push({ x, z: c, stopCheck: true });
  }
  pts.push({ x: -c, z: c, stopCheck: true });
  return pts;
}

function buildCounterClockwiseLoop(radius: number, stops: number[]): Waypoint[] {
  const c = radius + LANE_OFFSET;
  const pts: Waypoint[] = [];
  // South side going East
  for (const x of [...stops].sort((a, b) => a - b)) {
    if (x > -c && x < c) pts.push({ x, z: c, stopCheck: true });
  }
  pts.push({ x: c, z: c, stopCheck: true });
  // East side going North
  for (const z of [...stops].sort((a, b) => b - a)) {
    if (z < c && z > -c) pts.push({ x: c, z, stopCheck: true });
  }
  pts.push({ x: c, z: -c, stopCheck: true });
  // North side going West
  for (const x of [...stops].sort((a, b) => b - a)) {
    if (x < c && x > -c) pts.push({ x, z: -c, stopCheck: true });
  }
  pts.push({ x: -c, z: -c, stopCheck: true });
  // West side going South
  for (const z of [...stops].sort((a, b) => a - b)) {
    if (z > -c && z < c) pts.push({ x: -c, z, stopCheck: true });
  }
  pts.push({ x: -c, z: c, stopCheck: true });
  return pts;
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export class TrafficManager {
  private vehicleManager: VehicleManager;
  private physics: PhysicsWorld;
  private agents: TrafficAgent[] = [];

  constructor(vehicleManager: VehicleManager, physics: PhysicsWorld) {
    this.vehicleManager = vehicleManager;
    this.physics = physics;
  }

  public spawnInitialTraffic(): void {
    const innerStops = [-32, 32];
    const outerStops = [-96, -32, 32, 96];

    const loopInnerCW = buildClockwiseLoop(32, innerStops);
    const loopInnerCCW = buildCounterClockwiseLoop(32, innerStops);
    const loopMidCW = buildClockwiseLoop(96, outerStops);
    const loopBeltCCW = buildCounterClockwiseLoop(160, outerStops);

    const configs: Array<{
      id: string;
      kind: VehicleKind;
      color: number;
      route: Waypoint[];
      startIdx: number;
      speed: number;
    }> = [
      { id: 'traffic-1', kind: 'sedan', color: 0x457399, route: loopInnerCW, startIdx: 0, speed: 11.5 },
      { id: 'traffic-2', kind: 'suv', color: 0x627355, route: loopInnerCW, startIdx: 2, speed: 10.5 },
      { id: 'traffic-3', kind: 'sports', color: 0xc95932, route: loopInnerCCW, startIdx: 1, speed: 13.0 },
      { id: 'traffic-4', kind: 'pickup', color: 0x806346, route: loopMidCW, startIdx: 0, speed: 11.5 },
      { id: 'traffic-5', kind: 'sedan', color: 0xb0a999, route: loopMidCW, startIdx: 6, speed: 11.8 },
      { id: 'traffic-6', kind: 'suv', color: 0x3b4452, route: loopBeltCCW, startIdx: 4, speed: 13.5 },
    ];

    for (const cfg of configs) {
      const wp = cfg.route[cfg.startIdx % cfg.route.length];
      const nextWp = cfg.route[(cfg.startIdx + 1) % cfg.route.length];
      const dx = nextWp.x - wp.x;
      const dz = nextWp.z - wp.z;
      const yaw = Math.atan2(-dx, -dz);

      const vehicle = this.vehicleManager.spawnVehicle({
        id: cfg.id,
        kind: cfg.kind,
        x: wp.x,
        y: ROAD_TOP_Y,
        z: wp.z,
        yaw,
        color: cfg.color,
        isTraffic: true,
      });

      this.agents.push({
        vehicle,
        route: cfg.route,
        waypointIndex: (cfg.startIdx + 1) % cfg.route.length,
        cruiseSpeed: cfg.speed,
        stopTimer: 0,
        lastStopWaypoint: -1,
      });
    }
  }

  public releaseVehicleForTheft(vehicle: Vehicle): boolean {
    const idx = this.agents.findIndex((a) => a.vehicle === vehicle);
    if (idx === -1) return false;
    this.agents.splice(idx, 1);
    vehicle.isTraffic = false;
    return true;
  }

  public update(
    dt: number,
    playerPos: { x: number; z: number },
    playerInVehicle: boolean,
    playerColliderHandle: number,
  ): void {
    const allVehicles = this.vehicleManager.getAllVehicles();

    for (let i = this.agents.length - 1; i >= 0; i--) {
      const agent = this.agents[i];
      const v = agent.vehicle;

      // Release AI control permanently if player commandeered this car
      if (v.occupied) {
        this.agents.splice(i, 1);
        continue;
      }

      const wp = agent.route[agent.waypointIndex];
      const dx = wp.x - v.x;
      const dz = wp.z - v.z;
      const distToWp = Math.hypot(dx, dz);

      if (distToWp < 3.6) {
        // Brief intersection pause every few waypoints for realistic street rhythm
        if (wp.stopCheck && agent.lastStopWaypoint !== agent.waypointIndex && (agent.waypointIndex % 2 === 0)) {
          agent.stopTimer = 1.1;
          agent.lastStopWaypoint = agent.waypointIndex;
        }
        agent.waypointIndex = (agent.waypointIndex + 1) % agent.route.length;
      }

      // Compute steering toward lookahead waypoint
      const targetWp = agent.route[agent.waypointIndex];
      const tdx = targetWp.x - v.x;
      const tdz = targetWp.z - v.z;
      const desiredYaw = Math.atan2(-tdx, -tdz);
      const yawErr = normalizeAngle(desiredYaw - v.yaw);
      const steer = Math.max(-1, Math.min(1, yawErr * 1.9));

      // Forward obstacle / vehicle spacing check
      const fx = -Math.sin(v.yaw);
      const fz = -Math.cos(v.yaw);
      const rx = Math.cos(v.yaw);
      const rz = -Math.sin(v.yaw);

      let targetSpeed = agent.cruiseSpeed;
      if (Math.abs(yawErr) > 0.45) {
        targetSpeed = Math.min(targetSpeed, 7.5);
      }

      if (agent.stopTimer > 0) {
        agent.stopTimer -= dt;
        targetSpeed = 0;
      }

      // Check player on foot ahead
      if (!playerInVehicle) {
        const px = playerPos.x - v.x;
        const pz = playerPos.z - v.z;
        const fwdDist = px * fx + pz * fz;
        const sideDist = Math.abs(px * rx + pz * rz);
        if (fwdDist > 0 && fwdDist < 11.5 && sideDist < 1.9) {
          targetSpeed = 0;
        }
      }

      // Check other vehicles ahead (traffic + parked + player car)
      for (const other of allVehicles) {
        if (other === v) continue;
        const ox = other.x - v.x;
        const oz = other.z - v.z;
        const fwdDist = ox * fx + oz * fz;
        const sideDist = Math.abs(ox * rx + oz * rz);
        if (fwdDist > 0 && fwdDist < 15.0 && sideDist < 2.2) {
          if (fwdDist < 7.2) {
            targetSpeed = 0;
            break;
          } else {
            const ratio = (fwdDist - 7.2) / (15.0 - 7.2);
            targetSpeed = Math.min(targetSpeed, agent.cruiseSpeed * ratio);
          }
        }
      }

      const currentFwd = v.forwardSpeed;
      let throttle = 0;
      let handbrake = false;
      if (targetSpeed <= 0.1) {
        if (currentFwd > 0.6) {
          throttle = -1;
        } else {
          handbrake = true;
        }
      } else if (currentFwd < targetSpeed - 0.6) {
        throttle = 0.72;
      } else if (currentFwd > targetSpeed + 1.2) {
        throttle = -0.5;
      }

      const exclude = new Set<number>([v.collider.handle]);
      if (playerInVehicle) {
        exclude.add(playerColliderHandle);
      }

      stepVehiclePhysics(
        v,
        { throttle, steer, handbrake, boost: false },
        dt,
        this.physics,
        exclude,
      );
    }
  }
}
