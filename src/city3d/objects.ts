import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MIST_NOZZLES, PIPE_BOTTOM, BAG_LEVEL_Y, TANK, MEDIAN_HALF, MEDIAN_HALF_LEN, MEDIAN_TOP, FOUNTAIN_Z } from './layout';
import type { BuildingModel, CarModel } from './layout';

const std = (name: string, color: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ name, color, roughness: 0.7, ...extra });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], name = '', shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

export const surfaceMaterials = new Set<THREE.Material>();

export function surface<T extends THREE.Material>(mat: T): T {
  surfaceMaterials.add(mat);
  return mat;
}

function placed(parts: [THREE.BufferGeometry, number, number, number][]): THREE.BufferGeometry {
  return mergeGeometries(parts.map(([g, x, y, z]) => g.clone().translate(x, y, z)));
}

function dropProfile(height: number, radius: number): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push(new THREE.Vector2(radius * Math.pow(Math.sin(Math.PI * t), 0.9) + 0.001, (t - 0.5) * height));
  }
  return pts;
}

function leafShape(len: number, width: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-len / 2, 0);
  s.quadraticCurveTo(0, width, len / 2, 0);
  s.quadraticCurveTo(0, -width, -len / 2, 0);
  return s;
}

export function createPowerTree(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'power_tree';

  const trunkProfile: [number, number][] = [
    [0, 2.0], [0.6, 1.5], [2, 1.15], [3.5, 0.95], [5, 0.9], [6.5, 1.1], [7.8, 1.7], [8.6, 2.4],
  ];
  const bars: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.17;
    const curve = new THREE.CatmullRomCurve3(
      trunkProfile.map(([y, r]) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)),
    );
    bars.push(new THREE.TubeGeometry(curve, 20, 0.13, 6));
  }
  const trunk = mesh(mergeGeometries(bars), std('mat_trunk', '#D9A441', { roughness: 0.35, metalness: 0.25 }), 'power_tree_trunk');
  root.add(trunk);

  const band = mesh(new THREE.TorusGeometry(0.95, 0.1, 6, 24), std('mat_band', '#B87333', { metalness: 0.7, roughness: 0.3 }), 'power_tree_band');
  band.rotation.x = Math.PI / 2;
  band.position.y = 5;
  root.add(band);

  const pipe = mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 9 - PIPE_BOTTOM, 8),
    std('mat_pipe', '#9fd8ff', { transparent: true, opacity: 0.55 }),
    'power_tree_pipe',
    false,
  );
  pipe.position.y = (9 + PIPE_BOTTOM) / 2;
  root.add(pipe);

  const shellMat = std('mat_bag_shell', '#d6ecff', { transparent: true, opacity: 0.45, roughness: 0.1, emissive: '#9fd0ff', emissiveIntensity: 0.15, depthWrite: false });
  const waterMat = std('mat_bag_water', '#2F8CFF', { emissive: '#2F8CFF', emissiveIntensity: 0.9, transparent: true, opacity: 0.95 });
  for (const [side, x] of [['L', -0.55], ['R', 0.55]] as const) {
    const bag = new THREE.Group();
    bag.name = `water_bag_${side}`;
    bag.position.set(x, BAG_LEVEL_Y, 0);
    bag.add(mesh(new THREE.LatheGeometry(dropProfile(2.4, 0.45), 16), shellMat, `water_bag_${side}_shell`, false));
    bag.add(mesh(new THREE.LatheGeometry(dropProfile(2.2, 0.4), 16), waterMat, `water_bag_${side}_water`, false));
    root.add(bag);
  }

  const blobs: THREE.BufferGeometry[] = [];
  const addBlob = (x: number, y: number, z: number, r: number) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.translate(x, y, z);
    blobs.push(g);
  };
  addBlob(0, 10.6, 0, 3.2);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    addBlob(Math.cos(a) * 3.8, 9.6 + (i % 2) * 0.6, Math.sin(a) * 3.8, 2.3);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    addBlob(Math.cos(a) * 1.9, 12.2, Math.sin(a) * 1.9, 2.0);
  }
  const canopy = mesh(
    mergeGeometries(blobs),
    std('mat_tree_leaves', '#5DA83A', { flatShading: true, roughness: 0.85 }),
    'tree_canopy',
  );
  root.add(canopy);

  const cellGeo = new THREE.ShapeGeometry(leafShape(1.8, 1.0)).rotateX(-Math.PI / 2);
  const rimGeo = new THREE.ShapeGeometry(leafShape(2.05, 1.2)).rotateX(-Math.PI / 2).translate(0, -0.03, 0);
  const cells: THREE.BufferGeometry[] = [];
  const rims: THREE.BufferGeometry[] = [];
  const m4 = new THREE.Matrix4();
  const place = (a: number, r: number, y: number, tilt: number) => {
    m4.compose(
      new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, -tilt, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    );
    cells.push(cellGeo.clone().applyMatrix4(m4));
    rims.push(rimGeo.clone().applyMatrix4(m4));
  };
  for (let i = 0; i < 5; i++) place((i / 5) * Math.PI * 2, 1.6, 13.9, 0.35);
  for (let i = 0; i < 7; i++) place((i / 7) * Math.PI * 2 + 0.3, 4.4, 12.4, 0.5);
  const solar = mesh(
    mergeGeometries(cells),
    std('mat_solar', '#1E3C8C', { metalness: 0.6, roughness: 0.25, side: THREE.DoubleSide, emissive: '#3a6cff', emissiveIntensity: 0 }),
    'power_tree_solar_leaf',
  );
  root.add(solar);
  root.add(mesh(mergeGeometries(rims), std('mat_solar_rim', '#B7E07A', { side: THREE.DoubleSide }), 'power_tree_solar_rim'));

  const nozzleGeo = new THREE.CylinderGeometry(0.06, 0.1, 0.25, 6);
  const nozzleMat = std('mat_nozzle', '#d0d4d8', { metalness: 0.8, roughness: 0.3 });
  MIST_NOZZLES.forEach(([x, y, z], i) => {
    const n = mesh(nozzleGeo, nozzleMat, `mist_nozzle_${i + 1}`, false);
    n.position.set(x, y, z);
    root.add(n);
  });

  return root;
}

