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
  medals: {},        // worldIdx -> 最好星级（1-3）
  mistakes: {},      // qid -> 错误次数
  muted: false,
  worldIdx: 0,
  queue: [],
  qi: 0,
  mode: 'world',     // world | review
  locked: true,
  combo: 0,
  maxCombo: 0,
  firstTry: 0,
  cracked: new Set(),
  triedWrong: false,
  disabled: new Set(),
  playing: false,
  lastResult: null,  // 最近一次通关结算，供仪式页使用
};

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!s) return;
    Object.assign(state, { stars: s.stars || 0, progress: s.progress || {}, cleared: s.cleared || [], medals: s.medals || {}, mistakes: s.mistakes || {}, muted: !!s.muted, worldIdx: s.worldIdx || 0 });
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
      stars: state.stars, progress: state.progress, cleared: state.cleared, medals: state.medals, mistakes: state.mistakes, muted: state.muted, worldIdx: state.worldIdx,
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

const NODE_STAR = '<svg viewBox="0 0 24 24" class="node-star" aria-hidden="true"><path d="M12 2.8l2.8 5.7 6.3.9-4.6 4.4 1.1 6.2L12 17l-5.6 3 1.1-6.2-4.6-4.4 6.3-.9z"/></svg>';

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
    const locked = !worldUnlocked(i);
    const cleared = state.cleared.includes(i);
    const medal = state.medals[i] || 0;
    const face = locked
      ? LOCK_SVG.replace('class="lock-ico"', 'class="node-lock"')
      : medal
        ? `<span class="node-star-wrap">${NODE_STAR}<i class="node-medal-num">${medal}</i></span>`
        : `<span class="node-face">${i + 1}</span>`;
    const node = document.createElement('button');
    node.className = 'route-node' + (i === state.worldIdx ? ' active' : '') + (locked ? ' locked' : '') + (cleared ? ' cleared' : '');
    node.setAttribute('aria-label', locked ? `${w.name}（未解锁）` : `${w.name}${cleared ? '，已通关' : ''}`);
    node.innerHTML = `<span class="node-disc" style="background:linear-gradient(${hex(t.skyTop)},${hex(t.skyHorizon)});--land:${hex(t.grass)}">${face}</span>
      <span class="node-name">${w.name}</span>`;
    node.onclick = () => {
      audio.play('click');
      if (locked) { toast(unlockHint(i)); return; }
      state.worldIdx = i;
      renderTitle();
      previewWorld(i);
    };
    grid.appendChild(node);
  });
  $('mistake-count').textContent = Object.keys(state.mistakes).length;
  const resume = (state.progress[state.worldIdx] || 0) > 0 && !state.cleared.includes(state.worldIdx);
  $('btn-start-label').textContent = resume ? '继续冒险' : '开始冒险';
}

function previewWorld(i) {
  if (!worldUnlocked(i)) return;
  if (stage.themeIdx !== i) stage.setWorld(i);
  stage.titlePose();
}

function show(id) { const el = typeof id === 'string' ? $(id) : id; el.classList.remove('hidden'); }
function hide(id) { const el = typeof id === 'string' ? $(id) : id; el.classList.add('hidden'); }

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
  state.combo = 0;
  state.maxCombo = 0;
  state.firstTry = 0;
  state.cracked = new Set();
  state.playing = true;
  state.lastResult = null;
  ['title', 'clear', 'mistakes', 'reset', 'praise'].forEach(hide);
  // 重置通关仪式，下一次结算从统计页开始
  $('clear-stage').classList.remove('out');
  $('clear').classList.remove('ceremony-mode');
  hide('ceremony');
  hide('unlock-card');
  hide('btn-ceremony-next');
  clearCeremonyTimers();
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
  let left = Math.round(Math.max(10, Math.min(vw - w - 10, anchored ? box.deck.left : (vw - w) / 2)));
  // 猫头鹰博士就站在桥头，窄屏上气泡会盖住它：先往上让，让不开就整体右移
  const owl = stage.owlScreenRect();
  if (owl) {
    const overlap = left < owl.right + 8 && left + w > owl.left - 8 && top < owl.bottom && top + h > owl.top - 8;
    if (overlap) {
      const up = Math.round(owl.top - BUBBLE_GAP - h);
      if (up >= minTop) top = up;
      else {
        const right = Math.round(Math.min(vw - w - 10, owl.right + BUBBLE_GAP));
        if (right > left) left = right;
        else top = Math.max(minTop, Math.round(owl.top - BUBBLE_GAP - h));
      }
      top = Math.min(Math.max(top, minTop), Math.max(minTop, vh - h - 8));
    }
  }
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

