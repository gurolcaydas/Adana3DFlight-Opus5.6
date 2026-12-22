import * as THREE from 'three';
import { World, QUALITY } from './world.js';
import { U, skyMaterial } from './shaders.js';
import { Aircraft, euler } from './physics.js';
import { SPECS, ORDER } from './specs.js';
import { PlaneModel } from './planes.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { Post } from './post.js';
import { Cockpit } from './cockpit.js';

const $ = (id) => document.getElementById(id), P = new URLSearchParams(location.search), touch = matchMedia('(pointer:coarse)').matches || P.has('touch');
const store = { get(k) { try { return JSON.parse(localStorage.getItem('adana-ucus') || '{}')[k]; } catch { return undefined; } }, set(k, v) { try { const o = JSON.parse(localStorage.getItem('adana-ucus') || '{}'); o[k] = v; localStorage.setItem('adana-ucus', JSON.stringify(o)); } catch {} } };
const qname = QUALITY[P.get('q')] ? P.get('q') : QUALITY[store.get('q')] ? store.get('q') : touch || (navigator.deviceMemory || 8) <= 4 ? 'low' : 'medium';
const opt = { plane: 'c172', time: 'day', mode: 'easy', start: 'air' };
for (const [k, ok] of [['plane', ORDER], ['time', ['day', 'night']], ['mode', ['easy', 'real']], ['start', ['air', 'sakirpasa', 'incirlik']]]) if (ok.includes(P.get(k))) opt[k] = P.get(k);

let renderer, scene, cam, world, hud, model, ac, state = 'load', camMode = 0, smoke = false, input, sound = new Sound(), fx, env = {}, last = 0, orb = { x: 0, y: 0, t: 0, zoom: 1 }, chase = { h: 0, p: 0, b: 0 }, crashT = 0, menuA = 0.6, tower = null, dpr = 1, maxDpr = 1, perf = { n: 0, t: 0 }, touchSeen = null, placeT = 0, post = null, cockpit = null;
const sim = (window.__sim = { auto: !P.has('manual') });

function fail(e) { console.error(e); $('loadtxt').textContent = 'Yüklenemedi: ' + (e.message || e) + '. Sayfayı yenileyip tekrar dene.'; document.body.classList.add('loading'); }

async function boot() {
  document.body.classList.toggle('touch', touch);
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: qname === 'low', powerPreference: 'high-performance' }); } catch { throw new Error('tarayıcında WebGL 2 kapalı'); }
  const cap = () => Math.min(devicePixelRatio || 1, QUALITY[qname].px, Math.sqrt((QUALITY[qname].mp * 1e6) / (innerWidth * innerHeight))); maxDpr = cap(); addEventListener('resize', () => { maxDpr = cap(); if (!P.has('dpr')) { dpr = Math.min(dpr, maxDpr); resize(); } }); dpr = P.has('dpr') ? +P.get('dpr') : maxDpr; renderer.setPixelRatio(dpr); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.shadowMap.enabled = QUALITY[qname].shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.reload(); });
  if (qname !== 'low') post = new Post(renderer); scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(58, 1, 1, 160000); world = new World(scene, renderer, qname); sim.world = world; sim.scene = scene; sim.cam = cam; sim.renderer = renderer;
  await Promise.all([world.load((v) => { $('loadbar').style.width = v * 100 + '%'; if (v > 0.9) $('loadtxt').textContent = 'Şehir kuruluyor'; }), document.fonts.load('700 20px Archivo', 'AaŞşİı')]);
  hud = new Hud(world); fx = new Effects(scene); input = new Input(action); input.invert = !!store.get('inv'); if (touch) { $('touch').hidden = false; input.bindTouch($('touch')); }
  sound.on = store.get('snd') !== false; bindUi(); resize(); addEventListener('resize', resize); if (opt.time === 'night') { world.nightTarget = 1; world.applyNight(1); } setPlane(opt.plane); world.requestTiles(400, 600); toMenu(); document.body.classList.remove('loading');
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'fly') pause(true); }); if (P.has('fly')) startFlight(); if (sim.auto) requestAnimationFrame(loop);
}
function envMap() { const k = world.night > 0.5 ? 1 : 0; if (env[k]) return env[k]; const g = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), sk = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial()); s.add(sk, new THREE.Mesh(new THREE.CircleGeometry(49, 24).rotateX(-Math.PI / 2).translate(0, -4, 0), new THREE.MeshBasicMaterial({ color: k ? 0x1a1410 : 0x6f6552 }))); env[k] = g.fromScene(s, 0.02, 0.1, 100).texture; g.dispose(); return env[k]; }
function setPlane(id) { opt.plane = id; model?.dispose(); model = new PlaneModel(id); scene.add(model.group); ac = new Aircraft(SPECS[id], world, opt.mode); sim.ac = ac; sim.model = model; }

