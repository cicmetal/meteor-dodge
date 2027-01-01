// Turns the Blender characters into inked 2D sprites. Each pose is drawn into a small "what is here" picture (colour,
// surface direction, depth), and a second pass inks and cel-shades it pixel by pixel like an arcade sprite.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHARS, TEAM } from './data.js';
const V = THREE.Vector3, C = THREE.Color, sin = Math.sin, cos = Math.cos, PI = Math.PI;
const BONES = ['torso', 'head', 'eyes', 'brows', 'hurt', 'mouth', 'shout', 'armL', 'foreL', 'armR', 'foreR', 'legL', 'shinL', 'legR', 'shinR'], FACE = ['eyes', 'brows', 'hurt', 'mouth', 'shout'];
const UP = { torso: 'root', head: 'torso', eyes: 'head', brows: 'head', hurt: 'head', mouth: 'head', shout: 'head', armL: 'torso', foreL: 'armL', armR: 'torso', foreR: 'armR', legL: 'root', shinL: 'legL', legR: 'root', shinR: 'legR' };
const LEG = .51, TOR = .80, ARM = .74, HIP = .93 * LEG, KNEE = .168 + .34 * (.93 * LEG - .168) / .77, up = y => HIP + (y - .93) * TOR;   // short body, big head: the proportions of 16-bit role-playing heroes
export const SIZE = 1.85, SPAN = 6.2, MID = 1.85;
const smooth = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
const WEIGH = {
  torso: y => { const h = smooth(1.52, 1.58, y) * .7, t = smooth(.89, 1.03, y); return [['root', 1 - t], ['torso', t - h], ['head', h]]; },
  arm: (y, s) => { const f = smooth(1.215, 1.125, y), t = smooth(1.42, 1.5, y) * .6; return [['torso', t], ['arm' + s, 1 - f - t], ['fore' + s, f]]; },
  leg: (y, s) => { const f = smooth(.555, .445, y), t = smooth(.88, .96, y) * .6; return [['root', t], ['leg' + s, 1 - f - t], ['shin' + s, f]]; } };
const SLOT = { skin: 1, skin2: 1, blush: 1, lip: 1, hair: 2, shirt: 3, trim: 4, shorts: 5, shoe: 6, sole: 6, gear: 7 };   // 8: face details, never shaded
export let kit = null;
const prims = n => [n, ...n.children].filter(m => m.isMesh && (m === n || !(m.name in kit)));
export async function loadKit(read) {
  kit = {}; const bin = atob(JSON.parse(await read('game/chars.json')).glb), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  (await new GLTFLoader().parseAsync(u8.buffer, '')).scene.traverse(o => { if (/^([mfb]_[a-zA-Z0-9]+|hair_[a-z]+)$/.test(o.name)) kit[o.name] = o; });
}
const paint = (g, col, slot) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), s = new Float32Array(n).fill(slot), k = col.clone().convertLinearToSRGB(); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('slot', new THREE.BufferAttribute(s, 1)); for (const k of ['uv', 'uv1', 'tangent']) g.deleteAttribute(k); return g; };

const gmat = () => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, blending: THREE.NoBlending, side: THREE.DoubleSide, vertexShader: `
#include <common>
#include <skinning_pars_vertex>
in vec3 color; in float slot; out vec3 vC, vN; out float vS, vD;
void main(){ vC=color; vS=slot;
#include <beginnormal_vertex>
#include <begin_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <skinning_vertex>
vN=normalMatrix*objectNormal; vec4 m=modelViewMatrix*vec4(transformed,1.); vD=(-m.z-4.)/12.; gl_Position=projectionMatrix*m; }`, fragmentShader: `
layout(location=0) out vec4 a; layout(location=1) out vec4 b; in vec3 vC, vN; in float vS, vD;
void main(){ vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.); a=vec4(vC,(floor(vS+.5)+1.)/16.); b=vec4(n.xy*.5+.5,vD,1.); }` });

