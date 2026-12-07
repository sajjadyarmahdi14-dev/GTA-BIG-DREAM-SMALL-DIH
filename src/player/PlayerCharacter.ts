import * as THREE from 'three';
import { CharacterLibrary } from '../characters/CharacterGeometryLib.ts';
import {
  CLIP_NOMINAL_SPEEDS,
  type SkeletalClipName,
} from '../characters/CharacterAnimationClips.ts';
import {
  type SkeletalHumanoidRig,
  SkeletalRigBuilder,
} from '../characters/SkeletalRigBuilder.ts';
import type { MovementState } from '../core/Types.ts';
import { PLAYER_VISUAL_SPEC } from '../npcs/NPCVisualProfiles.ts';

export type PlayerActivityAnim = 'none' | 'sit' | 'dance' | 'weights' | 'bag' | 'pullup';

export class PlayerCharacter {
  public readonly root: THREE.Group;
  public readonly weaponMount: THREE.Group;

  private lib = new CharacterLibrary();
  private skeletalBuilder: SkeletalRigBuilder;
  private rig: SkeletalHumanoidRig;

  private activityAnim: PlayerActivityAnim = 'none';
  private activityTimer = 0;
  private landTimer = 0;
  private jumpTriggerTimer = 0;
  private prevHalfCycle = -1;
  private aimingWeapon: 'pistol' | 'smg' | null = null;
  private isAiming = false;
  private blocking = false;
  private reloadTimer = 0;
  private meleeStep = 0;
  private leanZ = 0;
  private landSquashStrength = 0;
  private landSquashDuration = 0.24;
  private deadState = false;

  constructor() {
    this.skeletalBuilder = new SkeletalRigBuilder(this.lib);
    this.rig = this.skeletalBuilder.build(PLAYER_VISUAL_SPEC);
    this.root = this.rig.root;
    this.weaponMount = this.rig.weaponMount;
  }

  public triggerJump(): void {
    if (this.deadState) return;
    this.jumpTriggerTimer = 0.28;
    this.landTimer = 0;
    this.rig.playLocomotion('jump_launch', 0.07, 1.0);
  }

  public triggerLandSquash(strength: number): void {
    if (this.deadState) return;
    const clamped = THREE.MathUtils.clamp(strength, 0.2, 1.0);
    this.landSquashDuration = Math.min(0.28, 0.16 + clamped * 0.12);
    this.landTimer = this.landSquashDuration;
    this.landSquashStrength = clamped;
    this.rig.triggerAction('land_recover', { blendIn: 0.04, blendOut: 0.14, timeScale: 1.08 });
  }

  public triggerPunch(weaponKind: 'fists' | 'bat' = 'fists'): void {
    if (weaponKind === 'bat') {
      this.triggerMeleeAttack('bat');
      return;
    }
    this.meleeStep = (this.meleeStep + 1) % 2;
    this.triggerMeleeAttack(this.meleeStep === 0 ? 'jab' : 'hook');
  }

  public triggerMeleeAttack(
    kind: 'jab' | 'cross' | 'hook' | 'uppercut' | 'body' | 'kick_l' | 'kick_r' | 'bat' | 'throw',
  ): void {
    if (this.deadState) return;
    const clipMap: Record<typeof kind, SkeletalClipName> = {
      jab: 'melee_jab',
      cross: 'melee_cross',
      hook: 'melee_hook',
      uppercut: 'melee_uppercut',
      body: 'melee_body',
      kick_l: 'melee_kick_l',
      kick_r: 'melee_kick_r',
      bat: 'melee_bat',
      throw: 'melee_throw',
    };
    const scale = kind === 'jab' ? 1.12 : kind === 'kick_l' || kind === 'kick_r' ? 1.06 : 1.04;
    this.rig.triggerAction(clipMap[kind], { blendIn: 0.04, blendOut: 0.14, timeScale: scale });
  }

  public triggerDodge(dir: 'left' | 'right' | 'back'): void {
    if (this.deadState) return;
    const clip: SkeletalClipName =
      dir === 'left' ? 'combat_dodge_l' : dir === 'right' ? 'combat_dodge_r' : 'combat_dodge_back';
    this.rig.triggerAction(clip, { blendIn: 0.03, blendOut: 0.12, timeScale: 1.06 });
  }

