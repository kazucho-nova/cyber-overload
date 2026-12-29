export class InputController {
  private el: HTMLElement;
  private dragging = false;
  private activePointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private pendingDx = 0;
  private pendingDy = 0;
  private sensitivity = 1.0;

  private keys = new Set<string>();
  private empRequested = false;
  private pauseRequested = false;
  private onFirstInteract: (() => void) | null = null;

  constructor(el: HTMLElement, onFirstInteract?: () => void) {
    this.el = el;
    this.onFirstInteract = onFirstInteract ?? null;

    this.el.addEventListener('pointerdown', this.handlePointerDown, { passive: false });
    window.addEventListener('pointermove', this.handlePointerMove, { passive: false });
    window.addEventListener('pointerup', this.handlePointerUp, { passive: false });
    window.addEventListener('pointercancel', this.handlePointerUp, { passive: false });
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
  }

  setSensitivity(value: number): void {
    this.sensitivity = Math.max(0.5, Math.min(2.0, value));
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.onFirstInteract?.();
    if (this.activePointerId !== null) return;
    if (e.target !== this.el) return;
    e.preventDefault();
    this.dragging = true;
    this.activePointerId = e.pointerId;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.dragging || e.pointerId !== this.activePointerId) return;
    e.preventDefault();
    const dx = (e.clientX - this.lastX) * this.sensitivity;
    const dy = (e.clientY - this.lastY) * this.sensitivity;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.pendingDx += dx;
    this.pendingDy += dy;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.dragging = false;
    this.activePointerId = null;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.onFirstInteract?.();
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    this.keys.add(code);
    if (code === 'Space') {
      this.empRequested = true;
    }
    if (code === 'KeyP' || code === 'Escape') {
      this.pauseRequested = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  consumeDelta(): { dx: number; dy: number } {
    const dx = this.pendingDx;
    const dy = this.pendingDy;
    this.pendingDx = 0;
    this.pendingDy = 0;
    return { dx, dy };
  }

  getKeyboardVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) x -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) x += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) y -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  consumeEmp(): boolean {
    if (this.empRequested) {
      this.empRequested = false;
      return true;
    }
    return false;
  }

  consumePause(): boolean {
    if (this.pauseRequested) {
      this.pauseRequested = false;
      return true;
    }
    return false;
  }

  reset(): void {
    this.dragging = false;
    this.activePointerId = null;
    this.pendingDx = 0;
    this.pendingDy = 0;
    this.empRequested = false;
    this.pauseRequested = false;
  }

  destroy(): void {
    this.el.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }
}
