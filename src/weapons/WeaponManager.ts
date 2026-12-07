import * as THREE from 'three';
import type { AudioSystem } from '../audio/AudioSystem.ts';
import type { SaveSystem } from '../core/SaveSystem.ts';
import type { NPCEntity } from '../npcs/NPCEntity.ts';
import type { NPCManager } from '../npcs/NPCManager.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { PlayerController } from '../player/PlayerController.ts';
import type { CrimeWantedSystem } from '../sandbox/CrimeWantedSystem.ts';
import type { CompanionManager } from '../npcs/CompanionManager.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import type { EffectsManager } from '../effects/EffectsManager.ts';
import type { WorldInteractionSystem } from '../physics/WorldInteractionSystem.ts';
import { SIDEWALK_TOP_Y } from '../world/WorldMapData.ts';
import { WeaponMeshBuilder } from './WeaponMeshBuilder.ts';
import {
  WEAPON_ORDER,
  WEAPON_SPECS,
  type WeaponHudSnapshot,
  type WeaponId,
  type WeaponPickupSpawn,
} from './WeaponTypes.ts';

const CITY_WEAPON_PICKUPS: WeaponPickupSpawn[] = [
  {
    id: 'pickup-bat-sunview',
    weaponId: 'bat',
    x: 21.8,
    y: SIDEWALK_TOP_Y + 0.05,
    z: 8.6,
    ammoAmount: 0,
    respawnSec: 25,
    label: 'Alloy Slugger Bat',
  },
  {
    id: 'pickup-pistol-commerce',
    weaponId: 'pistol',
    x: 6.5,
    y: SIDEWALK_TOP_Y + 0.05,
    z: 49.5,
    ammoAmount: 24,
    respawnSec: 30,
    label: 'Kobra 9mm Pistol (+24 Ammo)',
  },
  {
    id: 'pickup-pistol-motel',
    weaponId: 'pistol',
    x: -74,
    y: SIDEWALK_TOP_Y + 0.05,
    z: 2.5,
    ammoAmount: 24,
    respawnSec: 30,
    label: 'Kobra 9mm Pistol (+24 Ammo)',
  },
  {
    id: 'pickup-smg-southport',
    weaponId: 'smg',
    x: -116,
    y: SIDEWALK_TOP_Y + 0.05,
    z: 141,
    ammoAmount: 56,
    respawnSec: 35,
    label: 'Viper MP-9 SMG (+56 Ammo)',
  },
  {
    id: 'pickup-smg-harborview',
    weaponId: 'smg',
    x: 201,
    y: SIDEWALK_TOP_Y + 0.05,
    z: -169,
    ammoAmount: 56,
    respawnSec: 35,
    label: 'Viper MP-9 SMG (+56 Ammo)',
  },
  {
    id: 'pickup-grenade-sunview',
    weaponId: 'grenade',
    x: -18,
    y: SIDEWALK_TOP_Y + 0.05,
    z: 14,
    ammoAmount: 3,
    respawnSec: 32,
    label: 'M67 Frag Grenades (+3)',
  },
  {
    id: 'pickup-grenade-construction',
    weaponId: 'grenade',
    x: -120,
    y: SIDEWALK_TOP_Y + 0.05,
    z: 185,
    ammoAmount: 3,
    respawnSec: 32,
    label: 'M67 Frag Grenades (+3)',
  },
];

interface ActivePickupRuntime {
  spec: WeaponPickupSpawn;
  mesh: THREE.Group;
  cooldown: number;
}

interface TracerBolt {
  mesh: THREE.Mesh;
  timer: number;
}

export interface CombatOutcomeHooks {
  onToast: (title: string, text: string, durationSec?: number) => void;
  onHitMarker: (isKillOrCrit: boolean) => void;
}

interface PendingMeleeWindow {
  delay: number;
  remainingWindow: number;
  damage: number;
  range: number;
  minDot: number;
  maxTargets: number;
  knockdown: boolean;
  impulseHoriz: number;
  impulseUp: number;
  hitZone: 'head' | 'torso' | 'legs';
  isBat: boolean;
  isKick: boolean;
  kindLabel: string;
  hitIds: Set<string>;
  worldHitDone: boolean;
}

interface ActiveThrownGrenade {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  bounces: number;
}

export interface CombatSystemsWiring {
  physics: PhysicsWorld;
  npcManager: NPCManager;
  companionManager: CompanionManager;
  crimeSystem: CrimeWantedSystem;
  vehicleManager: VehicleManager;
  interaction: WorldInteractionSystem;
  effects: EffectsManager;
}

export class WeaponManager {
  private scene: THREE.Scene;
  private saveSystem: SaveSystem;
  private audio: AudioSystem;
  private meshBuilder = new WeaponMeshBuilder();

  private equippedWeapon: WeaponId = 'fists';
  private ownedWeapons = new Set<WeaponId>(['fists']);
  private magAmmo: Record<WeaponId, number> = { fists: 0, bat: 0, pistol: 12, smg: 28, grenade: 1 };
  private reserveAmmo: Record<WeaponId, number> = { fists: 0, bat: 0, pistol: 24, smg: 56, grenade: 2 };

