// Ayrıntılı uçak modelleri: data/ucak/<id>.bin (tools/ucak/conv.py üretir). Parçalar kendi menteşe zincirleriyle hareket eder.
import * as THREE from 'three';
const cache = new Map(), base = new URL('../data/ucak/', import.meta.url), texLoader = new THREE.TextureLoader();
const lerpTab = (t, x) => { if (x <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (x <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (x - t[i - 1][0])) / (t[i][0] - t[i - 1][0] || 1); return t[t.length - 1][1]; };
const value = (k, x) => (Array.isArray(k[0]) ? lerpTab(k, x) : k[0] * x + k[1]);

/** Modeli bir kez indirir; sonraki istekler aynı geometriyi ve kaplamayı kullanır */
export function loadPlane(id) {
  if (!cache.has(id)) cache.set(id, (async () => {
    const res = await fetch(new URL(id + '.bin', base)); if (!res.ok) throw new Error('Uçak modeli indirilemedi: ' + id);
    const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    let o = 4 + hl; const uv = new Float32Array(buf, o, h.nv * 2); o += h.nv * 8; const ix = new Uint32Array(buf, o, h.ni); o += h.ni * 4; const pq = new Uint16Array(buf, o, h.nv * 3); o += h.nv * 6; const nq = new Int8Array(buf, o, h.nv * 3);
    const tex = {}; await Promise.all(Object.entries(h.tex).map(async ([k, f]) => { const t = await texLoader.loadAsync(new URL(f, base).href); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; tex[k] = t; }));
    const parts = h.parts.map(([chain, mat, v0, nv, i0, ni]) => {
      const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i++) { p[i] = pq[v0 * 3 + i] * h.s + h.lo[i % 3]; n[i] = nq[v0 * 3 + i] / 127; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv.slice(v0 * 2, (v0 + nv) * 2), 2)); g.setIndex(new THREE.BufferAttribute(nv < 65536 ? Uint16Array.from(ix.subarray(i0, i0 + ni)) : ix.slice(i0, i0 + ni), 1)); return { chain, mat, g };
    });
    // Pervaneler: göbek ekseni, yarıçap; palleri göbekten ayırır ki hızlanınca yerini bulanık disk alsın
    const props = [], P = (g, i) => g.attributes.position.array.subarray(i * 3, i * 3 + 3), spin = (q) => h.chains[q.chain].find((c) => c[1] === 'prop'); for (const q of parts) { const c = spin(q); if (!c) continue; let p = props.find((e) => Math.abs(e.x - c[3][0]) < 0.3); if (!p) props.push((p = { x: c[3][0], y: c[3][1], r: 0, z: 0, n: 0 })); q.p = p; const n = q.g.attributes.position.count; for (let i = 0; i < n; i++) { const e = P(q.g, i); p.r = Math.max(p.r, Math.hypot(e[0] - p.x, e[1] - p.y)); } }
    for (const q of parts.slice()) { if (!q.p) continue; const { p, g } = q, ix = g.index.array, hub = [], bl = []; for (let i = 0; i < ix.length; i += 3) { let r = 0, z = 0; for (let k = 0; k < 3; k++) { const e = P(g, ix[i + k]); r = Math.max(r, Math.hypot(e[0] - p.x, e[1] - p.y)); z += e[2] / 3; } const o = r > p.r * (id === 'fokker' ? 0.42 : 0.25); (o ? bl : hub).push(ix[i], ix[i + 1], ix[i + 2]); if (o) { p.z += z; p.n++; } } if (!bl.length) continue; const b = g.clone(); b.setIndex(bl); g.setIndex(hub); parts.push({ chain: q.chain, mat: q.mat, g: b, blade: true }); } for (const p of props) p.z /= p.n || 1;
    // Işık yerleri: kanat ucu, kuyruk, tepe, burun
    const ext = { tip: [0, 0, 0], tail: [0, 0, -99], top: [0, -99, 0], nose: [0, 0, 99] }; for (const { g, blade } of parts) if (!blade) for (let i = 0, a = g.attributes.position.array; i < a.length; i += 3) { if (a[i] > ext.tip[0]) ext.tip = [a[i], a[i + 1], a[i + 2]]; if (a[i + 2] > ext.tail[2]) ext.tail = [0, a[i + 1], a[i + 2]]; if (a[i + 1] > ext.top[1]) ext.top = [a[i], a[i + 1], a[i + 2]]; if (a[i + 2] < ext.nose[2]) ext.nose = [0, a[i + 1], a[i + 2]]; }
    return { chains: h.chains, parts, tex, props, ext, release() { for (const q of parts) q.g.dispose(); for (const t of Object.values(tex)) t.dispose(); } };
  })().catch((e) => { cache.delete(id); throw e; }));
  return cache.get(id);
}
const M = new THREE.Matrix4(), R = new THREE.Matrix4(), A = new THREE.Vector3();
/** Parçaları bir gruba kurar; pose(sinyaller) menteşeleri günceller */
export class Rig {
  constructor(d, material) {
    this.group = new THREE.Group(); this.nodes = d.chains.map((c) => { const g = new THREE.Group(); g.matrixAutoUpdate = false; this.group.add(g); return { g, c, key: null }; });
    this.blades = []; for (const { chain, mat, g, blade } of d.parts) { const m = new THREE.Mesh(g, material(mat, d.tex)); m.castShadow = mat !== 'glass'; m.receiveShadow = true; if (mat === 'glass') m.renderOrder = 3; this.nodes[chain].g.add(m); if (blade) this.blades.push(m); }
  }
  pose(S) {
    for (const n of this.nodes) {
      if (!n.c.length) continue; let key = ''; for (const q of n.c) key += (S[q[1]] || 0).toFixed(4) + ','; if (key === n.key) continue; n.key = key; const m = n.g.matrix.identity();
      for (const [t, s, a, c, k] of n.c) { const x = value(k, S[s] || 0); if (t === 't') m.multiply(M.makeTranslation(a[0] * x, a[1] * x, a[2] * x)); else { R.makeRotationAxis(A.set(...a), (x * Math.PI) / 180); m.multiply(M.makeTranslation(...c)).multiply(R).multiply(M.makeTranslation(-c[0], -c[1], -c[2])); } }
      n.g.matrixWorldNeedsUpdate = true;
    }
  }
}
