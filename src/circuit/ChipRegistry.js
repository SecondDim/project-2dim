/**
 * Authoritative registry of the 6 core Beat-Circuit chips (Lv.1 - Lv.3),
 * circuit slot helpers, 3-pick-1 offer generation, and chip merge logic.
 */

export const CHIP_ORDER = [
  'PULSE_CORE',
  'TRI_PRISM',
  'PHASE_PIERCE',
  'RICOCHET',
  'GRAVITY_WELL',
  'OVERCLOCK',
];

export const CHIP_DEFINITIONS = {
  PULSE_CORE: {
    id: 'PULSE_CORE',
    nameZh: '脈衝核心',
    nameEn: 'Pulse Core',
    categoryZh: '基礎發射',
    stageType: 'fire',
    color: '#00F5D4',
    synthType: 'triangle',
    defaultNoteIndex: 0,
    shortTag: 'CORE',
    levels: {
      1: {
        damageBonus: 10,
        bulletSpeed: 640,
        twinShot: false,
        twinRatio: 1.0,
        firstHitCritBonus: 0,
        summary: '發射高速雷射彈（傷害 +10，彈速 640px/s）',
      },
      2: {
        damageBonus: 16,
        bulletSpeed: 660,
        twinShot: true,
        twinRatio: 0.65,
        firstHitCritBonus: 0,
        summary: '雙併窄距雷射（傷害 +16，每發 65% 威力）',
      },
      3: {
        damageBonus: 24,
        bulletSpeed: 700,
        twinShot: true,
        twinRatio: 0.72,
        firstHitCritBonus: 0.15,
        summary: '高壓雙併雷射（傷害 +24，首擊額外 +15% 暴擊）',
      },
    },
  },
  TRI_PRISM: {
    id: 'TRI_PRISM',
    nameZh: '三向稜鏡',
    nameEn: 'Tri-Prism',
    categoryZh: '彈道修正',
    stageType: 'modifier',
    color: '#FEE440',
    synthType: 'sawtooth',
    defaultNoteIndex: 2,
    shortTag: 'PRISM',
    levels: {
      1: {
        splitCount: 3,
        damageRatio: 0.6,
        spreadDeg: 18,
        summary: '分裂為扇形 3 發（每發 60% 傷害）',
      },
      2: {
        splitCount: 3,
        damageRatio: 0.72,
        spreadDeg: 18,
        summary: '強化扇形 3 發（每發 72% 傷害）',
      },
      3: {
        splitCount: 4,
        damageRatio: 0.75,
        spreadDeg: 16,
        summary: '廣域扇形 4 發（每發 75% 傷害）',
      },
    },
  },
  PHASE_PIERCE: {
    id: 'PHASE_PIERCE',
    nameZh: '相位穿透',
    nameEn: 'Phase Pierce',
    categoryZh: '命中觸發',
    stageType: 'onPierce',
    color: '#9B5DE5',
    synthType: 'sine',
    defaultNoteIndex: 3,
    shortTag: 'PIERCE',
    levels: {
      1: {
        pierceCount: 2,
        pierceDamageStep: 0.2,
        summary: '穿透最多 2 名敵人，每次穿透傷害 +20%（後續晶片於穿透時觸發）',
      },
      2: {
        pierceCount: 3,
        pierceDamageStep: 0.25,
        summary: '穿透最多 3 名敵人，每次穿透傷害 +25%（後續晶片於穿透時觸發）',
      },
      3: {
        pierceCount: 4,
        pierceDamageStep: 0.3,
        summary: '穿透最多 4 名敵人，每次穿透傷害 +30%（後續晶片於穿透時觸發）',
      },
    },
  },
  RICOCHET: {
    id: 'RICOCHET',
    nameZh: '磁力彈射',
    nameEn: 'Ricochet',
    categoryZh: '命中觸發',
    stageType: 'onRicochet',
    color: '#F15BB5',
    synthType: 'square',
    defaultNoteIndex: 4,
    shortTag: 'RICO',
    levels: {
      1: {
        ricochetCount: 2,
        ricochetDamageBonus: 0,
        summary: '命中或撞牆自動折射 2 次（後續晶片於彈射時觸發）',
      },
      2: {
        ricochetCount: 3,
        ricochetDamageBonus: 0.1,
        summary: '自動折射 3 次，每次折射傷害 +10%（後續晶片於彈射時觸發）',
      },
      3: {
        ricochetCount: 4,
        ricochetDamageBonus: 0.15,
        summary: '自動折射 4 次，每次折射傷害 +15%（後續晶片於彈射時觸發）',
      },
    },
  },
  GRAVITY_WELL: {
    id: 'GRAVITY_WELL',
    nameZh: '奇點力場',
    nameEn: 'Gravity Well',
    categoryZh: '擊殺觸發',
    stageType: 'onKill',
    color: '#00BBF9',
    synthType: 'noise',
    defaultNoteIndex: 1,
    shortTag: 'GRAV',
    levels: {
      1: {
        duration: 1.5,
        radius: 95,
        dps: 8,
        pullForce: 210,
        summary: '擊殺產生 1.5s 黑洞牽引（半徑 95px，每秒 8 傷，後續晶片於擊殺爆發）',
      },
      2: {
        duration: 2.0,
        radius: 120,
        dps: 14,
        pullForce: 260,
        summary: '擊殺產生 2.0s 黑洞牽引（半徑 120px，每秒 14 傷，後續晶片於擊殺爆發）',
      },
      3: {
        duration: 2.5,
        radius: 145,
        dps: 22,
        pullForce: 320,
        summary: '擊殺產生 2.5s 黑洞牽引（半徑 145px，每秒 22 傷，後續晶片於擊殺爆發）',
      },
    },
  },
  OVERCLOCK: {
    id: 'OVERCLOCK',
    nameZh: '節拍倍頻器',
    nameEn: 'Overclock',
    categoryZh: '迴路修飾',
    stageType: 'overclock',
    color: '#FF595E',
    synthType: 'hihat',
    defaultNoteIndex: 5,
    shortTag: 'x2 CLK',
    levels: {
      1: {
        repeatCount: 2,
        nextDamageBonus: 0,
        globalSpeedBonus: 0,
        globalDamageBonus: 0,
        summary: '緊接下一插槽本拍連續觸發 2 次（若在末格則本拍全管線連發 2 次）',
      },
      2: {
        repeatCount: 2,
        nextDamageBonus: 0.15,
        globalSpeedBonus: 0,
        globalDamageBonus: 0,
        summary: '下一插槽觸發 2 次且該插槽傷害額外 +15%',
      },
      3: {
        repeatCount: 2,
        nextDamageBonus: 0.25,
        globalSpeedBonus: 0.2,
        globalDamageBonus: 0.25,
        summary: '下一插槽觸發 2 次，且全管線彈速 +20%、傷害 +25%',
      },
    },
  },
};

