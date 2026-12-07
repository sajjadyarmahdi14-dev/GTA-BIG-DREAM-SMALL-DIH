import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { AudioSystem } from '../audio/AudioSystem.ts';
import type { EffectsManager } from '../effects/EffectsManager.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type {
  InteractableWorldObject,
  WorldImpactOutcome,
  WorldImpactPayload,
  WorldInteractionSystem,
} from '../physics/WorldInteractionSystem.ts';

interface DynamicTree {
  id: string;
  x: number;
  groundY: number;
  z: number;
  scale: number;
  pivot: THREE.Group;
  stump: THREE.Mesh;
  collider: RAPIER.Collider | null;
  hp: number;
  maxHp: number;
  felled: boolean;
  windPhase: number;
  shakeTimer: number;
  shakeX: number;
  shakeZ: number;
  fallDirX: number;
  fallDirZ: number;
  fallAngle: number;
  fallVel: number;
  fellBounced: boolean;
  settled: boolean;
  crushChecked: boolean;
}

export class TreePhysicsSystem {
  private rootGroup = new THREE.Group();
  private trees: DynamicTree[] = [];
  private activeFallQueue: DynamicTree[] = [];
  private activeShakeQueue: DynamicTree[] = [];

  private physics: PhysicsWorld;
  private effects: EffectsManager;
  private audio: AudioSystem;
  private interaction: WorldInteractionSystem;

  private sharedGeos: THREE.BufferGeometry[] = [];
  private geoCache = new Map<string, THREE.BufferGeometry>();
  private barkMat: THREE.MeshStandardMaterial;
  private foliageMatA: THREE.MeshStandardMaterial;
  private foliageMatB: THREE.MeshStandardMaterial;
  private windTime = 0;
  private exteriorHidden = false;

