/**
 * CombatWorld simulates the player ship, enemies, boss mechanics,
 * gravity wells, collisions, and dual combat / patching-preview modes.
 */

import { isEvenBeat, isOddBeat } from '../audio/BeatScheduler.js';
import {
  compileCircuit,
  executePipelineFire,
  MAX_PLAYER_BULLETS,
  triggerBulletEvent,
} from '../circuit/CircuitPipeline.js';
import {
  Bullet,
  Enemy,
  FloatingText,
  GravityWell,
  Particle,
  PlayerShip,
  ShockwaveRing,
} from '../combat/Entities.js';
import { createWaveSpec } from '../combat/WaveDirector.js';

export const WORLD_WIDTH = 600;
export const WORLD_HEIGHT = 900;
export const PLAYFIELD_TOP = 96;
export const DANGER_LINE_Y = 685;
export const PLAYER_START_Y = 720;

/**
 * Pure helper for Phase Guard / Boss shield damage calculation.
 * Full damage when step is even OR bullet was fired on an even-phase slot.
 */
export function computePhaseShieldDamage(baseDamage, stepIndex, firedPhase) {
  const evenBeat = isEvenBeat(stepIndex);
  const evenBullet = firedPhase === 'even';
  if (evenBeat && evenBullet) {
    return { damage: baseDamage * 1.15, shielded: false, resonance: true };
  }
  if (evenBeat || evenBullet) {
    return { damage: baseDamage, shielded: false, resonance: false };
  }
  return { damage: baseDamage * 0.1, shielded: true, resonance: false };
}

/**
 * Resonator on-death pulse: heals nearby living allies within radius by 30% maxHp.
 */
export function applyResonatorDeathHeal(killedEnemy, enemies, radius = 150, healRatio = 0.3) {
  const healed = [];
  for (const other of enemies) {
    if (!other || other.dead || other.id === killedEnemy.id) continue;
    const dist = Math.hypot(other.x - killedEnemy.x, other.y - killedEnemy.y);
    if (dist <= radius) {
      const amount = Math.max(1, Math.round(other.maxHp * healRatio));
      other.hp = Math.min(other.maxHp, other.hp + amount);
      other.healFlashTimer = 0.35;
      healed.push({ enemy: other, amount });
    }
  }
  return healed;
}

export class CombatWorld {
  constructor(options = {}) {
    this.mode = options.mode === 'preview' ? 'preview' : 'combat';
    this.width = this.mode === 'preview' ? 520 : WORLD_WIDTH;
    this.height = this.mode === 'preview' ? 180 : WORLD_HEIGHT;
    this.playfieldTop = this.mode === 'preview' ? 10 : PLAYFIELD_TOP;
    this.dangerLineY = this.mode === 'preview' ? 140 : DANGER_LINE_Y;

    this.synth = options.synth || null;
    this.getCircuitSlots = typeof options.getCircuitSlots === 'function' ? options.getCircuitSlots : () => [];

    this.player = new PlayerShip(this.width / 2, this.mode === 'preview' ? 152 : PLAYER_START_Y);
    this.enemies = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.gravityWells = [];
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];

    this.wave = 1;
    this.dronesCanFire = false;
    this.score = 0;
    this.combo = 1.0;
    this.maxCombo = 1.0;
    this.comboDecayTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;

    this.currentStepIndex = 0;
    this.activeSlotIndex = -1;
    this.slotFlashTimers = [0, 0, 0, 0];
    this.formationDir = 1;

    this.waveClearedFlag = false;
    this.gameOverFlag = false;
    this.previewRespawnTimer = 0;

