import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Tour, course, clock, PENALTY } from '../src/tour.js';
import { SPECS, ORDER } from '../src/specs.js';
import { Aircraft } from '../src/physics.js';
const flat = () => 20;
const pass = (T, side = 0) => { const g = T.gate, x = g.x - g.nz * side, z = g.z + g.nx * side; T.update(0.1, [x - g.nx * 20, g.y, z - g.nz * 20]); return T.update(0.1, [x + g.nx * 20, g.y, z + g.nz * 20]); };

test('tur: içinden geçen sayılır, yanından geçen ceza alır, uzaktan geçince kapı bekler', () => {
  const T = new Tour(); T.begin(course(SPECS.c172, flat)); assert.equal(pass(T).ok, true); const e = pass(T, T.gate.r + 5); assert.equal(e.ok, false); assert.equal(T.miss, 1); assert.ok(T.time > PENALTY);
  assert.equal(pass(T, 2000), null); assert.equal(T.i, 2); assert.equal(pass(T).ok, true);
});
test('tur: ters yönden geçmek sayılmaz', () => { const T = new Tour(); T.begin(course(SPECS.c172, flat)); const g = T.gate; T.update(0.1, [g.x + g.nx * 20, g.y, g.z + g.nz * 20]); assert.equal(T.update(0.1, [g.x - g.nx * 20, g.y, g.z - g.nz * 20]), null); assert.equal(T.i, 0); });
test('tur: bitiş bir kez bildirilir, özet doğrudur', () => { const T = new Tour(); T.begin(course(SPECS.c172, flat)); let n = 0; while (T.on) if (pass(T)?.done) n++; assert.equal(n, 1); assert.equal(T.update(0.1, [0, 0, 0]), null); const r = T.result(); assert.equal(r.medal, 'Altın'); assert.equal(r.up, null); assert.ok(r.record); });
test('süre yazımı', () => { assert.equal(clock(59.96), '1:00,0'); assert.equal(clock(125.34), '2:05,3'); });
for (const id of ORDER) test(`${id}: kapılar yerden yüksek, madalyalar sıralı`, () => { const c = course(SPECS[id], flat); for (const g of c.gates) assert.ok(g.y - g.r * 0.8 > 25); assert.ok(c.medals[0][1] < c.medals[1][1] && c.medals[1][1] < c.medals[2][1]); });
for (const id of ORDER) test(`${id} kolay: dalışta hızlanır, tırmanışta durmaz`, () => {
  const w = { height: () => 0, isWater: () => false, isRunway: () => true }, go = (p) => { const a = new Aircraft(SPECS[id], w, 'easy'); a.reset({ x: 0, z: 0, heading: 0, alt: 3000 }); const v = a.speed; let lo = v; for (let i = 0; i < 360; i++) { a.update(1 / 60, { pitch: p, roll: 0, yaw: 0, throttleRate: 0, brake: false }); lo = Math.min(lo, a.speed); } return [v, a.speed, lo]; };
  const [v, d] = go(-1), [, u, lo] = go(1); assert.ok(d > v * 1.05, `dalış ${v} -> ${d}`); assert.ok(u < v && lo > SPECS[id].vStall * 1.1, `tırmanış ${v} -> ${u}`);
});
