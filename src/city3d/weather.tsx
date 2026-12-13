import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useRuntime } from './runtime';
import { FLOOD_MAX_DEPTH, SIDEWALK_OUTER, STREET_Z } from './layout';
import { mulberry32 } from './objects';

export interface SkyState {
  top: THREE.Color;
  horizon: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunLight: number;
  dayness: number;
}

export function createSkyState(): SkyState {
  return {
    top: new THREE.Color(),
    horizon: new THREE.Color(),
    sunDir: new THREE.Vector3(0, 1, 0),
    sunColor: new THREE.Color(),
    sunLight: 0,
    dayness: 1,
  };
}

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
varying vec3 vDir;
void main() {
  float h = normalize(vDir).y;
  vec3 c = mix(uHorizon, uTop, pow(smoothstep(0.0, 0.55, h), 0.8));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function SkyDome({ sky }: { sky: SkyState }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTop: { value: sky.top }, uHorizon: { value: sky.horizon } },
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [sky],
  );
  useFrame(({ camera }) => ref.current!.position.copy(camera.position));
  return (
    <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[400, 32, 16]} />
    </mesh>
  );
}

function cloudTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const rnd = mulberry32(21);
  for (let i = 0; i < 14; i++) {
    const x = 50 + rnd() * 156;
    const y = 58 + (rnd() - 0.5) * 34;
    const r = 26 + rnd() * 26;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.6, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const CLOUDS = 30;
const CLEAR_CLOUDS = 9;

export function Clouds({ sky }: { sky: SkyState }) {
  const rt = useRuntime();
  const { im, mat, puffs } = useMemo(() => {
    const mat = new THREE.MeshBasicMaterial({ map: cloudTexture(), transparent: true, depthWrite: false, fog: false });
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.5), mat, CLOUDS);
    im.frustumCulled = false;
    im.renderOrder = -5;
    const rnd = mulberry32(17);
    const puffs = Array.from({ length: CLOUDS }, () => ({
      angle: rnd() * Math.PI * 2,
      radius: 170 + rnd() * 90,
      height: 45 + rnd() * 45,
      size: 60 + rnd() * 70,
      speed: 0.004 + rnd() * 0.006,
    }));
    return { im, mat, puffs };
  }, []);
  const rain = useRef(rt.controls.rain);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const scale = useMemo(() => new THREE.Vector3(), []);
  const white = useMemo(() => new THREE.Color('#ffffff'), []);
  const storm = useMemo(() => new THREE.Color('#5d6670'), []);
  const night = useMemo(() => new THREE.Color('#3a4560'), []);
  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.1);
    rain.current = THREE.MathUtils.damp(rain.current, rt.controls.rain, 0.8, dt);
    const r = rain.current;
    im.count = Math.round(CLEAR_CLOUDS + (CLOUDS - CLEAR_CLOUDS) * Math.min(1, r * 1.4));
    mat.color.copy(white).lerp(storm, r * 0.85).lerp(night, (1 - sky.dayness) * 0.8);
    mat.opacity = 0.75 + 0.25 * r;
    for (let i = 0; i < im.count; i++) {
      const p = puffs[i];
      p.angle += p.speed * dt * (1 + 2 * r);
      const radius = p.radius * (1 - 0.5 * r);
      pos.set(Math.cos(p.angle) * radius, p.height * (1 - 0.35 * r), Math.sin(p.angle) * radius);
      const s = p.size * (1 + 0.6 * r);
      im.setMatrixAt(i, m4.compose(pos, camera.quaternion, scale.set(s, s, 1)));
    }
    im.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={im} />;
}

const RAIN_VERTEX = /* glsl */ `
uniform float uTime;
attribute float aTip;
void main() {
  vec3 p = position;
  p.y = mod(p.y - uTime * 22.0, 32.0) + aTip * 0.8;
  p.x += aTip * 0.1;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const RAIN_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
void main() {
  gl_FragColor = vec4(uColor, uOpacity);
  #include <colorspace_fragment>
}`;

const DROPS = 4000;
const RAIN_SHARE = [0.35, 0.7, 1];

