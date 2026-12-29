import type { GameMode, PersistentData, RankEntry, RankGrade } from '../data/types';
import { getTodaySeedString } from '../engine/rng';

export interface RankInput {
  score: number;
  mode: GameMode;
  elapsedTime?: number;
  kills?: number;
  bossesKilled?: number;
  hitsTaken?: number;
}

export function computeRank(
  scoreOrInput: number | RankInput,
  modeArg?: GameMode,
): RankGrade {
  const input: RankInput =
    typeof scoreOrInput === 'number'
      ? { score: scoreOrInput, mode: modeArg ?? 'ENDLESS' }
      : scoreOrInput;

  const scale = input.mode === 'BLITZ' ? 0.58 : input.mode === 'BOSS_RUSH' ? 0.85 : 1.0;
  const elapsed = input.elapsedTime ?? 0;
  const kills = input.kills ?? 0;
  const bosses = input.bossesKilled ?? 0;
  const hits = input.hitsTaken ?? 0;

  const bossBonus = bosses * 85_000;
  const survivalBonus = Math.min(elapsed, 300) * 180 + kills * 220;
  const noHitBonus = elapsed >= 20 && hits === 0 ? 55_000 : 0;
  const hitPenalty = Math.max(0, hits - 1) * 14_000;

  const perf = (input.score + bossBonus + survivalBonus + noHitBonus - hitPenalty) / scale;
  if (perf >= 3_200_000) return 'SSS';
  if (perf >= 1_400_000) return 'SS';
  if (perf >= 600_000) return 'S+';
  if (perf >= 280_000) return 'S';
  if (perf >= 120_000) return 'A';
  if (perf >= 50_000) return 'B';
  return 'C';
}

export function addRankingEntry(
  data: PersistentData,
  entry: Omit<RankEntry, 'date'>,
): boolean {
  const list = data.rankings[entry.mode];
  const full: RankEntry = {
    ...entry,
    tag: (entry.tag || 'OPZ').toUpperCase().slice(0, 3),
    date: getTodaySeedString(),
  };
  const prevBest = list.length > 0 ? list[0].score : 0;
  list.push(full);
  list.sort((a, b) => b.score - a.score);
  if (list.length > 10) list.length = 10;
  return full.score > prevBest;
}
