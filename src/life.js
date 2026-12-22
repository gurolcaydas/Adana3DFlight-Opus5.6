// Canlı şehir: uzak yollarda akan trafik, trenler, Seyhan'da ve baraj gölünde tekneler, havadaki diğer uçaklar.
import * as THREE from 'three';
import { patch, U, lightMaterial } from './shaders.js';
import { merge } from './detail.js';
import { PlaneModel } from './planes.js';
import { euler } from './physics.js';
const V3 = THREE.Vector3, W1 = [1, 1, 1], box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
/** Noktaları eşit aralıklı, yay uzunluğuyla gezilebilen yola çevirir */
export class Path {
  constructor(pts, closed = false) { this.c = new THREE.CatmullRomCurve3(pts, closed, 'centripetal'); this.closed = closed; this.c.arcLengthDivisions = Math.min(4000, pts.length * 24); this.len = this.c.getLength(); }
  at(s, out) { let u = s / this.len; u = this.closed ? ((u % 1) + 1) % 1 : Math.min(1, Math.max(0, u)); return this.c.getPointAt(u, out); }
}
// Nehir ekseni: barajdan Taşköprü'nün güneyine (x, z)
export const RIVER = [[-40, -1610], [80, -1486], [220, -1346], [325, -1178], [402, -996], [470, -842], [542, -688], [618, -534], [660, -380], [676, -240], [672, -30], [690, 180], [722, 430], [715, 660], [640, 840], [500, 1000], [455, 1180], [450, 1360], [446, 1470]];
const hull = (L, W, H, bow = 0.35) => { const s = new THREE.Shape(); s.moveTo(-W / 2, L / 2); s.lineTo(W / 2, L / 2); s.lineTo(W / 2, -L * (0.5 - bow)); s.quadraticCurveTo(W * 0.42, -L * 0.42, 0, -L / 2); s.quadraticCurveTo(-W * 0.42, -L * 0.42, -W / 2, -L * (0.5 - bow)); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: H, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, H * 0.72, 0); }; // burun -z
function boatGeometries() {
  const win = [0.03, 0.05, 0.07], wood = [0.34, 0.17, 0.07], blk = [0.02, 0.02, 0.025], red = [0.55, 0.04, 0.03], post = []; for (let i = 0; i < 6; i++) for (const x of [-2, 2]) post.push([box(0.12, 2.3, 0.12, x, 1.3, -5 + i * 2.4), W1]);
  const row = []; for (const z of [-2.6, -0.8, 1, 2.8]) row.push([box(0.4, 0.75, 0.3, 0, 0.25, z), [0.7, 0.35, 0.05]], [box(6.2, 0.05, 0.07, 0, 0.55, z - 0.3), [0.8, 0.8, 0.75]]);
  const sail = (pts, x) => { const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(...p))); return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x, 0, 0); };
  return [
    { g: merge([[hull(19, 5, 1.9), W1], [box(4.7, 0.5, 14, 0, 1.0, 1), wood], ...post, [box(4.9, 0.18, 14.4, 0, 3.6, 1), [0.10, 0.28, 0.50]], [box(2.4, 1.9, 2.6, 0, 1.5, -5.6), W1], [box(2.5, 0.8, 2.2, 0, 2.2, -5.7), win], [box(4.2, 0.45, 9, 0, 1.5, 2), red]]), len: 19, v: 3.2, wake: 0.55 }, // gezi teknesi
    { g: merge([[hull(6.4, 2.2, 0.9), W1], [box(1.7, 0.5, 1.7, 0, 0.6, 0.2), blk], [box(1.6, 0.5, 0.08, 0, 0.9, -0.8), win], [box(0.5, 0.9, 0.5, 0, 0.3, 3.1), blk]]), len: 6.4, v: 11, wake: 1 }, // sürat teknesi
    { g: merge([[hull(10.8, 1.4, 0.7, 0.3), blk], [box(0.12, 1.5, 0.5, 0, 0.5, -5.3), [0.5, 0.5, 0.52]], [box(0.12, 1.1, 0.4, 0, 0.5, 5.2), blk], [box(1, 0.5, 2.2, 0, 0.35, 0.4), red], [box(0.4, 1.7, 0.3, 0.2, 0.5, 4.2), [0.75, 0.75, 0.75]], [box(0.05, 0.05, 4.2).rotateX(0.5).translate(0.6, 1.3, 3), wood]]), len: 10.8, v: 1.3, wake: 0.12 }, // gondol
    { g: merge([[hull(12.4, 0.65, 0.36, 0.45), W1], ...row]), len: 12.4, v: 4.3, wake: 0.3 }, // kürek teknesi
    { g: merge([[hull(8.4, 2.6, 1.1), W1], [box(0.13, 10.5, 0.13, 0, 0.8, -0.8), [0.6, 0.6, 0.6]], [sail([[-0.7, 2.1], [3.4, 2.1], [-0.7, 10.9]], 0.05), [0.92, 0.9, 0.85]], [sail([[-3.9, 1.3], [-0.95, 1.6], [-0.95, 9.2]], 0.05), [0.85, 0.86, 0.88]], [box(1.5, 0.6, 2.6, 0, 0.7, -0.4), wood]]), len: 8.4, v: 2.6, wake: 0.22 }, // yelkenli
  ];
}
const VS_WAKE = 'attribute float aW; varying vec2 vQ; varying float vW; varying vec3 vP; void main(){ vQ=uv; vW=aW; vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vP=w.xyz; vec4 m=viewMatrix*w; m.xyz*=1.-min(.003+.15/length(m.xyz),.05); gl_Position=projectionMatrix*m; }';

