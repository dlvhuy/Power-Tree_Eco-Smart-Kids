import { memo, useEffect, useMemo, useRef, type ComponentRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { useRuntime, type Quality } from './runtime';
import { createSkyState, Clouds, FloodWater, Rain, SkyDome, type SkyState } from './weather';
import { sunElevation, isDark, SOLAR_PEAK_W } from './simulation';
import {
  BUILDINGS, CARS, CAR_HALF_LEN, DRAINS, DRAIN_PATHS, FOUNTAIN_Z, LAMPS, LANES, LANE_WIDTH,
  MEDIAN_HALF, MEDIAN_TOP, MIST_NOZZLES, PIEZO_TILES, PUMP_PATH, ROADSIDE_TREES, ROAD_OUTER, SIDEWALK_OUTER,
  SIDEWALK_TOP, STREET_Z, TANK, type BuildingModel, type CarModel,
} from './layout';
import {
  createBuilding, createCar, createFountain, createMedian, createPiezoTile, createPowerTree, createRoadsideTree,
  createStormDrain, createStreetLamp, createUndergroundTank, crackTexture, mulberry32, surface, surfaceMaterials,
} from './objects';
import {
  bakeParts, bindLevel, findByPrefix, findMaterials, instanceParts, localPoint, materialsUnder, mergeStatic, useModel, waterNodeOf,
} from './models';
import { addFlowBands, iconTexture, IconPool, type FlowBands } from './effects';

type V3 = [number, number, number];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

interface Tint {
  mat: THREE.MeshStandardMaterial;
  base: THREE.Color;
}

function tintables(root: THREE.Object3D, pattern: RegExp): Tint[] {
  const seen = new Set<THREE.Material>();
  const out: Tint[] = [];
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      if (seen.has(mat) || !pattern.test(mat.name) || !(mat as THREE.MeshStandardMaterial).color) continue;
      seen.add(mat);
      out.push({ mat: mat as THREE.MeshStandardMaterial, base: (mat as THREE.MeshStandardMaterial).color.clone() });
    }
  });
  return out;
}

function applyTint(tints: Tint[], target: THREE.Color, amount: number) {
  for (const t of tints) t.mat.color.copy(t.base).lerp(target, amount);
}

function emissives(root: THREE.Object3D, name: string) {
  return findMaterials<THREE.MeshStandardMaterial>(root, name);
}

function findByPattern(root: THREE.Object3D, pattern: RegExp) {
  const out: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (pattern.test(o.name)) out.push(o);
  });
  return out;
}

const SOLAR_ICON_J = 3;

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

function placed(x: number, y: number, z: number, turn = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y_AXIS, turn), ONE);
}

function Primitives({ objects }: { objects: THREE.Object3D[] }) {
  return (
    <>
      {objects.map((o) => (
        <primitive key={o.uuid} object={o} />
      ))}
    </>
  );
}

interface WorldProps {
  xray: boolean;
  onQuality: (q: Quality) => void;
  onUserCamera: () => void;
}

export const World = memo(function World({ xray, onQuality, onUserCamera }: WorldProps) {
  const sky = useMemo(createSkyState, []);
  return (
    <>
      <FrameDriver />
      <FpsMeter />
      <QualityManager onQuality={onQuality} />
      <SkyAndLights sky={sky} />
      <SkyDome sky={sky} />
      <Clouds sky={sky} />
      <CameraControls xray={xray} onUserCamera={onUserCamera} />
      <XrayMaterials />
      <Ground />
      <Streets />
      <PiezoTiles />
      <Median />
      <PowerTree />
      <Fountain />
      <Lamps />
      <Buildings />
      <RoadsideTrees />
      <Cars />
      <FloodWater sky={sky} />
      <Rain />
      <group visible={xray}>
        <Underground />
      </group>
      <Flow paths={[PUMP_PATH]} perPath={18} speed={3} color="#7fd0ff" activity={(rt) => (rt.sim.pumpOn ? 1 : 0)} />
    </>
  );
});

function FrameDriver() {
  const rt = useRuntime();
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    let id = 0;
    let last = 0;
    const loop = (now: number) => {
      id = requestAnimationFrame(loop);
      if (now - last < 1000 / rt.fpsCap - 2) return;
      last = now;
      advance(now / 1000);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [rt, advance]);
  return null;
}

function FpsMeter() {
  const rt = useRuntime();
  const acc = useRef({ frames: 0, time: 0 });
  useFrame((_, delta) => {
    acc.current.frames++;
    acc.current.time += delta;
    if (acc.current.time >= 0.5) {
      rt.fps = acc.current.frames / acc.current.time;
      acc.current.frames = 0;
      acc.current.time = 0;
    }
  });
  return null;
}

const DPR: Record<Quality, () => number> = {
  0: () => 0.75,
  1: () => 1,
  2: () => Math.min(window.devicePixelRatio, 1.5),
};

