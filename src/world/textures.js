import * as THREE from 'three';

export const WORD_FONT = '"Baloo 2", "Arial Rounded MT Bold", "Trebuchet MS", sans-serif';

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvasTex(w, h, draw, { srgb = true, repeat = null } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

export const css = (hex) => `#${new THREE.Color(hex).getHexString()}`;

export function shade(hex, k) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, THREE.MathUtils.clamp(hsl.l * k, 0, 1));
  return c.getHex();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const _cache = new Map();
function cached(key, fn) {
  if (!_cache.has(key)) _cache.set(key, fn());
  return _cache.get(key);
}

/** 木纹：竖向年轮条纹 + 细噪点。白底灰纹，由材质 color 着色。 */
export function woodGrainTexture() {
  return cached('wood', () =>
    canvasTex(512, 256, (ctx, w, h) => {
      const r = rng(7);
      ctx.fillStyle = '#f4f4f4';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const y = r() * h;
        const a = 0.04 + r() * 0.09;
        ctx.strokeStyle = `rgba(90,60,30,${a})`;
        ctx.lineWidth = 1 + r() * 3;
        ctx.beginPath();
        const amp = 2 + r() * 6;
        const f = 0.006 + r() * 0.02;
        const ph = r() * 6.28;
        for (let x = 0; x <= w; x += 8) {
          const yy = y + Math.sin(x * f + ph) * amp;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      // 木节
      for (let i = 0; i < 3; i++) {
        const x = r() * w, y = r() * h;
        for (let k = 4; k > 0; k--) {
          ctx.strokeStyle = `rgba(90,55,25,${0.05 * k})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(x, y, 4 + k * 5, 2 + k * 2.2, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      const img = ctx.getImageData(0, 0, w, h);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = (r() - 0.5) * 14;
        img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
      }
      ctx.putImageData(img, 0, 0);
    }, { repeat: [1, 1] }),
  );
}

/** 岩壁分层纹理（灰度），给悬崖柱子用：横向沉积层 + 斑驳。 */
export function rockStrataTexture() {
  return cached('rock', () =>
    canvasTex(256, 512, (ctx, w, h) => {
      const r = rng(11);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      let y = 0;
      while (y < h) {
        const bh = 10 + r() * 34;
        const v = 225 + Math.floor(r() * 30);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, w, bh);
        ctx.fillStyle = 'rgba(0,0,0,0.10)';
        ctx.fillRect(0, y + bh - 2, w, 2);
        y += bh;
      }
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.05})`;
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 2 + r() * 10, 1 + r() * 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }, { repeat: [3, 1] }),
  );
}

/** 柔和光点精灵（粒子/光晕） */
export function glowSprite() {
  return cached('glow', () =>
    canvasTex(128, 128, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.18)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    }),
  );
}

/** 蓬松云团精灵 */
export function puffSprite() {
  return cached('puff', () =>
    canvasTex(128, 128, (ctx, w) => {
      const r = rng(3);
      for (let i = 0; i < 9; i++) {
        const x = w / 2 + (r() - 0.5) * w * 0.4;
        const y = w / 2 + (r() - 0.5) * w * 0.3;
        const rad = w * (0.18 + r() * 0.14);
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }),
  );
}

/** 星形 Shape（金币星星 / 庆祝粒子） */
export function starShape(outer = 0.5, inner = 0.24, points = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const rr = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

const measureCanvas = document.createElement('canvas').getContext('2d');
export function measureWord(text, px = 100) {
  measureCanvas.font = `800 ${px}px ${WORD_FONT}`;
  return measureCanvas.measureText(text).width / px;
}

/**
 * 木块正面的「刻字」贴图：透明底，深色字 + 下沿高光 + 上沿暗影，像刻进木头里。
 * aspect = 平面宽/高，保证不拉伸。
 */
export function carvedTextTexture(text, aspect, { color = '#5a3416', size = 0.62, glow = null } = {}) {
  const H = 160;
  const W = Math.max(64, Math.min(4096, Math.round(H * aspect)));
  return canvasTex(W, H, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    let px = h * size;
    ctx.font = `800 ${px}px ${WORD_FONT}`;
    const maxW = w * 0.94;
    const tw = ctx.measureText(text).width;
    if (tw > maxW) {
      px *= maxW / tw;
      ctx.font = `800 ${px}px ${WORD_FONT}`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cx = w / 2, cy = h * 0.54;
    if (glow) {
      ctx.shadowColor = glow;
      ctx.shadowBlur = h * 0.18;
    }
    // 下沿高光（刻痕底部反光）
    ctx.fillStyle = 'rgba(255,248,230,0.85)';
    ctx.fillText(text, cx, cy + h * 0.025);
    ctx.shadowBlur = 0;
    // 主体
    ctx.fillStyle = color;
    ctx.fillText(text, cx, cy);
    // 上沿内阴影
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillText(text, cx, cy - h * 0.022);
    ctx.restore();
  });
}

/** 选项徽章（A/B/C/D 彩色圆章） */
export function badgeTexture(letter, color) {
  return cached(`badge-${letter}-${color}`, () =>
    canvasTex(128, 128, (ctx, w) => {
      const c = w / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.arc(c, c + 5, c * 0.86, 0, Math.PI * 2);
      ctx.fill();
      const g = ctx.createLinearGradient(0, 0, 0, w);
      g.addColorStop(0, css(shade(color, 1.18)));
      g.addColorStop(1, css(shade(color, 0.86)));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c, c, c * 0.84, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${w * 0.58}px ${WORD_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter, c, c + w * 0.05);
    }),
  );
}

/** 缺口处的虚线占位框 + 问号 */
export function gapGhostTexture(aspect, label = '?') {
  const H = 160;
  const W = Math.max(64, Math.round(H * aspect));
  return canvasTex(W, H, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(ctx, 6, 6, w - 12, h - 12, 26);
    ctx.fill();
    ctx.setLineDash([22, 14]);
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${h * 0.58}px ${WORD_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,80,160,0.45)';
    ctx.shadowBlur = 12;
    ctx.fillText(label, w / 2, h * 0.55);
  });
}

/** 狐狸的脸：大眼睛 + 高光 + 腮红，画在 UV 上（正脸 u=0.5） */
export function foxFaceTexture() {
  return cached('foxface', () =>
    canvasTex(1024, 512, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const eye = (x, y) => {
        ctx.fillStyle = '#2a1a14';
        ctx.beginPath();
        ctx.ellipse(x, y, 30, 40, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5a3a2a';
        ctx.beginPath();
        ctx.ellipse(x, y + 12, 20, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(x - 10, y - 16, 11, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + 11, y + 14, 5, 0, Math.PI * 2);
        ctx.fill();
      };
      eye(w * 0.5 - 92, h * 0.5);
      eye(w * 0.5 + 92, h * 0.5);
      ctx.fillStyle = 'rgba(255,120,120,0.55)';
      for (const dx of [-150, 150]) {
        ctx.beginPath();
        ctx.ellipse(w * 0.5 + dx, h * 0.5 + 62, 34, 18, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }),
  );
}
