/**
 * Dual-clock Web Audio lookahead beat scheduler.
 * Uses AudioContext.currentTime (or fallback clock) as the sole timing truth.
 */

import { getChipDefinition } from '../circuit/ChipRegistry.js';

export const DEFAULT_BPM = 120;
export const STEPS_PER_BAR = 8;
export const STEP_DURATION_SEC = 60 / DEFAULT_BPM / 2; // 0.25s (250ms)
export const HEAVY_BEAT_INTERVAL_SEC = STEP_DURATION_SEC * 2; // 0.50s (500ms)
export const BEAT_DASH_WINDOW_MS = 120;
export const BEAT_DASH_LOCKOUT_SEC = 0.5;

/**
 * Human beat 1,3,5,7 correspond to 0-indexed stepIndex 0,2,4,6.
 */
export function isOddBeat(stepIndex) {
  return ((stepIndex % STEPS_PER_BAR) + STEPS_PER_BAR) % STEPS_PER_BAR % 2 === 0;
}

/**
 * Human beat 2,4,6,8 correspond to 0-indexed stepIndex 1,3,5,7.
 */
export function isEvenBeat(stepIndex) {
  return !isOddBeat(stepIndex);
}

export class BeatScheduler {
  constructor(synthEngine, getCircuitSlotsFn) {
    this.synth = synthEngine;
    this.getCircuitSlots = typeof getCircuitSlotsFn === 'function' ? getCircuitSlotsFn : () => [];

    this.bpm = DEFAULT_BPM;
    this.stepsPerBar = STEPS_PER_BAR;
    this.stepDuration = STEP_DURATION_SEC;
    this.lookaheadMs = 25;
    this.scheduleAheadSec = 0.1;

    this.audioOffsetMs = 0;
    this.isRunning = false;
    this.timerId = null;

    this.startAudioTime = 0;
    this.nextStepTime = 0;
    this.scheduledStepCounter = 0;

    this.currentStepIndex = 0;
    this.currentBarIndex = 0;
    this.lastStepVisualTime = 0;

    this.visualEventQueue = [];
    this.lastDashedHeavyIndex = -1;
    this.dashLockUntil = 0;
  }

  setAudioOffsetMs(offsetMs) {
    const clamped = Math.max(-100, Math.min(100, Math.round((Number(offsetMs) || 0) / 10) * 10));
    this.audioOffsetMs = clamped;
  }

  getAudioOffsetSec() {
    return this.audioOffsetMs / 1000;
  }

  getNow() {
    return this.synth.getCurrentTime();
  }

  start(resetClock = true) {
    if (this.isRunning) return;
    const now = this.getNow();
    if (resetClock || this.startAudioTime === 0) {
      this.startAudioTime = now + 0.04;
      this.nextStepTime = this.startAudioTime;
      this.scheduledStepCounter = 0;
      this.currentStepIndex = 0;
      this.currentBarIndex = 0;
      this.lastStepVisualTime = this.startAudioTime;
      this.visualEventQueue = [];
      this.lastDashedHeavyIndex = -1;
      this.dashLockUntil = 0;
    } else {
      // Resume cleanly aligned to step grid
      this.nextStepTime = now + 0.04;
    }

    this.isRunning = true;
    this._tick();
    this.timerId = setInterval(() => this._tick(), this.lookaheadMs);
  }

