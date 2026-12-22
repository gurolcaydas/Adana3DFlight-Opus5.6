// Adana'nın simge yapıları (ölçüler gerçeğe yakın) ve OSM'deki camiler için kubbe + minare.
import * as THREE from 'three';
import { patch, U } from './shaders.js';
const V3 = THREE.Vector3;
const glow = (color, power) => patch(new THREE.MeshLambertMaterial({ color }), { emissive: `totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.80,.52)*uNight*${power.toFixed(2)}*(.35+.9*max(dot(inverseTransformDirection(normal,viewMatrix),vec3(-.62,.1,.62)),0.)+.55*max(dot(inverseTransformDirection(normal,viewMatrix),vec3(.8,-.2,.2)),0.));` });
const dome = (r, k = 1) => new THREE.SphereGeometry(r, 28, 12, 0, 6.2832, 0, Math.PI / 2).scale(1, k, 1);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
function minaret(h, r) { // gövde, şerefeler ve külah profili
  const p = [[r * 1.7, 0], [r * 1.7, h * 0.16], [r, h * 0.21], [r * 0.96, h * 0.52], [r * 1.65, h * 0.545], [r * 1.65, h * 0.56], [r * 0.9, h * 0.562], [r * 0.86, h * 0.70], [r * 1.5, h * 0.722], [r * 1.5, h * 0.735], [r * 0.8, h * 0.737], [r * 0.76, h * 0.84], [r * 0.95, h * 0.845], [0.02, h]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(p, 12);
}
export function buildLandmarks(w) {
  const S = w.scene, H = (x, z) => w.terrain.height(x, z), hits = (w.lmHits = []), L = Object.fromEntries(w.info.landmarks.map((l) => [l[0], l]));
  const add = (g, geo, mat, x = 0, y = 0, z = 0, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const group = (x, z, heading, y = H(x, z)) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = -heading; S.add(g); return g; };
  const hit = (g, x, z, r, h) => { const v = new V3(x, 0, z).applyAxisAngle(new V3(0, 1, 0), g.rotation.y).add(g.position); hits.push([v.x, v.z, r, g.position.y + h]); };
  const stone = glow(0xd9cfbb, 0.42), white = glow(0xe8e4da, 0.34), lead = glow(0x77838c, 0.20), brick = glow(0xb08a63, 0.40), dark = new THREE.MeshLambertMaterial({ color: 0x39424a });

  { // Sabancı Merkez Camii: 32 m çaplı kubbe, 54 m yükseklik, 99 m'lik minareler. Kıble ~165°
    const [, x, z] = L['Sabancı Merkez Camii'], g = group(x, z, (164.7 * Math.PI) / 180);
    add(g, box(66, 13, 60), stone, 0, 0, -8); add(g, box(52, 21, 50), stone, 0, 0, -8); add(g, box(38, 30, 38), stone, 0, 0, -8);
    add(g, new THREE.CylinderGeometry(17, 17.6, 8, 32).translate(0, 4, 0), stone, 0, 30, -8); add(g, dome(16.8, 0.96), lead, 0, 38, -8); add(g, new THREE.ConeGeometry(0.5, 5, 8), new THREE.MeshLambertMaterial({ color: 0xd8a83a }), 0, 56, -8);
    for (const [a, b] of [[0, -27], [0, 11], [-19, -8], [19, -8]]) add(g, dome(12.5, 0.85), lead, a, 21, b);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { add(g, new THREE.CylinderGeometry(3, 3, 6, 12).translate(0, 3, 0), stone, a * 19, 28, -8 + b * 19); add(g, dome(3.4), lead, a * 19, 34, -8 + b * 19); for (const c of [0, 1]) add(g, dome(5), lead, a * 27.5, 13, -8 + b * (6 + c * 14)); }
    // avlu ve revak kubbeleri
    for (const a of [-1, 1]) { add(g, box(8, 8, 46), stone, a * 29, 0, 45); for (let i = 0; i < 6; i++) add(g, dome(3.5), lead, a * 29, 8, 26 + i * 7.6); } add(g, box(66, 8, 8), stone, 0, 0, 66); for (let i = 0; i < 8; i++) add(g, dome(3.5), lead, -28 + i * 8, 8, 66);
    for (const [a, b, h] of [[-35, -36, 99], [35, -36, 99], [-35, 20, 99], [35, 20, 99], [-34, 71, 75], [34, 71, 75]]) { add(g, minaret(h, 2.3), white, a, 0, b); hit(g, a, b, 3, h * 0.95); }
    hit(g, 0, -8, 33, 21); hit(g, 0, -8, 17, 54); hit(g, 0, 48, 30, 9);
  }
  { // Büyük Saat: 32 m, 1882
    const [, x, z] = L['Büyük Saat'], g = group(x, z, 0.1); add(g, box(5.6, 27, 5.6), brick); add(g, box(6.4, 1.2, 6.4), stone, 0, 21, 0); add(g, box(6.6, 1, 6.6), stone, 0, 27, 0); add(g, box(3.8, 3, 3.8), brick, 0, 28, 0); add(g, dome(2.1), lead, 0, 31, 0);
    const face = patch(new THREE.MeshLambertMaterial({ color: 0xf5efe0 }), { emissive: 'totalEmissiveRadiance+=vec3(1.,.9,.7)*uNight*.9;' }); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, m = add(g, new THREE.CircleGeometry(1.7, 24), face, Math.sin(a) * 2.83, 24.4, Math.cos(a) * 2.83, a); m.castShadow = false; add(g, new THREE.BoxGeometry(0.2, 1.3, 0.05), dark, Math.sin(a) * 2.88, 24.9, Math.cos(a) * 2.88, a); } hit(g, 0, 0, 3.6, 32);
  }
  { // Taşköprü: iki yaka arasında kemerli Roma köprüsü (uçları OSM'den)
    const a = [300, 1541], b = [597, 1507], Lk = Math.hypot(b[0] - a[0], b[1] - a[1]), yA = H(...a), yB = H(...b), yw = H(450, 1524), top = Math.max(yA, yB) + 0.8, n = 15, s = new THREE.Shape(), step = Lk / n, hgt = Math.max(7.5, top - yw + 1);
    s.moveTo(0, 0); for (let i = 0; i < n; i++) { const c = (i + 0.5) * step, big = 1 - Math.abs(i - 7) / 11, r = step * 0.36 * (0.72 + 0.34 * big), sp = hgt * 0.3 * big; s.lineTo(c - r, 0); s.lineTo(c - r, sp); s.absarc(c, sp, r, Math.PI, 0, true); s.lineTo(c + r, 0); } s.lineTo(Lk, 0); s.lineTo(Lk, hgt - 0.2); s.quadraticCurveTo(Lk / 2, hgt + 3.2, 0, hgt - 0.2); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 11, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -5.5), m = new THREE.Mesh(geo, glow(0xc4b092, 0.55)); m.position.set(a[0], top - hgt + 0.2, a[1]); m.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]); m.castShadow = m.receiveShadow = true; S.add(m);
    for (let i = 0; i <= 10; i++) hits.push([a[0] + ((b[0] - a[0]) * i) / 10, a[1] + ((b[1] - a[1]) * i) / 10, 12, top + 1]);
  }
  { // Yeni Adana Stadyumu
    const st = w.info.stadium, g = group(st.x, st.z, 0), a = 92, b = 122, rot = st.rot, ring = (prof) => { const N = 144, pos = [], idx = []; for (let i = 0; i <= N; i++) { const t = (i / N) * 6.28318, c = Math.cos(t), s = Math.sin(t), q = 1 / Math.pow(Math.abs(c) ** 4 + Math.abs(s) ** 4, 0.25); for (const [off, y] of prof) pos.push(c * q * (b - off), y, s * q * (a - off)); } const k = prof.length; for (let i = 0; i < N; i++) for (let j = 0; j < k - 1; j++) { const p = i * k + j; idx.push(p, p + 1, p + k, p + 1, p + k + 1, p + k); } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); return geo; };
    const ds = (m) => { m.side = THREE.DoubleSide; return m; }; g.rotation.y = -rot; add(g, ring([[0, -3], [-1.5, 13], [-4.5, 14], [-5, 27]]), ds(glow(0xe6e6e4, 0.25))); add(g, ring([[2, 22], [18, 13], [19, 11], [44, 1]]), ds(glow(0x3d6e9e, 0.25))); add(g, ring([[-5, 27], [30, 31]]), ds(glow(0xf2f2f0, 0.4)));
    const c = document.createElement('canvas'); c.width = 256; c.height = 168; const x = c.getContext('2d'); for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? '#3f7d2c' : '#4a8c34'; x.fillRect((i * 256) / 12, 0, 22, 168); } x.strokeStyle = '#fff'; x.lineWidth = 1.6; x.strokeRect(8, 8, 240, 152); x.beginPath(); x.moveTo(128, 8); x.lineTo(128, 160); x.stroke(); x.beginPath(); x.arc(128, 84, 21, 0, 7); x.stroke(); x.strokeRect(8, 38, 38, 92); x.strokeRect(210, 38, 38, 92);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.MeshLambertMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0 }); w.pitchMat = pm; add(g, new THREE.PlaneGeometry(112, 74).rotateX(-Math.PI / 2), pm, 0, 1.2, 0).castShadow = false; for (let i = 0; i < 24; i++) { const q = (i / 24) * 6.283, v = new V3(Math.cos(q) * 110, 0, Math.sin(q) * 82).applyAxisAngle(new V3(0, 1, 0), g.rotation.y); hits.push([st.x + v.x, st.z + v.z, 16, g.position.y + 30]); }
  }
  // Diğer camiler
  const M = w.info.mosques.filter(([x, z]) => Math.hypot(x - L['Sabancı Merkez Camii'][1], z - L['Sabancı Merkez Camii'][2]) > 120), n = M.length, D = new THREE.InstancedMesh(dome(1, 0.9), lead, n), R = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 16), stone, n), T = new THREE.InstancedMesh(minaret(1, 0.034), white, n * 2), m4 = new THREE.Matrix4(); let k = 0;
  M.forEach(([x, z, s, h], i) => {
    const y = H(x, z), r = Math.min(14, Math.max(3.2, s * 0.32)), mh = Math.min(52, 24 + s * 0.6), a = ((i * 7) % 4) * 1.5708 + 0.6, d = s * 0.5 + 1.5; m4.makeScale(r, r, r).setPosition(x, y + h + r * 0.28, z); D.setMatrixAt(i, m4); m4.makeScale(r * 1.02, r * 0.7, r * 1.02).setPosition(x, y + h, z); R.setMatrixAt(i, m4);
    for (let j = 0; j < 2; j++) { if (j && s < 26) { m4.makeScale(0, 0, 0); } else { const b = a + j * 1.5708, px = x + Math.cos(b) * d, pz = z + Math.sin(b) * d; m4.makeScale(mh, mh, mh).setPosition(px, y, pz); hits.push([px, pz, 1.8, y + mh * 0.93]); } T.setMatrixAt(k++, m4); } hits.push([x, z, r, y + h + r]);
  });
  for (const o of [D, R, T]) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; S.add(o); }
}
export function landmarkHit(w, x, y, z) { for (const [a, b, r, top] of w.lmHits) if (y < top && Math.abs(x - a) < r && Math.abs(z - b) < r && Math.hypot(x - a, z - b) < r) return true; return false; }
