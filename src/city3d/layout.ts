export const STREET_Z = 40;
export const MEDIAN_HALF = 4.5;
export const MEDIAN_HALF_LEN = 25;
export const MEDIAN_TOP = 0.35;
export const ROAD_OUTER = 11.5;
export const SIDEWALK_OUTER = 15.5;
export const SIDEWALK_TOP = 0.18;
export const LANE_WIDTH = 3.5;
export const FLOOD_MAX_DEPTH = 0.4;

export const TANK = { x: 0, y: -2.25, z: 0, w: 6, h: 2.5, d: 8 };
export const PIPE_BOTTOM = -2.5;
export const BAG_LEVEL_Y = 4.2;
export const FOUNTAIN_Z = 7.5;

export interface Lane {
  x: number;
  dir: 1 | -1;
}

export const LANES: Lane[] = [
  { x: -9.75, dir: 1 },
  { x: -6.25, dir: 1 },
  { x: 6.25, dir: -1 },
  { x: 9.75, dir: -1 },
];

export const PIEZO_CLUSTER_Z = [-12, 12];
export const PIEZO_TILES: { x: number; z: number }[] = LANES.flatMap((lane) =>
  PIEZO_CLUSTER_Z.flatMap((cz) =>
    [-0.55, 0.55].flatMap((dx) => [-1.1, 0, 1.1].map((dz) => ({ x: lane.x + dx, z: cz + dz }))),
  ),
);

export type CarModel = 'car_sedan' | 'car_hatchback' | 'car_suv';

export interface CarSpec {
  model: CarModel;
  color: string;
  lane: number;
  z: number;
  speed: number;
}

export const CARS: CarSpec[] = [
  { model: 'car_sedan', color: '#F2F2F2', lane: 0, z: -30, speed: 7 },
  { model: 'car_hatchback', color: '#D7262B', lane: 1, z: -5, speed: 8.5 },
  { model: 'car_suv', color: '#F2C230', lane: 0, z: 15, speed: 7 },
  { model: 'car_sedan', color: '#F07A2A', lane: 2, z: 20, speed: 8 },
  { model: 'car_hatchback', color: '#5AA0D8', lane: 3, z: -10, speed: 6.5 },
  { model: 'car_suv', color: '#EDEDED', lane: 2, z: -25, speed: 8 },
  { model: 'car_sedan', color: '#F2F2F2', lane: 3, z: 30, speed: 6.5 },
];

export const CAR_HALF_LEN = 2.25;

export const LAMPS: { x: number; z: number; face: 1 | -1 }[] = [
  ...[-20, -10, 10, 20].flatMap((z) => [
    { x: -3.4, z, face: -1 as const },
    { x: 3.4, z, face: 1 as const },
  ]),
  ...[-30, -10, 10, 30].flatMap((z) => [
    { x: -12.1, z, face: 1 as const },
    { x: 12.1, z, face: -1 as const },
  ]),
];

export const ROADSIDE_TREES: { x: number; z: number }[] = [-35, -25, -15, -5, 5, 15, 25, 35].flatMap((z) => [
  { x: -13.8, z },
  { x: 13.8, z },
]);

export type BuildingModel = 'building_a' | 'building_b' | 'building_c';

export const BUILDINGS: { model: BuildingModel; x: number; z: number; face: 1 | -1 }[] = [
  { model: 'building_c', x: -22, z: -22, face: 1 },
  { model: 'building_a', x: -23.5, z: -5, face: 1 },
  { model: 'building_b', x: -22, z: 12, face: 1 },
  { model: 'building_b', x: 22, z: -22, face: -1 },
  { model: 'building_c', x: 22, z: -7, face: -1 },
  { model: 'building_c', x: 22, z: 8, face: -1 },
];

export const DRAINS: { x: number; z: number }[] = [6, -6].flatMap((z) =>
  [-11.25, -4.75, 4.75, 11.25].map((x) => ({ x, z })),
);

export const DRAIN_PIPE_Y = -1.2;

export const DRAIN_PATHS: [number, number, number][][] = [6, -6].flatMap((z) =>
  [-1, 1].map((side) => [
    [side * 11.25, 0, z] as [number, number, number],
    [side * 11.25, DRAIN_PIPE_Y, z] as [number, number, number],
    [side * (TANK.w / 2), DRAIN_PIPE_Y, z * 0.5] as [number, number, number],
    [side * (TANK.w / 2 - 0.6), TANK.y, z * 0.5] as [number, number, number],
  ]),
);

export const PUMP_PATH: [number, number, number][] = [
  [0, TANK.y - 0.6, 0.4],
  [0, TANK.y - 0.6, 0],
  [0, BAG_LEVEL_Y + MEDIAN_TOP + 1.2, 0],
];

export const MIST_NOZZLES: [number, number, number][] = Array.from({ length: 6 }, (_, i) => {
  const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
  return [Math.cos(a) * 3.2, 7.8, Math.sin(a) * 3.2];
});