function QualityManager({ onQuality }: { onQuality: (q: Quality) => void }) {
  const rt = useRuntime();
  const setDpr = useThree((s) => s.setDpr);
  const apply = (q: Quality) => {
    if (q === rt.quality) return;
    rt.quality = q;
    setDpr(DPR[q]());
    onQuality(q);
  };
  const auto = (q: Quality) => rt.qualityMode === 'auto' && apply(q);
  useEffect(() => {
    setDpr(DPR[rt.quality]());
  }, [rt, setDpr]);
  useFrame(() => {
    if (rt.qualityMode !== 'auto') apply(rt.qualityMode);
  });
  return (
    <PerformanceMonitor
      bounds={() => (rt.fpsCap === 30 ? [24, 29] : [45, 57])}
      flipflops={4}
      onDecline={() => auto(Math.max(0, rt.quality - 1) as Quality)}
      onIncline={() => auto(Math.min(2, rt.quality + 1) as Quality)}
      onFallback={() => auto(0)}
    />
  );
}

const SHADOW_REFRESH_S = 0.25;

function SkyAndLights({ sky }: { sky: SkyState }) {
  const rt = useRuntime();
  const sun = useRef<THREE.DirectionalLight>(null);
  const moon = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const treeGlow = useRef<THREE.PointLight>(null);
  const sunBall = useRef<THREE.Mesh>(null);
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const c = useMemo(
    () => ({
      dayTop: new THREE.Color('#4f9fe0'),
      day: new THREE.Color('#bfe3f7'),
      dusk: new THREE.Color('#f5a66a'),
      nightTop: new THREE.Color('#040917'),
      night: new THREE.Color('#14204a'),
      rainy: new THREE.Color('#7d8894'),
      rainyTop: new THREE.Color('#5c6670'),
      warm: new THREE.Color('#fff1d6'),
      orange: new THREE.Color('#ffb070'),
    }),
    [],
  );
  const shadow = useRef({ size: 0, age: SHADOW_REFRESH_S });

  useEffect(() => {
    scene.fog = new THREE.Fog(c.day, 90, 230);
    gl.shadowMap.autoUpdate = false;
    const s = sun.current!;
    s.shadow.camera.left = -45;
    s.shadow.camera.right = 45;
    s.shadow.camera.top = 45;
    s.shadow.camera.bottom = -45;
    s.shadow.camera.near = 10;
    s.shadow.camera.far = 220;
    s.shadow.bias = -0.0005;
    s.shadow.normalBias = 0.04;
    s.shadow.camera.updateProjectionMatrix();
    return () => {
      scene.fog = null;
      gl.shadowMap.autoUpdate = true;
    };
  }, [scene, gl, c]);

  useFrame((_, delta) => {
    const { hour, rain } = rt.controls;
    const e = sunElevation(hour);
    const dayness = smoothstep(-0.2, 0.35, e);
    const horizon = 1 - smoothstep(0, 0.35, Math.abs(e));
    const grey = rain * 0.6 * (0.3 + 0.7 * dayness);
    sky.dayness = dayness;
    sky.horizon.copy(c.night).lerp(c.day, dayness).lerp(c.dusk, horizon * 0.55).lerp(c.rainy, grey);
    sky.top.copy(c.nightTop).lerp(c.dayTop, dayness).lerp(c.rainyTop, grey);
    (scene.fog as THREE.Fog).color.copy(sky.horizon);

    const angle = (Math.PI * (hour - 6)) / 12;
    const s = sun.current!;
    s.position.set(-Math.cos(angle) * 90, Math.max(5, Math.sin(angle) * 90), -35);
    s.intensity = 2.8 * Math.sqrt(Math.max(0, e)) * (1 - 0.6 * rain);
    s.color.copy(c.warm).lerp(c.orange, horizon);
    sky.sunDir.copy(s.position).normalize();
    sky.sunColor.copy(s.color);
    sky.sunLight = s.intensity / 2.8;

    const sh = shadow.current;
    const wantShadow = s.intensity > 0.05;
    const size = rt.quality === 2 ? 2048 : 1024;
    sh.age += delta;
    if (s.castShadow !== wantShadow) {
      s.castShadow = wantShadow;
      sh.age = SHADOW_REFRESH_S;
    }
    if (sh.size !== size) {
      sh.size = size;
      sh.age = SHADOW_REFRESH_S;
      s.shadow.mapSize.set(size, size);
      s.shadow.map?.dispose();
      s.shadow.map = null;
    }
    if (sh.age >= SHADOW_REFRESH_S) {
      sh.age = 0;
      gl.shadowMap.needsUpdate = true;
    }

    moon.current!.intensity = (1 - dayness) * 0.5;
    hemi.current!.intensity = 0.35 + 0.9 * dayness;
    treeGlow.current!.intensity = rt.sim.lampOn ? 40 : 0;
    const ball = sunBall.current!;
    ball.position.set(-Math.cos(angle) * 160, Math.sin(angle) * 120, -120);
    ball.visible = e > -0.1 && rain < 0.5;
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={['#dff1ff', '#8a7a5a', 1]} />
      <directionalLight ref={sun} intensity={2.5} />
      <directionalLight ref={moon} position={[30, 60, 40]} color="#8fa8ff" intensity={0} />
      <pointLight ref={treeGlow} position={[0, 4, 3]} color="#ffcf7a" distance={18} decay={1.6} intensity={0} />
      <mesh ref={sunBall}>
        <sphereGeometry args={[7, 16, 16]} />
        <meshBasicMaterial color="#fff3b0" fog={false} />
      </mesh>
    </>
  );
}

const FLY_RATE = 2.2;

function CameraControls({ xray, onUserCamera }: { xray: boolean; onUserCamera: () => void }) {
  const rt = useRuntime();
  const ref = useRef<ComponentRef<typeof OrbitControls>>(null);
  const camera = useThree((s) => s.camera);
  const goal = useMemo(() => ({ pos: new THREE.Vector3(), target: new THREE.Vector3() }), []);
  useFrame((_, delta) => {
    const t = ref.current?.target;
    if (!t) return;
    const shot = rt.camGoal;
    if (shot) {
      goal.pos.fromArray(shot.position);
      goal.target.fromArray(shot.target);
      const k = 1 - Math.exp(-FLY_RATE * Math.min(delta, 0.1));
      camera.position.lerp(goal.pos, k);
      t.lerp(goal.target, k);
      if (camera.position.distanceTo(goal.pos) < 0.05 && t.distanceTo(goal.target) < 0.05) rt.camGoal = null;
    }
    t.x = THREE.MathUtils.clamp(t.x, -30, 30);
    t.y = THREE.MathUtils.clamp(t.y, xray ? -4 : 0, 12);
    t.z = THREE.MathUtils.clamp(t.z, -STREET_Z, STREET_Z);
  });
  return (
    <OrbitControls
      ref={ref}
      makeDefault
      target={[0, 5, 0]}
      enableDamping
      minDistance={8}
      maxDistance={120}
      maxPolarAngle={xray ? Math.PI * 0.8 : Math.PI / 2 - 0.03}
      onStart={() => {
        rt.camGoal = null;
        onUserCamera();
      }}
    />
  );
}

function XrayMaterials() {
  const rt = useRuntime();
  useFrame(() => {
    for (const m of surfaceMaterials) {
      if (m.transparent === rt.xray && m.userData.xrayApplied) continue;
      m.userData.xrayApplied = true;
      m.transparent = rt.xray;
      m.opacity = rt.xray ? 0.28 : 1;
      m.depthWrite = !rt.xray;
      m.needsUpdate = true;
    }
  });
  return null;
}

function Ground() {
  const rt = useRuntime();
  const { groundMat, cracks, green, dry } = useMemo(() => {
    const cracks = crackTexture();
    cracks.repeat.set(30, 30);
    return {
      groundMat: surface(new THREE.MeshStandardMaterial({ name: 'mat_ground', color: '#7cb356', roughness: 0.95 })),
      cracks,
      green: new THREE.Color('#7cb356'),
      dry: new THREE.Color('#cfa85e'),
    };
  }, []);
  const crackMat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    const d = rt.controls.drought * (1 - rt.controls.rain * 0.7);
    groundMat.color.copy(green).lerp(dry, d);
    crackMat.current!.opacity = smoothstep(0.25, 0.9, d);
    crackMat.current!.visible = d > 0.25 && !rt.xray;
  });
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.06} receiveShadow material={groundMat}>
        <planeGeometry args={[300, 300]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.04} renderOrder={1}>
        <planeGeometry args={[300, 300]} />
        <meshBasicMaterial ref={crackMat} map={cracks} transparent depthWrite={false} color="#5a3a1a" />
      </mesh>
    </>
  );
}

