// Güneşin saate göre yeri, gökyüzü renkleri, hava durumu ve yağmur.
import * as THREE from 'three';
import { U, deckMaterial } from './shaders.js';
const lerp = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, RAD = Math.PI / 180;
export const HOURS = { day: 15.5, dusk: 18.02, night: 22 };
export const timeName = (h) => (h > 19.1 || h < 4.9 ? 'night' : h > 17.3 || h < 6.7 ? 'dusk' : 'day');
/** Adana'da (37°K) bahar günü: güneşin yüksekliği ve yönü; x doğu, z güney */
export function sunAt(hour) {
  const H = (hour - 12) * 15 * RAD, d = 8 * RAD, p = 37 * RAD, up = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H);
  return { el: Math.asin(up) / RAD, dir: [-Math.cos(d) * Math.sin(H), up, Math.sin(p) * Math.cos(d) * Math.cos(H) - Math.cos(p) * Math.sin(d)] };
}
// Güneş yüksekliğine göre anahtar renkler (derece artan)
const K = [
  { e: -9, sunCol: [0.55, 0.68, 1.0], sunI: 0.38, hemi: [0.16, 0.22, 0.40], hemiG: [0.12, 0.09, 0.07], hemiI: 0.75, horizon: [0.020, 0.026, 0.045], zenith: [0.0035, 0.006, 0.017], fog: 3.2e-5, dusk: 0 },
  { e: -3.5, sunCol: [0.8, 0.45, 0.4], sunI: 0.0, hemi: [0.34, 0.33, 0.52], hemiG: [0.20, 0.14, 0.12], hemiI: 1.3, horizon: [0.125, 0.115, 0.17], zenith: [0.018, 0.034, 0.105], fog: 3.0e-5, dusk: 0.55 },
  { e: 0.2, sunCol: [1.0, 0.36, 0.13], sunI: 0.35, hemi: [0.50, 0.42, 0.54], hemiG: [0.34, 0.22, 0.16], hemiI: 1.9, horizon: [0.38, 0.265, 0.235], zenith: [0.045, 0.085, 0.215], fog: 3.0e-5, dusk: 1 },
  { e: 5, sunCol: [1.0, 0.52, 0.22], sunI: 3.2, hemi: [0.56, 0.52, 0.66], hemiG: [0.42, 0.30, 0.20], hemiI: 1.75, horizon: [0.58, 0.42, 0.31], zenith: [0.06, 0.13, 0.32], fog: 2.8e-5, dusk: 0.8 },
  { e: 14, sunCol: [1.0, 0.74, 0.48], sunI: 4.0, hemi: [0.56, 0.65, 0.88], hemiG: [0.42, 0.34, 0.25], hemiI: 1.3, horizon: [0.60, 0.62, 0.65], zenith: [0.055, 0.155, 0.41], fog: 2.4e-5, dusk: 0.12 },
  { e: 30, sunCol: [1.0, 0.87, 0.70], sunI: 4.4, hemi: [0.56, 0.72, 1.0], hemiG: [0.42, 0.35, 0.26], hemiI: 1.45, horizon: [0.56, 0.68, 0.80], zenith: [0.055, 0.17, 0.46], fog: 2.1e-5, dusk: 0 },
];
export const MOON = [0.55, 0.62, 0.56];
export function palette(el) {
  let i = 0; while (i < K.length - 2 && el > K[i + 1].e) i++; const a = K[i], b = K[i + 1], t = Math.min(1, Math.max(0, (el - a.e) / (b.e - a.e))), o = {};
  for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map((v, j) => lerp(v, b[k][j], t)) : lerp(a[k], b[k], t); o.night = 1 - step(-7.5, 3.6, el); return o;
}
// cover: kapalılık, haze: pus çarpanı, fog: zemin sisi yoğunluğu, sun: güneş payı
export const WEATHER = {
  clear: { name: 'Açık', cover: 0, haze: 1, fog: 0, sun: 1, rain: 0, wet: 0, rough: 0.55 },
  cloudy: { name: 'Bulutlu', cover: 0.8, haze: 2.2, fog: 0, sun: 0.3, rain: 0, wet: 0, rough: 0.9 },
  fog: { name: 'Sisli', cover: 0.18, haze: 3.5, fog: 0.0042, sun: 0.7, rain: 0, wet: 0.25, rough: 0.25 },
  rain: { name: 'Yağmurlu', cover: 1, haze: 11, fog: 0.00022, sun: 0.1, rain: 1, wet: 1, rough: 1.5 },
};
export const WINDS = { none: 0, light: 5, strong: 12 }; // m/sn
const FROM = 235 * RAD; // Adana'nın hâkim rüzgârı: güneybatı
export class Weather {
  constructor(world) {
    this.w = world; this.kind = 'clear'; this.now = { ...WEATHER.clear }; this.wind = [0, 0, 0]; this.windT = 0; this.rough = 0.55; this.flash = 0; this.next = 9; this.onThunder = null;
    this.deck = new THREE.Mesh(new THREE.CircleGeometry(60000, 40).rotateX(-Math.PI / 2), deckMaterial()); this.deck.frustumCulled = false; this.deck.renderOrder = 4.5; this.deck.visible = false; world.scene.add(this.deck); this.buildRain(world.q.rain);
  }
  set(kind, instant) { this.kind = kind; if (instant) { Object.assign(this.now, WEATHER[kind]); this.w.applyTime(); } }
  setWind(kind, instant) { this.windT = WINDS[kind]; if (instant) this.blow(this.windT); }
  blow(v) { this.wind[0] = -Math.sin(FROM) * v; this.wind[2] = Math.cos(FROM) * v; }
  get speed() { return Math.hypot(this.wind[0], this.wind[2]); }
  buildRain(n) {
    const g = new THREE.InstancedBufferGeometry(), S = new Float32Array(n * 4); let s = 77; for (let i = 0; i < n * 4; i++) S[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aS', new THREE.InstancedBufferAttribute(S, 4)); g.instanceCount = n;
    this.ru = { ...U, uVel: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() }, uA: { value: 0 } };
    this.rain = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.ru, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aS; uniform vec3 uVel,uOff; uniform float uPx; varying float vA; varying float vT; void main(){ vec3 B=vec3(56.,40.,56.); vec3 p=mod(aS.xyz*B-uOff,B)-B*.5; vec3 v=uVel*.021; float vl=length(v); v*=min(1.,3.2/vl);
        vec4 a=viewMatrix*vec4(p+cameraPosition,1.),b=viewMatrix*vec4(p+v+cameraPosition,1.); vec4 m=mix(a,b,position.y); vec2 d=normalize(b.xy/max(-b.z,.5)-a.xy/max(-a.z,.5)+1e-5); m.xy+=vec2(-d.y,d.x)*position.x*(.0045+.0007*-m.z);
        float D=length(p); vA=smoothstep(28.,16.,D)*smoothstep(.8,3.,D)*step(m.z,-.6)*(.5+.5*aS.w); vT=position.y; gl_Position=projectionMatrix*m; }`,
      fragmentShader: `uniform vec3 uHorizon; uniform float uNight,uA; varying float vA,vT; void main(){ gl_FragColor=vec4(uHorizon*1.5+.05+vec3(.10,.08,.05)*uNight,vA*uA*.30*sin(vT*3.14)); 
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); this.rain.frustumCulled = false; this.rain.renderOrder = 7; this.rain.visible = false; this.w.scene.add(this.rain); this.off = new THREE.Vector3(); this.last = null;
  }
  update(dt, cam, ui = 0) { // ui: oyun dururken de ayar değişikliği görünsün diye geçen süre
    const n = this.now, T = WEATHER[this.kind], k = 1 - Math.exp(-Math.max(dt, ui) * 0.9); let ch = false; for (const p of ['cover', 'haze', 'fog', 'sun', 'rain', 'wet', 'rough']) if (Math.abs(n[p] - T[p]) > 1e-6) { n[p] += (T[p] - n[p]) * k; if (Math.abs(n[p] - T[p]) < Math.abs(T[p]) * 0.002 + 1e-6) n[p] = T[p]; ch = true; } this.changed = ch;
    const sp = this.speed, d = this.windT - sp; if (Math.abs(d) > 0.01) this.blow(sp + Math.sign(d) * Math.min(Math.abs(d), dt * 3));
    // Şimşek: yalnızca yağmurda, düzensiz aralıkla
    if (n.rain > 0.6 && dt > 0) { this.next -= dt; if (this.next < 0) { this.next = 7 + Math.random() * 16; this.flash = 1; const lag = 0.6 + Math.random() * 3; setTimeout(() => this.onThunder?.(lag), lag * 1000); } } this.flash = Math.max(0, this.flash - dt * (this.flash > 0.6 ? 6 : 2.4));
    const p = cam.position; this.deck.visible = n.cover > 0.02; this.deck.position.set(p.x, 2050, p.z);
    // Damlalar kameraya göre kayar: hızlı uçarken çizgiler öne eğilir
    if (this.last && dt > 0) { this.off.x += p.x - this.last.x; this.off.y += p.y - this.last.y; this.off.z += p.z - this.last.z; const v = this.cv || (this.cv = new THREE.Vector3()); if (this.last.distanceTo(p) < 60) v.lerp(new THREE.Vector3((p.x - this.last.x) / dt, (p.y - this.last.y) / dt, (p.z - this.last.z) / dt), 0.2); this.off.x -= this.wind[0] * dt; this.off.y += 9 * dt; this.off.z -= this.wind[2] * dt; this.ru.uVel.value.set(this.wind[0] - v.x, -9 - v.y, this.wind[2] - v.z); this.ru.uOff.value.set(this.off.x % 56, this.off.y % 40, this.off.z % 56); } this.last = (this.last || new THREE.Vector3()).copy(p);
    const a = n.rain * (p.y < 2050 ? 1 : 0); this.ru.uA.value = a; this.rain.visible = a > 0.03;
  }
}
