import type { ThemePalette } from '../data/types';

export interface SpriteSet {
  enemyOrb: HTMLCanvasElement;
  enemyBossOrb: HTMLCanvasElement;
  enemyDart: HTMLCanvasElement;
  playerBullet: HTMLCanvasElement;
  playerCrit: HTMLCanvasElement;
  playerSpread: HTMLCanvasElement;
  playerRail: HTMLCanvasElement;
  coinChip: HTMLCanvasElement;
  coinGold: HTMLCanvasElement;
  coinXp: HTMLCanvasElement;
  glowPrimary: HTMLCanvasElement;
  glowSecondary: HTMLCanvasElement;
  glowGold: HTMLCanvasElement;
}

function makeGlowCircle(
  size: number,
  outerColor: string,
  midColor: string,
  coreColor: string,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, coreColor);
  grad.addColorStop(0.28, midColor);
  grad.addColorStop(0.62, outerColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function makeBulletRect(
  w: number,
  h: number,
  glowColor: string,
  coreColor: string,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, h * 0.52);
  grad.addColorStop(0, coreColor);
  grad.addColorStop(0.42, glowColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.roundRect(w / 2 - 2.2, h * 0.2, 4.4, h * 0.6, 2.2);
  ctx.fill();
  return c;
}

function makeDiamond(
  size: number,
  glowColor: string,
  coreColor: string,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, glowColor);
  grad.addColorStop(0.55, glowColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.globalAlpha = 1;
  ctx.fillStyle = coreColor;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(half, half - size * 0.26);
  ctx.lineTo(half + size * 0.2, half);
  ctx.lineTo(half, half + size * 0.26);
  ctx.lineTo(half - size * 0.2, half);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  return c;
}

function makeDart(size: number, glowColor: string, coreColor: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half * 0.9);
  grad.addColorStop(0, glowColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.globalAlpha = 1;
  ctx.fillStyle = coreColor;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(half, half - size * 0.3);
  ctx.lineTo(half + size * 0.17, half + size * 0.22);
  ctx.lineTo(half, half + size * 0.12);
  ctx.lineTo(half - size * 0.17, half + size * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  return c;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((ch) => ch + ch).join('')
    : clean;
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

export class SpriteCache {
  private currentThemeId = '';
  private set: SpriteSet | null = null;

  get(theme: ThemePalette): SpriteSet {
    if (this.set && this.currentThemeId === theme.id) {
      return this.set;
    }
    this.currentThemeId = theme.id;
    this.set = {
      enemyOrb: makeGlowCircle(
        30,
        hexToRgba(theme.enemyBullet, 0.32),
        hexToRgba(theme.enemyBullet, 0.95),
        theme.enemyBulletCore,
      ),
      enemyBossOrb: makeGlowCircle(
        40,
        hexToRgba(theme.danger, 0.35),
        hexToRgba(theme.danger, 0.98),
        '#fff9f9',
      ),
      enemyDart: makeDart(32, theme.enemyBullet, theme.enemyBulletCore),
      playerBullet: makeBulletRect(22, 38, hexToRgba(theme.playerBullet, 0.75), '#ffffff'),
      playerCrit: makeBulletRect(28, 44, hexToRgba(theme.gold, 0.85), '#fffdf0'),
      playerSpread: makeGlowCircle(
        26,
        hexToRgba(theme.accent, 0.3),
        hexToRgba(theme.accent, 0.92),
        '#ffffff',
      ),
      playerRail: makeBulletRect(32, 68, hexToRgba(theme.accent, 0.9), '#ffffff'),
      coinChip: makeDiamond(24, theme.gold, '#fffbe0'),
      coinGold: makeDiamond(32, '#ffe066', '#ffffff'),
      coinXp: makeGlowCircle(18, hexToRgba(theme.primary, 0.3), hexToRgba(theme.primary, 0.95), '#ffffff'),
      glowPrimary: makeGlowCircle(96, hexToRgba(theme.primary, 0.14), hexToRgba(theme.primary, 0.55), 'rgba(255,255,255,0.95)'),
      glowSecondary: makeGlowCircle(96, hexToRgba(theme.secondary, 0.14), hexToRgba(theme.secondary, 0.55), 'rgba(255,255,255,0.9)'),
      glowGold: makeGlowCircle(96, 'rgba(255,217,74,0.16)', 'rgba(255,217,74,0.62)', 'rgba(255,255,255,0.95)'),
    };
    return this.set;
  }
}