export function createFountain(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'fountain_basin';
  const stone = std('mat_stone', '#BFC3C7');
  const W = 5, D = 3.6, H = 0.7, T = 0.3;
  for (const [w, d, x, z] of [
    [W, T, 0, (D - T) / 2],
    [W, T, 0, -(D - T) / 2],
    [T, D, (W - T) / 2, 0],
    [T, D, -(W - T) / 2, 0],
  ]) {
    const wall = mesh(new THREE.BoxGeometry(w, H, d), stone);
    wall.position.set(x, H / 2, z);
    root.add(wall);
  }
  const water = mesh(
    new THREE.BoxGeometry(W - 2 * T, 0.45, D - 2 * T),
    std('mat_fountain_water', '#4aa8ff', { emissive: '#2F8CFF', emissiveIntensity: 0.35, transparent: true, opacity: 0.85, roughness: 0.1 }),
    'fountain_water',
    false,
  );
  water.position.y = 0.25;
  root.add(water);
  const jetMat = std('mat_fountain_jet', '#e6f6ff', { emissive: '#9fd8ff', emissiveIntensity: 0.4, transparent: true, opacity: 0.7 });
  [-1.4, 0, 1.4].forEach((x, i) => {
    const jet = mesh(new THREE.ConeGeometry(0.12, 1.2, 8).translate(0, 0.6, 0), jetMat, `fountain_jet_${i}`, false);
    jet.position.set(x, 0.45, 0);
    root.add(jet);
  });
  return root;
}

