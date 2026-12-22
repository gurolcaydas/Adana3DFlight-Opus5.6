// Uçuş dinamiği. Three.js'e bağlı değildir; test/ altında Node ile sınanır.
const G = 9.81, DEG = Math.PI / 180;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const rot = (q, v) => { // gövde -> dünya
  const [x, y, z, w] = q, [a, b, c] = v;
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
};
export const unrot = (q, v) => rot([-q[0], -q[1], -q[2], q[3]], v);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function euler(heading, pitch, bank) { // heading: kuzeyden saat yönünde
  const cy = Math.cos(-heading / 2), sy = Math.sin(-heading / 2), cx = Math.cos(pitch / 2), sx = Math.sin(pitch / 2), cz = Math.cos(-bank / 2), sz = Math.sin(-bank / 2);
  return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz];
}
function integrateQ(q, w, dt) { // w gövde ekseninde
  const [x, y, z, s] = q, h = dt / 2, [a, b, c] = w;
  const r = [x + h * (s * a + y * c - z * b), y + h * (s * b + z * a - x * c), z + h * (s * c + x * b - y * a), s - h * (x * a + y * b + z * c)];
  const n = 1 / Math.hypot(...r); q[0] = r[0] * n; q[1] = r[1] * n; q[2] = r[2] * n; q[3] = r[3] * n;
}
const density = (h) => 1.225 * Math.exp(-Math.max(h, 0) / 9200);

export class Aircraft {
  /** world: { height(x,z), isWater(x,z), hit(x,y,z), wind?, rough? } */
  constructor(spec, world, mode = 'easy') {
    this.spec = spec; this.world = world; this.mode = mode;
    this.pos = [0, 0, 0]; this.vel = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.w = [0, 0, 0];
    this.throttle = 0; this.engine = 0; this.elev = 0; this.ail = 0; this.rud = 0; this.trim = 0;
    this.flapTarget = 0; this.flaps = 0; this.gearDown = true; this.gearPos = 1; this.brake = false;
    this.ground = false; this.crashed = null; this.stalled = false; this.alpha = 0; this.g = 1; this.time = 0;
    this.touch = null; this.acc = 0; this.ground0 = false; this.wheel = 0; this.air = 0;
  }
  /** Belirtilen yer ve başta, pistte (hız 0) veya dengeli uçuşta başlat */
  reset({ x, z, heading, alt = null }) {
    const s = this.spec, w = this.world;
    this.w = [0, 0, 0]; this.elev = this.ail = this.rud = this.trim = 0; this.crashed = null; this.stalled = false; this.touch = null; this.air = 0; this.acc = 0;
    if (alt === null) {
      this.q = euler(heading, s.tail ? this.sitPitch() : 0, 0); // kuyruk tekerleklinin burnu yukarıdadır
      const y = Math.min(...s.gear.map((g) => rot(this.q, g)[1]));
      this.pos = [x, w.height(x, z) - y + 0.02, z]; this.vel = [0, 0, 0];
      this.throttle = this.engine = 0; this.gearDown = true; this.gearPos = 1; this.ground = true;
      this.flapTarget = this.flaps = this.mode === 'easy' ? 0 : 0.33; this.brake = false;
    } else {
      const V = s.vCruise, rho = density(alt), qS = 0.5 * rho * V * V * s.S;
      const a = (s.mass * G / qS - s.CL0) / s.CLa;
      this.q = euler(heading, this.mode === 'easy' ? 0 : a, 0); this.pos = [x, alt, z];
      const W = this.mode === 'real' && w.wind ? w.wind : [0, 0, 0]; this.vel = [Math.sin(heading) * V + W[0], 0, -Math.cos(heading) * V + W[2]];
      this.trim = clamp((-s.Cma * a) / s.Cmde / this.authority(V) / 0.42, -0.9, 0.9);
      const CL = s.mass * G / qS, D = qS * (s.CD0 + s.k * CL * CL + (s.retract ? 0 : s.CDg));
      this.throttle = this.engine = clamp(this.mode === 'easy' ? (V - s.vStall * 0.75) / (s.vMax * 0.92 - s.vStall * 0.75) : this.throttleFor(D, V, rho), 0, 1);
      this.gearDown = !s.retract; this.gearPos = s.retract ? 0 : 1; this.flapTarget = this.flaps = 0; this.ground = false; this.air = 9;
    }
  }
  thrustMax(V, rho) {
    const s = this.spec, r = rho / 1.225;
    return s.prop ? Math.min(s.prop.static, (s.prop.power * s.prop.eta) / Math.max(V, 5)) * r : s.jet.thrust * Math.pow(r, 0.75) * (1 - 0.0009 * Math.min(V, 250));
  }
  throttleFor(T, V, rho) { return T / this.thrustMax(V, rho); }
  // Yüksek hızda kumanda etkisi azalır (yapay his): tam lövye ~maxG verir.
  authority(V) { const v = this.spec.vStall * Math.sqrt(this.spec.maxG) * 0.95; return clamp((v / Math.max(V, 1)) ** 2, 0.03, 1); }

