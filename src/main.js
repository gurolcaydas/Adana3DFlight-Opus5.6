import * as THREE from 'three';
import { World, QUALITY } from './world.js';
import { U, skyMaterial } from './shaders.js';
import { Aircraft, euler } from './physics.js';
import { SPECS, ORDER, FLEET } from './specs.js';
import { PlaneModel } from './planes.js';
import { loadPlane } from './ucak.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { Post } from './post.js';
import { Cockpit } from './cockpit.js';
import { HOURS, timeName, WEATHER, WINDS } from './weather.js';
import { Tour, course, clock, signed, PENALTY } from './tour.js';
import { Gates } from './gates.js';
import { Recorder, Director, SHOTS, VideoRec, canShare, download } from './replay.js';

const $ = (id) => document.getElementById(id), P = new URLSearchParams(location.search), touch = matchMedia('(pointer:coarse)').matches || P.has('touch');
const store = { get(k) { try { return JSON.parse(localStorage.getItem('adana-ucus') || '{}')[k]; } catch { return undefined; } }, set(k, v) { try { const o = JSON.parse(localStorage.getItem('adana-ucus') || '{}'); o[k] = v; localStorage.setItem('adana-ucus', JSON.stringify(o)); } catch {} } };
const qname = QUALITY[P.get('q')] ? P.get('q') : QUALITY[store.get('q')] ? store.get('q') : touch || (navigator.deviceMemory || 8) <= 4 ? 'low' : 'medium';
const opt = { plane: 'c172', time: 'day', weather: 'clear', wind: 'none', mode: 'easy', start: 'air' };
for (const [k, ok] of [['plane', ORDER], ['time', Object.keys(HOURS)], ['weather', Object.keys(WEATHER)], ['wind', Object.keys(WINDS)], ['mode', ['easy', 'real']], ['start', ['air', 'sakirpasa', 'incirlik', 'varda']]]) if (ok.includes(P.get(k))) opt[k] = P.get(k);

let renderer, scene, cam, world, hud, model, ac, state = 'load', camMode = 0, smoke = false, input, sound = new Sound(), fx, env = {}, last = 0, orb = { x: 0, y: 0, t: 0, zoom: 1 }, chase = { h: 0, p: 0, b: 0 }, crashT = 0, menuA = 0.6, tower = null, dpr = 1, maxDpr = 1, perf = { n: 0, t: 0 }, touchSeen = null, placeT = 0, post = null, cockpit = null, rec = new Recorder(), dir = null, vid = new VideoRec(), rp = null, ph = null, gates = null, doneT = 0;
const tour = new Tour(), sim = (window.__sim = { auto: !P.has('manual') });

function fail(e) { console.error(e); $('loadtxt').textContent = 'Yüklenemedi: ' + (e.message || e) + '. Sayfayı yenileyip tekrar dene.'; document.body.classList.add('loading'); }

async function boot() {
  document.body.classList.toggle('touch', touch);
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: qname === 'low', powerPreference: 'high-performance' }); } catch { throw new Error('tarayıcında WebGL 2 kapalı'); }
  const cap = () => Math.min(devicePixelRatio || 1, QUALITY[qname].px, Math.sqrt((QUALITY[qname].mp * 1e6) / (innerWidth * innerHeight))); maxDpr = cap(); addEventListener('resize', () => { maxDpr = cap(); if (!P.has('dpr')) { dpr = Math.min(dpr, maxDpr); resize(); } }); dpr = P.has('dpr') ? +P.get('dpr') : maxDpr; renderer.setPixelRatio(dpr); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.shadowMap.enabled = QUALITY[qname].shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.reload(); });
  if (qname !== 'low') post = new Post(renderer); scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(58, 1, 1, 160000); world = new World(scene, renderer, qname); sim.world = world; sim.scene = scene; sim.cam = cam; sim.renderer = renderer;
  await Promise.all([world.load((v) => { $('loadbar').style.width = v * 100 + '%'; if (v > 0.9) $('loadtxt').textContent = 'Şehir kuruluyor'; }), document.fonts.load('700 20px Archivo', 'AaŞşİı')]);
  hud = new Hud(world); fx = new Effects(scene); gates = new Gates(scene); input = new Input(action); input.invert = !!store.get('inv'); if (touch) { $('touch').hidden = false; input.bindTouch($('touch')); }
  sound.on = store.get('snd') !== false; bindUi(); resize(); addEventListener('resize', resize); world.weather.setWind(opt.wind, true); world.weather.set(opt.weather, true); world.setHour(P.has('hour') ? +P.get('hour') : HOURS[opt.time], true); opt.time = world.timeName; world.weather.onThunder = (d) => state !== 'pause' && sound.burst(90, 2.2 - d * 0.4, 2.6); dir = new Director(world); setPlane(opt.plane); await model.ready; world.requestTiles(400, 600); toMenu(); document.body.classList.remove('loading');
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'fly') pause(true); }); if (P.has('tour')) startTour(); else if (P.has('fly')) startFlight(); if (sim.auto) requestAnimationFrame(loop);
}
function envMap() { // gökyüzü yansıması: saat ve hava oturunca bir kez üretilip saklanır
  const W = world.weather, k = world.timeName + (W.now.cover > 0.5 ? '-kapalı' : ''), still = Math.abs(world.hour - world.hourTarget) < 0.02 && !W.changed; if (env[k] || (!still && env.last)) return (env.last = env[k] || env.last);
  const g = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), n = world.night > 0.5, sk = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial()); s.add(sk, new THREE.Mesh(new THREE.CircleGeometry(49, 24).rotateX(-Math.PI / 2).translate(0, -4, 0), new THREE.MeshBasicMaterial({ color: n ? 0x1a1410 : k[1] === 'u' ? 0x4a3a30 : 0x6f6552 }))); env[k] = g.fromScene(s, 0.02, 0.1, 100).texture; g.dispose(); return (env.last = env[k]);
}
function setPlane(id) {
  opt.plane = id; model?.dispose(); const m = (model = new PlaneModel(id)), wait = setTimeout(() => m === model && $('planes').classList.add('busy'), 200); m.ready.catch((e) => { console.error(e); if (m === model) toast('Uçak modeli indirilemedi, bağlantını denetle', 5000); }).finally(() => { clearTimeout(wait); if (m === model) $('planes').classList.remove('busy'); });
  scene.add(model.group); ac = new Aircraft(SPECS[id], world, opt.mode); sim.ac = ac; sim.model = model;
}

