import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const damp = THREE.MathUtils.damp;

function fur(color, sheen = 0xffffff) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.62, sheen: 0.8, sheenColor: new THREE.Color(sheen), sheenRoughness: 0.45 });
}

/**
 * 小狐狸探险家「Foxy」。局部 +Z 为正前方，root 旋转 π/2 后朝 +X 跑。
 * 所有部件挂在关节 Group 上，动画只驱动关节旋转。
 */
export class Hero {
  constructor() {
    this.root = new THREE.Group();
    this.body = new THREE.Group(); // 承载挤压拉伸
    this.root.add(this.body);

    const ORANGE = 0xff8a3d, CREAM = 0xfff4e4, DARK = 0x4a2a1c, SCARF = 0x22b8b0, PACK = 0xffc94a;
    const mOrange = fur(ORANGE, 0xffd0a0);
    const mCream = fur(CREAM, 0xffffff);
    const mDark = new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.55 });
    const mEye = new THREE.MeshStandardMaterial({ color: 0x1b1210, roughness: 0.15, metalness: 0.1 });
    const mWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const mScarf = new THREE.MeshStandardMaterial({ color: SCARF, roughness: 0.7 });
    const mPack = new THREE.MeshStandardMaterial({ color: PACK, roughness: 0.6 });
    const mPackDark = new THREE.MeshStandardMaterial({ color: 0xc98a2a, roughness: 0.6 });
    const mBlush = new THREE.MeshBasicMaterial({ color: 0xff8a8a, transparent: true, opacity: 0.6 });
    this.materials = [mOrange, mCream, mDark, mEye, mWhite, mScarf, mPack, mPackDark, mBlush];

    const add = (parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    // ── 腿 ──
    this.legs = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.12, 0.34, 0);
      this.body.add(hip);
      add(hip, new THREE.CapsuleGeometry(0.072, 0.14, 6, 12), mOrange, 0, -0.13, 0);
      const foot = add(hip, new THREE.SphereGeometry(0.09, 16, 12), mDark, 0, -0.29, 0.035, 1, 0.62, 1.35);
      void foot;
      this.legs.push(hip);
    }

    // ── 躯干 ──
    this.torso = new THREE.Group();
    this.torso.position.set(0, 0.34, 0);
    this.body.add(this.torso);
    add(this.torso, new THREE.SphereGeometry(0.26, 28, 22), mOrange, 0, 0.13, 0, 1, 1.12, 0.92);
    add(this.torso, new THREE.SphereGeometry(0.2, 24, 18), mCream, 0, 0.1, 0.1, 0.9, 1.0, 0.7);

    // 围巾
    add(this.torso, new THREE.TorusGeometry(0.19, 0.065, 12, 28), mScarf, 0, 0.36, 0, 1, 1, 1).rotation.x = Math.PI / 2;
    this.scarfTail = new THREE.Group();
    this.scarfTail.position.set(0.08, 0.34, -0.18);
    this.torso.add(this.scarfTail);
    this.scarfSegs = [];
    let parent = this.scarfTail;
    for (let i = 0; i < 3; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 0 : -0.11, i === 0 ? 0 : -0.02);
      parent.add(seg);
      add(seg, new RoundedBoxGeometry(0.11, 0.13, 0.04, 2, 0.02), mScarf, 0, -0.06, 0);
      this.scarfSegs.push(seg);
      parent = seg;
    }

    // 背包
    const pack = new THREE.Group();
    pack.position.set(0, 0.16, -0.22);
    this.torso.add(pack);
    add(pack, new RoundedBoxGeometry(0.34, 0.36, 0.18, 3, 0.07), mPack, 0, 0, -0.04);
    add(pack, new RoundedBoxGeometry(0.36, 0.14, 0.2, 3, 0.05), mPackDark, 0, 0.13, -0.04);
    add(pack, new RoundedBoxGeometry(0.2, 0.1, 0.06, 2, 0.025), mPackDark, 0, -0.06, -0.14);
    // 背带
    for (const side of [-1, 1]) {
      const strap = add(this.torso, new THREE.TorusGeometry(0.2, 0.018, 6, 20, Math.PI * 0.9), mPackDark, side * 0.13, 0.16, 0.0);
      strap.rotation.set(0, Math.PI / 2, Math.PI * 0.55);
    }

    // ── 手臂 ──
    this.arms = [];
    for (const side of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(side * 0.235, 0.3, 0.02);
      this.torso.add(sh);
      add(sh, new THREE.CapsuleGeometry(0.058, 0.13, 6, 10), mOrange, 0, -0.1, 0);
      add(sh, new THREE.SphereGeometry(0.066, 14, 10), mDark, 0, -0.2, 0.01);
      sh.rotation.z = side * 0.18;
      this.arms.push(sh);
    }

    // ── 尾巴 ──
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.04, -0.2);
    this.torso.add(this.tail);
    const tailPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      tailPts.push(new THREE.Vector2(Math.sin(t * Math.PI) * 0.16 * (1 - t * 0.35) + 0.001, t * 0.62));
    }
    const tailGeo = new THREE.LatheGeometry(tailPts, 20);
    const tailMesh = add(this.tail, tailGeo, mOrange, 0, 0, 0);
    tailMesh.rotation.x = -2.0;
    const tip = add(this.tail, new THREE.SphereGeometry(0.1, 16, 12), mCream, 0, 0.0, 0, 1, 1.25, 1);
    tip.position.set(0, -0.48 * Math.sin(-2.0 + Math.PI) , 0);
    // 尾尖放到 lathe 末端
    const end = new THREE.Vector3(0, 0.55, 0).applyEuler(new THREE.Euler(-2.0, 0, 0));
    tip.position.copy(end);
    tip.rotation.x = -2.0;

    // ── 头 ──
    this.neck = new THREE.Group();
    this.neck.position.set(0, 0.42, 0.02);
    this.torso.add(this.neck);
    this.head = new THREE.Group();
    this.head.position.set(0, 0.25, 0);
    this.neck.add(this.head);
    add(this.head, new THREE.SphereGeometry(0.33, 36, 28), mOrange, 0, 0, 0, 1.1, 0.94, 1.0);
    // 脸颊白毛
    add(this.head, new THREE.SphereGeometry(0.15, 28, 20), mCream, -0.14, -0.13, 0.19, 1.0, 0.75, 0.9);
    add(this.head, new THREE.SphereGeometry(0.15, 28, 20), mCream, 0.14, -0.13, 0.19, 1.0, 0.75, 0.9);
    // 吻部 + 鼻子
    add(this.head, new THREE.SphereGeometry(0.11, 24, 18), mCream, 0, -0.1, 0.28, 1.05, 0.75, 1.15);
    add(this.head, new THREE.SphereGeometry(0.048, 16, 12), mEye, 0, -0.06, 0.4, 1.2, 0.85, 0.9);
    // 眼睛
    this.eyes = [];
    for (const side of [-1, 1]) {
      const eg = new THREE.Group();
      eg.position.set(side * 0.125, 0.04, 0.29);
      eg.rotation.y = side * 0.28;
      this.head.add(eg);
      add(eg, new THREE.SphereGeometry(0.072, 20, 16), mEye, 0, 0, 0, 0.82, 1.12, 0.5);
      add(eg, new THREE.SphereGeometry(0.024, 10, 8), mWhite, -0.016, 0.034, 0.03);
      add(eg, new THREE.SphereGeometry(0.011, 8, 6), mWhite, 0.02, -0.024, 0.033);
      this.eyes.push(eg);
      const blush = add(this.head, new THREE.CircleGeometry(0.05, 16), mBlush, side * 0.22, -0.08, 0.255);
      blush.rotation.y = side * 0.75;
      blush.castShadow = false;
    }
    // 眉毛（表情用）
    this.brows = [];
    for (const side of [-1, 1]) {
      const b = add(this.head, new RoundedBoxGeometry(0.08, 0.018, 0.02, 1, 0.008), mDark, side * 0.125, 0.15, 0.3);
      b.rotation.y = side * 0.35;
      this.brows.push(b);
    }
    // 耳朵
    this.ears = [];
    for (const side of [-1, 1]) {
      const eg = new THREE.Group();
      eg.position.set(side * 0.19, 0.24, -0.02);
      eg.rotation.z = -side * 0.32;
      this.head.add(eg);
      add(eg, new THREE.ConeGeometry(0.12, 0.3, 4, 1), mOrange, 0, 0.13, 0, 1, 1, 0.55).rotation.y = Math.PI / 4;
      add(eg, new THREE.ConeGeometry(0.075, 0.2, 4, 1), mDark, 0, 0.11, 0.035, 1, 1, 0.3).rotation.y = Math.PI / 4;
      this.ears.push(eg);
    }
    // 头顶小叶子（探险家标志）
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.09, 0.08, 0, 0.2);
    leafShape.quadraticCurveTo(-0.09, 0.08, 0, 0);
    const leaf = add(this.head, new THREE.ExtrudeGeometry(leafShape, { depth: 0.015, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }), new THREE.MeshStandardMaterial({ color: 0x5cc45a, roughness: 0.5 }), 0.02, 0.3, 0.02);
    leaf.rotation.set(0.2, 0.3, -0.35);
    this.leaf = leaf;

    // 脚下接触阴影（软圆斑）
    const shadowTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(0,0,0,0.45)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.y = 0.012;
    this.root.add(this.blob);

    this.root.rotation.y = Math.PI / 2;
    this.phase = 0;
    this.pose = 'idle';
    this.poseT = 0;
    this.blinkT = 2;
    this.speed = 0;
    this.lookCam = 0;
    this.airY = 0;
    this.squash = 1;
    this.facing = Math.PI / 2;
    this._scarfLag = 0;
  }

  setPose(p) {
    if (this.pose !== p) {
      this.pose = p;
      this.poseT = 0;
    }
  }

  /** 落地挤压 */
  land(power = 1) {
    this.squash = 1 - 0.22 * power;
  }

  update(dt, { speed = 0, airY = 0, faceCam = 0 } = {}) {
    this.poseT += dt;
    this.speed = damp(this.speed, speed, 10, dt);
    const run = THREE.MathUtils.clamp(this.speed / 3.2, 0, 1);
    this.phase += dt * (4 + this.speed * 2.6);
    const s = Math.sin(this.phase);
    const t = performance.now() / 1000;

    // 关节目标
    let legA = s * 0.95 * run, armA = -s * 0.85 * run;
    let lean = 0.16 * run, headPitch = -0.08 * run, headYaw = 0, headRoll = 0;
    let armRaise = 0, earFlop = 0, bob = Math.abs(s) * 0.07 * run;
    let browY = 0;

    if (this.pose === 'idle') {
      const br = Math.sin(t * 2.2) * 0.012;
      bob += br;
      headYaw = -0.55 * faceCam + Math.sin(t * 0.7) * 0.12;
      headRoll = Math.sin(t * 0.9) * 0.05;
      armA += Math.sin(t * 2.2) * 0.05;
    } else if (this.pose === 'think') {
      headYaw = -0.5 * faceCam;
      headRoll = 0.18 + Math.sin(t * 1.4) * 0.04;
      armRaise = 0.2;
      browY = 0.01;
    } else if (this.pose === 'cheer') {
      const k = Math.min(1, this.poseT * 6);
      armRaise = 2.4 * k + Math.sin(t * 14) * 0.15;
      headPitch = 0.18;
      headYaw = -0.5 * faceCam;
      legA = Math.sin(t * 16) * 0.25;
      browY = 0.02;
    } else if (this.pose === 'flinch') {
      lean = -0.22;
      headYaw = Math.sin(this.poseT * 22) * 0.35 * Math.max(0, 1 - this.poseT * 1.4) - 0.4 * faceCam;
      earFlop = 0.6;
      armRaise = 0.6;
      browY = -0.02;
    } else if (this.pose === 'hop') {
      legA = 0.6;
      armA = -0.5;
      armRaise = 0.9;
    }

    const k = 12;
    this.legs[0].rotation.x = damp(this.legs[0].rotation.x, legA, k, dt);
    this.legs[1].rotation.x = damp(this.legs[1].rotation.x, -legA, k, dt);
    this.arms[0].rotation.x = damp(this.arms[0].rotation.x, armA - armRaise * 0.3, k, dt);
    this.arms[1].rotation.x = damp(this.arms[1].rotation.x, -armA - armRaise * 0.3, k, dt);
    this.arms[0].rotation.z = damp(this.arms[0].rotation.z, -0.18 - armRaise, k, dt);
    this.arms[1].rotation.z = damp(this.arms[1].rotation.z, 0.18 + armRaise, k, dt);
    this.torso.rotation.x = damp(this.torso.rotation.x, lean, 8, dt);
    this.head.rotation.x = damp(this.head.rotation.x, headPitch - Math.abs(s) * 0.05 * run, 8, dt);
    this.head.rotation.y = damp(this.head.rotation.y, headYaw, 6, dt);
    this.head.rotation.z = damp(this.head.rotation.z, headRoll, 6, dt);
    this.ears.forEach((e, i) => {
      const side = i === 0 ? -1 : 1;
      e.rotation.z = damp(e.rotation.z, -side * (0.32 + earFlop) + Math.sin(t * 3 + i) * 0.03, 8, dt);
      e.rotation.x = damp(e.rotation.x, -0.25 * run + earFlop * 0.3, 8, dt);
    });
    this.brows.forEach((b) => (b.position.y = damp(b.position.y, 0.15 + browY, 10, dt)));

    // 尾巴摇摆 + 围巾拖尾
    this.tail.rotation.y = Math.sin(t * (2 + run * 5)) * (0.35 + run * 0.15);
    this.tail.rotation.x = damp(this.tail.rotation.x, -0.25 * run, 6, dt);
    this._scarfLag = damp(this._scarfLag, run, 3, dt);
    this.scarfSegs.forEach((sg, i) => {
      sg.rotation.x = -this._scarfLag * (0.7 + i * 0.25) + Math.sin(t * 8 + i) * 0.08 * this._scarfLag - 0.15;
    });

    // 眨眼
    this.blinkT -= dt;
    let eyeY = 1;
    if (this.blinkT < 0) {
      eyeY = 0.1;
      if (this.blinkT < -0.11) this.blinkT = 1.8 + Math.random() * 2.5;
    }
    if (this.pose === 'cheer') eyeY = 0.45;
    this.eyes.forEach((e) => (e.scale.y = damp(e.scale.y, eyeY, 30, dt)));

    // 挤压拉伸
    this.squash = damp(this.squash, 1, 9, dt);
    const sq = this.squash;
    this.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.body.position.y = bob + airY;
    this.blob.scale.setScalar(1 / (1 + airY * 0.6));
    this.blob.material.opacity = 1 / (1 + airY * 1.2);

    this.facing = damp(this.facing, Math.PI / 2 - 0.55 * faceCam, 6, dt);
    this.root.rotation.y = this.facing;
  }
}
