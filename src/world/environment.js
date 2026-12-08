import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { blob, rock, prep, merge, placed, vcMat, fbm } from './geo.js';
import { rng, rockStrataTexture, glowSprite, shade } from './textures.js';

export const ISLAND_DEPTH = { back: -7, front: 2.9 };
export const DECK_Y = 0;
export const WATER_Y = -8.5;

/* ───────────── 天空 ───────────── */
function makeSky(theme) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(theme.skyTop) },
      uHorizon: { value: new THREE.Color(theme.skyHorizon) },
      uGlow: { value: new THREE.Color(theme.skyGlow) },
      uSunDir: { value: new THREE.Vector3(...theme.sunDir).normalize() },
      uNight: { value: theme.night ? 1 : 0 },
      uTime: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 uTop,uHorizon,uGlow,uSunDir; uniform float uNight,uTime; varying vec3 vDir;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){
        float y = clamp(vDir.y, -0.2, 1.0);
        float t = pow(clamp(y*1.25+0.04,0.,1.), 0.62);
        vec3 c = mix(uHorizon, uTop, t);
        vec3 sd = normalize(vec3(uSunDir.x*0.6, 0.18, -1.0));
        float sun = max(dot(normalize(vDir), sd), 0.);
        c += uGlow * (pow(sun, 6.0)*0.35 + pow(sun, 60.)*0.4) * (1.0-uNight*0.5);
        c = mix(c, uHorizon*1.02, smoothstep(0.08, -0.12, vDir.y));
        if(uNight > 0.5){
          vec3 g = floor(vDir*220.);
          float s = h(g);
          float tw = 0.6+0.4*sin(uTime*2.0 + s*40.);
          c += vec3(1.0,0.95,0.85) * step(0.9965, s) * tw * smoothstep(0.05,0.35,vDir.y);
        }
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

/* ───────────── 水面 ───────────── */
function makeWater(theme) {
  const mat = new THREE.ShaderMaterial({
    fog: true,
    transparent: false,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uShallow: { value: new THREE.Color(theme.water) },
        uDeep: { value: new THREE.Color(theme.waterDeep) },
        uFoam: { value: new THREE.Color(theme.foam) },
        uSky: { value: new THREE.Color(theme.skyHorizon) },
        uCloud: { value: theme.cloudSea ? 1 : 0 },
      },
    ]),
    vertexShader: `
      #include <fog_pars_vertex>
      uniform float uTime; varying vec3 vW; varying vec3 vView;
      void main(){
        vec3 p = position;
        vec4 w = modelMatrix * vec4(p,1.);
        w.y += sin(w.x*0.35 + uTime*1.2)*0.12 + cos(w.z*0.5 + uTime*0.9)*0.1;
        vW = w.xyz;
        vView = cameraPosition - w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float uTime, uCloud; uniform vec3 uShallow,uDeep,uFoam,uSky; varying vec3 vW; varying vec3 vView;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec3 v = normalize(vView);
        float fres = pow(1.0 - max(v.y, 0.0), 3.0);
        vec2 uv = vW.xz*0.22;
        float n = noise(uv + vec2(uTime*0.12, uTime*0.05)) * 0.6 + noise(uv*2.3 - vec2(uTime*0.08, -uTime*0.1)) * 0.4;
        vec3 c = mix(uShallow, uDeep, smoothstep(0.25, 0.85, n));
        c = mix(c, uSky, fres*0.55);
        // 卡通水纹高光
        float lines = smoothstep(0.48, 0.5, abs(fract(n*5.0 + uTime*0.15) - 0.5));
        c = mix(c, uFoam, lines * 0.22 * (1.0 - uCloud));
        float spark = step(0.985, noise(vW.xz*1.8 + uTime*0.6)) * (1.0-uCloud);
        c += spark * 0.5;
        if (uCloud > 0.5) {
          // 云海：亮顶 + 蓝紫阴影，保留体积感
          float puff = noise(vW.xz*0.12 + uTime*0.02)*0.6 + noise(vW.xz*0.4)*0.4;
          c = mix(uDeep, uShallow, smoothstep(0.28, 0.82, puff));
          c = mix(c, uSky, fres*0.2);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(600, 300, 120, 60);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_Y;
  mesh.receiveShadow = false;
  return mesh;
}

/* ───────────── 远山 / 云 / 彩虹 ───────────── */
function mountainGeo(r, h, seed, color, snow) {
  const g = new THREE.ConeGeometry(r, h, 10, 6, false);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 - (v.y + h / 2) / h;
    const n = fbm(v.x * 0.08 + seed, v.y * 0.08, v.z * 0.08, 3);
    v.x *= 1 + n * 0.35;
    v.z *= 1 + n * 0.35;
    v.y += n * h * 0.12 * k;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.translate(0, h / 2, 0);
  const ng = g.toNonIndexed();
  g.dispose();
  ng.computeVertexNormals();
  const cols = new Float32Array(ng.attributes.position.count * 3);
  const base = new THREE.Color(color), top = new THREE.Color(snow);
  for (let i = 0; i < ng.attributes.position.count; i += 3) {
    const y = (ng.attributes.position.getY(i) + ng.attributes.position.getY(i + 1) + ng.attributes.position.getY(i + 2)) / 3;
    const c = y > h * 0.72 ? top : base.clone().multiplyScalar(0.92 + (y / h) * 0.16);
    for (let j = 0; j < 3; j++) { cols[(i + j) * 3] = c.r; cols[(i + j) * 3 + 1] = c.g; cols[(i + j) * 3 + 2] = c.b; }
  }
  ng.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  ng.deleteAttribute('uv');
  return ng;
}

function cloudGeo(seed, scale = 1, color = 0xffffff) {
  const r = rng(seed);
  const parts = [];
  const n = 5 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const rad = (1.6 + r() * 1.8) * scale;
    const x = (i - n / 2) * 1.7 * scale + (r() - 0.5) * scale;
    const y = Math.sin((i / (n - 1)) * Math.PI) * 1.4 * scale + r() * 0.4;
    parts.push(placed(prep(blob(rad, { detail: 3, amp: 0.08, seed: seed + i }), color), { x, y, z: (r() - 0.5) * 1.5 * scale }));
  }
  // 扁平底
  const g = merge(parts);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.6 * scale) p.setY(i, -0.6 * scale + (p.getY(i) + 0.6 * scale) * 0.25);
  g.computeVertexNormals();
  // 云也得有体积：底部压暗、顶部留白，否则整团死白，和浅色天空糊在一起
  g.computeBoundingBox();
  const y0 = g.boundingBox.min.y, y1 = Math.max(y0 + 0.01, g.boundingBox.max.y);
  const col = g.attributes.color;
  for (let i = 0; i < col.count; i++) {
    const k = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0)));
    const f = 0.55 + 0.45 * Math.pow(k, 0.75);
    const cool = 0.86 + 0.14 * k; // 底部偏冷（天空反射），顶部留白
    col.setXYZ(i, col.getX(i) * f * cool, col.getY(i) * f * cool, col.getZ(i) * f);
  }
  col.needsUpdate = true;
  return g;
}

function makeRainbow() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: { uOpacity: { value: 0.55 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float uOpacity; varying vec2 vUv;
      vec3 hsv(float h){ vec3 k = clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.); return k; }
      void main(){ float t = vUv.y; vec3 c = hsv(0.83 - t*0.83); float a = smoothstep(0.,0.12,t)*smoothstep(1.,0.88,t);
        gl_FragColor = vec4(mix(c, vec3(1.), 0.25), a*uOpacity); }`,
  });
  // RingGeometry 的 uv 不是径向的，自己按半径写 uv.y
  const g = new THREE.RingGeometry(46, 54, 96, 1, 0, Math.PI);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getY(i));
    uv.setXY(i, 0, (r - 46) / 8);
  }
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = -5;
  return m;
}