export function getChipDefinition(chipId) {
  return CHIP_DEFINITIONS[chipId] || null;
}

export function getChipLevelSpec(chipId, level = 1) {
  const def = getChipDefinition(chipId);
  if (!def) return null;
  const clamped = Math.max(1, Math.min(3, Math.floor(level)));
  return def.levels[clamped];
}

export function createEmptySlot(phase = 'odd') {
  return {
    chipId: null,
    level: 0,
    phase: phase === 'even' ? 'even' : 'odd',
  };
}

export function createDefaultCircuit() {
  return [
    { chipId: 'PULSE_CORE', level: 1, phase: 'odd' },
    createEmptySlot('odd'),
    createEmptySlot('odd'),
    createEmptySlot('odd'),
  ];
}

export function cloneCircuitSlots(slots) {
  return slots.map((slot) => ({
    chipId: slot.chipId || null,
    level: slot.level || 0,
    phase: slot.phase === 'even' ? 'even' : 'odd',
  }));
}

/**
 * Apply an offered chip to a target slot:
 * - empty slot -> Lv.1
 * - same chipId -> merge up to Lv.3 (never downgrade)
 * - different chipId -> replace with Lv.1
 */
export function applyChipToSlot(slots, slotIndex, chipId) {
  const next = cloneCircuitSlots(slots);
  const target = next[slotIndex];
  if (!target || !CHIP_DEFINITIONS[chipId]) {
    return { slots: next, action: 'none', level: 0 };
  }

  if (!target.chipId) {
    target.chipId = chipId;
    target.level = 1;
    return { slots: next, action: 'install', level: 1 };
  }

  if (target.chipId === chipId) {
    if (target.level < 3) {
      target.level += 1;
      return { slots: next, action: 'merge', level: target.level };
    }
    return { slots: next, action: 'maxed', level: 3 };
  }

  target.chipId = chipId;
  target.level = 1;
  return { slots: next, action: 'replace', level: 1 };
}

export function swapCircuitSlots(slots, indexA, indexB) {
  const next = cloneCircuitSlots(slots);
  if (
    indexA < 0 ||
    indexA >= next.length ||
    indexB < 0 ||
    indexB >= next.length ||
    indexA === indexB
  ) {
    return next;
  }
  const temp = next[indexA];
  next[indexA] = next[indexB];
  next[indexB] = temp;
  return next;
}

/**
 * Draw 3 distinct chip offers and annotate merge opportunities against currentSlots.
 */
export function rollChipOffers(currentSlots, rng = Math.random) {
  const pool = [...CHIP_ORDER];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, 3).map((chipId) => {
    const mergeIndices = [];
    let bestTargetLevel = 1;
    currentSlots.forEach((slot, idx) => {
      if (slot.chipId === chipId && slot.level < 3) {
        mergeIndices.push(idx);
        bestTargetLevel = Math.max(bestTargetLevel, slot.level + 1);
      }
    });

    return {
      chipId,
      canMerge: mergeIndices.length > 0,
      mergeSlotIndices: mergeIndices,
      mergeTargetLevel: bestTargetLevel,
    };
  });
}
