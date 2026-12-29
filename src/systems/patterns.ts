import type { BossEntity, EnemyBullet, StageGate } from '../data/types';
import type { ObjectPool } from '../engine/pool';

export function emitRadialRing(
  pool: ObjectPool<EnemyBullet>,
  x: number,
  y: number,
  count: number,
  speed: number,
  angleOffset: number,
  color: string,
  kind: EnemyBullet['kind'] = 'RING',
  radius = 4.6,
  turnRate = 0,
): void {
  const step = (Math.PI * 2) / count;
  for (let i = 0; i < count; i++) {
    const b = pool.acquire();
    if (!b) return;
    const a = angleOffset + i * step;
    b.x = x;
    b.y = y;
    b.vx = Math.cos(a) * speed;
    b.vy = Math.sin(a) * speed;
    b.radius = radius;
    b.grazed = false;
    b.nearMissed = false;
    b.kind = kind;
    b.color = color;
    b.age = 0;
    b.accel = 0;
    b.turnRate = turnRate;
  }
}

export function emitAimedFan(
  pool: ObjectPool<EnemyBullet>,
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  count: number,
  spreadRad: number,
  speed: number,
  color: string,
  kind: EnemyBullet['kind'] = 'DART',
): void {
  const base = Math.atan2(targetY - y, targetX - x);
  for (let i = 0; i < count; i++) {
    const b = pool.acquire();
    if (!b) return;
    const t = count === 1 ? 0 : i / (count - 1) - 0.5;
    const a = base + t * spreadRad;
    b.x = x;
    b.y = y;
    b.vx = Math.cos(a) * speed;
    b.vy = Math.sin(a) * speed;
    b.radius = 4.6;
    b.grazed = false;
    b.nearMissed = false;
    b.kind = kind;
    b.color = color;
    b.age = 0;
    b.accel = 0;
    b.turnRate = 0;
  }
}

export function emitFirewallGrid(
  pool: ObjectPool<EnemyBullet>,
  width: number,
  y: number,
  columns: number,
  speed: number,
  gapIndex: number,
  color: string,
): void {
  const step = width / (columns + 1);
  for (let i = 1; i <= columns; i++) {
    if (i === gapIndex || i === gapIndex + 1) continue;
    const b = pool.acquire();
    if (!b) return;
    b.x = step * i;
    b.y = y;
    b.vx = 0;
    b.vy = speed;
    b.radius = 5.2;
    b.grazed = false;
    b.nearMissed = false;
    b.kind = 'BOSS';
    b.color = color;
    b.age = 0;
    b.accel = 0.08;
    b.turnRate = 0;
  }
}

export function updateBossPattern(
  boss: BossEntity,
  dt: number,
  width: number,
  playerX: number,
  playerY: number,
  pool: ObjectPool<EnemyBullet>,
  primaryColor: string,
  dangerColor: string,
  onLaserWarn: () => void,
): void {
  boss.patternTimer += dt;
  boss.fireTimer -= dt;

  // Gentle horizontal hover
  const sway = Math.min(width * 0.28, 120);
  boss.x = width * 0.5 + Math.sin(boss.age * (0.75 + boss.phase * 0.16)) * sway;
  boss.y += (boss.targetY - boss.y) * Math.min(1, dt * 3.5);

  const switchEvery = 5.4;
  if (boss.patternTimer >= switchEvery) {
    boss.patternTimer = 0;
    boss.patternIndex = (boss.patternIndex + 1) % 4;
    boss.laserWarn = 0;
    boss.laserFire = 0;
  }

  const speedScale = 1 + (boss.level - 1) * 0.08 + boss.phase * 0.07;

  // Pattern 0: Double Helix Spiral
  if (boss.patternIndex === 0) {
    if (boss.fireTimer <= 0) {
      boss.fireTimer = Math.max(0.085, 0.15 - boss.phase * 0.015);
      const arms = 3 + Math.min(boss.phase, 2);
      const a = boss.age * 2.4;
      emitRadialRing(pool, boss.x, boss.y + 10, arms, 165 * speedScale, a, dangerColor, 'BOSS', 4.8);
      emitRadialRing(pool, boss.x, boss.y + 10, arms, 130 * speedScale, -a * 1.15, primaryColor, 'ORB', 4.2);
    }
  }
  // Pattern 1: Firewall Grid + Aimed Dart
  else if (boss.patternIndex === 1) {
    if (boss.fireTimer <= 0) {
      boss.fireTimer = Math.max(0.46, 0.72 - boss.phase * 0.06);
      const cols = 10;
      const gap = 1 + (Math.floor(boss.age * 2) % (cols - 2));
      emitFirewallGrid(pool, width, boss.y + 24, cols, 155 * speedScale, gap, dangerColor);
      if (!boss.parts[0].destroyed) {
        emitAimedFan(pool, boss.x + boss.parts[0].offsetX, boss.y + boss.parts[0].offsetY, playerX, playerY, 3, 0.45, 210 * speedScale, primaryColor);
      }
      if (!boss.parts[1].destroyed) {
        emitAimedFan(pool, boss.x + boss.parts[1].offsetX, boss.y + boss.parts[1].offsetY, playerX, playerY, 3, 0.45, 210 * speedScale, primaryColor);
      }
    }
  }
  // Pattern 2: Tracking Laser Warning + Burst
  else if (boss.patternIndex === 2) {
    if (boss.patternTimer < 1.1) {
      if (boss.laserWarn <= 0) {
        onLaserWarn();
      }
      boss.laserWarn = 1.1 - boss.patternTimer;
      boss.laserAngle = Math.atan2(playerY - boss.y, playerX - boss.x);
      boss.laserFire = 0;
    } else if (boss.patternTimer < 2.15) {
      boss.laserWarn = 0;
      boss.laserFire = 1;
      const targetAngle = Math.atan2(playerY - boss.y, playerX - boss.x);
      const diff = Math.atan2(Math.sin(targetAngle - boss.laserAngle), Math.cos(targetAngle - boss.laserAngle));
      boss.laserAngle += diff * Math.min(1, dt * 1.1);
      if (boss.fireTimer <= 0) {
        boss.fireTimer = 0.28;
        emitRadialRing(pool, boss.x, boss.y, 8, 175 * speedScale, boss.age * 1.8, primaryColor, 'ORB', 4.3);
      }
    } else {
      boss.laserWarn = 0;
      boss.laserFire = 0;
      if (boss.fireTimer <= 0) {
        boss.fireTimer = 0.34;
        emitAimedFan(pool, boss.x, boss.y + 18, playerX, playerY, 7, 0.9, 195 * speedScale, dangerColor, 'DART');
      }
    }
  }
  // Pattern 3: Flower Ring Burst
  else {
    if (boss.fireTimer <= 0) {
      boss.fireTimer = Math.max(0.32, 0.54 - boss.phase * 0.05);
      const count = 14 + boss.phase * 2;
      const spin = (Math.floor(boss.patternTimer * 2) % 2 === 0 ? 1 : -1) * 0.25;
      emitRadialRing(pool, boss.x, boss.y + 6, count, 150 * speedScale, boss.age * 1.4, dangerColor, 'RING', 4.8, spin);
    }
  }
}

export function createStageGate(
  width: number,
  kind: StageGate['kind'],
  rngVal: number,
): StageGate {
  const gateW = Math.min(148, width * 0.36);
  const margin = gateW * 0.5 + 24;
  const x = margin + rngVal * Math.max(10, width - margin * 2);
  return {
    active: true,
    x,
    y: -48,
    width: gateW,
    vy: 120,
    kind,
    triggered: false,
  };
}