function Streets() {
  const drainModel = useModel('storm_drain', createStormDrain);
  const drains = useMemo(() => instanceParts(bakeParts(drainModel), DRAINS.map((d) => placed(d.x, 0, d.z))), [drainModel]);
  const mats = useMemo(
    () => ({
      asphalt: surface(new THREE.MeshStandardMaterial({ name: 'mat_asphalt', color: '#3C3F44', roughness: 0.8 })),
      paver: surface(new THREE.MeshStandardMaterial({ name: 'mat_sidewalk', color: '#D9D4CB', roughness: 0.9 })),
      paint: new THREE.MeshStandardMaterial({ name: 'mat_road_paint', color: '#f4f4f0', roughness: 0.6 }),
    }),
    [],
  );
  const markings = useMemo(() => {
    const roadMid = (MEDIAN_HALF + ROAD_OUTER) / 2;
    const items: { x: number; z: number; w: number; l: number }[] = [];
    for (const side of [-1, 1]) {
      for (let z = -STREET_Z + 2; z < STREET_Z; z += 6) items.push({ x: side * roadMid, z, w: 0.15, l: 3 });
      for (const ex of [MEDIAN_HALF + 0.2, ROAD_OUTER - 0.2]) items.push({ x: side * ex, z: 0, w: 0.15, l: STREET_Z * 2 });
      for (const cz of [-31, 31]) for (let k = 0; k < 7; k++) items.push({ x: side * (MEDIAN_HALF + 0.75 + k), z: cz, w: 0.5, l: 3 });
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.02, 1), mats.paint, items.length);
    const m4 = new THREE.Matrix4();
    items.forEach((it, i) => {
      im.setMatrixAt(i, m4.compose(new THREE.Vector3(it.x, 0.01, it.z), new THREE.Quaternion(), new THREE.Vector3(it.w, 1, it.l)));
    });
    im.receiveShadow = true;
    return im;
  }, [mats]);
  const roadWidth = ROAD_OUTER - MEDIAN_HALF;
  const sidewalkWidth = SIDEWALK_OUTER - ROAD_OUTER;
  return (
    <>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh rotation-x={-Math.PI / 2} position={[side * (MEDIAN_HALF + roadWidth / 2), 0, 0]} receiveShadow material={mats.asphalt}>
            <planeGeometry args={[roadWidth, STREET_Z * 2]} />
          </mesh>
          <mesh position={[side * (ROAD_OUTER + sidewalkWidth / 2), SIDEWALK_TOP / 2, 0]} receiveShadow material={mats.paver}>
            <boxGeometry args={[sidewalkWidth, SIDEWALK_TOP, STREET_Z * 2]} />
          </mesh>
        </group>
      ))}
      <primitive object={markings} />
      <Primitives objects={drains} />
    </>
  );
}

