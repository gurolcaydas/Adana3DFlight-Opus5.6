// Uçuş kaydı, sinematik tekrar kameraları, fotoğraf ve video alma.
import * as THREE from 'three';
import { rot } from './physics.js';
const V3 = THREE.Vector3, RATE = 20, MAX = RATE * 240, N = 19, lerp = (a, b, t) => a + (b - a) * t;
export const SHOTS = { auto: 'Otomatik', flyby: 'Yanından geçiş', orbit: 'Çevresinde dön', wing: 'Kuyruktan', lead: 'Önünden', high: 'Yukarıdan', chase: 'Takip' };
export class Recorder { // son dört dakika, saniyede 20 örnek
  constructor() { this.b = new Float32Array(MAX * N); this.clear(); }
  clear() { this.n = 0; this.acc = 1; }
  get len() { return Math.max(0, Math.min(this.n, MAX) - 1) / RATE; }
  push(dt, a, smoke) {
    this.acc += dt; if (this.acc < 1 / RATE) return; this.acc = this.acc > 0.2 ? 0 : this.acc - 1 / RATE; const o = (this.n++ % MAX) * N, b = this.b;
    b.set(a.pos, o); b.set(a.q, o + 3); b.set([a.vel[0], a.vel[1], a.vel[2], a.engine, a.ail, a.elev, a.rud, a.flaps, a.gearPos, a.throttle, a.trim, (a.crashed ? 1 : 0) + (smoke ? 2 : 0) + (a.ground ? 4 : 0)], o + 7);
  }
  /** t saniyesindeki durumu verilen uçağa yazar; duman açıksa true döner */
  read(t, a) {
    const cnt = Math.min(this.n, MAX); if (!cnt) return false; const base = this.n - cnt, f = Math.min(cnt - 1, Math.max(0, t * RATE)), i = Math.min(cnt - 1, Math.floor(f)), j = Math.min(cnt - 1, i + 1), u = f - i, A = ((base + i) % MAX) * N, B = ((base + j) % MAX) * N, b = this.b, g = (k) => lerp(b[A + k], b[B + k], u);
    a.pos = [g(0), g(1), g(2)]; let d = 0; for (let k = 3; k < 7; k++) d += b[A + k] * b[B + k]; const s = d < 0 ? -1 : 1, q = [3, 4, 5, 6].map((k) => lerp(b[A + k], b[B + k] * s, u)), l = Math.hypot(...q) || 1; a.q = q.map((v) => v / l);
    a.vel = [g(7), g(8), g(9)]; ['engine', 'ail', 'elev', 'rud', 'flaps', 'gearPos', 'throttle', 'trim'].forEach((k, m) => (a[k] = g(10 + m))); const fl = b[A + 18]; a.crashed = fl & 1 ? 'kaza' : null; a.ground = !!(fl & 4); return !!(fl & 2);
  }
}
export class Director {
  constructor(world) { this.w = world; this.kind = 'auto'; this.reset(); }
  reset() { this.i = -1; this.end = -1; this.start = 0; this.shot = null; }
  next(t, rec, ac, probe) {
    const list = ['flyby', 'lead', 'flyby', 'wing', 'orbit', 'flyby', 'high', 'chase'], agl = ac.agl; let k = this.kind; this.i++; if (k === 'auto') { k = list[this.i % list.length]; if (k === 'high' && agl < 120) k = 'orbit'; }
    const s = ac.spec, side = this.i % 2 ? 1 : -1, dur = k === 'flyby' ? Math.max(5, Math.min(8, 420 / Math.max(ac.speed, 40) + 3)) : 7; this.start = t; this.end = t + dur; this.shot = { k, side, a: ac.heading + side * 0.9 };
    if (k === 'flyby') { rec.read(Math.min(rec.len, t + dur * 0.52), probe); const f = rot(probe.q, [0, 0, -1]), l = Math.hypot(f[0], f[2]) || 1, d = s.cam * 1.1 + 6; let x = probe.pos[0] + (-f[2] / l) * d * side, z = probe.pos[2] + (f[0] / l) * d * side, y = Math.max(this.w.height(x, z) + 2.2, probe.pos[1] - s.cam * 0.35); for (let n = 0; n < 40 && this.w.hit(x, y - 1, z); n++) y += 4; this.shot.p = new V3(x, y, z); }
  }
  /** Kamerayı yerleştirir, görüş açısını döndürür */
  place(cam, t, dt, rec, ac, probe) {
    if (!this.shot || t >= this.end || t < this.start || this.last !== this.kind) { this.last = this.kind; this.next(t, rec, ac, probe); } const S = this.shot, p = new V3(...ac.pos), r = ac.spec.cam, e = t - this.start, hd = ac.heading, off = (a, d, h) => new V3(p.x + Math.sin(a) * d, p.y + h, p.z - Math.cos(a) * d); cam.up.set(0, 1, 0);
    if (S.k === 'flyby') { cam.position.copy(S.p); cam.lookAt(p); return Math.max(8, Math.min(62, (2 * Math.atan((r * 0.95) / Math.max(1, S.p.distanceTo(p))) * 180) / Math.PI)); }
    if (S.k === 'orbit') { cam.position.copy(off(S.a + e * 0.16 * S.side, r * 1.35, r * 0.28)); cam.lookAt(p); return 48; }
    if (S.k === 'wing') { const q = new THREE.Quaternion(...ac.q), h = ac.spec.hull, b = ac.spec.b; cam.position.set(S.side * b * 0.3, r * 0.16 + 0.6, h[1][2] + r * 0.2).applyQuaternion(q).add(p); const L = new V3(-S.side * b * 0.1, -r * 0.02, -r * 2).applyQuaternion(q).add(p); cam.up.set(0, 1, 0).applyQuaternion(q); cam.lookAt(L); return 66; }
    if (S.k === 'lead') { cam.position.copy(off(hd + S.side * (0.38 + e * 0.05), r * 1.25, r * (0.12 + e * 0.02))); cam.lookAt(p); return 42; }
    if (S.k === 'high') { const h = r * 3 + 40; cam.position.copy(off(hd + Math.PI, h * 0.55, h)); cam.lookAt(p.x + Math.sin(hd) * r, p.y, p.z - Math.cos(hd) * r); return 52; }
    S.h = S.h === undefined ? hd : S.h + Math.atan2(Math.sin(hd - S.h), Math.cos(hd - S.h)) * (1 - Math.exp(-dt * 2.5)); cam.position.copy(off(S.h + Math.PI, r * 0.95, r * 0.16)); cam.lookAt(p.x, p.y + r * 0.08, p.z); return 60;
  }
}
/** Görüntüyü paylaşım menüsüyle ya da indirerek verir */
export const canShare = (f) => { try { return !!navigator.canShare?.({ files: [f] }); } catch { return false; } };
export function download(f) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
export class VideoRec {
  static get type() { return typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream ? null : ['video/mp4;codecs=avc1.64002a,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)); }
  start(canvas, sound, done) {
    const type = VideoRec.type, st = canvas.captureStream(30), au = sound.stream?.(); if (au) for (const t of au.getAudioTracks()) st.addTrack(t); const L = []; this.r = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: 14e6 }); this.r.ondataavailable = (e) => e.data.size && L.push(e.data); this.r.onstop = () => { this.r = null; const ext = type.includes('mp4') ? 'mp4' : 'webm'; done(new File(L, `adana-ucus.${ext}`, { type: type.split(';')[0] })); }; this.r.start(1000);
  }
  get on() { return !!this.r; }
  stop() { if (this.r?.state === 'recording') this.r.stop(); }
}