export function createMedian(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'median_strip';
  const s = new THREE.Shape();
  const hw = MEDIAN_HALF, hl = MEDIAN_HALF_LEN - MEDIAN_HALF;
  s.moveTo(-hw, -hl);
  s.lineTo(-hw, hl);
  s.absarc(0, hl, hw, Math.PI, 0, true);
  s.lineTo(hw, -hl);
  s.absarc(0, -hl, hw, 0, Math.PI, true);
  const geo = new THREE.ExtrudeGeometry(s, { depth: MEDIAN_TOP, bevelEnabled: false, curveSegments: 16 }).rotateX(-Math.PI / 2);
  const grass = surface(std('mat_median_grass', '#6fae45'));
  const curb = surface(std('mat_curb', '#c9ccd0'));
  root.add(mesh(geo, [grass, curb], 'median_body', false));

  const rnd = mulberry32(7);
  const spots: { x: number; z: number; r: number; c: string }[] = [];
  const palette = ['#e84a7a', '#ff6b4a', '#ffb347', '#b066d8', '#3f8f3a', '#4e9e3c', '#2f7a34'];
  while (spots.length < 110) {
    const x = (rnd() * 2 - 1) * (MEDIAN_HALF - 0.7);
    const z = (rnd() * 2 - 1) * (MEDIAN_HALF_LEN - 3);
    if (Math.hypot(x, z) < 3 || (Math.abs(z - FOUNTAIN_Z) < 2.6 && Math.abs(x) < 3.2)) continue;
    if (Math.abs(Math.abs(x) - 3.4) < 0.5 && [-20, -10, 10, 20].some((lz) => Math.abs(z - lz) < 0.6)) continue;
    spots.push({ x, z, r: 0.15 + rnd() * 0.25, c: palette[Math.floor(rnd() * palette.length)] });
  }
  const plants = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    std('mat_median_plants', '#ffffff', { flatShading: true }),
    spots.length,
  );
  plants.name = 'median_plants';
  const m4 = new THREE.Matrix4();
  spots.forEach((p, i) => {
    m4.compose(new THREE.Vector3(p.x, MEDIAN_TOP + p.r * 0.6, p.z), new THREE.Quaternion(), new THREE.Vector3(p.r, p.r * 0.9, p.r));
    plants.setMatrixAt(i, m4);
    plants.setColorAt(i, new THREE.Color(p.c));
  });
  plants.castShadow = true;
  root.add(plants);
  return root;
}

export function createUndergroundTank(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'underground_tank';
  const inner = new THREE.Group();
  inner.position.y = TANK.h / 2;
  root.add(inner);
  const wall = mesh(
    new THREE.BoxGeometry(TANK.w, TANK.h, TANK.d),
    std('mat_concrete', '#9a9fa6', { transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
    'tank_shell',
    false,
  );
  inner.add(wall);
  inner.add(new THREE.LineSegments(new THREE.EdgesGeometry(wall.geometry), new THREE.LineBasicMaterial({ color: '#d8dde3' })));
  const water = mesh(
    new THREE.BoxGeometry(TANK.w - 0.3, TANK.h - 0.3, TANK.d - 0.3),
    std('mat_tank_water', '#2F8CFF', { emissive: '#1e6fe0', emissiveIntensity: 0.5, transparent: true, opacity: 0.8 }),
    'tank_water',
    false,
  );
  inner.add(water);

  const pump = new THREE.Group();
  pump.name = 'water_pump';
  pump.position.set(0, -TANK.h / 2 + 0.6, 0.4);
  pump.add(mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.9, 12), std('mat_pump', '#2fa86a', { metalness: 0.4, roughness: 0.35 }), 'pump_body', false));
  const lamp = mesh(new THREE.SphereGeometry(0.12, 8, 8), std('mat_pump_light', '#333333', { emissive: '#00ff66', emissiveIntensity: 0 }), 'pump_light', false);
  lamp.position.set(0, 0.55, 0);
  pump.add(lamp);
  inner.add(pump);
  return root;
}

export function createStormDrain(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'storm_drain';
  const grate = mesh(new THREE.BoxGeometry(0.5, 0.04, 1), std('mat_grate', '#2b2d30', { metalness: 0.6 }), 'drain_grate', false);
  grate.position.y = 0.02;
  root.add(grate);
  const slot = new THREE.BoxGeometry(0.4, 0.05, 0.05);
  const slots = placed(Array.from({ length: 9 }, (_, i) => [slot, 0, 0.025, (i - 4) * 0.1] as [THREE.BufferGeometry, number, number, number]));
  root.add(mesh(slots, std('mat_grate_slot', '#0d0e10'), 'drain_slots', false));
  return root;
}

const lampLight = std('mat_lamp_light', '#fff4d6', { emissive: '#FFD48A', emissiveIntensity: 0 });
const lampPole = std('mat_lamp_pole', '#4A4E54', { metalness: 0.5, roughness: 0.45 });

