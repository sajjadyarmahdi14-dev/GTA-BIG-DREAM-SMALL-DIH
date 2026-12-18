import * as THREE from 'three';
import type { AudioSystem } from '../audio/AudioSystem.ts';
import type { EffectsManager } from '../effects/EffectsManager.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { WorldInteractionSystem } from '../physics/WorldInteractionSystem.ts';
import type { Vehicle } from './Vehicle.ts';

export interface DrivingInput {
  throttle: number; // +1 forward, -1 reverse/brake
  steer: number;    // +1 left, -1 right
  handbrake: boolean;
  boost: boolean;
}

export interface VehicleStepOutcome {
  impactSpeed: number;
  hitColliderHandle: number | null;
  justWrecked: boolean;
}

export interface VehiclePhysicsContext {
  interaction?: WorldInteractionSystem;
  effects?: EffectsManager;
  audio?: AudioSystem;
  onVehicleCollision?: (
    otherHandle: number,
    pushX: number,
    pushZ: number,
    impactSpeed: number,
    approachDot: number,
  ) => boolean;
  onVehicleWrecked?: (vehicle: Vehicle) => void;
}

function nfxDir(yaw: number): number {
  return -Math.sin(yaw);
}

function nfzDir(yaw: number): number {
  return -Math.cos(yaw);
}

