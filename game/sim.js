// The match itself: rules, physics, powers and computer players. It knows nothing about graphics,
// so the host of an online match runs it and sends out snapshots, and tests can run it at full speed.
import { CHARS, POWERS } from './data.js';
export const HW = 17.5, HD = 14, DT = 1 / 60, MATCH_TIME = 180, COST = 100 / 3, HOLD = 5, POSS = 14;   // COST: energy for one power. HOLD, POSS: seconds a player, and a team, may keep the ball
const G = 27, JUMP = 11.5, OX = 19, OZ = 15.5, HAND = 2.1, FEET = .9;   // HAND: how high throws fly. FEET: how far the legs tuck up in a jump
export const DASH_FROM = .36, DASH_TO = .8;           // seconds into a dash when the power is ready
export const STRONG = 1.08;                            // a power thrown by somebody this strong knocks its first victim off the court
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, hyp = Math.hypot;
const NOIN = { x: 0, z: 0, a: 0, b: 0, j: 0, s: 0, run: 0 };
export const powerReady = p => p.role === 'in' && !p.shot && (p.st === 'jump' ? Math.abs(p.vy) < 3.6 : p.st === 'dash' && p.t > DASH_FROM && p.t < DASH_TO);

/** Which of a player's two powers a throw would use right now: one belongs to the run, one to the jump. */
export const powerOf = p => CHARS[p.id][p.st === 'jump' ? 'jump' : 'run'];