// ---------- başlangıç noktaları ----------
function spawn() {
  const r = world.info.airports.runways.find((q) => (opt.start === 'sakirpasa' ? q.name === 'Şakirpaşa' : q.name === 'İncirlik'));
  if (opt.start === 'air') return { x: 1250, z: 3900, heading: -0.13, alt: ac.spec.vCruise > 150 ? 650 : ac.spec.vCruise > 100 ? 520 : 330 };
  const s = 40, L = r.len; return { x: r.a[0] + ((r.b[0] - r.a[0]) / L) * s, z: r.a[1] + ((r.b[1] - r.a[1]) / L) * s, heading: r.heading };
}
function startFlight(at = null) {
  ac = new Aircraft(SPECS[opt.plane], world, opt.mode); sim.ac = ac; ac.reset(at || spawn()); chase = { h: ac.heading, p: ac.pitch, b: 0 }; orb = { x: 0, y: 0, t: 0, zoom: 1 }; tower = null; crashT = 0; touchSeen = null; smoke = false; input.throttleSet = null; fx.clear(); state = 'fly'; input.active = true;
  $('menu').hidden = $('pause').hidden = $('bigmap').hidden = true; $('game').hidden = false; $('hud').hidden = false; $('game').classList.toggle('easy', opt.mode === 'easy'); sound.start(ac.spec.sound); document.activeElement?.blur?.();
  const K = $('keys'), ground = !at && opt.start !== 'air'; K.innerHTML = touch ? `<span><b>Sağ çember</b>yönlendir, aşağı çek: yüksel</span><span><b>Sol çubuk</b>gaz</span>` : `<span><b>↓ ↑</b>yüksel, alçal</span><span><b>← →</b>dön</span><span><b>W S</b>gaz</span>${opt.mode === 'real' ? '<span><b>A D</b>pedal</span><span><b>F G</b>flap, teker</span>' : ''}<span><b>C</b>kamera</span><span><b>M</b>harita</span><span><b>Esc</b>tüm tuşlar</span>`; if (input.invert && !touch) K.querySelector('b').textContent = '↑ ↓'; K.classList.remove('off'); clearTimeout(K.t); K.t = setTimeout(() => K.classList.add('off'), 11000);
  if (ground) toast(touch ? 'Gazı sonuna kadar aç, hızlanınca çemberi aşağı çek' : `W ile tam gaz ver, ${opt.mode === 'real' ? Math.round(ac.spec.vStall * 1.15 * 1.944) + ' kt' : Math.round(ac.spec.vStall * 1.1 * 3.6) + ' km/sa'} olunca ${input.invert ? '↑' : '↓'} ile burnu kaldır`, 7000);
}
function toMenu() { state = 'menu'; input.active = false; $('menu').hidden = false; $('game').hidden = $('pause').hidden = $('bigmap').hidden = true; hud.clear(); fx.clear(); ac.crashed = null; ac.gearPos = ac.spec.retract ? 0 : 1; ac.gearDown = !ac.spec.retract; syncUi(); }
function pause(on, title = 'Duraklatıldı', text = '') { if (on) { state = 'pause'; $('ptitle').textContent = title; $('ptext').textContent = text; $('pause').hidden = false; $('p-resume').hidden = !!ac.crashed; $('p-restart').classList.toggle('primary', !!ac.crashed); syncUi(); } else { if (ac.crashed) return; state = 'fly'; $('pause').hidden = $('bigmap').hidden = true; last = 0; } }
function toast(t, ms = 3200) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e.t); e.t = setTimeout(() => e.classList.remove('on'), ms); }
function setNight(n) { opt.time = n ? 'night' : 'day'; world.nightTarget = n ? 1 : 0; syncUi(); }