// ---------- başlangıç noktaları ----------
function spawn() {
  if (opt.start === 'varda') { const k = ac.spec.vCruise > 100 ? 2.6 : 1; return { x: world.varda.mid.x + 1250 * k, z: world.varda.mid.z + 150 * k, heading: -1.451, alt: 640 + 90 * (k - 1) }; }
  const r = world.info.airports.runways.find((q) => (opt.start === 'sakirpasa' ? q.name === 'Şakirpaşa' : q.name === 'İncirlik'));
  if (opt.start === 'air') return { x: 1250, z: 3900, heading: -0.13, alt: ac.spec.vCruise > 150 ? 650 : ac.spec.vCruise > 100 ? 520 : 330 };
  const s = 40, L = r.len; return { x: r.a[0] + ((r.b[0] - r.a[0]) / L) * s, z: r.a[1] + ((r.b[1] - r.a[1]) / L) * s, heading: r.heading };
}
function startFlight(at = null, keep = false) {
  if (rp) closeReplay(true); if (ph) closePhoto(true); if (!keep) { rec.clear(); tour.stop(); gates.hide(); doneT = 0; } $('done').hidden = true;
  ac = new Aircraft(SPECS[opt.plane], world, opt.mode); sim.ac = ac; ac.reset(at || spawn()); chase = { h: ac.heading, p: ac.pitch, b: 0 }; orb = { x: 0, y: 0, t: 0, zoom: 1 }; tower = null; crashT = 0; touchSeen = null; smoke = false; input.throttleSet = null; fx.clear(); state = 'fly'; input.active = true; document.body.classList.remove('idle');
  $('menu').hidden = $('pause').hidden = $('bigmap').hidden = true; $('game').hidden = false; $('hud').hidden = false; $('game').classList.toggle('easy', opt.mode === 'easy'); sound.start(ac.spec.sound); document.activeElement?.blur?.();
  const K = $('keys'), ground = !at && ac.ground; K.innerHTML = touch ? `<span><b>Sağ çember</b>yönlendir, aşağı çek: yüksel</span><span><b>Sol çubuk</b>gaz</span>` : `<span><b>↓ ↑</b>yüksel, alçal</span><span><b>← →</b>dön</span><span><b>W S</b>gaz</span>${opt.mode === 'real' ? '<span><b>A D</b>pedal</span><span><b>F G</b>flap, teker</span>' : ''}<span><b>C</b>kamera</span><span><b>M</b>harita</span><span><b>Esc</b>tüm tuşlar</span>`; if (input.invert && !touch) K.querySelector('b').textContent = '↑ ↓'; K.classList.remove('off'); clearTimeout(K.t); K.t = setTimeout(() => K.classList.add('off'), 11000);
  if (ground) toast(touch ? 'Gazı sonuna kadar aç, hızlanınca çemberi aşağı çek' : `W ile tam gaz ver, ${opt.mode === 'real' ? Math.round(ac.spec.vStall * 1.15 * 1.944) + ' kt' : Math.round(ac.spec.vStall * 1.1 * 3.6) + ' km/sa'} olunca ${input.invert ? '↑' : '↓'} ile burnu kaldır`, 7000);
}
// ---------- Seyhan Turu ----------
const tourKey = () => `${opt.plane}-${opt.mode}`, bestOf = () => store.get('tur')?.[tourKey()] || null;
function startTour() {
  const c = course(SPECS[opt.plane], (x, z) => world.height(x, z)); startFlight(c.start); tour.begin(c, bestOf()); gates.show(c.gates, 0); tourUi();
  toast(tour.best ? `${c.gates.length} kapı. En iyi süren ${clock(tour.best.t)}` : `Turuncu halkalardan geç. Kaçan her kapı +${PENALTY} saniye`, 5000);
}
const again = () => (tour.on || !$('done').hidden || doneT ? startTour() : startFlight());
function tourUi(delta = null) { $('t-gate').textContent = `Kapı ${Math.min(tour.i + 1, tour.c.gates.length)}/${tour.c.gates.length}`; if (delta !== null) { const e = $('t-delta'); e.textContent = `${signed(delta)} sn`; e.className = delta < 0 ? 'fast' : 'slow'; } else if (!tour.i) $('t-delta').textContent = ''; }
function tourStep(dt) {
  if (doneT && (doneT += dt) > 1.6) { doneT = 0; return showDone(); }
  if (!tour.on) return; const e = tour.update(dt, ac.crashed ? tour.last?.p || ac.pos : ac.pos); $('t-time').textContent = clock(tour.time); if (!e) return;
  gates.flash(e.gate, e.ok); if (e.ok) sound.chime(e.done ? [660, 880, 1320] : [660, 990]); else sound.chime([220, 165]);
  const why = Math.abs(e.side) - e.gate.r > Math.abs(e.dy) - e.gate.r ? (e.side > 0 ? 'sağından' : 'solundan') : e.dy > 0 ? 'üstünden' : 'altından';
  if (!e.ok) toast(`Kapının ${why} geçtin, +${PENALTY} saniye`, 1800); else if (e.gate.name) toast(e.gate.name, 1100);
  tourUi(e.delta); if (e.done) { gates.now.visible = gates.next.visible = false; doneT = 1e-3; } else gates.show(tour.c.gates, tour.i);
}
function showDone() {
  const r = tour.result(), old = tour.best; if (r.record) { const all = store.get('tur') || {}; all[tourKey()] = { t: +r.t.toFixed(2), s: tour.splits.map((v) => +v.toFixed(2)) }; store.set('tur', all); }
  $('d-title').textContent = `${r.medal ? r.medal + ' madalya' : 'Tur bitti'}: ${clock(r.t)}`; const L = [r.miss ? `${r.n} kapıdan ${r.miss} tanesi kaçtı (+${r.miss * PENALTY} saniye).` : `${r.n} kapının hepsinden geçtin.`];
  if (r.up) L.push(`${r.up[0]} için ${clock(r.up[1])} gerekiyor, ${(r.t - r.up[1]).toFixed(1).replace('.', ',')} saniye kaldı.`); if (old) L.push(r.record ? `Yeni rekorun, eskisi ${clock(old.t)}.` : `En iyi süren ${clock(old.t)}.`);
  $('d-text').textContent = L.join(' '); gates.hide(); state = 'done'; hud.clear(); $('done').hidden = false; $('d-again').focus({ preventScroll: true });
}
function freeFly() { $('done').hidden = true; gates.hide(); state = 'fly'; last = 0; document.activeElement?.blur?.(); }