export function createStreetLamp(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'street_lamp';
  const frame = placed([
    [new THREE.CylinderGeometry(0.07, 0.11, 6, 8), 0, 3, 0],
    [new THREE.BoxGeometry(0.08, 0.08, 1.2), 0, 5.95, 0.6],
    [new THREE.BoxGeometry(0.4, 0.12, 0.8), 0, 5.9, 1.2],
  ]);
  root.add(mesh(frame, lampPole, 'lamp_pole', false));
  const head = new THREE.Group();
  head.name = 'lamp_head_0';
  head.position.set(0, 5.9, 1.2);
  const glow = mesh(new THREE.PlaneGeometry(0.34, 0.7).rotateX(Math.PI / 2), lampLight, 'lamp_bulb', false);
  glow.position.y = -0.065;
  head.add(glow);
  root.add(head);
  return root;
}

export function createCar(model: CarModel): THREE.Group {
  const dims = { car_sedan: [1.8, 1.45, 4.5], car_hatchback: [1.75, 1.5, 4.0], car_suv: [1.9, 1.7, 4.6] }[model];
  const [w, h, l] = dims;
  const root = new THREE.Group();
  root.name = model;
  const paint = std('mat_car_paint', '#ffffff', { roughness: 0.3, metalness: 0.2 });
  const body = mesh(new THREE.BoxGeometry(w, h * 0.42, l), paint, 'car_body');
  body.position.y = 0.3 + h * 0.21;
  root.add(body);
  const cabinLen = model === 'car_sedan' ? l * 0.48 : l * 0.62;
  const cabin = mesh(new THREE.BoxGeometry(w * 0.88, h * 0.36, cabinLen), paint, 'car_cabin');
  cabin.position.set(0, 0.3 + h * 0.6, model === 'car_sedan' ? -0.1 : -l * 0.12);
  root.add(cabin);
  const glass = mesh(
    new THREE.BoxGeometry(w * 0.9, h * 0.26, cabinLen + 0.04),
    std('mat_car_glass', '#1d2633', { roughness: 0.15, metalness: 0.4 }),
    'car_glass',
    false,
  );
  glass.position.copy(cabin.position);
  root.add(glass);
  const wheel = new THREE.CylinderGeometry(0.33, 0.33, 0.25, 12).rotateZ(Math.PI / 2);
  const wx = w / 2 - 0.1, wz = l / 2 - 0.8;
  root.add(mesh(placed([[wheel, wx, 0.33, wz], [wheel, -wx, 0.33, wz], [wheel, wx, 0.33, -wz], [wheel, -wx, 0.33, -wz]]), std('mat_tyre', '#1b1b1b'), 'car_wheels', false));
  const lightY = body.position.y + 0.05, lx = w / 2 - 0.3;
  const head = new THREE.BoxGeometry(0.35, 0.14, 0.05);
  const tail = new THREE.BoxGeometry(0.35, 0.12, 0.05);
  root.add(mesh(placed([[head, lx, lightY, l / 2 + 0.01], [head, -lx, lightY, l / 2 + 0.01]]), std('mat_headlight', '#ffffff', { emissive: '#fff6d8', emissiveIntensity: 0.2 }), 'car_headlights', false));
  root.add(mesh(placed([[tail, lx, lightY, -l / 2 - 0.01], [tail, -lx, lightY, -l / 2 - 0.01]]), std('mat_taillight', '#a11', { emissive: '#ff2020', emissiveIntensity: 0.2 }), 'car_taillights', false));
  return root;
}

const BUILDING_DIMS: Record<BuildingModel, [number, number, number]> = {
  building_a: [14, 12.5, 11],
  building_b: [12, 8.5, 10],
  building_c: [12, 12, 10],
};

function windowTextures(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const make = (lit: boolean) => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = lit ? '#000' : '#f4f1ea';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = lit ? '#fff' : '#8fb4c9';
    g.fillRect(14, 22, 100, 78);
    if (!lit) {
      g.fillStyle = '#4A4E54';
      g.fillRect(14, 100, 100, 8);
      g.fillRect(62, 22, 4, 78);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: make(false), glow: make(true) };
}

let sharedWindows: ReturnType<typeof windowTextures> | undefined;

function windowMaterial(width: number, height: number): THREE.MeshStandardMaterial {
  sharedWindows ??= windowTextures();
  const map = sharedWindows.map.clone();
  const glow = sharedWindows.glow.clone();
  for (const t of [map, glow]) t.repeat.set(Math.round(width / 3), Math.round(height / 3.5));
  return std('mat_window_light', '#ffffff', { map, emissive: '#FFC870', emissiveMap: glow, emissiveIntensity: 0 });
}