function PiezoTiles() {
  const rt = useRuntime();
  const model = useModel('piezo_tile', createPiezoTile);
  const im = useMemo(() => {
    let geo: THREE.BufferGeometry = new THREE.BoxGeometry(1, 0.05, 1);
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && geo.type === 'BoxGeometry') geo = (o as THREE.Mesh).geometry.clone().applyMatrix4(o.matrixWorld);
    });
    const mat = new THREE.MeshBasicMaterial({ name: 'mat_piezo_glow', toneMapped: false });
    const mesh = new THREE.InstancedMesh(geo, mat, PIEZO_TILES.length);
    const m4 = new THREE.Matrix4();
    PIEZO_TILES.forEach((t, i) => {
      mesh.setMatrixAt(i, m4.makeTranslation(t.x, 0.015, t.z).multiply(new THREE.Matrix4().makeScale(0.95, 1, 0.95)));
      mesh.setColorAt(i, new THREE.Color('#3c8f8c'));
    });
    return mesh;
  }, [model]);
  const dim = useMemo(() => new THREE.Color('#2f7d7a'), []);
  const lit = useMemo(() => new THREE.Color('#b9fff9'), []);
  const tmp = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    for (let i = 0; i < PIEZO_TILES.length; i++) im.setColorAt(i, tmp.copy(dim).lerp(lit, rt.piezoGlow[i]));
    im.instanceColor!.needsUpdate = true;
  });
  return <primitive object={im} />;
}

function Median() {
  const rt = useRuntime();
  const model = useModel('median_strip', createMedian);
  const tints = useMemo(() => {
    model.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) for (const mat of Array.isArray(m) ? m : [m]) if (/grass|curb|soil/i.test(mat.name)) surface(mat);
    });
    mergeStatic(model, null);
    return tintables(model, /grass|plant|leaf|leaves|fern|shrub|flower/i);
  }, [model]);
  const brown = useMemo(() => new THREE.Color('#a8864a'), []);
  useFrame(() => applyTint(tints, brown, (1 - rt.sim.medianHealth) * 0.85));
  return <primitive object={model} />;
}

const TREE_ANIMATED = /^(water_bag_|mist_spray_|pipe_up$|pipe_down$|tree_led_strips$)/;

