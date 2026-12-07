import * as THREE from 'three';
import { TimeOfDayMode, TimePhase } from '../core/Types';
import { SkyDomeController, SkyPalette } from './SkyDome';

export interface NightEmissiveTargets {
  windowMats: THREE.MeshStandardMaterial[];
  lampGlowMat: THREE.MeshStandardMaterial;
  lampPoolMat?: THREE.MeshBasicMaterial;
  neonMats: THREE.MeshStandardMaterial[];
  signalRedMat?: THREE.MeshStandardMaterial;
  signalGreenMat?: THREE.MeshStandardMaterial;
}

export interface TimeOfDaySnapshot {
  hours: number;
  clockText: string;
  phase: TimePhase;
  nightFactor: number;
}

interface AtmosphereKeyframe {
  hour: number;
  zenith: THREE.Color;
  midSky: THREE.Color;
  horizon: THREE.Color;
  ground: THREE.Color;
  sun: THREE.Color;
  sunLight: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fog: THREE.Color;
  fogDensity: number;
  nightFactor: number;
  sunStrength: number;
}

function kf(
  hour: number,
  zenith: string,
  midSky: string,
  horizon: string,
  ground: string,
  sun: string,
  sunLight: string,
  sunIntensity: number,
  hemiSky: string,
  hemiGround: string,
  hemiIntensity: number,
  fog: string,
  fogDensity: number,
  nightFactor: number,
  sunStrength: number,
): AtmosphereKeyframe {
  return {
    hour,
    zenith: new THREE.Color(zenith),
    midSky: new THREE.Color(midSky),
    horizon: new THREE.Color(horizon),
    ground: new THREE.Color(ground),
    sun: new THREE.Color(sun),
    sunLight: new THREE.Color(sunLight),
    sunIntensity,
    hemiSky: new THREE.Color(hemiSky),
    hemiGround: new THREE.Color(hemiGround),
    hemiIntensity,
    fog: new THREE.Color(fog),
    fogDensity,
    nightFactor,
    sunStrength,
  };
}

const KEYFRAMES: AtmosphereKeyframe[] = [
  kf(0.0, '#122144', '#223863', '#304978', '#25314b', '#cfe0ff', '#b2ceff', 1.18, '#7296d8', '#565c7c', 1.12, '#1e304e', 0.0032, 1.0, 0.38),
  kf(5.0, '#16254a', '#28406c', '#46587e', '#283148', '#ffd8b0', '#acc6ef', 1.05, '#7092d0', '#525874', 1.02, '#273552', 0.0034, 0.82, 0.42),
  kf(6.8, '#2b5891', '#7d8db5', '#eba87d', '#5c493b', '#ffe0a3', '#ffc894', 1.54, '#a2bce0', '#705a48', 0.8, '#cf9d7a', 0.0036, 0.18, 0.85),
  kf(12.0, '#2269b4', '#7db2dc', '#dde9f0', '#756b5c', '#fff7e0', '#fff2d4', 2.45, '#b2d6f5', '#887860', 0.94, '#cedde8', 0.0029, 0.0, 1.0),
  kf(15.5, '#2d6aa6', '#88abc6', '#e4b37a', '#7c624b', '#ffe5a3', '#ffe1b0', 2.28, '#a2c9eb', '#846b50', 0.88, '#dab486', 0.0032, 0.0, 1.0),
  kf(18.4, '#243c70', '#8f6b84', '#eb8855', '#584036', '#ffbc6b', '#ff9b57', 1.66, '#a482ac', '#684c40', 0.8, '#bd7b62', 0.0038, 0.35, 0.92),
  kf(20.2, '#172549', '#2d4472', '#4d4d76', '#2b3048', '#c8d9ff', '#aec8f6', 1.16, '#6e8fce', '#565678', 1.08, '#283252', 0.0034, 0.88, 0.4),
  kf(24.0, '#122144', '#223863', '#304978', '#25314b', '#cfe0ff', '#b2ceff', 1.18, '#7296d8', '#565c7c', 1.12, '#1e304e', 0.0032, 1.0, 0.38),
];