function toMenu() { tour.stop(); gates.hide(); doneT = 0; $('done').hidden = true; if (rp) closeReplay(true); if (ph) closePhoto(true); state = 'menu'; input.active = false; $('menu').hidden = false; $('game').hidden = $('pause').hidden = $('bigmap').hidden = true; hud.clear(); fx.clear(); ac.crashed = null; ac.gearPos = ac.spec.retract ? 0 : 1; ac.gearDown = !ac.spec.retract; syncUi(); }
function pause(on, title = 'Duraklatıldı', text = '') { if (on) { state = 'pause'; $('done').hidden = true; $('p-tour').textContent = tour.on ? 'Turu bırak' : 'Seyhan Turu'; $('ptitle').textContent = title; $('ptext').textContent = text; $('pause').hidden = false; $('p-resume').hidden = !!ac.crashed; $('p-restart').classList.toggle('primary', !!ac.crashed); syncUi(); } else { if (ac.crashed) return; state = 'fly'; $('pause').hidden = $('bigmap').hidden = true; last = 0; } }
function toast(t, ms = 3200) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e.t); e.t = setTimeout(() => e.classList.remove('on'), ms); }
function setTime(t) { world.setHour(typeof t === 'number' ? t : HOURS[t]); opt.time = world.timeName; syncUi(); }
function setEnv(k, v) { opt[k] = v; k === 'weather' ? world.weather.set(v) : world.weather.setWind(v); syncUi(); }

function action(a) {
  if (a === 'enter') { if (state === 'photo' && $('shot').hidden && document.activeElement?.tagName !== 'BUTTON') return snap(); if (state === 'menu' && document.activeElement?.tagName !== 'BUTTON') startFlight(); return; }
  if (a === 'night' && state !== 'load') return setTime({ day: 'dusk', dusk: 'night', night: 'day' }[world.timeName]);
  if (a === 'replay') { if (rp) return closeReplay(); return openReplay(); } if (a === 'photo') { if (ph) return closePhoto(); return openPhoto(); }
  if (a === 'pause') { if (state === 'done') freeFly(); else if (state === 'fly') pause(true); else if (state === 'pause') pause(false); else if (state === 'map') pause(false); else if (!$('shot').hidden) $('shot').hidden = true; else if (state === 'photo') closePhoto(); else if (state === 'replay') closeReplay(); return; }
  if (a === 'map') { if (state === 'fly') { state = 'map'; $('bigmap').hidden = false; hud.drawBig($('map'), ac); } else if (state === 'map') pause(false); return; }
  if (a === 'restart' && (['fly', 'done'].includes(state) || (state === 'pause' && ac.crashed))) return again();
  if (state === 'replay' && a === 'cam') { const K = Object.keys(SHOTS); dir.kind = K[(K.indexOf(dir.kind) + 1) % K.length]; $('r-cam').value = dir.kind; return; }
  if (state !== 'fly') return;
  if (a === 'cam') { camMode = (camMode + 1) % 3; tower = null; toast(['Takip kamerası', 'Kokpit görüşü', 'Kule kamerası'][camMode], 1200); }
  if (a === 'smoke') smoke = !smoke;
  if (opt.mode === 'real') { if (a === 'flaps') { ac.flapTarget = ac.flapTarget > 0.9 ? 0 : Math.round((ac.flapTarget + 1 / 3) * 3) / 3; toast(`Flap ${Math.round(ac.flapTarget * 3)}`, 1000); } if (a === 'gear' && ac.spec.retract && !ac.ground) ac.gearDown = !ac.gearDown; } else if (a === 'flaps' || a === 'gear') toast('Kolay modda flap ve teker otomatik', 1500);
}