/* ───────────── 植被 / 道具 ───────────── */
export function treeGeo(theme, seed, scale = 1) {
  const r = rng(seed);
  const parts = [];
  const h = (1.8 + r() * 1.2) * scale;
  const trunk = new THREE.CylinderGeometry(0.12 * scale, 0.2 * scale, h, 7);
  parts.push(placed(prep(trunk, theme.trunk, { jitter: 0.1 }), { y: h / 2, rz: (r() - 0.5) * 0.12 }));
  const leaf = theme.leaves[Math.floor(r() * theme.leaves.length)];
  const n = 3 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const rad = (0.7 + r() * 0.5) * scale * (i === 0 ? 1.2 : 1);
    const a = (i / n) * Math.PI * 2 + r();
    const off = i === 0 ? 0 : 0.55 * scale;
    parts.push(placed(prep(blob(rad, { detail: 3, amp: 0.14, seed: seed * 3 + i }), shade(leaf, 0.92 + r() * 0.18), { jitter: 0.08 }), {
      x: Math.cos(a) * off, z: Math.sin(a) * off, y: h + (i === 0 ? 0.35 * scale : r() * 0.4 * scale),
    }));
  }
  return merge(parts);
}

function pineGeo(theme, seed, scale = 1) {
  const r = rng(seed);
  const parts = [];
  const h = (2.4 + r()) * scale;
  parts.push(placed(prep(new THREE.CylinderGeometry(0.1 * scale, 0.16 * scale, h * 0.5, 6), theme.trunk), { y: h * 0.25 }));
  const leaf = theme.leaves[Math.floor(r() * theme.leaves.length)];
  for (let i = 0; i < 3; i++) {
    const rr = (1.0 - i * 0.24) * scale;
    const cone = new THREE.ConeGeometry(rr, rr * 1.3, 8, 1);
    parts.push(placed(prep(cone, shade(leaf, 0.85 + i * 0.08), { jitter: 0.1 }), { y: h * 0.42 + i * 0.62 * scale, ry: r() * 3 }));
  }
  return merge(parts);
}

