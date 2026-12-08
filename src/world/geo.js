import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './textures.js';

/** 3D 值噪声（确定性），给岩石/树冠做顶点扰动 */
function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  ) * 2 - 1;
}
export function fbm(x, y, z, oct = 3) {
  let a = 0.5, f = 1, s = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise3(x * f, y * f, z * f);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
}

/** 统一成非索引 + 带 color/uv 属性，便于合批 */
export function prep(geo, color, { jitter = 0 } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  const r = rng(n + 17);
  for (let i = 0; i < n; i += 3) {
    const k = 1 + (r() - 0.5) * jitter;
    for (let j = 0; j < 3 && i + j < n; j++) {
      arr[(i + j) * 3] = c.r * k;
      arr[(i + j) * 3 + 1] = c.g * k;
      arr[(i + j) * 3 + 2] = c.b * k;
    }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  for (const key of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'uv', 'color'].includes(key)) g.deleteAttribute(key);
  }
  return g;
}

export function merge(list) {
  const out = mergeGeometries(list.filter(Boolean), false);
  list.forEach((g) => g && g.dispose());
  return out;
}

export function placed(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx } = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  geo.applyMatrix4(m);
  return geo;
}

/** 噪声扰动的球体（树冠/灌木/云/岩石） */
export function smoothSphere(radius, detail) {
  const raw = new THREE.IcosahedronGeometry(radius, detail);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw);
  raw.dispose();
  return g;
}

export function blob(radius, { detail = 3, amp = 0.18, freq = 1.6, seed = 0, squashY = 1 } = {}) {
  const g = smoothSphere(radius, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * freq + seed, v.y * freq + seed * 0.7, v.z * freq - seed, 2);
    v.multiplyScalar(1 + n * amp);
    v.y *= squashY;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function rock(radius, seed = 1) {
  const g = new THREE.DodecahedronGeometry(radius, 1);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * 2.2 + seed, v.y * 2.2, v.z * 2.2 - seed, 2);
    v.multiplyScalar(1 + n * 0.28);
    v.y *= 0.7;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export const VC_MAT_CACHE = new Map();
export function vcMat({ roughness = 0.85, metalness = 0, flat = false, emissive = 0x000000, emissiveIntensity = 0 } = {}) {
  const key = `${roughness}-${metalness}-${flat}-${emissive}-${emissiveIntensity}`;
  if (!VC_MAT_CACHE.has(key)) {
    VC_MAT_CACHE.set(key, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness, metalness, flatShading: flat, emissive, emissiveIntensity,
    }));
  }
  return VC_MAT_CACHE.get(key);
}
