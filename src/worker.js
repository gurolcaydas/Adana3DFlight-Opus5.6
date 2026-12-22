// Şehir geometrisini arka planda kurar: binalar, yollar, sokak lambaları.
import earcut from '../vendor/earcut.js';
import { Terrain, X0, Z0, TILE } from './terrain.js';

let terrain, bBuf, rBuf, ntx, ntz, lodKeep = 1;
const RT = 2000, DC = 200; // yol karosu, ayrıntı hücresi (m)
const parked = new Map();

// Yeniden kullanılan büyüyen diziler
let cap = 1 << 16, icap = 1 << 17;
let P = new Int16Array(cap * 4), N = new Int8Array(cap * 4), U = new Int16Array(cap * 2), D = new Uint8Array(cap * 4), I = new Uint32Array(icap), nv = 0, ni = 0;
const grow = (A, n) => { const B = new A.constructor(n); B.set(A); return B; };
function vert(x, y, z, nx, ny, nz, u, v, a, b, c, d) {
  if (nv >= cap) { cap *= 2; P = grow(P, cap * 4); N = grow(N, cap * 4); U = grow(U, cap * 2); D = grow(D, cap * 4); }
  const i = nv * 4;
  P[i] = x; P[i + 1] = y; P[i + 2] = z; N[i] = nx * 127; N[i + 1] = ny * 127; N[i + 2] = nz * 127;
  U[nv * 2] = u; U[nv * 2 + 1] = v; D[i] = a; D[i + 1] = b; D[i + 2] = c; D[i + 3] = d;
  return nv++;
}
function tri(a, b, c) { if (ni + 3 > icap) { icap *= 2; I = grow(I, icap); } I[ni++] = a; I[ni++] = b; I[ni++] = c; }
// D: [parça(0 duvar,1 düz çatı,2 kiremit,3 beton), renk tohumu, tür, kat sayısı]