const cache = {};
export class Actor {
  /** look overrides who is drawn; kitCol is the shirt, trim and shorts being worn. */
  constructor(id, role = 'in', kitCol = null, slot = 0, over = null) {
    const c = CHARS[id], t = kitCol || TEAM[c.team], look = over ? { ...c, gear: t.trim, iris: '#4a3020', h: 1, ...over } : role === 'out' ? { ...c, h: 1, gear: t.trim, iris: '#4a3020', ...TEAM[c.team].outs[slot] } : c, k = look.build, key = over ? null : id + role + slot + t.id, num = slot + (role === 'out' ? 4 : 1), fem = k === 'f', big = k === 'b';
    this.c = c; this.role = role; this.grp = new THREE.Group(); this.b = {};
    const skin = new C(look.skin), mix = (h, a) => skin.clone().lerp(new C(h), a);
    const col = { skin, skin2: skin.clone().multiply(new C('#eabfae')), blush: mix('#ff6a5a', .3), lip: mix('#b8303a', .5), iris: new C(look.iris), lash: new C('#140c14'), white: new C('#ffffff'), mouth: new C('#6e1f28'), hair: new C(look.hairCol), shirt: new C(t.shirt), trim: new C(t.trim), shorts: new C(t.shorts), shoe: new C('#fbfbfd'), sole: new C(t.shirt), gear: new C(look.gear) };
    const wide = fem ? 1.16 : big ? 1.24 : 1.3, deep = fem ? 1.2 : 1.32, HS = fem ? 1.76 : big ? 1.70 : 1.74, limb = fem ? 1.45 : big ? 1.62 : 1.74, neck = kit[k + '_head'].position.clone();
    const at = { root: new V(), torso: new V(0, HIP, 0) }; at.head = new V(neck.x, up(neck.y) - .05, neck.z);
    for (const n of FACE) at[n] = kit[k + '_' + n].position.clone().sub(neck).multiplyScalar(HS).add(at.head);
    const arm0 = {}, leg0 = {};
    for (const [n, s] of [['L', 1], ['R', -1]]) { arm0[n] = kit[k + '_arm' + n].position.clone(); leg0[n] = kit[k + '_leg' + n].position.clone(); at['arm' + n] = arm0[n].clone(); at['arm' + n].x *= wide * 1.03; at['arm' + n].y = up(at['arm' + n].y); at['fore' + n] = at['arm' + n].clone().add(new V(s * .0476 * ARM, -.28 * ARM, 0)); at['leg' + n] = leg0[n].clone(); at['leg' + n].x *= fem ? 1.22 : 1.36; at['leg' + n].y *= LEG; at['shin' + n] = at['leg' + n].clone().setY(KNEE); }
    const names = ['root', ...BONES], bones = names.map(n => { const b = new THREE.Bone(); b.name = n; this.b[n] = b; return b; });
    for (const n of BONES) { this.b[UP[n]].add(this.b[n]); this.b[n].position.copy(at[n]).sub(at[UP[n]]); this.b[n].rest = this.b[n].position.clone(); }
    let geo = key && cache[key];
    if (!geo) {
      const geos = [], put = (node, weigh, bend, isHead) => { for (const m of prims(node)) {
        const sl = m.material.name, g = paint(m.geometry.clone(), col[sl] || col.white, SLOT[sl] || 8), n = g.attributes.position.count, P = g.attributes.position, N = g.attributes.normal; g.translate(node.position.x, node.position.y, node.position.z);
        const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), q = new V(), r = new V();
        for (let i = 0; i < n; i++) {
          const y = P.getY(i); weigh(y).filter(w => w[1] > .001).forEach((w, j) => { si[i * 4 + j] = names.indexOf(w[0]); sw[i * 4 + j] = w[1]; });
          if (isHead && sl !== 'skin2') { q.fromBufferAttribute(N, i); r.set(P.getX(i), y - 1.77, P.getZ(i) + .02).normalize(); q.multiplyScalar(.25).addScaledVector(r, .75).normalize(); N.setXYZ(i, q.x, q.y, q.z); }
          r.fromBufferAttribute(P, i); bend(r); P.setXYZ(i, r.x, r.y, r.z);
        }
        g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); geos.push(g); } };
      const only = n => () => [[n, 1]], body = v => { const ch = smooth(1.1, 1.38, v.y) * (fem ? .05 : .13); v.x *= wide + ch; v.z *= deep + ch * .6; v.y = up(v.y); }, head = v => { v.sub(neck).multiplyScalar(HS).add(at.head); };
      put(kit[k + '_torso'], WEIGH.torso, v => { if (v.y > .93) body(v); else { v.x *= wide; v.z *= deep; v.y *= LEG; } }); if (role !== 'fan') put(kit[`${k}_num${num}`], only('torso'), v => { body(v); v.z += .012; });
      put(kit['hair_' + look.hair], only('head'), head);
      put(kit[k + '_head'], only('head'), head, true);
      for (const n of FACE) { const o = kit[k + '_' + n].position; put(kit[k + '_' + n], only(n), v => {      // tall simple eyes that still read when the sprite is small
        if (n === 'brows') { v.y = o.y + (v.y - o.y) * (fem ? 1.1 : 1.5) - (fem ? 0 : .012) * Math.max(0, 1 - Math.abs(v.x) / .12) + .012; v.z += .006; } if (n === 'eyes') { v.y = o.y - .004 + (v.y - o.y) * (fem ? 1.42 : 1.4); v.z += .003; } head(v); }, true); }
      for (const [n, s] of [['L', 1], ['R', -1]]) {
        const a = arm0[n], A = at['arm' + n], l = leg0[n], B = at['leg' + n];
        put(kit[k + '_arm' + n], y => WEIGH.arm(y, n), v => { const h = a.y - v.y, ax = a.x + s * .17 * Math.max(0, h), w = limb * (.9 + .5 * smooth(.26, .46, h)); v.x = A.x + s * .17 * ARM * Math.max(0, h) + (v.x - ax) * w; v.z = a.z + (v.z - a.z) * w; v.y = A.y - h * ARM; });
        put(kit[k + '_leg' + n], y => WEIGH.leg(y, n), v => { const foot = v.y < .16, w = limb * (foot ? 1.02 : .9 + .16 * smooth(.5, .3, v.y)); v.x = B.x + (v.x - l.x) * w; v.z = l.z + (v.z - l.z) * (foot ? limb * .84 : w); v.y = v.y < .16 ? v.y * 1.05 : .168 + (v.y - .16) * (.93 * LEG - .168) / .77; }); }
      geo = mergeGeometries(geos); if (key) cache[key] = geo;
    }
    this.geo = geo; const s = this.mesh = new THREE.SkinnedMesh(geo, gmat()); s.frustumCulled = false; s.add(this.b.root); s.updateMatrixWorld(true); s.bind(new THREE.Skeleton(bones));
    this.grp.add(s); this.grp.scale.setScalar(SIZE * (look.h || 1) * (big ? 1.03 : 1)); this.ph = Math.random() * 6; this.a = {}; this.yaw = 0; this.blink = 2;
  }
  /** Sets joint targets for a state, then eases towards them. s: {st,t,f,fz,vx,vz,vy,y,has,ice,ready,cheer} */
  pose(s, dt, time) {
    const T = { rx: 0, ry: 0, ro: 0, tx: 0, tyw: 0, tz: 0, hx: 0, hy: 0, aLx: .1, aLz: .3, aRx: .1, aRz: -.3, fL: -.35, fR: -.35, lL: 0, lR: 0, lz: .1, sL: 0, sR: 0 };
    const sp = Math.hypot(s.vx || 0, s.vz || 0); let ease = 18, face = 'n'; this.ph += dt * (sp > .4 ? 5 + sp * 1.5 : 3.4);
    const w = sin(this.ph), W = cos(this.ph);
    if (s.st === 'idle' || s.st === 'got') {
      if (sp > .5) { Object.assign(T, { tx: .24, lz: .03, lL: -w * 1, lR: w * 1, sL: Math.max(0, W) * 1.3, sR: Math.max(0, -W) * 1.3, aLx: w * 1.05, aRx: -w * 1.05, fL: -1.5, fR: -1.5, ro: Math.abs(W) * .1 }); }
      else Object.assign(T, { tx: .2 + w * .04, ro: -.05 + w * .018, lz: .2, lL: -.42, lR: .1, sL: .55, sR: .35, aLx: -.75 + w * .06, aRx: -.55 - w * .06, aLz: .38, aRz: -.38, fL: -1.55, fR: -1.65, hx: -.1, tyw: -.18 });   // fists up, ready
      if (s.has) { T.aRx = -.85; T.fR = -1; T.aRz = -.2; }
      if (s.st === 'got') { Object.assign(T, { aLx: -1.2, aRx: -1.2, aLz: -.2, aRz: .2, fL: -.9, fR: -.9, tx: .35, lz: .25 }); face = 's'; }
    } else if (s.st === 'dash') { Object.assign(T, { tx: .72, hx: -.55, lz: .02, lL: -w * 1.4, lR: w * 1.4, sL: Math.max(0, W) * 1.8, sR: Math.max(0, -W) * 1.8, aLx: 1.5, aRx: 1.5, aLz: .5, aRz: -.5, fL: -.1, fR: -.1, ro: Math.abs(W) * .13 }); if (s.has) { T.aRx = s.ready ? -2.7 : 1.3; } if (s.ready) face = 's'; }
    else if (s.st === 'jump' || s.st === 'back') { Object.assign(T, { lL: -1.25, sL: 1.8, lR: .45, sR: 1.1, tx: -.18, aLx: -1.3, aLz: .7, aRx: s.has ? -2.85 : -1.3, aRz: s.has ? -.3 : -.7, fR: s.has ? -.9 : -.5, tyw: s.has ? -.6 : 0 }); if (s.has) face = 's'; }
    else if (s.st === 'throw') { ease = 40; const k = Math.min(1, s.t / .1); Object.assign(T, { tx: -.15 + k * .85, hx: -.2, tyw: -.9 + k * 1.7, aRx: -3 + k * 2.1, aRz: -.25, fR: -1 + k * .9, aLx: -1.2 + k * 1.9, aLz: .6, lz: .12, lL: -.95, sL: .7, lR: .9, sR: .3 }); face = 's'; }
    else if (s.st === 'catch') { ease = 36; Object.assign(T, { tx: .25, ro: -.12, lz: .3, aLx: -1.5, aRx: -1.5, aLz: -.05, aRz: .05, fL: -.4, fR: -.4, lL: -.6, sL: .85, lR: .3, sR: .6 }); face = 's'; }
    else if (s.st === 'duck') { ease = 34; Object.assign(T, { tx: 1, hx: -.45, ro: -.3, lL: -1.75, sL: 2.1, lR: -1.25, sR: 2.2, aLx: -2.6, aRx: -2.6, aLz: -.25, aRz: .25, fL: -1.5, fR: -1.5 }); }
    else if (s.st === 'fly') { face = 'h'; Object.assign(T, { rx: -1.1 - s.t * 2.2, ro: .15, tx: -.3, aLx: -2.2, aRx: -1.5, aLz: 1.2, aRz: -1.2, lz: .3, lL: -1, lR: .3, sL: .5, sR: 1.2, hx: -.4 }); if (s.vy > 6) T.rx -= s.t * 6; T.ro = -.2; }
    else if (s.st === 'launch') { face = 'h'; ease = 40; Object.assign(T, { rx: -1.2 - s.t * 11, ro: -.2, tx: -.35, hx: -.5, aLx: -2.4, aRx: -2.4, aLz: 1, aRz: -1, lz: .4, lL: -.7, lR: .2, sL: .6, sR: .9 }); }
    else if (s.st === 'down') { face = 'h'; const up = s.hp > 0 && s.t > .4; Object.assign(T, { rx: up ? -.5 : -1.5, ro: up ? -.2 : -.36, lz: .35, aLz: 1.3, aRz: -1.3, lL: -.3, lR: .1, sL: .3 }); }
    else if (s.st === 'ko') { face = 'h'; Object.assign(T, { aLx: -.2, aRx: -.2, aLz: 1.5 + sin(time * 14) * .5, aRz: -1.5 - sin(time * 14) * .5, lL: .2, lR: -.1, fL: 0, fR: 0 }); }
    if (s.cheer) { const h = Math.abs(sin(time * 7 + this.ph % 1)); face = 's'; Object.assign(T, { ro: h * .5, aLx: -2.8, aRx: -2.8, aLz: .4, aRz: -.4, fL: -.3, fR: -.3, lz: .15, lL: -h * .6, sL: h * 1, lR: 0, tx: -.05, tyw: 0, hx: -.2, rx: 0 }); }
    if (s.ice) ease = 0;
    if (s.st !== 'launch' && this.a.rx < -7) this.a.rx %= PI * 2;   // after tumbling, don't spin back
    const k = ease ? 1 - Math.exp(-dt * ease) : 0, A = this.a; for (const n in T) A[n] = A[n] === undefined ? T[n] : A[n] + (T[n] - A[n]) * k;
    const b = this.b, stand = s.y > .01 || ['fly', 'down', 'ko', 'jump', 'launch', 'back'].includes(s.st) && !s.cheer ? 0 : 1, foot = (a, c) => HIP - (HIP - KNEE) * cos(a) - KNEE * cos(a + c);
    this.sink = (this.sink || 0) + ((stand ? -Math.min(foot(A.lL, A.sL), foot(A.lR, A.sR)) : 0) - (this.sink || 0)) * (stand ? Math.min(1, k * 2) : k);   // keep a foot on the floor
    b.root.rotation.x = A.rx; b.root.position.set(0, this.sink + (stand ? Math.max(0, A.ro) : A.ro) + HIP * (1 - cos(A.rx)), -HIP * sin(A.rx));
    b.torso.rotation.set(A.tx, A.tyw, A.tz); b.head.rotation.set(A.hx - A.tx * .5, -A.tyw * .8, 0);
    b.armL.rotation.set(A.aLx, 0, A.aLz - .1); b.armR.rotation.set(A.aRx, 0, A.aRz + .1); b.foreL.rotation.x = A.fL; b.foreR.rotation.x = A.fR;
    b.legL.rotation.set(A.lL, 0, A.lz); b.legR.rotation.set(A.lR, 0, -A.lz); b.shinL.rotation.x = A.sL; b.shinR.rotation.x = A.sR;
    this.blink -= dt; if (this.blink < 0) this.blink = 1.5 + Math.random() * 3;
    const z = 1e-4; b.eyes.scale.setScalar(face === 'h' ? z : 1); if (face !== 'h' && this.blink < .09) b.eyes.scale.y = .1; b.hurt.scale.setScalar(face === 'h' ? 1 : z); b.mouth.scale.setScalar(face === 'n' ? 1 : z); b.shout.scale.setScalar(face === 'n' ? z : 1.15);
    b.brows.position.y = b.brows.rest.y + (face === 'h' ? .03 : face === 's' ? -.012 : 0);
    const want = Math.atan2(s.f, s.cheer ? 2.2 : .62 + (s.fz || 0) * 1.4); let d = want - this.yaw; d = Math.atan2(sin(d), cos(d)); this.yaw += d * (1 - Math.exp(-dt * 16)); this.grp.rotation.y = this.yaw;
  }
  palm(out) { this.grp.updateWorldMatrix(true, true); return out.set(-.05, -.44, .2).applyMatrix4(this.b.foreR.matrixWorld); }
  drop() { this.mesh.material.dispose(); this.mesh.skeleton.dispose(); }
}
const WARM = new C('#ff4a2a');
/** The match ball as something the sheet can draw. */
export function ballMesh() {
  const g = paint(new THREE.SphereGeometry(.3, 56, 40), WARM, 3), P = g.attributes.position, K = g.attributes.color, S = g.attributes.slot;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), seam = Math.min(Math.abs(x), Math.abs(y), Math.abs(z)) < .014; if (seam) { K.setXYZ(i, .16, .06, .14); S.setX(i, 8); } else if (x * y * z > 0) K.setXYZ(i, 1, .93, .8); }   // two-tone panels with dark seams
  const m = new THREE.Mesh(g, gmat()), o = new THREE.Group(); o.add(m); return o;
}