export class Match {
  /** squads: two arrays of three character ids. human: which teams a person controls. level: 0..1 per team. */
  constructor(squads, human = [true, false], level = [.45, .45], rnd = Math.random) {
    this.rnd = rnd; this.human = human; this.level = level; this.t = 0; this.clock = MATCH_TIME; this.freeze = 0; this.ev = []; this.evN = 0;
    this.mt = [0, 0]; this.over = null; this.overT = 0; this.ctl = [0, 6]; this.last = [{ ...NOIN }, { ...NOIN }]; this.start = 1.6; this.stats = [{ catches: 0, supers: 0, kos: 0 }, { catches: 0, supers: 0, kos: 0 }];
    this.p = [];
    for (const team of [0, 1]) {
      const s = team ? 1 : -1;
      squads[team].forEach((id, i) => this.add(team, 'in', id, s * [9.2, 5.2, 13][i], (i - 1) * 9));
      [[-s * OX, 0], [-s * 9, -OZ], [-s * 9, OZ]].forEach(([x, z], i) => this.add(team, 'out', squads[team][i], x, z, i));
    }
    const first = rnd() < .5 ? 0 : 1;
    this.b = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, st: 'held', own: first * 6 + 1, team: first, tgt: -1, t: 0, sup: null, ph: 0, hits: [], hid: 0, decoy: [], mk: [], r: .3, last: first * 6 + 1, ch: [first * 6 + 1], combo: 0, poss: 0 };
    this.p[first * 6 + 1].hold = 0; this.ctl[first] = first * 6 + 1; this.b.x = this.p[first * 6 + 1].x;
  }
  add(team, role, id, x, z, edge = 0) {
    const c = CHARS[id];
    this.p.push({ i: this.p.length, team, role, id, edge, x, y: 0, z, hx: x, hz: z, vx: 0, vy: 0, vz: 0, f: team ? -1 : 1, fz: 0, st: 'idle', t: 0, hp: c.hp, max: c.hp, inv: 0, ice: 0, shot: 0, hold: 0, ctr: 0, buf: 0, stone: 0, ai: { wait: .5, plan: null }, spd: c.spd, pow: c.pow, cat: c.cat, fall: 0, off: 0 });
  }
  say(k, d = {}) { this.ev.push({ n: ++this.evN, k, ...d }); if (this.ev.length > 14) this.ev.shift(); }
  set(p, st) { p.st = st; p.t = 0; }
  foes(team) { return this.p.filter(q => q.team !== team && q.role === 'in' && q.st !== 'ko'); }
  alive(team) { return this.p.filter(q => q.team === team && q.role === 'in' && q.st !== 'ko'); }
  /** Energy: earned with passes to fresh team-mates, catches and hits. A player's power uses a third, the team power all of it. */
  charge(team, v) { const o = this.mt[team]; if (this.b.st === 'combo' && this.b.team === team) return; this.mt[team] = Math.min(100, o + v); if (o < 100 && this.mt[team] >= 100) this.say('full', { w: team }); }
  /** Would a throw right now be a power? */
  armed(p) { return powerReady(p) && this.mt[p.team] >= COST - .01; }
  /** Seconds until the ball has to go. */
  left() { const p = this.holder; return p ? Math.max(0, Math.min(HOLD - p.hold, POSS - this.b.poss)) : HOLD; }
  can(p) { return (p.st === 'idle' || p.st === 'dash') && !p.ice; }
  get holder() { return this.b.st === 'held' ? this.p[this.b.own] : null; }

  step(inputs) {
    if (this.start > 0) { this.start -= DT; if (this.start <= 0) this.say('go'); return; }
    if (this.freeze > 0) { this.freeze -= DT; return; }
    this.t += DT;
    if (!this.over) { this.clock -= DT; this.judge(); } else this.overT += DT;
    const intent = this.p.map(p => ({ ...NOIN }));
    for (const team of [0, 1]) {
      let c = this.p[this.ctl[team]];
      if (this.human[team] && !this.over) {
        let n = inputs[team] || NOIN;
        if (this.b.st === 'combo' && this.b.team === team) { if (n.a) this.call(n); n = { ...n, a: 0, b: 0 }; }
        else if (this.b.st === 'pass' && this.b.team === team && n.a) { this.b.vol = { x: n.x, z: n.z }; n = { ...n, a: 0 }; }
        else if (this.b.st === 'pass' && this.b.team === team && n.j) { this.b.oop = 1; n = { ...n, j: 0 }; }
        else if (n.s && this.holder?.team === team && this.mt[team] >= 100) { this.relay(this.holder); n = { ...n, a: 0, b: 0, s: 0 }; }
        if (c.st === 'ko' || c.off || (c.role === 'out' && this.b.own !== c.i && this.b.st !== 'pass')) c = this.nearest(team);
        if (n.s && !(this.holder && this.holder.team === team)) { const a = this.alive(team).filter(q => !q.off); if (a.length) c = a[(a.indexOf(c) + 1) % a.length]; }
        if (c) { this.ctl[team] = c.i; intent[c.i] = n; }
      }
      for (const p of this.p) if (p.team === team && !(this.human[team] && !this.over && p.i === this.ctl[team])) this.think(p, intent[p.i]);
    }
    if (this.freeze > 0) return;
    for (const p of this.p) this.move(p, intent[p.i]);
    this.ball();
  }
  nearest(team) {
    let best = null, d = 1e9;
    for (const p of this.alive(team)) { const e = hyp(p.x - this.b.x, p.z - this.b.z) + (p.st === 'idle' ? 0 : 5) + (p.off ? 99 : 0); if (e < d) { d = e; best = p; } }
    return best;
  }
  judge() {
    const a = this.alive(0).length, b = this.alive(1).length;
    if (a && b && this.clock > 0) return;
    const hp = t => this.p.reduce((s, p) => s + (p.team === t && p.role === 'in' ? Math.max(0, p.hp) / p.max : 0), 0);
    const w = !a ? 1 : !b ? 0 : hp(0) >= hp(1) ? 0 : 1;
    this.clock = Math.max(0, this.clock); this.over = { win: w, time: a && b ? 1 : 0 }; this.say('over', { w });
  }

  // ---- players ----
  move(p, n) {
    p.t += DT; p.inv = Math.max(0, p.inv - DT); p.ctr = Math.max(0, p.ctr - DT); p.buf = n.a ? .16 : Math.max(0, p.buf - DT);
    if (p.ice > 0) { p.ice -= DT; p.vx = p.vz = 0; if (p.ice <= 0) { p.ice = 0; p.stone = 0; p.inv = .6; this.say('thaw', { i: p.i }); } if (!p.y) return; }
    const b = this.b, has = b.st === 'held' && b.own === p.i;
    if (has) { p.hold += DT; if (this.left() <= 0 && !this.over) { this.late(p); return; } }
    const mag = hyp(n.x, n.z), ux = mag > .2 ? n.x / Math.max(1, mag) : 0, uz = mag > .2 ? n.z / Math.max(1, mag) : 0;
    const free = p.st === 'idle' || p.st === 'dash';
    if (free) {
      const sp = (p.st === 'dash' ? 14.8 : 9) * p.spd;
      p.vx = ux * sp; p.vz = uz * sp;
      if (ux) p.f = Math.sign(ux);
      if (mag > .2) p.fz = uz; else p.fz = 0;
      if (n.run && mag > .2) { if (p.st !== 'dash') { this.set(p, 'dash'); this.say('dash', { i: p.i }); } } else if (p.st === 'dash') this.set(p, 'idle');
      if (!mag) p.f = has || b.st !== 'held' ? (p.role === 'in' ? (p.team ? -1 : 1) : Math.sign(-p.x) || 1) : Math.sign(b.x - p.x) || p.f;
      if (n.j && (p.role === 'in' || has)) { p.vy = JUMP; p.y = .01; this.set(p, 'jump'); p.shot = 0; this.say('jump', { i: p.i }); }
      else if (n.a || p.buf > 0 && !has) { p.buf = 0; if (has) this.throwBall(p, n); else { p.vx = p.vz = 0; p.f = Math.sign(b.x - p.x) || p.f; this.set(p, 'catch'); } }
      else if (n.b) { if (has) this.pass(p, n); else if (p.role === 'in') { p.vx = p.vz = 0; this.set(p, 'duck'); } }
    } else if (p.st === 'jump') {
      p.vx += ux * 9 * DT; p.vz += uz * 9 * DT;
      if (ux && has) p.f = Math.sign(ux);
      if (n.a) { if (has) this.throwBall(p, n); else if (!p.shot) { this.set(p, 'jump'); p.shot = 2; p.t = 0; } }
      if (n.b && has) this.pass(p, n);
    } else if (p.st === 'catch') { p.vx = p.vz = 0; if (p.t > .4) this.set(p, 'idle'); }
    else if (p.st === 'got') { p.vx *= .85; p.vz *= .85; if (p.t > .12) this.set(p, 'idle'); }
    else if (p.st === 'duck') { p.vx = p.vz = 0; if (p.t > .5) this.set(p, 'idle'); }
    else if (p.st === 'throw') { p.vx *= .9; p.vz *= .9; if (p.t > .2) this.set(p, p.y > 0 ? 'jump' : 'idle'); if (p.y > 0) p.shot = 1; }
    else if (p.st === 'down') {
      p.vx *= .8; p.vz *= .8;
      if (p.hp <= 0) { if (p.t > .5) { this.set(p, 'ko'); this.say('ko', { i: p.i }); this.stats[1 - p.team].kos++; } }
      else if (p.off) { if (p.t > .6) this.leap(p); }
      else if (p.t > .5) { this.set(p, 'idle'); p.inv = .9; }
    } else if (p.st === 'ko') { p.vx = p.vz = 0; return; }
    if (p.y > 0 || p.vy > 0) {
      const hang = p.st === 'jump' && has && Math.abs(p.vy) < 3.6 ? .72 : 1;
      p.vy -= G * hang * DT; p.y += p.vy * DT;
      if (p.y <= 0) {
        p.y = 0; p.vy = 0;
        if (p.st === 'back') { p.off = 0; p.vx = p.vz = 0; p.inv = .9; this.set(p, 'idle'); this.say('land', { i: p.i }); }
        else if (p.st === 'launch') { p.vx *= .25; p.vz *= .25; if (p.fall) { p.hp = Math.max(0, p.hp - p.fall); this.say('hit', { i: p.i, d: p.fall, x: p.x, y: .4, z: p.z, s: 1 }); p.fall = 0; } this.set(p, 'down'); this.say('crash', { i: p.i, x: p.x, z: p.z }); }
        else if (p.st === 'fly') {
          if (p.fall) { p.hp = Math.max(0, p.hp - p.fall); this.say('hit', { i: p.i, d: p.fall, x: p.x, y: .4, z: p.z, s: 1 }); p.fall = 0; }
          this.set(p, 'down'); this.say('land', { i: p.i });
        } else if (p.st === 'jump' || p.st === 'throw') this.set(p, 'idle');
        p.shot = 0;
      }
    }
    p.x += p.vx * DT; p.z += p.vz * DT;
    if (p.role === 'in') { if (!p.off) this.fence(p); }
    else {                                              // outfielders slide along their own edge
      const s = p.team ? -1 : 1;
      if (p.edge === 0) { p.x = clamp(Math.abs(p.x), HW + .9, OX + .6) * s; p.z = clamp(p.z, -HD - 1, HD + 1); }
      else { p.x = clamp(p.x * s, .6, HW + .4) * s; const e = p.edge === 1 ? -1 : 1; p.z = clamp(p.z * e, HD + .9, OZ + .5) * e; }
    }
    for (const q of this.p) if (q.i > p.i && q.role === 'in' && p.role === 'in' && q.team === p.team && q.st !== 'ko' && !p.y && !q.y && !p.off && !q.off) {
      const dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz);
      if (d < 1.7) { const k = (1.7 - d) / 2, a = d > .01 ? dx / d : 1, c = d > .01 ? dz / d : 0; p.x -= a * k; p.z -= c * k; q.x += a * k; q.z += c * k; this.fence(p); this.fence(q); }
    }
  }

  /** Sends a player flying out of the court: over their own baseline, or over a sideline when hit from behind. */
  launch(q, vx, vz) {
    const s = q.team ? 1 : -1, behind = vx * s < -.15, e = Math.abs(vz) > .25 ? Math.sign(vz) : Math.sign(q.z) || 1;
    const x = behind ? s * clamp(q.x * s - 3, 2, HW - 2) : s * 22, z = behind ? e * 17 : clamp(q.z * .5 + vz * 4 - 2, -9, 4);
    q.off = 1; this.set(q, 'launch'); q.vy = 19; const T = (q.vy + Math.sqrt(q.vy * q.vy + 2 * G * q.y)) / G; q.vx = (x - q.x) / T; q.vz = (z - q.z) / T; q.f = -Math.sign(q.vx) || q.f;
    this.say('launch', { i: q.i, x: q.x, y: q.y + 1.4, z: q.z });
  }
  /** One big jump back into the court. */
  leap(p) { const s = p.team ? 1 : -1, x = s * clamp(p.x * s, 2, HW - 2), z = clamp(p.z, 2 - HD, HD - 2), vy = 12, T = 2 * vy / G; this.set(p, 'back'); p.y = .01; p.vy = vy; p.vx = (x - p.x) / T; p.vz = (z - p.z) / T; p.f = -s; this.say('jump', { i: p.i }); }

  /** Keeps a player inside their own half. */
  fence(p) { p.x = p.team ? clamp(p.x, .4, HW - .3) : clamp(p.x, .3 - HW, -.4); p.z = clamp(p.z, .3 - HD, HD - .3); }

  /** Kept the ball too long: it goes to the other side. */
  late(p) {
    this.say('late', { i: p.i, x: p.x, y: p.y + 3, z: p.z }); const F = this.foes(p.team).filter(q => this.can(q)).sort((u, v) => hyp(u.x - p.x, u.z - p.z) - hyp(v.x - p.x, v.z - p.z));
    if (p.y > 0) p.shot = 1; if (F[0]) this.give(F[0], 'grab'); else this.loose(p.team ? -9 : 9, 6, 0);
  }

  // ---- throwing ----
  aim(p, n) {
    const mag = hyp(n.x, n.z); let best = null, bs = 1e9;
    for (const q of this.foes(p.team)) {
      const dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz) || 1;
      let s = d * .12; if (mag > .2) s += (1 - (dx * n.x + dz * n.z) / d / mag) * 4;
      if (q.off) s += 50; else if (q.st === 'fly' || q.st === 'down') s += 1.2;
      if (s < bs) { bs = s; best = q; }
    }
    return best;
  }
  /** one: a one-touch shot straight from a pass. A shot right after a perfect catch is a counter. Both fly faster. */
  throwBall(p, n, one = 0) {
    const q = this.aim(p, n); if (!q) return;
    const b = this.b, sup = this.armed(p) ? powerOf(p) : null, dash = p.st === 'dash', air = p.y > .3;
    b.sy = undefined; this.set(p, 'throw'); p.hold = 0; if (air) { p.vy = Math.max(p.vy, 2.5); p.shot = 1; }
    p.f = Math.sign(q.x - p.x) || p.f;
    Object.assign(b, { st: 'live', own: p.i, last: p.i, team: p.team, tgt: q.i, t: 0, x: p.x + p.f * .5, y: p.y + 2.3, z: p.z, sup, ph: 0, mk: [], hits: [], hid: 0, decoy: [], r: .3, sx: p.x, sz: p.z, dropped: 0, blown: 0 });
    const P = sup && POWERS[sup], pw = p.pow * (p.role === 'out' ? 1.05 : 1), links = P ? 0 : Math.min(4, b.combo || 0); if (sup) this.mt[p.team] = Math.max(0, this.mt[p.team] - COST); if (one) this.charge(p.team, 4);
    b.dmg = (P ? P.dmg * 1.27 : dash || air ? 20.6 : 17.1) * pw * (sup && air ? 1.1 : 1);
    b.sp = P ? P.sp * (dash ? 1.1 : 1) * 1.6 : (dash ? 32 : air ? 30 : 27.2) * (.8 + .2 * p.pow);
    const ctr = p.ctr > 0 && !P, heat = Math.min(5, b.heat || 0); p.ctr = 0; b.sp *= (one || ctr ? 1.18 : 1) * (P ? 1 : 1 + .05 * heat); b.sp *= 1 + .06 * links; b.dmg *= (one || ctr ? 1.15 : 1) * (P ? 1 : 1 + .05 * heat) * (1 + .1 * links);
    if (P?.r) b.r = P.r;
    this.aimAt(q, sup ? 0 : q.st === 'dash' ? .3 : .8);
    if (sup === 'mirage') {
      b.lane = Math.floor(this.rnd() * 3); const others = this.foes(p.team).filter(o => o !== q);
      for (let k = 0; k < 2; k++) { const o = others[k], tx = o ? o.x : q.x, tz = o ? o.z : clamp(q.z + (k ? 2.6 : -2.6), -HD, HD), d = hyp(tx - b.x, tz - b.z) || 1; b.decoy.push({ x: b.x, y: b.y, z: b.z, vx: (tx - b.x) / d * b.sp, vy: (HAND - b.y) / d * b.sp, vz: (tz - b.z) / d * b.sp }); }
      if (others.length && b.lane) { const o = others[b.lane % others.length]; const d0 = b.decoy[b.lane % others.length]; [b.vx, d0.vx] = [d0.vx, b.vx]; [b.vz, d0.vz] = [d0.vz, b.vz]; [b.vy, d0.vy] = [d0.vy, b.vy]; b.tgt = o.i; }
    }
    if (sup === 'blackhole') { b.tx = (p.team ? -1 : 1) * 8.7; b.tz = clamp(q.z * .5, -6.3, 6.3); }
    if (sup) { this.freeze = .2; this.stats[p.team].supers++; this.say('super', { i: p.i, s: sup }); }
    else this.say('throw', { i: p.i, h: dash || air ? 1 : 0, o: one ? 1 : ctr ? 2 : 0, c: links });
    this.warn(this.p[b.tgt]);
  }
  /** lead: how much of the target's own run is taken into account. */
  aimAt(q, lead = 0) { const b = this.b, T = lead * hyp(q.x - b.x, q.z - b.z) / b.sp, s = q.team ? 1 : -1, dx = s * clamp((q.x + q.vx * T) * s, .4, HW - .3) - b.x, dz = clamp(q.z + q.vz * T, .3 - HD, HD - .3) - b.z, d = hyp(dx, dz) || 1; b.dx = dx / d; b.dz = dz / d; b.dist = d; b.gone = 0; b.vx = b.dx * b.sp; b.vz = b.dz * b.sp; b.vy = (HAND - b.y) / d * b.sp; }
  warn(q) {                                             // control and computer reactions follow the target
    if (this.human[q.team]) this.ctl[q.team] = q.i;
    const lv = this.level[q.team];
    for (const f of this.foes(1 - q.team)) {
      const s = this.b.sup, P = s && POWERS[s], k = (.12 + .42 * lv) * (this.p[this.b.last].role === 'out' ? .8 : 1) * f.cat * (s ? .5 : 1), r = this.rnd();
      f.ai.def = P?.nocatch ? (r < .22 + .5 * lv ? P.dodge : 'none') : r < k ? 'catch' : r < k + .16 + .24 * lv ? (P ? P.dodge : this.rnd() < .5 ? 'duck' : 'jump') : 'none';
      f.ai.late = .1 + this.rnd() * .1;
    }
  }
  /** Who a pass would go to: the direction held counts most, then somebody who hasn't touched the ball in this move. */
  mate(p, n) {
    const mag = hyp(n.x, n.z), b = this.b; let best = null, bs = 1e9;
    for (const q of this.p) if (q.team === p.team && q !== p && q.st !== 'ko' && !q.ice && !q.off && q.st !== 'fly' && q.st !== 'down') {
      const dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz) || 1;
      let s = d * .05 + (q.role === p.role ? 1.2 : 0) + (b.ch?.includes(q.i) ? 1.1 : 0); if (mag > .2) s += (1 - (dx * n.x + dz * n.z) / d / mag) * 4;
      if (s < bs) { bs = s; best = q; }
    }
    return best;
  }
  pass(p, n) {
    const b = this.b, best = this.mate(p, n); if (!best) return;
    const d = hyp(best.x - p.x, best.z - p.z);
    this.set(p, 'throw'); p.hold = 0; if (p.y > 0) p.shot = 1; p.f = Math.sign(best.x - p.x) || p.f;
    Object.assign(b, { st: 'pass', own: p.i, last: p.i, team: p.team, tgt: best.i, t: 0, T: .16 + d / 30, vol: null, oop: 0, x: p.x, y: p.y + 2.3, z: p.z, x0: p.x, y0: p.y + 2.3, z0: p.z, h: .4 + d * .07, sup: null, decoy: [], r: .3, hid: 0 });
    if (this.human[p.team]) this.ctl[p.team] = best.i;
    if (!this.human[p.team]) { const r = this.rnd(), l = this.level[p.team]; if (r < .12 + .35 * l) b.vol = { x: 0, z: 0 }; else if (r < .2 + .55 * l && best.role === 'in') b.oop = 1; }
    this.say('pass', { i: p.i });
  }

  // ---- the team power: the ball flies from player to player until somebody shoots ----
  relay(p) {
    const b = this.b, sup = 't_' + CHARS[this.p[p.team * 6].id].team; this.mt[p.team] = 0; p.hold = 0; this.stats[p.team].supers++;
    Object.assign(b, { st: 'combo', sup, own: p.i, last: p.i, team: p.team, t: 0, n: 0, call: null, want: 3 + Math.floor(this.rnd() * 4), decoy: [], mk: [], hits: [], hid: 0, ph: 0, r: .3, used: [p.i], y: p.y + 2.6 });
    this.freeze = .55; this.say('team', { i: p.i, s: sup }); this.link(p);
  }
  link(p) {
    const b = this.b, ok = this.p.filter(q => q.team === b.team && q !== p && q.st !== 'ko' && q.st !== 'fly' && q.st !== 'down' && !q.ice && !q.off); if (!ok.length) return this.finish(p);
    if (ok.every(q => b.used.includes(q.i))) b.used = [p.i];
    const fresh = ok.filter(q => !b.used.includes(q.i)), far = q => hyp(q.x - p.x, q.z - p.z) + this.rnd() * 9, q = (fresh.length ? fresh : ok).reduce((u, v) => far(v) > far(u) ? v : u);
    b.used.push(q.i); if (!p.y) { this.set(p, 'throw'); } p.f = Math.sign(q.x - p.x) || p.f;
    Object.assign(b, { last: p.i, own: p.i, tgt: q.i, t: 0, T: Math.max(.46, .74 - .045 * b.n), x0: b.x, y0: b.y, z0: b.z, h: 2.6 });
  }
  /** Somebody pressed throw. Early in a pass the last player shoots at once, later the receiver volleys it. */
  call(n) { const b = this.b, k = b.t / b.T; if (b.call) return; b.call = { x: n.x || 0, z: n.z || 0, good: k > .74 ? 1 : 0 }; if (k < .26 && b.n > 0) { b.call.good = k < .14 ? 1 : 0; this.finish(this.p[b.last]); } }
  finish(p) {
    const b = this.b, c = (b.sy = undefined, b.call) || { x: 0, z: 0 }, q = this.aim(p, c), P = POWERS[b.sup]; if (!q) return this.loose(0, 3, 0);
    this.set(p, 'throw'); p.t = .02; if (!p.y) { p.y = .5; p.vy = 5; } p.f = Math.sign(q.x - p.x) || p.f;
    Object.assign(b, { st: 'live', own: p.i, last: p.i, tgt: q.i, t: 0, ph: 0, gone: 0, hits: [], decoy: [], mk: [], x: p.x + p.f * .5, y: p.y + 2.4, z: p.z, r: P.r || .3, sp: P.sp * 1.6, dropped: 0, blown: 0, call: null, dmg: P.dmg * (1 + .07 * Math.min(7, b.n)) * (c.good ? 1.15 : 1) });
    this.aimAt(q); this.freeze = .24; this.say('super', { i: p.i, s: b.sup, c: b.n, g: c.good ? 1 : 0 }); this.warn(q);
  }

  // ---- ball ----
  give(p, how) {
    const b = this.b; if (b.st === 'pass' && b.team === p.team) { if (!b.ch.includes(p.i)) { b.ch.push(p.i); b.combo++; this.charge(p.team, 6); this.say('chain', { i: p.i, c: b.combo, x: p.x, y: p.y + 4, z: p.z }); } } else { b.ch = [p.i]; b.combo = 0; b.poss = 0; }
    Object.assign(b, { st: 'held', own: p.i, last: p.i, team: p.team, tgt: -1, t: 0, sup: null, decoy: [], mk: [], r: .3, hid: 0, ph: 0, vx: 0, vy: 0, vz: 0 });
    p.hold = 0; p.ai.plan = null; p.ai.wait = .16 + this.rnd() * .42 * (1.3 - this.level[p.team]);
    if (this.human[p.team]) this.ctl[p.team] = p.i;
    if (how) this.say(how, { i: p.i, x: p.x, y: p.y + 1.6, z: p.z });
  }
  loose(vx, vy, vz) { Object.assign(this.b, { st: 'loose', heat: 0, sy: undefined, vx, vy, vz, sup: null, ghost: 0, under: 0, ph: 0, decoy: [], mk: [], r: .3, hid: 0, t: 0, tgt: -1 }); this.b.y = Math.max(this.b.y, .35); for (const t of [0, 1]) if (this.human[t]) { const c = this.p[this.ctl[t]]; if (c.role === 'out' || c.st === 'ko') { const q = this.nearest(t); if (q) this.ctl[t] = q.i; } } }
  hurt(q, dmg, o = {}) {
    const b = this.b; q.hp = Math.max(0, q.hp - Math.round(dmg)); b.hits.push(q.i);
    const L = hyp(b.vx, b.vz) || 1, k = o.k ?? (b.sup ? POWERS[b.sup].push || 9 : 5.5); if (!b.sup || !POWERS[b.sup].team) this.charge(b.team, b.sup ? 0 : 5 + dmg * .15); this.charge(q.team, 3);
    this.set(q, 'fly'); q.y = Math.max(q.y, .02); q.vx = (o.vx ?? b.vx / L) * k; q.vz = (o.vz ?? b.vz / L) * k; q.vy = o.vy ?? (b.sup ? 7.5 : 5.5); q.f = -Math.sign(q.vx) || q.f; q.hold = 0;
    if (q.ice) q.ice = q.stone = 0;
    const far = b.sup && !b.blown && this.p[b.last].pow >= STRONG && k; if (far) { b.blown = 1; this.launch(q, o.vx ?? b.vx / L, o.vz ?? b.vz / L); }
    this.say('hit', { i: q.i, d: Math.round(dmg), x: q.x, y: q.y + 1.4, z: q.z, s: b.sup ? 1 : 0 }); this.freeze = far ? .2 : b.sup ? .13 : .085;
  }
  open(q) { return !q.off && q.st !== 'ko' && q.st !== 'fly' && q.st !== 'down' && !q.inv; }
  catching(q) {
    const sup = this.b.sup; if (sup && POWERS[sup].nocatch) return 0;
    const live = q.st === 'catch' || (q.st === 'jump' && q.shot === 2); if (!live) return 0;
    const w = (sup ? .27 : .4) * (this.p[this.b.last].role === 'out' ? .85 : 1) * (.75 + .25 * q.cat) + (this.lag?.[q.team] || 0);
    return q.t <= w ? (q.t < .12 || sup ? 2 : 1) : 0;
  }
  /** Bodies are as tall as they are drawn. Hands reach further than the body, so a well-timed catch isn't lost by a hair. */
  touch(x, y, z, r, q) { const top = q.st === 'duck' ? 1.6 : 3.7, up = q.y > 0 ? FEET : 0, arm = this.catching(q) ? .6 : 0; return hyp(x - q.x, z - q.z) < r + .62 + arm && y + r > q.y + up && y - r < q.y + top; }
  /** Area powers: hits everyone within R of a point and lower than top. */
  burst(R, top, dmg, o = {}) { const b = this.b; let any = 0; for (const q of this.foes(b.team)) { const dx = q.x - b.x, dz = q.z - b.z, d = hyp(dx, dz); if (d < R && q.y < top && this.open(q)) { this.hurt(q, dmg, { vx: d ? dx / d : 0, vz: d ? dz / d : 0, k: 5, vy: 9, ...o }); any = 1; } } return any; }
  ball() {
    const b = this.b; b.t += DT; if (b.st === 'held' || b.st === 'pass') b.poss += DT;
    if (b.st === 'held') { const p = this.p[b.own]; if (p.st === 'fly' || p.off || p.st === 'ko' || p.ice) return this.loose(p.vx * .3, 4, 0); b.x = p.x + p.f * .42; b.y = p.y + (p.st === 'jump' ? 2.6 : 1.5); b.z = p.z + .12; b.vx = b.vy = b.vz = 0; return; }
    if (b.st === 'combo') {
      const q = this.p[b.tgt], k = Math.min(1, b.t / b.T), ty = q.y + 2.5; b.x = b.x0 + (q.x - b.x0) * k; b.z = b.z0 + (q.z - b.z0) * k; b.y = b.y0 + (ty - b.y0) * k + Math.sin(k * Math.PI) * b.h; b.vx = q.x - b.x0; b.vz = q.z - b.z0;
      if (!q.y && b.T - b.t < .3 && (q.st === 'idle' || q.st === 'dash' || q.st === 'throw' || q.st === 'catch' || q.st === 'got' || q.st === 'duck')) { this.set(q, 'jump'); q.vy = JUMP * .85; q.y = .01; q.shot = 1; q.f = Math.sign(b.x0 - q.x) || q.f; }
      if (!this.human[b.team] && b.n >= b.want && !b.call) b.call = { x: 0, z: 0, good: this.rnd() < .3 + .5 * this.level[b.team] ? 1 : 0 };
      if (k >= 1) { b.n++; this.say('link', { i: q.i, x: b.x, y: b.y, z: b.z, c: b.n }); if (b.call || b.n >= 8) return this.finish(q); this.link(q); }
      return;
    }
    if (b.st === 'pass') {
      const q = this.p[b.tgt], k = Math.min(1, b.t / b.T); b.px = b.x;
      if (b.oop && !b.vol && !q.y && b.T - b.t < .3 && (this.can(q) || q.st === 'got' || q.st === 'throw')) { this.set(q, 'jump'); q.vy = JUMP; q.y = .01; q.shot = 0; q.f = q.team ? -1 : 1; this.say('jump', { i: q.i }); }   // alley-oop
      b.x = b.x0 + (q.x - b.x0) * k; b.z = b.z0 + (q.z - b.z0) * k; b.y = b.y0 + (q.y + 2.1 - b.y0) * k + Math.sin(k * Math.PI) * b.h; b.vx = q.x - b.x0; b.vz = q.z - b.z0;
      for (const f of this.foes(b.team)) if (this.catching(f) && hyp(f.x - b.x, f.z - b.z) < 1.25 && b.y < f.y + 4) { this.set(f, f.y ? 'jump' : 'got'); this.stats[f.team].catches++; this.charge(f.team, 13); return this.give(f, 'steal'); }
      if (k >= 1) { if (q.off || q.st === 'fly' || q.st === 'down' || q.st === 'ko' || q.ice) this.loose(0, 3, 0); else { const v = b.vol, up = q.st === 'jump' && b.oop; this.give(q, v ? null : 'grab'); if (up) q.ai.wait = .04; if (v) { if (q.st !== 'jump') this.set(q, 'idle'); this.throwBall(q, v, 1); } } }
      return;
    }
    if (b.st === 'loose') return this.roll();
    const P = b.sup ? POWERS[b.sup] : null;
    if (P) { if (this.fly(P)) return; }
    else { const q = this.p[b.tgt]; if ((b.gone || 0) < b.dist * .75 && q && this.open(q)) { const T = Math.max(0, b.dist - (b.gone || 0)) / b.sp * (q.st === 'dash' ? .3 : .8); this.bend(b, q.x + q.vx * T, q.z + q.vz * T, .85); } b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT; }
    b.gone = (b.gone || 0) + hyp(b.vx, b.vz) * DT;
    if (b.st !== 'live') return;
    if (!P && b.gone > b.dist) { if (!b.dropped) { b.dropped = 1; b.vy = 0; } b.vy -= 7 * DT; }
    if (!b.ghost) for (const q of this.foes(b.team)) {
      if (b.hits.includes(q.i) || !this.open(q)) continue;
      if (!this.touch(b.x, b.y, b.z, b.r, q)) continue;
      const c = this.catching(q);
      if (c) {
        return this.snag(q, c);
      }
      if (P?.chill) { this.hurt(q, b.dmg, { k: 0, vy: 0 }); this.chill(q, 2.2); }
      else if (b.sup === 'petrify') { this.hurt(q, b.dmg, { k: 0, vy: 0 }); this.chill(q, 2.3, 1); }
      else if (b.sup === 'twister') { this.hurt(q, b.dmg, { k: 1.5, vy: 14 }); q.fall = 9; }
      else if (b.sup === 'freeze') {
        this.hurt(q, b.dmg, { k: 0, vy: 0 }); this.chill(q, 2.4);
        for (const o of this.foes(b.team)) if (o !== q && hyp(o.x - q.x, o.z - q.z) < 2.3 && this.open(o)) this.chill(o, 1.6);
      } else this.hurt(q, b.dmg);
      if (P?.bounce) {
        const next = this.foes(b.team).filter(o => !b.hits.includes(o.i)).sort((u, v) => hyp(u.x - b.x, u.z - b.z) - hyp(v.x - b.x, v.z - b.z))[0];
        if (next && b.hits.length < 3) { b.tgt = next.i; this.aimAt(next); this.say('ping', { x: b.x, y: b.y, z: b.z }); if (this.human[next.team]) this.ctl[next.team] = next.i; return; }
      }
      if (!P?.pierce) return this.loose(-b.vx * .12, 7, -b.vz * .12);
    }
    for (const q of this.p) if (q.team === b.team && q.role === 'out' && b.gone > b.dist && b.sup !== 'boomerang' && q.i !== b.last && this.can(q) && hyp(q.x - b.x, q.z - b.z) < 1.8 && b.y < 4.5) { this.charge(q.team, 3); return this.give(q, 'grab'); }
    if (b.y < b.r * .8 && !b.under) { b.y = .3; return this.loose(b.vx * .35, 3.5, b.vz * .35); }
    if (Math.abs(b.x) > 21 || Math.abs(b.z) > 17.1 || b.t > 6) { b.x = clamp(b.x, -20.8, 20.8); b.z = clamp(b.z, -16.9, 16.9); this.loose(-b.vx * .2, 4, -b.vz * .2); }
  }
  snag(q, c) {
    const b = this.b, s = b.sup; q.vx = b.vx * .2; q.vz = b.vz * .2; this.set(q, q.y > 0 ? 'jump' : 'got'); q.shot = 0; q.f = -Math.sign(b.vx) || q.f; this.stats[q.team].catches++; this.charge(q.team, c > 1 ? 19 : 13); b.heat = Math.min(9, (b.heat || 0) + 1);
    this.give(q, c > 1 ? 'perfect' : 'caught'); if (c > 1) q.ctr = 1.3; this.freeze = s ? .2 : .06; return true;
  }
  /** Turns a flying thing towards a point by at most r radians a second. */
  bend(o, tx, tz, r) { const a = Math.atan2(o.vz, o.vx), s = hyp(o.vx, o.vz); let d = Math.atan2(tz - o.z, tx - o.x) - a; d = Math.atan2(Math.sin(d), Math.cos(d)); const n = a + clamp(d, -r * DT, r * DT); o.vx = Math.cos(n) * s; o.vz = Math.sin(n) * s; }
  chill(q, t, stone = 0) { q.stone = stone; q.ice = t; this.set(q, 'idle'); q.vx = q.vz = q.vy = 0; q.y = 0; this.say(stone ? 'stone' : 'ice', { i: q.i }); if (q.hp <= 0) { q.ice = 0; this.set(q, 'down'); } }
  /** Moves the ball for each power. Returns true once the power has finished by itself. */
  fly(P) {
    const b = this.b, q = this.p[b.tgt], go = () => { b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT; }, prog = clamp((b.gone || 0) / b.dist, 0, 2);
    const side = (off) => { const d = (b.gone || 0); b.x = b.sx0 + b.dx * d - b.dz * off; b.z = b.sz0 + b.dz * d + b.dx * off; b.y = HAND; };
    if (b.t <= DT * 1.5) { b.sx0 = b.x; b.sz0 = b.z; b.ghost = 0; b.under = 0; }
    const steer = (r, tx = q.x, tz = q.z) => { const a = Math.atan2(b.vz, b.vx); let d = Math.atan2(tz - b.z, tx - b.x) - a; d = Math.atan2(Math.sin(d), Math.cos(d)); const n = a + clamp(d, -r * DT, r * DT); b.vx = Math.cos(n) * b.sp; b.vz = Math.sin(n) * b.sp; };
    if (P.kind) return this.special(P, q, go, prog);
    switch (b.sup) {
      case 'giant': b.y = Math.max(1.3, b.y - 2 * DT); b.x += b.vx * DT; b.z += b.vz * DT; break;
      case 'zigzag': { const w = prog < 1 ? Math.min(1, (1 - prog) * 3) : 0, s = ((b.gone || 0) / 2.4) % 2; side((s < 1 ? s * 2 - 1 : 3 - s * 2) * 1.9 * w); break; }
      case 'curve': side(prog < 1 ? Math.sin(prog * Math.PI) * 3.6 * (b.last % 2 ? 1 : -1) : 0); break;
      case 'skip': side(0); b.y = .38 + Math.abs(Math.sin(prog * Math.PI * 3)) * 2.2; break;
      case 'mirage': go(); if (b.gone > b.dist) b.vy = -1.5; for (const d of b.decoy) { d.x += d.vx * DT; d.y = Math.max(.9, d.y + d.vy * DT); d.z += d.vz * DT; } if (b.t > 1.1) b.decoy = []; break;
      case 'vanish': go(); if (b.gone > b.dist) b.vy = -1.5; b.hid = prog > .22 && prog < .82 ? 1 : 0; break;
      case 'twister': steer(1.3); b.y = 1; b.x += b.vx * DT; b.z += b.vz * DT; break;
      case 'homing': b.sp = Math.min(19, b.sp + 4.6 * DT); if (b.t < 2.6) { steer(b.t < 2 ? 3.1 : .6); b.y += (HAND - b.y) * .1; b.gone = 0; b.dist = 1; } b.x += b.vx * DT; b.z += b.vz * DT; if (b.t > 2.6) b.y -= 1.2 * DT; break;
      case 'stopgo':
        if (b.ph === 0) { go(); if (prog > .5) { b.ph = 1; b.wait = .35 + this.rnd() * .8; this.say('stop', { x: b.x, y: b.y, z: b.z }); } }
        else if (b.ph === 1) { b.vx = b.vz = b.vy = 0; b.wait -= DT; if (b.wait <= 0) { b.ph = 2; b.sp = 31; const f = this.foes(b.team), n = f[Math.floor(this.rnd() * f.length)] || q; b.tgt = n.i; this.aimAt(n); this.say('ping', { x: b.x, y: b.y, z: b.z }); if (this.human[n.team]) this.ctl[n.team] = n.i; } }
        else { go(); if (b.gone > b.dist) b.vy = -1.5; } break;
      case 'warp':
        if (b.ph === 0) { go(); if (b.t > .28) { b.ph = 1; b.hid = 2; b.ghost = 1; b.wait = .5; this.say('warp', { x: b.x, y: b.y, z: b.z }); const s = [[1, 0], [0, 1], [0, -1]][Math.floor(this.rnd() * 3)]; b.wx = s[0] * (b.team ? -1 : 1) * 3.2; b.wz = s[1] * 3.2; b.vx = b.vz = b.vy = 0; } }
        else if (b.ph === 1) { b.wait -= DT; if (b.wait < .3 && !b.said) { b.said = 1; b.x = q.x + b.wx; b.z = q.z + b.wz; b.y = HAND; this.say('warp', { x: b.x, y: b.y, z: b.z }); } if (b.wait <= 0) { b.ph = 2; b.hid = 0; b.ghost = 0; b.said = 0; this.aimAt(q); } }
        else { go(); if (b.gone > b.dist) b.vy = -1.5; } break;
      case 'burrow':
        b.under = 1; b.ghost = 1;
        if (b.ph === 0) { go(); b.y -= 4.5 * DT; if (b.y < .1) { b.ph = 1; b.hid = 1; b.y = 0; this.say('dig', { x: b.x, y: 0, z: b.z }); b.wait = 2.2; } }
        else if (b.ph === 1) { b.y = 0; b.wait -= DT; steer(20); b.x += b.vx * DT; b.z += b.vz * DT; if (hyp(q.x - b.x, q.z - b.z) < .35 || b.wait < 0) { b.ph = 2; b.wait = .3; b.vx = b.vz = 0; this.say('rumble', { x: b.x, y: 0, z: b.z }); } }
        else { b.wait -= DT; if (b.wait <= 0) { this.say('boom', { x: b.x, y: .3, z: b.z, r: 1.2 }); this.burst(1.25, 1.3, b.dmg, { k: 2, vy: 11 }); b.under = 0; b.ghost = 0; this.loose(0, 9, 0); return true; } } break;
      case 'boomerang': {
        const home = this.p[b.last]; b.y += (HAND - .2 - b.y) * .1;
        if (b.ph === 0) { b.x += b.vx * DT; b.z += b.vz * DT; if (b.gone > b.dist + 2.6) { b.ph = 1; b.hits = []; this.say('ping', { x: b.x, y: b.y, z: b.z }); } }
        else { steer(9, home.x, home.z); b.x += b.vx * DT; b.z += b.vz * DT; if (hyp(home.x - b.x, home.z - b.z) < .8) { if (this.can(home)) { this.set(home, 'got'); this.give(home, 'grab'); } else this.loose(0, 4, 0); return true; } if (b.t > 4) { this.loose(0, 4, 0); return true; } } break; }
      default: go(); if (b.gone > b.dist) b.vy = -1.5;
    }
    return false;
  }
  /** Several balls at once: each is moved here, and each can hit or be caught. Returns true when none is left. */
  volley(P, q, move) {
    const b = this.b;
    for (const s of b.decoy) {
      if (s.w > 0) { s.w -= DT; continue; } s.t = (s.t || 0) + DT; move(s); if (s.t > 2.6 || Math.abs(s.x) > 21 || Math.abs(s.z) > 17.1) s.end = 1;
      if (!s.end) for (const f of this.foes(b.team)) if (this.open(f) && this.touch(s.x, s.y, s.z, .34, f)) {
        const c = this.catching(f); if (c) { Object.assign(b, { x: s.x, y: s.y, z: s.z, vx: s.vx, vz: s.vz }); return this.snag(f, c); }
        const L = hyp(s.vx, s.vz) || 1; b.x = s.x; b.z = s.z; b.y = s.y; this.hurt(f, b.dmg, { vx: s.vx / L, vz: s.vz / L }); s.end = 1; break;
      }
    }
    const left = b.decoy.filter(s => !s.end); if (left.length) { b.decoy = left; b.x = left[0].x; b.y = left[0].y; b.z = left[0].z; return false; }
    b.x = clamp(b.x, -20, 20); b.z = clamp(b.z, -16, 16); this.loose(-b.vx * .1, 6, 0); return true;
  }
  special(P, q, go, prog) {
    const b = this.b, F = this.foes(b.team), pick = i => F[(F.indexOf(q) + i + F.length) % F.length] || q, first = b.t <= DT * 1.5;
    switch (P.kind) {
      case 'accel': { const v = 1 + 2 * DT, max = Math.hypot(b.vx, b.vz) < 50 ? v : 1; b.vx *= max; b.vz *= max; if (prog < .65) this.bend(b, q.x, q.z, 1.1); b.x += b.vx * DT; b.z += b.vz * DT; b.y += (HAND - b.y) * .08; return false; }
      case 'dive': { if (prog < .8) this.bend(b, q.x, q.z, 1.2); b.x += b.vx * DT; b.z += b.vz * DT; const y0 = b.sy ??= b.y; b.y = prog < .5 ? y0 + (6.5 - y0) * Math.sin(prog * Math.PI) : prog < 1 ? HAND + (6.5 - HAND) * (1 - ((prog - .5) * 2) ** 1.5) : b.y - 11 * DT; return false; }
      case 'roll': b.under = 1; b.y = Math.max(.36, b.y - 9 * DT); b.x += b.vx * DT; b.z += b.vz * DT; if (prog < .6) this.bend(b, q.x, q.z, .6); return false;
      case 'blink': { const s = b.t % .26, off = s > .13 && prog < .82; b.hid = off ? 2 : 0; b.ghost = off ? 1 : 0; const k = off ? 2.2 : 1; b.x += b.vx * k * DT; b.z += b.vz * k * DT; b.y += (HAND - b.y) * .1; if (off) b.gone += hyp(b.vx, b.vz) * 1.2 * DT; else if (prog < .8) this.bend(b, q.x, q.z, 1.4); return false; }
      case 'surf': b.under = 1; if (prog < .7) this.bend(b, q.x, q.z, .6); b.x += b.vx * DT; b.z += b.vz * DT; b.y = 2 + 1.65 * Math.sin(b.t * 10); return false;
      case 'pull': { b.under = 1; if (b.t < 2.2) this.bend(b, q.x, q.z, 1.2); b.x += b.vx * DT; b.z += b.vz * DT; b.y += (HAND - b.y) * .1; for (const f of F) if (this.open(f) && f.st !== 'dash') { const x = b.x - f.x, z = b.z - f.z, d = hyp(x, z) || 1; if (d < 7) { f.x += x / d * 3.4 * DT; f.z += z / d * 3.4 * DT; this.fence(f); } } return false; }
      case 'unseen': if (prog < .75) this.bend(b, q.x, q.z, 1.2); b.hid = b.t > .12 ? 1 : 0; go(); if (prog > 1) b.vy = -1.5; return false;
      case 'switch': if (b.ph === 0 && prog > .5) { b.ph = 1; const f = pick(1); this.say('ping', { x: b.x, y: b.y, z: b.z }); b.tgt = f.i; this.aimAt(f); this.warn(f); } go(); if (b.ph && b.gone > b.dist) b.vy = -1.5; return false;
      case 'bank': if (first) { const e = (b.z > 0 && Math.abs(b.z) > HD ? -1 : b.z < 0 && Math.abs(b.z) > HD ? 1 : this.rnd() < .5 ? 1 : -1) * (HD + .8), a = Math.abs(e - b.z), c = Math.abs(e - q.z), x = b.x + (q.x - b.x) * a / (a + c || 1), d = hyp(x - b.x, e - b.z) || 1; b.vx = (x - b.x) / d * b.sp; b.vz = (e - b.z) / d * b.sp; b.vy = 0; b.dist = 99; b.dx = b.vx / b.sp; b.dz = b.vz / b.sp; }
        go(); b.y += (HAND - b.y) * .08; if (b.ph === 0 && Math.abs(b.z) > HD + .7 && b.vz * b.z > 0) { b.ph = 1; this.aimAt(q); b.vx *= 1.15; b.vz *= 1.15; this.say('ping', { x: b.x, y: b.y, z: b.z }); } if (b.ph && b.gone > b.dist) b.vy = -1.5; return false;
      case 'behind':
        if (b.ph === 0) { b.x += b.vx * DT; b.z += b.vz * DT; if (prog < .7) this.bend(b, q.x, q.z, 1); b.y += (5.6 - b.y) * .09; if ((b.gone || 0) > b.dist + 4.2 || Math.abs(b.x) > HW + 1.5) { b.ph = 1; b.wait = .22; b.vx = b.vz = 0; this.say('stop', { x: b.x, y: b.y, z: b.z }); } return false; }
        if (b.ph === 1) { b.gone = 0; if ((b.wait -= DT) <= 0) { b.ph = 2; b.sp *= 1.15; this.aimAt(q); this.warn(q); } return false; }
        go(); if (b.gone > b.dist) b.vy = -1.5; return false;
      case 'charge': if (b.ph === 0) { b.ghost = 1; b.gone = 0; b.vx = b.vz = 0; b.y += (2.6 - b.y) * .15; if (b.t > .42) { b.ph = 1; b.ghost = 0; this.aimAt(q); this.say('ping', { x: b.x, y: b.y, z: b.z }); } return false; } go(); if (b.gone > b.dist) b.vy = -1.5; return false;
      case 'lob': { b.under = 1; b.gone = 0; if (first) { b.y0 = b.y; b.tx = q.x; b.tz = q.z; b.T = 1.15; } const k = b.t / b.T; if (k < .5) { b.tx = q.x; b.tz = q.z; } b.x = b.sx + (b.tx - b.sx) * k; b.z = b.sz + (b.tz - b.sz) * k; b.y = b.y0 + (.4 - b.y0) * k + Math.sin(Math.min(1, k) * Math.PI) * 9; b.mk = [{ x: b.tx, z: b.tz, r: 1, w: Math.max(.01, b.T - b.t) }]; if (k >= 1) { b.y = .4; this.loose(b.dx * 3, 7, b.dz * 3); return true; } return false; }
      case 'drop': b.under = 1; b.gone = 0;
        if (b.ph === 0) { b.ghost = 1; b.y += 34 * DT; b.x += b.vx * .25 * DT; b.z += b.vz * .25 * DT; if (b.y > 14) { b.ph = 1; b.hid = 1; b.wait = P.wait; } return false; }
        if (b.ph === 1) { b.y = 14; if (b.wait > .4) { b.x += (q.x - b.x) * .14; b.z += (q.z - b.z) * .14; } b.mk = [{ x: b.x, z: b.z, r: 1.1, w: b.wait + .3 }]; if ((b.wait -= DT) <= 0) { b.ph = 2; b.hid = 0; b.ghost = 0; } return false; }
        b.vx = b.vz = 0; b.y -= 36 * DT; if (b.y < .4) { b.y = .4; this.loose(0, 8, 0); return true; } return false;
      case 'split': if (b.ph === 0) { go(); if (prog > .55) { b.ph = 1; b.hid = 2; b.ghost = 1; const a0 = Math.atan2(q.z - b.z, q.x - b.x); b.decoy = Array.from({ length: P.n }, (_, i) => { const a = a0 + (i - (P.n - 1) / 2) * .3; return { x: b.x, y: b.y, z: b.z, vx: Math.cos(a) * b.sp, vz: Math.sin(a) * b.sp }; }); this.say('ping', { x: b.x, y: b.y, z: b.z }); } return false; }
        b.gone = 0; return this.volley(P, q, s => { s.x += s.vx * DT; s.z += s.vz * DT; s.y += (HAND - s.y) * .1; });
      case 'serpent': { if (first) { b.cx = b.x; b.cz = b.z; b.y = 1.9; } const o = { x: b.cx, z: b.cz, vx: b.vx, vz: b.vz }, near = F.filter(f => !b.hits.includes(f.i))[0]; if (near && b.t < 1.6) this.bend(o, near.x, near.z, 2.8); b.vx = o.vx; b.vz = o.vz; b.cx += b.vx * DT; b.cz += b.vz * DT; const L = hyp(b.vx, b.vz), w = Math.sin(b.t * 9) * 1.7 * Math.min(1, b.t * 3) * (near ? Math.min(1, hyp(near.x - b.cx, near.z - b.cz) / 6) : 1); b.dx = b.vx / L; b.dz = b.vz / L; b.x = b.cx - b.dz * w; b.z = b.cz + b.dx * w; b.y = 1.9 + Math.cos(b.t * 9) * .4; return false; }
      case 'spiral': {
        if (b.ph === 0) { go(); if (b.dist - (b.gone || 0) < 4.6) { b.ph = 1; b.wait = 0; b.an = Math.atan2(b.z - q.z, b.x - q.x); this.say('ping', { x: b.x, y: b.y, z: b.z }); } return false; }
        b.wait += DT; const R = 4.6 * (1 - b.wait / 1.15), a = b.an + b.wait * 9.5, x = q.x + Math.cos(a) * Math.max(0, R), z = q.z + Math.sin(a) * Math.max(0, R); b.vx = (x - b.x) / DT * .4; b.vz = (z - b.z) / DT * .4; b.x = x; b.z = z; b.y = HAND; if (b.wait > 1.3) { this.loose(0, 5, 0); return true; } return false; }
      default: {                                      // fan, lances, moons, echo
        b.ghost = 1; b.gone = 0;
        if (first) {
          b.hid = 2; const base = Math.atan2(b.dz, b.dx);
          b.decoy = Array.from({ length: P.n }, (_, i) => { const f = P.kind === 'echo' ? q : pick(i), a = P.kind === 'fan' ? base + (i - (P.n - 1) / 2) * .17 : P.kind === 'moons' ? base : Math.atan2(f.z - b.z, f.x - b.x), d = hyp(f.x - b.x, f.z - b.z) || 1; return { x: b.x, y: b.y, z: b.z, vx: Math.cos(a) * b.sp, vz: Math.sin(a) * b.sp, y0: b.y, d, f: f.i, w: P.kind === 'echo' ? i * .34 : P.kind === 'lances' ? i * .1 : 0, i }; });
        }
        const X = b.x, Z = b.z, S = [b.sx, b.sz];
        return this.volley(P, q, s => {
          const k = s.t * b.sp / s.d, f = this.p[s.f];
          if (P.kind === 'moons') { const d = s.t * b.sp, w = k < 1.25 ? Math.sin(Math.min(k, 1.25) * Math.PI) * 5.5 * (s.i ? 1 : -1) : -3.9 * (s.i ? 1 : -1), x = S[0] + b.dx * d - b.dz * w, z = S[1] + b.dz * d + b.dx * w; s.vx = (x - s.x) / DT; s.vz = (z - s.z) / DT; s.x = x; s.z = z; }
          else { if (P.kind === 'echo' && k < .8 && f && this.open(f)) this.bend(s, f.x, f.z, 1.6); s.x += s.vx * DT; s.z += s.vz * DT; }
          s.y = s.y0 + (HAND - s.y0) * Math.min(1, k);
        });
      }
    }
  }
  /** Which players may go for a loose ball where it lies now. */
  chasers() {
    const b = this.b, inside = Math.abs(b.x) <= HW && Math.abs(b.z) <= HD, side = b.x < 0 ? 0 : 1;
    return this.p.filter(p => p.st !== 'ko' && !p.off && (inside ? p.role === 'in' && p.team === side : p.role === 'out' && p.team === 1 - side));
  }
  roll() {
    const b = this.b; b.vy -= 18 * DT; b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;
    if (b.y < .3) { b.y = .3; if (b.vy < -2) this.say('bounce', { x: b.x, y: .3, z: b.z }); b.vy = b.vy < -1.5 ? -b.vy * .62 : 0; b.vx *= .8; b.vz *= .8; }
    if (Math.abs(b.x) > 20.4) { b.x = Math.sign(b.x) * 20.4; b.vx *= -.5; } if (Math.abs(b.z) > 16.5) { b.z = Math.sign(b.z) * 16.5; b.vz *= -.5; }
    const c = this.chasers();
    if (b.t > 2.6 && c.length) { const q = c.reduce((u, v) => hyp(u.x - b.x, u.z - b.z) < hyp(v.x - b.x, v.z - b.z) ? u : v), d = hyp(q.x - b.x, q.z - b.z) || 1; b.vx = (q.x - b.x) / d * 7; b.vz = (q.z - b.z) / d * 7; }
    if (b.t < .22) return;
    for (const q of c) if ((this.can(q) || q.st === 'jump' || q.st === 'catch') && !q.ice && hyp(q.x - b.x, q.z - b.z) < (q.role === 'out' ? 1.25 : 1.15) && b.y < q.y + 3) { if (q.st === 'catch') this.set(q, 'idle'); return this.give(q, 'grab'); }
  }

  // ---- computer players ----
  think(p, n) {
    if (p.st === 'ko' || p.ice) return;
    const b = this.b, a = p.ai, lv = this.level[p.team], s = p.team ? 1 : -1, r = this.rnd; a.wait -= DT;
    const to = (x, z, near = .25, run = 0) => { const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz); if (d > near) { const k = Math.min(1, d); n.x = dx / d * k; n.z = dz / d * k; n.run = run; } return d; };
    if (this.over) return;
    if (this.holder === p) {
      if (a.wait > 0) return;
      if (!a.plan && this.mt[p.team] >= 100 && this.can(p) && r() < .6) return this.relay(p);
      if (!a.plan) {
        const q = r(), sup = (.3 + .4 * lv) * (this.mt[p.team] >= COST ? 1 : .45), more = this.b.combo < 3 && p.hold < 2 ? .16 + .22 * lv : 0;
        a.plan = p.role === 'out' ? (q < more + .12 ? 'pass' : q < .5 + more / 2 ? 'jump' : 'throw') : q < sup * .55 ? 'dash' : q < sup ? 'jump' : q < sup + more + .06 && p.hold < 3 ? 'pass' : 'throw';
        a.good = r() < .5 + .45 * lv; a.when = DASH_FROM + .05 + r() * .25; a.z = clamp(p.z + (r() - .5) * 9, -11, 11);
        const all = this.foes(p.team), on = all.filter(q => !q.off), f = on.length ? on : all; a.tgt = f.length ? f[Math.floor(r() * f.length)].i : 0;
      }
      const q = this.p[a.tgt], aimX = q.x - p.x, aimZ = q.z - p.z, L = hyp(aimX, aimZ) || 1;
      const fire = () => { n.a = 1; n.x = aimX / L; n.z = aimZ / L; };
      if (p.role === 'out') { if (a.plan === 'pass') n.b = 1; else if (p.st === 'jump') { if (p.vy < 2) fire(); } else if (a.plan === 'jump') n.j = 1; else fire(); return; }
      if (a.plan === 'pass') { n.b = 1; return; }
      if (a.plan === 'throw') { if (to(s * 1.6, a.z, .5) < .6 || p.hold > 1.8) fire(); return; }
      if (a.plan === 'dash') {
        if (p.st !== 'dash' && !a.go) { if (to(s * 14.2, a.z, .4) < .5 || p.hold > 2) a.go = 1; return; }
        n.x = -s; n.run = 1; if (p.st === 'dash' && p.t > (a.good ? a.when : .2)) { a.go = 0; fire(); } return;
      }
      if (p.st === 'jump') { n.x = -s * .4; if (a.good ? (powerReady(p) && p.vy < 1) || p.vy < -3 : p.vy < 5) fire(); return; }
      if (to(s * 2.4, a.z, .5) < .6 || p.hold > 1.7) n.j = 1; return;
    }
    a.go = 0;
    if (b.st === 'loose') {                            // after a moment, don't wait for a person who isn't going
      const all = this.chasers(), me = this.human[p.team] ? this.ctl[p.team] : -1, c = b.t > .9 && all.length > 1 ? all.filter(q => q.i !== me) : all; if (c.includes(p)) { let best = p, bd = 1e9; for (const q of c) { const d = hyp(q.x - b.x, q.z - b.z) + (q.st === 'fly' || q.st === 'down' ? 6 : 0); if (d < bd) { bd = d; best = q; } } if (best === p && a.wait < 0) { to(b.x + b.vx * .2, b.z + b.vz * .2, .1); return; } }
    }
    if (p.role === 'out' && b.st === 'live' && b.team === p.team && !b.ghost && !b.hid) {      // get behind a throw that may go past
      const T = p.edge === 0 ? (p.x - b.x) / (b.vx || 1e-6) : (p.z - b.z) / (b.vz || 1e-6); if (T > 0 && T < 1.3) { p.edge === 0 ? to(p.hx, clamp(b.z + b.vz * T, -HD, HD), .2, 1) : to(clamp(b.x + b.vx * T, -HW, HW), p.hz, .2, 1); return; }
    }
    if (p.role === 'out') { if (p.edge === 0) to(p.hx, clamp(b.z, -10, 10), .5); else to(clamp(b.x * .5 + p.hx * .6, -15.9, 15.9), p.hz, .6); return; }
    if (b.st === 'live' && b.team !== p.team && a.def && a.def !== 'none') {     // defend
      const flee = (x, z) => { const L = hyp(x, z) || 1; n.x = x / L; n.z = z / L; n.run = 1; if (Math.abs(p.z) > HD - .8 && n.z * p.z > 0) n.z = -n.z * 1.4 || -Math.sign(p.z); };
      if (b.mk.length) { const m = b.mk.reduce((u, v) => hyp(v.x - p.x, v.z - p.z) - v.r < hyp(u.x - p.x, u.z - p.z) - u.r ? v : u); if (hyp(m.x - p.x, m.z - p.z) < m.r + .9 && m.w < .4 + .5 * lv) flee(p.x - m.x || .1, p.z - m.z || .3); return; }
      const K = b.sup && POWERS[b.sup].kind;
      const o = b.decoy.length && b.ghost ? b.decoy.reduce((u, v) => hyp(v.x - p.x, v.z - p.z) < hyp(u.x - p.x, u.z - p.z) ? v : u) : b;
      const area = b.sup === 'burrow', dx = p.x - o.x, dz = p.z - o.z, d = hyp(dx, dz) || 1, sp = hyp(o.vx, o.vz) || 1;
      if (area) { if (b.ph && d < 3.4) { n.x = dx / d; n.z = dz / d || .5; n.run = 1; if (Math.abs(p.z) > HD - .6) { n.z = -Math.sign(p.z); } } return; }
      const along = (dx * o.vx + dz * o.vz) / sp, off = Math.abs(dx * -o.vz + dz * o.vx) / sp, eta = along / sp;
      if (a.def === 'run') { if (along > 0 && off < 1.9 && eta < .9) { const c = Math.sign(dx * -o.vz + dz * o.vx) || 1, dir = Math.abs(p.z) > HD - 1 ? -Math.sign(p.z) : Math.sign(o.vx * c) || 1; n.z = dir; n.run = 1; } return; }
      if (off < 1.1 && along > 0 && (b.sup === 'zigzag' || b.sup === 'curve' ? d / b.sp : K === 'spiral' || K === 'serpent' || K === 'moons' ? d / b.sp : eta) < (a.def === 'jump' ? .28 : a.late)) { if (a.def === 'catch') n.a = 1; else if (a.def === 'duck') n.b = 1; else n.j = 1; a.def = 'none'; return; }
      if (a.def !== 'none' && off < 1.2) return;
    }
    if (b.st === 'live' && b.team !== p.team && b.tgt === p.i) return;
    // keep shape: back away from whoever holds the ball
    if (a.move === undefined || (a.mt -= DT) < 0) { a.move = (r() - .5) * 1.6; a.mt = .6 + r() * 1.2; }
    const h = this.holder, threat = h && h.team !== p.team ? h : null, k = p.i % 6;
    let x = s * [9.2, 5.2, 13][k], z = (k - 1) * 9 + a.move;
    if (threat) { x = threat.role === 'in' ? s * [10, 15.4, 12.5][k] : clamp(s * [5.7, 11.7, 8.7][k] - (threat.x - s * 8.7) * .55, Math.min(s * 1.5, s * 15.9), Math.max(s * 1.5, s * 15.9)); if (threat.role === 'out' && threat.edge) z = clamp(z - Math.sign(threat.z) * 2.8, -12.6, 12.6); }
    if (to(x + a.move * .4, z, .45) < .45) { n.x = n.z = 0; } else { n.x *= .75; n.z *= .75; }
  }

  // ---- online snapshots: kept well below the 4 KiB limit ----
  pack() {
    const q = v => Math.round(v * 50), b = this.b;
    return { t: Math.round(this.t * 60), c: Math.ceil(this.clock), g: this.start > 0 ? 1 : 0, z: this.freeze > 0 ? 1 : 0, o: this.over, k: this.ctl,
      p: this.p.map(p => [q(p.x), q(p.y), q(p.z), p.f, STATES.indexOf(p.st), Math.min(999, Math.round(p.t * 100)), p.hp, p.ice > 0 ? (p.stone ? 2 : 1) : 0, this.armed(p) ? 1 : 0, p.inv > 0 ? 1 : 0, q(p.vx), q(p.vz), q(p.vy), q(p.fz)]),
      b: [q(b.x), q(b.y), q(b.z), BST.indexOf(b.st), b.own, b.team, b.tgt, b.sup || 0, b.hid, q(b.r), b.st === 'combo' ? Math.round(b.t / b.T * 50) / 50 : b.ph, q(b.dx || 0), q(b.dz || 0), b.last, b.n || 0, b.heat || 0, b.combo || 0, Math.round(this.left() * 10)], g2: this.mt.map(Math.round), k2: (b.mk || []).map(m => [q(m.x), q(m.z), q(m.r), q(m.w)]), d: b.decoy.filter(d => !(d.w > 0)).map(d => [q(d.x), q(d.y), q(d.z)]),
      e: this.ev.map(e => { const o = { ...e }; for (const a of ['x', 'y', 'z']) if (a in o) o[a] = Math.round(o[a] * 100) / 100; return o; }), s: this.stats };
  }
  static shell(squads) { const m = new Match(squads, [true, true]); m.remote = true; return m; }
  unpack(s) {
    const u = v => v / 50, b = this.b; this.t = s.t / 60; this.clock = s.c; this.start = s.g; this.freeze = s.z; this.over = s.o; this.ctl = s.k; this.stats = s.s;
    s.p.forEach((a, i) => { const p = this.p[i]; if (!p) return; Object.assign(p, { nx: u(a[0]), ny: u(a[1]), nz: u(a[2]), f: a[3], st: STATES[a[4]] || 'idle', t: a[5] / 100, hp: a[6], ice: a[7], ready: a[8], inv: a[9], vx: u(a[10]), vz: u(a[11]), vy: u(a[12]), fz: u(a[13]) }); p.off = p.role === 'in' && (p.st === 'launch' || p.st === 'back' || Math.abs(p.nx) > HW || Math.abs(p.nz) > HD) ? 1 : 0; });
    const B = s.b; Object.assign(b, { nx: u(B[0]), ny: u(B[1]), nz: u(B[2]), st: BST[B[3]] || 'loose', own: B[4], team: B[5], tgt: B[6], sup: POWERS[B[7]] ? B[7] : null, hid: B[8], r: u(B[9]), ph: B[10], dx: u(B[11]), dz: u(B[12]), last: B[13], n: B[14], heat: B[15], combo: B[16], lf: B[17] / 10 }); if (Array.isArray(s.g2)) this.mt = s.g2; b.mk = (s.k2 || []).map(m => ({ x: u(m[0]), z: u(m[1]), r: u(m[2]), w: u(m[3]) }));
    b.decoy = s.d.map(d => ({ x: u(d[0]), y: u(d[1]), z: u(d[2]) })); this.ev = s.e;
  }
  /** Guest side: glide towards the newest snapshot. */
  glide(dt) { const k = 1 - Math.exp(-dt * 22); for (const o of [...this.p, this.b]) if (o.nx !== undefined) { const far = hyp(o.nx - o.x, o.nz - o.z) > 3; for (const a of ['x', 'y', 'z']) o[a] = far ? o['n' + a] : o[a] + (o['n' + a] - o[a]) * k; } }
}
const STATES = ['idle', 'dash', 'jump', 'catch', 'got', 'duck', 'throw', 'fly', 'down', 'ko', 'launch', 'back'], BST = ['held', 'live', 'pass', 'loose', 'combo'];