  get heading() { const f = rot(this.q, [0, 0, -1]); return (Math.atan2(f[0], -f[2]) + 2 * Math.PI) % (2 * Math.PI); }
  get pitch() { return Math.asin(clamp(rot(this.q, [0, 0, -1])[1], -1, 1)); }
  get bank() { const r = rot(this.q, [1, 0, 0]), u = rot(this.q, [0, 1, 0]); return Math.atan2(-r[1], u[1]); }
  get speed() { return Math.hypot(...this.vel); }
  /** Yere yakın sürtünmeyle azalan rüzgâr */
  windAt() { const w = this.world.wind; if (!w) return [0, 0, 0]; const k = clamp(0.45 + this.agl / 90, 0.45, 1); return [w[0] * k, 0, w[2] * k]; }
  /** Havaya göre hız: gerçekçi modda gösterge bunu okur */
  get airspeed() { if (this.mode === 'easy') return this.speed; const w = this.windAt(), v = this.vel; return Math.hypot(v[0] - w[0], v[1], v[2] - w[2]); }
  get agl() { return this.pos[1] - this.world.height(this.pos[0], this.pos[2]); }

  update(dt, input) {
    if (this.crashed) return;
    this.acc = Math.min(this.acc + dt, 0.1);
    const h = 1 / 240;
    while (this.acc >= h && !this.crashed) { this.acc -= h; this.step(h, input); }
    this.collide();
  }
  step(h, inp) {
    const s = this.spec; this.time += h;
    const ease = (a, b, r) => a + clamp(b - a, -r * h, r * h);
    this.throttle = clamp(this.throttle + inp.throttleRate * 0.45 * h, 0, 1);
    this.engine += (this.throttle - this.engine) * (1 - Math.exp(-s.spool * h));
    this.flaps = ease(this.flaps, this.flapTarget, 0.3); this.gearPos = ease(this.gearPos, this.gearDown ? 1 : 0, 0.35);
    const k = 1 - Math.exp(-9 * h);
    this.elev += (inp.pitch - this.elev) * k; this.ail += (inp.roll - this.ail) * k; this.rud += (inp.yaw - this.rud) * k;
    if (this.mode === 'easy') this.stepEasy(h); else this.stepReal(h);
    if (!this.ground) this.air += h;
  }

