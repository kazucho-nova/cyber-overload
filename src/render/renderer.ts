import type {
  BossEntity,
  Coin,
  Enemy,
  EnemyBullet,
  GraphicsQuality,
  LightningBolt,
  Particle,
  PlayerBullet,
  PopupText,
  ShockwaveRing,
  StageGate,
  ThemePalette,
} from '../data/types';
import { SpriteCache } from './sprites';

export interface RenderState {
  width: number;
  height: number;
  time: number;
  theme: ThemePalette;
  quality: GraphicsQuality;
  reducedMotion: boolean;
  shakeX: number;
  shakeY: number;
  zoom: number;
  glitchIntensity: number; // 0..1 RGB chroma split
  flashAlpha: number;
  flashColor: string;
  feverActive: boolean;
  bulletTimeFactor: number; // < 1 when slowed
  highRiskLineY: number;
  highRiskActive: boolean;
  isTitle: boolean;
  player: {
    x: number;
    y: number;
    coreRadius: number;
    grazeRadius: number;
    invulnTimer: number;
    shields: number;
    auraLevel: number;
    orbitalCount: number;
    trailStyle: string;
    trail: { x: number; y: number }[];
    empGauge: number;
  };
  playerBullets: PlayerBullet[];
  enemyBullets: EnemyBullet[];
  enemies: Enemy[];
  boss: BossEntity;
  coins: Coin[];
  particles: Particle[];
  popups: PopupText[];
  rings: ShockwaveRing[];
  bolts: LightningBolt[];
  gate: StageGate | null;
  bgParticles: { x: number; y: number; s: number; spd: number; a: number }[];
}

export class GameRenderer {
  private sprites = new SpriteCache();

  render(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const { width, height, theme } = state;
    const sp = this.sprites.get(theme);

    ctx.save();
    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, theme.bgDeep);
    bgGrad.addColorStop(0.55, theme.bg);
    bgGrad.addColorStop(1, theme.bgDeep);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Camera zoom & shake
    const applyZoom = !state.reducedMotion && Math.abs(state.zoom - 1) > 0.001;
    if (applyZoom || state.shakeX !== 0 || state.shakeY !== 0) {
      ctx.translate(width * 0.5 + state.shakeX, height * 0.5 + state.shakeY);
      if (applyZoom) ctx.scale(state.zoom, state.zoom);
      ctx.translate(-width * 0.5, -height * 0.5);
    }

    // Perspective scrolling wireframe grid
    this.drawGrid(ctx, state);

    // Ambient data particles
    this.drawBgParticles(ctx, state);

    // High-risk auto-collect line
    this.drawHighRiskLine(ctx, state);

    // Stage Gate (OVERCLOCK / 2X HACK)
    if (state.gate && state.gate.active) {
      this.drawGate(ctx, state.gate, theme, state.time);
    }

