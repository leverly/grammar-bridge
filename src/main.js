import { Stage } from './world/stage.js';
import { THEMES } from './world/themes.js';
import { AudioEngine } from './audio/audio.js';
import { WORLDS, DEFAULT_QUESTIONS } from './data/questions.js';

const STORAGE_KEY = 'grammar_bridge_v3';
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

const state = {
  questions: DEFAULT_QUESTIONS,
  stars: 0,
  progress: {},      // worldIdx -> 下一题序号
  cleared: [],
  mistakes: {},      // qid -> 错误次数
  muted: false,
  worldIdx: 0,
  queue: [],
  qi: 0,
  mode: 'world',     // world | review
  locked: true,
  combo: 1,
  maxCombo: 1,
  firstTry: 0,
  cracked: new Set(),
  triedWrong: false,
  disabled: new Set(),
  playing: false,
};

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!s) return;
    Object.assign(state, { stars: s.stars || 0, progress: s.progress || {}, cleared: s.cleared || [], mistakes: s.mistakes || {}, muted: !!s.muted, worldIdx: s.worldIdx || 0 });
    // 旧存档里可能停在一个尚未解锁的关：先落到最后一个已解锁的关，标题页背景也才对
    if (!worldUnlocked(state.worldIdx)) {
      const open = WORLDS.map((_, i) => i).filter(worldUnlocked);
      state.worldIdx = open.length ? open[open.length - 1] : 0;
    }
  } catch { /* 忽略损坏的存档 */ }
}
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      stars: state.stars, progress: state.progress, cleared: state.cleared, mistakes: state.mistakes, muted: state.muted, worldIdx: state.worldIdx,
    }));
  } catch { /* 存储已满时忽略 */ }
}

const worldQuestions = (w) => state.questions.filter((q) => q.world === w);
const qById = (id) => state.questions.find((q) => q.id === id);
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const audio = new AudioEngine();
let stage;

/* ───────── 标题页 ───────── */
/** 第 1 关默认开放；之后每关要先通关上一关 */
const worldUnlocked = (i) => i <= 0 || state.cleared.includes(i - 1) || state.cleared.includes(i);
const unlockHint = (i) => `先通关「${WORLDS[i - 1] ? WORLDS[i - 1].name : '上一关'}」才能解锁这一关`;
const LOCK_SVG = '<svg viewBox="0 0 24 24" class="lock-ico" aria-hidden="true"><rect x="5" y="10.6" width="14" height="10.4" rx="3"/><path d="M8.2 10.6V7.7a3.8 3.8 0 0 1 7.6 0v2.9"/></svg>';

function renderTitle() {
  const grid = $('world-grid');
  grid.innerHTML = '';
  // 存档里的选中关可能已失效（旧版本可以随便选），落回最后一个已解锁的关
  if (!worldUnlocked(state.worldIdx)) {
    const open = WORLDS.map((_, i) => i).filter(worldUnlocked);
    state.worldIdx = open.length ? open[open.length - 1] : 0;
  }
  WORLDS.forEach((w, i) => {
    const qs = worldQuestions(i);
    if (!qs.length) return;
    const t = THEMES[i];
    const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
    const done = Math.min(qs.length, state.progress[i] || 0);
    const locked = !worldUnlocked(i);
    const card = document.createElement('button');
    card.className = 'world-card' + (i === state.worldIdx ? ' active' : '') + (locked ? ' locked' : '');
    card.setAttribute('aria-label', locked ? `${w.name}（未解锁）` : w.name);
    card.innerHTML = `<div class="swatch" style="background:linear-gradient(${hex(t.skyTop)},${hex(t.skyHorizon)});--land:${hex(t.grass)}">${locked ? `<span class="lock-badge">${LOCK_SVG}</span>` : ''}</div>
      <div class="wn">${w.name}</div><div class="wp">${locked ? '未解锁' : `${done} / ${qs.length}`}</div>${locked ? '' : state.cleared.includes(i) ? '<span class="done">通关</span>' : ''}`;
    card.onclick = () => {
      audio.play('click');
      if (locked) { toast(unlockHint(i)); return; }
      state.worldIdx = i;
      renderTitle();
      previewWorld(i);
    };
    grid.appendChild(card);
  });
  $('mistake-count').textContent = Object.keys(state.mistakes).length;
  $('btn-start').textContent = (state.progress[state.worldIdx] || 0) > 0 && !state.cleared.includes(state.worldIdx) ? '继续冒险' : '开始冒险';
}