function action(a) {
  if (a === 'enter') { if (state === 'menu' && document.activeElement?.tagName !== 'BUTTON') startFlight(); return; }
  if (a === 'night' && state !== 'load') return setNight(opt.time === 'day');
  if (a === 'pause') { if (state === 'fly') pause(true); else if (state === 'pause') pause(false); else if (state === 'map') pause(false); return; }
  if (a === 'map') { if (state === 'fly') { state = 'map'; $('bigmap').hidden = false; hud.drawBig($('map'), ac); } else if (state === 'map') pause(false); return; }
  if (a === 'restart' && (state === 'fly' || (state === 'pause' && ac.crashed))) return startFlight();
  if (state !== 'fly') return;
  if (a === 'cam') { camMode = (camMode + 1) % 3; tower = null; toast(['Takip kamerası', 'Kokpit görüşü', 'Kule kamerası'][camMode], 1200); }
  if (a === 'smoke') smoke = !smoke;
  if (opt.mode === 'real') { if (a === 'flaps') { ac.flapTarget = ac.flapTarget > 0.9 ? 0 : Math.round((ac.flapTarget + 1 / 3) * 3) / 3; toast(`Flap ${Math.round(ac.flapTarget * 3)}`, 1000); } if (a === 'gear' && ac.spec.retract && !ac.ground) ac.gearDown = !ac.gearDown; } else if (a === 'flaps' || a === 'gear') toast('Kolay modda flap ve teker otomatik', 1500);
}

