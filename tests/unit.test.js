/**
 * Zero-dependency browser unit tests for Beat-Circuit core logic.
 */

import { BeatScheduler } from '../src/audio/BeatScheduler.js';
import { applyChipToSlot, createEmptySlot } from '../src/circuit/ChipRegistry.js';
import {
  compileCircuit,
  executePipelineFire,
  MAX_BULLET_GENERATION,
  MAX_PLAYER_BULLETS,
  triggerBulletEvent,
} from '../src/circuit/CircuitPipeline.js';
import { applyResonatorDeathHeal, CombatWorld, computePhaseShieldDamage } from '../src/combat/CombatWorld.js';
import { Enemy } from '../src/combat/Entities.js';
import { StorageManager } from '../src/storage/StorageManager.js';

function assert(cond, message) {
  if (!cond) {
    throw new Error(message || 'Assertion failed');
  }
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertApprox(actual, expected, eps, label) {
  if (Math.abs(actual - expected) > eps) {
    throw new Error(`${label}: expected ~${expected}, got ${actual}`);
  }
}

export function runAllBeatCircuitTests() {
  const results = [];

  function test(name, fn) {
    try {
      fn();
      results.push({ name, passed: true, error: null });
    } catch (err) {
      results.push({ name, passed: false, error: err && err.message ? err.message : String(err) });
    }
  }

  // 1. Event-Hook Pipeline Order Sensitivity
  test('Pipeline order: [TRI_PRISM -> PHASE_PIERCE] fires 3 piercing bullets immediately', () => {
    const slots = [
      { chipId: 'TRI_PRISM', level: 1, phase: 'odd' },
      { chipId: 'PHASE_PIERCE', level: 1, phase: 'odd' },
      createEmptySlot(),
      createEmptySlot(),
    ];
    const compiled = compileCircuit(slots);
    const bullets = executePipelineFire(compiled, { x: 300, y: 700 }, 'odd');
    assertEqual(bullets.length, 3, 'bullet count onFire');
    bullets.forEach((b, idx) => {
      assertEqual(b.pierceLeft, 2, `bullet[${idx}].pierceLeft`);
    });
  });

  test('Pipeline order: [PHASE_PIERCE -> TRI_PRISM] fires 1 piercing bullet and splits 3 onPierce', () => {
    const slots = [
      { chipId: 'PHASE_PIERCE', level: 1, phase: 'odd' },
      { chipId: 'TRI_PRISM', level: 1, phase: 'odd' },
      createEmptySlot(),
      createEmptySlot(),
    ];
    const compiled = compileCircuit(slots);
    const bullets = executePipelineFire(compiled, { x: 300, y: 700 }, 'odd');
    assertEqual(bullets.length, 1, 'bullet count onFire');
    assertEqual(bullets[0].pierceLeft, 2, 'bullet[0].pierceLeft');

    const splitOnPierce = triggerBulletEvent(
      'onPierce',
      bullets[0],
      { x: 300, y: 300 },
      { hitEnemyId: 'enemy_1' }
    );
    assertEqual(splitOnPierce.length, 3, 'spawned bullets onPierce');
    assertEqual(splitOnPierce[0].generation, 1, 'generation increments to 1');
    assert(splitOnPierce[0].hitEnemyIds.has('enemy_1'), 'newly split bullets ignore pierced enemy briefly');
  });

  test('Pipeline order: [GRAVITY_WELL -> TRI_PRISM] attaches gravityWellSpec and bursts onKill', () => {
    const slots = [
      { chipId: 'GRAVITY_WELL', level: 1, phase: 'odd' },
      { chipId: 'TRI_PRISM', level: 1, phase: 'odd' },
      createEmptySlot(),
      createEmptySlot(),
    ];
    const compiled = compileCircuit(slots);
    const bullets = executePipelineFire(compiled, { x: 300, y: 700 }, 'odd');
    assertEqual(bullets.length, 1, 'bullet count onFire');
    assert(bullets[0].gravityWellSpec !== null, 'gravityWellSpec attached');

    const burstOnKill = triggerBulletEvent('onKill', bullets[0], { x: 250, y: 220 }, { hitEnemyId: 'e2' });
    assertEqual(burstOnKill.length, 3, 'spawned bullets onKill');
  });

  // 2. Overclock & Safety Caps
  test('Overclock doubles next chip trigger ([OVERCLOCK -> TRI_PRISM] => 6 bullets)', () => {
    const slots = [
      { chipId: 'OVERCLOCK', level: 1, phase: 'odd' },
      { chipId: 'TRI_PRISM', level: 1, phase: 'odd' },
      createEmptySlot(),
      createEmptySlot(),
    ];
    const compiled = compileCircuit(slots);
    const bullets = executePipelineFire(compiled, { x: 300, y: 700 }, 'odd');
    assertEqual(bullets.length, 6, 'overclocked tri-prism bullet count');
  });

  test('Safety caps: MAX_BULLET_GENERATION=2 and MAX_PLAYER_BULLETS=180 enforced', () => {
    const slots = [
      { chipId: 'RICOCHET', level: 1, phase: 'odd' },
      { chipId: 'TRI_PRISM', level: 3, phase: 'odd' },
      createEmptySlot(),
      createEmptySlot(),
    ];
    const compiled = compileCircuit(slots);
    const bullets = executePipelineFire(compiled, { x: 300, y: 700 }, 'odd');
    bullets[0].generation = MAX_BULLET_GENERATION;
    const blocked = triggerBulletEvent('onRicochet', bullets[0], { x: 300, y: 300 }, {});
    assertEqual(blocked.length, 0, 'generation cap blocks further recursion');

    const world = new CombatWorld({ mode: 'combat' });
    const flood = [];
    for (let i = 0; i < 240; i += 1) {
      flood.push(bullets[0]);
    }
    world._pushPlayerBullets(flood);
    assertEqual(world.playerBullets.length, MAX_PLAYER_BULLETS, 'world playerBullets capped at 180');
  });

  // 3. Beat Dash Timing Math
  test('Beat Dash timing window (±120ms PERFECT, duplicate block, OFF-BEAT lockout, audio offset)', () => {
    let fakeTime = 10.0;
    const mockSynth = {
      getCurrentTime: () => fakeTime,
      scheduleKick: () => {},
      scheduleSubTick: () => {},
      scheduleChipVoice: () => {},
    };
    const scheduler = new BeatScheduler(mockSynth, () => []);
    scheduler.startAudioTime = 10.0;

    // Within +115ms -> PERFECT
    const perfectRes = scheduler.judgeBeatDash(10.115);
    assertEqual(perfectRes.ok, true, '115ms within window');
    assertEqual(perfectRes.rating, 'PERFECT', 'rating PERFECT');

    // Immediate second press on same heavy beat -> rejected
    const dupRes = scheduler.judgeBeatDash(10.12);
    assertEqual(dupRes.ok, false, 'duplicate on same beat rejected');
    assertEqual(dupRes.reason, 'ALREADY_USED', 'reason ALREADY_USED');

    // Next heavy beat at 10.500; press at 10.630 (130ms off) -> OFF-BEAT + 500ms lockout
    const offRes = scheduler.judgeBeatDash(10.63);
    assertEqual(offRes.ok, false, '130ms outside window');
    assertEqual(offRes.rating, 'OFF-BEAT', 'rating OFF-BEAT');

    // Within 500ms lockout at 11.000 -> LOCKED
    const lockedRes = scheduler.judgeBeatDash(11.0);
    assertEqual(lockedRes.ok, false, 'within lockout');
    assertEqual(lockedRes.reason, 'LOCKED', 'reason LOCKED');

    // Audio offset +60ms shifts heavy beat 12.000 -> 12.060; 12.175 is 115ms off -> PERFECT
    scheduler.setAudioOffsetMs(60);
    const offsetRes = scheduler.judgeBeatDash(12.175);
    assertEqual(offsetRes.ok, true, 'offset-shifted beat 115ms within window');
    assertEqual(offsetRes.rating, 'PERFECT', 'offset PERFECT');
  });

  // 4. Phase Guard & Resonator Combat Rules
  test('Phase Guard damage rules: odd beat 10% vs even beat/bullet 100% and 115% resonance', () => {
    const oddShotOddBeat = computePhaseShieldDamage(100, 0, 'odd');
    assertApprox(oddShotOddBeat.damage, 10, 0.001, 'odd beat + odd bullet = 10%');
    assertEqual(oddShotOddBeat.shielded, true, 'shielded flag true');

    const oddShotEvenBeat = computePhaseShieldDamage(100, 1, 'odd');
    assertApprox(oddShotEvenBeat.damage, 100, 0.001, 'even beat = 100%');
    assertEqual(oddShotEvenBeat.shielded, false, 'shielded flag false');

    const evenShotOddBeat = computePhaseShieldDamage(100, 0, 'even');
    assertApprox(evenShotOddBeat.damage, 100, 0.001, 'even-phase bullet = 100%');

    const resonance = computePhaseShieldDamage(100, 1, 'even');
    assertApprox(resonance.damage, 115, 0.001, 'even beat + even bullet = 115%');
    assertEqual(resonance.resonance, true, 'resonance flag true');
  });

  test('Resonator death heals nearby enemies within 150px by 30% maxHp and skips when alone', () => {
    const resonator = new Enemy({ type: 'RESONATOR', x: 300, y: 200, hp: 0 });
    resonator.dead = true;
    const solo = applyResonatorDeathHeal(resonator, [resonator], 150, 0.3);
    assertEqual(solo.length, 0, 'no heal when alone');

    const nearDrone = new Enemy({ type: 'BEAT_DRONE', x: 380, y: 200, hp: 20 });
    nearDrone.hp = 5;
    const farDrone = new Enemy({ type: 'BEAT_DRONE', x: 520, y: 200, hp: 20 });
    farDrone.hp = 5;

    const healed = applyResonatorDeathHeal(resonator, [resonator, nearDrone, farDrone], 150, 0.3);
    assertEqual(healed.length, 1, 'only nearby enemy healed');
    assertEqual(nearDrone.hp, 11, '20 * 0.3 = +6 hp => 11');
    assertEqual(farDrone.hp, 5, 'far enemy untouched');
  });

  // 5. Chip Merge & Storage
  test('Chip merge caps at Lv.3 and StorageManager recovers from corrupted JSON', () => {
    let slots = [createEmptySlot(), createEmptySlot(), createEmptySlot(), createEmptySlot()];
    slots = applyChipToSlot(slots, 0, 'PULSE_CORE').slots;
    assertEqual(slots[0].level, 1, 'install Lv.1');
    slots = applyChipToSlot(slots, 0, 'PULSE_CORE').slots;
    assertEqual(slots[0].level, 2, 'merge Lv.2');
    slots = applyChipToSlot(slots, 0, 'PULSE_CORE').slots;
    assertEqual(slots[0].level, 3, 'merge Lv.3');
    const fourth = applyChipToSlot(slots, 0, 'PULSE_CORE');
    assertEqual(fourth.slots[0].level, 3, 'capped at Lv.3');

    const mem = new Map();
    const mockBackend = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
    };
    mockBackend.setItem('beat_circuit_save_v1', '{{{corrupted_json');
    const storage = new StorageManager('beat_circuit_save_v1', mockBackend);
    const recovered = storage.loadSave();
    assertEqual(recovered.highScore, 0, 'recovered default highScore');

    const { isNewHighScore } = storage.recordRunResult({
      score: 4200,
      wave: 6,
      cleared: false,
      slots,
    });
    assertEqual(isNewHighScore, true, 'records new high score');
    const loaded = storage.loadSave();
    assertEqual(loaded.highScore, 4200, 'persisted highScore');
    assertEqual(loaded.bestCircuit.slots[0].chipId, 'PULSE_CORE', 'persisted bestCircuit slot 0');
  });

  const passed = results.filter((r) => r.passed).length;
  const failed = results.length - passed;
  return { total: results.length, passed, failed, results };
}