function previewWorld(i) {
  if (!worldUnlocked(i)) return;
  if (stage.themeIdx !== i) stage.setWorld(i);
}

function show(id) { $(id).classList.remove('hidden'); }
function hide(id) { $(id).classList.add('hidden'); }

/* ───────── 游戏流程 ───────── */
function startWorld(i, { queue = null, mode = 'world', force = false } = {}) {
  // 正常闯关必须先解锁；调试入口用 force: true 跳过
  if (!force && mode === 'world' && !worldUnlocked(i)) { toast(unlockHint(i)); return; }
  audio.unlock();
  state.worldIdx = i;
  state.mode = mode;
  const all = queue || worldQuestions(i);
  let start = 0;
  if (!queue) {
    start = state.cleared.includes(i) ? 0 : Math.min(state.progress[i] || 0, all.length - 1);
    if (state.cleared.includes(i)) state.progress[i] = 0;
  }
  state.queue = all;
  state.qi = start;
  state.combo = 1;
  state.maxCombo = 1;
  state.firstTry = 0;
  state.cracked = new Set();
  state.playing = true;
  ['title', 'clear', 'mistakes', 'reset'].forEach(hide);
  show('hud');
  hide('coach');
  stage.setWorld(i);
  audio.startMusic(i);
  save();
  nextQuestion();
}

async function nextQuestion() {
  const q = state.queue[state.qi];
  if (!q) return finishWorld();
  state.locked = true;
  state.triedWrong = false;
  state.disabled = new Set();
  updateHud();
  hide('bubble');
  hide('coach');
  $('btn-clue').disabled = true;
  await stage.presentQuestion(q);
  if (state.queue[state.qi] !== q) return;
  setBubble(q, false);
  state.locked = false;
  $('btn-clue').disabled = false;
}

/* 情景句气泡：贴着桥面。情景句在空格句之前 → 桥上方；之后 → 桥下方（尽量不压住选项） */
const BUBBLE_GAP = 10;

/** 情景句相对空格句的位置：before = 先出现，after = 后出现 */
function contextSide(q) {
  if (q.ctxSide) return q.ctxSide;              // 数据里可显式覆盖
  const ctx = q.context || '';
  const stem = `${q.before || ''} ${q.after || ''}`.trim();
  if (ctx.includes('?')) return 'before';      // 情景句是提问 → 在空格句之前
  if (stem.startsWith('—')) return 'before';   // 题干是应答 → 情景句在前面
  if (stem.includes('?')) return 'after';      // 题干是提问，情景句是回答 → 在后面
  return 'before';
}

/** 按可用宽度缩放字号，保证情景句一行放下、不换行 */
function fitBubbleText(el) {
  el.style.fontSize = '';                        // 回到 CSS 的基础字号
  const avail = Math.max(140, window.innerWidth - 20);
  let size = parseFloat(getComputedStyle(el).fontSize) || 24;
  for (let i = 0; i < 3 && el.offsetWidth > avail && size > 11; i++) {
    size = Math.max(11, size * avail / el.offsetWidth * 0.98);
    el.style.fontSize = `${size.toFixed(1)}px`;
  }
}

