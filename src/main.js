import { Stage } from './world/stage.js';
import { THEMES } from './world/themes.js';
import { AudioEngine } from './audio/audio.js';
import { WORLDS, DEFAULT_QUESTIONS, SAMPLE_IMPORT_TEMPLATE, parseImportedQuestions } from './data/questions.js';

const STORAGE_KEY = 'grammar_bridge_v3';
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

const state = {
  questions: DEFAULT_QUESTIONS,
  imported: false,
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
    if (Array.isArray(s.questions) && s.questions.length) { state.questions = s.questions; state.imported = true; }
    Object.assign(state, { stars: s.stars || 0, progress: s.progress || {}, cleared: s.cleared || [], mistakes: s.mistakes || {}, muted: !!s.muted, worldIdx: s.worldIdx || 0 });
  } catch { /* 忽略损坏的存档 */ }
}
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      questions: state.imported ? state.questions : null,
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
function renderTitle() {
  const grid = $('world-grid');
  grid.innerHTML = '';
  WORLDS.forEach((w, i) => {
    const qs = worldQuestions(i);
    if (!qs.length) return;
    const t = THEMES[i];
    const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
    const done = Math.min(qs.length, state.progress[i] || 0);
    const card = document.createElement('button');
    card.className = 'world-card' + (i === state.worldIdx ? ' active' : '');
    card.innerHTML = `<div class="swatch" style="background:linear-gradient(${hex(t.skyTop)},${hex(t.skyHorizon)});--land:${hex(t.grass)}"></div>
      <div class="wn">${w.name}</div><div class="wp">${done} / ${qs.length}</div>${state.cleared.includes(i) ? '<span class="done">通关</span>' : ''}`;
    card.onclick = () => { audio.play('click'); state.worldIdx = i; renderTitle(); previewWorld(i); };
    grid.appendChild(card);
  });
  $('mistake-count').textContent = Object.keys(state.mistakes).length;
  $('btn-start').textContent = (state.progress[state.worldIdx] || 0) > 0 && !state.cleared.includes(state.worldIdx) ? '继续冒险' : '开始冒险';
}

function previewWorld(i) {
  if (stage.themeIdx !== i) stage.setWorld(i);
}

function show(id) { $(id).classList.remove('hidden'); }
function hide(id) { $(id).classList.add('hidden'); }

/* ───────── 游戏流程 ───────── */
function startWorld(i, { queue = null, mode = 'world' } = {}) {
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
  ['title', 'clear', 'mistakes', 'import'].forEach(hide);
  show('hud');
  show('coach');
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
  $('coach-tag').textContent = `#${q.num} · ${q.tag || '语法'}`;
  $('coach-msg').textContent = state.qi === 0 && state.mode === 'world' ? '读一读整句话，选一块木块补好断口（点选或按 1–4）' : '读句子，找断口，选木块';
  hide('coach-explain');
  $('btn-clue').disabled = false;
  await stage.presentQuestion(q);
  if (state.queue[state.qi] !== q) return;
  setBubble(q, false);
  state.locked = false;
}

/* 情景句气泡：按自身实测宽高 + UI 安全区定位，避免被 HUD 压住或跑出屏幕 */
function placeBubble() {
  const el = $('bubble');
  if (!el || el.classList.contains('hidden')) return;
  const vw = window.innerWidth;
  const w = el.offsetWidth, h = el.offsetHeight;
  if (!w || !h) return;
  const S = stage.safeArea();
  const pad = 12;
  const head = stage.owlHeadScreen();
  const anchorX = head ? head.x : vw - 140;
  const wantLeft = anchorX - w / 2;
  const wantTop = head ? head.y - h - 14 : S.top;
  const left = Math.min(Math.max(pad, vw - pad - w), Math.max(pad, wantLeft));
  const top = Math.min(Math.max(S.top, S.bottom - h), Math.max(S.top, wantTop));
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  el.style.setProperty('--tail-x', `${Math.round(Math.min(w - 18, Math.max(18, anchorX - left)))}px`);
  // 被安全区夹住、不再指向猫头鹰时收掉小尾巴，免得指错位置
  el.classList.toggle('docked', !head || Math.abs(wantLeft - left) > 6 || Math.abs(wantTop - top) > 6);
}