  public onTreeFallHitNpc?: (x: number, y: number, z: number, dirX: number, dirZ: number) => void;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    barkMat: THREE.MeshStandardMaterial,
    foliageMatA: THREE.MeshStandardMaterial,
    foliageMatB: THREE.MeshStandardMaterial,
    effects: EffectsManager,
    audio: AudioSystem,
    interaction: WorldInteractionSystem,
  ) {
    this.physics = physics;
    this.barkMat = barkMat;
    this.foliageMatA = foliageMatA;
    this.foliageMatB = foliageMatB;
    this.effects = effects;
    this.audio = audio;
    this.interaction = interaction;
    scene.add(this.rootGroup);
  }

  public setExteriorHidden(hidden: boolean): void {
    this.exteriorHidden = hidden;
    this.rootGroup.visible = !hidden;
  }

  private getGeo(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let g = this.geoCache.get(key);
    if (!g) {
      g = create();
      this.geoCache.set(key, g);
      this.sharedGeos.push(g);
    }
    return g;
  }

  public addTree(
    id: string,
    x: number,
    z: number,
    groundY: number,
    scale = 1.0,
    withCollider = true,
  ): void {
    const trunkH = 3.2 * scale;
    const trunkR = 0.28 * scale;

    const pivot = new THREE.Group();
    pivot.position.set(x, groundY, z);

    const trunkGeo = this.getGeo(`trunk_${scale.toFixed(2)}`, () =>
      new THREE.CylinderGeometry(trunkR * 0.68, trunkR * 1.12, trunkH, 7),
    );
    const trunk = new THREE.Mesh(trunkGeo, this.barkMat);
    trunk.position.set(0, trunkH / 2, 0);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    pivot.add(trunk);

    const limbGeo = this.getGeo(`limb_${scale.toFixed(2)}`, () =>
      new THREE.CylinderGeometry(trunkR * 0.34, trunkR * 0.56, 1.45 * scale, 6),
    );
    for (const [bx, bz, rx, rz] of [
      [-0.45, 0.25, 0.28, 0.44],
      [0.48, -0.32, -0.24, -0.42],
    ]) {
      const limb = new THREE.Mesh(limbGeo, this.barkMat);
      limb.position.set(bx * scale, trunkH * 0.88, bz * scale);
      limb.rotation.set(rx, 0, rz);
      limb.castShadow = true;
      pivot.add(limb);
    }

    const clusters: Array<[number, number, number, number, boolean]> = [
      [0, trunkH + 1.05 * scale, 0, 1.75 * scale, true],
      [-0.95 * scale, trunkH + 0.72 * scale, 0.55 * scale, 1.25 * scale, false],
      [0.92 * scale, trunkH + 0.85 * scale, -0.45 * scale, 1.3 * scale, false],
      [-0.32 * scale, trunkH + 1.78 * scale, -0.58 * scale, 1.28 * scale, true],
      [0.48 * scale, trunkH + 1.9 * scale, 0.36 * scale, 1.15 * scale, false],
    ];
    for (const [cx, cy, cz, radius, useA] of clusters) {
      const cGeo = this.getGeo(`canopy_${radius.toFixed(2)}`, () => new THREE.IcosahedronGeometry(radius, 1));
      const canopy = new THREE.Mesh(cGeo, useA ? this.foliageMatA : this.foliageMatB);
      canopy.position.set(cx, cy, cz);
      canopy.castShadow = useA;
      canopy.receiveShadow = true;
      pivot.add(canopy);
    }

    // Short stump revealed when trunk snaps off cleanly
    const stumpGeo = this.getGeo(`stump_${scale.toFixed(2)}`, () =>
      new THREE.CylinderGeometry(trunkR * 0.92, trunkR * 1.15, 0.55 * scale, 7),
    );
    const stump = new THREE.Mesh(stumpGeo, this.barkMat);
    stump.position.set(x, groundY + 0.275 * scale, z);
    stump.visible = false;

    this.rootGroup.add(pivot, stump);

    let collider: RAPIER.Collider | null = null;
    if (withCollider) {
      collider = this.physics.addStaticCylinder({
        id,
        centerX: x,
        centerY: groundY + trunkH / 2,
        centerZ: z,
        radius: trunkR * 1.25,
        halfHeight: trunkH / 2,
        surface: 'PROP',
      });
    }

    const tree: DynamicTree = {
      id,
      x,
      groundY,
      z,
      scale,
      pivot,
      stump,
      collider,
      hp: 115 * scale,
      maxHp: 115 * scale,
      felled: false,
      windPhase: (x * 0.13 + z * 0.19) % (Math.PI * 2),
      shakeTimer: 0,
      shakeX: 0,
      shakeZ: 0,
      fallDirX: 0,
      fallDirZ: 1,
      fallAngle: 0,
      fallVel: 0,
      fellBounced: false,
      settled: false,
      crushChecked: false,
    };
    this.trees.push(tree);

    if (collider) {
      const interactable: InteractableWorldObject = {
        id,
        material: 'foliage',
        x,
        y: groundY + 1.5,
        z,
        breakMomentumThreshold: 14.5,
        plowMomentumLoss: 0.16,
        isDestroyed: () => tree.felled,
        onImpact: (payload) => this.handleImpact(tree, payload),
      };
      this.interaction.registerObject(collider.handle, interactable);
    }
  }

  private handleImpact(t: DynamicTree, payload: WorldImpactPayload): WorldImpactOutcome {
    if (t.felled) {
      return {
        handled: false,
        material: 'foliage',
        broken: true,
        cracked: true,
        plowThrough: true,
        momentumLossRatio: 0,
      };
    }

    const vehicleMom =
      payload.source === 'vehicle_impact'
        ? payload.impulse * (payload.vehicleMassFactor ?? 1.0)
        : 0;
    const hardRam = payload.source === 'vehicle_impact' && vehicleMom >= 14.5;
    const dmg = hardRam ? t.maxHp + 10 : payload.damage;
    t.hp = Math.max(0, t.hp - dmg);

    // Burst leaf & bark particles whenever struck!
    this.effects.spawnMaterialImpact(
      'foliage',
      payload.pointX,
      t.groundY + 2.8 * t.scale,
      payload.pointZ,
      payload.dirX,
      0.3,
      payload.dirZ,
      1.2,
      t.groundY,
    );
    this.effects.spawnMaterialImpact(
      'wood',
      payload.pointX,
      payload.pointY,
      payload.pointZ,
      -payload.dirX,
      0.2,
      -payload.dirZ,
      0.65,
      t.groundY,
    );

    if (t.hp > 0) {
      t.shakeTimer = 0.72;
      t.shakeX = payload.dirX;
      t.shakeZ = payload.dirZ;
      if (!this.activeShakeQueue.includes(t)) {
        this.activeShakeQueue.push(t);
      }
      this.audio.playWoodBreak();
      return {
        handled: true,
        material: 'foliage',
        broken: false,
        cracked: false,
        plowThrough: false,
        momentumLossRatio: 0,
      };
    }

    // Snap & fell tree!
    t.felled = true;
    this.interaction.treesFelledCount++;
    if (t.collider) {
      this.interaction.unregisterCollider(t.collider.handle);
      this.physics.removeStaticCollider(t.collider);
      t.collider = null;
    }
    const len = Math.hypot(payload.dirX, payload.dirZ) || 1;
    t.fallDirX = payload.dirX / len;
    t.fallDirZ = payload.dirZ / len;
    t.fallVel = 0.9;
    t.stump.visible = true;
    t.pivot.position.y = t.groundY + 0.5 * t.scale;
    this.activeFallQueue.push(t);
    this.audio.playTreeSnap();

    return {
      handled: true,
      material: 'foliage',
      broken: true,
      cracked: true,
      plowThrough: hardRam,
      momentumLossRatio: hardRam ? 0.16 : 0,
    };
  }

  public update(dt: number, playerX: number, playerZ: number): void {
    this.windTime += dt;

    // 1. Visibility & breeze sway for nearby intact trees (zero allocations!)
    const visSq = 140 * 140;
    const swaySq = 68 * 68;
    for (let i = 0; i < this.trees.length; i++) {
      const t = this.trees[i];
      const dx = t.x - playerX;
      const dz = t.z - playerZ;
      const dSq = dx * dx + dz * dz;
      const visible = !this.exteriorHidden && dSq <= visSq;
      t.pivot.visible = visible;
      if (t.stump.visible) t.stump.visible = visible && t.felled;
      if (!visible || t.felled) continue;

      if (dSq <= swaySq && t.shakeTimer <= 0) {
        const w1 = Math.sin(this.windTime * 1.45 + t.windPhase);
        const w2 = Math.cos(this.windTime * 0.95 + t.windPhase * 1.7);
        t.pivot.rotation.z = w1 * 0.014;
        t.pivot.rotation.x = w2 * 0.011;
      }
    }

    // 2. Active impact wobble decay
    for (let i = this.activeShakeQueue.length - 1; i >= 0; i--) {
      const t = this.activeShakeQueue[i];
      if (t.felled || t.shakeTimer <= 0) {
        this.activeShakeQueue.splice(i, 1);
        continue;
      }
      t.shakeTimer = Math.max(0, t.shakeTimer - dt);
      const amp = Math.sin(t.shakeTimer * 24) * t.shakeTimer * 0.12;
      t.pivot.rotation.z = -t.shakeX * amp;
      t.pivot.rotation.x = t.shakeZ * amp;
    }

    // 3. Active felled trees tipping & landing dynamically
    for (let i = this.activeFallQueue.length - 1; i >= 0; i--) {
      const t = this.activeFallQueue[i];
      if (t.settled) {
        this.activeFallQueue.splice(i, 1);
        continue;
      }
      t.fallVel += Math.sin(Math.max(0.18, t.fallAngle)) * 4.8 * dt;
      t.fallAngle += t.fallVel * dt;
      const maxTip = 1.44;
      if (t.fallAngle >= maxTip) {
        t.fallAngle = maxTip;
        if (!t.crushChecked && this.onTreeFallHitNpc) {
          t.crushChecked = true;
          const tipX = t.x + t.fallDirX * 3.8 * t.scale;
          const tipZ = t.z + t.fallDirZ * 3.8 * t.scale;
          this.onTreeFallHitNpc(tipX, t.groundY, tipZ, t.fallDirX, t.fallDirZ);
        }
        if (!t.fellBounced && t.fallVel > 1.2) {
          t.fellBounced = true;
          t.fallVel = -t.fallVel * 0.25;
          this.effects.spawnMaterialImpact(
            'foliage',
            t.x + t.fallDirX * 3.4 * t.scale,
            t.groundY + 0.5,
            t.z + t.fallDirZ * 3.4 * t.scale,
            t.fallDirX,
            0.35,
            t.fallDirZ,
            1.4,
            t.groundY,
          );
          this.audio.playWoodBreak();
        } else {
          t.fallVel = 0;
          t.settled = true;
        }
      }
      // Rotate around horizontal axis perpendicular to fall vector
      t.pivot.rotation.set(t.fallDirZ * t.fallAngle, 0, -t.fallDirX * t.fallAngle);
    }
  }

  public getDebugStats(): {
    total: number;
    felled: number;
    nearestIntactTree: { id: string; x: number; y: number; z: number; felled: boolean; hp: number } | null;
  } {
    let felled = 0;
    let nearest: DynamicTree | null = null;
    let bestD = Infinity;
    for (const t of this.trees) {
      if (t.felled) felled++;
      else {
        const d = Math.hypot(t.x, t.z - 19);
        if (d < bestD) {
          bestD = d;
          nearest = t;
        }
      }
    }
    return {
      total: this.trees.length,
      felled,
      nearestIntactTree: nearest
        ? { id: nearest.id, x: nearest.x, y: nearest.groundY, z: nearest.z, felled: nearest.felled, hp: nearest.hp }
        : null,
    };
  }

  public dispose(): void {
    this.rootGroup.clear();
    for (const g of this.sharedGeos) g.dispose();
  }
}
