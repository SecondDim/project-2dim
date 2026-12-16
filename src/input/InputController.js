/**
 * Unified input controller for keyboard, mouse drag/click, and mobile touch.
 */

export class InputController {
  constructor(canvas, logicalWidth = 600, callbacks = {}) {
    this.canvas = canvas;
    this.logicalWidth = logicalWidth;
    this.onDash = callbacks.onDash || (() => {});
    this.onPauseToggle = callbacks.onPauseToggle || (() => {});
    this.onPointerMoveX = callbacks.onPointerMoveX || (() => {});

    this.keys = new Set();
    this.isPointerActive = false;
    this.activePointerId = null;
    this.lastTapTime = 0;

    this._bindEvents();
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      if (['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === 'Space' && !e.repeat) {
        this.onDash();
        return;
      }
      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
        this.onPauseToggle();
        return;
      }
      this.keys.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onPointerDown = (e) => {
      if (e.button === 2) {
        e.preventDefault();
        this.onDash();
        return;
      }
      const now = performance.now();
      if (now - this.lastTapTime < 260) {
        this.lastTapTime = 0;
        this.onDash();
      } else {
        this.lastTapTime = now;
      }
      this.isPointerActive = true;
      this.activePointerId = e.pointerId;
      this._emitPointerX(e.clientX);
    };

    this._onPointerMove = (e) => {
      if (!this.isPointerActive) return;
      if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
      this._emitPointerX(e.clientX);
    };

    this._onPointerUp = (e) => {
      if (e.pointerId === this.activePointerId) {
        this.isPointerActive = false;
        this.activePointerId = null;
      }
    };

    this._onContextMenu = (e) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    if (this.canvas) {
      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      window.addEventListener('pointermove', this._onPointerMove);
      window.addEventListener('pointerup', this._onPointerUp);
      window.addEventListener('pointercancel', this._onPointerUp);
      this.canvas.addEventListener('contextmenu', this._onContextMenu);
    }
  }

  _emitPointerX(clientX) {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const normX = ((clientX - rect.left) / rect.width) * this.logicalWidth;
    this.onPointerMoveX(Math.max(20, Math.min(this.logicalWidth - 20, normX)));
  }

  getMoveAxis() {
    let axis = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) axis -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) axis += 1;
    return axis;
  }

  clearKeys() {
    this.keys.clear();
    this.isPointerActive = false;
    this.activePointerId = null;
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      window.removeEventListener('pointermove', this._onPointerMove);
      window.removeEventListener('pointerup', this._onPointerUp);
      window.removeEventListener('pointercancel', this._onPointerUp);
      this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    }
  }
}
