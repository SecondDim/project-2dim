/**
 * DOM Overlay Manager for Title, Circuit Patching (with live preview & drag/tap swap),
 * Settings/Pause, and Victory/Game Over screens.
 */

import {
  applyChipToSlot,
  cloneCircuitSlots,
  getChipDefinition,
  getChipLevelSpec,
  swapCircuitSlots,
} from '../circuit/ChipRegistry.js';

export class OverlayManager {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;

    this.els = {
      hudActions: document.getElementById('hud-quick-actions'),
      btnMute: document.getElementById('btn-mute'),
      btnSettings: document.getElementById('btn-settings'),
      btnPause: document.getElementById('btn-pause'),
      btnMobileDash: document.getElementById('btn-mobile-dash'),

      titleOverlay: document.getElementById('overlay-title'),
      bestRecordBox: document.getElementById('title-best-record'),
      btnStart: document.getElementById('btn-start-game'),

      patchingOverlay: document.getElementById('overlay-patching'),
      patchingHeading: document.getElementById('patching-heading'),
      patchingSubheading: document.getElementById('patching-subheading'),
      previewCanvas: document.getElementById('preview-canvas'),
      offerCardsContainer: document.getElementById('offer-cards'),
      patchingSlotsContainer: document.getElementById('patching-slots'),
      patchingHint: document.getElementById('patching-hint'),
      btnSkipOffer: document.getElementById('btn-skip-offer'),
      btnNextWave: document.getElementById('btn-next-wave'),

      settingsOverlay: document.getElementById('overlay-settings'),
      settingsTitle: document.getElementById('settings-title'),
      inputVolume: document.getElementById('input-volume'),
      volumeReadout: document.getElementById('volume-readout'),
      btnSettingsMute: document.getElementById('btn-settings-mute'),
      inputOffset: document.getElementById('input-offset'),
      offsetReadout: document.getElementById('offset-readout'),
      btnResume: document.getElementById('btn-resume'),
      btnRestart: document.getElementById('btn-restart'),
      btnHome: document.getElementById('btn-home'),

      resultOverlay: document.getElementById('overlay-result'),
      resultTitle: document.getElementById('result-title'),
      resultBadge: document.getElementById('result-new-record'),
      resultStats: document.getElementById('result-stats'),
      resultCircuit: document.getElementById('result-circuit'),
      btnEndless: document.getElementById('btn-endless'),
      btnRetry: document.getElementById('btn-retry'),
      btnResultHome: document.getElementById('btn-result-home'),
    };

    // Patching interactive state
    this.patchingState = {
      slots: [],
      offers: [],
      nextWave: 2,
      selectedOfferIdx: null,
      selectedSlotIdx: null,
      offerResolved: false,
      dragPayload: null,
    };

