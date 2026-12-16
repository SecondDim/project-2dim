/**
 * Beat-Circuit localStorage persistence manager.
 * Handles safe load/save, corrupted data recovery, settings, and best-run snapshots.
 */

export const SAVE_STORAGE_KEY = 'beat_circuit_save_v1';

export function createDefaultSaveData() {
  return {
    highScore: 0,
    highestWave: 1,
    clears: 0,
    bestCircuit: null,
    settings: {
      masterVolume: 0.75,
      muted: false,
      audioOffsetMs: 0,
    },
  };
}

function getSafeStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage;
    }
  } catch (_err) {
    return null;
  }
  return null;
}

function sanitizeSlotsSnapshot(slots) {
  if (!Array.isArray(slots)) return [];
  return slots.slice(0, 4).map((slot) => ({
    chipId: slot && typeof slot.chipId === 'string' ? slot.chipId : null,
    level: slot && Number.isFinite(slot.level) ? Math.max(0, Math.min(3, Math.floor(slot.level))) : 0,
    phase: slot && slot.phase === 'even' ? 'even' : 'odd',
  }));
}

export class StorageManager {
  constructor(storageKey = SAVE_STORAGE_KEY, storageBackend = null) {
    this.storageKey = storageKey;
    this.backend = storageBackend || getSafeStorage();
  }

  /**
   * Load and normalize saved data from storage, falling back safely on corruption.
   */
  loadSave() {
    const defaults = createDefaultSaveData();
    if (!this.backend) return defaults;

    try {
      const raw = this.backend.getItem(this.storageKey);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaults;

      const settings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
      const bestCircuit =
        parsed.bestCircuit && typeof parsed.bestCircuit === 'object'
          ? {
              score: Number.isFinite(parsed.bestCircuit.score) ? parsed.bestCircuit.score : 0,
              wave: Number.isFinite(parsed.bestCircuit.wave) ? parsed.bestCircuit.wave : 1,
              slots: sanitizeSlotsSnapshot(parsed.bestCircuit.slots),
            }
          : null;

      return {
        highScore: Number.isFinite(parsed.highScore) ? Math.max(0, parsed.highScore) : 0,
        highestWave: Number.isFinite(parsed.highestWave) ? Math.max(1, parsed.highestWave) : 1,
        clears: Number.isFinite(parsed.clears) ? Math.max(0, parsed.clears) : 0,
        bestCircuit,
        settings: {
          masterVolume: Number.isFinite(settings.masterVolume)
            ? Math.max(0, Math.min(1, settings.masterVolume))
            : defaults.settings.masterVolume,
          muted: Boolean(settings.muted),
          audioOffsetMs: Number.isFinite(settings.audioOffsetMs)
            ? Math.max(-100, Math.min(100, Math.round(settings.audioOffsetMs / 10) * 10))
            : 0,
        },
      };
    } catch (_err) {
      return defaults;
    }
  }

  writeSave(data) {
    if (!this.backend) return false;
    try {
      this.backend.setItem(this.storageKey, JSON.stringify(data));
      return true;
    } catch (_err) {
      return false;
    }
  }

  saveSettings(partialSettings) {
    const current = this.loadSave();
    const next = {
      ...current,
      settings: {
        ...current.settings,
        ...partialSettings,
      },
    };
    next.settings.masterVolume = Math.max(0, Math.min(1, Number(next.settings.masterVolume) || 0));
    next.settings.muted = Boolean(next.settings.muted);
    next.settings.audioOffsetMs = Math.max(
      -100,
      Math.min(100, Math.round((Number(next.settings.audioOffsetMs) || 0) / 10) * 10)
    );
    this.writeSave(next);
    return next;
  }

  recordRunResult({ score, wave, cleared, slots }) {
    const current = this.loadSave();
    const cleanScore = Math.max(0, Math.floor(Number(score) || 0));
    const cleanWave = Math.max(1, Math.floor(Number(wave) || 1));
    const isNewHighScore = cleanScore > current.highScore;

    const next = {
      ...current,
      highScore: Math.max(current.highScore, cleanScore),
      highestWave: Math.max(current.highestWave, cleanWave),
      clears: current.clears + (cleared ? 1 : 0),
      bestCircuit:
        isNewHighScore || !current.bestCircuit
          ? {
              score: cleanScore,
              wave: cleanWave,
              slots: sanitizeSlotsSnapshot(slots),
            }
          : current.bestCircuit,
    };
    this.writeSave(next);
    return { saveData: next, isNewHighScore };
  }

  resetSave() {
    const defaults = createDefaultSaveData();
    this.writeSave(defaults);
    return defaults;
  }
}
