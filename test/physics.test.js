import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Aircraft, euler, rot } from '../src/physics.js';
import { SPECS, ORDER } from '../src/specs.js';
const world = { height: () => 20, isWater: () => false, isRunway: () => true };
const idle = { pitch: 0, roll: 0, yaw: 0, throttleRate: 0 }, D = 180 / Math.PI;
const make = (id, mode, start) => { const a = new Aircraft(SPECS[id], world, mode); a.reset({ x: 0, z: 0, heading: 1, ...start }); return a; };
const run = (a, sec, f = () => idle) => { for (let t = 0; t < sec; t += 1 / 60) a.update(1 / 60, typeof f === 'function' ? f(t, a) : f); };

test('euler/heading işaretleri', () => {
  const f = rot(euler(Math.PI / 2, 0, 0), [0, 0, -1]); assert.ok(f[0] > 0.99);            // 90° doğu
  assert.ok(rot(euler(0, 0.3, 0), [0, 0, -1])[1] > 0); assert.ok(rot(euler(0, 0, 0.3), [1, 0, 0])[1] < 0); // sağa yatış
});
for (const id of ORDER) for (const mode of ['easy', 'real']) {
  test(`${id} ${mode}: eller serbest 60 sn dengeli uçar`, () => {
    const a = make(id, mode, { alt: 600 }); run(a, 60);
    assert.equal(a.crashed, null); assert.ok(Math.abs(a.bank * D) < 15, `yatış ${a.bank * D}`);
    assert.ok(Math.abs(a.pos[1] - 600) < 220, `irtifa ${a.pos[1]}`); assert.ok(Math.abs(a.speed / SPECS[id].vCruise - 1) < 0.35, `hız ${a.speed}`);
  });
  test(`${id} ${mode}: pistten kalkar`, () => {
    const a = make(id, mode, {}); let off = 0;
    run(a, 75, (t, a) => { if (!a.ground && a.agl > 15 && !off) off = Math.hypot(a.pos[0], a.pos[2]);
      const want = a.speed > a.spec.vStall * 1.15 ? 8 : 0; return { ...idle, throttleRate: 1, pitch: want ? Math.max(-1, Math.min(1, (want - a.pitch * D) * 0.12 - a.w[0] * 1.5)) : 0 }; });
    assert.equal(a.crashed, null); assert.ok(a.agl > 100, `yükseklik ${a.agl}`); assert.ok(off > 60 && off < 2400, `mesafe ${off}`);
  });
  test(`${id} ${mode}: sağ lövye sağa döndürür`, () => {
    const a = make(id, mode, { alt: 900 }), h0 = a.heading;
    run(a, 6, (t, a) => ({ ...idle, roll: a.bank * D < 30 ? 0.6 : 0, pitch: 0.12 }));
    assert.ok(a.bank > 0.15, `yatış ${a.bank * D}`); assert.ok(a.heading > h0 + 0.05, `${h0} -> ${a.heading}`); assert.equal(a.crashed, null);
  });
  test(`${id} ${mode}: pistte durur, sürüklenmez`, () => { const a = make(id, mode, {}); run(a, 8); assert.equal(a.crashed, null); assert.ok(Math.hypot(a.pos[0], a.pos[2]) < 1.5, `${a.pos}`); assert.ok(a.speed < 0.2, `${a.speed}`); });
}
test('gerçekçi: gaz kesip lövyeyi çekince perdövites olur, kolayda çakılmaz', () => {
  let st = false; const a = make('c172', 'real', { alt: 1500 }); run(a, 30, (t, a) => { st ||= a.stalled; return { ...idle, throttleRate: -1, pitch: 1 }; }); assert.ok(st);
  const e = make('c172', 'easy', { alt: 600 }); run(e, 20, { ...idle, throttleRate: -1, pitch: 0.3 }); assert.equal(e.crashed, null);
});
test('gerçekçi: hiçbir uçakta tam lövye sayısal patlama yaratmaz', () => {
  for (const id of ORDER) { const a = make(id, 'real', { alt: 3000 }); run(a, 25, (t) => ({ pitch: Math.sin(t * 1.7), roll: Math.cos(t), yaw: Math.sin(t * 0.9), throttleRate: 1 })); assert.ok(a.pos.every(Number.isFinite), id); assert.ok(a.speed < 600, id); }
});
test('gerçekçi: tekerler kapalı iniş kazadır; yumuşak yaklaşma iniş sayılır', () => {
  const a = make('c172', 'real', { alt: 40 }); a.throttle = a.engine = 0; 
  run(a, 60, (t, a) => { const tgt = a.agl < 8 ? -0.6 : -2.6; return { ...idle, throttleRate: a.speed < 31 && a.agl > 6 ? 0.6 : -0.6, pitch: Math.max(-1, Math.min(1, (tgt - a.vel[1]) * 0.16 - a.w[0] * 1.2)) }; });
  assert.equal(a.crashed, null); assert.ok(a.touch, 'temas yok'); assert.ok(a.touch.fpm < 500, `${a.touch.fpm}`);
  const b = make('a320', 'real', { alt: 60 }); run(b, 30, { ...idle, pitch: -0.3 }); assert.ok(b.crashed);
});

test('rüzgâr: arkadan esince yer hızı artar, yandan esince sürükler', () => {
  const go = (mode, wind) => { const a = new Aircraft(SPECS.c172, { ...world, wind, rough: 0 }, mode); a.reset({ x: 0, z: 0, heading: 0, alt: 600 }); run(a, 20); return a; };
  for (const mode of ['easy', 'real']) {
    const calm = go(mode, [0, 0, 0]), tail = go(mode, [0, 0, -10]), side = go(mode, [10, 0, 0]);
    assert.ok(-tail.pos[2] + calm.pos[2] > 120, `${mode} ${tail.pos[2]} ${calm.pos[2]}`); assert.ok(side.pos[0] - calm.pos[0] > 90, `${mode} ${side.pos[0]}`);
    for (const a of [calm, tail, side]) assert.equal(a.crashed, null);
  }
});
for (const id of ORDER) for (const mode of ['easy', 'real']) test(`${id} ${mode}: kuvvetli rüzgârda ve yağmurda 60 sn uçar`, () => {
  const a = new Aircraft(SPECS[id], { ...world, wind: [9.8, 0, -6.9], rough: 1.5 }, mode); a.reset({ x: 0, z: 0, heading: 1, alt: 700 }); run(a, 60);
  assert.equal(a.crashed, null); assert.ok(Math.abs(a.bank * D) < 35, `yatış ${a.bank * D}`); assert.ok(a.pos[1] > 350, `irtifa ${a.pos[1]}`);
});