// ---------- arayüz ----------
function bindUi() {
  $('planes').innerHTML = ORDER.map((id) => { const s = SPECS[id]; return `<button role="radio" data-id="${id}"><b>${s.name}</b><span>${s.role}</span><em>${Math.round(s.vCruise * 3.6)} km/sa seyir, ${(s.mass / 1000).toFixed(1).replace('.', ',')} ton</em></button>`; }).join('');
  $('planes').onclick = (e) => { const b = e.target.closest('button'); if (b) { setPlane(b.dataset.id); ac.gearPos = ac.spec.retract ? 0 : 1; syncUi(); } };
  for (const [id, key] of [['o-time', 'time'], ['o-mode', 'mode'], ['o-start', 'start']]) $(id).onclick = (e) => { const v = e.target.dataset?.v; if (!v) return; opt[key] = v; if (key === 'time') setNight(v === 'night'); syncUi(); };
  $('go').onclick = () => startFlight(); $('pausebtn').onclick = () => pause(true); $('p-resume').onclick = () => pause(false); $('p-restart').onclick = () => startFlight(); $('p-menu').onclick = toMenu; $('mini').onclick = () => action('map'); $('mapclose').onclick = () => action('map');
  $('s-night').onchange = (e) => setNight(e.target.checked); $('s-inv').onchange = (e) => { input.invert = e.target.checked; store.set('inv', input.invert); }; $('s-snd').onchange = (e) => { sound.on = e.target.checked; store.set('snd', sound.on); };
  $('s-real').onchange = (e) => { opt.mode = e.target.checked ? 'real' : 'easy'; if (!ac.crashed) { const at = ac.ground ? null : { x: ac.pos[0], z: ac.pos[2], heading: ac.heading, alt: Math.max(ac.pos[1], world.height(ac.pos[0], ac.pos[2]) + 150) }; startFlight(at); } };
  $('s-q').onchange = (e) => { store.set('q', e.target.value); if (P.has('q')) { const u = new URL(location.href); u.searchParams.set('q', e.target.value); location.href = u; } else location.reload(); };
  $('map').onclick = (e) => { const r = $('map').getBoundingClientRect(), x = -12400 + ((e.clientX - r.left) / r.width) * 24800, z = -11000 + ((e.clientY - r.top) / r.height) * 19800; startFlight({ x, z, heading: ac.heading, alt: world.height(x, z) + (ac.spec.vCruise > 100 ? 450 : 280) }); };
  const v = $('view'); let d = null; v.onpointerdown = (e) => { d = [e.clientX, e.clientY]; v.setPointerCapture(e.pointerId); }; v.onpointermove = (e) => { if (!d) return; orb.x -= (e.clientX - d[0]) * 0.006; orb.y = Math.max(-0.5, Math.min(1.2, orb.y + (e.clientY - d[1]) * 0.005)); orb.t = 2.5; d = [e.clientX, e.clientY]; }; v.onpointerup = v.onpointercancel = () => (d = null); v.addEventListener('wheel', (e) => { e.preventDefault(); orb.zoom = Math.max(0.5, Math.min(4, orb.zoom * Math.exp(e.deltaY * 0.001))); }, { passive: false });
}
function syncUi() {
  document.querySelectorAll('#planes button').forEach((b) => { const on = b.dataset.id === opt.plane; b.setAttribute('aria-checked', on); if (on && state === 'menu' && innerWidth < 820) b.scrollIntoView({ block: 'nearest', inline: 'center' }); }); for (const [id, key] of [['o-time', 'time'], ['o-mode', 'mode'], ['o-start', 'start']]) $(id).querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === opt[key]));
  $('modehint').textContent = `${SPECS[opt.plane].blurb} ${opt.mode === 'easy' ? 'Kolay: tuşu bırakınca uçak kendi düzelir.' : 'Gerçekçi: perdövites, flap, iniş takımı ve sert iniş hesaba katılır.'}`; $('s-night').checked = opt.time === 'night'; $('s-real').checked = opt.mode === 'real'; $('s-inv').checked = input.invert; $('s-snd').checked = sound.on; $('s-q').value = qname;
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
  update(dt) { const A = this.g.attributes, P = A.position, Q = A.aP, T = [5, 0.9, 4.5]; for (let i = 0; i < this.n; i++) { if (this.life[i] > 8) continue; this.life[i] += dt; const t = this.life[i] / T[this.kind[i]]; if (t >= 1) { Q.setX(i, 1); this.life[i] = 9; continue; } Q.setX(i, t); const f = Math.exp(-dt * 1.4), j = i * 3; this.vel[j] *= f; this.vel[j + 1] = this.vel[j + 1] * f + (this.kind[i] === 2 ? 2.2 * dt : 0); this.vel[j + 2] *= f; P.setXYZ(i, P.getX(i) + this.vel[j] * dt, P.getY(i) + this.vel[j + 1] * dt, P.getZ(i) + this.vel[j + 2] * dt); } P.needsUpdate = Q.needsUpdate = true; }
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

