import { THEMES } from '../data/themes';
import { UPGRADES } from '../data/upgrades';
import type { RunResult } from '../data/types';
import { formatCompact, formatExact } from '../engine/format';

export async function generateShareCardBlob(
  result: RunResult,
  playerTag: string,
): Promise<Blob> {
  const theme = THEMES[result.theme];
  const w = 1080;
  const h = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Background
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, theme.bgDeep);
  bg.addColorStop(0.5, theme.bg);
  bg.addColorStop(1, '#020308');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Diagonal cyber grid
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.25;
  for (let x = -h; x < w + h; x += 72) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h * 0.4, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Outer frame
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 8;
  ctx.strokeRect(42, 42, w - 84, h - 84);
  ctx.strokeStyle = theme.secondary;
  ctx.lineWidth = 3;
  ctx.strokeRect(58, 58, w - 116, h - 116);

  // Header
  ctx.fillStyle = theme.primary;
  ctx.font = '900 44px "Orbitron", sans-serif';
  ctx.fillText('CYBER//OVERLOAD', 96, 148);
  ctx.fillStyle = theme.textDim;
  ctx.font = '700 28px "Share Tech Mono", monospace';
  ctx.fillText(`PROTOCOL ZERO  |  ${result.mode}  |  ${result.dateStr}`, 96, 198);

  // Player Tag + Ship
  ctx.fillStyle = theme.gold;
  ctx.font = '900 32px "Orbitron", sans-serif';
  ctx.fillText(`[${playerTag.toUpperCase().slice(0, 3)}] ${result.ship}`, 96, 260);

  // Rank Stamp
  ctx.save();
  ctx.translate(w - 230, 360);
  ctx.rotate(-0.12);
  ctx.strokeStyle = theme.gold;
  ctx.lineWidth = 10;
  ctx.strokeRect(-125, -105, 250, 210);
  ctx.fillStyle = theme.gold;
  ctx.font = '900 112px "Orbitron", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(result.rank, 0, 8);
  ctx.restore();

  // Score hero block
  ctx.fillStyle = theme.textDim;
  ctx.font = '700 26px "Share Tech Mono", monospace';
  ctx.fillText('FINAL SCORE', 96, 360);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 108px "Orbitron", sans-serif';
  ctx.fillText(formatCompact(result.score), 96, 466);
  ctx.fillStyle = theme.primary;
  ctx.font = '700 30px "Share Tech Mono", monospace';
  ctx.fillText(formatExact(result.score), 96, 518);

  // Stat cards grid
  const stats = [
    { label: 'MAX COMBO', val: `${result.maxCombo}×`, col: theme.secondary },
    { label: 'GRAZE', val: `${result.grazeCount}`, col: theme.graze },
    { label: 'CHIPS', val: `+${formatCompact(result.coinsEarned)}`, col: theme.gold },
    { label: 'BOSSES', val: `${result.bossesKilled}`, col: theme.danger },
    { label: 'LEVEL', val: `LV.${result.level}`, col: theme.accent },
    { label: 'KILLS', val: `${result.kills}`, col: theme.primary },
  ];

  stats.forEach((s, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const sx = 96 + col * 462;
    const sy = 590 + row * 145;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(sx, sy, 426, 120);
    ctx.strokeStyle = s.col;
    ctx.lineWidth = 3;
    ctx.strokeRect(sx, sy, 426, 120);

    ctx.fillStyle = theme.textDim;
    ctx.font = '700 22px "Share Tech Mono", monospace';
    ctx.fillText(s.label, sx + 26, sy + 42);
    ctx.fillStyle = s.col;
    ctx.font = '900 48px "Orbitron", sans-serif';
    ctx.fillText(s.val, sx + 26, sy + 94);
  });

  // Build tags
  ctx.fillStyle = theme.textDim;
  ctx.font = '700 24px "Share Tech Mono", monospace';
  ctx.fillText('BUILD LOADOUT', 96, 1080);

  const entries = Object.entries(result.upgrades).slice(0, 6);
  let bx = 96;
  let by = 1106;
  entries.forEach(([id, lv]) => {
    const def = UPGRADES[id as keyof typeof UPGRADES];
    if (!def) return;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(bx, by, 286, 62);
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, 286, 62);
    ctx.fillStyle = def.color;
    ctx.font = '700 20px "Orbitron", sans-serif';
    ctx.fillText(`${def.shortStat} LV.${lv}`, bx + 18, by + 39);
    bx += 302;
    if (bx > 720) {
      bx = 96;
      by += 78;
    }
  });

  // Footer
  ctx.fillStyle = theme.textDim;
  ctx.font = '700 22px "Share Tech Mono", monospace';
  ctx.fillText(`THEME: ${theme.name.toUpperCase()}  //  ZERO-LATENCY PLAY`, 96, 1280);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create share image'));
    }, 'image/png');
  });
}

export async function shareOrDownloadCard(
  result: RunResult,
  playerTag: string,
): Promise<'SHARED' | 'DOWNLOADED'> {
  const blob = await generateShareCardBlob(result, playerTag);
  const fileName = `cyber-overload-${result.mode.toLowerCase()}-${result.score}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        title: 'CYBER//OVERLOAD: PROTOCOL ZERO',
        text: `${result.mode} | ${result.rank} | ${formatCompact(result.score)} PTS`,
        files: [file],
      });
      return 'SHARED';
    } catch {
      // Fallback to download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'DOWNLOADED';
}