    this._bindStaticListeners();
  }

  _bindStaticListeners() {
    if (this.els.btnStart) {
      this.els.btnStart.addEventListener('click', () => this.callbacks.onStartGame && this.callbacks.onStartGame());
    }
    if (this.els.btnMute) {
      this.els.btnMute.addEventListener('click', () => this.callbacks.onToggleMute && this.callbacks.onToggleMute());
    }
    if (this.els.btnSettings) {
      this.els.btnSettings.addEventListener('click', () => this.callbacks.onOpenSettings && this.callbacks.onOpenSettings());
    }
    if (this.els.btnPause) {
      this.els.btnPause.addEventListener('click', () => this.callbacks.onTogglePause && this.callbacks.onTogglePause());
    }
    if (this.els.btnMobileDash) {
      this.els.btnMobileDash.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.callbacks.onDash) this.callbacks.onDash();
      });
    }

    if (this.els.btnSkipOffer) {
      this.els.btnSkipOffer.addEventListener('click', () => {
        if (this.patchingState.offerResolved) return;
        this.patchingState.offerResolved = true;
        this.patchingState.selectedOfferIdx = null;
        if (this.callbacks.onSkipOffer) this.callbacks.onSkipOffer();
        this._renderPatchingDOM();
      });
    }

    if (this.els.btnNextWave) {
      this.els.btnNextWave.addEventListener('click', () => {
        if (!this.patchingState.offerResolved) return;
        if (this.callbacks.onConfirmPatching) {
          this.callbacks.onConfirmPatching(cloneCircuitSlots(this.patchingState.slots));
        }
      });
    }

    if (this.els.inputVolume) {
      this.els.inputVolume.addEventListener('input', (e) => {
        const val = Number(e.target.value) / 100;
        if (this.els.volumeReadout) this.els.volumeReadout.textContent = `${Math.round(val * 100)}%`;
        if (this.callbacks.onVolumeChange) this.callbacks.onVolumeChange(val);
      });
    }

    if (this.els.btnSettingsMute) {
      this.els.btnSettingsMute.addEventListener('click', () => this.callbacks.onToggleMute && this.callbacks.onToggleMute());
    }

    if (this.els.inputOffset) {
      this.els.inputOffset.addEventListener('input', (e) => {
        const ms = Number(e.target.value);
        if (this.els.offsetReadout) this.els.offsetReadout.textContent = `${ms >= 0 ? '+' : ''}${ms} ms`;
        if (this.callbacks.onOffsetChange) this.callbacks.onOffsetChange(ms);
      });
    }

    if (this.els.btnResume) {
      this.els.btnResume.addEventListener('click', () => this.callbacks.onResume && this.callbacks.onResume());
    }
    if (this.els.btnRestart) {
      this.els.btnRestart.addEventListener('click', () => this.callbacks.onRestart && this.callbacks.onRestart());
    }
    if (this.els.btnHome) {
      this.els.btnHome.addEventListener('click', () => this.callbacks.onReturnTitle && this.callbacks.onReturnTitle());
    }

    if (this.els.btnEndless) {
      this.els.btnEndless.addEventListener('click', () => this.callbacks.onStartEndless && this.callbacks.onStartEndless());
    }
    if (this.els.btnRetry) {
      this.els.btnRetry.addEventListener('click', () => this.callbacks.onRestart && this.callbacks.onRestart());
    }
    if (this.els.btnResultHome) {
      this.els.btnResultHome.addEventListener('click', () => this.callbacks.onReturnTitle && this.callbacks.onReturnTitle());
    }
  }

  hideAllOverlays() {
    [this.els.titleOverlay, this.els.patchingOverlay, this.els.settingsOverlay, this.els.resultOverlay].forEach(
      (el) => {
        if (el) el.classList.add('hidden');
      }
    );
  }

  setHudMode(state) {
    const showQuick = state !== 'TITLE';
    const showDash = state === 'COMBAT';
    if (this.els.hudActions) {
      this.els.hudActions.classList.toggle('hidden', !showQuick);
    }
    if (this.els.btnMobileDash) {
      this.els.btnMobileDash.classList.toggle('hidden', !showDash);
    }
    if (this.els.btnPause) {
      this.els.btnPause.classList.toggle('hidden', state !== 'COMBAT' && state !== 'PAUSED');
    }
  }

  syncAudioControls(settings) {
    const muted = Boolean(settings.muted);
    const volPct = Math.round((settings.masterVolume ?? 0.75) * 100);
    const offsetMs = settings.audioOffsetMs ?? 0;

    if (this.els.btnMute) {
      this.els.btnMute.textContent = muted ? '🔇' : '🔊';
      this.els.btnMute.title = muted ? '取消靜音' : '靜音';
    }
    if (this.els.btnSettingsMute) {
      this.els.btnSettingsMute.textContent = muted ? '已靜音（點擊開啟）' : '音效開啟中（點擊靜音）';
      this.els.btnSettingsMute.classList.toggle('is-muted', muted);
    }
    if (this.els.inputVolume) {
      this.els.inputVolume.value = String(volPct);
    }
    if (this.els.volumeReadout) {
      this.els.volumeReadout.textContent = `${volPct}%`;
    }
    if (this.els.inputOffset) {
      this.els.inputOffset.value = String(offsetMs);
    }
    if (this.els.offsetReadout) {
      this.els.offsetReadout.textContent = `${offsetMs >= 0 ? '+' : ''}${offsetMs} ms`;
    }
  }

  showTitle(saveData) {
    this.hideAllOverlays();
    this.setHudMode('TITLE');
    if (this.els.bestRecordBox) {
      this.els.bestRecordBox.innerHTML = this._buildBestRecordMarkup(saveData);
    }
    if (this.els.titleOverlay) {
      this.els.titleOverlay.classList.remove('hidden');
    }
  }

  _buildBestRecordMarkup(saveData) {
    if (!saveData || saveData.highScore <= 0) {
      return `<div class="best-empty">尚無出擊紀錄 — 完成首場戰鬥以寫入本機最高紀錄</div>`;
    }
    const circuitHtml = saveData.bestCircuit && Array.isArray(saveData.bestCircuit.slots)
      ? saveData.bestCircuit.slots
          .map((s, i) => {
            const def = s.chipId ? getChipDefinition(s.chipId) : null;
            const color = def ? def.color : '#4E628C';
            const label = def ? `${def.nameZh} Lv.${s.level}` : `空槽 ${i + 1}`;
            const phase = s.phase === 'even' ? '偶' : '奇';
            return `<span class="mini-chip" style="border-color:${color};color:${color}">[${phase}] ${label}</span>`;
          })
          .join('')
      : '';

    return `
      <div class="best-stats-row">
        <span>最高分 <strong>${saveData.highScore}</strong></span>
        <span>最高波次 <strong>WAVE ${saveData.highestWave}</strong></span>
        <span>通關次數 <strong>${saveData.clears}</strong></span>
      </div>
      <div class="best-circuit-row">${circuitHtml}</div>
    `;
  }

  showPatching({ slots, offers, nextWave, shieldHealed }) {
    this.hideAllOverlays();
    this.setHudMode('PATCHING');
    this.patchingState = {
      slots: cloneCircuitSlots(slots),
      offers,
      nextWave,
      selectedOfferIdx: 0,
      selectedSlotIdx: null,
      offerResolved: false,
      dragPayload: null,
    };

    if (this.els.patchingHeading) {
      this.els.patchingHeading.textContent = `WAVE ${nextWave - 1} CLEAR // 迴路構築`;
    }
    if (this.els.patchingSubheading) {
      this.els.patchingSubheading.textContent = shieldHealed
        ? '戰機護盾 +1 回復 ｜ 選擇 1 顆晶片放入插槽，並可拖曳或點擊排序與切換奇／偶拍'
        : '選擇 1 顆晶片放入插槽，並可拖曳或點擊排序與切換奇／偶拍（上方即時預覽彈道與旋律）';
    }

    this._renderPatchingDOM();
    if (this.els.patchingOverlay) {
      this.els.patchingOverlay.classList.remove('hidden');
    }
  }

  getPreviewCanvas() {
    return this.els.previewCanvas;
  }

  _notifyCircuitLiveChange() {
    if (this.callbacks.onCircuitPreviewChange) {
      this.callbacks.onCircuitPreviewChange(cloneCircuitSlots(this.patchingState.slots));
    }
  }

  _renderPatchingDOM() {
    const st = this.patchingState;

    // 1. Render 3-pick-1 offer cards
    if (this.els.offerCardsContainer) {
      this.els.offerCardsContainer.innerHTML = '';
      st.offers.forEach((offer, idx) => {
        const def = getChipDefinition(offer.chipId);
        const spec = getChipLevelSpec(offer.chipId, 1);
        const card = document.createElement('div');
        card.className = 'offer-card';
        if (st.selectedOfferIdx === idx && !st.offerResolved) card.classList.add('is-selected');
        if (st.offerResolved) card.classList.add('is-locked');
        card.style.setProperty('--chip-color', def.color);
        card.draggable = !st.offerResolved;

        const mergeBadge = offer.canMerge
          ? `<span class="badge-merge">可融合 → Lv.${offer.mergeTargetLevel}</span>`
          : '';

        card.innerHTML = `
          <div class="offer-top">
            <span class="chip-cat">${def.categoryZh}</span>
            ${mergeBadge}
          </div>
          <div class="offer-name">${def.nameZh}</div>
          <div class="offer-en">${def.nameEn}</div>
          <div class="offer-desc">${spec.summary}</div>
        `;

        card.addEventListener('click', () => {
          if (st.offerResolved) return;
          st.selectedOfferIdx = st.selectedOfferIdx === idx ? null : idx;
          st.selectedSlotIdx = null;
          this._renderPatchingDOM();
        });

        card.addEventListener('dragstart', (e) => {
          if (st.offerResolved) {
            e.preventDefault();
            return;
          }
          st.dragPayload = { type: 'offer', offerIdx: idx };
          if (e.dataTransfer) e.dataTransfer.setData('text/plain', `offer:${idx}`);
        });

        this.els.offerCardsContainer.appendChild(card);
      });
    }

    // 2. Render 4 interactive slots
    if (this.els.patchingSlotsContainer) {
      this.els.patchingSlotsContainer.innerHTML = '';
      st.slots.forEach((slot, idx) => {
        const def = slot.chipId ? getChipDefinition(slot.chipId) : null;
        const spec = slot.chipId ? getChipLevelSpec(slot.chipId, slot.level) : null;
        const box = document.createElement('div');
        box.className = 'patch-slot';
        if (st.selectedSlotIdx === idx) box.classList.add('is-selected');
        if (def) box.style.setProperty('--chip-color', def.color);
        box.draggable = true;

        const willMerge =
          !st.offerResolved &&
          st.selectedOfferIdx !== null &&
          slot.chipId &&
          st.offers[st.selectedOfferIdx].chipId === slot.chipId &&
          slot.level < 3;
        if (willMerge) box.classList.add('can-merge');

        const stepNum = idx * 2 + (slot.phase === 'even' ? 2 : 1);
        const phaseLabel = slot.phase === 'even' ? `偶拍 S${stepNum}` : `奇拍 S${stepNum}`;

        box.innerHTML = `
          <div class="slot-header">
            <span class="slot-index">槽 ${idx + 1}</span>
            <button type="button" class="btn-phase ${slot.phase === 'even' ? 'is-even' : ''}">${phaseLabel}</button>
          </div>
          <div class="slot-body">
            ${
              def
                ? `<div class="slot-chip-name">${def.nameZh}</div>
                   <div class="slot-chip-lv">Lv.${slot.level} ${'★'.repeat(slot.level)}</div>
                   <div class="slot-chip-desc">${spec.summary}</div>`
                : `<div class="slot-empty">空插槽<br/><span>點擊或拖入晶片</span></div>`
            }
          </div>
        `;

        const phaseBtn = box.querySelector('.btn-phase');
        phaseBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          st.slots[idx].phase = st.slots[idx].phase === 'even' ? 'odd' : 'even';
          this._notifyCircuitLiveChange();
          this._renderPatchingDOM();
        });

        box.addEventListener('click', () => {
          this._handleSlotTap(idx);
        });

        box.addEventListener('dragstart', (e) => {
          st.dragPayload = { type: 'slot', slotIdx: idx };
          if (e.dataTransfer) e.dataTransfer.setData('text/plain', `slot:${idx}`);
        });

        box.addEventListener('dragover', (e) => {
          e.preventDefault();
          box.classList.add('is-drag-over');
        });

        box.addEventListener('dragleave', () => {
          box.classList.remove('is-drag-over');
        });

        box.addEventListener('drop', (e) => {
          e.preventDefault();
          box.classList.remove('is-drag-over');
          const payload = st.dragPayload;
          st.dragPayload = null;
          if (!payload) return;
          if (payload.type === 'offer' && !st.offerResolved) {
            this._placeOfferIntoSlot(payload.offerIdx, idx);
          } else if (payload.type === 'slot' && payload.slotIdx !== idx) {
            st.slots = swapCircuitSlots(st.slots, payload.slotIdx, idx);
            st.selectedSlotIdx = null;
            this._notifyCircuitLiveChange();
            this._renderPatchingDOM();
          }
        });

        this.els.patchingSlotsContainer.appendChild(box);
      });
    }

    // 3. Controls state
    if (this.els.btnSkipOffer) {
      this.els.btnSkipOffer.disabled = st.offerResolved;
      this.els.btnSkipOffer.textContent = st.offerResolved ? '補給已完成' : '略過補給 (+150 分)';
    }
    if (this.els.btnNextWave) {
      this.els.btnNextWave.disabled = !st.offerResolved;
      this.els.btnNextWave.textContent = `啟動 WAVE ${st.nextWave} ▶`;
    }
    if (this.els.patchingHint) {
      if (!st.offerResolved && st.selectedOfferIdx !== null) {
        const chosen = getChipDefinition(st.offers[st.selectedOfferIdx].chipId);
        this.els.patchingHint.textContent = `已選取「${chosen.nameZh}」— 請點擊或拖曳至下方任一插槽（相同晶片可融合升級）`;
      } else if (st.selectedSlotIdx !== null) {
        this.els.patchingHint.textContent = `已選取槽位 ${st.selectedSlotIdx + 1} — 點擊另一槽位即可交換管線順序`;
      } else {
        this.els.patchingHint.textContent = st.offerResolved
          ? '可繼續點擊或拖曳槽位微調順序與奇／偶拍，準備好後按下方按鈕開戰'
          : '請先從上方 3 張晶片擇 1 放入迴路，或選擇略過補給';
      }
    }
  }

  _placeOfferIntoSlot(offerIdx, slotIdx) {
    const st = this.patchingState;
    const offer = st.offers[offerIdx];
    if (!offer) return;
    const res = applyChipToSlot(st.slots, slotIdx, offer.chipId);
    st.slots = res.slots;
    st.offerResolved = true;
    st.selectedOfferIdx = null;
    st.selectedSlotIdx = null;
    this._notifyCircuitLiveChange();
    this._renderPatchingDOM();
  }

  _handleSlotTap(slotIdx) {
    const st = this.patchingState;
    if (!st.offerResolved && st.selectedOfferIdx !== null) {
      this._placeOfferIntoSlot(st.selectedOfferIdx, slotIdx);
      return;
    }

    if (st.selectedSlotIdx === null) {
      st.selectedSlotIdx = slotIdx;
    } else if (st.selectedSlotIdx === slotIdx) {
      st.selectedSlotIdx = null;
    } else {
      st.slots = swapCircuitSlots(st.slots, st.selectedSlotIdx, slotIdx);
      st.selectedSlotIdx = null;
      this._notifyCircuitLiveChange();
    }
    this._renderPatchingDOM();
  }

  showSettings(isPausedMode) {
    if (this.els.settingsTitle) {
      this.els.settingsTitle.textContent = isPausedMode ? '遊戲暫停 // PAUSED' : '音律設定 // AUDIO & SYNC';
    }
    if (this.els.settingsOverlay) {
      this.els.settingsOverlay.classList.remove('hidden');
    }
  }

  hideSettings() {
    if (this.els.settingsOverlay) {
      this.els.settingsOverlay.classList.add('hidden');
    }
  }

  showResult({ cleared, score, wave, maxCombo, isNewHighScore, slots }) {
    this.hideAllOverlays();
    this.setHudMode(cleared ? 'VICTORY' : 'GAMEOVER');

    if (this.els.resultTitle) {
      this.els.resultTitle.textContent = cleared
        ? '節拍主核擊破 // SYSTEM CLEARED'
        : '防線失守 // CIRCUIT OFFLINE';
      this.els.resultTitle.className = cleared ? 'result-title is-victory' : 'result-title is-gameover';
    }
    if (this.els.resultBadge) {
      this.els.resultBadge.classList.toggle('hidden', !isNewHighScore);
    }
    if (this.els.resultStats) {
      this.els.resultStats.innerHTML = `
        <div class="stat-item"><span>最終分數</span><strong>${score}</strong></div>
        <div class="stat-item"><span>抵達波次</span><strong>WAVE ${wave}</strong></div>
        <div class="stat-item"><span>最高連擊</span><strong>x${maxCombo.toFixed(1)}</strong></div>
      `;
    }
    if (this.els.resultCircuit) {
      this.els.resultCircuit.innerHTML = slots
        .map((s, i) => {
          const def = s.chipId ? getChipDefinition(s.chipId) : null;
          const color = def ? def.color : '#4E628C';
          const phase = s.phase === 'even' ? '偶拍' : '奇拍';
          return `<div class="result-slot" style="border-color:${color}">
            <small>槽 ${i + 1} · ${phase}</small>
            <strong style="color:${color}">${def ? def.nameZh : 'EMPTY'}</strong>
            <span>${def ? `Lv.${s.level} ${'★'.repeat(s.level)}` : '-'}</span>
          </div>`;
        })
        .join('');
    }
    if (this.els.btnEndless) {
      this.els.btnEndless.classList.toggle('hidden', !cleared);
    }
    if (this.els.resultOverlay) {
      this.els.resultOverlay.classList.remove('hidden');
    }
  }
}
