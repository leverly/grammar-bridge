import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { woodGrainTexture, carvedTextTexture, badgeTexture, gapGhostTexture, measureWord, css, shade } from './textures.js';

export const BLOCK_H = 0.82;
export const BLOCK_D = 1.8;
const TEXT_H = 0.5;          // 字高（世界单位）
const PAD = 0.5;
const SPACING = 0.1;
const MIN_W = 0.95;
export const OPTION_COLORS = [0xff6b6b, 0xffb020, 0x2ecc71, 0x3aa0ff];
export const OPTION_LETTERS = ['A', 'B', 'C', 'D'];
/** 选项悬浮深度：必须比岸壁前缘（ISLAND_DEPTH.front≈3.1，含岩壁噪声≈3.3）更靠近镜头，否则会被崖壁挡住 */
export const OPTION_Z = 4.0;
export const OPTION_D = 0.9;

const ease = {
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBounce: (t) => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};

function widthFor(text) {
  return Math.max(MIN_W, measureWord(text) * TEXT_H + PAD);
}

const _boxCache = new Map();
function blockGeo(w, h = BLOCK_H, d = BLOCK_D) {
  const key = `${w.toFixed(2)}-${h}-${d}`;
  if (!_boxCache.has(key)) _boxCache.set(key, new RoundedBoxGeometry(w, h, d, 3, 0.12));
  return _boxCache.get(key);
}

