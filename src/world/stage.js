import * as THREE from 'three';
import { Renderer } from './renderer.js';
import { THEMES } from './themes.js';
import { Environment, buildIsland } from './environment.js';
import { Hero } from './hero.js';
import { Bridge, BLOCK_H, BLOCK_D, OPTION_Z, OPTION_D } from './bridge.js';
import { Fx } from './fx.js';

const damp = THREE.MathUtils.damp;
const ISLAND_W = 10;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 猫头鹰老师：站在对岸，说出情景对话 */
function buildOwl() {
  const g = new THREE.Group();
  const mBody = new THREE.MeshPhysicalMaterial({ color: 0x8a6bd6, roughness: 0.6, sheen: 0.7, sheenColor: new THREE.Color(0xd9ccff) });
  const mBelly = new THREE.MeshPhysicalMaterial({ color: 0xfff0dc, roughness: 0.7, sheen: 0.5 });
  const mWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
  const mEye = new THREE.MeshStandardMaterial({ color: 0x1b1210, roughness: 0.12 });
  const mBeak = new THREE.MeshStandardMaterial({ color: 0xffa326, roughness: 0.4 });
  const mStump = new THREE.MeshStandardMaterial({ color: 0x9a6a44, roughness: 0.8 });
  const mGlass = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.3, metalness: 0.4 });
  const add = (geo, mat, x, y, z, sx = 1, sy = sx, sz = sx, parent = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  add(new THREE.CylinderGeometry(0.42, 0.5, 0.5, 18), mStump, 0, 0.25, 0);
  const body = new THREE.Group();
  body.position.y = 0.5;
  g.add(body);
  add(new THREE.SphereGeometry(0.45, 32, 24), mBody, 0, 0.45, 0, 1, 1.1, 0.95, body);
  add(new THREE.SphereGeometry(0.33, 28, 20), mBelly, 0, 0.36, 0.17, 1, 1.05, 0.7, body);
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.17, 24, 18), mWhite, s * 0.17, 0.66, 0.33, 1, 1, 0.5, body);
    add(new THREE.SphereGeometry(0.085, 16, 12), mEye, s * 0.17, 0.66, 0.41, 1, 1, 0.5, body);
    add(new THREE.SphereGeometry(0.03, 8, 6), mWhite, s * 0.17 - 0.03, 0.7, 0.45, 1, 1, 1, body);
    add(new THREE.TorusGeometry(0.18, 0.018, 8, 24), mGlass, s * 0.17, 0.66, 0.4, 1, 1, 1, body);
    const tuft = add(new THREE.ConeGeometry(0.09, 0.26, 6), mBody, s * 0.27, 0.92, 0, 1, 1, 1, body);
    tuft.rotation.z = -s * 0.5;
    const wing = add(new THREE.SphereGeometry(0.2, 18, 14), mBody, s * 0.42, 0.36, 0, 0.45, 1, 0.8, body);
    wing.rotation.z = s * 0.25;
  }
  add(new THREE.ConeGeometry(0.06, 0.14, 8), mBeak, 0, 0.55, 0.43, 1, 1, 1, body).rotation.x = Math.PI * 0.6;
  // 学士帽
  add(new THREE.BoxGeometry(0.5, 0.05, 0.5), mGlass, 0, 0.96, 0, 1, 1, 1, body).rotation.y = 0.3;
  add(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 12), mGlass, 0, 0.9, 0, 1, 1, 1, body);
  g.userData.body = body;
  return g;
}