  stop() {
    this.isRunning = false;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  _tick() {
    if (!this.isRunning) return;
    const now = this.getNow();
    while (this.nextStepTime < now + this.scheduleAheadSec) {
      this._scheduleStep(this.scheduledStepCounter, this.nextStepTime);
      this.nextStepTime += this.stepDuration;
      this.scheduledStepCounter += 1;
    }
  }

  _scheduleStep(globalStep, audioTime) {
    const stepIndex = globalStep % this.stepsPerBar;
    const barIndex = Math.floor(globalStep / this.stepsPerBar);
    const beatPairIndex = Math.floor(stepIndex / 2);

    if (isOddBeat(stepIndex)) {
      this.synth.scheduleKick(audioTime, stepIndex === 0 ? 1.0 : 0.85);
    } else {
      this.synth.scheduleSubTick(audioTime);
    }

    const slots = this.getCircuitSlots() || [];
    const activeSlot = slots[beatPairIndex];
    const desiredStep = beatPairIndex * 2 + (activeSlot && activeSlot.phase === 'even' ? 1 : 0);

    if (activeSlot && activeSlot.chipId && stepIndex === desiredStep) {
      const prevSlot = beatPairIndex > 0 ? slots[beatPairIndex - 1] : null;
      const isOverclocked = Boolean(prevSlot && prevSlot.chipId === 'OVERCLOCK');
      const def = getChipDefinition(activeSlot.chipId);
      const noteIndex = def ? def.defaultNoteIndex : beatPairIndex;
      this.synth.scheduleChipVoice(activeSlot.chipId, noteIndex, audioTime, activeSlot.level, isOverclocked);
    } else if (stepIndex === beatPairIndex * 2 && (!activeSlot || !activeSlot.chipId)) {
      // Fallback soft pulse for empty trigger beat
      this.synth.scheduleChipVoice('PULSE_CORE', 0, audioTime, 1, false);
    }

    this.visualEventQueue.push({
      globalStep,
      stepIndex,
      barIndex,
      beatPairIndex,
      audioTime,
      visualTime: audioTime + this.getAudioOffsetSec(),
    });
  }

  consumeDueEvents(nowSec = this.getNow()) {
    const due = [];
    while (this.visualEventQueue.length > 0 && this.visualEventQueue[0].visualTime <= nowSec) {
      const evt = this.visualEventQueue.shift();
      this.currentStepIndex = evt.stepIndex;
      this.currentBarIndex = evt.barIndex;
      this.lastStepVisualTime = evt.visualTime;
      due.push(evt);
    }
    return due;
  }

  getStepProgress(nowSec = this.getNow()) {
    if (!this.startAudioTime) return 0;
    const elapsed = Math.max(0, nowSec - (this.startAudioTime + this.getAudioOffsetSec()));
    return (elapsed % this.stepDuration) / this.stepDuration;
  }

  getNearestHeavyBeatInfo(nowSec = this.getNow()) {
    const anchor = this.startAudioTime + this.getAudioOffsetSec();
    const k = Math.round((nowSec - anchor) / HEAVY_BEAT_INTERVAL_SEC);
    const nearestHeavyTime = anchor + k * HEAVY_BEAT_INTERVAL_SEC;
    const deltaMs = Math.abs(nowSec - nearestHeavyTime) * 1000;
    return { heavyIndex: k, nearestHeavyTime, deltaMs };
  }

  /**
   * Analytical Beat Dash judgement against the nearest heavy beat (steps 0, 2, 4, 6).
   */
  judgeBeatDash(nowSec = this.getNow()) {
    if (nowSec < this.dashLockUntil) {
      return {
        ok: false,
        rating: 'LOCKED',
        reason: 'LOCKED',
        deltaMs: 0,
        lockRemainingMs: Math.max(0, (this.dashLockUntil - nowSec) * 1000),
      };
    }

    const { heavyIndex, deltaMs } = this.getNearestHeavyBeatInfo(nowSec);
    if (deltaMs <= BEAT_DASH_WINDOW_MS) {
      if (heavyIndex === this.lastDashedHeavyIndex) {
        return {
          ok: false,
          rating: 'LOCKED',
          reason: 'ALREADY_USED',
          deltaMs,
        };
      }
      this.lastDashedHeavyIndex = heavyIndex;
      return {
        ok: true,
        rating: 'PERFECT',
        reason: 'PERFECT',
        deltaMs,
        heavyIndex,
      };
    }

    this.dashLockUntil = nowSec + BEAT_DASH_LOCKOUT_SEC;
    return {
      ok: false,
      rating: 'OFF-BEAT',
      reason: 'OFF_BEAT',
      deltaMs,
    };
  }
}