function crystalGeo(theme, seed, scale = 1) {
  const r = rng(seed);
  const parts = [];
  const n = 3 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const hh = (0.6 + r() * 1.1) * scale;
    const g = new THREE.OctahedronGeometry(0.28 * scale, 0);
    g.scale(1, hh / 0.28 / 1.4, 1);
    const col = theme.flowers[Math.floor(r() * theme.flowers.length)];
    parts.push(placed(prep(g, col), { x: (r() - 0.5) * 0.8 * scale, y: hh * 0.6, z: (r() - 0.5) * 0.6 * scale, rx: (r() - 0.5) * 0.5, rz: (r() - 0.5) * 0.5 }));
  }
  return merge(parts);
}

function bushGeo(theme, seed, scale = 1) {
  const r = rng(seed);
  const parts = [];
  const leaf = theme.leaves[Math.floor(r() * theme.leaves.length)];
  for (let i = 0; i < 3; i++) {
    parts.push(placed(prep(blob((0.35 + r() * 0.25) * scale, { detail: 1, amp: 0.15, seed: seed + i }), shade(theme.grassDark, 0.95 + r() * 0.1)), { x: (i - 1) * 0.42 * scale, y: 0.25 * scale }));
  }
  // 小花点缀
  for (let i = 0; i < 4; i++) {
    const fc = theme.flowers[Math.floor(r() * theme.flowers.length)];
    parts.push(placed(prep(new THREE.SphereGeometry(0.07 * scale, 6, 5), fc), { x: (r() - 0.5) * 1.1 * scale, y: (0.4 + r() * 0.3) * scale, z: 0.25 * scale }));
  }
  void leaf;
  return merge(parts);
}

function flowerPatchGeo(theme, seed, w, d) {
  const r = rng(seed);
  const parts = [];
  const n = Math.floor(w * d * 1.6);
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * w, z = (r() - 0.5) * d;
    const fc = theme.flowers[Math.floor(r() * theme.flowers.length)];
    parts.push(placed(prep(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 3), theme.grassDark), { x, y: 0.11, z }));
    parts.push(placed(prep(new THREE.IcosahedronGeometry(0.075, 0), fc), { x, y: 0.24, z, sy: 0.7 }));
  }
  for (let i = 0; i < n * 1.5; i++) {
    const x = (r() - 0.5) * w, z = (r() - 0.5) * d;
    const g = new THREE.ConeGeometry(0.05, 0.28 + r() * 0.15, 3);
    parts.push(placed(prep(g, shade(theme.grass, 0.85 + r() * 0.3)), { x, y: 0.14, z, rz: (r() - 0.5) * 0.4 }));
  }
  return merge(parts);
}

function lanternGeo(theme) {
  const parts = [];
  parts.push(placed(prep(new THREE.CylinderGeometry(0.05, 0.07, 1.6, 6), 0x4a3b5a), { y: 0.8 }));
  parts.push(placed(prep(new THREE.CylinderGeometry(0.16, 0.12, 0.1, 8), 0x4a3b5a), { y: 1.62 }));
  return merge(parts);
}

/* ───────────── 岛屿（悬崖平台） ───────────── */
/**
 * 一段可行走的悬崖平台：x ∈ [x0, x1]，顶面 y = 0，路径在 z ≈ 0。
 * 正面（+z，朝镜头）露出分层岩壁；背面种树。
 */
