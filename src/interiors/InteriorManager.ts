import * as THREE from 'three';
import type { TimePhase, WorldBlueprint } from '../core/Types.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { RigBuildResult } from '../characters/CharacterGeometryLib.ts';
import { NPCAppearanceBuilder } from '../npcs/NPCAppearance.ts';
import { SIDEWALK_TOP_Y } from '../world/WorldMapData.ts';
import { InteriorBuilder, type InteriorBuildResult } from './InteriorBuilder.ts';
import { ENTERABLE_BUILDINGS, INTERIOR_ORIGIN } from './InteriorCatalog.ts';
import type {
  BuildingEntranceDef,
  InteriorId,
  InteriorInteractableDef,
  InteriorNpcBlueprint,
  WorldActivitySpot,
} from './InteriorTypes.ts';

export interface InteriorNpcRuntime {
  spec: InteriorNpcBlueprint;
  rig: RigBuildResult;
  worldX: number;
  worldY: number;
  worldZ: number;
  baseYaw: number;
  talking: boolean;
}

export interface NearbyInteriorAction {
  kind: 'enter_building' | 'interior_interactable' | 'world_activity' | 'interior_npc';
  promptText: string;
  mobileLabel: string;
  distance: number;
  building?: BuildingEntranceDef;
  interactable?: InteriorInteractableDef;
  worldSpot?: WorldActivitySpot;
  interiorNpc?: InteriorNpcRuntime;
}

export class InteriorManager {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private worldActivities: WorldActivitySpot[] = [];

  private activeBuild: InteriorBuildResult | null = null;
  private activeNpcs: InteriorNpcRuntime[] = [];
  private npcBuilder: NPCAppearanceBuilder | null = null;
  private animTime = 0;

  private exteriorReturn: { x: number; y: number; z: number; yaw: number } | null = null;
  private transitionTimer = 0;
  private rafiLockboxMesh: THREE.Group | null = null;
  private lockboxResources: { geos: THREE.BufferGeometry[]; mats: THREE.Material[] } = {
    geos: [],
    mats: [],
  };

  constructor(scene: THREE.Scene, physics: PhysicsWorld, blueprint: WorldBlueprint) {
    this.scene = scene;
    this.physics = physics;

    for (const b of blueprint.benchAnchors) {
      this.worldActivities.push({
        id: b.id,
        label: 'Park Bench',
        promptAction: 'sit on Bench',
        kind: 'sit',
        x: b.x,
        y: b.y,
        z: b.z,
        radius: 2.35,
        seatYaw: b.yaw + Math.PI,
      });
    }

    for (const v of blueprint.vendingAnchors) {
      const fx = -Math.sin(v.yaw) * 0.85;
      const fz = -Math.cos(v.yaw) * 0.85;
      this.worldActivities.push({
        id: v.id,
        label: 'Jelly Soda Machine ($5)',
        promptAction: 'buy Cold Soda ($5)',
        kind: 'vending',
        x: v.x + fx,
        y: v.y,
        z: v.z + fz,
        radius: 2.25,
      });
    }

    // Outdoor Sunview Calisthenics Pull-Up Rig
    this.worldActivities.push({
      id: 'world-calisthenics-rig',
      label: 'Sunview Calisthenics Rig',
      promptAction: 'do Pull-Up Set (+Fitness)',
      kind: 'calisthenics',
      x: 19.8,
      y: SIDEWALK_TOP_Y,
      z: 6.2,
      radius: 2.4,
    });

    // Optional Phase 8 story favor lockbox at Harborview Auto Showroom (unlocks after M6 Cold Coffee)
    this.worldActivities.push({
      id: 'side-rafi-stash',
      label: "Rafi's Reserve Lockbox",
      promptAction: "open Rafi's Harborview Lockbox (+$450)",
      kind: 'story_stash',
      x: 206,
      y: SIDEWALK_TOP_Y + 0.04,
      z: -188,
      radius: 2.6,
      requiresMissionCompleted: 'm6_cold_coffee',
      sideActivityId: 'side_rafi_stash',
      rewardCash: 450,
    });

    this.createRafiLockboxVisual(206, SIDEWALK_TOP_Y + 0.04, -188);
  }

  private createRafiLockboxVisual(x: number, y: number, z: number): void {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);

