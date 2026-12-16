/**
 * Event-Hook Ballistic Circuit Pipeline Compiler & Executor.
 * Slot ordering determines whether chips modify onFire projectiles directly
 * or hook onto downstream onPierce / onRicochet / onKill lifecycle events.
 */

import { getChipDefinition, getChipLevelSpec } from '../circuit/ChipRegistry.js';
import { Bullet } from '../combat/Entities.js';

export const MAX_PLAYER_BULLETS = 180;
export const MAX_BULLET_GENERATION = 2;
export const BASE_TRIGGER_DAMAGE = 8;
export const BASE_BULLET_SPEED = 620;

function rotateVector(vx, vy, angleRad) {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  return {
    vx: vx * cos - vy * sin,
    vy: vx * sin + vy * cos,
  };
}

/**
 * Compile the 4 circuit slots left-to-right into a staged Event-Hook execution plan.
 */
export function compileCircuit(slots, options = {}) {
  const overdrive = Boolean(options.overdrive);
  const stages = {
    onFire: [],
    onPierce: [],
    onRicochet: [],
    onKill: [],
  };

  let currentStage = 'onFire';
  let pendingOverclock = null;
  let globalSpeedBonus = 0;
  let globalDamageBonus = 0;

  const list = Array.isArray(slots) ? slots : [];
  for (let i = 0; i < list.length; i += 1) {
    const slot = list[i];
    if (!slot || !slot.chipId) continue;

    const spec = getChipLevelSpec(slot.chipId, slot.level || 1);
    if (!spec) continue;

    if (slot.chipId === 'OVERCLOCK') {
      globalSpeedBonus += spec.globalSpeedBonus || 0;
      globalDamageBonus += spec.globalDamageBonus || 0;
      pendingOverclock = {
        repeatCount: (pendingOverclock ? pendingOverclock.repeatCount : 1) * spec.repeatCount,
        nextDamageBonus: (pendingOverclock ? pendingOverclock.nextDamageBonus : 0) + (spec.nextDamageBonus || 0),
      };
      continue;
    }

    const repeatCount = (pendingOverclock ? pendingOverclock.repeatCount : 1) * (overdrive ? 2 : 1);
    const nextDamageBonus = pendingOverclock ? pendingOverclock.nextDamageBonus : 0;
    pendingOverclock = null;

    stages[currentStage].push({
      chipId: slot.chipId,
      level: slot.level || 1,
      spec,
      repeatCount,
      nextDamageBonus,
      color: getChipDefinition(slot.chipId).color,
    });

    if (slot.chipId === 'PHASE_PIERCE') {
      currentStage = 'onPierce';
    } else if (slot.chipId === 'RICOCHET') {
      currentStage = 'onRicochet';
    } else if (slot.chipId === 'GRAVITY_WELL') {
      currentStage = 'onKill';
    }
  }

  // Trailing OVERCLOCK at the end of a circuit doubles the entire onFire volley
  const trailingRepeat = pendingOverclock ? pendingOverclock.repeatCount : 1;

  return {
    stages,
    overdrive,
    trailingRepeat,
    speedMult: 1 + globalSpeedBonus,
    globalDamageMult: 1 + globalDamageBonus,
  };
}

function applyStageOps(initialProjectiles, ops, globalDamageMult) {
  let projectiles = [...initialProjectiles];

  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    const spec = op.spec;
    const bonusMult = (1 + (op.nextDamageBonus || 0)) * globalDamageMult;

    if (op.chipId === 'PULSE_CORE') {
      const next = [];
      const shotsPerBullet = (spec.twinShot ? 2 : 1) * op.repeatCount;
      for (const b of projectiles) {
        const totalDmg = (b.damage + spec.damageBonus) * bonusMult;
        const perShotDmg = spec.twinShot ? totalDmg * spec.twinRatio : totalDmg;
        const speedScale = spec.bulletSpeed / BASE_BULLET_SPEED;

        for (let k = 0; k < shotsPerBullet; k += 1) {
          const offsetIdx = k - (shotsPerBullet - 1) / 2;
          const clone = cloneBulletTemplate(b, {
            x: b.x + offsetIdx * 10,
            vx: b.vx * speedScale,
            vy: b.vy * speedScale,
            damage: perShotDmg,
            color: op.color,
            firstHitCritBonus: Math.max(b.firstHitCritBonus, spec.firstHitCritBonus || 0),
          });
          next.push(clone);
        }
      }
      projectiles = next;
    } else if (op.chipId === 'TRI_PRISM') {
      const next = [];
      const count = spec.splitCount * op.repeatCount;
      const spreadStepRad = ((spec.spreadDeg * Math.PI) / 180) * (op.repeatCount > 1 ? 0.72 : 1);
      for (const b of projectiles) {
        for (let k = 0; k < count; k += 1) {
          const offsetIdx = k - (count - 1) / 2;
          const rot = rotateVector(b.vx, b.vy, offsetIdx * spreadStepRad);
          next.push(
            cloneBulletTemplate(b, {
              vx: rot.vx,
              vy: rot.vy,
              damage: b.damage * spec.damageRatio * bonusMult,
              color: b.color === '#00F5D4' ? op.color : b.color,
            })
          );
        }
      }
      projectiles = next;
    } else if (op.chipId === 'PHASE_PIERCE') {
      for (const b of projectiles) {
        b.pierceLeft += spec.pierceCount * op.repeatCount;
        b.pierceDmgStep = Math.max(b.pierceDmgStep, spec.pierceDamageStep);
        b.damage *= bonusMult;
        b.color = op.color;
      }
    } else if (op.chipId === 'RICOCHET') {
      for (const b of projectiles) {
        b.ricochetLeft += spec.ricochetCount * op.repeatCount;
        b.ricochetDmgBonus = Math.max(b.ricochetDmgBonus, spec.ricochetDamageBonus || 0);
        b.damage *= bonusMult;
        b.color = op.color;
      }
    } else if (op.chipId === 'GRAVITY_WELL') {
      for (const b of projectiles) {
        b.gravityWellSpec = {
          duration: spec.duration,
          radius: spec.radius * (op.repeatCount > 1 ? 1.2 : 1),
          dps: spec.dps * op.repeatCount * bonusMult,
          pullForce: spec.pullForce * (op.repeatCount > 1 ? 1.2 : 1),
        };
      }
    }
  }

  return projectiles;
}

