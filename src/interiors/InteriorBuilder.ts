import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { NPCAppearanceConfig } from '../npcs/NPCTypes.ts';
import { createStoryCharacterAppearance } from '../npcs/NPCVisualProfiles.ts';
import { batchGroupMeshes } from '../world/GeometryBatcher.ts';
import { getBuildingDef, INTERIOR_ORIGIN } from './InteriorCatalog.ts';
import type {
  BuildingEntranceDef,
  InteriorId,
  InteriorInteractableDef,
  InteriorNpcBlueprint,
} from './InteriorTypes.ts';

export interface InteriorBuildResult {
  def: BuildingEntranceDef;
  group: THREE.Group;
  colliders: RAPIER.Collider[];
  interactables: InteriorInteractableDef[];
  npcBlueprints: Array<{ spec: InteriorNpcBlueprint; appearance: NPCAppearanceConfig }>;
  backgroundHex: number;
  ambientSkyHex: number;
  ambientGroundHex: number;
  ambientIntensity: number;
  updateDynamic?: (timeSec: number) => void;
  dispose: () => void;
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function npcProfile(
  id: string,
  name: string,
  opts: Partial<NPCAppearanceConfig> = {},
): NPCAppearanceConfig {
  return {
    id,
    name,
    role: opts.specialId ? 'special' : 'pedestrian',
    personality: 'chill',
    heightScale: 1.0,
    bulkScale: 1.0,
    shoulderScale: 1.0,
    bodyBuild: 'average',
    faceShape: 'oval',
    noseShape: 'straight',
    facialHair: 'none',
    ageAppearance: 'adult',
    irisTone: 'dark_brown',
    hairStyle: 'fade_short',
    hatStyle: 'none',
    topStyle: 'tshirt',
    bottomStyle: 'jeans',
    shoeStyle: 'sneakers',
    glassesStyle: 'none',
    skinColor: 0xc98c63,
    hairColor: 0x1d1a18,
    shirtColor: 0x3b6c94,
    pantsColor: 0x222938,
    shoeColor: 0xe8e5de,
    ...opts,
  };
}

export class InteriorBuilder {
  public static build(id: InteriorId, physics: PhysicsWorld): InteriorBuildResult {
    const def = getBuildingDef(id);
    const group = new THREE.Group();
    group.position.set(INTERIOR_ORIGIN.x, INTERIOR_ORIGIN.y, INTERIOR_ORIGIN.z);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];
    const colliders: RAPIER.Collider[] = [];
    const interactables: InteriorInteractableDef[] = [];
    const staticBatchGroup = new THREE.Group();
    group.add(staticBatchGroup);

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      textures.push(t);
      return t;
    };

    const ox = INTERIOR_ORIGIN.x;
    const oy = INTERIOR_ORIGIN.y;
    const oz = INTERIOR_ORIGIN.z;

    const addBox = (
      localX: number,
      localYBottom: number,
      localZ: number,
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      withCollider = false,
      target: THREE.Group = staticBatchGroup,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      mesh.position.set(localX, localYBottom + h * 0.5, localZ);
      mesh.receiveShadow = true;
      target.add(mesh);
      if (withCollider) {
        colliders.push(
          physics.addStaticBox({
            id: `int-${id}-${colliders.length}`,
            centerX: ox + localX,
            centerY: oy + localYBottom + h * 0.5,
            centerZ: oz + localZ,
            halfX: w * 0.5,
            halfY: h * 0.5,
            halfZ: d * 0.5,
            surface: 'INDOOR',
          }),
        );
      }
      return mesh;
    };

