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

export class WeaponManager {
  private scene: THREE.Scene;
  private saveSystem: SaveSystem;
  private audio: AudioSystem;
  private meshBuilder = new WeaponMeshBuilder();

  private equippedWeapon: WeaponId = 'fists';
  private ownedWeapons = new Set<WeaponId>(['fists']);
  private magAmmo: Record<WeaponId, number> = { fists: 0, bat: 0, pistol: 12, smg: 28 };
  private reserveAmmo: Record<WeaponId, number> = { fists: 0, bat: 0, pistol: 24, smg: 56 };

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
    this.magAmmo = { fists: 0, bat: 0, pistol: 12, smg: 28 };
    this.reserveAmmo = { fists: 0, bat: 0, pistol: 24, smg: 56 };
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
      const add = bonusAmmo > 0 ? bonusAmmo : spec.ammoPackSize;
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
    const prev = this.reserveAmmo[id] ?? 0;
    if (prev >= spec.maxReserve) return false;
    this.reserveAmmo[id] = Math.min(spec.maxReserve, prev + amount);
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

  public update(
    dt: number,
    player: PlayerController,
    inInterior: boolean,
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

    // Inside interiors: allow punching gym bag, prevent discharge of firearms indoors
    if (insideInterior) {
      if (spec.category !== 'melee') {
        this.hooks.onToast('SAFE ZONE', 'Firearms holstered indoors.', 2.0);
        this.fireCooldown = 0.3;
        return false;
      }
      if (interiorBagAction) {
        interiorBagAction();
        this.fireCooldown = spec.fireIntervalSec;
        return true;
      }
      return player.tryStartPunch(this.equippedWeapon === 'bat' ? 'bat' : 'fists');
    }

    // Melee combat (Fists or Alloy Bat)
    if (spec.category === 'melee') {
      const mode = this.equippedWeapon === 'bat' ? 'bat' : 'fists';
      if (!player.tryStartPunch(mode)) return false;
      this.fireCooldown = spec.fireIntervalSec;

      const p = player.getTelemetry();
      const fwd = player.getForwardVector();
      const hitNpc = npcManager.findPunchTargets(p.x, p.y + 0.9, p.z, fwd.x, fwd.z, spec.range);
      if (!hitNpc) return true;

      const dmg = Math.round(spec.damage * (1 + Math.max(0, fitnessLevel - 1) * 0.08));
      const outcome = hitNpc.takeDamage(dmg, p.x, p.z, true);
      if (this.equippedWeapon === 'bat') {
        this.audio.playBatHit();
      } else {
        this.audio.playPunchHit();
      }
      this.hooks.onHitMarker(outcome.knockedOut);

      this.handleNpcAttackConsequences(hitNpc, outcome.knockedOut, player, npcManager, companionManager, crimeSystem, false);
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
      const outcome = npcHit.npc.takeDamage(dmg, p.x, p.z, true);
      this.audio.playPunchHit();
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
        if (hitVeh && hitVeh.isTraffic) {
          hitVeh.heaveVel -= 0.45;
          npcManager.notifyViolenceAt(hitVeh.x, hitVeh.z, true, 24);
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
    this.tracerGeo.dispose();
    this.tracerMat.dispose();
    this.meshBuilder.dispose();
  }
}