/** 猫头鹰博士头顶的小灯泡：表示「点我可以提示」 */
function makeOwlHintSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  // 光晕
  const halo = ctx.createRadialGradient(64, 62, 6, 64, 62, 56);
  halo.addColorStop(0, 'rgba(255,226,120,.55)');
  halo.addColorStop(0.6, 'rgba(255,206,80,.22)');
  halo.addColorStop(1, 'rgba(255,196,60,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(64, 62, 56, 0, Math.PI * 2);
  ctx.fill();
  // 光芒
  ctx.strokeStyle = 'rgba(255,214,90,.95)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (const a of [-2.42, -1.57, -0.72]) {
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 30, 60 + Math.sin(a) * 30);
    ctx.lineTo(64 + Math.cos(a) * 42, 60 + Math.sin(a) * 42);
    ctx.stroke();
  }
  // 灯泡玻璃
  const glass = ctx.createLinearGradient(40, 34, 88, 84);
  glass.addColorStop(0, '#fffdf0');
  glass.addColorStop(0.55, '#ffe07a');
  glass.addColorStop(1, '#ffb52e');
  ctx.fillStyle = glass;
  ctx.strokeStyle = '#a9640c';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(64, 58, 27, Math.PI * 0.86, Math.PI * 0.14, false);
  ctx.lineTo(79, 88);
  ctx.lineTo(49, 88);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 灯丝 + 高光
  ctx.strokeStyle = 'rgba(168,96,8,.75)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(57, 68);
  ctx.lineTo(57, 78);
  ctx.moveTo(71, 68);
  ctx.lineTo(71, 78);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.beginPath();
  ctx.ellipse(55, 48, 7, 10, -0.5, 0, Math.PI * 2);
  ctx.fill();
  // 灯座
  ctx.fillStyle = '#c98a1c';
  ctx.strokeStyle = '#7d4d08';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(50, 88, 28, 12, 4);
  ctx.fill();
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  s.scale.set(0.9, 0.9, 1);
  s.renderOrder = 6;
  return s;
}

