export type StageEventType = 'NONE' | 'DATA_STORM' | 'HACK_2X';

export interface EventState {
  active: StageEventType;
  label: string;
  timer: number;
  cooldown: number;
}

export function createEventState(): EventState {
  return {
    active: 'NONE',
    label: '',
    timer: 0,
    cooldown: 16,
  };
}

export function tickEventState(
  state: EventState,
  dt: number,
  bossActive: boolean,
  roll: () => number,
): { started: StageEventType | null; spawnGate: 'OVERCLOCK' | 'HACK2X' | null } {
  let started: StageEventType | null = null;
  let spawnGate: 'OVERCLOCK' | 'HACK2X' | null = null;

  if (state.timer > 0) {
    state.timer -= dt;
    if (state.timer <= 0) {
      state.active = 'NONE';
      state.label = '';
      state.timer = 0;
    }
    return { started, spawnGate };
  }

  state.cooldown -= dt;
  if (state.cooldown <= 0 && !bossActive) {
    const r = roll();
    if (r < 0.36) {
      state.active = 'DATA_STORM';
      state.label = 'DATA STORM';
      state.timer = 7.5;
      started = 'DATA_STORM';
    } else if (r < 0.68) {
      spawnGate = roll() < 0.65 ? 'OVERCLOCK' : 'HACK2X';
    } else {
      state.active = 'HACK_2X';
      state.label = '2X HACK TIME';
      state.timer = 8.5;
      started = 'HACK_2X';
    }
    state.cooldown = 18 + roll() * 10;
  }

  return { started, spawnGate };
}