function PowerTree() {
  const rt = useRuntime();
  const model = useModel('power_tree', createPowerTree);
  const b = useMemo(() => {
    const bags = ['water_bag_L', 'water_bag_R']
      .map((n) => model.getObjectByName(n))
      .filter((o): o is THREE.Object3D => !!o)
      .map((o) => bindLevel(waterNodeOf(o)));
    const leds = findByPrefix(model, 'power_tree_led_strip').flatMap(materialsUnder);
    const leaves = findByPattern(model, /^solar_leaf_\d+$/).map((node) => {
      const mats: THREE.MeshStandardMaterial[] = [];
      node.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || Array.isArray(m.material) || m.material.name !== 'mat_solar_cell') return;
        const c = (m.material as THREE.MeshStandardMaterial).clone();
        c.emissive.set('#58c8ff');
        m.material = c;
        mats.push(c);
      });
      return { node, mats };
    });
    const flowOf = (name: string, bands: number) => {
      const o = model.getObjectByName(name) as THREE.Mesh | undefined;
      return o?.isMesh ? addFlowBands(o, bands) : undefined;
    };
    const pipes = [flowOf('pipe_up', 13), flowOf('pipe_down', 2.4)].filter((f): f is FlowBands => !!f);
    const led = flowOf('tree_led_strips', 5);
    mergeStatic(model, TREE_ANIMATED);
    return {
      bags,
      leaves,
      leafAge: new Float32Array(leaves.length).fill(9),
      pipes,
      led,
      arrows: emissives(model, 'mat_pipe_arrow'),
      sprays: findByPattern(model, /^mist_spray_\d+$/).map((o) => ({ o, s: o.scale.clone() })),
      solar: emissives(model, 'mat_solar'),
      trunk: [...emissives(model, 'mat_trunk'), ...leds],
      canopy: tintables(model, /^mat_tree_leaves$|canopy|leaf_green/i),
    };
  }, [model]);
  const solarIcons = useMemo(() => new IconPool(iconTexture('#1b2f72', '#ffe680'), 12, 0.9, { 0: 4, 1: 8, 2: 12 }), []);
  const anim = useRef({ bag: rt.sim.bag, pump: 0, led: 0, mist: 0, solarJ: 0, nextLeaf: 0 });
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const ledColor = useMemo(() => new THREE.Color('#ffb347'), []);
  const brown = useMemo(() => new THREE.Color('#9c8a4a'), []);
  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = clock.elapsedTime;
    const a = anim.current;
    const sun = rt.sim.solarW / SOLAR_PEAK_W;
    a.bag = THREE.MathUtils.damp(a.bag, rt.sim.bag, 6, dt);
    a.pump = THREE.MathUtils.damp(a.pump, rt.sim.pumpOn ? 1 : 0, 6, dt);
    a.led = THREE.MathUtils.damp(a.led, Math.max(a.pump, Math.min(1, sun * 1.5)), 6, dt);
    a.mist = clamp01(a.mist + (rt.sim.misting ? dt : -dt) / 0.6);
    for (const bag of b.bags) bag.set(a.bag);

    if (b.leaves.length && rt.controls.rain < 0.6) {
      a.solarJ += rt.sim.solarW * dt;
      while (a.solarJ >= SOLAR_ICON_J) {
        a.solarJ -= SOLAR_ICON_J;
        const k = a.nextLeaf++ % b.leaves.length;
        b.leafAge[k] = 0;
        solarIcons.spawn(b.leaves[k].node.getWorldPosition(tmp).setY(tmp.y + 0.6), rt.quality);
      }
    } else a.solarJ = 0;
    for (let k = 0; k < b.leaves.length; k++) {
      b.leafAge[k] += dt;
      const flash = 1.5 * Math.max(0, 1 - b.leafAge[k] * 1.5);
      for (const m of b.leaves[k].mats) m.emissiveIntensity = sun * 0.35 + flash;
    }
    solarIcons.update(dt);

    for (const f of b.pipes) {
      f.uTime.value += dt * 3.9;
      f.uBase.value = 0.15;
      f.uFlow.value = 2.3 * a.pump;
    }
    if (b.led) {
      b.led.uTime.value += dt * 2.3;
      b.led.uBase.value = rt.sim.lampOn ? 0.6 : 0.25;
      b.led.uFlow.value = 1.7 * a.led;
    }
    const arrow = THREE.MathUtils.lerp(1, 2 + 5 * (0.5 + 0.5 * Math.sin(t * 8)), a.pump);
    for (const m of b.arrows) m.emissiveIntensity = arrow;
    const grow = smoothstep(0, 1, a.mist);
    b.sprays.forEach(({ o, s }, i) => {
      o.visible = grow > 0;
      o.scale.copy(s).multiplyScalar(grow * (0.8 + 0.3 * (0.5 + 0.5 * Math.sin(t * 5 + i))));
    });

    for (const m of b.solar) m.emissiveIntensity = sun * 0.35;
    for (const m of b.trunk) {
      m.emissive.copy(ledColor);
      m.emissiveIntensity = rt.sim.lampOn ? 0.35 : 0;
    }
    applyTint(b.canopy, brown, (1 - rt.sim.medianHealth) * 0.4);
  });
  const nozzles = useMemo<V3[]>(() => {
    const found = findByPrefix(model, 'mist_nozzle_');
    if (!found.length) return MIST_NOZZLES;
    model.updateMatrixWorld(true);
    return found.map((n) => n.getWorldPosition(new THREE.Vector3()).toArray() as V3);
  }, [model]);
  return (
    <>
      <group position-y={MEDIAN_TOP}>
        <primitive object={model} />
        <Mist nozzles={nozzles} />
      </group>
      <primitive object={solarIcons.group} />
    </>
  );
}

function Mist({ nozzles }: { nozzles: V3[] }) {
  const rt = useRuntime();
  const MAX = 260;
  const im = useMemo(() => {
    const m = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ color: '#eaf6ff', transparent: true, opacity: 0.35, depthWrite: false }),
      MAX,
    );
    m.frustumCulled = false;
    m.count = 0;
    return m;
  }, []);
  const p = useMemo(
    () => ({ pos: new Float32Array(MAX * 3), vel: new Float32Array(MAX * 3), life: new Float32Array(MAX), next: 0, acc: 0, rnd: mulberry32(11) }),
    [],
  );
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  const s = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    if (rt.sim.misting) {
      p.acc += dt * 150;
      while (p.acc >= 1) {
        p.acc -= 1;
        const i = p.next;
        p.next = (p.next + 1) % MAX;
        const [nx, ny, nz] = nozzles[Math.floor(p.rnd() * nozzles.length)];
        const out = Math.hypot(nx, nz) || 1;
        p.pos.set([nx, ny, nz], i * 3);
        p.vel.set([(nx / out) * 1.2 + (p.rnd() - 0.5), -1.5 - p.rnd(), (nz / out) * 1.2 + (p.rnd() - 0.5)], i * 3);
        p.life[i] = 1.8;
      }
    }
    let n = 0;
    for (let i = 0; i < MAX; i++) {
      if (p.life[i] <= 0) continue;
      p.life[i] -= dt;
      for (let k = 0; k < 3; k++) p.pos[i * 3 + k] += p.vel[i * 3 + k] * dt;
      p.vel[i * 3 + 1] -= 0.6 * dt;
      const size = 0.08 + (1.8 - p.life[i]) * 0.18;
      im.setMatrixAt(n++, m4.compose(v.fromArray(p.pos, i * 3), q, s.set(size, size, size)));
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={im} />;
}