const polyArea = (pts, n) => { let a = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1]; } return Math.abs(a) / 200; };
const isHip = (pts, n, h, type, seed, area) => n === 4 && type === 0 && area > 45 && area < 420 && h < 19 && seed % 100 < (h < 8 ? 40 : 26); // kırma çatılı ev
function building(pts, n, h, type, seed, ox, oz) { // pts: karo-yerel, 0.1 m
  let lo = 1e9, hi = -1e9, cx = 0, cz = 0;
  for (let i = 0; i < n; i++) { const g = terrain.height(ox + pts[i * 2] / 10, oz + pts[i * 2 + 1] / 10); if (g < lo) lo = g; if (g > hi) hi = g; cx += pts[i * 2]; cz += pts[i * 2 + 1]; }
  cx /= n; cz /= n;
  const y0 = (lo - 0.6) * 10, y1 = Math.max(hi + 2.4, lo + h) * 10, H = (y1 - y0) / 10, fl = Math.max(1, Math.round(H / 3.1));
  const area = polyArea(pts, n), hip = isHip(pts, n, h, type, seed, area), par = hip || area < 40 ? 0 : type === 1 ? 6 : 8, yw = y1 + par, v1 = Math.round((fl + (par / 10) * (fl / H)) * 64);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = pts[i * 2], az = pts[i * 2 + 1], bx = pts[j * 2], bz = pts[j * 2 + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    if (L < 1) continue;
    const nx = dz / L, nz = -dx / L, bays = Math.max(1, Math.round(L / (type === 1 ? 55 : 33))), u1 = Math.min(bays * 64, 32000), pt = L < 14 ? 3 : 0;
    const a = vert(ax, y0, az, nx, 0, nz, 0, 0, pt, seed, type, fl), b = vert(ax, yw, az, nx, 0, nz, 0, v1, pt, seed, type, fl),
      c = vert(bx, yw, bz, nx, 0, nz, u1, v1, pt, seed, type, fl), d = vert(bx, y0, bz, nx, 0, nz, u1, 0, pt, seed, type, fl);
    tri(a, b, c); tri(a, c, d);
  }
  // Çatı
  const e = (i, j) => Math.hypot(pts[i * 2] - pts[j * 2], pts[i * 2 + 1] - pts[j * 2 + 1]);
  if (hip) {
    const s = e(0, 1) >= e(1, 2) ? 0 : 1, q = [0, 1, 2, 3].map((k) => { const m = (k + s) % 4; return [pts[m * 2], pts[m * 2 + 1]]; });
    const w = Math.min(e(s, (s + 1) % 4), e((s + 1) % 4, (s + 2) % 4)), Lg = Math.max(e(0, 1), e(1, 2)), t = Math.min(0.5, (w * 0.5) / Lg);
    const m0 = [(q[3][0] + q[0][0]) / 2, (q[3][1] + q[0][1]) / 2], m1 = [(q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2];
    const r0 = [m0[0] + (m1[0] - m0[0]) * t, m0[1] + (m1[1] - m0[1]) * t], r1 = [m1[0] + (m0[0] - m1[0]) * t, m1[1] + (m0[1] - m1[1]) * t], yr = y1 + w * 0.24;
    const face = (...vs) => {
      const [A, B, C] = vs, ux = B[0] - A[0], uy = B[2] - A[2], uz = B[1] - A[1], wx = C[0] - A[0], wy = C[2] - A[2], wz = C[1] - A[1];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const f = ny < 0 ? -1 : 1, l = f / (Math.hypot(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l;
      const id = vs.map((p) => vert(p[0], p[2], p[1], nx, ny, nz, 0, 0, 2, seed, type, fl));
      for (let k = 1; k < id.length - 1; k++) f > 0 ? tri(id[0], id[k], id[k + 1]) : tri(id[0], id[k + 1], id[k]);
    };
    const Q = q.map((p) => [p[0], p[1], y1]), R0 = [...r0, yr], R1 = [...r1, yr];
    face(Q[0], Q[1], R1, R0); face(Q[1], Q[2], R1); face(Q[2], Q[3], R0, R1); face(Q[3], Q[0], R0);
    return;
  }
  const base = nv, flat = new Array(n * 2);
  for (let i = 0; i < n; i++) { flat[i * 2] = pts[i * 2]; flat[i * 2 + 1] = pts[i * 2 + 1]; vert(pts[i * 2], y1, pts[i * 2 + 1], 0, 1, 0, 0, 0, 1, seed, type, fl); }
  const T = n === 3 ? [0, 1, 2] : earcut(flat);
  for (let i = 0; i < T.length; i += 3) {
    const [a, b, c] = [T[i], T[i + 1], T[i + 2]];
    const cr = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]);
    cr > 0 ? tri(base + a, base + c, base + b) : tri(base + a, base + b, base + c);
  }
  if (type === 0 && h > 10 && area > 110) { // merdiven kulesi / su deposu
    let L = e(0, 1) || 1, tx = (pts[2] - pts[0]) / L, tz = (pts[3] - pts[1]) / L; const s = 22, yb = y1 + 26;
    const c = [[-1, -0.8], [1, -0.8], [1, 0.8], [-1, 0.8]].map(([a, b]) => [cx + (a * tx - b * tz) * s, cz + (a * tz + b * tx) * s]);
    for (let i = 0; i < 4; i++) {
      const A = c[i], B = c[(i + 1) % 4], dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz), nx = dz / l, nz = -dx / l;
      const a = vert(A[0], y1, A[1], nx, 0, nz, 0, 0, 3, seed, type, fl), b = vert(A[0], yb, A[1], nx, 0, nz, 0, 0, 3, seed, type, fl), cc = vert(B[0], yb, B[1], nx, 0, nz, 0, 0, 3, seed, type, fl), d = vert(B[0], y1, B[1], nx, 0, nz, 0, 0, 3, seed, type, fl);
      tri(a, b, cc); tri(a, cc, d);
    }
    const r = c.map((p) => vert(p[0], yb, p[1], 0, 1, 0, 0, 0, 3, seed, type, fl)); tri(r[0], r[2], r[1]); tri(r[0], r[3], r[2]);
  }
}

