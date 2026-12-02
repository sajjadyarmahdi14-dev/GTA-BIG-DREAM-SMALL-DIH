import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { AudioSystem } from '../audio/AudioSystem.ts';
import type { InputManager } from '../core/InputManager.ts';
import type { MovementState, PlayerTelemetry, SurfaceType } from '../core/Types.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { getDistrictAt } from '../world/WorldMapData.ts';
import { PlayerCharacter, type PlayerActivityAnim } from './PlayerCharacter.ts';

const CAPSULE_RADIUS = 0.34;
const CAPSULE_HALF_HEIGHT = 0.56;
const CAPSULE_BOTTOM_OFFSET = CAPSULE_RADIUS + CAPSULE_HALF_HEIGHT; // 0.90m
const CONTROLLER_SKIN_OFFSET = 0.02;

const WALK_SPEED = 5.0;
const SPRINT_SPEED = 9.0;
const JUMP_SPEED = 8.4;
const GRAVITY = -22.0;
const GROUND_ACCEL = 30.0;
const AIR_ACCEL = 10.0;

function lerpAngle(current: number, target: number, factor: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, factor);
}

export class PlayerController {
  public readonly character: PlayerCharacter;
  public readonly collider: RAPIER.Collider;
  private body: RAPIER.RigidBody;
  private controller: RAPIER.KinematicCharacterController;
  private physics: PhysicsWorld;
  private audio: AudioSystem;

  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private facingYaw = 0;

  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private sprintExhausted = false;