export class Stage {
  constructor(canvas, audio) {
    this.audio = audio;
    this.R = new Renderer(canvas);
    this.scene = this.R.scene;
    this.camera = this.R.camera;
    this.hero = new Hero();
    this.scene.add(this.hero.root);
    this.fx = new Fx(this.scene);
    this.owl = buildOwl();
    this.owlHint = makeOwlHintSprite();
    this.owlHint.position.set(0, 1.55, 0);
    this.owl.add(this.owlHint);
    this.scene.add(this.owl);
    this.islands = [];
    this.bridges = [];
    this.bridge = null;
    this.env = null;
    this.themeIdx = -1;
    this.heroX = -6;
    this.heroTargetX = null;
    this.heroSpeed = 0;
    this.heroAir = 0;
    this.camMode = 'follow';
    this.camPos = new THREE.Vector3(0, 3, 14);
    this.camLook = new THREE.Vector3(0, 0, 0);
    this.shake = 0;
    this.faceCam = 0;
    this.clueArcs = [];
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.probe = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    this.clock = new THREE.Clock();
    this.owlHop = 0;
    this.owlHover = 0;
    this.owlHoverTarget = 0;
    this.onFrame = null;
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  get theme() {
    return THEMES[this.themeIdx];
  }

  setWorld(idx) {
    if (this.env) this.env.dispose();
    this.islands.forEach((i) => { this.scene.remove(i.mesh); i.mesh.userData.dispose(); });
    this.bridges.forEach((b) => { this.scene.remove(b.group); b.dispose(); });
    this.clearClues();
    this.fx.clearStars();
    this.islands = [];
    this.bridges = [];
    this.bridge = null;
    this.themeIdx = idx;
    const theme = THEMES[idx];
    this.R.applyTheme(theme);
    this.env = new Environment(this.scene, theme);
    this._addIsland(-16, 0);
    this.heroX = -5;
    this.heroTargetX = null;
    this.hero.setPose('idle');
    this.owl.visible = false;
    this.setOwlHover(false);
    this.owlHover = 0;
    this.owl.scale.setScalar(1);
    this.camMode = 'follow';
    this._snapCamera();
  }

  /** 首页海报机位：让小狐狸站到崖边，左侧留白给标题，桥下浮几颗星 */
  titlePose() {
    this.heroX = -1.25;
    this.heroTargetX = null;
    this.heroAir = 0;
    this.heroAirborne = false;
    this.hero.setPose('idle');
    this.faceCam = 1;
    this.camMode = 'title';
    this.owl.visible = false;
    this.setOwlHover(false);
    this.fx.clearStars();
    [[0.35, 1.55, -0.9], [1.15, 1.95, -1.3], [-2.7, 1.35, 0.2]].forEach(([x, y, z]) => {
      this.fx.spawnStar(new THREE.Vector3(x, y, z), 0.3);
    });
    this._snapCamera();
  }

  _addIsland(x0, x1) {
    const mesh = buildIsland(this.theme, x0, x1, Math.floor(x0 * 13 + 1000 + this.themeIdx * 77), { floating: !!this.theme.cloudSea });
    this.scene.add(mesh);
    this.islands.push({ mesh, x0, x1 });
    this.islandEnd = x1;
  }

  _gc() {
    const cutoff = this.heroX - 45;
    this.islands = this.islands.filter((i) => {
      if (i.x1 < cutoff) { this.scene.remove(i.mesh); i.mesh.userData.dispose(); return false; }
      return true;
    });
    this.bridges = this.bridges.filter((b) => {
      if (b !== this.bridge && b.x1 < cutoff) { this.scene.remove(b.group); b.dispose(); return false; }
      return true;
    });
  }

  /** 搭好下一座断桥，角色走到缺口前。选项出现时 resolve。 */
  async presentQuestion(q) {
    this._gc();
    this.clearClues();
    const bridge = new Bridge(this.theme, q, this.islandEnd);
    this.scene.add(bridge.group);
    this.bridges.push(bridge);
    this.bridge = bridge;
    this._addIsland(bridge.x1, bridge.x1 + ISLAND_W);
    // 猫头鹰博士站在本岸桥头（缺口这一侧），点它就提示
    this.owl.visible = true;
    this.owl.position.set(bridge.x0 - 1.7, 0, 2.15);
    this.owl.rotation.y = 0.36;
    // 收集星星：缺口上方 + 桥尾
    this.fx.clearStars();
    bridge.gaps.forEach((g) => this.fx.spawnStar(new THREE.Vector3(g.x, 1.35, 0)));
    this.fx.spawnStar(new THREE.Vector3(bridge.x1 - 0.8, 1.35, 0));
    if (bridge.length > 9) this.fx.spawnStar(new THREE.Vector3((bridge.x0 + bridge.x1) / 2 + 1.5, 1.35, 0));

    this.camMode = 'follow';
    const stand = bridge.standX();
    const walk = this._walkTo(stand);
    await wait(300);
    const asmMs = bridge.assemble((i, p) => {
      this.audio?.play('blockDrop', { index: i });
      this.fx.dust(new THREE.Vector3(bridge.group.position.x + p.x, p.y - BLOCK_H / 2, 0), 3);
    });
    this.camMode = 'frame';
    await Promise.all([walk, wait(asmMs)]);
    this.hero.setPose('think');
    this.faceCam = 1;
    return bridge;
  }

  _walkTo(x, speed = 4.6) {
    this.heroTargetX = x;
    this.heroWalkSpeed = speed;
    this.hero.setPose('run');
    this.faceCam = 0;
    return new Promise((resolve) => (this._walkDone = resolve));
  }

  /** 玩家选了一个选项 */
  async answer(idx, correct, combo = 1) {
    const b = this.bridge;
    if (!b) return;
    this.clearClues();
    this.audio?.play('whoosh');
    const fills = await b.flyOption(idx, correct, this.fx);
    if (correct) {
      this.audio?.play('snap', { combo });
      this.shake = 0.35;
      b.gaps.forEach((g, gi) => {
        const p = b.gapPos(gi);
        this.fx.ring(new THREE.Vector3(p.x, p.y, 1.0), 0xffe27a, 2.8);
        this.fx.sparkle(new THREE.Vector3(p.x, p.y + 0.3, 1.0), 0xffe27a, 22, 5);
        this.fx.dust(new THREE.Vector3(p.x, p.y - BLOCK_H / 2, 0), 6);
      });
      this.R.grade.uniforms.uFlash.value = 0.18;
      b.dropRemainingOptions(this.fx);
      setTimeout(() => this.audio?.play('splash'), 900);
      this.hero.setPose('cheer');
      this.heroAir = 0;
      this._jump(1.0);
      this.audio?.play('chime');
      this.owlHop = 1;
      const waveMs = b.lightWave();
      await wait(Math.max(1100, waveMs * 0.75));
      await this._crossBridge(b);
      return true;
    }
    this.audio?.play('crack');
    await b.breakFill(fills, this.fx);
    this.shake = 0.25;
    setTimeout(() => this.audio?.play('splash'), 650);
    b.disableOption(idx);
    this.hero.setPose('flinch');
    this.audio?.play('wrong');
    await wait(500);
    this.revealClues();
    this.hero.setPose('think');
    return false;
  }

  async _crossBridge(b) {
    this.camMode = 'follow';
    this.hero.setPose('run');
    this.faceCam = 0;
    // 逐块蹦过去（读句节奏），然后跑上对岸
    const steps = b.stepPoints().filter((x) => x > this.heroX + 0.2);
    for (const x of steps) {
      await this._hop(x, 0.24);
    }
    await this._walkTo(b.x1 + 3.2, 4.2);
    this.hero.setPose('idle');
  }

  _jump(power) {
    this.heroVy = 5.2 * power;
    this.heroAirborne = true;
  }

  _hop(x, dur) {
    return new Promise((resolve) => {
      this.hopAnim = { from: this.heroX, to: x, t: 0, dur, resolve };
      this.hero.setPose('run');
      this.audio?.play('step');
    });
  }

  revealClues() {
    const b = this.bridge;
    if (!b) return;
    b.highlightClues(true);
    const gp = b.gapPos(0);
    const to = new THREE.Vector3(gp.x, 0.05, 0.95);
    b.clueBlocks().forEach((cb) => {
      const from = new THREE.Vector3(b.group.position.x + cb.token.x, 0.05, 0.95);
      if (Math.abs(from.x - to.x) < 0.3) return;
      this.clueArcs.push(this.fx.clueArc(from, to));
    });
  }

  clearClues() {
    this.clueArcs.forEach((a) => a.remove());
    this.clueArcs = [];
    this.bridges.forEach((b) => b.highlightClues(false));
    this.bridges.forEach((b) => b.blocks.forEach((bl) => bl.setGlow(0)));
  }

  celebrate() {
    this.fx.confetti(new THREE.Vector3(this.camLook.x, 0, 2));
    this.hero.setPose('cheer');
    this.faceCam = 1;
    this._jump(1.2);
  }

  pick(clientX, clientY) {
    if (!this.bridge) return -1;
    this.ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.bridge.pickOption(this.raycaster);
  }

  hover(idx) {
    this.bridge?.setHover(idx);
  }

  project(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight, visible: p.z < 1 };
  }

