/**
 * Wave progression director for Beat-Circuit.
 * Authors Waves 1-9, Wave 10 Boss (Metronome Core), and Wave 11+ Endless Overclock.
 */

import { Enemy } from '../combat/Entities.js';

export const ENEMY_BASE_STATS = {
  BEAT_DRONE: { hp: 20, radius: 16, scoreValue: 100 },
  PHASE_GUARD: { hp: 45, radius: 20, scoreValue: 220 },
  RESONATOR: { hp: 80, radius: 22, scoreValue: 320 },
  METRONOME_CORE: { hp: 1200, radius: 42, scoreValue: 2500 },
  PHASE_NODE: { hp: 180, radius: 18, scoreValue: 400 },
};

function makeEnemy(type, x, y, hpScale = 1, extra = {}) {
  const stats = ENEMY_BASE_STATS[type];
  return new Enemy({
    type,
    x,
    y,
    hp: Math.round(stats.hp * hpScale),
    radius: stats.radius,
    scoreValue: Math.round(stats.scoreValue * Math.max(1, hpScale * 0.7)),
    ...extra,
  });
}

function layoutRow(type, count, y, xMin = 100, xMax = 500, hpScale = 1) {
  const enemies = [];
  if (count <= 0) return enemies;
  if (count === 1) {
    enemies.push(makeEnemy(type, (xMin + xMax) / 2, y, hpScale));
    return enemies;
  }
  const step = (xMax - xMin) / (count - 1);
  for (let i = 0; i < count; i += 1) {
    enemies.push(makeEnemy(type, xMin + i * step, y, hpScale));
  }
  return enemies;
}

export function isBossWave(waveNumber) {
  return waveNumber === 10 || (waveNumber > 10 && waveNumber % 5 === 0);
}

export function createWaveSpec(waveNumber) {
  const wave = Math.max(1, Math.floor(waveNumber));
  const hpScale = wave <= 10 ? 1 : Math.pow(1.22, wave - 10);
  const dronesCanFire = wave >= 3;

  if (isBossWave(wave)) {
    const boss = makeEnemy('METRONOME_CORE', 300, 195, hpScale, { stepGroup: 'boss' });
    const leftNode = makeEnemy('PHASE_NODE', 190, 195, hpScale, {
      stepGroup: 'boss_node',
      parentId: boss.id,
    });
    const rightNode = makeEnemy('PHASE_NODE', 410, 195, hpScale, {
      stepGroup: 'boss_node',
      parentId: boss.id,
    });
    return {
      wave,
      isBoss: true,
      dronesCanFire: true,
      titleZh: wave === 10 ? '第 10 波：節拍主核' : `第 ${wave} 波：超頻主核`,
      enemies: [boss, leftNode, rightNode],
    };
  }

  let enemies = [];
  switch (wave) {
    case 1:
      enemies = [...layoutRow('BEAT_DRONE', 6, 175, 110, 490)];
      break;
    case 2:
      enemies = [
        ...layoutRow('PHASE_GUARD', 1, 165, 200, 400),
        ...layoutRow('BEAT_DRONE', 4, 225, 130, 470),
        ...layoutRow('BEAT_DRONE', 4, 275, 130, 470),
      ];
      break;
    case 3:
      enemies = [
        ...layoutRow('PHASE_GUARD', 2, 165, 190, 410),
        ...layoutRow('BEAT_DRONE', 6, 230, 105, 495),
      ];
      break;
    case 4:
      enemies = [
        ...layoutRow('RESONATOR', 1, 155, 250, 350),
        ...layoutRow('PHASE_GUARD', 2, 215, 185, 415),
        ...layoutRow('BEAT_DRONE', 6, 275, 105, 495),
      ];
      break;
    case 5:
      enemies = [
        ...layoutRow('RESONATOR', 1, 150, 250, 350),
        ...layoutRow('PHASE_GUARD', 3, 210, 145, 455),
        ...layoutRow('BEAT_DRONE', 4, 270, 140, 460),
        ...layoutRow('BEAT_DRONE', 4, 320, 140, 460),
      ];
      break;
    case 6:
      enemies = [
        ...layoutRow('RESONATOR', 2, 150, 195, 405),
        ...layoutRow('PHASE_GUARD', 3, 215, 145, 455),
        ...layoutRow('BEAT_DRONE', 4, 275, 135, 465),
        ...layoutRow('BEAT_DRONE', 4, 325, 135, 465),
      ];
      break;
    case 7:
      enemies = [
        ...layoutRow('RESONATOR', 1, 145, 250, 350),
        ...layoutRow('PHASE_GUARD', 3, 200, 145, 455),
        ...layoutRow('BEAT_DRONE', 6, 255, 95, 505),
        ...layoutRow('BEAT_DRONE', 6, 305, 95, 505),
      ];
      break;
    case 8:
      enemies = [
        ...layoutRow('RESONATOR', 2, 150, 195, 405),
        ...layoutRow('PHASE_GUARD', 4, 215, 120, 480),
        ...layoutRow('BEAT_DRONE', 6, 280, 105, 495),
      ];
      break;
    case 9:
      enemies = [
        ...layoutRow('RESONATOR', 3, 145, 155, 445),
        ...layoutRow('PHASE_GUARD', 4, 205, 120, 480),
        ...layoutRow('BEAT_DRONE', 5, 265, 110, 490),
        ...layoutRow('BEAT_DRONE', 5, 315, 110, 490),
      ];
      break;
    default: {
      // Wave 11+ Endless Overclock procedural formation
      const extra = wave - 10;
      const resonators = Math.min(4, 2 + Math.floor(extra / 2));
      const guards = Math.min(6, 3 + Math.floor(extra / 2));
      const drones = Math.min(14, 8 + extra);
      const halfDrones = Math.ceil(drones / 2);
      enemies = [
        ...layoutRow('RESONATOR', resonators, 145, 125, 475, hpScale),
        ...layoutRow('PHASE_GUARD', guards, 205, 105, 495, hpScale),
        ...layoutRow('BEAT_DRONE', halfDrones, 265, 95, 505, hpScale),
        ...layoutRow('BEAT_DRONE', drones - halfDrones, 315, 95, 505, hpScale),
      ];
      break;
    }
  }

  return {
    wave,
    isBoss: false,
    dronesCanFire,
    titleZh: wave > 10 ? `無盡超頻 WAVE ${wave}` : `WAVE ${wave}`,
    enemies,
  };
}
