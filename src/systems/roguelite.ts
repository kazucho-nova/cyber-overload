import { EVOLUTION_LIST, UPGRADE_LIST, UPGRADES } from '../data/upgrades';
import type { EvolutionId, UpgradeChoice, UpgradeId } from '../data/types';
import type { SeededRng } from '../engine/rng';

export function getAvailableEvolutions(
  levels: Partial<Record<UpgradeId, number>>,
  unlocked: EvolutionId[],
): EvolutionId[] {
  const out: EvolutionId[] = [];
  for (const evo of EVOLUTION_LIST) {
    if (unlocked.includes(evo.id)) continue;
    const [a, b] = evo.requires;
    if ((levels[a] ?? 0) >= UPGRADES[a].maxLevel && (levels[b] ?? 0) >= UPGRADES[b].maxLevel) {
      out.push(evo.id);
    }
  }
  return out;
}

export function rollUpgradeChoices(
  levels: Partial<Record<UpgradeId, number>>,
  unlockedEvos: EvolutionId[],
  rng: SeededRng | null,
): UpgradeChoice[] {
  const choices: UpgradeChoice[] = [];
  const nextFloat = () => (rng ? rng.next() : Math.random());

  // Prioritize any ready OVERCLOCK synergy evolution
  const readyEvos = getAvailableEvolutions(levels, unlockedEvos);
  for (const evoId of readyEvos) {
    if (choices.length >= 3) break;
    const def = EVOLUTION_LIST.find((e) => e.id === evoId)!;
    choices.push({
      kind: 'EVOLUTION',
      id: def.id,
      name: def.name,
      statText: def.shortTag,
      levelText: 'OVERCLOCK!',
      color: def.color,
      isNew: true,
    });
  }

  const candidates = UPGRADE_LIST.filter(
    (u) => (levels[u.id] ?? 0) < u.maxLevel,
  );

  // Shuffle copy
  const pool = candidates.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextFloat() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  for (const def of pool) {
    if (choices.length >= 3) break;
    const curLv = levels[def.id] ?? 0;
    const nextLv = curLv + 1;
    choices.push({
      kind: 'UPGRADE',
      id: def.id,
      name: def.name,
      statText: def.statPerLevel(nextLv),
      levelText: nextLv >= def.maxLevel ? 'MAX' : `LV.${nextLv}`,
      color: def.color,
      isNew: curLv === 0,
    });
  }

  // Fallback if everything is maxed: offer overdrive bonus
  while (choices.length < 3) {
    const fallbackId: UpgradeId = (['CRIT_MATRIX', 'EMP_CHARGE', 'MAGNET_OVER'] as UpgradeId[])[choices.length % 3];
    const def = UPGRADES[fallbackId];
    choices.push({
      kind: 'UPGRADE',
      id: fallbackId,
      name: `${def.name}++`,
      statText: 'SCORE +25%',
      levelText: 'LIMIT+',
      color: '#ffd94a',
      isNew: false,
    });
  }

  return choices;
}
