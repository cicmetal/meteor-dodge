// Menus, controls, the frame loop, the world tour and online play.
import { TEAMS, TEAM, CHARS, POWERS, kitsFor } from './data.js';
import { Match, DT, COST, HOLD, STRONG } from './sim.js';
import { load, loadRest, portraits, Stage } from './render.js';
import * as snd from './audio.js';
import { direct } from './direct.js';
const $ = s => document.querySelector(s), ui = $('#ui'), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('meteor-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('meteor-' + k, JSON.stringify(v)); } catch { } } };
let stage, faces = {}, m = null, mode = 'demo', paused = false, onEnd = null, kits = kitsFor('harbor', 'rio'), acc = 0, prev = 0, ended = false, wasReady = {};
const squadOf = id => TEAM[id].players.map(p => p.id);

// ---------- controls ----------
const down = new Set(), KEY = [
  { l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS', a: 'KeyF', b: 'KeyG', j: 'KeyH', s: 'KeyE', run: 'ShiftLeft' },
  { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown', a: 'KeyJ', b: 'KeyK', j: 'KeyL', s: 'KeyI', run: 'ShiftRight' }];
const edge = [{}, {}], tap = {}, dbl = [false, false], pad = [{}, {}], touch = { x: 0, z: 0, run: 0 };
const people = () => mode === 'two' ? 2 : 1, keySets = p => people() === 2 ? [KEY[p]] : KEY;
addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (m && mode !== 'demo' && !ended) { if (e.code === 'Escape' || e.code === 'KeyP') { togglePause(); return; } if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); }
  if (e.repeat) return; down.add(e.code); if (paused || mode === 'demo') return;
  for (let p = 0; p < people(); p++) for (const k of keySets(p)) {
    for (const n of ['a', 'b', 'j', 's']) if (k[n] === e.code) edge[p][n] = 1;
    if ([k.l, k.r, k.u, k.d].includes(e.code)) { const now = performance.now(); if (now - (tap[e.code] || 0) < 270) dbl[p] = true; tap[e.code] = now; }
  }
  if (people() === 1 && e.code === 'Space') edge[0].j = 1;
});
addEventListener('keyup', e => down.delete(e.code)); addEventListener('blur', () => down.clear());
function pads() { let g = []; try { g = [...navigator.getGamepads()].filter(Boolean); } catch { } return g; }
function read(p) {
  let x = 0, z = 0, run = 0; for (const k of keySets(p)) { x += down.has(k.r) - down.has(k.l); z += down.has(k.d) - down.has(k.u); run |= down.has(k.run); }
  if (people() === 1) run |= down.has('ShiftLeft') || down.has('ShiftRight');
  const g = pads(), q = people() === 2 ? (g.length === 1 ? (p === 1 ? g[0] : null) : g[p]) : g[0];
  if (q) { const b = i => q.buttons[i]?.pressed ? 1 : 0, was = pad[p], ax = q.axes[0] || 0, az = q.axes[1] || 0; if (Math.hypot(ax, az) > .3) { x += ax; z += az; } x += b(15) - b(14); z += b(13) - b(12); run |= b(5) || b(7); for (const [i, n] of [[0, 'a'], [2, 'b'], [1, 'j'], [3, 's']]) { if (b(i) && !was[i]) edge[p][n] = 1; was[i] = b(i); } if (b(9) && !was[9]) togglePause(); was[9] = b(9); }
  if (p === 0) { x += touch.x; z += touch.z; run |= touch.run; }
  const L = Math.hypot(x, z); if (L > 1) { x /= L; z /= L; } if (L < .2) dbl[p] = false;
  return { x, z, run: run || dbl[p] ? 1 : 0, a: edge[p].a || 0, b: edge[p].b || 0, j: edge[p].j || 0, s: edge[p].s || 0 };
}
{ const st = $('#stick'), dot = st.firstElementChild, mv = e => { const r = st.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / 50, z = (e.clientY - r.top - r.height / 2) / 50; const L = Math.hypot(x, z); if (L > 1) { x /= L; z /= L; } touch.x = x; touch.z = z; dot.style.transform = `translate(${x * 40}px,${z * 40}px)`; }, off = () => { touch.x = touch.z = 0; dot.style.transform = ''; };
  st.onpointerdown = e => { st.setPointerCapture(e.pointerId); mv(e); }; st.onpointermove = e => { if (st.hasPointerCapture(e.pointerId)) mv(e); }; st.onpointerup = st.onpointercancel = off;
  for (const b of document.querySelectorAll('#pads button,#teamB')) { b.onpointerdown = e => { e.preventDefault(); if (b.dataset.k === 'run') touch.run = 1; else edge[0][b.dataset.k] = 1; }; b.onpointerup = b.onpointercancel = b.onpointerleave = () => { if (b.dataset.k === 'run') touch.run = 0; }; } }
const coarse = matchMedia('(pointer:coarse)').matches;

// ---------- screens ----------
function show(html, wire = {}) { ui.innerHTML = html; for (const b of ui.querySelectorAll('[data-go]')) b.onclick = () => { snd.wake(); snd.play('ui'); wire[b.dataset.go]?.(b); }; ui.querySelector('.go')?.focus({ preventScroll: true }); }
const card = (id, extra = '') => { const c = CHARS[id], p = POWERS[c.run], j = POWERS[c.jump]; return `<div class="card" style="--c:${TEAM[c.team].shirt}"><div class="top"><img src="${faces[id].art}" alt=""></div><div class="tx"><b>${c.name}</b><em>${c.from}</em>${c.pow >= STRONG ? '<em class="str">Strong: powers can throw a rival off the court</em>' : ''}<strong><i>Run</i>${p.name}</strong>${p.how}<strong><i>Jump</i>${j.name}</strong>${j.how}${extra}</div></div>`; };
const teamLine = id => { const p = POWERS['t_' + id]; return `<p class="tline" style="--c:${p.color}"><i>Team power</i><b>${p.name}</b> ${p.how}</p>`; };
const teamGrid = sel => `<div class="teams">${TEAMS.map(t => `<button data-team="${t.id}" aria-pressed="${t.id === sel}" style="--c:${t.shirt}"><span class="faces">${t.players.map(p => `<img src="${faces[p.id].face}" alt="">`).join('')}</span>${t.name}</button>`).join('')}</div>`;
let shown = 0; function demo() { mode = 'demo'; paused = false; ended = false; const a = shown++ ? TEAMS[Math.floor(Math.random() * 6)] : TEAM.boom, b = TEAMS.filter(t => t !== a)[Math.floor(Math.random() * 5)]; m = new Match([squadOf(a.id), squadOf(b.id)], [false, false], [.5, .5]); stage.setMatch(m, a.venue, kitsFor(a.id, b.id)); hud(false); onEnd = () => demo(); }
function title() {
  leaveNet(); demo(); snd.music('school');
  show(`<section class="title"><h1>Meteor<br>Dodge</h1><p>Three on court, three around it. Pass, catch and combo to charge your powers.</p><div class="menu">
    <button class="go" data-go="tour">World tour</button><button data-go="quick">Quick match</button><button data-go="two">Two players, one screen</button><button data-go="net">Online versus</button><button data-go="how">How to play</button></div>
    <div class="row"><label><input type="checkbox" id="mu" style="min-height:22px;width:22px" ${snd.vol.music ? 'checked' : ''}>Music</label><label><input type="checkbox" id="so" style="min-height:22px;width:22px" ${snd.vol.sound ? 'checked' : ''}>Sound</label></div></section>`,
    { tour, quick: () => pick('solo'), two: () => pick('two'), net: () => lobby(), how: () => how() });
  $('#mu').onchange = e => { snd.vol.music = e.target.checked; snd.levels(); store.set('vol', snd.vol); }; $('#so').onchange = e => { snd.vol.sound = e.target.checked; snd.levels(); store.set('vol', snd.vol); };
}
function how(back = title) {
  show(`<section class="how"><h2>How to play</h2><p>Knock out all three rivals inside the court. Your three outside players stand around their half. They can't be knocked out, and they can pass, jump and shoot.</p>
  <dl class="tips"><dt>Energy</dt><dd>Passes to a team-mate who hasn't had the ball yet, catches and hits fill your energy bar. A super throw uses a third of it.</dd><dt>Super throws</dt><dd>Each player has two. With enough energy, dash or jump with the ball, then throw while your player glows.</dd><dt>Strong players</dt><dd>A power from a strong player throws the first rival it hits off the court. They jump back in, but their team is one short until then.</dd><dt>Team power</dt><dd>With a full energy bar, press switch while holding the ball. The ball flies from player to player: press throw and whoever it reaches will shoot. More passes hit harder, and pressing as the ring closes adds a bonus.</dd><dt>Combos</dt><dd>Every new team-mate you pass to makes the next normal shot stronger, up to four. While a pass is in the air, press throw for a one-touch shot, or jump so the receiver takes it in the air.</dd><dt>Time limit</dt><dd>Pass or shoot within five seconds, or the ball goes to the other side. A team can keep it for 14 seconds in all.</dd><dt>Catch</dt><dd>Press throw just before the ball arrives. A perfect catch makes your next quick throw a counter. Every catch in a row makes the ball faster. Super throws need tighter timing, and some can't be caught at all.</dd><dt>Dodge</dt><dd>Duck under it, jump over it, or dash aside. A red ring shows where a high ball will land.</dd><dt>Aim</dt><dd>Hold a direction as you throw or pass. The red ring marks your target, the green ring who gets the pass.</dd></dl>
  <div class="keys"><div><h3>Playing alone</h3><dl><dt>Move</dt><dd>WASD or arrows</dd><dt>Dash</dt><dd>Double-tap, or hold Shift</dd><dt>Throw / catch</dt><dd>J or F</dd><dt>Pass / duck</dt><dd>K or G</dd><dt>Jump</dt><dd>L, H or Space</dd><dt>Switch player</dt><dd>I or E (team power when you hold the ball)</dd><dt>Pause</dt><dd>Esc or P</dd></dl></div>
  <div><h3>Two players</h3><dl><dt>Player 1</dt><dd>WASD, F throw, G pass or duck, H jump, E switch, left Shift dash</dd><dt>Player 2</dt><dd>Arrows, J throw, K pass or duck, L jump, I switch, right Shift dash</dd><dt>Gamepad</dt><dd>A throw, X pass or duck, B jump, Y switch, RB dash. With one gamepad, player 2 gets it.</dd></dl></div></div>
  <div class="row"><button class="go" data-go="ok">Got it</button></div></section>`, { ok: () => back() });
}
function pick(kind) {
  const s = store.get('pick', { a: 'harbor', b: 'rio', v: 'auto', l: '.5' }); if (!TEAM[s.a]) s.a = 'harbor'; if (!TEAM[s.b]) s.b = 'rio'; if (!TEAMS.some(t => t.venue === s.v)) s.v = 'auto'; if (!['.2', '.5', '.85'].includes(s.l)) s.l = '.5'; const two = kind === 'two'; let turn = 'a';
  const draw = () => {
    show(`<section><h2>${turn === 'a' ? (two ? 'Player 1, pick a team' : 'Pick your team') : (two ? 'Player 2, pick a team' : 'Pick a rival')}</h2>${teamGrid(s[turn])}<div class="squad">${squadOf(s[turn]).map(i => card(i)).join('')}</div>${teamLine(s[turn])}
    <div class="row">${turn === 'b' ? `<label>Court <select id="ven"><option value="auto">Rival's court</option>${TEAMS.map(t => `<option value="${t.venue}">${t.place}</option>`).join('')}</select></label>${two ? '' : `<label>Rivals <select id="lvl"><option value=".2">Easy</option><option value=".5">Normal</option><option value=".85">Hard</option></select></label>`}` : ''}
    <button class="go" data-go="ok">${turn === 'a' ? 'Next' : 'Start match'}</button><button data-go="back">Back</button></div></section>`,
      { ok: () => { if ($('#ven')) s.v = $('#ven').value; if ($('#lvl')) s.l = $('#lvl').value; store.set('pick', s); if (turn === 'a') { turn = 'b'; draw(); } else begin(two ? 'two' : 'solo', [squadOf(s.a), squadOf(s.b)], s.v === 'auto' ? TEAM[s.b].venue : s.v, two ? [.5, .5] : [.5, +s.l], w => result(w, () => pick(kind))); }, back: () => { if (turn === 'b') { turn = 'a'; draw(); } else title(); } });
    if ($('#ven')) $('#ven').value = s.v; if ($('#lvl')) $('#lvl').value = s.l; for (const b of ui.querySelectorAll('[data-team]')) b.onclick = () => { if ($('#ven')) s.v = $('#ven').value; if ($('#lvl')) s.l = $('#lvl').value; s[turn] = b.dataset.team; snd.wake(); snd.play('ui'); draw(); ui.querySelector(`[data-team="${s[turn]}"]`).focus(); };
  }; draw();
}
// ---------- world tour ----------
const STOPS = ['rio', 'giza', 'frost', 'boom', 'lunar'], LV = [.15, .32, .5, .66, .85];
function tour() {
  let t = store.get('tour', null); if (!t || !Array.isArray(t.squad) || t.squad.length !== 3 || t.squad.some(i => !CHARS[i]) || !Number.isInteger(t.stop) || !(t.stop >= 0 && t.stop < 5)) t = { stop: 0, squad: squadOf('harbor') };
  const now = STOPS[t.stop];
  show(`<section><h2>World tour</h2><p>Beat a team and one of its players can join your squad.</p><ol class="stops">${STOPS.map((id, i) => `<li class="${i === t.stop ? 'now' : i > t.stop ? 'later' : ''}" style="--c:${TEAM[id].shirt}"><img src="${faces[TEAM[id].players[2].id].face}" alt="">${TEAM[id].name}<span>${i < t.stop ? 'Beaten' : TEAM[id].place}</span></li>`).join('')}</ol>
  <div class="squad">${t.squad.map(i => card(i)).join('')}</div>${teamLine(CHARS[t.squad[0]].team)}<div class="row"><button class="go" data-go="ok">Play ${TEAM[now].name}</button><button data-go="back">Back</button>${t.stop ? '<button data-go="reset">Start over</button>' : ''}</div></section>`,
    { back: title, reset: () => { store.set('tour', null); tour(); }, ok: () => begin('solo', [t.squad, squadOf(now)], TEAM[now].venue, [.5, LV[t.stop]], w => {
      if (w) return result(w, tour);
      if (t.stop === 4) { store.set('tour', null); return show(`<section><h2>World champions!</h2><p>You beat every team from Rio to the Moon.</p><div class="squad">${t.squad.map(i => card(i)).join('')}</div><div class="row"><button class="go" data-go="ok">Finish</button></div></section>`, { ok: title }); }
      recruit(t, now); }, 'harbor') });
}
function recruit(t, from) {
  const next = sq => { store.set('tour', { stop: t.stop + 1, squad: sq }); tour(); }; store.set('tour', { stop: t.stop + 1, squad: t.squad });
  show(`<section><h2>${TEAM[from].name} beaten!</h2><p>Who should join you?</p><div class="squad">${squadOf(from).map(i => card(i, `<div class="row"><button data-go="new" data-id="${i}">Recruit</button></div>`)).join('')}</div><div class="row"><button class="go" data-go="keep">Keep my squad</button></div></section>`,
    { keep: () => next(t.squad), new: b => { const id = b.dataset.id; show(`<section><h2>${CHARS[id].name} takes whose place?</h2><div class="squad">${t.squad.map((i, k) => card(i, `<div class="row"><button data-go="out" data-k="${k}">Swap out</button></div>`)).join('')}</div><div class="row"><button data-go="keep">Never mind, keep my squad</button></div></section>`, { keep: () => next(t.squad), out: o => next(t.squad.map((v, k) => k === +o.dataset.k ? id : v)) }); } });
}
function result(w, back) {
  const again = last, two = mode === 'two', st = m.stats, row = (n, k) => `<dt>${n}</dt><dd>${st[0][k]} to ${st[1][k]}</dd>`;
  show(`<section style="width:min(100%,460px)"><h2>${two ? `Player ${w + 1} wins!` : w ? 'You lost this one' : 'You win!'}</h2><dl>${row('Knockouts', 'kos')}${row('Super throws', 'supers')}${row('Catches', 'catches')}</dl><div class="row"><button class="go" data-go="again">Play again</button><button data-go="back">Continue</button><button data-go="t">Main menu</button></div></section>`, { again: () => begin(...again), back, t: title });
}

// ---------- match ----------
let last = null;
function begin(kind, sq, venue, level, end, home = CHARS[sq[0][0]].team) {
  last = [kind, sq, venue, level, end, home]; mode = kind; kits = kitsFor(home, CHARS[sq[1][0]].team); m = new Match(sq, [true, kind === 'two' || kind === 'host'], level); if (kind === 'host') m.lag = [0, .09];
  open(venue, end);
}
function open(venue, end) { edge[0] = {}; edge[1] = {}; dbl[0] = dbl[1] = false; ended = paused = false; acc = 0; onEnd = end; stage.setMatch(m, venue, kits); snd.music(venue); ui.innerHTML = ''; $('#band').className = ''; hud(true); big('Ready?'); hintT = 16; }
let hintT = 0, bigT = 0, locals_ = []; function big(t, s = 1.4) { $('#big').textContent = t; bigT = s; }
function hud(on) {
  for (const i of ['#hud', '#pauseB']) $(i).hidden = !on; $('#touch').hidden = !on || !coarse; $('#hint').hidden = !on;  if (!on) { $('#big').textContent = ''; $('#shot').hidden = true; return; }
  $('#hint').textContent = (mode === 'guest' ? 'You play on the right. ' : '') + 'Pass and catch to charge your powers';
  $('#teamB').hidden = true; [0, 1].forEach(t => { $(t ? '#sR' : '#sL').innerHTML = m.p.filter(p => p.team === t && p.role === 'in').map(p => `<div class="hp" data-i="${p.i}" style="--c:${kits[t].shirt};--n:${Math.round(p.max / 7)}"><img src="${faces[p.id].face}" alt=""><span>${CHARS[p.id].name}</span><div><i></i></div></div>`).join('') + `<div class="tm" style="--c:${POWERS['t_' + CHARS[m.p[t * 6].id].team].color}"><i></i><b></b></div>`; });
}
function togglePause() { if (!m || mode === 'demo' || ended) return; const net = mode === 'host' || mode === 'guest'; if (paused || (net && ui.innerHTML)) { paused = false; ui.innerHTML = ''; return; } paused = !net; show(`<section style="width:min(100%,420px)"><h2>${net ? 'Match still running' : 'Paused'}</h2><div class="menu"><button class="go" data-go="on">Keep playing</button>${net ? '' : '<button data-go="how">How to play</button>'}<button data-go="quit">Leave match</button></div></section>`, { on: togglePause, how: () => how(() => { ui.innerHTML = ''; paused = false; togglePause(); }), quit: title }); }
$('#pauseB').onclick = togglePause; document.addEventListener('visibilitychange', () => { if (document.hidden && m && !paused && !ended && (mode === 'solo' || mode === 'two')) togglePause(); });
const pop = (txt, x, y, z, col = '#fff', big) => { const [a, b] = stage.screen(x, y, z), d = document.createElement('div'); d.className = 'pop'; d.textContent = txt; d.style.cssText = `left:${a}px;top:${b}px;color:${col};${big ? 'font-size:40px' : ''}`; $('#pops').append(d); setTimeout(() => d.remove(), 900); };
function heard(e) {
  const quiet = mode === 'demo'; if (!quiet) snd.play(e.k, e); if (quiet) return;
  if (e.k === 'hit') pop(e.d, e.x, e.y + .8, e.z, e.s ? '#ffb52e' : '#fff');
  if (e.k === 'caught' || e.k === 'steal') pop(e.k === 'steal' ? 'Stolen!' : 'Caught!' + (m.b.heat > 1 ? ' ×' + m.b.heat : ''), e.x, e.y + 1, e.z, '#b8ffd8'); if (e.k === 'perfect') pop('Perfect!' + (m.b.heat > 1 ? ' ×' + m.b.heat : ''), e.x, e.y + 1, e.z, '#7dffb8');
  if (e.k === 'go') big('Throw!', .7); if (e.k === 'over') big(m.over?.time ? 'Time!' : 'Knockout!', 2.6);
  if (e.k === 'super' || e.k === 'team') { const p = m.p[e.i], P = POWERS[e.s], b = $('#band'); if (e.k === 'team' || !P.team) { b.querySelector('img').src = faces[p.id].face; b.querySelector('b').textContent = P.name; b.style.setProperty('--c', P.color); b.className = ''; void b.offsetWidth; b.className = 'on' + (p.team ? ' rt' : ''); } else pop(e.g ? 'Perfect!' : 'Shoot!', p.x, p.y + 5, p.z, P.color);
    if (e.k === 'team' && locals_.includes(p.team)) { $('#hint').hidden = false; $('#hint').textContent = 'Press throw as the ring closes to shoot'; hintT = 5; } }
  if (e.k === 'launch') pop('Blown away!', e.x, e.y + 3.4, e.z, '#ffb52e');
  if (e.k === 'chain') pop('Combo ×' + e.c, e.x, e.y, e.z, '#8dffb0'); if (e.k === 'late') pop('Too slow!', e.x, e.y + 1, e.z, '#ff8a6a');
  if (e.k === 'throw' && (e.o || e.c > 1)) pop((e.o === 1 ? 'One-touch!' : e.o ? 'Counter!' : 'Combo shot!') + (e.c > 1 ? ' ×' + e.c : ''), m.p[e.i].x, m.p[e.i].y + 5, m.p[e.i].z, '#ffd23f');
  if (e.k === 'link') pop('×' + e.c, e.x, e.y + 1.4, e.z, POWERS[m.b.sup]?.color || '#fff');
}
const clear = p => { edge[p] = {}; };
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.max(0, Math.min(.1, (now - prev) / 1000 || 0)); prev = now; if (!m) return;
  const inp = [read(0), people() === 2 ? read(1) : null]; let locals = [];
  if (mode === 'solo') locals = [{ team: 0, input: inp[0] }]; if (mode === 'two') locals = [{ team: 0, input: inp[0] }, { team: 1, input: inp[1] }]; if (mode === 'host') { locals = [{ team: 0, input: inp[0] }]; inp[1] = net.remote; } if (mode === 'guest') locals = [{ team: 1, input: inp[0] }];
  if (mode === 'guest') { sendInput(inp[0]); clear(0); m.glide(dt); for (const p of m.p) p.t += dt; }
  else if (!paused) {
    acc += dt; let n = 0; while (acc >= DT && n++ < 6) { acc -= DT; m.step(inp); if (!(m.freeze > 0) && !(m.start > 0)) { for (const k of [0, 1]) if (inp[k]) { inp[k] = { ...inp[k], a: 0, b: 0, j: 0, s: 0 }; clear(k); if (k && mode === 'host') Object.assign(net.remote, { a: 0, b: 0, j: 0, s: 0 }); } } } if (acc > .1) acc = 0;
    if (m.freeze > .25) for (const k of [0, 1]) { clear(k); if (k && mode === 'host') Object.assign(net.remote, { a: 0, b: 0, j: 0, s: 0 }); }   // presses during a cut-in don't count
    if (mode === 'host') sendState();
  }
  locals_ = locals.map(l => l.team); for (const e of stage.events()) heard(e); stage.draw(paused ? 0 : dt, locals);
  if (mode !== 'demo') {
    for (const l of locals) { const p = m.p[m.ctl[l.team]], r = p && m.b.st === 'held' && m.b.own === p.i && (m.remote ? p.ready : m.armed(p)); if (r && !wasReady[l.team]) snd.play('ready'); wasReady[l.team] = r; }
    for (const h of document.querySelectorAll('.hp')) { const p = m.p[h.dataset.i], k = p.hp / p.max, i = h.querySelector('i'); i.style.width = Math.ceil(k * Math.round(p.max / 7)) / Math.round(p.max / 7) * 100 + '%'; i.className = k < .3 ? 'lo' : k < .6 ? 'mid' : ''; h.className = 'hp' + (p.hp <= 0 ? ' ko' : '') + (locals.some(l => m.ctl[l.team] === p.i) ? ' on' : ''); }
    document.querySelectorAll('.tm').forEach((o, t) => { const v = m.mt[t], full = v >= 100, mine = locals_.includes(t); o.firstChild.style.width = v + '%'; const c = 'tm' + (full ? ' full' : v >= COST - .01 ? ' some' : ''), n = Math.floor((v + .01) / COST), tx = full && mine ? (coarse ? 'Team power!' : mode === 'two' ? (t ? 'Team power: I' : 'Team power: E') : 'Team power: E or I') : full ? 'Team power' : n ? n + (n > 1 ? ' powers ready' : ' power ready') : 'Energy'; if (o.className !== c) o.className = c; if (o.lastChild.textContent !== tx) o.lastChild.textContent = tx; });
    if (coarse) { const t = locals_[0], b = m.b; $('#teamB').hidden = !(m.mt[t] >= 100 && b.st === 'held' && b.team === t); }
    { const o = $('#shot'), h = m.b.st === 'held' && !m.over ? m.p[m.b.own] : null, l = m.remote ? m.b.lf ?? HOLD : m.left(), on = !!h && l < 3 && l > 0; if (o.hidden === on) o.hidden = !on; if (on) { const [x, y] = stage.screen(h.x, h.y + 6.2, h.z); o.style.left = x + 'px'; o.style.top = y + 'px'; const s = String(Math.ceil(l)); if (o.textContent !== s) { o.textContent = s; if (locals_.includes(h.team)) snd.play('tick'); } } }
    const s = Math.ceil(m.clock); $('#clock').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    if (bigT > 0 && (bigT -= dt) <= 0) $('#big').textContent = ''; if (hintT > 0 && (hintT -= dt) <= 0) $('#hint').hidden = true;
  }
  if (m.over && !ended) { m.overShown = (m.overShown || 0) + dt; if (m.overShown > 3.4) { ended = true; const f = onEnd; if (mode !== 'demo') hud(false); f?.(m.over.win); } }
}

// ---------- online versus: the host's browser runs the match, the guest sends button presses ----------
const net = { room: undefined, r: null, remote: { x: 0, z: 0, a: 0, b: 0, j: 0, s: 0, run: 0 }, seen: null, cnt: { a: 0, b: 0, j: 0, s: 0 }, mid: 0, off: [], heard: 0, turn: 0 };
const SITE = 'cicmetal.github.io/meteor-dodge', isTeam = t => typeof t === 'string' && Object.hasOwn(TEAM, t), invite = code => location.origin + location.pathname + '#' + code;
const WHY = { missing: 'No open match has that code. Check it with your friend.', blocked: "Found the match, but your two networks won't connect directly. Try another network, such as a phone hotspot.", offline: "Couldn't reach the service that connects players. Check your internet connection and try again." };
const me = r => r.peers().find(p => p.sameTab)?.peer, num = v => Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
function leaveNet() { net.turn++; net.off.forEach(f => f()); net.off = []; net.r?.leave().catch(() => { }); net.r = null; net.room?.presence({ host: null }).catch(() => { }); clearInterval(net.watch); net.over = null; }
async function lobby(code0 = '') {
  leaveNet(); let name = store.get('name', ''), team = store.get('pick', {}).a; if (!TEAM[team]) team = 'harbor';
  if (net.room === undefined) net.room = window.claude || (self !== top && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) ? null : direct;   // inside Claude, visitors with a public link can't be connected, so send them to the website
  if (!net.room) { show(`<section><h2>Online versus</h2><p>Online matches are played on the game's website. Open it, host a match and send your friend the invite link. Neither of you needs an account.</p><p><a href="https://${SITE}/" target="_blank" rel="noopener">${SITE}</a></p><div class="row"><button class="go" data-go="back">Back</button></div></section>`, { back: title }); return; }
  const D = net.room.direct, fresh = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
  const go = async (code, host) => {
    if (net.busy === net.turn) return; const turn = net.busy = net.turn; name = $('#nm').value.trim().slice(0, 16) || 'Player'; store.set('name', name); $('#msg').textContent = 'Connecting…'; let r;
    for (let i = 0; !r; i++) try { r = await net.room.join(D ? code : 'md-' + code.toLowerCase(), host); } catch (e) { if (turn !== net.turn) return; if (host && e?.kind === 'taken' && i < 4) { code = fresh(); continue; } net.busy = -1; $('#msg').textContent = WHY[e?.kind] || "Couldn't open that match. Try again."; return; }
    if (turn !== net.turn) { r.leave().catch(() => { }); return; }
    net.r = r; net.busy = -1; host ? waitHost(code, name, team) : waitGuest(code, name, team);
  };
  show(`<section class="lob"><h2>Online versus</h2><p>${D ? 'Host a match and send your friend the invite link, or type the code they gave you. The two browsers connect directly, so each can see the other\'s internet address.' : 'Your friend needs this page open too. Share it with them from the Share button on claude.ai.'}</p><div class="row" style="margin:0"><label>Your name <input id="nm" maxlength="16" value="${esc(name)}"></label></div>${teamGrid(team)}
    ${D ? '' : '<div><h3>Open matches</h3><div class="menu" id="list"></div></div>'}<div class="row" style="margin:0"><button class="go" data-go="host">Host a match</button><label>Code <input id="code" maxlength="4" size="5" autocapitalize="characters" autocomplete="off" value="${esc(code0)}"></label><button data-go="join">Join</button><button data-go="back">Back</button></div><p class="net" id="msg" role="status"></p></section>`,
    { back: title, host: () => go(fresh(), true), join: () => { const c = $('#code').value.trim(); if (/^[a-z]{4}$/i.test(c)) go(c.toUpperCase(), false); else $('#msg').textContent = 'Type the four-letter code from your friend.'; } });
  for (const b of ui.querySelectorAll('[data-team]')) b.onclick = () => { team = b.dataset.team; ui.querySelectorAll('[data-team]').forEach(o => o.setAttribute('aria-pressed', o === b)); };
  if (code0) { $('#msg').textContent = 'Your friend is waiting. Pick a team, then press Join.'; $('[data-go=join]').focus({ preventScroll: true }); }
  net.off.push(net.room.onPeers(({ peers }) => { const L = $('#list'); if (!L) return; const open = peers.filter(p => !p.sameTab && /^[A-Z]{4}$/.test(p.presence.host || '')); L.replaceChildren(...(open.length ? open.map(p => { const b = document.createElement('button'); b.textContent = `Join ${String(p.presence.name || 'Player').slice(0, 16)}`; b.onclick = () => go(p.presence.host, false); return b; }) : [document.createTextNode('None right now. Host one and your friend will see it here.')])); }, () => { const e = $('#msg'); if (e) e.textContent = 'The connection was lost. Go back and try again.'; }));
}
function gone() { if (mode === 'host' || mode === 'guest' || net.r) { hud(false); ended = true; leaveNet(); show(`<section style="width:min(100%,420px)"><h2>Your opponent left</h2><div class="row"><button class="go" data-go="ok">Back to online</button><button data-go="t">Main menu</button></div></section>`, { ok: () => { demo(); lobby(); }, t: title }); } }
function waitHost(code, name, team) {
  net.room.presence({ host: code, name }); net.r.presence({ h: 1, name, team }); let guest = null;
  show(`<section style="width:min(100%,460px)"><h2>Match code: ${code}</h2><p>${net.room.direct ? 'Send your friend this link, or tell them the code. Keep this page open.' : 'Waiting for your opponent. They can pick your match from the list or type this code.'}</p>${net.room.direct ? `<input id="inv" readonly aria-label="Invite link" value="${esc(invite(code))}">` : ''}<div class="row">${net.room.direct ? '<button class="go" data-go="copy">Copy invite link</button>' : ''}<button data-go="back">Cancel</button></div><p class="net" id="msg" role="status">${net.room.direct ? 'Waiting for your opponent…' : ''}</p></section>`,
    { back: () => lobby(), copy: async () => { const i = $('#inv'); i.select(); try { await navigator.clipboard.writeText(i.value); $('#msg').textContent = 'Link copied. Waiting for your opponent…'; } catch { $('#msg').textContent = 'Copy the selected link. Waiting for your opponent…'; } } });
  net.off.push(net.r.onPeers(({ peers, left }) => {
    if (guest && left.some(p => p.peer === guest)) return gone();
    const g = guest ? peers.find(p => p.peer === guest) : peers.find(p => !p.sameTab && p.presence.g && isTeam(p.presence.team)); if (!g) return;
    if (!guest) { guest = g.peer; net.room.presence({ host: null }); net.seen = null; if (document.hidden) { const t = document.title; document.title = 'Your opponent is here!'; document.addEventListener('visibilitychange', () => document.title = t, { once: true }); } startHost(name, team, g); }
    const i = g.presence.i; if (Array.isArray(i)) { const R = net.remote; R.x = num(i[0]); R.z = num(i[1]); R.run = i[2] ? 1 : 0; if (net.seen) ['a', 'b', 'j', 's'].forEach((k, n) => { if (i[3 + n] !== net.seen[n]) R[k] = 1; }); net.seen = i.slice(3, 7); }
  }, gone));
}
function startHost(name, team, g) {
  const id = Date.now(), t2 = g.presence.team, venue = [TEAM[team].venue, TEAM[t2].venue][Math.floor(Math.random() * 2)]; net.mid = id; net.guest = g.peer; net.meta = { teams: [team, t2], venue, guest: g.peer, m: id };
  Object.assign(net.remote, { x: 0, z: 0, a: 0, b: 0, j: 0, s: 0, run: 0 });
  begin('host', [squadOf(team), squadOf(t2)], venue, [.5, .5], w => show(`<section style="width:min(100%,460px)"><h2>${w ? 'You lost this one' : 'You win!'}</h2><div class="row"><button class="go" data-go="again">Rematch</button><button data-go="t">Leave</button></div></section>`, { again: () => { const p = net.r?.peers().find(p => p.peer === net.guest); p ? startHost(name, team, p) : gone(); }, t: title }));
}
let sent = 0; function sendState() { const n = performance.now(); if (n - sent < 32 || !net.r) return; sent = n; net.r.presence({ ...net.meta, s: m.pack() }).catch(() => { }); }
function sendInput(i) { for (const k of ['a', 'b', 'j', 's']) if (i[k]) net.cnt[k] = (net.cnt[k] + 1) % 1000; const v = [Math.round(i.x * 100) / 100, Math.round(i.z * 100) / 100, i.run, net.cnt.a, net.cnt.b, net.cnt.j, net.cnt.s], s = v.join(); if (s !== net.lastIn) { net.lastIn = s; net.r?.presence({ i: v }).catch(() => { }); } }
function waitGuest(code, name, team) {
  net.r.presence({ g: 1, name, team, i: [0, 0, 0, net.cnt.a, net.cnt.b, net.cnt.j, net.cnt.s] }); net.lastIn = ''; let host = null, cur = 0;
  show(`<section style="width:min(100%,460px)"><h2>Joining ${esc(code.toUpperCase())}</h2><p id="msg">${net.room.direct ? 'Connected. The match starts when your friend has the game in view.' : 'Looking for the host…'}</p><div class="row"><button data-go="back">Cancel</button></div></section>`, { back: () => lobby() });
  net.off.push(net.r.onPeers(({ peers, left }) => {
    if (host && left.some(p => p.peer === host)) return gone();
    const h = host ? peers.find(p => p.peer === host) : peers.find(p => !p.sameTab && p.presence.h); if (!h) return; const d = h.presence; if (!d.m || !Array.isArray(d.teams) || d.teams.length !== 2 || !d.teams.every(isTeam)) return;
    if (d.guest !== me(net.r)) { const e = $('#msg'); if (e && !host) e.textContent = 'That match is already full.'; return; }
    host = h.peer; net.heard = performance.now();
    if (cur !== d.m) { cur = d.m; mode = 'guest'; kits = kitsFor(...d.teams); m = Match.shell(d.teams.map(squadOf)); try { m.unpack(d.s); } catch { } for (const o of [...m.p, m.b]) if (o.nx !== undefined) Object.assign(o, { x: o.nx, y: o.ny, z: o.nz }); m.evN = 0; open(TEAMS.some(t => t.venue === d.venue) ? d.venue : 'school', w => show(`<section style="width:min(100%,460px)"><h2>${w ? 'You win!' : 'You lost this one'}</h2><p>Waiting for the host to start a rematch.</p><div class="row"><button data-go="t">Leave</button></div></section>`, { t: title })); }
    else if (d.s) try { m.unpack(d.s); } catch { }
  }, gone));
  net.watch = setInterval(() => { if (mode === 'guest' && !ended && performance.now() - net.heard > 2500) big('Waiting for host', 1); }, 1000);
}

// ---------- start ----------
Object.assign(snd.vol, store.get('vol', {}));
try {
  await load(n => { $('#lb').style.width = Math.min(96, n / 48000) + '%'; }); await document.fonts?.load("14px 'Press Start 2P'").catch(() => { }); faces = portraits(Object.keys(CHARS)); stage = new Stage($('#cv')); loadRest(); const ro = new ResizeObserver(() => stage.size()); ro.observe($('#game'));
  title(); const inv = /^#([a-z]{4})$/i.exec(location.hash)?.[1]; if (inv) { history.replaceState(null, '', location.pathname + location.search); lobby(inv.toUpperCase()); } requestAnimationFrame(frame); addEventListener('pointerdown', snd.wake, { once: true });
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.dbg = { get m() { return m; }, set mode(v) { mode = v; }, faces, stage, begin, squadOf, net, edge, touch, frame };
} catch (e) { console.error(e); show('<section><h2>The game couldn\'t start</h2><p>It needs a browser with WebGL turned on. Reload the page to try again.</p></section>'); }
