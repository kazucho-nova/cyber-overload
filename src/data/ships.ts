import type { ShipDef, ShipId } from './types';

export const SHIPS: Record<ShipId, ShipDef> = {
  INTERCEPTOR: {
    id: 'INTERCEPTOR',
    name: 'INTERCEPTOR',
    tag: 'BALANCE',
    unlockCost: 0,
    speed: 1.0,
    fireRate: 1.0,
    damage: 1.0,
    grazeRadius: 34,
    empGain: 1.0,
    shields: 2,
    magnetRadius: 96,
    accentColor: '#00f0ff',
  },
  PHANTOM: {
    id: 'PHANTOM',
    name: 'PHANTOM',
    tag: 'GRAZE / EMP',
    unlockCost: 1200,
    speed: 1.24,
    fireRate: 1.12,
    damage: 0.92,
    grazeRadius: 50,
    empGain: 1.45,
    shields: 2,
    magnetRadius: 124,
    accentColor: '#ff2bd6',
  },
  JUGGERNAUT: {
    id: 'JUGGERNAUT',
    name: 'JUGGERNAUT',
    tag: 'HEAVY / PWR',
    unlockCost: 2200,
    speed: 0.86,
    fireRate: 0.9,
    damage: 1.45,
    grazeRadius: 30,
    empGain: 0.92,
    shields: 4,
    magnetRadius: 88,
    accentColor: '#ffd94a',
  },
};

export const SHIP_LIST: ShipDef[] = [
  SHIPS.INTERCEPTOR,
  SHIPS.PHANTOM,
  SHIPS.JUGGERNAUT,
];