    // Coins & XP chips
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < state.coins.length; i++) {
      const c = state.coins[i];
      if (!c.active) continue;
      if (c.kind === 'GOLD') {
        ctx.drawImage(sp.coinGold, c.x - 16, c.y - 16);
      } else if (c.kind === 'CHIP') {
        ctx.drawImage(sp.coinChip, c.x - 12, c.y - 12);
      } else {
        ctx.drawImage(sp.coinXp, c.x - 9, c.y - 9);
      }
    }
    ctx.restore();

    // Player bullets
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < state.playerBullets.length; i++) {
      const b = state.playerBullets[i];
      if (!b.active) continue;
      if (b.kind === 'RAIL') {
        ctx.drawImage(sp.playerRail, b.x - 16, b.y - 34);
      } else if (b.kind === 'BLACKHOLE') {
        const r = b.radius;
        ctx.drawImage(sp.glowSecondary, b.x - r * 1.4, b.y - r * 1.4, r * 2.8, r * 2.8);
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(b.x, b.y, r * (0.65 + 0.1 * Math.sin(state.time * 16)), 0, Math.PI * 2);
        ctx.stroke();
      } else if (b.kind === 'SPREAD' || b.kind === 'STORM') {
        ctx.drawImage(sp.playerSpread, b.x - 13, b.y - 13);
      } else if (b.isCrit) {
        ctx.drawImage(sp.playerCrit, b.x - 14, b.y - 22);
      } else {
        ctx.drawImage(sp.playerBullet, b.x - 11, b.y - 19);
      }
    }
    ctx.restore();

    // Enemies
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.active) continue;
      this.drawEnemy(ctx, e, theme, state.time);
    }

    // Boss
    if (state.boss.active) {
      this.drawBoss(ctx, state.boss, theme, state.time, height);
    }

    // Player trail & ship
    this.drawPlayer(ctx, state);

    // Lightning bolts (graze arcs + tesla chain)
    this.drawBolts(ctx, state.bolts);

    // Enemy bullets (drawn above ships for razor-sharp readability!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < state.enemyBullets.length; i++) {
      const b = state.enemyBullets[i];
      if (!b.active) continue;
      if (b.kind === 'BOSS' || b.kind === 'RING') {
        ctx.drawImage(sp.enemyBossOrb, b.x - 20, b.y - 20);
      } else if (b.kind === 'DART') {
        const ang = Math.atan2(b.vy, b.vx) + Math.PI / 2;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.drawImage(sp.enemyDart, -16, -16);
        ctx.restore();
      } else {
        ctx.drawImage(sp.enemyOrb, b.x - 15, b.y - 15);
      }
    }
    ctx.restore();

    // Redraw player ultra-small core ON TOP of bullets so hitbox is always crystal clear
    this.drawPlayerCore(ctx, state);

    // Shockwave rings
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < state.rings.length; i++) {
      const r = state.rings[i];
      if (!r.active) continue;
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * alpha + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Particles
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.kind === 'SHARD') {
        ctx.fillRect(p.x - p.size * 0.6, p.y - p.size * 0.6, p.size * 1.2, p.size * 1.2);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, p.size * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Floating popups (GRAZE!, NEAR MISS!, DMG numbers)
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < state.popups.length; i++) {
      const t = state.popups[i];
      if (!t.active) continue;
      const alpha = Math.max(0, Math.min(1, (t.life / t.maxLife) * 1.5));
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${t.size}px "Orbitron", sans-serif`;
      ctx.fillStyle = '#04070e';
      ctx.fillText(t.text, t.x + 1.5, t.y + 1.5);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();

    ctx.restore();

    // Bullet-time vignette
    if (state.bulletTimeFactor < 0.85) {
      const strength = (1 - state.bulletTimeFactor) * 0.5;
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.25,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.65,
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,220,255,${strength.toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Flash overlay
    if (state.flashAlpha > 0.01 && !state.reducedMotion) {
      ctx.save();
      ctx.globalAlpha = state.flashAlpha;
      ctx.fillStyle = state.flashColor;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // RGB chromatic glitch strips
    if (state.glitchIntensity > 0.02 && !state.reducedMotion) {
      const bands = state.quality === 'HIGH' ? 6 : 3;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < bands; i++) {
        const y = ((state.time * 900 + i * 137) % height);
        const h = 4 + (i % 3) * 6;
        const shift = (Math.sin(state.time * 80 + i * 7) * 14) * state.glitchIntensity;
        ctx.fillStyle = i % 2 === 0
          ? `rgba(255, 43, 214, ${(0.28 * state.glitchIntensity).toFixed(2)})`
          : `rgba(0, 240, 255, ${(0.28 * state.glitchIntensity).toFixed(2)})`;
        ctx.fillRect(shift, y, width, h);
      }
      ctx.restore();
    }

    // Subtle CRT scanlines (skipped in ECO mode)
    if (state.quality === 'HIGH') {
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
      for (let y = 0; y < height; y += 4) {
        ctx.fillRect(0, y, width, 1);
      }
      ctx.restore();
    }
  }

  private drawGrid(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const { width, height, theme, time } = state;
    const speed = state.feverActive ? 220 : 120;
    const scroll = (time * speed) % 48;

    ctx.save();
    ctx.strokeStyle = state.feverActive ? theme.secondary : theme.grid;
    ctx.globalAlpha = state.feverActive ? 0.34 : 0.25;
    ctx.lineWidth = 1;

    // Perspective vertical lines
    const cx = width * 0.5;
    const horizonY = -height * 0.15;
    const cols = 10;
    ctx.beginPath();
    for (let i = -cols; i <= cols; i++) {
      const bottomX = cx + i * (width / 7);
      const topX = cx + i * (width / 22);
      ctx.moveTo(topX, horizonY);
      ctx.lineTo(bottomX, height + 10);
    }

    // Scrolling horizontal lines
    for (let y = scroll; y < height + 48; y += 48) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawBgParticles(ctx: CanvasRenderingContext2D, state: RenderState): void {
    ctx.save();
    ctx.fillStyle = state.feverActive ? state.theme.gold : state.theme.primary;
    for (let i = 0; i < state.bgParticles.length; i++) {
      const p = state.bgParticles[i];
      ctx.globalAlpha = p.a;
      ctx.fillRect(p.x, p.y, p.s, p.s * 3.5);
    }
    ctx.restore();
  }

  private drawHighRiskLine(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const { width, highRiskLineY, highRiskActive, theme, time, isTitle } = state;
    if (isTitle) return;
    ctx.save();
    ctx.strokeStyle = highRiskActive ? theme.gold : theme.primary;
    ctx.globalAlpha = highRiskActive ? 0.65 + 0.25 * Math.sin(time * 12) : 0.24;
    ctx.lineWidth = highRiskActive ? 2 : 1;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(0, highRiskLineY);
    ctx.lineTo(width, highRiskLineY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = '700 10px "Share Tech Mono", monospace';
    ctx.fillStyle = highRiskActive ? theme.gold : theme.textDim;
    ctx.globalAlpha = highRiskActive ? 0.95 : 0.5;
    ctx.fillText(highRiskActive ? 'MAX COLLECT ×2.0' : 'AUTO-COLLECT LINE', 10, highRiskLineY - 5);
    ctx.restore();
  }

  private drawGate(
    ctx: CanvasRenderingContext2D,
    gate: StageGate,
    theme: ThemePalette,
    time: number,
  ): void {
    const color = gate.kind === 'OVERCLOCK' ? theme.primary : theme.gold;
    const half = gate.width * 0.5;
    ctx.save();
    ctx.globalAlpha = gate.triggered ? 0.25 : 0.85 + 0.15 * Math.sin(time * 10);
    ctx.fillStyle = color;
    ctx.globalAlpha *= 0.18;
    ctx.fillRect(gate.x - half, gate.y - 12, gate.width, 24);

    ctx.globalAlpha = gate.triggered ? 0.25 : 0.95;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(gate.x - half, gate.y - 12, gate.width, 24);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gate.kind === 'OVERCLOCK' ? '2× ROF GATE' : '2× CHIP GATE', gate.x, gate.y);
    ctx.restore();
  }

  private drawEnemy(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    theme: ThemePalette,
    time: number,
  ): void {
    ctx.save();

    // Laser sniper telegraph line
    if (e.kind === 'SNIPER' && e.warnTimer > 0) {
      ctx.save();
      ctx.strokeStyle = theme.danger;
      ctx.globalAlpha = 0.45 + 0.5 * Math.sin(time * 40);
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x + Math.cos(e.aimAngle) * 900, e.y + Math.sin(e.aimAngle) * 900);
      ctx.stroke();
      ctx.restore();
    }

    // Active sniper beam
    if (e.kind === 'SNIPER' && e.firingLaser > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = theme.danger;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x + Math.cos(e.aimAngle) * 900, e.y + Math.sin(e.aimAngle) * 900);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.restore();
    }

    const isFlash = e.hitFlash > 0;
    const baseColor =
      isFlash ? '#ffffff' :
      e.kind === 'VAULT' ? theme.gold :
      e.kind === 'SNIPER' ? theme.danger :
      e.kind === 'SHIELDED' ? theme.secondary :
      e.kind === 'SPLITTER' ? '#c77dff' :
      theme.primary;

    ctx.translate(e.x, e.y);
    ctx.strokeStyle = baseColor;
    ctx.fillStyle = isFlash ? '#ffffff' : 'rgba(8, 12, 22, 0.85)';
    ctx.lineWidth = 2.4;

    if (e.kind === 'VAULT') {
      // Golden piñata vault hexagon
      ctx.rotate(time * 1.4);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const r = e.radius * (i % 2 === 0 ? 1.05 : 0.9);
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme.gold;
      ctx.font = '900 12px "Orbitron", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 1);
    } else if (e.kind === 'SHIELDED') {
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Rotating shield arc
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 7, e.shieldAngle, e.shieldAngle + Math.PI * 0.85);
      ctx.stroke();
    } else if (e.kind === 'SNIPER') {
      ctx.beginPath();
      ctx.moveTo(0, e.radius);
      ctx.lineTo(e.radius * 0.85, -e.radius * 0.8);
      ctx.lineTo(-e.radius * 0.85, -e.radius * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.kind === 'SPLITTER' || e.kind === 'MINI_SPLITTER') {
      ctx.rotate(time * (e.kind === 'SPLITTER' ? 2.2 : 4));
      ctx.beginPath();
      ctx.rect(-e.radius * 0.72, -e.radius * 0.72, e.radius * 1.44, e.radius * 1.44);
      ctx.fill();
      ctx.stroke();
    } else {
      // Drone diamond
      ctx.beginPath();
      ctx.moveTo(0, -e.radius);
      ctx.lineTo(e.radius * 0.82, 0);
      ctx.lineTo(0, e.radius);
      ctx.lineTo(-e.radius * 0.82, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // Mini HP bar when damaged (drawn in world coordinates to preserve DPR & shake)
    if (e.hp < e.maxHp && e.maxHp > 20) {
      const bw = e.radius * 1.8;
      const ratio = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 9, bw, 3.5);
      ctx.fillStyle = isFlash ? '#ffffff' : baseColor;
      ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 9, bw * ratio, 3.5);
    }
  }

  private drawBoss(
    ctx: CanvasRenderingContext2D,
    boss: BossEntity,
    theme: ThemePalette,
    time: number,
    height: number,
  ): void {
    ctx.save();

    // Boss tracking laser warning / beam
    if (boss.laserWarn > 0) {
      ctx.save();
      ctx.strokeStyle = theme.danger;
      ctx.globalAlpha = 0.5 + 0.45 * Math.sin(time * 45);
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y);
      ctx.lineTo(boss.x + Math.cos(boss.laserAngle) * height * 1.3, boss.y + Math.sin(boss.laserAngle) * height * 1.3);
      ctx.stroke();
      ctx.restore();
    } else if (boss.laserFire > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = theme.danger;
      ctx.lineWidth = 28;
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y);
      ctx.lineTo(boss.x + Math.cos(boss.laserAngle) * height * 1.3, boss.y + Math.sin(boss.laserAngle) * height * 1.3);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.restore();
    }

    // Circular HP Phase Ring around Boss
    const hpRatio = Math.max(0, boss.hp / boss.maxHp);
    const ringR = boss.radius + 26;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = boss.phase % 2 === 0 ? theme.danger : theme.secondary;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, ringR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * hpRatio);
    ctx.stroke();

    // Destructible wing parts
    for (const part of boss.parts) {
      if (part.destroyed) continue;
      const px = boss.x + part.offsetX;
      const py = boss.y + part.offsetY;
      ctx.save();
      ctx.translate(px, py);
      ctx.fillStyle = part.hitFlash > 0 ? '#ffffff' : 'rgba(15, 10, 26, 0.92)';
      ctx.strokeStyle = part.hitFlash > 0 ? '#ffffff' : theme.secondary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -part.radius);
      ctx.lineTo(part.radius, 0);
      ctx.lineTo(0, part.radius);
      ctx.lineTo(-part.radius, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Main Boss Core Hull
    ctx.save();
    ctx.translate(boss.x, boss.y);
    ctx.rotate(Math.sin(time * 1.1) * 0.08);
    const color = boss.hitFlash > 0 ? '#ffffff' : theme.danger;
    ctx.fillStyle = boss.hitFlash > 0 ? '#ffffff' : 'rgba(12, 6, 18, 0.95)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const r = boss.radius * (i % 2 === 0 ? 1.0 : 0.78);
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner pulsing core
    ctx.fillStyle = boss.phase % 2 === 0 ? theme.primary : theme.gold;
    ctx.beginPath();
    ctx.arc(0, 0, boss.radius * (0.34 + 0.05 * Math.sin(time * 10)), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const { player, theme, time } = state;

    // Plasma aura ring
    if (player.auraLevel > 0) {
      const auraR = 56 + player.auraLevel * 12;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = theme.secondary;
      ctx.globalAlpha = 0.25 + 0.1 * Math.sin(time * 12);
      ctx.lineWidth = 2 + player.auraLevel * 0.5;
      ctx.beginPath();
      ctx.arc(player.x, player.y, auraR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Motion trail (cosmetic from Decrypt gacha)
    if (player.trail.length > 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i < player.trail.length; i++) {
        const p0 = player.trail[i - 1];
        const p1 = player.trail[i];
        const t = i / player.trail.length;
        let col = theme.primary;
        if (player.trailStyle === 'PRISM') col = `hsl(${(time * 240 + i * 28) % 360}, 100%, 62%)`;
        else if (player.trailStyle === 'GOLD_SPARK') col = theme.gold;
        else if (player.trailStyle === 'BINARY') col = '#39ff14';
        else if (player.trailStyle === 'VOID') col = '#c77dff';
        else if (player.trailStyle === 'PLASMA') col = theme.accent;

        ctx.strokeStyle = col;
        ctx.globalAlpha = t * 0.55;
        ctx.lineWidth = t * 10;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Orbital drones (bits)
    if (player.orbitalCount > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const dist = 42;
      for (let i = 0; i < player.orbitalCount; i++) {
        const a = time * 3.4 + (i * Math.PI * 2) / player.orbitalCount;
        const ox = player.x + Math.cos(a) * dist;
        const oy = player.y + Math.sin(a) * dist;
        ctx.fillStyle = theme.accent;
        ctx.beginPath();
        ctx.arc(ox, oy, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Graze halo ring
    ctx.save();
    ctx.strokeStyle = player.empGauge >= 100 ? theme.gold : theme.graze;
    ctx.globalAlpha = player.empGauge >= 100 ? 0.55 + 0.3 * Math.sin(time * 18) : 0.16;
    ctx.lineWidth = player.empGauge >= 100 ? 2.2 : 1.1;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.grazeRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Ship silhouette
    ctx.save();
    ctx.translate(player.x, player.y);
    if (player.invulnTimer > 0 && Math.floor(time * 24) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    ctx.fillStyle = 'rgba(6, 12, 24, 0.9)';
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(15, 11);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 14);
    ctx.lineTo(-6, 7);
    ctx.lineTo(-15, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Thruster flame
    ctx.fillStyle = theme.secondary;
    ctx.beginPath();
    ctx.moveTo(-5, 10);
    ctx.lineTo(5, 10);
    ctx.lineTo(0, 20 + Math.sin(time * 50) * 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawPlayerCore(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const { player, theme } = state;
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = theme.secondary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.coreRadius + 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawBolts(ctx: CanvasRenderingContext2D, bolts: LightningBolt[]): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < bolts.length; i++) {
      const b = bolts[i];
      if (!b.active || b.points.length < 2) continue;
      const alpha = Math.max(0, b.life / b.maxLife);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width;
      ctx.beginPath();
      ctx.moveTo(b.points[0].x, b.points[0].y);
      for (let j = 1; j < b.points.length; j++) {
        ctx.lineTo(b.points[j].x, b.points[j].y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