  // ---------- Kolay: lövye doğrudan yatış ve burun açısı ister, bırakınca uçak düzelir ----------
  /** Kuyruk tekerlekli uçağın yerdeki burun yukarı açısı */
  sitPitch() { const [t, m] = this.spec.gear; return Math.atan2(t[1] - m[1], t[2] - m[2]); }
  stepEasy(h) {
    const s = this.spec, p = this.pos, v = this.vel, gy = this.world.height(p[0], p[2]);
    let hd = this.heading, pi = this.pitch, bk = this.bank;
    // Hız yatay bileşenden okunur: dikey hız buruna gecikmeli uyduğundan toplam hız her adımda enerji yitirtir
    let V = Math.hypot(v[0], v[2]) / (this.ground ? 1 : Math.max(0.3, Math.cos(pi)));
    const legs = -Math.min(...s.gear.map((g) => g[1] * Math.cos(pi) - g[2] * Math.sin(pi))), alt = p[1] - gy - legs;
    const target = s.vStall * 0.75 + (s.vMax * 0.92 - s.vStall * 0.75) * this.throttle;
    const lift = clamp((V - s.vStall * 0.55) / (s.vStall * 0.45), 0, 1);      // yavaşlayınca yumuşak alçalma, savrulma yok
    this.stalled = !this.ground && lift < 0.75;
    if (this.ground) {
      const acc = this.throttle > 0.03 ? s.vMax / 13 : 0, tgt = this.throttle > 0.03 ? target : 0;
      V += clamp(tgt - V, -(this.brake ? 7 : 1.6), acc) * h; if (V < 0) V = 0;
      hd += this.rudOrAil() * clamp(V / 6, 0, 1) * 0.55 / (1 + V / 45) * h;
      const up = this.elev > 0 && V > s.vStall * 0.9 ? this.elev * 12 * DEG : 0;
      const sit = s.tail ? this.sitPitch() * (1 - clamp(V / s.vStall / 0.4 - 0.6, 0, 1)) : 0; // kuyruk tekerlekli, hızlanınca kuyruğunu kaldırır
      pi += (Math.max(up, sit) - pi) * 2.5 * h; bk += (0 - bk) * 6 * h;
      p[0] += Math.sin(hd) * V * h; p[2] -= Math.cos(hd) * V * h;
      const ng = this.world.height(p[0], p[2]);
      if (V > s.vStall * 1.02 && (pi > 3 * DEG || V > s.vStall * 1.5)) { this.ground = false; this.air = 0; v[1] = 1.5; } else v[1] = (ng - gy) / h;
      p[1] = ng + legs; v[0] = Math.sin(hd) * V; v[2] = -Math.cos(hd) * V;
      if (this.world.isWater(p[0], p[2])) this.crash('Suya girdin');
    } else {
      const roll = Math.min(s.rollRate, 1.6), maxB = (s.maxG > 5 ? 72 : 55) * DEG;
      bk += clamp(this.ail * maxB - bk, -1, 1) * roll * 1.9 * h;
      const wantP = this.elev * (s.maxG > 5 ? 48 : 26) * DEG + (lift < 1 ? -(1 - lift) * 12 * DEG : 0) + this.autoFlare(alt, V);
      pi += clamp((wantP - pi) * 1.9, -0.75, 0.75) * h;
      hd += ((G * Math.tan(clamp(bk, -1.25, 1.25))) / Math.max(V, 20) * 1.35 + this.rud * 0.28) * h;
      V += clamp((target - V) * 0.35 - G * 0.75 * Math.sin(pi) - (this.brake ? 5 : 0), -9, s.vMax / 16) * h; V = Math.max(V, 6);
      const sink = (1 - lift) * 9; const vy = V * Math.sin(pi) - sink;
      const c = V * Math.cos(pi); v[0] = Math.sin(hd) * c; v[2] = -Math.cos(hd) * c; v[1] += (vy - v[1]) * 6 * h;
      const W = this.windAt(), ro = Math.max(0, (this.world.rough ?? 0.55) - 0.55) * clamp(alt / 80, 0, 1), t = this.time; // rüzgâr sürükler, türbülans hafifçe sallar
      bk += ro * 0.05 * Math.sin(t * 1.9) * Math.sin(t * 0.7) * h * 3; p[0] += (v[0] + W[0] * 0.6) * h; p[1] += (v[1] + ro * 0.7 * Math.sin(t * 2.3) * Math.sin(t * 0.9)) * h; p[2] += (v[2] + W[2] * 0.6) * h;
      const ng = this.world.height(p[0], p[2]) + legs;
      if (p[1] <= ng) {
        const slope = (ng - gy - legs) / h, sr = v[1] - slope * 0.9;
        if (this.world.isWater(p[0], p[2])) this.crash('Suya indin');
        else if (sr < -11 || Math.abs(bk) > 35 * DEG || pi < -16 * DEG) this.crash('Yere çarptın');
        else { if (this.air > 2) this.touch = { fpm: Math.round(-sr * 196.85) }; this.ground = true; this.gearDown = true; this.gearPos = 1; p[1] = ng; }
      }
    }
    this.alpha = 3 * DEG; this.g = 1 / Math.max(Math.cos(bk), 0.2);
    this.q = euler(hd, pi, bk);
  }
  rudOrAil() { return clamp(this.rud + this.ail, -1, 1); }
  // Kolay modda alçakta sert dalışı yumuşatır
  autoFlare(alt, V) { return alt < 45 && this.vel[1] < -2 ? clamp((-this.vel[1] - 1.2) / Math.max(V, 20), 0, 0.3) * (1 - alt / 45) : 0; }