  private stamina = 100;
  private health = 100;
  private money = 0;
  private inVehicle = false;
  private seatedReturnPos: { x: number; y: number; z: number; yaw: number } | null = null;
  private punchCooldown = 0;
  private healthRegenDelay = 0;
  private currentSurface: SurfaceType = 'PLAZA';
  private spawnPoint: { x: number; y: number; z: number; yaw: number };

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    audio: AudioSystem,
    spawn: { x: number; y: number; z: number; yaw: number },
  ) {
    this.physics = physics;
    this.audio = audio;
    this.spawnPoint = { ...spawn };

    this.character = new PlayerCharacter();
    scene.add(this.character.root);

    const startCenterY = spawn.y + CAPSULE_BOTTOM_OFFSET;
    const created = physics.createPlayerBody(
      spawn.x,
      startCenterY,
      spawn.z,
      CAPSULE_HALF_HEIGHT,
      CAPSULE_RADIUS,
    );
    this.body = created.body;
    this.collider = created.collider;
    this.controller = physics.createCharacterController();

    this.pos.set(spawn.x, startCenterY, spawn.z);
    this.facingYaw = spawn.yaw;
    this.syncVisualPosition();
  }

  public getDimensions(): { halfHeight: number; radius: number } {
    return { halfHeight: CAPSULE_HALF_HEIGHT, radius: CAPSULE_RADIUS };
  }

  public isInVehicle(): boolean {
    return this.inVehicle;
  }

  public enterVehicle(vx: number, vy: number, vz: number, vyaw: number): void {
    this.inVehicle = true;
    this.vel.set(0, 0, 0);
    this.grounded = true;
    this.character.root.visible = false;
    this.syncInsideVehicle(vx, vy, vz, vyaw);
  }

  public syncInsideVehicle(vx: number, vy: number, vz: number, vyaw: number): void {
    // Keep kinematic capsule inside vehicle center (excluded by driving casts)
    this.pos.set(vx, vy + CAPSULE_BOTTOM_OFFSET, vz);
    this.facingYaw = vyaw;
    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z });
  }

  public exitVehicleAt(x: number, y: number, z: number, yaw: number): void {
    this.inVehicle = false;
    this.pos.set(x, y + CAPSULE_BOTTOM_OFFSET, z);
    this.vel.set(0, 0, 0);
    this.facingYaw = yaw;
    this.grounded = true;
    this.character.root.visible = true;
    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z });
    this.syncVisualPosition();
  }

  public respawn(): void {
    const startCenterY = this.spawnPoint.y + CAPSULE_BOTTOM_OFFSET;
    this.inVehicle = false;
    this.character.root.visible = true;
    this.pos.set(this.spawnPoint.x, startCenterY, this.spawnPoint.z);
    this.vel.set(0, 0, 0);
    this.facingYaw = this.spawnPoint.yaw;
    this.grounded = true;
    this.health = 100;
    this.stamina = 100;
    this.sprintExhausted = false;
    this.punchCooldown = 0;
    this.healthRegenDelay = 0;
    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z });
    this.syncVisualPosition();
  }

  public teleportTo(x: number, feetY: number, z: number, yaw = this.facingYaw): void {
    this.pos.set(x, feetY + CAPSULE_BOTTOM_OFFSET, z);
    this.vel.set(0, 0, 0);
    this.facingYaw = yaw;
    this.grounded = true;
    this.body.setTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, true);
    this.syncVisualPosition();
  }

  public getForwardVector(): { x: number; z: number } {
    return {
      x: -Math.sin(this.facingYaw),
      z: -Math.cos(this.facingYaw),
    };
  }

  public tryStartPunch(): boolean {
    if (this.inVehicle || this.punchCooldown > 0) return false;
    this.punchCooldown = 0.42;
    this.character.triggerPunch();
    this.audio.playPunchSwing();
    return true;
  }

  public takeDamage(amount: number): boolean {
    this.health = Math.max(0, this.health - amount);
    this.healthRegenDelay = 4.5;
    if (this.health <= 0) {
      this.respawn();
      return true;
    }
    return false;
  }

  public onMoneyChange?: (money: number) => void;

  public addMoney(delta: number): void {
    this.money = Math.max(0, this.money + Math.round(delta));
    this.onMoneyChange?.(this.money);
  }

  public setMoney(amount: number): void {
    this.money = Math.max(0, Math.round(amount));
  }

  public heal(healthDelta: number, staminaDelta = 0): void {
    if (healthDelta > 0) {
      this.health = Math.min(100, this.health + healthDelta);
    }
    if (staminaDelta > 0) {
      this.stamina = Math.min(100, this.stamina + staminaDelta);
      if (this.stamina >= 22) {
        this.sprintExhausted = false;
      }
    }
  }

  public restoreFull(): void {
    this.health = 100;
    this.stamina = 100;
    this.sprintExhausted = false;
    this.healthRegenDelay = 0;
  }

  public sitAt(seatX: number, floorY: number, seatZ: number, seatYaw: number): void {
    if (!this.seatedReturnPos) {
      this.seatedReturnPos = {
        x: this.pos.x,
        y: this.pos.y - CAPSULE_BOTTOM_OFFSET,
        z: this.pos.z,
        yaw: this.facingYaw,
      };
    }
    this.vel.set(0, 0, 0);
    this.grounded = true;
    this.collider.setEnabled(false);
    this.facingYaw = seatYaw;
    this.pos.set(seatX, floorY + CAPSULE_BOTTOM_OFFSET, seatZ);
    this.body.setTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, true);
    this.character.root.position.set(seatX, floorY, seatZ);
    this.character.root.rotation.y = seatYaw;
    this.character.setActivityAnimation('sit');
  }

  public isSitting(): boolean {
    return this.character.getActivityAnimation() === 'sit';
  }

  public standUp(): void {
    this.collider.setEnabled(true);
    if (this.seatedReturnPos) {
      this.teleportTo(
        this.seatedReturnPos.x,
        this.seatedReturnPos.y,
        this.seatedReturnPos.z,
        this.seatedReturnPos.yaw,
      );
      this.seatedReturnPos = null;
    }
    this.character.setActivityAnimation('none');
  }

  public setActivityAnimation(kind: PlayerActivityAnim, durationSec = 0): void {
    if (kind !== 'sit') {
      this.seatedReturnPos = null;
    }
    this.character.setActivityAnimation(kind, durationSec);
  }

  public getMoney(): number {
    return this.money;
  }

  public getCameraTarget(out: THREE.Vector3): THREE.Vector3 {
    // Upper torso / shoulder height (~1.52m above feet)
    return out.set(this.pos.x, this.pos.y + 0.62, this.pos.z);
  }

  public getPosition(): THREE.Vector3 {
    return this.pos;
  }

  public update(dt: number, input: InputManager, cameraYaw: number): void {
    this.punchCooldown = Math.max(0, this.punchCooldown - dt);
    this.healthRegenDelay = Math.max(0, this.healthRegenDelay - dt);
    if (this.healthRegenDelay <= 0 && this.health < 100) {
      this.health = Math.min(100, this.health + 4.5 * dt);
    }

    const axes = input.getAxes();
    const wantsJump = input.consumeJump();

    if (this.isSitting()) {
      if (Math.abs(axes.forward) > 0.1 || Math.abs(axes.right) > 0.1 || wantsJump) {
        this.standUp();
      } else {
        this.character.update(dt, 0, 0, 'IDLE');
        return;
      }
    } else if (this.character.getActivityAnimation() !== 'none') {
      if (Math.abs(axes.forward) > 0.1 || Math.abs(axes.right) > 0.1 || wantsJump) {
        this.character.setActivityAnimation('none');
      } else {
        this.character.update(dt, 0, 0, 'IDLE');
        return;
      }
    }

    if (wantsJump) {
      this.jumpBufferTimer = 0.13;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.grounded) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // Camera-relative horizontal basis (yaw=0 faces -Z North)
    const forwardX = -Math.sin(cameraYaw);
    const forwardZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    let moveX = forwardX * axes.forward + rightX * axes.right;
    let moveZ = forwardZ * axes.forward + rightZ * axes.right;
    const moveLen = Math.hypot(moveX, moveZ);
    const hasMoveInput = moveLen > 0.001;

    if (hasMoveInput) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    // Stamina & sprint state
    const canSprint = !this.sprintExhausted && this.stamina > 0;
    const isSprinting = axes.sprint && hasMoveInput && canSprint;
    const currentHorizSpeed = Math.hypot(this.vel.x, this.vel.z);

    if (isSprinting && currentHorizSpeed > WALK_SPEED * 0.6) {
      this.stamina = Math.max(0, this.stamina - 12 * dt);
      if (this.stamina <= 0.5) {
        this.sprintExhausted = true;
      }
    } else if (!isSprinting) {
      this.stamina = Math.min(100, this.stamina + 26 * dt);
      if (this.sprintExhausted && this.stamina >= 22) {
        this.sprintExhausted = false;
      }
    }

    const targetSpeed = hasMoveInput ? (isSprinting ? SPRINT_SPEED : WALK_SPEED) : 0;
    const targetVx = moveX * targetSpeed;
    const targetVz = moveZ * targetSpeed;

    const accel = this.grounded ? GROUND_ACCEL : AIR_ACCEL;
    const lerpFactor = Math.min(1, accel * dt);
    this.vel.x = THREE.MathUtils.lerp(this.vel.x, targetVx, lerpFactor);
    this.vel.z = THREE.MathUtils.lerp(this.vel.z, targetVz, lerpFactor);

    // Jump execution
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vel.y = JUMP_SPEED;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.audio.playJump();
    }

    // Gravity
    this.vel.y += GRAVITY * dt;
    if (this.vel.y < -36) this.vel.y = -36;

    // Disable ground snapping while moving upward so jumps never stick to the floor
    if (this.vel.y > 0.1) {
      this.controller.disableSnapToGround();
    } else {
      this.controller.enableSnapToGround(0.24);
    }

    const desiredDelta = {
      x: this.vel.x * dt,
      y: this.vel.y * dt,
      z: this.vel.z * dt,
    };

    const wasGrounded = this.grounded;
    const preImpactVelY = this.vel.y;

    this.controller.computeColliderMovement(this.collider, desiredDelta);
    const corrected = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();

    this.pos.x += corrected.x;
    this.pos.y += corrected.y;
    this.pos.z += corrected.z;

    // Only clamp horizontal velocity when colliding with vertical walls, not sidewalk curb auto-steps
    if (dt > 0.0001) {
      const nCols = this.controller.numComputedCollisions();
      let hitWall = false;
      for (let i = 0; i < nCols; i++) {
        const col = this.controller.computedCollision(i);
        if (col && Math.abs(col.normal1.y) < 0.45) {
          hitWall = true;
          break;
        }
      }
      if (hitWall) {
        this.vel.x = corrected.x / dt;
        this.vel.z = corrected.z / dt;
      }
    }

    if (this.grounded) {
      if (!wasGrounded && preImpactVelY < -3.0) {
        const impact = Math.abs(preImpactVelY);
        this.audio.playLand(impact);
        this.character.triggerLandSquash(impact / 28);
      }
      if (this.vel.y < 0) this.vel.y = -0.5;
    } else if (this.vel.y > 0 && corrected.y < desiredDelta.y * 0.35) {
      // Head bump against ceiling/overhang
      this.vel.y = 0;
    }

    // Safety floor clamp in case of extreme edge cases
    if (this.pos.y < -5) {
      this.respawn();
    }

    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z });

    // Smooth character rotation toward input direction
    if (hasMoveInput) {
      const targetYaw = Math.atan2(-moveX, -moveZ);
      this.facingYaw = lerpAngle(this.facingYaw, targetYaw, dt * 13);
    }

    // Ground surface detection via short downward raycast
    if (this.grounded) {
      const footHit = this.physics.castRay(
        { x: this.pos.x, y: this.pos.y - CAPSULE_BOTTOM_OFFSET + 0.2, z: this.pos.z },
        { x: 0, y: -1, z: 0 },
        0.55,
        this.collider,
      );
      if (footHit) {
        this.currentSurface = footHit.surface;
      }
    }

    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    const movementState: MovementState = !this.grounded
      ? 'AIR'
      : horizSpeed > WALK_SPEED + 1.1
        ? 'SPRINT'
        : horizSpeed > 0.4
          ? 'WALK'
          : 'IDLE';

    const stepped = this.character.update(dt, horizSpeed, this.vel.y, movementState);
    if (stepped && this.grounded) {
      this.audio.playFootstep(this.currentSurface, movementState === 'SPRINT');
    }

    this.syncVisualPosition();
  }

  private syncVisualPosition(): void {
    this.character.root.position.set(
      this.pos.x,
      this.pos.y - CAPSULE_BOTTOM_OFFSET - CONTROLLER_SKIN_OFFSET,
      this.pos.z,
    );
    this.character.root.rotation.y = this.facingYaw;
  }

  public getTelemetry(): PlayerTelemetry {
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    const movementState: MovementState = !this.grounded
      ? 'AIR'
      : horizSpeed > WALK_SPEED + 1.1
        ? 'SPRINT'
        : horizSpeed > 0.4
          ? 'WALK'
          : 'IDLE';

    return {
      x: this.pos.x,
      y: this.pos.y - CAPSULE_BOTTOM_OFFSET,
      z: this.pos.z,
      yaw: this.facingYaw,
      speed: horizSpeed,
      grounded: this.grounded,
      movementState,
      surface: this.currentSurface,
      district: getDistrictAt(this.pos.x, this.pos.z),
      health: this.health,
      stamina: this.stamina,
      money: this.money,
    };
  }

  public dispose(): void {
    this.character.dispose();
  }
}
