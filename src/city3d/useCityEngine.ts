import { useCallback, useEffect, useState } from 'react';
import { pauseAuto, selectStage, setControl, skipStage, startAuto, stepCity, type CityState } from './engine';
import { createRuntime, type Runtime } from './runtime';
import type { SimControls } from './simulation';
import type { Scenario } from './types';

const TICK_MS = 50;
const MAX_DT = 0.25;
const SNAPSHOT_MS = 200;

export interface CitySnapshot extends CityState {
  cars: number;
  piezoHits: number;
  fps: number;
}

export interface CityEngine {
  rt: Runtime;
  snap: CitySnapshot;
  selectStage: (s: Scenario) => void;
  toggleAuto: () => void;
  skip: () => void;
  setControl: (key: keyof SimControls, value: number) => void;
}

function snapshot(rt: Runtime): CitySnapshot {
  return {
    process: rt.process,
    manual: rt.manual,
    controls: rt.controls,
    sim: rt.sim,
    cars: rt.carsOnPiezo,
    piezoHits: rt.piezoHits,
    fps: rt.fps,
  };
}

export function useCityEngine(): CityEngine {
  const [rt] = useState(createRuntime);
  const [snap, setSnap] = useState(() => snapshot(rt));

  useEffect(() => {
    let last = performance.now();
    const tick = setInterval(() => {
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, MAX_DT);
      last = now;
      Object.assign(rt, stepCity(rt, rt.carsOnPiezo, dt));
    }, TICK_MS);
    const publish = setInterval(() => setSnap(snapshot(rt)), SNAPSHOT_MS);
    return () => {
      clearInterval(tick);
      clearInterval(publish);
    };
  }, [rt]);

  const apply = useCallback(
    (f: (c: CityState) => CityState) => {
      Object.assign(rt, f(rt));
      setSnap(snapshot(rt));
    },
    [rt],
  );

  return {
    rt,
    snap,
    selectStage: useCallback((s: Scenario) => apply((c) => selectStage(c, s)), [apply]),
    toggleAuto: useCallback(() => apply((c) => (c.process.auto ? pauseAuto(c) : startAuto(c))), [apply]),
    skip: useCallback(() => apply(skipStage), [apply]),
    setControl: useCallback((key: keyof SimControls, value: number) => apply((c) => setControl(c, key, value)), [apply]),
  };
}
