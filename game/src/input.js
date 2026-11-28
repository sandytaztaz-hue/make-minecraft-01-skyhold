// Keyboard and mouse input: which keys are held, pointer lock, and the mouse movement gathered
// since the last frame. It knows nothing about the player or the camera.

const CONTROLLED_KEYS = new Set(['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.deltaX = 0;
    this.deltaY = 0;
    this.locked = false;
    this.onLockChange = null;

    window.addEventListener('keydown', (event) => {
      if (CONTROLLED_KEYS.has(event.code)) event.preventDefault();
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });
    // A window that loses focus must not keep walking: keyup would never arrive.
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('mousemove', (event) => {
      if (!this.locked) return;
      this.deltaX += event.movementX || 0;
      this.deltaY += event.movementY || 0;
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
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

  // Hands the accumulated mouse movement to the player and starts a new frame's count.
  consumeLook() {
    const look = { dx: this.deltaX, dy: this.deltaY };
    this.deltaX = 0;
    this.deltaY = 0;
    return look;
  }

  lock() {
    if (this.locked) return;
    try {
      const pending = this.canvas.requestPointerLock?.();
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch {
      // Pointer lock is a convenience: the game still runs when a browser refuses it.
    }
  }

  unlock() {
    document.exitPointerLock?.();
  }
}