  owlHeadScreen() {
    if (!this.owl.visible) return null;
    return this.project(new THREE.Vector3(this.owl.position.x, 2.0, this.owl.position.z));
  }

  /** 猫头鹰在屏幕上的外框（CSS 像素），用来避免情景句气泡盖住它 */
  owlScreenRect() {
    if (!this.owl.visible) return null;
    const { x, z } = this.owl.position;
    const lo = this.project(new THREE.Vector3(x, 0, z));
    const hi = this.project(new THREE.Vector3(x, 1.95, z));
    const side = this.project(new THREE.Vector3(x + 0.62, 0.9, z));
    const side2 = this.project(new THREE.Vector3(x - 0.62, 0.9, z));
    if (lo.visible === false || hi.visible === false) return null;
    return {
      left: Math.min(lo.x, hi.x, side.x, side2.x),
      right: Math.max(lo.x, hi.x, side.x, side2.x),
      top: Math.min(lo.y, hi.y),
      bottom: Math.max(lo.y, hi.y),
    };
  }

  /** 鼠标是否落在猫头鹰身上（点它也能看线索） */
  pickOwl(clientX, clientY) {
    if (!this.owl.visible) return false;
    this.ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const objs = [];
    this.owl.traverse((o) => { if (o.isMesh || o.isSprite) objs.push(o); });
    return this.raycaster.intersectObjects(objs, false).length > 0;
  }

  setOwlHover(on) {
    this.owlHoverTarget = on ? 1 : 0;
  }

  /** 猫头鹰被问线索时蹦一下 */
  owlCheer() {
    this.owlHop = 1;
  }

  optionScreenRects() {
    if (!this.bridge) return [];
    return this.bridge.options.map((o) => {
      const p = new THREE.Vector3();
      o.group.getWorldPosition(p);
      return this.project(p);
    });
  }

