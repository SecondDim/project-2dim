/**
 * Application bootstrap entry point for Beat-Circuit.
 */

import { GameEngine } from './game/GameEngine.js';

function bootBeatCircuit() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  const engine = new GameEngine(canvas);
  engine.startLoop();
  if (typeof window !== 'undefined') {
    window.__beatCircuitEngine = engine;
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootBeatCircuit);
} else {
  bootBeatCircuit();
}