  public setBlockState(blocking: boolean): void {
    this.blocking = blocking;
  }

  public triggerHitReact(zone: 'head' | 'torso' | 'heavy' = 'torso'): void {
    if (this.deadState) return;
    this.rig.setExpression('surprised');
    const clip: SkeletalClipName =
      zone === 'head' ? 'hit_react_head' : zone === 'heavy' ? 'hit_react_heavy' : 'hit_react_torso';
    this.rig.triggerAction(clip, { blendIn: 0.04, blendOut: 0.14, timeScale: 1.02 });
  }

  public triggerDeath(): void {
    this.deadState = true;
    this.activityAnim = 'none';
    this.isAiming = false;
    this.blocking = false;
    this.rig.setUpperBodyLayer(null, 0, 0.06);
    this.rig.setExpression('surprised');
    this.rig.playLocomotion('death', 0.1, 1.0);
  }

  public triggerRevive(): void {
    this.deadState = false;
    this.blocking = false;
    this.landTimer = 0;
    this.jumpTriggerTimer = 0;
    this.reloadTimer = 0;
    this.rig.setExpression('neutral');
    this.rig.playLocomotion('idle', 0.05, 1.0);
  }

  public triggerWeaponFire(): void {
    if (this.deadState) return;
    this.rig.triggerAction('fire_recoil', { blendIn: 0.02, blendOut: 0.09, timeScale: 1.1 });
  }

  public triggerReload(durationSec = 0.95): void {
    if (this.deadState) return;
    this.reloadTimer = durationSec;
    this.rig.triggerAction('reload_gun', {
      blendIn: 0.08,
      blendOut: 0.14,
      timeScale: 0.95 / Math.max(0.4, durationSec),
    });
  }

  public setAimState(aiming: boolean, gunKind: 'pistol' | 'smg' | null): void {
    this.isAiming = aiming;
    this.aimingWeapon = gunKind;
  }

  public setActivityAnimation(kind: PlayerActivityAnim, durationSec = 0): void {
    this.activityAnim = kind;
    this.activityTimer = durationSec;
  }

  public getActivityAnimation(): PlayerActivityAnim {
    return this.activityAnim;
  }

