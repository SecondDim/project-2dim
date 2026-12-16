/**
 * Core combat entity classes for Beat-Circuit.
 * Pure data structures used by CombatWorld, CircuitPipeline, and CanvasRenderer.
 */

let nextEntityUid = 1;

export function allocateEntityId(prefix = 'ent') {
  const id = `${prefix}_${nextEntityUid}`;
  nextEntityUid += 1;
  return id;
}

export class PlayerShip {
  constructor(x = 300, y = 725) {
    this.x = x;
    this.y = y;
    this.targetX = null;
    this.radius = 16;
    this.speed = 360;
    this.shield = 4;
    this.maxShield = 4;
    this.invulnTimer = 0;
    this.overdriveTimer = 0;
    this.dashLockTimer = 0;
    this.lastMoveDir = 1;
    this.afterimages = [];
  }
}

export class Bullet {
  constructor(opts) {
    this.id = allocateEntityId('b');
    this.isPlayer = opts.isPlayer !== false;
    this.x = opts.x;
    this.y = opts.y;
    this.vx = opts.vx;
    this.vy = opts.vy;
    this.radius = opts.radius || (this.isPlayer ? 4.5 : 5);
    this.damage = opts.damage || 8;
    this.color = opts.color || '#00F5D4';
    this.firedPhase = opts.firedPhase || 'odd';
    this.firstHitCritBonus = opts.firstHitCritBonus || 0;
    this.hasHitBefore = false;

    this.pierceLeft = opts.pierceLeft || 0;
    this.pierceDmgStep = opts.pierceDmgStep || 0;
    this.hitEnemyIds = new Map();
    if (opts.ignoreEnemyId) {
      this.hitEnemyIds.set(opts.ignoreEnemyId, 0.18);
    }

    this.ricochetLeft = opts.ricochetLeft || 0;
    this.ricochetDmgBonus = opts.ricochetDmgBonus || 0;
    this.gravityWellSpec = opts.gravityWellSpec || null;

    this.hooks = opts.hooks || { onPierce: [], onRicochet: [], onKill: [] };
    this.generation = opts.generation || 0;
    this.trail = [];
    this.age = 0;
    this.dead = false;
  }
}

export class Enemy {
  constructor(opts) {
    this.id = allocateEntityId('e');
    this.type = opts.type; // 'BEAT_DRONE' | 'PHASE_GUARD' | 'RESONATOR' | 'METRONOME_CORE' | 'PHASE_NODE'
    this.x = opts.x;
    this.y = opts.y;
    this.hp = opts.hp;
    this.maxHp = opts.hp;
    this.radius = opts.radius || 18;
    this.scoreValue = opts.scoreValue || 100;
    this.shieldActive = false;
    this.direction = opts.direction || 1;
    this.stepGroup = opts.stepGroup || 'formation';
    this.barsAlive = 0;
    this.bossPhase = 1;
    this.parentId = opts.parentId || null;
    this.hitFlashTimer = 0;
    this.healFlashTimer = 0;
    this.rotation = 0;
    this.dead = false;

    // Boss laser state (Phase 2)
    this.laserState = null; // { phase: 'warn' | 'fire', x: number, width: number, timer: number }
  }
}

export class GravityWell {
  constructor(opts) {
    this.id = allocateEntityId('gw');
    this.x = opts.x;
    this.y = opts.y;
    this.radius = opts.radius || 95;
    this.duration = opts.duration || 1.5;
    this.elapsed = 0;
    this.dps = opts.dps || 8;
    this.pullForce = opts.pullForce || 210;
    this.color = opts.color || '#00BBF9';
    this.dead = false;
  }
}

export class Particle {
  constructor(opts) {
    this.x = opts.x;
    this.y = opts.y;
    this.vx = opts.vx;
    this.vy = opts.vy;
    this.size = opts.size || 3;
    this.color = opts.color || '#00F5D4';
    this.life = opts.life || 0.45;
    this.maxLife = this.life;
    this.rotation = opts.rotation || 0;
    this.rotSpeed = opts.rotSpeed || 0;
    this.shape = opts.shape || 'line';
  }
}

export class ShockwaveRing {
  constructor(opts) {
    this.x = opts.x;
    this.y = opts.y;
    this.startRadius = opts.startRadius || 8;
    this.endRadius = opts.endRadius || 90;
    this.color = opts.color || '#00F5D4';
    this.life = opts.life || 0.35;
    this.maxLife = this.life;
  }
}

export class FloatingText {
  constructor(opts) {
    this.x = opts.x;
    this.y = opts.y;
    this.text = opts.text;
    this.color = opts.color || '#FFFFFF';
    this.life = opts.life || 0.75;
    this.maxLife = this.life;
    this.vy = opts.vy || -42;
    this.scale = opts.scale || 1;
  }
}
