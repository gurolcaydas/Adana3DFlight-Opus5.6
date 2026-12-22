// Motor, rüzgâr ve uyarı sesleri WebAudio ile üretilir; ses dosyası yoktur.
// Pistonlu motorlar: rölanti frekansı, gazla artışı, parlaklık
const PISTON = { piston: [22, 24, 1], rotary: [17, 14, 1.5], radial: [15, 20, 0.8], merlin: [30, 40, 1.35] };
export class Sound {
  constructor() { this.on = true; }
  start(kind) {
    if (!this.cx) { try { this.cx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; } const c = this.cx, n = c.sampleRate * 2, b = (this.nb = c.createBuffer(1, n, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(c.destination); }
    this.cx.resume(); if (this.kind === kind) return; this.nodes?.forEach((n) => { try { n.stop?.(); } catch {} n.disconnect(); }); this.nodes = []; this.kind = kind;
    const P = (this.pis = PISTON[kind]); const c = this.cx, N = (n) => (this.nodes.push(n), n), noise = (type, f, q) => { const s = N(c.createBufferSource()); s.buffer = this.nb; s.loop = true; const l = N(c.createBiquadFilter()); l.type = type; l.frequency.value = f; l.Q.value = q; const g = N(c.createGain()); g.gain.value = 0; s.connect(l).connect(g).connect(this.out); s.start(); return { f: l.frequency, g: g.gain }; }, osc = (type, lp) => { const o = N(c.createOscillator()); o.type = type; const l = N(c.createBiquadFilter()); l.type = 'lowpass'; l.frequency.value = lp; const g = N(c.createGain()); g.gain.value = 0; o.connect(l).connect(g).connect(this.out); o.start(); return { f: o.frequency, g: g.gain, l: l.frequency }; };
    this.rain = noise('highpass', 1800, 0.4); this.wind = noise('bandpass', 500, 0.6); this.rum = noise('lowpass', 160, 0.7); this.a = osc('sawtooth', 420); this.b = osc(P ? 'square' : 'sine', P ? 260 : 6000); this.horn = osc('square', 1400); this.horn.f.value = 415;
  }
  /** Video kaydına eklenecek ses akışı */
  stream() { if (!this.cx || !this.on) return null; if (!this.sd) { this.sd = this.cx.createMediaStreamDestination(); this.out.connect(this.sd); } return this.sd.stream; }
  update(a, inside, paused, rain = 0) {
    if (!this.cx || !this.a) return; const t = this.cx.currentTime, s = (p, v) => p.setTargetAtTime(v, t, 0.08), e = a.engine, V = a.speed / a.spec.vMax; s(this.out.gain, this.on && !paused ? 0.5 : 0); const live = a.crashed ? 0 : 1;
    if (this.pis) { const [r0, r1, br] = this.pis, r = r0 + e * r1 + (this.kind === 'rotary' ? Math.sin(t * 31) * 0.7 : 0); s(this.a.f, r * 2); s(this.b.f, r); s(this.a.g, (0.06 + e * 0.10) * live); s(this.b.g, (0.07 + e * 0.09) * live); s(this.rum.g, (0.05 + e * 0.12) * live); s(this.a.l, br * (260 + e * 500)); }
    else if (this.kind === 'turboprop') { s(this.a.f, 62 + e * 34); s(this.b.f, 1500 + e * 1900); s(this.a.g, (0.05 + e * 0.11) * live); s(this.b.g, 0.008 * live); s(this.rum.g, (0.1 + e * 0.2) * live); s(this.a.l, 300 + e * 500); }
    else { s(this.a.f, 40 + e * 30); s(this.b.f, 900 + e * 2300); s(this.a.g, 0.02 * live); s(this.b.g, (0.006 + e * 0.008) * live); s(this.rum.g, (0.12 + e * 0.6) * live); s(this.rum.f, 150 + e * 650); }
    s(this.rain.g, rain * (inside ? 0.05 : 0.03) * (0.7 + 0.6 * V)); s(this.wind.g, Math.min(0.35, V * V * 0.35) * (inside ? 0.7 : 1)); s(this.wind.f, 300 + V * 900); s(this.horn.g, a.stalled && !a.crashed ? 0.05 : 0);
  }
  /** Kısa nota dizisi (tur kapıları) */
  chime(F) { if (!this.cx || !this.on) return; const c = this.cx; F.forEach((f, i) => { const t = c.currentTime + i * 0.09, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32); o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.35); }); }
  burst(f, g, d) { if (!this.cx || !this.on) return; const c = this.cx, s = c.createBufferSource(); s.buffer = this.nb; const l = c.createBiquadFilter(); l.type = 'bandpass'; l.frequency.value = f; const q = c.createGain(); q.gain.setValueAtTime(g, c.currentTime); q.gain.exponentialRampToValueAtTime(0.001, c.currentTime + d); s.connect(l).connect(q).connect(this.out); s.start(); s.stop(c.currentTime + d); }
}
