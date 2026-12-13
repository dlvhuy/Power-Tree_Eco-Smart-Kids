import type { Scenario } from './types';

type V3 = [number, number, number];

export interface Shot {
  label: string;
  position: V3;
  target: V3;
  xray: boolean;
}

export type ShotId = 'overview' | 'tree' | 'piezo' | 'underground' | 'eye' | 'home';

export const SHOTS: Record<ShotId, Shot> = {
  overview: { label: 'Tổng quan', position: [30, 34, 44], target: [0, 2, 0], xray: false },
  tree: { label: 'Cận cảnh cây', position: [9, 8, 15], target: [0, 5.5, 0], xray: false },
  piezo: { label: 'Đường & piezo', position: [20, 9, 26], target: [7, 0.5, 12], xray: false },
  underground: { label: 'Dưới đất', position: [17, 13, 21], target: [0, -1.5, 0], xray: true },
  eye: { label: 'Ngang tầm mắt', position: [13.5, 2, 30], target: [2, 1.2, 4], xray: false },
  home: { label: 'Về góc đầu', position: [0, 20, 42], target: [0, 5, 0], xray: false },
};

export const SHOT_ORDER: ShotId[] = ['overview', 'tree', 'piezo', 'underground', 'eye', 'home'];

export const STAGE_SHOT: Record<Scenario, ShotId> = {
  DAY: 'overview',
  NIGHT: 'eye',
  FLOOD: 'underground',
  DROUGHT: 'tree',
};
