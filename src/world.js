import * as THREE from 'three';
import { Terrain, X0, X1, Z0, Z1, CELL, TILE, R, NX, NZ } from './terrain.js';
import { U, terrainMaterial, buildingMaterial, roadMaterial, runwayMaterial, lightMaterial, skyMaterial, cloudMaterial } from './shaders.js';
import { buildLandmarks, landmarkHit } from './landmarks.js';

const V3 = THREE.Vector3, lerp = THREE.MathUtils.lerp;
export const QUALITY = {
  low: { keep: 0.5, near: 1200, view: 7000, trees: 1000, cars: 120, shadow: 0, tex: 2048, px: 1, lampStep: 3 },
  medium: { keep: 0.85, near: 2200, view: 12000, trees: 2000, cars: 300, shadow: 2048, tex: 4096, px: 1.5, lampStep: 1 },
  high: { keep: 1, near: 3500, view: 18000, trees: 3200, cars: 500, shadow: 4096, tex: 4096, px: 2, lampStep: 1 },
};
const DAY = { sun: [-0.62, 0.62, 0.50], sunCol: [1.0, 0.90, 0.76], sunI: 3.5, hemi: [0.74, 0.82, 1.0], hemiG: [0.52, 0.44, 0.33], hemiI: 1.0, horizon: [0.60, 0.72, 0.84], zenith: [0.10, 0.27, 0.62], fog: 1.55e-5 };
const NIGHT = { sun: [0.55, 0.62, 0.56], sunCol: [0.55, 0.68, 1.0], sunI: 0.38, hemi: [0.16, 0.22, 0.40], hemiG: [0.12, 0.09, 0.07], hemiI: 0.75, horizon: [0.020, 0.026, 0.045], zenith: [0.0035, 0.006, 0.017], fog: 1.9e-5 };