  private fireCooldown = 0;
  private reloadTimer = 0;
  private muzzleFlashTimer = 0;
  private attachedModel: THREE.Group | null = null;
  private attachedMuzzleFlash: THREE.Mesh | null = null;
  private muzzleLocalPos = new THREE.Vector3();

  private pickups: ActivePickupRuntime[] = [];
  private tracers: TracerBolt[] = [];
  private tracerGeo: THREE.BoxGeometry;
  private tracerMat: THREE.MeshBasicMaterial;
  private hooks: CombatOutcomeHooks;
  private combatSystems: CombatSystemsWiring | null = null;
  private pendingMeleeWindows: PendingMeleeWindow[] = [];
  private thrownGrenades: ActiveThrownGrenade[] = [];
  private lastMeleeKind = 'none';
  private grenadesThrown = 0;

  private rayOrigin = new THREE.Vector3();
  private rayDir = new THREE.Vector3();
  private muzzleWorld = new THREE.Vector3();
  private hitPoint = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    saveSystem: SaveSystem,
    audio: AudioSystem,
    playerWeaponMount: THREE.Group,
    hooks: CombatOutcomeHooks,
  ) {
    this.scene = scene;
    this.saveSystem = saveSystem;
    this.audio = audio;
    this.hooks = hooks;

    this.tracerGeo = new THREE.BoxGeometry(0.032, 0.032, 1);
    this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe285 });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.tracerGeo, this.tracerMat);
      m.visible = false;
      scene.add(m);
      this.tracers.push({ mesh: m, timer: 0 });
    }

    for (const sp of CITY_WEAPON_PICKUPS) {
      const mesh = this.meshBuilder.createPickupMesh(sp.weaponId);
      mesh.position.set(sp.x, sp.y, sp.z);
      scene.add(mesh);
      this.pickups.push({ spec: sp, mesh, cooldown: 0 });
    }

    this.syncFromSave();
    this.rebuildEquippedModel(playerWeaponMount);
  }

  public syncFromSave(): void {
    const save = this.saveSystem.get();
    this.ownedWeapons.clear();
    this.ownedWeapons.add('fists');
    if (save.weapons?.owned) {
      for (const w of save.weapons.owned) {
        if (w in WEAPON_SPECS) this.ownedWeapons.add(w as WeaponId);
      }
    }
    if (save.weapons?.mag) {
      for (const id of WEAPON_ORDER) {
        if (typeof save.weapons.mag[id] === 'number') {
          this.magAmmo[id] = Math.max(0, Math.min(WEAPON_SPECS[id].magSize, save.weapons.mag[id]!));
        }
      }
    }
    if (save.weapons?.reserve) {
      for (const id of WEAPON_ORDER) {
        if (typeof save.weapons.reserve[id] === 'number') {
          this.reserveAmmo[id] = Math.max(0, Math.min(WEAPON_SPECS[id].maxReserve, save.weapons.reserve[id]!));
        }
      }
    }
    const eq = save.weapons?.equipped as WeaponId | undefined;
    this.equippedWeapon = eq && this.ownedWeapons.has(eq) ? eq : 'fists';
  }

  private persistToSave(): void {
    const save = this.saveSystem.get();
    save.weapons = {
      owned: [...this.ownedWeapons],
      equipped: this.equippedWeapon,
      mag: { ...this.magAmmo },
      reserve: { ...this.reserveAmmo },
    };
    this.saveSystem.save();
  }

  public resetToDefault(mount: THREE.Group): void {
    this.ownedWeapons.clear();
    this.ownedWeapons.add('fists');
    this.equippedWeapon = 'fists';
    this.magAmmo = { fists: 0, bat: 0, pistol: 12, smg: 28, grenade: 1 };
    this.reserveAmmo = { fists: 0, bat: 0, pistol: 24, smg: 56, grenade: 2 };
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.persistToSave();
    this.rebuildEquippedModel(mount);
  }

  public getPickups(): ReadonlyArray<{ id: string; weaponId: WeaponId; x: number; y: number; z: number; available: boolean }> {
    return this.pickups.map((p) => ({
      id: p.spec.id,
      weaponId: p.spec.weaponId,
      x: p.spec.x,
      y: p.spec.y,
      z: p.spec.z,
      available: p.cooldown <= 0,
    }));
  }

  public getEquippedId(): WeaponId {
    return this.equippedWeapon;
  }

  public getEquippedGunKind(): 'pistol' | 'smg' | null {
    return this.equippedWeapon === 'pistol' || this.equippedWeapon === 'smg'
      ? this.equippedWeapon
      : null;
  }

  public hasWeapon(id: WeaponId): boolean {
    return this.ownedWeapons.has(id);
  }

  public grantWeapon(id: WeaponId, bonusAmmo = 0, mount?: THREE.Group, autoEquip = true): void {
    const spec = WEAPON_SPECS[id];
    const alreadyOwned = this.ownedWeapons.has(id);
    this.ownedWeapons.add(id);
    if (!alreadyOwned && spec.magSize > 0) {
      this.magAmmo[id] = spec.magSize;
    }
    if (spec.maxReserve > 0) {
      let add = bonusAmmo > 0 ? bonusAmmo : spec.ammoPackSize;
      if (id === 'grenade' && (this.magAmmo[id] ?? 0) <= 0 && add > 0) {
        this.magAmmo[id] = 1;
        add -= 1;
      } else if (!alreadyOwned && id === 'grenade' && bonusAmmo > 1) {
        add -= 1;
      }
      this.reserveAmmo[id] = Math.min(spec.maxReserve, (this.reserveAmmo[id] ?? 0) + add);
    }
    if (autoEquip && (id !== 'fists')) {
      this.equippedWeapon = id;
      this.reloadTimer = 0;
      if (mount) this.rebuildEquippedModel(mount);
    }
    this.persistToSave();
  }

  public addAmmo(id: WeaponId, amount: number): boolean {
    const spec = WEAPON_SPECS[id];
    if (spec.maxReserve <= 0) return false;
    let rem = amount;
    if (id === 'grenade' && (this.magAmmo[id] ?? 0) <= 0 && rem > 0) {
      this.magAmmo[id] = 1;
      rem -= 1;
    }
    const prev = this.reserveAmmo[id] ?? 0;
    if (rem > 0 && prev >= spec.maxReserve) return rem < amount;
    this.reserveAmmo[id] = Math.min(spec.maxReserve, prev + rem);
    this.persistToSave();
    return true;
  }

  public selectWeapon(id: WeaponId, mount: THREE.Group): boolean {
    if (!this.ownedWeapons.has(id)) return false;
    if (this.equippedWeapon === id) return true;
    this.equippedWeapon = id;
    this.reloadTimer = 0;
    this.fireCooldown = 0.08;
    this.rebuildEquippedModel(mount);
    this.persistToSave();
    this.audio.playUiClick();
    return true;
  }

  public cycleWeapon(mount: THREE.Group, dir: 1 | -1 = 1): WeaponId {
    const owned = WEAPON_ORDER.filter((id) => this.ownedWeapons.has(id));
    if (owned.length <= 1) return this.equippedWeapon;
    const idx = owned.indexOf(this.equippedWeapon);
    const next = owned[(idx + dir + owned.length) % owned.length];
    this.selectWeapon(next, mount);
    return next;
  }

  private rebuildEquippedModel(mount: THREE.Group): void {
    if (this.attachedModel) {
      mount.remove(this.attachedModel);
      this.attachedModel = null;
      this.attachedMuzzleFlash = null;
    }
    if (this.equippedWeapon === 'fists') return;
    const built = this.meshBuilder.createEquippedMesh(this.equippedWeapon);
    mount.add(built.group);
    this.attachedModel = built.group;
    this.attachedMuzzleFlash = built.muzzleFlash;
    this.muzzleLocalPos.copy(built.muzzleLocalPos);
  }

  public startReload(player: PlayerController): boolean {
    const spec = WEAPON_SPECS[this.equippedWeapon];
    if (spec.category === 'melee' || spec.magSize <= 0 || this.reloadTimer > 0) return false;
    const curMag = this.magAmmo[this.equippedWeapon] ?? 0;
    const curRes = this.reserveAmmo[this.equippedWeapon] ?? 0;
    if (curMag >= spec.magSize || curRes <= 0) return false;

    this.reloadTimer = spec.reloadSec;
    player.character.triggerReload(spec.reloadSec);
    this.audio.playReloadClick();
    return true;
  }

  private finishReload(): void {
    const id = this.equippedWeapon;
    const spec = WEAPON_SPECS[id];
    const curMag = this.magAmmo[id] ?? 0;
    const curRes = this.reserveAmmo[id] ?? 0;
    const needed = Math.max(0, spec.magSize - curMag);
    const take = Math.min(needed, curRes);
    this.magAmmo[id] = curMag + take;
    this.reserveAmmo[id] = curRes - take;
    this.audio.playReloadFinish();
    this.persistToSave();
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const slot = this.tracers.find((t) => t.timer <= 0) ?? this.tracers[0];
    const dist = from.distanceTo(to);
    if (dist < 0.15) return;
    slot.mesh.position.copy(from).lerp(to, 0.5);
    slot.mesh.scale.set(1, 1, dist);
    slot.mesh.lookAt(to);
    slot.mesh.visible = true;
    slot.timer = 0.065;
  }

  public setCombatSystems(systems: CombatSystemsWiring): void {
    this.combatSystems = systems;
  }

  public getCombatStats(): {
    lastMeleeKind: string;
    pendingStrikes: number;
    activeGrenades: number;
    grenadesThrown: number;
  } {
    return {
      lastMeleeKind: this.lastMeleeKind,
      pendingStrikes: this.pendingMeleeWindows.length,
      activeGrenades: this.thrownGrenades.length,
      grenadesThrown: this.grenadesThrown,
    };
  }

  public update(
    dt: number,
    player: PlayerController,
    inInterior: boolean,
    fitnessLevel = 1,
  ): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      if (this.muzzleFlashTimer === 0 && this.attachedMuzzleFlash) {
        this.attachedMuzzleFlash.visible = false;
      }
    }

    if (this.reloadTimer > 0) {
      this.reloadTimer = Math.max(0, this.reloadTimer - dt);
      if (this.reloadTimer === 0) {
        this.finishReload();
      }
    }

    for (const tr of this.tracers) {
      if (tr.timer > 0) {
        tr.timer = Math.max(0, tr.timer - dt);
        if (tr.timer === 0) tr.mesh.visible = false;
      }
    }

    if (this.combatSystems && !inInterior) {
      this.updatePendingMelee(dt, player, fitnessLevel);
      this.updateThrownGrenades(dt, player);
    }

    const p = player.getTelemetry();
    const spinT = performance.now() * 0.0022;
    for (const pk of this.pickups) {
      pk.mesh.visible = !inInterior && pk.cooldown <= 0;
      if (pk.cooldown > 0) {
        pk.cooldown = Math.max(0, pk.cooldown - dt);
        continue;
      }
      if (inInterior || player.isInVehicle() || player.isDead()) continue;
      pk.mesh.rotation.y = spinT;
      const d = Math.hypot(p.x - pk.spec.x, p.z - pk.spec.z);
      if (d < 1.35 && Math.abs(p.y - pk.spec.y) < 1.8) {
        const already = this.ownedWeapons.has(pk.spec.weaponId);
        this.grantWeapon(
          pk.spec.weaponId,
          pk.spec.ammoAmount,
          player.character.weaponMount,
          !already || this.equippedWeapon === 'fists',
        );
        pk.cooldown = pk.spec.respawnSec;
        this.audio.playConsumeItem();
        this.hooks.onToast('WEAPON PICKUP', `Acquired ${pk.spec.label}! (Tab for Wheel)`, 3.2);
      }
    }
  }

  private updatePendingMelee(dt: number, player: PlayerController, _fitnessLevel: number): void {
    const sys = this.combatSystems;
    if (!sys) return;
    if (player.isDead() || player.isInVehicle()) {
      this.pendingMeleeWindows.length = 0;
      return;
    }

    const p = player.getTelemetry();
    const fwd = player.getForwardVector();

    for (let i = this.pendingMeleeWindows.length - 1; i >= 0; i--) {
      const win = this.pendingMeleeWindows[i];
      if (win.delay > 0) {
        win.delay -= dt;
        continue;
      }
      win.remainingWindow -= dt;

      const hitNpcs = sys.npcManager.findMeleeTargetsInCone(
        p.x,
        p.y + 0.9,
        p.z,
        fwd.x,
        fwd.z,
        win.range,
        win.minDot,
        win.maxTargets,
      );

      for (const hitNpc of hitNpcs) {
        if (win.hitIds.has(hitNpc.spec.id)) continue;
        win.hitIds.add(hitNpc.spec.id);

        const outcome = hitNpc.takeDamage(win.damage, p.x, p.z, true, 'player', {
          hitZone: win.hitZone,
          knockdown: win.knockdown,
          impulseHoriz: win.impulseHoriz,
          impulseUp: win.impulseUp,
        });

        if (outcome.blocked) {
          this.audio.playBlockHit();
        } else {
          if (win.isBat) {
            this.audio.playBatHit();
          } else {
            this.audio.playPunchHit();
          }
          const hScale = hitNpc.spec.appearance.heightScale || 1;
          const impactY =
            win.hitZone === 'head'
              ? hitNpc.feetY + 1.56 * hScale
              : win.hitZone === 'legs'
                ? hitNpc.feetY + 0.58 * hScale
                : hitNpc.feetY + 1.05 * hScale;
          sys.effects.spawnMaterialImpact(
            'flesh',
            hitNpc.x,
            impactY,
            hitNpc.z,
            fwd.x,
            0.25,
            fwd.z,
            win.knockdown ? 1.4 : 0.9,
            hitNpc.feetY,
          );
          if (win.damage >= 18 || outcome.knockedOut) {
            sys.effects.spawnBloodDecal(hitNpc.x, hitNpc.feetY, hitNpc.z, outcome.knockedOut ? 0.95 : 0.58);
          }
          this.hooks.onHitMarker(outcome.knockedOut || win.knockdown);
          this.handleNpcAttackConsequences(
            hitNpc,
            outcome.knockedOut,
            player,
            sys.npcManager,
            sys.companionManager,
            sys.crimeSystem,
            false,
          );
        }
      }

      if (!win.worldHitDone) {
        win.worldHitDone = true;
        sys.interaction.applyMeleeCone(p.x, p.y + 1.0, p.z, fwd.x, fwd.z, win.range, {
          damage: win.damage,
          impulse: win.impulseHoriz,
          source: win.isKick ? 'kick' : win.isBat || win.kindLabel === 'uppercut' ? 'melee_heavy' : 'melee_light',
          attackerIsPlayer: true,
        });
      }

      if (win.remainingWindow <= 0) {
        this.pendingMeleeWindows.splice(i, 1);
      }
    }
  }

  private updateThrownGrenades(dt: number, player: PlayerController): void {
    const sys = this.combatSystems;
    if (!sys) return;

    for (let i = this.thrownGrenades.length - 1; i >= 0; i--) {
      const g = this.thrownGrenades[i];
      g.fuse -= dt;
      g.vy = Math.max(-28, g.vy - 20 * dt);

      const stepDx = g.vx * dt;
      const stepDy = g.vy * dt;
      const stepDz = g.vz * dt;
      const stepDist = Math.hypot(stepDx, stepDy, stepDz);

      if (stepDist > 0.002) {
        const hit = sys.physics.castCapsuleShape(
          { x: g.x, y: g.y, z: g.z },
          { x: stepDx / stepDist, y: stepDy / stepDist, z: stepDz / stepDist },
          0.01,
          0.09,
          stepDist + 0.14,
          player.collider,
          undefined,
          true,
        );
        if (hit && hit.timeOfImpact <= stepDist + 0.12) {
          const hitX = g.x + (stepDx / stepDist) * Math.max(0, hit.timeOfImpact - 0.1);
          const hitY = g.y + (stepDy / stepDist) * Math.max(0, hit.timeOfImpact - 0.1);
          const hitZ = g.z + (stepDz / stepDist) * Math.max(0, hit.timeOfImpact - 0.1);
          g.x = hitX;
          g.y = hitY;
          g.z = hitZ;

          if (Math.abs(hit.normalY) > 0.55) {
            // Bounce / roll on ground
            g.vy = Math.abs(g.vy) > 1.8 ? Math.abs(g.vy) * 0.36 : 0;
            g.vx *= 0.62;
            g.vz *= 0.62;
          } else {
            // Wall / obstacle bounce using surface normal
            const dot = g.vx * hit.normalX + g.vz * hit.normalZ;
            if (dot < 0) {
              g.vx = (g.vx - 2 * dot * hit.normalX) * 0.55;
              g.vz = (g.vz - 2 * dot * hit.normalZ) * 0.55;
            }
          }
          g.bounces++;
          if (g.bounces <= 3 && Math.hypot(g.vx, g.vy, g.vz) > 1.4) {
            this.audio.playMetalHit(0.28);
          }
        } else {
          g.x += stepDx;
          g.y += stepDy;
          g.z += stepDz;
        }
      }

      g.mesh.position.set(g.x, g.y, g.z);
      g.mesh.rotation.x += dt * 7.5;
      g.mesh.rotation.z += dt * 5.2;

      if (g.fuse <= 0) {
        this.scene.remove(g.mesh);
        this.thrownGrenades.splice(i, 1);
        sys.interaction.triggerExplosion({
          x: g.x,
          y: g.y,
          z: g.z,
          radius: 9.8,
          maxDamage: 140,
          maxImpulse: 14.5,
          attackerIsPlayer: true,
        });
      }
    }
  }

  public tryKick(opts: {
    player: PlayerController;
    camera: THREE.Camera;
    insideInterior: boolean;
    interiorBagAction?: () => void;
    fitnessLevel: number;
  }): boolean {
    const { player, camera, insideInterior, interiorBagAction, fitnessLevel } = opts;
    if (player.isInVehicle() || player.isDead() || this.fireCooldown > 0 || this.reloadTimer > 0) {
      return false;
    }
    const camFwd = new THREE.Vector3();
    camera.getWorldDirection(camFwd);
    const camYaw = Math.atan2(-camFwd.x, -camFwd.z);
    const kickKind = player.tryStartKick(camYaw);
    if (!kickKind) return false;

    this.fireCooldown = 0.44;
    this.lastMeleeKind = kickKind;

    if (insideInterior) {
      interiorBagAction?.();
      return true;
    }

    const dmg = Math.round(28 * (1 + Math.max(0, fitnessLevel - 1) * 0.08));
    this.pendingMeleeWindows.push({
      delay: 0.14,
      remainingWindow: 0.12,
      damage: dmg,
      range: 2.55,
      minDot: 0.25,
      maxTargets: 2,
      knockdown: true,
      impulseHoriz: 7.4,
      impulseUp: 2.6,
      hitZone: 'torso',
      isBat: false,
      isKick: true,
      kindLabel: kickKind,
      hitIds: new Set<string>(),
      worldHitDone: false,
    });
    return true;
  }

  public tryAttackOrFire(opts: {
    player: PlayerController;
    camera: THREE.Camera;
    physics: PhysicsWorld;
    npcManager: NPCManager;
    vehicleManager: VehicleManager;
    companionManager: CompanionManager;
    crimeSystem: CrimeWantedSystem;
    insideInterior: boolean;
    interiorBagAction?: () => void;
    fitnessLevel: number;
  }): boolean {
    const {
      player,
      camera,
      physics,
      npcManager,
      vehicleManager,
      companionManager,
      crimeSystem,
      insideInterior,
      interiorBagAction,
      fitnessLevel,
    } = opts;

    if (player.isInVehicle() || player.isDead() || this.fireCooldown > 0 || this.reloadTimer > 0) {
      return false;
    }

    const spec = WEAPON_SPECS[this.equippedWeapon];

    // Inside interiors: allow punching gym bag, prevent discharge of firearms/explosives indoors
    if (insideInterior) {
      if (spec.category !== 'melee') {
        this.hooks.onToast('SAFE ZONE', 'Weapons holstered indoors.', 2.0);
        this.fireCooldown = 0.3;
        return false;
      }
      if (interiorBagAction) {
        interiorBagAction();
        this.fireCooldown = spec.fireIntervalSec;
        return true;
      }
      return player.tryStartMeleeAttack(this.equippedWeapon === 'bat' ? 'bat' : 'fists') !== null;
    }

    // Melee combat (Fists 5-move boxing combo OR Alloy Bat) with timed active hit windows
    if (spec.category === 'melee') {
      const mode = this.equippedWeapon === 'bat' ? 'bat' : 'fists';
      const camFwd = new THREE.Vector3();
      camera.getWorldDirection(camFwd);
      const aimYaw = Math.atan2(-camFwd.x, -camFwd.z);
      const moveKind = player.tryStartMeleeAttack(mode, aimYaw);
      if (!moveKind) return false;
      this.fireCooldown = spec.fireIntervalSec;
      this.lastMeleeKind = moveKind;

      const multMap: Record<typeof moveKind, { dmgMult: number; delay: number; knockdown: boolean; impH: number; impUp: number; zone: 'head' | 'torso' | 'legs'; dot: number; targets: number }> = {
        jab: { dmgMult: 0.9, delay: 0.08, knockdown: false, impH: 3.4, impUp: 0.4, zone: 'head', dot: 0.32, targets: 1 },
        cross: { dmgMult: 1.15, delay: 0.11, knockdown: false, impH: 4.5, impUp: 0.6, zone: 'head', dot: 0.28, targets: 1 },
        hook: { dmgMult: 1.28, delay: 0.12, knockdown: false, impH: 5.2, impUp: 0.8, zone: 'head', dot: 0.12, targets: 2 },
        body: { dmgMult: 1.12, delay: 0.11, knockdown: false, impH: 4.4, impUp: 0.5, zone: 'torso', dot: 0.25, targets: 1 },
        uppercut: { dmgMult: 1.48, delay: 0.14, knockdown: true, impH: 5.6, impUp: 3.4, zone: 'head', dot: 0.28, targets: 1 },
        bat: { dmgMult: 1.1, delay: 0.14, knockdown: true, impH: 6.8, impUp: 2.0, zone: 'torso', dot: -0.05, targets: 2 },
      };
      const cfg = multMap[moveKind];
      const dmg = Math.round(spec.damage * cfg.dmgMult * (1 + Math.max(0, fitnessLevel - 1) * 0.08));

      this.pendingMeleeWindows.push({
        delay: cfg.delay,
        remainingWindow: 0.12,
        damage: dmg,
        range: spec.range,
        minDot: cfg.dot,
        maxTargets: cfg.targets,
        knockdown: cfg.knockdown,
        impulseHoriz: cfg.impH,
        impulseUp: cfg.impUp,
        hitZone: cfg.zone,
        isBat: mode === 'bat',
        isKick: false,
        kindLabel: moveKind,
        hitIds: new Set<string>(),
        worldHitDone: false,
      });
      return true;
    }

    // Thrown Frag Grenade (Slot 5)
    if (spec.category === 'explosive') {
      let curMag = this.magAmmo.grenade ?? 0;
      if (curMag <= 0 && (this.reserveAmmo.grenade ?? 0) > 0) {
        curMag = 1;
        this.magAmmo.grenade = 1;
        this.reserveAmmo.grenade -= 1;
      }
      if (curMag <= 0) {
        this.audio.playEmptyClick();
        this.hooks.onToast('OUT OF GRENADES', 'Grab grenades at Jelly Mart or city pickups.', 2.2);
        this.fireCooldown = 0.35;
        return false;
      }

      const camFwd = new THREE.Vector3();
      camera.getWorldDirection(camFwd);
      const aimYaw = Math.atan2(-camFwd.x, -camFwd.z);
      if (!player.tryStartThrow(aimYaw)) return false;

      this.magAmmo.grenade = curMag - 1;
      if (this.magAmmo.grenade === 0 && (this.reserveAmmo.grenade ?? 0) > 0) {
        this.magAmmo.grenade = 1;
        this.reserveAmmo.grenade -= 1;
      }
      this.fireCooldown = spec.fireIntervalSec;
      this.grenadesThrown++;
      this.lastMeleeKind = 'throw';
      this.persistToSave();

      const p = player.getTelemetry();
      const { group } = this.meshBuilder.createEquippedMesh('grenade');
      const spawnX = p.x - Math.sin(aimYaw) * 0.45 + Math.cos(aimYaw) * 0.25;
      const spawnY = p.y + 1.48;
      const spawnZ = p.z - Math.cos(aimYaw) * 0.45 - Math.sin(aimYaw) * 0.25;
      group.position.set(spawnX, spawnY, spawnZ);
      this.scene.add(group);

      const throwSpeed = 16.5;
      const pitchBoost = Math.max(-0.15, camFwd.y) * 12 + 5.2;
      this.thrownGrenades.push({
        mesh: group,
        x: spawnX,
        y: spawnY,
        z: spawnZ,
        vx: camFwd.x * throwSpeed,
        vy: pitchBoost,
        vz: camFwd.z * throwSpeed,
        fuse: 1.65,
        bounces: 0,
      });
      return true;
    }

    // Firearm Shooting (Pistol / SMG)
    const curMag = this.magAmmo[this.equippedWeapon] ?? 0;
    if (curMag <= 0) {
      this.audio.playEmptyClick();
      this.fireCooldown = 0.28;
      if ((this.reserveAmmo[this.equippedWeapon] ?? 0) > 0) {
        this.startReload(player);
      }
      return false;
    }

    this.magAmmo[this.equippedWeapon] = curMag - 1;
    this.fireCooldown = spec.fireIntervalSec;
    this.persistToSave();

    // Face aim camera & play weapon recoil + flash + gunshot audio
    const p = player.getTelemetry();
    if (!player.isAiming()) {
      const camFwd = new THREE.Vector3();
      camera.getWorldDirection(camFwd);
      const aimYaw = Math.atan2(-camFwd.x, -camFwd.z);
      player.faceCameraImmediately(aimYaw);
    }
    player.character.triggerWeaponFire();
    if (this.attachedMuzzleFlash) {
      this.attachedMuzzleFlash.visible = true;
      this.attachedMuzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      this.muzzleFlashTimer = 0.055;
    }
    if (this.equippedWeapon === 'smg') {
      this.audio.playSmgShot();
    } else {
      this.audio.playPistolShot();
    }

    // Determine exact world ray along screen crosshair
    camera.getWorldPosition(this.rayOrigin);
    camera.getWorldDirection(this.rayDir);
    if (spec.spreadRad > 0) {
      this.rayDir.x += (Math.random() - 0.5) * spec.spreadRad;
      this.rayDir.y += (Math.random() - 0.5) * spec.spreadRad;
      this.rayDir.z += (Math.random() - 0.5) * spec.spreadRad;
      this.rayDir.normalize();
    }

    // Offset ray origin forward past camera-to-player-head distance so walls behind player never eat shots
    const camToPlayer = Math.hypot(this.rayOrigin.x - p.x, this.rayOrigin.z - p.z);
    const startOffset = Math.max(0.5, camToPlayer - 0.35);
    this.rayOrigin.addScaledVector(this.rayDir, startOffset);

    const worldHit = physics.castRay(
      { x: this.rayOrigin.x, y: this.rayOrigin.y, z: this.rayOrigin.z },
      { x: this.rayDir.x, y: this.rayDir.y, z: this.rayDir.z },
      spec.range,
      player.collider,
    );
    const wallDist = worldHit ? worldHit.distance : spec.range;

    const npcHit = npcManager.findBulletHit(
      this.rayOrigin.x,
      this.rayOrigin.y,
      this.rayOrigin.z,
      this.rayDir.x,
      this.rayDir.y,
      this.rayDir.z,
      wallDist,
    );

    if (this.attachedModel) {
      this.attachedModel.localToWorld(this.muzzleWorld.copy(this.muzzleLocalPos));
    } else {
      this.muzzleWorld.set(p.x, p.y + 1.35, p.z);
    }

    if (npcHit) {
      this.hitPoint.copy(this.rayOrigin).addScaledVector(this.rayDir, npcHit.distance);
      this.spawnTracer(this.muzzleWorld, this.hitPoint);

      const dmg = Math.round(spec.damage * (npcHit.isHeadshot ? spec.headshotMult : 1.0));
      const outcome = npcHit.npc.takeDamage(dmg, p.x, p.z, true, 'player', {
        hitZone: npcHit.hitZone,
        knockdown: npcHit.isHeadshot && dmg >= 38,
        impulseHoriz: spec.id === 'pistol' ? 4.8 : 3.2,
        impulseUp: npcHit.isHeadshot ? 1.8 : 0.6,
      });
      this.audio.playPunchHit();
      this.combatSystems?.effects.spawnMaterialImpact(
        'flesh',
        this.hitPoint.x,
        this.hitPoint.y,
        this.hitPoint.z,
        -this.rayDir.x,
        0.2,
        -this.rayDir.z,
        npcHit.isHeadshot ? 1.3 : 0.85,
        npcHit.npc.feetY,
      );
      this.combatSystems?.effects.spawnBloodDecal(
        npcHit.npc.x,
        npcHit.npc.feetY,
        npcHit.npc.z,
        outcome.knockedOut ? 0.95 : 0.55,
      );
      this.hooks.onHitMarker(outcome.knockedOut || npcHit.isHeadshot);
      this.handleNpcAttackConsequences(
        npcHit.npc,
        outcome.knockedOut,
        player,
        npcManager,
        companionManager,
        crimeSystem,
        true,
      );
    } else {
      this.hitPoint.copy(this.rayOrigin).addScaledVector(this.rayDir, wallDist);
      this.spawnTracer(this.muzzleWorld, this.hitPoint);
      if (worldHit) {
        const hitVeh = vehicleManager.getByCollider(worldHit.colliderHandle);
        if (hitVeh) {
          const vFwdX = -Math.sin(hitVeh.yaw);
          const vFwdZ = -Math.cos(hitVeh.yaw);
          const relX = this.hitPoint.x - hitVeh.x;
          const relZ = this.hitPoint.z - hitVeh.z;
          const localFwd = (relX * vFwdX + relZ * vFwdZ) / Math.max(0.8, hitVeh.spec.halfLength);
          const hitResult = hitVeh.applyDamage(spec.damage * 0.85, localFwd, 0.2);
          this.combatSystems?.effects.spawnMaterialImpact(
            'metal',
            this.hitPoint.x,
            this.hitPoint.y,
            this.hitPoint.z,
            -this.rayDir.x,
            0.35,
            -this.rayDir.z,
            0.9,
          );
          this.audio.playMetalHit(0.32);
          if (hitResult.justWrecked) {
            vehicleManager.handleWreckedVehicleExplosion(hitVeh);
          }
          npcManager.notifyViolenceAt(hitVeh.x, hitVeh.z, true, 24);
        } else {
          const hitOutcome = this.combatSystems?.interaction.applyImpactByHandle(
            worldHit.colliderHandle,
            {
              damage: spec.damage,
              impulse: spec.damage * 0.25,
              source: 'bullet',
              pointX: this.hitPoint.x,
              pointY: this.hitPoint.y,
              pointZ: this.hitPoint.z,
              dirX: this.rayDir.x,
              dirY: this.rayDir.y,
              dirZ: this.rayDir.z,
              attackerIsPlayer: true,
            },
          );
          if (!hitOutcome?.handled) {
            this.combatSystems?.effects.spawnMaterialImpact(
              'concrete',
              this.hitPoint.x,
              this.hitPoint.y,
              this.hitPoint.z,
              -this.rayDir.x,
              0.35,
              -this.rayDir.z,
              0.7,
            );
          }
        }
      }
      // Gunfire noise alerts nearby pedestrians/cops
      npcManager.notifyViolenceAt(p.x, p.z, true, 28);
    }

    if (this.magAmmo[this.equippedWeapon] === 0 && (this.reserveAmmo[this.equippedWeapon] ?? 0) > 0) {
      this.startReload(player);
    }
    return true;
  }

  private handleNpcAttackConsequences(
    hitNpc: NPCEntity,
    knockedOut: boolean,
    player: PlayerController,
    npcManager: NPCManager,
    companionManager: CompanionManager,
    crimeSystem: CrimeWantedSystem,
    gunshot: boolean,
  ): void {
    if (!hitNpc.spec.isMissionHostile) {
      npcManager.notifyViolenceAt(hitNpc.x, hitNpc.z, true, gunshot ? 28 : 20);
      companionManager.notifyPlayerAction('punch', crimeSystem.wantedLevel);
    }
    if (knockedOut) {
      player.addMoney(25 + Math.floor(Math.random() * 45));
    }
    if (!hitNpc.spec.isMissionHostile) {
      const crime = hitNpc.spec.role === 'police' ? 'cop_assault' : gunshot ? 'theft' : 'assault';
      const stars = crimeSystem.reportCrime(crime, this.audio);
      if (stars > 0) {
        companionManager.notifyPlayerAction('wanted', stars);
      }
    }
  }

  public getHudSnapshot(aiming: boolean): WeaponHudSnapshot {
    const spec = WEAPON_SPECS[this.equippedWeapon];
    return {
      equippedId: this.equippedWeapon,
      equippedName: spec.name,
      category: spec.category,
      mag: this.magAmmo[this.equippedWeapon] ?? 0,
      magSize: spec.magSize,
      reserve: this.reserveAmmo[this.equippedWeapon] ?? 0,
      reloading: this.reloadTimer > 0,
      reloadProgress:
        this.reloadTimer > 0 && spec.reloadSec > 0 ? 1 - this.reloadTimer / spec.reloadSec : 1,
      aiming,
      ownedWeapons: [...this.ownedWeapons],
      magByWeapon: { ...this.magAmmo },
      reserveByWeapon: { ...this.reserveAmmo },
    };
  }

  public dispose(): void {
    for (const tr of this.tracers) {
      this.scene.remove(tr.mesh);
    }
    for (const pk of this.pickups) {
      this.scene.remove(pk.mesh);
    }
    for (const g of this.thrownGrenades) {
      this.scene.remove(g.mesh);
    }
    this.thrownGrenades.length = 0;
    this.pendingMeleeWindows.length = 0;
    this.tracerGeo.dispose();
    this.tracerMat.dispose();
    this.meshBuilder.dispose();
  }
}
