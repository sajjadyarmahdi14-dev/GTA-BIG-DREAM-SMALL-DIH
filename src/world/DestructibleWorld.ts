import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { AudioSystem } from '../audio/AudioSystem.ts';
import type { EffectsManager, ImpactMaterialKind } from '../effects/EffectsManager.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type {
  InteractableWorldObject,
  WorldImpactOutcome,
  WorldImpactPayload,
  WorldInteractionSystem,
} from '../physics/WorldInteractionSystem.ts';
import type { WorldTextures } from './TextureFactory.ts';
import { ROAD_TOP_Y } from './WorldMapData.ts';

export type DestructibleKind =
  | 'glass_window'
  | 'fence'
  | 'crate'
  | 'trash_bin'
  | 'road_sign'
  | 'hydrant'
  | 'bench'
  | 'fuel_barrel'
  | 'gas_pump'
  | 'door'
  | 'shed';

interface DestructibleEntity {
  id: string;
  kind: DestructibleKind;
  material: ImpactMaterialKind;
  x: number;
  y: number;
  z: number;
  groundY: number;
  hp: number;
  maxHp: number;
  cracked: boolean;
  destroyed: boolean;
  explosive: boolean;
  flyOnBreak: boolean;
  breakMomentum: number;
  plowLoss: number;
  collider: RAPIER.Collider | null;
  group: THREE.Group;
  intactMesh?: THREE.Object3D;
  crackedOverlay?: THREE.Object3D;
  brokenFrameGroup?: THREE.Object3D;
  hydrantWaterTimer: number;
  // Dynamic post-destruction ballistic flight & bounce
  flying: boolean;
  vx: number;
  vy: number;
  vz: number;
  vrx: number;
  vry: number;
  vrz: number;
  bounces: number;
  fadeTimer: number;
  shakeTimer: number;
  shakeVelX: number;
  shakeVelZ: number;
  lastImpactDirX: number;
  lastImpactDirZ: number;
}

export class DestructibleWorld {
  private rootGroup = new THREE.Group();
  private entities: DestructibleEntity[] = [];
  private flyingQueue: DestructibleEntity[] = [];
  private shakingQueue: DestructibleEntity[] = [];
  private gushingQueue: DestructibleEntity[] = [];