function buildTile(tx, tz) {
  const dv = new DataView(bBuf), o = 4 + (tz * ntx + tx) * 8, count = dv.getUint32(o, true); let p = 4 + ntx * ntz * 8 + dv.getUint32(o + 4, true);
  if (!count) return null;
  nv = ni = 0; const keep = Math.ceil(count * lodKeep), cuts = [], ox = X0 + (tx + 0.5) * TILE, oz = Z0 + (tz + 0.5) * TILE, u8 = new Uint8Array(bBuf);
  const marks = [Math.ceil(keep * 0.1), Math.ceil(keep * 0.28), Math.ceil(keep * 0.6)];
  for (let i = 0; i < keep; i++) {
    const n = u8[p], h = u8[p + 1] / 2, type = u8[p + 2], seed = u8[p + 3];
    building(new Int16Array(bBuf, p + 4, n * 2), n, h, type, seed, ox, oz); p += 4 + n * 4;
    while (cuts.length < 3 && i + 1 === marks[cuts.length]) cuts.push(ni);
  }
  while (cuts.length < 3) cuts.push(ni); cuts.push(ni);
  let ymin = 1e9, ymax = -1e9; for (let i = 1; i < nv * 4; i += 4) { if (P[i] < ymin) ymin = P[i]; if (P[i] > ymax) ymax = P[i]; }
  return { ox, oz, cuts, ymin: ymin / 10, ymax: ymax / 10, pos: P.slice(0, nv * 4), nor: N.slice(0, nv * 4), uv: U.slice(0, nv * 2), data: D.slice(0, nv * 4), idx: nv < 65536 ? Uint16Array.from(I.subarray(0, ni)) : I.slice(0, ni) };
}

