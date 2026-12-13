import { SCENARIO_PRESETS, type SimControls, type SimState } from './simulation';
import type { Scenario } from './types';

export const STAGES: readonly Scenario[] = ['DAY', 'NIGHT', 'FLOOD', 'DROUGHT'];

export const DAY_BATTERY_GOAL = 90;
export const DAY_SECONDS = 20;
export const NIGHT_SECONDS = 30;
export const RAIN_SECONDS = 15;
export const FLOOD_DRY = 0.02;
export const BAG_FULL = 0.95;
export const BAG_EMPTY = 0.02;

export interface ProcessState {
  stage: Scenario;
  auto: boolean;
  elapsed: number;
}

interface StageRule {
  label: string;
  goal: string;
  maxSeconds: number;
  controls(elapsed: number): SimControls;
  progress(elapsed: number, sim: SimState): number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const STAGE_RULES: Record<Scenario, StageRule> = {
  DAY: {
    label: 'Sáng',
    goal: `Nắng sạc pin tới ${DAY_BATTERY_GOAL}%`,
    maxSeconds: 40,
    controls: (e) => ({ hour: 7 + 10 * clamp01(e / DAY_SECONDS), rain: 0, drought: 0 }),
    progress: (e, s) => Math.min(e / DAY_SECONDS, s.battery / DAY_BATTERY_GOAL),
  },
  NIGHT: {
    label: 'Tối',
    goal: 'Đèn đường sáng suốt đêm bằng điện trong pin',
    maxSeconds: NIGHT_SECONDS,
    controls: (e) => ({ hour: (19 + 10 * clamp01(e / NIGHT_SECONDS)) % 24, rain: 0, drought: 0 }),
    progress: (e) => e / NIGHT_SECONDS,
  },
  FLOOD: {
    label: 'Mưa lũ',
    goal: 'Nước lũ xuống bể ngầm, bơm đầy túi trong cây, đường rút hết nước',
    maxSeconds: 75,
    controls: (e) => ({ ...SCENARIO_PRESETS.FLOOD, rain: e < RAIN_SECONDS ? SCENARIO_PRESETS.FLOOD.rain : 0 }),
    progress: (e, s) => Math.min(e / RAIN_SECONDS, s.bag / BAG_FULL, s.flood <= FLOOD_DRY ? 1 : 1 - s.flood),
  },
  DROUGHT: {
    label: 'Hạn hán',
    goal: 'Phun sương tưới cây bằng nước đã trữ cho tới khi túi cạn',
    maxSeconds: 45,
    controls: () => ({ ...SCENARIO_PRESETS.DROUGHT }),
    progress: (_, s) => 1 - s.bag,
  },
};

export function goalProgress(p: ProcessState, sim: SimState): number {
  return clamp01(STAGE_RULES[p.stage].progress(p.elapsed, sim));
}

export function nextStage(stage: Scenario): Scenario {
  return STAGES[(STAGES.indexOf(stage) + 1) % STAGES.length];
}

export function stepProcess(p: ProcessState, sim: SimState, dt: number): ProcessState {
  const elapsed = p.elapsed + dt;
  if (!p.auto) return { ...p, elapsed };
  const done = goalProgress({ ...p, elapsed }, sim) >= 1 || elapsed >= STAGE_RULES[p.stage].maxSeconds;
  return done ? { stage: nextStage(p.stage), auto: true, elapsed: 0 } : { ...p, elapsed };
}
