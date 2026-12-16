/**
 * Pure Canvas 2D Neon Vector Renderer (600x900 main playfield + 520x180 live preview).
 * Zero external image assets; uses layered vector strokes and controlled shadowBlur.
 */

import { isOddBeat } from '../audio/BeatScheduler.js';
import { getChipDefinition } from '../circuit/ChipRegistry.js';

function drawRegularPolygon(ctx, cx, cy, radius, sides, rotation = 0) {
  ctx.beginPath();
  for (let i = 0; i < sides; i += 1) {
    const angle = rotation + (i * Math.PI * 2) / sides;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function drawChipVectorGlyph(ctx, chipId, cx, cy, size, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;

  switch (chipId) {
    case 'PULSE_CORE':
      ctx.beginPath();
      ctx.moveTo(cx, cy - size);
      ctx.lineTo(cx + size * 0.72, cy + size * 0.75);
      ctx.lineTo(cx, cy + size * 0.35);
      ctx.lineTo(cx - size * 0.72, cy + size * 0.75);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'TRI_PRISM':
      drawRegularPolygon(ctx, cx, cy + 2, size * 0.85, 3, -Math.PI / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - size * 0.8);
      ctx.lineTo(cx - size * 0.65, cy - size * 1.15);
      ctx.moveTo(cx, cy - size * 0.8);
      ctx.lineTo(cx, cy - size * 1.25);
      ctx.moveTo(cx, cy - size * 0.8);
      ctx.lineTo(cx + size * 0.65, cy - size * 1.15);
      ctx.stroke();
      break;
    case 'PHASE_PIERCE':
      ctx.beginPath();
      ctx.moveTo(cx, cy + size);
      ctx.lineTo(cx, cy - size);
      ctx.moveTo(cx - size * 0.55, cy - size * 0.35);
      ctx.lineTo(cx, cy - size);
      ctx.lineTo(cx + size * 0.55, cy - size * 0.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + size * 0.15, size * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'RICOCHET':
      ctx.beginPath();
      ctx.moveTo(cx - size * 0.75, cy + size * 0.65);
      ctx.lineTo(cx + size * 0.5, cy);
      ctx.lineTo(cx - size * 0.45, cy - size * 0.75);
      ctx.lineTo(cx + size * 0.7, cy - size * 0.75);
      ctx.stroke();
      break;
    case 'GRAVITY_WELL':
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'OVERCLOCK':
      ctx.beginPath();
      ctx.moveTo(cx + size * 0.15, cy - size);
      ctx.lineTo(cx - size * 0.55, cy + size * 0.05);
      ctx.lineTo(cx + size * 0.05, cy + size * 0.05);
      ctx.lineTo(cx - size * 0.15, cy + size);
      ctx.lineTo(cx + size * 0.6, cy - size * 0.1);
      ctx.lineTo(cx - size * 0.02, cy - size * 0.1);
      ctx.closePath();
      ctx.stroke();
      break;
    default:
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      break;
  }

  ctx.restore();
}

export class CanvasRenderer {
  constructor(canvas, logicalWidth = 600, logicalHeight = 900) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.logicalWidth = logicalWidth;
    this.logicalHeight = logicalHeight;
    this.dpr = 1;
    if (this.canvas) {
      this.resize();
    }
  }

  resize() {
    if (!this.canvas || !this.ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.logicalWidth * dpr);
    this.canvas.height = Math.round(this.logicalHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  renderMain(world, circuitSlots, schedulerInfo) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const stepIndex = schedulerInfo.stepIndex || 0;
    const stepProgress = schedulerInfo.stepProgress || 0;
    const beatPulse = isOddBeat(stepIndex) ? Math.max(0, 1 - stepProgress * 2.2) : 0;

    // Background
    ctx.fillStyle = '#070812';
    ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);

    ctx.save();
    if (world.shakeTimer > 0 && world.shakeIntensity > 0) {
      const sx = (Math.random() - 0.5) * world.shakeIntensity * 2;
      const sy = (Math.random() - 0.5) * world.shakeIntensity * 2;
      ctx.translate(sx, sy);
    }

    this._drawPerspectiveGrid(ctx, beatPulse);
    this._drawDangerLine(ctx, world.dangerLineY, beatPulse);
    this._drawGravityWells(ctx, world.gravityWells);
    this._drawBossLaser(ctx, world.enemies, world.playfieldTop, world.height);
    this._drawEnemies(ctx, world.enemies, beatPulse);
    this._drawPlayer(ctx, world.player, beatPulse);
    this._drawBullets(ctx, world.playerBullets, true);
    this._drawBullets(ctx, world.enemyBullets, false);
    this._drawEffects(ctx, world);
    this._drawBossHealthBar(ctx, world.enemies);

    ctx.restore();

    this._drawTopHud(ctx, world, schedulerInfo);
    this._drawBottomCircuitStrip(ctx, world, circuitSlots, stepIndex);
  }

  renderPreview(previewCanvas, previewWorld, circuitSlots, stepIndex, stepProgress) {
    if (!previewCanvas) return;
    const ctx = previewCanvas.getContext('2d');
    if (!ctx) return;
    const w = previewCanvas.width;
    const h = previewCanvas.height;
    const beatPulse = isOddBeat(stepIndex) ? Math.max(0, 1 - stepProgress * 2.2) : 0;

    ctx.fillStyle = '#080b18';
    ctx.fillRect(0, 0, w, h);

    // Subtle preview grid
    ctx.strokeStyle = `rgba(0, 245, 212, ${0.06 + beatPulse * 0.05})`;
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    this._drawGravityWells(ctx, previewWorld.gravityWells);
    this._drawEnemies(ctx, previewWorld.enemies, beatPulse);
    this._drawPlayer(ctx, previewWorld.player, beatPulse);
    this._drawBullets(ctx, previewWorld.playerBullets, true);
    this._drawEffects(ctx, previewWorld);

    // Labels for static targets
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('一般靶機', 155, 20);
    ctx.fillText('偶拍破盾靶', 365, 20);
  }

  _drawPerspectiveGrid(ctx, beatPulse) {
    ctx.save();
    ctx.strokeStyle = `rgba(0, 245, 212, ${0.055 + beatPulse * 0.05})`;
    ctx.lineWidth = 1;
    for (let x = 0; x <= this.logicalWidth; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x, 96);
      ctx.lineTo(x, 755);
      ctx.stroke();
    }
    for (let y = 96; y <= 755; y += 55) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.logicalWidth, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawDangerLine(ctx, y, beatPulse) {
    ctx.save();
    ctx.strokeStyle = `rgba(255, 89, 94, ${0.45 + beatPulse * 0.3})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(this.logicalWidth - 16, y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(255, 89, 94, 0.55)';
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ALERT LINE // 防線警戒線', 20, y - 6);
    ctx.restore();
  }

  _drawGravityWells(ctx, wells) {
    for (const gw of wells) {
      const progress = gw.elapsed / gw.duration;
      const alpha = Math.max(0.15, 1 - progress * 0.8);
      ctx.save();
      ctx.strokeStyle = `rgba(0, 187, 249, ${alpha * 0.7})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.arc(gw.x, gw.y, gw.radius * (0.85 + Math.sin(gw.elapsed * 12) * 0.08), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const grad = ctx.createRadialGradient(gw.x, gw.y, 2, gw.x, gw.y, gw.radius * 0.55);
      grad.addColorStop(0, `rgba(155, 93, 229, ${alpha * 0.85})`);
      grad.addColorStop(1, 'rgba(0, 187, 249, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gw.x, gw.y, gw.radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawBossLaser(ctx, enemies, topY, bottomY) {
    for (const e of enemies) {
      if (e.dead || e.type !== 'METRONOME_CORE' || !e.laserState) continue;
      const ls = e.laserState;
      ctx.save();
      if (ls.phase === 'warn') {
        ctx.fillStyle = 'rgba(255, 89, 94, 0.12)';
        ctx.fillRect(ls.x - ls.width / 2, e.y, ls.width, bottomY - e.y - 140);
        ctx.strokeStyle = 'rgba(255, 89, 94, 0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(ls.x, e.y);
        ctx.lineTo(ls.x, bottomY - 140);
        ctx.stroke();
      } else {
        ctx.shadowColor = '#FF595E';
        ctx.shadowBlur = 18;
        ctx.fillStyle = 'rgba(255, 89, 94, 0.45)';
        ctx.fillRect(ls.x - ls.width / 2, e.y, ls.width, bottomY - e.y - 140);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(ls.x - ls.width * 0.18, e.y, ls.width * 0.36, bottomY - e.y - 140);
      }
      ctx.restore();
    }
  }

  _drawEnemies(ctx, enemies, beatPulse) {
    for (const e of enemies) {
      if (e.dead) continue;
      const scale = 1 + beatPulse * 0.08;
      const flash = e.hitFlashTimer > 0;
      const healed = e.healFlashTimer > 0;

      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.scale(scale, scale);

      let strokeColor = '#00F5D4';
      if (e.type === 'PHASE_GUARD') strokeColor = e.shieldActive ? '#FEE440' : '#00F5D4';
      else if (e.type === 'RESONATOR') strokeColor = '#F15BB5';
      else if (e.type === 'METRONOME_CORE') strokeColor = e.bossPhase === 2 ? '#FF595E' : '#FEE440';
      else if (e.type === 'PHASE_NODE') strokeColor = '#9B5DE5';

      if (flash) strokeColor = '#FFFFFF';
      else if (healed) strokeColor = '#4CC9F0';

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = e.type === 'METRONOME_CORE' ? 3 : 2.2;
      ctx.shadowColor = strokeColor;
      ctx.shadowBlur = e.type === 'METRONOME_CORE' ? 14 : 8;

      if (e.type === 'BEAT_DRONE') {
        drawRegularPolygon(ctx, 0, 0, e.radius, 4, Math.PI / 4 + Math.sin(e.rotation) * 0.08);
        ctx.stroke();
      } else if (e.type === 'PHASE_GUARD') {
        drawRegularPolygon(ctx, 0, 0, e.radius, 6, Math.PI / 6);
        ctx.stroke();
        if (e.shieldActive) {
          ctx.beginPath();
          ctx.strokeStyle = '#FEE440';
          ctx.lineWidth = 3.5;
          ctx.arc(0, 0, e.radius + 6, 0.25, Math.PI - 0.25);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.strokeStyle = '#00F5D4';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 4]);
          ctx.arc(0, 0, e.radius + 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else if (e.type === 'RESONATOR') {
        drawRegularPolygon(ctx, 0, 0, e.radius, 4, 0);
        ctx.stroke();
        drawRegularPolygon(ctx, 0, 0, e.radius * 0.55, 4, e.rotation * 0.7);
        ctx.stroke();
      } else if (e.type === 'METRONOME_CORE') {
        drawRegularPolygon(ctx, 0, 0, e.radius, 8, e.rotation * 0.5);
        ctx.stroke();
        ctx.strokeStyle = e.bossPhase === 2 ? '#9B5DE5' : '#00F5D4';
        drawRegularPolygon(ctx, 0, 0, e.radius * 0.62, 8, -e.rotation * 0.9);
        ctx.stroke();
        if (e.shieldActive) {
          ctx.strokeStyle = '#FEE440';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 8, 0.2, Math.PI - 0.2);
          ctx.stroke();
        }
      } else if (e.type === 'PHASE_NODE') {
        drawRegularPolygon(ctx, 0, 0, e.radius, 4, e.rotation);
        ctx.stroke();
      }

      // HP micro-bar when damaged
      if (e.hp < e.maxHp && e.type !== 'METRONOME_CORE' && e.maxHp < 5000) {
        const bw = e.radius * 1.8;
        const ratio = Math.max(0, e.hp / e.maxHp);
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(-bw / 2, -e.radius - 10, bw, 3.5);
        ctx.fillStyle = strokeColor;
        ctx.fillRect(-bw / 2, -e.radius - 10, bw * ratio, 3.5);
      }

      ctx.restore();
    }
  }

  _drawPlayer(ctx, player, beatPulse) {
    // Dash afterimages
    for (const a of player.afterimages) {
      const alpha = Math.max(0, a.life / a.maxLife) * 0.45;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.strokeStyle = `rgba(254, 228, 64, ${alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(15, 13);
      ctx.lineTo(0, 7);
      ctx.lineTo(-15, 13);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    if (player.invulnTimer > 0 && Math.floor(player.invulnTimer * 24) % 2 === 1) {
      // Subtle flicker when invulnerable, keep visible
    }

    ctx.save();
    ctx.translate(player.x, player.y);

    const isOverdrive = player.overdriveTimer > 0;
    const shipColor = isOverdrive ? '#FEE440' : '#00F5D4';

    // Overdrive aura
    if (isOverdrive) {
      ctx.strokeStyle = 'rgba(254, 228, 64, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 26 + beatPulse * 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4-segment shield ring around ship
    for (let s = 0; s < player.maxShield; s += 1) {
      const startA = -Math.PI + s * (Math.PI / 2) + 0.12;
      const endA = -Math.PI + (s + 1) * (Math.PI / 2) - 0.12;
      ctx.strokeStyle = s < player.shield ? 'rgba(0, 245, 212, 0.85)' : 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 22, startA, endA);
      ctx.stroke();
    }

    // Main vector fighter triangle
    ctx.shadowColor = shipColor;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = shipColor;
    ctx.fillStyle = 'rgba(0, 245, 212, 0.15)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(15, 13);
    ctx.lineTo(0, 7);
    ctx.lineTo(-15, 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawBullets(ctx, bullets, isPlayer) {
    ctx.save();
    for (const b of bullets) {
      if (b.dead) continue;
      ctx.strokeStyle = b.color;
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = isPlayer ? 2.6 : 2.2;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 8;

      if (b.trail && b.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(b.trail[0].x, b.trail[0].y);
        for (let i = 1; i < b.trail.length; i += 1) {
          ctx.lineTo(b.trail[i].x, b.trail[i].y);
        }
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawEffects(ctx, world) {
    ctx.save();
    for (const r of world.rings) {
      const t = 1 - r.life / r.maxLife;
      const rad = r.startRadius + (r.endRadius - r.startRadius) * t;
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = Math.max(0, r.life / r.maxLife);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const p of world.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-p.size, 0);
      ctx.lineTo(p.size, 0);
      ctx.stroke();
      ctx.restore();
    }

    ctx.shadowBlur = 0;
    for (const ft of world.floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.font = `bold ${Math.round(13 * ft.scale)}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  _drawBossHealthBar(ctx, enemies) {
    const boss = enemies.find((e) => !e.dead && e.type === 'METRONOME_CORE');
    if (!boss) return;

    const w = 360;
    const x = (this.logicalWidth - w) / 2;
    const y = 104;
    const ratio = Math.max(0, boss.hp / boss.maxHp);

    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 28, 0.85)';
    ctx.fillRect(x, y, w, 12);
    ctx.fillStyle = boss.bossPhase === 2 ? '#FF595E' : '#FEE440';
    ctx.fillRect(x, y, w * ratio, 12);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, 12);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`節拍主核 METRONOME CORE  ${Math.ceil(boss.hp)} / ${boss.maxHp}`, this.logicalWidth / 2, y + 25);
    ctx.restore();
  }

  _drawTopHud(ctx, world, schedulerInfo) {
    ctx.save();
    ctx.fillStyle = 'rgba(9, 12, 26, 0.92)';
    ctx.fillRect(0, 0, this.logicalWidth, 96);
    ctx.strokeStyle = 'rgba(0, 245, 212, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 96);
    ctx.lineTo(this.logicalWidth, 96);
    ctx.stroke();

    // Score & Wave & Combo
    ctx.fillStyle = '#8FA6CB';
    ctx.font = '11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('SCORE', 18, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(String(world.score).padStart(6, '0'), 18, 42);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#00F5D4';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(world.wave > 10 ? `ENDLESS W-${world.wave}` : `WAVE ${world.wave} / 10`, 245, 24);

    ctx.fillStyle = world.combo >= 2.0 ? '#FEE440' : '#A9BDD8';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(`COMBO x${world.combo.toFixed(1)}`, 245, 43);

    // 8-step Beat Sequencer Bar
    const stepIndex = schedulerInfo.stepIndex || 0;
    const nearHeavyMs = schedulerInfo.nearHeavyMs !== undefined ? schedulerInfo.nearHeavyMs : 999;
    const inDashWindow = nearHeavyMs <= 120;

    const barX = 48;
    const barW = this.logicalWidth - 96;
    const stepGap = barW / 7;
    const barY = 72;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(barX, barY);
    ctx.lineTo(barX + barW, barY);
    ctx.stroke();

    for (let s = 0; s < 8; s += 1) {
      const sx = barX + s * stepGap;
      const odd = isOddBeat(s);
      const active = s === stepIndex;

      ctx.save();
      if (odd && inDashWindow) {
        ctx.strokeStyle = 'rgba(254, 228, 64, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, barY, 13, 0, Math.PI * 2);
        ctx.stroke();
      }

      const r = odd ? (active ? 9.5 : 7) : active ? 6.5 : 4.5;
      ctx.fillStyle = active ? (odd ? '#FEE440' : '#00F5D4') : odd ? '#2A3656' : '#19223B';
      ctx.strokeStyle = active ? '#FFFFFF' : odd ? '#00F5D4' : '#4E628C';
      ctx.lineWidth = 1.5;
      drawRegularPolygon(ctx, sx, barY, r, 4, odd ? 0 : Math.PI / 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Overdrive / Lock indicator
    ctx.textAlign = 'right';
    if (world.player.overdriveTimer > 0) {
      ctx.fillStyle = '#FEE440';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(`⚡ OVERDRIVE ${world.player.overdriveTimer.toFixed(1)}s`, this.logicalWidth - 18, 86);
    } else if (world.player.dashLockTimer > 0) {
      ctx.fillStyle = '#FF595E';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('OFF-BEAT LOCK', this.logicalWidth - 18, 86);
    } else if (inDashWindow) {
      ctx.fillStyle = '#FEE440';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('SPACE / 雙擊 重拍衝刺!', this.logicalWidth - 18, 86);
    }

    ctx.restore();
  }

  _drawBottomCircuitStrip(ctx, world, slots, stepIndex) {
    ctx.save();
    ctx.fillStyle = 'rgba(9, 12, 26, 0.95)';
    ctx.fillRect(0, 755, this.logicalWidth, 145);
    ctx.strokeStyle = 'rgba(0, 245, 212, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 755);
    ctx.lineTo(this.logicalWidth, 755);
    ctx.stroke();

    const startX = 24;
    const boxY = 774;
    const trigW = 74;
    const slotW = 104;
    const gap = 14;
    const boxH = 98;

    // Trigger block
    ctx.strokeStyle = '#00F5D4';
    ctx.fillStyle = 'rgba(0, 245, 212, 0.08)';
    ctx.lineWidth = 1.8;
    ctx.fillRect(startX, boxY, trigW, boxH);
    ctx.strokeRect(startX, boxY, trigW, boxH);

    ctx.fillStyle = '#00F5D4';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TRIG', startX + trigW / 2, boxY + 26);
    ctx.fillStyle = '#A9BDD8';
    ctx.font = '10px monospace';
    ctx.fillText('120 BPM', startX + trigW / 2, boxY + 48);
    ctx.fillText('8-STEP', startX + trigW / 2, boxY + 64);

    // 4 Circuit Slots
    for (let i = 0; i < 4; i += 1) {
      const slot = slots[i] || { chipId: null, level: 0, phase: 'odd' };
      const sx = startX + trigW + gap + i * (slotW + gap);
      const def = slot.chipId ? getChipDefinition(slot.chipId) : null;
      const color = def ? def.color : '#364566';
      const activeFlash = world.slotFlashTimers[i] > 0;
      const isCurrentBeatPair = Math.floor(stepIndex / 2) === i;

      // Connector trace from previous block
      ctx.strokeStyle = activeFlash ? '#FEE440' : 'rgba(0, 245, 212, 0.35)';
      ctx.lineWidth = activeFlash ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(sx - gap, boxY + boxH / 2);
      ctx.lineTo(sx, boxY + boxH / 2);
      ctx.stroke();

      ctx.fillStyle = activeFlash ? 'rgba(254, 228, 64, 0.14)' : 'rgba(15, 21, 42, 0.9)';
      ctx.strokeStyle = activeFlash ? '#FFFFFF' : isCurrentBeatPair ? '#FEE440' : color;
      ctx.lineWidth = activeFlash || isCurrentBeatPair ? 2.4 : 1.5;
      ctx.fillRect(sx, boxY, slotW, boxH);
      ctx.strokeRect(sx, boxY, slotW, boxH);

      // Phase pill at top
      const isEven = slot.phase === 'even';
      ctx.fillStyle = isEven ? 'rgba(155, 93, 229, 0.3)' : 'rgba(0, 245, 212, 0.18)';
      ctx.fillRect(sx + 6, boxY + 6, slotW - 12, 17);
      ctx.fillStyle = isEven ? '#E0AAFF' : '#00F5D4';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(isEven ? `偶拍 STEP ${i * 2 + 2}` : `奇拍 STEP ${i * 2 + 1}`, sx + slotW / 2, boxY + 18);

      if (def) {
        drawChipVectorGlyph(ctx, def.id, sx + slotW / 2, boxY + 48, 13, def.color);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(def.nameZh, sx + slotW / 2, boxY + 76);
        ctx.fillStyle = '#FEE440';
        ctx.font = '11px monospace';
        ctx.fillText('★'.repeat(slot.level || 1), sx + slotW / 2, boxY + 91);
      } else {
        ctx.fillStyle = '#4B5B7D';
        ctx.font = '11px monospace';
        ctx.fillText(`SLOT ${i + 1}`, sx + slotW / 2, boxY + 54);
        ctx.fillText('EMPTY', sx + slotW / 2, boxY + 70);
      }
    }

    ctx.restore();
  }
}