function placeBubble() {
  const el = $('bubble');
  if (!el || el.classList.contains('hidden')) return;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return;
  const hud = $('hud');
  const hudBottom = hud && !hud.classList.contains('hidden') ? hud.getBoundingClientRect().bottom : 0;
  const coach = $('coach');
  const coachTop = coach && !coach.classList.contains('hidden') ? coach.getBoundingClientRect().top : vh - 8;
  const minTop = Math.max(8, hudBottom + 8);
  const side = el.dataset.side === 'below' ? 'below' : 'above';
  const box = stage.layoutScreenBox();
  let anchored = !!(box && box.deck);
  let top = minTop;
  let cx = vw / 2;
  if (anchored) {
    cx = box.deck.cx;
    if (side === 'above') {
      top = box.deck.top - BUBBLE_GAP - h;                       // 桥面上方
    } else {
      top = box.deck.bottom + BUBBLE_GAP;                        // 先试：桥面下、选项上方
      if (box.option && top + h > box.option.top - 6) top = box.option.bottom + BUBBLE_GAP;
    }
  }
  // 解析卡弹出来时，下方实在没位置就回到 HUD 下沿（上下文仍然可见）
  if (anchored && top + h > coachTop - 8) {
    if (side === 'below') { top = minTop; anchored = false; }
    else top = Math.max(minTop, coachTop - 8 - h);
  }
  top = Math.min(Math.max(top, minTop), Math.max(minTop, vh - h - 8));
  // 左对齐到桥面句首，不再居中
  const left = Math.round(Math.max(10, Math.min(vw - w - 10, anchored ? box.deck.left : (vw - w) / 2)));
  el.style.left = `${left}px`;
  el.style.top = `${Math.round(top)}px`;
  el.classList.toggle('docked', !anchored);
  el.style.setProperty('--tail-x', `${Math.round(Math.min(w - 22, Math.max(22, cx - left)))}px`);
}