const FULL_DAY_SECONDS = 420; // 7 minutes for a complete 24-hour cycle

export class TimeOfDaySystem {
  private hours = 15.5;
  private mode: TimeOfDayMode = 'auto';
  private phase: TimePhase = 'DAY';
  private nightFactor = 0;

  private readonly palette: SkyPalette = {
    zenith: new THREE.Color(),
    midSky: new THREE.Color(),
    horizon: new THREE.Color(),
    ground: new THREE.Color(),
    sun: new THREE.Color(),
  };
  private readonly fogColor = new THREE.Color();
  private readonly tempSunDir = new THREE.Vector3();
  private signalTimer = 0;
  private signalNSGreen = true;

  private nightTargets: NightEmissiveTargets | null = null;
  private vehicleHeadlights: THREE.MeshStandardMaterial[] = [];

  public setNightTargets(targets: NightEmissiveTargets): void {
    this.nightTargets = targets;
  }

  public registerVehicleHeadlightMaterial(mat: THREE.MeshStandardMaterial): void {
    if (!this.vehicleHeadlights.includes(mat)) {
      this.vehicleHeadlights.push(mat);
    }
  }

  public setMode(mode: TimeOfDayMode): void {
    this.mode = mode;
    if (mode === 'day') this.hours = 14.0;
    else if (mode === 'evening') this.hours = 18.4;
    else if (mode === 'night') this.hours = 22.8;
    this.syncPhaseFromHours();
  }

  public getMode(): TimeOfDayMode {
    return this.mode;
  }

  public setHours(hours: number): void {
    this.hours = ((hours % 24) + 24) % 24;
    this.syncPhaseFromHours();
  }

  public advanceHours(deltaHours: number): void {
    this.hours = (((this.hours + deltaHours) % 24) + 24) % 24;
    this.syncPhaseFromHours();
  }

