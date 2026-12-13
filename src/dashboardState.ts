import type { CitySnapshot } from './city3d/useCityEngine';
import { loadW, PUMP_START_TANK, PUMP_STOP_TANK, SOLAR_PEAK_W } from './city3d/simulation';
import type { BatteryStatus, PowerTreeFullState, SerialState } from './types';

const SOLAR_PANEL_V = 5.2;
const GENERATING_W = 0.3;
const BAG_FULL_FLOAT = 0.98;

function batteryStatus(s: CitySnapshot['sim']): BatteryStatus {
  const load = loadW(s);
  const gain = s.solarW + s.piezoW;
  if (gain > load) return 'charging';
  return load > 0 ? 'discharging' : 'idle';
}

export function toDashboardState(snap: CitySnapshot, serial: SerialState): PowerTreeFullState {
  const { sim, controls, process } = snap;
  const generating = sim.solarW > GENERATING_W;
  const lowFloat = sim.tank > PUMP_STOP_TANK;
  const highFloat = sim.tank >= PUMP_START_TANK;
  const fullFloat = sim.bag >= BAG_FULL_FLOAT;
  return {
    mode: serial.connected ? 'live' : 'demo',
    scenario: process.stage,
    isSunOn: generating,
    isRaining: controls.rain > 0.05,
    isCarMoving: snap.cars > 0,
    solar: {
      status: generating ? 'generating' : 'idle',
      voltage: Math.round((SOLAR_PANEL_V * sim.solarW * 10) / SOLAR_PEAK_W) / 10,
    },
    piezo: { hits: snap.piezoHits, hasSignal: snap.cars > 0, status: snap.cars > 0 ? 'signal' : 'idle' },
    water: {
      lowFloat,
      highFloat,
      fullFloat,
      pumpRunning: sim.pumpOn,
      reservoirStatus: highFloat ? 'high' : lowFloat ? 'low' : 'empty',
      treeTankStatus: fullFloat ? 'full' : 'not_full',
      reservoirVisualLevel: sim.tank * 100,
      treeVisualLevel: sim.bag * 100,
    },
    battery: batteryStatus(sim),
    ledOn: sim.lampOn,
    serial,
  };
}