function setBubble(q, highlight) {
  if (!q.context) { hide('bubble'); return; }
  const el = $('bubble');
  el.dataset.side = contextSide(q) === 'after' ? 'below' : 'above';
  let html = escapeHtml(q.context);
  if (highlight) {
    (q.clues || []).forEach((c) => {
      const re = new RegExp(`(${String(c).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i');
      html = html.replace(re, '<mark>$1</mark>');
    });
  }
  $('bubble-text').innerHTML = html;
  show('bubble');
  fitBubbleText(el);
  placeBubble();
}

async function choose(idx) {
  const q = state.queue[state.qi];
  if (!q || state.locked || state.disabled.has(idx) || idx < 0 || idx >= q.options.length) return;
  state.locked = true;
  $('btn-clue').disabled = true;
  audio.play('click');
  stage.hover(-1);
  const correct = idx === q.answer;
  if (correct) {
    if (!state.triedWrong) {
      state.firstTry += 1;
      state.combo = Math.min(9, state.combo + 1);
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      if (state.mode === 'review') delete state.mistakes[q.id];
    }
    hide('coach');
    hide('bubble');
    if (state.mode === 'world') state.progress[state.worldIdx] = Math.max(state.progress[state.worldIdx] || 0, state.qi + 1);
    save();
    updateHud(true);
    await stage.answer(idx, true, state.combo);
    state.qi += 1;
    nextQuestion();
  } else {
    state.triedWrong = true;
    state.combo = 1;
    state.cracked.add(q.id);
    state.mistakes[q.id] = (state.mistakes[q.id] || 0) + 1;
    state.disabled.add(idx);
    save();
    updateHud();
    await stage.answer(idx, false);
    showExplain(q, idx);
    setBubble(q, true);
    state.locked = false;
    $('btn-clue').disabled = false;
  }
}

function sentenceHtml(q, idx) {
  const segs = q.segments && q.segments.length ? q.segments : [q.before || '', q.after || ''];
  const parts = segs.length > 2 ? q.options[idx].split(/\s*[;；]\s*/) : [q.options[idx]];
  return segs.map((s, i) => escapeHtml(s) + (i < segs.length - 1 ? ` <u>${escapeHtml(parts[i] ?? parts[0])}</u> ` : '')).join('');
}

/** 只有选错才弹出底部解析卡；平时底部不占位 */
function showExplain(q, idx) {
  const el = $('coach-explain');
  const clues = (q.clues || []).map((c) => `<span class="chip">${escapeHtml(c)}</span>`).join('');
  el.innerHTML = `<div class="ex-meta">#${q.num} · ${escapeHtml(q.tag || '语法')}</div>
    <div class="ex-head"><span class="ex-mark">✕</span><span class="ex-title">这块木板撑不住</span><span class="ex-wrong">${escapeHtml(q.options[idx])}</span></div>
    <div class="ex-clues"><span class="ex-label">线索词</span>${clues || '<span class="chip">读全句找找看</span>'}</div>
    <div class="ex-why">${escapeHtml(q.hint || '')}</div>`;
  show('coach');
}

/** 线索只点亮场景里的词块（不弹文字）；文字解析只在你选错时出现 */
function revealClue() {
  const q = state.queue[state.qi];
  if (!q || state.locked) return;
  audio.play('whoop');
  stage.revealClues();
  stage.owlCheer();
  setBubble(q, true);
}

function updateHud(pop = false) {
  const n = state.queue.length;
  const w = WORLDS[state.worldIdx];
  $('hud-world').textContent = state.mode === 'review' ? '裂纹桥重修' : w.name;
  $('hud-count').textContent = `第 ${Math.min(state.qi + 1, n)} / ${n} 座桥`;
  $('hud-bar').style.width = `${(state.qi / Math.max(1, n)) * 100}%`;
  $('hud-stars').textContent = state.stars;
  const c = $('hud-combo');
  c.classList.toggle('hidden', state.combo < 2);
  $('hud-combo-n').textContent = `x${state.combo}`;
  if (pop && state.combo >= 2) { c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
}

function finishWorld() {
  state.locked = true;
  state.playing = false;
  hide('bubble');
  hide('coach');
  const n = state.queue.length;
  const acc = n ? state.firstTry / n : 0;
  if (state.mode === 'world' && !state.cleared.includes(state.worldIdx)) state.cleared.push(state.worldIdx);
  save();
  stage.celebrate();
  audio.play('levelComplete');
  $('clear-title').textContent = state.mode === 'review' ? '裂纹桥全部加固！' : `${WORLDS[state.worldIdx].name} 通关！`;
  const starCount = acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : 1;
  const starSvg = (on) => `<svg viewBox="0 0 24 24" class="${on ? 'on' : ''}"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>`;
  $('clear-stars').innerHTML = [0, 1, 2].map((i) => starSvg(i < starCount)).join('');
  [0, 1, 2].forEach((i) => i < starCount && setTimeout(() => audio.play('star', { index: i }), 300 + i * 200));
  $('clear-acc').textContent = `${Math.round(acc * 100)}%`;
  $('clear-combo').textContent = state.maxCombo;
  $('clear-cracked').textContent = state.cracked.size;
  $('btn-reinforce').classList.toggle('hidden', state.cracked.size === 0);
  const nextIdx = (state.worldIdx + 1) % WORLDS.length;
  $('btn-next').textContent = state.mode === 'review' ? '回到地图' : `下一关：${WORLDS[nextIdx].name}`;
  setTimeout(() => show('clear'), 1400);
}

function renderMistakes() {
  const list = $('mistake-list');
  const ids = Object.keys(state.mistakes).filter(qById);
  list.innerHTML = ids.length
    ? ids.map((id) => {
        const q = qById(id);
        return `<div class="mistake"><span class="mt">错 ${state.mistakes[id]} 次</span><div class="ms">#${q.num} ${q.context ? `<small>${escapeHtml(q.context)}</small><br>` : ''}${sentenceHtml(q, q.answer)}</div><div class="mh">${escapeHtml(q.tag || '')} · ${escapeHtml(q.hint || '')}</div></div>`;
      }).join('')
    : '<div class="empty">还没有裂纹桥，继续保持！</div>';
  $('btn-review').disabled = !ids.length;
  $('btn-review').style.opacity = ids.length ? 1 : 0.5;
}

function openTitle() {
  state.playing = false;
  state.locked = true;
  ['hud', 'coach', 'bubble', 'clear', 'mistakes', 'reset'].forEach(hide);
  renderTitle();
  show('title');
}

/* ───────── 清空全部作答 ───────── */
function resetAll() {
  state.stars = 0;
  state.progress = {};
  state.cleared = [];
  state.mistakes = {};
  state.cracked = new Set();
  state.combo = 1;
  state.maxCombo = 1;
  state.firstTry = 0;
  state.worldIdx = 0;
  save();
  stage.setWorld(0);
  openTitle();
  toast('进度已清空，从第 1 关重新出发');
}

let toastTimer = 0;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  show('toast');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => hide('toast'), 2400);
}

