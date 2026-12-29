import type { PooledItem } from '../data/types';

export class ObjectPool<T extends PooledItem> {
  readonly items: T[];
  private cursor = 0;

  constructor(size: number, factory: () => T) {
    this.items = new Array(size);
    for (let i = 0; i < size; i++) {
      const item = factory();
      item.active = false;
      this.items[i] = item;
    }
  }

  acquire(): T | null {
    const len = this.items.length;
    for (let i = 0; i < len; i++) {
      const idx = (this.cursor + i) % len;
      const item = this.items[idx];
      if (!item.active) {
        item.active = true;
        this.cursor = (idx + 1) % len;
        return item;
      }
    }
    return null;
  }

  clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
    this.cursor = 0;
  }

  countActive(): number {
    let c = 0;
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].active) c++;
    }
    return c;
  }
}
