import * as THREE from 'three';

export const BONE_HIPS = 'hips';
export const BONE_SPINE = 'spine';
export const BONE_CHEST = 'chest';
export const BONE_NECK = 'neck';
export const BONE_HEAD = 'head';
export const BONE_CLAVICLE_L = 'clavicleL';
export const BONE_UPPER_ARM_L = 'upperArmL';
export const BONE_FOREARM_L = 'forearmL';
export const BONE_HAND_L = 'handL';
export const BONE_CLAVICLE_R = 'clavicleR';
export const BONE_UPPER_ARM_R = 'upperArmR';
export const BONE_FOREARM_R = 'forearmR';
export const BONE_HAND_R = 'handR';
export const BONE_THIGH_L = 'thighL';
export const BONE_SHIN_L = 'shinL';
export const BONE_FOOT_L = 'footL';
export const BONE_TOE_L = 'toeL';
export const BONE_THIGH_R = 'thighR';
export const BONE_SHIN_R = 'shinR';
export const BONE_FOOT_R = 'footR';
export const BONE_TOE_R = 'toeR';

export const ALL_BONE_NAMES = [
  BONE_HIPS,
  BONE_SPINE,
  BONE_CHEST,
  BONE_NECK,
  BONE_HEAD,
  BONE_CLAVICLE_L,
  BONE_UPPER_ARM_L,
  BONE_FOREARM_L,
  BONE_HAND_L,
  BONE_CLAVICLE_R,
  BONE_UPPER_ARM_R,
  BONE_FOREARM_R,
  BONE_HAND_R,
  BONE_THIGH_L,
  BONE_SHIN_L,
  BONE_FOOT_L,
  BONE_TOE_L,
  BONE_THIGH_R,
  BONE_SHIN_R,
  BONE_FOOT_R,
  BONE_TOE_R,
] as const;

export const UPPER_BODY_BONES = [
  BONE_SPINE,
  BONE_CHEST,
  BONE_NECK,
  BONE_HEAD,
  BONE_CLAVICLE_L,
  BONE_UPPER_ARM_L,
  BONE_FOREARM_L,
  BONE_HAND_L,
  BONE_CLAVICLE_R,
  BONE_UPPER_ARM_R,
  BONE_FOREARM_R,
  BONE_HAND_R,
] as const;

export const HIP_REST_Y = 0.88;
const THIGH_LEN = 0.4;
const SHIN_LEN = 0.37;
const ANKLE_REST_Y = 0.09; // 0.88 - 0.02 - 0.40 - 0.37 = 0.09 above ground

export type SkeletalClipName =
  | 'idle'
  | 'start_move'
  | 'walk_fwd'
  | 'run_fwd'
  | 'sprint_fwd'
  | 'stop_move'
  | 'walk_back'
  | 'strafe_left'
  | 'strafe_right'
  | 'turn_left'
  | 'turn_right'
  | 'jump_launch'
  | 'fall_loop'
  | 'land_recover'
  | 'melee_jab'
  | 'melee_cross'
  | 'melee_hook'
  | 'melee_uppercut'
  | 'melee_body'
  | 'melee_kick_l'
  | 'melee_kick_r'
  | 'melee_bat'
  | 'melee_throw'
  | 'combat_block'
  | 'combat_dodge_l'
  | 'combat_dodge_r'
  | 'combat_dodge_back'
  | 'hit_react'
  | 'hit_react_head'
  | 'hit_react_torso'
  | 'hit_react_heavy'
  | 'getup_back'
  | 'getup_front'
  | 'death'
  | 'aim_pistol'
  | 'aim_smg'
  | 'fire_recoil'
  | 'reload_gun'
  | 'sit'
  | 'dance'
  | 'weights'
  | 'bag'
  | 'pullup'
  | 'npc_amir_idle'
  | 'npc_mersad_idle'
  | 'npc_sajjad_flex'
  | 'npc_idle_casual'
  | 'npc_walk_casual'
  | 'npc_walk_swagger';

/**
 * Exact ground speeds derived from analytical stance stride-length / stance-duration
 * so planted stance feet travel at zero world-ground slip.
 */
export const CLIP_NOMINAL_SPEEDS: Partial<Record<SkeletalClipName, number>> = {
  walk_fwd: 2.09,
  run_fwd: 4.56,
  sprint_fwd: 7.35,
  walk_back: 1.68,
  strafe_left: 2.02,
  strafe_right: 2.02,
  npc_walk_casual: 1.72,
  npc_walk_swagger: 1.98,
};

type EulerTuple = [number, number, number];
type BonePoseMap = Partial<Record<(typeof ALL_BONE_NAMES)[number], EulerTuple>> & {
  hipsPos?: [number, number, number];
  groundOffset?: number;
};

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _quat = new THREE.Quaternion();

const _fkHipMat = new THREE.Matrix4();
const _fkThighMat = new THREE.Matrix4();
const _fkShinMat = new THREE.Matrix4();
const _fkFootMat = new THREE.Matrix4();
const _fkToeMat = new THREE.Matrix4();
const _fkLocalMat = new THREE.Matrix4();
const _fkTmpVec = new THREE.Vector3();
const _fkQuat = new THREE.Quaternion();
const _fkEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _fkUnitScale = new THREE.Vector3(1, 1, 1);

function composeLocalBoneMatrix(
  target: THREE.Matrix4,
  px: number,
  py: number,
  pz: number,
  rot: EulerTuple | undefined,
): void {
  _fkEuler.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0, 'YXZ');
  _fkQuat.setFromEuler(_fkEuler);
  _fkTmpVec.set(px, py, pz);
  target.compose(_fkTmpVec, _fkQuat, _fkUnitScale);
}

/**
 * Computes the vertical pelvis position (hipsPos.y) via 3D forward kinematics
 * across both feet (heel, ball, toe tip) so the lowest sole rests flush at `groundOffset`.
 */
function solveGroundedHipsY(pose: BonePoseMap, groundOffset = 0): number {
  const hipX = 0.095;
  composeLocalBoneMatrix(_fkHipMat, 0, 0, 0, pose.hips);

  let minY = Infinity;
  for (const side of [-1, 1] as const) {
    const thighRot = side < 0 ? pose.thighL : pose.thighR;
    const shinRot = side < 0 ? pose.shinL : pose.shinR;
    const footRot = side < 0 ? pose.footL : pose.footR;
    const toeRot = side < 0 ? pose.toeL : pose.toeR;

    composeLocalBoneMatrix(_fkLocalMat, side * hipX, -0.02, 0, thighRot);
    _fkThighMat.multiplyMatrices(_fkHipMat, _fkLocalMat);

    composeLocalBoneMatrix(_fkLocalMat, 0, -THIGH_LEN, 0, shinRot);
    _fkShinMat.multiplyMatrices(_fkThighMat, _fkLocalMat);

    composeLocalBoneMatrix(_fkLocalMat, 0, -SHIN_LEN, 0, footRot);
    _fkFootMat.multiplyMatrices(_fkShinMat, _fkLocalMat);

    composeLocalBoneMatrix(_fkLocalMat, 0, -0.06, -0.095, toeRot);
    _fkToeMat.multiplyMatrices(_fkFootMat, _fkLocalMat);

    // Heel contact & ball contact in foot bone local space
    _fkTmpVec.set(0, -ANKLE_REST_Y, 0.065).applyMatrix4(_fkFootMat);
    if (_fkTmpVec.y < minY) minY = _fkTmpVec.y;

    _fkTmpVec.set(0, -ANKLE_REST_Y, -0.095).applyMatrix4(_fkFootMat);
    if (_fkTmpVec.y < minY) minY = _fkTmpVec.y;

    // Toe tip contact in toe bone local space
    _fkTmpVec.set(0, -0.03, -0.08).applyMatrix4(_fkToeMat);
    if (_fkTmpVec.y < minY) minY = _fkTmpVec.y;
  }

  return (Number.isFinite(minY) ? -minY : HIP_REST_Y) + groundOffset;
}

/**
 * 2-bone analytical leg IK in sagittal plane:
 * Given ankle target (yFromGround, zForwardPositive) relative to hip center,
 * computes thighX (+X swings forward toward -Z) and shinX (-X bends knee backward).
 */
function solveSagittalLegIK(
  ankleY: number,
  ankleZFwd: number,
  hipPivotY = HIP_REST_Y - 0.02,
): { thighX: number; shinX: number } {
  // In bone local coordinates, -Z is forward
  const dy = ankleY - hipPivotY; // negative downward
  const dz = -ankleZFwd; // negative forward
  const rawDist = Math.hypot(dy, dz);
  const maxReach = THIGH_LEN + SHIN_LEN - 0.004;
  const minReach = 0.24;
  const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);

  // Angle from straight down (-Y) toward forward (-Z)
  const targetAngle = Math.atan2(-dz, -dy);

  // Law of cosines for knee flexion
  const cosHipOffset = THREE.MathUtils.clamp(
    (THIGH_LEN * THIGH_LEN + d * d - SHIN_LEN * SHIN_LEN) / (2 * THIGH_LEN * d),
    -1,
    1,
  );
  const hipOffset = Math.acos(cosHipOffset);

  const cosKneeInterior = THREE.MathUtils.clamp(
    (THIGH_LEN * THIGH_LEN + SHIN_LEN * SHIN_LEN - d * d) / (2 * THIGH_LEN * SHIN_LEN),
    -1,
    1,
  );
  const kneeFlex = Math.PI - Math.acos(cosKneeInterior);

  return {
    thighX: targetAngle + hipOffset,
    shinX: -kneeFlex,
  };
}

interface GaitCycleParams {
  duration: number;
  stanceFrac: number;
  strideFwd: number;
  strideBack: number;
  swingLift: number;
  hipDropAmp: number;
  pelvisYaw: number;
  pelvisRoll: number;
  pelvisSwayX: number;
  torsoLean: number;
  torsoTwist: number;
  armSwing: number;
  elbowBase: number;
  elbowSwing: number;
  headNod: number;
  flightLift?: number;
  reverse?: boolean;
}