// ---- the inking pass ----
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
export const fullTri = tri, flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const inkMat = () => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { A: { value: null }, B: { value: null }, T: { value: new THREE.Vector2() }, rim: { value: new C('#bfe0ff') }, srgb: { value: 0 } }, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `
precision highp float; layout(location=0) out vec4 o; uniform sampler2D A,B; uniform vec2 T; uniform vec3 rim;
ivec2 t0; ivec2 TT;
bool inTile(ivec2 q){ return q.x>=0&&q.y>=0&&q/TT==t0; }
vec4 a(ivec2 q){ return inTile(q)?texelFetch(A,q,0):vec4(0.); }
vec4 b(ivec2 q){ return inTile(q)?texelFetch(B,q,0):vec4(0.); }
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy); TT=ivec2(T); t0=p/TT; vec4 c=a(p); ivec2 D[4]=ivec2[4](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1));
  float R=T.x/224.;                                                   // line work grows with the size of the drawing
  if(c.a<.03){ vec4 n=vec4(0.); int W=int(max(1.,floor(R*1.2+.3))); for(int k=1;k<=W;k++) for(int i=0;i<4;i++){ vec4 q=a(p+D[i]*k); if(q.a>.03) n=q; } if(n.a<.03){ o=vec4(0.); return; } o=vec4(mix(vec3(.055,.03,.1),n.rgb*.28,.4),1.); return; }
  vec4 g=b(p); int id=int(c.a*16.+.5)-1; vec3 n; n.xy=g.xy*2.-1.; n.z=sqrt(max(0.,1.-dot(n.xy,n.xy))); float d=g.z;
  float sh=0.; for(int k=2;k<17;k+=2){ vec2 s=vec2(-.62,.78)*float(k)*R; vec4 q=b(p+ivec2(round(s))); if(q.a>.5&&d-q.z>.007+float(k)*.0011&&d-q.z<.07) { sh=1.; break; } }
  float v=dot(n,normalize(vec3(-.52,.62,.58)));  vec3 k=c.rgb;
  if(id<8){
    vec3 mid=k*(id==1?vec3(.93,.76,.72):vec3(.80,.72,.86)), dk=k*(id==1?vec3(.76,.52,.52):vec3(.54,.44,.68)); if(id==1) { mid=mix(mid,k*k,.12); dk=mix(dk,k*k,.2); }
    if(sh>.5) v=min(v,id==1?.18:.12); vec3 s=v>.34?k:v>-.02?mid:dk;
    if(id==2){ float h=n.y+.10*sin(n.x*17.+n.z*5.); if(h>.50&&h<.68&&v>.1&&sh<.5) s=min(vec3(1.),k*1.45+.13); }
    else if(v>.93&&sh<.5) s=min(vec3(1.),k*1.08+vec3(.10,.09,.07));
    if(n.x>.62&&n.z<(id==1?.3:.5)&&n.y>-.35&&sh<.5) s=mix(s,min(vec3(1.),k*.6+rim*.62),.72);
    k=s;
  } else if(sh>.5) k*=vec3(.9,.82,.86);
  float e=0.; bool seam=false; for(int i=0;i<4;i++){ vec4 q=b(p+D[i]),r=a(p+D[i]); if(q.a>.5){ e=max(e,d-q.z); int j=int(r.a*16.+.5)-1; if(j!=id&&j<8&&id<8&&(i==0||i==2)&&!(id==1&&j==1)) seam=true; } }
  if(e>.011) k*=vec3(.34,.24,.36); else if(seam) k*=vec3(.62,.52,.64);
  o=vec4(k,1.);
}` });
/** A grid of square cells. Every cell gets one inked drawing. */
export class Sheet {
  constructor(r, cell, cols, rows) {
    this.r = r; this.cell = cell; this.cols = cols; this.rows = rows; const w = cell * cols, h = cell * rows, near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
    this.g = new THREE.WebGLRenderTarget(w, h, { count: 2, ...near }); this.out = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 4, 16);
    this.ink = new THREE.Mesh(tri, inkMat()); this.ink.frustumCulled = false; const u = this.ink.material.uniforms; u.A.value = this.g.textures[0]; u.B.value = this.g.textures[1]; u.T.value.set(cell, cell);
  }
  /** items: [{o: object, i: cell number, at: centre, span: world size of the cell}], quat: which way to look. */
  draw(items, quat) {
    const r = this.r, old = r.autoClear, tgt = r.getRenderTarget(), c = this.cam, col = new C(), al = r.getClearAlpha(); r.getClearColor(col); r.autoClear = false; r.setClearColor(0, 0); r.setRenderTarget(this.g); this.g.scissorTest = false; this.g.viewport.set(0, 0, this.g.width, this.g.height); r.setRenderTarget(this.g); r.clear();
    c.quaternion.copy(quat); const back = new V(0, 0, 10).applyQuaternion(quat);
    for (const { o, i, at, span } of items) { const h = span / 2; c.left = -h; c.right = h; c.top = h; c.bottom = -h; c.updateProjectionMatrix(); c.position.copy(at).add(back); c.updateMatrixWorld(); const x = (i % this.cols) * this.cell, y = Math.floor(i / this.cols) * this.cell; this.g.viewport.set(x, y, this.cell, this.cell); this.g.scissor.set(x, y, this.cell, this.cell); this.g.scissorTest = true; r.setRenderTarget(this.g); r.render(o, c); }
    this.g.scissorTest = false; r.setRenderTarget(this.out); r.render(this.ink, flatCam); r.setRenderTarget(tgt); r.autoClear = old; r.setClearColor(col, al);
  }
  /** Copies one cell out as an image address. */
  image(i, w = this.cell) {
    const n = this.cell, buf = new Uint8Array(n * n * 4); this.r.readRenderTargetPixels(this.out, (i % this.cols) * n, Math.floor(i / this.cols) * n, n, n, buf); const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), d = x.createImageData(n, n); for (let y = 0; y < n; y++) d.data.set(buf.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4); x.putImageData(d, 0, 0);
    if (w === n) return c.toDataURL(); const s = document.createElement('canvas'); s.width = s.height = w; const q = s.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, w, w); return s.toDataURL();
  }
  dispose() { this.g.dispose(); this.out.dispose(); this.ink.material.dispose(); }
}
/** Head shots and action poses for the menus, the score display and the power cut-ins. */
export function portraits(ids) {
  const r = new THREE.WebGLRenderer({ antialias: false, alpha: true }); r.setSize(8, 8); const small = new Sheet(r, 160, 6, 3), large = new Sheet(r, 640, 6, 3), head = [], full = [], q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.06, 0, 0)), out = {};
  ids.forEach((id, i) => { const mk = (st, f, t) => { const a = new Actor(id); a.blink = 99; for (let k = 0; k < 2; k++) a.pose({ st, t, f, vx: 0, vz: 0, has: st === 'dash' ? 0 : 0 }, 1, .4); a.grp.scale.setScalar(1); a.grp.updateMatrixWorld(true); return a; };
    const a = mk('idle', .55, 0); a.b.head.rotation.set(0, 0, 0); a.grp.updateMatrixWorld(true); const p = new V(0, .33, 0).applyMatrix4(a.b.head.matrixWorld); head.push({ o: a.grp, i, at: p, span: a.c.build === 'b' ? 1.5 : 1.43 });
    const b = mk('throw', .55, 0); const e = new V(0, .1, 0).applyMatrix4(b.b.head.matrixWorld); full.push({ o: b.grp, i, at: e, span: 2.05 }); });
  small.draw(head, q); large.draw(full, q); ids.forEach((id, i) => out[id] = { face: small.image(i), art: large.image(i, 480) });
  small.dispose(); large.dispose(); r.dispose(); r.forceContextLoss?.(); return out;
}