function normWord(s) {
  return s.toLowerCase().replace(/[^a-z0-9']/g, '');
}

/** 一块刻字木块（句子词块 / 选项块 / 填入块共用） */
export class WordBlock {
  constructor(text, w, theme, { tint = 1, textColor = null, h = BLOCK_H, d = BLOCK_D } = {}) {
    this.text = text;
    this.w = w;
    this.h = h;
    this.d = d;
    this.group = new THREE.Group();
    this.inner = new THREE.Group();
    this.group.add(this.inner);
    this.mat = new THREE.MeshStandardMaterial({
      color: shade(theme.wood, tint),
      map: woodGrainTexture(),
      roughness: 0.72,
      emissive: new THREE.Color(0x000000),
    });
    this.body = new THREE.Mesh(blockGeo(w, h, d), this.mat);
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.inner.add(this.body);
    // 正面刻字
    const fw = w - 0.12, fh = h - 0.1;
    this.textTex = carvedTextTexture(text, fw / fh, { color: textColor || css(theme.text) });
    this.textMat = new THREE.MeshBasicMaterial({ map: this.textTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), this.textMat);
    this.face.position.z = d / 2 + 0.004;
    this.inner.add(this.face);
    this.glow = 0;
    this.glowColor = new THREE.Color(0xffd34d);
  }

  setGlow(v, color) {
    this.glow = v;
    if (color !== undefined) this.glowColor.set(color);
    this.mat.emissive.copy(this.glowColor).multiplyScalar(v);
  }

  dispose() {
    this.mat.dispose();
    this.textTex.dispose();
    this.textMat.dispose();
    this.face.geometry.dispose();
  }
}

/** 一个选项：悬浮的彩色徽章木块 */
class OptionBlock extends WordBlock {
  constructor(idx, text, theme) {
    const w = widthFor(text) + 0.35;
    super(text, w, theme, { tint: 1.06, h: 0.86, d: OPTION_D });
    this.idx = idx;
    this.color = OPTION_COLORS[idx];
    // 顶部彩条
    this.stripeMat = new THREE.MeshStandardMaterial({ color: this.color, roughness: 0.5 });
    const stripe = new THREE.Mesh(new RoundedBoxGeometry(w + 0.04, 0.16, 0.94, 2, 0.06), this.stripeMat);
    stripe.position.y = 0.4;
    stripe.castShadow = true;
    this.inner.add(stripe);
    this.stripe = stripe;
    // 字母徽章
    this.badge = new THREE.Mesh(new THREE.CircleGeometry(0.27, 32), new THREE.MeshBasicMaterial({ map: badgeTexture(OPTION_LETTERS[idx], this.color), transparent: true, depthWrite: false }));
    this.badge.position.set(-w / 2 + 0.04, 0.42, 0.48);
    this.inner.add(this.badge);
    this.face.position.x = 0.12;
    this.face.scale.x = (w - 0.4) / (w - 0.12);
    this.hover = 0;
    this.hoverTarget = 0;
    this.disabled = false;
    this.home = new THREE.Vector3();
    this.phase = Math.random() * 6;
    this.visibleK = 0;
  }
}

/**
 * 一座断桥：句子 → 一排刻字木块，空格 → 缺口；四个选项木块悬浮在峡谷上方。
 * x0 = 桥起点（左岸崖边），长度 this.length。
 */
export class Bridge {
  constructor(theme, question, x0) {
    this.theme = theme;
    this.q = question;
    this.x0 = x0;
    this.group = new THREE.Group();
    this.tweens = [];
    this.time = 0;

    // ── 拆词 ──
    const segs = question.segments && question.segments.length ? question.segments : [question.before || '', question.after || ''];
    this.gapCount = segs.length - 1;
    this.optionParts = question.options.map((o) => (this.gapCount > 1 ? o.split(/\s*[;；]\s*/) : [o]));
    const tokens = [];
    segs.forEach((seg, i) => {
      String(seg).split(/\s+/).filter(Boolean).forEach((word) => tokens.push({ type: 'word', text: word }));
      if (i < segs.length - 1) tokens.push({ type: 'gap', gap: i });
    });
    // ── 布局 ──
    let x = x0 + 0.25;
    this.tokens = tokens.map((t) => {
      const w = t.type === 'word' ? widthFor(t.text) : Math.max(1.3, ...this.optionParts.map((p) => widthFor(p[t.gap] || p[0]))) + 0.15;
      const tok = { ...t, w, x: x + w / 2 };
      x += w + SPACING;
      return tok;
    });
    this.length = x - x0 + 0.15;
    this.x1 = x0 + this.length;
    this.gaps = this.tokens.filter((t) => t.type === 'gap');

    // ── 词块 ──
    this.blocks = [];
    const clueWords = new Set();
    (question.clues || []).forEach((c) => String(c).split(/\s+/).forEach((wd) => { const n = normWord(wd); if (n) clueWords.add(n); }));
    this.tokens.forEach((t, i) => {
      if (t.type !== 'word') return;
      const b = new WordBlock(t.text, t.w, theme, { tint: 0.94 + ((i * 37) % 10) / 60 });
      b.group.position.set(t.x, -BLOCK_H / 2, 0);
      b.group.visible = false;
      b.token = t;
      b.isClue = clueWords.has(normWord(t.text));
      t.block = b;
      this.group.add(b.group);
      this.blocks.push(b);
    });

    // ── 缺口占位（虚线框 + ?） ──
    this.ghosts = this.gaps.map((g, gi) => {
      const label = this.gapCount > 1 ? `?${gi + 1}` : '?';
      const tex = gapGhostTexture((g.w - 0.1) / (BLOCK_H - 0.04), label);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(g.w - 0.1, BLOCK_H - 0.04), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      m.position.set(g.x, -BLOCK_H / 2, BLOCK_D / 2);
      this.group.add(m);
      // 半透明幽灵块体
      const ghostBox = new THREE.Mesh(blockGeo(g.w - 0.06), new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0, depthWrite: false }));
      ghostBox.position.set(g.x, -BLOCK_H / 2, 0);
      this.group.add(ghostBox);
      g.ghost = m;
      g.ghostBox = ghostBox;
      g.filled = null;
      return m;
    });

    // ── 吊索与桥柱 ──
    this._buildRopes();

    // ── 选项 ──
    this.options = question.options.map((o, i) => {
      const text = this.gapCount > 1 ? this.optionParts[i].join(' … ') : o;
      const ob = new OptionBlock(i, text, theme);
      ob.group.visible = false;
      this.group.add(ob.group);
      return ob;
    });
    this._layoutOptions();
  }

  _buildRopes() {
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc9a27a, roughness: 0.9 });
    const postMat = new THREE.MeshStandardMaterial({ color: shade(this.theme.woodDark, 0.9), roughness: 0.8, map: woodGrainTexture() });
    this.ropeMats = [ropeMat, postMat];
    const z = -BLOCK_D / 2 - 0.05;
    const ax = this.x0 - 0.35, bx = this.x1 + 0.35;
    const postGeo = new THREE.CylinderGeometry(0.13, 0.16, 2.0, 10);
    const capGeo = new THREE.SphereGeometry(0.17, 12, 10);
    const posts = [];
    for (const px of [ax, bx]) {
      for (const pz of [z, BLOCK_D / 2 + 0.05]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(px, 0.7, pz);
        post.castShadow = true;
        const cap = new THREE.Mesh(capGeo, postMat);
        cap.position.y = 1.0;
        post.add(cap);
        this.group.add(post);
        posts.push(post);
      }
    }
    // 后侧扶手绳（下垂）
    const sag = Math.min(0.9, this.length * 0.05);
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      pts.push(new THREE.Vector3(ax + (bx - ax) * t, 1.55 - Math.sin(t * Math.PI) * sag, z));
    }
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.045, 6), ropeMat);
    rope.castShadow = true;
    this.group.add(rope);
    this.ropes = [rope];
    // 吊杆
    this.hangers = [];
    const hangGeo = new THREE.CylinderGeometry(0.02, 0.02, 1, 4);
    this.tokens.forEach((t) => {
      const tt = (t.x - ax) / (bx - ax);
      const top = 1.55 - Math.sin(tt * Math.PI) * sag;
      const h = new THREE.Mesh(hangGeo, ropeMat);
      h.scale.y = top;
      h.position.set(t.x, top / 2, z);
      this.group.add(h);
      this.hangers.push(h);
    });
    this.posts = posts;
  }

  _layoutOptions() {
    // 选项以桥面正中为轴：和桥一样居中，和桥面上下对齐，镜头构图也左右对称
    const center = (this.x0 + this.x1) / 2;
    const ws = this.options.map((o) => o.w);
    const total = ws.reduce((a, b) => a + b, 0) + 0.5 * (ws.length - 1);
    // 竖屏一行放一个选项，用足竖直空间；否则宽选项拆两行
    const portrait = window.innerWidth < window.innerHeight * 1.1;
    const rows = portrait && ws.length > 2
      ? ws.map((_, i) => [i])
      : total > 15 ? [[0, 1], [2, 3]] : [ws.map((_, i) => i)];
    this.optionRows = rows.length;
    const stacked = rows.length > 2;
    const pitch = stacked ? 1.12 : 1.35;
    const top = stacked ? -2.3 : -2.75;
    rows.forEach((row, ri) => {
      // 每一行各自居中：两行时长短不一也不会偏向一侧
      const rw = row.reduce((s, i) => s + ws[i], 0) + 0.5 * (row.length - 1);
      let x = center - rw / 2;
      row.forEach((i) => {
        const o = this.options[i];
        o.home.set(x + o.w / 2, top - ri * pitch, OPTION_Z);
        o.group.position.copy(o.home);
        x += o.w + 0.5;
      });
    });
    this.optionSpan = Math.max(...rows.map((row) => row.reduce((s, i) => s + ws[i], 0) + 0.5 * (row.length - 1)));
    this.optionCenter = center;
  }

  /** 镜头构图用的包围盒：按真实词块/缺口语木块与选项块的外沿计算 */
  frameBox() {
    let minX = this.x0 - 1.4, maxX = this.x1 + 1.4;
    let minY = -BLOCK_H / 2 - 0.2, maxY = 1.95;
    this.tokens.forEach((t) => {
      minX = Math.min(minX, t.x - t.w / 2);
      maxX = Math.max(maxX, t.x + t.w / 2);
    });
    this.options.forEach((o) => {
      minX = Math.min(minX, o.home.x - o.w / 2 - 0.1);
      maxX = Math.max(maxX, o.home.x + o.w / 2 + 0.1);
      minY = Math.min(minY, o.home.y - 0.55);
      maxY = Math.max(maxY, o.home.y + 0.55);
    });
    return { minX, maxX, minY, maxY };
  }

  /** 桥面木块逐个从天而降 */
  assemble(onLand) {
    const order = this.tokens.map((t, i) => ({ t, i }));
    order.forEach(({ t, i }) => {
      const delay = i * 0.085;
      if (t.type === 'word') {
        const b = t.block;
        const target = -BLOCK_H / 2;
        this.tween(delay, 0.55, (k) => {
          b.group.visible = true;
          b.group.position.y = target + (1 - ease.outBounce(k)) * 7;
          b.group.rotation.z = (1 - k) * (i % 2 ? 0.4 : -0.4);
        }, () => onLand && onLand(i, b.group.position));
      } else {
        this.tween(delay + 0.3, 0.4, (k) => {
          t.ghost.material.opacity = k;
          t.ghostBox.material.opacity = 0.16 * k;
        });
      }
    });
    const tEnd = order.length * 0.085 + 0.55;
    this.options.forEach((o, i) => {
      this.tween(tEnd + i * 0.09, 0.5, (k) => {
        o.group.visible = true;
        o.visibleK = k;
        const s = ease.outBack(k);
        o.group.scale.setScalar(Math.max(0.001, s));
        o.group.position.y = o.home.y - (1 - k) * 2;
      });
    });
    return (tEnd + 0.36 + 0.5) * 1000;
  }

  tween(delay, dur, fn, done) {
    this.tweens.push({ t: -delay, dur, fn, done });
  }

  pickOption(raycaster) {
    const meshes = this.options.filter((o) => o.group.visible && !o.disabled && !o.flying).map((o) => o.body);
    const hit = raycaster.intersectObjects(meshes, false)[0];
    if (!hit) return -1;
    return this.options.findIndex((o) => o.body === hit.object);
  }

  setHover(idx) {
    this.options.forEach((o, i) => (o.hoverTarget = i === idx && !o.disabled ? 1 : 0));
  }

  gapPos(gi = 0) {
    const g = this.gaps[gi];
    return new THREE.Vector3(this.group.position.x + g.x, -BLOCK_H / 2, 0);
  }

  /** 选中的选项飞向缺口。返回 Promise<填入的 WordBlock[]> */
  flyOption(idx, ok, fx) {
    const o = this.options[idx];
    o.flying = true;
    const start = o.group.position.clone();
    const fills = this.gaps.map((g, gi) => {
      const text = this.optionParts[idx][gi] ?? this.optionParts[idx][0];
      const fb = new WordBlock(text, g.w - 0.06, this.theme, { tint: ok ? 1.12 : 1.0 });
      fb.group.position.copy(start);
      fb.group.scale.setScalar(0.6);
      this.group.add(fb.group);
      return fb;
    });
    o.group.visible = false;
    return new Promise((resolve) => {
      fills.forEach((fb, gi) => {
        const g = this.gaps[gi];
        const end = new THREE.Vector3(g.x, -BLOCK_H / 2, 0);
        const ctrl = start.clone().lerp(end, 0.5);
        ctrl.y = Math.max(start.y, end.y) + 3.2;
        this.tween(gi * 0.08, 0.5, (k) => {
          const e = ease.inOut(k);
          const a = start.clone().lerp(ctrl, e), b = ctrl.clone().lerp(end, e);
          fb.group.position.copy(a.lerp(b, e));
          fb.group.rotation.x = (1 - e) * Math.PI * 2;
          fb.group.scale.setScalar(0.6 + 0.4 * e);
        }, () => {
          g.ghost.visible = false;
          g.ghostBox.visible = false;
          if (gi === fills.length - 1) resolve(fills);
        });
      });
    }).then((fs) => {
      if (ok) {
        fs.forEach((fb, gi) => {
          this.gaps[gi].filled = fb;
          fb.inner.scale.set(1.12, 0.8, 1.12);
          this.tween(0, 0.35, (k) => {
            const e = ease.outBack(k);
            fb.inner.scale.set(1.12 - 0.12 * e, 0.8 + 0.2 * e, 1.12 - 0.12 * e);
          });
        });
      }
      return fs;
    });
  }

  /** 错误的填块：晃动 → 碎裂 → 坠落。返回 Promise（碎块落水时 resolve） */
  breakFill(fills, fx) {
    return new Promise((resolve) => {
      fills.forEach((fb) => {
        this.tween(0, 0.45, (k) => {
          fb.group.rotation.z = Math.sin(k * 40) * 0.08 * (1 - k);
          fb.group.position.y = -BLOCK_H / 2 - k * 0.12;
        });
      });
      this.tween(0.45, 0.01, () => {}, () => {
        fills.forEach((fb) => {
          const wp = new THREE.Vector3();
          fb.group.getWorldPosition(wp);
          fx && fx.shatter(wp, fb.w, BLOCK_H, BLOCK_D, this.theme.wood);
          this.group.remove(fb.group);
          fb.dispose();
        });
        this.gaps.forEach((g) => { g.ghost.visible = true; g.ghostBox.visible = true; });
        resolve();
      });
    });
  }

  disableOption(idx) {
    const o = this.options[idx];
    o.disabled = true;
    o.flying = false;
    o.group.position.copy(o.home);
    o.group.rotation.set(0, 0, 0);
    o.group.visible = true;
    o.group.scale.setScalar(0.001);
    this.tween(0, 0.35, (k) => o.group.scale.setScalar(Math.max(0.001, 0.9 * k)));
  }

  /** 选对后：未选的选项沉入峡谷 */
  dropRemainingOptions(fx) {
    this.options.forEach((o, i) => {
      if (!o.group.visible) return;
      const start = o.group.position.clone();
      const spin = (i % 2 ? 1 : -1) * (1 + Math.random());
      this.tween(i * 0.06, 1.1, (k) => {
        o.group.position.set(start.x, start.y - k * k * 7, start.z + k * 0.5);
        o.group.rotation.z = spin * k;
        o.group.scale.setScalar(1 - k * 0.3);
      }, () => {
        o.group.visible = false;
        if (fx) fx.splash(new THREE.Vector3(this.group.position.x + start.x, -8.4, start.z));
      });
    });
  }

  /** 修好后整句从左到右亮起（读句节奏） */
  lightWave(color = 0xffd34d) {
    const all = this.tokens.map((t) => t.block || (t.type === 'gap' ? t.filled : null)).filter(Boolean);
    all.forEach((b, i) => {
      this.tween(i * 0.11, 0.7, (k) => b.setGlow(Math.sin(k * Math.PI) * 0.55, color));
    });
    return all.length * 110 + 700;
  }

  /** 线索词块发橙光；线索落在情景句里时（桥面没有线索词），让缺口也亮起来，别让玩家点了没有任何反馈 */
  highlightClues(on = true) {
    let any = false;
    this.blocks.forEach((b) => {
      if (b.isClue) { b.clueOn = on; any = true; }
    });
    this.hintGap = on && !any;
  }

  clueBlocks() {
    return this.blocks.filter((b) => b.isClue);
  }

  /** 角色在桥上的落脚点（各块中心 x） */
  stepPoints() {
    return this.tokens.map((t) => this.group.position.x + t.x);
  }

  standX() {
    // 停在第一个缺口前一块的中心；缺口在句首则停在崖边
    const first = this.tokens.findIndex((t) => t.type === 'gap');
    if (first <= 0) return this.x0 - 0.9;
    return this.tokens[first - 1].x + Math.min(0.2, this.tokens[first - 1].w * 0.2);
  }

  update(dt, cam) {
    this.time += dt;
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt;
      if (tw.t < 0) continue;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(k);
      if (k >= 1) {
        this.tweens.splice(i, 1);
        tw.done && tw.done();
      }
    }
    // 选项漂浮 + 悬停抬升
    this.options.forEach((o) => {
      if (!o.group.visible || o.flying || o.visibleK < 1) return;
      o.hover = THREE.MathUtils.damp(o.hover, o.hoverTarget, 12, dt);
      const bob = Math.sin(this.time * 1.8 + o.phase) * 0.08;
      o.group.position.y = o.home.y + bob + o.hover * 0.28 - (o.disabled ? 0 : 0);
      o.group.rotation.z = Math.sin(this.time * 1.3 + o.phase) * 0.03;
      o.group.rotation.x = -0.12 - o.hover * 0.1;
      const s = 1 + o.hover * 0.08;
      if (!o.disabled) o.group.scale.setScalar(s);
      o.mat.emissive.setHex(o.color).multiplyScalar(o.hover * 0.18);
      if (o.disabled) {
        o.mat.color.setHex(0x9a9a9a);
        o.stripeMat.color.setHex(0xb0b0b0);
        o.textMat.opacity = 0.35;
        o.badge.material.opacity = 0.35;
      }
    });
    // 线索块脉冲
    this.blocks.forEach((b) => {
      if (b.clueOn) b.setGlow(0.5 + Math.sin(this.time * 5) * 0.18, 0xff8a1f);
    });
    // 线索只在情景句里：让缺口木框发橙光（提示「答案要补的就是这里」）
    this.gaps.forEach((g) => {
      if (!g.ghost.visible) return;
      if (this.hintGap) {
        const k = 0.5 + Math.sin(this.time * 5) * 0.35;
        g.ghost.material.color.setRGB(1, 0.62 + k * 0.3, 0.1);
        g.ghostBox.material.color.setRGB(1, 0.55, 0.12);
      } else if (g.ghost.material.opacity > 0.99) {
        g.ghost.material.color.setScalar(0.85 + Math.sin(this.time * 4) * 0.15);
        g.ghostBox.material.color.setHex(0xbfe8ff);
      }
    });
  }

  dispose() {
    this.blocks.forEach((b) => b.dispose());
    this.options.forEach((o) => { o.dispose(); o.stripeMat.dispose(); });
    this.gaps.forEach((g) => { g.ghost.material.map.dispose(); g.ghost.material.dispose(); g.ghostBox.material.dispose(); if (g.filled) g.filled.dispose(); });
    this.ropes.forEach((r) => r.geometry.dispose());
    this.ropeMats.forEach((m) => m.dispose());
  }
}