export function buildIsland(theme, x0, x1, seed, { floating = false } = {}) {
  const group = new THREE.Group();
  const r = rng(seed);
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  const depth = ISLAND_DEPTH.front - ISLAND_DEPTH.back;
  const cz = (ISLAND_DEPTH.front + ISLAND_DEPTH.back) / 2;

  // 草皮顶：圆角厚板，边缘略微垂下
  const top = new RoundedBoxGeometry(w + 0.5, 0.7, depth + 0.4, 4, 0.28);
  const grassMat = new THREE.MeshStandardMaterial({ color: theme.grass, roughness: 0.92 });
  const topMesh = new THREE.Mesh(top, grassMat);
  topMesh.position.set(cx, -0.33, cz);
  topMesh.receiveShadow = true;
  group.add(topMesh);

  // 岩壁：顶点噪声扰动的长方体，按高度分层上色
  const cliffH = floating ? 6 : -WATER_Y + 2;
  const seg = Math.max(6, Math.round(w * 1.2));
  const cliff = new THREE.BoxGeometry(w, cliffH, depth, seg * 2, 24, 14);
  const p = cliff.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const yk = (v.y + cliffH / 2) / cliffH; // 0 底 1 顶
    const n = fbm(v.x * 0.35 + seed, v.y * 0.5, v.z * 0.35, 3);
    const strata = Math.sin(v.y * 2.6 + n * 1.5) * 0.12;
    const push = (n * 0.45 + strata) * (yk < 0.97 ? 1 : 0.2);
    if (Math.abs(v.z - depth / 2) < 0.01 || Math.abs(v.z + depth / 2) < 0.01) v.z += Math.sign(v.z) * push;
    if (Math.abs(v.x - w / 2) < 0.01 || Math.abs(v.x + w / 2) < 0.01) v.x += Math.sign(v.x) * push;
    if (floating) {
      const taper = Math.pow(yk, 0.7);
      v.x *= 0.35 + 0.65 * taper;
      v.z *= 0.35 + 0.65 * taper;
    }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  cliff.deleteAttribute('normal');
  const cg = mergeVertices(cliff);
  cliff.dispose();
  cg.computeVertexNormals();
  const cols = new Float32Array(cg.attributes.position.count * 3);
  const ca = new THREE.Color(theme.rockA), cb = new THREE.Color(theme.rockB), cc = new THREE.Color(theme.rockC);
  const tmp = new THREE.Color();
  for (let i = 0; i < cg.attributes.position.count; i++) {
    const y = cg.attributes.position.getY(i);
    const xx = cg.attributes.position.getX(i);
    const bandF = (y + cliffH) * 0.9 + fbm(xx * 0.15, y * 0.1, seed, 2) * 1.6;
    const pick = ((Math.floor(bandF) % 3) + 3) % 3;
    tmp.copy(pick === 0 ? ca : pick === 1 ? cb : cc);
    const yk = (y + cliffH / 2) / cliffH;
    tmp.multiplyScalar(0.72 + 0.32 * yk);
    cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
  }
  cg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: rockStrataTexture() });
  const cliffMesh = new THREE.Mesh(cg, rockMat);
  cliffMesh.position.set(cx, -0.55 - cliffH / 2, cz);
  cliffMesh.receiveShadow = true;
  cliffMesh.castShadow = false;
  group.add(cliffMesh);

  // 植被与道具（合批成一次绘制）
  const parts = [];
  const tall = theme.night ? crystalGeo : theme.key === 'autumn' || theme.key === 'seaside' ? (s, sd, sc) => (rng(sd)() > 0.4 ? treeGeo(s, sd, sc) : pineGeo(s, sd, sc)) : treeGeo;
  const nTrees = Math.max(2, Math.round(w / 2.6));
  for (let i = 0; i < nTrees; i++) {
    const tx = x0 + 0.8 + (i + r() * 0.6) * ((w - 1.6) / nTrees);
    const tz = ISLAND_DEPTH.back + 0.9 + r() * 2.6;
    parts.push(placed(tall(theme, seed * 13 + i, 0.85 + r() * 0.45), { x: tx, z: tz, ry: r() * 6 }));
  }
  const nBush = Math.max(1, Math.round(w / 3.5));
  for (let i = 0; i < nBush; i++) {
    parts.push(placed(bushGeo(theme, seed * 7 + i, 0.8 + r() * 0.5), { x: x0 + 0.6 + r() * (w - 1.2), z: -1.6 - r() * 1.4 }));
  }
  for (let i = 0; i < Math.round(w / 3); i++) {
    parts.push(placed(prep(rock(0.25 + r() * 0.35, seed + i), shade(theme.rockB, 1.05), { jitter: 0.15 }), {
      x: x0 + 0.5 + r() * (w - 1), y: 0.05, z: (r() > 0.5 ? 1.6 + r() * 0.9 : -1.4 - r() * 2), ry: r() * 6,
    }));
  }
  parts.push(placed(flowerPatchGeo(theme, seed + 5, w - 0.6, 1.2), { x: cx, z: 1.9 }));
  parts.push(placed(flowerPatchGeo(theme, seed + 9, w - 0.6, 2.5), { x: cx, z: -2.6 }));
  // 小路：浅色鹅卵石
  for (let x = x0 + 0.3; x < x1 - 0.3; x += 0.55 + r() * 0.25) {
    const g = new THREE.CylinderGeometry(0.22 + r() * 0.1, 0.25 + r() * 0.1, 0.06, 8);
    parts.push(placed(prep(g, shade(theme.rockA, 1.08 + r() * 0.05)), { x, y: 0.02, z: (r() - 0.5) * 0.7, ry: r() * 3, sx: 1, sz: 0.75 }));
  }
  const decor = new THREE.Mesh(merge(parts), vcMat({ roughness: 0.85 }));
  decor.castShadow = true;
  decor.receiveShadow = true;
  group.add(decor);

  // 夜晚：发光灯笼 / 萤火
  if (theme.night) {
    const lg = new THREE.Mesh(lanternGeo(theme), vcMat({ roughness: 0.7 }));
    lg.position.set(x1 - 0.8, 0, -1.0);
    lg.castShadow = true;
    group.add(lg);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe08a }));
    bulb.position.set(x1 - 0.8, 1.5, -1.0);
    group.add(bulb);
    const light = new THREE.PointLight(0xffd07a, 6, 7, 2);
    light.position.copy(bulb.position);
    group.add(light);
  }

  group.userData.dispose = () => {
    group.traverse((o) => {
      if (o.isMesh) o.geometry.dispose();
    });
    grassMat.dispose();
    rockMat.dispose();
  };
  return group;
}