  private syncPhaseFromHours(): void {
    if (this.hours >= 17.4 && this.hours < 20.0) {
      this.phase = 'EVENING';
    } else if (this.hours >= 20.0 || this.hours < 5.6) {
      this.phase = 'NIGHT';
    } else {
      this.phase = 'DAY';
    }
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      const a = KEYFRAMES[i];
      const b = KEYFRAMES[i + 1];
      if (this.hours >= a.hour && this.hours <= b.hour) {
        const t = THREE.MathUtils.clamp((this.hours - a.hour) / Math.max(0.0001, b.hour - a.hour), 0, 1);
        this.nightFactor = THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, t);
        break;
      }
    }
  }

  public getHours(): number {
    return this.hours;
  }

  public getSnapshot(): TimeOfDaySnapshot {
    const h = Math.floor(this.hours) % 24;
    const m = Math.floor((this.hours - Math.floor(this.hours)) * 60);
    const clockText = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    return {
      hours: this.hours,
      clockText,
      phase: this.phase,
      nightFactor: this.nightFactor,
    };
  }

  public update(
    dt: number,
    sunOffsetOut: THREE.Vector3,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    fog: THREE.FogExp2,
    skyDome: SkyDomeController,
  ): void {
    if (this.mode === 'auto') {
      this.hours = (this.hours + (dt * 24) / FULL_DAY_SECONDS) % 24;
    }

    // Signal cycling (green/red) every 8 seconds
    this.signalTimer += dt;
    if (this.signalTimer >= 8) {
      this.signalTimer -= 8;
      this.signalNSGreen = !this.signalNSGreen;
    }

    // Determine phase label
    if (this.hours >= 17.4 && this.hours < 20.0) {
      this.phase = 'EVENING';
    } else if (this.hours >= 20.0 || this.hours < 5.6) {
      this.phase = 'NIGHT';
    } else {
      this.phase = 'DAY';
    }

    // Locate surrounding keyframes
    let a = KEYFRAMES[0];
    let b = KEYFRAMES[1];
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      if (this.hours >= KEYFRAMES[i].hour && this.hours <= KEYFRAMES[i + 1].hour) {
        a = KEYFRAMES[i];
        b = KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, b.hour - a.hour);
    const t = THREE.MathUtils.clamp((this.hours - a.hour) / span, 0, 1);

    this.palette.zenith.lerpColors(a.zenith, b.zenith, t);
    this.palette.midSky.lerpColors(a.midSky, b.midSky, t);
    this.palette.horizon.lerpColors(a.horizon, b.horizon, t);
    this.palette.ground.lerpColors(a.ground, b.ground, t);
    this.palette.sun.lerpColors(a.sun, b.sun, t);

    sunLight.color.lerpColors(a.sunLight, b.sunLight, t);
    sunLight.intensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);

    hemiLight.color.lerpColors(a.hemiSky, b.hemiSky, t);
    hemiLight.groundColor.lerpColors(a.hemiGround, b.hemiGround, t);
    hemiLight.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);

    this.fogColor.lerpColors(a.fog, b.fog, t);
    fog.color.copy(this.fogColor);
    fog.density = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t);

    this.nightFactor = THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, t);
    const sunStrength = THREE.MathUtils.lerp(a.sunStrength, b.sunStrength, t);

    // Smooth sun / moon arc; keep directional elevation >= 24m so shadows remain clean
    const dayAngle = ((this.hours - 6) / 24) * Math.PI * 2;
    const rawElev = Math.sin(dayAngle);
    const sunAzimuth = 0.65 + ((this.hours - 12) / 24) * 1.4;
    const elevY = this.nightFactor > 0.65 ? 58 : THREE.MathUtils.lerp(30, 88, Math.max(0, rawElev));
    sunOffsetOut.set(
      Math.cos(sunAzimuth) * 62,
      elevY,
      Math.sin(sunAzimuth) * 56,
    );

    this.tempSunDir.set(
      Math.cos(sunAzimuth) * 0.72,
      Math.max(0.1, rawElev * 0.85),
      Math.sin(sunAzimuth) * 0.64,
    ).normalize();
    skyDome.update(this.tempSunDir, this.palette, this.nightFactor, sunStrength);

    // Shared building, streetlamp, neon, and vehicle headlight emissives
    const windowGlow = THREE.MathUtils.lerp(0.02, 0.62, this.nightFactor);
    const lampGlow = THREE.MathUtils.lerp(0.18, 2.2, this.nightFactor);
    const neonGlow = THREE.MathUtils.lerp(0.6, 2.4, this.nightFactor);

    if (this.nightTargets) {
      for (const mat of this.nightTargets.windowMats) {
        mat.emissiveIntensity = windowGlow;
      }
      this.nightTargets.lampGlowMat.emissiveIntensity = lampGlow;
      if (this.nightTargets.lampPoolMat) {
        this.nightTargets.lampPoolMat.opacity = THREE.MathUtils.lerp(0.0, 0.44, Math.pow(this.nightFactor, 1.25));
        this.nightTargets.lampPoolMat.visible = this.nightTargets.lampPoolMat.opacity > 0.01;
      }
      for (const mat of this.nightTargets.neonMats) {
        mat.emissiveIntensity = neonGlow;
      }
      if (this.nightTargets.signalGreenMat && this.nightTargets.signalRedMat) {
        this.nightTargets.signalGreenMat.emissiveIntensity = this.signalNSGreen ? 1.8 : 0.2;
        this.nightTargets.signalRedMat.emissiveIntensity = this.signalNSGreen ? 0.2 : 1.8;
      }
    }

    const headlightGlow = THREE.MathUtils.lerp(0.55, 2.25, this.nightFactor);
    for (const mat of this.vehicleHeadlights) {
      mat.emissiveIntensity = headlightGlow;
    }
  }
}