function Fountain() {
  const rt = useRuntime();
  const model = useModel('fountain_basin', createFountain);
  const jets = useMemo(() => {
    mergeStatic(model, /^fountain_jet_/);
    return findByPrefix(model, 'fountain_jet_');
  }, [model]);
  const water = useMemo(() => emissives(model, 'mat_fountain_water'), [model]);
  useFrame(({ clock }) => {
    const on = rt.sim.bag > 0.1 || rt.sim.pumpOn;
    const t = clock.elapsedTime;
    jets.forEach((j, i) => {
      j.visible = on;
      j.scale.y = 0.75 + 0.3 * Math.sin(t * 5 + i * 2);
    });
    for (const m of water) m.emissiveIntensity = 0.25 + 0.1 * Math.sin(t * 2);
  });
  return <primitive object={model} position={[0, MEDIAN_TOP, FOUNTAIN_Z]} />;
}

function Lamps() {
  const rt = useRuntime();
  const model = useModel('street_lamp', createStreetLamp);
  const { lamps, pools } = useMemo(() => {
    const matrices = LAMPS.map((l) => placed(l.x, Math.abs(l.x) < MEDIAN_HALF ? MEDIAN_TOP : SIDEWALK_TOP, l.z, (l.face * Math.PI) / 2));
    const heads = findByPrefix(model, 'lamp_head_').map((h) => localPoint(model, h));
    const pools: V3[] = matrices.flatMap((m) => heads.map((h) => {
      const w = h.clone().applyMatrix4(m);
      return [w.x, 0.03, w.z] as V3;
    }));
    return { lamps: instanceParts(bakeParts(model), matrices), pools };
  }, [model]);
  const mats = useMemo(() => emissives(model, 'mat_lamp_light'), [model]);
  const poolMesh = useMemo(() => {
    const m = new THREE.InstancedMesh(
      new THREE.CircleGeometry(3.2, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffd48a', transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }),
      pools.length,
    );
    const m4 = new THREE.Matrix4();
    pools.forEach((p, i) => m.setMatrixAt(i, m4.makeTranslation(...p)));
    m.renderOrder = 2;
    return m;
  }, [pools]);
  useFrame(() => {
    const on = rt.sim.lampOn;
    for (const m of mats) m.emissiveIntensity = on ? 3 : 0;
    poolMesh.visible = on;
  });
  return (
    <>
      <Primitives objects={lamps} />
      <primitive object={poolMesh} />
    </>
  );
}

function BuildingRow({ model, id }: { model: BuildingModel; id: string }) {
  const rt = useRuntime();
  const proto = useModel(id, () => createBuilding(model));
  const copies = useMemo(
    () =>
      instanceParts(
        bakeParts(proto),
        BUILDINGS.filter((b) => b.model === model).map((b) => placed(b.x, 0, b.z, (b.face * Math.PI) / 2)),
      ),
    [proto, model],
  );
  const windows = useMemo(() => emissives(proto, 'mat_window_light'), [proto]);
  useFrame(() => {
    const on = isDark(rt.controls.hour) || rt.controls.rain > 0.7;
    for (const m of windows) m.emissiveIntensity = on ? 1.4 : 0;
  });
  return <Primitives objects={copies} />;
}

function Buildings() {
  return (
    <>
      {(['building_a', 'building_b', 'building_c'] as const).map((m) => (
        <BuildingRow key={m} model={m} id={m} />
      ))}
    </>
  );
}

function RoadsideTrees() {
  const rt = useRuntime();
  const model = useModel('roadside_tree', createRoadsideTree);
  const { meshes, tints } = useMemo(() => {
    const rnd = mulberry32(5);
    const matrices = ROADSIDE_TREES.map((p) => {
      const s = 0.9 + rnd() * 0.25;
      return new THREE.Matrix4().compose(
        new THREE.Vector3(p.x, SIDEWALK_TOP, p.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2),
        new THREE.Vector3(s, s, s),
      );
    });
    return { meshes: instanceParts(bakeParts(model), matrices), tints: tintables(model, /leaf|leaves|crown|canopy/i) };
  }, [model]);
  const dry = useMemo(() => new THREE.Color('#b08a3e'), []);
  useFrame(() => applyTint(tints, dry, rt.controls.drought * (1 - rt.controls.rain) * 0.85));
  return <Primitives objects={meshes} />;
}

const PIEZO_ROWS = (() => {
  const keys: string[] = [];
  const centers: { x: number; z: number }[] = [];
  const rowOf = PIEZO_TILES.map((t) => {
    const lane = LANES.find((l) => Math.abs(t.x - l.x) < LANE_WIDTH / 2)!;
    const key = `${lane.x}:${t.z}`;
    let r = keys.indexOf(key);
    if (r < 0) {
      r = keys.push(key) - 1;
      centers.push({ x: lane.x, z: t.z });
    }
    return r;
  });
  return { centers, rowOf };
})();

const CAR_MODELS: CarModel[] = ['car_sedan', 'car_hatchback', 'car_suv'];

function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function Cars() {
  const rt = useRuntime();
  const piezoIcons = useMemo(() => new IconPool(iconTexture('#0f3d4a', '#7ff7e6'), 28, 0.8, { 0: 10, 1: 20, 2: 28 }), []);
  const rowHit = useMemo(() => ({ now: new Uint8Array(PIEZO_ROWS.centers.length), prev: new Uint8Array(PIEZO_ROWS.centers.length) }), []);
  const spawnAt = useMemo(() => new THREE.Vector3(), []);
  const sedan = useModel('car_sedan', () => createCar('car_sedan'));
  const hatch = useModel('car_hatchback', () => createCar('car_hatchback'));
  const suv = useModel('car_suv', () => createCar('car_suv'));
  const fleets = useMemo(() => {
    const protos: Record<CarModel, THREE.Object3D> = { car_sedan: sedan, car_hatchback: hatch, car_suv: suv };
    return CAR_MODELS.map((model) => {
      const cars = CARS.flatMap((c, i) => (c.model === model ? [i] : []));
      const meshes = bakeParts(protos[model]).map(({ geometry, material }) => {
        const paint = material.name === 'mat_car_paint';
        const mat = paint ? (material as THREE.MeshStandardMaterial).clone() : material;
        if (paint) (mat as THREE.MeshStandardMaterial).color.set('#ffffff');
        const im = new THREE.InstancedMesh(geometry, mat, cars.length);
        im.receiveShadow = true;
        im.frustumCulled = false;
        if (paint) cars.forEach((ci, k) => im.setColorAt(k, new THREE.Color(CARS[ci].color)));
        return im;
      });
      return { cars, meshes };
    });
  }, [sedan, hatch, suv]);
  const blobs = useMemo(() => {
    const m = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2.6, 5.2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }),
      CARS.length,
    );
    m.frustumCulled = false;
    m.renderOrder = 1;
    return m;
  }, []);
  const headlights = useMemo(
    () => [sedan, hatch, suv].flatMap((p) => [...emissives(p, 'mat_headlight'), ...emissives(p, 'mat_taillight')]),
    [sedan, hatch, suv],
  );
  const zs = useRef(CARS.map((c) => c.z));
  const tilesByLane = useMemo(
    () => LANES.map((lane) => PIEZO_TILES.map((t, i) => (Math.abs(t.x - lane.x) < LANE_WIDTH / 2 ? i : -1)).filter((i) => i >= 0)),
    [],
  );
  const pose = useMemo(() => ({ m4: new THREE.Matrix4(), pos: new THREE.Vector3(), q: new THREE.Quaternion(), blob: new THREE.Matrix4() }), []);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const slow = 1 - 0.6 * rt.sim.flood;
    for (let i = 0; i < rt.piezoGlow.length; i++) rt.piezoGlow[i] = Math.max(0, rt.piezoGlow[i] - dt * 2.5);
    let onPiezo = 0;
    rowHit.now.fill(0);
    for (let i = 0; i < CARS.length; i++) {
      const spec = CARS[i];
      const lane = LANES[spec.lane];
      let z = zs.current[i] + lane.dir * spec.speed * slow * dt;
      if (z > STREET_Z) z -= STREET_Z * 2;
      if (z < -STREET_Z) z += STREET_Z * 2;
      zs.current[i] = z;
      let pressing = false;
      for (const t of tilesByLane[spec.lane]) {
        if (Math.abs(PIEZO_TILES[t].z - z) < CAR_HALF_LEN) {
          rt.piezoGlow[t] = 1;
          rowHit.now[PIEZO_ROWS.rowOf[t]] = 1;
          pressing = true;
        }
      }
      if (pressing) onPiezo++;
      blobs.setMatrixAt(i, pose.blob.makeTranslation(lane.x, 0.03, z));
    }
    for (const fleet of fleets) {
      fleet.cars.forEach((ci, k) => {
        const lane = LANES[CARS[ci].lane];
        pose.q.setFromAxisAngle(Y_AXIS, lane.dir > 0 ? 0 : Math.PI);
        pose.m4.compose(pose.pos.set(lane.x, 0, zs.current[ci]), pose.q, ONE);
        for (const im of fleet.meshes) im.setMatrixAt(k, pose.m4);
      });
      for (const im of fleet.meshes) im.instanceMatrix.needsUpdate = true;
    }
    blobs.instanceMatrix.needsUpdate = true;
    rt.carsOnPiezo = onPiezo;
    for (let r = 0; r < rowHit.now.length; r++) {
      if (!rowHit.now[r] || rowHit.prev[r]) continue;
      const c = PIEZO_ROWS.centers[r];
      rt.piezoHits++;
      piezoIcons.spawn(spawnAt.set(c.x, 0.6, c.z), rt.quality);
    }
    rowHit.prev.set(rowHit.now);
    piezoIcons.update(dt);
    const dark = isDark(rt.controls.hour) || rt.controls.rain > 0.6;
    for (const m of headlights) m.emissiveIntensity = dark ? 3 : 0.2;
  });
  return (
    <>
      <Primitives objects={fleets.flatMap((f) => f.meshes)} />
      <primitive object={blobs} />
      <primitive object={piezoIcons.group} />
    </>
  );
}