function setBubble(q, highlight) {
  if (!q.context) { hide('bubble'); return; }
  let html = escapeHtml(q.context);
  if (highlight) {
    (q.clues || []).forEach((c) => {
      const re = new RegExp(`(${String(c).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i');
      html = html.replace(re, '<mark>$1</mark>');
    });
  }
  $('bubble-text').innerHTML = html;
  show('bubble');
  placeBubble();
}

async function choose(idx) {
  const q = state.queue[state.qi];
  if (!q || state.locked || state.disabled.has(idx) || idx < 0 || idx >= q.options.length) return;
  state.locked = true;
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
    showExplain(q, idx, true);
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
    showExplain(q, idx, false);
    setBubble(q, true);
    state.locked = false;
  }
}

function sentenceHtml(q, idx) {
  const segs = q.segments && q.segments.length ? q.segments : [q.before || '', q.after || ''];
  const parts = segs.length > 2 ? q.options[idx].split(/\s*[;；]\s*/) : [q.options[idx]];
  return segs.map((s, i) => escapeHtml(s) + (i < segs.length - 1 ? ` <u>${escapeHtml(parts[i] ?? parts[0])}</u> ` : '')).join('');
}

function showExplain(q, idx, ok) {
  const el = $('coach-explain');
  const clues = (q.clues || []).map((c) => `<span class="chip">${escapeHtml(c)}</span>`).join('');
  el.className = 'explain' + (ok ? ' ok' : '');
  el.innerHTML = ok
    ? `<div class="head ok">修好了！ <span class="en">${sentenceHtml(q, idx)}</span></div>${escapeHtml(q.hint || '')}`
    : `<div class="head bad">这块木板撑不住：<span class="en">${escapeHtml(q.options[idx])}</span> ✗ · 看看发光的线索词 ${clues}</div>${escapeHtml(q.hint || '')}`;
  show('coach-explain');
  $('coach-msg').textContent = ok ? '小狐狸过桥啦' : '再选一块试试';
}

function revealClue() {
  const q = state.queue[state.qi];
  if (!q || state.locked) return;
  audio.play('whoop');
  stage.revealClues();
  setBubble(q, true);
  const clues = (q.clues || []).map((c) => `<span class="chip">${escapeHtml(c)}</span>`).join('');
  const el = $('coach-explain');
  el.className = 'explain';
  el.innerHTML = `<div class="head">线索词：${clues || '读全句找找看'}</div>考点：${escapeHtml(q.tag || '语法')} — 先别急着选，看看线索词和断口的关系。`;
  show('coach-explain');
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
  ['hud', 'coach', 'bubble', 'clear', 'mistakes', 'import'].forEach(hide);
  renderTitle();
  show('title');
}

/* ───────── 输入 ───────── */
function bindInput() {
  const canvas = $('game-canvas');
  let hoverIdx = -1;
  canvas.addEventListener('pointermove', (e) => {
    if (state.locked) { canvas.style.cursor = ''; return; }
    const i = stage.pick(e.clientX, e.clientY);
    const valid = i >= 0 && !state.disabled.has(i);
    if (valid && i !== hoverIdx) audio.play('hover');
    hoverIdx = valid ? i : -1;
    stage.hover(hoverIdx);
    canvas.style.cursor = valid ? 'pointer' : '';
  });
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (state.locked) return;
    const i = stage.pick(e.clientX, e.clientY);
    if (i >= 0) choose(i);
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    const map = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 };
    if (k in map && state.playing) choose(map[k]);
    else if (k === 'h' && state.playing) revealClue();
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
  $('btn-speak').onclick = () => {
    const q = state.queue[state.qi];
    if (q) audio.speak(stage.sentenceText(q, q.answer).replace(new RegExp(`\\b${q.options[q.answer].split(/\s*[;；]\s*/)[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`), 'blank'));
  };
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
  $('btn-import').onclick = () => { $('import-text').value = SAMPLE_IMPORT_TEMPLATE; $('import-error').textContent = ''; show('import'); };
  $('btn-import-go').onclick = () => {
    try {
      state.questions = parseImportedQuestions($('import-text').value).map((q, i) => ({ ...q, id: q.id || `imp${i + 1}` }));
      state.imported = true;
      state.progress = {}; state.cleared = []; state.mistakes = {};
      save();
      startWorld(0);
    } catch (err) {
      $('import-error').textContent = err.message;
    }
  };
  $('btn-import-reset').onclick = () => {
    state.questions = DEFAULT_QUESTIONS;
    state.imported = false;
    state.progress = {}; state.cleared = []; state.mistakes = {};
    save();
    hide('import');
    renderTitle();
  };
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
    startWorld(w);
  } else {
    openTitle();
  }
}
boot();
