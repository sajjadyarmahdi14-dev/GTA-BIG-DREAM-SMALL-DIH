import * as THREE from 'three';
import { AudioSystem } from '../audio/AudioSystem.ts';
import { VehicleAudio } from '../audio/VehicleAudio.ts';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera.ts';
import { CharacterShowcase, type ShowcaseViewMode } from '../characters/CharacterShowcase.ts';
import { NPCManager } from '../npcs/NPCManager.ts';
import { CompanionManager } from '../npcs/CompanionManager.ts';
import type { NPCEntity } from '../npcs/NPCEntity.ts';
import { getPedestrianDialogueTurn, getSpecialDialogueTurn } from '../npcs/NPCDialogueData.ts';
import type { DialogueChoice, DialogueTurn, FacialExpression, NPCBehaviorState } from '../npcs/NPCTypes.ts';
import { MissionManager } from '../missions/MissionManager.ts';
import type { MissionDecisionPrompt, MissionDialogueLine } from '../missions/MissionTypes.ts';
import { MissionUI } from '../missions/MissionUI.ts';
import { CinematicUI } from '../missions/CinematicUI.ts';
import { PHYSICS_FIXED_DT, PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { PlayerController } from '../player/PlayerController.ts';
import { CrimeWantedSystem } from '../sandbox/CrimeWantedSystem.ts';
import { CompanionHUD } from '../ui/CompanionHUD.ts';
import { DialogueUI } from '../ui/DialogueUI.ts';
import { HUD } from '../ui/HUD.ts';
import { MobileControls } from '../ui/MobileControls.ts';
import { PauseMenu } from '../ui/PauseMenu.ts';
import { PerfOverlay } from '../ui/PerfOverlay.ts';
import type { InteriorNpcRuntime } from '../interiors/InteriorManager.ts';
import { TrafficManager } from '../vehicles/TrafficManager.ts';
import { VehicleManager } from '../vehicles/VehicleManager.ts';
import { InteriorManager } from '../interiors/InteriorManager.ts';
import { ActivityMinigame } from '../interiors/ActivityMinigame.ts';
import { getBuildingDef, INTERIOR_ORIGIN, SHOP_ITEMS } from '../interiors/InteriorCatalog.ts';
import type { InteriorId, InventoryItemId, MenuItemId } from '../interiors/InteriorTypes.ts';
import { ShopModalUI, type ApartmentActionKind } from '../ui/ShopModalUI.ts';
import { CityBuilder } from '../world/CityBuilder.ts';
import { DestructibleWorld } from '../world/DestructibleWorld.ts';
import { TreePhysicsSystem } from '../world/TreePhysicsSystem.ts';
import { createSkyDomeController, type SkyDomeController } from '../world/SkyDome.ts';
import { TextureFactory, type WorldTextures } from '../world/TextureFactory.ts';
import { TimeOfDaySystem } from '../world/TimeOfDaySystem.ts';
import { getDistrictKindAt } from '../world/WorldMapData.ts';
import { EffectsManager } from '../effects/EffectsManager.ts';
import { WorldInteractionSystem } from '../physics/WorldInteractionSystem.ts';
import { WeaponManager } from '../weapons/WeaponManager.ts';
import { WEAPON_ORDER, type WeaponId } from '../weapons/WeaponTypes.ts';
import { WeaponWheelUI } from '../weapons/WeaponWheelUI.ts';
import { WorldMapModalUI } from '../ui/WorldMapModalUI.ts';
import { EventBus } from './EventBus.ts';
import { FullscreenManager } from './FullscreenManager.ts';
import { MagicSystem } from '../magic/MagicSystem.ts';
import { SPELL_ORDER } from '../magic/SpellTypes.ts';
import { MagicHUD } from '../ui/MagicHUD.ts';
import { CoopClient } from '../net/CoopClient.ts';
import { InputManager } from './InputManager.ts';
import { SaveSystem } from './SaveSystem.ts';
import { SettingsManager } from './Settings.ts';
import type { GameSettings, QualityTier, TimeOfDayMode } from './Types.ts';

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private sunLight: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private skyDome!: SkyDomeController;
  private envTex: THREE.CanvasTexture | null = null;
  private sunOffset = new THREE.Vector3(65, 92, 42);
  private timeOfDay = new TimeOfDaySystem();

  private events = new EventBus();
  private settingsManager = new SettingsManager();
  private magicSystem!: MagicSystem;
  private magicHUD!: MagicHUD;
  private coopClient!: CoopClient;
  private hitstopTimer = 0;
  private magicKeyHandler!: (e: KeyboardEvent) => void;
  private coopPanelEl: HTMLDivElement | null = null;
  private saveSystem = new SaveSystem();
  private audio = new AudioSystem();
  private vehicleAudio = new VehicleAudio(this.audio);
  private input: InputManager;
  private textures!: WorldTextures;
  private physics!: PhysicsWorld;
  private city!: CityBuilder;
  private player!: PlayerController;
  private vehicleManager!: VehicleManager;
  private trafficManager!: TrafficManager;
  private npcManager!: NPCManager;
  private companionManager = new CompanionManager();
  private crimeSystem = new CrimeWantedSystem();
  private missionManager!: MissionManager;
  private missionUI!: MissionUI;
  private cinematicUI!: CinematicUI;
  private cameraController!: ThirdPersonCamera;
  private hud!: HUD;
  private dialogueUI!: DialogueUI;
  private companionHUD!: CompanionHUD;
  private mobileControls!: MobileControls;
  private pauseMenu!: PauseMenu;
  private perfOverlay = new PerfOverlay();
  private characterShowcase!: CharacterShowcase;
  private interiorManager!: InteriorManager;
  private shopModalUI!: ShopModalUI;
  private fullscreenManager!: FullscreenManager;
  private weaponManager!: WeaponManager;
  private weaponWheelUI!: WeaponWheelUI;
  private worldMapUI!: WorldMapModalUI;
  private activityMinigame!: ActivityMinigame;
  private effects!: EffectsManager;
  private worldInteraction!: WorldInteractionSystem;
  private destructibles!: DestructibleWorld;
  private treePhysics!: TreePhysicsSystem;

  private activeDialogueNpc: NPCEntity | null = null;
  private activeInteriorDialogueNpc: InteriorNpcRuntime | null = null;
  private dialoguePrevState: NPCBehaviorState = 'Idle';
  private scriptedDialogueQueue: MissionDialogueLine[] = [];
  private scriptedDialogueIndex = 0;
  private activeScriptedNpcId: string | null = null;
  private activeDecisionPrompt: MissionDecisionPrompt | null = null;
  private wantedClearedTimer = 0;
  private activityToast: { speaker: string; text: string; timer: number } | null = null;

  private paused = false;
  private disposed = false;
  private rafId = 0;
  private lastTimeMs = 0;
  private physicsAccum = 0;
  private fps = 60;
  private lastFrameMs = 16.7;
  private frameCounter = 0;
  private fpsTimer = 0;
  private camTargetTmp = new THREE.Vector3();
  private camExcludeHandles = new Set<number>();
  private cinematicFrameTmp = {
    posX: 0,
    posY: 0,
    posZ: 0,
    lookX: 0,
    lookY: 0,
    lookZ: 0,
    fov: 52,
  };

  private constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !MobileControls.isTouchCapable(),
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xc8b49c, 0.0029);

    this.sunLight = new THREE.DirectionalLight(0xffe1b0, 2.2);
    this.input = new InputManager(canvas);
  }

  public static async launch(
    canvas: HTMLCanvasElement,
    onProgress: (pct: number, label: string) => void,
  ): Promise<Game> {
    onProgress(15, 'Initializing 3D WebGL Renderer...');
    const game = new Game(canvas);
    await game.init(onProgress);
    return game;
  }

  private async init(onProgress: (pct: number, label: string) => void): Promise<void> {
    const initialSettings = this.settingsManager.get();
    this.audio.setVolume(initialSettings.masterVolume);

    onProgress(35, 'Initializing Rapier 3D Physics...');
    this.physics = await PhysicsWorld.create();

    onProgress(50, 'Synthesizing Procedural City Textures...');
    this.textures = TextureFactory.createAll();
    this.setupAtmosphereAndLighting();

    onProgress(68, 'Constructing Jelly City Roads, Colliders & Destructibles...');
    this.effects = new EffectsManager(this.scene, initialSettings.effectsIntensity);
    this.worldInteraction = new WorldInteractionSystem(this.physics, this.effects, this.audio);
    this.destructibles = new DestructibleWorld(
      this.scene,
      this.physics,
      this.textures,
      this.effects,
      this.audio,
      this.worldInteraction,
    );
    const treeBarkMat = new THREE.MeshStandardMaterial({ map: this.textures.bark, roughness: 0.92 });
    const treeLeafMatA = new THREE.MeshStandardMaterial({ color: 0x3b6b33, roughness: 0.88 });
    const treeLeafMatB = new THREE.MeshStandardMaterial({ color: 0x4b7d39, roughness: 0.86 });
    this.treePhysics = new TreePhysicsSystem(
      this.scene,
      this.physics,
      treeBarkMat,
      treeLeafMatA,
      treeLeafMatB,
      this.effects,
      this.audio,
      this.worldInteraction,
    );
    this.city = new CityBuilder(
      this.scene,
      this.physics,
      this.textures,
      this.destructibles,
      this.treePhysics,
    );
    const blueprint = this.city.build();
    this.timeOfDay.setNightTargets(this.city.getNightEmissiveTargets());

    onProgress(82, 'Spawning Vehicles, Traffic & Living NPCs...');
    this.vehicleManager = new VehicleManager(this.scene, this.physics);
    this.vehicleManager.setWorldHooks({
      interaction: this.worldInteraction,
      effects: this.effects,
      audio: this.audio,
      onVehicleWrecked: (wreckedV) => {
        if (this.vehicleManager.activeVehicle === wreckedV) {
          const dims = this.player.getDimensions();
          const exitPose = this.vehicleManager.findSafeExitPose(
            wreckedV,
            dims.halfHeight,
            dims.radius,
            this.player.collider.handle,
          );
          this.vehicleManager.exitActiveVehicle();
          this.player.exitVehicleAt(exitPose.x, exitPose.y, exitPose.z, exitPose.yaw);
          this.companionManager.onPlayerExitVehicle(wreckedV, this.physics);
          this.mobileControls.setDrivingMode(false);
          this.hud.setInteractionPrompt(null);
          this.vehicleAudio.playExit();
        }
      },
    });
    this.timeOfDay.registerVehicleHeadlightMaterial(this.vehicleManager.getHeadlightMaterial());
    this.vehicleManager.spawnInitialParkedVehicles();
    this.trafficManager = new TrafficManager(this.vehicleManager, this.physics);
    this.trafficManager.spawnInitialTraffic();

    this.npcManager = new NPCManager(this.scene, this.physics);
    this.npcManager.spawnInitialPopulation(blueprint.npcAnchors, blueprint.benchAnchors);
    this.interiorManager = new InteriorManager(this.scene, this.physics, blueprint);
    if (this.saveSystem.get().completedMissions.includes('m1_first_contact')) {
      const amir = this.npcManager.getSpecialNPC('amir');
      if (amir) {
        amir.memory.trustedPlayer = true;
        amir.memory.suspicionStage = 4;
      }
    }
    this.destructibles.onPropHitNpc = (px, py, pz, vx, vz, dmg) => {
      for (const npc of this.npcManager.getAllNPCs()) {
        if (!npc.isAlive() || npc.state === 'RidingVehicle') continue;
        if (Math.hypot(npc.x - px, npc.z - pz) < 1.25 && Math.abs(npc.y - py) < 2.2) {
          npc.takeDamage(dmg, px - vx * 0.2, pz - vz * 0.2, false, 'prop', {
            hitZone: 'torso',
            knockdown: dmg >= 14,
            impulseUp: 1.8,
            impulseHoriz: Math.max(3.5, Math.hypot(vx, vz) * 0.6),
          });
        }
      }
    };
    this.treePhysics.onTreeFallHitNpc = (tx, _ty, tz, dirX, dirZ) => {
      for (const npc of this.npcManager.getAllNPCs()) {
        if (!npc.isAlive() || npc.state === 'RidingVehicle') continue;
        if (Math.hypot(npc.x - tx, npc.z - tz) < 2.4) {
          npc.takeDamage(32, tx - dirX * 2, tz - dirZ * 2, false, 'tree', {
            hitZone: 'torso',
            knockdown: true,
            impulseUp: 2.2,
            impulseHoriz: 5.5,
          });
        }
      }
    };
    this.npcManager.onVehicleStruckNpc = (npc, vehicle, byPlayer) => {
      const sp = Math.hypot(vehicle.velX ?? 0, vehicle.velZ ?? 0) || Math.abs(vehicle.speed);
      if (sp > 3.2) {
        this.effects.spawnMaterialImpact(
          'flesh',
          npc.x,
          npc.feetY + 1.0,
          npc.z,
          npc.vx,
          1.2,
          npc.vz,
          Math.min(1.6, sp / 9),
          npc.feetY,
        );
        this.effects.spawnBloodDecal(npc.x, npc.feetY, npc.z, sp > 11 ? 1.05 : 0.65);
        this.audio.playPunchHit();
      }
      if (!byPlayer) return;
      this.npcManager.notifyViolenceAt(npc.x, npc.z, true, 22);
      const stars = this.crimeSystem.reportCrime(
        npc.spec.role === 'police' ? 'cop_assault' : 'hit_and_run',
        this.audio,
      );
      this.companionManager.notifyPlayerAction('wanted', stars);
    };

    onProgress(92, 'Spawning Character, Weapons, HUD & Touch Controls...');
    this.input.setKeybinds(this.settingsManager.getKeybinds());
    this.fullscreenManager = new FullscreenManager(document.documentElement, (fsState) => {
      this.hud?.setFullscreenState(fsState.active, fsState.supported);
      this.mobileControls?.setFullscreenState(fsState.active);
      this.pauseMenu?.syncFullscreenState();
    });

    this.player = new PlayerController(
      this.scene,
      this.physics,
      this.audio,
      blueprint.spawnPoint,
    );
    this.player.setMoney(this.saveSystem.get().cash);
    this.player.onMoneyChange = (cash) => this.saveSystem.updateCash(cash);
    this.player.onWastedCompleted = () => this.handlePlayerWastedSequence();

    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.cameraController = new ThirdPersonCamera(aspect);
    this.cameraController.reset(blueprint.spawnPoint.yaw, 0.26);
    this.characterShowcase = new CharacterShowcase(this.scene, aspect, () => this.handleShowcaseClosed());

    this.hud = new HUD(
      blueprint,
      () => this.input.queueInteract(),
      () => this.input.queueTalk(),
      () => this.handleInventoryToggle(),
      () => this.handleMuteToggle(),
      () => this.handleMapToggle(),
      () => this.handleWeaponWheelToggle(),
      () => this.handleFullscreenToggle(),
    );
    const fsInit = this.fullscreenManager.getState();
    this.hud.setFullscreenState(fsInit.active, fsInit.supported);

    this.weaponManager = new WeaponManager(
      this.scene,
      this.saveSystem,
      this.audio,
      this.player.character.weaponMount,
      {
        onToast: (title, text, sec) => this.showActivityToast(title, text, sec),
        onHitMarker: (crit) => this.weaponWheelUI?.triggerHitMarker(crit),
      },
    );
    this.weaponManager.setCombatSystems({
      physics: this.physics,
      npcManager: this.npcManager,
      companionManager: this.companionManager,
      crimeSystem: this.crimeSystem,
      vehicleManager: this.vehicleManager,
      interaction: this.worldInteraction,
      effects: this.effects,
    });
    this.worldInteraction.setExplosionHooks({
      getPlayerPosition: () => {
        const pt = this.player.getTelemetry();
        return {
          x: pt.x,
          y: pt.y,
          z: pt.z,
          colliderHandle: this.player.collider.handle,
          inVehicle: this.player.isInVehicle(),
        };
      },
      damagePlayer: (damage, vx, vy, vz, srcX, srcZ) => {
        if (damage > 0) {
          this.player.takeDamage(damage, srcX, srcZ);
        }
        this.player.applyExternalImpulse(vx, vy, vz, 0.45);
      },
      affectNpcsInBlast: (x, y, z, radius, maxDamage, _maxImpulse, attackerIsPlayer, checkLos) => {
        this.npcManager.affectNpcsInBlast(x, y, z, radius, maxDamage, checkLos, (npc, _dmg, killed) => {
          this.effects.spawnBloodDecal(npc.x, npc.feetY, npc.z, killed ? 1.1 : 0.65);
          if (attackerIsPlayer && killed) {
            this.player.addMoney(25 + Math.floor(Math.random() * 45));
          }
        });
      },
      affectVehiclesInBlast: (x, y, z, radius, maxDamage, maxImpulse, sourceVehicleId) => {
        this.vehicleManager.affectVehiclesInBlast(
          x,
          y,
          z,
          radius,
          maxDamage,
          maxImpulse,
          sourceVehicleId,
        );
      },
      notifyViolence: (x, z, byPlayer, radius) => {
        this.npcManager.notifyViolenceAt(x, z, byPlayer, radius);
        if (byPlayer) {
          const stars = this.crimeSystem.reportCrime('explosion', this.audio);
          if (stars > 0) {
            this.companionManager.notifyPlayerAction('wanted', stars);
          }
        }
      },
    });
    this.weaponWheelUI = new WeaponWheelUI(
      (weaponId) => {
        this.weaponManager.selectWeapon(weaponId, this.player.character.weaponMount);
      },
      () => {
        if (!this.isModalOrDialogueOpen()) {
          this.input.setDialogueOpen(false);
          this.hud.setDialogueOpen(false);
        }
      },
    );
    this.worldMapUI = new WorldMapModalUI(blueprint, () => {
      if (!this.isModalOrDialogueOpen()) {
        this.input.setDialogueOpen(false);
        this.hud.setDialogueOpen(false);
      }
    });

    // Phase 14: Magic System, EventBus wiring, and offline-first Co-op Foundation
    this.events.on('camera:shake', ({ intensity, durationSec }) => {
      this.cameraController?.addShake(intensity, durationSec);
    });
    this.events.on('camera:fovKick', ({ deltaFov }) => {
      this.cameraController?.addFovKick(deltaFov);
    });
    this.events.on('physics:hitstop', ({ durationSec }) => {
      this.hitstopTimer = Math.max(this.hitstopTimer, Math.min(0.06, durationSec));
    });
    this.events.on('ui:toast', ({ speaker, text, durationSec }) => {
      this.showActivityToast(speaker, text, durationSec ?? 2.0);
    });

    this.magicSystem = new MagicSystem(this.scene, {
      physics: this.physics,
      worldInteraction: this.worldInteraction,
      effects: this.effects,
      audio: this.audio,
      events: this.events,
    });

    const castActiveSpell = (): void => {
      if (this.paused || this.isModalOrDialogueOpen()) return;
      const p = this.player.getTelemetry();
      const camDir = new THREE.Vector3();
      this.cameraController.camera.getWorldDirection(camDir);
      camDir.normalize();
      this.magicSystem.castSelected({
        playerX: p.x,
        playerY: p.y,
        playerZ: p.z,
        playerYaw: p.yaw,
        playerColliderHandle: this.player.collider.handle,
        aimDirX: camDir.x,
        aimDirY: camDir.y,
        aimDirZ: camDir.z,
        inVehicle: this.player.isInVehicle(),
        healPlayer: (amount) => this.player.heal(amount, 20),
        blinkPlayer: (toX, toY, toZ) => this.player.teleportTo(toX, toY, toZ),
      });
    };

    this.magicHUD = new MagicHUD({
      onSelect: (id) => this.magicSystem.selectSpell(id),
      onCast: () => castActiveSpell(),
    });

    this.coopClient = new CoopClient(this.scene, this.events);
    this.events.on('coop:spell', (ev) => {
      this.magicSystem.playRemoteSpellFx(
        ev.spellId,
        ev.originX,
        ev.originY,
        ev.originZ,
        ev.dirX,
        ev.dirY,
        ev.dirZ,
        ev.targetX,
        ev.targetY,
        ev.targetZ,
      );
    });

    this.magicKeyHandler = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (this.paused || this.isModalOrDialogueOpen()) return;
      if (e.code === 'KeyG') {
        castActiveSpell();
      } else if (e.code === 'KeyQ') {
        this.magicSystem.cycleSpell(1);
      } else if (e.code === 'Digit6') {
        this.magicSystem.selectSpell(SPELL_ORDER[0]);
      } else if (e.code === 'Digit7') {
        this.magicSystem.selectSpell(SPELL_ORDER[1]);
      } else if (e.code === 'Digit8') {
        this.magicSystem.selectSpell(SPELL_ORDER[2]);
      } else if (e.code === 'Digit9') {
        this.magicSystem.selectSpell(SPELL_ORDER[3]);
      } else if (e.code === 'Digit0') {
        this.magicSystem.selectSpell(SPELL_ORDER[4]);
      } else if (e.code === 'Minus') {
        this.magicSystem.selectSpell(SPELL_ORDER[5]);
      }
    };
    window.addEventListener('keydown', this.magicKeyHandler);

    this.mountCoopPausePanel();
    this.activityMinigame = new ActivityMinigame({
      onRepScored: (isPerfect, streak, reps, _target, kind) => {
        if (kind === 'dance') {
          this.player.setActivityAnimation('dance', 1.4);
          this.player.heal(isPerfect ? 4 : 2, 35);
          this.audio.playConsumeItem();
          const save = this.saveSystem.get();
          save.activityProgress.clubVisits += 1;
          this.saveSystem.save();
          this.missionManager.handleInteriorActivity('dance');
        } else {
          this.player.setActivityAnimation(kind, 1.4);
          this.player.heal(isPerfect ? 5 : 3, 30);
          if (kind === 'bag') this.audio.playPunchHit();
          else this.audio.playWorkoutRep();
          this.saveSystem.recordWorkoutRep();
          this.missionManager.handleInteriorActivity('workout');
          if (streak >= 3 && isPerfect) {
            this.audio.playMissionComplete();
          }
        }
        void reps;
      },
      onComplete: (summary) => {
        const save = this.saveSystem.get();
        if (summary.mode === 'dance') {
          if (
            save.completedMissions.includes('m7_two_doors_down') &&
            this.saveSystem.completeSideActivity('side_mersad_viplist')
          ) {
            this.player.addMoney(350);
            this.audio.playMissionComplete();
            this.showActivityToast(
              'VIP GUEST LIST',
              'Mersad cleared the Mirage VIP payout (+$350 Promoter Bonus)!',
              3.6,
            );
          } else if (summary.completedFullSet) {
            this.player.addMoney(40);
            this.audio.playCashRegister();
            this.showActivityToast(
              'MIRAGE CROWD TIP',
              `Cleared ${summary.repsScored} beat moves (Best Streak x${summary.maxStreak})! +$40 Tip`,
              3.2,
            );
          } else if (summary.repsScored > 0) {
            this.showActivityToast('CLUB MIRAGE', `Grooved for ${summary.repsScored} moves on the floor.`, 2.4);
          }
        } else {
          const level = save.activityProgress.fitnessLevel;
          const totalReps = save.activityProgress.workoutReps;
          if (
            this.interiorManager.getActiveInteriorId() === 'iron_temple_gym' &&
            totalReps >= 3 &&
            save.completedMissions.includes('m5_heavy_diplomacy') &&
            this.saveSystem.completeSideActivity('side_sajjad_sparring')
          ) {
            this.player.addMoney(250);
            this.audio.playMissionComplete();
            this.showActivityToast(
              'IRON TEMPLE PR',
              `Sajjad Challenge Complete! Fitness Lv.${level} (+$250 Locker Bounty)`,
              3.6,
            );
          } else if (summary.completedFullSet) {
            this.player.addMoney(30);
            this.audio.playMissionComplete();
            this.showActivityToast(
              'IRON TEMPLE SET',
              `Set Complete (${summary.maxStreak}x streak)! Fitness Lv.${level} (+Stamina Perk & +$30)`,
              3.4,
            );
          } else if (summary.repsScored > 0) {
            this.showActivityToast('WORKOUT SAVED', `Completed ${summary.repsScored} reps • Fitness Lv.${level}`, 2.6);
          }
        }
      },
    });
    this.shopModalUI = new ShopModalUI({
      onClose: () => {
        if (!this.isModalOrDialogueOpen()) {
          this.input.setDialogueOpen(false);
          this.hud.setDialogueOpen(false);
        }
      },
      onBuyItem: (venueId, itemId) => this.handleShopPurchase(venueId, itemId),
      onUseInventoryItem: (itemId) => this.handleConsumeInventoryItem(itemId),
      onApartmentAction: (action) => this.handleApartmentAction(action),
      getWeaponSnapshot: () => this.weaponManager.getHudSnapshot(this.player.isAiming()),
      getStateSnapshot: () => ({
        cash: this.player.getMoney(),
        health: this.player.getTelemetry().health,
        stamina: this.player.getTelemetry().stamina,
        timeLabel: `${this.timeOfDay.getSnapshot().clockText} • ${this.timeOfDay.getSnapshot().phase}`,
        save: this.saveSystem.get(),
      }),
    });
    this.dialogueUI = new DialogueUI(
      (choice) => this.handleDialogueChoice(choice),
      () => this.handleSkipCutscene(),
    );
    this.cinematicUI = new CinematicUI(() => {
      if (!this.isModalOrDialogueOpen()) {
        this.input.setDialogueOpen(false);
        this.hud.setDialogueOpen(false);
      }
    });
    this.missionUI = new MissionUI(
      (missionId) => {
        this.input.setDialogueOpen(false);
        this.hud.setDialogueOpen(false);
        this.missionManager.startMission(missionId);
      },
      () => {
        this.input.setDialogueOpen(false);
        this.hud.setDialogueOpen(false);
      },
      () => this.input.queueTalk(),
    );
    this.missionManager = new MissionManager(this.scene, this.saveSystem, {
      onShowMissionIntro: (mission) => {
        this.closeDialogue(false);
        this.input.setDialogueOpen(true);
        this.hud.setDialogueOpen(true);
        this.missionUI.setMissionPrompt(null);
        this.hud.setTalkPrompt(null);
        this.mobileControls.setCanTalk(false);
        this.missionUI.showIntro(mission);
        this.audio.playUiClick();
      },
      onShowStageDialogue: (lines) => {
        this.closeDialogue(false);
        this.scriptedDialogueQueue = lines;
        this.scriptedDialogueIndex = 0;
        this.showNextScriptedDialogue();
      },
      onShowMissionDecision: (decision) => {
        this.closeDialogue(false);
        this.activeDecisionPrompt = decision;
        this.activeScriptedNpcId = decision.npcId ?? null;
        this.input.setDialogueOpen(true);
        this.hud.setDialogueOpen(true);
        this.missionUI.setMissionPrompt(null);
        this.hud.setTalkPrompt(null);
        this.mobileControls.setCanTalk(false);
        const curCash = this.player.getMoney();
        this.dialogueUI.showTurn({
          speakerName: decision.speaker,
          speakerRole: decision.role,
          text: decision.text,
          isMajorDecision: true,
          decisionKicker: decision.kicker ?? 'CONSEQUENTIAL DECISION',
          choices: decision.options.map((opt, idx) => {
            const cantAfford = Boolean(opt.spendCash && opt.spendCash > curCash);
            return {
              id: opt.id,
              label: opt.label,
              action: 'mission_decision',
              decisionOptionIndex: idx,
              badge: opt.intentTag,
              consequenceHint: opt.stakesHint,
              disabled: cantAfford,
              disabledReason: cantAfford ? `Need $${opt.spendCash}` : undefined,
            };
          }),
        });
        this.audio.playUiClick();
      },
      onShowCinematic: (card, onDone) => {
        this.input.setDialogueOpen(true);
        this.hud.setDialogueOpen(true);
        this.missionUI.setMissionPrompt(null);
        this.hud.setTalkPrompt(null);
        this.mobileControls.setCanTalk(false);
        this.cinematicUI.show(card, onDone);
        this.audio.playUiClick();
      },
      onTriggerEffect: (effect) => {
        if (effect === 'trigger_ambush_wanted_2') {
          const stars = this.crimeSystem.reportCrime('cop_assault', this.audio);
          const pNow = this.player.getPosition();
          this.npcManager.notifyViolenceAt(pNow.x, pNow.z, true, 26);
          this.companionManager.notifyPlayerAction('wanted', stars);
        } else if (effect === 'trigger_ambush_wanted_1') {
          const stars = this.crimeSystem.reportCrime('theft', this.audio);
          const pNow = this.player.getPosition();
          this.npcManager.notifyViolenceAt(pNow.x, pNow.z, true, 20);
          this.companionManager.notifyPlayerAction('wanted', stars);
        } else if (effect === 'ensure_evening_or_night') {
          if (this.timeOfDay.getSnapshot().phase === 'DAY') {
            this.timeOfDay.setMode('auto');
            this.settingsManager.update({ timeOfDay: 'auto' });
            this.timeOfDay.setHours(21.5);
          }
        } else if (effect === 'ensure_day') {
          if (this.timeOfDay.getSnapshot().phase !== 'DAY') {
            this.timeOfDay.setMode('auto');
            this.settingsManager.update({ timeOfDay: 'auto' });
            this.timeOfDay.setHours(13.0);
          }
        } else if (effect === 'recruit_amir' || effect === 'recruit_sajjad' || effect === 'recruit_mersad') {
          const specialId =
            effect === 'recruit_amir' ? 'amir' : effect === 'recruit_sajjad' ? 'sajjad' : 'mersad';
          const npc = this.npcManager.getSpecialNPC(specialId);
          if (npc) {
            npc.memory.trustedPlayer = true;
            npc.memory.suspicionStage = 4;
            const stance = this.saveSystem.get().relationships[specialId]?.stance;
            this.companionManager.recruit(npc, this.vehicleManager.activeVehicle, stance);
          }
        } else if (effect === 'dismiss_companion') {
          this.companionManager.dismiss(this.vehicleManager.activeVehicle, this.physics);
        }
      },
      onSpawnMissionHostile: (spec) => {
        this.npcManager.spawnMissionHostile(spec);
      },
      onClearMissionActors: () => {
        this.npcManager.clearMissionActors();
      },
      isNpcAlive: (npcId) => Boolean(this.npcManager.getNpcById(npcId)?.isAlive()),
      onMissionStarted: (mission) => {
        this.audio.playMissionStart();
        this.missionUI.showBanner(
          'start',
          mission.chapter ? `CHAPTER ${mission.order} STARTED` : 'MISSION STARTED',
          mission.title,
          mission.stages[0]?.label ?? '',
          3.6,
        );
      },
      onObjectiveUpdated: (mission, stage) => {
        this.audio.playUiClick();
        this.missionUI.showBanner('objective', 'OBJECTIVE UPDATED', mission.title, stage.label, 3.0);
      },
      onMissionCompleted: (mission, basePaid, bonusPaid) => {
        if (basePaid + bonusPaid > 0) {
          this.player.addMoney(basePaid + bonusPaid);
        }
        if (mission.id === 'm1_first_contact') {
          const amir = this.npcManager.getSpecialNPC('amir');
          if (amir) {
            amir.memory.trustedPlayer = true;
            amir.memory.suspicionStage = 4;
          }
        }
        this.audio.playMissionComplete();
        const payText =
          basePaid > 0
            ? bonusPaid > 0
              ? `+$${basePaid.toLocaleString()} Reward (+$${bonusPaid.toLocaleString()} Bonus)`
              : `+$${basePaid.toLocaleString()} Reward`
            : 'Completed';
        this.missionUI.showBanner('complete', 'MISSION COMPLETED', mission.title, payText, 4.6);
      },
      onMissionFailed: (mission, reason) => {
        this.audio.playWantedAlert();
        this.missionUI.showBanner('fail', 'MISSION FAILED', mission.title, reason, 4.5);
      },
      onSpendCash: (amount) => {
        if (this.player.getMoney() < amount) return false;
        this.player.addMoney(-amount);
        return true;
      },
      onRefundCash: (amount) => {
        if (amount > 0) this.player.addMoney(amount);
      },
      onConsequenceTriggered: (title, detail) => {
        this.showActivityToast(title, detail, 3.8);
      },
      onEndingResolved: (ending) => {
        this.showActivityToast(`ENDING • ${ending.title}`, ending.subtitle, 4.4);
      },
      onClearWanted: () => {
        this.crimeSystem.clearAll(this.vehicleManager, this.npcManager);
      },
      onReturnSpecialNpcsHome: () => {
        const pNow = this.player.getPosition();
        for (const id of ['special-amir', 'special-mersad', 'special-sajjad']) {
          const npc = this.npcManager.getNpcById(id);
          if (!npc || npc.isCompanion || npc.state === 'RidingVehicle') continue;
          const distFromPlayer = Math.hypot(npc.x - pNow.x, npc.z - pNow.z);
          const distFromHome = Math.hypot(npc.x - npc.spec.homeX, npc.z - npc.spec.homeZ);
          if (distFromPlayer > 42 && distFromHome > 12) {
            npc.collider.setEnabled(true);
            npc.health = npc.maxHealth;
            npc.mesh.root.rotation.set(0, npc.spec.yaw, 0);
            npc.relocateToAnchor(
              npc.spec.homeX,
              npc.spec.y,
              npc.spec.homeZ,
              npc.spec.yaw,
              npc.spec.patrolRadius,
              true,
            );
          }
        }
      },
      getActiveVehicleKind: () => this.vehicleManager.activeVehicle?.kind ?? null,
      resolveNpcPosition: (npcId) => {
        const npc = this.npcManager.getNpcById(npcId);
        return npc ? { x: npc.x, y: npc.y, z: npc.z } : null;
      },
      resolveInteriorNpcPosition: (npcId) => {
        const npc = this.interiorManager.getInteriorNpcById(npcId);
        return npc ? { x: npc.worldX, y: npc.worldY, z: npc.worldZ } : null;
      },
      resolveInteriorDoorPosition: (interiorId) => {
        const def = getBuildingDef(interiorId);
        return { x: def.doorX, y: def.doorY, z: def.doorZ, label: def.title };
      },
      resolveExitDoorPosition: () => {
        const active = this.interiorManager.getActiveBuild();
        const ex = active?.interactables.find((ia) => ia.kind === 'exit_door');
        if (!ex) return null;
        return {
          x: INTERIOR_ORIGIN.x + ex.localX,
          y: INTERIOR_ORIGIN.y + ex.localY,
          z: INTERIOR_ORIGIN.z + ex.localZ,
          label: ex.label,
        };
      },
      resolveNearestVehiclePosition: (px, pz, kind) => {
        let bestPos: { x: number; y: number; z: number; label: string } | null = null;
        let bestDist = Infinity;
        for (const v of this.vehicleManager.getAllVehicles()) {
          if (v.occupied || v.isPolice) continue;
          if (kind && v.kind !== kind) continue;
          const d = Math.hypot(v.x - px, v.z - pz);
          if (d < bestDist) {
            bestDist = d;
            bestPos = { x: v.x, y: v.y, z: v.z, label: v.spec.displayName };
          }
        }
        return bestPos;
      },
    });
    this.companionHUD = new CompanionHUD(
      () => this.handleCompanionToggle(),
      () => {
        this.companionManager.dismiss(this.vehicleManager.activeVehicle, this.physics);
        this.audio.playUiClick();
      },
    );
    this.mobileControls = new MobileControls(this.input);
    this.mobileControls.setFullscreenState(fsInit.active);
    this.pauseMenu = new PauseMenu(this.settingsManager, {
      onResume: () => this.setPaused(false),
      onOpenShowcase: () => this.openShowcase(0, 'full_body'),
      onRespawn: () => {
        this.closeDialogue(false);
        this.cinematicUI.clear();
        this.shopModalUI.close();
        this.weaponWheelUI.close();
        this.worldMapUI.close();
        this.missionUI.closeIntro();
        if (this.interiorManager.isInsideInterior()) {
          this.exitInterior(true);
        }
        this.companionManager.dismiss(this.vehicleManager.activeVehicle, this.physics);
        this.crimeSystem.clearAll(this.vehicleManager, this.npcManager);
        if (this.vehicleManager.activeVehicle) {
          this.vehicleManager.exitActiveVehicle();
          this.mobileControls.setDrivingMode(false);
        }
        this.player.respawn();
        this.cameraController.reset(blueprint.spawnPoint.yaw, 0.26);
      },
      onResetStory: () => {
        this.closeDialogue(false);
        this.cinematicUI.clear();
        this.shopModalUI.close();
        this.weaponWheelUI.close();
        this.worldMapUI.close();
        this.missionUI.closeIntro();
        if (this.interiorManager.isInsideInterior()) {
          this.exitInterior(true);
        }
        this.companionManager.dismiss(this.vehicleManager.activeVehicle, this.physics);
        this.missionManager.resetAllProgress();
        this.weaponManager.resetToDefault(this.player.character.weaponMount);
        this.player.setMoney(0);
        this.crimeSystem.clearAll(this.vehicleManager, this.npcManager);
        this.missionUI.showBanner(
          'objective',
          'PROGRESS RESET',
          'New Story State',
          'Cash, weapons & missions cleared cleanly',
          3.0,
        );
      },
      getMissionSummary: () => this.missionManager.getStorySummary(),
      getConsequenceSummary: () => this.missionManager.getConsequenceLedgerSummary(),
      getFullscreenState: () => this.fullscreenManager.getState(),
      onToggleFullscreen: () => this.handleFullscreenToggle(),
      onInteractionSound: () => this.audio.playUiClick(),
      input: this.input,
    });

    this.input.setCallbacks({
      onPauseToggle: () => {
        if (this.characterShowcase.isOpen()) {
          this.characterShowcase.close();
          return;
        }
        if (this.weaponWheelUI.isOpen()) {
          this.weaponWheelUI.close();
          return;
        }
        if (this.worldMapUI.isOpen()) {
          this.worldMapUI.close();
          return;
        }
        if (this.activityMinigame.isActive()) {
          this.activityMinigame.stop(false);
          return;
        }
        if (this.shopModalUI.isOpen()) {
          this.shopModalUI.close();
          return;
        }
        this.setPaused(!this.paused);
      },
      onPerfToggle: () => {
        const next = !this.settingsManager.get().showPerfHud;
        this.settingsManager.update({ showPerfHud: next });
      },
      onPointerLockChange: (locked) => this.hud.setPointerLockedHint(locked),
      onFirstGesture: () => {
        this.audio.unlock();
        this.mobileControls.tryLockLandscape();
      },
    });

    this.settingsManager.onChange((s) => this.applySettings(s));
    this.applySettings(initialSettings);

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pagehide', this.handlePageHide);
    this.handleResize();

    this.exposeDebugApi();

    onProgress(100, 'Ready');
    this.hud.show();
    if (new URLSearchParams(window.location.search).get('showcase') === '1') {
      this.openShowcase(0, 'lineup_cast');
    }
    this.lastTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private setupAtmosphereAndLighting(): void {
    this.skyDome = createSkyDomeController(this.sunOffset);
    this.scene.add(this.skyDome.mesh);

    // Lightweight equirectangular sky-ground reflection map so metallic/glass materials catch real sky light
    const envCanvas = document.createElement('canvas');
    envCanvas.width = 64;
    envCanvas.height = 32;
    const eCtx = envCanvas.getContext('2d');
    if (eCtx) {
      const grad = eCtx.createLinearGradient(0, 0, 0, 32);
      grad.addColorStop(0.0, '#447fc2');
      grad.addColorStop(0.44, '#9dc6e8');
      grad.addColorStop(0.5, '#f2d9b8');
      grad.addColorStop(0.56, '#6f6558');
      grad.addColorStop(1.0, '#302d28');
      eCtx.fillStyle = grad;
      eCtx.fillRect(0, 0, 64, 32);
      const tex = new THREE.CanvasTexture(envCanvas);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      this.envTex = tex;
      this.scene.environment = tex;
      this.scene.environmentIntensity = 0.44;
    }

    this.hemiLight = new THREE.HemisphereLight(0x9bc4e8, 0x7d654b, 0.78);
    this.scene.add(this.hemiLight);

    const cam = this.sunLight.shadow.camera;
    cam.left = -28;
    cam.right = 28;
    cam.top = 28;
    cam.bottom = -28;
    cam.near = 12;
    cam.far = 205;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;

    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  private applySettings(settings: GameSettings): void {
    this.audio.setVolume(settings.masterVolume);
    this.audio.setMuted(settings.muted);
    this.hud?.setMutedState(settings.muted);
    this.applyQuality(settings.quality);
    if (this.timeOfDay.getMode() !== settings.timeOfDay) {
      this.timeOfDay.setMode(settings.timeOfDay);
    }
    this.mobileControls?.setTouchMode(settings.touchControls);
    this.effects?.setIntensity(settings.effectsIntensity);
    this.perfOverlay.setVisible(settings.showPerfHud);
    if (this.paused) {
      this.mobileControls?.setPaused(true);
    }
  }

  private applyQuality(quality: QualityTier): void {
    const isMobile = MobileControls.isTouchCapable();
    const maxDpr = quality === 'high' ? (isMobile ? 1.75 : 2.0) : quality === 'medium' ? 1.35 : 1.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

    const inInterior = this.interiorManager?.isInsideInterior() ?? false;
    if (quality === 'low' || inInterior) {
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
    } else {
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      const mapSize = quality === 'high' ? 2048 : 768;
      if (this.sunLight.shadow.mapSize.x !== mapSize) {
        this.sunLight.shadow.mapSize.set(mapSize, mapSize);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  public openShowcase(
    index = 0,
    view: ShowcaseViewMode = 'full_body',
    expr: FacialExpression = 'neutral',
    yawOffset = 0.2,
  ): void {
    if (this.activeDialogueNpc) this.closeDialogue();
    this.paused = true;
    this.input.setPaused(true);
    this.pauseMenu.setVisible(false);
    this.mobileControls.setPaused(true);
    this.hud.hide();
    this.characterShowcase.open(index, view, expr, yawOffset);
  }

  private handleShowcaseClosed(): void {
    this.hud.show();
    this.paused = false;
    this.input.setPaused(false);
    this.mobileControls.setPaused(false);
    this.pauseMenu.setVisible(false);
  }

  public setPaused(paused: boolean): void {
    if (this.characterShowcase.isOpen()) {
      this.characterShowcase.close();
      return;
    }
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      if (this.activeDialogueNpc || this.activeInteriorDialogueNpc) this.closeDialogue();
      this.activityMinigame?.stop(false);
      this.shopModalUI?.close();
      this.weaponWheelUI?.close();
      this.worldMapUI?.close();
    }
    this.input.setPaused(paused);
    this.audio.setPaused(paused);
    this.mobileControls.setPaused(paused);
    this.magicHUD?.setVisible(!paused);
    this.pauseMenu.setVisible(paused);
    this.audio.playUiClick();
  }

  private handleResize = (): void => {
    const w = Math.max(
      1,
      window.visualViewport ? Math.round(window.visualViewport.width) : document.documentElement.clientWidth || window.innerWidth,
    );
    const h = Math.max(
      1,
      window.visualViewport ? Math.round(window.visualViewport.height) : document.documentElement.clientHeight || window.innerHeight,
    );
    this.renderer.setSize(w, h, false);
    this.cameraController?.setAspect(w / h);
    this.characterShowcase?.setAspect(w / h);
    this.mobileControls?.updateOrientation();
  };

  private handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.input.clearHeldInputs();
    } else {
      this.lastTimeMs = performance.now();
    }
  };

  private handlePageHide = (e: PageTransitionEvent): void => {
    if (!e.persisted && !this.disposed) {
      this.dispose();
    }
  };

  private updateSunShadowTarget(x: number, z: number): void {
    const sx = Math.round(x * 2) / 2;
    const sz = Math.round(z * 2) / 2;
    this.sunLight.target.position.set(sx, 0, sz);
    this.sunLight.position.set(sx + this.sunOffset.x, this.sunOffset.y, sz + this.sunOffset.z);
    this.sunLight.target.updateMatrixWorld();
  }

  private handleVehicleInteraction(): void {
    const active = this.vehicleManager.activeVehicle;
    if (active) {
      const dims = this.player.getDimensions();
      const exitPose = this.vehicleManager.findSafeExitPose(
        active,
        dims.halfHeight,
        dims.radius,
        this.player.collider.handle,
      );
      this.vehicleManager.exitActiveVehicle();
      this.player.exitVehicleAt(exitPose.x, exitPose.y, exitPose.z, exitPose.yaw);
      this.companionManager.onPlayerExitVehicle(active, this.physics);
      this.mobileControls.setDrivingMode(false);
      this.hud.setInteractionPrompt(null);
      this.vehicleAudio.playExit();
      return;
    }

    const p = this.player.getTelemetry();
    const nearby = this.vehicleManager.findNearestEnterable(p.x, p.y, p.z, 4.2);
    if (nearby) {
      const stolenTraffic = this.trafficManager.releaseVehicleForTheft(nearby.vehicle);
      const stolenPolice = nearby.vehicle.isPolice && nearby.vehicle.sirenActive;
      if (stolenTraffic) {
        this.npcManager.spawnEjectedDriver(nearby.vehicle);
        this.npcManager.notifyViolenceAt(nearby.vehicle.x, nearby.vehicle.z, true, 20);
        this.crimeSystem.reportCrime('theft', this.audio);
      } else if (stolenPolice) {
        nearby.vehicle.sirenActive = false;
        this.crimeSystem.reportCrime('police_theft', this.audio);
      }

      this.vehicleManager.enterVehicle(nearby.vehicle);
      this.player.enterVehicle(
        nearby.vehicle.x,
        nearby.vehicle.y,
        nearby.vehicle.z,
        nearby.vehicle.yaw,
      );
      this.companionManager.onPlayerEnterVehicle(nearby.vehicle);
      if (stolenTraffic || stolenPolice) {
        this.companionManager.notifyPlayerAction('steal', this.crimeSystem.wantedLevel);
      }
      this.mobileControls.setDrivingMode(true);
      this.mobileControls.setCanEnterVehicle(false);
      this.mobileControls.setCanTalk(false);
      this.hud.setInteractionPrompt(null);
      this.hud.setTalkPrompt(null);
      this.vehicleAudio.playEnter();
    }
  }

  private isModalOrDialogueOpen(): boolean {
    return (
      Boolean(this.activeDialogueNpc) ||
      Boolean(this.activeInteriorDialogueNpc) ||
      this.scriptedDialogueQueue.length > 0 ||
      Boolean(this.activeDecisionPrompt) ||
      this.missionUI.isIntroOpen() ||
      this.shopModalUI.isOpen() ||
      this.weaponWheelUI.isOpen() ||
      this.worldMapUI.isOpen() ||
      this.cinematicUI.isActive()
    );
  }

  private handleWeaponWheelToggle(): void {
    if (this.paused || this.characterShowcase.isOpen() || this.player.isInVehicle()) return;
    if (this.weaponWheelUI.isOpen()) {
      this.weaponWheelUI.close();
      return;
    }
    if (this.isModalOrDialogueOpen()) return;
    this.input.setDialogueOpen(true);
    this.hud.setDialogueOpen(true);
    this.hud.setActivityPrompt(null);
    this.hud.setTalkPrompt(null);
    this.missionUI.setMissionPrompt(null);
    this.mobileControls.setCanTalk(false);
    this.weaponWheelUI.open(this.weaponManager.getHudSnapshot(false));
    this.audio.playUiClick();
  }

  private handleMapToggle(): void {
    if (this.paused || this.characterShowcase.isOpen()) return;
    if (this.worldMapUI.isOpen()) {
      this.worldMapUI.close();
      return;
    }
    if (this.isModalOrDialogueOpen()) return;
    this.input.setDialogueOpen(true);
    this.hud.setDialogueOpen(true);
    this.worldMapUI.open();
    const p = this.player.getTelemetry();
    this.worldMapUI.render(
      p.x,
      p.z,
      p.yaw,
      p.district,
      this.missionManager.getRadarMarker(p.x, p.z),
      this.weaponManager.getPickups(),
    );
    this.audio.playUiClick();
  }

  private handleFullscreenToggle(): void {
    void this.fullscreenManager.toggle().then((fsState) => {
      this.audio.playUiClick();
      if (!fsState.supported) {
        this.showActivityToast('DISPLAY', fsState.note, 3.0);
      }
    });
  }

  private handlePlayerWastedSequence(): void {
    this.closeDialogue(false);
    this.shopModalUI.close();
    this.weaponWheelUI.close();
    this.worldMapUI.close();
    this.crimeSystem.clearAll(this.vehicleManager, this.npcManager);
    this.companionManager.dismiss(this.vehicleManager.activeVehicle, this.physics);
    if (this.vehicleManager.activeVehicle) {
      this.vehicleManager.exitActiveVehicle();
      this.mobileControls.setDrivingMode(false);
    }
    this.missionManager.handlePlayerWasted();
    this.player.respawn();
    this.cameraController.reset(this.player.getTelemetry().yaw, 0.26);
    this.hud.flashTransition(280);
    this.showActivityToast('HOSPITAL RECOVERY', 'Wasted — treated & discharged at Sunview Park.', 3.4);
  }

  private handleSkipCutscene(): void {
    if (this.scriptedDialogueQueue.length === 0) return;
    this.scriptedDialogueQueue = [];
    this.scriptedDialogueIndex = 0;
    this.activeScriptedNpcId = null;
    this.closeDialogue(true);
    this.audio.playUiClick();
  }

  private computeCinematicCameraFrame(): typeof this.cinematicFrameTmp | null {
    const cardFrame = this.cinematicUI.getCameraFrame();
    if (cardFrame) {
      return cardFrame;
    }
    const isStoryCutscene =
      this.scriptedDialogueQueue.length > 0 || Boolean(this.activeDecisionPrompt);
    if (!isStoryCutscene) return null;

    const npcId = this.activeScriptedNpcId ?? this.activeInteriorDialogueNpc?.spec.id;
    let sx: number | null = null;
    let sy: number | null = null;
    let sz: number | null = null;
    if (npcId) {
      if (this.interiorManager.isInsideInterior()) {
        const iNpc = this.interiorManager.getInteriorNpcById(npcId);
        if (iNpc) {
          sx = iNpc.worldX;
          sy = iNpc.worldY;
          sz = iNpc.worldZ;
        }
      } else {
        const wNpc = this.npcManager.getNpcById(npcId);
        if (wNpc) {
          sx = wNpc.x;
          sy = wNpc.feetY;
          sz = wNpc.z;
        }
      }
    }
    if (sx === null || sy === null || sz === null) return null;

    const p = this.player.getTelemetry();
    const dx = p.x - sx;
    const dz = p.z - sz;
    const len = Math.hypot(dx, dz);
    const nx = len > 0.05 ? dx / len : 0;
    const nz = len > 0.05 ? dz / len : 1;
    // Place camera safely in open corridor beside player-to-speaker line
    this.cinematicFrameTmp.posX = sx + nx * 2.55 - nz * 0.95;
    this.cinematicFrameTmp.posY = sy + 1.55;
    this.cinematicFrameTmp.posZ = sz + nz * 2.55 + nx * 0.95;
    this.cinematicFrameTmp.lookX = sx;
    this.cinematicFrameTmp.lookY = sy + 1.32;
    this.cinematicFrameTmp.lookZ = sz;
    this.cinematicFrameTmp.fov = 50;
    return this.cinematicFrameTmp;
  }

  private showActivityToast(speaker: string, text: string, durationSec = 3.0): void {
    this.activityToast = { speaker, text, timer: durationSec };
  }

  private handleMuteToggle(): void {
    const nextMuted = !this.settingsManager.get().muted;
    this.settingsManager.update({ muted: nextMuted });
    this.audio.playUiClick();
  }

  private handleInventoryToggle(): void {
    if (this.paused || this.characterShowcase.isOpen() || this.player.isInVehicle()) return;
    if (this.shopModalUI.isOpen()) {
      this.shopModalUI.close();
      return;
    }
    if (this.isModalOrDialogueOpen()) return;
    this.input.setDialogueOpen(true);
    this.hud.setDialogueOpen(true);
    this.hud.setActivityPrompt(null);
    this.hud.setTalkPrompt(null);
    this.missionUI.setMissionPrompt(null);
    this.mobileControls.setCanTalk(false);
    this.shopModalUI.openInventory();
    this.audio.playUiClick();
  }

  private enterInterior(id: InteriorId): void {
    if (this.player.isInVehicle()) return;
    this.activityMinigame?.stop(false);
    this.closeDialogue(false);
    this.shopModalUI.close();
    this.companionManager.suspendForInterior();
    this.city.getRootGroup().visible = false;
    this.destructibles.setExteriorHidden(true);
    this.treePhysics.setExteriorHidden(true);
    this.vehicleManager.setExteriorHidden(true);
    this.npcManager.setExteriorHidden(true);
    this.skyDome.mesh.visible = false;

    const res = this.interiorManager.enter(
      id,
      this.saveSystem.get().completedMissions,
      this.timeOfDay.getSnapshot().phase,
      this.missionManager.getActiveMission()?.id ?? null,
    );
    const build = this.interiorManager.getActiveBuild();
    if (build) {
      this.scene.background = new THREE.Color(build.backgroundHex);
      this.scene.fog = new THREE.FogExp2(build.backgroundHex, 0.008);
      this.hemiLight.color.setHex(build.ambientSkyHex);
      this.hemiLight.groundColor.setHex(build.ambientGroundHex);
      this.hemiLight.intensity = build.ambientIntensity;
      this.sunLight.intensity = 0.25;
      this.applyQuality(this.settingsManager.get().quality);
    }

    if (id === 'club_mirage') {
      const save = this.saveSystem.get();
      save.activityProgress.clubVisits += 1;
      this.saveSystem.save();
    }

    this.audio.setEnvironmentAudio(res.def.kind);
    this.audio.playDoorTransition(true);
    this.hud.flashTransition(220);
    this.hud.setActivityPrompt(null);
    this.hud.setTalkPrompt(null);
    this.player.teleportTo(res.spawnX, res.spawnY, res.spawnZ, res.spawnYaw);
    this.cameraController.reset(res.spawnYaw, 0.16);
    this.showActivityToast(
      res.def.title.toUpperCase(),
      'Entered building. Explore counters, activities, or press E at the exit door.',
      3.4,
    );
  }

  private exitInterior(silent = false): void {
    if (!this.interiorManager.isInsideInterior()) return;
    this.closeDialogue(false);
    this.shopModalUI.close();
    this.player.setActivityAnimation('none');

    const ret = this.interiorManager.exit();
    this.city.getRootGroup().visible = true;
    this.destructibles.setExteriorHidden(false);
    this.treePhysics.setExteriorHidden(false);
    this.vehicleManager.setExteriorHidden(false);
    this.npcManager.setExteriorHidden(false);
    this.skyDome.mesh.visible = true;
    this.scene.background = null;
    this.scene.fog = new THREE.FogExp2(0xc8b49c, 0.0029);
    this.applyQuality(this.settingsManager.get().quality);
    this.timeOfDay.update(
      0,
      this.sunOffset,
      this.sunLight,
      this.hemiLight,
      this.scene.fog as THREE.FogExp2,
      this.skyDome,
    );
    this.audio.setEnvironmentAudio('exterior');

    if (ret) {
      this.player.teleportTo(ret.x, ret.y, ret.z, ret.yaw);
      this.cameraController.reset(ret.yaw, 0.25);
      this.companionManager.restoreFromInterior(ret.x, ret.y, ret.z);
    }
    if (!silent) {
      this.audio.playDoorTransition(false);
      this.hud.flashTransition(220);
      this.showActivityToast('JELLY CITY', 'Stepped outside to street level.', 2.2);
    }
  }

  private openShopModal(venueId: InteriorId): void {
    this.closeDialogue(false);
    this.input.setDialogueOpen(true);
    this.hud.setDialogueOpen(true);
    this.hud.setActivityPrompt(null);
    this.hud.setTalkPrompt(null);
    this.mobileControls.setCanTalk(false);
    this.shopModalUI.openShop(venueId);
    this.audio.playUiClick();
  }

  private openApartmentModal(): void {
    this.closeDialogue(false);
    this.input.setDialogueOpen(true);
    this.hud.setDialogueOpen(true);
    this.hud.setActivityPrompt(null);
    this.hud.setTalkPrompt(null);
    this.mobileControls.setCanTalk(false);
    this.shopModalUI.openApartmentRest();
    this.audio.playUiClick();
  }

  private handleShopPurchase(
    venueId: InteriorId,
    itemId: MenuItemId,
  ): { ok: boolean; message: string } {
    const item = SHOP_ITEMS[itemId];
    if (!item) return { ok: false, message: 'Unknown item.' };
    const save = this.saveSystem.get();

    if (item.oneTimeCollectible && save.ownedCollectibles.includes(item.id)) {
      return { ok: false, message: `${item.name} is already owned.` };
    }
    if (item.grantWeaponId === 'bat' && this.weaponManager.hasWeapon('bat')) {
      return { ok: false, message: `${item.name} is already in your arsenal.` };
    }
    if (item.grantAmmoWeaponId && !this.weaponManager.hasWeapon(item.grantAmmoWeaponId)) {
      return { ok: false, message: `Own the weapon before buying extra ${item.name}.` };
    }
    if (
      item.storableInventoryId &&
      !item.oneTimeCollectible &&
      (save.inventory[item.storableInventoryId] ?? 0) >= (item.maxStack ?? 9)
    ) {
      return { ok: false, message: `Bag full for ${item.name}.` };
    }
    if (this.player.getMoney() < item.price) {
      return { ok: false, message: `Insufficient funds ($${item.price} needed).` };
    }

    this.player.addMoney(-item.price);
    save.activityProgress.itemsPurchased += 1;

    if (item.grantWeaponId) {
      const had = this.weaponManager.hasWeapon(item.grantWeaponId);
      this.weaponManager.grantWeapon(
        item.grantWeaponId,
        item.grantAmmoAmount ?? 0,
        this.player.character.weaponMount,
        true,
      );
      this.audio.playCashRegister();
      const msg = had
        ? `Restocked ${item.name} Ammo (-$${item.price})!`
        : `Purchased & Equipped ${item.name} (-$${item.price})! Press Tab for Wheel.`;
      this.showActivityToast('24/7 GEAR', msg, 3.2);
      return { ok: true, message: msg };
    }

    if (item.grantAmmoWeaponId && item.grantAmmoAmount) {
      const added = this.weaponManager.addAmmo(item.grantAmmoWeaponId, item.grantAmmoAmount);
      if (!added) {
        this.player.addMoney(item.price);
        return { ok: false, message: 'Reserve ammo already at maximum capacity!' };
      }
      this.audio.playCashRegister();
      this.showActivityToast('AMMO STOCKED', `Bought ${item.name} (-$${item.price})!`, 2.8);
      return { ok: true, message: `Stocked ${item.name} (-$${item.price})!` };
    }

    if (item.oneTimeCollectible) {
      this.saveSystem.addCollectible(item.id);
      this.audio.playCashRegister();
      this.showActivityToast('COLLECTIBLE', `Purchased ${item.name} for $${item.price}.`, 3.0);
      return { ok: true, message: `Purchased ${item.name} (-$${item.price})!` };
    }

    if (item.storableInventoryId) {
      this.saveSystem.addInventoryItem(item.storableInventoryId, item.maxStack ?? 9);
      this.audio.playCashRegister();
      this.showActivityToast('24/7 MART', `Bought ${item.name} (-$${item.price}). Stored in Pack (I).`, 3.0);
      return { ok: true, message: `Bought ${item.name} (-$${item.price}). Stored in Pack (I)!` };
    }

    // Immediate meal / drink / shake consumption
    this.player.heal(item.healthRestore, item.staminaRestore);
    if (venueId === 'harborview_bistro') {
      save.activityProgress.mealsEaten += 1;
    }
    if (item.fitnessBonus) {
      this.saveSystem.recordWorkoutRep();
    }
    this.saveSystem.save();
    this.audio.playCashRegister();
    this.audio.playConsumeItem();
    const extra = item.celebrationCheering ? ' The crowd raises a glass!' : '';
    if (
      venueId === 'club_mirage' &&
      item.celebrationCheering &&
      save.completedMissions.includes('m7_two_doors_down') &&
      this.saveSystem.completeSideActivity('side_mersad_viplist')
    ) {
      this.player.addMoney(350);
      this.showActivityToast(
        'VIP GUEST LIST',
        'Mersad got the VIP house cut cleared (+$350 Promoter Bonus)!',
        3.6,
      );
      return {
        ok: true,
        message: `Purchased ${item.name}! Mirage VIP Guest List bonus unlocked (+$350)!`,
      };
    }
    this.showActivityToast('ENJOYED', `${item.name} (-$${item.price}) • +${item.healthRestore} HP.${extra}`, 3.0);
    return { ok: true, message: `Purchased ${item.name} (-$${item.price}). +${item.healthRestore} HP!${extra}` };
  }

  private handleConsumeInventoryItem(itemId: InventoryItemId): { ok: boolean; message: string } {
    const item = SHOP_ITEMS[itemId];
    if (!item || item.oneTimeCollectible) {
      return { ok: false, message: 'Item cannot be consumed.' };
    }
    const ok = this.saveSystem.consumeInventoryItem(itemId);
    if (!ok) {
      return { ok: false, message: `No ${item.name} left in pack.` };
    }
    this.player.heal(item.healthRestore, item.staminaRestore);
    this.audio.playConsumeItem();
    this.showActivityToast('CONSUMED', `Used ${item.name} (+${item.healthRestore} HP).`, 2.6);
    return { ok: true, message: `Consumed ${item.name} (+${item.healthRestore} HP)!` };
  }

  private handleApartmentAction(action: ApartmentActionKind): { ok: boolean; message: string } {
    const save = this.saveSystem.get();
    if (action !== 'save_only') {
      this.player.restoreFull();
      save.activityProgress.restsTaken += 1;
      if (action === 'rest_6h') {
        this.timeOfDay.advanceHours(6);
      } else if (action === 'rest_morning') {
        this.timeOfDay.setMode('auto');
        this.settingsManager.update({ timeOfDay: 'auto' });
        this.timeOfDay.setHours(8.0);
      } else if (action === 'rest_night') {
        this.timeOfDay.setMode('auto');
        this.settingsManager.update({ timeOfDay: 'auto' });
        this.timeOfDay.setHours(22.0);
      }
      this.hud.flashTransition(260);
    }
    this.saveSystem.save();
    this.audio.playMissionComplete();
    const snap = this.timeOfDay.getSnapshot();
    const msg =
      action === 'save_only'
        ? 'Progress saved safely to local storage.'
        : `Rested cleanly! Time is now ${snap.clockText} • ${snap.phase}. Progress saved.`;
    this.showActivityToast('OAKWOOD #4B', msg, 3.2);
    return { ok: true, message: msg };
  }

  private openInteriorNpcDialogue(npc: InteriorNpcRuntime): void {
    if (this.missionManager.handleInteriorNpcTalk(npc.spec.id)) {
      return;
    }
    npc.talking = true;
    this.activeInteriorDialogueNpc = npc;
    this.input.setDialogueOpen(true);
    this.hud.setDialogueOpen(true);
    this.hud.setActivityPrompt(null);
    this.hud.setTalkPrompt(null);
    this.mobileControls.setCanTalk(false);
    const save = this.saveSystem.get();
    if (
      npc.spec.id === 'int-club-mersad' &&
      save.completedMissions.includes('m7_two_doors_down') &&
      !save.completedSideActivities.includes('side_mersad_viplist')
    ) {
      this.dialogueUI.showTurn({
        speakerName: npc.spec.name,
        speakerRole: npc.spec.roleLabel,
        text: 'Yo—hit the Neon Dance Floor or raise a VIP Lounge Toast at the bar right now! The promoter promised us a $350 guest list cut tonight!',
        choices: [{ id: 'close', label: 'On it, Mersad', action: 'close' }],
      });
      this.audio.playUiClick();
      return;
    }
    if (
      npc.spec.id === 'int-gym-sajjad' &&
      save.completedMissions.includes('m5_heavy_diplomacy') &&
      !save.completedSideActivities.includes('side_sajjad_sparring')
    ) {
      this.dialogueUI.showTurn({
        speakerName: npc.spec.name,
        speakerRole: npc.spec.roleLabel,
        text: 'Side Challenge: Smash three sets inside Iron Temple (Bag or Rack) and show Coach Marco real intensity—I put $250 locker bounty on whoever clears Fitness Reps here!',
        choices: [{ id: 'close', label: 'Watch this', action: 'close' }],
      });
      this.audio.playUiClick();
      return;
    }
    const lines = npc.spec.lines;
    const text = lines[Math.floor(Math.random() * lines.length)] ?? 'Enjoy your stay!';
    this.dialogueUI.showTurn({
      speakerName: npc.spec.name,
      speakerRole: npc.spec.roleLabel,
      text,
      choices: [{ id: 'close', label: 'Catch you later', action: 'close' }],
    });
    this.audio.playUiClick();
  }

  private handleTalkInteraction(): void {
    if (this.player.isInVehicle() || this.isModalOrDialogueOpen()) {
      return;
    }
    if (this.player.isSitting()) {
      this.player.standUp();
      this.hud.setActivityPrompt(null);
      return;
    }
    const p = this.player.getTelemetry();
    if (this.missionManager.handleInteractTrigger(p.x, p.y, p.z, false)) {
      return;
    }

    const saveNow = this.saveSystem.get();
    const activeStg = this.missionManager.getCurrentStage();
    const priorityInteriorNpc =
      activeStg?.kind === 'talk_interior_npc' ? (activeStg.npcId ?? null) : null;
    const priorityInteriorAct =
      activeStg?.kind === 'interior_activity' ? (activeStg.activityKind ?? null) : null;
    const intAction = this.interiorManager.findNearbyAction(
      p.x,
      p.y,
      p.z,
      false,
      saveNow.completedMissions,
      saveNow.completedSideActivities,
      priorityInteriorNpc,
      priorityInteriorAct,
    );

    if (!this.interiorManager.isInsideInterior()) {
      const talkCand = this.npcManager.findNearestTalkTarget(p.x, p.y + 0.9, p.z, 3.6);
      const isMissionNpc = talkCand
        ? Boolean(
            this.missionManager.getActiveTalkObjectiveForNpc(talkCand.npc.spec.id) ||
              this.missionManager.getAvailableMissionForNpc(talkCand.npc.spec.id),
          )
        : false;

      if (talkCand && (isMissionNpc || !intAction || talkCand.distance <= intAction.distance)) {
        if (this.missionManager.handleNpcTalkCompleted(talkCand.npc.spec.id)) {
          talkCand.npc.memory.talkCount += 1;
          talkCand.npc.memory.hasMet = true;
          return;
        }
        this.openDialogue(talkCand.npc);
        return;
      }
    }

    if (!intAction) return;

    if (intAction.kind === 'enter_building' && intAction.building) {
      this.enterInterior(intAction.building.id);
      return;
    }
    if (intAction.kind === 'interior_npc' && intAction.interiorNpc) {
      this.openInteriorNpcDialogue(intAction.interiorNpc);
      return;
    }
    if (intAction.kind === 'world_activity' && intAction.worldSpot) {
      const w = intAction.worldSpot;
      if (w.kind === 'sit') {
        if (this.player.isSitting()) {
          this.player.standUp();
        } else {
          this.player.sitAt(w.x, w.y, w.z, w.seatYaw ?? 0);
          const save = this.saveSystem.get();
          save.activityProgress.benchesUsed += 1;
          this.saveSystem.save();
          this.showActivityToast('RELAXING', 'Sitting on bench. Move or press Jump to stand up.', 2.8);
        }
        this.audio.playUiClick();
      } else if (w.kind === 'vending') {
        this.handleQuickVendingPurchase();
      } else if (w.kind === 'calisthenics') {
        this.handleWorkoutActivity('pullup');
      } else if (w.kind === 'story_stash' && w.sideActivityId) {
        if (this.saveSystem.completeSideActivity(w.sideActivityId)) {
          const prize = w.rewardCash ?? 450;
          this.player.addMoney(prize);
          this.audio.playMissionComplete();
          this.showActivityToast(
            'HIDDEN LOCKBOX',
            `Opened ${w.label}! Recovered +$${prize} Harborview reserve cash.`,
            3.4,
          );
        }
      }
      return;
    }

    const ia = intAction.interactable;
    if (!ia) return;
    if (ia.kind === 'exit_door') {
      this.exitInterior();
    } else if (ia.kind === 'shop' && ia.shopVenueId) {
      this.openShopModal(ia.shopVenueId);
    } else if (ia.kind === 'bed_rest') {
      this.openApartmentModal();
    } else if (ia.kind === 'vending') {
      this.handleQuickVendingPurchase();
    } else if (ia.kind === 'fridge') {
      this.player.heal(15, 35);
      this.audio.playConsumeItem();
      this.showActivityToast('OAKWOOD KITCHEN', 'Grabbed a cold home snack (+15 HP, +35 Stamina).', 2.8);
    } else if (ia.kind === 'sit') {
      if (this.player.isSitting()) {
        this.player.standUp();
      } else {
        this.player.sitAt(
          INTERIOR_ORIGIN.x + ia.localX,
          INTERIOR_ORIGIN.y + ia.localY,
          INTERIOR_ORIGIN.z + ia.localZ,
          ia.seatYaw ?? 0,
        );
        const save = this.saveSystem.get();
        save.activityProgress.benchesUsed += 1;
        this.saveSystem.save();
        this.showActivityToast('LOUNGING', `Relaxing on ${ia.label}. Move or Jump to stand up.`, 2.6);
      }
      this.audio.playUiClick();
    } else if (ia.kind === 'dance') {
      const pCur = this.player.getPosition();
      this.missionManager.handleInteriorActivity('dance');
      this.activityMinigame.start({
        mode: 'dance',
        kind: 'dance',
        anchorX: pCur.x,
        anchorZ: pCur.z,
        targetReps: 5,
      });
      this.player.setActivityAnimation('dance', 1.4);
      this.audio.playUiClick();
    } else if (ia.kind === 'workout_weights') {
      this.handleWorkoutActivity('weights');
    } else if (ia.kind === 'workout_bag') {
      this.handleWorkoutActivity('bag');
    }
  }

  private handleQuickVendingPurchase(): void {
    const cost = 5;
    if (this.player.getMoney() < cost) {
      this.showActivityToast('VENDING MACHINE', 'Need $5 for a chilled soda!', 2.5);
      this.audio.playUiClick();
      return;
    }
    this.player.addMoney(-cost);
    this.player.heal(12, 100);
    const save = this.saveSystem.get();
    save.activityProgress.itemsPurchased += 1;
    this.saveSystem.save();
    this.audio.playCashRegister();
    this.audio.playConsumeItem();
    this.showActivityToast('JELLY SODA', 'Bought Chilled Soda (-$5) • +12 HP & Full Stamina!', 2.8);
  }

  private handleWorkoutActivity(kind: 'weights' | 'bag' | 'pullup'): void {
    if (this.activityMinigame.isActive()) {
      this.activityMinigame.tryHit();
      return;
    }
    const pCur = this.player.getPosition();
    this.missionManager.handleInteriorActivity('workout');
    this.activityMinigame.start({
      mode: 'gym',
      kind,
      anchorX: pCur.x,
      anchorZ: pCur.z,
      targetReps: 5,
    });
    this.player.setActivityAnimation(kind, 1.4);
    this.audio.playUiClick();
  }

  private showNextScriptedDialogue(): void {
    if (this.scriptedDialogueIndex >= this.scriptedDialogueQueue.length) {
      this.scriptedDialogueQueue = [];
      this.scriptedDialogueIndex = 0;
      this.activeScriptedNpcId = null;
      this.closeDialogue();
      return;
    }
    const line = this.scriptedDialogueQueue[this.scriptedDialogueIndex];
    this.activeScriptedNpcId = line.npcId ?? null;
    const isLast = this.scriptedDialogueIndex + 1 >= this.scriptedDialogueQueue.length;
    this.input.setDialogueOpen(true);
    this.hud.setDialogueOpen(true);
    this.hud.setTalkPrompt(null);
    this.missionUI.setMissionPrompt(null);
    this.mobileControls.setCanTalk(false);
    this.dialogueUI.showTurn(
      {
        speakerName: line.speaker,
        speakerRole: line.role,
        text: line.text,
        choices: [
          {
            id: 'mission_next',
            label: isLast ? 'Continue' : 'Next',
            action: 'mission_close',
          },
        ],
      },
      true,
    );
    this.audio.playUiClick();
  }

  private buildDialogueTurn(npc: NPCEntity, nodeId?: string): DialogueTurn {
    const activeCompanion = this.companionManager.getActiveCompanion();
    const save = this.saveSystem.get();
    const availMission = this.missionManager.getAvailableMissionForNpc(npc.spec.id);
    const ctx = {
      wantedLevel: this.crimeSystem.wantedLevel,
      isRecruited: npc.isCompanion,
      behaviorState: npc.state,
      hasOtherCompanion: Boolean(activeCompanion && activeCompanion !== npc),
      otherCompanionName: activeCompanion ? activeCompanion.spec.name : null,
      completedMissions: save.completedMissions,
      storyFlags: save.storyFlags,
      relationship: npc.spec.specialId ? save.relationships[npc.spec.specialId] : undefined,
      endingOutcome: save.endingOutcome,
      availableMission: availMission
        ? { id: availMission.id, title: availMission.title, baseCash: availMission.reward.baseCash }
        : null,
    };

    const baseTurn = npc.spec.specialId
      ? getSpecialDialogueTurn(npc.spec.specialId, npc.memory, ctx, nodeId)
      : getPedestrianDialogueTurn(npc.spec.name, npc.memory);

    if (
      !nodeId &&
      ctx.wantedLevel === 0 &&
      availMission &&
      !baseTurn.choices.some((c) => c.action === 'start_mission')
    ) {
      return {
        ...baseTurn,
        choices: [
          {
            id: `start_${availMission.id}`,
            label: `Start Job: ${availMission.title} ($${availMission.reward.baseCash})`,
            action: 'start_mission',
            missionId: availMission.id,
          },
          ...baseTurn.choices,
        ],
      };
    }

    const extraBranch = this.missionManager
      .getAvailableBranchMissions()
      .find((m) => m.starterNpcId === npc.spec.id && m.id !== availMission?.id);
    if (
      !nodeId &&
      ctx.wantedLevel === 0 &&
      extraBranch &&
      !baseTurn.choices.some((c) => c.missionId === extraBranch.id)
    ) {
      const insertAt = baseTurn.choices[0]?.action === 'start_mission' ? 1 : 0;
      const newChoices = [...baseTurn.choices];
      newChoices.splice(insertAt, 0, {
        id: `start_${extraBranch.id}`,
        label: `Branch Op: ${extraBranch.title} ($${extraBranch.reward.baseCash})`,
        action: 'start_mission',
        missionId: extraBranch.id,
        badge: 'UNLOCKED PATH',
      });
      return { ...baseTurn, choices: newChoices };
    }

    return baseTurn;
  }

  private openDialogue(npc: NPCEntity): void {
    this.activeDialogueNpc = npc;
    this.dialoguePrevState = npc.state === 'Talking' ? 'Idle' : npc.state;
    npc.state = 'Talking';
    npc.vx = 0;
    npc.vz = 0;

    const turn = this.buildDialogueTurn(npc);
    npc.memory.talkCount += 1;
    npc.memory.hasMet = true;

    this.input.setDialogueOpen(true);
    this.hud.setDialogueOpen(true);
    this.hud.setTalkPrompt(null);
    this.missionUI.setMissionPrompt(null);
    this.mobileControls.setCanTalk(false);
    this.dialogueUI.showTurn(turn);
    this.audio.playUiClick();
  }

  private handleDialogueChoice(choice: DialogueChoice): void {
    this.audio.playUiClick();

    if (choice.action === 'mission_close') {
      this.scriptedDialogueIndex += 1;
      this.showNextScriptedDialogue();
      return;
    }

    if (choice.action === 'mission_decision' && choice.decisionOptionIndex !== undefined) {
      const prompt = this.activeDecisionPrompt;
      const option = prompt?.options[choice.decisionOptionIndex];
      this.activeDecisionPrompt = null;
      if (option) {
        this.missionManager.handleDecisionSelected(option);
      } else {
        this.closeDialogue();
      }
      return;
    }

    const npc = this.activeDialogueNpc;
    if (!npc) {
      this.closeDialogue();
      return;
    }

    if (choice.action === 'start_mission' && choice.missionId) {
      this.closeDialogue();
      this.missionManager.startMission(choice.missionId);
      return;
    }

    if (choice.action === 'next') {
      const turn = this.buildDialogueTurn(npc, choice.nextNodeId);
      this.dialogueUI.showTurn(turn);
      return;
    }

    if (choice.action === 'recruit') {
      const stance = npc.spec.specialId
        ? this.saveSystem.get().relationships[npc.spec.specialId]?.stance
        : undefined;
      if (stance === 'estranged') {
        this.closeDialogue();
        return;
      }
      this.companionManager.recruit(npc, this.vehicleManager.activeVehicle, stance);
      this.dialoguePrevState = 'Following';
      this.closeDialogue();
      return;
    }

    if (choice.action === 'order_wait') {
      this.dialoguePrevState = 'Waiting';
      this.closeDialogue();
      this.companionManager.setWaiting(true, this.vehicleManager.activeVehicle);
      return;
    }

    if (choice.action === 'order_follow') {
      this.dialoguePrevState = 'Following';
      this.closeDialogue();
      this.companionManager.setWaiting(false, this.vehicleManager.activeVehicle);
      return;
    }

    if (choice.action === 'dismiss') {
      this.dialoguePrevState = 'Idle';
      this.closeDialogue();
      this.companionManager.dismiss(this.vehicleManager.activeVehicle, this.physics);
      return;
    }

    this.closeDialogue();
  }

  private closeDialogue(notifyMission = true): void {
    if (this.activeDialogueNpc && this.activeDialogueNpc.state === 'Talking') {
      this.activeDialogueNpc.state =
        this.dialoguePrevState === 'Talking' ? 'Idle' : this.dialoguePrevState;
    }
    if (this.activeInteriorDialogueNpc) {
      this.activeInteriorDialogueNpc.talking = false;
      this.activeInteriorDialogueNpc = null;
    }
    this.activeDialogueNpc = null;
    this.scriptedDialogueQueue = [];
    this.scriptedDialogueIndex = 0;
    this.activeScriptedNpcId = null;
    this.activeDecisionPrompt = null;
    this.dialogueUI?.close();
    this.missionUI?.closeIntro();
    if (!this.shopModalUI?.isOpen()) {
      this.hud?.setDialogueOpen(false);
      this.input.setDialogueOpen(false);
    }
    if (notifyMission) {
      this.missionManager?.handleDialogueClosed();
    }
  }

  private handleCompanionToggle(): void {
    const res = this.companionManager.toggleWaitFollow(this.vehicleManager.activeVehicle);
    if (res) {
      this.audio.playUiClick();
    }
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;

    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.1);

    this.frameCounter++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.4) {
      this.fps = this.frameCounter / this.fpsTimer;
      this.frameCounter = 0;
      this.fpsTimer = 0;
    }

    const settings = this.settingsManager.get();

    if (this.input.consumeFullscreenToggle()) {
      this.handleFullscreenToggle();
    }

    if (this.characterShowcase.isOpen()) {
      this.characterShowcase.update(dt);
      const showcaseCam = this.characterShowcase.getCamera();
      this.skyDome.mesh.position.copy(showcaseCam.position);
      this.renderer.render(this.scene, showcaseCam);
      this.lastFrameMs = this.lastFrameMs * 0.85 + Math.min(250, Math.max(0.1, rawDt * 1000)) * 0.15;
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }

    if (!this.paused) {
      const insideInterior = this.interiorManager.isInsideInterior();
      if (!insideInterior) {
        this.timeOfDay.update(
          dt,
          this.sunOffset,
          this.sunLight,
          this.hemiLight,
          this.scene.fog as THREE.FogExp2,
          this.skyDome,
        );
        const snapTod = this.timeOfDay.getSnapshot();
        this.scene.environmentIntensity = THREE.MathUtils.lerp(0.44, 0.28, snapTod.nightFactor);
      } else {
        this.scene.environmentIntensity = 0.2;
      }
      if (this.input.consumeWeaponWheel()) {
        this.handleWeaponWheelToggle();
      }
      if (this.input.consumeMapToggle()) {
        this.handleMapToggle();
      }
      if (this.input.consumeInventoryToggle()) {
        this.handleInventoryToggle();
      }
      if (this.input.consumeWalkToggle()) {
        const walking = this.player.toggleWalkMode();
        this.showActivityToast('GAIT', walking ? 'Slow Walk Mode ON (Alt)' : 'Jog Mode ON', 1.8);
      }
      if (this.input.consumeTalk()) {
        if (this.activityMinigame.isActive()) {
          this.activityMinigame.tryHit();
        } else {
          this.handleTalkInteraction();
        }
      }
      if (this.input.consumeCompanionToggle()) {
        this.handleCompanionToggle();
      }

      const weaponSlotIdx = this.input.consumeWeaponSlot();
      if (weaponSlotIdx !== null && weaponSlotIdx >= 0 && weaponSlotIdx < WEAPON_ORDER.length) {
        if (!this.isModalOrDialogueOpen()) {
          this.weaponManager.selectWeapon(WEAPON_ORDER[weaponSlotIdx], this.player.character.weaponMount);
        }
      }
      const weaponCycle = this.input.consumeWeaponCycleDelta();
      if (weaponCycle !== 0 && !this.isModalOrDialogueOpen()) {
        this.weaponManager.cycleWeapon(
          this.player.character.weaponMount,
          weaponCycle > 0 ? 1 : -1,
        );
      }
      if (this.input.consumeReload() && !this.isModalOrDialogueOpen() && !insideInterior) {
        this.weaponManager.startReload(this.player);
      }

      const dialogueActiveBeforeCombat = this.isModalOrDialogueOpen();
      if (!dialogueActiveBeforeCombat) {
        if (this.input.consumeDodge()) {
          this.player.tryStartDodge(this.input.getAxes(), this.cameraController.getYaw());
        } else if (this.input.consumeKick()) {
          const pKick = this.player.getTelemetry();
          const actKick = insideInterior
            ? this.interiorManager.findNearbyAction(pKick.x, pKick.y, pKick.z, false)
            : null;
          this.weaponManager.tryKick({
            player: this.player,
            camera: this.cameraController.camera,
            insideInterior,
            interiorBagAction:
              actKick?.interactable?.kind === 'workout_bag'
                ? () => this.handleWorkoutActivity('bag')
                : undefined,
            fitnessLevel: this.saveSystem.get().activityProgress.fitnessLevel,
          });
        }
      }

      const singleAttack = this.input.consumeAttack();
      const autoFire =
        this.weaponManager.getEquippedGunKind() === 'smg' && this.input.isFiringHeld();
      if ((singleAttack || autoFire) && !dialogueActiveBeforeCombat) {
        const pCombat = this.player.getTelemetry();
        const actCombat = insideInterior
          ? this.interiorManager.findNearbyAction(pCombat.x, pCombat.y, pCombat.z, false)
          : null;
        this.weaponManager.tryAttackOrFire({
          player: this.player,
          camera: this.cameraController.camera,
          physics: this.physics,
          npcManager: this.npcManager,
          vehicleManager: this.vehicleManager,
          companionManager: this.companionManager,
          crimeSystem: this.crimeSystem,
          insideInterior,
          interiorBagAction:
            actCombat?.interactable?.kind === 'workout_bag'
              ? () => this.handleWorkoutActivity('bag')
              : undefined,
          fitnessLevel: this.saveSystem.get().activityProgress.fitnessLevel,
        });
      }
      if (this.input.consumeInteract()) {
        if (!insideInterior && !this.isModalOrDialogueOpen()) {
          this.handleVehicleInteraction();
        }
      }

      this.weaponManager.update(
        dt,
        this.player,
        insideInterior,
        this.saveSystem.get().activityProgress.fitnessLevel,
      );
      const pLoopPos = this.player.getPosition();
      this.activityMinigame.update(dt, pLoopPos.x, pLoopPos.z);
      if (this.activityMinigame.isActive() && this.input.consumeJump()) {
        this.activityMinigame.tryHit();
      }

      const activeVehicle = this.vehicleManager.activeVehicle;
      const lookDelta = this.input.consumeLookDelta();
      const zoomDelta = this.input.consumeZoomDelta();
      const dialogueActive = this.isModalOrDialogueOpen();
      const equippedGunKind = this.weaponManager.getEquippedGunKind();
      const isAiming =
        equippedGunKind !== null &&
        !dialogueActive &&
        !activeVehicle &&
        !insideInterior &&
        this.input.isAiming();
      const isBlocking =
        equippedGunKind === null &&
        !dialogueActive &&
        !activeVehicle &&
        !insideInterior &&
        this.input.isBlockHeld();
      this.player.setAiming(isAiming, equippedGunKind);
      this.player.setBlockState(isBlocking);
      const cinematicFrame = this.computeCinematicCameraFrame();
      this.cinematicUI.setLetterboxOnly(
        !this.cinematicUI.isActive() &&
          (this.scriptedDialogueQueue.length > 0 || Boolean(this.activeDecisionPrompt)),
      );

      const timeSnapNow = this.timeOfDay.getSnapshot();
      const moveAxes = dialogueActive ? { forward: 0, right: 0, sprint: false } : this.input.getAxes();
      const drivingInput =
        activeVehicle && dialogueActive
          ? { throttle: 0, brake: 1, steer: 0, handbrake: false, boost: false }
          : this.input.getDrivingInput();
      const fitnessLevel = this.saveSystem.get().activityProgress.fitnessLevel;
      const staminaDrainScale = Math.max(0.55, 1.0 - Math.max(0, fitnessLevel - 1) * 0.06);

      // Fixed-timestep physics accumulator (60 Hz deterministic simulation + frame interpolation)
      this.physicsAccum += dt;
      let physicsSteps = 0;
      let jumpEdgeUsed = false;
      let maxVehicleImpact = 0;
      const npcEventsAccum = {
        playerHitDamage: 0,
        playerHitByCop: false,
        attackerX: undefined as number | undefined,
        attackerZ: undefined as number | undefined,
      };

      while (this.physicsAccum >= PHYSICS_FIXED_DT && physicsSteps < 6) {
        const stepDt = PHYSICS_FIXED_DT;
        this.physicsAccum -= stepDt;
        physicsSteps++;

        const stepJump =
          !dialogueActive && !activeVehicle && !jumpEdgeUsed
            ? ((jumpEdgeUsed = true), this.input.consumeJump())
            : false;

        if (activeVehicle) {
          const outcome = this.vehicleManager.updateActiveVehicle(
            stepDt,
            drivingInput,
            this.player.collider.handle,
          );
          if (outcome && outcome.impactSpeed > maxVehicleImpact) {
            maxVehicleImpact = outcome.impactSpeed;
          }
          this.player.syncInsideVehicle(
            activeVehicle.x,
            activeVehicle.y,
            activeVehicle.z,
            activeVehicle.yaw,
          );
        } else {
          this.vehicleManager.settleIdleVehicles(stepDt, this.player.collider.handle);
          if (!dialogueActive) {
            this.player.stepPhysics(
              stepDt,
              moveAxes,
              stepJump,
              this.cameraController.getYaw(),
              staminaDrainScale,
            );
          }
        }

        if (!insideInterior) {
          const pStep = this.player.getPosition();
          const pTeleStep = this.player.getTelemetry();

          this.trafficManager.update(
            stepDt,
            { x: pStep.x, y: pStep.y, z: pStep.z },
            Boolean(activeVehicle),
            this.player.collider.handle,
            timeSnapNow.phase,
            (pushVx, pushVz, impactSpeed, depenX, depenZ) => {
              if (!dialogueActive && !activeVehicle) {
                this.player.applySoftSeparation(depenX, depenZ);
                if (impactSpeed > 1.8) {
                  this.player.applyExternalImpulse(
                    pushVx,
                    impactSpeed > 6 ? 3.2 : 1.4,
                    pushVz,
                    impactSpeed > 6 ? 0.46 : 0.28,
                  );
                  this.player.takeDamage(Math.min(34, Math.max(4, Math.round(impactSpeed * 2.2))));
                  this.audio.playPunchHit();
                }
              }
            },
          );

          const stepNpcEv = this.npcManager.update(
            stepDt,
            pStep.x,
            pStep.y,
            pStep.z,
            Boolean(activeVehicle),
            this.activeDialogueNpc?.spec.id ?? this.activeScriptedNpcId ?? null,
            this.vehicleManager.getAllVehicles(),
            this.crimeSystem.wantedLevel,
            timeSnapNow.phase,
          );
          if (!activeVehicle && (stepNpcEv.playerPushX || stepNpcEv.playerPushZ)) {
            this.player.applySoftSeparation(stepNpcEv.playerPushX ?? 0, stepNpcEv.playerPushZ ?? 0);
          }
          if (!dialogueActive && stepNpcEv.playerHitDamage > 0 && !activeVehicle) {
            npcEventsAccum.playerHitDamage += stepNpcEv.playerHitDamage;
            npcEventsAccum.playerHitByCop = npcEventsAccum.playerHitByCop || stepNpcEv.playerHitByCop;
            npcEventsAccum.attackerX = stepNpcEv.attackerX;
            npcEventsAccum.attackerZ = stepNpcEv.attackerZ;
          }

          this.companionManager.update(
            stepDt,
            pStep.x,
            pStep.y,
            pStep.z,
            pTeleStep.yaw,
            activeVehicle,
            this.physics,
            this.npcManager.getAllNPCs(),
            this.saveSystem.get().relationships,
          );
        }

        this.physics.step(stepDt);
      }

      if (this.physicsAccum >= PHYSICS_FIXED_DT) {
        this.physicsAccum = PHYSICS_FIXED_DT * 0.5;
      }
      const interpAlpha = Math.min(1, Math.max(0, this.physicsAccum / PHYSICS_FIXED_DT));

      if (maxVehicleImpact > 2.2) {
        this.vehicleAudio.playCollision(maxVehicleImpact);
      }
      if (!dialogueActive && npcEventsAccum.playerHitDamage > 0 && !activeVehicle) {
        this.player.takeDamage(
          npcEventsAccum.playerHitDamage,
          npcEventsAccum.attackerX,
          npcEventsAccum.attackerZ,
        );
        this.audio.playPunchHit();
      }

      if (activeVehicle) {
        this.vehicleAudio.update(
          true,
          false,
          activeVehicle.kind,
          activeVehicle.forwardSpeed,
          activeVehicle.spec.topSpeed,
          drivingInput.throttle,
          activeVehicle.boosting,
          activeVehicle.isDrifting,
        );

        activeVehicle.getCameraTarget(this.camTargetTmp);
        this.camExcludeHandles.clear();
        this.camExcludeHandles.add(this.player.collider.handle);
        this.camExcludeHandles.add(activeVehicle.collider.handle);

        this.cameraController.update(
          dt,
          lookDelta,
          zoomDelta,
          settings.mouseSensitivity,
          settings.invertY,
          {
            targetPos: this.camTargetTmp,
            mode: 'vehicle',
            vehicleYaw: activeVehicle.yaw,
            vehicleSpeed: activeVehicle.forwardSpeed,
            vehicleTopSpeed: activeVehicle.spec.topSpeed,
            baseDistance: activeVehicle.spec.cameraDistance,
            boosting: activeVehicle.boosting,
            cinematicFrame,
          },
          this.physics,
          this.camExcludeHandles,
        );

        this.updateSunShadowTarget(activeVehicle.x, activeVehicle.z);
        this.hud.setTalkPrompt(null);
        this.missionUI.setMissionPrompt(null);
        this.mobileControls.setCanTalk(false);
      } else {
        if (!dialogueActive) {
          this.player.renderUpdate(dt, interpAlpha);
        } else {
          // Keep idle animation ticking when chatting and face speaking NPC
          const tIdle = this.player.getTelemetry();
          this.player.character.update(dt, 0, 0, 'IDLE');
          if (insideInterior) {
            const iNpc =
              this.activeInteriorDialogueNpc ??
              (this.activeScriptedNpcId
                ? this.interiorManager.getInteriorNpcById(this.activeScriptedNpcId)
                : null);
            if (iNpc) {
              const dx = iNpc.worldX - tIdle.x;
              const dz = iNpc.worldZ - tIdle.z;
              this.player.character.root.rotation.y = Math.atan2(-dx, -dz);
            }
          } else {
            const speakerNpc =
              this.activeDialogueNpc ??
              (this.activeScriptedNpcId ? this.npcManager.getNpcById(this.activeScriptedNpcId) : null);
            if (speakerNpc) {
              const dx = speakerNpc.x - tIdle.x;
              const dz = speakerNpc.z - tIdle.z;
              this.player.character.root.rotation.y = Math.atan2(-dx, -dz);
            }
          }
        }
        this.vehicleAudio.update(false, false, null, 0, 1, 0, false, false);

        const p = this.player.getTelemetry();
        if (!dialogueActive) {
          const nearby = this.vehicleManager.findNearestEnterable(p.x, p.y, p.z, 4.2);
          this.hud.setInteractionPrompt(
            nearby
              ? nearby.vehicle.isTraffic
                ? `${nearby.vehicle.spec.displayName} (Hijack)`
                : nearby.vehicle.spec.displayName
              : null,
          );
          this.mobileControls.setCanEnterVehicle(Boolean(nearby));

          // Settle any randomly startled mission target NPC nearby unless player attacked them,
          // and keep active talk_npc targets attentive when player is approaching closely
          const activeStage = this.missionManager.getCurrentStage();
          const missionNpcId =
            activeStage?.kind === 'talk_npc'
              ? activeStage.npcId
              : this.missionManager.getNextStartableMission()?.starterNpcId;
          if (missionNpcId) {
            const mNpc = this.npcManager.getNpcById(missionNpcId);
            if (mNpc && !mNpc.isCompanion && Math.hypot(mNpc.x - p.x, mNpc.z - p.z) < 10) {
              if (mNpc.state === 'Fleeing' && !mNpc.memory.attackedByPlayer) {
                mNpc.state = 'Idle';
                mNpc.stateTimer = 3.5;
              } else if (mNpc.state === 'Wandering') {
                mNpc.state = 'Idle';
                mNpc.stateTimer = 3.5;
                mNpc.vx = 0;
                mNpc.vz = 0;
              }
            }
          }

          const nearbyMission = insideInterior
            ? null
            : this.missionManager.findNearbyInteraction(p.x, p.y, p.z, false);
          this.missionUI.setMissionPrompt(nearbyMission ? nearbyMission.promptText : null);

          const saveNow = this.saveSystem.get();
    const activeStg = this.missionManager.getCurrentStage();
    const priorityInteriorNpc =
      activeStg?.kind === 'talk_interior_npc' ? (activeStg.npcId ?? null) : null;
    const priorityInteriorAct =
      activeStg?.kind === 'interior_activity' ? (activeStg.activityKind ?? null) : null;
    const intAction = this.interiorManager.findNearbyAction(
      p.x,
      p.y,
      p.z,
      false,
      saveNow.completedMissions,
      saveNow.completedSideActivities,
      priorityInteriorNpc,
      priorityInteriorAct,
    );
          const talkCand =
            nearbyMission || insideInterior
              ? null
              : this.npcManager.findNearestTalkTarget(p.x, p.y + 0.9, p.z, 3.6);

          if (this.activityMinigame.isActive()) {
            this.missionUI.setMissionPrompt(null);
            this.hud.setTalkPrompt(null);
            this.hud.setActivityPrompt(null);
            this.mobileControls.setCanTalk(false);
          } else if (this.player.isSitting()) {
            this.missionUI.setMissionPrompt(null);
            this.hud.setTalkPrompt(null);
            this.hud.setActivityPrompt('stand up');
            this.mobileControls.setCanTalk(true, 'Stand Up', false);
          } else if (nearbyMission) {
            this.hud.setActivityPrompt(null);
            this.hud.setTalkPrompt(null);
            const label = nearbyMission.kind === 'start_marker' ? 'Start Mission' : 'Interact';
            this.mobileControls.setCanTalk(true, label, true);
          } else if (
            talkCand &&
            (Boolean(
              this.missionManager.getActiveTalkObjectiveForNpc(talkCand.npc.spec.id) ||
                this.missionManager.getAvailableMissionForNpc(talkCand.npc.spec.id),
            ) ||
              !intAction ||
              talkCand.distance <= intAction.distance)
          ) {
            this.hud.setActivityPrompt(null);
            const isTalkMissionObj = Boolean(
              this.missionManager.getActiveTalkObjectiveForNpc(talkCand.npc.spec.id),
            );
            const hasJobOffer = Boolean(
              this.missionManager.getAvailableMissionForNpc(talkCand.npc.spec.id),
            );
            const desktopLabel = isTalkMissionObj
              ? `${talkCand.npc.spec.name} (Mission)`
              : hasJobOffer
                ? `${talkCand.npc.spec.name} • Mission Available`
                : talkCand.npc.spec.name;
            const mobileLabel = isTalkMissionObj
              ? `${talkCand.npc.spec.name} ★`
              : hasJobOffer
                ? `${talkCand.npc.spec.name} (Job)`
                : talkCand.npc.spec.name;
            this.hud.setTalkPrompt(desktopLabel);
            this.mobileControls.setCanTalk(true, mobileLabel, isTalkMissionObj || hasJobOffer);
          } else if (intAction) {
            const isMissionInt =
              (intAction.kind === 'interior_npc' &&
                intAction.interiorNpc?.spec.id === priorityInteriorNpc) ||
              (intAction.kind === 'enter_building' &&
                activeStg?.interiorId === intAction.building?.id);
            this.hud.setTalkPrompt(null);
            this.hud.setActivityPrompt(intAction.promptText);
            this.mobileControls.setCanTalk(true, intAction.mobileLabel, isMissionInt);
          } else {
            this.hud.setActivityPrompt(null);
            this.hud.setTalkPrompt(null);
            this.mobileControls.setCanTalk(false);
          }
        } else {
          this.hud.setInteractionPrompt(null);
          this.hud.setActivityPrompt(null);
          this.hud.setTalkPrompt(null);
          this.missionUI.setMissionPrompt(null);
          this.mobileControls.setCanTalk(false);
        }

        this.player.getCameraTarget(this.camTargetTmp);
        this.camExcludeHandles.clear();
        this.camExcludeHandles.add(this.player.collider.handle);

        this.cameraController.update(
          dt,
          dialogueActive ? { dx: 0, dy: 0 } : lookDelta,
          zoomDelta,
          settings.mouseSensitivity,
          settings.invertY,
          {
            targetPos: this.camTargetTmp,
            mode: 'foot',
            aiming: isAiming,
            onFootSpeed: p.speed,
            sprinting: p.movementState === 'SPRINT',
            interiorMode: insideInterior,
            minFloorY: insideInterior ? INTERIOR_ORIGIN.y + 0.35 : 0.45,
            cinematicFrame,
          },
          this.physics,
          this.camExcludeHandles,
        );

        const pPos = this.player.getPosition();
        if (!insideInterior) {
          this.updateSunShadowTarget(pPos.x, pPos.z);
        }
      }

      const pNow = this.player.getPosition();
      const pTeleNow = this.player.getTelemetry();

      let wantedState = {
        wantedLevel: this.crimeSystem.wantedLevel,
        evading: this.crimeSystem.isEvading,
        evadeProgress: 0,
        justCleared: false,
        policeCruiserCount: 0,
      };

      if (insideInterior) {
        this.interiorManager.update(
          dt,
          pNow.x,
          pNow.z,
          this.activeInteriorDialogueNpc?.spec.id ?? this.activeScriptedNpcId,
        );
      } else {
        this.vehicleManager.updateVisibility(pNow.x, pNow.z);
        this.vehicleManager.updateDamageVisuals(dt, pNow.x, pNow.z);
        this.destructibles.update(dt, pNow.x, pNow.z);
        this.treePhysics.update(dt, pNow.x, pNow.z);
        this.effects.update(dt, this.physics);
        wantedState = dialogueActive
          ? {
              wantedLevel: this.crimeSystem.wantedLevel,
              evading: this.crimeSystem.isEvading,
              evadeProgress:
                this.crimeSystem.wantedLevel > 0
                  ? Math.min(1, this.crimeSystem.evadeTimer / (6 + this.crimeSystem.wantedLevel * 2))
                  : 0,
              justCleared: false,
              policeCruiserCount: 0,
            }
          : this.crimeSystem.update(
              dt,
              pNow.x,
              pNow.z,
              Boolean(activeVehicle),
              this.player.collider.handle,
              this.physics,
              this.vehicleManager,
              this.npcManager,
            );
      }
      this.hud.setWantedState(wantedState.wantedLevel, wantedState.evading);
      if (wantedState.justCleared) {
        this.wantedClearedTimer = 3.0;
      }

      this.missionManager.update(
        dt,
        pNow.x,
        pNow.y,
        pNow.z,
        pTeleNow.health,
        Boolean(activeVehicle),
        wantedState,
        dialogueActive,
        insideInterior ? this.interiorManager.getActiveInteriorId() : null,
      );
      this.cinematicUI.update(dt);
      this.missionUI.updateBannerTimer(dt);
      const missionSnap = this.missionManager.getSnapshot(pNow.x, pNow.z);
      const nextStarter = this.missionManager.getNextStarterInfo(pNow.x, pNow.z);
      const saveData = this.saveSystem.get();
      this.interiorManager.syncWorldActivityVisuals(
        saveData.completedMissions,
        saveData.completedSideActivities,
      );
      const endingOutcome = saveData.endingOutcome;
      const endingLabel =
        endingOutcome === 'burned_bridges'
          ? 'Ending: Fractured Crown • Solo Free Roam'
          : endingOutcome === 'street_kings'
            ? 'Ending: Street Kings • All Districts Open'
            : endingOutcome === 'clean_slate'
              ? 'Ending: Clean Slate • All Districts Open'
              : null;
      const { done: mainDone, total: mainTotal } = this.missionManager.getMainMissionCounts();
      this.missionUI.updateTracker(
        missionSnap,
        nextStarter?.mission ?? null,
        mainDone,
        mainTotal,
        nextStarter?.distanceMeters ?? null,
        nextStarter?.compassDir ?? null,
        Boolean(nextStarter?.isFailed),
        endingLabel,
      );

      this.companionHUD.update(this.companionManager.getActiveCompanion());
      if (this.activityMinigame.isActive()) {
        this.hud.setBarkBanner(null);
      } else if (this.activityToast && this.activityToast.timer > 0) {
        if (!dialogueActive) {
          this.activityToast.timer = Math.max(0, this.activityToast.timer - dt);
        }
        this.hud.setBarkBanner(
          dialogueActive ? null : { speaker: this.activityToast.speaker, text: this.activityToast.text },
        );
        if (this.activityToast.timer === 0) {
          this.activityToast = null;
        }
      } else if (this.wantedClearedTimer > 0) {
        this.wantedClearedTimer = Math.max(0, this.wantedClearedTimer - dt);
        this.hud.setBarkBanner(
          dialogueActive ? null : { speaker: 'DISPATCH', text: 'Wanted Level Cleared — You escaped the cops!' },
        );
      } else if (!dialogueActive && !insideInterior) {
        this.hud.setBarkBanner(this.npcManager.getNearestActiveBark(pNow.x, pNow.z, 16));
      } else {
        this.hud.setBarkBanner(null);
      }
    } else {
      this.physicsAccum = 0;
      this.vehicleAudio.update(false, true, null, 0, 1, 0, false, false);
    }

    const telemetry = this.player.getTelemetry();
    const activeDriving = this.vehicleManager.activeVehicle?.getTelemetry() ?? null;
    const timeSnap = this.timeOfDay.getSnapshot();
    const activeBuildNow = this.interiorManager.getActiveBuild();
    const activeExit = activeBuildNow?.interactables.find((ia) => ia.kind === 'exit_door');
    const interiorHudInfo = activeBuildNow
      ? {
          title: activeBuildNow.def.title,
          roomW: activeBuildNow.def.roomW,
          roomD: activeBuildNow.def.roomD,
          localX: telemetry.x - INTERIOR_ORIGIN.x,
          localZ: telemetry.z - INTERIOR_ORIGIN.z,
          exitZ: activeExit ? activeExit.localZ : activeBuildNow.def.roomD * 0.5 - 0.8,
        }
      : null;

    const weaponSnap = this.weaponManager.getHudSnapshot(this.player.isAiming());
    this.mobileControls.setWeaponCategory(weaponSnap.category);
    this.weaponWheelUI.update(
      dt,
      weaponSnap,
      Boolean(activeDriving),
      this.isModalOrDialogueOpen(),
    );
    if (this.worldMapUI.isOpen()) {
      this.worldMapUI.render(
        telemetry.x,
        telemetry.z,
        telemetry.yaw,
        telemetry.district,
        this.missionManager.getRadarMarker(telemetry.x, telemetry.z),
        this.weaponManager.getPickups(),
      );
    }

    this.hud.update(
      telemetry,
      activeDriving,
      this.cameraController.getYaw(),
      this.fps,
      this.vehicleManager.getAllVehicles(),
      this.npcManager.getMiniMapMarkers(),
      this.missionManager.getRadarMarker(telemetry.x, telemetry.z),
      `${timeSnap.clockText} • ${timeSnap.phase}`,
      interiorHudInfo,
    );
    if (!this.interiorManager.isInsideInterior()) {
      this.skyDome.mesh.position.copy(this.cameraController.camera.position);
    }
    this.renderer.render(this.scene, this.cameraController.camera);
    const frameEndMs = performance.now();
    const rawFrameMs = Math.max(0.1, rawDt * 1000);
    this.lastFrameMs = this.lastFrameMs * 0.85 + Math.min(250, rawFrameMs) * 0.15;
    if (this.perfOverlay.isVisible()) {
      const allNpcs = this.npcManager.getAllNPCs();
      const activeNpcs = allNpcs.filter((n) => n.isAlive() && n.mesh.root.visible).length;
      this.perfOverlay.update(dt, {
        fps: this.fps,
        frameMs: this.lastFrameMs,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        activeNpcs,
        totalNpcs: allNpcs.length,
        physicsBodies: this.physics.getBodyCount(),
        physicsColliders: this.physics.getColliderCount(),
        renderWidth: this.renderer.domElement.width,
        renderHeight: this.renderer.domElement.height,
        pixelRatio: this.renderer.getPixelRatio(),
        quality: settings.quality,
      });
    }
    void frameEndMs;

    this.rafId = requestAnimationFrame(this.loop);
  };

  private exposeDebugApi(): void {
    (window as unknown as Record<string, unknown>).__GAME_DEBUG__ = {
      getState: () => {
        const p = this.player.getTelemetry();
        const nearby = this.vehicleManager.findNearestEnterable(p.x, p.y, p.z, 4.2);
        const talkTarget = this.npcManager.findNearestTalkTarget(p.x, p.y + 0.9, p.z, 3.6);
        const active = this.vehicleManager.activeVehicle;
        const comp = this.companionManager.getActiveCompanion();
        const allNpcs = this.npcManager.getAllNPCs();
        let nearestCar: { id: string; x: number; z: number } | null = null;
        let nearestParkedCar: { id: string; x: number; z: number } | null = null;
        let bestCarDist = Infinity;
        let bestParkedDist = Infinity;
        for (const v of this.vehicleManager.getAllVehicles()) {
          if (v.occupied) continue;
          const d = Math.hypot(v.x - p.x, v.z - p.z);
          if (d < bestCarDist) {
            bestCarDist = d;
            nearestCar = { id: v.id, x: v.x, z: v.z };
          }
          if (!v.isTraffic && !v.isPolice && d < bestParkedDist) {
            bestParkedDist = d;
            nearestParkedCar = { id: v.id, x: v.x, z: v.z };
          }
        }
        return {
          paused: this.paused,
          pointerLocked: this.input.isPointerLocked(),
          cameraYaw: this.cameraController.getYaw(),
          cameraFov: Math.round(this.cameraController.camera.fov),
          fps: Math.round(this.fps),
          perf: {
            fps: Math.round(this.fps),
            frameMs: Number(this.lastFrameMs.toFixed(1)),
            drawCalls: this.renderer.info.render.calls,
            triangles: this.renderer.info.render.triangles,
            geometries: this.renderer.info.memory.geometries,
            textures: this.renderer.info.memory.textures,
            physicsBodies: this.physics.getBodyCount(),
            physicsColliders: this.physics.getColliderCount(),
            renderWidth: this.renderer.domElement.width,
            renderHeight: this.renderer.domElement.height,
            pixelRatio: this.renderer.getPixelRatio(),
            quality: this.settingsManager.get().quality,
            cityMeshes: this.city ? this.scene.children.find((c) => c.type === 'Group')?.children.length ?? -1 : -1,
            npcMeshNodes: allNpcs.reduce((acc, n) => {
              if (!n.mesh.root.visible) return acc;
              let c = 0;
              n.mesh.root.traverse((o) => {
                if (o instanceof THREE.Mesh && o.visible) c += o.castShadow ? 2 : 1;
              });
              return acc + c;
            }, 0),
          },
          inVehicle: this.player.isInVehicle(),
          touchActive: this.mobileControls.isActive(),
          orientation: {
            isPortrait: this.mobileControls.getIsPortrait(),
            rotatePromptVisible: this.mobileControls.isRotatePromptVisible(),
          },
          dialogueOpen:
            Boolean(this.activeDialogueNpc) ||
            this.scriptedDialogueQueue.length > 0 ||
            Boolean(this.activeDecisionPrompt),
          dialogueSpeaker:
            this.activeDialogueNpc?.spec.name ??
            this.activeDecisionPrompt?.speaker ??
            (this.scriptedDialogueQueue.length > 0
              ? this.scriptedDialogueQueue[this.scriptedDialogueIndex]?.speaker ?? null
              : null),
          mission: {
            active: this.missionManager.getSnapshot(p.x, p.z),
            states: this.missionManager.getAllMissionStates(),
            introOpen: this.missionUI.isIntroOpen(),
            decisionOpen: Boolean(this.activeDecisionPrompt),
            storySummary: this.missionManager.getStorySummary(),
            consequenceSummary: this.missionManager.getConsequenceLedgerSummary(),
            bannerVisible: !document.getElementById('mission-banner')?.classList.contains('hidden'),
            promptVisible: !document.getElementById('mission-prompt')?.classList.contains('hidden'),
            save: this.saveSystem.get(),
          },
          nearbyTalkTarget: talkTarget
            ? { id: talkTarget.npc.spec.id, name: talkTarget.npc.spec.name, distance: talkTarget.distance }
            : null,
          companion: comp
            ? {
                id: comp.spec.id,
                name: comp.spec.name,
                state: comp.state,
                x: comp.x,
                y: comp.y,
                z: comp.z,
                assignedVehicleId: comp.assignedVehicleId,
              }
            : null,
          wanted: {
            level: this.crimeSystem.wantedLevel,
            evading: this.crimeSystem.isEvading,
            policeOfficers: this.npcManager.getPoliceCount(),
          },
          specialNpcs: allNpcs
            .filter((n) => Boolean(n.spec.specialId))
            .map((n) => ({
              id: n.spec.id,
              specialId: n.spec.specialId,
              name: n.spec.name,
              x: n.x,
              y: n.y,
              z: n.z,
              state: n.state,
              health: n.health,
              isCompanion: n.isCompanion,
              talkCount: n.memory.talkCount,
              suspicionStage: n.memory.suspicionStage,
              trustedPlayer: n.memory.trustedPlayer,
            })),
          npcSummary: {
            total: allNpcs.length,
            fleeing: allNpcs.filter((n) => n.state === 'Fleeing').length,
            combat: allNpcs.filter((n) => n.state === 'Combat').length,
            incapacitated: allNpcs.filter((n) => n.state === 'Incapacitated').length,
            ridingVehicle: allNpcs.filter((n) => n.state === 'RidingVehicle').length,
          },
          nearbyVehicle: nearby
            ? { id: nearby.vehicle.id, name: nearby.vehicle.spec.displayName, distance: nearby.distance }
            : null,
          nearestCar,
          nearestParkedCar,
          driving: active ? active.getTelemetry() : null,
          vehiclePose: active
            ? { x: active.x, y: active.y, z: active.z, yaw: active.yaw, passengerId: active.passengerId }
            : null,
          vehicleCount: this.vehicleManager.getAllVehicles().length,
          trafficPositions: this.vehicleManager
            .getAllVehicles()
            .filter((v) => v.isTraffic)
            .map((v) => ({ id: v.id, x: v.x, z: v.z, speed: v.forwardSpeed })),
          otherVehiclePositions: this.vehicleManager
            .getAllVehicles()
            .filter((v) => v !== active)
            .map((v) => ({ id: v.id, x: v.x, z: v.z })),
          nearbyNpcPositions: allNpcs
            .filter((n) => n.isAlive() && n.state !== 'RidingVehicle' && Math.hypot(n.x - p.x, n.z - p.z) < 58)
            .map((n) => ({
              id: n.spec.id,
              name: n.spec.name,
              x: n.x,
              z: n.z,
              yaw: n.yaw,
              build: n.spec.appearance.bodyBuild ?? 'average',
              top: n.spec.appearance.topStyle ?? 'tshirt',
              hair: n.spec.appearance.hairStyle ?? 'fade_short',
            })),
          telemetry: p,
          district: p.district,
          districtKind: getDistrictKindAt(p.x, p.z),
          timeOfDay: {
            ...this.timeOfDay.getSnapshot(),
            mode: this.timeOfDay.getMode(),
          },
          npcPopulation: this.npcManager.getPopulationStats(p.x, p.z),
          trafficActive: this.trafficManager.getActiveCount(),
          interior: (() => {
            const activeBuild = this.interiorManager.getActiveBuild();
            const saveRef = this.saveSystem.get();
            const curStg = this.missionManager.getCurrentStage();
            const priNpc = curStg?.kind === 'talk_interior_npc' ? (curStg.npcId ?? null) : null;
            const priAct = curStg?.kind === 'interior_activity' ? (curStg.activityKind ?? null) : null;
            const act = this.interiorManager.findNearbyAction(
              p.x,
              p.y,
              p.z,
              Boolean(active),
              saveRef.completedMissions,
              saveRef.completedSideActivities,
              priNpc,
              priAct,
            );
            return {
              inside: this.interiorManager.isInsideInterior(),
              activeId: this.interiorManager.getActiveInteriorId(),
              title: activeBuild?.def.title ?? null,
              kind: activeBuild?.def.kind ?? null,
              exteriorReturn: this.interiorManager.getExteriorReturn(),
              entrances: this.interiorManager.getAllEntrances().map((e) => ({
                id: e.id,
                title: e.title,
                kind: e.kind,
                doorX: e.doorX,
                doorY: e.doorY,
                doorZ: e.doorZ,
                exitSpawnX: e.exitSpawnX,
                exitSpawnZ: e.exitSpawnZ,
              })),
              interiorNpcs: this.interiorManager.getActiveNpcs().map((n) => ({
                id: n.spec.id,
                name: n.spec.name,
                behavior: n.spec.behavior,
                x: n.worldX,
                y: n.worldY,
                z: n.worldZ,
              })),
              interiorInteractables: activeBuild
                ? activeBuild.interactables.map((ia) => ({
                    id: ia.id,
                    kind: ia.kind,
                    label: ia.label,
                    worldX: INTERIOR_ORIGIN.x + ia.localX,
                    worldY: INTERIOR_ORIGIN.y + ia.localY,
                    worldZ: INTERIOR_ORIGIN.z + ia.localZ,
                  }))
                : [],
              nearbyAction: act
                ? {
                    kind: act.kind,
                    promptText: act.promptText,
                    buildingId: act.building?.id ?? null,
                    interactableId: act.interactable?.id ?? null,
                    worldSpotId: act.worldSpot?.id ?? null,
                    npcId: act.interiorNpc?.spec.id ?? null,
                  }
                : null,
            };
          })(),
          shopModal: {
            open: this.shopModalUI.isOpen(),
            mode: this.shopModalUI.getMode(),
          },
          weapons: this.weaponManager.getHudSnapshot(this.player.isAiming()),
          combat: {
            ...this.weaponManager.getCombatStats(),
            blocking: this.player.isBlocking(),
            dodging: this.player.isDodging(),
          },
          effects: this.effects.getStats(),
          destructibles: this.destructibles.getDebugStats(),
          trees: this.treePhysics.getDebugStats(),
          ragdollNpcs: allNpcs
            .filter((n) => n.ragdollActive || n.getupTimer > 0)
            .map((n) => ({
              id: n.spec.id,
              name: n.spec.name,
              x: n.x,
              y: n.feetY,
              z: n.z,
              health: n.health,
              ragdollActive: n.ragdollActive,
              isLethalDeath: n.isLethalDeath,
              getupTimer: n.getupTimer,
              getupType: n.getupType,
              hitZone: n.hitZone,
            })),
          vehiclesSample: this.vehicleManager
            .getAllVehicles()
            .slice(0, 12)
            .map((v) => ({
              id: v.id,
              kind: v.kind,
              x: v.x,
              y: v.y,
              z: v.z,
              yaw: v.yaw,
              speed: v.speed,
              health: v.health,
              wrecked: v.wrecked,
              frontDamage: v.frontDamage,
              rearDamage: v.rearDamage,
            })),
          weaponPickups: this.weaponManager.getPickups(),
          fullscreen: this.fullscreenManager.getState(),
          worldMapOpen: this.worldMapUI.isOpen(),
          weaponWheelOpen: this.weaponWheelUI.isOpen(),
          activityMinigame: this.activityMinigame.getSnapshot(),
          keybinds: this.settingsManager.getKeybinds(),
          inventory: { ...this.saveSystem.get().inventory },
          ownedCollectibles: [...this.saveSystem.get().ownedCollectibles],
          activityProgress: { ...this.saveSystem.get().activityProgress },
          audioState: {
            volume: this.audio.getVolume(),
            muted: this.audio.isMuted(),
            env: this.audio.getActiveEnvironment(),
          },
          playerSitting: this.player.isSitting(),
          cinematicActive: this.cinematicUI.isActive(),
          completedSideActivities: [...this.saveSystem.get().completedSideActivities],
          missionHostiles: allNpcs
            .filter((n) => n.spec.isMissionHostile)
            .map((n) => ({
              id: n.spec.id,
              name: n.spec.name,
              x: n.x,
              y: n.y,
              z: n.z,
              health: n.health,
              alive: n.isAlive(),
            })),
        };
      },
      skipCinematic: () => {
        this.cinematicUI.skip();
        this.handleSkipCutscene();
      },
      setCameraOrbit: (yaw: number, pitch = 0.2, zoomOffset = -1.8) => {
        this.cameraController.reset(yaw, pitch);
        this.cameraController.adjustZoom(zoomOffset);
      },
      openShowcase: (
        index = 0,
        view: ShowcaseViewMode = 'full_body',
        expr: FacialExpression = 'neutral',
        yawOffset = 0.2,
      ) => {
        this.openShowcase(index, view, expr, yawOffset);
      },
      closeShowcase: () => {
        this.characterShowcase.close();
      },
      setShowcaseState: (opts: {
        index?: number;
        view?: ShowcaseViewMode;
        expression?: FacialExpression;
        yawOffset?: number;
        animate?: boolean;
      }) => {
        this.characterShowcase.setState(opts);
      },
      getShowcaseState: () => this.characterShowcase.getSnapshot(),
      setTimeOfDay: (mode: TimeOfDayMode, hours?: number) => {
        this.settingsManager.update({ timeOfDay: mode });
        this.timeOfDay.setMode(mode);
        if (typeof hours === 'number') {
          this.timeOfDay.setHours(hours);
        }
        this.timeOfDay.update(
          0,
          this.sunOffset,
          this.sunLight,
          this.hemiLight,
          this.scene.fog as THREE.FogExp2,
          this.skyDome,
        );
      },
      grantWeapon: (id: WeaponId, ammo = 36) => {
        this.weaponManager.grantWeapon(id, ammo, this.player.character.weaponMount, true);
      },
      teleportPlayer: (x: number, z: number, y = 0.2, yaw?: number) => {
        const active = this.vehicleManager.activeVehicle;
        if (active) {
          active.teleportPose(x, y, z, yaw ?? active.yaw);
          this.player.syncInsideVehicle(active.x, active.y, active.z, active.yaw);
        } else {
          this.player.teleportTo(x, y, z, yaw);
        }
      },
    };
  }

  private mountCoopPausePanel(): void {
    const pauseMenuEl = document.getElementById('pause-menu');
    if (!pauseMenuEl || this.coopPanelEl) return;
    const card = pauseMenuEl.querySelector('.pause-card') ?? pauseMenuEl;
    const box = document.createElement('div');
    box.style.cssText =
      'margin-top:10px;padding:10px;border-radius:10px;background:rgba(12,18,30,0.72);border:1px solid rgba(98,210,255,0.28);display:flex;flex-direction:column;gap:6px;';
    const title = document.createElement('div');
    title.textContent = 'PLAY WITH FRIENDS (CO-OP • OPTIONAL)';
    title.style.cssText = 'font-size:11px;font-weight:800;letter-spacing:0.06em;color:#8cdfff;';
    const status = document.createElement('div');
    status.textContent = 'Status: Solo Offline (default)';
    status.style.cssText = 'font-size:11px;color:#cfd9e8;';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
    const urlInput = document.createElement('input');
    urlInput.type = 'text';
    urlInput.placeholder = 'ws://192.168.1.x:8787';
    urlInput.style.cssText =
      'flex:1;min-width:140px;padding:5px 8px;border-radius:6px;border:1px solid rgba(255,255,255,0.2);background:rgba(0,0,0,0.35);color:#fff;font-size:11px;';
    const roomInput = document.createElement('input');
    roomInput.type = 'text';
    roomInput.value = 'jelly-1';
    roomInput.placeholder = 'Room';
    roomInput.style.cssText =
      'width:76px;padding:5px 8px;border-radius:6px;border:1px solid rgba(255,255,255,0.2);background:rgba(0,0,0,0.35);color:#fff;font-size:11px;';
    const joinBtn = document.createElement('button');
    joinBtn.type = 'button';
    joinBtn.textContent = 'JOIN';
    joinBtn.style.cssText =
      'padding:5px 10px;border-radius:6px;border:1px solid #62d2ff;background:rgba(30,90,140,0.55);color:#fff;font-size:11px;font-weight:700;cursor:pointer;';
    joinBtn.addEventListener('click', () => {
      if (this.coopClient.getStatus().state === 'connected') {
        this.coopClient.disconnect();
      } else {
        this.coopClient.connect(urlInput.value, roomInput.value, 'Player');
      }
    });
    this.events.on('coop:status', (ev) => {
      status.textContent = `Status: ${ev.detail ?? ev.state}`;
      joinBtn.textContent = ev.state === 'connected' ? 'LEAVE' : 'JOIN';
    });
    row.append(urlInput, roomInput, joinBtn);
    box.append(title, status, row);
    card.appendChild(box);
    this.coopPanelEl = box;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pagehide', this.handlePageHide);
    if (this.magicKeyHandler) window.removeEventListener('keydown', this.magicKeyHandler);
    this.magicSystem?.dispose();
    this.magicHUD?.dispose();
    this.coopClient?.dispose();
    this.coopPanelEl?.remove();
    this.events.clear();
    this.input.dispose();
    this.fullscreenManager?.dispose();
    this.weaponManager?.dispose();
    this.effects?.dispose();
    this.destructibles?.dispose();
    this.treePhysics?.dispose();
    this.characterShowcase?.close();
    this.shopModalUI?.dispose();
    this.interiorManager?.dispose();
    this.cinematicUI?.dispose();
    this.dialogueUI?.dispose();
    this.missionUI?.dispose();
    this.missionManager?.dispose(this.scene);
    this.npcManager?.dispose();
    this.vehicleManager?.dispose();
    this.player?.dispose();
    this.city?.dispose();
    this.textures?.dispose();
    this.envTex?.dispose();
    this.physics?.dispose();
    this.renderer.dispose();
  }
}