const UNDERGROUND_ORDER = 5;

function drawAfterSurfaces(root: THREE.Object3D, order: number) {
  root.traverse((o) => {
    o.renderOrder = order;
    const m = (o as THREE.Mesh).material;
    if (m) for (const mat of Array.isArray(m) ? m : [m]) mat.transparent = true;
  });
}

function Underground() {
  const rt = useRuntime();
  const tank = useModel('underground_tank', createUndergroundTank);
  const b = useMemo(() => {
    drawAfterSurfaces(tank, UNDERGROUND_ORDER);
    const water = tank.getObjectByName('tank_water');
    return {
      level: water ? bindLevel(water) : undefined,
      pumpLight: emissives(tank, 'mat_pump_light'),
      pump: tank.getObjectByName('water_pump'),
    };
  }, [tank]);
  const pipes = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({ name: 'mat_drain_pipe', color: '#8fa3b5', transparent: true, opacity: 0.6 });
    const group = new THREE.Group();
    group.name = 'drain_pipes';
    const up = new THREE.Vector3(0, 1, 0);
    for (const path of DRAIN_PATHS) {
      for (let k = 0; k < path.length - 1; k++) {
        const a = new THREE.Vector3(...path[k]);
        const c = new THREE.Vector3(...path[k + 1]);
        const len = a.distanceTo(c);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, len, 8), mat);
        m.position.copy(a).add(c).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(up, c.clone().sub(a).normalize());
        group.add(m);
      }
    }
    drawAfterSurfaces(group, UNDERGROUND_ORDER);
    return group;
  }, []);
  useFrame(({ clock }) => {
    b.level?.set(rt.sim.tank);
    for (const m of b.pumpLight) m.emissiveIntensity = rt.sim.pumpOn ? 3 : 0;
    if (b.pump) b.pump.position.x = rt.sim.pumpOn ? Math.sin(clock.elapsedTime * 60) * 0.015 : 0;
  });
  return (
    <>
      <mesh position={[0, -2.3, 0]} renderOrder={UNDERGROUND_ORDER - 1}>
        <boxGeometry args={[SIDEWALK_OUTER * 2, 4.4, STREET_Z * 2]} />
        <meshStandardMaterial color="#8a6a48" transparent opacity={0.16} depthWrite={false} />
      </mesh>
      <primitive object={tank} position={[TANK.x, TANK.y - TANK.h / 2, TANK.z]} />
      <primitive object={pipes} />
      <Flow
        paths={DRAIN_PATHS}
        perPath={12}
        speed={4}
        color="#62b6ff"
        activity={(r) => (r.sim.tank < 1 && r.sim.flood > 0.02 ? 1 : 0)}
      />
    </>
  );
}

