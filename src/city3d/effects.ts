import * as THREE from 'three';
import type { Quality } from './runtime';

export const ICON_LIFE = 1.4;
const ICON_RISE = 2.2;
const BOLT: [number, number][] = [[0.1, 0.5], [-0.2, -0.04], [-0.01, -0.04], [-0.12, -0.5], [0.22, 0.1], [0.03, 0.1]];

export function iconTexture(bg: string, plus: string, bolt = '#ffd83a') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.roundRect(4, 4, 120, 56, 28);
  g.fillStyle = bg;
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = plus;
  g.stroke();
  g.fillStyle = plus;
  g.fillRect(20, 28, 30, 8);
  g.fillRect(31, 17, 8, 30);
  g.beginPath();
  BOLT.forEach(([x, y], i) => (i ? g.lineTo(84 + x * 52, 32 - y * 52) : g.moveTo(84 + x * 52, 32 - y * 52)));
  g.closePath();
  g.fillStyle = bolt;
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const easeOutBack = (u: number) => 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2;

export class IconPool {
  readonly group = new THREE.Group();
  private readonly sprites: THREE.Sprite[] = [];
  private readonly age: Float32Array;
  private readonly origin: Float32Array;
  private active = 0;

  constructor(texture: THREE.Texture, count: number, private readonly size: number, private readonly limits: Record<Quality, number>) {
    this.age = new Float32Array(count).fill(-1);
    this.origin = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
      s.visible = false;
      s.renderOrder = 10;
      this.sprites.push(s);
      this.group.add(s);
    }
  }

  spawn(p: THREE.Vector3, quality: Quality) {
    if (this.active >= this.limits[quality]) return;
    const i = this.age.indexOf(-1);
    if (i < 0) return;
    this.age[i] = 0;
    this.origin[i * 3] = p.x;
    this.origin[i * 3 + 1] = p.y;
    this.origin[i * 3 + 2] = p.z;
    this.active++;
  }

  update(dt: number) {
    for (let i = 0; i < this.sprites.length; i++) {
      if (this.age[i] < 0) continue;
      const s = this.sprites[i];
      const a = this.age[i] + dt;
      if (a >= ICON_LIFE) {
        this.age[i] = -1;
        s.visible = false;
        this.active--;
        continue;
      }
      this.age[i] = a;
      const u = a / ICON_LIFE;
      s.position.set(this.origin[i * 3], this.origin[i * 3 + 1] + ICON_RISE * (1 - (1 - u) ** 3), this.origin[i * 3 + 2]);
      const k = this.size * easeOutBack(Math.min(1, u / 0.25));
      s.scale.set(2 * k, k, 1);
      s.material.opacity = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4;
      s.visible = true;
    }
  }
}

export interface FlowBands {
  uTime: { value: number };
  uFlow: { value: number };
  uBase: { value: number };
}

export function addFlowBands(mesh: THREE.Mesh, bandsAlong: number): FlowBands {
  const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
  const u = { uTime: { value: 0 }, uFlow: { value: 0 }, uBase: { value: 1 }, uK: { value: bandsAlong } };
  mat.defines = { ...mat.defines, USE_UV: '' };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.fragmentShader =
      'uniform float uTime, uFlow, uBase, uK;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uBase + uFlow * pow(0.5 + 0.5 * sin(6.2832 * ((1.0 - vUv.y) * uK - uTime)), 4.0);',
      );
  };
  mesh.material = mat;
  return u;
}