// ---------- tekrar izleme ----------
function openReplay() {
  if (!['fly', 'pause', 'done'].includes(state)) return; $('done').hidden = true; if (rec.len < 2) { toast('Tekrar için önce biraz uç'); return; }
  rp = { live: ac, t: Math.max(0, rec.len - 45), play: true, speed: 1, probe: new Aircraft(ac.spec, world), emit: false, night: 0 }; ac = new Aircraft(rp.live.spec, world, 'easy'); sim.ac = ac; rec.read(rp.t, ac); state = 'replay'; dir.reset(); dir.kind = 'auto'; fx.clear(); hud.clear(); input.active = true;
  $('pause').hidden = $('game').hidden = true; $('rep').hidden = false; $('r-cam').value = 'auto'; $('r-sp').value = '1'; $('r-vid').hidden = !VideoRec.type; $('r-play').textContent = '❚❚'; $('r-t').max = rec.len; document.activeElement?.blur?.(); wakeBar();
}
function closeReplay(silent) { vid.stop(); if (ph) closePhoto(true); ac = rp.live; sim.ac = ac; rp = null; fx.clear(); $('rep').hidden = true; $('game').hidden = false; document.body.classList.remove('idle'); if (!silent) { state = 'fly'; ac.crashed ? pause(true, ac.crashed, 'R ile aynı yerden yeniden başlayabilirsin.') : pause(true); } }
function wakeBar() { document.body.classList.remove('idle'); clearTimeout(wakeBar.t); wakeBar.t = setTimeout(() => state === 'replay' && rp?.play && document.body.classList.add('idle'), 2800); }
function replayFrame(dt) {
  if (rp.play) { const t0 = rp.t; rp.t = Math.min(rec.len, rp.t + dt * rp.speed); if (rp.t >= rec.len) { if (vid.on) vid.stop(); if (t0 < rec.len) { rp.end = 0; } rp.end = (rp.end || 0) + dt; if (rp.end > 1.2) { rp.play = false; $('r-play').textContent = '▶'; wakeBar(); } } }
  const was = ac.crashed, sm = rec.read(rp.t, ac); if (rp.play && sm && !ac.crashed) emitSmoke(dt * rp.speed); if (ac.crashed && !was && rp.play) { fx.boom(ac.pos); sound.burst(140, 2.5, 1.6); }
  if (document.activeElement !== $('r-t')) $('r-t').value = rp.t; const m = Math.floor(rp.t / 60), x = Math.floor(rp.t % 60); $('r-tv').textContent = `${m}:${String(x).padStart(2, '0')}`;
}
// ---------- fotoğraf modu ----------
function openPhoto() {
  if (!['fly', 'pause', 'replay'].includes(state)) return; const p = new THREE.Vector3(...ac.pos), d = cam.position.clone().sub(p), r = Math.max(ac.spec.cam * 0.6, d.length()); ph = { from: state === 'fly' ? 'fly' : state, a: Math.atan2(d.x, d.z), el: Math.asin(Math.max(-0.95, Math.min(0.95, d.y / d.length()))), r: Math.min(r, ac.spec.cam * 1.7), fov: 50, roll: 0, off: new THREE.Vector3(), hour: world.hourTarget };
  if (ph.from !== 'replay') vid.stop(); state = 'photo'; hud.clear(); $('pause').hidden = $('game').hidden = $('rep').hidden = true; $('pho').hidden = false; $('f-zoom').value = 0.35; $('f-roll').value = 0; $('f-hour').value = world.hourTarget; $('f-plane').checked = true; document.body.classList.remove('idle'); document.activeElement?.blur?.();
}
function closePhoto(silent) { const f = ph.from; ph = null; $('pho').hidden = $('shot').hidden = true; if (silent) return; if (f === 'replay') { state = 'replay'; $('rep').hidden = false; wakeBar(); } else { $('game').hidden = false; state = 'fly'; if (f === 'pause') pause(true, ac.crashed || undefined); last = 0; } }
function photoCamera(dt) {
  const D = input.down, k = (c) => (D.has(c) ? 1 : 0), v = ph.r * 0.7 * dt, fx1 = k('KeyD') - k('KeyA') + k('ArrowRight') - k('ArrowLeft'), fy = k('KeyE') - k('KeyQ'), fz = k('KeyS') - k('KeyW') + k('ArrowDown') - k('ArrowUp'); ph.off.x += (Math.cos(ph.a) * fx1 + Math.sin(ph.a) * fz) * v; ph.off.z += (-Math.sin(ph.a) * fx1 + Math.cos(ph.a) * fz) * v; ph.off.y += fy * v; if (ph.off.length() > 900) ph.off.setLength(900);
  const p = v1.set(...ac.pos).add(ph.off), c = Math.cos(ph.el); cam.up.set(0, 1, 0); cam.position.set(p.x + Math.sin(ph.a) * c * ph.r, p.y + Math.sin(ph.el) * ph.r, p.z + Math.cos(ph.a) * c * ph.r); const g = world.height(cam.position.x, cam.position.z) + 1.4; if (cam.position.y < g) cam.position.y = g; cam.lookAt(p); cam.rotateZ((ph.roll * Math.PI) / 180); cam.fov = ph.fov * (cam.aspect < 1 ? 1.25 : 1); cam.updateProjectionMatrix(); model.group.visible = $('f-plane').checked;
}
function snap() { // ekrandan bağımsız olarak uzun kenarı 2560 piksel çizer
  const w = innerWidth, h = innerHeight, k = Math.min(3, 2560 / Math.max(w, h)), old = dpr; renderer.setPixelRatio(k); renderer.setSize(w, h, false); U.uPx.value = (h * k / 1080) * (58 / cam.fov); renderer.shadowMap.needsUpdate = true; render(0, false); const c = renderer.domElement; c.toBlob((b) => { showShot(new File([b], `adana-${Date.now().toString(36)}.jpg`, { type: 'image/jpeg' })); }, 'image/jpeg', 0.93); dpr = old; resize();
}
function showShot(f) { const m = $('sh-m'), img = f.type.startsWith('image'), e = document.createElement(img ? 'img' : 'video'); if (m.firstChild) { URL.revokeObjectURL(m.firstChild.src); m.firstChild.remove(); } e.src = URL.createObjectURL(f); if (!img) { e.controls = e.loop = e.playsInline = true; } else e.alt = 'Çekilen fotoğraf'; m.append(e); $('sh-t').textContent = img ? 'Fotoğraf hazır' : 'Video hazır'; const s = canShare(f); $('sh-share').hidden = !s; $('sh-dl').classList.toggle('primary', !s); $('sh-share').onclick = () => navigator.share({ files: [f], title: 'Adana 3D Uçuş' }).catch(() => {}); $('sh-dl').onclick = () => download(f); $('shot').hidden = false; sim.shot = f; }