async function gunzip(res) { return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }
async function fetchBin(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2); // bazı sunucular .gz dosyasını kendisi açar
  return h[0] === 0x1f && h[1] === 0x8b ? gunzip(new Response(b)) : b;
}
async function fetchImage(url, w) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const b = await r.blob();
  const o = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let im = await createImageBitmap(b, o); if (im.width > w) { const s = await createImageBitmap(im, { resizeWidth: w, resizeHeight: Math.round((im.height * w) / im.width), resizeQuality: 'medium' }); im.close(); im = s; }
  return im;
}
function noiseTexture() {
  const n = 256, d = new Uint8Array(n * n * 4); let s = 11; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  for (let ch = 0; ch < 4; ch++) {
    const acc = new Float32Array(n * n); let amp = 1, tot = 0;
    for (let f = 4; f <= 128; f *= 2) { const g = Float32Array.from({ length: f * f }, rnd); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x / n) * f, v = (y / n) * f, i = u | 0, j = v | 0; let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const i1 = (i + 1) % f, j1 = (j + 1) % f; acc[y * n + x] += amp * lerp(lerp(g[j * f + i], g[j * f + i1], a), lerp(g[j1 * f + i], g[j1 * f + i1], a), b); } tot += amp; amp *= 0.55; }
    for (let i = 0; i < n * n; i++) d[i * 4 + ch] = Math.max(0, Math.min(255, ((acc[i] / tot - 0.5) * 1.9 + 0.5) * 255));
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export class World {
  constructor(scene, renderer, qualityName) { this.scene = scene; this.renderer = renderer; this.q = QUALITY[qualityName]; this.night = 0; this.nightTarget = 0; this.tiles = []; this.roads = []; this.trees = []; this.ready = 0; this.total = 1; this.focus = new V3(); }

  async load(progress) {
    const files = ['terrain.bin', 'buildings.bin', 'roads.bin', 'trees.bin', 'city.webp', 'mask.webp', 'region.webp', 'world.json'], wt = [5, 36, 5, 6, 28, 6, 33, 1]; let done = 0;
    const T = this.q.tex, tick = (i) => (v) => { done += wt[i]; progress(done / 120); return v; }, d = (f) => 'data/' + f;
    const [ter, bld, rds, tre, city, mask, region, info] = await Promise.all([
      ...files.slice(0, 4).map((f, i) => fetchBin(d(f)).then(tick(i))), fetchImage(d(files[4]), T).then(tick(4)), fetchImage(d(files[5]), Math.min(T, 4096)).then(tick(5)), fetchImage(d(files[6]), Math.min(T, 4096)).then(tick(6)), fetch(d(files[7])).then((r) => r.json()).then(tick(7))]);
    this.info = info; this.terrain = new Terrain(ter); this.bld = bld; this.cityImage = city;
    // su ve ışık haritasının işlemci kopyası
    const mw = (this.mw = 2048), mh = (this.mh = 1635), cv = new OffscreenCanvas(mw, mh), cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(mask, 0, 0, mw, mh);
    const px = cx.getImageData(0, 0, mw, mh).data; this.water = new Uint8Array(mw * mh); for (let i = 0; i < mw * mh; i++) this.water[i] = px[i * 4];
    const tex = (im, srgb) => { const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; };
    U.uCity.value = tex(city, true); U.uMask.value = tex(mask, false); U.uRegion.value = tex(region, true); U.uNoise.value = noiseTexture();
    this.buildSky(); this.buildTerrain(); this.buildAirports(); this.buildTrees(tre); this.landmarks = buildLandmarks(this);
    this.initGrid(); progress(0.92);
    await new Promise((res, rej) => {
      const w = (this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })); w.onerror = (e) => rej(new Error('worker: ' + (e.message || 'yüklenemedi')));
      w.onmessage = ({ data: m }) => { if (m.type === 'roads') { this.addRoads(m); res(); } else if (m.type === 'tile') { this.ready++; if (!m.empty) this.addTile(m); } };
      w.postMessage({ type: 'init', terrain: ter, buildings: bld, roads: rds, keep: this.q.keep });
    });
    progress(1);
  }
  /** Bina karolarını verilen noktaya yakından uzağa doğru kurdurur */
  requestTiles(x, z) { const L = []; for (let j = 0; j < this.ntz; j++) for (let i = 0; i < this.ntx; i++) L.push([i, j, Math.hypot(X0 + (i + 0.5) * TILE - x, Z0 + (j + 0.5) * TILE - z)]); L.sort((a, b) => a[2] - b[2]); this.total = L.length; this.worker.postMessage({ type: 'tiles', list: L }); }

  // ---------- sorgular ----------
  height(x, z) { return this.terrain.height(x, z); }
  isWater(x, z) {
    if (!this.terrain.inCity(x, z)) return z > 20000 && this.terrain.regionHeight(x, z) < 0.6;
    const i = Math.min(this.mw - 1, ((x - X0) / (X1 - X0)) * this.mw | 0), j = Math.min(this.mh - 1, (1 - (z - Z0) / (Z1 - Z0)) * this.mh | 0); return this.water[j * this.mw + i] > 150;
  }
  isRunway(x, z) { return this.paved.has((Math.round(x / 10) + 5000) * 10000 + Math.round(z / 10) + 5000); }
  initGrid() { const dv = new DataView(this.bld); this.ntx = dv.getUint16(0, true); this.ntz = dv.getUint16(2, true); this.grid = new Map(); this.gridTiles = new Set(); }
  gridTile(tx, tz) {
    const key = tz * this.ntx + tx; if (tx < 0 || tz < 0 || tx >= this.ntx || tz >= this.ntz || this.gridTiles.has(key)) return; this.gridTiles.add(key);
    const dv = new DataView(this.bld), u8 = new Uint8Array(this.bld), n = dv.getUint32(4 + key * 8, true); let p = 4 + this.ntx * this.ntz * 8 + dv.getUint32(8 + key * 8, true); const ox = X0 + (tx + 0.5) * TILE, oz = Z0 + (tz + 0.5) * TILE, keep = Math.ceil(n * this.q.keep);
    for (let i = 0; i < keep; i++) {
      const c = u8[p], a = new Int16Array(this.bld, p + 4, c * 2); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, g = 1e9; for (let k = 0; k < c; k++) { const x = ox + a[k * 2] / 10, z = oz + a[k * 2 + 1] / 10; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); g = Math.min(g, this.terrain.height(x, z)); }
      const b = { a, c, ox, oz, top: g + u8[p + 1] / 2, x0, x1, z0, z1 }; p += 4 + c * 4;
      for (let i2 = Math.floor(x0 / 50); i2 <= Math.floor(x1 / 50); i2++) for (let j2 = Math.floor(z0 / 50); j2 <= Math.floor(z1 / 50); j2++) { const k2 = (i2 + 1000) * 4000 + j2 + 1000; let l = this.grid.get(k2); if (!l) this.grid.set(k2, (l = [])); l.push(b); }
    }
  }
  hit(x, y, z) {
    if (!this.terrain.inCity(x, z) || y > this.terrain.cityHeight(x, z) + 130) return false;
    const tx = Math.floor((x - X0) / TILE), tz = Math.floor((z - Z0) / TILE); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) this.gridTile(tx + i, tz + j);
    for (const b of this.grid.get((Math.floor(x / 50) + 1000) * 4000 + Math.floor(z / 50) + 1000) || []) {
      if (y > b.top || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue; const lx = (x - b.ox) * 10, lz = (z - b.oz) * 10; let inside = false;
      for (let i = 0, j = b.c - 1; i < b.c; j = i++) { const xi = b.a[i * 2], zi = b.a[i * 2 + 1], xj = b.a[j * 2], zj = b.a[j * 2 + 1]; if (zi > lz !== zj > lz && lx < ((xj - xi) * (lz - zi)) / (zj - zi) + xi) inside = !inside; }
      if (inside) return true;
    }
    return landmarkHit(this, x, y, z);
  }

  // ---------- gökyüzü ----------
  buildSky() {
    const s = this.scene; this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMaterial()); this.sky.frustumCulled = false; this.sky.renderOrder = -10; s.add(this.sky);
    this.sun = new THREE.DirectionalLight(); this.hemi = new THREE.HemisphereLight(); s.add(this.sun, this.sun.target, this.hemi); s.fog = new THREE.FogExp2(0xffffff, 1e-5);
    if (this.q.shadow) { this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(this.q.shadow); this.sun.shadow.bias = -0.00009; this.sun.shadow.normalBias = 0.6; }
    let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), O = [], S = [];
    for (let c = 0; c < 46; c++) { const a = rnd() * 6.28, r = 3000 + Math.sqrt(rnd()) * 33000, cx = Math.cos(a) * r, cz = Math.sin(a) * r, y = 1900 + rnd() * 700, w = 350 + rnd() * 900; for (let i = 0; i < 13; i++) { const q = rnd() * 6.28, d = Math.sqrt(rnd()) * w, h = (1 - d / w) * w * 0.35 * rnd(); O.push(cx + Math.cos(q) * d, y + h, cz + Math.sin(q) * d * 0.7, 380 + rnd() * 520); S.push(rnd() * 6.28, h / (w * 0.35)); } }
    const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1)); g.setAttribute('aO', new THREE.InstancedBufferAttribute(new Float32Array(O), 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(S), 2)); g.instanceCount = S.length / 2;
    this.clouds = new THREE.Mesh(g, cloudMaterial()); this.clouds.frustumCulled = false; this.clouds.renderOrder = 5; s.add(this.clouds); this.applyNight(0);
  }
  applyNight(n) {
    this.night = n; const c = (a, b, t) => t.setRGB(lerp(a[0], b[0], n), lerp(a[1], b[1], n), lerp(a[2], b[2], n)), dusk = Math.sin(n * Math.PI);
    U.uNight.value = n; const a = n < 0.5 ? DAY : NIGHT; this.sunDir = new V3(...a.sun).normalize(); if (n < 0.5) this.sunDir.y -= n * 0.95, this.sunDir.normalize(); U.uSun.value.copy(this.sunDir);
    c(DAY.sunCol, NIGHT.sunCol, U.uSunCol.value); U.uSunCol.value.g -= dusk * 0.25; c(DAY.horizon, NIGHT.horizon, U.uHorizon.value); U.uHorizon.value.r += dusk * 0.28; U.uHorizon.value.g += dusk * 0.06; c(DAY.zenith, NIGHT.zenith, U.uZenith.value);
    this.sun.color.copy(U.uSunCol.value); this.sun.intensity = lerp(DAY.sunI, NIGHT.sunI, Math.min(1, n * 1.6)); c(DAY.hemi, NIGHT.hemi, this.hemi.color); c(DAY.hemiG, NIGHT.hemiG, this.hemi.groundColor); this.hemi.intensity = lerp(DAY.hemiI, NIGHT.hemiI, n);
    this.scene.fog.color.copy(U.uHorizon.value); this.scene.fog.density = lerp(DAY.fog, NIGHT.fog, n);
  }

  // ---------- arazi ----------
  buildTerrain() {
    const t = this.terrain, mat = terrainMaterial(false), nrm = (H, x, z, e) => { const a = H(x - e, z) - H(x + e, z), b = H(x, z - e) - H(x, z + e), l = Math.hypot(a, 2 * e, b); return [a / l, (2 * e) / l, b / l]; }, C = 62;
    const mesh = (pos, nor, idx, m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx); const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.matrixAutoUpdate = false; o.renderOrder = -1; this.scene.add(o); return o; };
    for (let j0 = 0; j0 < NZ - 1; j0 += C) for (let i0 = 0; i0 < NX - 1; i0 += C) {
      const i1 = Math.min(i0 + C, NX - 1), j1 = Math.min(j0 + C, NZ - 1), w = i1 - i0 + 1, pos = [], nor = [], idx = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X0 + i * CELL, z = Z0 + j * CELL; pos.push(x, t.city[j * NX + i] * 0.1, z); nor.push(...nrm((a, b) => t.cityHeight(a, b), x, z, CELL)); }
      for (let j = 0; j < j1 - j0; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; idx.push(a, a + w, a + w + 1, a, a + w + 1, a + 1); }
      mesh(pos, nor, idx, mat);
    }
    // Uzak arazi: şehir dikdörtgeninin kenarına tam oturan ızgara + dikiş eteği
    const axis = (a, b) => { const o = []; const step = 500, n0 = Math.round((a + R) / step), n1 = Math.round((R - b) / step), nm = Math.round((b - a) / 400); for (let i = 0; i < n0; i++) o.push(-R + ((a + R) * i) / n0); for (let i = 0; i <= nm; i++) o.push(a + ((b - a) * i) / nm); for (let i = 1; i <= n1; i++) o.push(b + ((R - b) * i) / n1); return o; };
    const xs = axis(X0, X1), zs = axis(Z0, Z1), H = (x, z) => { const c = t.regionHeight(x, z), d = Math.max(X0 - x, x - X1, Z0 - z, z - Z1, 0); return d < 2500 ? lerp(t.cityHeight(x, z), c, d / 2500) : c; }, m2 = terrainMaterial(true), K = 64;
    t.regionH = H; const inC = (x, z) => x > X0 - 1 && x < X1 + 1 && z > Z0 - 1 && z < Z1 + 1;
    for (let j0 = 0; j0 < zs.length - 1; j0 += K) for (let i0 = 0; i0 < xs.length - 1; i0 += K) {
      const i1 = Math.min(i0 + K, xs.length - 1), j1 = Math.min(j0 + K, zs.length - 1), w = i1 - i0 + 1, pos = [], nor = [], idx = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { pos.push(xs[i], H(xs[i], zs[j]), zs[j]); nor.push(...nrm(H, xs[i], zs[j], 500)); }
      for (let j = 0; j < j1 - j0; j++) for (let i = 0; i < w - 1; i++) { if (inC(xs[i0 + i], zs[j0 + j]) && inC(xs[i0 + i + 1], zs[j0 + j + 1])) continue; const a = j * w + i; idx.push(a, a + w, a + w + 1, a, a + w + 1, a + 1); }
      if (idx.length) mesh(pos, nor, idx, m2);
    }
    const sk = { p: [], n: [], i: [] }, edge = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az), n = L / CELL; for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n, y = t.cityHeight(x, z), b = sk.p.length / 3; sk.p.push(x, y, z, x, y - 60, z); sk.n.push(0, 1, 0, 0, 1, 0); if (i < n) sk.i.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } };
    edge(X0, Z0, X1, Z0); edge(X1, Z0, X1, Z1); edge(X1, Z1, X0, Z1); edge(X0, Z1, X0, Z0); const ms = terrainMaterial(false); ms.side = THREE.DoubleSide; mesh(sk.p, sk.n, sk.i, ms);
    // Şehir dışında yükseklik sorgusu da ekrandaki yüzeyle aynı olsun
    t.height = (x, z) => (t.inCity(x, z) ? t.cityHeight(x, z) : H(x, z));
  }

  // ---------- binalar ve yollar ----------
  addTile(m) {
    this.bmat ||= buildingMaterial(); const g = new THREE.BufferGeometry(), A = (a, n, norm) => new THREE.BufferAttribute(a, n, norm);
    const attrs = [['position', A(m.pos, 4, false)], ['normal', A(m.nor, 4, true)], ['aUv', A(m.uv, 2, false)], ['aD', A(m.data, 4, false)]]; for (const [n, a] of attrs) { a.onUpload(function () { this.array = null; }); g.setAttribute(n, a); }
    const ix = A(m.idx, 1); ix.onUpload(function () { this.array = null; }); g.setIndex(ix);
    const cy = (m.ymin + m.ymax) / 2; g.boundingSphere = new THREE.Sphere(new V3(0, cy * 10, 0), Math.hypot(760, m.ymax - cy) * 10);
    const o = new THREE.Mesh(g, this.bmat); o.position.set(m.ox, 0, m.oz); o.scale.setScalar(0.1); o.updateMatrix(); o.matrixAutoUpdate = false; o.receiveShadow = true; this.scene.add(o); this.tiles.push({ o, cuts: m.cuts, x: m.ox, z: m.oz });
  }
  addRoads(m) {
    this.rmat = roadMaterial();
    for (const t of m.tiles) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(t.pos, 3)); g.setAttribute('aR', new THREE.BufferAttribute(t.uv, 3)); const n = new Int8Array(t.pos.length / 3 * 4); for (let i = 1; i < n.length; i += 4) n[i] = 127; g.setAttribute('normal', new THREE.BufferAttribute(n, 4, true)); g.setIndex(new THREE.BufferAttribute(t.idx, 1)); const o = new THREE.Mesh(g, this.rmat); o.position.set(t.ox, 0, t.oz); o.updateMatrix(); o.matrixAutoUpdate = false; o.receiveShadow = true; this.scene.add(o); this.roads.push({ o, x: t.ox, z: t.oz, minor: t.minor }); }
    // Sokak lambaları 2 km'lik gruplar halinde
    const G = new Map(), st = this.q.lampStep; for (let i = 0; i < m.lamps.length; i += 4 * st) { const x = m.lamps[i], z = m.lamps[i + 2], k = Math.floor(x / 3000) + ',' + Math.floor(z / 3000); let a = G.get(k); if (!a) G.set(k, (a = { p: [], c: [] })); const w = ((x * 12.9898 + z * 78.233) % 1 + 1) % 1; a.p.push(x, m.lamps[i + 1], z); w < 0.72 ? a.c.push(1, 0.58, 0.24, m.lamps[i + 3]) : a.c.push(0.92, 0.94, 1, m.lamps[i + 3]); }
    this.lampMat = lightMaterial({ size: 4.4 }); this.lamps = new THREE.Group(); for (const a of G.values()) this.lamps.add(this.points(a.p, a.c, this.lampMat)); this.scene.add(this.lamps);
    this.initCars(m.routes);
  }
  points(p, c, mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 4)); const o = new THREE.Points(g, mat); o.renderOrder = 4; return o; }

  // ---------- havaalanları ----------
  buildAirports() {
    const air = this.info.airports, H = (x, z) => this.terrain.height(x, z), P = [], C = []; this.paved = new Set(); this.papi = [];
    const pave = (ax, az, bx, bz, w) => { const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 7) || 1; for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; for (let a = -w; a <= w; a += 8) for (let b = -w; b <= w; b += 8) this.paved.add((Math.round((x + a) / 10) + 5000) * 10000 + Math.round((z + b) / 10) + 5000); } };
    const ribbon = (pts, w, k) => { const pos = [], uv = [], idx = []; let s = 0; pts.forEach(([x, z], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * w, nz = ((b[0] - a[0]) / l) * w; if (i) s += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]); const y = H(x, z) + (k === 8 ? 0.06 : 0.1); pos.push(x - nx, y, z - nz, x + nx, y, z + nz); uv.push(-w, s, k, w, s, k); if (i < pts.length - 1) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }); return { pos, uv, idx }; };
    const mesh = (r, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(r.pos, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(r.uv, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(r.pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(r.idx); const o = new THREE.Mesh(g, mat); o.receiveShadow = true; this.scene.add(o); return o; };
    const dense = (pts, d) => { const o = [pts[0]]; for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, e] = pts[i], n = Math.ceil(Math.hypot(c - a, e - b) / d); for (let q = 1; q <= n; q++) o.push([a + ((c - a) * q) / n, b + ((e - b) * q) / n]); } return o; };
    const tm = roadMaterial(), all = { pos: [], uv: [], idx: [] };
    const onRw = ([x, z]) => air.runways.some((r) => { const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), ux = (r.b[0] - r.a[0]) / L, uz = (r.b[1] - r.a[1]) / L, s = (x - r.a[0]) * ux + (z - r.a[1]) * uz; return s > -5 && s < L + 5 && Math.abs(-(x - r.a[0]) * uz + (z - r.a[1]) * ux) < 20; });
    const taxi = air.taxiways.flatMap((t) => { const o = []; let c = []; for (const p of dense(t, 12)) { if (onRw(p)) { if (c.length > 1) o.push(c); c = []; } else c.push(p); } if (c.length > 1) o.push(c); return o; });
    for (const t of taxi) { const r = ribbon(t, 10, 8), b = all.pos.length / 3; all.pos.push(...r.pos); all.uv.push(...r.uv); all.idx.push(...r.idx.map((i) => i + b)); for (let i = 1; i < t.length; i++) pave(...t[i - 1], ...t[i], 12); } mesh(all, tm).renderOrder = 0;
    for (const r of air.runways) {
      const [ax, az] = r.a, [bx, bz] = r.b, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L; r.len = L; r.heading = Math.atan2(ux, -uz); mesh(ribbon(dense([r.a, r.b], 20), 22.5, 0), runwayMaterial(L)).renderOrder = 1; pave(ax, az, bx, bz, 24);
      const at = (s, u) => [ax + ux * s - uz * u, az + uz * s + ux * u], add = (s, u, y, c, sz) => { const [x, z] = at(s, u); P.push(x, H(x, z) + y, z); C.push(...c, sz); };
      for (let s = 0; s <= L; s += 60) for (const u of [-24, 24]) add(s, u, 0.6, L - s < 600 || s < 600 ? [1, 0.75, 0.35] : [1, 0.96, 0.85], 0.5); for (let s = 30; s < L; s += 30) add(s, 0, 0.3, [0.9, 0.92, 1], 0.28);
      for (let u = -21; u <= 21; u += 4.2) { add(-3, u, 0.5, [0.1, 1, 0.45], 0.6); add(L + 3, u, 0.5, [0.1, 1, 0.45], 0.6); }
      for (const e of [0, 1]) { for (let d = 60; d <= 600; d += 60) for (const u of d === 300 ? [-12, -8, -4, 0, 4, 8, 12] : [-2, 0, 2]) add(e ? L + d : -d, u, 2, [1, 0.97, 0.9], 0.7); const s = e ? L - 330 : 330, sg = e ? 1 : -1; for (let i = 0; i < 4; i++) { const [x, z] = at(s, sg * (36 + i * 9)); this.papi.push({ x, z, y: H(x, z) + 1, dx: e ? ux : -ux, dz: e ? uz : -uz, ang: [3.5, 3.17, 2.83, 2.5][i] }); } }
      // pist numaraları
      [['05', 48, 0], ['23', L - 48, 1]].forEach(([n, s, e]) => { const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#ddd'; x.font = 'bold 118px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 64, 70); const m = new THREE.Mesh(new THREE.PlaneGeometry(18, 22), new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c), transparent: true, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -60 })); const [px, pz] = at(s, 0); m.position.set(px, H(px, pz) + 0.35, pz); m.rotation.set(-Math.PI / 2, 0, -r.heading + (e ? Math.PI : 0), 'YXZ'); m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, -r.heading + (e ? Math.PI : 0), 0); m.renderOrder = 2; this.scene.add(m); });
    }
    this.scene.add(this.points(P, C, lightMaterial({ size: 2.4, day: 0.25 })));
    this.papiPts = this.points(this.papi.flatMap((p) => [p.x, p.y, p.z]), this.papi.flatMap(() => [1, 0, 0, 1.6]), lightMaterial({ size: 2.6, day: 0.9 })); this.papiPts.frustumCulled = false; this.scene.add(this.papiPts);
  }

  // ---------- ağaçlar ----------
  buildTrees(buf) {
    const d = new Int16Array(buf), n = d.length / 3, G = treeGeometries(), mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: false }), groups = new Map(); let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { const x = d[i * 3] / 2, z = d[i * 3 + 1] / 2, k = Math.floor(x / 800) + ',' + Math.floor(z / 800) + ',' + d[i * 3 + 2]; let a = groups.get(k); if (!a) groups.set(k, (a = [])); a.push(x, z); }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new V3(0, 1, 0), P = new V3(), S = new V3(), col = new THREE.Color();
    for (const [k, a] of groups) {
      const [gx, gz, ty] = k.split(',').map(Number), cnt = a.length / 2, m = new THREE.InstancedMesh(G[ty], mat, cnt), cx = (gx + 0.5) * 800, cz = (gz + 0.5) * 800, cy = this.terrain.height(cx, cz);
      for (let i = 0; i < cnt; i++) { const x = a[i * 2], z = a[i * 2 + 1], s = (ty === 3 ? 0.8 : 0.75) + rnd() * 0.6; M.compose(P.set(x - cx, this.terrain.height(x, z) - cy, z - cz), Q.setFromAxisAngle(up, rnd() * 6.28), S.set(s, s * (0.9 + rnd() * 0.3), s)); m.setMatrixAt(i, M); const v = 0.8 + rnd() * 0.4; m.setColorAt(i, col.setRGB(v, v * (0.95 + rnd() * 0.1), v * 0.95)); }
      m.position.set(cx, cy, cz); m.updateMatrix(); m.matrixAutoUpdate = false; m.boundingSphere = new THREE.Sphere(new V3(), 640); m.visible = false; m.userData.n = cnt; m.receiveShadow = true; this.scene.add(m); this.trees.push({ o: m, x: cx, z: cz });
    }
  }

  // ---------- trafik ----------
  initCars(routes) {
    const n = this.q.cars, g = carGeometry(); this.routes = routes; this.rgrid = new Map(); routes.forEach((r, i) => { const k = Math.floor(r.p[0] / 800) + ',' + Math.floor(r.p[2] / 800); let a = this.rgrid.get(k); if (!a) this.rgrid.set(k, (a = [])); a.push(i); });
    this.cars = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), n); this.cars.frustumCulled = false; this.cars.castShadow = true; this.scene.add(this.cars); this.carS = Array.from({ length: n }, () => null);
    const pal = [[0.8, 0.8, 0.8], [0.9, 0.9, 0.88], [0.08, 0.08, 0.09], [0.35, 0.37, 0.4], [0.5, 0.05, 0.04], [0.06, 0.13, 0.32], [0.85, 0.62, 0.05]], c = new THREE.Color(); for (let i = 0; i < n; i++) this.cars.setColorAt(i, c.setRGB(...pal[i % 7]));
    this.carPts = this.points(new Float32Array(n * 6), Array.from({ length: n * 2 }, (_, i) => (i % 2 ? [1, 0.08, 0.04, 0.5] : [1, 0.95, 0.82, 0.8])).flat(), lightMaterial({ size: 2.2 })); this.carPts.frustumCulled = false; this.scene.add(this.carPts);
  }
  updateCars(dt, f) {
    if (!this.cars) return; const show = f.y - this.height(f.x, f.z) < 1600; this.cars.visible = this.carPts.visible = show; if (!show) return;
    const M = new THREE.Matrix4(), pp = this.carPts.geometry.attributes.position; let tries = 24;
    this.carS.forEach((c, i) => {
      if (!c || c.s > c.r.len || c.s < 0 || Math.hypot(c.x - f.x, c.z - f.z) > 2600) {
        c = null; if (tries-- > 0) { const a = Math.random() * 6.28, q = Math.sqrt(Math.random()) * 2300, l = this.rgrid.get(Math.floor((f.x + Math.cos(a) * q) / 800) + ',' + Math.floor((f.z + Math.sin(a) * q) / 800)); if (l) { const r = this.routes[l[(Math.random() * l.length) | 0]], dir = r.k < 2 || Math.random() < 0.5 ? 1 : -1; c = { r, s: Math.random() * r.len, dir, v: (r.k < 1 ? 27 : r.k < 3 ? 16 : 11) * (0.8 + Math.random() * 0.4), off: r.w * (0.25 + 0.4 * (Math.random() < 0.5)), j: 0, x: f.x, z: f.z }; } } this.carS[i] = c;
      }
      if (!c) { M.makeScale(0, 0, 0); this.cars.setMatrixAt(i, M); pp.setXYZ(i * 2, 0, -999, 0); pp.setXYZ(i * 2 + 1, 0, -999, 0); return; }
      c.s += c.v * c.dir * dt; const p = c.r.p, m = p.length / 4; let j = Math.min(c.j, m - 2); while (j < m - 2 && p[(j + 1) * 4 + 3] < c.s) j++; while (j > 0 && p[j * 4 + 3] > c.s) j--; c.j = j;
      const o = j * 4, L = p[o + 7] - p[o + 3] || 1, t = Math.min(1, Math.max(0, (c.s - p[o + 3]) / L)), dx = ((p[o + 4] - p[o]) / L) * c.dir, dz = ((p[o + 6] - p[o + 2]) / L) * c.dir; const x = lerp(p[o], p[o + 4], t) - dz * c.off, z = lerp(p[o + 2], p[o + 6], t) + dx * c.off, y = lerp(p[o + 1], p[o + 5], t) + 0.05; c.x = x; c.z = z;
      M.set(-dz, 0, -dx, x, 0, 1, 0, y, dx, 0, -dz, z, 0, 0, 0, 1); this.cars.setMatrixAt(i, M); pp.setXYZ(i * 2, x + dx * 2.2, y + 0.7, z + dz * 2.2); pp.setXYZ(i * 2 + 1, x - dx * 2.2, y + 0.8, z - dz * 2.2);
    }); this.cars.instanceMatrix.needsUpdate = true; pp.needsUpdate = true;
  }

  update(dt, cam, focus) {
    U.uTime.value += dt; if (Math.abs(this.nightTarget - this.night) > 0.001) { const s = Math.sign(this.nightTarget - this.night); this.applyNight(Math.min(1, Math.max(0, this.night + s * dt * 0.45))); }
    const c = cam.position, q = this.q; this.sky.position.copy(c); const high = Math.max(0, c.y - 400);
    for (const t of this.tiles) { const d = Math.hypot(t.x - c.x, t.z - c.z) + high * 0.5, l = d < q.near ? 3 : d < q.near * 1.9 ? 2 : d < q.near * 3.4 ? 1 : 0; t.o.visible = d < q.view; t.o.geometry.drawRange.count = t.cuts[l]; t.o.castShadow = !!q.shadow && d < 1700; }
    for (const t of this.roads) { const d = Math.hypot(t.x - c.x, t.z - c.z) + high * 0.6; t.o.visible = d < (t.minor ? q.near * 1.5 + 1200 : q.near * 3 + 2500); }
    for (const t of this.trees) { const d = Math.hypot(t.x - c.x, t.z - c.z) + high; t.o.visible = d < q.trees; if (t.o.visible) { t.o.count = Math.ceil(t.o.userData.n * (d < q.trees * 0.55 ? 1 : 0.5)); t.o.castShadow = !!q.shadow && d < 1000; } }
    if (this.lamps) this.lamps.visible = this.night > 0.02; this.clouds.visible = true; this.updateCars(dt, c);
    this.papi.forEach((p, i) => { const h = (c.x - p.x) * p.dx + (c.z - p.z) * p.dz, w = h > 0 && (Math.atan2(c.y - p.y, h) * 180) / Math.PI > p.ang; this.papiPts.geometry.attributes.aC.setXYZW(i, 1, w ? 1 : 0.05, w ? 0.95 : 0.02, h > 0 ? 1.6 : 0); }); this.papiPts.geometry.attributes.aC.needsUpdate = true;
    // Gölge kutusu uçağı izler
    const agl = Math.max(0, focus.y - this.height(focus.x, focus.z)), h = Math.min(1700, 620 + agl * 0.9), sh = this.sun.shadow; if (q.shadow) { const cm = sh.camera; if (Math.abs(cm.right - h) > h * 0.12) { cm.left = cm.bottom = -h; cm.right = cm.top = h; cm.near = 100; cm.far = 7000; cm.updateProjectionMatrix(); sh.normalBias = h / 900; } }
    const tx = (2 * h) / (q.shadow || 1024), T = this.sun.target.position, gy = this.height(focus.x, focus.z); T.set(Math.round(focus.x / tx) * tx, lerp(gy, focus.y, agl < 400 ? 0.5 : 0), Math.round(focus.z / tx) * tx); this.sun.position.copy(T).addScaledVector(this.sunDir, 3500); this.sun.target.updateMatrixWorld();
  }
}