  /** UI 安全区（像素）：HUD 下沿到解析卡上沿之间的可用区（情景句气泡贴着桥面，不占这条带） */
  safeArea() {
    const vh = window.innerHeight;
    const hud = document.getElementById('hud');
    const coach = document.getElementById('coach');
    const hudBottom = hud && !hud.classList.contains('hidden') ? hud.getBoundingClientRect().bottom : 0;
    // 解析卡只在选错时出现；隐藏时也按它的大致高度预留底部位置，免得卡片一出现镜头就跳
    const coachTop = coach && !coach.classList.contains('hidden') ? coach.getBoundingClientRect().top : vh - 160;
    const top = Math.max(96, hudBottom + 10);
    const bottom = Math.min(vh - 12, Math.max(top + 140, coachTop - 12));
    return { top, bottom };
  }

  /** 桥面词块与选项块在屏幕上的矩形；选项用 home 位置，答题动画中也不会抖 */
  layoutScreenBox() {
    const b = this.bridge;
    if (!b) return null;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const v = this._boxVec || (this._boxVec = new THREE.Vector3());
    const deck = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    const option = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    const grow = (r, x, y, z) => {
      v.set(x, y, z).project(this.camera);
      if (v.z > 1) return;
      const sx = (v.x * 0.5 + 0.5) * vw;
      const sy = (-v.y * 0.5 + 0.5) * vh;
      if (sx < r.left) r.left = sx;
      if (sx > r.right) r.right = sx;
      if (sy < r.top) r.top = sy;
      if (sy > r.bottom) r.bottom = sy;
    };
    b.tokens.forEach((t) => {
      const hw = t.w / 2;
      grow(deck, t.x - hw, 0.02, BLOCK_D / 2);
      grow(deck, t.x + hw, 0.02, BLOCK_D / 2);
      grow(deck, t.x - hw, -BLOCK_H - 0.05, BLOCK_D / 2);
      grow(deck, t.x + hw, -BLOCK_H - 0.05, BLOCK_D / 2);
    });
    const zf = OPTION_Z + OPTION_D / 2 + 0.03;
    b.options.forEach((o) => {
      const hw = o.w / 2 + 0.3;
      grow(option, o.home.x - hw, o.home.y + 0.88, zf);
      grow(option, o.home.x + hw, o.home.y - 0.88, zf);
    });
    if (!isFinite(deck.left)) return null;
    deck.cx = (deck.left + deck.right) / 2;
    if (!isFinite(option.left)) return { deck, option: null };
    option.cx = (option.left + option.right) / 2;
    return { deck, option };
  }