function evaluateFootTrajectory(
  phase01: number,
  p: GaitCycleParams,
): { ankleY: number; ankleZFwd: number; worldFootPitch: number; toeFlex: number } {
  const sf = p.stanceFrac;
  if (!p.reverse) {
    if (phase01 < sf) {
      // Stance phase: linear ground sweep from +strideFwd back to -strideBack (zero ground slip!)
      const u = phase01 / sf;
      const zFwd = THREE.MathUtils.lerp(p.strideFwd, -p.strideBack, u);
      // Heel strike rock -> flat -> push-off
      let footPitch = 0;
      let toeFlex = 0;
      let lift = 0;
      if (u < 0.16) {
        const h = 1 - u / 0.16;
        footPitch = 0.24 * h * h;
      } else if (u > 0.72) {
        const push = (u - 0.72) / 0.28;
        footPitch = -0.38 * push * push;
        toeFlex = 0.45 * push;
        lift = 0.032 * push * push;
      }
      return { ankleY: ANKLE_REST_Y + lift, ankleZFwd: zFwd, worldFootPitch: footPitch, toeFlex };
    }
    // Swing phase: smooth arc bringing foot rapidly forward
    const s = (phase01 - sf) / (1 - sf);
    const ease = s * s * (3 - 2 * s);
    const zFwd = THREE.MathUtils.lerp(-p.strideBack, p.strideFwd, ease);
    const lift = Math.sin(Math.pow(s, 0.85) * Math.PI) * p.swingLift;
    const footPitch = s < 0.35 ? THREE.MathUtils.lerp(-0.38, 0.05, s / 0.35) : THREE.MathUtils.lerp(0.05, 0.24, (s - 0.35) / 0.65);
    const toeFlex = s < 0.3 ? 0.38 * (1 - s / 0.3) : -0.06;
    return { ankleY: ANKLE_REST_Y + lift, ankleZFwd: zFwd, worldFootPitch: footPitch, toeFlex };
  }

  // Backward walk: stance sweeps from -strideBack forward to +strideFwd
  if (phase01 < sf) {
    const u = phase01 / sf;
    const zFwd = THREE.MathUtils.lerp(-p.strideBack, p.strideFwd, u);
    const footPitch = u < 0.2 ? -0.18 * (1 - u / 0.2) : u > 0.75 ? 0.14 * ((u - 0.75) / 0.25) : 0;
    return { ankleY: ANKLE_REST_Y, ankleZFwd: zFwd, worldFootPitch: footPitch, toeFlex: 0 };
  }
  const s = (phase01 - sf) / (1 - sf);
  const ease = s * s * (3 - 2 * s);
  const zFwd = THREE.MathUtils.lerp(p.strideFwd, -p.strideBack, ease);
  const lift = Math.sin(s * Math.PI) * p.swingLift;
  return { ankleY: ANKLE_REST_Y + lift, ankleZFwd: zFwd, worldFootPitch: -0.14 * Math.sin(s * Math.PI), toeFlex: 0 };
}

function buildIKGaitClip(
  name: string,
  sampleCount: number,
  bones: readonly string[],
  p: GaitCycleParams,
): THREE.AnimationClip {
  return sampleClipFromEvaluator(name, p.duration, sampleCount, bones, true, (phase) => {
    const phaseL = phase;
    const phaseR = (phase + 0.5) % 1;
    const t = phase * Math.PI * 2;
    const s = Math.sin(t);
    const dblCos = Math.cos(t * 2);

    const hipDrop = (0.5 - 0.5 * dblCos) * p.hipDropAmp;
    const hipY = HIP_REST_Y - hipDrop;
    const trajL = evaluateFootTrajectory(phaseL, p);
    const trajR = evaluateFootTrajectory(phaseR, p);
    const ikL = solveSagittalLegIK(trajL.ankleY, trajL.ankleZFwd, hipY - 0.02);
    const ikR = solveSagittalLegIK(trajR.ankleY, trajR.ankleZFwd, hipY - 0.02);

    const footL = trajL.worldFootPitch - (ikL.thighX + ikL.shinX);
    const footR = trajR.worldFootPitch - (ikR.thighX + ikR.shinX);

    // Opposite arm swings forward with opposite leg (+Z forward when legL is back -> s peak)
    const swingPhase = -Math.cos(t); // +1 when left foot is back & right foot is forward
    const armL = swingPhase * p.armSwing;
    const armR = -swingPhase * p.armSwing;
    // Forearm lags slightly behind upper arm for relaxed whip/pendulum feel
    const forearmLagL = Math.sin(t) * (p.elbowSwing * 0.45);
    const forearmLagR = -Math.sin(t) * (p.elbowSwing * 0.45);

    const flight =
      p.flightLift && p.stanceFrac < 0.48
        ? Math.max(0, Math.sin(t * 2 - Math.PI * 0.5) * 0.5 + 0.5) * p.flightLift
        : 0;

    return {
      hipsPos: [swingPhase * p.pelvisSwayX, hipY, 0],
      groundOffset: flight,
      [BONE_HIPS]: [-p.torsoLean * 0.35, -swingPhase * p.pelvisYaw, swingPhase * p.pelvisRoll],
      [BONE_SPINE]: [-p.torsoLean * 0.45, swingPhase * p.torsoTwist * 0.45, -swingPhase * p.pelvisRoll * 0.55],
      [BONE_CHEST]: [-p.torsoLean * 0.45, swingPhase * p.torsoTwist * 0.55, -swingPhase * p.pelvisRoll * 0.4],
      [BONE_NECK]: [p.torsoLean * 0.55 + p.headNod * Math.abs(s), -swingPhase * p.torsoTwist * 0.35, 0],
      [BONE_HEAD]: [p.torsoLean * 0.4, -swingPhase * p.torsoTwist * 0.35, 0],
      [BONE_CLAVICLE_L]: [0, swingPhase * 0.06, -0.02],
      [BONE_CLAVICLE_R]: [0, -swingPhase * 0.06, 0.02],
      [BONE_UPPER_ARM_L]: [armL + 0.02, 0.04, -0.075],
      [BONE_UPPER_ARM_R]: [armR + 0.02, -0.04, 0.075],
      [BONE_FOREARM_L]: [Math.max(0.14, p.elbowBase + Math.max(-0.08, swingPhase * p.elbowSwing) + forearmLagL), 0, 0.035],
      [BONE_FOREARM_R]: [Math.max(0.14, p.elbowBase + Math.max(-0.08, -swingPhase * p.elbowSwing) + forearmLagR), 0, -0.035],
      [BONE_HAND_L]: [0.06, 0, -0.04],
      [BONE_HAND_R]: [0.06, 0, 0.04],
      [BONE_THIGH_L]: [ikL.thighX, 0.015, -0.014],
      [BONE_SHIN_L]: [ikL.shinX, 0, 0],
      [BONE_FOOT_L]: [footL, 0, 0.008],
      [BONE_TOE_L]: [trajL.toeFlex, 0, 0],
      [BONE_THIGH_R]: [ikR.thighX, -0.015, 0.014],
      [BONE_SHIN_R]: [ikR.shinX, 0, 0],
      [BONE_FOOT_R]: [footR, 0, -0.008],
      [BONE_TOE_R]: [trajR.toeFlex, 0, 0],
    };
  });
}

function sampleClipFromEvaluator(
  name: string,
  duration: number,
  sampleCount: number,
  bones: readonly string[],
  includeHipsPos: boolean,
  evaluate: (phase01: number) => BonePoseMap,
): THREE.AnimationClip {
  const times: number[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    times.push((i / sampleCount) * duration);
  }

  const tracks: THREE.KeyframeTrack[] = [];
  const hipVals: number[] = [];
  const boneVals = new Map<string, number[]>();
  const prevQuat = new Map<string, THREE.Quaternion>();

  for (const b of bones) {
    boneVals.set(b, []);
  }

  for (let i = 0; i <= sampleCount; i++) {
    const p = i / sampleCount;
    const pose = evaluate(p);

    if (includeHipsPos) {
      const rawHp = pose.hipsPos ?? [0, HIP_REST_Y, 0];
      const hp: [number, number, number] =
        pose.groundOffset !== undefined
          ? [rawHp[0], solveGroundedHipsY(pose, pose.groundOffset), rawHp[2]]
          : rawHp;
      hipVals.push(hp[0], hp[1], hp[2]);
    }

    for (const b of bones) {
      const rot = (pose as Record<string, EulerTuple | undefined>)[b] ?? [0, 0, 0];
      _euler.set(rot[0], rot[1], rot[2], 'YXZ');
      _quat.setFromEuler(_euler);

      const prev = prevQuat.get(b);
      if (prev && prev.dot(_quat) < 0) {
        _quat.set(-_quat.x, -_quat.y, -_quat.z, -_quat.w);
      }
      prevQuat.set(b, _quat.clone());
      boneVals.get(b)!.push(_quat.x, _quat.y, _quat.z, _quat.w);
    }
  }

  if (includeHipsPos) {
    tracks.push(new THREE.VectorKeyframeTrack(`${BONE_HIPS}.position`, times, hipVals));
  }
  for (const b of bones) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, boneVals.get(b)!));
  }

  return new THREE.AnimationClip(name, duration, tracks);
}

/**
 * Generates shared biomechanical bipedal AnimationClips keyed to the 21-bone humanoid hierarchy.
 * Axis convention: -Z forward, +X right, +Y up.
 * +X rotation swings hanging legs/arms toward -Z forward; -X bends knees back; +X bends elbows forward/up.
 */