  private physics: PhysicsWorld;
  private effects: EffectsManager;
  private audio: AudioSystem;
  private interaction: WorldInteractionSystem;

  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];
  private boxCache = new Map<string, THREE.BoxGeometry>();
  private cylCache = new Map<string, THREE.CylinderGeometry>();
  private tintMatCache = new Map<string, THREE.MeshStandardMaterial>();

  private glassIntactMat: THREE.MeshStandardMaterial;
  private glassCrackedMat: THREE.MeshStandardMaterial;
  private jaggedGlassMat: THREE.MeshStandardMaterial;
  private crateMat: THREE.MeshStandardMaterial;
  private darkMetalMat: THREE.MeshStandardMaterial;
  private darkBackMat: THREE.MeshStandardMaterial;
  private woodFenceMat: THREE.MeshStandardMaterial;
  private redDrumMat: THREE.MeshStandardMaterial;
  private exteriorHidden = false;

  public onPropHitNpc?: (x: number, y: number, z: number, vx: number, vz: number, dmg: number) => void;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    textures: WorldTextures,
    effects: EffectsManager,
    audio: AudioSystem,
    interaction: WorldInteractionSystem,
  ) {
    this.physics = physics;
    this.effects = effects;
    this.audio = audio;
    this.interaction = interaction;
    scene.add(this.rootGroup);

    this.glassIntactMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.storefrontFacade,
        emissiveMap: textures.storefrontEmissive,
        color: 0xffffff,
        emissive: 0xffe2a6,
        emissiveIntensity: 0.14,
        roughness: 0.14,
        metalness: 0.34,
        transparent: true,
        opacity: 0.9,
      }),
    );
    this.glassCrackedMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.crackedGlass,
        color: 0xdff5ff,
        emissive: 0x8cb8d0,
        emissiveIntensity: 0.08,
        roughness: 0.3,
        metalness: 0.25,
        transparent: true,
        opacity: 0.88,
      }),
    );
    this.jaggedGlassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xbfe8ff,
        roughness: 0.12,
        metalness: 0.42,
        transparent: true,
        opacity: 0.72,
      }),
    );
    this.crateMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: textures.woodCrate, roughness: 0.86 }),
    );
    this.darkMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.55, metalness: 0.5 }),
    );
    this.darkBackMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x0e1118, roughness: 0.96 }),
    );
    this.woodFenceMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe4dfd4, roughness: 0.84 }),
    );
    this.redDrumMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc82b24, roughness: 0.48, metalness: 0.35 }),
    );
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.sharedMats.push(m);
    return m;
  }

  private getBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const k = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
    let g = this.boxCache.get(k);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      this.sharedGeos.push(g);
      this.boxCache.set(k, g);
    }
    return g;
  }

  private getCylGeo(rt: number, rb: number, h: number, seg = 8): THREE.CylinderGeometry {
    const k = `${rt.toFixed(3)}_${rb.toFixed(3)}_${h.toFixed(3)}_${seg}`;
    let g = this.cylCache.get(k);
    if (!g) {
      g = new THREE.CylinderGeometry(rt, rb, h, seg);
      this.sharedGeos.push(g);
      this.cylCache.set(k, g);
    }
    return g;
  }

  private getTintMat(color: number, roughness = 0.78, metalness = 0.08): THREE.MeshStandardMaterial {
    const k = `${color}_${roughness.toFixed(2)}_${metalness.toFixed(2)}`;
    let m = this.tintMatCache.get(k);
    if (!m) {
      m = this.trackMat(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
      this.tintMatCache.set(k, m);
    }
    return m;
  }

  public getGlassMaterials(): { intact: THREE.MeshStandardMaterial } {
    return { intact: this.glassIntactMat };
  }

  public setExteriorHidden(hidden: boolean): void {
    this.exteriorHidden = hidden;
    this.rootGroup.visible = !hidden;
  }

  private registerInteractable(entity: DestructibleEntity): void {
    this.entities.push(entity);
    if (!entity.collider) return;
    const handle = entity.collider.handle;
    const obj: InteractableWorldObject = {
      id: entity.id,
      material: entity.material,
      x: entity.x,
      y: entity.y,
      z: entity.z,
      breakMomentumThreshold: entity.breakMomentum,
      plowMomentumLoss: entity.plowLoss,
      isDestroyed: () => entity.destroyed,
      onImpact: (payload) => this.handleImpact(entity, payload),
    };
    this.interaction.registerObject(handle, obj);
  }

  public addGlassWindow(opts: {
    id: string;
    x: number;
    yBottom: number;
    z: number;
    w: number;
    h: number;
    d: number;
    maxHp?: number;
    includeRecessBacking?: boolean;
    standAloneShelter?: boolean;
  }): void {
    const {
      id,
      x,
      yBottom,
      z,
      w,
      h,
      d,
      maxHp = 35,
      includeRecessBacking = true,
      standAloneShelter = false,
    } = opts;
    const group = new THREE.Group();
    const cy = yBottom + h * 0.5;
    group.position.set(x, cy, z);

    // Outer frame (stays intact cleanly after shattering!)
    const horizSpan = w >= d;
    const spanLen = horizSpan ? w : d;
    const thick = horizSpan ? d : w;

    if (includeRecessBacking && !standAloneShelter) {
      const back = new THREE.Mesh(
        this.getBoxGeo(horizSpan ? spanLen : 0.04, h, horizSpan ? 0.04 : spanLen),
        this.darkBackMat,
      );
      group.add(back);
    }

    // Perimeter dark anodized frame rails (top/bottom/left/right)
    const railThick = 0.09;
    const topRail = new THREE.Mesh(
      this.getBoxGeo(horizSpan ? spanLen + 0.08 : thick + 0.08, railThick, horizSpan ? thick + 0.08 : spanLen + 0.08),
      this.darkMetalMat,
    );
    topRail.position.y = h * 0.5;
    group.add(topRail);

    const botRail = new THREE.Mesh(
      this.getBoxGeo(horizSpan ? spanLen + 0.08 : thick + 0.08, railThick, horizSpan ? thick + 0.08 : spanLen + 0.08),
      this.darkMetalMat,
    );
    botRail.position.y = -h * 0.5;
    group.add(botRail);

    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(
        this.getBoxGeo(horizSpan ? railThick : thick + 0.08, h, horizSpan ? thick + 0.08 : railThick),
        this.darkMetalMat,
      );
      if (horizSpan) post.position.x = s * spanLen * 0.5;
      else post.position.z = s * spanLen * 0.5;
      group.add(post);
    }

    // Intact display pane
    const paneGeo = this.getBoxGeo(horizSpan ? spanLen - 0.06 : 0.08, h - 0.08, horizSpan ? 0.08 : spanLen - 0.06);
    const intactPane = new THREE.Mesh(paneGeo, standAloneShelter ? this.jaggedGlassMat : this.glassIntactMat);
    group.add(intactPane);

    // Cracked state pane (hidden initially)
    const crackedOverlay = new THREE.Mesh(paneGeo, this.glassCrackedMat);
    crackedOverlay.visible = false;
    group.add(crackedOverlay);

    // Jagged broken shard corners left inside frame when destroyed
    const brokenFrameGroup = new THREE.Group();
    brokenFrameGroup.visible = false;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const shard = new THREE.Mesh(
          this.getBoxGeo(horizSpan ? 0.28 : 0.06, 0.28, horizSpan ? 0.06 : 0.28),
          this.jaggedGlassMat,
        );
        if (horizSpan) {
          shard.position.set(sx * (spanLen * 0.5 - 0.16), sy * (h * 0.5 - 0.16), 0);
          shard.rotation.z = sx * sy * 0.42;
        } else {
          shard.position.set(0, sy * (h * 0.5 - 0.16), sx * (spanLen * 0.5 - 0.16));
          shard.rotation.x = sx * sy * 0.42;
        }
        brokenFrameGroup.add(shard);
      }
    }
    group.add(brokenFrameGroup);

    this.rootGroup.add(group);
    const collider = this.physics.addStaticBox({
      id,
      centerX: x,
      centerY: cy,
      centerZ: z,
      halfX: Math.max(0.14, w * 0.5),
      halfY: h * 0.5,
      halfZ: Math.max(0.14, d * 0.5),
      surface: 'PROP',
    });

    this.registerInteractable({
      id,
      kind: 'glass_window',
      material: 'glass',
      x,
      y: cy,
      z,
      groundY: yBottom,
      hp: maxHp,
      maxHp,
      cracked: false,
      destroyed: false,
      explosive: false,
      flyOnBreak: false,
      breakMomentum: 3.5,
      plowLoss: 0.03,
      collider,
      group,
      intactMesh: intactPane,
      crackedOverlay,
      brokenFrameGroup,
      hydrantWaterTimer: 0,
      flying: false,
      vx: 0,
      vy: 0,
      vz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      bounces: 0,
      fadeTimer: 0,
      shakeTimer: 0,
      shakeVelX: 0,
      shakeVelZ: 0,
      lastImpactDirX: 0,
      lastImpactDirZ: 1,
    });
  }

  public addFenceSegment(
    id: string,
    x: number,
    groundY: number,
    z: number,
    w: number,
    h = 1.05,
    d = 0.28,
    color = 0xe4dfd4,
  ): void {
    // Subdivide long fences into 3.8m breakable segments so impacts open a localized breach!
    const horiz = w >= d;
    const totalLen = horiz ? w : d;
    const count = Math.max(1, Math.round(totalLen / 4.2));
    const segLen = totalLen / count;

    for (let i = 0; i < count; i++) {
      const off = -totalLen * 0.5 + segLen * (i + 0.5);
      const sx = horiz ? x + off : x;
      const sz = horiz ? z : z + off;
      const sw = horiz ? segLen - 0.08 : d;
      const sd = horiz ? d : segLen - 0.08;
      const segId = count === 1 ? id : `${id}-seg-${i}`;

      const group = new THREE.Group();
      const cy = groundY + h * 0.5;
      group.position.set(sx, groundY, sz);

      const mat = color === 0xe4dfd4 ? this.woodFenceMat : this.getTintMat(color, 0.84);
      const intact = new THREE.Group();
      // Left/right posts + horizontal rails + vertical pickets
      for (const ps of [-0.46, 0.46]) {
        const post = new THREE.Mesh(this.getBoxGeo(0.14, h + 0.06, 0.14), mat);
        post.position.set(horiz ? segLen * ps : 0, h * 0.5, horiz ? 0 : segLen * ps);
        post.castShadow = true;
        intact.add(post);
      }
      for (const ry of [0.28, 0.72]) {
        const rail = new THREE.Mesh(this.getBoxGeo(horiz ? segLen - 0.06 : 0.1, 0.1, horiz ? 0.1 : segLen - 0.06), mat);
        rail.position.set(0, h * ry, 0);
        intact.add(rail);
      }
      const picketCount = Math.max(3, Math.floor(segLen / 0.55));
      for (let p = 0; p < picketCount; p++) {
        const po = -segLen * 0.42 + (p / Math.max(1, picketCount - 1)) * (segLen * 0.84);
        const picket = new THREE.Mesh(this.getBoxGeo(horiz ? 0.14 : 0.06, h * 0.94, horiz ? 0.06 : 0.14), mat);
        picket.position.set(horiz ? po : 0, h * 0.48, horiz ? 0 : po);
        picket.castShadow = true;
        intact.add(picket);
      }
      group.add(intact);
      this.rootGroup.add(group);

      const collider = this.physics.addStaticBox({
        id: segId,
        centerX: sx,
        centerY: cy,
        centerZ: sz,
        halfX: sw * 0.5,
        halfY: h * 0.5,
        halfZ: sd * 0.5,
        surface: 'PROP',
      });

      this.registerInteractable({
        id: segId,
        kind: 'fence',
        material: 'wood',
        x: sx,
        y: cy,
        z: sz,
        groundY,
        hp: 36,
        maxHp: 36,
        cracked: false,
        destroyed: false,
        explosive: false,
        flyOnBreak: false,
        breakMomentum: 4.5,
        plowLoss: 0.04,
        collider,
        group,
        intactMesh: intact,
        hydrantWaterTimer: 0,
        flying: false,
        vx: 0,
        vy: 0,
        vz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        bounces: 0,
        fadeTimer: 0,
        shakeTimer: 0,
        shakeVelX: 0,
        shakeVelZ: 0,
        lastImpactDirX: 0,
        lastImpactDirZ: 1,
      });
    }
  }

  public addCrate(id: string, x: number, groundY: number, z: number, size: number): void {
    const group = new THREE.Group();
    const cy = groundY + size * 0.5;
    group.position.set(x, cy, z);

    const mesh = new THREE.Mesh(this.getBoxGeo(size, size, size), this.crateMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    this.rootGroup.add(group);

    const collider = this.physics.addStaticBox({
      id,
      centerX: x,
      centerY: cy,
      centerZ: z,
      halfX: size * 0.5,
      halfY: size * 0.5,
      halfZ: size * 0.5,
      surface: 'PROP',
    });

    this.registerInteractable({
      id,
      kind: 'crate',
      material: 'wood',
      x,
      y: cy,
      z,
      groundY,
      hp: 40,
      maxHp: 40,
      cracked: false,
      destroyed: false,
      explosive: false,
      flyOnBreak: false,
      breakMomentum: 5.5,
      plowLoss: 0.05,
      collider,
      group,
      intactMesh: mesh,
      hydrantWaterTimer: 0,
      flying: false,
      vx: 0,
      vy: 0,
      vz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      bounces: 0,
      fadeTimer: 0,
      shakeTimer: 0,
      shakeVelX: 0,
      shakeVelZ: 0,
      lastImpactDirX: 0,
      lastImpactDirZ: 1,
    });
  }

  public addTrashBin(id: string, x: number, groundY: number, z: number): void {
    const group = new THREE.Group();
    const h = 0.85;
    const cy = groundY + h * 0.5;
    group.position.set(x, cy, z);

    const body = new THREE.Mesh(this.getCylGeo(0.32, 0.28, h, 8), this.getTintMat(0x284e3d, 0.72));
    body.castShadow = true;
    group.add(body);
    const rim = new THREE.Mesh(this.getCylGeo(0.34, 0.34, 0.08, 8), this.darkMetalMat);
    rim.position.y = h * 0.45;
    group.add(rim);
    this.rootGroup.add(group);

    const collider = this.physics.addStaticCylinder({
      id,
      centerX: x,
      centerY: cy,
      centerZ: z,
      radius: 0.34,
      halfHeight: h * 0.5,
      surface: 'PROP',
    });

    this.registerInteractable({
      id,
      kind: 'trash_bin',
      material: 'metal',
      x,
      y: cy,
      z,
      groundY,
      hp: 30,
      maxHp: 30,
      cracked: false,
      destroyed: false,
      explosive: false,
      flyOnBreak: true,
      breakMomentum: 3.2,
      plowLoss: 0.03,
      collider,
      group,
      hydrantWaterTimer: 0,
      flying: false,
      vx: 0,
      vy: 0,
      vz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      bounces: 0,
      fadeTimer: 0,
      shakeTimer: 0,
      shakeVelX: 0,
      shakeVelZ: 0,
      lastImpactDirX: 0,
      lastImpactDirZ: 1,
    });
  }

  public addRoadSign(id: string, x: number, groundY: number, z: number, yaw: number, signColor: number): void {
    const group = new THREE.Group();
    const h = 2.8;
    const cy = groundY + h * 0.5;
    group.position.set(x, cy, z);
    group.rotation.y = yaw;

    const post = new THREE.Mesh(this.getCylGeo(0.06, 0.08, 2.7, 6), this.darkMetalMat);
    group.add(post);
    const panel = new THREE.Mesh(this.getBoxGeo(1.6, 0.75, 0.1), this.getTintMat(signColor, 0.5));
    panel.position.y = 1.2;
    group.add(panel);
    this.rootGroup.add(group);

    const collider = this.physics.addStaticCylinder({
      id,
      centerX: x,
      centerY: cy,
      centerZ: z,
      radius: 0.18,
      halfHeight: 1.35,
      surface: 'PROP',
    });

    this.registerInteractable({
      id,
      kind: 'road_sign',
      material: 'metal',
      x,
      y: cy,
      z,
      groundY,
      hp: 32,
      maxHp: 32,
      cracked: false,
      destroyed: false,
      explosive: false,
      flyOnBreak: true,
      breakMomentum: 3.4,
      plowLoss: 0.03,
      collider,
      group,
      hydrantWaterTimer: 0,
      flying: false,
      vx: 0,
      vy: 0,
      vz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      bounces: 0,
      fadeTimer: 0,
      shakeTimer: 0,
      shakeVelX: 0,
      shakeVelZ: 0,
      lastImpactDirX: 0,
      lastImpactDirZ: 1,
    });
  }

  public addFireHydrant(id: string, x: number, groundY: number, z: number): void {
    const group = new THREE.Group();
    const h = 0.78;
    const cy = groundY + h * 0.5;
    group.position.set(x, cy, z);

    const body = new THREE.Mesh(this.getCylGeo(0.16, 0.19, 0.72, 8), this.getTintMat(0xc92c24, 0.45));
    body.castShadow = true;
    group.add(body);
    const cap = new THREE.Mesh(this.getCylGeo(0.1, 0.18, 0.16, 8), this.darkMetalMat);
    cap.position.y = 0.42;
    group.add(cap);
    this.rootGroup.add(group);

    const collider = this.physics.addStaticCylinder({
      id,
      centerX: x,
      centerY: cy,
      centerZ: z,
      radius: 0.24,
      halfHeight: 0.4,
      surface: 'PROP',
    });

    this.registerInteractable({
      id,
      kind: 'hydrant',
      material: 'metal',
      x,
      y: cy,
      z,
      groundY,
      hp: 45,
      maxHp: 45,
      cracked: false,
      destroyed: false,
      explosive: false,
      flyOnBreak: true,
      breakMomentum: 5.0,
      plowLoss: 0.04,
      collider,
      group,
      hydrantWaterTimer: 0,
      flying: false,
      vx: 0,
      vy: 0,
      vz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      bounces: 0,
      fadeTimer: 0,
      shakeTimer: 0,
      shakeVelX: 0,
      shakeVelZ: 0,
      lastImpactDirX: 0,
      lastImpactDirZ: 1,
    });
  }

  public addBench(id: string, x: number, groundY: number, z: number, yaw: number): void {
    const group = new THREE.Group();
    const cy = groundY + 0.45;
    group.position.set(x, cy, z);
    group.rotation.y = yaw;

    const seat = new THREE.Mesh(this.getBoxGeo(2.2, 0.14, 0.65), this.crateMat);
    seat.position.set(0, 0.03, 0);
    seat.castShadow = true;
    group.add(seat);
    const back = new THREE.Mesh(this.getBoxGeo(2.2, 0.55, 0.12), this.crateMat);
    back.position.set(0, 0.37, -0.26);
    back.castShadow = true;
    group.add(back);
    for (const lx of [-0.9, 0.9]) {
      const leg = new THREE.Mesh(this.getBoxGeo(0.14, 0.48, 0.58), this.darkMetalMat);
      leg.position.set(lx, -0.21, 0);
      group.add(leg);
    }
    this.rootGroup.add(group);

    const isRotated = Math.abs(Math.sin(yaw)) > 0.7;
    const collider = this.physics.addStaticBox({
      id,
      centerX: x,
      centerY: cy,
      centerZ: z,
      halfX: isRotated ? 0.36 : 1.12,
      halfY: 0.45,
      halfZ: isRotated ? 1.12 : 0.36,
      surface: 'PROP',
    });

    this.registerInteractable({
      id,
      kind: 'bench',
      material: 'wood',
      x,
      y: cy,
      z,
      groundY,
      hp: 58,
      maxHp: 58,
      cracked: false,
      destroyed: false,
      explosive: false,
      flyOnBreak: true,
      breakMomentum: 7.5,
      plowLoss: 0.06,
      collider,
      group,
      hydrantWaterTimer: 0,
      flying: false,
      vx: 0,
      vy: 0,
      vz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      bounces: 0,
      fadeTimer: 0,
      shakeTimer: 0,
      shakeVelX: 0,
      shakeVelZ: 0,
      lastImpactDirX: 0,
      lastImpactDirZ: 1,
    });
  }

  public addFuelBarrel(id: string, x: number, groundY: number, z: number): void {
    const group = new THREE.Group();
    const h = 1.05;
    const cy = groundY + h * 0.5;
    group.position.set(x, cy, z);

    const barrel = new THREE.Mesh(this.getCylGeo(0.36, 0.36, h, 10), this.redDrumMat);
    barrel.castShadow = true;
    group.add(barrel);
    const band = new THREE.Mesh(this.getCylGeo(0.375, 0.375, 0.14, 10), this.getTintMat(0xf0b238, 0.5));
    band.position.y = 0.05;
    group.add(band);
    this.rootGroup.add(group);

    const collider = this.physics.addStaticCylinder({
      id,
      centerX: x,
      centerY: cy,
      centerZ: z,
      radius: 0.38,
      halfHeight: h * 0.5,
      surface: 'PROP',
    });

    this.registerInteractable({
      id,
      kind: 'fuel_barrel',
      material: 'metal',
      x,
      y: cy,
      z,
      groundY,
      hp: 34,
      maxHp: 34,
      cracked: false,
      destroyed: false,
      explosive: true,
      flyOnBreak: false,
      breakMomentum: 5.5,
      plowLoss: 0.05,
      collider,
      group,
      hydrantWaterTimer: 0,
      flying: false,
      vx: 0,
      vy: 0,
      vz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      bounces: 0,
      fadeTimer: 0,
      shakeTimer: 0,
      shakeVelX: 0,
      shakeVelZ: 0,
      lastImpactDirX: 0,
      lastImpactDirZ: 1,
    });
  }

  public addGasPump(id: string, x: number, groundY: number, z: number): void {
    const group = new THREE.Group();
    const h = 1.55;
    const cy = groundY + h * 0.5;
    group.position.set(x, cy, z);

    const body = new THREE.Mesh(this.getBoxGeo(1.1, h, 0.85), this.getTintMat(0xd93829, 0.5));
    body.castShadow = true;
    group.add(body);
    const screen = new THREE.Mesh(this.getBoxGeo(0.75, 0.45, 0.88), this.getTintMat(0x222933, 0.3));
    screen.position.y = 0.25;
    group.add(screen);
    this.rootGroup.add(group);

    const collider = this.physics.addStaticBox({
      id,
      centerX: x,
      centerY: cy,
      centerZ: z,
      halfX: 0.55,
      halfY: h * 0.5,
      halfZ: 0.43,
      surface: 'PROP',
    });

    this.registerInteractable({
      id,
      kind: 'gas_pump',
      material: 'metal',
      x,
      y: cy,
      z,
      groundY,
      hp: 48,
      maxHp: 48,
      cracked: false,
      destroyed: false,
      explosive: true,
      flyOnBreak: false,
      breakMomentum: 7.5,
      plowLoss: 0.08,
      collider,
      group,
      hydrantWaterTimer: 0,
      flying: false,
      vx: 0,
      vy: 0,
      vz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      bounces: 0,
      fadeTimer: 0,
      shakeTimer: 0,
      shakeVelX: 0,
      shakeVelZ: 0,
      lastImpactDirX: 0,
      lastImpactDirZ: 1,
    });
  }

  public addDestructibleDoor(
    id: string,
    x: number,
    groundY: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color = 0x5c3c26,
  ): void {
    const group = new THREE.Group();
    const cy = groundY + h * 0.5;
    group.position.set(x, cy, z);

    const panel = new THREE.Mesh(this.getBoxGeo(w, h, d), this.getTintMat(color, 0.78));
    panel.castShadow = true;
    group.add(panel);
    const handle = new THREE.Mesh(this.getBoxGeo(w >= d ? 0.16 : w + 0.08, 0.08, w >= d ? d + 0.08 : 0.16), this.getTintMat(0xd4b252, 0.3, 0.8));
    handle.position.set(w >= d ? w * 0.34 : 0, -0.08, w >= d ? 0 : d * 0.34);
    group.add(handle);
    this.rootGroup.add(group);

    const collider = this.physics.addStaticBox({
      id,
      centerX: x,
      centerY: cy,
      centerZ: z,
      halfX: Math.max(0.14, w * 0.5),
      halfY: h * 0.5,
      halfZ: Math.max(0.14, d * 0.5),
      surface: 'PROP',
    });

    this.registerInteractable({
      id,
      kind: 'door',
      material: 'wood',
      x,
      y: cy,
      z,
      groundY,
      hp: 45,
      maxHp: 45,
      cracked: false,
      destroyed: false,
      explosive: false,
      flyOnBreak: true,
      breakMomentum: 5.0,
      plowLoss: 0.05,
      collider,
      group,
      hydrantWaterTimer: 0,
      flying: false,
      vx: 0,
      vy: 0,
      vz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      bounces: 0,
      fadeTimer: 0,
      shakeTimer: 0,
      shakeVelX: 0,
      shakeVelZ: 0,
      lastImpactDirX: 0,
      lastImpactDirZ: 1,
    });
  }

  private handleImpact(e: DestructibleEntity, payload: WorldImpactPayload): WorldImpactOutcome {
    if (e.destroyed) {
      return {
        handled: false,
        material: e.material,
        broken: true,
        cracked: true,
        plowThrough: true,
        momentumLossRatio: 0,
      };
    }

    const vehicleMomentum =
      payload.source === 'vehicle_impact'
        ? payload.impulse * (payload.vehicleMassFactor ?? 1.0)
        : 0;
    const forceBreakByCar =
      payload.source === 'vehicle_impact' && vehicleMomentum >= e.breakMomentum;

    const effectiveDmg = forceBreakByCar ? e.maxHp + 10 : payload.damage;
    e.hp = Math.max(0, e.hp - effectiveDmg);
    e.lastImpactDirX = payload.dirX;
    e.lastImpactDirZ = payload.dirZ;

    // Crack glass/prop if damaged below threshold without full break
    if (e.hp > 0) {
      if (e.kind === 'glass_window' && !e.cracked && e.hp <= e.maxHp * 0.72) {
        e.cracked = true;
        if (e.intactMesh) e.intactMesh.visible = false;
        if (e.crackedOverlay) e.crackedOverlay.visible = true;
        this.audio.playGlassCrack();
        this.effects.spawnGlassShatter(payload.pointX, payload.pointY, payload.pointZ, payload.dirX, payload.dirZ, 4, e.groundY);
      } else {
        e.shakeTimer = 0.25;
        e.shakeVelX = payload.dirX * 3.5;
        e.shakeVelZ = payload.dirZ * 3.5;
        if (!this.shakingQueue.includes(e)) this.shakingQueue.push(e);
        this.effects.spawnMaterialImpact(
          e.material,
          payload.pointX,
          payload.pointY,
          payload.pointZ,
          payload.dirX,
          payload.dirY,
          payload.dirZ,
          0.7,
          e.groundY,
        );
        if (e.material === 'metal') this.audio.playMetalHit(0.5);
        else if (e.material === 'wood') this.audio.playWoodBreak();
      }
      return {
        handled: true,
        material: e.material,
        broken: false,
        cracked: e.cracked,
        plowThrough: false,
        momentumLossRatio: 0,
      };
    }

    // Destruction triggered!
    e.destroyed = true;
    this.interaction.destructibleBrokenCount++;

    if (e.collider) {
      this.interaction.unregisterCollider(e.collider.handle);
      this.physics.removeStaticCollider(e.collider);
      e.collider = null;
    }

    if (e.kind === 'glass_window') {
      this.interaction.glassBrokenCount++;
      if (e.intactMesh) e.intactMesh.visible = false;
      if (e.crackedOverlay) e.crackedOverlay.visible = false;
      if (e.brokenFrameGroup) e.brokenFrameGroup.visible = true;
      this.audio.playGlassShatter();
      this.effects.spawnGlassShatter(
        e.x,
        e.y,
        e.z,
        payload.dirX,
        payload.dirZ,
        14,
        e.groundY,
      );
    } else if (e.explosive) {
      e.group.visible = false;
      this.interaction.triggerExplosion({
        x: e.x,
        y: e.y,
        z: e.z,
        radius: e.kind === 'gas_pump' ? 11.5 : 8.5,
        maxDamage: e.kind === 'gas_pump' ? 125 : 95,
        maxImpulse: e.kind === 'gas_pump' ? 16 : 13,
        attackerIsPlayer: payload.attackerIsPlayer,
      });
    } else if (e.flyOnBreak) {
      e.flying = true;
      e.bounces = 0;
      e.fadeTimer = 6.5;
      const launchSpd = Math.min(14, Math.max(4.5, payload.impulse * 0.72));
      e.vx = payload.dirX * launchSpd + (Math.random() - 0.5) * 2.2;
      e.vy = Math.min(7.5, 2.8 + launchSpd * 0.35);
      e.vz = payload.dirZ * launchSpd + (Math.random() - 0.5) * 2.2;
      e.vrx = (Math.random() - 0.5) * 9;
      e.vry = (Math.random() - 0.5) * 7;
      e.vrz = (Math.random() - 0.5) * 9;
      this.flyingQueue.push(e);

      if (e.kind === 'hydrant') {
        e.hydrantWaterTimer = 2.6;
        this.gushingQueue.push(e);
      }
      if (e.material === 'metal') this.audio.playMetalHit(0.9);
      else this.audio.playWoodBreak();

      this.effects.spawnMaterialImpact(
        e.material,
        e.x,
        e.y,
        e.z,
        payload.dirX,
        0.5,
        payload.dirZ,
        1.1,
        e.groundY,
      );
    } else {
      // Crates / fence panels break into splintered debris chunks & disappear cleanly
      if (e.intactMesh) e.intactMesh.visible = false;
      else e.group.visible = false;
      this.audio.playWoodBreak();
      this.effects.spawnMaterialImpact(
        e.material,
        e.x,
        e.y,
        e.z,
        payload.dirX,
        0.4,
        payload.dirZ,
        1.35,
        e.groundY,
      );
    }

    return {
      handled: true,
      material: e.material,
      broken: true,
      cracked: true,
      plowThrough: forceBreakByCar,
      momentumLossRatio: forceBreakByCar ? e.plowLoss : 0,
    };
  }

  public update(dt: number, playerX: number, playerZ: number): void {
    // 1. Visibility distance culling to keep mobile draw calls fast
    if (!this.exteriorHidden) {
      const visSq = 126 * 126;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (e.destroyed && !e.flying && e.kind !== 'glass_window') {
          e.group.visible = false;
          continue;
        }
        const dx = e.x - playerX;
        const dz = e.z - playerZ;
        e.group.visible = dx * dx + dz * dz <= visSq;
      }
    }

    // 2. Active shake wobbles
    for (let i = this.shakingQueue.length - 1; i >= 0; i--) {
      const e = this.shakingQueue[i];
      if (e.destroyed || e.shakeTimer <= 0) {
        if (!e.flying) e.group.rotation.x = 0;
        if (!e.flying) e.group.rotation.z = 0;
        this.shakingQueue.splice(i, 1);
        continue;
      }
      e.shakeTimer -= dt;
      const w = Math.sin(e.shakeTimer * 42) * e.shakeTimer * 0.35;
      e.group.rotation.x = e.shakeVelZ * w * 0.08;
      e.group.rotation.z = -e.shakeVelX * w * 0.08;
    }

    // 3. Flying knocked-loose props (signs, bins, benches, doors, hydrants) + secondary NPC impact
    for (let i = this.flyingQueue.length - 1; i >= 0; i--) {
      const e = this.flyingQueue[i];
      e.fadeTimer -= dt;
      if (e.fadeTimer <= 0) {
        e.flying = false;
        e.group.visible = false;
        this.flyingQueue.splice(i, 1);
        continue;
      }
      e.vy -= 22 * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z += e.vz * dt;
      e.group.position.set(e.x, e.y, e.z);
      e.group.rotation.x += e.vrx * dt;
      e.group.rotation.y += e.vry * dt;
      e.group.rotation.z += e.vrz * dt;

      const floorY = Math.max(ROAD_TOP_Y, e.groundY) + 0.25;
      if (e.y <= floorY) {
        e.y = floorY;
        e.group.position.y = e.y;
        if (Math.abs(e.vy) > 1.8 && e.bounces < 3) {
          e.vy = -e.vy * 0.36;
          e.vx *= 0.62;
          e.vz *= 0.62;
          e.vrx *= 0.5;
          e.vrz *= 0.5;
          e.bounces++;
        } else {
          e.vy = 0;
          e.vx *= Math.exp(-5 * dt);
          e.vz *= Math.exp(-5 * dt);
          e.vrx *= 0.8;
          e.vry *= 0.8;
          e.vrz *= 0.8;
        }
      }

      const spd = Math.hypot(e.vx, e.vz);
      if (spd > 3.2 && this.onPropHitNpc) {
        this.onPropHitNpc(e.x, e.y, e.z, e.vx, e.vz, Math.round(spd * 2.2));
      }

      if (e.fadeTimer < 1.2) {
        e.group.scale.setScalar(Math.max(0.01, e.fadeTimer / 1.2));
      }
    }

    // 4. Fire hydrant broken pipe water gush
    for (let i = this.gushingQueue.length - 1; i >= 0; i--) {
      const e = this.gushingQueue[i];
      e.hydrantWaterTimer -= dt;
      if (e.hydrantWaterTimer <= 0) {
        this.gushingQueue.splice(i, 1);
        continue;
      }
      if (Math.random() < dt * 28) {
        const spawnX = e.group.position.x - e.vx * 0;
        void spawnX;
        this.effects.spawnMaterialImpact(
          'water',
          e.groundY === 0 ? e.x : e.x,
          e.groundY + 0.2,
          e.z,
          (Math.random() - 0.5) * 0.3,
          1.2,
          (Math.random() - 0.5) * 0.3,
          0.55,
          e.groundY,
        );
      }
    }
  }

  public getDebugStats(): {
    total: number;
    broken: number;
    glassTotal: number;
    glassBroken: number;
    glassCracked: number;
    flyingCount: number;
    sampleGlassWindows: Array<{ id: string; x: number; y: number; z: number; intact: boolean; cracked: boolean; hasCollider: boolean }>;
    sampleDestroyables: Array<{ id: string; kind: DestructibleKind; x: number; y: number; z: number; destroyed: boolean; hasCollider: boolean }>;
  } {
    let broken = 0;
    let glassTotal = 0;
    let glassBroken = 0;
    let glassCracked = 0;
    const sampleGlassWindows: Array<{ id: string; x: number; y: number; z: number; intact: boolean; cracked: boolean; hasCollider: boolean }> = [];
    const sampleDestroyables: Array<{ id: string; kind: DestructibleKind; x: number; y: number; z: number; destroyed: boolean; hasCollider: boolean }> = [];

    for (const e of this.entities) {
      if (e.destroyed) broken++;
      if (e.kind === 'glass_window') {
        glassTotal++;
        if (e.destroyed) glassBroken++;
        if (e.cracked) glassCracked++;
        if (sampleGlassWindows.length < 24 || Math.hypot(e.x, e.z - 19) < 85) {
          sampleGlassWindows.push({
            id: e.id,
            x: Number(e.x.toFixed(2)),
            y: Number(e.y.toFixed(2)),
            z: Number(e.z.toFixed(2)),
            intact: !e.destroyed,
            cracked: e.cracked,
            hasCollider: e.collider !== null,
          });
        }
      } else if (sampleDestroyables.length < 24 || Math.hypot(e.x, e.z - 19) < 75) {
        sampleDestroyables.push({
          id: e.id,
          kind: e.kind,
          x: Number(e.x.toFixed(2)),
          y: Number(e.y.toFixed(2)),
          z: Number(e.z.toFixed(2)),
          destroyed: e.destroyed,
          hasCollider: e.collider !== null,
        });
      }
    }

    return {
      total: this.entities.length,
      broken,
      glassTotal,
      glassBroken,
      glassCracked,
      flyingCount: this.flyingQueue.length,
      sampleGlassWindows: sampleGlassWindows.slice(0, 28),
      sampleDestroyables: sampleDestroyables.slice(0, 28),
    };
  }

  public dispose(): void {
    this.rootGroup.clear();
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
  }
}