    const addCylinder = (
      localX: number,
      localYBottom: number,
      localZ: number,
      rTop: number,
      rBot: number,
      h: number,
      mat: THREE.Material,
      withCollider = false,
      target: THREE.Group = staticBatchGroup,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rTop, rBot, h, 10)), mat);
      mesh.position.set(localX, localYBottom + h * 0.5, localZ);
      target.add(mesh);
      if (withCollider) {
        colliders.push(
          physics.addStaticCylinder({
            id: `intc-${id}-${colliders.length}`,
            centerX: ox + localX,
            centerY: oy + localYBottom + h * 0.5,
            centerZ: oz + localZ,
            radius: Math.max(rTop, rBot),
            halfHeight: h * 0.5,
            surface: 'INDOOR',
          }),
        );
      }
      return mesh;
    };

    const addSignPanel = (
      localX: number,
      localY: number,
      localZ: number,
      rotY: number,
      w: number,
      h: number,
      bgHex: string,
      borderHex: string,
      line1: string,
      line2 = '',
    ) => {
      const tex = trackTex(
        makeCanvasTex(640, 192, (ctx) => {
          ctx.fillStyle = bgHex;
          ctx.fillRect(0, 0, 640, 192);
          ctx.strokeStyle = borderHex;
          ctx.lineWidth = 10;
          ctx.strokeRect(10, 10, 620, 172);
          ctx.fillStyle = borderHex;
          ctx.font = 'bold 40px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(line1, 320, line2 ? 72 : 96, 580);
          if (line2) {
            ctx.fillStyle = '#eef3fc';
            ctx.font = '600 22px system-ui, sans-serif';
            ctx.fillText(line2, 320, 132, 580);
          }
        }),
      );
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          map: tex,
          emissive: 0xffffff,
          emissiveMap: tex,
          emissiveIntensity: 0.65,
          roughness: 0.35,
        }),
      );
      const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, 0.12)), mat);
      mesh.position.set(localX, localY, localZ);
      mesh.rotation.y = rotY;
      group.add(mesh);
    };

    const buildRoomShell = (
      floorMat: THREE.Material,
      wallMat: THREE.Material,
      ceilingMat: THREE.Material,
      trimMat: THREE.Material,
      accentColor: number,
    ) => {
      const { roomW: W, roomD: D, roomH: H } = def;
      // Floor + thick slab underneath so physics ground rays never slip through
      addBox(0, -0.5, 0, W + 1.2, 0.5, D + 1.2, floorMat, true);
      // Ceiling slab (sits above roomH so ThirdPersonCamera stays under ceiling comfortably)
      addBox(0, H, 0, W + 1.0, 0.4, D + 1.0, ceilingMat, true);
      // Walls + baseboards
      const wallT = 0.45;
      addBox(-W * 0.5 - wallT * 0.5, 0, 0, wallT, H, D + 0.8, wallMat, true);
      addBox(W * 0.5 + wallT * 0.5, 0, 0, wallT, H, D + 0.8, wallMat, true);
      addBox(0, 0, -D * 0.5 - wallT * 0.5, W + 0.8, H, wallT, wallMat, true);
      addBox(0, 0, D * 0.5 + wallT * 0.5, W + 0.8, H, wallT, wallMat, true);

      // Baseboard trim
      addBox(-W * 0.5 + 0.04, 0, 0, 0.08, 0.22, D, trimMat);
      addBox(W * 0.5 - 0.04, 0, 0, 0.08, 0.22, D, trimMat);
      addBox(0, 0, -D * 0.5 + 0.04, W, 0.22, 0.08, trimMat);

      // Exit doorway on South wall (+Z) + glowing emerald threshold mat
      const exitZ = D * 0.5 - 0.12;
      const doorFrameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x202733, roughness: 0.45, metalness: 0.35 }));
      const exitSignMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x52ffaa,
          emissive: 0x1ee678,
          emissiveIntensity: 0.95,
          roughness: 0.25,
        }),
      );
      const doorGlassMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x1c3245,
          emissive: accentColor,
          emissiveIntensity: 0.24,
          roughness: 0.18,
          metalness: 0.4,
        }),
      );
      addBox(-1.15, 0, exitZ, 0.18, 2.75, 0.22, doorFrameMat);
      addBox(1.15, 0, exitZ, 0.18, 2.75, 0.22, doorFrameMat);
      addBox(0, 2.72, exitZ, 2.48, 0.24, 0.26, doorFrameMat);
      addBox(0, 0, exitZ, 2.1, 2.68, 0.1, doorGlassMat);
      addBox(0, 3.04, exitZ - 0.06, 1.35, 0.32, 0.12, exitSignMat, false, group);
      addBox(0, 0.005, exitZ - 0.65, 2.0, 0.02, 1.0, exitSignMat, false, group);

      interactables.push({
        id: `${id}-exit`,
        label: 'Exit to Jelly City',
        promptAction: 'exit to Street',
        kind: 'exit_door',
        localX: 0,
        localY: 0,
        localZ: exitZ - 0.75,
        radius: 2.35,
      });
    };

    const darkMetalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x252b34, roughness: 0.4, metalness: 0.6 }));
    const warmWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7a5136, roughness: 0.76 }));
    const creamCounterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6dfd1, roughness: 0.65 }));
    const mirrorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xbcd0e2, roughness: 0.08, metalness: 0.92 }));

    const npcBlueprints: Array<{ spec: InteriorNpcBlueprint; appearance: NPCAppearanceConfig }> = [];
    let backgroundHex = 0x141822;
    let ambientSkyHex = 0xf4f0e6;
    let ambientGroundHex = 0x524c48;
    let ambientIntensity = 1.2;
    let updateDynamic: ((t: number) => void) | undefined;

    if (id === 'jelly_mart') {
      backgroundHex = 0x16221c;
      ambientSkyHex = 0xf8fffb;
      ambientGroundHex = 0x627368;
      ambientIntensity = 1.35;

      const checkerTex = trackTex(
        makeCanvasTex(
          128,
          128,
          (ctx) => {
            ctx.fillStyle = '#dfe6de';
            ctx.fillRect(0, 0, 128, 128);
            ctx.fillStyle = '#c5d1c6';
            ctx.fillRect(0, 0, 64, 64);
            ctx.fillRect(64, 64, 64, 64);
          },
          7,
          6,
        ),
      );
      const floorMat = trackMat(new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.68 }));
      const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9e1d8, roughness: 0.85 }));
      const ceilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2cbc4, roughness: 0.9 }));
      const trimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2c7852, roughness: 0.55 }));
      buildRoomShell(floorMat, wallMat, ceilMat, trimMat, 0x35d68a);

      // Ceiling fluorescent light panels
      const fluorMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe6fff2, emissiveIntensity: 0.85 }),
      );
      for (const lx of [-3.5, 3.5]) {
        for (const lz of [-2.4, 2.2]) {
          addBox(lx, def.roomH - 0.14, lz, 2.6, 0.08, 0.7, fluorMat, false, group);
        }
      }

      // 2 stocked convenience aisles (west/center) with colorful product cartons
      const aisleColors = [0xd94838, 0x3288d9, 0xf2b738, 0x45b864];
      for (const [ax, az] of [
        [-3.4, -1.6],
        [-3.4, 1.5],
      ]) {
        addBox(ax, 0, az, 3.4, 1.85, 0.78, trimMat, true);
        addBox(ax, 1.85, az, 3.45, 0.12, 0.84, creamCounterMat);
        for (let b = 0; b < 4; b++) {
          const boxMat = trackMat(new THREE.MeshStandardMaterial({ color: aisleColors[(b + (az > 0 ? 2 : 0)) % 4], roughness: 0.55 }));
          addBox(ax - 1.15 + b * 0.75, 1.05, az - 0.42, 0.45, 0.34, 0.18, boxMat);
          addBox(ax - 1.15 + b * 0.75, 1.48, az + 0.42, 0.45, 0.3, 0.18, boxMat);
        }
      }

      // Back refrigerated drinks wall (-Z)
      const coolerGlow = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x99f2ff, emissive: 0x2fd9ff, emissiveIntensity: 0.45, roughness: 0.25 }),
      );
      addBox(-2.2, 0, -def.roomD * 0.5 + 0.55, 6.2, 2.4, 0.8, darkMetalMat, true);
      addBox(-2.2, 0.45, -def.roomD * 0.5 + 0.96, 5.7, 1.65, 0.08, coolerGlow, false, group);
      addSignPanel(-2.2, 2.85, -def.roomD * 0.5 + 0.2, 0, 5.2, 0.75, '#0f231b', '#35d68a', '24/7 JELLY MART', 'SNACKS • DRINKS • MEDKIT');

      // Checkout counter on East side + register + ATM + Vending Machine
      addBox(3.7, 0, -2.2, 3.6, 1.08, 1.1, trimMat, true);
      addBox(3.7, 1.08, -2.2, 3.7, 0.1, 1.2, creamCounterMat);
      addBox(2.9, 1.18, -2.2, 0.55, 0.38, 0.48, darkMetalMat);

      const vendBody = trackMat(new THREE.MeshStandardMaterial({ color: 0x2578ba, roughness: 0.45 }));
      addBox(5.5, 0, 3.4, 1.1, 2.05, 0.85, vendBody, true);
      addBox(4.92, 0.55, 3.4, 0.08, 1.1, 0.72, coolerGlow, false, group);

      const pt = new THREE.PointLight(0xeefcf5, 1.6, 22, 1.4);
      pt.position.set(0, def.roomH - 0.6, 0);
      group.add(pt);

      interactables.push(
        {
          id: 'mart-checkout',
          label: '24/7 Jelly Mart Counter',
          promptAction: 'browse Store Counter',
          kind: 'shop',
          shopVenueId: 'jelly_mart',
          localX: 3.4,
          localY: 0,
          localZ: -0.75,
          radius: 2.3,
        },
        {
          id: 'mart-vending',
          label: 'Chilled Soda Machine ($5)',
          promptAction: 'buy Cold Soda ($5)',
          kind: 'vending',
          localX: 4.35,
          localY: 0,
          localZ: 3.4,
          radius: 2.0,
        },
      );

      npcBlueprints.push(
        {
          spec: {
            id: 'int-mart-clerk',
            name: 'Sammy',
            roleLabel: 'Store Clerk',
            localX: 3.7,
            localY: 0,
            localZ: -3.55,
            yaw: Math.PI,
            behavior: 'tending',
            behaviorState: 'TendingCounter',
            lines: [
              'Welcome to 24/7 Jelly Mart! Cold Jelly Fizz and First-Aid Kits restocked this morning.',
              'Grab whatever keeps you moving—step right up to the counter when you are ready to pay.',
            ],
            seedOffset: 1.2,
          },
          appearance: npcProfile('int-mart-clerk', 'Sammy', {
            hairStyle: 'fade_short',
            shirtColor: 0x2f8a57,
            topStyle: 'tshirt',
            beltColor: 0x1e2228,
            facialHair: 'stubble',
          }),
        },
        {
          spec: {
            id: 'int-mart-shopper',
            name: 'Kendra',
            roleLabel: 'Late Shopper',
            localX: -1.1,
            localY: 0,
            localZ: -0.1,
            yaw: -Math.PI * 0.4,
            behavior: 'browsing',
            behaviorState: 'Idle',
            lines: [
              'Honestly the Salt-Rush Chips here carried me through two night shifts.',
              'Watch your pockets around Neon Quarter, these aisles stay calmer.',
            ],
            seedOffset: 3.7,
          },
          appearance: npcProfile('int-mart-shopper', 'Kendra', {
            bodyBuild: 'slim',
            topStyle: 'hoodie',
            shirtColor: 0xb64a46,
            hairStyle: 'high_ponytail',
            skinColor: 0x8d5738,
          }),
        },
      );
    } else if (id === 'harborview_bistro') {
      backgroundHex = 0x211815;
      ambientSkyHex = 0xfff0d9;
      ambientGroundHex = 0x6b5040;
      ambientIntensity = 1.25;

      const dinerTex = trackTex(
        makeCanvasTex(
          128,
          128,
          (ctx) => {
            ctx.fillStyle = '#efe6d5';
            ctx.fillRect(0, 0, 128, 128);
            ctx.fillStyle = '#2d323a';
            ctx.fillRect(0, 0, 64, 64);
            ctx.fillRect(64, 64, 64, 64);
          },
          8,
          7,
        ),
      );
      const floorMat = trackMat(new THREE.MeshStandardMaterial({ map: dinerTex, roughness: 0.6 }));
      const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6cbb1, roughness: 0.84 }));
      const ceilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x45352d, roughness: 0.9 }));
      const tealVinylMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f8e94, roughness: 0.45 }));
      const accentRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc94234, roughness: 0.55 }));
      buildRoomShell(floorMat, wallMat, ceilMat, accentRedMat, 0xff6b42);

      // Main diner service counter (North) + pastry dome + 3 stools
      addBox(0, 0, -3.9, 9.2, 1.06, 1.0, accentRedMat, true);
      addBox(0, 1.06, -3.9, 9.4, 0.1, 1.15, creamCounterMat);
      addSignPanel(0, 3.0, -def.roomD * 0.5 + 0.18, 0, 6.2, 0.9, '#241412', '#ff8b4f', 'HARBORVIEW BISTRO', 'TACOS $18 • DELUXE COMBO $28 • ESPRESSO $10');

      for (const sx of [-2.8, 0, 2.8]) {
        addCylinder(sx, 0, -2.55, 0.26, 0.3, 0.65, darkMetalMat, false);
        addCylinder(sx, 0.65, -2.55, 0.34, 0.34, 0.12, tealVinylMat, false);
      }

      // 2 retro booths on West wall (split seat cushion + backrest so NPCs sit cleanly) + 1 dining table on East
      for (const [bx, bz] of [
        [-5.4, -0.4],
        [-5.4, 3.1],
      ]) {
        // North bench (facing +Z toward table)
        addBox(bx, 0, bz - 1.05, 2.8, 0.48, 0.56, tealVinylMat, true);
        addBox(bx, 0.48, bz - 1.24, 2.8, 0.58, 0.18, tealVinylMat, true);
        // South bench (facing -Z toward table)
        addBox(bx, 0, bz + 1.05, 2.8, 0.48, 0.56, tealVinylMat, true);
        addBox(bx, 0.48, bz + 1.24, 2.8, 0.58, 0.18, tealVinylMat, true);
        addBox(bx, 0, bz, 2.5, 0.78, 1.0, warmWoodMat, true);
      }
      addCylinder(4.6, 0, 1.2, 0.9, 0.9, 0.78, creamCounterMat, true);
      addCylinder(4.6, 0, -0.1, 0.32, 0.32, 0.55, tealVinylMat, true);

      // Warm pendant fixtures
      const bulbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffe4b2, emissive: 0xffb24c, emissiveIntensity: 0.9 }));
      for (const lx of [-3.6, 0, 3.6]) {
        addBox(lx, def.roomH - 0.5, -1.2, 0.42, 0.35, 0.42, bulbMat, false, group);
      }

      const pt1 = new THREE.PointLight(0xffcb8a, 1.8, 22, 1.3);
      pt1.position.set(0, def.roomH - 0.7, -1.5);
      const pt2 = new THREE.PointLight(0xffe0b2, 1.1, 18, 1.4);
      pt2.position.set(-4.5, def.roomH - 0.8, 2.5);
      group.add(pt1, pt2);

      interactables.push(
        {
          id: 'diner-counter',
          label: 'Harborview Order Counter',
          promptAction: 'order Food & Drinks',
          kind: 'shop',
          shopVenueId: 'harborview_bistro',
          localX: 0,
          localY: 0,
          localZ: -2.55,
          radius: 2.8,
        },
        {
          id: 'diner-booth',
          label: 'Harborview Diner Booth',
          promptAction: 'sit at Booth',
          kind: 'sit',
          localX: -5.4,
          localY: 0,
          localZ: 2.05,
          seatYaw: 0,
          radius: 2.3,
        },
      );

      npcBlueprints.push(
        {
          spec: {
            id: 'int-diner-chef',
            name: 'Tasha',
            roleLabel: 'Diner Manager',
            localX: 0.2,
            localY: 0,
            localZ: -5.2,
            yaw: Math.PI,
            behavior: 'tending',
            behaviorState: 'TendingCounter',
            lines: [
              'Grill is sizzling hot! Grab a Harborview Combo or Taco Plate to get back to top shape.',
              'Best espresso tonic on the coast—step up anytime your health dips.',
            ],
            seedOffset: 2.4,
          },
          appearance: npcProfile('int-diner-chef', 'Tasha', {
            hairStyle: 'top_bun',
            topStyle: 'dress_shirt',
            shirtColor: 0xf4f0e8,
            tieColor: 0xc94234,
            skinColor: 0x8e563a,
          }),
        },
        {
          spec: {
            id: 'int-diner-patron-1',
            name: 'Arthur',
            roleLabel: 'Diner Guest',
            localX: -5.4,
            localY: 0.48,
            localZ: -1.45,
            yaw: 0,
            behavior: 'sitting',
            behaviorState: 'Sitting',
            lines: [
              'Came here after closing downtown—the smash burgers never miss.',
              'If you are heading out to Neon Quarter later, better eat first.',
            ],
            seedOffset: 4.1,
          },
          appearance: npcProfile('int-diner-patron-1', 'Arthur', {
            topStyle: 'dress_shirt',
            shirtColor: 0xdce2ea,
            tieColor: 0x2f5f8f,
            hairStyle: 'side_part',
            glassesStyle: 'reading',
            ageAppearance: 'mature',
          }),
        },
        {
          spec: {
            id: 'int-diner-patron-2',
            name: 'Bree',
            roleLabel: 'Diner Guest',
            localX: 4.6,
            localY: 0.56,
            localZ: -0.1,
            yaw: 0,
            behavior: 'sitting',
            behaviorState: 'Sitting',
            lines: [
              'Quiet booth, hot tacos, zero chaos—best spot north of the park.',
            ],
            seedOffset: 6.3,
          },
          appearance: npcProfile('int-diner-patron-2', 'Bree', {
            bodyBuild: 'slim',
            topStyle: 'jacket_open',
            jacketColor: 0x2e6478,
            shirtColor: 0xf0ece4,
            hairStyle: 'bob_cut',
          }),
        },
        {
          spec: {
            id: 'int-story-rafi',
            name: 'Rafi',
            roleLabel: 'Harborview Broker',
            localX: -5.4,
            localY: 0.48,
            localZ: 4.15,
            yaw: Math.PI,
            behavior: 'sitting',
            behaviorState: 'Sitting',
            requiresMissionActive: 'm6_cold_coffee',
            lines: [
              'Please keep your voice down—Victor has ears all over the commercial strip.',
            ],
            seedOffset: 8.8,
          },
          appearance: {
            ...createStoryCharacterAppearance('rafi'),
            id: 'int-story-rafi',
          },
        },
      );
    } else if (id === 'club_mirage') {
      backgroundHex = 0x160c24;
      ambientSkyHex = 0xe4b8ff;
      ambientGroundHex = 0x4b266b;
      ambientIntensity = 1.25;

      const clubFloorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d1c2e, roughness: 0.26, metalness: 0.35 }));
      const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2d1f44, roughness: 0.68 }));
      const ceilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x181028, roughness: 0.85 }));
      const neonTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xff3e9d, emissive: 0xff2b8e, emissiveIntensity: 0.9 }));
      const neonCyanMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x70f8ff, emissive: 0x23e6ff, emissiveIntensity: 0.9 }));
      buildRoomShell(clubFloorMat, wallMat, ceilMat, neonTrimMat, 0xff3e9d);
      // Neon perimeter cove strips so club walls read clearly around dance floor & lounges
      addBox(-def.roomW * 0.5 + 0.08, 2.75, 0, 0.1, 0.12, def.roomD - 1.2, neonCyanMat);
      addBox(def.roomW * 0.5 - 0.08, 2.75, 0, 0.1, 0.12, def.roomD - 1.2, neonTrimMat);

      // Animated illuminated checkerboard dancefloor
      const tileMatA = trackMat(new THREE.MeshStandardMaterial({ color: 0xff4ea6, emissive: 0xff2b8e, emissiveIntensity: 0.75, roughness: 0.25 }));
      const tileMatB = trackMat(new THREE.MeshStandardMaterial({ color: 0x4ef4ff, emissive: 0x23e6ff, emissiveIntensity: 0.75, roughness: 0.25 }));
      for (let gx = -2; gx <= 2; gx++) {
        for (let gz = -2; gz <= 2; gz++) {
          const tile = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.38, 0.08, 1.38)), (gx + gz) % 2 === 0 ? tileMatA : tileMatB);
          tile.position.set(gx * 1.48, 0.04, gz * 1.48 + 0.5);
          group.add(tile);
        }
      }

      // Elevated North DJ Booth & Speaker Stacks
      addBox(0, 0, -def.roomD * 0.5 + 1.5, 6.2, 1.1, 2.2, darkMetalMat, true);
      addBox(0, 1.1, -def.roomD * 0.5 + 1.5, 6.3, 0.12, 2.3, neonCyanMat, false, group);
      addBox(-3.9, 0, -def.roomD * 0.5 + 1.4, 1.2, 2.8, 1.4, darkMetalMat, true);
      addBox(3.9, 0, -def.roomD * 0.5 + 1.4, 1.2, 2.8, 1.4, darkMetalMat, true);
      addSignPanel(0, 3.25, -def.roomD * 0.5 + 0.2, 0, 7.6, 1.05, '#170a24', '#ff3e9d', 'CLUB MIRAGE', 'NEON QUARTER • LIVE DJ');

      // East Neon Bar Counter + Barstools
      const barMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x281f38, roughness: 0.35 }));
      addBox(def.roomW * 0.5 - 2.3, 0, -0.4, 1.2, 1.12, 7.2, barMat, true);
      addBox(def.roomW * 0.5 - 2.3, 1.12, -0.4, 1.36, 0.1, 7.4, neonTrimMat, false, group);
      for (const bz of [-2.2, 0.0, 2.2]) {
        addCylinder(def.roomW * 0.5 - 3.65, 0, bz, 0.26, 0.26, 0.74, darkMetalMat, false);
      }

      // West VIP Velvet Lounge Sofas
      const velvetMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x721c56, roughness: 0.72 }));
      addBox(-def.roomW * 0.5 + 1.4, 0, -1.6, 1.6, 0.65, 4.2, velvetMat, true);
      addBox(-def.roomW * 0.5 + 1.4, 0, 3.2, 1.6, 0.65, 3.2, velvetMat, true);
      addBox(-def.roomW * 0.5 + 3.1, 0, -1.6, 0.9, 0.48, 2.2, darkMetalMat, true);

      // 2 lightweight pulsing club point lights (no shadows -> zero perf spike)
      const lightPink = new THREE.PointLight(0xff2b93, 2.4, 24, 1.3);
      lightPink.position.set(-4, def.roomH - 0.9, -1);
      const lightCyan = new THREE.PointLight(0x23e6ff, 2.2, 24, 1.3);
      lightCyan.position.set(4, def.roomH - 0.9, 1);
      group.add(lightPink, lightCyan);

      updateDynamic = (t) => {
        const pulse = 0.55 + 0.45 * Math.sin(t * 6.5);
        tileMatA.emissiveIntensity = 0.45 + pulse * 0.7;
        tileMatB.emissiveIntensity = 1.15 - pulse * 0.65;
        lightPink.intensity = 1.6 + pulse * 1.4;
        lightCyan.intensity = 2.6 - pulse * 1.2;
      };

      interactables.push(
        {
          id: 'club-dancefloor',
          label: 'Mirage Dance Floor',
          promptAction: 'dance on Floor',
          kind: 'dance',
          localX: 0,
          localY: 0,
          localZ: 0.6,
          radius: 3.1,
        },
        {
          id: 'club-bar',
          label: 'Club Mirage Bar',
          promptAction: 'open Bar Menu',
          kind: 'shop',
          shopVenueId: 'club_mirage',
          localX: def.roomW * 0.5 - 3.9,
          localY: 0,
          localZ: -0.2,
          radius: 2.6,
        },
        {
          id: 'club-lounge',
          label: 'VIP Velvet Couch',
          promptAction: 'sit in VIP Lounge',
          kind: 'sit',
          localX: -def.roomW * 0.5 + 1.55,
          localY: 0,
          localZ: 3.2,
          seatYaw: -Math.PI * 0.5,
          radius: 2.3,
        },
      );

      npcBlueprints.push(
        {
          spec: {
            id: 'int-club-bartender',
            name: 'Rico',
            roleLabel: 'Mirage Bartender',
            localX: def.roomW * 0.5 - 1.1,
            localY: 0,
            localZ: -0.4,
            yaw: -Math.PI * 0.5,
            behavior: 'tending',
            behaviorState: 'TendingCounter',
            lines: [
              'Neon Spritz or VIP Toast? Step up to the bar—DJ keeps the floor lit all night.',
            ],
            seedOffset: 0.7,
          },
          appearance: npcProfile('int-club-bartender', 'Rico', {
            topStyle: 'dress_shirt',
            shirtColor: 0x1a1d26,
            tieColor: 0xff3e9d,
            hairStyle: 'slick_undercut',
          }),
        },
        {
          spec: {
            id: 'int-club-dancer-1',
            name: 'Nadia',
            roleLabel: 'Club Regular',
            localX: -1.4,
            localY: 0.08,
            localZ: 0.4,
            yaw: 0.35,
            behavior: 'dancing',
            behaviorState: 'Dancing',
            lines: ['This synth set goes crazy! Hit the center floor and show some moves!'],
            seedOffset: 1.5,
          },
          appearance: npcProfile('int-club-dancer-1', 'Nadia', {
            bodyBuild: 'slim',
            topStyle: 'party_shirt',
            jacketColor: 0x1e2030,
            shirtColor: 0x22699c,
            patternedShirt: 'party',
            hairStyle: 'bob_cut',
            accentColor: 0x14d6ff,
          }),
        },
        {
          spec: {
            id: 'int-club-dancer-2',
            name: 'Devon',
            roleLabel: 'Neon Quarter Regular',
            localX: 1.6,
            localY: 0.08,
            localZ: -0.5,
            yaw: -0.5,
            behavior: 'dancing',
            behaviorState: 'Dancing',
            lines: ['Nothing outside Neon Quarter touches Club Mirage after sundown.'],
            seedOffset: 3.1,
          },
          appearance: npcProfile('int-club-dancer-2', 'Devon', {
            topStyle: 'jacket_open',
            jacketColor: 0x321c4a,
            shirtColor: 0x2ef2ff,
            glassesStyle: 'rave_shades',
            shadesColor: 0xff3e9d,
            hairStyle: 'curly_afro',
            skinColor: 0x76472e,
          }),
        },
        {
          spec: {
            id: 'int-club-vip-sitter',
            name: 'Lina',
            roleLabel: 'VIP Guest',
            localX: -def.roomW * 0.5 + 1.5,
            localY: 0.52,
            localZ: -1.5,
            yaw: -Math.PI * 0.5,
            behavior: 'sitting',
            behaviorState: 'Sitting',
            lines: ['Just taking a breather by the speakers before another track drops.'],
            seedOffset: 5.0,
          },
          appearance: npcProfile('int-club-vip-sitter', 'Lina', {
            bodyBuild: 'slim',
            topStyle: 'hoodie',
            shirtColor: 0x7c2e6b,
            hairStyle: 'long_wavy',
          }),
        },
        {
          spec: {
            id: 'int-club-chat',
            name: 'Carlos',
            roleLabel: 'Promoter',
            localX: -3.9,
            localY: 0,
            localZ: 3.8,
            yaw: 0.8,
            behavior: 'chatting',
            behaviorState: 'Talking',
            lines: ['Bassline shakes the whole block! Grab a drink or jump onto the tiles.'],
            seedOffset: 7.4,
          },
          appearance: npcProfile('int-club-chat', 'Carlos', {
            topStyle: 'letterman',
            shirtColor: 0x202736,
            accentColor: 0xf2b738,
            hairStyle: 'dreads_short',
          }),
        },
        {
          spec: {
            id: 'int-club-mersad',
            name: 'Mersad',
            roleLabel: 'Nightlife Connector',
            specialId: 'mersad',
            localX: 2.2,
            localY: 0.08,
            localZ: 2.1,
            yaw: -0.45,
            behavior: 'dancing',
            behaviorState: 'Dancing',
            requiresNightOrEvening: true,
            requiresMissionCompleted: 'm2_loose_ends',
            lines: [
              'YO! You actually found Club Mirage?! Tell me that cyan light grid isn’t the greatest invention since 2006!',
              'Stay off Amir’s serious radar for five minutes and hit the dance floor with us!',
            ],
            seedOffset: 2.9,
          },
          appearance: npcProfile('special-mersad-club', 'Mersad', {
            specialId: 'mersad',
            bodyBuild: 'slim',
            topStyle: 'party_shirt',
            jacketColor: 0xff2eb8,
            shirtColor: 0x5c10d9,
            patternedShirt: 'party',
            hairStyle: 'spiky_club',
            glassesStyle: 'rave_shades',
            shadesColor: 0x2ef2ff,
            hasChain: true,
          }),
        },
        {
          spec: {
            id: 'int-story-victor',
            name: 'Victor',
            roleLabel: 'Southport Broker',
            localX: 3.1,
            localY: 0,
            localZ: -1.6,
            yaw: 0.3,
            behavior: 'chatting',
            behaviorState: 'Talking',
            requiresMissionActive: 'm9_midnight_shift',
            lines: [
              'Amir finally walked into a room where the exits cost extra. Let us talk business.',
            ],
            seedOffset: 9.5,
          },
          appearance: {
            ...createStoryCharacterAppearance('victor'),
            id: 'int-story-victor',
          },
        },
      );
    } else if (id === 'iron_temple_gym') {
      backgroundHex = 0x1a1718;
      ambientSkyHex = 0xfff5e8;
      ambientGroundHex = 0x4e423d;
      ambientIntensity = 1.25;

      const rubberTex = trackTex(
        makeCanvasTex(
          128,
          128,
          (ctx) => {
            ctx.fillStyle = '#24272c';
            ctx.fillRect(0, 0, 128, 128);
            ctx.fillStyle = '#2f343b';
            ctx.fillRect(0, 0, 64, 64);
            ctx.fillRect(64, 64, 64, 64);
          },
          8,
          7,
        ),
      );
      const floorMat = trackMat(new THREE.MeshStandardMaterial({ map: rubberTex, roughness: 0.85 }));
      const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4a4340, roughness: 0.88 }));
      const ceilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2c2f36, roughness: 0.9 }));
      const gymRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc93a2b, roughness: 0.55 }));
      const chromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdbe3eb, roughness: 0.2, metalness: 0.88 }));
      buildRoomShell(floorMat, wallMat, ceilMat, gymRedMat, 0xf4a835);

      // Full West Wall Gym Mirrors
      addBox(-def.roomW * 0.5 + 0.1, 0.55, -0.5, 0.08, 2.8, 9.6, mirrorMat);
      addSignPanel(0, 3.2, -def.roomD * 0.5 + 0.18, 0, 6.2, 0.85, '#1d1412', '#f4a835', 'IRON TEMPLE GYM', 'WEIGHTS • HEAVY BAG • PROTEIN BAR');

      // Dumbbell rack + loaded barbell bench station
      addBox(-6.3, 0, -1.2, 0.75, 0.88, 5.2, darkMetalMat, true);
      for (let w = 0; w < 5; w++) {
        addCylinder(-6.2, 0.88, -3.1 + w * 0.95, 0.18, 0.18, 0.42, chromeMat, false);
      }
      // Weightlifting bench + barbell
      addBox(-2.2, 0, -2.5, 0.72, 0.5, 1.85, gymRedMat, true);
      addCylinder(-2.2, 1.15, -3.25, 0.05, 0.05, 2.2, chromeMat, false);
      for (const px of [-3.0, -1.4]) {
        addCylinder(px, 0.92, -3.25, 0.28, 0.28, 0.12, darkMetalMat, false);
      }

      // Suspended Heavy Punching Bag (NE)
      addBox(2.8, 0, -2.8, 0.22, 3.3, 0.22, darkMetalMat, true);
      addBox(2.8, 3.1, -2.15, 0.22, 0.22, 1.5, darkMetalMat);
      addCylinder(2.8, 1.1, -1.55, 0.28, 0.28, 1.45, gymRedMat, true);

      // East Shake & Reception Desk
      addBox(5.2, 0, 1.6, 1.1, 1.06, 3.8, gymRedMat, true);
      addBox(5.2, 1.06, 1.6, 1.24, 0.1, 3.9, creamCounterMat);

      const pt = new THREE.PointLight(0xffe7c4, 1.75, 22, 1.3);
      pt.position.set(0, def.roomH - 0.6, -0.5);
      group.add(pt);

      interactables.push(
        {
          id: 'gym-weights',
          label: 'Heavy Barbell Rack',
          promptAction: 'lift Weights (+Fitness)',
          kind: 'workout_weights',
          localX: -2.2,
          localY: 0,
          localZ: -0.95,
          radius: 2.35,
        },
        {
          id: 'gym-bag',
          label: 'Heavy Punching Bag',
          promptAction: 'train Heavy Bag (+Fitness)',
          kind: 'workout_bag',
          localX: 2.8,
          localY: 0,
          localZ: -0.6,
          radius: 2.25,
        },
        {
          id: 'gym-counter',
          label: 'Iron Temple Shake Bar',
          promptAction: 'open Shake Bar',
          kind: 'shop',
          shopVenueId: 'iron_temple_gym',
          localX: 3.7,
          localY: 0,
          localZ: 1.6,
          radius: 2.3,
        },
      );

      npcBlueprints.push(
        {
          spec: {
            id: 'int-gym-coach',
            name: 'Marco',
            roleLabel: 'Gym Coach',
            localX: 6.2,
            localY: 0,
            localZ: 1.6,
            yaw: -Math.PI * 0.5,
            behavior: 'tending',
            behaviorState: 'TendingCounter',
            lines: [
              'Barbell station and heavy bag are open. Push three solid sets to build your Fitness Level!',
              'Grab a Vanilla Recovery Shake right here when your stamina needs a top-off.',
            ],
            seedOffset: 1.1,
          },
          appearance: npcProfile('int-gym-coach', 'Marco', {
            bodyBuild: 'athletic',
            topStyle: 'tank_top',
            shirtColor: 0xc93a2b,
            hairStyle: 'buzzcut',
          }),
        },
        {
          spec: {
            id: 'int-gym-lifter',
            name: 'Maya',
            roleLabel: 'Gym Member',
            localX: -4.9,
            localY: 0,
            localZ: -1.4,
            yaw: -Math.PI * 0.5,
            behavior: 'workout',
            behaviorState: 'WorkingOut',
            lines: ['Checking form in the mirror between sets—clean reps beat sloppy ego lifts!'],
            seedOffset: 4.5,
          },
          appearance: npcProfile('int-gym-lifter', 'Maya', {
            bodyBuild: 'athletic',
            topStyle: 'tank_top',
            shirtColor: 0xd65b45,
            bottomStyle: 'shorts',
            hairStyle: 'high_ponytail',
            headphoneColor: 0x4cc491,
            skinColor: 0x945c3c,
          }),
        },
        {
          spec: {
            id: 'int-gym-sajjad',
            name: 'Sajjad',
            roleLabel: 'Iron Temple Heavyweight',
            specialId: 'sajjad',
            localX: -0.2,
            localY: 0,
            localZ: -4.3,
            yaw: Math.PI,
            behavior: 'workout',
            behaviorState: 'WorkingOut',
            requiresMissionCompleted: 'm1_first_contact',
            lines: [
              'EYES UP, TRAPS WIDE! Welcome to my real office! Watch me curl this barbell into next week!',
              'Do five sets on that rack over there and you might catch half my shoulder symmetry!',
            ],
            seedOffset: 0.4,
          },
          appearance: npcProfile('special-sajjad-gym', 'Sajjad', {
            specialId: 'sajjad',
            bodyBuild: 'muscular',
            heightScale: 1.06,
            bulkScale: 1.24,
            shoulderScale: 1.32,
            topStyle: 'shirtless',
            shirtless: true,
            bottomStyle: 'shorts',
            hasChain: true,
            facialHair: 'stubble',
            hairStyle: 'slick_undercut',
            skinColor: 0xc68960,
          }),
        },
      );
    } else {
      // oakwood_apartment (#4B Safe House)
      backgroundHex = 0x1a171e;
      ambientSkyHex = 0xffebd6;
      ambientGroundHex = 0x5c4738;
      ambientIntensity = 1.2;

      const woodTex = trackTex(
        makeCanvasTex(
          128,
          128,
          (ctx) => {
            ctx.fillStyle = '#7e5539';
            ctx.fillRect(0, 0, 128, 128);
            ctx.strokeStyle = '#5c3b24';
            ctx.lineWidth = 3;
            for (let y = 0; y < 128; y += 32) {
              ctx.beginPath();
              ctx.moveTo(0, y);
              ctx.lineTo(128, y);
              ctx.stroke();
            }
          },
          5,
          4,
        ),
      );
      const floorMat = trackMat(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72 }));
      const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6ddd0, roughness: 0.86 }));
      const ceilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd0c6b8, roughness: 0.9 }));
      const navyTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x33475c, roughness: 0.65 }));
      const rugMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8a4236, roughness: 0.92 }));
      buildRoomShell(floorMat, wallMat, ceilMat, navyTrimMat, 0x6ec3ff);

      // Cozy Area Rug
      addBox(1.2, 0.008, -0.3, 4.4, 0.02, 3.2, rugMat);

      // Bed (West) + Nightstand & Warm Lamp
      const beddingMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3f6e9c, roughness: 0.82 }));
      const pillowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.85 }));
      const lampGlow = trackMat(new THREE.MeshStandardMaterial({ color: 0xffe4a0, emissive: 0xffb347, emissiveIntensity: 0.9 }));
      addBox(-4.35, 0, -2.5, 2.3, 0.45, 2.7, warmWoodMat, true);
      addBox(-4.35, 0.45, -2.25, 2.1, 0.25, 2.1, beddingMat);
      addBox(-4.35, 0.62, -3.55, 1.5, 0.16, 0.5, pillowMat);
      addBox(-2.65, 0, -3.5, 0.72, 0.6, 0.68, warmWoodMat, true);
      addCylinder(-2.65, 0.6, -3.5, 0.2, 0.26, 0.36, lampGlow, false, group);

      // Kitchenette & Fridge (North)
      addBox(1.4, 0, -def.roomD * 0.5 + 0.55, 3.8, 0.95, 0.85, warmWoodMat, true);
      addBox(1.4, 0.95, -def.roomD * 0.5 + 0.55, 3.85, 0.08, 0.9, creamCounterMat);
      addBox(4.35, 0, -def.roomD * 0.5 + 0.55, 1.05, 2.05, 0.92, creamCounterMat, true);

      // Sofa + Coffee Table + Retro CRT TV & Console (East)
      addBox(4.5, 0, 1.1, 1.15, 0.72, 2.7, navyTrimMat, true);
      addBox(2.5, 0, 1.1, 0.85, 0.42, 1.55, warmWoodMat, true);
      addBox(0.95, 0, 1.1, 0.65, 0.62, 1.35, warmWoodMat, true);
      addSignPanel(0.95, 1.05, 1.1, Math.PI * 0.5, 1.1, 0.68, '#101b2e', '#6ec3ff', 'JELLY OS 06', 'SAFE HOUSE #4B');
      addSignPanel(-1.2, 2.45, -def.roomD * 0.5 + 0.14, 0, 2.5, 0.85, '#19222d', '#f2a93b', 'OAKWOOD #4B', 'REST & SAVE POINT');

      const pt = new THREE.PointLight(0xffd7ab, 1.65, 20, 1.3);
      pt.position.set(0, def.roomH - 0.55, -0.5);
      group.add(pt);

      interactables.push(
        {
          id: 'apt-bed',
          label: 'Apartment Bed (Rest & Save)',
          promptAction: 'rest, Advance Time & Save',
          kind: 'bed_rest',
          localX: -3.2,
          localY: 0,
          localZ: -1.7,
          radius: 2.35,
        },
        {
          id: 'apt-fridge',
          label: 'Kitchen Fridge (Free Snack)',
          promptAction: 'grab Home Snack (+15 HP)',
          kind: 'fridge',
          localX: 4.1,
          localY: 0,
          localZ: -def.roomD * 0.5 + 1.45,
          radius: 2.05,
        },
        {
          id: 'apt-sofa',
          label: 'Living Room Sofa',
          promptAction: 'sit on Sofa',
          kind: 'sit',
          localX: 4.35,
          localY: 0,
          localZ: 1.1,
          seatYaw: Math.PI * 0.5,
          radius: 2.2,
        },
      );
    }

    const interiorVertexMat = trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.72,
        metalness: 0.08,
      }),
    );
    const mergedGeometries: THREE.BufferGeometry[] = [];
    batchGroupMeshes(staticBatchGroup, {
      dedupVisualMaterials: true,
      freezeMatrices: true,
      cellSize: 64,
      mergeUntexturedOpaqueWithMat: interiorVertexMat,
      outMergedGeometries: mergedGeometries,
    });
    for (const g of mergedGeometries) geometries.push(g);

    return {
      def,
      group,
      colliders,
      interactables,
      npcBlueprints,
      backgroundHex,
      ambientSkyHex,
      ambientGroundHex,
      ambientIntensity,
      updateDynamic,
      dispose: () => {
        for (const col of colliders) {
          physics.removeStaticCollider(col);
        }
        colliders.length = 0;
        for (const t of textures) t.dispose();
        for (const m of materials) m.dispose();
        for (const g of geometries) g.dispose();
      },
    };
  }
}
