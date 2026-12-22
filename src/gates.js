// Tur kapılarının halkaları: sıradaki turuncu, sonraki soluk beyaz; geçilen yeşil, kaçan kırmızı söner.
import * as THREE from 'three';
const mat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, toneMapped: false, fog: false, side: THREE.DoubleSide });
export class Gates {
  constructor(scene) {
    this.g = new THREE.Group(); this.g.visible = false; scene.add(this.g); this.geo = new THREE.TorusGeometry(1, 0.045, 10, 72); this.rim = new THREE.TorusGeometry(1, 0.075, 8, 72);
    const ring = (m, o) => { const r = new THREE.Group(), a = new THREE.Mesh(this.geo, m), b = new THREE.Mesh(this.rim, o); b.scale.z = 0.4; b.renderOrder = 4; a.renderOrder = 5; r.add(b, a); this.g.add(r); return r; };
    this.now = ring(mat(0xff7a1f, 1), mat(0x1c0d02, 0.55)); this.next = ring(mat(0xffffff, 0.9), mat(0x1c0d02, 0.45)); this.old = ring(mat(0x46d36b, 1), mat(0x0a2010, 0.4)); this.old.visible = false; this.age = 9;
  }
  put(r, g) { r.visible = !!g; if (!g) return; r.position.set(g.x, g.y, g.z); r.rotation.y = Math.atan2(g.nx, g.nz); r.scale.setScalar(g.r); }
  show(gates, i) { this.g.visible = true; this.put(this.now, gates[i]); this.put(this.next, gates[i + 1]); }
  hide() { this.g.visible = false; }
  flash(g, ok) { this.put(this.old, g); this.old.children[1].material.color.set(ok ? 0x46d36b : 0xff3b22); this.age = 0; this.base = g.r; }
  update(dt) { this.age += dt; const k = this.age / 0.9; if (k >= 1) { this.old.visible = false; return; } this.old.scale.setScalar(this.base * (1 + k * 0.35)); this.old.children[1].material.opacity = 1 - k; this.old.children[0].material.opacity = 0.4 * (1 - k); }
}
