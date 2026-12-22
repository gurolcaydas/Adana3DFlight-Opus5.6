// Uçak görünüşü: ayrıntılı model (ucak.js), boya cinsi, pervane bulanıklığı, art yakıcı ve seyir ışıkları.
import * as THREE from 'three';
import { SPECS } from './specs.js';
import { U } from './shaders.js';
import { loadPlane, Rig } from './ucak.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
// boya: [metallik, pürüz, vernik]; own: kendi boyası olan kaplamalar; jet: [x, y, disk z, alev z, yarıçap]
const LOOK = {
  c172: { boya: [0, 0.42, 0.8] }, zirai: { boya: [0, 0.45, 0.6] }, a320: { boya: [0, 0.4, 0.9] }, c47: { boya: [0.1, 0.62, 0] },
  vecihi: { boya: [0, 0.8, 0] }, fokker: { boya: [0, 0.7, 0.1] }, spitfire: { boya: [0.05, 0.6, 0.12] }, mustang: { boya: [0.82, 0.34, 0], own: /pilot|invariant|wing-tex|p51d/ },
  f104: { boya: [0.45, 0.4, 0.15], own: /pilot/, jet: [[0, -0.28, 5.24, 5.5, 0.36]] }, f4: { boya: [0.05, 0.62, 0], jet: [[0.5, -0.1, 3.52, 3.6, 0.36], [-0.5, -0.1, 3.52, 3.6, 0.36]] },
  f16: { boya: [0.2, 0.5, 0.05], jet: [[0, 0.05, 4.85, 5.4, 0.42]] }, kaan: { boya: [0.25, 0.48, 0.05], jet: [[0.62, -0.42, 6.62, 7.1, 0.46], [-0.62, -0.42, 6.62, 7.1, 0.46]] },
};
let dot = null; const discs = {};
function radial(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size / 2); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const dotTexture = () => (dot ||= radial(64, (x, r) => { const g = x.createRadialGradient(r, r, 0, r, r, r); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.75)'); g.addColorStop(0.5, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }));
// Hızlı dönen pervane: pal sayısı kadar yumuşak iz ve uçta ince sarı halka
const discTexture = (n, tip) => (discs[n + tip] ||= radial(256, (x, r) => {
  const im = x.createImageData(256, 256), d = im.data, T = tip.split(',').map(Number); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const a = i - r + 0.5, b = j - r + 0.5, q = Math.hypot(a, b) / r, w = 0.5 + 0.5 * Math.cos(Math.atan2(b, a) * n), k = (j * 256 + i) * 4, e = Math.min(1, Math.max(0, (0.985 - q) * 40)), t = q > 0.93 ? 1 : 0; d[k] = 28 + t * (T[0] - 28); d[k + 1] = 28 + t * (T[1] - 28); d[k + 2] = 30 + t * (T[2] - 30); d[k + 3] = 255 * e * (0.1 + 0.22 * w ** 3) * (1.25 - 0.5 * q); } x.putImageData(im, 0, 0);
}));

export class PlaneModel {
  constructor(id) {
    this.id = id; this.spec = SPECS[id]; this.group = new THREE.Group(); this.t = 0; this.ang = 0; this.props = []; this.flames = []; this.nozzles = []; this.lt = []; this.mats = []; this.dead = false;
    this.ready = loadPlane(id).then((d) => { if (!this.dead) this.build(d); return this; });
  }
  material(key, tex) {
    const L = LOOK[this.id]; let m; if (key === 'glass') { m = new THREE.MeshPhysicalMaterial({ color: 0x1a2832, transparent: true, opacity: 0.38, metalness: 0, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide, depthWrite: false }); } else {
      const t = key.startsWith('tex:'), n = key.slice(4), own = !t || L.own?.test(n) || /pilot|nozzle|engine|wheel|gear|cockpit|leather|propeller/i.test(n), [metalness, roughness, clearcoat] = own ? [0.12, 0.6, 0] : L.boya, o = { metalness, roughness, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide };
      m = clearcoat ? new THREE.MeshPhysicalMaterial({ ...o, clearcoat, clearcoatRoughness: 0.14 }) : new THREE.MeshStandardMaterial(o); if (t) m.map = tex[n]; else m.color.setRGB(...n.split(',').map(Number), THREE.SRGBColorSpace);
    }
    this.mats.push(m); return m;
  }
  build(d) {
    const made = {}; this.rig = new Rig(d, (k, t) => (made[k] ||= this.material(k, t))); this.group.add(this.rig.group); this.d = d; const add = (g, m, p) => { const o = new THREE.Mesh(g, m); o.position.copy(p); this.group.add(o); this.own.push(g); this.mats.push(m); return o; }; this.own = [];
    if (this.spec.prop) for (const p of d.props) { const o = add(new THREE.CircleGeometry(p.r, 48), new THREE.MeshBasicMaterial({ map: discTexture({ vecihi: 2, fokker: 2, c172: 2, spitfire: 4, mustang: 4 }[this.id] || 3, { fokker: '90,60,36', vecihi: '90,60,36' }[this.id] || '232,186,40'), transparent: true, side: THREE.DoubleSide, depthWrite: false }), v(p.x, p.y, p.z)); o.renderOrder = 4; this.props.push(o); }
    for (const [x, y, z0, z1, r] of LOOK[this.id].jet || []) {
      this.nozzles.push(add(new THREE.CircleGeometry(r, 28), new THREE.MeshBasicMaterial({ color: 0x120a06, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), v(x, y, z0)));
      for (const [q, l, c, o] of [[0.82, 9.5, 0xff7a2a, 0.26], [0.55, 6.2, 0x8fb4ff, 0.55]]) { const f = add(new THREE.ConeGeometry(q * r, l * r, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, (l * r) / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), v(x, y, z1)); this.flames.push(f); }
    }
    // iskele kırmızı, sancak yeşil, kuyruk beyaz, tepe lambası, kanat çakarları, iniş farı
    const { tip, tail, top, nose } = d.ext, L = v(-tip[0], tip[1], tip[2]), R = v(...tip), k = Math.max(0.6, tip[0] / 6), mk = (p, col, s, fn) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: col, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); m.position.copy(p); this.group.add(m); this.mats.push(m.material); this.lt.push({ m, s, fn }); };
    mk(L, 0xff2010, 0.9 * k, () => 1); mk(R, 0x10ff50, 0.9 * k, () => 1); mk(v(...tail), 0xffffff, 0.7 * k, () => 1); mk(v(...top), 0xff2a18, 1.3 * k, (t) => ((t * 0.9) % 1 < 0.12 ? 1.6 : 0)); for (const p of [L, R]) mk(p.clone().add(v(0, 0, 0.3)), 0xffffff, 1.7 * k, (t) => ((t * 0.8 + 0.5) % 1 < 0.05 ? 1.6 : 0));
    const sp = (this.spot = new THREE.SpotLight(0xfff0d8, 0, 420, 0.32, 0.6, 1.1)); sp.position.set(0, nose[1] - 0.4, nose[2] + 0.3); sp.target.position.copy(sp.position).add(v(0, -9, -60)); this.group.add(sp, sp.target);
  }
  update(dt, a, env) { // a: Aircraft
    this.t += dt; if (!this.rig) return; const au = 0.35 + 0.65 * a.authority(Math.max(a.speed, 1)), ail = a.ail * au, elev = -(a.elev + a.trim * 0.4) * au, jetRoll = ail * 0.35;
    const rpm = a.crashed ? 0 : 0.12 + a.engine * 0.88; this.ang = (this.ang + dt * (8 + rpm * 60) * (a.crashed ? 0 : 1) * 57.3) % 360; const fast = !!this.spec.prop && rpm >= 0.3;
    this.rig.pose({ ailL: ail, ailR: -ail, elev, elevL: elev + jetRoll, elevR: elev - jetRoll, rud: a.rud * au, flap: a.flaps, flapL: Math.max(-1, Math.min(1, a.flaps + ail)), flapR: Math.max(-1, Math.min(1, a.flaps - ail)), gear: a.gearPos, prop: this.ang });
    this.rig.blades.forEach((m) => (m.visible = !fast)); for (const p of this.props) { p.visible = fast; p.rotation.z = -this.t * 5; }
    const ab = Math.max(0, (a.engine - 0.8) / 0.2) * (a.crashed ? 0 : 1); this.flames.forEach((f, i) => { f.visible = ab > 0.02; f.scale.set(1, 1, ab * (0.85 + 0.15 * Math.sin(this.t * 90 + i))); }); for (const e of this.nozzles) { e.material.opacity = Math.min(1, a.engine * 0.5 + ab); e.material.color.setRGB(0.05 + a.engine * 0.5 + ab * 1.4, 0.02 + a.engine * 0.11 + ab * 0.6, 0.01 + ab * 0.2); }
    const n = U.uNight.value, vis = 0.25 + n * 0.75; for (const l of this.lt) { const i = l.fn(this.t) * vis; l.m.visible = i > 0.01; l.m.scale.setScalar(l.s * (0.5 + 0.6 * i)); l.m.material.opacity = Math.min(1, i); } this.spot.intensity = n > 0.3 && a.gearPos > 0.5 ? 260 * n : 0;
    if (env && this.env !== env) { this.env = env; for (const m of this.mats) if (m.isMeshStandardMaterial) { m.envMap = env; m.envMapIntensity = n > 0.5 ? 5 : 1; m.needsUpdate = true; } }
  }
  dispose() { this.dead = true; this.group.removeFromParent(); for (const m of this.mats) m.dispose(); for (const g of this.own || []) g.dispose(); this.spot?.dispose(); this.d?.release(); } // geometri ve kaplama bellekte kalır, ekran kartından silinir
}
