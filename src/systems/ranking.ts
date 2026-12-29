import type { GameMode, PersistentData, RankEntry, RankGrade } from '../data/types';
import { getTodaySeedString } from '../engine/rng';

export function computeRank(score: number, mode: GameMode): RankGrade {
  const scale = mode === 'BLITZ' ? 0.55 : mode === 'BOSS_RUSH' ? 0.85 : 1.0;
  const s = score / scale;
  if (s >= 2_500_000) return 'SSS';
  if (s >= 900_000) return 'SS';
  if (s >= 350_000) return 'S+';
  if (s >= 120_000) return 'S';
  if (s >= 35_000) return 'A';
  return 'B';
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