  /**
   * 取景距离：把题干词块、桥柱和选项块的真实外沿投影到屏幕，
   * 逐次放大距离直到所有点落进安全区（透视会把靠近相机的选项放大，平面包围盒不够用）。
   */
  _fitFrame() {
    const b = this.bridge;
    const vw = window.innerWidth, vh = window.innerHeight;
    const S = this.safeArea();
    const key = `${vw}|${vh}|${Math.round(S.top)}|${Math.round(S.bottom)}`;
    if (this._fitCache && this._fitKey === key && this._fitBridge === b) return this._fitCache;
    const cam = this.camera;
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const box = b.frameBox();
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;
    const bandCenter = (S.top + S.bottom) / 2;

    // 必须完整入画的采样点（词块正反面 + 桥柱顶 + 选项块正面外沿；选项在崖壁前，更深也更靠近相机）
    const pts = [];
    const add = (x, y, z) => pts.push(new THREE.Vector3(x, y, z));
    b.tokens.forEach((t) => {
      add(t.x - t.w / 2, 0.02, BLOCK_D / 2 + 0.05);
      add(t.x + t.w / 2, -BLOCK_H - 0.05, BLOCK_D / 2 + 0.05);
    });
    [b.x0 - 0.5, b.x1 + 0.5].forEach((x) => add(x, 1.9, 0));
    b.options.forEach((o) => {
      // 含左侧 A/B/C/D 圆形徽章的外沿、顶部彩条与悬停抬升
      const hw = o.w / 2 + 0.3, hh = 0.88;
      const zf = OPTION_Z + OPTION_D / 2 + 0.03;
      add(o.home.x - hw, o.home.y + hh, zf);
      add(o.home.x + hw, o.home.y - hh, zf);
    });
    // 猫头鹰博士必须整个入画，否则点不到
    if (this.owl.visible) {
      const ox = this.owl.position.x, oz = this.owl.position.z;
      add(ox - 0.5, 0, oz);
      add(ox + 0.5, 0, oz);
      add(ox, 1.85, oz);
    }

    const padX = Math.max(24, vw * 0.025);
    const padY = 8;
    const limitX = 1 - 2 * padX / vw;
    const yHi = 1 - 2 * (S.top + padY) / vh;
    const yLo = 1 - 2 * (S.bottom - padY) / vh;

    let D = Math.max(12, (box.maxY - box.minY) / 2 / tanV);
    const probe = this.probe;
    probe.fov = cam.fov;
    probe.aspect = cam.aspect;
    probe.near = cam.near;
    probe.far = cam.far;
    const v = new THREE.Vector3();
    for (let iter = 0; iter < 5; iter++) {
      const shift = (vh / 2 - bandCenter) * (2 * tanV * D) / vh;
      probe.position.set(cx, cy + D * 0.2 - shift, 1 + D);
      probe.lookAt(cx, cy - 0.15 - shift, 1);
      probe.updateProjectionMatrix();
      probe.updateMatrixWorld(true);
      let ratio = 1;
      for (const p of pts) {
        v.copy(p).project(probe);
        if (v.z > 1 || v.z < -1) { ratio = Math.max(ratio, 1.5); continue; }
        const ax = Math.abs(v.x) / limitX;
        const ay = v.y > 0 ? v.y / yHi : -v.y / -yLo;
        ratio = Math.max(ratio, ax, ay);
      }
      if (ratio <= 1.004) break;
      D *= Math.min(ratio, 1.7);
    }
    const shift = (vh / 2 - bandCenter) * (2 * tanV * D) / vh;
    const fit = {
      pos: new THREE.Vector3(cx, cy + D * 0.2 - shift, 1 + D),
      look: new THREE.Vector3(cx, cy - 0.15 - shift, 1),
      D,
    };
    this._fitCache = fit;
    this._fitKey = key;
    this._fitBridge = b;
    return fit;
  }