    const boxGeo = new THREE.BoxGeometry(0.84, 0.48, 0.56);
    const trimGeo = new THREE.BoxGeometry(0.88, 0.08, 0.6);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x2a3340,
      roughness: 0.4,
      metalness: 0.65,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xf2a93b,
      emissive: 0x8a5210,
      emissiveIntensity: 0.5,
      roughness: 0.35,
      metalness: 0.5,
    });
    this.lockboxResources.geos.push(boxGeo, trimGeo);
    this.lockboxResources.mats.push(bodyMat, trimMat);

    const box = new THREE.Mesh(boxGeo, bodyMat);
    box.position.y = 0.24;
    const band = new THREE.Mesh(trimGeo, trimMat);
    band.position.y = 0.42;
    grp.add(box, band);
    grp.visible = false;
    this.scene.add(grp);
    this.rafiLockboxMesh = grp;
  }

  public syncWorldActivityVisuals(
    completedMissions: readonly string[],
    completedSideActivities: readonly string[],
  ): void {
    if (!this.rafiLockboxMesh) return;
    const unlocked =
      !this.isInsideInterior() &&
      completedMissions.includes('m6_cold_coffee') &&
      !completedSideActivities.includes('side_rafi_stash');
    this.rafiLockboxMesh.visible = unlocked;
  }

  public isInsideInterior(): boolean {
    return this.activeBuild !== null;
  }

  public getActiveInteriorId(): InteriorId | null {
    return this.activeBuild ? this.activeBuild.def.id : null;
  }

  public getActiveBuild(): InteriorBuildResult | null {
    return this.activeBuild;
  }

  public getExteriorReturn(): { x: number; y: number; z: number; yaw: number } | null {
    return this.exteriorReturn;
  }

  public getInteriorNpcById(id: string): InteriorNpcRuntime | null {
    return this.activeNpcs.find((n) => n.spec.id === id) ?? null;
  }

  public getActiveNpcs(): readonly InteriorNpcRuntime[] {
    return this.activeNpcs;
  }

  public enter(
    id: InteriorId,
    completedMissions: readonly string[],
    timePhase: TimePhase,
    activeMissionId: string | null = null,
  ): {
    def: BuildingEntranceDef;
    spawnX: number;
    spawnY: number;
    spawnZ: number;
    spawnYaw: number;
  } {
    if (this.activeBuild) {
      this.exit();
    }

    const build = InteriorBuilder.build(id, this.physics);
    this.activeBuild = build;
    this.scene.add(build.group);

    this.exteriorReturn = {
      x: build.def.exitSpawnX,
      y: build.def.exitSpawnY,
      z: build.def.exitSpawnZ,
      yaw: build.def.outwardYaw,
    };

    if (!this.npcBuilder) {
      this.npcBuilder = new NPCAppearanceBuilder();
    }

    const isEveningOrNight = timePhase === 'EVENING' || timePhase === 'NIGHT';
    for (const bp of build.npcBlueprints) {
      const s = bp.spec;
      if (s.requiresMissionActive && s.requiresMissionActive !== activeMissionId) {
        continue;
      }
      const missionM9MersadOverride = s.id === 'int-club-mersad' && activeMissionId === 'm9_midnight_shift';
      if (s.requiresMissionCompleted && !completedMissions.includes(s.requiresMissionCompleted) && !missionM9MersadOverride) {
        continue;
      }
      if (s.requiresNightOrEvening && !isEveningOrNight && !s.requiresMissionActive && !missionM9MersadOverride) {
        continue;
      }
      const rig = this.npcBuilder.build(bp.appearance);
      const wx = INTERIOR_ORIGIN.x + s.localX;
      const wy = INTERIOR_ORIGIN.y + s.localY;
      const wz = INTERIOR_ORIGIN.z + s.localZ;
      rig.root.position.set(wx, wy, wz);
      rig.root.rotation.y = s.yaw;
      rig.setDetailLod(0);
      this.scene.add(rig.root);
      this.activeNpcs.push({
        spec: s,
        rig,
        worldX: wx,
        worldY: wy,
        worldZ: wz,
        baseYaw: s.yaw,
        talking: false,
      });
    }

    this.transitionTimer = 0.45;
    return {
      def: build.def,
      spawnX: INTERIOR_ORIGIN.x + build.def.entryLocalX,
      spawnY: INTERIOR_ORIGIN.y + 0.05,
      spawnZ: INTERIOR_ORIGIN.z + build.def.entryLocalZ,
      spawnYaw: build.def.entryYaw,
    };
  }

  public exit(): { x: number; y: number; z: number; yaw: number } | null {
    const ret = this.exteriorReturn;
    this.clearActiveInteriorNpcs();
    if (this.activeBuild) {
      this.scene.remove(this.activeBuild.group);
      this.activeBuild.dispose();
      this.activeBuild = null;
    }
    this.exteriorReturn = null;
    this.transitionTimer = 0.4;
    return ret;
  }

  private clearActiveInteriorNpcs(): void {
    for (const npc of this.activeNpcs) {
      this.scene.remove(npc.rig.root);
      npc.rig.dispose();
    }
    this.activeNpcs = [];
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    activeTalkingNpcId: string | null = null,
  ): void {
    this.transitionTimer = Math.max(0, this.transitionTimer - dt);
    if (!this.activeBuild) return;

    this.animTime += dt;
    const t = this.animTime;
    this.activeBuild.updateDynamic?.(t);

    for (let i = 0; i < this.activeNpcs.length; i++) {
      const n = this.activeNpcs[i];
      const r = n.rig;
      const isTalking = n.talking || (activeTalkingNpcId && n.spec.id === activeTalkingNpcId);

      if (r.skeletal) {
        if (isTalking) {
          const dx = playerX - n.worldX;
          const dz = playerZ - n.worldZ;
          r.root.rotation.y = Math.atan2(-dx, -dz);
          r.setExpression('happy');
          r.skeletal.playLocomotion(
            n.spec.behavior === 'sitting'
              ? 'sit'
              : n.spec.specialId === 'amir'
                ? 'npc_amir_idle'
                : 'idle',
            0.16,
            1.0,
          );
        } else {
          r.root.rotation.y = n.baseYaw;
          if (n.spec.behavior === 'sitting') {
            r.setExpression('happy');
            r.skeletal.playLocomotion('sit', 0.16, 1.0);
          } else if (n.spec.behavior === 'dancing') {
            r.setExpression('happy');
            r.skeletal.playLocomotion(
              n.spec.specialId === 'mersad' ? 'npc_mersad_idle' : 'dance',
              0.16,
              1.05,
            );
          } else if (n.spec.behavior === 'workout') {
            r.setExpression('angry');
            r.skeletal.playLocomotion(
              n.spec.specialId === 'sajjad' ? 'npc_sajjad_flex' : 'weights',
              0.16,
              1.0,
            );
          } else {
            r.setExpression(n.spec.behavior === 'chatting' ? 'happy' : 'neutral');
            r.skeletal.playLocomotion('idle', 0.2, 1.0);
          }
        }
        r.skeletal.updateMixer(dt);
        continue;
      }

      if (isTalking) {
        const dx = playerX - n.worldX;
        const dz = playerZ - n.worldZ;
        r.root.rotation.y = Math.atan2(-dx, -dz);
        r.setExpression('happy');
        r.hips.position.y = n.spec.behavior === 'sitting' ? 0.56 : 0.88;
        if (n.spec.behavior === 'sitting') {
          r.leftLegPivot.rotation.set(1.38, 0, 0);
          r.rightLegPivot.rotation.set(1.38, 0, 0);
          r.leftShinPivot.rotation.set(-1.35, 0, 0);
          r.rightShinPivot.rotation.set(-1.35, 0, 0);
        }
        const g = Math.sin(t * 4.0 + i);
        r.torsoPivot.rotation.set(0, g * 0.08, 0);
        r.headPivot.rotation.set(Math.sin(t * 2.8) * 0.05, g * 0.06, 0);
        r.leftArmPivot.rotation.set(0.28 + g * 0.14, 0, -0.1);
        r.rightArmPivot.rotation.set(0.32 - g * 0.14, 0, 0.1);
        r.leftForearmPivot.rotation.set(0.75, 0, 0);
        r.rightForearmPivot.rotation.set(0.85, 0, 0);
        continue;
      }

      r.root.rotation.y = n.baseYaw;
      if (n.spec.behavior === 'sitting') {
        r.setExpression('happy');
        r.hips.position.y = 0.56;
        r.torsoPivot.rotation.set(-0.04, Math.sin(t * 0.7 + n.spec.seedOffset) * 0.04, 0);
        r.headPivot.rotation.set(0.02, Math.sin(t * 0.9 + n.spec.seedOffset) * 0.14, 0);
        r.leftLegPivot.rotation.set(1.38, 0, 0);
        r.rightLegPivot.rotation.set(1.38, 0, 0);
        r.leftShinPivot.rotation.set(-1.35, 0, 0);
        r.rightShinPivot.rotation.set(-1.35, 0, 0);
        r.leftArmPivot.rotation.set(0.32, 0, -0.09);
        r.rightArmPivot.rotation.set(0.32, 0, 0.09);
        r.leftForearmPivot.rotation.set(0.72, 0, 0);
        r.rightForearmPivot.rotation.set(0.72, 0, 0);
      } else if (n.spec.behavior === 'dancing') {
        const beat = Math.sin(t * 5.2 + n.spec.seedOffset);
        r.setExpression('happy');
        r.hips.position.y = 0.88 + Math.abs(beat) * 0.045;
        r.hips.rotation.y = beat * 0.14;
        r.torsoPivot.rotation.set(-0.03, -beat * 0.16, Math.cos(t * 2.6 + i) * 0.05);
        r.headPivot.rotation.set(beat * 0.07, Math.sin(t * 2.2 + i) * 0.2, 0);
        r.leftArmPivot.rotation.set(0.45 + beat * 0.42, 0, -0.28);
        r.rightArmPivot.rotation.set(0.45 - beat * 0.42, 0, 0.28);
        r.leftForearmPivot.rotation.set(0.95, 0, 0.2);
        r.rightForearmPivot.rotation.set(0.95, 0, -0.2);
      } else if (n.spec.behavior === 'workout') {
        if (n.spec.specialId === 'sajjad') {
          const flex = Math.sin(t * 2.2);
          r.setExpression(flex > 0 ? 'angry' : 'happy');
          r.hips.position.y = 0.88;
          r.torsoPivot.rotation.set(0.05, Math.sin(t * 1.1) * 0.08, 0);
          r.headPivot.rotation.set(-0.04, Math.sin(t * 0.9) * 0.12, 0);
          r.leftArmPivot.rotation.set(0.24, 0, -1.42);
          r.rightArmPivot.rotation.set(0.24, 0, 1.42);
          r.leftForearmPivot.rotation.set(0.26, 0, -1.65 - flex * 0.12);
          r.rightForearmPivot.rotation.set(0.26, 0, 1.65 + flex * 0.12);
        } else {
          const curl = 0.5 + 0.5 * Math.sin(t * 3.1 + n.spec.seedOffset);
          r.setExpression('angry');
          r.hips.position.y = 0.88 - curl * 0.025;
          r.leftArmPivot.rotation.set(0.22 + curl * 0.3, 0, -0.18);
          r.rightArmPivot.rotation.set(0.22 + curl * 0.3, 0, 0.18);
          r.leftForearmPivot.rotation.set(0.35 + curl * 1.35, 0, 0);
          r.rightForearmPivot.rotation.set(0.35 + curl * 1.35, 0, 0);
        }
      } else {
        // tending counter, chatting, or browsing
        const sway = Math.sin(t * 1.8 + n.spec.seedOffset);
        r.setExpression(n.spec.behavior === 'chatting' ? 'happy' : 'neutral');
        r.hips.position.y = 0.88 + sway * 0.008;
        r.torsoPivot.rotation.set(0.01, sway * 0.05, 0);
        r.headPivot.rotation.set(0, Math.sin(t * 0.9 + n.spec.seedOffset) * 0.14, 0);
        r.leftArmPivot.rotation.set(-0.04, 0, -0.07);
        r.rightArmPivot.rotation.set(0.06, 0, 0.07);
        r.leftForearmPivot.rotation.set(0.22, 0, 0);
        r.rightForearmPivot.rotation.set(0.26, 0, 0);
      }
    }
  }

  public findNearbyAction(
    px: number,
    py: number,
    pz: number,
    inVehicle: boolean,
    completedMissions: readonly string[] = [],
    completedSideActivities: readonly string[] = [],
    priorityNpcId: string | null = null,
    priorityActivityKind: 'workout' | 'dance' | 'shop' | null = null,
  ): NearbyInteriorAction | null {
    if (inVehicle) return null;

    if (this.activeBuild) {
      const lx = px - INTERIOR_ORIGIN.x;
      const ly = py - INTERIOR_ORIGIN.y;
      const lz = pz - INTERIOR_ORIGIN.z;

      if (priorityNpcId) {
        for (const npc of this.activeNpcs) {
          if (npc.spec.id !== priorityNpcId) continue;
          const d = Math.hypot(px - npc.worldX, pz - npc.worldZ);
          if (d <= 3.15 && Math.abs(py - npc.worldY) < 2.2) {
            return {
              kind: 'interior_npc',
              promptText: `talk to ${npc.spec.name} (Mission)`,
              mobileLabel: `Talk: ${npc.spec.name} ★`,
              distance: d,
              interiorNpc: npc,
            };
          }
        }
      }

      let best: NearbyInteriorAction | null = null;
      let bestDist = Infinity;

      for (const ia of this.activeBuild.interactables) {
        const d = Math.hypot(lx - ia.localX, lz - ia.localZ);
        const matchesPriority =
          priorityActivityKind === 'workout'
            ? ia.kind === 'workout_weights' || ia.kind === 'workout_bag'
            : priorityActivityKind === 'dance'
              ? ia.kind === 'dance'
              : priorityActivityKind === 'shop'
                ? ia.kind === 'shop'
                : false;
        const effectiveDist = matchesPriority ? d - 1.25 : d;
        if (d <= ia.radius && Math.abs(ly - ia.localY) < 2.2 && effectiveDist < bestDist) {
          bestDist = effectiveDist;
          best = {
            kind: 'interior_interactable',
            promptText: ia.promptAction,
            mobileLabel: ia.label,
            distance: d,
            interactable: ia,
          };
        }
      }

      for (const npc of this.activeNpcs) {
        const d = Math.hypot(px - npc.worldX, pz - npc.worldZ);
        if (d <= 2.9 && d < bestDist - 0.15) {
          bestDist = d;
          best = {
            kind: 'interior_npc',
            promptText: `talk to ${npc.spec.name}`,
            mobileLabel: `Talk: ${npc.spec.name}`,
            distance: d,
            interiorNpc: npc,
          };
        }
      }

      return best;
    }

    // Outdoors: check enterable building doorways & world activities
    let bestDoor: NearbyInteriorAction | null = null;
    let bestDoorDist = Infinity;
    for (const b of ENTERABLE_BUILDINGS) {
      const d = Math.hypot(px - b.doorX, pz - b.doorZ);
      if (d <= 2.65 && Math.abs(py - b.doorY) < 2.0 && d < bestDoorDist) {
        bestDoorDist = d;
        bestDoor = {
          kind: 'enter_building',
          promptText: `enter ${b.title}`,
          mobileLabel: `Enter ${b.shortLabel}`,
          distance: d,
          building: b,
        };
      }
    }
    if (bestDoor) return bestDoor;

    let bestWorld: NearbyInteriorAction | null = null;
    let bestWorldDist = Infinity;
    for (const w of this.worldActivities) {
      if (w.requiresMissionCompleted && !completedMissions.includes(w.requiresMissionCompleted)) {
        continue;
      }
      if (w.sideActivityId && completedSideActivities.includes(w.sideActivityId)) {
        continue;
      }
      const d = Math.hypot(px - w.x, pz - w.z);
      if (d <= w.radius && Math.abs(py - w.y) < 2.2 && d < bestWorldDist) {
        bestWorldDist = d;
        bestWorld = {
          kind: 'world_activity',
          promptText: w.promptAction,
          mobileLabel:
            w.kind === 'sit'
              ? 'Sit Down'
              : w.kind === 'vending'
                ? 'Buy Soda ($5)'
                : w.kind === 'story_stash'
                  ? 'Open Lockbox'
                  : 'Work Out',
          distance: d,
          worldSpot: w,
        };
      }
    }
    return bestWorld;
  }

  public getAllEntrances(): readonly BuildingEntranceDef[] {
    return ENTERABLE_BUILDINGS;
  }

  public getWorldActivities(): readonly WorldActivitySpot[] {
    return this.worldActivities;
  }

  public dispose(): void {
    this.exit();
    if (this.rafiLockboxMesh) {
      this.scene.remove(this.rafiLockboxMesh);
      this.rafiLockboxMesh = null;
    }
    for (const g of this.lockboxResources.geos) g.dispose();
    for (const m of this.lockboxResources.mats) m.dispose();
    this.lockboxResources.geos = [];
    this.lockboxResources.mats = [];
    this.npcBuilder?.dispose();
    this.npcBuilder = null;
  }
}
