import { createContext, useContext } from 'react';
import { initialCity, type CityState } from './engine';
import { PIEZO_TILES } from './layout';
import type { Shot } from './camera';

export type Quality = 0 | 1 | 2;
export type QualityMode = 'auto' | Quality;
export type FpsCap = 30 | 60;

export interface Runtime extends CityState {
  xray: boolean;
  carsOnPiezo: number;
  piezoHits: number;
  piezoGlow: Float32Array;
  quality: Quality;
  qualityMode: QualityMode;
  fpsCap: FpsCap;
  fps: number;
  camGoal: Shot | null;
}

export function createRuntime(): Runtime {
  return {
    ...initialCity(),
    xray: false,
    carsOnPiezo: 0,
    piezoHits: 0,
    piezoGlow: new Float32Array(PIEZO_TILES.length),
    quality: 1,
    qualityMode: 'auto',
    fpsCap: 30,
    fps: 0,
    camGoal: null,
  };
}

export const RuntimeContext = createContext<Runtime | null>(null);

export function useRuntime(): Runtime {
  const rt = useContext(RuntimeContext);
  if (!rt) throw new Error('useRuntime must be used inside CityScene3D');
  return rt;
}
