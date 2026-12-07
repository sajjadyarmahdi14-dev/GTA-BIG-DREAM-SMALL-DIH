import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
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
}

function nfx_dir(yaw: number): number {
  return -Math.sin(yaw);
}

function nfz_dir(yaw: number): number {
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
  onVehicleBump?: (otherHandle: number, pushX: number, pushZ: number, speed: number) => void,
): VehicleStepOutcome {
  const spec = vehicle.spec;

  // Forward & right unit vectors (yaw = 0 faces -Z)
  const fx = -Math.sin(vehicle.yaw);
  const fz = -Math.cos(vehicle.yaw);
  const rx = Math.cos(vehicle.yaw);
  const rz = -Math.sin(vehicle.yaw);

  let forwardSpeed = vehicle.velX * fx + vehicle.velZ * fz;
  let lateralSpeed = vehicle.velX * rx + vehicle.velZ * rz;

  // Boost / Nitro fuel
  const wantsBoost = input.boost && input.throttle > 0.1 && vehicle.boostFuel > 2;
  vehicle.boosting = wantsBoost;
  if (wantsBoost) {
    vehicle.boostFuel = Math.max(0, vehicle.boostFuel - 28 * dt);
  } else {
    vehicle.boostFuel = Math.min(100, vehicle.boostFuel + 12 * dt);
  }

  const maxForward = wantsBoost ? spec.boostTopSpeed : spec.topSpeed;
  const accelBoostMult = wantsBoost ? 1.55 : 1.0;

  vehicle.isBraking = false;
  vehicle.isReversing = false;

  // Longitudinal acceleration / braking / reverse
  if (input.handbrake) {
    vehicle.isBraking = true;
    const decel = spec.brakePower * 0.85 * dt;
    if (Math.abs(forwardSpeed) <= decel) {
      forwardSpeed = 0;
    } else {
      forwardSpeed -= Math.sign(forwardSpeed) * decel;
    }
  } else if (input.throttle > 0.05) {
    if (forwardSpeed < -0.5) {
      vehicle.isBraking = true;
      forwardSpeed = Math.min(0, forwardSpeed + spec.brakePower * dt);
    } else {
      forwardSpeed = Math.min(
        maxForward,
        forwardSpeed + spec.acceleration * accelBoostMult * input.throttle * dt,
      );
    }
  } else if (input.throttle < -0.05) {
    if (forwardSpeed > 1.2) {
      vehicle.isBraking = true;
      forwardSpeed = Math.max(0, forwardSpeed - spec.brakePower * dt);
    } else {
      vehicle.isReversing = true;
      forwardSpeed = Math.max(
        -spec.reverseSpeed,
        forwardSpeed + spec.acceleration * 0.72 * input.throttle * dt,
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

  // Smooth steering angle
  const targetSteer = input.steer * spec.maxSteerAngle;
  vehicle.steerAngle = THREE.MathUtils.lerp(vehicle.steerAngle, targetSteer, Math.min(1, dt * 11));

  // Speed-dependent steering authority (smooth turn-in at low speed, stable damping at highway speed)
  const absSpeed = Math.abs(forwardSpeed);
  const minMoveFactor = Math.min(1, absSpeed / 2.0);
  const highSpeedDamp = 1.0 - Math.min(0.45, (absSpeed / spec.topSpeed) * 0.4);
  const reverseSign = forwardSpeed >= -0.05 ? 1 : -1;
  const handbrakeTurnBoost = input.handbrake && absSpeed > 4 ? 1.38 : 1.0;

  const yawDelta =
    input.steer *
    spec.turnRate *
    minMoveFactor *
    highSpeedDamp *
    handbrakeTurnBoost *
    reverseSign *
    dt;
  const prevYaw = vehicle.yaw;
  vehicle.yaw += yawDelta;

  // Sweep guard if rotating long chassis into an adjacent wall/prop while cornering tightly
  if (Math.abs(yawDelta) > 0.0005) {
    const rotSweepY = vehicle.y + 0.42 + (spec.halfHeight - 0.14);
    const rotHalfH = Math.max(0.28, spec.halfHeight - 0.14);
    const overlapProbe = physics.castBoxShape(
      { x: vehicle.x, y: rotSweepY, z: vehicle.z },
      vehicle.yaw,
      { x: nfx_dir(vehicle.yaw), y: 0, z: nfz_dir(vehicle.yaw) },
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
    }
  }

  // Update basis after yaw change for lateral grip / drift calculation
  const nfx = -Math.sin(vehicle.yaw);
  const nfz = -Math.cos(vehicle.yaw);
  const nrx = Math.cos(vehicle.yaw);
  const nrz = -Math.sin(vehicle.yaw);

  // Add cornering lateral slip on fast turns or handbrake
  const cornerSlip = -input.steer * absSpeed * (input.handbrake ? 0.34 : 0.08) * dt;
  lateralSpeed += cornerSlip;

  const grip = input.handbrake ? spec.driftGrip : spec.lateralGrip;
  lateralSpeed = THREE.MathUtils.lerp(lateralSpeed, 0, Math.min(1, grip * dt));
  vehicle.isDrifting =
    absSpeed > 7.5 && (input.handbrake || Math.abs(lateralSpeed) > 3.2);

  // Reconstruct world-space velocity
  vehicle.velX = nfx * forwardSpeed + nrx * lateralSpeed;
  vehicle.velZ = nfz * forwardSpeed + nrz * lateralSpeed;
  vehicle.forwardSpeed = forwardSpeed;
  vehicle.lateralSpeed = lateralSpeed;

  // Horizontal sweep collision using lifted cuboid so 0.13m sidewalk curbs don't snag bumper
  let dx = vehicle.velX * dt;
  let dz = vehicle.velZ * dt;
  let impactSpeed = 0;
  let hitColliderHandle: number | null = null;

  const moveLen = Math.hypot(dx, dz);
  if (moveLen > 0.0001) {
    const sweepCenterY = vehicle.y + 0.38 + (spec.halfHeight - 0.14);
    const sweepHalfH = Math.max(0.28, spec.halfHeight - 0.14);

    // Up to 2 slide iterations so wall corners slide smoothly instead of locking
    for (let iter = 0; iter < 2; iter++) {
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

      // Move up to contact margin (or gently depenetrate if already flush-touching)
      const nx = hit.normalX;
      const nz = hit.normalZ;
      const nLen = Math.hypot(nx, nz) || 1;
      const unx = nx / nLen;
      const unz = nz / nLen;
      if (hit.timeOfImpact <= 0.002) {
        vehicle.x += unx * 0.035;
        vehicle.z += unz * 0.035;
      }
      const safeDist = Math.max(0, hit.timeOfImpact - 0.015);
      const frac = safeDist / iterLen;
      vehicle.x += dx * frac;
      vehicle.z += dz * frac;

      // Slide remaining delta along obstacle normal
      let remX = dx * (1 - frac);
      let remZ = dz * (1 - frac);

      const dotRem = remX * unx + remZ * unz;
      if (dotRem < 0) {
        remX -= dotRem * unx;
        remZ -= dotRem * unz;
      }

      const vn = vehicle.velX * unx + vehicle.velZ * unz;
      if (vn < 0) {
        const impact = Math.abs(vn);
        if (impact > impactSpeed) {
          impactSpeed = impact;
          hitColliderHandle = hit.colliderHandle;
        }
        onVehicleBump?.(hit.colliderHandle, -unx, -unz, impact);

        // Gentle arcade bounce + damping so vehicles never wedge or launch
        vehicle.velX -= vn * 1.15 * unx;
        vehicle.velZ -= vn * 1.15 * unz;
        vehicle.velX *= 0.84;
        vehicle.velZ *= 0.84;
      }

      dx = remX;
      dz = remZ;
    }
  }

  // Recompute forward/lateral speed after any collision response
  vehicle.forwardSpeed = vehicle.velX * nfx + vehicle.velZ * nfz;
  vehicle.lateralSpeed = vehicle.velX * nrx + vehicle.velZ * nrz;

  // Ground height sampling (front & rear probes) so driving over curbs & ramps is buttery smooth
  const probeY = vehicle.y + spec.halfHeight + 0.6;
  const frontProbe = physics.castRay(
    { x: vehicle.x + nfx * (spec.halfLength * 0.55), y: probeY, z: vehicle.z + nfz * (spec.halfLength * 0.55) },
    { x: 0, y: -1, z: 0 },
    3.5,
    undefined,
    excludeHandles,
  );
  const rearProbe = physics.castRay(
    { x: vehicle.x - nfx * (spec.halfLength * 0.55), y: probeY, z: vehicle.z - nfz * (spec.halfLength * 0.55) },
    { x: 0, y: -1, z: 0 },
    3.5,
    undefined,
    excludeHandles,
  );

  let targetGroundY = 0;
  if (frontProbe && rearProbe) {
    const fY = probeY - frontProbe.distance;
    const rY = probeY - rearProbe.distance;
    targetGroundY = Math.max(fY, rY) * 0.65 + Math.min(fY, rY) * 0.35;
  } else if (frontProbe) {
    targetGroundY = probeY - frontProbe.distance;
  } else if (rearProbe) {
    targetGroundY = probeY - rearProbe.distance;
  }

  const prevVehicleY = vehicle.y;
  if (vehicle.y > targetGroundY + 0.06) {
    vehicle.velY = Math.max(-28, vehicle.velY - 22 * dt);
    vehicle.y = Math.max(targetGroundY, vehicle.y + vehicle.velY * dt);
  } else {
    vehicle.velY = 0;
    vehicle.y = THREE.MathUtils.lerp(vehicle.y, targetGroundY, Math.min(1, dt * 18));
  }
  const dyGround = vehicle.y - prevVehicleY;
  if (Math.abs(dyGround) > 0.012) {
    vehicle.heaveVel -= Math.max(-0.85, Math.min(0.85, dyGround * 5.2));
  }
  // Coilover suspension spring-damper vertical body response
  const springForce = -96 * vehicle.heaveOffset - 14 * vehicle.heaveVel;
  vehicle.heaveVel += springForce * dt;
  vehicle.heaveOffset = THREE.MathUtils.clamp(vehicle.heaveOffset + vehicle.heaveVel * dt, -0.09, 0.09);

  // Wheel rotation & body suspension tilt feedback
  vehicle.wheelSpin -= (vehicle.forwardSpeed * dt) / spec.wheelRadius;
  const targetPitch =
    (vehicle.isBraking ? -0.045 : wantsBoost ? 0.04 : input.throttle * 0.022);
  const targetRoll = THREE.MathUtils.clamp(
    (-vehicle.lateralSpeed * 0.012) - input.steer * (absSpeed / spec.topSpeed) * 0.045,
    -0.085,
    0.085,
  );
  vehicle.pitchOffset = THREE.MathUtils.lerp(vehicle.pitchOffset, targetPitch, Math.min(1, dt * 9));
  vehicle.rollOffset = THREE.MathUtils.lerp(vehicle.rollOffset, targetRoll, Math.min(1, dt * 9));

  vehicle.syncTransforms();

  return { impactSpeed, hitColliderHandle };
}