/* ───────── 输入 ───────── */
function bindInput() {
  const canvas = $('game-canvas');
  let hoverIdx = -1;
  canvas.addEventListener('pointermove', (e) => {
    if (state.locked) { canvas.style.cursor = ''; stage.setOwlHover(false); return; }
    const i = stage.pick(e.clientX, e.clientY);
    const valid = i >= 0 && !state.disabled.has(i);
    if (valid && i !== hoverIdx) audio.play('hover');
    hoverIdx = valid ? i : -1;
    stage.hover(hoverIdx);
    // 猫头鹰也能点：鼠标移上去给个手型和轻微放大
    const onOwl = !valid && stage.pickOwl(e.clientX, e.clientY);
    stage.setOwlHover(onOwl);
    canvas.style.cursor = valid || onOwl ? 'pointer' : '';
  });
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (state.locked) return;
    const i = stage.pick(e.clientX, e.clientY);
    if (i >= 0) { choose(i); return; }
    if (stage.pickOwl(e.clientX, e.clientY)) revealClue();
  });
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    const map = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 };
    if (k in map && state.playing) choose(map[k]);
    else if (k === 'h' && state.playing) revealClue();
  });
  // 旋屏/改窗口后重新贴合字号和位置
  window.addEventListener('resize', () => {
    const el = $('bubble');
    if (!el || el.classList.contains('hidden')) return;
    fitBubbleText(el);
    placeBubble();
  });
  $('btn-start').onclick = () => { audio.play('click'); startWorld(state.worldIdx); };
  $('btn-menu').onclick = () => { audio.play('click'); openTitle(); };
  $('btn-mute').onclick = () => {
    state.muted = !state.muted;
    audio.setMuted(state.muted);
    $('btn-mute').classList.toggle('muted', state.muted);
    save();
  };
  $('btn-clue').onclick = revealClue;
  $('btn-next').onclick = () => {
    audio.play('click');
    if (state.mode === 'review') return openTitle();
    startWorld((state.worldIdx + 1) % WORLDS.length);
  };
  $('btn-reinforce').onclick = () => {
    const qs = [...state.cracked].map(qById).filter(Boolean);
    startWorld(state.worldIdx, { queue: qs, mode: 'review' });
  };
  $('btn-mistakes').onclick = () => { audio.play('click'); renderMistakes(); show('mistakes'); };
  $('btn-review').onclick = () => {
    const qs = Object.keys(state.mistakes).map(qById).filter(Boolean);
    if (qs.length) startWorld(qs[0].world, { queue: qs, mode: 'review' });
  };
  $('btn-reset').onclick = () => { audio.play('click'); show('reset'); };
  $('btn-reset-cancel').onclick = () => { audio.play('click'); hide('reset'); };
  $('btn-reset-go').onclick = () => { audio.play('click'); resetAll(); };
  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => hide(b.dataset.close)));
}

/* ───────── 启动 ───────── */
async function boot() {
  load();
  try { await document.fonts.load('800 100px "Baloo 2"'); } catch { /* 字体失败则用回退字体 */ }
  stage = new Stage($('game-canvas'), audio);
  audio.setMuted(state.muted);
  $('btn-mute').classList.toggle('muted', state.muted);
  stage.onStar = () => {
    state.stars += 1;
    $('hud-stars').textContent = state.stars;
    const chip = $('hud-stars').parentElement;
    chip.classList.remove('pop'); void chip.offsetWidth; chip.classList.add('pop');
    save();
  };
  stage.onFrame = placeBubble;
  bindInput();
  stage.setWorld(state.worldIdx);
  setTimeout(() => $('loading').classList.add('gone'), 200);
  window.__gb = { stage, state, choose, startWorld, revealClue };

  // 调试入口：?w=0&q=7 直接跳到第 7 题
  if (params.has('q') || params.has('w')) {
    const w = +(params.get('w') || 0);
    const qs = worldQuestions(w);
    const n = +(params.get('q') || qs[0].num);
    state.progress[w] = Math.max(0, qs.findIndex((q) => q.num === n));
    state.cleared = state.cleared.filter((x) => x !== w);
    startWorld(w, { force: true });
  } else {
    openTitle();
  }
}
boot();
