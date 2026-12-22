// Seyhan Turu: nehir boyunca süreli kapı parkuru. Çizim ve arayüzden bağımsızdır; testler doğrudan çalıştırır.
export const PENALTY = 5; // kaçan her kapı için eklenen saniye
// [x, z, yerden yükseklik, ad]. Yükseklikler bilerek değişir: alçalıp yeniden tırmanmak gerekir.
const SLOW = [[410, 2650, 60, ''], [470, 1960, 34, ''], [465, 1531, 48, 'Taşköprü'], [540, 950, 66, 'Merkez Camii'], [700, 400, 42, 'Merkez Park'], [650, -250, 85, ''], [400, -1000, 40, ''], [-120, -1750, 75, ''], [-520, -2500, 36, ''], [-130, -3080, 70, ''], [570, -4230, 62, 'Seyhan Barajı'], [-481, -5138, 45, 'Sevgi Adası']];
const FAST = [[470, 1800, 110, 'Taşköprü'], [640, 500, 85, 'Merkez Park'], [420, -950, 130, ''], [-430, -2500, 90, ''], [570, -4230, 125, 'Seyhan Barajı'], [100, -6700, 80, 'Seyhan Gölü']];
const JET = [[470, 1700, 110, 'Taşköprü'], [600, 100, 90, 'Merkez Park'], [250, -1700, 130, ''], [-250, -3500, 100, ''], [-250, -5300, 85, 'Seyhan Gölü'], [350, -7500, 110, '']];
const MEDALS = [['Altın', 1.1], ['Gümüş', 1.3], ['Bronz', 1.6]];

/** Uçağın hızına uygun parkur: kapılar, başlangıç ve madalya süreleri */
export function course(spec, height) {
  // Tam gazda (kolay mod) dönüş yarıçapı: geniş dönen uçak yumuşak parkuru alır
  const turn = (spec.vMax * 0.92) ** 2 / (9.81 * Math.tan(((spec.maxG > 5 ? 72 : 55) * Math.PI) / 180) * 1.35), fast = spec.vCruise > 100, jet = turn > 1500, R = Math.round(jet ? 115 : fast ? 42 + spec.vCruise * 0.22 : 27 + spec.vCruise * 0.2), P = turn > 1000 ? JET : fast ? FAST : SLOW;
  const dir = (a, b) => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z); return [x / l, z / l, l]; };
  const gates = P.map((p, i) => {
    const a = i ? dir(P[i - 1], p) : dir(p, P[1]), b = i < P.length - 1 ? dir(p, P[i + 1]) : a, nx = a[0] + b[0], nz = a[1] + b[1], l = Math.hypot(nx, nz);
    return { x: p[0], z: p[1], y: height(p[0], p[1]) + Math.max(p[2], R * 0.8 + 8), nx: nx / l, nz: nz / l, r: R, name: p[3] };
  });
  const g = gates[0], back = spec.vCruise * 8, start = { x: g.x - g.nx * back, z: g.z - g.nz * back, heading: Math.atan2(g.nx, -g.nz), alt: g.y + 45 };
  let len = back; for (let i = 1; i < P.length; i++) len += dir(P[i - 1], P[i])[2];
  const par = len / (spec.vMax * 0.92); // Kapı düzlemi near'dan yakında geçilirse "kaçtı" sayılır, daha uzaktaysa kapı bekler
  return { gates, start, len, near: Math.max(700, turn * 1.5), medals: MEDALS.map(([n, k]) => [n, Math.round(par * (jet ? k + 0.1 : k))]) };
}
export const clock = (t) => { const d = Math.round(t * 10), m = Math.floor(d / 600); return `${m}:${String(Math.floor((d % 600) / 10)).padStart(2, '0')},${d % 10}`; };
export const signed = (t) => `${t < 0 ? '−' : '+'}${Math.abs(t).toFixed(1).replace('.', ',')}`;

export class Tour {
  constructor() { this.on = false; }
  begin(c, best = null) { this.c = c; this.best = best; this.on = true; this.i = 0; this.t = 0; this.miss = 0; this.splits = []; this.last = null; }
  stop() { this.on = false; }
  get gate() { return this.on ? this.c.gates[this.i] : null; }
  get time() { return this.t + this.miss * PENALTY; }
  /** Kazadan sonra dönülecek yer: son geçilen kapı, yoksa başlangıç; burun sıradaki kapıya bakar */
  resume() { const p = this.i ? this.c.gates[this.i - 1] : null, g = this.gate; if (!p) return this.c.start; return { x: p.x, z: p.z, heading: Math.atan2(g.x - p.x, -(g.z - p.z)), alt: p.y + 25 }; }
  /** Konumu işler; kapı düzlemi geçilince { ok, gate, i, delta, done } döner, yoksa null */
  update(dt, pos) {
    if (!this.on) return null; this.t += dt; const g = this.gate, s = (pos[0] - g.x) * g.nx + (pos[2] - g.z) * g.nz, a = this.last; this.last = { s, p: [...pos] };
    if (!a || a.s >= 0 || s < 0) return null;
    const k = a.s / (a.s - s), P = [0, 1, 2].map((j) => a.p[j] + (pos[j] - a.p[j]) * k), side = -(P[0] - g.x) * g.nz + (P[2] - g.z) * g.nx, off = Math.hypot(side, P[1] - g.y);
    if (Math.abs(side) > this.c.near) return null;
    const ok = off <= g.r, i = this.i; if (!ok) this.miss++; this.splits.push(this.time); this.i++; this.last = null;
    const e = { ok, gate: g, i, side, dy: P[1] - g.y, delta: this.best ? this.time - this.best.s[i] : null, done: this.i === this.c.gates.length }; if (e.done) this.on = false; return e;
  }
  /** Bitiş özeti */
  result() { const t = this.time, M = this.c.medals, k = M.findIndex((m) => t <= m[1]); const up = k === 0 ? null : M[k < 0 ? M.length - 1 : k - 1]; return { t, medal: k < 0 ? null : M[k][0], up, record: !this.best || t < this.best.t, miss: this.miss, n: this.c.gates.length }; }
}
