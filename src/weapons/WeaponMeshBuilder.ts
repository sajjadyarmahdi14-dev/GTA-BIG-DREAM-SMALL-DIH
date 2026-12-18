import * as THREE from 'three';
import type { WeaponId } from './WeaponTypes.ts';

export class WeaponMeshBuilder {
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  private metalDarkMat: THREE.MeshStandardMaterial;
  private metalSilverMat: THREE.MeshStandardMaterial;
  private gripMat: THREE.MeshStandardMaterial;
  private woodMat: THREE.MeshStandardMaterial;
  private goldGlowMat: THREE.MeshStandardMaterial;
  private oliveMat: THREE.MeshStandardMaterial;

  constructor() {
    this.metalDarkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e222a, roughness: 0.36, metalness: 0.72 }),
    );
    this.metalSilverMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc2c9d4, roughness: 0.24, metalness: 0.88 }),
    );
    this.gripMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.85, metalness: 0.08 }),
    );
    this.woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8f5d38, roughness: 0.65, metalness: 0.05 }),
    );
    this.goldGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd060,
        emissive: 0xff9f1a,
        emissiveIntensity: 0.75,
        roughness: 0.3,
      }),
    );
    this.oliveMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4b6b36,
        roughness: 0.58,
        metalness: 0.16,
      }),
    );
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  public createEquippedMesh(weaponId: WeaponId): {
    group: THREE.Group;
    muzzleFlash: THREE.Mesh | null;
    muzzleLocalPos: THREE.Vector3;
  } {
    const group = new THREE.Group();
    const muzzleLocalPos = new THREE.Vector3(0, 0, -0.22);
    let muzzleFlash: THREE.Mesh | null = null;

    if (weaponId === 'bat') {
      const shaft = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.036, 0.017, 0.76, 8)),
        this.metalSilverMat,
      );
      shaft.position.set(0, 0.34, 0);
      const grip = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.021, 0.022, 0.22, 8)),
        this.gripMat,
      );
      grip.position.set(0, 0.02, 0);
      const band = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.039, 0.035, 0.065, 8)),
        this.woodMat,
      );
      band.position.set(0, 0.5, 0);
      group.add(shaft, grip, band);
      // Natural forward/upward ready grip in right hand
      group.position.set(0.01, -0.02, -0.03);
      group.rotation.set(-0.42, 0.08, -0.18);
      return { group, muzzleFlash: null, muzzleLocalPos };
    }

    if (weaponId === 'pistol') {
      const slide = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.042, 0.046, 0.24)),
        this.metalSilverMat,
      );
      slide.position.set(0, 0.032, -0.09);
      const frame = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.038, 0.028, 0.19)),
        this.metalDarkMat,
      );
      frame.position.set(0, 0.008, -0.075);
      const grip = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.036, 0.105, 0.052)),
        this.gripMat,
      );
      grip.position.set(0, -0.048, -0.004);
      grip.rotation.x = 0.22;
      const barrel = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.04, 6)),
        this.metalDarkMat,
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.03, -0.22);

      muzzleFlash = new THREE.Mesh(
        this.trackGeo(new THREE.OctahedronGeometry(0.058, 0)),
        this.goldGlowMat,
      );
      muzzleFlash.position.set(0, 0.03, -0.26);
      muzzleFlash.visible = false;
      muzzleLocalPos.set(0, 0.03, -0.25);

      group.add(slide, frame, grip, barrel, muzzleFlash);
      // Orient forward -Z when handR arm aims forward
      group.rotation.set(-Math.PI * 0.48, 0.04, 0);
      group.position.set(0.01, -0.015, -0.04);
      return { group, muzzleFlash, muzzleLocalPos };
    }

    if (weaponId === 'smg') {
      const receiver = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.058, 0.068, 0.34)),
        this.metalDarkMat,
      );
      receiver.position.set(0, 0.036, -0.11);
      const shroud = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.046, 0.046, 0.15)),
        this.metalSilverMat,
      );
      shroud.position.set(0, 0.038, -0.32);
      const barrel = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.08, 6)),
        this.metalDarkMat,
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.038, -0.41);
      const grip = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.038, 0.11, 0.052)),
        this.gripMat,
      );
      grip.position.set(0, -0.048, -0.02);
      grip.rotation.x = 0.18;
      const mag = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.03, 0.16, 0.046)),
        this.metalSilverMat,
      );
      mag.position.set(0, -0.065, -0.16);
      mag.rotation.x = -0.15;

      muzzleFlash = new THREE.Mesh(
        this.trackGeo(new THREE.OctahedronGeometry(0.072, 0)),
        this.goldGlowMat,
      );
      muzzleFlash.position.set(0, 0.038, -0.46);
      muzzleFlash.visible = false;
      muzzleLocalPos.set(0, 0.038, -0.45);

      group.add(receiver, shroud, barrel, grip, mag, muzzleFlash);
      group.rotation.set(-Math.PI * 0.48, 0.04, 0);
      group.position.set(0.01, -0.015, -0.04);
      return { group, muzzleFlash, muzzleLocalPos };
    }

    if (weaponId === 'grenade') {
      const shell = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.064, 10, 8)),
        this.oliveMat,
      );
      shell.scale.set(0.95, 1.15, 0.95);
      const collar = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.036, 8)),
        this.metalDarkMat,
      );
      collar.position.set(0, 0.082, 0);
      const spoon = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.014, 0.068, 0.024)),
        this.metalSilverMat,
      );
      spoon.position.set(0.028, 0.056, 0);
      spoon.rotation.z = -0.22;
      const ring = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.018, 0.004, 6, 12)),
        this.goldGlowMat,
      );
      ring.position.set(-0.026, 0.088, 0.014);
      group.add(shell, collar, spoon, ring);
      group.position.set(0, -0.01, -0.02);
      return { group, muzzleFlash: null, muzzleLocalPos };
    }

    return { group, muzzleFlash: null, muzzleLocalPos };
  }

  public createPickupMesh(weaponId: WeaponId): THREE.Group {
    const grp = new THREE.Group();
    const { group: inner } = this.createEquippedMesh(weaponId);
    inner.rotation.set(0, 0, 0.25);
    inner.position.set(0, 0.55, 0);
    inner.scale.setScalar(weaponId === 'bat' ? 1.15 : weaponId === 'grenade' ? 1.35 : 1.55);
    grp.add(inner);

    const ringMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: weaponId === 'smg' ? 0xff4f5e : weaponId === 'pistol' ? 0x34d890 : weaponId === 'grenade' ? 0x66b848 : 0xf2a93b,
        emissive: weaponId === 'smg' ? 0xc82236 : weaponId === 'pistol' ? 0x168052 : weaponId === 'grenade' ? 0x2b6e1d : 0xa66b14,
        emissiveIntensity: 0.72,
        roughness: 0.35,
      }),
    );
    const ring = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.55, 0.045, 6, 18)),
      ringMat,
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.08;
    grp.add(ring);
    return grp;
  }

  public dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