export class Life {
  constructor(world) { this.w = world; this.t = 0; this.m = new THREE.Matrix4(); this.p = new V3(); this.p2 = new V3(); this.traffic(); this.trains(); this.boats(); this.air(); }
  // ---------- uzak trafik: her araç kendi aralığını kat edip başa döner, bütün yol kesintisiz akar ----------
  traffic() {
    const A = [], B = [], C = [], D = [], pal = [[0.8, 0.8, 0.8], [0.75, 0.74, 0.7], [0.05, 0.05, 0.06], [0.25, 0.27, 0.3], [0.45, 0.05, 0.04], [0.06, 0.1, 0.3], [0.8, 0.5, 0.05]], dens = this.w.q.far; let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (const r of this.w.routes) {
      if (r.k > 3) continue; const gap = [70, 58, 72, 110][r.k] / dens, n = Math.floor(r.len / gap); if (!n) continue; const p = r.p, m = p.length / 4, at = (q) => { let j = 0; while (j < m - 2 && p[(j + 1) * 4 + 3] < q) j++; const o = j * 4, t = Math.min(1, Math.max(0, (q - p[o + 3]) / (p[o + 7] - p[o + 3] || 1))), L = Math.hypot(p[o + 4] - p[o], p[o + 6] - p[o + 2]) || 1; return [p[o] + (p[o + 4] - p[o]) * t, p[o + 1] + (p[o + 5] - p[o + 1]) * t + 0.9, p[o + 2] + (p[o + 6] - p[o + 2]) * t, (p[o + 4] - p[o]) / L, (p[o + 6] - p[o + 2]) / L]; }, g = r.len / n, v = [25, 17, 14, 11][r.k];
      const dirs = r.k < 2 ? [1] : [1, -1]; for (const d of dirs) for (const lane of r.k < 2 ? [0.25, 0.65] : [0.4]) { const ph = rnd(); for (let i = 0; i < n; i++) { if (rnd() < 0.22) continue; const jit = rnd() * 0.5; let a = at(i * g), b = at((i + 1) * g); if (d < 0) [a, b] = [b, a]; const o = lane * r.w; for (const [q, O] of [[a, A], [b, B]]) O.push(q[0] - q[4] * d * o, q[1], q[2] + q[3] * d * o); C.push(...pal[(rnd() * 7) | 0]); D.push(ph + jit * 0.4, v / g); } }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 2)); this.nFar = A.length / 3;
    const L = lightMaterial(), fog = L.vertexShader.slice(0, L.vertexShader.indexOf('attribute')); this.far = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: fog + `attribute vec3 aB,aC; attribute vec2 aD; uniform float uTime,uNight,uPx; uniform vec3 uSunCol,uHorizon; varying vec4 vC; void main(){ vec3 p=mix(position,aB,fract(aD.x+uTime*aD.y)); vec4 mv=viewMatrix*vec4(p,1.); float d=length(mv.xyz); mv.xyz*=1.-min(.002+.5/d,.05); gl_Position=projectionMatrix*mv;
        float f=smoothstep(1500.,2100.,d)*smoothstep(16000.,9000.,d)*exp(-fogDepth(cameraPosition.y,p.y,d)); if(f<.01){ gl_Position=vec4(2.,2.,2.,1.); return; } float s=mix(3.6,5.2,uNight)*uPx*900./d; gl_PointSize=max(s,1.7*uPx); float dim=clamp(s/(1.7*uPx),.3,1.);
        float h=dot(normalize(aB-position),normalize(cameraPosition-p)); vec3 n=mix(vec3(1.,.07,.03),vec3(1.,.93,.78),smoothstep(-.2,.3,h))*(1.2+abs(h)); vec3 day=aC*(uSunCol*.55+uHorizon*.5); vC=vec4(mix(day*.9,n,smoothstep(.3,.8,uNight))*dim*f,dim*f*(1.-uNight)); }`,
      fragmentShader: `varying vec4 vC; void main(){ vec2 p=gl_PointCoord-.5; float a=smoothstep(.5,.25,length(p)); gl_FragColor=vC*a; 
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); this.far.frustumCulled = false; this.far.renderOrder = 4; this.w.scene.add(this.far);
  }
  // ---------- trenler ----------
  trains() {
    const R = this.w.routes.filter((r) => r.k === 7).map((r) => { const o = []; for (let i = 0; i < r.p.length; i += 4) o.push(new V3(r.p[i], r.p[i + 1], r.p[i + 2])); return o; }), used = new Set(), lines = [];
    const dir = (a, b) => b.clone().sub(a).setY(0).normalize(), len = (o) => o.reduce((s, p, i) => s + (i ? p.distanceTo(o[i - 1]) : 0), 0), ord = R.map((o, i) => [len(o), i]).sort((a, b) => b[0] - a[0]);
    for (const [, i0] of ord) { if (used.has(i0) || lines.length > 5) continue; used.add(i0); let L = [...R[i0]]; for (let side = 0; side < 2; side++) { for (;;) { const e = L.at(-1), d = dir(L.at(-2), e); let best = null; R.forEach((o, i) => { if (used.has(i)) return; for (const q of [o, [...o].reverse()]) if (q[0].distanceTo(e) < 4) { const c = d.dot(dir(q[0], q[1])); if (c > 0.85 && (!best || c > best[0])) best = [c, i, q]; } }); if (!best) break; used.add(best[1]); L.push(...best[2].slice(1)); } L.reverse(); } if (len(L) > 2500) lines.push(L); }
    const coach = (c, nose) => merge([[box(2.9, 2.9, 24.4, 0, 1.0, 0), c], [box(2.95, 0.95, 21.5, 0, 2.3, 0), [0.03, 0.04, 0.05]], [box(2.6, 0.35, 24, 0, 3.9, 0), [0.45, 0.46, 0.47]], [box(2.2, 0.8, 5, 0, 0.2, -8), [0.05, 0.05, 0.05]], [box(2.2, 0.8, 5, 0, 0.2, 8), [0.05, 0.05, 0.05]], ...(nose ? [[box(2.9, 0.5, 24.5, 0, 1.2, 0), [0.6, 0.03, 0.03]]] : [])]), lit = 'totalEmissiveRadiance+=vec3(1.,.82,.55)*step(diffuseColor.b,.06)*step(.028,diffuseColor.r)*step(diffuseColor.r,.04)*uNight*1.1;';
    const g = coach([0.72, 0.73, 0.74], true), mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { emissive: lit }), L = lines.slice(0, 3).map((l) => ({ l, n: 6, v: 24 })); L.push({ l: this.w.varda.rail, n: 5, v: 11, varda: true });
    this.trainL = L.map((t, i) => { const m = new THREE.InstancedMesh(g, mat, t.n); m.castShadow = true; m.frustumCulled = false; this.w.scene.add(m); return { ...t, m, path: new Path(t.l.filter((p, j) => !j || p.distanceTo(t.l[j - 1]) > 0.5)), s: 0.3 + i * 0.13, d: 1 }; }); for (const t of this.trainL) t.s = t.varda ? t.path.len * 0.36 : t.s * t.path.len;
  }
  updateTrains(dt, c) {
    for (const t of this.trainL) {
      t.s += t.v * t.d * dt; const L = t.n * 25.2; if (t.s > t.path.len - L - 5) { t.d = -1; t.s = t.path.len - L - 5; } else if (t.s < 5) { t.d = 1; t.s = 5; } t.path.at(t.s + L / 2, this.p); t.m.visible = this.p.distanceTo(c) < 9000; if (!t.m.visible) continue;
      for (let i = 0; i < t.n; i++) { const a = t.path.at(t.s + i * 25.2 + 3, this.p), b = t.path.at(t.s + i * 25.2 + 21.5, this.p2), z = b.clone().sub(a), l = z.length(); z.divideScalar(l || 1); const x = new V3(z.z, 0, -z.x).normalize(), y = new V3().crossVectors(z, x); this.m.makeBasis(x, y, z).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.05, (a.z + b.z) / 2); t.m.setMatrixAt(i, this.m); } t.m.instanceMatrix.needsUpdate = true;
    }
  }
  // ---------- tekneler ----------
  boats() {
    const w = this.w, G = boatGeometries(), h = (x, z) => w.height(x, z), offset = (P, o) => P.map(([x, z], i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x - ((b[1] - a[1]) / l) * o, z + ((b[0] - a[0]) / l) * o]; });
    const loop = (i0, i1, o) => { const R = RIVER.slice(i0, i1), P = [...offset(R, o), ...offset(R, -o).reverse()]; return new Path(P.map(([x, z]) => new V3(x, h(x, z), z)), true); }, big = loop(4, 18, 19), mid = loop(7, 15, 9), top = loop(0, 5, 13);
    const lake = (cx, cz, rx, rz, a = 0) => { for (let k = 1; k > 0.15; k *= 0.8) { const P = []; for (let i = 0; i < 14; i++) { const t = (i / 14) * 6.2832, r = 1 + 0.16 * Math.sin(t * 3 + a), X = Math.cos(t) * rx * r * k, Z = Math.sin(t) * rz * r * k; P.push([cx + X * Math.cos(a) - Z * Math.sin(a), cz + X * Math.sin(a) + Z * Math.cos(a)]); } if (P.every(([x, z]) => w.isWater(x, z) && w.isWater(x + 25, z) && w.isWater(x - 25, z))) return new Path(P.map(([x, z]) => new V3(x, h(x, z), z)), true); } return null; };
    const B = []; const add = (k, path, s, col, v = 1) => { if (path) B.push({ k, path, s: s * path.len, col, v: G[k].v * v }); }; const cs = [[0.85, 0.86, 0.86], [0.9, 0.88, 0.8], [0.15, 0.3, 0.5], [0.7, 0.12, 0.08], [0.8, 0.8, 0.85]];
    add(0, big, 0.12, cs[0]); add(0, big, 0.62, cs[1]); add(1, big, 0.36, cs[4], 0.75); add(1, big, 0.83, cs[3], 0.75); for (let i = 0; i < 5; i++) add(2, mid, 0.05 + i * 0.19, [1, 1, 1]); add(3, top, 0.2, cs[1]); add(3, top, 0.7, cs[3]); add(3, big, 0.48, cs[4]); add(3, big, 0.95, cs[2]);
    const LK = [[-800, -6000], [-2600, -7600], [-4200, -8200], [-900, -7600], [-2200, -9200], [-5600, -8800], [400, -5400], [-3400, -9800]]; LK.forEach(([x, z], i) => { const p = lake(x, z, 620 + (i % 3) * 190, 330 + (i % 2) * 160, i * 0.7); add(4, p, 0.1 + i * 0.11, cs[0]); add(4, p, 0.55, i % 2 ? cs[2] : cs[1], 0.9); if (i % 2) add(1, p, 0.8, cs[i % 5]); if (i % 3 === 0) add(0, p, 0.3, cs[1]); });
    const keep = B.filter((_, i) => w.q.boats >= 1 || i % 2 === 0); this.boatL = keep; const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { emissive: 'totalEmissiveRadiance+=vColor.rgb*uNight*.05;' });
    this.boatM = G.map((g, k) => { const L = keep.filter((b) => b.k === k), m = new THREE.InstancedMesh(g.g, mat, Math.max(1, L.length)); L.forEach((b, i) => { b.i = i; m.setColorAt(i, new THREE.Color(...b.col)); }); m.count = L.length; m.castShadow = true; m.frustumCulled = false; w.scene.add(m); return m; });
    const wg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5); wg.setAttribute('aW', new THREE.InstancedBufferAttribute(new Float32Array(keep.map((b) => G[b.k].wake)), 1)); this.wake = new THREE.InstancedMesh(wg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: VS_WAKE, fragmentShader: `varying vec2 vQ; varying float vW; varying vec3 vP; uniform sampler2D uNoise; uniform float uTime,uNight; uniform vec3 uHorizon,uSunCol; void main(){ float y=1.-vQ.y,x=abs(vQ.x-.5)*2.; float n=texture2D(uNoise,vP.xz*.09+uTime*.02).r; float arm=smoothstep(.16,.0,abs(x-y*.92)),mid=smoothstep(.42,.0,x)*smoothstep(.9,.0,y); float a=(arm*.55+mid*.75*(1.-y))*smoothstep(1.,.35,y)*smoothstep(.0,.04,y)*(.45+.9*n)*vW; gl_FragColor=vec4((uHorizon*.6+uSunCol*.45*(1.-uNight*.8)),min(a,.85)); 
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }), keep.length); this.wake.frustumCulled = false; this.wake.renderOrder = 2; w.scene.add(this.wake); this.boatG = G;
    this.boatPts = w.points(new Float32Array(keep.length * 6), keep.flatMap(() => [1, 0.85, 0.6, 0.8, 1, 0.1, 0.05, 0.5]), lightMaterial({ size: 2.4 })); this.boatPts.frustumCulled = false; w.scene.add(this.boatPts);
  }
  updateBoats(dt, c) {
    const show = Math.hypot(c.x + 800, c.z + 3000) < 16000; for (const m of [...this.boatM, this.wake, this.boatPts]) m.visible = show; if (!show) return; const wind = this.w.weather.speed, pp = this.boatPts.geometry.attributes.position, up = new V3(), f = new V3(), r = new V3();
    this.boatL.forEach((b, j) => {
      const G = this.boatG[b.k]; b.s += b.v * dt * (b.k === 4 ? 0.7 + wind * 0.06 : 1); const a = b.path.at(b.s, this.p); f.copy(b.path.at(b.s + 6, this.p2)).sub(a).setY(0).normalize(); const t = this.t * 1.1 + j * 2.3, chop = 0.25 + wind * 0.05, roll = (b.k === 4 ? 0.16 + wind * 0.012 : 0) + Math.sin(t) * 0.035 * chop, pit = Math.sin(t * 1.3) * 0.02 * chop + (b.k === 1 ? 0.05 : 0);
      r.set(-f.z, 0, f.x); up.set(0, 1, 0).addScaledVector(r, roll).addScaledVector(f, -pit).normalize(); const z = f.clone().negate().addScaledVector(up, up.dot(f)).normalize(), x = new V3().crossVectors(up, z); this.m.makeBasis(x, up, z).setPosition(a.x, a.y + 0.12 + Math.sin(t * 0.9) * 0.05 * chop, a.z); this.boatM[b.k].setMatrixAt(b.i, this.m);
      const L = G.len * (b.k === 1 ? 9 : 3.6), W = G.len * (b.k === 1 ? 3 : 1.15); this.m.makeBasis(new V3(-f.z * W, 0, f.x * W), new V3(0, 1, 0), new V3(-f.x * L, 0, -f.z * L)).setPosition(a.x + f.x * G.len * 0.4, a.y + 0.14, a.z + f.z * G.len * 0.4); this.wake.setMatrixAt(j, this.m);
      pp.setXYZ(j * 2, a.x, a.y + (b.k === 4 ? 11 : b.k ? 1.6 : 4.2), a.z); pp.setXYZ(j * 2 + 1, a.x - f.x * G.len * 0.45, a.y + 1.2, a.z - f.z * G.len * 0.45);
    }); for (const m of this.boatM) m.instanceMatrix.needsUpdate = true; this.wake.instanceMatrix.needsUpdate = true; pp.needsUpdate = true;
  }
  // ---------- diğer uçaklar ----------
  air() {
    const w = this.w, H = (x, z) => w.height(x, z), rw = (n) => w.info.airports.runways.find((r) => r.name === n), mk = (r, off, alt, side) => { // meydan turu: kalkış, yan, karşı bacak, son yaklaşma
      const L = r.len, ux = (r.b[0] - r.a[0]) / L, uz = (r.b[1] - r.a[1]) / L, P = (s, u, y) => { const x = r.a[0] + ux * s - uz * u * side, z = r.a[1] + uz * s + ux * u * side; return new V3(x, (y < 1 ? H(x, z) : 0) + y, z); }, k = off, g = H(...r.a); return [P(300, 0, 0.9), P(L * 0.45, 0, 0.95), P(L * 0.75, 0, g + 45), P(L + 1200, 0, g + alt * 0.55), P(L + 1900 + k * 0.4, k * 0.35, g + alt * 0.85), P(L + 1500, k, g + alt), P(L * 0.4, k * 1.05, g + alt), P(-2600, k, g + alt), P(-4200 - k * 0.4, k * 0.55, g + alt * 0.8), P(-4000, k * 0.08, g + alt * 0.62), P(-2300, 0, g + 135), P(-700, 0, g + 48), P(0, 0, g + 11)]; };
    const spec = [{ id: 'a320', pts: mk(rw('Şakirpaşa'), 3400, 620, -1), v: 82, s: 0.55, name: 'A320', gear: 1 }, { id: 'c172', pts: [[1200, 260, -2400], [2600, 280, -200], [1700, 270, 2400], [-900, 250, 2900], [-2300, 260, 600], [-1300, 270, -2300]].map((p) => new V3(...p)), v: 48, s: 0.1, name: 'Cessna 172' }, { id: 'a320', pts: [[-9000, 1500, 5200], [-2000, 1420, 1500], [5200, 1350, -4200], [9800, 1450, -9800], [2500, 1550, -15000], [-9000, 1600, -9500], [-14500, 1580, -1500]].map((p) => new V3(...p)), v: 125, s: 0.3, name: 'A320' }, { id: 'f16', pts: mk(rw('İncirlik'), 4200, 950, 1), v: 150, s: 0.75, name: 'F-16' }];
    this.planes = spec.map((q) => { const m = new PlaneModel(q.id), path = new Path(q.pts, true); w.scene.add(m.group); return { ...q, m, path, s: q.s * path.len, pos: new V3(), bank: 0, ac: { ail: 0, elev: 0, trim: 0, rud: 0, flaps: 0, gearPos: 0, engine: 0.6, crashed: null, speed: q.v, authority: () => 1 } }; });
    this.beacon = w.points(new Float32Array(spec.length * 3), spec.flatMap(() => [1, 0.95, 0.9, 1.5]), lightMaterial({ size: 9, day: 0.6 })); this.beacon.frustumCulled = false; w.scene.add(this.beacon);
  }
  updateAir(dt, c, env) {
    const pp = this.beacon.geometry.attributes.position, ca = this.beacon.geometry.attributes.aC; this.planes.forEach((q, i) => {
      const y0 = q.pos.y, gnd = y0 - this.w.height(q.pos.x, q.pos.z), low = q.name !== 'Cessna 172' && gnd < 25; q.vel = q.vel ?? q.v; q.vel += ((low ? q.v * 0.72 : q.v) - q.vel) * Math.min(1, dt * 0.3); q.s += q.vel * dt; const a = q.path.at(q.s, q.pos), b = q.path.at(q.s + q.v * 0.8, this.p), h = Math.atan2(b.x - a.x, -(b.z - a.z)), e = q.path.at(q.s + q.v * 2.6, this.p2), h2 = Math.atan2(e.x - b.x, -(e.z - b.z)); let d = Math.atan2(Math.sin(h2 - h), Math.cos(h2 - h));
      const bk = Math.max(-0.9, Math.min(0.9, Math.atan((q.v * d) / 1.75 / 9.81))), leg = -Math.min(...q.m.spec.gear.map((g) => g[1])); q.bank += (bk - q.bank) * Math.min(1, dt * 0.8); const pit = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)) + (low ? 0.03 : 0.045); q.ac.gearPos = q.m.spec.retract ? Math.max(0, Math.min(1, (230 - gnd) / 60)) : 1; q.ac.flaps = q.m.spec.retract && gnd < 420 ? 0.6 : 0; q.ac.speed = q.vel; q.ac.engine = b.y > a.y + 1 ? 0.95 : 0.55;
      const D = a.distanceTo(c); q.m.group.visible = D < 7000; q.dist = D; const gy = this.w.height(a.x, a.z) + leg; if (gnd < 60) a.y = Math.max(a.y + leg * 0.6, gy); if (q.m.group.visible) { q.m.group.position.copy(a); q.m.group.quaternion.set(...euler(h, Math.min(0.35, gnd < leg + 1.5 ? 0 : pit), gnd < 12 ? 0 : q.bank)); q.m.update(dt, q.ac, env); if (q.m.spot) q.m.spot.intensity = 0; }
      pp.setXYZ(i, a.x, a.y, a.z); ca.setXYZW(i, 1, 0.95, 0.9, (D < 900 ? 0 : 1.5) * (0.5 + 0.5 * Math.pow(Math.max(0, Math.sin(this.t * 5 + i)), 8)));
    }); pp.needsUpdate = ca.needsUpdate = true;
  }
  update(dt, c) { this.t += dt; this.far.visible = c.y < 5000 && Math.hypot(c.x, c.z) < 26000; this.updateTrains(dt, c); this.updateBoats(dt, c); this.updateAir(dt, c, this.env); }
  /** Oyuncunun uçağı başka bir uçağa değdi mi */
  strike(p, r) { return this.planes.find((q) => Math.hypot(q.pos.x - p[0], (q.pos.y - p[1]) * 1.6, q.pos.z - p[2]) < r + q.m.spec.b * 0.38); }
}