// ---------- arayüz ----------
function bindUi() {
  $('planes').innerHTML = ORDER.map((id) => { const s = SPECS[id]; return `<button role="radio" data-id="${id}"><b>${s.name}</b><span>${s.role}</span><em>${Math.round(s.vCruise * 3.6)} km/sa seyir, ${(s.mass / 1000).toFixed(1).replace('.', ',')} ton</em></button>`; }).join('');
  const choose = (id) => { setPlane(id); ac.gearPos = ac.spec.retract ? 0 : 1; syncUi(); }; $('planes').onclick = (e) => { const b = e.target.closest('button'); if (b) choose(b.dataset.id); };
  $('planes').onpointerover = (e) => { const b = e.target.closest('button'); if (b && !touch) loadPlane(b.dataset.id).catch(() => {}); }; $('fleet').innerHTML = Object.keys(FLEET).map((g) => `<button role="tab" data-g="${g}">${g}</button>`).join(''); $('fleet').onclick = (e) => { const g = e.target.dataset?.g; if (g && !FLEET[g].includes(opt.plane)) choose(FLEET[g][0]); };
  $('o-time').onclick = (e) => e.target.dataset?.v && setTime(e.target.dataset.v); $('o-mode').onclick = (e) => { const v = e.target.dataset?.v; if (v) { opt.mode = v; syncUi(); } };
  document.querySelectorAll('select[data-k]').forEach((q) => (q.onchange = () => (q.dataset.k === 'start' ? (opt.start = q.value) : setEnv(q.dataset.k, q.value))));
  $('go').onclick = () => startFlight(); $('pausebtn').onclick = () => pause(true); $('p-resume').onclick = () => pause(false); $('p-restart').onclick = again; $('gotour').onclick = startTour; $('p-tour').onclick = () => { if (tour.on) { tour.stop(); gates.hide(); pause(false); } else startTour(); }; $('d-again').onclick = startTour; $('d-free').onclick = freeFly; $('d-replay').onclick = openReplay; $('d-menu').onclick = toMenu; $('p-menu').onclick = toMenu; $('mini').onclick = () => action('map'); $('mapclose').onclick = () => action('map'); $('mapvarda').onclick = () => { const o = opt.start; opt.start = 'varda'; const at = spawn(); opt.start = o; startFlight(at); }; $('p-replay').onclick = openReplay; $('p-photo').onclick = openPhoto;
  $('r-cam').innerHTML = Object.entries(SHOTS).map(([k, n]) => `<option value="${k}">${n}</option>`).join(''); $('r-cam').onchange = (e) => { dir.kind = e.target.value; e.target.blur(); }; $('r-sp').onchange = (e) => { rp.speed = +e.target.value; e.target.blur(); }; $('r-close').onclick = () => closeReplay(); $('r-photo').onclick = openPhoto;
  $('r-play').onclick = (e) => { rp.play = !rp.play; if (rp.play && rp.t >= rec.len) { rp.t = 0; dir.reset(); fx.clear(); } rp.end = 0; e.target.textContent = rp.play ? '❚❚' : '▶'; e.target.blur(); wakeBar(); }; $('r-t').oninput = (e) => { rp.t = +e.target.value; dir.reset(); fx.clear(); wakeBar(); }; $('r-t').onchange = (e) => e.target.blur();
  $('r-vid').onclick = (e) => { e.target.blur(); if (vid.on) return vid.stop(); sound.start(ac.spec.sound); rp.play = true; if (rp.t > rec.len - 1) { rp.t = 0; dir.reset(); } $('r-play').textContent = '❚❚'; vid.start(renderer.domElement, sound, (f) => { $('r-vid').textContent = 'Video kaydet'; $('r-vid').classList.remove('on'); if (state === 'replay') { rp.play = false; $('r-play').textContent = '▶'; } if (f.size) showShot(f); }); e.target.textContent = 'Kaydı bitir'; e.target.classList.add('on'); };
  addEventListener('pointermove', () => state === 'replay' && wakeBar()); $('f-zoom').oninput = (e) => (ph.fov = 75 * Math.pow(0.13, +e.target.value) + 2); $('f-roll').oninput = (e) => (ph.roll = +e.target.value); $('f-hour').oninput = (e) => setTime(+e.target.value); $('f-snap').onclick = (e) => { e.target.blur(); snap(); }; $('f-close').onclick = () => closePhoto(); $('sh-x').onclick = () => ($('shot').hidden = true);
  $('s-hour').oninput = (e) => setTime(+e.target.value); $('s-inv').onchange = (e) => { input.invert = e.target.checked; store.set('inv', input.invert); }; $('s-snd').onchange = (e) => { sound.on = e.target.checked; store.set('snd', sound.on); };
  $('s-real').onchange = (e) => { opt.mode = e.target.checked ? 'real' : 'easy'; if (tour.on) startTour(); else if (!ac.crashed) { const at = ac.ground ? null : { x: ac.pos[0], z: ac.pos[2], heading: ac.heading, alt: Math.max(ac.pos[1], world.height(ac.pos[0], ac.pos[2]) + 150) }; startFlight(at); } };
  $('s-q').onchange = (e) => { store.set('q', e.target.value); if (P.has('q')) { const u = new URL(location.href); u.searchParams.set('q', e.target.value); location.href = u; } else location.reload(); };
  $('map').onclick = (e) => { const r = $('map').getBoundingClientRect(), x = -12400 + ((e.clientX - r.left) / r.width) * 24800, z = -11000 + ((e.clientY - r.top) / r.height) * 19800; startFlight({ x, z, heading: ac.heading, alt: world.height(x, z) + (ac.spec.vCruise > 100 ? 450 : 280) }); };
  const v = $('view'); let d = null; v.onpointerdown = (e) => { d = [e.clientX, e.clientY]; v.setPointerCapture(e.pointerId); }; v.onpointermove = (e) => { if (!d) return; if (ph) { ph.a -= (e.clientX - d[0]) * 0.006; ph.el = Math.max(-1.4, Math.min(1.45, ph.el + (e.clientY - d[1]) * 0.005)); d = [e.clientX, e.clientY]; return; } orb.x -= (e.clientX - d[0]) * 0.006; orb.y = Math.max(-0.5, Math.min(1.2, orb.y + (e.clientY - d[1]) * 0.005)); orb.t = 2.5; d = [e.clientX, e.clientY]; }; v.onpointerup = v.onpointercancel = () => (d = null); v.addEventListener('wheel', (e) => { e.preventDefault(); if (ph) { ph.r = Math.max(ac.spec.cam * 0.35, Math.min(600, ph.r * Math.exp(e.deltaY * 0.001))); return; } orb.zoom = Math.max(0.5, Math.min(4, orb.zoom * Math.exp(e.deltaY * 0.001))); }, { passive: false });
}
function syncUi() {
  const G = Object.keys(FLEET).find((g) => FLEET[g].includes(opt.plane)); document.querySelectorAll('#fleet button').forEach((b) => b.setAttribute('aria-selected', b.dataset.g === G));
  document.querySelectorAll('#planes button').forEach((b) => { b.hidden = !FLEET[G].includes(b.dataset.id); const on = b.dataset.id === opt.plane; b.setAttribute('aria-checked', on); if (on && state === 'menu' && innerWidth < 820) b.scrollIntoView({ block: 'nearest', inline: 'center' }); }); document.querySelectorAll('select[data-k]').forEach((q) => (q.value = opt[q.dataset.k])); for (const [id, key] of [['o-time', 'time'], ['o-mode', 'mode']]) $(id).querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === opt[key]));
  { const b = bestOf(); $('gotour').innerHTML = `Seyhan Turu<small>${b ? 'en iyi ' + clock(b.t) : 'süreli kapı parkuru'}</small>`; }
  $('modehint').textContent = `${SPECS[opt.plane].blurb} ${opt.mode === 'easy' ? 'Kolay: tuşu bırakınca uçak kendi düzelir.' : 'Gerçekçi: perdövites, flap, iniş takımı ve sert iniş hesaba katılır.'}`; { const h = world.hourTarget; $('s-hour').value = h; $('s-hourv').textContent = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`; } $('s-real').checked = opt.mode === 'real'; $('s-inv').checked = input.invert; $('s-snd').checked = sound.on; $('s-q').value = qname;
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); hud.resize(); if (state === 'map') hud.drawBig($('map'), ac); }

// ---------- duman ve çarpma ----------
class Effects {
  constructor(s) {
    const n = (this.n = 700), g = (this.g = new THREE.BufferGeometry()); this.i = 0; this.acc = 0; this.life = new Float32Array(n); this.vel = new Float32Array(n * 3); this.kind = new Uint8Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).fill(-9999), 3)); g.setAttribute('aP', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); // yaş, tür
    this.o = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: 'attribute vec2 aP; uniform float uPx; varying vec2 vP; void main(){ vP=aP; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; float r=aP.y<.5?1.2+aP.x*9.:4.+aP.x*(aP.y>1.5?26.:12.); gl_PointSize=min(r*uPx*900./length(m.xyz),420.*uPx); if(aP.x>=1.) gl_Position=vec4(2.,2.,2.,1.); }',
      fragmentShader: `varying vec2 vP; uniform float uNight; uniform sampler2D uNoise; void main(){ vec2 p=gl_PointCoord-.5; float n=texture2D(uNoise,gl_PointCoord*.4+vP.x*.2).r; float a=smoothstep(.5,.1,length(p)+(n-.5)*.35)*pow(1.-vP.x,1.3); vec3 c=vec3(.92)*mix(1.,.12,uNight); if(vP.y>1.5) c=vec3(.07); else if(vP.y>.5) c=mix(vec3(6.,2.4,.5),vec3(.5,.08,.01),vP.x); gl_FragColor=vec4(c,a*(vP.y<.5?.42:.8));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); this.o.frustumCulled = false; this.o.renderOrder = 6; s.add(this.o);
  }
  emit(x, y, z, vx, vy, vz, kind) { const i = this.i++ % this.n; this.g.attributes.position.setXYZ(i, x, y, z); this.g.attributes.aP.setXY(i, 0, kind); this.life[i] = 0; this.kind[i] = kind; this.vel.set([vx, vy, vz], i * 3); }
  clear() { for (let i = 0; i < this.n; i++) this.g.attributes.aP.setX(i, 1); this.life.fill(9); }
  boom(p) { for (let i = 0; i < 90; i++) { const a = Math.random() * 6.28, q = Math.random(), s = 6 + Math.random() * 22; this.emit(p[0], p[1], p[2], Math.cos(a) * s * q, 4 + Math.random() * 20, Math.sin(a) * s * q, i % 3 ? 2 : 1); } }
  update(dt) { const A = this.g.attributes, P = A.position, Q = A.aP, T = [5, 0.9, 4.5]; for (let i = 0; i < this.n; i++) { if (this.life[i] > 8) continue; this.life[i] += dt; const t = this.life[i] / T[this.kind[i]]; if (t >= 1) { Q.setX(i, 1); this.life[i] = 9; continue; } Q.setX(i, t); const f = Math.exp(-dt * 1.4), j = i * 3; this.vel[j] *= f; this.vel[j + 1] = this.vel[j + 1] * f + (this.kind[i] === 2 ? 2.2 * dt : 0); this.vel[j + 2] *= f; P.setXYZ(i, P.getX(i) + (this.vel[j] + world.wind[0] * 0.6) * dt, P.getY(i) + this.vel[j + 1] * dt, P.getZ(i) + (this.vel[j + 2] + world.wind[2] * 0.6) * dt); } P.needsUpdate = Q.needsUpdate = true; }
}

