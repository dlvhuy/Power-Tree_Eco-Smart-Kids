import { BAG_EMPTY, BAG_FULL, DAY_BATTERY_GOAL, FLOOD_DRY, goalProgress } from './process';
import { loadW, MIST_MIN_DROUGHT, PUMP_START_TANK } from './simulation';
import { DRAINS, FLOOD_MAX_DEPTH, LAMPS, LANES, MEDIAN_TOP, PIEZO_CLUSTER_Z, TANK } from './layout';
import type { CityState } from './engine';
import type { Scenario } from './types';

type V3 = [number, number, number];

export interface StorySnap extends Pick<CityState, 'process' | 'controls' | 'sim'> {
  cars: number;
}

export interface StoryMarker {
  at: V3;
  title: string;
  value?: (s: StorySnap) => string;
}

export interface StoryStep {
  label: string;
  reached: (s: StorySnap) => boolean;
  marker?: StoryMarker;
}

export interface Story {
  text: string;
  steps: StoryStep[];
}

const GENERATING_W = 0.3;
const pct = (v: number) => `${Math.round(v * 100)}%`;

const AT = {
  solar: [0, MEDIAN_TOP + 9, 0] as V3,
  piezo: [LANES[2].x, 0.2, PIEZO_CLUSTER_Z[1]] as V3,
  battery: [0, MEDIAN_TOP + 2, 0] as V3,
  lamp: [LAMPS[5].x, 5, LAMPS[5].z] as V3,
  drain: [DRAINS[3].x, 0.1, DRAINS[3].z] as V3,
  tank: [TANK.x, TANK.y, TANK.z] as V3,
  bag: [0, MEDIAN_TOP + 4.2, 0] as V3,
  road: [9, 0.4, -4] as V3,
  mist: [2.8, MEDIAN_TOP + 7.8, 1.6] as V3,
  grass: [0, MEDIAN_TOP + 0.3, 14] as V3,
  soil: [-18, 0.2, 18] as V3,
};

const battery: StoryMarker = { at: AT.battery, title: 'Pin', value: (s) => `${Math.round(s.sim.battery)}%` };
const bag: StoryMarker = { at: AT.bag, title: 'Túi trong cây', value: (s) => pct(s.sim.bag) };

export const STORIES: Record<Scenario, Story> = {
  DAY: {
    text: 'Lá pin hứng nắng, xe chạy qua gạch piezo. Cả hai cùng sạc pin cho cây.',
    steps: [
      {
        label: 'Nắng chiếu, lá pin tạo điện',
        reached: (s) => s.sim.solarW > GENERATING_W,
        marker: { at: AT.solar, title: 'Điện mặt trời', value: (s) => `${s.sim.solarW.toFixed(1)} W` },
      },
      {
        label: 'Xe đè gạch piezo, tạo thêm điện',
        reached: (s) => s.cars > 0,
        marker: { at: AT.piezo, title: 'Gạch piezo', value: (s) => `${s.cars} xe · ${s.sim.piezoW.toFixed(1)} W` },
      },
      { label: 'Điện chảy vào pin', reached: (s) => s.sim.solarW + s.sim.piezoW > loadW(s.sim) && s.sim.battery < 100, marker: battery },
      { label: `Pin đầy ${DAY_BATTERY_GOAL}%`, reached: (s) => s.sim.battery >= DAY_BATTERY_GOAL },
    ],
  },
  NIGHT: {
    text: 'Trời tối, cây dùng điện đã tích trong pin để thắp đèn đường.',
    steps: [
      {
        label: 'Mặt trời lặn, lá pin nghỉ',
        reached: (s) => s.sim.solarW <= GENERATING_W,
        marker: { at: AT.solar, title: 'Điện mặt trời', value: (s) => `${s.sim.solarW.toFixed(1)} W` },
      },
      {
        label: 'Đèn đường tự bật',
        reached: (s) => s.sim.lampOn,
        marker: { at: AT.lamp, title: 'Đèn đường', value: (s) => (s.sim.lampOn ? 'Sáng' : 'Tắt') },
      },
      { label: 'Pin nuôi đèn suốt đêm', reached: (s) => goalProgress(s.process, s.sim) >= 0.5, marker: battery },
      { label: 'Gần sáng, pin vẫn còn điện', reached: (s) => goalProgress(s.process, s.sim) >= 0.9 && s.sim.battery > 0 },
    ],
  },
  FLOOD: {
    text: 'Nước lũ chảy xuống bể ngầm, bơm đưa lên túi trong cây, đường rút hết nước.',
    steps: [
      { label: 'Nước qua cống xuống bể ngầm', reached: (s) => s.sim.drainFlow > 0.01, marker: { at: AT.drain, title: 'Cống thu nước' } },
      {
        label: `Bể đầy ${Math.round(PUMP_START_TANK * 100)}% thì bơm chạy`,
        reached: (s) => s.sim.pumpOn,
        marker: { at: AT.tank, title: 'Bể ngầm', value: (s) => pct(s.sim.tank) },
      },
      { label: 'Bơm đưa nước lên túi trong cây', reached: (s) => s.sim.bag >= BAG_FULL, marker: bag },
      {
        label: 'Đường rút hết nước',
        reached: (s) => s.controls.rain < 0.05 && s.sim.flood <= FLOOD_DRY,
        marker: { at: AT.road, title: 'Nước trên đường', value: (s) => `${Math.round(s.sim.flood * FLOOD_MAX_DEPTH * 100)} cm` },
      },
    ],
  },
  DROUGHT: {
    text: 'Trời nắng gắt, cây lấy nước đã trữ trong túi để phun sương tưới cỏ.',
    steps: [
      {
        label: 'Nắng gắt, đất khô nứt',
        reached: (s) => s.controls.drought >= MIST_MIN_DROUGHT,
        marker: { at: AT.soil, title: 'Độ khô', value: (s) => pct(s.controls.drought) },
      },
      {
        label: 'Cây phun sương tưới cỏ',
        reached: (s) => s.sim.misting,
        marker: { at: AT.mist, title: 'Phun sương', value: (s) => (s.sim.misting ? 'Đang phun' : 'Nghỉ') },
      },
      {
        label: 'Cỏ vẫn xanh nhờ nước trữ',
        reached: (s) => s.sim.misting && s.sim.medianHealth >= 0.95,
        marker: { at: AT.grass, title: 'Cỏ dải phân cách', value: (s) => pct(s.sim.medianHealth) },
      },
      { label: 'Túi nước cạn, chờ cơn mưa sau', reached: (s) => s.sim.bag <= BAG_EMPTY, marker: bag },
    ],
  },
};

export interface StoryTrack {
  stage: Scenario;
  elapsed: number;
  reached: boolean[];
}

export function trackStory(prev: StoryTrack | null, s: StorySnap): StoryTrack {
  const { stage, elapsed } = s.process;
  const fresh = !prev || prev.stage !== stage || elapsed < prev.elapsed;
  const before = fresh ? [] : prev.reached;
  return { stage, elapsed, reached: STORIES[stage].steps.map((step, i) => Boolean(before[i]) || step.reached(s)) };
}