  // ---------- Gerçekçi: 6 serbestlik dereceli, katsayı tabanlı aerodinamik ----------
  stepReal(h) {
    const s = this.spec, p = this.pos, v = this.vel, w = this.w, rho = density(p[1]);
    const t = this.time, gust = this.ground ? 0 : clamp(this.agl / 60, 0, 1) * (this.world.rough ?? 0.55), W = this.windAt();
    const air = [v[0] - W[0] - gust * Math.sin(t * 0.83 + p[0] * 0.004), v[1] - gust * 0.9 * Math.sin(t * 1.31 + p[2] * 0.006) * Math.sin(t * 0.37), v[2] - W[2] - gust * Math.sin(t * 0.71)];
    const vb = unrot(this.q, air), V = Math.max(Math.hypot(...vb), 0.1), u = -vb[2];
    const al = Math.atan2(-vb[1], Math.abs(u) < 0.5 && V < 3 ? 3 : u), be = Math.asin(clamp(vb[0] / V, -1, 1));
    this.alpha = al;
    const qS = 0.5 * rho * V * V * s.S, f = this.flaps, a0 = s.stall * DEG - f * 2 * DEG;
    // Yer etkisi: kanat açıklığından alçakta indüklenmiş sürükleme azalır
    const hb = clamp(this.agl / s.b, 0.05, 1), ge = this.agl < s.b ? clamp((16 * hb) ** 2 / (1 + (16 * hb) ** 2) * (0.55 + 0.45 * hb), 0.4, 1) : 1;
    const lin = s.CL0 + s.CLa * al + s.CLf * f, sg = 1 / (1 + Math.exp(-(Math.abs(al) - a0 - 1.5 * DEG) / (1.1 * DEG))); // perdövites geçişi
    const CL = lin * (1 - sg) + 1.05 * Math.sin(2 * al) * sg;
    this.stalled = !this.ground && al > a0 - 1 * DEG && V > 5;
    const mach = V / 340, wave = Math.max(0, mach - (s.maxG > 5 ? 0.9 : 0.78)) ** 2 * (s.maxG > 5 ? 1.5 : 8);
    const CD = s.CD0 + s.k * ge * CL * CL * (1 - sg) + sg * 1.6 * Math.sin(al) ** 2 + s.CDf * f + s.CDg * this.gearPos * (s.retract ? 1 : 0) + wave + 0.4 * be * be;
    const L = qS * CL, D = qS * CD, Y = qS * s.CYb * be, T = this.engine * this.thrustMax(V, rho);
    const vh = [vb[0] / V, vb[1] / V, vb[2] / V], ca = Math.cos(al), sa = Math.sin(al);
    let F = [-D * vh[0] + Y, -D * vh[1] + L * ca, -D * vh[2] - L * sa - T];
    // Momentler: rp yatış(sağ+), rq yunuslama(burun yukarı+), rr sapma(sağ+)
    const rp = -w[2], rq = w[0], rr = -w[1], hb2 = s.b / (2 * Math.max(V, 12)), hc2 = s.c / (2 * Math.max(V, 12)), au = this.authority(V);
    this.trim = clamp(this.trim + this.elev * 0.10 * h * (this.ground ? 0 : 1), -0.9, 0.9); // tuşu bırakınca kuvvet kalmasın diye otomatik trim
    let de = clamp(this.elev + this.trim, -1.3, 1.3) * au * 0.42;
    if (al > a0 - 3 * DEG && s.fbw && de > 0) de *= clamp((a0 - al) / (3 * DEG), 0, 1);                 // F-16 ve KAAN: hücum açısı sınırlayıcı
    const lat = clamp(1.6 * s.vStall / Math.max(V, 1), 0.25, 1), stl = 1 - 0.6 * sg;
    const Cl = s.Clb * be + (s.Clp * stl * rp + s.Clr * rr) * hb2 + s.Clda * this.ail * 0.35 * Math.sqrt(lat) * stl + sg * 0.012 * Math.sin(t * 2.1);
    const Cm = s.Cma * al * (1 + sg) - f * 0.05 + s.Cmq * rq * hc2 * 2 + s.Cmde * de;
    // sapma sönümleyici + koordineli dönüş yardımı pedal bırakılınca etkin
    const yd = Math.abs(this.rud) < 0.05 ? be * 0.6 : 0;
    const Cn = s.Cnb * be + (s.Cnr * rr) * hb2 * 1.5 + s.Cndr * (this.rud * 0.38 * Math.max(lat, 0.5) + yd) - 0.008 * this.ail * (1 - lat * 0.3) * 0.5;
    const M = [qS * s.c * Cm, -qS * s.b * Cn, -qS * s.b * Cl]; // [x, y, z]

    // İniş takımları: yay + sönüm + lastik sürtünmesi
    const FW = [0, 0, 0]; let contact = false, sinkMax = 0;
    if (this.agl < 25) {
      const Wt = s.mass * G, fwd = rot(this.q, [0, 0, -1]), n0 = Math.hypot(fwd[0], fwd[2]) || 1, hx = fwd[0] / n0, hz = fwd[2] / n0;
      s.gear.forEach((g, i) => {
        if (this.gearPos < 0.95) return;
        const r = rot(this.q, g), x = p[0] + r[0], z = p[2] + r[2], gh = this.world.height(x, z), d = gh - (p[1] + r[1]);
        if (d <= 0) return;
        contact = true;
        const vw = rot(this.q, cross(w, g)), vx = v[0] + vw[0], vy = v[1] + vw[1], vz = v[2] + vw[2];
        const e = 4; const slope = ((this.world.height(x + vx * e * h, z + vz * e * h) - gh) / (e * h));
        const rel = vy - slope; sinkMax = Math.max(sinkMax, -rel);
        const share = i === 0 ? 0.35 : 0.65, st = Wt * share / 0.12, dm = 2 * 0.55 * Math.sqrt(st * s.mass * share);
        const N = clamp(st * d - dm * rel, 0, Wt * 5);
        const steer = i === 0 ? (s.tail ? -1 : 1) * this.rudOrAil() * 0.6 / (1 + this.speed / 9) : 0;
        const cs = Math.cos(steer), sn = Math.sin(steer), dx = hx * cs - hz * sn, dz = hz * cs + hx * sn;
        const vl = vx * dx + vz * dz, vs = -vx * dz + vz * dx;
        const mu = (this.world.isRunway?.(x, z) === false ? 0.06 : 0.018) + (this.brake && i > 0 ? 0.42 : 0);
        const fl = -N * mu * Math.tanh(vl / 0.4), fs = -N * 0.75 * Math.tanh(vs / 0.9);
        const Fw = [dx * fl - dz * fs, N, dz * fl + dx * fs];
        FW[0] += Fw[0]; FW[1] += Fw[1]; FW[2] += Fw[2];
        const m = cross(g, unrot(this.q, Fw)); M[0] += m[0]; M[1] += m[1]; M[2] += m[2];
      });
      if (contact) { const y = s.tail ? 1.6 : 0.5; M[1] -= w[1] * s.I[2] * y; }
    }
    if (contact && !this.ground) {
      if (this.air > 2) this.touch = { fpm: Math.round(sinkMax * 196.85) };
      if (sinkMax > 5.5) return this.crash('Çok sert iniş: iniş takımı kırıldı');
      this.air = 0;
    }
    this.ground = contact;
    if (contact && this.world.isWater(p[0], p[2])) return this.crash('Suya girdin');

    const a = rot(this.q, F); this.g = (F[1] + unrot(this.q, FW)[1]) / (s.mass * G);
    v[0] += (a[0] + FW[0]) / s.mass * h; v[1] += ((a[1] + FW[1]) / s.mass - G) * h; v[2] += (a[2] + FW[2]) / s.mass * h;
    p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h;
    const [Ix, Iy, Iz] = s.I; // yatış, yunuslama, sapma
    w[0] += (M[0] / Iy + ((Iz - Ix) / Iy) * w[1] * w[2]) * h;
    w[1] += (M[1] / Iz + ((Ix - Iy) / Iz) * w[2] * w[0]) * h;
    w[2] += (M[2] / Ix + ((Iy - Iz) / Ix) * w[0] * w[1]) * h;
    for (let i = 0; i < 3; i++) w[i] = clamp(w[i], -6, 6);
    integrateQ(this.q, w, h);
  }

  collide() {
    if (this.crashed) return;
    const p = this.pos;
    for (const c of this.spec.hull) {
      const r = rot(this.q, c), x = p[0] + r[0], y = p[1] + r[1], z = p[2] + r[2];
      if (this.world.hit?.(x, y, z)) return this.crash('Binaya çarptın');
      if (this.mode === 'real' && y < this.world.height(x, z) - 0.05) {
        // tekerler kapalı gövde inişi veya kanat sürtmesi
        return this.crash(this.world.isWater(x, z) ? 'Suya çakıldın' : this.gearPos < 0.95 ? 'İniş takımı kapalıydı' : 'Yere çarptın');
      }
    }
  }
  crash(why) { this.crashed = why; this.vel = [0, 0, 0]; this.w = [0, 0, 0]; this.engine = 0; this.throttle = 0; }
}