function lerpYawFallback(a: number, b: number, t: number): number {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export function stepVehiclePhysics(
  vehicle: Vehicle,
  input: DrivingInput,
  dt: number,
  physics: PhysicsWorld,
  excludeHandles: Set<number>,
  onVehicleBumpOrContext?:
    | ((otherHandle: number, pushX: number, pushZ: number, speed: number) => void)
    | VehiclePhysicsContext,
): VehicleStepOutcome {
  const ctx: VehiclePhysicsContext =
    typeof onVehicleBumpOrContext === 'function'
      ? {
          onVehicleCollision: (h, px, pz, sp) => {
            onVehicleBumpOrContext(h, px, pz, sp);
            return false;
          },
        }
      : onVehicleBumpOrContext ?? {};

  const spec = vehicle.spec;
  dt = Math.min(Math.max(dt, 0.001), 0.045);

  // Wrecked cars coast to a halt with dead engines and brakes locked
  const effectiveInput: DrivingInput = vehicle.wrecked
    ? { throttle: 0, steer: 0, handbrake: true, boost: false }
    : input;

  const fx = -Math.sin(vehicle.yaw);
  const fz = -Math.cos(vehicle.yaw);
  const rx = Math.cos(vehicle.yaw);
  const rz = -Math.sin(vehicle.yaw);

  let forwardSpeed = vehicle.velX * fx + vehicle.velZ * fz;
  let lateralSpeed = vehicle.velX * rx + vehicle.velZ * rz;

  const engineHealthCap =
    vehicle.wrecked ? 0 : vehicle.health / Math.max(1, vehicle.maxHealth) < 0.35 ? 0.78 : 1.0;

  const wantsBoost =
    !vehicle.wrecked && effectiveInput.boost && effectiveInput.throttle > 0.1 && vehicle.boostFuel > 2;
  vehicle.boosting = wantsBoost;
  if (wantsBoost) {
    vehicle.boostFuel = Math.max(0, vehicle.boostFuel - 28 * dt);
  } else {
    vehicle.boostFuel = Math.min(100, vehicle.boostFuel + 12 * dt);
  }

  const maxForward = (wantsBoost ? spec.boostTopSpeed : spec.topSpeed) * engineHealthCap;
  const accelBoostMult = (wantsBoost ? 1.55 : 1.0) * engineHealthCap;

  vehicle.isBraking = false;
  vehicle.isReversing = false;

  if (effectiveInput.handbrake) {
    vehicle.isBraking = true;
    const decel = spec.brakePower * (vehicle.wrecked ? 1.1 : 0.85) * dt;
    if (Math.abs(forwardSpeed) <= decel) {
      forwardSpeed = 0;
    } else {
      forwardSpeed -= Math.sign(forwardSpeed) * decel;
    }
  } else if (effectiveInput.throttle > 0.05) {
    if (forwardSpeed < -0.5) {
      vehicle.isBraking = true;
      forwardSpeed = Math.min(0, forwardSpeed + spec.brakePower * dt);
    } else {
      forwardSpeed = Math.min(
        maxForward,
        forwardSpeed + spec.acceleration * accelBoostMult * effectiveInput.throttle * dt,
      );
    }
  } else if (effectiveInput.throttle < -0.05) {
    if (forwardSpeed > 1.2) {
      vehicle.isBraking = true;
      forwardSpeed = Math.max(0, forwardSpeed - spec.brakePower * dt);
    } else {
      vehicle.isReversing = true;
      forwardSpeed = Math.max(
        -spec.reverseSpeed * engineHealthCap,
        forwardSpeed + spec.acceleration * 0.72 * effectiveInput.throttle * dt,
      );
    }
  } else {
    const decel = spec.coastDecel * dt;
    if (Math.abs(forwardSpeed) <= decel) {
      forwardSpeed = 0;
    } else {
      forwardSpeed -= Math.sign(forwardSpeed) * decel;
    }
  }

  const targetSteer = effectiveInput.steer * spec.maxSteerAngle;
  vehicle.steerAngle = THREE.MathUtils.lerp(vehicle.steerAngle, targetSteer, 1 - Math.exp(-11 * dt));

  const absSpeed = Math.abs(forwardSpeed);
  const minMoveFactor = Math.min(1, absSpeed / 2.0);
  const highSpeedDamp = 1.0 - Math.min(0.45, (absSpeed / spec.topSpeed) * 0.4);
  const reverseSign = forwardSpeed >= -0.05 ? 1 : -1;
  const handbrakeTurnBoost = effectiveInput.handbrake && absSpeed > 4 ? 1.38 : 1.0;

  // Apply collision-induced angular spin impulse (`yawVel`) plus driver steering
  vehicle.yawVel *= Math.exp(-5.8 * dt);
  if (Math.abs(vehicle.yawVel) < 0.01) vehicle.yawVel = 0;

  const yawDelta =
    (effectiveInput.steer *
      spec.turnRate *
      minMoveFactor *
      highSpeedDamp *
      handbrakeTurnBoost *
      reverseSign +
      vehicle.yawVel) *
    dt;
  const prevYaw = vehicle.yaw;
  vehicle.yaw += yawDelta;

  if (Math.abs(yawDelta) > 0.0005) {
    const rotSweepY = vehicle.y + 0.42 + (spec.halfHeight - 0.14);
    const rotHalfH = Math.max(0.28, spec.halfHeight - 0.14);
    const overlapProbe = physics.castBoxShape(
      { x: vehicle.x, y: rotSweepY, z: vehicle.z },
      vehicle.yaw,
      { x: nfxDir(vehicle.yaw), y: 0, z: nfzDir(vehicle.yaw) },
      spec.halfWidth * 0.94,
      rotHalfH,
      spec.halfLength * 0.94,
      0.015,
      excludeHandles,
    );
    if (overlapProbe && overlapProbe.timeOfImpact <= 0.003 && Math.abs(overlapProbe.normalY) < 0.6) {
      const nLen = Math.hypot(overlapProbe.normalX, overlapProbe.normalZ) || 1;
      vehicle.x += (overlapProbe.normalX / nLen) * 0.045;
      vehicle.z += (overlapProbe.normalZ / nLen) * 0.045;
      vehicle.yaw = lerpYawFallback(prevYaw, vehicle.yaw, 0.35);
      vehicle.yawVel *= 0.2;
    }
  }

  const nfx = -Math.sin(vehicle.yaw);
  const nfz = -Math.cos(vehicle.yaw);
  const nrx = Math.cos(vehicle.yaw);
  const nrz = -Math.sin(vehicle.yaw);

  const cornerSlip = -effectiveInput.steer * absSpeed * (effectiveInput.handbrake ? 0.34 : 0.08) * dt;
  lateralSpeed += cornerSlip;

  const grip = effectiveInput.handbrake ? spec.driftGrip : spec.lateralGrip;
  lateralSpeed = THREE.MathUtils.lerp(lateralSpeed, 0, Math.min(1, grip * dt));
  vehicle.isDrifting =
    !vehicle.wrecked && absSpeed > 7.5 && (effectiveInput.handbrake || Math.abs(lateralSpeed) > 3.2);

  vehicle.velX = nfx * forwardSpeed + nrx * lateralSpeed;
  vehicle.velZ = nfz * forwardSpeed + nrz * lateralSpeed;
  vehicle.forwardSpeed = forwardSpeed;
  vehicle.lateralSpeed = lateralSpeed;

  let dx = vehicle.velX * dt;
  let dz = vehicle.velZ * dt;
  let impactSpeed = 0;
  let hitColliderHandle: number | null = null;
  let justWrecked = false;
  let damageAppliedThisStep = false;

  const moveLen = Math.hypot(dx, dz);
  if (moveLen > 0.0001) {
    const sweepCenterY = vehicle.y + 0.38 + (spec.halfHeight - 0.14);
    const sweepHalfH = Math.max(0.28, spec.halfHeight - 0.14);

    for (let iter = 0; iter < 3; iter++) {
      const iterLen = Math.hypot(dx, dz);
      if (iterLen <= 0.0001) break;

      const hit = physics.castBoxShape(
        { x: vehicle.x, y: sweepCenterY, z: vehicle.z },
        vehicle.yaw,
        { x: dx / iterLen, y: 0, z: dz / iterLen },
        spec.halfWidth * 0.96,
        sweepHalfH,
        spec.halfLength * 0.96,
        iterLen,
        excludeHandles,
      );

      if (!hit || Math.abs(hit.normalY) > 0.65) {
        vehicle.x += dx;
        vehicle.z += dz;
        break;
      }

      const nx = hit.normalX;
      const nz = hit.normalZ;
      const nLen = Math.hypot(nx, nz) || 1;
      const unx = nx / nLen;
      const unz = nz / nLen;

      const curSpeed = Math.hypot(vehicle.velX, vehicle.velZ) || 0.001;
      const vn = vehicle.velX * unx + vehicle.velZ * unz;
      const impact = vn < 0 ? Math.abs(vn) : curSpeed * 0.25;
      const approachDot = THREE.MathUtils.clamp(-vn / curSpeed, 0.08, 1.0);

      const contactX = vehicle.x - unx * spec.halfWidth;
      const contactZ = vehicle.z - unz * spec.halfWidth;

      // 1. Destructible prop/window/tree check: plow smoothly through if vehicle momentum exceeds threshold!
      if (ctx.interaction?.hasCollider(hit.colliderHandle)) {
        const outcome = ctx.interaction.applyImpactByHandle(hit.colliderHandle, {
          damage: Math.max(12, impact * 4.5 * spec.massFactor),
          impulse: Math.max(curSpeed, impact),
          source: 'vehicle_impact',
          pointX: contactX,
          pointY: vehicle.y + spec.halfHeight * 0.75,
          pointZ: contactZ,
          dirX: dx / iterLen,
          dirY: 0.18,
          dirZ: dz / iterLen,
          attackerIsPlayer: vehicle.occupied,
          vehicleMassFactor: spec.massFactor,
        });

        if (outcome.plowThrough) {
          const keep = Math.max(0.45, 1 - outcome.momentumLossRatio);
          vehicle.velX *= keep;
          vehicle.velZ *= keep;
          vehicle.heaveVel -= Math.min(0.65, impact * 0.06);
          if (impact * approachDot > 7.5 && outcome.material === 'foliage' && !damageAppliedThisStep) {
            damageAppliedThisStep = true;
            const dmgOut = vehicle.applyDamage(impact * 0.9, vehicle.forwardSpeed >= 0 ? 1 : -1, 0);
            if (dmgOut.justWrecked) {
              justWrecked = true;
              ctx.onVehicleWrecked?.(vehicle);
            }
          }
          dx *= keep;
          dz *= keep;
          if (impact > impactSpeed) {
            impactSpeed = impact * 0.6;
            hitColliderHandle = hit.colliderHandle;
          }
          continue;
        }
      }

      if (hit.timeOfImpact <= 0.002) {
        vehicle.x += unx * 0.04;
        vehicle.z += unz * 0.04;
      }
      const safeDist = Math.max(0, hit.timeOfImpact - 0.015);
      const frac = safeDist / iterLen;
      vehicle.x += dx * frac;
      vehicle.z += dz * frac;

      let remX = dx * (1 - frac);
      let remZ = dz * (1 - frac);
      const dotRem = remX * unx + remZ * unz;
      if (dotRem < 0) {
        remX -= dotRem * unx;
        remZ -= dotRem * unz;
      }

      if (vn < 0) {
        if (impact > impactSpeed) {
          impactSpeed = impact;
          hitColliderHandle = hit.colliderHandle;
        }
        const resolvedByOtherVehicle =
          ctx.onVehicleCollision?.(hit.colliderHandle, -unx, -unz, impact, approachDot) ?? false;

        if (!resolvedByOtherVehicle) {
          const restitution = 0.08 + 0.24 * approachDot;
          vehicle.velX -= vn * (1 + restitution) * unx;
          vehicle.velZ -= vn * (1 + restitution) * unz;

          const scrapeDrag = Math.max(0.55, 1 - 0.26 * approachDot);
          vehicle.velX *= scrapeDrag;
          vehicle.velZ *= scrapeDrag;

          const sideSign = unx * nrz - unz * nrx;
          vehicle.yawVel = THREE.MathUtils.clamp(
            vehicle.yawVel + sideSign * impact * (1 - approachDot) * 0.24,
            -2.4,
            2.4,
          );
        }

        const jolt = Math.min(0.85, impact * approachDot * 0.075);
        vehicle.heaveVel -= jolt;
        const sideDot = -unx * nrx - unz * nrz;
        vehicle.rollOffset = THREE.MathUtils.clamp(
          vehicle.rollOffset + sideDot * jolt * 0.08,
          -0.11,
          0.11,
        );

        if (impact * approachDot > 3.6) {
          ctx.effects?.spawnMaterialImpact(
            'metal',
            contactX,
            vehicle.y + spec.halfHeight * 0.65,
            contactZ,
            unx,
            0.35,
            unz,
            Math.min(1.4, impact * 0.1),
            vehicle.y,
          );
          if (impact * approachDot > 5.0 && !damageAppliedThisStep) {
            damageAppliedThisStep = true;
            const localFwdHit = vehicle.forwardSpeed >= 0 ? 1 : -1;
            const dmgOut = vehicle.applyDamage(
              impact * approachDot * (resolvedByOtherVehicle ? 1.5 : 1.75),
              localFwdHit,
              sideDot,
            );
            if (dmgOut.justWrecked) {
              justWrecked = true;
              ctx.onVehicleWrecked?.(vehicle);
            }
          }
        }
      }

      dx = remX;
      dz = remZ;
    }
  }

  vehicle.forwardSpeed = vehicle.velX * nfx + vehicle.velZ * nfz;
  vehicle.lateralSpeed = vehicle.velX * nrx + vehicle.velZ * nrz;

  // 4-Corner Wheel Ground Sampling for realistic pitch, roll, curbs, ramps & uneven terrain
  const probeY = vehicle.y + spec.halfHeight + 0.65;
  const fHalf = spec.wheelBase * 0.45;
  const sHalf = spec.trackWidth * 0.45;
  const sampleWheel = (ox: number, oz: number): number | null => {
    const r = physics.castRay(
      { x: vehicle.x + ox, y: probeY, z: vehicle.z + oz },
      { x: 0, y: -1, z: 0 },
      3.8,
      undefined,
      excludeHandles,
    );
    return r ? probeY - r.distance : null;
  };

  const flY = sampleWheel(nfx * fHalf - nrx * sHalf, nfz * fHalf - nrz * sHalf);
  const frY = sampleWheel(nfx * fHalf + nrx * sHalf, nfz * fHalf + nrz * sHalf);
  const rlY = sampleWheel(-nfx * fHalf - nrx * sHalf, -nfz * fHalf - nrz * sHalf);
  const rrY = sampleWheel(-nfx * fHalf + nrx * sHalf, -nfz * fHalf + nrz * sHalf);

  let targetGroundY = 0;
  let validCount = 0;
  let sumY = 0;
  let frontAvg = 0;
  let frontCnt = 0;
  let rearAvg = 0;
  let rearCnt = 0;
  let leftAvg = 0;
  let leftCnt = 0;
  let rightAvg = 0;
  let rightCnt = 0;

  if (flY !== null) {
    sumY += flY;
    validCount++;
    frontAvg += flY;
    frontCnt++;
    leftAvg += flY;
    leftCnt++;
  }
  if (frY !== null) {
    sumY += frY;
    validCount++;
    frontAvg += frY;
    frontCnt++;
    rightAvg += frY;
    rightCnt++;
  }
  if (rlY !== null) {
    sumY += rlY;
    validCount++;
    rearAvg += rlY;
    rearCnt++;
    leftAvg += rlY;
    leftCnt++;
  }
  if (rrY !== null) {
    sumY += rrY;
    validCount++;
    rearAvg += rrY;
    rearCnt++;
    rightAvg += rrY;
    rightCnt++;
  }

  if (validCount > 0) {
    targetGroundY = sumY / validCount;
  }

  const targetTerrainPitch =
    frontCnt > 0 && rearCnt > 0
      ? THREE.MathUtils.clamp(Math.atan2(frontAvg / frontCnt - rearAvg / rearCnt, spec.wheelBase * 0.9), -0.35, 0.35)
      : 0;
  const targetTerrainRoll =
    leftCnt > 0 && rightCnt > 0
      ? THREE.MathUtils.clamp(Math.atan2(leftAvg / leftCnt - rightAvg / rightCnt, spec.trackWidth * 0.9), -0.25, 0.25)
      : 0;

  vehicle.terrainPitch = THREE.MathUtils.lerp(vehicle.terrainPitch, targetTerrainPitch, 1 - Math.exp(-12 * dt));
  vehicle.terrainRoll = THREE.MathUtils.lerp(vehicle.terrainRoll, targetTerrainRoll, 1 - Math.exp(-12 * dt));

  const prevVehicleY = vehicle.y;
  if (vehicle.y > targetGroundY + 0.06) {
    vehicle.velY = Math.max(-28, vehicle.velY - 22 * dt);
    vehicle.y = Math.max(targetGroundY, vehicle.y + vehicle.velY * dt);
  } else {
    vehicle.velY = 0;
    vehicle.y = THREE.MathUtils.lerp(vehicle.y, targetGroundY, 1 - Math.exp(-16 * dt));
  }
  const dyGround = vehicle.y - prevVehicleY;
  if (Math.abs(dyGround) > 0.01) {
    vehicle.heaveVel -= Math.max(-0.95, Math.min(0.95, dyGround * 5.8));
  }

  const springForce = -96 * vehicle.heaveOffset - 14 * vehicle.heaveVel;
  vehicle.heaveVel += springForce * dt;
  vehicle.heaveOffset = THREE.MathUtils.clamp(vehicle.heaveOffset + vehicle.heaveVel * dt, -0.1, 0.1);

  vehicle.wheelSpin -= (vehicle.forwardSpeed * dt) / spec.wheelRadius;
  const targetPitch = vehicle.wrecked
    ? 0
    : vehicle.isBraking
      ? -0.048
      : wantsBoost
        ? 0.042
        : effectiveInput.throttle * 0.022;
  const targetRoll = THREE.MathUtils.clamp(
    -vehicle.lateralSpeed * 0.012 - effectiveInput.steer * (absSpeed / spec.topSpeed) * 0.048,
    -0.09,
    0.09,
  );
  vehicle.pitchOffset = THREE.MathUtils.lerp(vehicle.pitchOffset, targetPitch, Math.min(1, dt * 9));
  vehicle.rollOffset = THREE.MathUtils.lerp(vehicle.rollOffset, targetRoll, Math.min(1, dt * 9));

  vehicle.syncTransforms();

  return { impactSpeed, hitColliderHandle, justWrecked };
}
