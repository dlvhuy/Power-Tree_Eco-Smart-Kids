import type { Scenario } from './types';

export interface SimControls {
  hour: number;
  rain: number;
  drought: number;
}

export interface SimInputs extends SimControls {
  carsOnPiezo: number;
}

export interface SimState {
  battery: number;
  flood: number;
  tank: number;
  bag: number;
  pumpOn: boolean;
  misting: boolean;
  lampOn: boolean;
  medianHealth: number;
  solarW: number;
  piezoW: number;
  drainFlow: number;
}

export const SCENARIO_PRESETS: Record<Scenario, SimControls> = {
  DAY: { hour: 12, rain: 0, drought: 0 },
  NIGHT: { hour: 21, rain: 0, drought: 0 },
  FLOOD: { hour: 15, rain: 0.9, drought: 0 },
  DROUGHT: { hour: 13, rain: 0, drought: 0.85 },
};

export const SOLAR_PEAK_W = 6;
export const PIEZO_W_PER_CAR = 1.5;
export const LAMP_LOAD_W = 2.4;
export const PUMP_LOAD_W = 3;
export const MIST_LOAD_W = 0.5;
const BATTERY_PCT_PER_WS = 0.4;

const RAIN_TO_FLOOD = 0.12;
const SEWER_DRAIN = 0.05;
const TANK_DRAIN = 0.15;
const TANK_GAIN = 0.5;
const PUMP_FLOW = 0.06;
const BAG_GAIN = 1.5;
const MIST_USE = 0.03;

export const PUMP_START_TANK = 0.7;
export const PUMP_STOP_TANK = 0.1;
export const MIST_MIN_DROUGHT = 0.15;
const MIST_RESTART_BAG = 0.05;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function sunElevation(hour: number): number {
  return Math.sin((Math.PI * (hour - 6)) / 12);
}

export function isDark(hour: number): boolean {
  return sunElevation(hour) < 0.1;
}

export function loadW(s: Pick<SimState, 'lampOn' | 'pumpOn' | 'misting'>): number {
  return (s.lampOn ? LAMP_LOAD_W : 0) + (s.pumpOn ? PUMP_LOAD_W : 0) + (s.misting ? MIST_LOAD_W : 0);
}

export function initialSimState(): SimState {
  return {
    battery: 60,
    flood: 0,
    tank: 0.3,
    bag: 0.5,
    pumpOn: false,
    misting: false,
    lampOn: false,
    medianHealth: 1,
    solarW: 0,
    piezoW: 0,
    drainFlow: 0,
  };
}

export function stepSimulation(s: SimState, inp: SimInputs, dt: number): SimState {
  const rain = clamp01(inp.rain);
  const drought = clamp01(inp.drought);

  const solarW = SOLAR_PEAK_W * Math.max(0, sunElevation(inp.hour)) * (1 - 0.7 * rain);
  const piezoW = PIEZO_W_PER_CAR * inp.carsOnPiezo;

  const hasPower = s.battery > 0;
  const lampOn = isDark(inp.hour) && hasPower;
  const pumpOn = s.pumpOn
    ? hasPower && s.tank > PUMP_STOP_TANK && s.bag < 1
    : hasPower && s.tank >= PUMP_START_TANK && s.bag < 0.98;

  const wantMist = drought >= MIST_MIN_DROUGHT && hasPower;
  const misting = wantMist && (s.misting ? s.bag > 0 : s.bag > MIST_RESTART_BAG);

  const tankHasRoom = s.tank < 1;
  const toTank = tankHasRoom ? TANK_DRAIN * s.flood : 0;
  const toSewer = SEWER_DRAIN * s.flood;
  const flood = clamp01(s.flood + (RAIN_TO_FLOOD * rain - toTank - toSewer) * dt);

  const pumped = pumpOn ? Math.min(PUMP_FLOW * dt, s.tank) : 0;
  const tank = clamp01(s.tank + toTank * TANK_GAIN * dt - pumped);
  const mistUse = misting ? MIST_USE * drought * dt : 0;
  const bag = clamp01(s.bag + pumped * BAG_GAIN - mistUse);

  const load = loadW({ lampOn, pumpOn, misting });
  const battery = Math.min(100, Math.max(0, s.battery + (solarW + piezoW - load) * BATTERY_PCT_PER_WS * dt));

  let medianHealth = s.medianHealth;
  if (misting || rain > 0.05) medianHealth += 0.1 * dt;
  else medianHealth -= 0.008 * drought * dt;

  return {
    battery,
    flood,
    tank,
    bag,
    pumpOn,
    misting,
    lampOn,
    medianHealth: clamp01(medianHealth),
    solarW,
    piezoW,
    drainFlow: toTank + toSewer,
  };
}