export function renderTestReport(container) {
  const report = runAllBeatCircuitTests();
  if (typeof console !== 'undefined') {
    console.log(`[Beat-Circuit Tests] Passed: ${report.passed}/${report.total}, Failed: ${report.failed}`);
    for (const r of report.results) {
      if (!r.passed) console.error(`FAIL: ${r.name} -> ${r.error}`);
    }
  }
  if (!container) return report;

  const summary = document.createElement('div');
  summary.id = 'test-summary';
  summary.dataset.passed = String(report.passed);
  summary.dataset.failed = String(report.failed);
  summary.dataset.total = String(report.total);
  summary.style.cssText =
    'padding:14px 18px;border-radius:8px;margin-bottom:14px;font-weight:700;font-size:16px;' +
    (report.failed === 0
      ? 'background:#072c24;border:1px solid #00f5d4;color:#00f5d4;'
      : 'background:#330c12;border:1px solid #ff595e;color:#ff595e;');
  summary.textContent = `Beat-Circuit Unit Tests: ${report.passed} / ${report.total} PASSED (${report.failed} FAILED)`;

  const list = document.createElement('ul');
  list.style.cssText = 'list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px;';
  for (const r of report.results) {
    const li = document.createElement('li');
    li.style.cssText =
      'padding:10px 12px;border-radius:6px;background:#0e1428;border:1px solid ' +
      (r.passed ? '#1c4d45' : '#ff595e');
    li.textContent = (r.passed ? '✔ PASS: ' : '✘ FAIL: ') + r.name + (r.error ? ` (${r.error})` : '');
    list.appendChild(li);
  }

  container.innerHTML = '';
  container.appendChild(summary);
  container.appendChild(list);
  return report;
}
