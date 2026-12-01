import type { AudioSystem } from './AudioSystem.ts';
import type { VehicleKind } from '../vehicles/VehicleTypes.ts';

export class VehicleAudio {
  private audio: AudioSystem;
  private initialized = false;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private skidGain: GainNode | null = null;
  private lastCollisionMs = 0;

  constructor(audio: AudioSystem) {
    this.audio = audio;
  }

  private ensureNodes(): boolean {
    if (this.initialized) return true;
    const ctx = this.audio.getContext();
    const master = this.audio.getMasterGain();
    const noise = this.audio.getNoiseBuffer();
    if (!ctx || !master || !noise) return false;

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;
    this.engineFilter.Q.value = 2.0;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOscA = ctx.createOscillator();
    this.engineOscA.type = 'sawtooth';
    this.engineOscA.frequency.value = 52;

    this.engineOscB = ctx.createOscillator();
    this.engineOscB.type = 'triangle';
    this.engineOscB.frequency.value = 104;

    this.engineOscA.connect(this.engineFilter);
    this.engineOscB.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(master);

    this.engineOscA.start();
    this.engineOscB.start();

    // Tire skid noise loop
    const skidSrc = ctx.createBufferSource();
    skidSrc.buffer = noise;
    skidSrc.loop = true;

    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1350;
    skidFilter.Q.value = 3.2;

    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;

    skidSrc.connect(skidFilter);
    skidFilter.connect(this.skidGain);
    this.skidGain.connect(master);
    skidSrc.start();

    this.initialized = true;
    return true;
  }

  public update(
    active: boolean,
    paused: boolean,
    kind: VehicleKind | null,
    speedMs: number,
    topSpeed: number,
    throttle: number,
    boosting: boolean,
    drifting: boolean,
  ): void {
    if (!this.ensureNodes()) return;
    const ctx = this.audio.getContext();
    if (!ctx || !this.engineGain || !this.engineOscA || !this.engineOscB || !this.engineFilter || !this.skidGain) {
      return;
    }

    const now = ctx.currentTime;
    if (!active || paused || ctx.state !== 'running' || this.audio.getVolume() <= 0.01) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      this.skidGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }

    const basePitch =
      kind === 'sports' ? 66 : kind === 'pickup' ? 46 : kind === 'suv' ? 48 : 54;
    const speedRatio = Math.min(1.3, Math.abs(speedMs) / Math.max(10, topSpeed));
    const throttlePush = Math.abs(throttle) > 0.1 ? 14 : 0;
    const boostPush = boosting ? 22 : 0;

    // Simulate gear-stepped RPM sweep
    const gearMod = (speedRatio * 3.2) % 1;
    const freq = basePitch + speedRatio * 74 + gearMod * 18 + throttlePush + boostPush;

    this.engineOscA.frequency.setTargetAtTime(freq, now, 0.06);
    this.engineOscB.frequency.setTargetAtTime(freq * 1.98, now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(170 + speedRatio * 420 + (boosting ? 220 : 0), now, 0.07);
    this.engineGain.gain.setTargetAtTime(0.065 + speedRatio * 0.055 + (boosting ? 0.03 : 0), now, 0.08);

    const targetSkid = drifting ? Math.min(0.14, 0.04 + speedRatio * 0.1) : 0;
    this.skidGain.gain.setTargetAtTime(targetSkid, now, 0.04);
  }

  public playCollision(impactSpeed: number): void {
    if (impactSpeed < 2.2 || this.audio.getVolume() <= 0.01) return;
    const nowMs = performance.now();
    if (nowMs - this.lastCollisionMs < 160) return;
    this.lastCollisionMs = nowMs;

    const ctx = this.audio.getContext();
    const master = this.audio.getMasterGain();
    const noise = this.audio.getNoiseBuffer();
    if (!ctx || !master || ctx.state !== 'running') return;

    const strength = Math.min(1, impactSpeed / 22);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(120 + strength * 40, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.22 * strength, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(oscGain);
    oscGain.connect(master);
    osc.start(now);
    osc.stop(now + 0.19);

    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 650 + strength * 900;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.18 * strength, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(master);
      src.start(now, Math.random() * 0.8, 0.17);
    }
  }

  public playEnter(): void {
    const ctx = this.audio.getContext();
    const master = this.audio.getMasterGain();
    if (!ctx || !master || ctx.state !== 'running' || this.audio.getVolume() <= 0.01) return;
    const now = ctx.currentTime;

    // Door shut thump + brief starter ignition hum
    const door = ctx.createOscillator();
    door.type = 'sine';
    door.frequency.setValueAtTime(135, now);
    door.frequency.exponentialRampToValueAtTime(48, now + 0.09);
    const doorG = ctx.createGain();
    doorG.gain.setValueAtTime(0.18, now);
    doorG.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    door.connect(doorG);
    doorG.connect(master);
    door.start(now);
    door.stop(now + 0.11);

    const starter = ctx.createOscillator();
    starter.type = 'sawtooth';
    starter.frequency.setValueAtTime(92, now + 0.08);
    starter.frequency.exponentialRampToValueAtTime(160, now + 0.22);
    const sG = ctx.createGain();
    sG.gain.setValueAtTime(0.001, now + 0.08);
    sG.gain.linearRampToValueAtTime(0.07, now + 0.14);
    sG.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    starter.connect(sG);
    sG.connect(master);
    starter.start(now + 0.08);
    starter.stop(now + 0.26);
  }

  public playExit(): void {
    const ctx = this.audio.getContext();
    const master = this.audio.getMasterGain();
    if (!ctx || !master || ctx.state !== 'running' || this.audio.getVolume() <= 0.01) return;
    const now = ctx.currentTime;

    const latch = ctx.createOscillator();
    latch.type = 'triangle';
    latch.frequency.setValueAtTime(240, now);
    latch.frequency.exponentialRampToValueAtTime(75, now + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    latch.connect(g);
    g.connect(master);
    latch.start(now);
    latch.stop(now + 0.11);
  }
}
