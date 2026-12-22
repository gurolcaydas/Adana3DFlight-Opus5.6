// Uçağın yakınındaki ince ayrıntılar: balkon, klima, güneş enerjisi, park etmiş araçlar.
import * as THREE from 'three';
import { X0, Z0 } from './terrain.js';
import { patch, PAL } from './shaders.js';

const DC = 200;
/** Parçaları köşe renkli tek geometride toplar: [geometri, renk | y=>renk] */
export function merge(parts) {
  const p = [], n = [], c = [], u = [];
  for (const [g0, col] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, P = g.attributes.position.array, N = g.attributes.normal.array, T = g.attributes.uv?.array;
    for (let i = 0; i < P.length; i++) { p.push(P[i]); n.push(N[i]); }
    for (let i = 0; i < P.length / 3; i++) { c.push(...(typeof col === 'function' ? col(P[i * 3 + 1]) : col)); u.push(T ? T[i * 2] : 0, T ? T[i * 2 + 1] : 0); }
  }
  const g = new THREE.BufferGeometry();
  for (const [k, a, s] of [['position', p, 3], ['normal', n, 3], ['color', c, 3], ['uv', u, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  return g;
}
export function carGeometry() {
  const s = new THREE.Shape([[-2.1, 0.32], [-2.15, 0.72], [-2.0, 0.92], [-1.05, 1.0], [-0.35, 1.44], [0.95, 1.46], [1.7, 1.02], [2.1, 0.96], [2.15, 0.5], [2.05, 0.32]].map((q) => new THREE.Vector2(...q)));
  const body = new THREE.ExtrudeGeometry(s, { depth: 1.62, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 1 }).translate(0, 0, -0.81).rotateY(-Math.PI / 2), G = [0.05, 0.06, 0.07];
  const wheel = (x, z) => new THREE.CylinderGeometry(0.33, 0.33, 0.24, 9).rotateZ(Math.PI / 2).translate(x, 0.33, z), glass = (w, h, y, z, rx) => new THREE.PlaneGeometry(w, h).rotateX(rx).translate(0, y, z);
  const side = (k) => new THREE.PlaneGeometry(1.75, 0.34).rotateY((k * Math.PI) / 2).translate(k * 0.895, 1.2, 0.35);
  return merge([[body, [1, 1, 1]], ...[[-0.78, -1.3], [0.78, -1.3], [-0.78, 1.32], [0.78, 1.32]].map((q) => [wheel(...q), [0.02, 0.02, 0.02]]), [glass(1.45, 0.72, 1.285, -0.77, -1.0).rotateY(0), G], [glass(1.4, 0.74, 1.30, 1.39, Math.PI + 1.02).rotateY(0), G], [side(1), G], [side(-1), G]]);
}
function heaterGeometry() { // düz panel + yatay depo + ayaklar
  const leg = (x, z, h) => new THREE.BoxGeometry(0.05, h, 0.05).translate(x, h / 2, z), dark = [0.018, 0.026, 0.045], st = [0.35, 0.36, 0.37];
  return merge([[new THREE.BoxGeometry(1.9, 0.09, 1.75).rotateX(0.72).translate(0, 0.72, 0.35), (y) => (y > 0.05 ? dark : st)], [new THREE.CylinderGeometry(0.29, 0.29, 1.75, 9).rotateZ(Math.PI / 2).translate(0, 1.52, -0.5), [0.72, 0.72, 0.70]], [leg(-0.8, -0.5, 1.3), st], [leg(0.8, -0.5, 1.3), st]]);
}
const CAR = 'vec3[8](vec3(.62),vec3(.55,.56,.57),vec3(.70,.70,.68),vec3(.025,.026,.03),vec3(.13,.14,.155),vec3(.28,.025,.02),vec3(.03,.06,.16),vec3(.25,.24,.21))';
/** Örneklenmiş geometri; a.xyz konum, a.w açı. Görüş sınırında büyüyerek belirir. */
const place = (attr, pre) => ({ attr, pre });
function material(o, { attr, pre }, rest) {
  const m = patch(new THREE.MeshLambertMaterial(o), { vPars: `${attr} uniform vec4 uRange;`, ...rest }), f = m.onBeforeCompile;
  m.onBeforeCompile = (s) => {
    f(s); s.uniforms.uRange = m.range;
    const rot = 'float ca=cos(aP.w),sa=sin(aP.w); mat3 mr=mat3(ca,0.,-sa,0.,1.,0.,sa,0.,ca);';
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `${rot} vec3 objectNormal=mr*normal;`)
      .replace('#include <begin_vertex>', `vec3 wc=(modelMatrix*vec4(aP.xyz,1.)).xyz; float grow=smoothstep(uRange.w,uRange.w*.82,distance(wc,uRange.xyz)); vec3 transformed=position; ${pre} transformed=mr*transformed+aP.xyz;`);
  };
  m.range = { value: new THREE.Vector4() };
  const dm = (m.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })); // gölge geçişi de aynı yerleşimi kullanır
  dm.onBeforeCompile = (s) => {
    s.uniforms.uRange = m.range; const heat = attr.includes('aS') ? '' : 'ca=1.;sa=0.;';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${attr} uniform vec4 uRange;`).replace('#include <begin_vertex>', `float ca=cos(aP.w),sa=sin(aP.w); ${heat} mat3 mr=mat3(ca,0.,-sa,0.,1.,0.,sa,0.,ca); float grow=1.; vec3 transformed=position; ${pre.replace(/v[SLNC]0?=[^;]+;/g, '')} transformed=mr*transformed+aP.xyz;`);
  };
  dm.customProgramCacheKey = () => attr + pre; return m;
}

export class Detail {
  constructor(world, radius) { // radius: { box, small, heat, cars }
    this.w = world; this.R = radius; this.cells = new Map(); this.max = Math.max(...Object.values(radius)); this.t = 0;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); box.setIndex([...box.index.array].filter((_, i) => Math.floor(i / 6) !== 5)); // arka yüz duvarın içinde
    this.kinds = {
      box: { geo: box, at: [['aP', 4, 0], ['aS', 4, 4]], st: 8, shadow: true, mat: material({ side: THREE.DoubleSide }, place('attribute vec4 aP,aS; varying vec4 vS; varying vec3 vL,vN0;', 'transformed*=aS.xyz*vec3(1.,1.,grow); vS=aS; vL=position; vN0=normal;'), {
        fPars: PAL + 'varying vec4 vS; varying vec3 vL,vN0;',
        color: `float id=floor(vS.w+.5),kd=floor(id/256.),sd=id-kd*256.; vec3 col=wallCol(sd); float hh=vL.y*vS.y,xx=(vL.x+.5)*vS.x;
        if(kd<.5){ float rs=mod(floor(sd/3.),3.); if(vN0.y>.5){ float e=min(min(vL.x+.5,.5-vL.x)*vS.x,(.5-vL.z)*vS.z); col=mix(vec3(.055,.05,.045),col,step(e,.13)); }      // içi boş görünen balkon
          else if(hh>.2){ if(rs<.5) col*=.94; else if(rs<1.5){ col=mix(vec3(.05),vec3(.17),step(.45,fract(xx*6.))); col=mix(col,vec3(.13),step(1.03,hh)); } else col=vec3(.16,.20,.21); } else col*=.85; if(vN0.y<-.5) col*=.7; }
        else if(kd<1.5){ float m=step(.06,fract(xx/.9))*step(.95,hh)*step(hh,vS.y-.15); col=mix(vec3(.55),vec3(.06,.075,.085),m); if(vN0.y>.5) col=vec3(.33); }
        else if(kd<2.5){ col=vec3(.60,.60,.57); if(vN0.z>.5) col=mix(col,vec3(.12),smoothstep(.24,.21,length((vL.xy-vec2(-.12,.5))*vS.xy))*.8); }
        else col=vec3(.36,.20,.15); diffuseColor.rgb=col;`,
        emissive: 'if(kd>.5&&kd<1.5) totalEmissiveRadiance+=vec3(1.,.74,.44)*step(.6,h21(floor(vWp.yy/3.)+sd))*uNight*.3;' }) },
      heat: { geo: heaterGeometry(), at: [['aP', 4, 0]], st: 4, shadow: true, mat: material({ vertexColors: true }, place('attribute vec4 aP;', 'transformed*=grow;'), { final: `{vec3 V=normalize(vWp-cameraPosition),N=normalize(cross(dFdx(vWp),dFdy(vWp))),R=reflect(V,N); float g=step(diffuseColor.b,.06); outgoingLight+=g*(uHorizon*.16*(.3+pow(1.-abs(dot(V,N)),3.))+uSunCol*pow(max(dot(R,uSun),0.),260.)*14.*(1.-uNight)); }` }) },
      cars: { geo: carGeometry(), at: [['aP', 4, 0], ['aS', 1, 4]], st: 5, shadow: true, mat: material({ vertexColors: true }, place('attribute vec4 aP; attribute float aS; varying float vC;', 'transformed*=grow; vC=aS;'), { fPars: 'varying float vC;', color: `if(vColor.r>.5) diffuseColor.rgb=${CAR}[int(vC*7.99)]; else diffuseColor.rgb=vec3(1.);`, final: CARGLOSS }) },
    };
    const M = this.kinds.heat.mat, f = M.onBeforeCompile; M.onBeforeCompile = (s) => { f(s); s.vertexShader = s.vertexShader.replace('mat3 mr=mat3(', 'ca=1.;sa=0.; mat3 mr=mat3('); };
    for (const [k, o] of Object.entries(this.kinds)) { o.mat.customProgramCacheKey = () => 'detail-' + k; o.r = radius[k]; }
  }
  receive(m) {
    const c = this.cells.get(m.key); if (!c) return; c.o = [];
    for (const [k, o] of Object.entries(this.kinds)) {
      const d = m[k], n = d.length / o.st; if (!n) continue;
      const g = new THREE.InstancedBufferGeometry(), ib = new THREE.InstancedInterleavedBuffer(d, o.st); g.index = o.geo.index; for (const a of ['position', 'normal', 'color']) if (o.geo.attributes[a]) g.setAttribute(a, o.geo.attributes[a]);
      for (const [name, s, off] of o.at) g.setAttribute(name, new THREE.InterleavedBufferAttribute(ib, s, off)); g.instanceCount = n;
      const cy = (m.ymin + m.ymax) / 2; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, cy, 0), Math.hypot(DC * 0.8, m.ymax - cy)); const q = new THREE.Mesh(g, o.mat); q.customDepthMaterial = o.mat.depth; q.position.set(m.cx, 0, m.cz); q.updateMatrix(); q.matrixAutoUpdate = false; q.receiveShadow = true; q.userData = { k, n, nb: k === 'box' ? m.nb : n }; this.w.scene.add(q); c.o.push(q);
    }
  }
  update(dt, cam, shadowR) {
    const p = cam.position, agl = p.y - this.w.height(p.x, p.z); for (const o of Object.values(this.kinds)) o.mat.range.value.set(p.x, p.y, p.z, o.r);
    for (const c of this.cells.values()) if (c.o) for (const q of c.o) { const d = Math.max(0, Math.hypot(c.x - p.x, c.z - p.z) - DC * 0.7), k = this.kinds[q.userData.k]; q.visible = Math.hypot(d, Math.max(0, agl - 60)) < k.r; q.geometry.instanceCount = d < this.R.small ? q.userData.n : q.userData.nb; if (!q.geometry.instanceCount) q.visible = false; q.castShadow = k.shadow && shadowR > 0 && d < 260; }
    if ((this.t -= dt) > 0) return; this.t = 0.12; const r = agl > this.max + 80 ? 0 : this.max, ci = Math.floor((p.x - X0) / DC), cj = Math.floor((p.z - Z0) / DC), n = Math.ceil(r / DC); let quota = 10;
    for (const [k, c] of this.cells) if (Math.hypot(c.x - p.x, c.z - p.z) > r + DC * 2.2) { for (const q of c.o || []) { this.w.scene.remove(q); q.geometry.index = null; for (const a of ['position', 'normal', 'color']) q.geometry.deleteAttribute(a); q.geometry.dispose(); } this.cells.delete(k); }
    if (!r) return; const L = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const a = ci + i, b = cj + j, x = X0 + (a + 0.5) * DC, z = Z0 + (b + 0.5) * DC, d = Math.hypot(x - p.x, z - p.z); if (d < r + DC * 0.7 && !this.cells.has(a + ',' + b) && this.w.terrain.inCity(x, z)) L.push([d, a, b, x, z]); }
    L.sort((a, b) => a[0] - b[0]); for (const [, a, b, x, z] of L.slice(0, quota)) { this.cells.set(a + ',' + b, { x, z }); this.w.worker.postMessage({ type: 'detail', i: a, j: b }); }
  }
}
export const CARGLOSS = `{vec3 V=normalize(vWp-cameraPosition),N=normalize(cross(dFdx(vWp),dFdy(vWp))),R=reflect(V,N); float f=.04+.5*pow(1.-abs(dot(V,N)),4.); outgoingLight+=mix(uHorizon,uZenith,max(R.y,0.))*f+uSunCol*pow(max(dot(R,uSun),0.),120.)*3.*(1.-uNight)*(1.-uWx.x); }`;