  _snapCamera() {
    this._cameraTarget(this.camPos, this.camLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  _cameraTarget(pos, look) {
    if (this.camMode === 'title') {
      const portrait = window.innerHeight > window.innerWidth * 1.1;
      const hx = this.heroX;
      if (portrait) {
        // 竖屏：狐狸在画面上半部，下方留给标题与关卡路线
        pos.set(hx + 0.75, 2.2, 7.8);
        look.set(hx - 0.15, 0.25, 0);
      } else {
        const wide = window.innerWidth / window.innerHeight > 1.45;
        // 横屏：镜头从右往左看，狐狸落在画面右侧三分之一，左侧留给标题
        pos.set(hx + (wide ? 2.7 : 1.9), 2.1, wide ? 5.6 : 6.3);
        look.set(hx - (wide ? 1.2 : 0.9), 1.05, 0);
      }
      return;
    }
    if (this.camMode === 'frame' && this.bridge) {
      const f = this._fitFrame();
      pos.copy(f.pos);
      look.copy(f.look);
    } else {
      const aspect = this.camera.aspect;
      const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const D = Math.max(12.5, (8 / (tanV * aspect)) * 1.0);
      const ahead = 2.8;
      pos.set(this.heroX + ahead, 2.4 + D * 0.12, D);
      look.set(this.heroX + ahead, 0.0, 0);
    }
  }

  _loop() {
    requestAnimationFrame(this._loop);
    const dt = Math.min(this.clock.getDelta(), 1 / 20);
    this.update(dt);
  }

  update(dt) {
    if (!this.env) return;
    // 角色移动
    let speed = 0;
    if (this.hopAnim) {
      const h = this.hopAnim;
      h.t += dt;
      const k = Math.min(1, h.t / h.dur);
      this.heroX = h.from + (h.to - h.from) * k;
      this.heroAir = Math.sin(k * Math.PI) * 0.42;
      speed = 2.4;
      if (k >= 1) {
        this.hopAnim = null;
        this.heroAir = 0;
        this.hero.land(0.6);
        h.resolve();
      }
    } else if (this.heroTargetX !== null) {
      const dx = this.heroTargetX - this.heroX;
      const step = Math.sign(dx) * Math.min(Math.abs(dx), this.heroWalkSpeed * dt);
      this.heroX += step;
      speed = this.heroWalkSpeed;
      if (Math.abs(this.heroTargetX - this.heroX) < 0.01) {
        this.heroTargetX = null;
        this.hero.setPose('idle');
        this._walkDone && this._walkDone();
        this._walkDone = null;
      }
      this._stepT = (this._stepT || 0) + dt;
      if (this._stepT > 0.26) { this._stepT = 0; this.audio?.play('step'); }
    }
    if (this.heroAirborne) {
      this.heroVy -= 16 * dt;
      this.heroAir += this.heroVy * dt;
      if (this.heroAir <= 0) {
        this.heroAir = 0;
        this.heroAirborne = false;
        this.hero.land(1);
        this.audio?.play('land');
      }
    }
    this.hero.root.position.set(this.heroX, 0, 0.1);
    this.hero.update(dt, { speed, airY: this.heroAir, faceCam: this.faceCam });

    // 星星收集
    for (const st of this.fx.stars) {
      if (!st.collected && Math.abs(st.mesh.position.x - this.heroX) < 0.45 && this.camMode === 'follow') {
        this.fx.collectStar(st);
        this.audio?.play('coin', { index: this._coinIdx = ((this._coinIdx || 0) + 1) % 8 });
        this.onStar && this.onStar();
      }
    }

    // 猫头鹰
    this.owlHop = Math.max(0, this.owlHop - dt * 1.4);
    this.owlHover = damp(this.owlHover, this.owlHoverTarget, 10, dt);
    this.owl.scale.setScalar(1 + this.owlHover * 0.07);
    const ob = this.owl.userData.body;
    ob.position.y = 0.5 + Math.abs(Math.sin(this.owlHop * Math.PI * 3)) * 0.35 * this.owlHop;
    ob.rotation.z = Math.sin(performance.now() / 700) * 0.06;
    // 头顶提示灯泡：换算成屏幕上固定的像素高，远近处都是同样大小；呼吸 + 悬停时更亮
    const hint = this.owlHint;
    hint.visible = this.owl.visible;
    if (hint.visible) {
      const t = performance.now() / 1000;
      const dist = this.camera.position.distanceTo(this.owl.position);
      const perPx = (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * dist) / window.innerHeight;
      const base = perPx * (window.innerWidth < 520 ? 30 : 38);
      const k = 1 + Math.sin(t * 2.6) * 0.06 + this.owlHover * 0.14 + this.owlHop * 0.18;
      hint.scale.set(base * k, base * k, 1);
      hint.position.y = 1.66 + Math.sin(t * 1.9) * 0.04;
      hint.material.opacity = 0.9 + this.owlHover * 0.1;
    }

    this.bridges.forEach((b) => b.update(dt, this.camera));
    this.fx.update(dt);

    // 镜头
    const tp = new THREE.Vector3(), tl = new THREE.Vector3();
    this._cameraTarget(tp, tl);
    const lam = this.camMode === 'frame' ? 2.2 : 3.0;
    this.camPos.x = damp(this.camPos.x, tp.x, lam, dt);
    this.camPos.y = damp(this.camPos.y, tp.y, lam, dt);
    this.camPos.z = damp(this.camPos.z, tp.z, lam, dt);
    this.camLook.x = damp(this.camLook.x, tl.x, lam, dt);
    this.camLook.y = damp(this.camLook.y, tl.y, lam, dt);
    this.camLook.z = damp(this.camLook.z, tl.z, lam, dt);
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const sh = this.shake * this.shake * 0.5;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * sh, this.camPos.y + (Math.random() - 0.5) * sh, this.camPos.z);
    this.camera.lookAt(this.camLook);
    this.R.grade.uniforms.uFlash.value = Math.max(0, this.R.grade.uniforms.uFlash.value - dt * 0.8);

    this.R.follow(new THREE.Vector3(this.camLook.x, 0, 0));
    this.env.update(dt, this.camera);
    this.R.render(dt);
    this.onFrame && this.onFrame(dt);
  }
}