// ---------- kamera ----------
const q1 = new THREE.Quaternion(), v1 = new THREE.Vector3(), e1 = new THREE.Euler(0, 0, 0, 'YXZ');
function camera(dt) {
  const p = v1.set(...ac.pos), s = ac.spec, k = 1 - Math.exp(-dt * 3.2); model.group.visible = true; let fov = 58;
  if (state === 'menu') { menuA += dt * 0.09; const wide = innerWidth > 820, r = s.cam * (wide ? 1.35 : 1.75), a = menuA, el = 0.24; cam.position.set(p.x + Math.sin(a) * r * Math.cos(el), p.y + r * Math.sin(el), p.z + Math.cos(a) * r * Math.cos(el)); cam.up.set(0, 1, 0); cam.lookAt(p.x, p.y - r * (innerHeight < 520 ? 0.24 : wide ? 0.13 : 0.10), p.z); fov = 50; }
  else if (camMode === 1) { model.group.visible = false; q1.set(...ac.q); const n = s.hull[0]; cam.position.set(0, Math.max(0.6, s.hull[4][1] * 0.5), n[2] * 0.75).applyQuaternion(q1).add(p); e1.set(-orb.y * 0.8 - (innerHeight > 480 ? 0.10 : 0.05), orb.x, 0); cam.quaternion.copy(q1).multiply(new THREE.Quaternion().setFromEuler(e1)); fov = 68; }
  else if (camMode === 2) { if (!tower || Math.hypot(tower.x - p.x, tower.z - p.z) > Math.max(420, ac.speed * 7)) { const h = ac.heading, f = Math.max(140, ac.speed * 4), x = p.x + Math.sin(h) * f + Math.cos(h) * 45, z = p.z - Math.cos(h) * f + Math.sin(h) * 45; tower = new THREE.Vector3(x, Math.max(world.height(x, z) + 14, p.y - 25), z); } cam.position.copy(tower); cam.up.set(0, 1, 0); cam.lookAt(p); fov = Math.max(9, Math.min(50, (2 * Math.atan((s.cam * 1.1) / tower.distanceTo(p)) * 180) / Math.PI)); }
  else {
    const dh = Math.atan2(Math.sin(ac.heading - chase.h), Math.cos(ac.heading - chase.h)), up = Math.cos(ac.bank) < 0 ? -1 : 1; chase.h += dh * k; chase.p += (Math.max(-0.9, Math.min(0.9, ac.pitch)) - chase.p) * k; chase.b += (ac.bank * 0.22 * (up > 0 ? 1 : 0) - chase.b) * k;
    if (orb.t > 0) orb.t -= dt; else { orb.x *= Math.exp(-dt * 2.2); orb.y *= Math.exp(-dt * 2.2); }
    const r = s.cam * orb.zoom * (1 + Math.min(0.25, ac.speed / s.vMax / 4)), a = chase.h - orb.x, el = Math.max(-1.3, Math.min(1.4, -chase.p * 0.8 + 0.2 + orb.y)), c = Math.cos(el); cam.position.set(p.x - Math.sin(a) * r * c, p.y + Math.sin(el) * r, p.z + Math.cos(a) * r * c); cam.up.set(Math.sin(chase.b) * Math.cos(chase.h), Math.cos(chase.b), Math.sin(chase.b) * Math.sin(chase.h)); cam.lookAt(p.x, p.y + r * 0.13, p.z); fov = 58 + Math.min(10, (ac.speed / s.vMax) * 10); if (ac.crashed) cam.position.y += r * 0.4;
  }
  const g = world.height(cam.position.x, cam.position.z) + 1.6; if (cam.position.y < g) cam.position.y = g; if (cam.aspect < 1 && camMode !== 2) fov = Math.min(80, fov * 1.25); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (state === 'menu' ? 1 : k * 1.4); cam.updateProjectionMatrix(); }
}

