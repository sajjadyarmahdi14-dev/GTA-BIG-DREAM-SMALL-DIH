import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { DistrictKind } from '../core/Types.ts';
import {
  BONE_CHEST,
  BONE_FOREARM_L,
  BONE_FOREARM_R,
  BONE_HEAD,
  BONE_HIPS,
  BONE_NECK,
  BONE_SHIN_L,
  BONE_SHIN_R,
  BONE_SPINE,
  BONE_THIGH_L,
  BONE_THIGH_R,
  BONE_UPPER_ARM_L,
  BONE_UPPER_ARM_R,
  CLIP_NOMINAL_SPEEDS,
  type SkeletalClipName,
} from '../characters/CharacterAnimationClips.ts';
import { WORLD_HALF_EXTENT, getDistrictKindAt } from '../world/WorldMapData.ts';
import type { BuiltNPCMesh } from './NPCAppearance.ts';
import { createDefaultMemory } from './NPCDialogueData.ts';
import type { CharacterMemory, NPCAppearanceConfig, NPCBehaviorState, NPCSpawnSpec } from './NPCTypes.ts';

export const NPC_CAPSULE_RADIUS = 0.3;
export const NPC_CAPSULE_HALF_HEIGHT = 0.56;
export const NPC_BOTTOM_OFFSET = NPC_CAPSULE_RADIUS + NPC_CAPSULE_HALF_HEIGHT; // 0.86m

const _rayOrigin = { x: 0, y: 0, z: 0 };
const _rayDir = { x: 0, y: 0, z: 0 };

function lerpAngle(current: number, target: number, factor: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, factor);
}

export class NPCEntity {
  public readonly spec: NPCSpawnSpec;
  public mesh: BuiltNPCMesh;
  public currentDistrict: DistrictKind;
  public readonly body: RAPIER.RigidBody;
  public readonly collider: RAPIER.Collider;
  public readonly memory: CharacterMemory = createDefaultMemory();

  public state: NPCBehaviorState = 'Idle';
  public health: number;
  public maxHealth: number;

  public x: number;
  public y: number; // capsule center
  public z: number;
  public yaw: number;
  public vx = 0;
  public vz = 0;
  public vy = 0;

  public targetX: number;
  public targetZ: number;
  public stateTimer = 1.2;
  public walkPhase = Math.random() * Math.PI * 2;
  public isCompanion = false;
  public assignedVehicleId: string | null = null;
  public targetHostileId: string | null = null; // 'player' or npc id

  public barkText: string | null = null;
  public barkTimer = 0;

  public punchCooldown = 0;
  public punchAnimTimer = 0;
  public hitReactTimer = 0;
  public npcBlocking = false;
  public npcBlockTimer = 0;
  public meleeActionClip: SkeletalClipName = 'melee_jab';
  public ragdollActive = false;
  public isLethalDeath = false;
  public ragdollTimer = 0;
  public ragdollHoldTimer = 0;
  public getupTimer = 0;
  public getupType: 'back' | 'front' = 'back';
  public hitZone: 'head' | 'torso' | 'legs' = 'torso';
  public fallPitchTarget = -Math.PI * 0.45;
  public fallRollTarget = 0;
  public fallSpin = 0;
  public ragdollDrop = 0;
  private ragdollSeed = Math.random() * 10;
  public postRecoveryState: NPCBehaviorState = 'Combat';
  public fleeFromX = 0;
  public fleeFromZ = 0;
  public recoverTimer = 0;

  private stuckTimer = 0;
  private lastCheckX: number;
  private lastCheckZ: number;
  private stuckStrafeDir = 1;
  private idleSeed = Math.random() * 100;
  private groundY: number;
  private groundRayCooldown = Math.random() * 0.09;
  private lastDistToPlayer = 999;
  private mixerAccumDt = 0;
  private readonly walkClipVariant: SkeletalClipName;
  private readonly idleClipVariant: SkeletalClipName;
  public lodAccumDt = 0;

  constructor(spec: NPCSpawnSpec, mesh: BuiltNPCMesh, physics: PhysicsWorld, scene: THREE.Scene) {
    this.spec = spec;
    this.mesh = mesh;
    this.currentDistrict = getDistrictKindAt(spec.x, spec.z);
    this.maxHealth = spec.maxHealth;
    this.health = spec.maxHealth;

    this.x = spec.x;
    this.y = spec.y + NPC_BOTTOM_OFFSET;
    this.z = spec.z;
    this.yaw = spec.yaw;
    this.groundY = spec.y;
    this.targetX = spec.x;
    this.targetZ = spec.z;
    this.lastCheckX = spec.x;
    this.lastCheckZ = spec.z;

    const created = physics.createNpcBody(
      this.x,
      this.y,
      this.z,
      NPC_CAPSULE_HALF_HEIGHT,
      NPC_CAPSULE_RADIUS,
    );
    const idHash = spec.id.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 0);
    if (spec.personality === 'street' || spec.personality === 'bold' || spec.personality === 'party') {
      this.walkClipVariant = (idHash & 1) === 0 ? 'npc_walk_swagger' : 'walk_fwd';
    } else if (spec.personality === 'chill' || spec.personality === 'nervous') {
      this.walkClipVariant = 'npc_walk_casual';
    } else {
      this.walkClipVariant = 'walk_fwd';
    }
    this.idleClipVariant = (idHash & 2) === 0 ? 'idle' : 'npc_idle_casual';
    this.body = created.body;
    this.collider = created.collider;