/* 正向鼓励：答对时给一句短反馈，连击越高越有仪式感 */
const PRAISE_MAIN = ['漂亮！', '答对啦！', '稳！', '真棒！', '就是它！', '严丝合缝！', '这一板漂亮！', '语法小能手！'];
const PRAISE_SUB = ['桥又稳了一点', '狐狸偷偷给你点赞', '猫头鹰推了推眼镜', '句子更完整了', '断口补上了', '听，木头卡紧的声音'];
let praiseTimer = 0;
let praiseHideTimer = 0;
let lastPraiseIdx = -1;

function sayPraise(main, sub = '') {
  const el = $('praise');
  $('praise-main').textContent = main;
  const subEl = $('praise-sub');
  subEl.textContent = sub;
  subEl.classList.toggle('hidden', !sub);
  el.classList.remove('hidden', 'on');
  void el.offsetWidth;
  el.classList.add('on');
  clearTimeout(praiseTimer);
  clearTimeout(praiseHideTimer);
  praiseTimer = setTimeout(() => {
    el.classList.remove('on');
    praiseHideTimer = setTimeout(() => hide('praise'), 220);
  }, 1150);
}

function praiseAnswer() {
  if (state.triedWrong) return sayPraise('补上了！', '这块木板终于稳稳卡住');
  const c = state.combo;
  if (c >= 9) return sayPraise('满格连击！', '桥梁大师就是你');
  if (c >= 8) return sayPraise('8 连击！', '猫头鹰起立鼓掌');
  if (c >= 5) return sayPraise('5 连击！', '越修越顺');
  if (c >= 3) return sayPraise('3 连击！', '手感来了');
  let i = Math.floor(Math.random() * PRAISE_MAIN.length);
  if (PRAISE_MAIN.length > 1 && i === lastPraiseIdx) i = (i + 1) % PRAISE_MAIN.length;
  lastPraiseIdx = i;
  sayPraise(PRAISE_MAIN[i], PRAISE_SUB[(i + state.firstTry) % PRAISE_SUB.length]);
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
    praiseAnswer();
    await stage.answer(idx, true, state.combo);
    state.qi += 1;
    nextQuestion();
  } else {
    state.triedWrong = true;
    state.combo = 0;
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
    <div class="ex-why">${escapeHtml(q.hint || '')}</div>
    <div class="ex-cheer">线索词已经亮起来了，再试一次。</div>`;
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
  hide('praise');
  const n = state.queue.length;
  const acc = n ? state.firstTry / n : 0;
  const starCount = acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : 1;
  const worldIdx = state.worldIdx;
  const prevMedal = state.medals[worldIdx] || 0;
  const isRecord = state.mode === 'world' && starCount > prevMedal;
  if (state.mode === 'world') {
    if (!state.cleared.includes(worldIdx)) state.cleared.push(worldIdx);
    if (isRecord) state.medals[worldIdx] = starCount;
  }
  const nextIdx = worldIdx + 1;
  const hasNext = state.mode === 'world' && nextIdx < WORLDS.length;
  const nextWasLocked = hasNext && !state.cleared.includes(nextIdx);
  state.lastResult = { worldIdx, stars: starCount, acc, maxCombo: state.maxCombo, cracked: state.cracked.size, isRecord, prevMedal, nextIdx, hasNext, nextWasLocked };
  save();

  // 下一次结算从统计页开始
  $('clear-stage').classList.remove('out');
  show('clear-stage');
  $('clear').classList.remove('ceremony-mode');
  hide('ceremony');
  hide('unlock-card');
  hide('btn-ceremony-next');
  clearCeremonyTimers();

  stage.celebrate();
  audio.play('levelComplete');
  $('clear-title').textContent = state.mode === 'review' ? '裂纹桥全部加固！' : `${WORLDS[worldIdx].name} 通关！`;
  const starSvg = (on) => `<svg viewBox="0 0 24 24" class="${on ? 'on' : ''}"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>`;
  $('clear-stars').innerHTML = [0, 1, 2].map((i) => starSvg(i < starCount)).join('');
  [0, 1, 2].forEach((i) => i < starCount && setTimeout(() => audio.play('star', { index: i }), 300 + i * 200));
  $('clear-acc').textContent = `${Math.round(acc * 100)}%`;
  $('clear-combo').textContent = state.maxCombo;
  $('clear-cracked').textContent = state.cracked.size;
  $('btn-reinforce').classList.toggle('hidden', state.cracked.size === 0);
  $('btn-next').textContent = state.mode === 'review'
    ? '回到地图'
    : hasNext
      ? (isRecord ? '领取桥梁勋章' : '查看桥梁勋章')
      : '领取终极勋章';
  setTimeout(() => show('clear'), 1400);
}

/* ───────── 通关仪式：授勋 → 解锁下一关 ───────── */
let ceremonyTimers = [];
const TIER_NAMES = { 1: '铜桥勋章', 2: '银桥勋章', 3: '金桥勋章' };

function clearCeremonyTimers() {
  ceremonyTimers.forEach(clearTimeout);
  ceremonyTimers = [];
}
function ceremonyLater(fn, ms) {
  ceremonyTimers.push(setTimeout(fn, ms));
}

function startCeremony() {
  const r = state.lastResult;
  if (!r || state.mode !== 'world') return;
  if (!$('ceremony').classList.contains('hidden')) return;
  const w = WORLDS[r.worldIdx];
  // 勋章展示历史最好成绩；低于纪录的重玩不降级
  const bestStars = Math.max(r.stars, r.prevMedal || 0);
  const tier = bestStars >= 3 ? 'gold' : bestStars >= 2 ? 'silver' : 'bronze';
  const tierName = TIER_NAMES[bestStars];
  $('clear-stage').classList.add('out');
  ceremonyLater(() => hide('clear-stage'), 340);
  $('clear').classList.add('ceremony-mode');
  const mw = $('medal-wrap');
  mw.classList.remove('tier-gold', 'tier-silver', 'tier-bronze');
  mw.classList.add(`tier-${tier}`);
  $('cer-kicker').textContent = r.prevMedal > 0 ? (r.isRecord ? '刷新纪录' : '再次修通') : '获得';
  $('cer-honor').textContent = w.honor || `${w.name}修桥师`;
  $('cer-medal').textContent = r.isRecord ? `${tierName} · ${r.stars} 星通关` : `${tierName} · 最高 ${bestStars} 星`;
  $('cer-desc').textContent = r.stars >= 3
    ? `一次修好 ${Math.round(r.acc * 100)}%，这条桥经得起任何风雨。`
    : r.stars >= 2
      ? `稳扎稳打，${Math.round(r.acc * 100)}% 的桥一次就搭好。`
      : '桥修通了！每一次尝试，都让木板更稳一点。';
  const medalChip = r.isRecord
    ? `<span class="cer-chip new"><b>+1</b> 枚${tierName}</span>`
    : `<span class="cer-chip"><b>${r.stars}</b> 星 · 最高勋章已保留</span>`;
  $('cer-chips').innerHTML = `${medalChip}<span class="cer-chip">最高连击 <b>x${r.maxCombo}</b></span><span class="cer-chip">星星总数 <b>${state.stars}</b></span>`;
  show('ceremony');
  audio.duckMusic(3.2);
  audio.play('fanfare');
  ceremonyLater(() => [0, 1, 2].forEach((i) => i < r.stars && audio.play('star', { index: i })), 280);
  ceremonyLater(() => audio.play('chime'), 1050);
  ceremonyLater(revealUnlock, 1250);
  stage.celebrate();
}

function revealUnlock() {
  const r = state.lastResult;
  if (!r) return;
  const card = $('unlock-card');
  card.classList.remove('hidden', 'final');
  const swatch = $('unlock-swatch');
  const btn = $('btn-ceremony-next');
  if (r.hasNext) {
    const n = r.nextIdx;
    const t = THEMES[n];
    const hex = (v) => `#${v.toString(16).padStart(6, '0')}`;
    swatch.style.cssText = `--land:${hex(t.grass)};background:linear-gradient(${hex(t.skyTop)},${hex(t.skyHorizon)})`;
    $('unlock-label').textContent = r.nextWasLocked ? '新关卡已解锁' : '下一关已开放';
    $('unlock-name').textContent = WORLDS[n].name;
    $('unlock-topic').textContent = WORLDS[n].topic || WORLDS[n].subtitle;
    btn.textContent = `进入 ${WORLDS[n].name}`;
  } else {
    card.classList.add('final');
    swatch.style.cssText = 'background:linear-gradient(135deg,#ffd35c,#7ce0c3 45%,#8fb8ff 70%,#ff9ecb)';
    $('unlock-label').textContent = '全部桥梁点亮';
    $('unlock-name').textContent = '彩虹桥 · 全线贯通';
    $('unlock-topic').textContent = '100 道题全部完成';
    btn.textContent = '回到桥梁地图';
  }
  show(btn);
  audio.play('unlock');
  stage.celebrate();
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
  clearCeremonyTimers();
  ['hud', 'coach', 'bubble', 'clear', 'mistakes', 'reset', 'praise'].forEach(hide);
  renderTitle();
  stage.setWorld(state.worldIdx);
  stage.titlePose();
  show('title');
}

/* ───────── 清空全部作答 ───────── */
function resetAll() {
  state.stars = 0;
  state.progress = {};
  state.cleared = [];
  state.medals = {};
  state.mistakes = {};
  state.cracked = new Set();
  state.combo = 0;
  state.maxCombo = 0;
  state.firstTry = 0;
  state.worldIdx = 0;
  state.lastResult = null;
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
    if (!$('title').classList.contains('hidden')) stage.titlePose();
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
    startCeremony();
  };
  $('btn-ceremony-next').onclick = () => {
    audio.play('click');
    const r = state.lastResult;
    if (!r) return openTitle();
    if (r.hasNext) startWorld(r.nextIdx);
    else openTitle();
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
