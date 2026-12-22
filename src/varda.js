// Varda Köprüsü (Hacıkırı, 1912): boğazın ayrıntılı arazisi, taş kemerli demiryolu köprüsü, hat ve köy.
// Ölçüler: 172 m uzunluk, 98 m yükseklik; ortada üç 30 m, yanlarda 12 / 6 m ve 10 m açıklıklı kemerler.
import * as THREE from 'three';
import { terrainMaterial, roadMaterial, patch, U } from './shaders.js';
import { merge } from './detail.js';
const V3 = THREE.Vector3, lerp = (a, b, t) => a + (b - a) * t;
export const SPANS = [6, 12, 12, 12, 30, 30, 30, 10, 10, 10, 10];
export const stoneMaterial = (color, night = 0) => patch(new THREE.MeshLambertMaterial({ color }), {
  color: `{ vec3 N=abs(normalize(cross(dFdx(vWp),dFdy(vWp)))); float u=N.x>N.z?vWp.z:vWp.x,row=floor(vWp.y/.62),d=length(cameraPosition-vWp); vec2 b=vec2(fract(u/1.25+.5*mod(row,2.)),fract(vWp.y/.62)); float j=smoothstep(.0,.05,min(b.x,b.y*.6))*.5+.5; float id=h21(vec2(floor(u/1.25+.5*mod(row,2.)),row));
    float n=texture2D(uNoise,vec2(u,vWp.y)*.021).r,n2=texture2D(uNoise,vec2(u*.09,vWp.y*.012)).g; diffuseColor.rgb*=(.74+.36*n)*(1.-.24*smoothstep(.5,.75,n2))*mix(1.,j*(.84+.3*id),smoothstep(520.,60.,d)); }`,
  emissive: night ? `totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.72,.40)*uNight*${night.toFixed(2)};` : '',
});
export class Varda {
  constructor(world, buf, texture) {
    this.w = world; U.uVarda = { value: texture }; const h = new Int32Array(buf, 0, 10), [cx, cz, half, N, nq, i0, i1, nt, nb] = h; let o = 40; const take = (n) => { const a = new Int16Array(buf, o, n); o += n * 2; return a; };
    Object.assign(this, { cx, cz, half, N, i0, i1, step: (2 * half) / (N - 1), H: take(N * N), q: take(nq * 3), T: take(nt * 2), B: take(nb * 5) }); this.rail = []; for (let i = 0; i < nq; i++) this.rail.push(new V3(cx + this.q[i * 3] / 10, this.q[i * 3 + 2] / 10, cz + this.q[i * 3 + 1] / 10));
  }
  /** Uzak arazi ızgarasında açılacak deliği belirler; kenarlar ızgarayla birebir buluşur */
  fit(xs, zs, H) {
    const { cx, cz, half } = this, a = xs.filter((x) => Math.abs(x - cx) < half - 60), b = zs.filter((z) => Math.abs(z - cz) < half - 60); this.r = [a[0], a.at(-1), b[0], b.at(-1)];
    const cell = (L, v) => { let i = 0; while (i < L.length - 2 && L[i + 1] < v) i++; return [i, Math.min(1, Math.max(0, (v - L[i]) / (L[i + 1] - L[i])))]; }, E = (x, z) => { const [i, u] = cell(a, x), [j, v] = cell(b, z); return lerp(lerp(H(a[i], b[j]), H(a[i + 1], b[j]), u), lerp(H(a[i], b[j + 1]), H(a[i + 1], b[j + 1]), u), v); };
    this.G = new Float32Array(this.N * this.N); const st = this.step, [x0, x1, z0, z1] = this.r;
    for (let j = 0; j < this.N; j++) for (let i = 0; i < this.N; i++) { const x = cx - half + i * st, z = cz - half + j * st, d = Math.min(x - x0, x1 - x, z - z0, z1 - z), k = Math.min(1, Math.max(0, d / 420)), t = k * k * (3 - 2 * k), e = t < 1 ? E(Math.min(x1, Math.max(x0, x)), Math.min(z1, Math.max(z0, z))) : 0; this.G[j * this.N + i] = d < 0 ? e + d * 1.5 : lerp(e, this.H[j * this.N + i] / 10, t); }
  }
  hole(x, z) { const r = this.r; return x > r[0] - 1 && x < r[1] + 1 && z > r[2] - 1 && z < r[3] + 1; }
  height(x, z) {
    let u = (x - this.cx + this.half) / this.step, v = (z - this.cz + this.half) / this.step; const i = u | 0, j = v | 0, N = this.N, o = j * N + i, G = this.G, a = G[o], d = G[o + N + 1]; u -= i; v -= j;
    return v > u ? a + v * (G[o + N] - a) + u * (d - G[o + N]) : a + u * (G[o + 1] - a) + v * (d - G[o + 1]);
  }
  build() {
    const { N, G, step, cx, cz, half } = this, C = 80, g0 = (this.group = new THREE.Group()), mat = terrainMaterial('varda'), at = (i, j) => G[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))]; this.w.scene.add(g0);
    for (let j0 = 0; j0 < N - 1; j0 += C) for (let i0 = 0; i0 < N - 1; i0 += C) {
      const i1 = Math.min(i0 + C, N - 1), j1 = Math.min(j0 + C, N - 1), w = i1 - i0 + 1, n = w * (j1 - j0 + 1), P = new Float32Array(n * 3), M = new Float32Array(n * 3), I = []; let k = 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++, k += 3) { P[k] = cx - half + i * step; P[k + 1] = at(i, j); P[k + 2] = cz - half + j * step; const a = at(i - 1, j) - at(i + 1, j), b = at(i, j - 1) - at(i, j + 1), l = Math.hypot(a, 2 * step, b); M[k] = a / l; M[k + 1] = (2 * step) / l; M[k + 2] = b / l; }
      for (let j = 0; j < j1 - j0; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; I.push(a, a + w, a + w + 1, a, a + w + 1, a + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(M, 3)); g.setIndex(I); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; m.matrixAutoUpdate = false; m.renderOrder = -1; g0.add(m);
    }
    { // Uzaktan bakınca ayrıntılı arazinin yerini tutan seyrek yüzey
      const c = 10, w = (N - 1) / c | 0, P = [], M = [], I = []; for (let j = 0; j <= w; j++) for (let i = 0; i <= w; i++) { const a = Math.min(N - 1, i * c), b = Math.min(N - 1, j * c), x = at(a - 6, b) - at(a + 6, b), z = at(a, b - 6) - at(a, b + 6), l = Math.hypot(x, 12 * step, z); P.push(cx - half + a * step, at(a, b), cz - half + b * step); M.push(x / l, (12 * step) / l, z / l); if (i < w && j < w) { const o = j * (w + 1) + i; I.push(o, o + w + 1, o + w + 2, o, o + w + 2, o + 1); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setIndex(I); this.far = new THREE.Mesh(g, mat); this.far.renderOrder = -1; this.w.scene.add(this.far);
    }
    this.buildRail(); this.buildBridge(); this.buildVillage();
  }
  buildRail() {
    const pos = [], uv = [], idx = [], nor = [], R = this.rail; let s = 0; R.forEach((p, i) => { const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z), nx = (-(b.z - a.z) / l) * 2.3, nz = ((b.x - a.x) / l) * 2.3; if (i) s += p.distanceTo(R[i - 1]); pos.push(p.x - nx, p.y + 0.1, p.z - nz, p.x + nx, p.y + 0.1, p.z + nz); nor.push(0, 1, 0, 0, 1, 0); uv.push(-2.3, s, 7, 2.3, s, 7); if (i < R.length - 1) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(uv, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, roadMaterial()); m.receiveShadow = true; this.group.add(m);
  }
  buildBridge() {
    const A = this.rail[this.i0], B = this.rail[this.i1], mid = A.clone().add(B).multiplyScalar(0.5), dir = B.clone().sub(A).setY(0).normalize(), L = SPANS.reduce((a, b) => a + b), slope = (B.y - A.y) / Math.hypot(B.x - A.x, B.z - A.z); this.mid = mid; this.dir = dir; this.L = L; this.slope = slope;
    const deck = (s) => mid.y - 0.35 + slope * s, ground = (s) => this.height(mid.x + dir.x * s, mid.z + dir.z * s), S = new THREE.Shape(); this.arch = []; let s = -L / 2; const piers = [s]; for (const w of SPANS) piers.push((s += w)); const half = piers.map((_, i) => { const a = SPANS[i - 1] || 0, b = SPANS[i] || 0, m = Math.max(a, b); return m >= 30 ? 3.1 : m >= 12 ? 1.5 : 1.15; });
    // Yan görünüş: üst kenar düz, alt kenar kemerler ve zemine inen ayaklar
    S.moveTo(-L / 2 - 6, deck(-L / 2 - 6)); S.lineTo(-L / 2 - 6, ground(-L / 2) - 8); SPANS.forEach((w, i) => {
      const a = piers[i] + half[i], b = piers[i + 1] - half[i + 1], r = (b - a) / 2, c = (a + b) / 2, crown = deck(c) - (w >= 30 ? 3.4 : 2.0), sp = crown - r, ga = ground(piers[i]) - 4, gb = ground(piers[i + 1]) - 4, ta = Math.max(0, sp - ga) * 0.02, tb = Math.max(0, sp - gb) * 0.02;
      this.arch.push([a, b, c, r, sp]); if (sp > ga) S.lineTo(a + ta, ga); S.lineTo(a, Math.max(sp, ga)); const n = 20; for (let k = 0; k <= n; k++) { const t = Math.PI - (k / n) * Math.PI; S.lineTo(c + Math.cos(t) * r, sp + Math.sin(t) * r); } if (sp > gb) S.lineTo(b - tb, gb);
    }); S.lineTo(L / 2 + 6, ground(L / 2) - 8); S.lineTo(L / 2 + 6, deck(L / 2 + 6)); S.closePath();
    const stone = stoneMaterial(0xc9b48f, 0.16), light = stoneMaterial(0xd9c8a6, 0.16), add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; G.add(o); return o; }, G = new THREE.Group(); G.position.set(mid.x, 0, mid.z); G.rotation.y = Math.atan2(-dir.z, dir.x); this.group.add(G); const W = 5.2;
    add(new THREE.ExtrudeGeometry(S, { depth: W, bevelEnabled: false }).translate(0, 0, -W / 2), stone);
    const tilt = Math.atan(slope), bar = (w, h, d, y, z) => add(new THREE.BoxGeometry(w, h, d).rotateZ(tilt).translate(0, mid.y - 0.35 + y, z), light); bar(L + 12, 0.55, W + 1.5, -0.15, 0); for (const z of [-1, 1]) { bar(L + 12, 0.16, 0.16, 1.45, z * 3.1); bar(L + 12, 0.1, 0.1, 0.95, z * 3.1); } const post = [];
    for (let k = -L / 2 - 5; k <= L / 2 + 5; k += 3) for (const z of [-3.1, 3.1]) post.push([new THREE.BoxGeometry(0.16, 1.5, 0.16).translate(k, deck(k) + 0.75, z), [0.5, 0.45, 0.36]]); add(merge(post), new THREE.MeshLambertMaterial({ vertexColors: true }));
    // Büyük ayaklar aşağıda genişler, kemer boyunlarında silme taşı
    piers.forEach((p, i) => { const g = ground(p) - 4, top = Math.min(...[this.arch[i - 1], this.arch[i]].filter(Boolean).map((a) => a[4])), h = top - g; if (half[i] > 2 && h > 12) { const c = new THREE.CylinderGeometry(1, 1 + h * 0.0075, h, 4, 1).rotateY(Math.PI / 4).scale((half[i] + 0.35) * Math.SQRT1_2 * 1.0 * Math.SQRT2 * Math.SQRT1_2 * Math.SQRT2, 1, 3.35); add(c.translate(p, g + h / 2, 0), stone); } if (h > 6) add(new THREE.BoxGeometry(half[i] * 2 + 1.1, 0.7, W + 1.3).translate(p, top, 0), light); });
    this.arch.forEach(([, , c, r, sp]) => { const n = Math.max(9, Math.round(r * 2)) | 1, L2 = []; for (let k = 0; k < n; k++) { const t = ((k + 0.5) / n) * Math.PI; L2.push([new THREE.BoxGeometry(r > 8 ? 1.3 : 0.8, ((Math.PI * r) / n) * 0.94, W + 0.35).rotateZ(t).translate(c + Math.cos(t) * (r + (r > 8 ? 0.6 : 0.35)), sp + Math.sin(t) * (r + (r > 8 ? 0.6 : 0.35)), 0), [1, 1, 1]]); } add(merge(L2), light); });
  }
  buildVillage() {
    const n = this.B.length / 5, wall = [1, 1, 1], roof = [0.52, 0.22, 0.13], pr = new THREE.CylinderGeometry(0.62, 0.62, 1.08, 3, 1).rotateX(Math.PI / 2).rotateZ(Math.PI).rotateY(Math.PI / 2).scale(1, 0.36, 1).translate(0, 1.1, 0);
    const g = merge([[new THREE.BoxGeometry(1, 1.35, 1).translate(0, 0.325, 0), wall], [pr, roof]]), m = new THREE.InstancedMesh(g, patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { emissive: 'totalEmissiveRadiance+=vec3(1.,.66,.36)*step(.55,h21(floor(vWp.xz*.5)+floor(vWp.y)))*step(.5,vColor.b)*uNight*.35;' }), n), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new V3(0, 1, 0), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const [x, z, l, w, r] = this.B.subarray(i * 5, i * 5 + 5), X = this.cx + x / 10, Z = this.cz + z / 10; const near = this.rail.some((p) => Math.hypot(p.x - X, p.z - Z) < l / 20 + 5); M.compose(new V3(X, this.height(X, Z) - (near ? 60 : 0), Z), Q.setFromAxisAngle(Y, -r / 1000), new V3(l / 10, 3.2 + (i % 3) * 1.3, w / 10)); m.setMatrixAt(i, M); m.setColorAt(i, c.setHSL(0.09, 0.18 + (i % 4) * 0.05, 0.5 + ((i * 7) % 5) * 0.06)); }
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m);
  }
  trees() { const L = new Map(); for (let i = 0; i < this.T.length; i += 2) { const x = this.cx + this.T[i] / 10, z = this.cz + this.T[i + 1] / 10, t = (i / 2) % 9 ? 2 : 0, k = Math.floor(x / 500) + ',' + Math.floor(z / 500) + ',' + t; let a = L.get(k); if (!a) L.set(k, (a = [])); a.push(x, z); } this.w.addTrees(L); }
  update(c) { this.group.visible = Math.hypot(c.x - this.cx, c.z - this.cz) < 16000; this.far.visible = !this.group.visible; }
  /** Kemerlerin altından geçilebilir: yalnızca taşa değince çarpışma */
  hit(x, y, z) {
    if (!this.mid || Math.abs(x - this.mid.x) > 110 || Math.abs(z - this.mid.z) > 110) return false; const dx = x - this.mid.x, dz = z - this.mid.z, s = dx * this.dir.x + dz * this.dir.z, u = -dx * this.dir.z + dz * this.dir.x; if (Math.abs(u) > 3.4 || Math.abs(s) > this.L / 2 + 6 || y > this.mid.y + this.slope * s + 1.4) return false;
    for (const [a, b, c, r, sp] of this.arch) if (s > a && s < b) return y > sp + Math.sqrt(Math.max(0, r * r - (s - c) ** 2)); return true;
  }
}