    this.mesh.root.scale.setScalar(spec.appearance.heightScale);
    this.syncVisualPosition();
    scene.add(this.mesh.root);
  }

  public get feetY(): number {
    return this.y - NPC_BOTTOM_OFFSET;
  }

  public setBark(text: string, duration = 3.2): void {
    this.barkText = text;
    this.barkTimer = duration;
  }

  public isAlive(): boolean {
    return this.state !== 'Incapacitated';
  }

  public canTalk(): boolean {
    return (
      this.isAlive() &&
      this.state !== 'Fleeing' &&
      this.state !== 'Combat' &&
      this.state !== 'RidingVehicle' &&
      this.state !== 'EnteringVehicle' &&
      this.spec.role !== 'police' &&
      !this.spec.isMissionHostile
    );
  }

  public faceTowards(tx: number, tz: number, dt: number, speed = 10): void {
    const dx = tx - this.x;
    const dz = tz - this.z;
    if (dx * dx + dz * dz < 0.001) return;
    const targetYaw = Math.atan2(-dx, -dz);
    this.yaw = lerpAngle(this.yaw, targetYaw, dt * speed);
  }

  public pickNewWanderTarget(): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 3.5 + Math.random() * this.spec.patrolRadius;
    const bound = WORLD_HALF_EXTENT - 14;
    this.targetX = THREE.MathUtils.clamp(this.spec.homeX + Math.cos(angle) * dist, -bound, bound);
    this.targetZ = THREE.MathUtils.clamp(this.spec.homeZ + Math.sin(angle) * dist, -bound, bound);
    this.stateTimer = 4.5 + Math.random() * 5.5;
  }

  public relocateToAnchor(
    x: number,
    y: number,
    z: number,
    yaw: number,
    patrolRadius: number,
    idlePreferred: boolean,
  ): void {
    this.x = x;
    this.groundY = y;
    this.y = y + NPC_BOTTOM_OFFSET;
    this.z = z;
    this.yaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.spec.homeX = x;
    this.spec.homeZ = z;
    this.spec.patrolRadius = patrolRadius;
    this.lastCheckX = x;
    this.lastCheckZ = z;
    this.stuckTimer = 0;
    this.barkText = null;
    this.barkTimer = 0;
    this.currentDistrict = getDistrictKindAt(x, z);
    this.body.setTranslation({ x: this.x, y: this.y, z: this.z }, true);
    if (idlePreferred) {
      this.state = 'Idle';
      this.targetX = x;
      this.targetZ = z;
      this.stateTimer = 5.5 + Math.random() * 5.5;
    } else {
      this.state = 'Wandering';
      this.pickNewWanderTarget();
    }
    this.syncVisualPosition();
  }

  public setPosition(x: number, centerY: number, z: number): void {
    this.x = x;
    this.y = centerY;
    this.z = z;
    this.groundY = centerY - NPC_BOTTOM_OFFSET;
    this.body.setTranslation({ x, y: centerY, z }, true);
    this.syncVisualPosition();
  }

  public replaceVisualMesh(newMesh: BuiltNPCMesh, appearance: NPCAppearanceConfig, scene: THREE.Scene): void {
    const wasVisible = this.mesh.root.visible;
    scene.remove(this.mesh.root);
    this.mesh.dispose();
    this.spec.appearance = appearance;
    this.spec.name = appearance.name;
    this.mesh = newMesh;
    this.mesh.root.visible = wasVisible;
    this.mesh.root.scale.setScalar(appearance.heightScale);
    this.syncVisualPosition();
    scene.add(this.mesh.root);
  }

  public takeDamage(
    amount: number,
    attackerX: number,
    attackerZ: number,
    fromPlayer: boolean,
    attackerId = 'player',
    opts?: {
      hitZone?: 'head' | 'torso' | 'legs';
      knockdown?: boolean;
      impulseUp?: number;
      impulseHoriz?: number;
      ignoreBlock?: boolean;
    },
  ): { knockedOut: boolean; foughtBack: boolean; blocked: boolean } {
    if (this.state === 'Incapacitated' || this.getupTimer > 0) {
      return { knockedOut: false, foughtBack: false, blocked: false };
    }
    if (this.state === 'Sitting') {
      this.collider.setEnabled(true);
    }

    const hitZone = opts?.hitZone ?? 'torso';
    const wasBlocked = this.npcBlocking && !opts?.ignoreBlock && !opts?.knockdown;
    const effDamage = wasBlocked ? Math.max(2, Math.round(amount * 0.35)) : amount;
    if (wasBlocked) {
      this.npcBlockTimer = Math.max(0, this.npcBlockTimer - 0.35);
    }

    this.health = Math.max(0, this.health - effDamage);
    if (fromPlayer) {
      this.memory.attackedByPlayer = true;
      this.memory.witnessedTrouble = true;
    }

    const kx = this.x - attackerX;
    const kz = this.z - attackerZ;
    const kLen = Math.hypot(kx, kz) || 1;
    const dirX = kx / kLen;
    const dirZ = kz / kLen;
    const knockMag =
      opts?.impulseHoriz ?? (wasBlocked ? 1.8 : effDamage >= 45 || opts?.knockdown ? 6.8 : 4.4);
    this.vx = dirX * knockMag;
    this.vz = dirZ * knockMag;
    this.hitZone = hitZone;
    this.hitReactTimer = wasBlocked ? 0.14 : 0.36;

    const p = this.spec.personality;
    const willFight =
      this.spec.role === 'police' ||
      this.spec.specialId === 'sajjad' ||
      this.spec.specialId === 'amir' ||
      p === 'bold' ||
      p === 'gym' ||
      p === 'street';

    if (this.health <= 0) {
      this.triggerRagdoll(
        this.vx,
        opts?.impulseUp ?? (knockMag > 5.5 ? 2.6 : 1.0),
        this.vz,
        true,
        hitZone,
        attackerX,
        attackerZ,
      );
      this.recoverTimer = this.spec.role === 'special' || this.isCompanion ? 10 : 9999;
      this.setBark(
        this.spec.specialId === 'sajjad'
          ? 'Bro... lucky shot... I wasn’t braced...'
          : this.spec.specialId === 'amir'
            ? 'Alright... damn, you got hands...'
            : this.spec.specialId === 'mersad'
              ? 'Okay ow—my hair is ruined...'
              : 'Ugh... I’m down...',
        3.0,
      );
      return { knockedOut: true, foughtBack: false, blocked: wasBlocked };
    }

    // Non-lethal heavy knockdown (kicks, heavy strikes, explosions, moderate car impacts)
    if (opts?.knockdown || (!wasBlocked && effDamage >= 38)) {
      this.postRecoveryState = this.isCompanion
        ? 'Following'
        : willFight
          ? 'Combat'
          : 'Fleeing';
      if (willFight) {
        this.targetHostileId = attackerId;
        this.stateTimer = 14;
      } else {
        this.fleeFromX = attackerX;
        this.fleeFromZ = attackerZ;
      }
      this.triggerRagdoll(
        this.vx,
        opts?.impulseUp ?? 2.4,
        this.vz,
        false,
        hitZone,
        attackerX,
        attackerZ,
      );
      return { knockedOut: false, foughtBack: willFight, blocked: false };
    }

    if (!this.isCompanion) {
      const reactClip: SkeletalClipName = wasBlocked
        ? 'combat_block'
        : hitZone === 'head'
          ? 'hit_react_head'
          : hitZone === 'legs' || effDamage >= 22
            ? 'hit_react_heavy'
            : 'hit_react_torso';
      this.mesh.skeletal?.triggerAction(reactClip, { blendIn: 0.04, blendOut: 0.14 });
    }

    // Companion shouldn't turn hostile on player over one accidental nudge unless dismissed & hit repeatedly
    if (this.isCompanion && fromPlayer) {
      this.setBark('Yo chill! Watch where you swing!', 2.4);
      return { knockedOut: false, foughtBack: false, blocked: wasBlocked };
    }

    if (willFight) {
      this.state = 'Combat';
      this.targetHostileId = attackerId;
      this.stateTimer = 14;
      this.setBark(
        this.spec.specialId === 'sajjad'
          ? 'YOU JUST SWUNG ON 220 POUNDS OF DRY MUSCLE!'
          : this.spec.specialId === 'amir'
            ? 'Wrong move, cousin. Let’s go!'
            : this.spec.role === 'police'
              ? 'JCPD! Stop resisting!'
              : 'Oh, you wanna throw hands?!',
        2.8,
      );
      return { knockedOut: false, foughtBack: true, blocked: wasBlocked };
    }

    this.triggerFlee(attackerX, attackerZ, 'Watch out!! Crazy out here!');
    return { knockedOut: false, foughtBack: false, blocked: wasBlocked };
  }

  public triggerRagdoll(
    impulseX: number,
    impulseY: number,
    impulseZ: number,
    lethal: boolean,
    hitZone: 'head' | 'torso' | 'legs' = 'torso',
    attackerX?: number,
    attackerZ?: number,
  ): void {
    this.state = 'Incapacitated';
    this.collider.setEnabled(false);
    this.npcBlocking = false;
    this.npcBlockTimer = 0;
    this.ragdollActive = true;
    this.isLethalDeath = lethal;
    this.ragdollTimer = 0;
    this.ragdollDrop = 0;
    this.ragdollHoldTimer = lethal ? 9999 : 1.15 + (this.ragdollSeed % 0.65);
    this.getupTimer = 0;
    this.hitZone = hitZone;

    let pushX = impulseX;
    let pushZ = impulseZ;
    if (Math.hypot(pushX, pushZ) < 0.2 && attackerX !== undefined && attackerZ !== undefined) {
      pushX = this.x - attackerX;
      pushZ = this.z - attackerZ;
    }
    const pushLen = Math.hypot(pushX, pushZ) || 1;
    const dirX = pushX / pushLen;
    const dirZ = pushZ / pushLen;

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const dotFwd = dirX * fwdX + dirZ * fwdZ;
    const dotRight = dirX * rightX + dirZ * rightZ;

    if (dotFwd > 0.25) {
      // Hit from behind -> collapse forward onto chest
      this.fallPitchTarget = Math.PI * 0.44;
      this.fallRollTarget = dotRight * 0.26;
      this.getupType = 'front';
    } else if (dotFwd < -0.25) {
      // Hit from front -> fall backward onto back
      this.fallPitchTarget = -Math.PI * 0.45;
      this.fallRollTarget = dotRight * 0.26;
      this.getupType = 'back';
    } else {
      // Broadside hit -> sideways sprawl
      this.fallPitchTarget = dotFwd >= 0 ? Math.PI * 0.32 : -Math.PI * 0.34;
      this.fallRollTarget = dotRight >= 0 ? -Math.PI * 0.4 : Math.PI * 0.4;
      this.getupType = dotFwd >= 0 ? 'front' : 'back';
    }

    this.vx = impulseX;
    this.vz = impulseZ;
    this.vy = Math.max(this.vy, impulseY);
    if (this.vy > 0.6) {
      this.y += 0.08;
    }
    this.fallSpin = dotRight * Math.min(4.2, pushLen * 0.35 + (impulseY > 2 ? 1.8 : 0.4));

    this.mesh.skeletal?.setUpperBodyLayer(null, 0, 0.05);
    this.mesh.skeletal?.setExpression('surprised');
    this.mesh.skeletal?.setPostMixerHook((bones) => this.applyRagdollBonePosture(bones));
  }

  private applyRagdollBonePosture(bones: Record<string, THREE.Bone>): void {
    const b = Math.min(1, this.ragdollTimer / 0.26);
    const ease = 1 - (1 - b) * (1 - b);
    const sp = Math.hypot(this.vx, this.vz) + Math.max(0, Math.abs(this.vy) - 0.5);
    const airFactor = this.feetY > this.groundY + 0.14 ? 1.0 : Math.min(0.45, sp / 6.5);
    const t = this.ragdollTimer * 9.5 + this.ragdollSeed;
    const flailA = Math.sin(t) * 0.55 * airFactor;
    const flailB = Math.cos(t * 1.15) * 0.5 * airFactor;

    const hips = bones[BONE_HIPS];
    if (hips) {
      hips.position.y = THREE.MathUtils.lerp(hips.position.y, 0.19 + airFactor * 0.14, ease);
      hips.rotation.x = THREE.MathUtils.lerp(hips.rotation.x, this.fallPitchTarget + flailA * 0.14, ease);
      hips.rotation.z = THREE.MathUtils.lerp(hips.rotation.z, this.fallRollTarget + flailB * 0.12, ease);
    }
    const spine = bones[BONE_SPINE];
    if (spine) {
      const curl = this.getupType === 'front' ? -0.18 : 0.22;
      spine.rotation.x = THREE.MathUtils.lerp(spine.rotation.x, curl + flailA * 0.22, ease);
      spine.rotation.z = THREE.MathUtils.lerp(spine.rotation.z, Math.sin(this.ragdollSeed) * 0.16, ease);
    }
    const chest = bones[BONE_CHEST];
    if (chest) {
      chest.rotation.x = THREE.MathUtils.lerp(chest.rotation.x, (this.getupType === 'front' ? -0.14 : 0.16), ease);
    }
    const neck = bones[BONE_NECK];
    const head = bones[BONE_HEAD];
    const headSnap = this.hitZone === 'head' ? 0.42 : 0.2;
    if (neck) neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, headSnap * 0.5, ease);
    if (head) {
      head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, headSnap + flailB * 0.18, ease);
      head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, Math.sin(this.ragdollSeed * 5) * 0.34, ease);
    }
    const armSpread = 0.78 + 0.35 * Math.sin(this.ragdollSeed * 3);
    const armL = bones[BONE_UPPER_ARM_L];
    const armR = bones[BONE_UPPER_ARM_R];
    const fL = bones[BONE_FOREARM_L];
    const fR = bones[BONE_FOREARM_R];
    if (armL) {
      armL.rotation.x = THREE.MathUtils.lerp(armL.rotation.x, 0.35 + flailA, ease);
      armL.rotation.z = THREE.MathUtils.lerp(armL.rotation.z, -armSpread - flailB * 0.35, ease);
    }
    if (armR) {
      armR.rotation.x = THREE.MathUtils.lerp(armR.rotation.x, 0.28 - flailA * 0.85, ease);
      armR.rotation.z = THREE.MathUtils.lerp(armR.rotation.z, armSpread + flailB * 0.35, ease);
    }
    if (fL) fL.rotation.x = THREE.MathUtils.lerp(fL.rotation.x, 0.42 + Math.abs(flailB) * 0.4, ease);
    if (fR) fR.rotation.x = THREE.MathUtils.lerp(fR.rotation.x, 0.34 + Math.abs(flailA) * 0.4, ease);

    const thighL = bones[BONE_THIGH_L];
    const thighR = bones[BONE_THIGH_R];
    const shinL = bones[BONE_SHIN_L];
    const shinR = bones[BONE_SHIN_R];
    const legCurl = this.hitZone === 'legs' ? 0.68 : 0.26;
    if (thighL) {
      thighL.rotation.x = THREE.MathUtils.lerp(thighL.rotation.x, legCurl + flailB * 0.55, ease);
      thighL.rotation.z = THREE.MathUtils.lerp(thighL.rotation.z, -0.22 - 0.1 * Math.cos(this.ragdollSeed), ease);
    }
    if (thighR) {
      thighR.rotation.x = THREE.MathUtils.lerp(thighR.rotation.x, legCurl * 0.7 - flailB * 0.5, ease);
      thighR.rotation.z = THREE.MathUtils.lerp(thighR.rotation.z, 0.22 + 0.1 * Math.sin(this.ragdollSeed), ease);
    }
    if (shinL) shinL.rotation.x = THREE.MathUtils.lerp(shinL.rotation.x, -0.45 - Math.abs(flailA) * 0.4, ease);
    if (shinR) shinR.rotation.x = THREE.MathUtils.lerp(shinR.rotation.x, -0.35 - Math.abs(flailB) * 0.35, ease);
  }

  public startGetupRecovery(): void {
    this.ragdollActive = false;
    this.isLethalDeath = false;
    this.ragdollHoldTimer = 0;
    this.getupTimer = 0.94;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.fallSpin = 0;
    this.mesh.skeletal?.setPostMixerHook(null);
    this.mesh.skeletal?.setExpression(this.postRecoveryState === 'Combat' ? 'angry' : 'surprised');
    this.mesh.skeletal?.triggerAction(
      this.getupType === 'front' ? 'getup_front' : 'getup_back',
      { blendIn: 0.06, blendOut: 0.14, timeScale: 1.0 },
    );
  }

  public stepRagdollAndGetup(dt: number, physics: PhysicsWorld): 'ragdoll' | 'getup' | 'done' {
    if (this.getupTimer > 0) {
      this.getupTimer = Math.max(0, this.getupTimer - dt);
      this.updateVisualAnimation(dt, 0);
      this.syncVisualPosition();
      if (this.getupTimer <= 0) {
        this.collider.setEnabled(true);
        this.mesh.root.rotation.set(0, this.yaw, 0);
        this.state = this.postRecoveryState;
        this.stateTimer = this.state === 'Combat' ? 12 : 4.5;
        return 'done';
      }
      return 'getup';
    }

    if (!this.ragdollActive) {
      this.updateVisualAnimation(dt, 0);
      return 'ragdoll';
    }

    this.ragdollTimer += dt;
    const grounded = this.feetY <= this.groundY + 0.07;
    const drag = grounded ? 5.6 : 0.6;
    const damp = Math.exp(-drag * dt);
    this.vx *= damp;
    this.vz *= damp;

    if (Math.abs(this.fallSpin) > 0.04) {
      this.yaw += this.fallSpin * dt;
      this.fallSpin *= Math.exp(-(grounded ? 6.5 : 1.4) * dt);
    }

    const horizSp = Math.hypot(this.vx, this.vz);
    if (horizSp > 0.08) {
      const prevX = this.x;
      const prevZ = this.z;
      this.displaceRagdollSafe(this.vx * dt, this.vz * dt, physics);
      // Soft bounce if slammed into a wall cleanly
      if (Math.hypot(this.x - prevX, this.z - prevZ) < horizSp * dt * 0.25 && horizSp > 2.2) {
        this.vx *= -0.25;
        this.vz *= -0.25;
      }
    } else {
      this.vx = 0;
      this.vz = 0;
    }

    // Raycast down for exact ground under ragdoll (allows falling down stairs, ledges & off hoods!)
    _rayOrigin.x = this.x;
    _rayOrigin.y = this.feetY + 1.05;
    _rayOrigin.z = this.z;
    _rayDir.x = 0;
    _rayDir.y = -1;
    _rayDir.z = 0;
    const gHit = physics.castRay(_rayOrigin, _rayDir, 10.0, this.collider, undefined, true);
    if (gHit) {
      const sampleY = _rayOrigin.y - gHit.distance;
      if (sampleY <= this.groundY + 0.55) {
        this.groundY = sampleY;
      }
    }

    this.vy = Math.max(-28, this.vy - 22 * dt);
    const nextFeet = this.feetY + this.vy * dt;
    if (nextFeet <= this.groundY + 0.005) {
      const impact = -this.vy;
      if (impact > 3.2) {
        this.vy = impact * 0.24;
        this.y = this.groundY + NPC_BOTTOM_OFFSET + 0.02;
      } else {
        this.vy = 0;
        this.y = this.groundY + NPC_BOTTOM_OFFSET;
      }
    } else {
      this.y = nextFeet + NPC_BOTTOM_OFFSET;
    }

    this.body.setTranslation({ x: this.x, y: this.y, z: this.z }, true);
    this.body.setNextKinematicTranslation({ x: this.x, y: this.y, z: this.z });
    this.syncVisualPosition();
    this.updateVisualAnimation(dt, 0);

    // Trigger non-lethal getup once settled on ground
    if (
      !this.isLethalDeath &&
      this.health > 0 &&
      Math.hypot(this.vx, this.vz) < 0.45 &&
      Math.abs(this.vy) < 0.45 &&
      this.feetY <= this.groundY + 0.09
    ) {
      this.ragdollHoldTimer -= dt;
      if (this.ragdollHoldTimer <= 0) {
        this.startGetupRecovery();
      }
    }
    return 'ragdoll';
  }

  private displaceRagdollSafe(dx: number, dz: number, physics: PhysicsWorld): void {
    const dist = Math.hypot(dx, dz);
    if (dist < 0.0005) return;
    _rayOrigin.x = this.x;
    _rayOrigin.y = this.feetY + 0.65;
    _rayOrigin.z = this.z;
    _rayDir.x = dx / dist;
    _rayDir.y = 0;
    _rayDir.z = dz / dist;
    const hit = physics.castCapsuleShape(
      _rayOrigin,
      _rayDir,
      0.32,
      NPC_CAPSULE_RADIUS * 0.9,
      dist + 0.04,
      this.collider,
      undefined,
      true,
    );
    let mx = dx;
    let mz = dz;
    if (hit && Math.abs(hit.normalY) <= 0.55) {
      const safe = Math.max(0, hit.timeOfImpact - 0.03);
      mx = _rayDir.x * safe;
      mz = _rayDir.z * safe;
    }
    const bound = WORLD_HALF_EXTENT - 6;
    this.x = THREE.MathUtils.clamp(this.x + mx, -bound, bound);
    this.z = THREE.MathUtils.clamp(this.z + mz, -bound, bound);
  }

  public triggerFlee(threatX: number, threatZ: number, line?: string): void {
    if (!this.isAlive() || this.state === 'RidingVehicle') return;
    if (this.spec.role === 'police' || this.isCompanion) return;
    if (this.state === 'Sitting') {
      this.collider.setEnabled(true);
    }
    this.fleeFromX = threatX;
    this.fleeFromZ = threatZ;
    this.state = 'Fleeing';
    this.stateTimer = 5.5 + Math.random() * 2.5;
    if (line && this.barkTimer <= 0) {
      this.setBark(line, 2.4);
    }
  }

  public enterVehicleSeat(seatX: number, seatY: number, seatZ: number, vehicleYaw: number, vehicleId: string): void {
    this.assignedVehicleId = vehicleId;
    this.state = 'RidingVehicle';
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.collider.setEnabled(false);
    this.syncVehicleSeat(seatX, seatY, seatZ, vehicleYaw);
  }

  public syncVehicleSeat(seatX: number, seatY: number, seatZ: number, vehicleYaw: number): void {
    this.x = seatX;
    this.groundY = seatY;
    this.y = seatY + NPC_BOTTOM_OFFSET;
    this.z = seatZ;
    this.yaw = vehicleYaw;
    this.mesh.root.visible = true;
    this.mesh.root.scale.set(0.92, 0.84, 0.92);
    this.mesh.root.position.set(seatX, seatY, seatZ);
    this.mesh.root.rotation.set(0, vehicleYaw, 0);
    this.body.setNextKinematicTranslation({ x: seatX, y: seatY + NPC_BOTTOM_OFFSET, z: seatZ });
    this.applySeatedPose();
  }

  public exitVehicleSeat(exitX: number, exitY: number, exitZ: number, yaw: number): void {
    this.assignedVehicleId = null;
    this.x = exitX;
    this.groundY = exitY;
    this.y = exitY + NPC_BOTTOM_OFFSET;
    this.z = exitZ;
    this.yaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.mesh.root.scale.setScalar(this.spec.appearance.heightScale);
    this.collider.setEnabled(true);
    this.state = this.isCompanion ? 'Following' : 'Idle';
    this.stateTimer = 1.0;
    this.body.setNextKinematicTranslation({ x: this.x, y: this.y, z: this.z });
    this.mesh.root.rotation.set(0, this.yaw, 0);
    this.syncVisualPosition();
  }

  public stepMovement(
    dt: number,
    goalX: number,
    goalZ: number,
    desiredSpeed: number,
    physics: PhysicsWorld,
    allNpcs: readonly NPCEntity[],
    playerX: number,
    playerZ: number,
    playerInVehicle: boolean,
    allowPlayerOverlap = false,
  ): { horizSpeed: number; stuck: boolean } {
    const dx = goalX - this.x;
    const dz = goalZ - this.z;
    const distToGoal = Math.hypot(dx, dz);

    let dirX = 0;
    let dirZ = 0;
    let targetSpeed = desiredSpeed;

    if (distToGoal > 0.25 && desiredSpeed > 0.05) {
      dirX = dx / distToGoal;
      dirZ = dz / distToGoal;

      // Skip expensive multi-whisker obstacle raycasts when far from player (>55m)
      const nearPlayerForWhiskers =
        Math.abs(playerX - this.x) < 55 && Math.abs(playerZ - this.z) < 55;
      if (nearPlayerForWhiskers) {
        const baseYaw = Math.atan2(-dirX, -dirZ);
        const rayY = this.feetY + 0.85;

        const centerHit = this.castWhisker(physics, rayY, baseYaw, 1.45);
        if (centerHit !== null && centerHit < 1.35) {
          const leftHit = this.castWhisker(physics, rayY, baseYaw + 0.65, 1.45);
          const rightHit = this.castWhisker(physics, rayY, baseYaw - 0.65, 1.45);
          const leftScore = leftHit ?? 1.55;
          const rightScore = rightHit ?? 1.55;
          const turnSign = leftScore >= rightScore ? 1 : -1;
          const steeredYaw = baseYaw + turnSign * (centerHit < 0.75 ? 1.15 : 0.72);
          dirX = -Math.sin(steeredYaw);
          dirZ = -Math.cos(steeredYaw);
        }
      }

      // Soft separation from nearby NPCs with fast AABB reject
      for (let i = 0; i < allNpcs.length; i++) {
        const other = allNpcs[i];
        if (other === this || !other.isAlive() || other.state === 'RidingVehicle') continue;
        const ox = this.x - other.x;
        if (ox > 1.05 || ox < -1.05) continue;
        const oz = this.z - other.z;
        if (oz > 1.05 || oz < -1.05) continue;
        const dSq = ox * ox + oz * oz;
        if (dSq > 0.0001 && dSq < 0.92) {
          const d = Math.sqrt(dSq);
          const push = (0.96 - d) * 1.4;
          dirX += (ox / d) * push;
          dirZ += (oz / d) * push;
        }
      }

      // Companion / NPC non-blocking spacing from on-foot player
      if (!playerInVehicle && !allowPlayerOverlap) {
        const px = this.x - playerX;
        const pz = this.z - playerZ;
        const pSq = px * px + pz * pz;
        if (pSq > 0.0001 && pSq < 1.35) {
          const pd = Math.sqrt(pSq);
          const push = (1.16 - pd) * 2.1;
          dirX += (px / pd) * push;
          dirZ += (pz / pd) * push;
        }
      }

      const norm = Math.hypot(dirX, dirZ);
      if (norm > 0.001) {
        dirX /= norm;
        dirZ /= norm;
      }
    } else {
      targetSpeed = 0;
    }

    const accel = this.hitReactTimer > 0.14 ? Math.min(1, dt * 3.2) : Math.min(1, dt * 11);
    this.vx = THREE.MathUtils.lerp(this.vx, dirX * targetSpeed, accel);
    this.vz = THREE.MathUtils.lerp(this.vz, dirZ * targetSpeed, accel);

    const stepX = this.vx * dt;
    const stepZ = this.vz * dt;
    const stepDist = Math.hypot(stepX, stepZ);

    let nextX = this.x;
    let nextZ = this.z;

    if (stepDist > 0.0005) {
      // Full-body capsule sweep against walls, cars, dumpsters, and fences (never thin center ray alone!)
      _rayOrigin.x = this.x;
      _rayOrigin.y = this.feetY + 0.96;
      _rayOrigin.z = this.z;
      _rayDir.x = stepX / stepDist;
      _rayDir.y = 0;
      _rayDir.z = stepZ / stepDist;
      const wallHit = physics.castCapsuleShape(
        _rayOrigin,
        _rayDir,
        0.4,
        NPC_CAPSULE_RADIUS,
        stepDist + 0.08,
        this.collider,
        undefined,
        true,
      );

      if (!wallHit || Math.abs(wallHit.normalY) > 0.55) {
        nextX += stepX;
        nextZ += stepZ;
      } else {
        // If overlapping at start (TOI ~ 0), push outward slightly along wall normal
        const nx = wallHit.normalX;
        const nz = wallHit.normalZ;
        const nLen = Math.hypot(nx, nz) || 1;
        const unitNx = nx / nLen;
        const unitNz = nz / nLen;
        if (wallHit.timeOfImpact < 0.01) {
          nextX += unitNx * Math.min(0.08, dt * 1.6);
          nextZ += unitNz * Math.min(0.08, dt * 1.6);
        }

        // Project intended displacement onto wall tangent so NPCs slide smoothly around corners/vehicles
        const dotN = stepX * unitNx + stepZ * unitNz;
        let slideX = stepX - dotN * unitNx;
        let slideZ = stepZ - dotN * unitNz;
        const slideLen = Math.hypot(slideX, slideZ);

        if (slideLen < stepDist * 0.25) {
          // Near-head-on hit: bias around obstacle in current strafe direction
          slideX = -unitNz * this.stuckStrafeDir * stepDist * 0.8;
          slideZ = unitNx * this.stuckStrafeDir * stepDist * 0.8;
        }
        const finalSlideLen = Math.hypot(slideX, slideZ);
        if (finalSlideLen > 0.0005) {
          _rayDir.x = slideX / finalSlideLen;
          _rayDir.y = 0;
          _rayDir.z = slideZ / finalSlideLen;
          const slideHit = physics.castCapsuleShape(
            _rayOrigin,
            _rayDir,
            0.4,
            NPC_CAPSULE_RADIUS,
            finalSlideLen + 0.05,
            this.collider,
            undefined,
            true,
          );
          if (!slideHit || Math.abs(slideHit.normalY) > 0.55) {
            nextX += slideX;
            nextZ += slideZ;
          } else {
            this.stuckStrafeDir *= -1;
            this.vx *= 0.25;
            this.vz *= 0.25;
          }
        }
      }
    }

    const bound = WORLD_HALF_EXTENT - 6;
    nextX = THREE.MathUtils.clamp(nextX, -bound, bound);
    nextZ = THREE.MathUtils.clamp(nextZ, -bound, bound);

    // Continuous ground sampling near player with ballistic gravity on step-offs/ledges
    this.groundRayCooldown -= dt;
    if (this.groundRayCooldown <= 0 || this.lastDistToPlayer < 26) {
      this.groundRayCooldown = this.lastDistToPlayer < 45 ? 0.04 : 0.1;
      _rayOrigin.x = nextX;
      _rayOrigin.y = this.feetY + 1.15;
      _rayOrigin.z = nextZ;
      _rayDir.x = 0;
      _rayDir.y = -1;
      _rayDir.z = 0;
      const groundHit = physics.castRay(_rayOrigin, _rayDir, 6.0, this.collider, undefined, true);
      if (groundHit) {
        const sampleY = _rayOrigin.y - groundHit.distance;
        const deltaUp = sampleY - this.groundY;
        if (deltaUp <= 0.36) {
          this.groundY = sampleY;
        } else {
          // Blocked by tall obstacle ledge — keep previous horizontal coordinates
          nextX = this.x;
          nextZ = this.z;
          this.vx *= 0.2;
          this.vz *= 0.2;
        }
      }
    }

    const curFeet = this.feetY;
    if (curFeet > this.groundY + 0.03) {
      this.vy = Math.max(-28, this.vy - 24 * dt);
      const nextFeet = Math.max(this.groundY, curFeet + this.vy * dt);
      if (nextFeet <= this.groundY + 0.005) {
        this.vy = 0;
      }
      this.y = nextFeet + NPC_BOTTOM_OFFSET;
    } else {
      this.vy = 0;
      const smoothY = curFeet + (this.groundY - curFeet) * Math.min(1, dt * 22);
      this.y = smoothY + NPC_BOTTOM_OFFSET;
    }

    this.x = nextX;
    this.z = nextZ;

    const horizSpeed = Math.hypot(this.vx, this.vz);
    if (horizSpeed > 0.25) {
      const targetYaw = Math.atan2(-this.vx, -this.vz);
      this.yaw = lerpAngle(this.yaw, targetYaw, 1 - Math.exp(-8.5 * dt));
    }

    // Track stuck progress over 1s windows
    let stuck = false;
    if (desiredSpeed > 0.5 && distToGoal > 2.2) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.2) {
        const moved = Math.hypot(this.x - this.lastCheckX, this.z - this.lastCheckZ);
        if (moved < 0.45) {
          stuck = true;
          this.stuckStrafeDir *= -1;
        }
        this.stuckTimer = 0;
        this.lastCheckX = this.x;
        this.lastCheckZ = this.z;
      }
    } else {
      this.stuckTimer = 0;
      this.lastCheckX = this.x;
      this.lastCheckZ = this.z;
    }

    this.body.setTranslation({ x: this.x, y: this.y, z: this.z }, true);
    this.body.setNextKinematicTranslation({ x: this.x, y: this.y, z: this.z });
    this.syncVisualPosition();
    return { horizSpeed, stuck };
  }

  /**
   * Resolves knockback momentum, mutual shoulder nudges, and gravity for idle/reacting NPCs.
   */
  public stepIdleSettle(dt: number, physics: PhysicsWorld): void {
    const damp = Math.exp(-8.5 * dt);
    this.vx *= damp;
    this.vz *= damp;
    const sp = Math.hypot(this.vx, this.vz);
    if (sp > 0.08) {
      this.displaceSafe(this.vx * dt, this.vz * dt, physics);
    } else {
      this.vx = 0;
      this.vz = 0;
    }

    if (this.feetY > this.groundY + 0.03) {
      this.vy = Math.max(-28, this.vy - 24 * dt);
      const nextFeet = Math.max(this.groundY, this.feetY + this.vy * dt);
      if (nextFeet <= this.groundY + 0.005) this.vy = 0;
      this.y = nextFeet + NPC_BOTTOM_OFFSET;
      this.body.setTranslation({ x: this.x, y: this.y, z: this.z }, true);
      this.body.setNextKinematicTranslation({ x: this.x, y: this.y, z: this.z });
    }
    this.syncVisualPosition();
  }

  /**
   * Moves an NPC safely along (dx, dz) while respecting static walls and ground boundaries.
   */
  public displaceSafe(dx: number, dz: number, physics: PhysicsWorld): void {
    const dist = Math.hypot(dx, dz);
    if (dist < 0.0005) return;
    _rayOrigin.x = this.x;
    _rayOrigin.y = this.feetY + 0.96;
    _rayOrigin.z = this.z;
    _rayDir.x = dx / dist;
    _rayDir.y = 0;
    _rayDir.z = dz / dist;
    const hit = physics.castCapsuleShape(
      _rayOrigin,
      _rayDir,
      0.4,
      NPC_CAPSULE_RADIUS,
      dist + 0.04,
      this.collider,
      undefined,
      true,
    );
    let moveX = dx;
    let moveZ = dz;
    if (hit && Math.abs(hit.normalY) <= 0.55) {
      const safeDist = Math.max(0, hit.timeOfImpact - 0.02);
      moveX = _rayDir.x * safeDist;
      moveZ = _rayDir.z * safeDist;
    }
    const bound = WORLD_HALF_EXTENT - 6;
    this.x = THREE.MathUtils.clamp(this.x + moveX, -bound, bound);
    this.z = THREE.MathUtils.clamp(this.z + moveZ, -bound, bound);
    _rayOrigin.x = this.x;
    _rayOrigin.y = this.feetY + 1.15;
    _rayOrigin.z = this.z;
    _rayDir.x = 0;
    _rayDir.y = -1;
    _rayDir.z = 0;
    const gHit = physics.castRay(_rayOrigin, _rayDir, 6.0, this.collider, undefined, true);
    if (gHit) {
      const sampleY = _rayOrigin.y - gHit.distance;
      if (sampleY - this.groundY <= 0.4) {
        this.groundY = sampleY;
        if (this.feetY < this.groundY) {
          this.y = this.groundY + NPC_BOTTOM_OFFSET;
          this.vy = 0;
        }
      }
    }
    this.body.setTranslation({ x: this.x, y: this.y, z: this.z }, true);
    this.body.setNextKinematicTranslation({ x: this.x, y: this.y, z: this.z });
    this.syncVisualPosition();
  }

  private castWhisker(physics: PhysicsWorld, rayY: number, yawAngle: number, dist: number): number | null {
    _rayOrigin.x = this.x;
    _rayOrigin.y = rayY;
    _rayOrigin.z = this.z;
    _rayDir.x = -Math.sin(yawAngle);
    _rayDir.y = 0;
    _rayDir.z = -Math.cos(yawAngle);
    const hit = physics.castRay(_rayOrigin, _rayDir, dist, this.collider, undefined, true);
    return hit ? hit.distance : null;
  }

  public syncVisualPosition(): void {
    this.mesh.root.position.set(this.x, this.feetY, this.z);
    if (this.state !== 'Incapacitated' || this.mesh.skeletal) {
      this.mesh.root.rotation.set(0, this.yaw, 0);
    }
  }

  public updateVisualLod(distToPlayer: number): void {
    this.lastDistToPlayer = distToPlayer;
    this.mesh.setDetailLod(distToPlayer);
  }

  public updateVisualAnimation(dt: number, horizSpeed: number): void {
    if (this.barkTimer > 0) {
      this.barkTimer = Math.max(0, this.barkTimer - dt);
      if (this.barkTimer === 0) this.barkText = null;
    }
    if (this.punchCooldown > 0) this.punchCooldown = Math.max(0, this.punchCooldown - dt);
    if (this.punchAnimTimer > 0) this.punchAnimTimer = Math.max(0, this.punchAnimTimer - dt);
    if (this.hitReactTimer > 0) this.hitReactTimer = Math.max(0, this.hitReactTimer - dt);

    const m = this.mesh;

    // Drive skeletal AnimationMixer for core story characters & skeletal rigs cleanly
    if (m.skeletal) {
      const sk = m.skeletal;
      if (this.state === 'RidingVehicle') {
        sk.setPostMixerHook(null);
        sk.setUpperBodyLayer(null, 0, 0.06);
        sk.setExpression('neutral');
        sk.playLocomotion('sit', 0.08, 1.0);
        sk.updateMixer(dt);
        return;
      }
      if (this.getupTimer > 0) {
        sk.setPostMixerHook(null);
        sk.setUpperBodyLayer(null, 0, 0.06);
        sk.playLocomotion('idle', 0.12, 1.0);
        sk.updateMixer(dt);
        return;
      }
      if (this.state === 'Incapacitated') {
        sk.setExpression('surprised');
        if (this.ragdollActive) {
          sk.playLocomotion('idle', 0.08, 1.0);
        } else {
          sk.setPostMixerHook(null);
          sk.playLocomotion('death', 0.1, 1.0);
        }
        sk.updateMixer(dt);
        return;
      }
      if (this.npcBlockTimer > 0) {
        this.npcBlockTimer = Math.max(0, this.npcBlockTimer - dt);
        this.npcBlocking = this.npcBlockTimer > 0;
      } else {
        this.npcBlocking = false;
      }
      sk.setUpperBodyLayer(this.npcBlocking ? 'combat_block' : null, this.npcBlocking ? 1.0 : 0, 0.08);
      if (this.state === 'Sitting') {
        sk.setExpression('happy');
        sk.playLocomotion('sit', 0.16, 1.0);
        sk.updateMixer(dt);
        return;
      }
      if (this.state === 'Dancing') {
        sk.setExpression('happy');
        sk.playLocomotion('dance', 0.16, 1.0);
        sk.updateMixer(dt);
        return;
      }
      if (this.state === 'WorkingOut') {
        sk.setExpression('angry');
        sk.playLocomotion('weights', 0.16, 1.0);
        sk.updateMixer(dt);
        return;
      }
      if (m.cigaretteSmokeTip) {
        const pulse = 0.8 + 0.35 * Math.sin(performance.now() * 0.008 + this.idleSeed);
        m.cigaretteSmokeTip.scale.setScalar(pulse);
      }
      if (this.punchAnimTimer > 0.24) {
        sk.triggerAction(this.meleeActionClip, { blendIn: 0.04, blendOut: 0.12 });
      }
      if (this.hitReactTimer > 0.28) {
        sk.setExpression('surprised');
      }
      if (horizSpeed > 0.3) {
        const isRun = horizSpeed > 3.35 || this.state === 'Fleeing' || (this.state === 'Combat' && horizSpeed > 2.8);
        sk.setExpression(this.state === 'Fleeing' ? 'surprised' : this.state === 'Combat' ? 'angry' : 'neutral');
        const clip: SkeletalClipName = isRun ? 'run_fwd' : this.walkClipVariant;
        const nominal = CLIP_NOMINAL_SPEEDS[clip] ?? (isRun ? 5.35 : 2.35);
        const ts = THREE.MathUtils.clamp(horizSpeed / nominal, 0.55, 1.45);
        sk.playLocomotion(clip, 0.16, ts);
      } else {
        const idleClip: SkeletalClipName =
          this.spec.specialId === 'sajjad'
            ? 'npc_sajjad_flex'
            : this.spec.specialId === 'amir'
              ? 'npc_amir_idle'
              : this.spec.specialId === 'mersad'
                ? 'npc_mersad_idle'
                : this.idleClipVariant;
        sk.setExpression(this.state === 'Reacting' ? 'confused' : this.state === 'Talking' ? 'happy' : 'neutral');
        sk.playLocomotion(idleClip, 0.22, 1.0);
      }
      if (this.lastDistToPlayer < 26) {
        sk.updateMixer(dt);
        this.mixerAccumDt = 0;
      } else {
        this.mixerAccumDt += dt;
        const interval = this.lastDistToPlayer < 48 ? 0.05 : 0.12;
        if (this.mixerAccumDt >= interval) {
          sk.updateMixer(Math.min(0.18, this.mixerAccumDt));
          this.mixerAccumDt = 0;
        }
      }
      return;
    }

    if (this.state === 'RidingVehicle') {
      m.setExpression('neutral');
      this.applySeatedPose();
      return;
    }

    if (this.state === 'Sitting') {
      m.setExpression('happy');
      m.hips.position.y = 0.56;
      m.torsoPivot.rotation.set(-0.04, Math.sin(performance.now() * 0.001 + this.idleSeed) * 0.04, 0);
      m.headPivot.rotation.set(0.02, Math.sin(performance.now() * 0.0014 + this.idleSeed) * 0.16, 0);
      m.leftLegPivot.rotation.set(1.38, 0, 0);
      m.rightLegPivot.rotation.set(1.38, 0, 0);
      m.leftShinPivot.rotation.set(-1.35, 0, 0);
      m.rightShinPivot.rotation.set(-1.35, 0, 0);
      m.leftArmPivot.rotation.set(0.32, 0, -0.09);
      m.rightArmPivot.rotation.set(0.32, 0, 0.09);
      m.leftForearmPivot.rotation.set(0.72, 0, 0);
      m.rightForearmPivot.rotation.set(0.72, 0, 0);
      return;
    }

    if (this.state === 'Dancing') {
      const tDance = performance.now() * 0.0052 + this.idleSeed;
      const beat = Math.sin(tDance);
      m.setExpression('happy');
      m.hips.position.y = 0.88 + Math.abs(beat) * 0.04;
      m.hips.rotation.y = beat * 0.14;
      m.torsoPivot.rotation.set(-0.03, -beat * 0.16, Math.cos(tDance * 0.5) * 0.05);
      m.headPivot.rotation.set(beat * 0.07, Math.sin(tDance * 0.45) * 0.2, 0);
      m.leftArmPivot.rotation.set(0.42 + beat * 0.38, 0, -0.25);
      m.rightArmPivot.rotation.set(0.42 - beat * 0.38, 0, 0.25);
      m.leftForearmPivot.rotation.set(0.95, 0, 0.18);
      m.rightForearmPivot.rotation.set(0.95, 0, -0.18);
      return;
    }

    if (this.state === 'WorkingOut') {
      const curl = 0.5 + 0.5 * Math.sin(performance.now() * 0.0034 + this.idleSeed);
      m.setExpression('angry');
      m.hips.position.y = 0.88 - curl * 0.025;
      m.leftArmPivot.rotation.set(0.22 + curl * 0.3, 0, -0.18);
      m.rightArmPivot.rotation.set(0.22 + curl * 0.3, 0, 0.18);
      m.leftForearmPivot.rotation.set(0.35 + curl * 1.35, 0, 0);
      m.rightForearmPivot.rotation.set(0.35 + curl * 1.35, 0, 0);
      return;
    }

    if (this.state === 'Incapacitated') {
      m.setExpression('surprised');
      this.mesh.root.position.set(this.x, this.groundY + 0.16, this.z);
      this.mesh.root.rotation.set(-Math.PI * 0.48, this.yaw, 0);
      m.leftArmPivot.rotation.set(0, 0, -0.4);
      m.rightArmPivot.rotation.set(0, 0, 0.4);
      return;
    }

    // Keep cigarette ember pulsing subtly for Amir
    if (m.cigaretteSmokeTip) {
      const pulse = 0.8 + 0.35 * Math.sin(performance.now() * 0.008 + this.idleSeed);
      m.cigaretteSmokeTip.scale.setScalar(pulse);
    }

    // Punch override
    if (this.punchAnimTimer > 0) {
      m.setExpression('angry');
      const p = 1 - this.punchAnimTimer / 0.28;
      const thrust = Math.sin(p * Math.PI);
      m.hips.rotation.set(0, 0.14 * thrust, 0);
      m.torsoPivot.rotation.set(-0.16 * thrust, -0.48 * thrust, 0);
      m.rightArmPivot.rotation.set(1.68 * thrust, 0, 0.12);
      m.rightForearmPivot.rotation.set(0.18, 0, 0);
      m.leftArmPivot.rotation.set(0.54, 0, -0.16);
      m.leftForearmPivot.rotation.set(0.95, 0, 0);
      return;
    }

    if (horizSpeed > 0.35) {
      const isRun = horizSpeed > 3.6;
      if (this.state === 'Fleeing') m.setExpression('surprised');
      else if (this.state === 'Combat') m.setExpression('angry');
      else m.setExpression('neutral');

      const strideFreq = isRun ? 10.6 : 7.4;
      const amp = isRun ? 0.78 : 0.48;
      this.walkPhase += dt * strideFreq * (horizSpeed / (isRun ? 6.5 : 2.6));
      const s = Math.sin(this.walkPhase);

      m.hips.position.y = 0.88 + Math.abs(Math.cos(this.walkPhase)) * (isRun ? 0.052 : 0.028);
      m.hips.rotation.set(0, -s * (isRun ? 0.07 : 0.04), s * 0.02);
      m.torsoPivot.rotation.set(isRun ? -0.18 : -0.05, s * (isRun ? 0.14 : 0.06), 0);
      m.headPivot.rotation.set(-m.torsoPivot.rotation.x * 0.55, -s * 0.03, 0);

      m.leftLegPivot.rotation.set(s * amp, 0, 0);
      m.rightLegPivot.rotation.set(-s * amp, 0, 0);
      m.leftShinPivot.rotation.set(Math.min(0, -Math.max(0, -s) * 0.85 - 0.06), 0, 0);
      m.rightShinPivot.rotation.set(Math.min(0, -Math.max(0, s) * 0.85 - 0.06), 0, 0);

      // Keep Amir's cigarette arm slightly cooler even while walking
      const rightSwingScale = this.spec.specialId === 'amir' ? 0.42 : 0.85;
      m.leftArmPivot.rotation.set(-s * amp * 0.85, 0, -0.07);
      m.rightArmPivot.rotation.set(s * amp * rightSwingScale, 0, 0.07);
      m.leftForearmPivot.rotation.set(isRun ? 0.94 : 0.34, 0, 0);
      m.rightForearmPivot.rotation.set(
        this.spec.specialId === 'amir' ? 0.82 : isRun ? 0.94 : 0.34,
        0,
        0,
      );
      return;
    }

    // Idle / Reacting / Talking / Signature Character Body Language
    const t = performance.now() * 0.001 + this.idleSeed;
    m.hips.position.y = THREE.MathUtils.lerp(m.hips.position.y, 0.88 + Math.sin(t * 2) * 0.01, dt * 10);
    m.hips.rotation.set(0, THREE.MathUtils.lerp(m.hips.rotation.y, 0, dt * 8), THREE.MathUtils.lerp(m.hips.rotation.z, 0, dt * 8));
    m.leftLegPivot.rotation.set(0.04, 0, 0);
    m.rightLegPivot.rotation.set(-0.04, 0, 0);
    m.leftShinPivot.rotation.set(-0.04, 0, 0);
    m.rightShinPivot.rotation.set(-0.04, 0, 0);

    if (this.state === 'Talking') {
      const g = Math.sin(t * 4.2);
      if (this.spec.specialId === 'sajjad') {
        m.setExpression('happy');
        m.torsoPivot.rotation.set(0.04, g * 0.08, 0);
        m.headPivot.rotation.set(-0.04, Math.cos(t * 1.9) * 0.1, 0);
        m.leftArmPivot.rotation.set(0.32, 0, -0.42);
        m.rightArmPivot.rotation.set(0.45 + g * 0.14, 0, 0.68);
        m.leftForearmPivot.rotation.set(1.18, 0, 0);
        m.rightForearmPivot.rotation.set(1.38 - g * 0.14, 0, 0);
        return;
      }
      if (this.spec.specialId === 'mersad') {
        m.setExpression(Math.sin(t * 1.2) > 0.25 ? 'happy' : 'confused');
        m.torsoPivot.rotation.set(-0.03, g * 0.14, Math.cos(t * 2.5) * 0.04);
        m.headPivot.rotation.set(Math.sin(t * 3.4) * 0.08, Math.cos(t * 2.7) * 0.14, 0);
        m.leftArmPivot.rotation.set(0.42 + g * 0.24, 0, -0.22);
        m.rightArmPivot.rotation.set(0.48 - g * 0.24, 0, 0.22);
        m.leftForearmPivot.rotation.set(0.92 + g * 0.22, 0, 0);
        m.rightForearmPivot.rotation.set(0.98 - g * 0.22, 0, 0);
        return;
      }
      if (this.spec.specialId === 'amir') {
        m.setExpression('neutral');
        m.hips.rotation.y = -0.06;
        m.torsoPivot.rotation.set(0.02, 0.08 + g * 0.05, 0);
        m.headPivot.rotation.set(Math.sin(t * 2.4) * 0.04, Math.cos(t * 1.7) * 0.09, 0);
        m.leftArmPivot.rotation.set(0.32 + g * 0.16, 0, -0.1);
        m.leftForearmPivot.rotation.set(0.84 + g * 0.15, 0, 0);
        m.rightArmPivot.rotation.set(0.24, 0, 0.09);
        m.rightForearmPivot.rotation.set(0.76, 0, 0);
        return;
      }
      m.setExpression(this.memory.attackedByPlayer || this.memory.witnessedTrouble ? 'confused' : 'happy');
      m.torsoPivot.rotation.set(-0.02, g * 0.08, 0);
      m.headPivot.rotation.set(Math.sin(t * 3.1) * 0.06, Math.cos(t * 2.2) * 0.08, 0);
      m.leftArmPivot.rotation.set(0.28 + g * 0.16, 0, -0.09);
      m.rightArmPivot.rotation.set(0.32 - g * 0.18, 0, 0.09);
      m.leftForearmPivot.rotation.set(0.75 + g * 0.15, 0, 0);
      m.rightForearmPivot.rotation.set(0.85 - g * 0.15, 0, 0);
      return;
    }

    if (this.state === 'Reacting') {
      const tough = this.spec.personality === 'bold' || this.spec.personality === 'street' || this.spec.personality === 'gym';
      m.setExpression(tough ? 'angry' : 'confused');
      const g = Math.sin(t * 6.0);
      m.torsoPivot.rotation.set(tough ? -0.05 : 0.03, g * 0.09, 0);
      m.headPivot.rotation.set(-0.04, Math.cos(t * 4.0) * 0.18, 0);
      m.leftArmPivot.rotation.set(0.55, 0, -0.24);
      m.rightArmPivot.rotation.set(tough ? 0.85 + g * 0.2 : 0.55, 0, 0.24);
      m.leftForearmPivot.rotation.set(0.95, 0, 0);
      m.rightForearmPivot.rotation.set(0.95, 0, 0);
      return;
    }

    if (this.spec.specialId === 'sajjad') {
      // Constant overconfident bodybuilder flexing cycles with mirror bicep check!
      const poseCycle = Math.floor((t * 0.34) % 3);
      if (poseCycle === 0) {
        // Front double-bicep pose: forearms curled up toward ears!
        m.setExpression('angry');
        m.hips.rotation.y = 0.04;
        m.torsoPivot.rotation.set(0.06, Math.sin(t * 1.6) * 0.06, 0);
        m.headPivot.rotation.set(-0.05, Math.sin(t * 1.1) * 0.14, 0);
        m.leftArmPivot.rotation.set(0.24, 0, -1.42);
        m.rightArmPivot.rotation.set(0.24, 0, 1.42);
        m.leftForearmPivot.rotation.set(0.26, 0, -1.72);
        m.rightForearmPivot.rotation.set(0.26, 0, 1.72);
      } else if (poseCycle === 1) {
        // Side-chest / lats spread bounce
        m.setExpression('happy');
        const breath = 0.045 * Math.sin(t * 3.5);
        m.hips.rotation.y = -0.08;
        m.torsoPivot.rotation.set(0.05, 0.3, 0);
        m.headPivot.rotation.set(-0.03, -0.28, 0);
        m.leftArmPivot.rotation.set(0.45 + breath, 0, -0.52);
        m.rightArmPivot.rotation.set(0.62 - breath, 0, 0.52);
        m.leftForearmPivot.rotation.set(1.26, 0, -0.35);
        m.rightForearmPivot.rotation.set(1.44, 0, 0.35);
      } else {
        // One-arm flex while admiring his own right bicep!
        m.setExpression('happy');
        m.hips.rotation.y = 0.1;
        m.torsoPivot.rotation.set(0.05, -0.22, 0);
        m.headPivot.rotation.set(-0.06, -0.46, 0.06);
        m.leftArmPivot.rotation.set(-0.08, 0, -0.22);
        m.rightArmPivot.rotation.set(0.26, 0, 1.44);
        m.leftForearmPivot.rotation.set(0.32, 0, 0);
        m.rightForearmPivot.rotation.set(0.28, 0, 1.72 + Math.sin(t * 5) * 0.08);
      }
      return;
    }

    if (this.spec.specialId === 'amir') {
      // Relaxed 2006 street swagger + periodic drag from cigarette
      const smokePhase = (t * 0.24) % 1;
      const puffing = smokePhase < 0.34 ? Math.sin((smokePhase / 0.34) * Math.PI) : 0;
      m.setExpression(puffing > 0.35 ? 'neutral' : 'happy');
      m.hips.rotation.y = -0.08;
      m.torsoPivot.rotation.set(0.02, 0.06 + Math.sin(t * 0.9) * 0.04, 0);
      m.headPivot.rotation.set(0.04 * puffing, Math.sin(t * 0.7) * 0.15, 0);
      m.leftArmPivot.rotation.set(-0.08, 0, -0.08);
      m.leftForearmPivot.rotation.set(0.32, 0, 0);
      m.rightArmPivot.rotation.set(0.24 + puffing * 0.72, 0, 0.08);
      m.rightForearmPivot.rotation.set(0.58 + puffing * 1.15, 0, 0);
      return;
    }

    if (this.spec.specialId === 'mersad') {
      // Restless club-kid energy, bopping + disoriented double-takes
      const beat = Math.sin(t * 4.4);
      const lookCycle = Math.sin(t * 1.1);
      m.setExpression(lookCycle > 0.35 ? 'confused' : 'happy');
      m.hips.position.y = 0.88 + Math.abs(beat) * 0.024;
      m.torsoPivot.rotation.set(-0.02, beat * 0.1, Math.cos(t * 2.2) * 0.035);
      m.headPivot.rotation.set(beat * 0.07, Math.sin(t * 1.9) * 0.32, Math.cos(t * 1.4) * 0.06);
      m.leftArmPivot.rotation.set(0.18 + beat * 0.15, 0, -0.14);
      m.rightArmPivot.rotation.set(0.24 - beat * 0.16, 0, 0.14);
      m.leftForearmPivot.rotation.set(0.62, 0, 0);
      m.rightForearmPivot.rotation.set(0.66, 0, 0);
      return;
    }

    // Generic natural adult pedestrian idle breathing + relaxed look-around
    const lookAngle = Math.sin(t * 0.72) * 0.14 + Math.sin(t * 0.31) * 0.08;
    m.setExpression(this.spec.role === 'police' ? 'angry' : 'neutral');
    m.torsoPivot.rotation.set(0.01 + Math.sin(t * 1.8) * 0.01, Math.sin(t * 0.65) * 0.04, 0);
    m.headPivot.rotation.set(Math.sin(t * 0.5) * 0.03, lookAngle, 0);
    m.leftArmPivot.rotation.set(-0.05, 0, -0.07);
    m.rightArmPivot.rotation.set(0.05, 0, 0.07);
    m.leftForearmPivot.rotation.set(0.2, 0, 0);
    m.rightForearmPivot.rotation.set(0.22, 0, 0);
  }

  private applySeatedPose(): void {
    const m = this.mesh;
    m.hips.position.y = 0.24;
    m.torsoPivot.rotation.set(-0.04, 0, 0);
    m.headPivot.rotation.set(0, Math.sin(performance.now() * 0.0012 + this.idleSeed) * 0.1, 0);
    // Seated thighs forward (-Z), shins bent down
    m.leftLegPivot.rotation.set(1.38, 0, 0);
    m.rightLegPivot.rotation.set(1.38, 0, 0);
    m.leftShinPivot.rotation.set(-1.32, 0, 0);
    m.rightShinPivot.rotation.set(-1.32, 0, 0);
    m.leftArmPivot.rotation.set(0.45, 0, -0.1);
    m.rightArmPivot.rotation.set(0.45, 0, 0.1);
    m.leftForearmPivot.rotation.set(0.75, 0, 0);
    m.rightForearmPivot.rotation.set(0.75, 0, 0);
  }

  public dispose(scene: THREE.Scene, physics: PhysicsWorld): void {
    this.mesh.skeletal?.setPostMixerHook(null);
    scene.remove(this.mesh.root);
    this.mesh.dispose();
    physics.removeRigidBody(this.body, this.collider.handle);
  }
}