// ---------- ana döngü ----------
function frame(dt) {
  if (state === 'menu') { const R = 2100, T = (sim.mt = (sim.mt ?? 2.2) + (dt * 62) / R), h = T; ac.pos = [700 + Math.cos(-T) * -R, 370, 300 + Math.sin(-T) * R]; ac.q = euler(h, 0.03, 0.2); ac.vel = [0, 0, 0]; ac.engine = 0.6; ac.ail = ac.elev = ac.rud = 0; }
  else if (state === 'fly') {
    const i = input.read(dt); if (input.throttleSet !== null) ac.throttle = input.throttleSet; ac.brake = i.brake; const T0 = ac.touch; ac.update(dt, i); if (i.throttleRate) input.throttleSet = null;
    if (opt.mode === 'easy' && ac.spec.retract) ac.gearDown = ac.ground || (ac.agl < 180 && ac.speed < ac.spec.vApp * 1.5);
    if (ac.touch && ac.touch !== T0) { const f = ac.touch.fpm; toast(`İniş: ${f < 130 ? 'tüy gibi' : f < 300 ? 'yumuşak' : f < 600 ? 'biraz sert' : 'çok sert'} (${f} ft/dk)`); sound.burst(1900, 0.5, 0.35); }
    if (ac.crashed && !crashT) { crashT = 1e-3; fx.boom(ac.pos); sound.burst(140, 2.5, 1.6); toast(ac.crashed); } if (crashT) { crashT += dt; if (opt.mode === 'easy' && crashT > 1.9) { const p = ac.pos, why = ac.crashed; startFlight({ x: p[0], z: p[2], heading: ac.heading, alt: world.height(p[0], p[2]) + 330 }); $('keys').classList.add('off'); toast(`${why}. Yeniden havadasın.`); } else if (opt.mode === 'real' && crashT > 2.2) pause(true, ac.crashed, 'R ile aynı yerden yeniden başlayabilirsin.'); }
    if (smoke && !ac.crashed) { fx.acc += dt; const st = 0.016; while (fx.acc > st) { fx.acc -= st; q1.set(...ac.q); const z = ac.spec, sp = opt.plane === 'zirai'; for (const x of sp ? [(Math.random() - 0.5) * 11] : [0]) { v1.set(x, sp ? -0.9 : 0, sp ? 1.5 : z.hull[1][2]).applyQuaternion(q1); fx.emit(ac.pos[0] + v1.x, ac.pos[1] + v1.y, ac.pos[2] + v1.z, ac.vel[0] * 0.1, sp ? -5 : 0, ac.vel[2] * 0.1, 0); } } }
    placeT -= dt; if (placeT < 0) { placeT = 0.6; const n = hud.nearest(ac.pos[0], ac.pos[2]), s = !world.terrain.inCity(ac.pos[0], ac.pos[2]); $('place').innerHTML = n ? `${n}<small>Adana</small>` : s ? 'Çukurova<small>Şehrin dışındasın, M ile geri dönebilirsin</small>' : 'Adana'; }
  }
  model.group.position.set(...ac.pos); model.group.quaternion.set(...ac.q); const run = state !== 'pause' && state !== 'map'; if (run) { model.update(dt, ac, envMap()); fx.update(dt); camera(dt); }
  cam.near = camMode === 1 && state !== 'menu' ? 0.5 : Math.max(1, Math.min(6, ac.agl / 60)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); world.update(run ? dt : 0, cam, model.group.position); U.uPx.value = (renderer.getDrawingBufferSize(new THREE.Vector2()).y / 1080) * (58 / cam.fov); if (world.pitchMat) world.pitchMat.emissiveIntensity = world.night * 0.9;
  if (state === 'fly') { hud.t += dt; hud.draw(ac, cam, camMode, touch); if ((sim.f = (sim.f || 0) + 1) % 2) hud.drawMini(ac); if (touch) { $('thr').firstElementChild.style.height = ac.throttle * 100 + '%'; $('thr').lastElementChild.textContent = `Gaz %${Math.round(ac.throttle * 100)}`; } }
  sound.update(ac, camMode === 1, state !== 'fly');   const inside = state !== 'menu' && camMode === 1 && !ac.crashed; if (inside && cockpit?.id !== opt.plane) { cockpit?.dispose(); cockpit = new Cockpit(opt.plane); cockpit.id = opt.plane; }
  if (qname === 'medium' && post) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = (sim.sh = !sim.sh); } // gölge iki karede bir
  const draw = () => { renderer.render(scene, cam); if (inside) cockpit.render(renderer, cam, ac, run ? dt : 0, envMap(), world.sunDir); };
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
Object.assign(sim, { frame, startFlight, setPlane, setNight, action, opt, setCam(m) { camMode = m; tower = null; } });
Object.defineProperties(sim, { state: { get: () => state }, input: { get: () => input } });
boot().catch(fail);