function merge(parts) { // [geometri, renk]
  const p = [], n = [], c = []; for (const [g0, col] of parts) { const g = g0.index ? g0.toNonIndexed() : g0, P = g.attributes.position.array, N = g.attributes.normal.array; for (let i = 0; i < P.length; i++) { p.push(P[i]); n.push(N[i]); } for (let i = 0; i < P.length / 3; i++) { const v = typeof col === 'function' ? col(P[i * 3 + 1]) : col; c.push(...v); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
}
function treeGeometries() {
  const T = [0.13, 0.085, 0.05], cyl = (r, h) => new THREE.CylinderGeometry(r * 0.7, r, h, 5, 1, true).translate(0, h / 2, 0), blob = (r, y, x = 0, z = 0, sy = 1) => new THREE.IcosahedronGeometry(r, 1).scale(1, sy, 1).translate(x, y, z), shade = (a, y0, y1) => (y) => { const k = 0.55 + 0.6 * Math.min(1, Math.max(0, (y - y0) / (y1 - y0))); return a.map((v) => v * k); };
  const fr = []; for (let i = 0; i < 9; i++) { const g = new THREE.PlaneGeometry(0.75, 3.4, 1, 3).rotateX(-Math.PI / 2).translate(0, 0, 1.7), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const z = p.getZ(k); p.setY(k, 0.45 * z - 0.24 * z * z); } g.rotateY((i / 9) * 6.283 + (i % 2) * 0.2).translate(0, 7.4, 0); g.computeVertexNormals(); const b = g.clone().toNonIndexed(), q = b.attributes.position.array; for (let k = 0; k < q.length; k += 9) for (let m = 0; m < 3; m++) { const t = q[k + m]; q[k + m] = q[k + 3 + m]; q[k + 3 + m] = t; } fr.push([g, [0.10, 0.17, 0.05]], [b, [0.07, 0.12, 0.04]]); }
  return [merge([[cyl(0.28, 3), T], [blob(2.4, 4.6, 0, 0, 0.85), shade([0.085, 0.15, 0.04], 2.5, 7)], [blob(1.6, 5.6, 1.1, 0.7), shade([0.10, 0.17, 0.05], 3, 7)]]), merge([[cyl(0.26, 7.5), [0.2, 0.15, 0.1]], ...fr]),
    merge([[cyl(0.25, 2), T], [new THREE.ConeGeometry(1.7, 7.5, 7).translate(0, 5.2, 0), shade([0.045, 0.095, 0.035], 1, 9)]]), merge([[cyl(0.2, 1.2), T], [blob(1.75, 2.1, 0, 0, 0.9), shade([0.07, 0.15, 0.03], 0.6, 3.6)]])];
}
function carGeometry() { const b = (w, h, l, y, z) => new THREE.BoxGeometry(w, h, l).translate(0, y, z); return merge([[b(1.8, 0.75, 4.3, 0.65, 0), [1, 1, 1]], [b(1.6, 0.6, 2.3, 1.3, 0.2), [0.12, 0.14, 0.17]], [b(1.5, 0.08, 1.9, 1.63, 0.2), [1, 1, 1]]]); }
