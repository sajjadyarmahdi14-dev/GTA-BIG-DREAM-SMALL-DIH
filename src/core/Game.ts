import * as THREE from 'three';
import { AudioSystem } from '../audio/AudioSystem.ts';
import { VehicleAudio } from '../audio/VehicleAudio.ts';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera.ts';
import { NPCManager } from '../npcs/NPCManager.ts';
import { CompanionManager } from '../npcs/CompanionManager.ts';
import type { NPCEntity } from '../npcs/NPCEntity.ts';
import { getPedestrianDialogueTurn, getSpecialDialogueTurn } from '../npcs/NPCDialogueData.ts';
import type { DialogueChoice, DialogueTurn, NPCBehaviorState } from '../npcs/NPCTypes.ts';
import { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { PlayerController } from '../player/PlayerController.ts';
import { CrimeWantedSystem } from '../sandbox/CrimeWantedSystem.ts';
import { CompanionHUD } from '../ui/CompanionHUD.ts';
import { DialogueUI } from '../ui/DialogueUI.ts';
import { HUD } from '../ui/HUD.ts';
import { MobileControls } from '../ui/MobileControls.ts';
import { PauseMenu } from '../ui/PauseMenu.ts';
import { PerfOverlay } from '../ui/PerfOverlay.ts';
import { TrafficManager } from '../vehicles/TrafficManager.ts';
import { VehicleManager } from '../vehicles/VehicleManager.ts';
import { CityBuilder } from '../world/CityBuilder.ts';
import { createSkyDome } from '../world/SkyDome.ts';
import { TextureFactory, type WorldTextures } from '../world/TextureFactory.ts';
import { InputManager } from './InputManager.ts';
import { SettingsManager } from './Settings.ts';
import type { GameSettings, QualityTier } from './Types.ts';

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private sunLight: THREE.DirectionalLight;
  private sunOffset = new THREE.Vector3(65, 92, 42);

  private settingsManager = new SettingsManager();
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
  private cameraController!: ThirdPersonCamera;
  private hud!: HUD;
  private dialogueUI!: DialogueUI;
  private companionHUD!: CompanionHUD;
  private mobileControls!: MobileControls;
  private pauseMenu!: PauseMenu;
  private perfOverlay = new PerfOverlay();

  private activeDialogueNpc: NPCEntity | null = null;
  private dialoguePrevState: NPCBehaviorState = 'Idle';
  private wantedClearedTimer = 0;

  private paused = false;
  private disposed = false;
  private rafId = 0;
  private lastTimeMs = 0;
  private fps = 60;
  private lastFrameMs = 16.7;
  private frameCounter = 0;
  private fpsTimer = 0;
  private camTargetTmp = new THREE.Vector3();
  private camExcludeHandles = new Set<number>();

  private constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !MobileControls.isTouchCapable(),
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xdab283, 0.0041);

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

    onProgress(68, 'Constructing Jelly City Roads, Hubs & Colliders...');
    this.city = new CityBuilder(this.scene, this.physics, this.textures);
    const blueprint = this.city.build();

    onProgress(82, 'Spawning Vehicles, Traffic & Living NPCs...');
    this.vehicleManager = new VehicleManager(this.scene, this.physics);
    this.vehicleManager.spawnInitialParkedVehicles();
    this.trafficManager = new TrafficManager(this.vehicleManager, this.physics);
    this.trafficManager.spawnInitialTraffic();

    this.npcManager = new NPCManager(this.scene, this.physics);
    this.npcManager.spawnInitialPopulation();
    this.npcManager.onVehicleStruckNpc = (npc, _vehicle, byPlayer) => {
      if (!byPlayer) return;
      this.npcManager.notifyViolenceAt(npc.x, npc.z, true, 22);
      const stars = this.crimeSystem.reportCrime(
        npc.spec.role === 'police' ? 'cop_assault' : 'hit_and_run',
        this.audio,
      );
      this.companionManager.notifyPlayerAction('wanted', stars);
    };

    onProgress(92, 'Spawning Character, Camera, HUD & Touch Controls...');
    this.player = new PlayerController(
      this.scene,
      this.physics,
      this.audio,
      blueprint.spawnPoint,
    );

    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.cameraController = new ThirdPersonCamera(aspect);
    this.cameraController.reset(blueprint.spawnPoint.yaw, 0.26);

    this.hud = new HUD(
      blueprint,
      () => this.input.queueInteract(),
      () => this.input.queueTalk(),
    );
    this.dialogueUI = new DialogueUI((choice) => this.handleDialogueChoice(choice));
    this.companionHUD = new CompanionHUD(
      () => this.handleCompanionToggle(),
      () => {
        this.companionManager.dismiss(this.vehicleManager.activeVehicle, this.physics);
        this.audio.playUiClick();
      },
    );
    this.mobileControls = new MobileControls(this.input);
    this.pauseMenu = new PauseMenu(this.settingsManager, {
      onResume: () => this.setPaused(false),
      onRespawn: () => {
        this.closeDialogue();
        this.companionManager.dismiss(this.vehicleManager.activeVehicle, this.physics);
        this.crimeSystem.clearAll(this.vehicleManager, this.npcManager);
        if (this.vehicleManager.activeVehicle) {
          this.vehicleManager.exitActiveVehicle();
          this.mobileControls.setDrivingMode(false);
        }
        this.player.respawn();
        this.cameraController.reset(blueprint.spawnPoint.yaw, 0.26);
      },
      onInteractionSound: () => this.audio.playUiClick(),
    });

    this.input.setCallbacks({
      onPauseToggle: () => this.setPaused(!this.paused),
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
    this.handleResize();

    this.exposeDebugApi();

    onProgress(100, 'Ready');
    this.hud.show();
    this.lastTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private setupAtmosphereAndLighting(): void {
    const sky = createSkyDome(this.sunOffset);
    this.scene.add(sky);

    const hemi = new THREE.HemisphereLight(0x9bc4e8, 0x7d654b, 0.78);
    this.scene.add(hemi);

    const cam = this.sunLight.shadow.camera;
    cam.left = -22;
    cam.right = 22;
    cam.top = 22;
    cam.bottom = -22;
    cam.near = 12;
    cam.far = 195;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;

    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  private applySettings(settings: GameSettings): void {
    this.audio.setVolume(settings.masterVolume);
    this.applyQuality(settings.quality);
    this.mobileControls?.setTouchMode(settings.touchControls);
    this.perfOverlay.setVisible(settings.showPerfHud);
    if (this.paused) {
      this.mobileControls?.setPaused(true);
    }
  }

  private applyQuality(quality: QualityTier): void {
    const maxDpr = quality === 'high' ? 2 : quality === 'medium' ? 1.35 : 1.1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

    if (quality === 'low') {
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

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused && this.activeDialogueNpc) {
      this.closeDialogue();
    }
    this.input.setPaused(paused);
    this.audio.setPaused(paused);
    this.mobileControls.setPaused(paused);
    this.pauseMenu.setVisible(paused);
    this.audio.playUiClick();
  }

  private handleResize = (): void => {
    const w = window.visualViewport ? Math.round(window.visualViewport.width) : window.innerWidth;
    const h = Math.max(
      1,
      window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight,
    );
    this.renderer.setSize(w, h, false);
    this.cameraController?.setAspect(w / h);
    this.mobileControls?.updateOrientation();
  };

  private handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.input.clearHeldInputs();
    } else {
      this.lastTimeMs = performance.now();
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

  private handleTalkInteraction(): void {
    if (this.player.isInVehicle() || this.activeDialogueNpc) return;
    const p = this.player.getTelemetry();
    const cand = this.npcManager.findNearestTalkTarget(p.x, p.y + 0.9, p.z, 3.6);
    if (!cand) return;
    this.openDialogue(cand.npc);
  }

  private buildDialogueTurn(npc: NPCEntity, nodeId?: string): DialogueTurn {
    const activeCompanion = this.companionManager.getActiveCompanion();
    const ctx = {
      wantedLevel: this.crimeSystem.wantedLevel,
      isRecruited: npc.isCompanion,
      behaviorState: npc.state,
      hasOtherCompanion: Boolean(activeCompanion && activeCompanion !== npc),
      otherCompanionName: activeCompanion ? activeCompanion.spec.name : null,
    };

    if (npc.spec.specialId) {
      return getSpecialDialogueTurn(npc.spec.specialId, npc.memory, ctx, nodeId);
    }
    return getPedestrianDialogueTurn(npc.spec.name, npc.memory);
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
    this.mobileControls.setCanTalk(false);
    this.dialogueUI.showTurn(turn);
    this.audio.playUiClick();
  }

  private handleDialogueChoice(choice: DialogueChoice): void {
    const npc = this.activeDialogueNpc;
    if (!npc) {
      this.closeDialogue();
      return;
    }

    this.audio.playUiClick();

    if (choice.action === 'next') {
      const turn = this.buildDialogueTurn(npc, choice.nextNodeId);
      this.dialogueUI.showTurn(turn);
      return;
    }

    if (choice.action === 'recruit') {
      this.companionManager.recruit(npc, this.vehicleManager.activeVehicle);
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

  private closeDialogue(): void {
    if (this.activeDialogueNpc && this.activeDialogueNpc.state === 'Talking') {
      this.activeDialogueNpc.state =
        this.dialoguePrevState === 'Talking' ? 'Idle' : this.dialoguePrevState;
    }
    this.activeDialogueNpc = null;
    this.dialogueUI?.close();
    this.hud?.setDialogueOpen(false);
    this.input.setDialogueOpen(false);
  }

  private handleCompanionToggle(): void {
    const res = this.companionManager.toggleWaitFollow(this.vehicleManager.activeVehicle);
    if (res) {
      this.audio.playUiClick();
    }
  }

  private handleMeleeAttack(): void {
    if (this.player.isInVehicle() || this.activeDialogueNpc) return;
    if (!this.player.tryStartPunch()) return;

    const p = this.player.getTelemetry();
    const fwd = this.player.getForwardVector();
    const hitNpc = this.npcManager.findPunchTargets(p.x, p.y + 0.9, p.z, fwd.x, fwd.z, 2.45);
    if (!hitNpc) return;

    const outcome = hitNpc.takeDamage(34, p.x, p.z, true);
    this.audio.playPunchHit();
    this.npcManager.notifyViolenceAt(hitNpc.x, hitNpc.z, true, 20);
    this.companionManager.notifyPlayerAction('punch', this.crimeSystem.wantedLevel);

    if (outcome.knockedOut) {
      this.player.addMoney(25 + Math.floor(Math.random() * 40));
    }

    const crime = hitNpc.spec.role === 'police' ? 'cop_assault' : 'assault';
    const stars = this.crimeSystem.reportCrime(crime, this.audio);
    if (stars > 0) {
      this.companionManager.notifyPlayerAction('wanted', stars);
    }
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;

    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.frameCounter++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.4) {
      this.fps = this.frameCounter / this.fpsTimer;
      this.frameCounter = 0;
      this.fpsTimer = 0;
    }

    const settings = this.settingsManager.get();

    if (!this.paused) {
      if (this.input.consumeTalk()) {
        this.handleTalkInteraction();
      }
      if (this.input.consumeCompanionToggle()) {
        this.handleCompanionToggle();
      }
      if (this.input.consumeAttack()) {
        this.handleMeleeAttack();
      }
      if (this.input.consumeInteract()) {
        if (!this.activeDialogueNpc) {
          this.handleVehicleInteraction();
        }
      }

      const activeVehicle = this.vehicleManager.activeVehicle;
      const lookDelta = this.input.consumeLookDelta();
      const zoomDelta = this.input.consumeZoomDelta();
      const dialogueActive = Boolean(this.activeDialogueNpc);

      if (activeVehicle) {
        const drivingInput = this.input.getDrivingInput();
        const outcome = this.vehicleManager.updateActiveVehicle(
          dt,
          drivingInput,
          this.player.collider.handle,
        );
        if (outcome && outcome.impactSpeed > 2.2) {
          this.vehicleAudio.playCollision(outcome.impactSpeed);
        }

        this.player.syncInsideVehicle(
          activeVehicle.x,
          activeVehicle.y,
          activeVehicle.z,
          activeVehicle.yaw,
        );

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
          },
          this.physics,
          this.camExcludeHandles,
        );

        this.updateSunShadowTarget(activeVehicle.x, activeVehicle.z);
        this.hud.setTalkPrompt(null);
        this.mobileControls.setCanTalk(false);
      } else {
        if (!dialogueActive) {
          this.player.update(dt, this.input, this.cameraController.getYaw());
        } else {
          // Keep idle animation ticking when chatting
          const tIdle = this.player.getTelemetry();
          this.player.character.update(dt, 0, 0, 'IDLE');
          if (this.activeDialogueNpc) {
            const dx = this.activeDialogueNpc.x - tIdle.x;
            const dz = this.activeDialogueNpc.z - tIdle.z;
            this.player.character.root.rotation.y = Math.atan2(-dx, -dz);
          }
        }
        this.vehicleManager.settleIdleVehicles(dt, this.player.collider.handle);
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

          const talkCand = this.npcManager.findNearestTalkTarget(p.x, p.y + 0.9, p.z, 3.6);
          this.hud.setTalkPrompt(talkCand ? talkCand.npc.spec.name : null);
          this.mobileControls.setCanTalk(Boolean(talkCand), talkCand?.npc.spec.name);
        } else {
          this.hud.setInteractionPrompt(null);
          this.hud.setTalkPrompt(null);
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
          },
          this.physics,
          this.camExcludeHandles,
        );

        const pPos = this.player.getPosition();
        this.updateSunShadowTarget(pPos.x, pPos.z);
      }

      const pNow = this.player.getPosition();
      const pTeleNow = this.player.getTelemetry();
      this.vehicleManager.updateVisibility(pNow.x, pNow.z);
      this.trafficManager.update(
        dt,
        { x: pNow.x, z: pNow.z },
        Boolean(activeVehicle),
        this.player.collider.handle,
      );

      const npcEvents = this.npcManager.update(
        dt,
        pNow.x,
        pNow.y,
        pNow.z,
        Boolean(activeVehicle),
        this.activeDialogueNpc?.spec.id ?? null,
        this.vehicleManager.getAllVehicles(),
        this.crimeSystem.wantedLevel,
      );

      if (npcEvents.playerHitDamage > 0 && !activeVehicle) {
        const wasted = this.player.takeDamage(npcEvents.playerHitDamage);
        this.audio.playPunchHit();
        if (wasted) {
          this.closeDialogue();
          this.crimeSystem.clearAll(this.vehicleManager, this.npcManager);
          this.companionManager.dismiss(null, this.physics);
          this.hud.setBarkBanner({ speaker: 'HOSPITAL', text: 'Knocked out — recovered at Sunview Park.' });
        }
      }

      this.companionManager.update(
        dt,
        pNow.x,
        pNow.y,
        pNow.z,
        pTeleNow.yaw,
        activeVehicle,
        this.physics,
        this.npcManager.getAllNPCs(),
      );

      const wantedState = this.crimeSystem.update(
        dt,
        pNow.x,
        pNow.z,
        Boolean(activeVehicle),
        this.player.collider.handle,
        this.physics,
        this.vehicleManager,
        this.npcManager,
      );
      this.hud.setWantedState(wantedState.wantedLevel, wantedState.evading);
      if (wantedState.justCleared) {
        this.wantedClearedTimer = 3.0;
      }

      this.companionHUD.update(this.companionManager.getActiveCompanion());
      if (this.wantedClearedTimer > 0) {
        this.wantedClearedTimer = Math.max(0, this.wantedClearedTimer - dt);
        this.hud.setBarkBanner({ speaker: 'DISPATCH', text: 'Wanted Level Cleared — You escaped the cops!' });
      } else if (!dialogueActive) {
        this.hud.setBarkBanner(this.npcManager.getNearestActiveBark(pNow.x, pNow.z, 16));
      } else {
        this.hud.setBarkBanner(null);
      }

      this.physics.step(dt);
    } else {
      this.vehicleAudio.update(false, true, null, 0, 1, 0, false, false);
    }

    const telemetry = this.player.getTelemetry();
    const activeDriving = this.vehicleManager.activeVehicle?.getTelemetry() ?? null;
    this.hud.update(
      telemetry,
      activeDriving,
      this.cameraController.getYaw(),
      this.fps,
      this.vehicleManager.getAllVehicles(),
      this.npcManager.getMiniMapMarkers(),
    );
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
        let bestCarDist = Infinity;
        for (const v of this.vehicleManager.getAllVehicles()) {
          if (v.occupied) continue;
          const d = Math.hypot(v.x - p.x, v.z - p.z);
          if (d < bestCarDist) {
            bestCarDist = d;
            nearestCar = { id: v.id, x: v.x, z: v.z };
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
          },
          inVehicle: this.player.isInVehicle(),
          touchActive: this.mobileControls.isActive(),
          orientation: {
            isPortrait: this.mobileControls.getIsPortrait(),
            rotatePromptVisible: this.mobileControls.isRotatePromptVisible(),
          },
          dialogueOpen: Boolean(this.activeDialogueNpc),
          dialogueSpeaker: this.activeDialogueNpc?.spec.name ?? null,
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
          driving: active ? active.getTelemetry() : null,
          vehiclePose: active
            ? { x: active.x, y: active.y, z: active.z, yaw: active.yaw, passengerId: active.passengerId }
            : null,
          vehicleCount: this.vehicleManager.getAllVehicles().length,
          trafficPositions: this.vehicleManager
            .getAllVehicles()
            .filter((v) => v.isTraffic)
            .map((v) => ({ id: v.id, x: v.x, z: v.z, speed: v.forwardSpeed })),
          telemetry: p,
        };
      },
    };
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.input.dispose();
    this.dialogueUI?.dispose();
    this.npcManager?.dispose();
    this.vehicleManager?.dispose();
    this.player?.dispose();
    this.city?.dispose();
    this.textures?.dispose();
    this.physics?.dispose();
    this.renderer.dispose();
  }
}