function Flow({
  paths,
  perPath,
  speed,
  color,
  activity,
}: {
  paths: V3[][];
  perPath: number;
  speed: number;
  color: string;
  activity: (rt: ReturnType<typeof useRuntime>) => number;
}) {
  const rt = useRuntime();
  const { im, segs } = useMemo(() => {
    const segs = paths.map((p) => {
      const pts = p.map((v) => new THREE.Vector3(...v));
      const lens = pts.slice(1).map((v, i) => v.distanceTo(pts[i]));
      return { pts, lens, total: lens.reduce((a, b) => a + b, 0) };
    });
    const im = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.12, 8, 6),
      new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true }),
      paths.length * perPath,
    );
    im.frustumCulled = false;
    im.renderOrder = UNDERGROUND_ORDER + 1;
    return { im, segs };
  }, [paths, perPath, color]);
  const phase = useRef(0);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, delta) => {
    const a = activity(rt);
    im.visible = a > 0;
    if (!im.visible) return;
    phase.current += Math.min(delta, 0.1) * speed;
    let n = 0;
    for (const s of segs) {
      for (let k = 0; k < perPath; k++) {
        let d = (phase.current + (k / perPath) * s.total) % s.total;
        let j = 0;
        while (j < s.lens.length - 1 && d > s.lens[j]) d -= s.lens[j++];
        v.copy(s.pts[j]).lerp(s.pts[j + 1], d / s.lens[j]);
        im.setMatrixAt(n++, m4.makeTranslation(v.x, v.y, v.z));
      }
    }
    im.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={im} />;
}

export function MarkerProjector({ anchors, els }: { anchors: V3[]; els: RefObject<(HTMLElement | null)[]> }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    anchors.forEach((a, i) => {
      const el = els.current[i];
      if (!el) return;
      v.fromArray(a).project(camera);
      const shown = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      el.style.visibility = shown ? 'visible' : 'hidden';
      el.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`;
    });
  });
  return null;
}