  /**
   * Drives full skeletal locomotion, upper-body weapon layers, facial expressions, and footstep contacts.
   */
  public update(
    dt: number,
    horizontalSpeed: number,
    verticalVel: number,
    state: MovementState,
    turnRateRadSec = 0,
  ): boolean {
    this.jumpTriggerTimer = Math.max(0, this.jumpTriggerTimer - dt);
    this.landTimer = Math.max(0, this.landTimer - dt);
    this.reloadTimer = Math.max(0, this.reloadTimer - dt);

    if (this.activityTimer > 0) {
      this.activityTimer = Math.max(0, this.activityTimer - dt);
      if (this.activityTimer === 0 && this.activityAnim !== 'sit' && this.activityAnim !== 'dance') {
        this.activityAnim = 'none';
      }
    }

    if (this.deadState || state === 'DEAD') {
      this.rig.setUpperBodyLayer(null, 0, 0.08);
      this.rig.updateMixer(dt);
      return false;
    }

    // Activity states (sitting, club dancing, gym lifts/bag/pullups)
    if (
      this.activityAnim !== 'none' &&
      horizontalSpeed < 0.35 &&
      state !== 'JUMP' &&
      state !== 'FALL'
    ) {
      this.rig.setUpperBodyLayer(null, 0, 0.08);
      this.rig.setExpression(
        this.activityAnim === 'weights' || this.activityAnim === 'bag' || this.activityAnim === 'pullup'
          ? 'angry'
          : 'happy',
      );
      this.rig.playLocomotion(this.activityAnim, 0.16, 1.0);
      this.rig.updateMixer(dt);
      return false;
    }

    // Upper-body Guard / Aim Layer seamlessly layered atop lower-body locomotion
    if (this.blocking && this.reloadTimer <= 0 && state !== 'SPRINT' && state !== 'FALL' && state !== 'JUMP') {
      this.rig.setUpperBodyLayer('combat_block', 1.0, 0.08);
    } else if (
      this.aimingWeapon &&
      this.isAiming &&
      this.reloadTimer <= 0 &&
      state !== 'SPRINT' &&
      state !== 'FALL' &&
      state !== 'JUMP'
    ) {
      const upperClip: SkeletalClipName = this.aimingWeapon === 'smg' ? 'aim_smg' : 'aim_pistol';
      this.rig.setUpperBodyLayer(upperClip, 1.0, 0.1);
    } else if (this.aimingWeapon && this.reloadTimer <= 0 && state === 'IDLE') {
      // Relaxed ready stance when holding firearm stationary
      const upperClip: SkeletalClipName = this.aimingWeapon === 'smg' ? 'aim_smg' : 'aim_pistol';
      this.rig.setUpperBodyLayer(upperClip, 0.3, 0.16);
    } else {
      this.rig.setUpperBodyLayer(null, 0, 0.12);
    }

    // Select skeletal locomotion state with smooth blend tree + zero-foot-sliding speed scaling
    let stepped = false;
    let isCyclicGait = false;
    let targetLeanZ = 0;

    if (state === 'JUMP' || state === 'FALL') {
      this.rig.setExpression(verticalVel < -11 ? 'surprised' : 'neutral');
      if (this.jumpTriggerTimer > 0 || verticalVel > 2.2) {
        this.rig.playLocomotion('jump_launch', 0.08, 1.0);
      } else {
        this.rig.playLocomotion('fall_loop', 0.18, 1.0);
      }
      this.prevHalfCycle = -1;
    } else if (state === 'LAND') {
      this.rig.setExpression('neutral');
      if (horizontalSpeed > 0.85) {
        const nomRun = CLIP_NOMINAL_SPEEDS.run_fwd ?? 4.56;
        const ts = THREE.MathUtils.clamp(horizontalSpeed / nomRun, 0.6, 1.35);
        this.rig.playLocomotion('run_fwd', 0.1, ts, { clip: 'walk_fwd', weight: Math.max(0, 1 - horizontalSpeed / 4.2) });
      } else {
        this.rig.playLocomotion('land_recover', 0.07, 1.05);
      }
      this.prevHalfCycle = -1;
    } else if (state === 'SPRINT') {
      this.rig.setExpression('angry');
      const nom = CLIP_NOMINAL_SPEEDS.sprint_fwd ?? 7.35;
      const ts = THREE.MathUtils.clamp(horizontalSpeed / nom, 0.72, 1.35);
      const sec = horizontalSpeed < 7.2 ? { clip: 'run_fwd' as SkeletalClipName, weight: (7.2 - horizontalSpeed) / 1.4 } : null;
      this.rig.playLocomotion('sprint_fwd', 0.14, ts, sec);
      targetLeanZ = THREE.MathUtils.clamp(-turnRateRadSec * 0.042, -0.15, 0.15);
      isCyclicGait = true;
    } else if (state === 'RUN') {
      this.rig.setExpression('neutral');
      const nom = CLIP_NOMINAL_SPEEDS.run_fwd ?? 4.56;
      const ts = THREE.MathUtils.clamp(horizontalSpeed / nom, 0.65, 1.35);
      const sec =
        horizontalSpeed < 3.9
          ? { clip: 'walk_fwd' as SkeletalClipName, weight: THREE.MathUtils.clamp((3.9 - horizontalSpeed) / 1.6, 0, 0.85) }
          : horizontalSpeed > 6.2
            ? { clip: 'sprint_fwd' as SkeletalClipName, weight: THREE.MathUtils.clamp((horizontalSpeed - 6.2) / 1.8, 0, 0.85) }
            : null;
      this.rig.playLocomotion('run_fwd', 0.14, ts, sec);
      targetLeanZ = THREE.MathUtils.clamp(-turnRateRadSec * 0.032, -0.11, 0.11);
      isCyclicGait = true;
    } else if (state === 'WALK') {
      this.rig.setExpression('neutral');
      const nom = CLIP_NOMINAL_SPEEDS.walk_fwd ?? 2.09;
      const ts = THREE.MathUtils.clamp(horizontalSpeed / nom, 0.45, 1.35);
      const sec =
        horizontalSpeed > 2.8
          ? { clip: 'run_fwd' as SkeletalClipName, weight: THREE.MathUtils.clamp((horizontalSpeed - 2.8) / 1.4, 0, 0.8) }
          : null;
      this.rig.playLocomotion('walk_fwd', 0.13, ts, sec);
      targetLeanZ = THREE.MathUtils.clamp(-turnRateRadSec * 0.022, -0.075, 0.075);
      isCyclicGait = true;
    } else if (state === 'WALK_BACK') {
      this.rig.setExpression('neutral');
      const ts = THREE.MathUtils.clamp(horizontalSpeed / (CLIP_NOMINAL_SPEEDS.walk_back ?? 1.68), 0.5, 1.4);
      this.rig.playLocomotion('walk_back', 0.13, ts);
      isCyclicGait = true;
    } else if (state === 'STRAFE_L' || state === 'STRAFE_R') {
      this.rig.setExpression('neutral');
      const clip: SkeletalClipName = state === 'STRAFE_L' ? 'strafe_left' : 'strafe_right';
      const ts = THREE.MathUtils.clamp(horizontalSpeed / (CLIP_NOMINAL_SPEEDS[clip] ?? 2.02), 0.5, 1.4);
      this.rig.playLocomotion(clip, 0.12, ts);
      isCyclicGait = true;
    } else if (state === 'START') {
      this.rig.setExpression('neutral');
      const ts = THREE.MathUtils.clamp(Math.max(0.75, horizontalSpeed / (CLIP_NOMINAL_SPEEDS.walk_fwd ?? 2.09)), 0.65, 1.25);
      this.rig.playLocomotion('walk_fwd', 0.09, ts, { clip: 'start_move', weight: 0.45 });
      isCyclicGait = true;
    } else if (state === 'STOP') {
      this.rig.setExpression('neutral');
      this.rig.playLocomotion('stop_move', 0.1, 1.05);
      this.prevHalfCycle = -1;
    } else if (state === 'TURN_L' || state === 'TURN_R') {
      this.rig.setExpression('neutral');
      this.rig.playLocomotion(state === 'TURN_L' ? 'turn_left' : 'turn_right', 0.09, 1.0);
      this.prevHalfCycle = -1;
    } else {
      this.rig.setExpression('neutral');
      this.rig.playLocomotion('idle', 0.2, 1.0);
      this.prevHalfCycle = -1;
    }

    this.rig.updateMixer(dt);

    // Subtle procedural cornering bank + running landing absorption applied post-mixer
    this.leanZ = THREE.MathUtils.lerp(this.leanZ, targetLeanZ, Math.min(1, dt * 11));
    this.rig.bonesByName.hips.rotation.z += this.leanZ;
    if (this.landTimer > 0 && horizontalSpeed >= 0.85 && state !== 'JUMP' && state !== 'FALL') {
      const pLand = 1 - this.landTimer / Math.max(0.08, this.landSquashDuration);
      const absorb = Math.sin(pLand * Math.PI) * this.landSquashStrength;
      this.rig.bonesByName.hips.position.y -= 0.065 * absorb;
      this.rig.bonesByName.spine.rotation.x -= 0.12 * absorb;
    }

    if (isCyclicGait) {
      const p = this.rig.getPhaseNormalized();
      // Plant events occur at phase ~0.25 and ~0.75 of the bipedal cycle
      const half = Math.floor(((p + 0.25) % 1) * 2);
      if (this.prevHalfCycle !== -1 && half !== this.prevHalfCycle) {
        stepped = true;
      }
      this.prevHalfCycle = half;
    }

    return stepped;
  }

  public dispose(): void {
    this.rig.dispose();
    this.skeletalBuilder.dispose();
    this.lib.dispose();
  }
}
