const down = new Set();
export class Input {
  constructor(on) { // on(eylem)
    this.invert = false; this.stick = { x: 0, y: 0 }; this.held = {}; this.throttleSet = null; this.kp = 0; this.kr = 0;
    const map = { KeyF: 'flaps', KeyG: 'gear', KeyC: 'cam', KeyN: 'night', KeyM: 'map', KeyR: 'restart', KeyP: 'pause', Escape: 'pause', KeyH: 'pause', KeyX: 'smoke', KeyT: 'replay', KeyO: 'photo', Enter: 'enter' };
    addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (/^(Arrow|Space)/.test(e.code) && this.active) e.preventDefault(); if (/INPUT|SELECT/.test(e.target.tagName) && e.code !== 'Escape') return; if (!e.repeat && map[e.code]) on(map[e.code], e); down.add(e.code); });
    this.down = down; addEventListener('keyup', (e) => down.delete(e.code)); addEventListener('blur', () => down.clear());
    this.pads = {}; this.last = [];
    this.on = on;
  }
  bindTouch(root) {
    const st = root.querySelector('#stick'), kn = st.firstElementChild, thr = root.querySelector('#thr');
    const mv = (e) => { const r = st.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / (R * 0.8), y = (e.clientY - r.top - R) / (R * 0.8); const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; this.stick = { x, y }; kn.style.transform = `translate(${x * R * 0.62}px,${y * R * 0.62}px)`; }, up = () => { this.stick = { x: 0, y: 0 }; kn.style.transform = ''; };
    st.onpointerdown = (e) => { st.setPointerCapture(e.pointerId); mv(e); }; st.onpointermove = (e) => e.buttons && mv(e); st.onpointerup = st.onpointercancel = up;
    const tv = (e) => { const r = thr.getBoundingClientRect(); this.throttleSet = Math.min(1, Math.max(0, 1 - (e.clientY - r.top - 8) / (r.height - 16))); }; thr.onpointerdown = (e) => { thr.setPointerCapture(e.pointerId); tv(e); }; thr.onpointermove = (e) => e.buttons && tv(e);
    root.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => this.on(b.dataset.a))); root.querySelectorAll('[data-h]').forEach((b) => { const k = b.dataset.h; b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); this.held[k] = 1; }; b.onpointerup = b.onpointercancel = () => (this.held[k] = 0); });
  }
  read(dt) {
    const k = (...c) => (c.some((x) => down.has(x)) ? 1 : 0), ease = (a, b) => a + Math.max(-dt * 3.2, Math.min(dt * 3.2, b - a));
    const p = (k('ArrowDown', 'Numpad2') - k('ArrowUp', 'Numpad8')) * (this.invert ? -1 : 1), r = k('ArrowRight', 'Numpad6') - k('ArrowLeft', 'Numpad4'); this.kp = ease(this.kp, p); this.kr = ease(this.kr, r); const cur = (v) => Math.sign(v) * Math.abs(v) ** 1.5;
    const o = { pitch: this.kp + cur(this.stick.y) * (this.invert ? -1 : 1), roll: this.kr + cur(this.stick.x), yaw: k('KeyD', 'KeyE') - k('KeyA', 'KeyQ') + (this.held.yr || 0) - (this.held.yl || 0), throttleRate: k('KeyW', 'PageUp', 'Equal', 'ShiftLeft') - k('KeyS', 'PageDown', 'Minus', 'ControlLeft'), brake: !!(k('Space', 'KeyB') || this.held.brake) };
    const g = navigator.getGamepads?.()?.[0]; // Xbox düzeni
    if (g?.connected) { const dz = (v) => (Math.abs(v) < 0.12 ? 0 : cur(v)), b = (i) => g.buttons[i]?.pressed; o.roll += dz(g.axes[0]); o.pitch += dz(g.axes[1]); o.yaw += dz(g.axes[2] || 0); o.throttleRate += (g.buttons[7]?.value || 0) - (g.buttons[6]?.value || 0); o.brake ||= b(0); ['', 'flaps', 'gear', 'cam', '', 'smoke', '', '', 'map', 'pause'].forEach((a, i) => { if (a && b(i) && !this.last[i]) this.on(a); this.last[i] = b(i); }); }
    for (const a of ['pitch', 'roll', 'yaw', 'throttleRate']) o[a] = Math.max(-1, Math.min(1, o[a])); return o;
  }
}
