import * as THREE from 'three';
import { glowSprite, starShape, shade } from './textures.js';

const G = -16;

/** 粒子 / 碎块 / 水花 / 冲击波 / 星星，全部对象池复用 */
export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.items = [];
    this.sparkMat = new THREE.SpriteMaterial({ map: glowSprite(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.chipGeo = new THREE.BoxGeometry(1, 1, 1);
    this.dropGeo = new THREE.SphereGeometry(1, 8, 6);
    this.ringGeo = new THREE.RingGeometry(0.85, 1, 48);
    const sg = new THREE.ExtrudeGeometry(starShape(0.32, 0.15), { depth: 0.08, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3 });
    sg.center();
    this.starGeo = sg;
    this.starMat = new THREE.MeshStandardMaterial({ color: 0xffcf3a, emissive: 0xffa000, emissiveIntensity: 0.45, roughness: 0.28, metalness: 0.35 });
    this.confettiGeo = new THREE.PlaneGeometry(0.14, 0.22);
    this.stars = [];
  }

  _add(obj, life, upd) {
    this.group.add(obj);
    this.items.push({ obj, life, age: 0, upd });
  }

  sparkle(pos, color = 0xffe27a, n = 18, speed = 4, size = 0.35) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(this.sparkMat.clone());
      s.material.color.setHex(color);
      s.position.copy(pos);
      const v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.6 + 0.2, (Math.random() - 0.5) * 2).normalize().multiplyScalar(speed * (0.5 + Math.random() * 0.7));
      const sz = size * (0.6 + Math.random() * 0.8);
      s.scale.setScalar(sz);
      this._add(s, 0.6 + Math.random() * 0.5, (it, dt) => {
        v.y += G * 0.25 * dt;
        v.multiplyScalar(1 - dt * 2.2);
        s.position.addScaledVector(v, dt);
        const k = it.age / it.life;
        s.material.opacity = 1 - k;
        s.scale.setScalar(sz * (1 - k * 0.5));
      });
    }
  }

  /** 尘土蓬（木块落地） */
  dust(pos, n = 6, color = 0xffffff) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite(), color, transparent: true, opacity: 0.7, depthWrite: false }));
      s.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0, 0.9 + Math.random() * 0.2));
      const v = new THREE.Vector3((Math.random() - 0.5) * 2.4, Math.random() * 0.9, Math.random() * 0.6);
      const sz = 0.4 + Math.random() * 0.4;
      this._add(s, 0.7, (it, dt) => {
        s.position.addScaledVector(v, dt);
        v.multiplyScalar(1 - dt * 3);
        const k = it.age / it.life;
        s.scale.setScalar(sz * (1 + k * 1.6));
        s.material.opacity = 0.6 * (1 - k);
      });
    }
  }

  /** 冲击波光环（竖直，面向镜头） */
  ring(pos, color = 0xffe27a, maxR = 2.6, vertical = true) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.copy(pos);
    if (!vertical) m.rotation.x = -Math.PI / 2;
    this._add(m, 0.6, (it) => {
      const k = it.age / it.life;
      const e = 1 - Math.pow(1 - k, 3);
      m.scale.setScalar(0.2 + e * maxR);
      m.material.opacity = 1 - k;
    });
  }

  /** 木块碎成几块掉下去 */
  shatter(pos, w, h, d, woodColor) {
    const n = Math.max(4, Math.round(w * 3));
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: shade(woodColor, 0.8 + Math.random() * 0.3), roughness: 0.8 });
      const m = new THREE.Mesh(this.chipGeo, mat);
      m.castShadow = true;
      const sx = (w / n) * (0.8 + Math.random() * 0.5), sy = h * (0.4 + Math.random() * 0.6), sz = d * (0.4 + Math.random() * 0.5);
      m.scale.set(sx, sy, sz);
      m.position.set(pos.x - w / 2 + (i + 0.5) * (w / n), pos.y + (Math.random() - 0.5) * h * 0.4, pos.z + (Math.random() - 0.5) * d * 0.4);
      const v = new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2.5, (Math.random() - 0.2) * 2.5);
      const av = new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
      let splashed = false;
      this._add(m, 2.2, (it, dt) => {
        v.y += G * dt;
        m.position.addScaledVector(v, dt);
        m.rotation.x += av.x * dt; m.rotation.y += av.y * dt; m.rotation.z += av.z * dt;
        if (!splashed && m.position.y < -8.3) {
          splashed = true;
          if (i % 2 === 0) this.splash(m.position.clone(), 0.6);
          m.visible = false;
        }
      }, () => mat.dispose());
    }
    for (let i = 0; i < 14; i++) {
      const chip = new THREE.Mesh(this.chipGeo, new THREE.MeshStandardMaterial({ color: shade(woodColor, 1.1), roughness: 0.8 }));
      const s = 0.05 + Math.random() * 0.07;
      chip.scale.setScalar(s);
      chip.position.copy(pos);
      const v = new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 5, (Math.random() - 0.2) * 5);
      this._add(chip, 1.2, (it, dt) => {
        v.y += G * dt;
        chip.position.addScaledVector(v, dt);
        chip.rotation.x += dt * 10;
        chip.rotation.y += dt * 7;
      });
    }
  }

  splash(pos, scale = 1) {
    const y = -8.4;
    const p = new THREE.Vector3(pos.x, y, pos.z);
    this.ring(p.clone().add(new THREE.Vector3(0, 0.05, 0)), 0xffffff, 2.2 * scale, false);
    for (let i = 0; i < 16 * scale; i++) {
      const m = new THREE.Mesh(this.dropGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, transparent: true }));
      const s = 0.06 + Math.random() * 0.1;
      m.scale.setScalar(s);
      m.position.copy(p);
      const a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * (1 + Math.random() * 2), 4 + Math.random() * 4, Math.sin(a) * (1 + Math.random() * 2)).multiplyScalar(scale);
      this._add(m, 1.0, (it, dt) => {
        v.y += G * dt;
        m.position.addScaledVector(v, dt);
        m.material.opacity = 1 - it.age / it.life;
        if (m.position.y < y) m.visible = false;
      });
    }
  }

  /** 漂浮可收集的星星；scale 用于首页近景等需要小尺寸的场合 */
  spawnStar(pos, scale = 1) {
    const m = new THREE.Mesh(this.starGeo, this.starMat);
    m.position.copy(pos);
    m.castShadow = true;
    m.scale.setScalar(0.001);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite(), color: 0xffe27a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(1.3);
    m.add(halo);
    this.group.add(m);
    const st = { mesh: m, base: pos.clone(), t: Math.random() * 6, collected: false, grow: 0, scale };
    this.stars.push(st);
    return st;
  }

  collectStar(st) {
    if (st.collected) return;
    st.collected = true;
    this.sparkle(st.mesh.position, 0xffe27a, 14, 3.5, 0.4);
    const from = st.mesh.position.clone();
    this._add(new THREE.Object3D(), 0.45, (it) => {
      const k = it.age / it.life;
      st.mesh.position.set(from.x, from.y + k * 1.5, from.z);
      st.mesh.scale.setScalar((st.scale || 1) * (1 + k * 0.6));
      st.mesh.rotation.y += 0.5;
      st.mesh.children[0].material.opacity = 0.55 * (1 - k);
      if (k >= 1) {
        this.group.remove(st.mesh);
        st.mesh.children[0].material.dispose();
      }
    });
  }

  clearStars() {
    this.stars.forEach((s) => { this.group.remove(s.mesh); s.mesh.children[0].material.dispose(); });
    this.stars = [];
  }

  /** 彩纸（过关庆祝），在镜头前方撒 */
  confetti(center, n = 120) {
    const colors = [0xff6b6b, 0xffc93c, 0x2ecc71, 0x3aa0ff, 0xb57bff, 0xff8fd0];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.confettiGeo, new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide }));
      m.position.set(center.x + (Math.random() - 0.5) * 18, center.y + 6 + Math.random() * 6, center.z + (Math.random() - 0.5) * 6);
      const v = new THREE.Vector3((Math.random() - 0.5) * 2, -1.5 - Math.random() * 2, 0);
      const spin = new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const ph = Math.random() * 6;
      this._add(m, 4 + Math.random() * 2, (it, dt) => {
        m.position.addScaledVector(v, dt);
        m.position.x += Math.sin(it.age * 3 + ph) * dt * 0.8;
        m.rotation.x += spin.x * dt; m.rotation.y += spin.y * dt; m.rotation.z += spin.z * dt;
      });
    }
  }

  /** 线索光弧：从线索词块拱到缺口，沿弧线跑光点 */
  clueArc(from, to, color = 0xff9a2a) {
    const mid = from.clone().lerp(to, 0.5);
    mid.y += 1.6 + from.distanceTo(to) * 0.18;
    mid.z += 0.6;
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    const geo = new THREE.TubeGeometry(curve, 40, 0.045, 6);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uK: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float uTime,uK; uniform vec3 uColor; varying vec2 vUv;
        void main(){ if (vUv.x > uK) discard; float dash = 0.55 + 0.45*step(0.5, fract(vUv.x*14. - uTime*2.5));
          gl_FragColor = vec4(uColor*1.6*dash, 0.9); }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 5;
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    head.scale.setScalar(0.6);
    m.add(head);
    this.group.add(m);
    const arc = { mesh: m, t: 0, alive: true };
    this._add(new THREE.Object3D(), 9999, (it, dt) => {
      if (!arc.alive) { it.age = it.life; return; }
      arc.t += dt;
      mat.uniforms.uTime.value = arc.t;
      mat.uniforms.uK.value = Math.min(1, arc.t / 0.6);
      head.position.copy(curve.getPoint(Math.min(1, arc.t / 0.6)));
    });
    arc.remove = () => {
      arc.alive = false;
      this.group.remove(m);
      geo.dispose();
      mat.dispose();
      head.material.dispose();
    };
    return arc;
  }

  update(dt, hero) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      it.upd(it, dt);
      if (it.age >= it.life) {
        this.group.remove(it.obj);
        if (it.obj.material && it.obj.material !== this.starMat) it.obj.material.dispose?.();
        this.items.splice(i, 1);
      }
    }
    for (const st of this.stars) {
      if (st.collected) continue;
      st.t += dt;
      st.grow = Math.min(1, st.grow + dt * 2.5);
      st.mesh.scale.setScalar(st.grow * (st.scale || 1));
      st.mesh.rotation.y += dt * 2.2;
      st.mesh.position.y = st.base.y + Math.sin(st.t * 2.4) * 0.12;
    }
    void hero;
  }
}
