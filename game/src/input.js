// Input plumbing: held keys, mouse buttons, the mouse movement gathered since the last frame,
// number-key selections and pointer lock. It has no idea what the player or camera are.

const PREVENT_SCROLL = new Set(['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);
const DIGIT_KEY = /^Digit([1-9])$/;

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.buttons = new Set();
    this.clicks = [];
    this.lookX = 0;
    this.lookY = 0;
    this.locked = false;
    this.pendingSlot = null;
    this.onLockChange = null;

    window.addEventListener('keydown', (event) => {
      if (PREVENT_SCROLL.has(event.code)) event.preventDefault();

      // Number keys pick a hotbar slot. Key repeat must not re-trigger the choice.
      if (!event.repeat) {
        const digit = DIGIT_KEY.exec(event.code);
        if (digit) this.pendingSlot = Number(digit[1]) - 1;
      }
      this.keys.add(event.code);
    });

    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });

    // Losing focus mid-stride would otherwise leave a key stuck down.
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.buttons.clear();
      this.clicks.length = 0;
    });

    document.addEventListener('mousemove', (event) => {
      if (!this.locked) return;
      this.lookX += event.movementX || 0;
      this.lookY += event.movementY || 0;
    });

    // Clicks only count while the pointer is captured; the first click is what captures it.
    canvas.addEventListener('mousedown', (event) => {
      if (!this.locked) return;
      this.buttons.add(event.button);
      this.clicks.push(event.button);
      event.preventDefault();
    });

    window.addEventListener('mouseup', (event) => {
      this.buttons.delete(event.button);
    });

    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.buttons.clear();
        this.clicks.length = 0;
      }
      this.onLockChange?.(this.locked);
    });
    document.addEventListener('pointerlockerror', () => {
      this.locked = false;
      this.onLockChange?.(false);
    });
  }

  isDown(code) {
    return this.keys.has(code);
  }

  isButtonDown(button) {
    return this.buttons.has(button);
  }

  // Returns the mouse movement collected since the last call and resets the accumulators.
  takeLook() {
    const look = { dx: this.lookX, dy: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  // Every mouse button pressed since the last call, in order. Clicks are queued as well as held
  // so a click that starts and ends between two frames still counts.
  takeClicks() {
    const clicks = this.clicks;
    this.clicks = [];
    return clicks;
  }

  // Returns the most recently pressed hotbar slot (0-5), or null when nothing new was pressed.
  takeSlot() {
    const slot = this.pendingSlot;
    this.pendingSlot = null;
    return slot;
  }

  lock() {
    if (this.locked) return;
    try {
      const request = this.canvas.requestPointerLock?.();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    } catch {
      // Pointer lock is optional: without it the scene still renders and keys still work.
    }
  }

  unlock() {
    document.exitPointerLock?.();
  }
}