function cloneBulletTemplate(b, overrides = {}) {
  return new Bullet({
    isPlayer: true,
    x: overrides.x !== undefined ? overrides.x : b.x,
    y: overrides.y !== undefined ? overrides.y : b.y,
    vx: overrides.vx !== undefined ? overrides.vx : b.vx,
    vy: overrides.vy !== undefined ? overrides.vy : b.vy,
    radius: overrides.radius !== undefined ? overrides.radius : b.radius,
    damage: overrides.damage !== undefined ? overrides.damage : b.damage,
    color: overrides.color !== undefined ? overrides.color : b.color,
    firedPhase: b.firedPhase,
    firstHitCritBonus:
      overrides.firstHitCritBonus !== undefined ? overrides.firstHitCritBonus : b.firstHitCritBonus,
    pierceLeft: overrides.pierceLeft !== undefined ? overrides.pierceLeft : b.pierceLeft,
    pierceDmgStep: overrides.pierceDmgStep !== undefined ? overrides.pierceDmgStep : b.pierceDmgStep,
    ricochetLeft: overrides.ricochetLeft !== undefined ? overrides.ricochetLeft : b.ricochetLeft,
    ricochetDmgBonus:
      overrides.ricochetDmgBonus !== undefined ? overrides.ricochetDmgBonus : b.ricochetDmgBonus,
    gravityWellSpec:
      overrides.gravityWellSpec !== undefined ? overrides.gravityWellSpec : b.gravityWellSpec,
    hooks: b.hooks,
    generation: b.generation,
    ignoreEnemyId: overrides.ignoreEnemyId || null,
  });
}

/**
 * Execute the compiled circuit onFire stage from the player ship trigger.
 */
export function executePipelineFire(compiled, origin, firedPhase = 'odd') {
  const speed = BASE_BULLET_SPEED * compiled.speedMult;
  const hooks = {
    onPierce: compiled.stages.onPierce,
    onRicochet: compiled.stages.onRicochet,
    onKill: compiled.stages.onKill,
  };

  const hasOnFireOps = compiled.stages.onFire.length > 0;
  const baseCount = compiled.trailingRepeat * (!hasOnFireOps && compiled.overdrive ? 2 : 1);
  const seeds = [];

  for (let i = 0; i < baseCount; i += 1) {
    const offset = (i - (baseCount - 1) / 2) * 12;
    seeds.push(
      new Bullet({
        isPlayer: true,
        x: origin.x + offset,
        y: origin.y,
        vx: 0,
        vy: -speed,
        damage: BASE_TRIGGER_DAMAGE * (!hasOnFireOps ? compiled.globalDamageMult : 1),
        color: compiled.overdrive ? '#FEE440' : '#00F5D4',
        firedPhase,
        hooks,
        generation: 0,
      })
    );
  }

  if (!hasOnFireOps) {
    return seeds;
  }

  return applyStageOps(seeds, compiled.stages.onFire, compiled.globalDamageMult);
}

/**
 * Trigger downstream event-hooked chips (onPierce, onRicochet, onKill) at hit/kill site.
 */
export function triggerBulletEvent(eventName, sourceBullet, position, context = {}) {
  if (!sourceBullet || sourceBullet.generation >= MAX_BULLET_GENERATION) {
    return [];
  }

  const ops = sourceBullet.hooks && sourceBullet.hooks[eventName];
  if (!ops || ops.length === 0) {
    return [];
  }

  const baseSpeed = Math.hypot(sourceBullet.vx, sourceBullet.vy) || BASE_BULLET_SPEED;
  let dirVx = sourceBullet.vx;
  let dirVy = sourceBullet.vy;
  if (eventName === 'onKill') {
    dirVx = 0;
    dirVy = -baseSpeed;
  }

  const remainingHooks = {
    onPierce: eventName === 'onPierce' ? [] : sourceBullet.hooks.onPierce,
    onRicochet: eventName === 'onRicochet' ? [] : sourceBullet.hooks.onRicochet,
    onKill: eventName === 'onKill' ? [] : sourceBullet.hooks.onKill,
  };

  const seed = new Bullet({
    isPlayer: true,
    x: position.x,
    y: position.y,
    vx: dirVx,
    vy: dirVy,
    damage: Math.max(BASE_TRIGGER_DAMAGE, sourceBullet.damage),
    color: sourceBullet.color,
    firedPhase: sourceBullet.firedPhase,
    hooks: remainingHooks,
    generation: sourceBullet.generation + 1,
    ignoreEnemyId: context.hitEnemyId || null,
  });

  const spawned = applyStageOps([seed], ops, 1.0);
  if (context.hitEnemyId) {
    for (const b of spawned) {
      b.hitEnemyIds.set(context.hitEnemyId, 0.18);
    }
  }
  return spawned;
}
