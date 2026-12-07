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
const CONTROLLER_SKIN_OFFSET = 0.025;

const WALK_SPEED = 2.45;
const RUN_SPEED = 5.35;
const SPRINT_SPEED = 8.65;
const AIM_FWD_SPEED = 2.6;
const STRAFE_SPEED = 2.65;
const BACK_SPEED = 2.25;

const JUMP_SPEED = 8.4;
const GRAVITY_UP = -22.5;
const GRAVITY_DOWN = -26.5;
const GROUND_ACCEL = 12.2;
const HIGH_SPEED_ACCEL = 8.6;
const GROUND_DECEL = 14.2;
const LATERAL_DAMP = 14.5;
const KNOCKBACK_DECEL = 3.4;
const AIR_ACCEL = 7.2;

function wrapAngleDiff(current: number, target: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function lerpAngle(current: number, target: number, factor: number): number {
  return current + wrapAngleDiff(current, target) * Math.min(1, factor);
}

export class PlayerController {
  public readonly character: PlayerCharacter;
  public readonly collider: RAPIER.Collider;
  private body: RAPIER.RigidBody;
  private controller: RAPIER.KinematicCharacterController;
  private physics: PhysicsWorld;
  private audio: AudioSystem;

  private pos = new THREE.Vector3();
  private prevPos = new THREE.Vector3();
  private interpPos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private facingYaw = 0;
  private prevFacingYaw = 0;
  private interpYaw = 0;
  private lastTurnRate = 0;

  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpLockTimer = 0;
  private jumpAnimTimer = 0;
  private landTimer = 0;
  private startMoveTimer = 0;
  private stopMoveTimer = 0;
  private hitReactTimer = 0;
  private knockbackTimer = 0;
  private deathTimer = 0;
  private visualStepOffsetY = 0;
  private skinOffsetBlend = 1;
  private sprintExhausted = false;
  private walkSlowMode = false;
  private wasMovingInput = false;
  private isSprintingActive = false;
  private hasMoveInputLast = false;
  private lastFootstepTriggerDt = 0;
  private lastAlpha = 1;
  private readonly npcFilterFn: (collider: RAPIER.Collider) => boolean;

  private stamina = 100;
  private health = 100;
  private money = 0;
  private inVehicle = false;
  private aiming = false;
  private aimingGunKind: 'pistol' | 'smg' | null = null;
  private seatedReturnPos: { x: number; y: number; z: number; yaw: number } | null = null;
  private punchCooldown = 0;
  private blocking = false;
  private dodgeTimer = 0;
  private dodgeCooldown = 0;
  private iFrameTimer = 0;
  private attackCommitTimer = 0;
  private comboStep = 0;
  private comboResetTimer = 0;
  private kickNextRight = false;
  private healthRegenDelay = 0;
  private currentSurface: SurfaceType = 'PLAZA';
  private lastMovementState: MovementState = 'IDLE';
  private spawnPoint: { x: number; y: number; z: number; yaw: number };

  public onMoneyChange?: (money: number) => void;
  public onDamageTaken?: (amount: number, newHealth: number) => void;
  public onWastedCompleted?: () => void;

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
    this.npcFilterFn = (col: RAPIER.Collider) => !this.physics.isNpcCollider(col.handle);

    this.pos.set(spawn.x, startCenterY, spawn.z);
    this.prevPos.copy(this.pos);
    this.interpPos.copy(this.pos);
    this.facingYaw = spawn.yaw;
    this.prevFacingYaw = spawn.yaw;
    this.interpYaw = spawn.yaw;
    this.syncVisualPosition(1);
  }

  public getDimensions(): { halfHeight: number; radius: number } {
    return { halfHeight: CAPSULE_HALF_HEIGHT, radius: CAPSULE_RADIUS };
  }

  public isInVehicle(): boolean {
    return this.inVehicle;
  }

  public isDead(): boolean {
    return this.deathTimer > 0;
  }

  public setWalkMode(enabled: boolean): void {
    this.walkSlowMode = enabled;
  }

  public toggleWalkMode(): boolean {
    this.walkSlowMode = !this.walkSlowMode;
    return this.walkSlowMode;
  }

  public isWalkMode(): boolean {
    return this.walkSlowMode;
  }

  public setAiming(aiming: boolean, gunKind: 'pistol' | 'smg' | null): void {
    this.aiming = aiming && this.deathTimer <= 0 && !this.inVehicle;
    this.aimingGunKind = gunKind;
    this.character.setAimState(this.aiming, gunKind);
  }

  public isAiming(): boolean {
    return this.aiming;
  }

  public setBlockState(blocking: boolean): void {
    this.blocking = !this.inVehicle && this.deathTimer <= 0 && this.dodgeTimer <= 0 && blocking;
    this.character.setBlockState(this.blocking);
  }

  public isBlocking(): boolean {
    return this.blocking;
  }

  public isDodging(): boolean {
    return this.dodgeTimer > 0;
  }

  public faceCameraImmediately(yaw: number): void {
    this.facingYaw = yaw;
    this.character.root.rotation.y = yaw;
  }

  public enterVehicle(vx: number, vy: number, vz: number, vyaw: number): void {
    this.inVehicle = true;
    this.aiming = false;
    this.character.setAimState(false, this.aimingGunKind);
    this.vel.set(0, 0, 0);
    this.grounded = true;
    this.knockbackTimer = 0;
    this.jumpLockTimer = 0;
    this.visualStepOffsetY = 0;
    this.character.root.visible = false;
    this.syncInsideVehicle(vx, vy, vz, vyaw);
    this.prevPos.copy(this.pos);
    this.interpPos.copy(this.pos);
    this.prevFacingYaw = this.facingYaw;
    this.interpYaw = this.facingYaw;
  }

  public syncInsideVehicle(vx: number, vy: number, vz: number, vyaw: number): void {
    this.pos.set(vx, vy + CAPSULE_BOTTOM_OFFSET, vz);
    this.prevPos.copy(this.pos);
    this.interpPos.copy(this.pos);
    this.facingYaw = vyaw;
    this.prevFacingYaw = vyaw;
    this.interpYaw = vyaw;
    this.body.setTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, true);
    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z });
  }

  public exitVehicleAt(x: number, y: number, z: number, yaw: number): void {
    this.inVehicle = false;
    this.pos.set(x, y + CAPSULE_BOTTOM_OFFSET, z);
    this.prevPos.copy(this.pos);
    this.interpPos.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.facingYaw = yaw;
    this.prevFacingYaw = yaw;
    this.interpYaw = yaw;
    this.grounded = true;
    this.knockbackTimer = 0;
    this.jumpLockTimer = 0;
    this.visualStepOffsetY = 0;
    this.skinOffsetBlend = 1;
    this.character.root.visible = true;
    this.body.setTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, true);
    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z });
    this.syncVisualPosition(1);
  }

  public respawn(): void {
    const startCenterY = this.spawnPoint.y + CAPSULE_BOTTOM_OFFSET;
    this.inVehicle = false;
    this.aiming = false;
    this.deathTimer = 0;
    this.hitReactTimer = 0;
    this.knockbackTimer = 0;
    this.jumpLockTimer = 0;
    this.jumpAnimTimer = 0;
    this.landTimer = 0;
    this.visualStepOffsetY = 0;
    this.skinOffsetBlend = 1;
    this.character.root.visible = true;
    this.character.triggerRevive();
    this.collider.setEnabled(true);
    this.pos.set(this.spawnPoint.x, startCenterY, this.spawnPoint.z);
    this.prevPos.copy(this.pos);
    this.interpPos.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.facingYaw = this.spawnPoint.yaw;
    this.prevFacingYaw = this.spawnPoint.yaw;
    this.interpYaw = this.spawnPoint.yaw;
    this.grounded = true;
    this.health = 100;
    this.stamina = 100;
    this.sprintExhausted = false;
    this.punchCooldown = 0;
    this.blocking = false;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.iFrameTimer = 0;
    this.attackCommitTimer = 0;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.character.setBlockState(false);
    this.healthRegenDelay = 0;
    this.lastMovementState = 'IDLE';
    this.body.setTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, true);
    this.syncVisualPosition(1);
  }

  public teleportTo(x: number, feetY: number, z: number, yaw = this.facingYaw): void {
    this.pos.set(x, feetY + CAPSULE_BOTTOM_OFFSET, z);
    this.prevPos.copy(this.pos);
    this.interpPos.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.facingYaw = yaw;
    this.prevFacingYaw = yaw;
    this.interpYaw = yaw;
    this.grounded = true;
    this.jumpLockTimer = 0;
    this.jumpAnimTimer = 0;
    this.landTimer = 0;
    this.deathTimer = 0;
    this.hitReactTimer = 0;
    this.knockbackTimer = 0;
    this.visualStepOffsetY = 0;
    this.skinOffsetBlend = 1;
    this.body.setTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, true);
    this.syncVisualPosition(1);
  }

  public getForwardVector(): { x: number; z: number } {
    return {
      x: -Math.sin(this.facingYaw),
      z: -Math.cos(this.facingYaw),
    };
  }

  public tryStartPunch(weaponKind: 'fists' | 'bat' = 'fists'): boolean {
    return this.tryStartMeleeAttack(weaponKind) !== null;
  }

  public tryStartMeleeAttack(
    weaponKind: 'fists' | 'bat',
    cameraYaw?: number,
  ): 'jab' | 'cross' | 'hook' | 'uppercut' | 'body' | 'bat' | null {
    if (this.inVehicle || this.deathTimer > 0 || this.punchCooldown > 0 || this.dodgeTimer > 0.08) {
      return null;
    }
    this.setBlockState(false);
    let kind: 'jab' | 'cross' | 'hook' | 'uppercut' | 'body' | 'bat' = 'bat';
    if (weaponKind === 'bat') {
      this.punchCooldown = 0.5;
      this.attackCommitTimer = 0.24;
    } else {
      const sequence: Array<'jab' | 'cross' | 'hook' | 'body' | 'uppercut'> = [
        'jab',
        'cross',
        'hook',
        'body',
        'uppercut',
      ];
      if (this.comboResetTimer <= 0) this.comboStep = 0;
      kind = sequence[this.comboStep % sequence.length];
      this.comboStep = (this.comboStep + 1) % sequence.length;
      this.comboResetTimer = 0.98;
      this.punchCooldown = kind === 'jab' ? 0.31 : 0.38;
      this.attackCommitTimer = 0.2;
    }

    if (cameraYaw !== undefined && this.grounded) {
      this.facingYaw = cameraYaw;
    }
    const stepImpulse = kind === 'bat' ? 2.2 : kind === 'jab' ? 1.55 : 2.35;
    if (this.grounded) {
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, -Math.sin(this.facingYaw) * stepImpulse, 0.55);
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, -Math.cos(this.facingYaw) * stepImpulse, 0.55);
    }

    this.character.triggerMeleeAttack(kind);
    this.audio.playPunchSwing();
    return kind;
  }

  public tryStartKick(cameraYaw?: number): 'kick_l' | 'kick_r' | null {
    if (
      this.inVehicle ||
      this.deathTimer > 0 ||
      this.punchCooldown > 0 ||
      this.dodgeTimer > 0.08 ||
      !this.grounded ||
      this.stamina < 8
    ) {
      return null;
    }
    this.setBlockState(false);
    this.stamina = Math.max(0, this.stamina - 8);
    const kind: 'kick_l' | 'kick_r' = this.kickNextRight ? 'kick_r' : 'kick_l';
    this.kickNextRight = !this.kickNextRight;
    this.punchCooldown = 0.48;
    this.attackCommitTimer = 0.28;
    if (cameraYaw !== undefined) this.facingYaw = cameraYaw;
    this.vel.x = THREE.MathUtils.lerp(this.vel.x, -Math.sin(this.facingYaw) * 2.4, 0.6);
    this.vel.z = THREE.MathUtils.lerp(this.vel.z, -Math.cos(this.facingYaw) * 2.4, 0.6);
    this.character.triggerMeleeAttack(kind);
    this.audio.playPunchSwing();
    return kind;
  }

  public tryStartThrow(cameraYaw?: number): boolean {
    if (this.inVehicle || this.deathTimer > 0 || this.dodgeTimer > 0.08) return false;
    this.setBlockState(false);
    if (cameraYaw !== undefined) this.facingYaw = cameraYaw;
    this.punchCooldown = 0.45;
    this.attackCommitTimer = 0.16;
    this.character.triggerMeleeAttack('throw');
    this.audio.playPunchSwing();
    return true;
  }

  public tryStartDodge(axes: { forward: number; right: number }, cameraYaw: number): boolean {
    if (
      this.inVehicle ||
      this.deathTimer > 0 ||
      !this.grounded ||
      this.dodgeCooldown > 0 ||
      this.dodgeTimer > 0 ||
      this.stamina < 12
    ) {
      return false;
    }
    this.setBlockState(false);
    this.stamina = Math.max(0, this.stamina - 12);
    const dir: 'left' | 'right' | 'back' =
      axes.right < -0.22 ? 'left' : axes.right > 0.22 ? 'right' : 'back';
    const fwdX = -Math.sin(cameraYaw);
    const fwdZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);
    const dX = dir === 'left' ? -rightX : dir === 'right' ? rightX : -fwdX;
    const dZ = dir === 'left' ? -rightZ : dir === 'right' ? rightZ : -fwdZ;

    this.facingYaw = cameraYaw;
    this.vel.x = dX * 7.8;
    this.vel.z = dZ * 7.8;
    this.dodgeTimer = 0.34;
    this.dodgeCooldown = 0.56;
    this.iFrameTimer = 0.28;
    this.punchCooldown = Math.max(this.punchCooldown, 0.24);
    this.character.triggerDodge(dir);
    this.audio.playDodgeWhoosh();
    return true;
  }

  public takeDamage(amount: number, attackerX?: number, attackerZ?: number): boolean {
    if (this.deathTimer > 0 || this.iFrameTimer > 0) return false;

    let effAmount = amount;
    let blocked = false;
    if (this.blocking && !this.inVehicle && this.stamina > 2) {
      let inFrontCone = true;
      if (attackerX !== undefined && attackerZ !== undefined) {
        const dx = attackerX - this.pos.x;
        const dz = attackerZ - this.pos.z;
        const dist = Math.hypot(dx, dz) || 1;
        const dot = (-Math.sin(this.facingYaw) * dx - Math.cos(this.facingYaw) * dz) / dist;
        inFrontCone = dot > -0.22;
      }
      if (inFrontCone) {
        blocked = true;
        effAmount = Math.max(1, Math.round(amount * 0.22));
        this.stamina = Math.max(0, this.stamina - 7);
        this.audio.playBlockHit();
      }
    }

    this.health = Math.max(0, this.health - effAmount);
    this.healthRegenDelay = 4.5;
    this.onDamageTaken?.(effAmount, this.health);

    if (attackerX !== undefined && attackerZ !== undefined && !this.inVehicle) {
      const kx = this.pos.x - attackerX;
      const kz = this.pos.z - attackerZ;
      const len = Math.hypot(kx, kz) || 1;
      const impulse = this.health <= 0 ? 5.2 : blocked ? 1.5 : 4.2;
      this.vel.x += (kx / len) * impulse;
      this.vel.z += (kz / len) * impulse;
      this.knockbackTimer = Math.max(this.knockbackTimer, blocked ? 0.12 : 0.28);
    }

    if (this.health <= 0) {
      this.deathTimer = 1.55;
      this.aiming = false;
      this.blocking = false;
      this.character.setBlockState(false);
      this.character.setAimState(false, this.aimingGunKind);
      this.character.triggerDeath();
      return true;
    }

    if (!blocked) {
      this.hitReactTimer = 0.28;
      this.character.triggerHitReact(effAmount >= 22 ? 'heavy' : 'torso');
    }
    return false;
  }

  public applyExternalImpulse(vx: number, vy: number, vz: number, knockDurationSec = 0.34): void {
    if (this.inVehicle || this.deathTimer > 0) return;
    this.vel.x = THREE.MathUtils.clamp(this.vel.x + vx, -14, 14);
    this.vel.z = THREE.MathUtils.clamp(this.vel.z + vz, -14, 14);
    this.vel.y = Math.max(this.vel.y, vy);
    this.knockbackTimer = Math.max(this.knockbackTimer, knockDurationSec);
    if (vy > 1.2) {
      this.grounded = false;
      this.jumpLockTimer = Math.max(this.jumpLockTimer, 0.1);
    }
  }

  /**
   * Soft pedestrian-shoulder displacement without teleporting through static obstacles.
   */
  public applySoftSeparation(pushX: number, pushZ: number): void {
    if (this.inVehicle || this.deathTimer > 0 || (Math.abs(pushX) < 1e-5 && Math.abs(pushZ) < 1e-5)) return;
    this.controller.disableSnapToGround();
    this.controller.computeColliderMovement(this.collider, { x: pushX, y: 0, z: pushZ }, undefined, undefined, this.npcFilterFn);
    const corrected = this.controller.computedMovement();
    this.pos.x += corrected.x;
    this.pos.z += corrected.z;
    this.interpPos.x = THREE.MathUtils.lerp(this.prevPos.x, this.pos.x, this.lastAlpha);
    this.interpPos.z = THREE.MathUtils.lerp(this.prevPos.z, this.pos.z, this.lastAlpha);
    this.body.setTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, true);
  }

  public addMoney(delta: number): void {
    this.money = Math.max(0, this.money + Math.round(delta));
    this.onMoneyChange?.(this.money);
  }

  public setMoney(amount: number): void {
    this.money = Math.max(0, Math.round(amount));
  }

  public heal(healthDelta: number, staminaDelta = 0): void {
    if (this.deathTimer > 0) return;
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
    const heightAdj = this.aiming ? 0.66 : 0.6;
    return out.set(this.interpPos.x, this.interpPos.y + this.visualStepOffsetY + heightAdj, this.interpPos.z);
  }

  public getPosition(): THREE.Vector3 {
    return this.pos;
  }

  public update(dt: number, input: InputManager, cameraYaw: number, staminaDrainScale = 1.0): void {
    const axes = input.getAxes();
    const wantsJump = input.consumeJump();
    this.stepPhysics(dt, axes, wantsJump, cameraYaw, staminaDrainScale);
    this.renderUpdate(dt, 1.0);
  }

  /**
   * Authoritative fixed-timestep kinematics & collision step.
   */
  public stepPhysics(
    dt: number,
    axes: { forward: number; right: number; sprint: boolean },
    wantsJump: boolean,
    cameraYaw: number,
    staminaDrainScale = 1.0,
  ): void {
    this.prevPos.copy(this.pos);
    this.prevFacingYaw = this.facingYaw;
    this.lastFootstepTriggerDt = dt;

    this.punchCooldown = Math.max(0, this.punchCooldown - dt);
    this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.iFrameTimer = Math.max(0, this.iFrameTimer - dt);
    this.attackCommitTimer = Math.max(0, this.attackCommitTimer - dt);
    this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
    this.hitReactTimer = Math.max(0, this.hitReactTimer - dt);
    this.knockbackTimer = Math.max(0, this.knockbackTimer - dt);
    this.landTimer = Math.max(0, this.landTimer - dt);
    this.jumpLockTimer = Math.max(0, this.jumpLockTimer - dt);
    this.jumpAnimTimer = Math.max(0, this.jumpAnimTimer - dt);
    this.startMoveTimer = Math.max(0, this.startMoveTimer - dt);
    this.stopMoveTimer = Math.max(0, this.stopMoveTimer - dt);
    this.visualStepOffsetY *= Math.exp(-24 * dt);
    if (Math.abs(this.visualStepOffsetY) < 0.001) this.visualStepOffsetY = 0;

    if (this.deathTimer > 0) {
      this.deathTimer = Math.max(0, this.deathTimer - dt);
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, 0, 1 - Math.exp(-8 * dt));
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, 0, 1 - Math.exp(-8 * dt));
      this.vel.y = Math.max(-32, this.vel.y + GRAVITY_DOWN * dt);
      this.controller.enableSnapToGround(0.24);
      this.controller.computeColliderMovement(
        this.collider,
        { x: this.vel.x * dt, y: this.vel.y * dt, z: this.vel.z * dt },
        undefined,
        undefined,
        this.npcFilterFn,
      );
      const corrected = this.controller.computedMovement();
      this.pos.x += corrected.x;
      this.pos.y += corrected.y;
      this.pos.z += corrected.z;
      this.grounded = this.controller.computedGrounded();
      if (this.grounded && this.vel.y < 0) this.vel.y = 0;
      this.body.setTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, true);
      this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z });
      this.lastMovementState = 'DEAD';
      if (this.deathTimer === 0) {
        this.respawn();
        this.onWastedCompleted?.();
      }
      return;
    }

    this.healthRegenDelay = Math.max(0, this.healthRegenDelay - dt);
    if (this.healthRegenDelay <= 0 && this.health < 100) {
      this.health = Math.min(100, this.health + 4.5 * dt);
    }

    if (this.isSitting()) {
      if (Math.abs(axes.forward) > 0.1 || Math.abs(axes.right) > 0.1 || wantsJump) {
        this.standUp();
      } else {
        this.lastMovementState = 'IDLE';
        return;
      }
    } else if (this.character.getActivityAnimation() !== 'none') {
      if (Math.abs(axes.forward) > 0.1 || Math.abs(axes.right) > 0.1 || wantsJump) {
        this.character.setActivityAnimation('none');
      } else {
        this.lastMovementState = 'IDLE';
        return;
      }
    }

    if (wantsJump) {
      this.jumpBufferTimer = 0.14;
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
    const rawMag = Math.min(1, Math.hypot(moveX, moveZ));
    const hasMoveInput = rawMag > 0.04;
    this.hasMoveInputLast = hasMoveInput;

    if (hasMoveInput) {
      const mLen = Math.hypot(moveX, moveZ);
      moveX /= mLen;
      moveZ /= mLen;
    } else {
      moveX = 0;
      moveZ = 0;
    }

    const curHorizSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (hasMoveInput && !this.wasMovingInput && curHorizSpeed < 0.7 && this.grounded) {
      this.startMoveTimer = 0.18;
      this.stopMoveTimer = 0;
    } else if (!hasMoveInput && this.wasMovingInput && curHorizSpeed > 0.7 && this.grounded) {
      this.stopMoveTimer = 0.22;
      this.startMoveTimer = 0;
    }
    this.wasMovingInput = hasMoveInput;

    const canSprint =
      !this.sprintExhausted &&
      this.stamina > 0 &&
      !this.aiming &&
      !this.blocking &&
      this.dodgeTimer <= 0 &&
      this.attackCommitTimer <= 0;
    const isSprinting = axes.sprint && hasMoveInput && canSprint;
    this.isSprintingActive = isSprinting;

    if (isSprinting && curHorizSpeed > RUN_SPEED * 0.65) {
      this.stamina = Math.max(0, this.stamina - 11.5 * staminaDrainScale * dt);
      if (this.stamina <= 0.5) {
        this.sprintExhausted = true;
      }
    } else if (!isSprinting) {
      this.stamina = Math.min(100, this.stamina + 26 * dt);
      if (this.sprintExhausted && this.stamina >= 22) {
        this.sprintExhausted = false;
      }
    }

    let targetSpeed = 0;
    if (hasMoveInput) {
      if (this.attackCommitTimer > 0) {
        targetSpeed = WALK_SPEED * 0.65;
      } else if (this.aiming || this.blocking) {
        targetSpeed =
          axes.forward < -0.3 ? BACK_SPEED : Math.abs(axes.right) > 0.4 ? STRAFE_SPEED : AIM_FWD_SPEED;
      } else if (isSprinting) {
        targetSpeed = SPRINT_SPEED;
      } else if (this.walkSlowMode || rawMag < 0.52) {
        targetSpeed = WALK_SPEED * Math.max(0.65, Math.min(1, rawMag / 0.52));
      } else {
        targetSpeed = RUN_SPEED;
      }
    }

    // Coupled facing + momentum steering (eliminates sideways skating on turns!)
    const prevYaw = this.facingYaw;
    if (this.dodgeTimer > 0) {
      const damp = Math.exp(-5.4 * dt);
      this.vel.x *= damp;
      this.vel.z *= damp;
      this.facingYaw = lerpAngle(this.facingYaw, cameraYaw, 1 - Math.exp(-16 * dt));
    } else if (this.knockbackTimer > 0) {
      // Staggered / car-struck knockback: preserve impulse while friction gradually catches up
      const decel = this.grounded ? KNOCKBACK_DECEL : AIR_ACCEL * 0.35;
      const damp = Math.exp(-decel * dt);
      this.vel.x *= damp;
      this.vel.z *= damp;
      if (hasMoveInput) {
        this.vel.x += moveX * 4.5 * dt;
        this.vel.z += moveZ * 4.5 * dt;
      }
    } else if (this.aiming || this.blocking) {
      // Combat strafe mode: face camera aim cleanly & accelerate omnidirectionally
      this.facingYaw = lerpAngle(this.facingYaw, cameraYaw, 1 - Math.exp(-18 * dt));
      const rate = this.grounded ? (hasMoveInput ? 14.0 : 14.5) : AIR_ACCEL;
      const f = 1 - Math.exp(-rate * dt);
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, moveX * targetSpeed, f);
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, moveZ * targetSpeed, f);
    } else if (hasMoveInput) {
      const targetYaw = Math.atan2(-moveX, -moveZ);
      const angDiff = Math.abs(wrapAngleDiff(this.facingYaw, targetYaw));
      const pivotBrake = this.grounded && curHorizSpeed > 2.0 && angDiff > 2.05;

      if (pivotBrake) {
        // Sharp >118 deg reversal: crisp plant brake & fast pivot without moonwalking backward
        this.facingYaw = lerpAngle(this.facingYaw, targetYaw, 1 - Math.exp(-16.5 * dt));
        const brakeFactor = Math.exp(-18.5 * dt);
        this.vel.x *= brakeFactor;
        this.vel.z *= brakeFactor;
      } else {
        const speedRatio = Math.min(1, curHorizSpeed / SPRINT_SPEED);
        const turnRate = angDiff > 1.7 ? 14.2 : THREE.MathUtils.lerp(15.2, 9.6, speedRatio);
        this.facingYaw = lerpAngle(this.facingYaw, targetYaw, 1 - Math.exp(-turnRate * dt));

        if (this.grounded) {
          // Steer horizontal velocity along turned facing forward axis, quickly bleeding lateral slip
          const fwdX = -Math.sin(this.facingYaw);
          const fwdZ = -Math.cos(this.facingYaw);
          const rgtX = Math.cos(this.facingYaw);
          const rgtZ = -Math.sin(this.facingYaw);
          const curFwd = this.vel.x * fwdX + this.vel.z * fwdZ;
          const curLat = this.vel.x * rgtX + this.vel.z * rgtZ;
          const accelRate = targetSpeed > RUN_SPEED + 0.5 ? HIGH_SPEED_ACCEL : GROUND_ACCEL;
          const nextFwd = THREE.MathUtils.lerp(Math.max(0, curFwd), targetSpeed, 1 - Math.exp(-accelRate * dt));
          const nextLat = curLat * Math.exp(-LATERAL_DAMP * dt);
          this.vel.x = fwdX * nextFwd + rgtX * nextLat;
          this.vel.z = fwdZ * nextFwd + rgtZ * nextLat;
        } else {
          const f = 1 - Math.exp(-AIR_ACCEL * dt);
          this.vel.x = THREE.MathUtils.lerp(this.vel.x, moveX * targetSpeed, f);
          this.vel.z = THREE.MathUtils.lerp(this.vel.z, moveZ * targetSpeed, f);
        }
      }
    } else if (this.grounded) {
      const f = Math.exp(-GROUND_DECEL * dt);
      this.vel.x *= f;
      this.vel.z *= f;
      const curSp = Math.hypot(this.vel.x, this.vel.z);
      if (curSp > 0.001) {
        const nextSp = Math.max(0, curSp - 4.6 * dt);
        const sScale = nextSp / curSp;
        this.vel.x *= sScale;
        this.vel.z *= sScale;
      }
    } else {
      const damp = Math.exp(-1.2 * dt);
      this.vel.x *= damp;
      this.vel.z *= damp;
    }

    const stationaryOnGround =
      !hasMoveInput &&
      this.grounded &&
      this.hitReactTimer <= 0 &&
      this.knockbackTimer <= 0 &&
      Math.hypot(this.vel.x, this.vel.z) < 0.08;
    if (stationaryOnGround) {
      this.vel.x = 0;
      this.vel.z = 0;
    }

    // Ballistic jump initiation
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vel.y = JUMP_SPEED;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.jumpLockTimer = 0.11;
      this.jumpAnimTimer = 0.24;
      this.character.triggerJump();
      this.audio.playJump();
    }

    const grav = this.vel.y >= 0 ? GRAVITY_UP : GRAVITY_DOWN;
    this.vel.y = Math.max(-36, this.vel.y + grav * dt);

    const preventGroundSnap = this.jumpLockTimer > 0 || this.vel.y > 0.15 || !this.grounded;
    if (preventGroundSnap) {
      this.controller.disableSnapToGround();
    } else {
      this.controller.enableSnapToGround(0.24);
    }

    // When stationary on ground, tiny downward test keeps slope zero-slide; when grounded & moving, allow smooth climb
    const stepProbeY =
      this.grounded && this.jumpLockTimer <= 0 && this.vel.y <= 0
        ? stationaryOnGround
          ? -0.02 * dt
          : -1.2 * dt
        : this.vel.y * dt;

    const desiredDelta = stationaryOnGround
      ? { x: 0, y: stepProbeY, z: 0 }
      : {
          x: this.vel.x * dt,
          y: stepProbeY,
          z: this.vel.z * dt,
        };

    const wasGrounded = this.grounded;
    const preImpactVelY = this.vel.y;

    this.controller.computeColliderMovement(
      this.collider,
      desiredDelta,
      undefined,
      undefined,
      this.npcFilterFn,
    );
    const corrected = this.controller.computedMovement();
    const rawGrounded = this.controller.computedGrounded();
    const canGround = this.jumpLockTimer <= 0 && this.vel.y <= 0.6;
    this.grounded = canGround && rawGrounded;

    this.pos.x += corrected.x;
    this.pos.y += corrected.y;
    this.pos.z += corrected.z;

    // Smooth visual step offset across stair treads / curbs without delaying physical capsule grounding
    if (wasGrounded && this.grounded && !stationaryOnGround) {
      const stepDeltaY = corrected.y;
      if (Math.abs(stepDeltaY) > 0.015 && Math.abs(stepDeltaY) <= 0.34) {
        this.visualStepOffsetY = THREE.MathUtils.clamp(this.visualStepOffsetY - stepDeltaY, -0.28, 0.28);
      }
    }

    // Normal projection on wall collisions (preserves smooth tangential wall sliding!)
    if (!stationaryOnGround && dt > 0.0005) {
      const nCols = this.controller.numComputedCollisions();
      for (let i = 0; i < nCols; i++) {
        const col = this.controller.computedCollision(i);
        if (!col) continue;
        if (Math.abs(col.normal1.y) < 0.45) {
          const nx = col.normal1.x;
          const nz = col.normal1.z;
          const nLen = Math.hypot(nx, nz) || 1;
          const ux = nx / nLen;
          const uz = nz / nLen;
          const vn = this.vel.x * ux + this.vel.z * uz;
          if (vn < 0) {
            this.vel.x -= vn * ux;
            this.vel.z -= vn * uz;
          }
        }
      }
    }

    if (this.grounded) {
      if (!wasGrounded && preImpactVelY < -3.0) {
        const impact = Math.abs(preImpactVelY);
        this.audio.playLand(impact);
        this.landTimer = Math.min(0.24, impact / 34);
        this.character.triggerLandSquash(impact / 24);
      }
      this.vel.y = 0;
    } else if (this.vel.y > 0 && desiredDelta.y > 0 && corrected.y < desiredDelta.y * 0.35) {
      // Headbonk ceiling resolution
      this.vel.y = 0;
    }

    if (this.pos.y < -5) {
      this.respawn();
      return;
    }

    this.body.setTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, true);
    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z });
    this.lastTurnRate = dt > 0.0001 ? wrapAngleDiff(prevYaw, this.facingYaw) / dt : 0;

    if (this.grounded) {
      const footHit = this.physics.castRay(
        { x: this.pos.x, y: this.pos.y - CAPSULE_BOTTOM_OFFSET + 0.25, z: this.pos.z },
        { x: 0, y: -1, z: 0 },
        0.65,
        this.collider,
        undefined,
        true,
      );
      if (footHit) {
        this.currentSurface = footHit.surface;
      }
    }

    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    let movementState: MovementState = 'IDLE';

    if (!this.grounded) {
      movementState = this.vel.y > 1.0 || this.jumpAnimTimer > 0 ? 'JUMP' : 'FALL';
    } else if (this.dodgeTimer > 0) {
      movementState = 'DODGE';
    } else if (this.hitReactTimer > 0 && this.knockbackTimer > 0.08) {
      movementState = 'HIT';
    } else if (this.landTimer > 0 && horizSpeed < 1.1) {
      movementState = 'LAND';
    } else if (this.blocking && horizSpeed <= 0.28) {
      movementState = 'BLOCK';
    } else if ((this.aiming || this.blocking) && horizSpeed > 0.28) {
      const fx = -Math.sin(this.facingYaw);
      const fz = -Math.cos(this.facingYaw);
      const rx = Math.cos(this.facingYaw);
      const rz = -Math.sin(this.facingYaw);
      const dotFwd = (this.vel.x * fx + this.vel.z * fz) / horizSpeed;
      const dotRight = (this.vel.x * rx + this.vel.z * rz) / horizSpeed;
      if (dotFwd < -0.52) movementState = 'WALK_BACK';
      else if (dotRight < -0.45 && Math.abs(dotFwd) < 0.72) movementState = 'STRAFE_L';
      else if (dotRight > 0.45 && Math.abs(dotFwd) < 0.72) movementState = 'STRAFE_R';
      else movementState = 'WALK';
    } else if (isSprinting && horizSpeed > RUN_SPEED + 0.85) {
      movementState = 'SPRINT';
    } else if (horizSpeed > 3.6) {
      movementState = 'RUN';
    } else if (horizSpeed > 0.22) {
      movementState = 'WALK';
    } else if (this.startMoveTimer > 0 && hasMoveInput) {
      movementState = 'START';
    } else if (this.stopMoveTimer > 0 && !hasMoveInput && horizSpeed > 0.14) {
      movementState = 'STOP';
    } else if (Math.abs(this.lastTurnRate) > 1.2) {
      movementState = this.lastTurnRate > 0 ? 'TURN_L' : 'TURN_R';
    } else {
      movementState = 'IDLE';
    }

    this.lastMovementState = movementState;
    void this.isSprintingActive;
    void this.hasMoveInputLast;
  }

  /**
   * Render-rate visual interpolation and animation mixer update.
   */
  public renderUpdate(renderDt: number, interpAlpha = 1.0): void {
    this.lastAlpha = interpAlpha;
    if (this.inVehicle) return;

    if (this.deathTimer > 0) {
      this.character.update(renderDt, 0, this.vel.y, 'DEAD', 0);
      this.syncVisualPosition(interpAlpha);
      return;
    }

    if (this.isSitting() || (this.character.getActivityAnimation() !== 'none' && this.lastMovementState === 'IDLE')) {
      this.character.update(renderDt, 0, 0, 'IDLE', 0);
      if (!this.isSitting()) {
        this.syncVisualPosition(interpAlpha);
      }
      return;
    }

    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    const targetSkin = this.grounded ? 1 : 0;
    this.skinOffsetBlend = THREE.MathUtils.lerp(this.skinOffsetBlend, targetSkin, Math.min(1, renderDt * 18));

    const stepped = this.character.update(
      renderDt,
      horizSpeed,
      this.vel.y,
      this.lastMovementState,
      this.lastTurnRate,
    );
    if (stepped && this.grounded && this.lastFootstepTriggerDt > 0) {
      this.audio.playFootstep(this.currentSurface, this.lastMovementState === 'SPRINT');
    }

    this.syncVisualPosition(interpAlpha);
  }

  private syncVisualPosition(alpha = 1.0): void {
    this.interpPos.lerpVectors(this.prevPos, this.pos, alpha);
    this.interpYaw = lerpAngle(this.prevFacingYaw, this.facingYaw, alpha);
    this.character.root.position.set(
      this.interpPos.x,
      this.interpPos.y - CAPSULE_BOTTOM_OFFSET - CONTROLLER_SKIN_OFFSET * this.skinOffsetBlend + this.visualStepOffsetY,
      this.interpPos.z,
    );
    this.character.root.rotation.y = this.interpYaw;
  }

  public getTelemetry(): PlayerTelemetry {
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    return {
      x: this.pos.x,
      y: this.pos.y - CAPSULE_BOTTOM_OFFSET,
      z: this.pos.z,
      yaw: this.facingYaw,
      speed: horizSpeed,
      grounded: this.grounded,
      movementState: this.lastMovementState,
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