export function createSharedCharacterClips(): Record<SkeletalClipName, THREE.AnimationClip> {
  const fullBones = ALL_BONE_NAMES;
  const upperBones = UPPER_BODY_BONES;

  const idle = sampleClipFromEvaluator('idle', 3.4, 24, fullBones, true, (p) => {
    const t = p * Math.PI * 2;
    const breath = Math.sin(t * 2);
    const sway = Math.sin(t);
    const shift = Math.sin(t * 0.5) * 0.5 + 0.5;
    const thighL = 0.045 + sway * 0.014;
    const shinL = -0.075 - shift * 0.022;
    const thighR = -0.04 - sway * 0.012;
    const shinR = -0.055 - (1 - shift) * 0.022;
    return {
      hipsPos: [sway * 0.014, HIP_REST_Y, 0],
      groundOffset: 0,
      [BONE_HIPS]: [0.012, 0.05 + sway * 0.032, sway * 0.022],
      [BONE_SPINE]: [-0.015 + breath * 0.012, -0.025 - sway * 0.02, -sway * 0.014],
      [BONE_CHEST]: [-0.012 + breath * 0.016, -0.035, -sway * 0.008],
      [BONE_NECK]: [0.01 - breath * 0.006, 0.02, 0],
      [BONE_HEAD]: [0.016 - breath * 0.008, Math.sin(t + 0.5) * 0.085, sway * 0.01],
      [BONE_CLAVICLE_L]: [0, 0, -0.016 + breath * 0.01],
      [BONE_CLAVICLE_R]: [0, 0, 0.016 - breath * 0.01],
      [BONE_UPPER_ARM_L]: [-0.03 + breath * 0.02, 0.04, -0.075],
      [BONE_UPPER_ARM_R]: [0.035 - breath * 0.02, -0.04, 0.075],
      [BONE_FOREARM_L]: [0.24 + breath * 0.024, 0, 0.03],
      [BONE_FOREARM_R]: [0.27 - breath * 0.024, 0, -0.03],
      [BONE_HAND_L]: [0.04, 0, -0.04],
      [BONE_HAND_R]: [0.04, 0, 0.04],
      [BONE_THIGH_L]: [thighL, 0.045, -0.024],
      [BONE_SHIN_L]: [shinL, 0, 0],
      [BONE_FOOT_L]: [-(thighL + shinL), 0, 0.014],
      [BONE_THIGH_R]: [thighR, -0.055, 0.024],
      [BONE_SHIN_R]: [shinR, 0, 0],
      [BONE_FOOT_R]: [-(thighR + shinR), 0, -0.014],
    };
  });

  // Analytical IK Zero-Slip Locomotion Clips:
  // walk_fwd: (0.34+0.34) / (0.58 * 0.56) = 2.09 m/s exact ground tracking!
  const walk_fwd = buildIKGaitClip('walk_fwd', 26, fullBones, {
    duration: 0.56,
    stanceFrac: 0.58,
    strideFwd: 0.34,
    strideBack: 0.34,
    swingLift: 0.085,
    hipDropAmp: 0.036,
    pelvisYaw: 0.085,
    pelvisRoll: 0.034,
    pelvisSwayX: 0.022,
    torsoLean: 0.06,
    torsoTwist: 0.11,
    armSwing: 0.38,
    elbowBase: 0.28,
    elbowSwing: 0.24,
    headNod: 0.018,
  });

  // run_fwd: (0.42+0.42) / (0.40 * 0.46) = 4.56 m/s exact stance tracking + flight phase
  const run_fwd = buildIKGaitClip('run_fwd', 26, fullBones, {
    duration: 0.46,
    stanceFrac: 0.4,
    strideFwd: 0.42,
    strideBack: 0.42,
    swingLift: 0.18,
    hipDropAmp: 0.056,
    pelvisYaw: 0.11,
    pelvisRoll: 0.03,
    pelvisSwayX: 0.016,
    torsoLean: 0.17,
    torsoTwist: 0.18,
    armSwing: 0.74,
    elbowBase: 1.08,
    elbowSwing: 0.26,
    headNod: 0.025,
    flightLift: 0.032,
  });

  // sprint_fwd: (0.50+0.50) / (0.34 * 0.40) = 7.35 m/s explosive stance drive + flight phase
  const sprint_fwd = buildIKGaitClip('sprint_fwd', 26, fullBones, {
    duration: 0.4,
    stanceFrac: 0.34,
    strideFwd: 0.5,
    strideBack: 0.5,
    swingLift: 0.24,
    hipDropAmp: 0.068,
    pelvisYaw: 0.14,
    pelvisRoll: 0.035,
    pelvisSwayX: 0.016,
    torsoLean: 0.28,
    torsoTwist: 0.24,
    armSwing: 0.96,
    elbowBase: 1.38,
    elbowSwing: 0.28,
    headNod: 0.03,
    flightLift: 0.048,
  });

  const walk_back = buildIKGaitClip('walk_back', 22, fullBones, {
    duration: 0.64,
    stanceFrac: 0.6,
    strideFwd: 0.32,
    strideBack: 0.32,
    swingLift: 0.08,
    hipDropAmp: 0.034,
    pelvisYaw: 0.06,
    pelvisRoll: 0.025,
    pelvisSwayX: 0.018,
    torsoLean: -0.05,
    torsoTwist: 0.09,
    armSwing: 0.24,
    elbowBase: 0.44,
    elbowSwing: 0.14,
    headNod: 0.015,
    reverse: true,
  });

  const start_move = sampleClipFromEvaluator('start_move', 0.34, 14, fullBones, true, (p) => {
    const ease = p * p * (3 - 2 * p);
    const arch = Math.sin(p * Math.PI);
    const ikL = solveSagittalLegIK(ANKLE_REST_Y + 0.07 * arch, 0.28 * ease, HIP_REST_Y - 0.03 * arch);
    const ikR = solveSagittalLegIK(ANKLE_REST_Y + 0.015 * ease, -0.24 * ease, HIP_REST_Y - 0.03 * arch);
    return {
      hipsPos: [-0.016 * arch, HIP_REST_Y - 0.03 * arch, 0],
      groundOffset: 0,
      [BONE_HIPS]: [-0.06 * ease, -0.07 * ease, 0.022 * arch],
      [BONE_SPINE]: [-0.1 * ease, 0.06 * ease, 0],
      [BONE_CHEST]: [-0.08 * ease, 0.07 * ease, 0],
      [BONE_HEAD]: [0.09 * ease, 0, 0],
      [BONE_UPPER_ARM_L]: [-0.32 * ease, 0, -0.08],
      [BONE_UPPER_ARM_R]: [0.38 * ease, 0, 0.08],
      [BONE_FOREARM_L]: [0.24 + 0.35 * ease, 0, 0.03],
      [BONE_FOREARM_R]: [0.26 + 0.42 * ease, 0, -0.03],
      [BONE_THIGH_L]: [ikL.thighX, 0, -0.015],
      [BONE_SHIN_L]: [ikL.shinX, 0, 0],
      [BONE_FOOT_L]: [-(ikL.thighX + ikL.shinX) + 0.16 * ease, 0, 0],
      [BONE_THIGH_R]: [ikR.thighX, 0, 0.015],
      [BONE_SHIN_R]: [ikR.shinX, 0, 0],
      [BONE_FOOT_R]: [-(ikR.thighX + ikR.shinX) - 0.24 * ease, 0, 0],
      [BONE_TOE_R]: [0.34 * ease, 0, 0],
    };
  });

  const stop_move = sampleClipFromEvaluator('stop_move', 0.38, 14, fullBones, true, (p) => {
    const ease = 1 - Math.pow(1 - p, 2);
    const brace = Math.sin(p * Math.PI);
    const ikL = solveSagittalLegIK(ANKLE_REST_Y, THREE.MathUtils.lerp(0.24, 0.04, ease), HIP_REST_Y - 0.035 * brace);
    const ikR = solveSagittalLegIK(ANKLE_REST_Y, THREE.MathUtils.lerp(-0.2, -0.03, ease), HIP_REST_Y - 0.035 * brace);
    return {
      hipsPos: [0, HIP_REST_Y - 0.035 * brace, 0],
      groundOffset: 0,
      [BONE_HIPS]: [0.03 * brace, 0.05 * brace, 0],
      [BONE_SPINE]: [0.05 * brace, -0.04 * brace, 0],
      [BONE_CHEST]: [0.04 * brace, -0.04 * brace, 0],
      [BONE_HEAD]: [-0.04 * brace, 0, 0],
      [BONE_UPPER_ARM_L]: [0.16 * brace, 0, -0.1 * brace - 0.075],
      [BONE_UPPER_ARM_R]: [-0.14 * brace, 0, 0.1 * brace + 0.075],
      [BONE_FOREARM_L]: [0.4 - 0.15 * ease, 0, 0.03],
      [BONE_FOREARM_R]: [0.38 - 0.13 * ease, 0, -0.03],
      [BONE_THIGH_L]: [ikL.thighX, 0, -0.024],
      [BONE_SHIN_L]: [ikL.shinX, 0, 0],
      [BONE_FOOT_L]: [-(ikL.thighX + ikL.shinX) + 0.08 * brace, 0, 0],
      [BONE_THIGH_R]: [ikR.thighX, 0, 0.024],
      [BONE_SHIN_R]: [ikR.shinX, 0, 0],
      [BONE_FOOT_R]: [-(ikR.thighX + ikR.shinX), 0, 0],
    };
  });

  // True IK Coronal Side-Stepping (dir: -1 = left, +1 = right):
  // Zero lateral foot slip: stance sweeps total 0.62m over stanceFrac=0.58 * 0.53s = 2.02 m/s!
  const makeStrafe = (dir: -1 | 1) =>
    sampleClipFromEvaluator(dir === -1 ? 'strafe_left' : 'strafe_right', 0.53, 22, fullBones, true, (p) => {
      const stanceFrac = 0.58;
      const stride = 0.31;
      const hipY = HIP_REST_Y - 0.045;
      const legPivotY = hipY - 0.02;

      const evalLatFoot = (ph01: number): { ankleY: number; xOffset: number; liftTilt: number } => {
        if (ph01 < stanceFrac) {
          const u = ph01 / stanceFrac;
          // Stance foot stays pinned to road moving opposite travel direction (-dir)
          const xOffset = THREE.MathUtils.lerp(dir * stride, -dir * stride, u);
          return { ankleY: ANKLE_REST_Y, xOffset, liftTilt: 0 };
        }
        const s = (ph01 - stanceFrac) / (1 - stanceFrac);
        const ease = s * s * (3 - 2 * s);
        const xOffset = THREE.MathUtils.lerp(-dir * stride, dir * stride, ease);
        const lift = Math.sin(s * Math.PI) * 0.09;
        return { ankleY: ANKLE_REST_Y + lift, xOffset, liftTilt: Math.sin(s * Math.PI) * 0.14 };
      };

      const latL = evalLatFoot(p);
      const latR = evalLatFoot((p + 0.5) % 1);
      // Solve mild sagittal knee bend + coronal hip abduction for grounded athletic combat crouch
      const solveLeg = (ankleY: number, latDispX: number, sign: -1 | 1) => {
        const effX = latDispX * 0.85;
        const dy = legPivotY - ankleY;
        const legLen = Math.min(THIGH_LEN + SHIN_LEN - 0.008, Math.hypot(dy, effX));
        const crouchExtra = 0.16;
        const thighX = crouchExtra;
        const cosK = THREE.MathUtils.clamp((THIGH_LEN * THIGH_LEN + SHIN_LEN * SHIN_LEN - legLen * legLen) / (2 * THIGH_LEN * SHIN_LEN), -1, 1);
        const kneeBend = Math.max(0.18, Math.PI - Math.acos(cosK));
        const abd = THREE.MathUtils.clamp(Math.atan2(effX, dy) - sign * 0.08, -0.52, 0.52);
        return { thighX: thighX + kneeBend * 0.45, shinX: -kneeBend, thighZ: abd };
      };

      const l = solveLeg(latL.ankleY, latL.xOffset, -1);
      const r = solveLeg(latR.ankleY, latR.xOffset, 1);
      const sway = Math.sin(p * Math.PI * 2);

      return {
        hipsPos: [dir * sway * 0.025, hipY, 0],
        groundOffset: 0,
        [BONE_HIPS]: [-0.05, dir * 0.14, -dir * 0.035],
        [BONE_SPINE]: [-0.06, -dir * 0.08, dir * 0.02],
        [BONE_CHEST]: [-0.05, -dir * 0.08, dir * 0.02],
        [BONE_HEAD]: [0.05, dir * 0.04, 0],
        [BONE_UPPER_ARM_L]: [0.22 + sway * 0.08, 0, -0.14],
        [BONE_UPPER_ARM_R]: [0.22 - sway * 0.08, 0, 0.14],
        [BONE_FOREARM_L]: [0.68, 0, 0.08],
        [BONE_FOREARM_R]: [0.68, 0, -0.08],
        [BONE_THIGH_L]: [l.thighX, 0.02, l.thighZ],
        [BONE_SHIN_L]: [l.shinX, 0, -l.thighZ * 0.25],
        [BONE_FOOT_L]: [-(l.thighX + l.shinX), 0, -l.thighZ * 0.75 + latL.liftTilt * dir],
        [BONE_THIGH_R]: [r.thighX, -0.02, r.thighZ],
        [BONE_SHIN_R]: [r.shinX, 0, -r.thighZ * 0.25],
        [BONE_FOOT_R]: [-(r.thighX + r.shinX), 0, -r.thighZ * 0.75 + latR.liftTilt * dir],
      };
    });

  const makeTurn = (dir: -1 | 1) =>
    sampleClipFromEvaluator(dir === -1 ? 'turn_left' : 'turn_right', 0.4, 14, fullBones, true, (p) => {
      const s = Math.sin(p * Math.PI * 2);
      const lift = Math.max(0, Math.sin(p * Math.PI));
      const thighL = dir < 0 ? 0.24 * lift : -0.1 * lift;
      const shinL = -0.1 - (dir < 0 ? 0.42 * lift : 0.08 * lift);
      const thighR = dir > 0 ? 0.24 * lift : -0.1 * lift;
      const shinR = -0.1 - (dir > 0 ? 0.42 * lift : 0.08 * lift);
      return {
        hipsPos: [0, HIP_REST_Y, 0],
        groundOffset: 0,
        [BONE_HIPS]: [0, dir * 0.14 * lift, dir * 0.03],
        [BONE_SPINE]: [-0.03, dir * 0.18 * lift, -dir * 0.025],
        [BONE_CHEST]: [-0.03, dir * 0.22 * lift, -dir * 0.025],
        [BONE_HEAD]: [0.02, dir * 0.24 * lift, 0],
        [BONE_UPPER_ARM_L]: [s * 0.18, 0, -0.09],
        [BONE_UPPER_ARM_R]: [-s * 0.18, 0, 0.09],
        [BONE_FOREARM_L]: [0.34, 0, 0.04],
        [BONE_FOREARM_R]: [0.34, 0, -0.04],
        [BONE_THIGH_L]: [thighL, 0, -0.035],
        [BONE_SHIN_L]: [shinL, 0, 0],
        [BONE_FOOT_L]: [-(thighL + shinL) * 0.8, 0, 0],
        [BONE_THIGH_R]: [thighR, 0, 0.035],
        [BONE_SHIN_R]: [shinR, 0, 0],
        [BONE_FOOT_R]: [-(thighR + shinR) * 0.8, 0, 0],
      };
    });

  // Dynamic athletic jump: quick crouch load -> explosive lead-knee drive & arm swing
  const jump_launch = sampleClipFromEvaluator('jump_launch', 0.34, 14, fullBones, true, (p) => {
    const crouch = p < 0.28 ? Math.sin((p / 0.28) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.28) / 0.24);
    const rise = Math.max(0, (p - 0.22) / 0.78);
    const thighL = 0.42 * crouch + 0.82 * rise;
    const shinL = -0.68 * crouch - 1.32 * rise;
    const thighR = 0.36 * crouch - 0.28 * rise;
    const shinR = -0.58 * crouch - 0.45 * rise;
    return {
      hipsPos: [0, HIP_REST_Y - 0.08 * crouch + 0.08 * rise, 0],
      groundOffset: rise > 0.04 ? rise * 0.14 : 0,
      [BONE_SPINE]: [-0.2 * crouch - 0.1 * rise, 0, 0],
      [BONE_CHEST]: [-0.12 * crouch - 0.06 * rise, 0, 0],
      [BONE_HEAD]: [0.12 * crouch - 0.02 * rise, 0, 0],
      [BONE_CLAVICLE_L]: [0, 0, -0.06 * rise],
      [BONE_CLAVICLE_R]: [0, 0, 0.06 * rise],
      [BONE_UPPER_ARM_L]: [-0.36 * crouch + 1.05 * rise, 0, -0.18 - 0.28 * rise],
      [BONE_UPPER_ARM_R]: [-0.26 * crouch + 0.72 * rise, 0, 0.18 + 0.24 * rise],
      [BONE_FOREARM_L]: [0.58 + 0.48 * rise, 0, 0.08],
      [BONE_FOREARM_R]: [0.58 + 0.36 * rise, 0, -0.08],
      [BONE_THIGH_L]: [thighL, 0, -0.04],
      [BONE_SHIN_L]: [shinL, 0, 0],
      [BONE_FOOT_L]: [-(thighL + shinL) * crouch - 0.32 * rise, 0, 0],
      [BONE_THIGH_R]: [thighR, 0, 0.04],
      [BONE_SHIN_R]: [shinR, 0, 0],
      [BONE_FOOT_R]: [-(thighR + shinR) * crouch - 0.45 * rise, 0, 0],
    };
  });

  // Unmistakable mid-air athletic fall pose with tucked legs & balance arms
  const fall_loop = sampleClipFromEvaluator('fall_loop', 0.8, 16, fullBones, true, (p) => {
    const fl = Math.sin(p * Math.PI * 2);
    return {
      hipsPos: [0, HIP_REST_Y + 0.04, 0],
      [BONE_HIPS]: [-0.08, 0.04, 0],
      [BONE_SPINE]: [-0.14 + fl * 0.03, 0, 0],
      [BONE_CHEST]: [-0.1, fl * 0.04, 0],
      [BONE_HEAD]: [0.14, 0, 0],
      [BONE_CLAVICLE_L]: [0, 0, -0.16],
      [BONE_CLAVICLE_R]: [0, 0, 0.16],
      [BONE_UPPER_ARM_L]: [0.72 + fl * 0.16, 0, -0.54],
      [BONE_UPPER_ARM_R]: [0.52 - fl * 0.16, 0, 0.54],
      [BONE_FOREARM_L]: [0.64 + fl * 0.1, 0, 0.14],
      [BONE_FOREARM_R]: [0.56 - fl * 0.1, 0, -0.14],
      [BONE_THIGH_L]: [0.64 + fl * 0.08, 0, -0.08],
      [BONE_SHIN_L]: [-1.05 + fl * 0.08, 0, 0],
      [BONE_FOOT_L]: [-0.2, 0, 0],
      [BONE_THIGH_R]: [0.16 - fl * 0.08, 0, 0.08],
      [BONE_SHIN_R]: [-0.66 - fl * 0.08, 0, 0],
      [BONE_FOOT_R]: [-0.26, 0, 0],
    };
  });

  // Deep shock-absorbing landing crouch + arms bracing
  const land_recover = sampleClipFromEvaluator('land_recover', 0.38, 14, fullBones, true, (p) => {
    const sq = Math.sin(p * Math.PI);
    const thighL = 0.72 * sq;
    const shinL = -1.28 * sq;
    const thighR = 0.64 * sq;
    const shinR = -1.16 * sq;
    return {
      hipsPos: [0, HIP_REST_Y, 0],
      groundOffset: 0,
      [BONE_HIPS]: [-0.08 * sq, 0, 0],
      [BONE_SPINE]: [-0.24 * sq, 0, 0],
      [BONE_CHEST]: [-0.15 * sq, 0, 0],
      [BONE_HEAD]: [0.22 * sq, 0, 0],
      [BONE_UPPER_ARM_L]: [-0.26 * sq, 0, -0.28 * sq - 0.08],
      [BONE_UPPER_ARM_R]: [-0.2 * sq, 0, 0.28 * sq + 0.08],
      [BONE_FOREARM_L]: [0.85 * sq + 0.24, 0, 0],
      [BONE_FOREARM_R]: [0.85 * sq + 0.24, 0, 0],
      [BONE_THIGH_L]: [thighL, 0, -0.05],
      [BONE_SHIN_L]: [shinL, 0, 0],
      [BONE_FOOT_L]: [-(thighL + shinL), 0, 0],
      [BONE_TOE_L]: [-0.08 * sq, 0, 0],
      [BONE_THIGH_R]: [thighR, 0, 0.05],
      [BONE_SHIN_R]: [shinR, 0, 0],
      [BONE_FOOT_R]: [-(thighR + shinR), 0, 0],
    };
  });

  // Full-body combat strikes, blocks, dodges, directional hit reacts & ragdoll recoveries
  const buildStrikePose = (
    ext: number,
    leadBias: number,
    torsoYaw: number,
    torsoPitch: number,
    hipDrop: number,
    stepZ: number,
    armL: [number, number, number],
    forearmL: number,
    armR: [number, number, number],
    forearmR: number,
  ): BonePoseMap => {
    const thighF = 0.28 * stepZ + hipDrop * 0.6;
    const shinF = -0.34 * Math.abs(stepZ) - hipDrop * 1.15 - 0.08;
    const thighB = -0.24 * stepZ + hipDrop * 0.4;
    const shinB = -0.14 - hipDrop * 0.85;
    return {
      groundOffset: 0,
      hipsPos: [0, HIP_REST_Y - hipDrop * 0.28, -0.05 * stepZ],
      [BONE_HIPS]: [-torsoPitch * 0.25, torsoYaw * 0.45, 0.04 * leadBias * ext],
      [BONE_SPINE]: [-torsoPitch * 0.45, torsoYaw * 0.48, -0.04 * leadBias * ext],
      [BONE_CHEST]: [-torsoPitch * 0.5, torsoYaw * 0.56, -0.06 * leadBias * ext],
      [BONE_NECK]: [torsoPitch * 0.35, -torsoYaw * 0.45, 0],
      [BONE_HEAD]: [torsoPitch * 0.45, -torsoYaw * 0.58, 0],
      [BONE_CLAVICLE_L]: [0, -torsoYaw * 0.2, -0.03],
      [BONE_CLAVICLE_R]: [0, torsoYaw * 0.2, 0.03],
      [BONE_UPPER_ARM_L]: armL,
      [BONE_FOREARM_L]: [forearmL, 0, 0.06],
      [BONE_HAND_L]: [0.08, 0, -0.1],
      [BONE_UPPER_ARM_R]: armR,
      [BONE_FOREARM_R]: [forearmR, 0, -0.06],
      [BONE_HAND_R]: [0.08, 0, 0.1],
      [BONE_THIGH_L]: [thighF, 0.08, -0.03],
      [BONE_SHIN_L]: [shinF, 0, 0],
      [BONE_FOOT_L]: [-(thighF + shinF) * 0.85, 0, 0],
      [BONE_THIGH_R]: [thighB, -0.08, 0.03],
      [BONE_SHIN_R]: [shinB, 0, 0],
      [BONE_FOOT_R]: [-(thighB + shinB) * 0.78 + 0.12 * stepZ, 0, 0],
    };
  };

  const melee_jab = sampleClipFromEvaluator('melee_jab', 0.32, 14, fullBones, true, (p) => {
    const ext = Math.sin(Math.min(1, Math.max(0, (p - 0.12) / 0.46)) * Math.PI);
    const snap = Math.sin(p * Math.PI);
    return buildStrikePose(
      ext, -1, -0.44 * ext, 0.14 * snap, 0.05 * snap, snap,
      [0.45 + 1.18 * ext, -0.14 * ext, -0.12], 1.24 - 1.02 * ext,
      [0.52, 0.16, 0.22], 1.38,
    );
  });

  const melee_cross = sampleClipFromEvaluator('melee_cross', 0.38, 16, fullBones, true, (p) => {
    const wind = p < 0.22 ? p / 0.22 : 0;
    const ext = p >= 0.2 ? Math.sin(Math.min(1, (p - 0.2) / 0.48) * Math.PI * 0.5) * (p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3)) : 0;
    const step = Math.sin(p * Math.PI);
    return buildStrikePose(
      ext, 1, -0.22 * wind + 0.64 * ext, 0.18 * step, 0.07 * step, step * 1.15,
      [0.55, 0.2, -0.22], 1.42,
      [0.32 * wind + 1.52 * ext, 0.18 * wind - 0.15 * ext, 0.14], 1.25 - 1.04 * ext,
    );
  });

  const melee_hook = sampleClipFromEvaluator('melee_hook', 0.42, 16, fullBones, true, (p) => {
    const wind = p < 0.25 ? p / 0.25 : 0;
    const hit = p >= 0.25 && p < 0.62 ? Math.sin(((p - 0.25) / 0.37) * Math.PI * 0.5) : p >= 0.62 ? Math.max(0, 1 - (p - 0.62) / 0.38) : 0;
    const twist = -0.36 * wind + 0.72 * hit;
    return buildStrikePose(
      hit, 1, twist, 0.16 * hit, 0.08 * hit, hit * 0.9,
      [0.58, 0.22, -0.24], 1.48,
      [1.34 * hit + 0.4 * wind, 0.42 * wind - 0.48 * hit, 0.56 * hit + 0.18], 1.05 * hit + 0.85,
    );
  });

  const melee_uppercut = sampleClipFromEvaluator('melee_uppercut', 0.44, 16, fullBones, true, (p) => {
    const dip = p < 0.3 ? Math.sin((p / 0.3) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.3) / 0.3);
    const rise = p >= 0.26 ? Math.sin(Math.min(1, (p - 0.26) / 0.5) * Math.PI) : 0;
    return buildStrikePose(
      rise, 1, 0.48 * rise - 0.22 * dip, -0.18 * rise + 0.26 * dip, 0.24 * dip + 0.04, rise * 0.75,
      [0.56, 0.22, -0.22], 1.44,
      [0.12 * dip + 1.62 * rise, -0.18 * rise, 0.2 * rise + 0.12], 1.32 - 0.4 * rise,
    );
  });

  const melee_body = sampleClipFromEvaluator('melee_body', 0.4, 16, fullBones, true, (p) => {
    const snap = Math.sin(p * Math.PI);
    const hit = p >= 0.2 && p < 0.65 ? Math.sin(((p - 0.2) / 0.45) * Math.PI) : 0;
    return buildStrikePose(
      hit, -1, -0.58 * hit + 0.18 * (1 - hit) * snap, 0.24 * snap, 0.2 * snap, snap * 0.9,
      [0.86 * hit + 0.35, 0.42 * hit, -0.45 * hit - 0.15], 1.15,
      [0.56, -0.18, 0.22], 1.42,
    );
  });

  const buildKickClip = (name: 'melee_kick_l' | 'melee_kick_r', isRight: boolean) =>
    sampleClipFromEvaluator(name, 0.48, 18, fullBones, true, (p) => {
      const chamber = p < 0.32 ? p / 0.32 : p < 0.68 ? 1 : Math.max(0, 1 - (p - 0.68) / 0.32);
      const snap = p >= 0.24 && p < 0.68 ? Math.sin(((p - 0.24) / 0.44) * Math.PI) : 0;
      const side = isRight ? 1 : -1;
      const kickThigh = 0.65 * chamber + 0.92 * snap;
      const kickShin = -1.35 * chamber + 1.24 * snap;
      const plantThigh = -0.14 * chamber;
      const plantShin = -0.18 * chamber;
      return {
        groundOffset: 0,
        hipsPos: [0, HIP_REST_Y - 0.04 * chamber, 0],
        [BONE_HIPS]: [0.16 * snap, -0.34 * side * snap, 0.08 * side * chamber],
        [BONE_SPINE]: [0.14 * snap, -0.12 * side * snap, 0.06 * side * chamber],
        [BONE_CHEST]: [0.12 * snap, 0.22 * side * snap, 0.04 * side * chamber],
        [BONE_HEAD]: [-0.14 * snap, 0.14 * side * snap, 0],
        [BONE_UPPER_ARM_L]: [0.68, 0.18, -0.26 - 0.2 * snap],
        [BONE_FOREARM_L]: [1.22, 0, 0.1],
        [BONE_UPPER_ARM_R]: [0.68, -0.18, 0.26 + 0.2 * snap],
        [BONE_FOREARM_R]: [1.22, 0, -0.1],
        [BONE_THIGH_L]: isRight ? [plantThigh, 0.12, -0.04] : [kickThigh, 0.08 * snap, -0.1 * side],
        [BONE_SHIN_L]: isRight ? [plantShin, 0, 0] : [kickShin, 0, 0],
        [BONE_FOOT_L]: isRight ? [-(plantThigh + plantShin), 0, 0] : [0.22 * snap, 0, 0],
        [BONE_THIGH_R]: isRight ? [kickThigh, -0.08 * snap, 0.1] : [plantThigh, -0.12, 0.04],
        [BONE_SHIN_R]: isRight ? [kickShin, 0, 0] : [plantShin, 0, 0],
        [BONE_FOOT_R]: isRight ? [0.22 * snap, 0, 0] : [-(plantThigh + plantShin), 0, 0],
      };
    });

  const melee_kick_l = buildKickClip('melee_kick_l', false);
  const melee_kick_r = buildKickClip('melee_kick_r', true);

  const melee_bat = sampleClipFromEvaluator('melee_bat', 0.48, 18, fullBones, true, (p) => {
    const s = Math.sin(p * Math.PI);
    const swing = p < 0.28 ? -(p / 0.28) : -1 + ((p - 0.28) / 0.42) * 2.1;
    const arc = Math.max(-1, Math.min(1, swing));
    return buildStrikePose(
      s, 1, -arc * 0.65, 0.16 * s, 0.08 * s, s * 1.1,
      [0.9 * s + 0.28, arc * 0.58, -0.22], 1.05,
      [1.18 * s + 0.36, arc * 0.85, 0.66 * s + 0.2], 0.62,
    );
  });

  const melee_throw = sampleClipFromEvaluator('melee_throw', 0.46, 16, fullBones, true, (p) => {
    const wind = p < 0.32 ? p / 0.32 : Math.max(0, 1 - (p - 0.32) / 0.25);
    const whip = p >= 0.28 ? Math.sin(Math.min(1, (p - 0.28) / 0.48) * Math.PI) : 0;
    return buildStrikePose(
      whip, 1, -0.52 * wind + 0.68 * whip, -0.16 * wind + 0.24 * whip, 0.06 * whip, whip * 1.05,
      [0.85 * wind + 0.35, 0.22, -0.26], 0.72,
      [-0.42 * wind + 1.95 * whip, 0.16 * wind, 0.42 * wind - 0.14 * whip], 1.18 - 0.88 * whip,
    );
  });

  const combat_block = sampleClipFromEvaluator('combat_block', 1.1, 8, upperBones, false, (p) => {
    const bob = Math.sin(p * Math.PI * 2) * 0.02;
    return {
      [BONE_SPINE]: [0.1 + bob, 0.14, 0],
      [BONE_CHEST]: [0.14 + bob, 0.16, 0],
      [BONE_NECK]: [0.06, -0.14, 0],
      [BONE_HEAD]: [0.1, -0.12, 0],
      [BONE_CLAVICLE_L]: [0, -0.16, -0.02],
      [BONE_CLAVICLE_R]: [0, 0.16, 0.02],
      [BONE_UPPER_ARM_L]: [1.18 + bob, -0.36, 0.28],
      [BONE_FOREARM_L]: [1.62, -0.28, -0.18],
      [BONE_HAND_L]: [0.16, 0, 0.14],
      [BONE_UPPER_ARM_R]: [1.22 + bob, 0.36, -0.28],
      [BONE_FOREARM_R]: [1.65, 0.28, 0.18],
      [BONE_HAND_R]: [0.16, 0, -0.14],
    };
  });

  const buildDodgeClip = (name: 'combat_dodge_l' | 'combat_dodge_r' | 'combat_dodge_back', dx: number, dz: number) =>
    sampleClipFromEvaluator(name, 0.38, 14, fullBones, true, (p) => {
      const arc = Math.sin(p * Math.PI);
      return {
        groundOffset: 0,
        hipsPos: [dx * 0.24 * arc, HIP_REST_Y - 0.16 * arc, dz * 0.22 * arc],
        [BONE_HIPS]: [0.18 * arc, 0.16 * dx * arc, -0.26 * dx * arc],
        [BONE_SPINE]: [0.22 * arc + 0.14 * dz * arc, -0.18 * dx * arc, -0.16 * dx * arc],
        [BONE_CHEST]: [0.18 * arc, -0.14 * dx * arc, 0],
        [BONE_HEAD]: [-0.14 * arc, 0.14 * dx * arc, 0.18 * dx * arc],
        [BONE_UPPER_ARM_L]: [0.95, 0.35, -0.2],
        [BONE_FOREARM_L]: [1.45, 0, 0.1],
        [BONE_UPPER_ARM_R]: [0.95, -0.35, 0.2],
        [BONE_FOREARM_R]: [1.45, 0, -0.1],
        [BONE_THIGH_L]: [0.46 * arc, 0.1, -0.12 * arc],
        [BONE_SHIN_L]: [-0.88 * arc - 0.1, 0, 0],
        [BONE_FOOT_L]: [0.42 * arc + 0.1, 0, 0],
        [BONE_THIGH_R]: [0.46 * arc, -0.1, 0.12 * arc],
        [BONE_SHIN_R]: [-0.88 * arc - 0.1, 0, 0],
        [BONE_FOOT_R]: [0.42 * arc + 0.1, 0, 0],
      };
    });

  const combat_dodge_l = buildDodgeClip('combat_dodge_l', -1, 0);
  const combat_dodge_r = buildDodgeClip('combat_dodge_r', 1, 0);
  const combat_dodge_back = buildDodgeClip('combat_dodge_back', 0, 1);

  const hit_react = sampleClipFromEvaluator('hit_react', 0.38, 12, upperBones, false, (p) => {
    const flinch = Math.sin(p * Math.PI);
    return {
      [BONE_SPINE]: [0.26 * flinch, 0.18 * flinch, -0.08 * flinch],
      [BONE_CHEST]: [0.24 * flinch, 0.16 * flinch, 0],
      [BONE_NECK]: [0.14 * flinch, -0.1 * flinch, 0],
      [BONE_HEAD]: [0.28 * flinch, -0.16 * flinch, 0.12 * flinch],
      [BONE_UPPER_ARM_L]: [-0.24 * flinch + 0.2, 0, -0.36 * flinch - 0.1],
      [BONE_UPPER_ARM_R]: [-0.14 * flinch + 0.2, 0, 0.38 * flinch + 0.1],
      [BONE_FOREARM_L]: [0.85 * flinch + 0.3, 0, 0],
      [BONE_FOREARM_R]: [0.85 * flinch + 0.3, 0, 0],
    };
  });

  const hit_react_head = sampleClipFromEvaluator('hit_react_head', 0.4, 12, upperBones, false, (p) => {
    const f = Math.sin(p * Math.PI);
    return {
      [BONE_SPINE]: [0.18 * f, 0.24 * f, -0.12 * f],
      [BONE_CHEST]: [0.22 * f, 0.28 * f, -0.1 * f],
      [BONE_NECK]: [0.32 * f, -0.26 * f, 0.18 * f],
      [BONE_HEAD]: [0.48 * f, -0.38 * f, 0.26 * f],
      [BONE_UPPER_ARM_L]: [0.42 * f + 0.25, 0.18 * f, -0.42 * f],
      [BONE_UPPER_ARM_R]: [0.35 * f + 0.25, -0.14 * f, 0.42 * f],
      [BONE_FOREARM_L]: [1.2 * f + 0.35, 0, 0],
      [BONE_FOREARM_R]: [1.1 * f + 0.35, 0, 0],
    };
  });

  const hit_react_torso = sampleClipFromEvaluator('hit_react_torso', 0.42, 12, upperBones, false, (p) => {
    const f = Math.sin(p * Math.PI);
    return {
      [BONE_SPINE]: [-0.34 * f, 0.12 * f, 0.08 * f],
      [BONE_CHEST]: [-0.32 * f, 0.08 * f, 0],
      [BONE_NECK]: [0.18 * f, 0, 0],
      [BONE_HEAD]: [0.24 * f, 0, 0],
      [BONE_UPPER_ARM_L]: [0.72 * f, 0.45 * f, -0.14],
      [BONE_UPPER_ARM_R]: [0.68 * f, -0.45 * f, 0.14],
      [BONE_FOREARM_L]: [1.35 * f + 0.2, 0, 0.18],
      [BONE_FOREARM_R]: [1.35 * f + 0.2, 0, -0.18],
    };
  });

  const hit_react_heavy = sampleClipFromEvaluator('hit_react_heavy', 0.56, 16, fullBones, true, (p) => {
    const f = Math.sin(p * Math.PI);
    return {
      groundOffset: 0,
      hipsPos: [0, HIP_REST_Y - 0.14 * f, 0.18 * f],
      [BONE_HIPS]: [0.32 * f, 0.24 * f, 0.1 * f],
      [BONE_SPINE]: [0.34 * f, 0.2 * f, -0.1 * f],
      [BONE_CHEST]: [0.28 * f, 0.16 * f, 0],
      [BONE_HEAD]: [0.36 * f, -0.22 * f, 0.14 * f],
      [BONE_UPPER_ARM_L]: [-0.28 * f, 0, -0.72 * f - 0.16],
      [BONE_UPPER_ARM_R]: [-0.2 * f, 0, 0.72 * f + 0.16],
      [BONE_FOREARM_L]: [0.7 * f, 0, 0],
      [BONE_FOREARM_R]: [0.7 * f, 0, 0],
      [BONE_THIGH_L]: [0.56 * f, 0.1, -0.06],
      [BONE_SHIN_L]: [-0.88 * f, 0, 0],
      [BONE_FOOT_L]: [0.32 * f, 0, 0],
      [BONE_THIGH_R]: [-0.18 * f, -0.1, 0.06],
      [BONE_SHIN_R]: [-0.46 * f, 0, 0],
      [BONE_FOOT_R]: [0.52 * f, 0, 0],
    };
  });

  const getup_back = sampleClipFromEvaluator('getup_back', 0.95, 20, fullBones, true, (p) => {
    const push = Math.min(1, p / 0.45);
    const rise = Math.max(0, (p - 0.35) / 0.65);
    const crouch = Math.sin(rise * Math.PI) * 0.75;
    const u = Math.max(0, 1 - rise);
    return {
      hipsPos: [0, THREE.MathUtils.lerp(0.24, HIP_REST_Y, rise * (1 - 0.18 * (1 - rise))), 0.08 * u],
      [BONE_HIPS]: [-Math.PI * 0.46 * u + 0.18 * crouch, 0.14 * u, 0.1 * u],
      [BONE_SPINE]: [0.42 * push * u + 0.25 * crouch, 0.12 * u, 0],
      [BONE_CHEST]: [0.38 * push * u + 0.2 * crouch, 0, 0],
      [BONE_HEAD]: [-0.25 * push * u, 0, 0],
      [BONE_UPPER_ARM_L]: [-0.55 * u + 0.65 * push, 0, -0.45 * u - 0.12],
      [BONE_UPPER_ARM_R]: [-0.45 * u + 0.5 * push, 0, 0.45 * u + 0.12],
      [BONE_FOREARM_L]: [0.75 * push, 0, 0],
      [BONE_FOREARM_R]: [0.85 * push, 0, 0],
      [BONE_THIGH_L]: [0.58 * u + 0.65 * crouch, 0.08, -0.06],
      [BONE_SHIN_L]: [-1.15 * crouch - 0.3 * u, 0, 0],
      [BONE_FOOT_L]: [0.45 * crouch, 0, 0],
      [BONE_THIGH_R]: [0.22 * u + 0.48 * crouch, -0.08, 0.06],
      [BONE_SHIN_R]: [-0.88 * crouch - 0.15 * u, 0, 0],
      [BONE_FOOT_R]: [0.35 * crouch, 0, 0],
    };
  });

  const getup_front = sampleClipFromEvaluator('getup_front', 0.95, 20, fullBones, true, (p) => {
    const push = Math.min(1, p / 0.45);
    const rise = Math.max(0, (p - 0.35) / 0.65);
    const crouch = Math.sin(rise * Math.PI) * 0.8;
    const u = Math.max(0, 1 - rise);
    return {
      hipsPos: [0, THREE.MathUtils.lerp(0.24, HIP_REST_Y, rise), -0.08 * u],
      [BONE_HIPS]: [Math.PI * 0.46 * u + 0.22 * crouch, 0, 0],
      [BONE_SPINE]: [-0.46 * push * u + 0.26 * crouch, 0, 0],
      [BONE_CHEST]: [-0.36 * push * u + 0.22 * crouch, 0, 0],
      [BONE_HEAD]: [-0.34 * u, 0, 0],
      [BONE_UPPER_ARM_L]: [1.2 * u + 0.6 * crouch, 0, -0.25 * u - 0.1],
      [BONE_UPPER_ARM_R]: [1.2 * u + 0.6 * crouch, 0, 0.25 * u + 0.1],
      [BONE_FOREARM_L]: [0.45 * u + 0.4 * crouch, 0, 0],
      [BONE_FOREARM_R]: [0.45 * u + 0.4 * crouch, 0, 0],
      [BONE_THIGH_L]: [0.32 * u + 0.72 * crouch, 0.08, -0.06],
      [BONE_SHIN_L]: [-1.25 * crouch - 0.2 * u, 0, 0],
      [BONE_FOOT_L]: [0.5 * crouch, 0, 0],
      [BONE_THIGH_R]: [0.16 * u + 0.5 * crouch, -0.08, 0.06],
      [BONE_SHIN_R]: [-0.9 * crouch - 0.1 * u, 0, 0],
      [BONE_FOOT_R]: [0.35 * crouch, 0, 0],
    };
  });

  const death = sampleClipFromEvaluator('death', 1.15, 20, fullBones, true, (p) => {
    const buckle = Math.min(1, p / 0.45);
    const collapse = Math.max(0, (p - 0.3) / 0.7);
    return {
      hipsPos: [0, THREE.MathUtils.lerp(HIP_REST_Y, 0.18, collapse * collapse), 0.12 * collapse],
      [BONE_HIPS]: [-Math.PI * 0.44 * collapse, 0.18 * collapse, 0.12 * collapse],
      [BONE_SPINE]: [0.24 * buckle - 0.12 * collapse, 0.12 * collapse, 0.08 * collapse],
      [BONE_CHEST]: [0.22 * buckle - 0.15 * collapse, 0.1 * collapse, 0],
      [BONE_HEAD]: [0.28 * buckle + 0.12 * collapse, 0.3 * collapse, 0.18 * collapse],
      [BONE_UPPER_ARM_L]: [0.4 * collapse, 0, -0.58 * collapse - 0.14],
      [BONE_UPPER_ARM_R]: [0.25 * collapse, 0, 0.65 * collapse + 0.14],
      [BONE_FOREARM_L]: [0.45 * (1 - collapse * 0.5), 0, 0],
      [BONE_FOREARM_R]: [0.45 * (1 - collapse * 0.5), 0, 0],
      [BONE_THIGH_L]: [0.45 * buckle * (1 - collapse * 0.65), 0.12 * collapse, -0.14 * collapse],
      [BONE_SHIN_L]: [-0.95 * buckle * (1 - collapse * 0.72), 0, 0],
      [BONE_THIGH_R]: [0.35 * buckle * (1 - collapse * 0.6), -0.16 * collapse, 0.18 * collapse],
      [BONE_SHIN_R]: [-0.82 * buckle * (1 - collapse * 0.7), 0, 0],
    };
  });

  // Upper-body Aim & Weapon handling (masked cleanly over lower-body locomotion!)
  const aim_pistol = sampleClipFromEvaluator('aim_pistol', 1.2, 8, upperBones, false, (p) => {
    const b = Math.sin(p * Math.PI * 2) * 0.015;
    return {
      [BONE_SPINE]: [-0.04, 0.16, 0],
      [BONE_CHEST]: [-0.04, 0.18, 0],
      [BONE_NECK]: [0.02, -0.16, 0],
      [BONE_HEAD]: [0.02, -0.18, 0],
      [BONE_CLAVICLE_R]: [0.08, -0.12, 0.02],
      [BONE_UPPER_ARM_R]: [1.46 + b, -0.16, 0.03],
      [BONE_FOREARM_R]: [0.12, 0, -0.05],
      [BONE_HAND_R]: [0.04, 0, 0],
      [BONE_CLAVICLE_L]: [0.08, 0.24, -0.02],
      [BONE_UPPER_ARM_L]: [1.34 + b, -0.56, -0.14],
      [BONE_FOREARM_L]: [0.46, 0.18, 0.28],
      [BONE_HAND_L]: [0.08, 0, 0],
    };
  });

  const aim_smg = sampleClipFromEvaluator('aim_smg', 1.2, 8, upperBones, false, (p) => {
    const b = Math.sin(p * Math.PI * 2) * 0.014;
    return {
      [BONE_SPINE]: [-0.06, 0.26, 0],
      [BONE_CHEST]: [-0.06, 0.26, 0],
      [BONE_NECK]: [0.04, -0.24, 0],
      [BONE_HEAD]: [0.04, -0.26, 0],
      [BONE_CLAVICLE_R]: [0.08, -0.18, 0.04],
      [BONE_UPPER_ARM_R]: [1.18 + b, -0.24, 0.16],
      [BONE_FOREARM_R]: [0.58, 0.1, -0.24],
      [BONE_HAND_R]: [0.08, 0, 0],
      [BONE_CLAVICLE_L]: [0.1, 0.28, -0.04],
      [BONE_UPPER_ARM_L]: [1.26 + b, -0.42, -0.12],
      [BONE_FOREARM_L]: [0.62, 0.12, 0.22],
      [BONE_HAND_L]: [0.12, 0, 0],
    };
  });

  const fire_recoil = sampleClipFromEvaluator('fire_recoil', 0.16, 8, upperBones, false, (p) => {
    const kick = Math.sin(p * Math.PI);
    return {
      [BONE_CHEST]: [0.05 * kick, 0.18, 0],
      [BONE_UPPER_ARM_R]: [1.46 + 0.24 * kick, -0.16, 0.03],
      [BONE_FOREARM_R]: [0.12 + 0.18 * kick, 0, -0.05],
      [BONE_HAND_R]: [0.04 + 0.22 * kick, 0, 0],
      [BONE_UPPER_ARM_L]: [1.34 + 0.18 * kick, -0.56, -0.14],
      [BONE_FOREARM_L]: [0.46 + 0.14 * kick, 0.18, 0.28],
    };
  });

  const reload_gun = sampleClipFromEvaluator('reload_gun', 0.95, 16, upperBones, false, (p) => {
    const tilt = Math.sin(p * Math.PI);
    const slap = p > 0.45 && p < 0.78 ? Math.sin(((p - 0.45) / 0.33) * Math.PI) : 0;
    return {
      [BONE_SPINE]: [-0.04, 0.18, 0],
      [BONE_CHEST]: [-0.08 * tilt, 0.22, -0.05 * tilt],
      [BONE_HEAD]: [0.18 * tilt, -0.12, 0],
      [BONE_UPPER_ARM_R]: [0.95 + 0.25 * (1 - tilt), -0.35, 0.16],
      [BONE_FOREARM_R]: [0.85, 0.28 * tilt, -0.25],
      [BONE_HAND_R]: [0.12, 0, -0.28 * tilt],
      [BONE_UPPER_ARM_L]: [0.65 + 0.55 * slap, -0.25 - 0.3 * slap, -0.15],
      [BONE_FOREARM_L]: [0.55 + 0.75 * slap, 0.1, 0.18],
    };
  });

  const sit = sampleClipFromEvaluator('sit', 2.4, 12, fullBones, true, (p) => {
    const t = Math.sin(p * Math.PI * 2);
    return {
      hipsPos: [0, 0.56, 0.04],
      [BONE_SPINE]: [-0.04, 0, 0],
      [BONE_CHEST]: [-0.02, 0, 0],
      [BONE_HEAD]: [0.04, t * 0.12, 0],
      [BONE_UPPER_ARM_L]: [0.34, 0, -0.12],
      [BONE_UPPER_ARM_R]: [0.34, 0, 0.12],
      [BONE_FOREARM_L]: [0.74, 0, 0],
      [BONE_FOREARM_R]: [0.74, 0, 0],
      [BONE_THIGH_L]: [1.38, 0, -0.05],
      [BONE_SHIN_L]: [-1.34, 0, 0],
      [BONE_THIGH_R]: [1.38, 0, 0.05],
      [BONE_SHIN_R]: [-1.34, 0, 0],
    };
  });

  const dance = sampleClipFromEvaluator('dance', 0.9, 16, fullBones, true, (p) => {
    const t = p * Math.PI * 2;
    const beat = Math.sin(t);
    const cosB = Math.cos(t);
    return {
      hipsPos: [cosB * 0.03, HIP_REST_Y - 0.04 + Math.abs(beat) * 0.05, 0],
      [BONE_HIPS]: [0, beat * 0.16, cosB * 0.05],
      [BONE_SPINE]: [-0.04, -beat * 0.12, cosB * 0.04],
      [BONE_CHEST]: [-0.04, -beat * 0.14, cosB * 0.05],
      [BONE_HEAD]: [beat * 0.08, Math.sin(t * 0.5) * 0.16, 0],
      [BONE_UPPER_ARM_L]: [0.48 + beat * 0.45, 0, -0.35],
      [BONE_UPPER_ARM_R]: [0.48 - beat * 0.45, 0, 0.35],
      [BONE_FOREARM_L]: [1.08 + beat * 0.15, 0, 0.24],
      [BONE_FOREARM_R]: [1.08 - beat * 0.15, 0, -0.24],
      [BONE_THIGH_L]: [0.15 + Math.max(0, beat) * 0.18, 0, -0.05],
      [BONE_SHIN_L]: [-0.26 - Math.max(0, beat) * 0.2, 0, 0],
      [BONE_THIGH_R]: [0.15 + Math.max(0, -beat) * 0.18, 0, 0.05],
      [BONE_SHIN_R]: [-0.26 - Math.max(0, -beat) * 0.2, 0, 0],
    };
  });

  const weights = sampleClipFromEvaluator('weights', 1.1, 16, fullBones, true, (p) => {
    const curl = 0.5 - 0.5 * Math.cos(p * Math.PI * 2);
    return {
      hipsPos: [0, HIP_REST_Y - 0.035 * curl, 0],
      [BONE_SPINE]: [0.05 - 0.08 * curl, 0, 0],
      [BONE_CHEST]: [0.04 - 0.06 * curl, 0, 0],
      [BONE_HEAD]: [-0.06 * curl, 0, 0],
      [BONE_UPPER_ARM_L]: [0.22 + curl * 0.36, 0, -0.2],
      [BONE_UPPER_ARM_R]: [0.22 + curl * 0.36, 0, 0.2],
      [BONE_FOREARM_L]: [0.32 + curl * 1.5, 0, 0.08],
      [BONE_FOREARM_R]: [0.32 + curl * 1.5, 0, -0.08],
      [BONE_THIGH_L]: [0.14 * curl, 0, -0.05],
      [BONE_SHIN_L]: [-0.22 * curl, 0, 0],
      [BONE_THIGH_R]: [0.14 * curl, 0, 0.05],
      [BONE_SHIN_R]: [-0.22 * curl, 0, 0],
    };
  });

  const bag = sampleClipFromEvaluator('bag', 0.68, 16, fullBones, true, (p) => {
    const alt = Math.sin(p * Math.PI * 2);
    return {
      hipsPos: [0, HIP_REST_Y - 0.03, 0],
      [BONE_HIPS]: [-0.04, 0.12 * alt, 0],
      [BONE_SPINE]: [-0.1, alt * 0.32, 0],
      [BONE_CHEST]: [-0.08, alt * 0.25, 0],
      [BONE_UPPER_ARM_L]: [1.05 + alt * 0.68, 0, -0.14],
      [BONE_UPPER_ARM_R]: [1.05 - alt * 0.68, 0, 0.14],
      [BONE_FOREARM_L]: [0.6 - alt * 0.42, 0, 0],
      [BONE_FOREARM_R]: [0.6 + alt * 0.42, 0, 0],
      [BONE_THIGH_L]: [0.24, 0, -0.06],
      [BONE_SHIN_L]: [-0.3, 0, 0],
      [BONE_THIGH_R]: [-0.22, 0, 0.06],
      [BONE_SHIN_R]: [-0.24, 0, 0],
    };
  });

  const pullup = sampleClipFromEvaluator('pullup', 1.2, 16, fullBones, true, (p) => {
    const lift = 0.5 - 0.5 * Math.cos(p * Math.PI * 2);
    return {
      hipsPos: [0, HIP_REST_Y + 0.14 * lift, 0],
      [BONE_SPINE]: [-0.08 * lift, 0, 0],
      [BONE_CHEST]: [-0.08 * lift, 0, 0],
      [BONE_UPPER_ARM_L]: [2.55 - 0.72 * lift, 0, -0.25 - 0.22 * lift],
      [BONE_UPPER_ARM_R]: [2.55 - 0.72 * lift, 0, 0.25 + 0.22 * lift],
      [BONE_FOREARM_L]: [0.25 + 1.45 * lift, 0, 0],
      [BONE_FOREARM_R]: [0.25 + 1.45 * lift, 0, 0],
      [BONE_THIGH_L]: [-0.08 * lift, 0, -0.03],
      [BONE_SHIN_L]: [-0.45 * lift, 0, 0],
      [BONE_THIGH_R]: [-0.08 * lift, 0, 0.03],
      [BONE_SHIN_R]: [-0.45 * lift, 0, 0],
    };
  });

  // Signature story companion idles + ambient pedestrian diversity
  const npc_amir_idle = sampleClipFromEvaluator('npc_amir_idle', 4.0, 20, fullBones, true, (p) => {
    const t = p * Math.PI * 2;
    const drag = p < 0.36 ? Math.sin((p / 0.36) * Math.PI) : 0;
    const breath = Math.sin(t * 2);
    return {
      hipsPos: [Math.sin(t) * 0.01, HIP_REST_Y, 0],
      groundOffset: 0,
      [BONE_HIPS]: [0.02, -0.08, 0.02],
      [BONE_SPINE]: [0.01 + breath * 0.01, 0.06 + Math.sin(t) * 0.03, 0],
      [BONE_CHEST]: [0.01 + breath * 0.012, 0.05, 0],
      [BONE_HEAD]: [0.04 * drag, Math.sin(t * 0.5) * 0.14, 0],
      [BONE_UPPER_ARM_L]: [-0.04, 0, -0.075],
      [BONE_FOREARM_L]: [0.28, 0, 0.04],
      [BONE_UPPER_ARM_R]: [0.28 + drag * 0.72, 0, 0.08],
      [BONE_FOREARM_R]: [0.62 + drag * 1.1, 0, -0.18 * drag],
      [BONE_THIGH_L]: [0.06, 0.04, -0.02],
      [BONE_SHIN_L]: [-0.1, 0, 0],
      [BONE_FOOT_L]: [0.04, 0, 0.01],
      [BONE_THIGH_R]: [-0.05, -0.04, 0.02],
      [BONE_SHIN_R]: [-0.04, 0, 0],
      [BONE_FOOT_R]: [0.09, 0, -0.01],
    };
  });

  const npc_mersad_idle = sampleClipFromEvaluator('npc_mersad_idle', 1.6, 18, fullBones, true, (p) => {
    const t = p * Math.PI * 2;
    const beat = Math.sin(t * 2);
    const bounce = beat * 0.5 + 0.5;
    const kneeL = -0.14 - bounce * 0.12;
    const kneeR = -0.08 - bounce * 0.12;
    return {
      hipsPos: [Math.sin(t) * 0.016, HIP_REST_Y, 0],
      groundOffset: 0,
      [BONE_HIPS]: [0, beat * 0.05, Math.cos(t) * 0.03],
      [BONE_SPINE]: [-0.02, beat * 0.08, Math.cos(t) * 0.028],
      [BONE_CHEST]: [-0.02, beat * 0.06, 0],
      [BONE_HEAD]: [beat * 0.05, Math.sin(t) * 0.2, Math.cos(t) * 0.04],
      [BONE_UPPER_ARM_L]: [0.18 + beat * 0.12, 0, -0.11],
      [BONE_UPPER_ARM_R]: [0.22 - beat * 0.12, 0, 0.11],
      [BONE_FOREARM_L]: [0.58, 0, 0.05],
      [BONE_FOREARM_R]: [0.64, 0, -0.05],
      [BONE_THIGH_L]: [0.09 + bounce * 0.05, 0.02, -0.03],
      [BONE_SHIN_L]: [kneeL, 0, 0],
      [BONE_FOOT_L]: [-(0.09 + bounce * 0.05 + kneeL), 0, 0.01],
      [BONE_THIGH_R]: [-0.03 + bounce * 0.04, -0.02, 0.03],
      [BONE_SHIN_R]: [kneeR, 0, 0],
      [BONE_FOOT_R]: [-(-0.03 + bounce * 0.04 + kneeR), 0, -0.01],
    };
  });

  // Sajjad: clean bodybuilder front double-bicep + admire bicep flex without twisting elbows!
  const npc_sajjad_flex = sampleClipFromEvaluator('npc_sajjad_flex', 3.6, 24, fullBones, true, (p) => {
    const t = p * Math.PI * 2;
    const flexWave = Math.sin(p * Math.PI * 2 - 0.5) * 0.5 + 0.5;
    const bounce = Math.sin(t * 2) * 0.03;
    return {
      hipsPos: [0, HIP_REST_Y, 0],
      groundOffset: 0,
      [BONE_HIPS]: [0.02, 0.04, 0],
      [BONE_SPINE]: [0.04, Math.sin(t) * 0.07, 0],
      [BONE_CHEST]: [0.06, Math.sin(t) * 0.07, 0],
      [BONE_HEAD]: [-0.03, Math.sin(t) * 0.18, 0],
      [BONE_CLAVICLE_L]: [0, 0, -0.06 * flexWave],
      [BONE_CLAVICLE_R]: [0, 0, 0.06 * flexWave],
      [BONE_UPPER_ARM_L]: [0.16 + bounce + 0.18 * flexWave, 0, -0.2 - 1.02 * flexWave],
      [BONE_UPPER_ARM_R]: [0.16 - bounce + 0.18 * flexWave, 0, 0.2 + 1.02 * flexWave],
      [BONE_FOREARM_L]: [0.38, 0, -1.55 * flexWave],
      [BONE_FOREARM_R]: [0.38, 0, 1.55 * flexWave],
      [BONE_THIGH_L]: [0.06, 0.05, -0.04],
      [BONE_SHIN_L]: [-0.09, 0, 0],
      [BONE_FOOT_L]: [0.03, 0, 0.02],
      [BONE_THIGH_R]: [-0.05, -0.05, 0.04],
      [BONE_SHIN_R]: [-0.05, 0, 0],
      [BONE_FOOT_R]: [0.1, 0, -0.02],
    };
  });

  const npc_idle_casual = sampleClipFromEvaluator('npc_idle_casual', 3.6, 20, fullBones, true, (p) => {
    const t = p * Math.PI * 2;
    const breath = Math.sin(t * 2);
    const shift = Math.sin(t);
    return {
      hipsPos: [-shift * 0.02, HIP_REST_Y, 0],
      groundOffset: 0,
      [BONE_HIPS]: [0.02, -0.06 + shift * 0.04, -0.026 * shift],
      [BONE_SPINE]: [-0.015 + breath * 0.01, 0.03, 0.016 * shift],
      [BONE_CHEST]: [-0.01 + breath * 0.015, 0.04, 0],
      [BONE_HEAD]: [0.02, Math.sin(t + 1.2) * 0.14, 0],
      [BONE_UPPER_ARM_L]: [-0.02, 0.03, -0.075],
      [BONE_FOREARM_L]: [0.24, 0, 0.04],
      [BONE_UPPER_ARM_R]: [0.12 + breath * 0.03, -0.08, 0.075],
      [BONE_FOREARM_R]: [0.46 + Math.sin(t) * 0.08, 0, -0.08],
      [BONE_THIGH_L]: [0.04, 0.04, -0.02],
      [BONE_SHIN_L]: [-0.06, 0, 0],
      [BONE_FOOT_L]: [0.02, 0, 0.01],
      [BONE_THIGH_R]: [-0.07, -0.05, 0.02],
      [BONE_SHIN_R]: [-0.09, 0, 0],
      [BONE_FOOT_R]: [0.16, 0, -0.01],
    };
  });

  const npc_walk_casual = buildIKGaitClip('npc_walk_casual', 22, fullBones, {
    duration: 0.64,
    stanceFrac: 0.6,
    strideFwd: 0.33,
    strideBack: 0.33,
    swingLift: 0.075,
    hipDropAmp: 0.03,
    pelvisYaw: 0.065,
    pelvisRoll: 0.028,
    pelvisSwayX: 0.02,
    torsoLean: 0.04,
    torsoTwist: 0.08,
    armSwing: 0.3,
    elbowBase: 0.25,
    elbowSwing: 0.18,
    headNod: 0.014,
  });

  const npc_walk_swagger = buildIKGaitClip('npc_walk_swagger', 22, fullBones, {
    duration: 0.6,
    stanceFrac: 0.58,
    strideFwd: 0.345,
    strideBack: 0.345,
    swingLift: 0.088,
    hipDropAmp: 0.036,
    pelvisYaw: 0.1,
    pelvisRoll: 0.045,
    pelvisSwayX: 0.026,
    torsoLean: 0.03,
    torsoTwist: 0.12,
    armSwing: 0.4,
    elbowBase: 0.28,
    elbowSwing: 0.26,
    headNod: 0.02,
  });

  return {
    idle,
    start_move,
    walk_fwd,
    run_fwd,
    sprint_fwd,
    stop_move,
    walk_back,
    strafe_left: makeStrafe(-1),
    strafe_right: makeStrafe(1),
    turn_left: makeTurn(-1),
    turn_right: makeTurn(1),
    jump_launch,
    fall_loop,
    land_recover,
    melee_jab,
    melee_cross,
    melee_hook,
    melee_uppercut,
    melee_body,
    melee_kick_l,
    melee_kick_r,
    melee_bat,
    melee_throw,
    combat_block,
    combat_dodge_l,
    combat_dodge_r,
    combat_dodge_back,
    hit_react,
    hit_react_head,
    hit_react_torso,
    hit_react_heavy,
    getup_back,
    getup_front,
    death,
    aim_pistol,
    aim_smg,
    fire_recoil,
    reload_gun,
    sit,
    dance,
    weights,
    bag,
    pullup,
    npc_amir_idle,
    npc_mersad_idle,
    npc_sajjad_flex,
    npc_idle_casual,
    npc_walk_casual,
    npc_walk_swagger,
  };
}
