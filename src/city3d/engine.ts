import { nextStage, STAGE_RULES, stepProcess, type ProcessState } from './process';
import { initialSimState, SCENARIO_PRESETS, stepSimulation, type SimControls, type SimState } from './simulation';
import type { Scenario } from './types';

export interface CityState {
  process: ProcessState;
  manual: SimControls;
  controls: SimControls;
  sim: SimState;
}

export function initialCity(stage: Scenario = 'DAY'): CityState {
  return {
    process: { stage, auto: false, elapsed: 0 },
    manual: { ...SCENARIO_PRESETS[stage] },
    controls: { ...SCENARIO_PRESETS[stage] },
    sim: initialSimState(),
  };
}

export function stepCity(c: CityState, carsOnPiezo: number, dt: number): CityState {
  const process = stepProcess(c.process, c.sim, dt);
  const controls = process.auto ? STAGE_RULES[process.stage].controls(process.elapsed) : c.manual;
  const sim = stepSimulation(c.sim, { ...controls, carsOnPiezo }, dt);
  return { ...c, process, controls, sim };
}

export function selectStage(c: CityState, stage: Scenario): CityState {
  return {
    ...c,
    process: { stage, auto: false, elapsed: 0 },
    manual: { ...SCENARIO_PRESETS[stage] },
    controls: { ...SCENARIO_PRESETS[stage] },
  };
}

export function startAuto(c: CityState): CityState {
  return { ...c, process: { ...c.process, auto: true, elapsed: 0 } };
}

export function pauseAuto(c: CityState): CityState {
  return { ...c, process: { ...c.process, auto: false }, manual: { ...c.controls } };
}

export function skipStage(c: CityState): CityState {
  const stage = nextStage(c.process.stage);
  return c.process.auto ? { ...c, process: { stage, auto: true, elapsed: 0 } } : selectStage(c, stage);
}

export function setControl(c: CityState, key: keyof SimControls, value: number): CityState {
  const manual = { ...c.controls, [key]: value };
  return { ...c, process: { ...c.process, auto: false }, manual, controls: manual };
}
