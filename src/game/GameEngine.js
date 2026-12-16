/**
 * Top-level GameEngine coordinating state transitions, BeatScheduler,
 * CombatWorld, Patching Live Preview, CanvasRenderer, InputController, and Storage.
 */

import { BeatScheduler } from '../audio/BeatScheduler.js';
import { SynthEngine } from '../audio/SynthEngine.js';
import { cloneCircuitSlots, createDefaultCircuit, rollChipOffers } from '../circuit/ChipRegistry.js';
import { CombatWorld, WORLD_HEIGHT, WORLD_WIDTH } from '../combat/CombatWorld.js';
import { InputController } from '../input/InputController.js';
import { CanvasRenderer } from '../render/CanvasRenderer.js';
import { StorageManager } from '../storage/StorageManager.js';
import { OverlayManager } from '../ui/OverlayManager.js';

export class GameEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.storage = new StorageManager();
    this.saveData = this.storage.loadSave();

    this.synth = new SynthEngine();
    this.synth.setMasterVolume(this.saveData.settings.masterVolume);
    this.synth.setMuted(this.saveData.settings.muted);

    this.circuitSlots = createDefaultCircuit();
    this.scheduler = new BeatScheduler(this.synth, () => this.circuitSlots);
    this.scheduler.setAudioOffsetMs(this.saveData.settings.audioOffsetMs);

    this.world = new CombatWorld({
      mode: 'combat',
      synth: this.synth,
      getCircuitSlots: () => this.circuitSlots,
    });

    this.previewWorld = new CombatWorld({
      mode: 'preview',
      synth: null,
      getCircuitSlots: () => this.circuitSlots,
    });

    this.renderer = new CanvasRenderer(canvas, WORLD_WIDTH, WORLD_HEIGHT);
    this.state = 'TITLE'; // TITLE | COMBAT | PATCHING | PAUSED | VICTORY | GAMEOVER
    this.previousActiveState = 'COMBAT';
    this.lastFrameTime = 0;
    this.rafId = null;

    this.overlays = new OverlayManager({
      onStartGame: () => this.startNewRun(),
      onToggleMute: () => this.toggleMute(),
      onOpenSettings: () => this.openSettings(),
      onTogglePause: () => this.togglePause(),
      onDash: () => this.triggerDash(),
      onSkipOffer: () => {
        this.world.score += 150;
      },
      onCircuitPreviewChange: (nextSlots) => {
        this.circuitSlots = nextSlots;
      },
      onConfirmPatching: (nextSlots) => {
        this.circuitSlots = nextSlots;
        this.beginWave(this.world.wave + 1);
      },
      onVolumeChange: (val) => {
        this.synth.setMasterVolume(val);
        this.saveData = this.storage.saveSettings({ masterVolume: val });
        this.overlays.syncAudioControls(this.saveData.settings);
      },
      onOffsetChange: (ms) => {
        this.scheduler.setAudioOffsetMs(ms);
        this.saveData = this.storage.saveSettings({ audioOffsetMs: ms });
        this.overlays.syncAudioControls(this.saveData.settings);
      },
      onResume: () => this.resumeFromPause(),
      onRestart: () => this.startNewRun(),
      onReturnTitle: () => this.returnToTitle(),
      onStartEndless: () => this.continueEndlessMode(),
    });

    this.input = new InputController(canvas, WORLD_WIDTH, {
      onDash: () => this.triggerDash(),
      onPauseToggle: () => this.togglePause(),
      onPointerMoveX: (x) => {
        if (this.state === 'COMBAT') {
          this.world.player.targetX = x;
        }
      },
    });

    this.overlays.syncAudioControls(this.saveData.settings);
    this.overlays.showTitle(this.saveData);

    window.addEventListener('resize', () => this.renderer.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'COMBAT') {
        this.pauseGame();
      }
    });
  }

  startLoop() {
    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    const frame = (nowMs) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameTime) / 1000));
      this.lastFrameTime = nowMs;
      this.tick(dt);
      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  async startNewRun() {
    await this.synth.unlock();
    this.circuitSlots = createDefaultCircuit();
    this.world.resetForNewRun();
    this.synth.setPreviewDuck(false);
    this.scheduler.stop();
    this.scheduler.start(true);
    this.beginWave(1);
  }

  beginWave(waveNumber) {
    this.overlays.hideAllOverlays();
    this.overlays.setHudMode('COMBAT');
    this.synth.setPreviewDuck(false);
    this.state = 'COMBAT';
    this.input.clearKeys();
    const spec = this.world.startWave(waveNumber);
    this.world.spawnFloatingText(WORLD_WIDTH / 2, 360, spec.titleZh, '#00F5D4', 1.35);
  }

  continueEndlessMode() {
    this.enterPatchingPhase(true);
  }

  enterPatchingPhase(fromVictory = false) {
    this.state = 'PATCHING';
    this.synth.setPreviewDuck(true);
    this.previewWorld.setupPreviewTargets();
    const shieldHealed = !fromVictory && this.world.player.shield < this.world.player.maxShield;
    if (!fromVictory) {
      this.world.applyWaveClearReward();
    }
    const offers = rollChipOffers(this.circuitSlots);
    this.overlays.showPatching({
      slots: this.circuitSlots,
      offers,
      nextWave: this.world.wave + 1,
      shieldHealed,
    });
  }

  triggerDash() {
    if (this.state !== 'COMBAT') return;
    const now = this.scheduler.getNow();
    const judgement = this.scheduler.judgeBeatDash(now);
    const moveAxis = this.input.getMoveAxis();
    this.world.executeBeatDash(judgement, moveAxis);
  }

  toggleMute() {
    const nextMuted = !this.synth.muted;
    this.synth.setMuted(nextMuted);
    this.saveData = this.storage.saveSettings({ muted: nextMuted });
    this.overlays.syncAudioControls(this.saveData.settings);
  }

  openSettings() {
    if (this.state === 'COMBAT') {
      this.pauseGame();
    } else if (this.state === 'PATCHING') {
      this.previousActiveState = 'PATCHING';
      this.state = 'PAUSED';
      this.overlays.showSettings(false);
    }
  }

  togglePause() {
    if (this.state === 'COMBAT') {
      this.pauseGame();
    } else if (this.state === 'PAUSED') {
      this.resumeFromPause();
    }
  }

  pauseGame() {
    this.previousActiveState = this.state;
    this.state = 'PAUSED';
    this.scheduler.stop();
    this.overlays.setHudMode('PAUSED');
    this.overlays.showSettings(true);
  }

  resumeFromPause() {
    this.overlays.hideSettings();
    if (this.previousActiveState === 'PATCHING') {
      this.state = 'PATCHING';
      this.overlays.setHudMode('PATCHING');
      return;
    }
    this.state = 'COMBAT';
    this.overlays.setHudMode('COMBAT');
    this.scheduler.start(false);
  }

  returnToTitle() {
    this.scheduler.stop();
    this.synth.setPreviewDuck(false);
    this.state = 'TITLE';
    this.saveData = this.storage.loadSave();
    this.overlays.showTitle(this.saveData);
  }

  finishRun(cleared) {
    this.scheduler.stop();
    this.synth.setPreviewDuck(false);
    this.state = cleared ? 'VICTORY' : 'GAMEOVER';

    const { saveData, isNewHighScore } = this.storage.recordRunResult({
      score: this.world.score,
      wave: this.world.wave,
      cleared,
      slots: cloneCircuitSlots(this.circuitSlots),
    });
    this.saveData = saveData;

    this.overlays.showResult({
      cleared,
      score: this.world.score,
      wave: this.world.wave,
      maxCombo: this.world.maxCombo,
      isNewHighScore,
      slots: this.circuitSlots,
    });
  }

  tick(dt) {
    const nowSec = this.scheduler.getNow();
    const dueEvents = this.scheduler.consumeDueEvents(nowSec);

    if (this.state === 'COMBAT') {
      for (const evt of dueEvents) {
        this.world.onBeatStep(evt);
      }
      const moveAxis = this.input.getMoveAxis();
      this.world.update(dt, moveAxis);

      if (this.world.gameOverFlag) {
        this.finishRun(false);
      } else if (this.world.waveClearedFlag) {
        this.synth.playWaveClear();
        if (this.world.wave === 10) {
          this.finishRun(true);
        } else {
          this.enterPatchingPhase(false);
        }
      }
    } else if (this.state === 'PATCHING') {
      for (const evt of dueEvents) {
        this.previewWorld.onBeatStep(evt);
      }
      this.previewWorld.update(dt, 0);
      const previewCanvas = this.overlays.getPreviewCanvas();
      this.renderer.renderPreview(
        previewCanvas,
        this.previewWorld,
        this.circuitSlots,
        this.scheduler.currentStepIndex,
        this.scheduler.getStepProgress(nowSec)
      );
    }

    const heavyInfo = this.scheduler.getNearestHeavyBeatInfo(nowSec);
    this.renderer.renderMain(this.world, this.circuitSlots, {
      stepIndex: this.scheduler.currentStepIndex,
      stepProgress: this.scheduler.getStepProgress(nowSec),
      nearHeavyMs: heavyInfo.deltaMs,
    });
  }
}