function buildRoads() {
  const u8 = new Uint8Array(rBuf), n = new DataView(rBuf).getUint32(0, true), tiles = new Map(), lamps = [], routes = [];
  let p = 4, seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < n; r++) {
    const k = u8[p], bridge = u8[p + 1], w = u8[p + 2] / 20, np = u8[p + 3], raw = new Int16Array(rBuf, p + 4, np * 2); p += 4 + np * 4;
    const key = Math.floor((raw[0] / 2 - X0) / RT) + ',' + Math.floor((raw[1] / 2 - Z0) / RT);
    let t = tiles.get(key); if (!t) { const [a, b] = key.split(',').map(Number); tiles.set(key, (t = { ox: X0 + (a + 0.5) * RT, oz: Z0 + (b + 0.5) * RT, pos: [], uv: [], idx: [], pos2: [], uv2: [], idx2: [], pos3: [], uv3: [], idx3: [] })); }
    // zemine otursun diye en çok 30 m aralıkla böl
    const X = [], Z = [], S = []; let s = 0;
    for (let i = 0; i < np; i++) {
      const x = raw[i * 2] / 2, z = raw[i * 2 + 1] / 2;
      if (i) { const px = raw[i * 2 - 2] / 2, pz = raw[i * 2 - 1] / 2, L = Math.hypot(x - px, z - pz); if (L < 0.3) continue; const m = Math.ceil(L / 30); for (let q = 1; q <= m; q++) { X.push(px + ((x - px) * q) / m); Z.push(pz + ((z - pz) * q) / m); S.push(s + (L * q) / m); } s += L; } else { X.push(x); Z.push(z); S.push(0); }
    }
    const m = X.length; if (m < 2) continue;
    const Y = X.map((x, i) => terrain.height(x, Z[i])), lift = 0.12 + (6 - Math.min(k, 6)) * 0.05;
    if (bridge && s > 12) { const a = Y[0], b = Y[m - 1], top = Math.max(a, b, ...Y), up = s > 60 ? Math.min(5.5, s * 0.03) : 0.6; for (let i = 0; i < m; i++) { const q = S[i] / s, line = a + (b - a) * q; Y[i] = Math.max(line, Y[i]) + (Math.max(0, top - line) * 0.5 + up) * Math.min(1, Math.min(q, 1 - q) * 6); } }
    const NXs = [], NZs = [];
    for (let i = 0; i < m; i++) {
      let ax = 0, az = 0; if (i) { const l = Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); ax += (X[i] - X[i - 1]) / l; az += (Z[i] - Z[i - 1]) / l; } if (i < m - 1) { const l = Math.hypot(X[i + 1] - X[i], Z[i + 1] - Z[i]); ax += (X[i + 1] - X[i]) / l; az += (Z[i + 1] - Z[i]) / l; }
      const l = Math.hypot(ax, az) || 1; NXs.push(-az / l); NZs.push(ax / l);
    }
    const minor = k === 5 || k === 6, pos = minor ? t.pos2 : t.pos, uv = minor ? t.uv2 : t.uv, idx = minor ? t.idx2 : t.idx;
    let base = pos.length / 3;
    for (let i = 0; i < m; i++) {
      const nx = NXs[i] * w, nz = NZs[i] * w, y = Y[i] + lift;
      pos.push(X[i] - nx - t.ox, y, Z[i] - nz - t.oz, X[i] + nx - t.ox, y, Z[i] + nz - t.oz); uv.push(-w, S[i], k + bridge * 16, w, S[i], k + bridge * 16);
      if (i < m - 1) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    if (k > 1 && k < 6) { // kaldırım şeridi asfaltın altına serilir
      const W2 = w + (k === 5 ? 1.35 : 2.3); base = t.pos3.length / 3;
      for (let i = 0; i < m; i++) { const nx = NXs[i] * W2, nz = NZs[i] * W2, y = Y[i] + lift - 0.03; t.pos3.push(X[i] - nx - t.ox, y, Z[i] - nz - t.oz, X[i] + nx - t.ox, y, Z[i] + nz - t.oz); t.uv3.push(-W2, S[i], W2, W2, S[i], W2); if (i < m - 1) { const a = base + i * 2; t.idx3.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    }
    if (k === 5 && !bridge && s > 25) for (const sd of [-1, 1]) { // park etmiş araçlar
      let i = 1; for (let q = 9 + rnd() * 6; q < s - 9; q += 5.6 + (rnd() < 0.55 ? rnd() * 22 : 0)) {
        while (S[i] < q) i++; const f = (q - S[i - 1]) / (S[i] - S[i - 1]), o = (w - 0.85) * sd, x = X[i - 1] + (X[i] - X[i - 1]) * f + NXs[i] * o, z = Z[i - 1] + (Z[i] - Z[i - 1]) * f + NZs[i] * o, c = Math.floor((x - X0) / DC) + ',' + Math.floor((z - Z0) / DC);
        let a = parked.get(c); if (!a) parked.set(c, (a = [])); a.push(x, Y[i - 1] + (Y[i] - Y[i - 1]) * f + lift, z, Math.atan2(X[i] - X[i - 1], Z[i] - Z[i - 1]) + (sd > 0 ? Math.PI : 0) + (rnd() - 0.5) * 0.06, rnd());
      }
    }
    if (bridge && s > 25) for (const sd of [-1, 1]) { // tabliye yan yüzü
      base = pos.length / 3;
      for (let i = 0; i < m; i++) { const x = X[i] + sd * NXs[i] * w - t.ox, z = Z[i] + sd * NZs[i] * w - t.oz, y = Y[i] + lift; pos.push(x, y + 0.7, z, x, y - 1.6, z); uv.push(0, S[i], 32, 0, S[i], 32); if (i < m - 1) { const a = base + i * 2; sd < 0 ? idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) : idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    }
    if (k < 6) { // lambalar
      const gap = [48, 42, 38, 36, 40, 55][k]; let side = rnd() < 0.5 ? 1 : -1, next = gap * rnd();
      for (let i = 1; i < m; i++) while (next < S[i]) { const q = (next - S[i - 1]) / (S[i] - S[i - 1]), x = X[i - 1] + (X[i] - X[i - 1]) * q, z = Z[i - 1] + (Z[i] - Z[i - 1]) * q, y = Y[i - 1] + (Y[i] - Y[i - 1]) * q; lamps.push(x + NXs[i] * (w + 0.8) * side, y + (k < 3 ? 10 : 7), z + NZs[i] * (w + 0.8) * side, k < 3 ? 1 : 0.6); side = -side; next += gap; }
    }
    if ((k < 5 && s > 120) || (k === 7 && s > 20)) { const f = []; for (let i = 0; i < m; i++) f.push(X[i], Y[i] + lift, Z[i], S[i]); routes.push({ k, w, len: s, p: new Float32Array(f) }); }
  }
  const out = [], tr = [];
  for (const t of tiles.values()) for (const [a, b, c, minor] of [[t.pos, t.uv, t.idx, 0], [t.pos2, t.uv2, t.idx2, 1], [t.pos3, t.uv3, t.idx3, 2]]) {
    if (!c.length) continue; const g = { ox: t.ox, oz: t.oz, minor, pos: new Float32Array(a), uv: new Float32Array(b), idx: new Uint32Array(c) }; out.push(g); tr.push(g.pos.buffer, g.uv.buffer, g.idx.buffer);
  }
  const L = new Float32Array(lamps); tr.push(L.buffer);
  postMessage({ type: 'roads', tiles: out, lamps: L, routes }, tr);
}

// Yakındaki 200 m'lik hücre için balkon, klima, güneş enerjisi ve park etmiş araç örnekleri.
// kutu: [x,y,z,açı, en,boy,derinlik,tür*256+tohum]  tür 0 balkon, 1 camlı balkon, 2 klima, 3 baca   ısıtıcı: [x,y,z,ölçek]
function detail(ci, cj) {
  const tx = Math.floor((ci * DC) / TILE), tz = Math.floor((cj * DC) / TILE), ox = X0 + (tx + 0.5) * TILE, oz = Z0 + (tz + 0.5) * TILE, cx = X0 + (ci + 0.5) * DC, cz = Z0 + (cj + 0.5) * DC, dv = new DataView(bBuf), u8 = new Uint8Array(bBuf);
  const big = [], small = [], heat = [], cars = (parked.get(ci + ',' + cj) || []).map((v, i) => (i % 5 === 0 ? v - cx : i % 5 === 2 ? v - cz : v)); let ymin = 1e9, ymax = -1e9;
  if (tx >= 0 && tz >= 0 && tx < ntx && tz < ntz) {
    const o = 4 + (tz * ntx + tx) * 8, count = Math.ceil(dv.getUint32(o, true) * lodKeep); let p = 4 + ntx * ntz * 8 + dv.getUint32(o + 4, true);
    for (let b = 0; b < count; b++) {
      const n = u8[p], h = u8[p + 1] / 2, type = u8[p + 2], seed = u8[p + 3], pts = new Int16Array(bBuf, p + 4, n * 2); p += 4 + n * 4;
      let mx = 0, mz = 0; for (let i = 0; i < n; i++) { mx += pts[i * 2]; mz += pts[i * 2 + 1]; } mx = ox + mx / n / 10; mz = oz + mz / n / 10;
      if (type !== 0 || Math.abs(mx - cx) > DC / 2 || Math.abs(mz - cz) > DC / 2) continue; const area = polyArea(pts, n); if (area < 40) continue;
      let lo = 1e9, hi = -1e9; const X = [], Z = []; for (let i = 0; i < n; i++) { X.push(ox + pts[i * 2] / 10); Z.push(oz + pts[i * 2 + 1] / 10); const g = terrain.height(X[i], Z[i]); lo = Math.min(lo, g); hi = Math.max(hi, g); }
      const y0 = lo - 0.6, y1 = Math.max(hi + 2.4, lo + h), H = y1 - y0, fl = Math.max(1, Math.round(H / 3.1)), fh = H / fl, shift = Math.floor(seed / 7); let q = seed * 7919 + b; const rnd = () => ((q = (q * 16807 + 11) % 2147483647) / 2147483647); rnd(); ymin = Math.min(ymin, y0); ymax = Math.max(ymax, y1 + 4);
      let li = 0, ll = 0; for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, dx = X[j] - X[i], dz = Z[j] - Z[i], L = Math.hypot(dx, dz); if (L > ll) { ll = L; li = i; } if (L < 3) continue;
        const bays = Math.max(1, Math.round(L / 3.3)), bw = L / bays, ux = dx / L, uz = dz / L, nx = uz, nz = -ux, yaw = Math.atan2(nx, nz), bal = seed % 5 > 1.5 && fl > 2.5;
        for (let c = 0; c < bays; c++) {
          const k3 = (c + shift) % 3; if (bal && k3 === 1) {                      // k3 1 ve 2 olan iki açıklık tek balkondur
            const two = c + 1 < bays, w = bw * (two ? 2 : 1) - 0.35, s = (c + (two ? 1 : 0.5)) * bw, d = 1.25; for (let f = 1; f < fl; f++) { const gl = rnd() < 0.13; big.push(X[i] + ux * s + (nx * d) / 2 - cx, y0 + f * fh - 0.12, Z[i] + uz * s + (nz * d) / 2 - cz, yaw, w, gl ? fh * 0.93 : 1.12, d, (gl ? 256 : 0) + seed); }
          } else if (bal && k3 === 2 && c === 0) { for (let f = 1; f < fl; f++) big.push(X[i] + ux * bw * 0.5 + nx * 0.62 - cx, y0 + f * fh - 0.12, Z[i] + uz * bw * 0.5 + nz * 0.62 - cz, yaw, bw - 0.35, 1.12, 1.25, seed); }
          else if (!bal || k3 === 0) for (let f = fl > 3 ? 1 : 0; f < fl; f++) if (rnd() < 0.24) { const s = (c + 0.04) * bw; small.push(X[i] + ux * s + nx * 0.17 - cx, y0 + (f + 0.42) * fh, Z[i] + uz * s + nz * 0.17 - cz, yaw, 0.82, 0.58, 0.34, 512 + seed); }
        }
      }
      if (isHip(pts, n, h, type, seed, area)) { if (rnd() < 0.5) small.push(mx - cx + 1.4, y1, mz - cz, 0, 0.6, 2.4, 0.6, 768 + seed); continue; }
      // güneş enerjisi: çatıya ızgarayla, camı güneye (+z) bakar
      const j = (li + 1) % n, ux = (X[j] - X[li]) / ll, uz = (Z[j] - Z[li]) / ll, want = Math.min(12, Math.ceil(area / 45)), pos = []; const inside = (x, z) => { let r = false; for (let a = 0, c = n - 1; a < n; c = a++) if (Z[a] > z !== Z[c] > z && x < ((X[c] - X[a]) * (z - Z[a])) / (Z[c] - Z[a]) + X[a]) r = !r; return r; };
      for (let a = -5; a <= 5; a++) for (let c = -3; c <= 3; c++) { const x = mx + ux * a * 3.1 - uz * c * 3.6, z = mz + uz * a * 3.1 + ux * c * 3.6; if (Math.hypot(x - mx, z - mz) < (h > 10 && area > 110 ? 4 : 0)) continue; if ([[1.5, 1.4], [-1.5, 1.4], [1.5, -1.4], [-1.5, -1.4]].every(([e, f]) => inside(x + e, z + f))) pos.push([rnd(), x, z]); }
      pos.sort((a, c) => a[0] - c[0]); for (const [t, x, z] of pos.slice(0, want)) heat.push(x - cx, y1, z - cz, 0.9 + t * 0.2);
    }
  }
  for (let i = 1; i < cars.length; i += 5) { ymin = Math.min(ymin, cars[i]); ymax = Math.max(ymax, cars[i] + 2); }
  const nb = big.length / 8, m = { type: 'detail', key: ci + ',' + cj, cx, cz, ymin, ymax, nb, box: new Float32Array(big.concat(small)), heat: new Float32Array(heat), cars: new Float32Array(cars) }; postMessage(m, [m.box.buffer, m.heat.buffer, m.cars.buffer]);
}

let queue = []; const chan = new MessageChannel(); // karolar arasında nefes alır ki ayrıntı istekleri beklemesin
chan.port1.onmessage = () => {
  const e = queue.shift(); if (!e) return postMessage({ type: 'done' });
  const t = buildTile(...e); if (t) postMessage({ type: 'tile', ...t }, [t.pos.buffer, t.nor.buffer, t.uv.buffer, t.data.buffer, t.idx.buffer]); else postMessage({ type: 'tile', empty: true }); chan.port2.postMessage(0);
};
onmessage = ({ data: m }) => {
  if (m.type === 'init') { terrain = new Terrain(m.terrain); bBuf = m.buildings; rBuf = m.roads; lodKeep = m.keep; const dv = new DataView(bBuf); ntx = dv.getUint16(0, true); ntz = dv.getUint16(2, true); buildRoads(); }
  if (m.type === 'tiles') { queue = m.list; chan.port2.postMessage(0); }
  if (m.type === 'detail') detail(m.i, m.j);
};
