// Online play without a game server: two browsers talk straight to each other (WebRTC, through PeerJS).
// PeerJS's public service only introduces them. The shape matches the room object main.js already uses.
const PRE = 'meteor-dodge-v1-', KEYS = new Set(['h', 'g', 'name', 'team', 'i', 's', 'teams', 'venue', 'guest', 'm']), QUIET = 12000;
export class NetError extends Error { constructor(kind) { super(kind); this.kind = kind; } }

let lib; const peerjs = () => lib ??= new Promise((ok, no) => {
  if (window.Peer) return ok(window.Peer);
  const s = document.createElement('script'); s.src = new URL('./peerjs.min.js', import.meta.url).href;
  s.onload = () => window.Peer ? ok(window.Peer) : no(new NetError('offline')); s.onerror = () => { lib = null; no(new NetError('offline')); }; document.head.append(s);
});

/** Opens (host) or joins (guest) the match with this code. Rejects with a NetError: taken, missing, blocked or offline. */
async function join(code, host) {
  const Peer = await peerjs(), peer = host ? new Peer(PRE + code) : new Peer(), mine = {}, links = new Map(), subs = new Set(); let n = 0, dead = false, beat = 0;
  const list = () => [{ peer: peer.id, sameTab: true, presence: mine }, ...[...links].filter(([, l]) => l.ready).map(([id, l]) => ({ peer: id, sameTab: false, presence: l.pr }))];
  const tell = (left = []) => { for (const s of subs) s({ peers: list(), left }); };
  const post = (l, d) => { try { if (l.c.open) l.c.send(d); } catch { } };
  const drop = id => { const l = links.get(id); if (!l) return; links.delete(id); try { l.c.close(); } catch { } if (!dead) tell([{ peer: id }]); };
  const hook = c => {
    const l = { c, pr: {}, at: {}, ready: false, heard: performance.now() }; links.set(c.peer, l);
    c.on('open', () => { l.heard = performance.now(); post(l, { n: ++n, p: mine }); });
    c.on('data', d => {
      l.heard = performance.now(); if (!d || typeof d !== 'object' || !Number.isFinite(d.n) || !d.p || typeof d.p !== 'object') return;
      // packets may overtake each other, so every value remembers how new it is
      for (const k of Object.keys(d.p)) if (KEYS.has(k) && !(l.at[k] >= d.n)) { l.at[k] = d.n; l.pr[k] = d.p[k]; }
      l.ready = true; tell();
    });
    c.on('close', () => { if (links.get(c.peer) === l) drop(c.peer); }); c.on('error', () => { if (links.get(c.peer) === l) drop(c.peer); });
  };
  const leave = async () => { if (dead) return; dead = true; clearInterval(beat); removeEventListener('pagehide', leave); subs.clear(); for (const l of links.values()) try { l.c.close(); } catch { } links.clear(); peer.destroy(); };
  try {
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(new NetError(peer.open ? 'blocked' : 'offline')), 20000), end = f => v => { clearTimeout(t); f(v); };
      peer.on('error', e => end(no)(new NetError({ 'unavailable-id': 'taken', 'peer-unavailable': 'missing', webrtc: 'blocked', 'browser-incompatible': 'blocked' }[e.type] ?? 'offline')));
      if (host) { peer.on('connection', c => { if (links.size < 6 && !links.has(c.peer)) hook(c); else c.close(); }); peer.on('open', end(ok)); }
      else peer.on('open', () => { if (links.size) return; const c = peer.connect(PRE + code, { reliable: false, serialization: 'json' }); hook(c); c.on('open', end(ok)); c.on('close', () => end(no)(new NetError('blocked'))); c.on('error', () => end(no)(new NetError('blocked'))); });
    });
  } catch (e) { await leave(); throw e; }
  // the introduction service may drop an idle host: sign in again so the code keeps working
  peer.on('disconnected', () => { if (host && !dead) setTimeout(() => { if (!dead && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 1500); });
  beat = setInterval(() => { const now = performance.now(); for (const [id, l] of links) if (now - l.heard > QUIET) drop(id); else post(l, { n: ++n, p: {} }); }, 1000);
  addEventListener('pagehide', leave);
  return {
    peers: list, leave,
    async presence(p) { Object.assign(mine, p); const d = { n: ++n, p }; for (const l of links.values()) if (!(p.s && l.c.dataChannel?.bufferedAmount > 48000)) post(l, d); },   // a slow line skips frames instead of falling behind
    onPeers(f) { subs.add(f); setTimeout(() => { if (subs.has(f)) f({ peers: list(), left: [] }); }); return () => subs.delete(f); },
  };
}
export const direct = { direct: true, join, presence: async () => { }, onPeers: () => () => { } };