export function createBuilding(model: BuildingModel): THREE.Group {
  const [w, h, d] = BUILDING_DIMS[model];
  const root = new THREE.Group();
  root.name = model;
  const roof = std('mat_roof', '#e9e6df');
  const front = windowMaterial(w, h);
  const side = windowMaterial(d, h);
  const addBlock = (bw: number, bh: number, bd: number, x: number, y: number, z: number) => {
    const fm = bw === w && bh === h ? front : windowMaterial(bw, bh);
    const sm = bd === d && bh === h ? side : windowMaterial(bd, bh);
    const b = mesh(new THREE.BoxGeometry(bw, bh, bd), [sm, sm, roof, roof, fm, fm], `${model}_block`);
    b.position.set(x, y + bh / 2, z);
    root.add(b);
  };
  if (model === 'building_c') {
    addBlock(w, h * 0.66, d, 0, 0, 0);
    addBlock(w * 0.7, h * 0.34, d * 0.8, -w * 0.12, h * 0.66, -d * 0.08);
  } else {
    addBlock(w, h, d, 0, 0, 0);
  }
  const wood = std('mat_wood_louver', '#a8703f');
  const louver = mesh(new THREE.BoxGeometry(1.6, h * 0.9, 0.2), wood, 'louver');
  louver.position.set(w / 2 - 1.2, h * 0.45, d / 2 + 0.1);
  root.add(louver);

  const bush = std('mat_roof_garden', '#5DA83A', { flatShading: true });
  const gardenY = model === 'building_c' ? h * 0.66 : h;
  const bushGeo = new THREE.IcosahedronGeometry(0.7, 0);
  root.add(mesh(placed([0, 1, 2, 3].map((i) => [bushGeo, -w / 2 + 1.5 + i * 2.2, gardenY + 0.4, d / 2 - 0.9])), bush, 'roof_garden'));

  if (model === 'building_a') {
    const sign = new THREE.Group();
    sign.name = 'fpt_sign';
    ['#1F5FB0', '#F27A1A', '#3BA33B'].forEach((c, i) => {
      const p = mesh(new THREE.BoxGeometry(0.95, 1.1, 0.15), std(`mat_sign_${i}`, c, { emissive: c, emissiveIntensity: 0.3 }), '', false);
      p.position.set((i - 1) * 1.0, 0, 0);
      p.rotation.z = -0.12;
      sign.add(p);
    });
    sign.position.set(-w / 2 + 3, 4.2, d / 2 + 0.15);
    root.add(sign);
  }
  return root;
}

export function createRoadsideTree(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'roadside_tree';
  const trunk = mesh(new THREE.CylinderGeometry(0.12, 0.2, 2.6, 6), std('mat_bark', '#6b5442'), 'tree_trunk');
  trunk.position.y = 1.3;
  root.add(trunk);
  const crown = mesh(
    mergeGeometries([
      new THREE.IcosahedronGeometry(1.5, 1).translate(0, 3.6, 0),
      new THREE.IcosahedronGeometry(1.1, 1).translate(0.8, 3.1, 0.3),
      new THREE.IcosahedronGeometry(1.0, 1).translate(-0.7, 4.2, -0.3),
    ]),
    std('mat_tree_leaves_roadside', '#4f9a35', { flatShading: true }),
    'tree_crown',
  );
  root.add(crown);
  return root;
}

export function createPiezoTile(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'piezo_tile';
  root.add(mesh(new THREE.BoxGeometry(1, 0.05, 1), std('mat_piezo_glow', '#7FE3E0', { emissive: '#7FE3E0', emissiveIntensity: 0.15 }), 'piezo_tile_0', false));
  return root;
}

export function crackTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const rnd = mulberry32(3);
  g.strokeStyle = 'rgba(70,45,20,0.9)';
  g.lineCap = 'round';
  for (let k = 0; k < 14; k++) {
    let x = rnd() * 256, y = rnd() * 256;
    let a = rnd() * Math.PI * 2;
    g.lineWidth = 1.5 + rnd() * 2;
    g.beginPath();
    g.moveTo(x, y);
    for (let i = 0; i < 9; i++) {
      a += (rnd() - 0.5) * 1.4;
      x += Math.cos(a) * 16;
      y += Math.sin(a) * 16;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