function emitSmoke(dt) { fx.acc += dt; const st = 0.016; while (fx.acc > st) { fx.acc -= st; q1.set(...ac.q); const z = ac.spec, sp = opt.plane === 'zirai'; for (const x of sp ? [(Math.random() - 0.5) * 11] : [0]) { v1.set(x, sp ? -0.9 : 0, sp ? 1.5 : z.hull[1][2]).applyQuaternion(q1); fx.emit(ac.pos[0] + v1.x, ac.pos[1] + v1.y, ac.pos[2] + v1.z, ac.vel[0] * 0.1, sp ? -5 : 0, ac.vel[2] * 0.1, 0); } } }
// ---------- ana döngü ----------
function frame(dt) {
  if (state === 'menu') { const R = 2100, T = (sim.mt = (sim.mt ?? 2.2) + (dt * 62) / R), h = T; ac.pos = [700 + Math.cos(-T) * -R, 370, 300 + Math.sin(-T) * R]; ac.q = euler(h, 0.03, 0.2); ac.vel = [0, 0, 0]; ac.engine = 0.6; ac.ail = ac.elev = ac.rud = 0; }
  else if (state === 'fly') {
    const i = input.read(dt); if (input.throttleSet !== null) ac.throttle = input.throttleSet; ac.brake = i.brake; const T0 = ac.touch; ac.update(dt, i); if (i.throttleRate) input.throttleSet = null;
    if (opt.mode === 'easy' && ac.spec.retract) ac.gearDown = ac.ground || (ac.agl < 180 && ac.speed < ac.spec.vApp * 1.5);
    if (ac.touch && ac.touch !== T0) { const f = ac.touch.fpm; toast(`İniş: ${f < 130 ? 'tüy gibi' : f < 300 ? 'yumuşak' : f < 600 ? 'biraz sert' : 'çok sert'} (${f} ft/dk)`); sound.burst(1900, 0.5, 0.35); }
    if (ac.crashed && !crashT) { crashT = 1e-3; fx.boom(ac.pos); sound.burst(140, 2.5, 1.6); toast(ac.crashed); } if (crashT) { crashT += dt; if (tour.on && crashT > 1.3) { const why = ac.crashed; startFlight(tour.resume(), true); tour.last = null; $('keys').classList.add('off'); toast(`${why}. Son kapıdan devam, süre işliyor.`, 2200); } else if (opt.mode === 'easy' && crashT > 1.9) { const p = ac.pos, why = ac.crashed; startFlight({ x: p[0], z: p[2], heading: ac.heading, alt: world.height(p[0], p[2]) + 330 }, true); $('keys').classList.add('off'); toast(`${why}. Yeniden havadasın.`); } else if (opt.mode === 'real' && crashT > 2.2) pause(true, ac.crashed, 'R ile aynı yerden yeniden başlayabilirsin.'); }
    if (smoke && !ac.crashed) emitSmoke(dt); rec.push(dt, ac, smoke); tourStep(dt); if (state !== 'fly') return;
    if (!ac.crashed) { const q = world.life.strike(ac.pos, ac.spec.b * 0.38); if (q) ac.crash(`Başka bir uçağa çarptın (${q.name})`); }
    placeT -= dt; if (placeT < 0) { placeT = 0.6; const n = hud.nearest(ac.pos[0], ac.pos[2]), s = !world.terrain.inCity(ac.pos[0], ac.pos[2]), vd = Math.hypot(ac.pos[0] - world.varda.cx, ac.pos[2] - world.varda.cz) < 6000; $('place').innerHTML = vd ? 'Hacıkırı<small>Karaisalı, Varda Köprüsü (1912)</small>' : n ? `${n}<small>Adana</small>` : s ? 'Çukurova<small>Şehrin dışındasın, M ile geri dönebilirsin</small>' : 'Adana'; }
  }
  else if (state === 'replay') replayFrame(dt);
  model.group.position.set(...ac.pos); model.group.quaternion.set(...ac.q); const run = state !== 'pause' && state !== 'map'; if (run) { const E = envMap(), fd = state === 'photo' ? 0 : state === 'replay' ? (rp.play ? dt * rp.speed : 0) : dt; world.life.env = E; model.update(fd, ac, E); fx.update(fd); gates.update(fd); gates.g.visible = state === 'fly' && (tour.on || doneT > 0); if (state === 'photo') photoCamera(dt); else if (state === 'replay') { model.group.visible = true; const f = dir.place(cam, rp.t, fd, rec, ac, rp.probe), g = world.height(cam.position.x, cam.position.z) + 1.5; if (cam.position.y < g) { cam.position.y = g; } cam.fov = Math.min(80, f * (cam.aspect < 1 ? 1.25 : 1)); } else camera(dt); }
  const cine = state === 'photo' || state === 'replay'; cam.near = cine ? 0.8 : camMode === 1 && state !== 'menu' ? 0.5 : Math.max(1, Math.min(6, ac.agl / 60)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); world.ui = dt; world.update(!run || state === 'photo' ? 0 : state === 'replay' ? (rp.play ? dt * rp.speed : 0) : dt, cam, state === 'photo' && ph.r > 400 ? cam.position : model.group.position); U.uPx.value = (renderer.getDrawingBufferSize(new THREE.Vector2()).y / 1080) * (58 / cam.fov); if (world.pitchMat) world.pitchMat.emissiveIntensity = world.night * 0.9;
  if (state === 'fly') { hud.t += dt; $('game').classList.toggle('tour', tour.on || doneT > 0); hud.draw(ac, cam, camMode, touch, tour.gate); if ((sim.f = (sim.f || 0) + 1) % 2) hud.drawMini(ac, tour.on ? tour.c.gates : null, tour.i); if (touch) { $('thr').firstElementChild.style.height = ac.throttle * 100 + '%'; $('thr').lastElementChild.textContent = `Gaz %${Math.round(ac.throttle * 100)}`; } }
  sound.update(ac, !cine && camMode === 1, state !== 'fly' && !(state === 'replay' && rp.play), world.weather.now.rain); const inside = state !== 'menu' && !cine && camMode === 1 && !ac.crashed; if (inside && cockpit?.id !== opt.plane) { cockpit?.dispose(); cockpit = new Cockpit(opt.plane); cockpit.id = opt.plane; }
  if (qname === 'medium' && post) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = (sim.sh = !sim.sh); } // gölge iki karede bir
  render(run ? dt : 0, inside);
}
function render(dt, inside) {
  const draw = () => { renderer.render(scene, cam); if (inside) cockpit.render(renderer, cam, ac, dt, envMap(), world.sunDir); };
  post ? post.render(draw, world.night) : draw();
}
function loop(t) {
  requestAnimationFrame(loop); const raw = last ? (t - last) / 1000 : 0.016, dt = Math.min(0.05, raw); last = t; frame(dt);
  // Uyarlanır çözünürlük: düşürmek işe yaramıyorsa (tarayıcı kare hızını sınırlıyorsa) keskinliği geri verir
  if (raw < 0.25) { perf.n++; perf.t += raw; } if (perf.t < 1.5) return; const ms = (perf.t / perf.n) * 1000; sim.ms = ms; perf.n = perf.t = 0; if (P.has('dpr')) return; const old = dpr;
  if (perf.from) { if (ms > perf.ms * 0.94) { dpr = perf.from; perf.hold = 14; } perf.from = 0; } else if (perf.hold > 0) perf.hold--;
  else if (ms > 25 && dpr > 0.7) { perf.from = dpr; perf.ms = ms; dpr = Math.max(0.7, dpr * 0.8); } else if (ms < 17.5 && dpr < maxDpr && (sim.up = (sim.up || 0) + 1) > 4) { dpr = Math.min(maxDpr, dpr * 1.12); sim.up = 0; }
  if (old !== dpr) resize();
}
Object.assign(sim, { frame, startFlight, startTour, tour, course, SPECS, setPlane, setTime, setEnv, action, opt, rec, snap, setCam(m) { camMode = m; tower = null; } }); Object.defineProperties(sim, { ph: { get: () => ph }, rp: { get: () => rp } });
Object.defineProperties(sim, { state: { get: () => state }, input: { get: () => input } });
boot().catch(fail);
