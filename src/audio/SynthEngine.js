/**
 * Pure Web Audio API dual-channel synthesizer & SFX engine.
 * Zero external audio assets; all notes and effects are generated in real time.
 */

export const PENTATONIC_BASS_HZ = [130.81, 146.83, 164.81, 196.0, 220.0, 261.63];
export const PENTATONIC_MID_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
export const PENTATONIC_HIGH_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

export class SynthEngine {
  constructor() {
    this.ctx = null;
    this.previewDuckGain = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;

    this.masterVolume = 0.75;
    this.muted = false;
    this.isPreviewDucked = false;
    this.unlocked = false;
  }

  ensureContext() {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const previewDuckGain = ctx.createGain();
    const masterGain = ctx.createGain();
    const compressor = ctx.createDynamicsCompressor();

    compressor.threshold.setValueAtTime(-14, ctx.currentTime);
    compressor.knee.setValueAtTime(18, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    compressor.release.setValueAtTime(0.18, ctx.currentTime);

    previewDuckGain.connect(masterGain);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    this.ctx = ctx;
    this.previewDuckGain = previewDuckGain;
    this.masterGain = masterGain;
    this.compressor = compressor;
    this.noiseBuffer = this._createNoiseBuffer(ctx);
    this._syncGains();
    return ctx;
  }

  _createNoiseBuffer(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  async unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (_err) {
        return false;
      }
    }
    this.unlocked = ctx.state === 'running';
    return this.unlocked;
  }

  getCurrentTime() {
    if (this.ctx) return this.ctx.currentTime;
    if (typeof performance !== 'undefined') return performance.now() / 1000;
    return Date.now() / 1000;
  }

  setMasterVolume(volume) {
    this.masterVolume = Math.max(0, Math.min(1, Number(volume) || 0));
    this._syncGains();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._syncGains();
  }

  setPreviewDuck(isPreview) {
    this.isPreviewDucked = Boolean(isPreview);
    this._syncGains();
  }

  _syncGains() {
    if (!this.ctx || !this.masterGain || !this.previewDuckGain) return;
    const now = this.ctx.currentTime;
    const targetMaster = this.muted ? 0 : this.masterVolume;
    const targetDuck = this.isPreviewDucked ? 0.35 : 1.0;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.02);
    this.previewDuckGain.gain.setTargetAtTime(targetDuck, now, 0.02);
  }

  _canPlay() {
    return Boolean(this.ctx && this.ctx.state === 'running' && this.previewDuckGain && !this.muted);
  }

  /**
   * Schedule heavy beat electronic kick (steps 0, 2, 4, 6).
   */
  scheduleKick(time, intensity = 1) {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    const peak = 0.42 * intensity;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);

    osc.connect(gain);
    gain.connect(this.previewDuckGain);
    osc.start(time);
    osc.stop(time + 0.17);
  }

  /**
   * Schedule subtle off-beat sub pulse (steps 1, 3, 5, 7).
   */
  scheduleSubTick(time) {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(88, time);
    osc.frequency.exponentialRampToValueAtTime(55, time + 0.05);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.11, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.065);

    osc.connect(gain);
    gain.connect(this.previewDuckGain);
    osc.start(time);
    osc.stop(time + 0.07);
  }

  /**
   * Schedule the signature synth voice for each of the 6 circuit chips.
   */
  scheduleChipVoice(chipId, noteIndex, time, level = 1, isOverclocked = false) {
    if (!this._canPlay()) return;
    const idx = Math.abs(Math.floor(noteIndex || 0)) % PENTATONIC_MID_HZ.length;
    const gainBoost = 1 + (Math.max(1, level) - 1) * 0.12;

    switch (chipId) {
      case 'PULSE_CORE':
        this._playTriangleBass(PENTATONIC_BASS_HZ[idx], time, 0.22 * gainBoost);
        break;
      case 'TRI_PRISM':
        this._playSawChord(PENTATONIC_MID_HZ[idx], time, 0.14 * gainBoost);
        break;
      case 'PHASE_PIERCE':
        this._playSinePitchBend(PENTATONIC_HIGH_HZ[idx], time, 0.15 * gainBoost);
        break;
      case 'RICOCHET':
        this._playSquarePluck(PENTATONIC_MID_HZ[(idx + 2) % PENTATONIC_MID_HZ.length], time, 0.13 * gainBoost);
        break;
      case 'GRAVITY_WELL':
        this._playNoiseSweep(time, 0.16 * gainBoost);
        break;
      case 'OVERCLOCK':
        this._playHiHat(time, 0.15 * gainBoost);
        this._playHiHat(time + 0.125, 0.11 * gainBoost);
        break;
      default:
        this._playTriangleBass(PENTATONIC_BASS_HZ[0], time, 0.12);
        break;
    }

    if (isOverclocked && chipId !== 'OVERCLOCK') {
      this._playHiHat(time + 0.125, 0.09);
    }
  }

  _playTriangleBass(freq, time, peak) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(gain);
    gain.connect(this.previewDuckGain);
    osc.start(time);
    osc.stop(time + 0.19);
  }

  _playSawChord(freq, time, peak) {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, time);
    filter.frequency.exponentialRampToValueAtTime(650, time + 0.18);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.2);

    [freq, freq * 1.498].forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + 0.21);
    });

    filter.connect(gain);
    gain.connect(this.previewDuckGain);
  }

  _playSinePitchBend(freq, time, peak) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.335, time + 0.14);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    osc.connect(gain);
    gain.connect(this.previewDuckGain);
    osc.start(time);
    osc.stop(time + 0.17);
  }

  _playSquarePluck(freq, time, peak) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, time);
    filter.frequency.exponentialRampToValueAtTime(420, time + 0.1);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.previewDuckGain);
    osc.start(time);
    osc.stop(time + 0.12);
  }

  _playNoiseSweep(time, peak) {
    if (!this.noiseBuffer) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(5, time);
    filter.frequency.setValueAtTime(1600, time);
    filter.frequency.exponentialRampToValueAtTime(220, time + 0.22);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.23);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.previewDuckGain);
    src.start(time);
    src.stop(time + 0.24);
  }

  _playHiHat(time, peak) {
    if (!this.noiseBuffer) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6500, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.055);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.previewDuckGain);
    src.start(time);
    src.stop(time + 0.06);
  }

  playDashPerfect() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    this._playSinePitchBend(523.25, t, 0.22);
    this._playTriangleBass(261.63, t, 0.2);
  }

  playDashOffBeat() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.linearRampToValueAtTime(95, t + 0.12);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  playEnemyHit(shielded = false) {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = shielded ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(shielded ? 920 : 280, t);
    osc.frequency.exponentialRampToValueAtTime(shielded ? 1280 : 120, t + 0.045);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(shielded ? 0.06 : 0.07, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  playEnemyKill(isBoss = false) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    this._playNoiseSweep(t, isBoss ? 0.34 : 0.14);
    this._playTriangleBass(isBoss ? 110 : 196, t, isBoss ? 0.32 : 0.16);
  }

  playPlayerHit() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    this._playNoiseSweep(t, 0.28);
    this._playSawChord(98, t, 0.24);
  }

  playWaveClear() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    [261.63, 329.63, 392.0, 523.25].forEach((freq, i) => {
      this._playTriangleBass(freq, t + i * 0.07, 0.16);
    });
  }
}