export function Rain() {
  const rt = useRuntime();
  const { lines, uniforms } = useMemo(() => {
    const rnd = mulberry32(9);
    const pos = new Float32Array(DROPS * 6);
    const tip = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const x = (rnd() - 0.5) * 70;
      const y = rnd() * 32;
      const z = (rnd() - 0.5) * 80;
      pos.set([x, y, z, x, y, z], i * 6);
      tip[i * 2 + 1] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aTip', new THREE.BufferAttribute(tip, 1));
    const uniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color('#d6e9ff') }, uOpacity: { value: 0.6 } };
    const lines = new THREE.LineSegments(
      geo,
      new THREE.ShaderMaterial({ uniforms, vertexShader: RAIN_VERTEX, fragmentShader: RAIN_FRAGMENT, transparent: true, depthWrite: false }),
    );
    lines.frustumCulled = false;
    return { lines, uniforms };
  }, []);
  useFrame(({ clock }) => {
    const n = Math.floor(rt.controls.rain * DROPS * RAIN_SHARE[rt.quality]);
    lines.visible = n > 0;
    lines.geometry.setDrawRange(0, n * 2);
    uniforms.uTime.value = clock.elapsedTime;
  });
  return <primitive object={lines} />;
}

const WATER_VERTEX = /* glsl */ `
#include <fog_pars_vertex>
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const WATER_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uRain;
uniform float uOpacity;
uniform vec3 uDeep;
uniform vec3 uSky;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunLight;
varying vec3 vWorld;
#include <fog_pars_fragment>

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec2 waves(vec2 p) {
  vec2 g = vec2(0.0);
  g += vec2(0.8, 0.3) * cos(dot(p, vec2(0.8, 0.3)) * 1.6 + uTime * 1.4) * 0.05;
  g += vec2(-0.4, 0.9) * cos(dot(p, vec2(-0.4, 0.9)) * 2.3 + uTime * 1.9) * 0.035;
  g += vec2(0.6, -0.7) * cos(dot(p, vec2(0.6, -0.7)) * 3.7 + uTime * 2.6) * 0.02;
  return g;
}

vec2 ripples(vec2 p) {
  vec2 cell = floor(p / 1.6);
  vec2 g = vec2(0.0);
  for (int dx = -1; dx <= 1; dx++) {
    for (int dy = -1; dy <= 1; dy++) {
      vec2 c = cell + vec2(float(dx), float(dy));
      float r = hash(c);
      vec2 center = (c + vec2(hash(c + 7.1), hash(c + 3.3))) * 1.6;
      float age = fract(uTime * 0.9 + r);
      vec2 d = p - center;
      float dist = length(d);
      float ring = sin((dist - age * 0.9) * 28.0) * smoothstep(0.18, 0.0, abs(dist - age * 0.9)) * (1.0 - age);
      g += (dist > 0.001 ? d / dist : vec2(0.0)) * ring * 0.25;
    }
  }
  return g * uRain;
}

void main() {
  vec2 g = waves(vWorld.xz) + ripples(vWorld.xz);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 r = reflect(-v, n);
  float spec = pow(max(dot(r, uSunDir), 0.0), 160.0) * uSunLight;
  vec3 col = mix(uDeep, uSky, clamp(fres * 1.3 + 0.12, 0.0, 1.0)) + uSunColor * spec * 2.5;
  gl_FragColor = vec4(col, uOpacity * (0.8 + 0.2 * fres) + spec * 0.3);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function FloodWater({ sky }: { sky: SkyState }) {
  const rt = useRuntime();
  const ref = useRef<THREE.Mesh>(null);
  const { mat, u } = useMemo(() => {
    const u = {
      uTime: { value: 0 },
      uRain: { value: 0 },
      uOpacity: { value: 0.8 },
      uDeep: { value: new THREE.Color('#3f6a86') },
      uSky: { value: sky.horizon },
      uSunDir: { value: sky.sunDir },
      uSunColor: { value: sky.sunColor },
      uSunLight: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    Object.assign(mat.uniforms, u);
    return { mat, u };
  }, [sky]);
  useFrame(({ clock }) => {
    const f = rt.sim.flood;
    ref.current!.visible = f > 0.01;
    ref.current!.position.y = 0.02 + f * FLOOD_MAX_DEPTH;
    u.uTime.value = clock.elapsedTime;
    u.uRain.value = rt.controls.rain;
    u.uOpacity.value = rt.xray ? 0.3 : 0.8;
    u.uSunLight.value = sky.sunLight;
  });
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} renderOrder={3} material={mat}>
      <planeGeometry args={[SIDEWALK_OUTER * 2, STREET_Z * 2]} />
    </mesh>
  );
}
