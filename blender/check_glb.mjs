// Reads GLB headers + JSON chunks and checks the node/material names the web scene relies on.
// Usage: node blender/check_glb.mjs [public/models]
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "public/models";

function readGlb(path) {
  const buf = readFileSync(path);
  const magic = buf.toString("ascii", 0, 4);
  const version = buf.readUInt32LE(4);
  const length = buf.readUInt32LE(8);
  if (magic !== "glTF" || version !== 2 || length !== buf.length) {
    throw new Error(`${path}: bad header magic=${magic} version=${version} length=${length}/${buf.length}`);
  }
  const jsonLen = buf.readUInt32LE(12);
  if (buf.toString("ascii", 16, 20) !== "JSON") throw new Error(`${path}: first chunk is not JSON`);
  return JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
}

function triangles(gltf) {
  let n = 0;
  const meshCount = new Map();
  for (const node of gltf.nodes ?? []) if (node.mesh !== undefined) meshCount.set(node.mesh, (meshCount.get(node.mesh) ?? 0) + 1);
  for (const [mi, uses] of meshCount) {
    for (const prim of gltf.meshes[mi].primitives) {
      const count = prim.indices !== undefined ? gltf.accessors[prim.indices].count : gltf.accessors[prim.attributes.POSITION].count;
      n += (count / 3) * uses;
    }
  }
  return n;
}

const nodeNames = (g) => new Set((g.nodes ?? []).map((n) => n.name));
const matNames = (g) => new Set((g.materials ?? []).map((m) => m.name));
const range = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}_${String(i + 1).padStart(2, "0")}`);

const required = {
  "power_tree.glb": {
    nodes: ["tree_trunk", "tree_canopy", "water_bag_L", "water_bag_R", "pipe_up", "tree_led_strips",
      ...range("solar_leaf", 12), ...range("mist_nozzle", 6), ...range("mist_spray", 6), "mist_pipes", "pipe_down"],
  },
  "street_lamp.glb": { nodes: ["lamp_head_01"], materials: ["mat_lamp_light"] },
  "piezo_tile.glb": { nodes: ["piezo_tile_01"], materials: ["mat_piezo_glow"] },
  "underground_tank.glb": { nodes: ["tank_water"] },
  "water_pump.glb": { nodes: ["pump_light"] },
  "fountain_basin.glb": { nodes: ["fountain_water", ...range("fountain_jet", 3), "fountain_stream"] },
  "building_a.glb": { nodes: ["building_window_01"], materials: ["mat_window_light"] },
  "city_full.glb": {
    nodes: ["tree_trunk", "tree_canopy", "water_bag_L", "water_bag_R", "pipe_up", "tank_water", "fountain_water",
      ...range("solar_leaf", 12), ...range("mist_nozzle", 6), ...range("lamp_head", 16), ...range("piezo_tile", 48),
      ...range("car", 7), ...range("building_window", 6), ...range("piezo_cable", 8), ...range("mist_spray", 6),
      ...range("drain_pipe", 4), ...range("storm_drain", 8), "pump_light"],
    materials: ["mat_lamp_light", "mat_piezo_glow", "mat_window_light"],
  },
};

let failed = false;
for (const file of readdirSync(dir).filter((f) => f.endsWith(".glb")).sort()) {
  const gltf = readGlb(join(dir, file));
  const nodes = nodeNames(gltf);
  const mats = matNames(gltf);
  const req = required[file] ?? {};
  const missing = [...(req.nodes ?? []).filter((n) => !nodes.has(n)), ...(req.materials ?? []).filter((m) => !mats.has(m))];
  const dupes = (gltf.nodes ?? []).length - nodes.size;
  const ext = gltf.extensionsUsed ?? [];
  console.log(`${missing.length || dupes ? "FAIL" : "ok  "} ${file.padEnd(22)} nodes=${String(gltf.nodes?.length ?? 0).padStart(4)} ` +
    `tris=${String(triangles(gltf)).padStart(6)} materials=${mats.size} ext=[${ext.join(",")}]` +
    (missing.length ? ` missing=${missing.join(",")}` : "") + (dupes ? ` duplicate_names=${dupes}` : ""));
  if (missing.length || dupes) failed = true;
}
process.exit(failed ? 1 : 0);