    if (this.mode === 'preview') {
      this.setupPreviewTargets();
    }
  }

  resetForNewRun() {
    this.player = new PlayerShip(WORLD_WIDTH / 2, PLAYER_START_Y);
    this.enemies = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.gravityWells = [];
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];

    this.wave = 1;
    this.score = 0;
    this.combo = 1.0;
    this.maxCombo = 1.0;
    this.comboDecayTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.waveClearedFlag = false;
    this.gameOverFlag = false;
  }

  startWave(waveNumber) {
    const spec = createWaveSpec(waveNumber);
    this.wave = spec.wave;
    this.dronesCanFire = spec.dronesCanFire;
    this.enemies = spec.enemies;
    this.playerBullets = [];
    this.enemyBullets = [];
    this.gravityWells = [];
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];
    this.formationDir = 1;
    this.waveClearedFlag = false;
    return spec;
  }

  setupPreviewTargets() {
    this.player = new PlayerShip(this.width / 2, 152);
    this.playerBullets = [];
    this.enemyBullets = [];
    this.gravityWells = [];
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];
    this.enemies = [
      new Enemy({
        type: 'BEAT_DRONE',
        x: 155,
        y: 48,
        hp: 36,
        radius: 15,
        scoreValue: 0,
      }),
      new Enemy({
        type: 'PHASE_GUARD',
        x: 365,
        y: 48,
        hp: 9999,
        radius: 17,
        scoreValue: 0,
      }),
    ];
  }

  applyWaveClearReward() {
    if (this.player.shield < this.player.maxShield) {
      this.player.shield += 1;
    }
  }

  addScore(basePoints) {
    const earned = Math.round(basePoints * this.combo);
    this.score += earned;
    return earned;
  }

  bumpCombo(amount = 0.1) {
    this.combo = Math.min(5.0, Math.round((this.combo + amount) * 10) / 10);
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboDecayTimer = 4.0;
  }

  triggerShake(intensity = 5, duration = 0.18) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  spawnFloatingText(x, y, text, color = '#FFFFFF', scale = 1) {
    this.floatingTexts.push(new FloatingText({ x, y, text, color, scale }));
  }

  spawnExplosionParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 70 + Math.random() * 170;
      this.particles.push(
        new Particle({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 3 + Math.random() * 4,
          color,
          life: 0.35 + Math.random() * 0.25,
          rotSpeed: (Math.random() - 0.5) * 10,
        })
      );
    }
    this.rings.push(
      new ShockwaveRing({
        x,
        y,
        startRadius: 6,
        endRadius: 48,
        color,
        life: 0.28,
      })
    );
  }

  executeBeatDash(judgeResult, moveDir) {
    if (!judgeResult.ok) {
      this.player.dashLockTimer = 0.5;
      this.spawnFloatingText(this.player.x, this.player.y - 28, 'OFF-BEAT', '#FF595E', 1.05);
      if (this.synth) this.synth.playDashOffBeat();
      return false;
    }

    const dir = moveDir !== 0 ? Math.sign(moveDir) : this.player.lastMoveDir || 1;
    const oldX = this.player.x;
    const newX = Math.max(30, Math.min(this.width - 30, oldX + dir * 135));

    // Spawn neon afterimages along dash vector
    for (let i = 0; i < 5; i += 1) {
      const t = i / 5;
      this.player.afterimages.push({
        x: oldX + (newX - oldX) * t,
        y: this.player.y,
        life: 0.28 - t * 0.03,
        maxLife: 0.28,
      });
    }

    this.player.x = newX;
    this.player.targetX = null;
    this.player.invulnTimer = 0.35;
    this.player.overdriveTimer = 2.0;
    this.bumpCombo(0.2);
    this.rings.push(
      new ShockwaveRing({
        x: newX,
        y: this.player.y,
        startRadius: 10,
        endRadius: 85,
        color: '#FEE440',
        life: 0.32,
      })
    );
    this.spawnFloatingText(newX, this.player.y - 34, 'PERFECT! x2 OVERDRIVE', '#FEE440', 1.15);
    if (this.synth) this.synth.playDashPerfect();
    return true;
  }

  onBeatStep(stepEvent) {
    const stepIndex = stepEvent.stepIndex;
    this.currentStepIndex = stepIndex;

    const slots = this.getCircuitSlots() || [];
    const beatPairIndex = Math.floor(stepIndex / 2);
    const slot = slots[beatPairIndex];
    const desiredStep = beatPairIndex * 2 + (slot && slot.phase === 'even' ? 1 : 0);

    if (stepIndex === desiredStep) {
      this.activeSlotIndex = beatPairIndex;
      this.slotFlashTimers[beatPairIndex] = 0.22;
      this._firePlayerCircuit(slots, slot ? slot.phase : 'odd');
    }

    if (this.mode === 'preview') {
      for (const e of this.enemies) {
        if (e.type === 'PHASE_GUARD') {
          e.shieldActive = isOddBeat(stepIndex);
        }
      }
      return;
    }

    this._advanceEnemiesOnBeat(stepIndex);
  }

  _firePlayerCircuit(slots, firedPhase) {
    const isOverdrive = this.player.overdriveTimer > 0;
    const compiled = compileCircuit(slots, { overdrive: isOverdrive });
    const origin = { x: this.player.x, y: this.player.y - 18 };
    const spawned = executePipelineFire(compiled, origin, firedPhase);
    this._pushPlayerBullets(spawned);
  }

  _pushPlayerBullets(bullets) {
    for (const b of bullets) {
      if (this.playerBullets.length >= MAX_PLAYER_BULLETS) {
        this.playerBullets.shift();
      }
      this.playerBullets.push(b);
    }
  }

  _advanceEnemiesOnBeat(stepIndex) {
    const odd = isOddBeat(stepIndex);
    const even = isEvenBeat(stepIndex);

    // 1. Beat Drone collective step movement on odd beats
    if (odd) {
      const drones = this.enemies.filter((e) => !e.dead && e.type === 'BEAT_DRONE');
      if (drones.length > 0) {
        const stepX = 26 * this.formationDir;
        let hitEdge = false;
        for (const d of drones) {
          if (d.x + stepX < 34 || d.x + stepX > this.width - 34) {
            hitEdge = true;
            break;
          }
        }
        if (hitEdge) {
          this.formationDir *= -1;
          for (const d of drones) {
            d.y += 32;
          }
        } else {
          for (const d of drones) {
            d.x += stepX;
          }
        }
      }
    }

    // 2. Per-enemy beat actions
    const newlySpawned = [];
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (stepIndex === 0) e.barsAlive += 1;

      if (e.type === 'BEAT_DRONE' && this.dronesCanFire && stepIndex === 0 && e.barsAlive % 2 === 0) {
        if (Math.random() < 0.35) {
          this._spawnEnemyBullet(e.x, e.y + 14, 0, 220, '#00F5D4');
        }
      } else if (e.type === 'PHASE_GUARD') {
        e.shieldActive = odd;
        if (odd && stepIndex === 4) {
          e.y += 8;
        }
        if (even && stepIndex === 5) {
          this._aimEnemyBulletAtPlayer(e.x, e.y + 16, 255, '#FEE440');
        }
      } else if (e.type === 'RESONATOR') {
        if (stepIndex === 0) {
          this.rings.push(
            new ShockwaveRing({
              x: e.x,
              y: e.y,
              startRadius: 12,
              endRadius: 55,
              color: '#F15BB5',
              life: 0.38,
            })
          );
        }
      } else if (e.type === 'METRONOME_CORE') {
        this._advanceBossOnBeat(e, stepIndex, odd, even, newlySpawned);
      } else if (e.type === 'PHASE_NODE') {
        e.shieldActive = odd;
      }
    }

    for (const summoned of newlySpawned) {
      this.enemies.push(summoned);
    }
  }

  _advanceBossOnBeat(boss, stepIndex, odd, even, newlySpawned) {
    boss.bossPhase = boss.hp < boss.maxHp * 0.5 ? 2 : 1;
    boss.shieldActive = odd;

    // Gentle sway
    if (stepIndex === 0 || stepIndex === 4) {
      boss.x = Math.max(120, Math.min(this.width - 120, boss.x + (stepIndex === 0 ? 22 : -22)));
      for (const n of this.enemies) {
        if (!n.dead && n.parentId === boss.id) {
          n.x += stepIndex === 0 ? 22 : -22;
        }
      }
    }

    if (boss.bossPhase === 1) {
      if (odd && (stepIndex === 0 || stepIndex === 4)) {
        this._spawnFanBullets(boss.x, boss.y + 24, 5, 240, 64, '#FEE440');
      }
      if (stepIndex === 2 && boss.barsAlive % 2 === 0) {
        const activeDrones = this.enemies.filter((x) => !x.dead && x.type === 'BEAT_DRONE').length;
        if (activeDrones < 6) {
          newlySpawned.push(new Enemy({ type: 'BEAT_DRONE', x: 95, y: 270, hp: 20, radius: 15, scoreValue: 80 }));
          newlySpawned.push(new Enemy({ type: 'BEAT_DRONE', x: 505, y: 270, hp: 20, radius: 15, scoreValue: 80 }));
        }
      }
    } else {
      // Phase 2: 7-way burst + Beat Laser telegraph on steps 4..7, fire on step 0
      if (odd) {
        this._spawnFanBullets(boss.x, boss.y + 24, 7, 265, 86, '#FF595E', stepIndex === 2 ? 0.14 : 0);
      }
      if (stepIndex === 4) {
        boss.laserState = { phase: 'warn', x: this.player.x, width: 54, timer: 1.0 };
      } else if (stepIndex === 6 && boss.laserState && boss.laserState.phase === 'warn') {
        boss.laserState.x = this.player.x; // Lock target on beat 7 (step 6)
      } else if (stepIndex === 0 && boss.laserState && boss.laserState.phase === 'warn') {
        boss.laserState.phase = 'fire';
        boss.laserState.timer = 0.32;
        this.triggerShake(6, 0.25);
      } else if (even && boss.laserState && boss.laserState.phase === 'fire') {
        boss.laserState = null;
      }
    }
  }

  _spawnEnemyBullet(x, y, vx, vy, color = '#FF595E') {
    this.enemyBullets.push(
      new Bullet({
        isPlayer: false,
        x,
        y,
        vx,
        vy,
        radius: 5.5,
        damage: 1,
        color,
      })
    );
  }

  _aimEnemyBulletAtPlayer(x, y, speed, color) {
    const dx = this.player.x - x;
    const dy = this.player.y - y;
    const dist = Math.hypot(dx, dy) || 1;
    this._spawnEnemyBullet(x, y, (dx / dist) * speed, (dy / dist) * speed, color);
  }

  _spawnFanBullets(x, y, count, speed, spreadDeg, color, angleOffsetRad = 0) {
    const stepRad = (spreadDeg * Math.PI) / 180 / Math.max(1, count - 1);
    const startRad = Math.PI / 2 - ((count - 1) * stepRad) / 2 + angleOffsetRad;
    for (let i = 0; i < count; i += 1) {
      const a = startRad + i * stepRad;
      this._spawnEnemyBullet(x, y, Math.cos(a) * speed, Math.sin(a) * speed, color);
    }
  }

  update(dt, moveAxis = 0) {
    // Timers
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.shakeTimer === 0) this.shakeIntensity = 0;

    for (let i = 0; i < 4; i += 1) {
      this.slotFlashTimers[i] = Math.max(0, this.slotFlashTimers[i] - dt);
    }

    if (this.combo > 1.0) {
      this.comboDecayTimer -= dt;
      if (this.comboDecayTimer <= 0) {
        this.combo = Math.max(1.0, Math.round((this.combo - 0.1) * 10) / 10);
        this.comboDecayTimer = 1.2;
      }
    }

    this._updatePlayer(dt, moveAxis);
    this._updateGravityWells(dt);
    this._updatePlayerBullets(dt);
    this._updateEnemyBullets(dt);
    this._updateBossLasers(dt);
    this._updateEnemies(dt);
    this._updateEffects(dt);

    if (this.mode === 'preview') {
      this._updatePreviewState(dt);
      return;
    }

    // Check loss / win conditions in combat mode
    if (this.player.shield <= 0) {
      this.gameOverFlag = true;
      return;
    }

    for (const e of this.enemies) {
      if (!e.dead && e.y + e.radius >= this.dangerLineY) {
        this.player.shield = 0;
        this.gameOverFlag = true;
        return;
      }
    }

    const remaining = this.enemies.filter((e) => !e.dead);
    if (remaining.length === 0) {
      this.waveClearedFlag = true;
    }
  }

  _updatePlayer(dt, moveAxis) {
    const p = this.player;
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.overdriveTimer = Math.max(0, p.overdriveTimer - dt);
    p.dashLockTimer = Math.max(0, p.dashLockTimer - dt);

    if (this.mode !== 'preview') {
      if (moveAxis !== 0) {
        p.targetX = null;
        p.lastMoveDir = Math.sign(moveAxis);
        p.x += moveAxis * p.speed * dt;
      } else if (p.targetX !== null) {
        const diff = p.targetX - p.x;
        if (Math.abs(diff) > 1.5) {
          p.lastMoveDir = Math.sign(diff);
          const maxStep = p.speed * 1.4 * dt;
          p.x += Math.abs(diff) <= maxStep ? diff : Math.sign(diff) * maxStep;
        }
      }
      p.x = Math.max(26, Math.min(this.width - 26, p.x));
    }

    p.afterimages = p.afterimages.filter((a) => {
      a.life -= dt;
      return a.life > 0;
    });
  }

  _updateGravityWells(dt) {
    const remaining = [];
    for (const gw of this.gravityWells) {
      gw.elapsed += dt;
      if (gw.elapsed >= gw.duration) continue;

      for (const e of this.enemies) {
        if (e.dead || e.type === 'METRONOME_CORE' || e.type === 'PHASE_NODE') continue;
        const dx = gw.x - e.x;
        const dy = gw.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 4 && dist <= gw.radius) {
          const pull = gw.pullForce * dt;
          e.x += (dx / dist) * Math.min(pull, dist * 0.5);
          e.y += (dy / dist) * Math.min(pull, dist * 0.5);
          e.hp -= gw.dps * dt;
          if (e.hp <= 0) {
            this._handleEnemyKilled(e, null);
          }
        }
      }
      remaining.push(gw);
    }
    this.gravityWells = remaining;
  }

  _updatePlayerBullets(dt) {
    const active = [];
    const margin = 20;

    for (const b of this.playerBullets) {
      if (b.dead) continue;
      b.age += dt;
      if (b.age > 3.5) continue;

      for (const [eid, ttl] of b.hitEnemyIds.entries()) {
        if (ttl - dt <= 0) b.hitEnemyIds.delete(eid);
        else b.hitEnemyIds.set(eid, ttl - dt);
      }

      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 6) b.trail.shift();

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Wall bounce for Ricochet bullets
      if (b.x <= margin || b.x >= this.width - margin) {
        if (b.ricochetLeft > 0) {
          b.x = Math.max(margin, Math.min(this.width - margin, b.x));
          b.ricochetLeft -= 1;
          b.damage *= 1 + b.ricochetDmgBonus;
          this._redirectRicochet(b, null);
          const extra = triggerBulletEvent('onRicochet', b, { x: b.x, y: b.y }, {});
          this._pushPlayerBullets(extra);
        } else {
          continue;
        }
      }

      if (b.y < this.playfieldTop - 20 || b.y > this.height + 20) {
        continue;
      }

      // Enemy collision check
      let consumed = false;
      for (const e of this.enemies) {
        if (e.dead || b.hitEnemyIds.has(e.id)) continue;
        const dist = Math.hypot(e.x - b.x, e.y - b.y);
        if (dist <= e.radius + b.radius) {
          consumed = this._resolveBulletHitEnemy(b, e);
          if (consumed) break;
        }
      }

      if (!consumed && !b.dead) {
        active.push(b);
      }
    }

    this.playerBullets = active;
  }

  _resolveBulletHitEnemy(bullet, enemy) {
    let rawDamage = bullet.damage;
    if (!bullet.hasHitBefore && bullet.firstHitCritBonus > 0) {
      rawDamage *= 1 + bullet.firstHitCritBonus;
    }
    bullet.hasHitBefore = true;

    let finalDamage = rawDamage;
    let shielded = false;

    if (enemy.type === 'PHASE_GUARD' || enemy.type === 'METRONOME_CORE' || enemy.type === 'PHASE_NODE') {
      const res = computePhaseShieldDamage(rawDamage, this.currentStepIndex, bullet.firedPhase);
      finalDamage = res.damage;
      shielded = res.shielded;
      if (res.resonance && this.mode === 'combat') {
        this.spawnFloatingText(enemy.x, enemy.y - enemy.radius - 8, '共振破盾!', '#00F5D4', 0.9);
      }
    }

    // Vulnerability bonus on Boss if Phase Nodes are destroyed
    if (enemy.type === 'METRONOME_CORE') {
      const aliveNodes = this.enemies.filter((n) => !n.dead && n.parentId === enemy.id).length;
      const destroyedNodes = 2 - aliveNodes;
      if (destroyedNodes > 0) {
        finalDamage *= 1 + destroyedNodes * 0.25;
      }
    }

    enemy.hp -= finalDamage;
    enemy.hitFlashTimer = 0.08;
    if (this.synth) this.synth.playEnemyHit(shielded);

    if (enemy.hp <= 0) {
      this._handleEnemyKilled(enemy, bullet);
    }

    // Check Pierce -> Ricochet -> Consume
    if (bullet.pierceLeft > 0) {
      bullet.pierceLeft -= 1;
      bullet.damage *= 1 + bullet.pierceDmgStep;
      bullet.hitEnemyIds.set(enemy.id, 0.22);
      const extra = triggerBulletEvent('onPierce', bullet, { x: bullet.x, y: bullet.y }, { hitEnemyId: enemy.id });
      this._pushPlayerBullets(extra);
      return false;
    }

    if (bullet.ricochetLeft > 0) {
      bullet.ricochetLeft -= 1;
      bullet.damage *= 1 + bullet.ricochetDmgBonus;
      bullet.hitEnemyIds.set(enemy.id, 0.22);
      this._redirectRicochet(bullet, enemy.id);
      const extra = triggerBulletEvent(
        'onRicochet',
        bullet,
        { x: bullet.x, y: bullet.y },
        { hitEnemyId: enemy.id }
      );
      this._pushPlayerBullets(extra);
      return false;
    }

    bullet.dead = true;
    return true;
  }

  _redirectRicochet(bullet, excludeEnemyId) {
    const speed = Math.hypot(bullet.vx, bullet.vy) || 620;
    let best = null;
    let bestDist = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.id === excludeEnemyId) continue;
      const d = Math.hypot(e.x - bullet.x, e.y - bullet.y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }

    if (best) {
      const dx = best.x - bullet.x;
      const dy = best.y - bullet.y;
      const len = Math.hypot(dx, dy) || 1;
      bullet.vx = (dx / len) * speed;
      bullet.vy = (dy / len) * speed;
    } else {
      bullet.vx = -bullet.vx;
      if (Math.abs(bullet.vy) < 120) bullet.vy = -Math.abs(speed * 0.7);
    }
  }

  _handleEnemyKilled(enemy, killingBullet) {
    if (enemy.dead) return;
    enemy.dead = true;

    const colorMap = {
      BEAT_DRONE: '#00F5D4',
      PHASE_GUARD: '#FEE440',
      RESONATOR: '#F15BB5',
      METRONOME_CORE: '#FF595E',
      PHASE_NODE: '#9B5DE5',
    };
    const fxColor = colorMap[enemy.type] || '#00F5D4';

    if (this.mode === 'preview') {
      enemy.hp = 0;
      this.spawnExplosionParticles(enemy.x, enemy.y, fxColor, 8);
      this.previewRespawnTimer = 0.65;
    } else {
      this.bumpCombo(0.1);
      const pts = this.addScore(enemy.scoreValue);
      this.spawnExplosionParticles(enemy.x, enemy.y, fxColor, enemy.type === 'METRONOME_CORE' ? 28 : 12);
      this.spawnFloatingText(enemy.x, enemy.y - 10, `+${pts}`, fxColor, 0.9);
      this.triggerShake(enemy.type === 'METRONOME_CORE' ? 9 : 3.5, enemy.type === 'METRONOME_CORE' ? 0.35 : 0.12);
      if (this.synth) this.synth.playEnemyKill(enemy.type === 'METRONOME_CORE');

      if (enemy.type === 'RESONATOR') {
        const healed = applyResonatorDeathHeal(enemy, this.enemies, 150, 0.3);
        if (healed.length > 0) {
          this.rings.push(
            new ShockwaveRing({
              x: enemy.x,
              y: enemy.y,
              startRadius: 15,
              endRadius: 150,
              color: '#F15BB5',
              life: 0.42,
            })
          );
          for (const h of healed) {
            this.spawnFloatingText(h.enemy.x, h.enemy.y - 18, `+${h.amount}`, '#4CC9F0', 0.85);
          }
        }
      }
    }

    if (killingBullet && killingBullet.gravityWellSpec) {
      const g = killingBullet.gravityWellSpec;
      this.gravityWells.push(
        new GravityWell({
          x: enemy.x,
          y: enemy.y,
          radius: this.mode === 'preview' ? g.radius * 0.55 : g.radius,
          duration: g.duration,
          dps: g.dps,
          pullForce: g.pullForce,
        })
      );
    }

    if (killingBullet) {
      const extra = triggerBulletEvent('onKill', killingBullet, { x: enemy.x, y: enemy.y }, { hitEnemyId: enemy.id });
      this._pushPlayerBullets(extra);
    }
  }

  _updateEnemyBullets(dt) {
    if (this.mode === 'preview') {
      this.enemyBullets = [];
      return;
    }

    const active = [];
    for (const b of this.enemyBullets) {
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 5) b.trail.shift();

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < -20 || b.x > this.width + 20 || b.y < this.playfieldTop - 20 || b.y > this.height + 20) {
        continue;
      }

      const dist = Math.hypot(b.x - this.player.x, b.y - this.player.y);
      if (dist <= b.radius + this.player.radius - 3) {
        this._damagePlayer();
        continue;
      }
      active.push(b);
    }
    this.enemyBullets = active;
  }

  _updateBossLasers(dt) {
    for (const e of this.enemies) {
      if (e.dead || e.type !== 'METRONOME_CORE' || !e.laserState) continue;
      e.laserState.timer -= dt;
      if (e.laserState.phase === 'fire') {
        const halfW = e.laserState.width / 2;
        if (Math.abs(this.player.x - e.laserState.x) <= halfW + this.player.radius - 4) {
          this._damagePlayer();
        }
      }
      if (e.laserState.timer <= 0 && e.laserState.phase === 'fire') {
        e.laserState = null;
      }
    }
  }

  _damagePlayer() {
    if (this.player.invulnTimer > 0 || this.player.shield <= 0) return;
    this.player.shield -= 1;
    this.player.invulnTimer = 1.1;
    this.combo = 1.0;
    this.triggerShake(7, 0.25);
    this.spawnExplosionParticles(this.player.x, this.player.y, '#FF595E', 14);
    this.spawnFloatingText(this.player.x, this.player.y - 26, 'SHIELD -1', '#FF595E', 1.1);
    if (this.synth) this.synth.playPlayerHit();
  }

  _updateEnemies(dt) {
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      e.healFlashTimer = Math.max(0, e.healFlashTimer - dt);
      e.rotation += dt * (e.type === 'METRONOME_CORE' ? 0.9 : 0.4);
    }
  }

  _updateEffects(dt) {
    this.particles = this.particles.filter((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.rotation += p.rotSpeed * dt;
      p.life -= dt;
      return p.life > 0;
    });

    this.rings = this.rings.filter((r) => {
      r.life -= dt;
      return r.life > 0;
    });

    this.floatingTexts = this.floatingTexts.filter((ft) => {
      ft.y += ft.vy * dt;
      ft.life -= dt;
      return ft.life > 0;
    });
  }

  _updatePreviewState(dt) {
    // Keep preview targets resetting smoothly
    const drone = this.enemies[0];
    const guard = this.enemies[1];
    if (drone && drone.dead) {
      this.previewRespawnTimer -= dt;
      if (this.previewRespawnTimer <= 0) {
        drone.dead = false;
        drone.hp = drone.maxHp;
        drone.x = 155;
        drone.y = 48;
      }
    }
    if (guard && guard.hp < 5000) {
      guard.hp = 9999;
    }
  }
}