/* ───────────── 环境总控 ───────────── */
export class Environment {
  constructor(scene, theme) {
    this.scene = scene;
    this.theme = theme;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.time = 0;
    this.wrapped = [];
    this.fireflies = null;

    scene.fog = new THREE.Fog(theme.fog, theme.fogNear, theme.fogFar);
    scene.background = new THREE.Color(theme.skyHorizon);

    this.sky = makeSky(theme);
    this.group.add(this.sky);
    this.water = makeWater(theme);
    this.group.add(this.water);

    const r = rng(42 + theme.key.length);
    // 远山三排
    const rows = [
      { z: -150, n: 7, rMin: 26, rMax: 38, hMin: 34, hMax: 52, c: theme.mountains[0] },
      { z: -110, n: 8, rMin: 18, rMax: 28, hMin: 22, hMax: 36, c: theme.mountains[1] },
      { z: -70, n: 9, rMin: 10, rMax: 16, hMin: 12, hMax: 20, c: theme.mountains[2] },
    ];
    const SPAN = 300;
    rows.forEach((row, ri) => {
      for (let i = 0; i < row.n; i++) {
        const rad = row.rMin + r() * (row.rMax - row.rMin);
        const h = row.hMin + r() * (row.hMax - row.hMin);
        const snow = theme.night ? shade(row.c, 1.25) : ri === 0 ? 0xffffff : shade(row.c, 1.12);
        const m = new THREE.Mesh(mountainGeo(rad, h, i * 3.1 + ri * 17, row.c, snow), vcMat({ roughness: 1, flat: true }));
        const bx = (i / row.n) * SPAN + r() * 20;
        m.position.set(bx, WATER_Y - 2, row.z + (r() - 0.5) * 14);
        m.rotation.y = r() * 6;
        this.group.add(m);
        this.wrapped.push({ obj: m, base: bx, span: SPAN, parallax: 0.0 });
      }
    });

    // 中景：峡谷对岸的岩柱小岛
    for (let i = 0; i < 9; i++) {
      const bx = i * 33 + r() * 10;
      const w = 7 + r() * 8;
      const isl = buildIsland(theme, -w / 2, w / 2, 900 + i, { floating: !!theme.cloudSea });
      isl.position.set(bx, -1.5 - r() * 3 + (theme.cloudSea ? r() * 6 : 0), -26 - r() * 18);
      isl.scale.setScalar(1);
      this.group.add(isl);
      this.wrapped.push({ obj: isl, base: bx, span: 300, parallax: 0 });
    }

    // 云
    const cloudMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: theme.cloud, roughness: 1, emissive: theme.cloud, emissiveIntensity: theme.night ? 0.05 : theme.cloudEmissive ?? 0.22, transparent: theme.night, opacity: theme.night ? 0.55 : 1 });
    for (let i = 0; i < 14; i++) {
      const bx = i * 22 + r() * 12;
      const sc = 0.7 + r() * 1.1;
      const m = new THREE.Mesh(cloudGeo(100 + i, sc, theme.cloud), cloudMat);
      m.position.set(bx, 8 + r() * 14, -30 - r() * 60);
      this.group.add(m);
      this.wrapped.push({ obj: m, base: bx, span: 300, drift: 0.4 + r() * 0.5 });
    }
    if (theme.cloudSea) {
      for (let i = 0; i < 14; i++) {
        const bx = i * 22 + r() * 12;
        const m = new THREE.Mesh(cloudGeo(300 + i, 0.7 + r() * 0.5, theme.cloud), cloudMat);
        m.position.set(bx, WATER_Y - 0.5, -18 - r() * 30);
        this.group.add(m);
        this.wrapped.push({ obj: m, base: bx, span: 300, drift: 0.2 });
      }
    }

    if (theme.rainbow) {
      this.rainbow = makeRainbow();
      this.rainbow.position.set(0, WATER_Y - 6, -120);
      this.group.add(this.rainbow);
      this.wrapped.push({ obj: this.rainbow, base: 40, span: 300, follow: 0.85 });
    }

    if (theme.night) {
      // 月亮
      const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 32, 20), new THREE.MeshBasicMaterial({ color: 0xfff4d6, fog: false }));
      moon.position.set(0, 46, -200);
      this.group.add(moon);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite(), color: 0xbfb0ff, transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
      halo.scale.set(48, 48, 1);
      moon.add(halo);
      this.wrapped.push({ obj: moon, base: 30, span: 300, follow: 0.95 });
      // 萤火虫
      const N = 90;
      const pos = new Float32Array(N * 3);
      this.ffBase = [];
      for (let i = 0; i < N; i++) {
        this.ffBase.push([r() * 60 - 30, r() * 5 - 0.5, -r() * 14 + 3, r() * 6]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.fireflies = new THREE.Points(g, new THREE.PointsMaterial({ map: glowSprite(), color: 0xfff09a, size: 0.35, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.fireflies.frustumCulled = false;
      this.group.add(this.fireflies);
    } else {
      // 白天：飘散的花粉/光点
      const N = 60;
      const pos = new Float32Array(N * 3);
      this.ffBase = [];
      for (let i = 0; i < N; i++) this.ffBase.push([r() * 60 - 30, r() * 6, -r() * 14 + 4, r() * 6]);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.fireflies = new THREE.Points(g, new THREE.PointsMaterial({ map: glowSprite(), color: 0xffffff, size: 0.14, transparent: true, opacity: 0.8, depthWrite: false }));
      this.fireflies.frustumCulled = false;
      this.group.add(this.fireflies);
    }
  }

  update(dt, camera) {
    this.time += dt;
    const cx = camera.position.x;
    this.sky.position.set(cx, 0, camera.position.z);
    this.sky.material.uniforms.uTime.value = this.time;
    this.water.position.x = cx;
    this.water.material.uniforms.uTime.value = this.time;
    for (const w of this.wrapped) {
      if (w.drift) w.base += w.drift * dt;
      if (w.follow) {
        w.obj.position.x = cx * w.follow + w.base * (1 - w.follow);
        continue;
      }
      const rel = w.base - cx;
      const k = Math.round(rel / w.span);
      w.obj.position.x = w.base - k * w.span;
    }
    if (this.fireflies) {
      const p = this.fireflies.geometry.attributes.position;
      const t = this.time;
      for (let i = 0; i < this.ffBase.length; i++) {
        const b = this.ffBase[i];
        const lx = ((b[0] - cx * 0.2) % 60 + 60) % 60 - 30;
        p.setXYZ(i, cx + lx + Math.sin(t * 0.5 + b[3]) * 0.8, b[1] + Math.sin(t * 0.9 + b[3] * 2) * 0.5, b[2] + Math.cos(t * 0.6 + b[3]) * 0.6);
      }
      p.needsUpdate = true;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.isMesh || o.isPoints) o.geometry?.dispose();
      if (o.userData.dispose) o.userData.dispose();
    });
  }
}
