import type { AchievementDef } from './types';

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'graze_100',
    title: '100 GRAZE IN 1 RUN',
    metric: 'RUN_GRAZE',
    target: 100,
    reward: 350,
  },
  {
    id: 'boss_no_hit',
    title: 'NO-HIT BOSS BREACH',
    metric: 'BOSS_NO_HIT',
    target: 1,
    reward: 600,
  },
  {
    id: 'emp_150',
    title: 'EMP 150 BULLETS',
    metric: 'EMP_CONVERT',
    target: 150,
    reward: 500,
  },
  {
    id: 'score_1m',
    title: '1M TOTAL SCORE',
    metric: 'TOTAL_SCORE',
    target: 1_000_000,
    reward: 450,
  },
  {
    id: 'kills_500',
    title: '500 HOSTILES WIPED',
    metric: 'TOTAL_KILLS',
    target: 500,
    reward: 300,
  },
  {
    id: 'combo_250',
    title: '250× COMBO CHAIN',
    metric: 'MAX_COMBO',
    target: 250,
    reward: 400,
  },
  {
    id: 'coins_5k',
    title: '5K DATA CHIPS',
    metric: 'TOTAL_COINS',
    target: 5000,
    reward: 350,
  },
  {
    id: 'boss_5',
    title: '5 BOSSES PURGED',
    metric: 'BOSSES_KILLED',
    target: 5,
    reward: 550,
  },
  {
    id: 'evo_1',
    title: 'OVERCLOCK EVOLVE',
    metric: 'EVO_UNLOCKED',
    target: 1,
    reward: 500,
  },
  {
    id: 'lv_12',
    title: 'REACH LV.12',
    metric: 'RUN_LEVEL',
    target: 12,
    reward: 320,
  },
];
