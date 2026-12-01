import * as THREE from 'three';
import { AudioSystem } from '../audio/AudioSystem.ts';
import { VehicleAudio } from '../audio/VehicleAudio.ts';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera.ts';
import { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { PlayerController } from '../player/PlayerController.ts';
import { HUD } from '../ui/HUD.ts';
import { MobileControls } from '../ui/MobileControls.ts';
import { PauseMenu } from '../ui/PauseMenu.ts';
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
  private cameraController!: ThirdPersonCamera;
  private hud!: HUD;
  private mobileControls!: MobileControls;
  private pauseMenu!: PauseMenu;

  private paused = false;
  private disposed = false;
  private rafId = 0;
  private lastTimeMs = 0;
  private fps = 60;
  private frameCounter = 0;
  private fpsTimer = 0;
  private camTargetTmp = new THREE.Vector3();
  private camExcludeHandles = new Set<number>();

  private constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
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

    onProgress(82, 'Spawning Vehicles & Traffic AI...');
    this.vehicleManager = new VehicleManager(this.scene, this.physics);
    this.vehicleManager.spawnInitialParkedVehicles();
    this.trafficManager = new TrafficManager(this.vehicleManager, this.physics);
    this.trafficManager.spawnInitialTraffic();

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

    this.hud = new HUD(blueprint, () => this.input.queueInteract());
    this.mobileControls = new MobileControls(this.input);
    this.pauseMenu = new PauseMenu(this.settingsManager, {
      onResume: () => this.setPaused(false),
      onRespawn: () => {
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
      onPointerLockChange: (locked) => this.hud.setPointerLockedHint(locked),
      onFirstGesture: () => this.audio.unlock(),
    });

    this.settingsManager.onChange((s) => this.applySettings(s));
    this.applySettings(initialSettings);

    window.addEventListener('resize', this.handleResize);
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
    cam.left = -28;
    cam.right = 28;
    cam.top = 28;
    cam.bottom = -28;
    cam.near = 10;
    cam.far = 210;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;

    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  private applySettings(settings: GameSettings): void {
    this.audio.setVolume(settings.masterVolume);
    this.applyQuality(settings.quality);
    this.mobileControls?.setTouchMode(settings.touchControls);
    if (this.paused) {
      this.mobileControls?.setPaused(true);
    }
  }

  private applyQuality(quality: QualityTier): void {
    const maxDpr = quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

    if (quality === 'low') {
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
    } else {
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      const mapSize = quality === 'high' ? 2048 : 1024;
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
    this.input.setPaused(paused);
    this.audio.setPaused(paused);
    this.mobileControls.setPaused(paused);
    this.pauseMenu.setVisible(paused);
    this.audio.playUiClick();
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.cameraController?.setAspect(w / h);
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
      this.mobileControls.setDrivingMode(false);
      this.hud.setInteractionPrompt(null);
      this.vehicleAudio.playExit();
      return;
    }

    const p = this.player.getTelemetry();
    const nearby = this.vehicleManager.findNearestEnterable(p.x, p.y, p.z, 4.2);
    if (nearby) {
      this.vehicleManager.enterVehicle(nearby.vehicle);
      this.player.enterVehicle(
        nearby.vehicle.x,
        nearby.vehicle.y,
        nearby.vehicle.z,
        nearby.vehicle.yaw,
      );
      this.mobileControls.setDrivingMode(true);
      this.mobileControls.setCanEnterVehicle(false);
      this.hud.setInteractionPrompt(null);
      this.vehicleAudio.playEnter();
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
      if (this.input.consumeInteract()) {
        this.handleVehicleInteraction();
      }

      const activeVehicle = this.vehicleManager.activeVehicle;
      const lookDelta = this.input.consumeLookDelta();
      const zoomDelta = this.input.consumeZoomDelta();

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
      } else {
        this.player.update(dt, this.input, this.cameraController.getYaw());
        this.vehicleManager.settleIdleVehicles(dt, this.player.collider.handle);
        this.vehicleAudio.update(false, false, null, 0, 1, 0, false, false);

        const p = this.player.getTelemetry();
        const nearby = this.vehicleManager.findNearestEnterable(p.x, p.y, p.z, 4.2);
        this.hud.setInteractionPrompt(nearby ? nearby.vehicle.spec.displayName : null);
        this.mobileControls.setCanEnterVehicle(Boolean(nearby));

        this.player.getCameraTarget(this.camTargetTmp);
        this.camExcludeHandles.clear();
        this.camExcludeHandles.add(this.player.collider.handle);

        this.cameraController.update(
          dt,
          lookDelta,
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
      this.trafficManager.update(
        dt,
        { x: pNow.x, z: pNow.z },
        Boolean(activeVehicle),
        this.player.collider.handle,
      );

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
    );
    this.renderer.render(this.scene, this.cameraController.camera);

    this.rafId = requestAnimationFrame(this.loop);
  };

  private exposeDebugApi(): void {
    (window as unknown as Record<string, unknown>).__GAME_DEBUG__ = {
      getState: () => {
        const p = this.player.getTelemetry();
        const nearby = this.vehicleManager.findNearestEnterable(p.x, p.y, p.z, 4.2);
        const active = this.vehicleManager.activeVehicle;
        return {
          paused: this.paused,
          pointerLocked: this.input.isPointerLocked(),
          cameraYaw: this.cameraController.getYaw(),
          cameraFov: Math.round(this.cameraController.camera.fov),
          fps: Math.round(this.fps),
          inVehicle: this.player.isInVehicle(),
          touchActive: this.mobileControls.isActive(),
          nearbyVehicle: nearby
            ? { id: nearby.vehicle.id, name: nearby.vehicle.spec.displayName, distance: nearby.distance }
            : null,
          driving: active ? active.getTelemetry() : null,
          vehiclePose: active ? { x: active.x, y: active.y, z: active.z, yaw: active.yaw } : null,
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
    this.input.dispose();
    this.vehicleManager?.dispose();
    this.player?.dispose();
    this.city?.dispose();
    this.textures?.dispose();
    this.physics?.dispose();
    this.renderer.dispose();
  }
}
