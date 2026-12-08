import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** 渲染器 + 灯光 + 后期（Bloom → 调色/暗角/颗粒 → 输出） */
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const lowQ = /[?&]lowq/.test(location.search);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowQ ? 1 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 900);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x88aa66, 1.0);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    const sc = this.sun.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 90;
    this.scene.add(this.sun, this.sun.target);
    // 背后轮廓光：把角色/木块从背景里「托」出来
    this.rim = new THREE.DirectionalLight(0xffffff, 0.8);
    this.scene.add(this.rim, this.rim.target);

    const size = this._size();
    const rt = new THREE.WebGLRenderTarget(size.w, size.h, { type: THREE.HalfFloatType, samples: lowQ ? 0 : 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.w, size.h), 0.32, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uVignette: { value: 0.28 },
        uGrain: { value: 0.018 },
        uSat: { value: 1.08 },
        uTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
        uFlash: { value: 0 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime,uVignette,uGrain,uSat,uFlash; uniform vec3 uTint; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          vec4 src = texture2D(tDiffuse, vUv);
          vec3 c = src.rgb;
          float l = dot(c, vec3(0.299,0.587,0.114));
          c = mix(vec3(l), c, uSat) * uTint;
          float d = length((vUv-.5)*vec2(1.1,1.0));
          c *= 1. - uVignette*smoothstep(.42,.95,d);
          c += (h(vUv*1000.+fract(uTime)*37.)-.5)*uGrain;
          c = mix(c, vec3(1.0,0.97,0.85)*max(c,vec3(0.6)), uFlash);
          gl_FragColor = vec4(c, src.a);
        }`,
    });
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  _size() {
    return { w: Math.max(1, window.innerWidth), h: Math.max(1, window.innerHeight) };
  }

  resize() {
    const { w, h } = this._size();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  applyTheme(theme) {
    this.hemi.color.set(theme.hemiSky);
    this.hemi.groundColor.set(theme.hemiGround);
    this.hemi.intensity = theme.hemiIntensity;
    this.sun.color.set(theme.sun);
    this.sun.intensity = theme.sunIntensity;
    this.sunDir = new THREE.Vector3(...theme.sunDir).normalize();
    this.rim.color.set(theme.night ? 0x9fb0ff : 0xfff0dd);
    this.rim.intensity = theme.night ? 1.2 : 0.7;
    this.renderer.toneMappingExposure = theme.exposure;
    this.bloom.strength = theme.bloom?.strength ?? (theme.night ? 0.55 : 0.28);
    this.bloom.threshold = theme.bloom?.threshold ?? (theme.night ? 0.75 : 0.92);
    this.grade.uniforms.uSat.value = theme.sat ?? 1.08;
    this.grade.uniforms.uVignette.value = theme.vignette ?? 0.28;
    this.scene.environmentIntensity = theme.envIntensity ?? (theme.night ? 0.25 : 0.35);
  }

  /** 让阴影相机跟着焦点走（阴影贴图只覆盖当前桥附近，保证清晰） */
  follow(focus) {
    const d = this.sunDir || new THREE.Vector3(0.4, 0.8, 0.5).normalize();
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(d, 40);
    this.rim.target.position.copy(focus);
    this.rim.position.set(focus.x + 6, focus.y + 8, focus.z - 20);
  }

  render(dt) {
    this.grade.uniforms.uTime.value += dt;
    this.composer.render(dt);
  }
}
