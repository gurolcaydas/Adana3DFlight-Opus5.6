// Uçak yapı takımı: kesitlerden örülen gövde ve kanat, hareketli yüzeyler, pervane, tekerlek, çıkartma, ışık.
import * as THREE from 'three';
export const V3 = THREE.Vector3, v = (x, y, z) => new V3(x, y, z);

// Üçgen yönünü hacim işaretinden düzeltir: dış yüz hep dışarı baksın
function outward(g) {
  const p = g.attributes.position.array, ix = g.index.array; let cx = 0, cy = 0, cz = 0, V = 0; const n = p.length / 3; for (let i = 0; i < p.length; i += 3) { cx += p[i] / n; cy += p[i + 1] / n; cz += p[i + 2] / n; }
  for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], ax = p[a] - cx, ay = p[a + 1] - cy, az = p[a + 2] - cz, bx = p[b] - cx, by = p[b + 1] - cy, bz = p[b + 2] - cz, dx = p[c] - cx, dy = p[c + 1] - cy, dz = p[c + 2] - cz; V += ax * (by * dz - bz * dy) + ay * (bz * dx - bx * dz) + az * (bx * dy - by * dx); }
  if (V < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } return g;
}
export function loft(sections, { seg = 32, exp = 2, sub = 5 } = {}) { // [z, yarı en, yarı boy, y, üs]
  const n = sections.length, S = [], get = (i) => sections[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub; k++) { const t = k / sub, [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)]; S.push([0, 1, 2, 3, 4].map((q) => { const f = (s) => s[q] ?? exp; if (q === 0) return b[0] + (c[0] - b[0]) * t; const h = c[0] - b[0] || 1e-3, m0 = i ? ((f(c) - f(a)) / (c[0] - a[0] || 1)) * h : f(c) - f(b), m1 = i < n - 2 ? ((f(d) - f(b)) / (d[0] - b[0] || 1)) * h : f(c) - f(b), t2 = t * t, t3 = t2 * t; const r = (2 * t3 - 3 * t2 + 1) * f(b) + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * f(c) + (t3 - t2) * m1; return q === 1 || q === 2 ? Math.max(r, 0.004) : r; })); }
  S.push([...sections[n - 1].slice(0, 4), sections[n - 1][4] ?? exp]);
  const pos = [], uv = [], idx = [], z0 = S[0][0], L = S[S.length - 1][0] - z0, w = seg + 1;
  for (const [z, a, b, y, e] of S) for (let j = 0; j <= seg; j++) { const t = (j / seg) * 6.283185, s = Math.sin(t), c = -Math.cos(t), p = 2 / e; pos.push(Math.sign(s) * Math.abs(s) ** p * a, y + Math.sign(c) * Math.abs(c) ** p * b, z); uv.push((z - z0) / L, j / seg); }
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * w + j; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); outward(g); g.computeVertexNormals();
  const N = g.attributes.normal; for (let i = 0; i < S.length; i++) { const a = i * w, b = a + seg, q = new V3().fromBufferAttribute(N, a).add(new V3().fromBufferAttribute(N, b)).normalize(); N.setXYZ(a, q.x, q.y, q.z); N.setXYZ(b, q.x, q.y, q.z); } return g;
}
// Kanat dilimi: P0/P1 hücum kenarı noktaları, c0/c1 veter, th kalınlık oranı, f0..f1 veter aralığı, up kalınlık yönü
const thick = (x) => 5 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
export function slab(P0, P1, c0, c1, th, f0 = 0, f1 = 1, up = v(0, 1, 0), origin = null, camber = 0.018) {
  const n = 9, prof = []; for (let i = 0; i <= n; i++) { const q = i / n, x = f0 + (f1 - f0) * (f0 === 0 ? 1 - Math.cos((q * Math.PI) / 2) : q); prof.push([x, thick(x) * th + camber * Math.sin(Math.PI * x)]); } for (let i = n; i >= 0; i--) { const x = prof[i][0]; prof.push([x, -thick(x) * th + camber * Math.sin(Math.PI * x)]); }
  const ring = (P, c) => prof.map(([x, y]) => new V3(P.x, P.y, P.z + x * c).addScaledVector(up, y * c)), A = ring(P0, c0), B = ring(P1, c1), pos = [], idx = [], m = prof.length, o = origin || v(0, 0, 0); for (const p of [...A, ...B, ...A, ...B]) pos.push(p.x - o.x, p.y - o.y, p.z - o.z);
  const flip = new V3().subVectors(P1, P0).cross(v(0, 0, 1)).dot(up) > 0; const T = (a, b, c) => (flip ? idx.push(a, c, b) : idx.push(a, b, c)); for (let i = 0; i < m; i++) { const j = (i + 1) % m; T(i, j, m + i); T(j, m + j, m + i); } for (let i = 1; i < m - 1; i++) { T(2 * m, 2 * m + i + 1, 2 * m + i); T(3 * m, 3 * m + i, 3 * m + i + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push((pos[i] + o.x + (pos[i + 1] + o.y) * 0.7) * 0.1, (pos[i + 2] + o.z) * 0.1); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); outward(g); g.computeVertexNormals(); return g;
}
const flagCanvas = () => { const c = document.createElement('canvas'); c.width = 192; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#e30a17'; x.fillRect(0, 0, 192, 128); x.fillStyle = '#fff'; x.beginPath(); x.arc(64, 64, 32, 0, 7); x.fill(); x.fillStyle = '#e30a17'; x.beginPath(); x.arc(72, 64, 25.6, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i < 5; i++) { const a = Math.PI + (i * 4 * Math.PI) / 5; x.lineTo(108.7 + 16 * Math.cos(a), 64 + 16 * Math.sin(a)); } x.fill(); return c; };

export class Kit {
  constructor() { this.g = new THREE.Group(); this.surf = { ailL: [], ailR: [], flap: [], elev: [], rud: [] }; this.gear = []; this.props = []; this.flames = []; this.nozzles = []; this.mats = {}; this.tx = {}; }
  mat(color, o = {}) { const k = color + JSON.stringify(o); return (this.mats[k] ||= new THREE.MeshStandardMaterial({ color, metalness: 0.15, roughness: 0.38, shadowSide: THREE.DoubleSide, ...o })); }
  add(geo, mat, x = 0, y = 0, z = 0, parent = this.g) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; }
  body(sections, opt, len, paint) { // paint(ctx, X(z), Y(v), W, H)
    const W = 2048, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), z0 = sections[0][0], L = sections[sections.length - 1][0] - z0, X = (z) => ((z - z0) / L) * W, Y = (q) => (1 - q) * H;
    // iki yanı okunur yazıyla boyar: draw(ctx, k) içinde x = -z*k (k, metre başına piksel; sol yanda işaret ters)
    const sides = (z, q, draw) => { const kx = W / L; x.save(); x.translate(X(z), Y(q)); x.scale(-1, 1); draw(x, kx); x.restore(); x.save(); x.translate(X(z), Y(1 - q)); x.scale(1, -1); draw(x, -kx); x.restore(); };
    paint(x, X, Y, W, H, sides); x.lineWidth = 1; const zs = Math.max(0.55, L / 26);
    for (let z = z0 + zs; z < z0 + L - zs; z += zs) { x.strokeStyle = 'rgba(20,26,32,.20)'; x.beginPath(); x.moveTo(X(z), 0); x.lineTo(X(z), H); x.stroke(); x.strokeStyle = 'rgba(255,255,255,.16)'; x.beginPath(); x.moveTo(X(z) + 1.5, 0); x.lineTo(X(z) + 1.5, H); x.stroke(); }
    x.strokeStyle = 'rgba(20,26,32,.13)'; for (const q of [0.08, 0.19, 0.33, 0.42, 0.58, 0.67, 0.81, 0.92]) { x.beginPath(); x.moveTo(X(z0 + L * 0.06), Y(q)); x.lineTo(X(z0 + L * 0.95), Y(q)); x.stroke(); }
    let sd = 5; const rn = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 240; i++) { const a = rn() * W, b = rn() * H, l = 20 + rn() * 130, g = x.createLinearGradient(a, 0, a + l, 0); g.addColorStop(0, `rgba(40,34,26,${0.05 + rn() * 0.06})`); g.addColorStop(1, 'rgba(40,34,26,0)'); x.fillStyle = g; x.fillRect(a, b, l, 1 + rn() * 5); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.MeshPhysicalMaterial({ map: t, metalness: 0.05, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.12, shadowSide: THREE.DoubleSide }); this.bodyMat = m; return this.add(loft(sections, opt), m);
  }
  /** İki yanlı kanat; cuts: [ad, açıklık0, açıklık1] hareketli parçalar */
  wing({ x0, y0, z0, c0, x1, y1, z1, c1, th = 0.12, cut = 0.76, cuts = [], mat, moveMat = mat, camber }) {
    for (const s of [1, -1]) {
      const P0 = v(s * x0, y0, z0), P1 = v(s * x1, y1, z1), at = (t) => P0.clone().lerp(P1, t), ch = (t) => c0 + (c1 - c0) * t; this.add(slab(P0, P1, c0, c1, th, 0, cuts.length ? cut : 1, undefined, null, camber), mat);
      let last = 0; for (const [name, a, b] of [...cuts, [null, 1, 1]]) {
        if (cuts.length && a > last + 0.002) this.add(slab(at(last), at(a), ch(last), ch(a), th, cut, 1, undefined, null, camber), mat); last = b; if (!name) break;
        const h0 = at(a).add(v(0, 0, ch(a) * cut)), h1 = at(b).add(v(0, 0, ch(b) * cut)), m = this.add(slab(at(a), at(b), ch(a), ch(b), th * 0.96, cut + 0.004, 1, undefined, h0, camber), moveMat, h0.x, h0.y, h0.z);
        m.userData.axis = new V3().subVectors(h1, h0).normalize().multiplyScalar(s); this.surf[name === 'ail' ? (s > 0 ? 'ailR' : 'ailL') : name].push(m);
      }
    }
  }
  fin({ y0, z0, c0, y1, z1, c1, x = 0, x1 = x, th = 0.1, cut = 0.72, mat, rudMat = mat, ra = 0.05, rb = 0.97, rud = true }) {
    const P0 = v(x, y0, z0), P1 = v(x1, y1, z1), up = v(1, 0, 0), at = (t) => P0.clone().lerp(P1, t), ch = (t) => c0 + (c1 - c0) * t; this.add(slab(P0, P1, c0, c1, th, 0, rud ? cut : 1, up, null, 0), mat); if (!rud) return;
    this.add(slab(at(0), at(ra), ch(0), ch(ra), th, cut, 1, up, null, 0), mat); this.add(slab(at(rb), at(1), ch(rb), ch(1), th, cut, 1, up, null, 0), mat); const h0 = at(ra).add(v(0, 0, ch(ra) * cut)), h1 = at(rb).add(v(0, 0, ch(rb) * cut)), m = this.add(slab(at(ra), at(rb), ch(ra), ch(rb), th * 0.96, cut + 0.004, 1, up, h0, 0), rudMat, h0.x, h0.y, h0.z); m.userData.axis = new V3().subVectors(h1, h0).normalize(); this.surf.rud.push(m);
  }
  flagArt() { return (this.fc ||= flagCanvas()); }
  flag(x, y, z, w) { const t = new THREE.CanvasTexture((this.fc ||= flagCanvas())); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }); for (const s of [1, -1]) { const p = this.add(new THREE.PlaneGeometry(w, w / 1.5), m, s * x, y, z); p.rotation.y = (s * Math.PI) / 2; p.castShadow = false; } }
  prop(z, y, r, blades, col = 0x23262a, spin = 0xd8d8d8, { x: px = 0, hub = 0.17, long = 1.7, tip = '240,190,40' } = {}) {
    const p = new THREE.Group(); p.position.set(px, y, z); this.g.add(p); const bl = new THREE.Group(); p.add(bl); for (let i = 0; i < blades; i++) { const h = new THREE.Group(); h.rotation.z = (i / blades) * 6.283; bl.add(h); const g = new THREE.BoxGeometry(r * 0.085, r * 0.92, 0.035).translate(0, r * 0.52, 0), a = g.attributes.position; for (let k = 0; k < a.count; k++) { const t = a.getY(k) / r, w = 0.5; const x0 = a.getX(k), z0 = a.getZ(k); a.setXYZ(k, x0 * Math.cos(w * (1 - t)) + z0, a.getY(k), x0 * Math.sin(w * (1.4 - t)) + z0); } this.add(g, this.mat(col), 0, 0, 0, h); }
    this.add(new THREE.SphereGeometry(r * hub, 24, 14).scale(1, 1, long), this.mat(spin, { metalness: 0.7, roughness: 0.25 }), 0, 0, 0, p);
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), G = x.createRadialGradient(64, 64, 6, 64, 64, 64); G.addColorStop(0, 'rgba(30,30,34,.35)'); G.addColorStop(0.86, 'rgba(40,40,44,.16)'); G.addColorStop(0.9, `rgba(${tip},.32)`); G.addColorStop(0.97, `rgba(${tip},.25)`); G.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = G; x.fillRect(0, 0, 128, 128); const d = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, side: THREE.DoubleSide, depthWrite: false })); d.position.z = -0.03; p.add(d); this.props.push({ bl, d });
  }
  wheel(x, y, z, r, w, strutTop, { spat = null, double = 0, col = 0x8b9095, retract = null } = {}) { // y: temas noktası
    const g = new THREE.Group(); g.position.set(x, strutTop, z); this.g.add(g); const cy = y - strutTop + r, tire = this.mat(0x17181a, { roughness: 0.9, metalness: 0 }), hub = this.mat(0xb8bcc0, { metalness: 0.6 }); for (const o of double ? [-double, double] : [0]) { this.add(new THREE.CylinderGeometry(r, r, w, 20).rotateZ(Math.PI / 2), tire, o, cy, 0, g); this.add(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w * 1.06, 14).rotateZ(Math.PI / 2), hub, o, cy, 0, g); }
    if (strutTop - y > r) this.add(new THREE.CylinderGeometry(r * 0.17, r * 0.2, -cy, 8).translate(0, cy / 2, 0), this.mat(col), 0, 0, 0, g); if (spat) this.add(loft([[-r * 1.7, 0.02, 0.02, 0], [-r * 1.1, w * 0.75, r * 0.75, 0.02], [0, w * 0.95, r * 0.95, 0.04], [r * 1.3, w * 0.6, r * 0.55, 0.05], [r * 2.3, 0.02, 0.05, 0.05]], { seg: 16 }), spat, 0, cy + r * 0.25, 0, g); this.gear.push({ g, retract }); return g;
  }
  /** Jet lülesi, iç ateşi ve art yakıcı alevi */
  burner(x, y, z, r, mat, len = 1) {
    this.add(new THREE.CylinderGeometry(r, r * 0.8, r * 1.5, 28, 1, true).rotateX(-Math.PI / 2), mat, x, y, z); this.nozzles.push(this.add(new THREE.CircleGeometry(r * 0.88, 24), new THREE.MeshBasicMaterial({ color: 0x120a06 }), x, y, z - r * 0.55));
    for (const [q, l, c, o] of [[0.68, 8.4 * r, 0xff7a2a, 0.28], [0.44, 5.5 * r, 0x8fb4ff, 0.6]]) { const L = l * len, f = new THREE.Mesh(new THREE.ConeGeometry(q * r, L, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, L / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: 2 })); f.position.set(x, y, z + r * 0.5); this.g.add(f); this.flames.push(f); }
  }
  tex(name, w, h, draw) { if (!this.tx[name]) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = (this.tx[name] = new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; } return this.tx[name]; }
  /** Yüzeye oturan çıkartma: o noktasından dir yönüne ışın atar; U sağ, V yukarı */
  decal(tex, o, dir, U, V, w, h, { n = 10, step = 0.1 } = {}) {
    if (!this.solid) { this.g.updateMatrixWorld(true); this.solid = []; this.g.traverse((m) => m.isMesh && m.castShadow && this.solid.push(m)); const G = new Set(this.gear.map((q) => q.g)); this.solid = this.solid.filter((m) => !G.has(m.parent)); for (const m of this.solid) m.geometry.computeBoundingBox(); }
    const rc = new THREE.Raycaster(), P = [], uv = [], D = [], idx = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const p = o.clone().addScaledVector(U, (i / n - 0.5) * w).addScaledVector(V, (j / n - 0.5) * h); rc.set(p, dir); const q = rc.intersectObjects(this.solid, false)[0]; D.push(q ? q.distance : -1); const e = q ? q.point : p; P.push(e.x - dir.x * 0.006, e.y - dir.y * 0.006, e.z - dir.z * 0.006); uv.push(i / n, j / n); }
    const T = (a, b, c) => { const d = [D[a], D[b], D[c]]; if (Math.min(...d) >= 0 && Math.max(...d) - Math.min(...d) < step) idx.push(a, b, c); }; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; T(a, a + 1, b); T(a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = this.add(g, (this.mats['d' + tex.id] ||= new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }))); m.castShadow = false; return m;
  }
  /** Kanat üstü ve altı; x sancak yönü */
  wingMark(tex, x, z, w, h = w, { under = true, both = true } = {}) { for (const s of both ? [1, -1] : [1]) { this.decal(tex, v(s * x, 6, z), v(0, -1, 0), v(1, 0, 0), v(0, 0, -1), w, h); if (under) this.decal(tex, v(s * x, -6, z), v(0, 1, 0), v(-1, 0, 0), v(0, 0, -1), w, h); } }
  sideMark(tex, y, z, w, h = w, o) { for (const s of [1, -1]) this.decal(tex, v(s * 6, y, z), v(-s, 0, 0), v(0, 0, -s), v(0, 1, 0), w, h, o); }
  strut(a, b, r, mat, squash = 1) { const d = new V3().subVectors(b, a), m = this.add(new THREE.CylinderGeometry(r, r, d.length(), 10).scale(squash, 1, 1), mat); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(v(0, 1, 0), d.normalize()); return m; }
  lights(L, R, T, B, land) { // iskele kırmızı, sancak yeşil, kuyruk beyaz, tepe lambası, iniş farı
    this.lt = []; const mk = (p, col, s, fn) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: (Kit.dot ||= dotTexture()), color: col, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); m.position.copy(p); m.scale.setScalar(s); this.g.add(m); this.lt.push({ m, s, fn }); };
    const k = Math.max(0.6, R.x / 6); mk(L, 0xff2010, 0.9 * k, () => 1); mk(R, 0x10ff50, 0.9 * k, () => 1); mk(T, 0xffffff, 0.7 * k, () => 1); mk(B, 0xff2a18, 1.3 * k, (t) => ((t * 0.9) % 1 < 0.12 ? 1.6 : 0)); for (const p of [L, R]) mk(p.clone().add(v(0, 0, 0.3)), 0xffffff, 1.7 * k, (t) => ((t * 0.8 + 0.5) % 1 < 0.05 ? 1.6 : 0)); this.land = land;
    const sp = (this.spot = new THREE.SpotLight(0xfff0d8, 0, 420, 0.32, 0.6, 1.1)); sp.position.copy(land); sp.target.position.copy(land).add(v(0, -9, -60)); this.g.add(sp, sp.target);
  }
}
function dotTexture() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.75)'); g.addColorStop(0.5, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
export const GLASS = '#141c24', font = (px, w = 700) => `${w} ${px}px "Archivo", Arial, sans-serif`;
export const glassGrad = (x, y0, y1) => { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, '#31475a'); g.addColorStop(1, GLASS); return g; };
