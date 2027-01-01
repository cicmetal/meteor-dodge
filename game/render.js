// Draws a match in 2.5D: ray-traced courts rebuilt in depth, inked character sprites standing in them,
// live light from the powers, floor reflections, and a final pass for glow, shock waves and speed lines.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { TEAM, POWERS } from './data.js';
import { powerOf, HOLD } from './sim.js';
import { loadKit, Actor, ballMesh, Sheet, portraits, SPAN, MID } from './sprites.js';
import { Dust, Marks, Discs, Ribbon, props, premult, NOISE } from './fx.js';
export { portraits };
const V = THREE.Vector3, C = THREE.Color, sin = Math.sin, cos = Math.cos, PI = Math.PI, rnd = (a = 1, b = 0) => b + Math.random() * (a - b), clamp = THREE.MathUtils.clamp;
const CAM = new V(0, 44, 76), PITCH = Math.atan((44 - 7.3) / 76), TX = .4, TY = .242, FIT = .289, FRONT = 17.5, BIG = 1.32, WHITE = new C('#ffffff'), GOLD = new C('#ffd23f');
// How each court lights the players, and what drifts through its air.
const LOOK = {
  school: { amb: '#ffffff', rim: '#dff1ff', refl: .16, shade: .34, rows: 4, air: 'petal', crowd: '#e9eefc' },
  beach: { amb: '#ffe9dc', rim: '#ffb27a', refl: 0, shade: .36, rows: 4, air: 'spark', airC: '#ffd9a0', crowd: '#e8b9a4' },
  desert: { amb: '#ffe6d0', rim: '#ff9a5a', refl: .07, shade: .36, rows: 4, air: 'ember', airC: '#ffa24a', crowd: '#d9a888' },
  ice: { amb: '#eef6ff', rim: '#8dffe0', refl: .34, shade: .26, rows: 4, air: 'snow', airC: '#ffffff', crowd: '#b9d4f2' },
  city: { amb: '#eceeff', rim: '#ffd9a0', refl: .24, shade: .40, rows: 2, air: 'spark', airC: '#ffe0a0', crowd: '#8f9be0' },
  moon: { amb: '#f1ecff', rim: '#8af6ff', refl: .30, shade: .36, rows: 4, air: 'spark', airC: '#a6fff0', crowd: '#cfc6ee' } };

const courts = {}, get = async (u, tick) => { const res = await fetch(u); if (!res.ok) throw new Error(u + ' ' + res.status); const rd = res.body.getReader(), parts = []; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); tick?.(value.length); } return new Blob(parts); };
/** The picture and depth of one court, fetched once. */
const court = (v, tick) => courts[v] ??= (async () => { const [img, dep] = await Promise.all([get(`game/courts/court_${v}.webp`, tick), get(`game/courts/court_${v}.json`, tick)]); return { img: await createImageBitmap(img, { imageOrientation: 'flipY' }), dep: JSON.parse(await dep.text()) }; })().catch(e => { delete courts[v]; throw e; });
export async function load(onProgress, first = 'city') { let got = 0; const tick = n => onProgress(got += n); await Promise.all([loadKit(async u => (await get(u, tick)).text()), court(first, tick)]); }
export const loadRest = async () => { for (const v in LOOK) await court(v).catch(() => { }); };

const LIGHTS = `uniform vec4 L[3]; uniform vec3 Lc[3];`;
const VIEW = `vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),U=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]),F=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);`;
const CRISP = `vec2 crisp(vec2 px){ vec2 f=max(fwidth(px),vec2(1e-4)); vec2 b=floor(px-.5)+.5; vec2 k=clamp((px-b-.5)/min(f,vec2(1.))+.5,0.,1.); return b+k; }`;
const quad = new THREE.PlaneGeometry(2, 2);

class Sprite {
  constructor(scene, sheet, cell, common) {
    const n = sheet.cell, u = this.u = { map: { value: sheet.out.texture }, nm: { value: sheet.g.textures[1] }, sz: { value: new THREE.Vector2(sheet.out.width, sheet.out.height) }, at: { value: new THREE.Vector3((cell % sheet.cols) * n, Math.floor(cell / sheet.cols) * n, n) }, P: { value: new V() }, S: { value: new THREE.Vector2(SPAN / 2 * BIG, MID * BIG) }, flash: { value: 0 }, ice: { value: 0 }, aura: { value: new THREE.Vector4() }, a: { value: 1 }, tint: { value: new C('#fff') }, ...common };
    this.body = new THREE.Mesh(quad, new THREE.ShaderMaterial({ ...premult, uniforms: u, vertexShader: `uniform vec3 P; uniform vec2 S; varying vec2 v; varying vec3 w; void main(){ ${VIEW} v=position.xy*.5+.5; w=P+vec3(0.,S.y,0.)+R*position.x*S.x+U*position.y*S.x; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); vec4 k=projectionMatrix*viewMatrix*vec4(P+vec3(0.,min(S.y,1.),0.)+F*1.,1.); gl_Position.z=k.z/k.w*gl_Position.w; }`, fragmentShader: `uniform sampler2D map,nm; uniform vec2 sz; uniform vec3 at,amb,rimc,tint; uniform vec4 aura; uniform float flash,ice,a,t; ${LIGHTS} varying vec2 v; varying vec3 w; ${CRISP} ${NOISE}
      void main(){ vec2 px=v*at.z; vec4 c=texture2D(map,(at.xy+clamp(crisp(px),vec2(1.),vec2(at.z-1.)))/sz); vec3 q=c.a>.003?c.rgb/c.a:vec3(0.); q=pow(q,vec3(2.2)); vec3 b=q; q*=amb*tint;
        vec2 nn=texture2D(nm,(at.xy+floor(px)+.5)/sz).xy*2.-1.; vec3 n=vec3(nn,sqrt(max(0.,1.-dot(nn,nn))));
        for(int i=0;i<3;i++){ vec3 d=L[i].xyz-w; float A=L[i].w/(1.+dot(d,d)*.16); if(A<.02) continue; vec3 l=normalize((viewMatrix*vec4(d,0.)).xyz); float k=dot(n,l); k=k>.5?1.:k>.05?.42:0.; q+=(b*.55+.03)*Lc[i]*A*k; }
        if(ice>.5){ float g=dot(b,vec3(.35,.5,.15)); q=ice>2.5?tint*(.30+1.5*floor(g*5.+.5)/5.):ice>1.5?mix(vec3(.20,.17,.13),vec3(.86,.78,.62),floor(g*5.+.5)/5.):mix(vec3(.05,.28,.62),vec3(.75,1.05,1.25),floor(g*5.+.5)/5.); }
        q=mix(q,vec3(1.9),flash); float al=c.a; vec3 o=q*al;
        if(aura.a>.01){ float g=0.; for(int i=0;i<8;i++){ float f=float(i)*.7854; vec2 dd=vec2(cos(f),sin(f)); g=max(g,texture2D(map,(at.xy+clamp(px+dd*3.,vec2(1.),vec2(at.z-1.)))/sz).a); g=max(g,.72*texture2D(map,(at.xy+clamp(px+dd*6.+vec2(0.,-3.),vec2(1.),vec2(at.z-1.)))/sz).a); g=max(g,.5*texture2D(map,(at.xy+clamp(px+dd*8.+vec2(0.,-9.),vec2(1.),vec2(at.z-1.)))/sz).a); } float f=g+fb(vec2(px.x*.11,px.y*.07-t*6.))*.75-.62; if(f>.0&&al<.9){ vec3 h=f>.46?vec3(1.5):f>.22?aura.rgb*1.35:aura.rgb*.8; float A=(1.-al)*aura.a; o+=h*A; al+=A*.85; } }
        if(al*a<.004) discard; gl_FragColor=vec4(o*a,al*a); }` }));
    const lay = (vert, frag, order, test) => { const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({ ...premult, depthTest: test, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: u, vertexShader: `uniform vec3 P; uniform vec2 S; varying vec2 v; varying float hh; void main(){ ${VIEW} v=position.xy*.5+.5; ${vert} }`, fragmentShader: `uniform sampler2D map; uniform vec2 sz; uniform vec3 at,amb; uniform float a,refl,shade; varying vec2 v; varying float hh; ${frag}` })); m.renderOrder = order; m.frustumCulled = false; scene.add(m); return m; };
    // the sprite's own outline thrown across the floor, and its mirror image in polished floors
    this.shadow = lay(`float h=position.y*S.x+S.y+P.y; hh=h; gl_Position=projectionMatrix*viewMatrix*vec4(P.x+position.x*S.x*.96+h*.55,.02,P.z-h*.42+.06,1.);`, `void main(){ if(hh<-.35) discard; vec2 px=clamp(v*at.z,vec2(1.),vec2(at.z-1.)); float s=0.; for(int i=0;i<4;i++){ vec2 d=vec2(float(i%2)*2.-1.,float(i/2)*2.-1.)*1.3; s+=texture2D(map,(at.xy+px+d)/sz).a*.25; } s*=shade*a; gl_FragColor=vec4(vec3(.05,.03,.16)*s,s); }`, 8, true);
    this.mirror = lay(`float h=position.y*S.x+S.y+P.y; hh=h; vec3 w=vec3(P.x,0.,P.z)+R*position.x*S.x-vec3(0.,h*.96,0.); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);`, `void main(){ if(hh<0.) discard; vec2 px=clamp(v*at.z,vec2(1.),vec2(at.z-1.)); vec4 c=texture2D(map,(at.xy+px)/sz); float k=refl*a*max(0.,1.-hh*.36); gl_FragColor=vec4(pow(c.rgb,vec3(2.2))*amb*k,c.a*k); }`, 6, false);
    this.body.frustumCulled = false; scene.add(this.body);
  }
  show(on, floor = on) { this.body.visible = on; this.shadow.visible = floor; this.mirror.visible = floor && this.u.refl.value > .01; }
  gone(scene) { for (const m of [this.body, this.shadow, this.mirror]) { scene.remove(m); m.material.dispose(); } }
}
const FINAL = { uniforms: { tDiffuse: { value: null }, t: { value: 0 }, asp: { value: 1 }, sh: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, zc: { value: new THREE.Vector3(.5, .5, 0) }, ab: { value: 0 }, fl: { value: new THREE.Vector4() }, sp: { value: new THREE.Vector4() }, grey: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `uniform sampler2D tDiffuse; uniform float t,asp,ab,grey; uniform vec4 sh[3],fl,sp; uniform vec3 zc; varying vec2 v; ${NOISE}
  void main(){ vec2 u=v; for(int i=0;i<3;i++) if(abs(sh[i].w)>.0005){ vec2 d=(v-sh[i].xy)*vec2(asp,1.); float r=length(d)+1e-4,k=sh[i].z; float w=sh[i].w<0.?exp(-r*r/(k*k)):exp(-pow((r-k)/.045,2.)); u-=d/r*w*sh[i].w/vec2(asp,1.); }
    vec2 e=u-.5; vec3 c; float A=ab*dot(e,e)*4.; c=vec3(texture2D(tDiffuse,u+e*A).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-e*A).b);
    if(zc.z>.002){ vec3 s=c; for(int i=1;i<7;i++) s+=texture2D(tDiffuse,mix(u,zc.xy,float(i)*zc.z/7.)).rgb; c=s/7.; }
    c=mix(c,vec3(dot(c,vec3(.25,.6,.15)))*vec3(.72,.92,1.1),grey);
    c*=1.-.42*smoothstep(.35,.95,length(e*vec2(1.05,1.))*1.25);
    if(sp.w>.01){ vec2 d=(v-zc.xy)*vec2(asp,1.); float r=length(d),a=atan(d.y,d.x); float n=ns(vec2(a*26.,floor(t*22.)*3.7))*.6+ns(vec2(a*61.,floor(t*22.)*1.3))*.4; float k=step(.60-.22*smoothstep(.25,1.,r),n)*smoothstep(.24,.44,r+n*.12)*sp.w; c=mix(c,mix(sp.rgb,vec3(1.),step(.74,n)),k*.85); }
    c=mix(c,fl.rgb,fl.a); float pk=max(c.r,max(c.g,c.b)); if(pk>.8){ float np=.8+.2*(1.-exp(-(pk-.8)*1.6)); c=mix(c*np/pk,vec3(np),.35*(1.-exp(-(pk-.8)*.55))); } c=mix(vec3(dot(c,vec3(.22,.7,.08))),c,1.10);
    c=max(c,vec3(0.)); c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c)); gl_FragColor=vec4(c,1.); }` };
const TRAIL = { comet: [0, .85], giant: [4, 1.1], zigzag: [1, .1], curve: [3, .42, '#1fd06a'], skip: [3, .42, '#ffe04a'], mirage: [4, .5], freeze: [2, .62, '#ffffff'], meteor: [0, 1.5], vanish: [2, .85, '#b07dff'], boomerang: [4, .7], ricochet: [3, .36, '#ffe04a'], homing: [0, .5], blackhole: [0, .8], stopgo: [4, .55], warp: [2, .6, '#c8f2ff'], twister: [4, .4],
  phoenix: [0, .5], quake: [4, .5], thunder: [1, .12], overhead: [3, .3, '#ffe04a'], fireworks: [3, .34, '#ffe04a'], wave: [2, .5, '#ffffff'], serpent: [3, .4, '#c8fff2'], petrify: [2, .4, '#fff2c0'], pyramid: [4, .55], sunray: [1, .2], bear: [4, .7], cyclone: [3, .36, '#7df9e0'], slam: [4, .55], wrecker: [4, .55], supernova: [2, .5, '#ffffff'], gravity: [2, .4, '#ffffff'],
  t_harbor: [0, .95], t_rio: [3, .5, '#ff5aa5'], t_giza: [1, .34], t_frost: [2, .7, '#ffffff'], t_boom: [0, .6], t_lunar: [2, .6, '#7df9e0'] };
// the few sparks that come off the ball for each power (see Dust)
const EL = { comet: 1, homing: 1, phoenix: 1, thunder: 2, zigzag: 2, overhead: 5, fireworks: 6, skip: 5, wave: 7, petrify: 4, sunray: 2, lances: 4, freeze: 4, supernova: 6, vanish: 6, gravity: 6, t_harbor: 1, t_rio: 6, t_giza: 2, t_frost: 4, t_boom: 1, t_lunar: 6 }, FIESTA = ['#ff5aa5', '#ffe04a', '#35c4f0', '#58e08a', '#ff7a3c', '#c77bff'];

export class Stage {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false;
    this.s = new THREE.Scene(); this.s.background = new C('#05060f'); this.cam = new THREE.PerspectiveCamera(36, 1, .5, 400); this.quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-PITCH, 0, 0)); this.time = 0; this.shake = 0; this.zoom = 0; this.zw = 0; this.cx = 0; this.dim = 0; this.kick = 0; this.calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
    this.common = { amb: { value: new C('#fff') }, rimc: { value: new C('#fff') }, refl: { value: 0 }, shade: { value: .3 }, t: { value: 0 }, L: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, Lc: { value: [0, 1, 2].map(() => new C()) } };
    this.sheet = new Sheet(r, 160, 4, 4); this.fans = new Sheet(r, 104, 8, 4); this.ballObj = ballMesh();
    this.env = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: null }, dim: { value: 0 }, wash: { value: new C() }, ...this.common }, vertexShader: 'varying vec2 v; varying vec3 w; void main(){ v=uv; w=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: `uniform sampler2D map; uniform float dim,t; uniform vec3 wash; ${LIGHTS} varying vec2 v; varying vec3 w;
      void main(){ vec3 b=texture2D(map,v).rgb,c=b; float l=max(b.r,max(b.g,b.b))*.6+min(b.r,min(b.g,b.b))*.4; c*=1.+.9*smoothstep(.93,1.,l); c=mix(c,c*c*.55*wash+c*wash*.10,dim); for(int i=0;i<3;i++){ vec3 d=L[i].xyz-w; float A=L[i].w/(1.+dot(d,d)*.22); c+=(b*.62+.012)*Lc[i]*A; } gl_FragColor=vec4(c,1.); }` })); this.env.frustumCulled = false; this.env.visible = false; this.s.add(this.env);
    this.ball = new Sprite(this.s, this.sheet, 12, this.common); this.decoy = [0, 1, 2, 3, 4, 5, 6].map(() => new Sprite(this.s, this.sheet, 12, this.common)); for (const b of [this.ball, ...this.decoy]) b.u.S.value.set(SPAN / 2, 0);
    this.dust = new Dust(this.s); this.marks = new Marks(this.s); this.discs = new Discs(this.s); this.props = props(this.s);
    this.trail = new Ribbon(this.s, 30); this.trail2 = this.decoy.map(() => new Ribbon(this.s, 16, 4)); this.bolts = Array.from({ length: 6 }, () => { const b = new Ribbon(this.s, 12, 1); b.life = 0; return b; });
    this.tags = ['1P', '2P'].map((n, i) => { const c = document.createElement('canvas'); c.width = 22; c.height = 20; const x = c.getContext('2d'), col = i ? '#2f7bff' : '#ff3b2e'; x.fillStyle = '#12091f'; x.fillRect(0, 0, 22, 13); for (let k = 0; k < 6; k++) x.fillRect(5 + k, 13 + k, 12 - k * 2, 1); x.fillStyle = col; x.fillRect(1, 1, 20, 11); for (let k = 0; k < 5; k++) x.fillRect(6 + k, 12 + k, 10 - k * 2, 1); x.fillStyle = '#fff'; const G = { 1: ['010', '110', '010', '010', '010', '010', '111'], 2: ['110', '001', '001', '010', '100', '100', '111'], P: ['1110', '1001', '1001', '1110', '1000', '1000', '1000'] }; [...n].forEach((ch, j) => G[ch].forEach((row, yy) => [...row].forEach((b, xx) => { if (+b) x.fillRect(6 + j * 6 + xx, 3 + yy, 1, 1); }))); const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false })); s.scale.set(1.6, 1.46, 1); s.renderOrder = 70; s.visible = false; this.s.add(s); return s; });
    this.crowd = null; this.actors = []; this.lastEv = 0; this.excite = 0; this.flashL = 0; this.shocks = []; this.redraw = 0; this.speed = 0; this.fl = 0;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.comp = new EffectComposer(r, rt); this.comp.addPass(new RenderPass(this.s, this.cam)); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4),   .30, .5, 1.0); this.comp.addPass(this.bloom); this.fin = new ShaderPass(FINAL); this.comp.addPass(this.fin); this.size();
  }
  size() { const e = this.r.domElement.parentElement, w = e.clientWidth || 1, H = e.clientHeight || 1, W = Math.min(w, Math.round(H * 2.3)), h = Math.min(H, Math.round(W / 1.33)), pr = Math.min(devicePixelRatio || 1, 1.5, 2560 / w); this.r.setPixelRatio(pr); this.r.setSize(W, h, false); const cs = this.r.domElement.style; this.top = Math.min(w < 621 ? 86 : 70, H - h); this.left = (w - W) / 2; cs.width = W + 'px'; cs.height = h + 'px'; cs.margin = `${this.top}px 0 0 ${this.left}px`; this.comp.setPixelRatio(pr); this.comp.setSize(W, h); this.bloom.setSize(W * pr / 2, h * pr / 2); this.cam.aspect = W / h; this.fin.uniforms.asp.value = W / h; this.w = W; this.h = h; }
  async setVenue(v) {
    if (this.v === v) return; this.v = v; const q = await court(v).catch(e => (console.error(e), null)); if (this.v !== v || !q) return;
    // rebuild the court from its picture and depth
    const { w, h, d } = q.dep, bin = atob(d), D = new Uint16Array(Uint8Array.from(bin, c => c.charCodeAt(0)).buffer), n = (w + 1) * (h + 1), P = new Float32Array(n * 3), U = new Float32Array(n * 2), p = new V();
    for (let j = 0, i = 0; j <= h; j++) for (let x = 0; x <= w; x++, i++) { const z = D[i] / 240; p.set((x / w * 2 - 1) * TX, (1 - j / h * 2) * TY, -1).applyQuaternion(this.quat).multiplyScalar(z).add(CAM).toArray(P, i * 3); U[i * 2] = x / w; U[i * 2 + 1] = 1 - j / h; }
    const I = new Uint32Array(w * h * 6); for (let j = 0, k = 0; j < h; j++) for (let x = 0; x < w; x++) { const a = j * (w + 1) + x, b = a + w + 1; I.set([a, b, a + 1, b, b + 1, a + 1], k); k += 6; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); this.env.geometry.dispose(); this.env.geometry = g;
    const t = new THREE.Texture(q.img); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; this.env.material.uniforms.map.value?.dispose(); this.env.material.uniforms.map.value = t; this.env.visible = true;
    const L = this.look = LOOK[v], c = this.common; c.amb.value.set(L.amb); c.rimc.value.set(L.rim); c.refl.value = L.refl; c.shade.value = L.shade; for (const s of [this.sheet, this.fans]) s.ink.material.uniforms.rim.value.set(L.rim).convertLinearToSRGB(); this.seatFans(v, L); this.redraw = 1;
  }
  /** The crowd are locals: skin and hair as in the home team's country. */
  seatFans(v, L) {
    const team = Object.values(TEAM).find(q => q.venue === v), folk = [...team.players, ...team.outs], any = a => a[Math.floor(Math.random() * a.length)], wear = [team.shirt, team.shirt, team.trim, '#ffffff', '#f2c14e', '#5f9fe0', '#e9705a', '#58b984'], items = [], made = [];
    for (let k = 0; k < 8; k++) { const f = folk[k % folk.length], shirt = wear[k], a = new Actor(team.players[0].id, 'fan', { id: 'fan', shirt, trim: any(wear), shorts: any(['#2b3350', '#5a4638', '#39465e', '#7a3a3a']) }, 0, { build: f.build, hair: f.hair, skin: f.skin, hairCol: f.hairCol }); made.push(a);
      for (let j = 0; j < 4; j++) items.push([a, j, k]); }
    const cq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.12, 0, 0)), set = (a, j) => { a.a = {}; a.blink = 9; a.pose({ st: 'idle', t: 0, f: .25, vx: 0, vz: 0, cheer: j > 1 }, 1, [0, .5, .02, .22][j]); if (j < 2) { a.b.armL.rotation.x = -.5 - j * .9; a.b.armR.rotation.x = -.5 - j * .9; } a.grp.scale.setScalar(1.45); a.grp.updateMatrixWorld(true); };
    // one pose per actor at a time, so draw the four poses in four passes into their own rows
    const all = []; for (let j = 0; j < 4; j++) for (const [a, jj, k] of items) if (jj === j) { all.push({ a, j, i: j * 8 + k }); }
    const s = this.fans, orig = s.r.render.bind(s.r); s.r.render = (o, c) => { const m = all.find(q => q.tag === o); if (m) { set(m.a, m.j); orig(m.a.grp, c); } else orig(o, c); };
    for (const q of all) q.tag = new THREE.Object3D(); s.draw(all.map(q => ({ o: q.tag, i: q.i, at: new V(0, 1.42, 0), span: 4.1 })), cq); s.r.render = orig; made.forEach(a => { a.geo.dispose(); a.drop(); });
    if (this.crowd) { this.s.remove(this.crowd); this.crowd.geometry.dispose(); this.crowd.material.dispose(); }
    const N = L.rows * 46, seat = new Float32Array(N * 3), dat = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const row = L.rows - 1 - Math.floor(i / 46); seat.set([(i % 46 - 22.5) * .98 + (row % 2) * .45 + rnd(.12, -.12), .5 + row * .62, -(18.5 + row * 1.15) + .1], i * 3); dat.set([Math.floor(rnd(8)), rnd(6.28), rnd(1.1, .9)], i * 3); }
    const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('seat', new THREE.InstancedBufferAttribute(seat, 3)); g.setAttribute('dat', new THREE.InstancedBufferAttribute(dat, 3)); g.instanceCount = N;
    this.crowd = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...premult, uniforms: { map: { value: s.out.texture }, sz: { value: new THREE.Vector2(s.out.width, s.out.height) }, ex: { value: 0 }, dim: this.env.material.uniforms.dim, cc: { value: new C(L.crowd).multiplyScalar(.86) }, ...this.common }, vertexShader: `attribute vec3 seat,dat; uniform float t,ex; varying vec2 v; varying vec2 cell; varying vec3 w; void main(){ ${VIEW} float b=sin(t*(4.+ex*5.)+dat.y); bool up=ex*1.25>fract(dat.y*3.7); cell=vec2(dat.x,up?(b>0.?2.:3.):(b>.6?1.:0.)); vec3 P=seat+vec3(0.,up?max(0.,b)*.42:abs(b)*.03,0.); v=position.xy*.5+.5; w=P+vec3(0.,1.42*dat.z,0.)+R*position.x*2.05*dat.z+U*position.y*2.05*dat.z; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); vec4 k=projectionMatrix*viewMatrix*vec4(P+vec3(0.,.9,0.)+F*.55,1.); gl_Position.z=k.z/k.w*gl_Position.w; }`, fragmentShader: `uniform sampler2D map; uniform vec2 sz; uniform vec3 cc; uniform float dim; ${LIGHTS} varying vec2 v,cell; varying vec3 w; ${CRISP} void main(){ vec4 c=texture2D(map,(cell*104.+clamp(crisp(v*104.),vec2(1.),vec2(103.)))/sz); if(c.a<.01) discard; vec3 q=pow(c.rgb/c.a,vec3(2.2)),b=q; q*=cc*(1.-dim*.82)*mix(.22,1.,smoothstep(.2,.5,v.y)); for(int i=0;i<3;i++){ vec3 d=L[i].xyz-w; q+=b*Lc[i]*L[i].w/(1.+dot(d,d)*.2); } gl_FragColor=vec4(q*c.a,c.a); }` })); this.crowd.frustumCulled = false; this.crowd.renderOrder = 20; this.s.add(this.crowd);
  }
  setMatch(m, venue, kits = []) {
    for (const a of this.actors) { a.sp.gone(this.s); a.ice && this.s.remove(a.ice); a.drop(); }
    this.actors = m.p.map((p, i) => { const a = new Actor(p.id, p.role, kits[p.team], p.i % 3); a.yaw = p.f; a.grp.scale.multiplyScalar(BIG); a.sp = new Sprite(this.s, this.sheet, i, this.common); return a; }); this.m = m; this.lastEv = m.evN || 0; this.setVenue(venue); this.zoom = 0; this.zw = 0; this.excite = 0; this.redraw = 1; this.trail.clear(); this.shocks = [];
  }
  uv(x, y, z) { const v = new V(x, y, z).project(this.cam); return [(v.x + 1) / 2, (v.y + 1) / 2]; }
  shock(x, y, z, R, life, k) { if (!this.calm) { this.shocks.push({ p: [x, y, z], R, l: life, L: life, k }); if (this.shocks.length > 2) this.shocks.shift(); } }
  light(x, y, z, k, col) { this.lp = [x, y, z]; this.flashL = k; this.lc = new C(col); }
  zap(a, b, col, w = .07, wild = .9) { const q = this.bolts.find(q => q.life <= 0); if (!q) return; q.m.uniforms.c.value.set(col); q.bolt(this.cam, a, b, w, wild); q.life = .06 + Math.random() * .06; }
  /** New events since the last frame, with their visual effects started. */
  events() {
    const m = this.m, fresh = m.ev.filter(e => e.n > this.lastEv); if (fresh.length) this.lastEv = fresh.at(-1).n; const D = this.dust;
    for (const e of fresh) {
      const hex = POWERS[e.s]?.color || POWERS[m.b.sup]?.color || (e.s === 1 && POWERS[this.lastPow]?.color) || '#ffd23f', col = new C(hex), p = m.p[e.i];
      if (e.k === 'hit') {
        const S = e.s, y = e.y + .5, z = e.z + .3, L = Math.hypot(p?.vx || 0, p?.vz || 0) || 1, dir = [(p?.vx || 0) / L, .5, (p?.vz || 0) / L];
        this.discs.put('burst', e.x, y, z, S ? 1.7 : 1.35, .2, S ? hex : '#ffb52e', undefined, rnd(6)); this.discs.put('shock', e.x, y, z, S ? 2.4 : 1.8, .26, S ? hex : '#ffffff');
        D.puff(e.x, y, z, S ? 14 : 10, S ? 11 : 9, .14, .4, [WHITE, S ? col : GOLD], { type: 2, dir, drag: 3 }); D.puff(e.x, y, z, 5, 6, .24, .5, [GOLD, S ? col : WHITE], { type: 6, grav: 12, dir });
        this.light(e.x, y + .5, z + 1, S ? 1.6 : 1.1, S ? hex : '#ffd9a0'); this.shake = Math.max(this.shake, S ? .3 : .2); this.kick = Math.max(this.kick, S ? .4 : .3); this.excite = 1; if (this.actors[e.i]) this.actors[e.i].flash = .12;
      }
      if (e.k === 'team') { this.marks.put('shock', p.x, p.z, 3, .5, hex); D.puff(p.x, .3, p.z, 12, 6, .16, .5, [col, WHITE], { type: 2, up: 1.4 }); this.excite = 1; this.trail.clear(); }
      if (e.k === 'link') { this.discs.put('shock', e.x, e.y, e.z, 1.7 + e.c * .12, .28, hex); D.puff(e.x, e.y, e.z, 8 + e.c, 7, .15, .4, [WHITE, col], { type: 2, drag: 1.5 }); this.light(e.x, e.y, e.z + 1, 1, hex); this.excite = 1; }
      if (e.k === 'stone' && p) { D.puff(p.x, 1.6, p.z, 14, 5, .22, .6, [new C('#e8d8b0'), new C('#8a7452')], { type: 4, grav: 18 }); }
      if (e.k === 'super') { this.marks.put('shock', p.x, p.z, 2.2, .35, hex); this.discs.put('shock', p.x + p.f * .6, p.y + 2.4, p.z + .3, 1.6, .26, hex); D.puff(p.x + p.f * .6, p.y + 2.4, p.z + .3, 10, 7, .13, .35, [col, WHITE], { type: 2, drag: 2 }); this.excite = 1; this.trail.clear(); }
      if (e.k === 'chain') { this.discs.put('shock', p.x, p.y + 2.4, p.z + .3, 1.2 + e.c * .15, .25, '#58e08a'); D.puff(p.x, p.y + 2.4, p.z + .3, 4 + e.c * 2, 5, .13, .35, [WHITE, new C('#58e08a')], { type: 2, drag: 2 }); }
      if (e.k === 'throw') { const a = p.f; this.discs.put('slash', p.x + a * .5, p.y + 1.5, p.z + .3, 1.15, .16, '#ffffff', 1.15, a > 0 ? 0 : PI); if (e.h) D.puff(p.x, .15, p.z, 7, 4, .45, .4, new C('#fff6e8'), { type: 3, drag: 4 }); }
      if (e.k === 'boom') { const R = e.r; this.discs.put('burst', e.x, 1, e.z + .4, R * 1.1, .28, hex, undefined, rnd(6)); this.marks.put('shock', e.x, e.z, R * 1.5, .4, hex); this.marks.put('crack', e.x, e.z, R, 2, hex); D.puff(e.x, .3, e.z, 16, 9, .24, .7, [new C('#a87848'), new C('#6b4a34')], { type: 4, up: 1.3, grav: 22 }); this.light(e.x, 2, e.z + 1, 1.6, hex); this.shake = Math.max(this.shake, .4); this.kick = .4; }
      if (e.k === 'perfect' || e.k === 'caught' || e.k === 'steal') { const P = e.k === 'perfect', h = P ? '#5dffa8' : '#8fd8ff', y = e.y + .3; this.discs.put('shock', e.x, y, e.z + .3, P ? 3 : 1.8, .34, h); this.discs.put('flare', e.x, y, e.z + .4, P ? 5 : 2.6, .3, h); D.puff(e.x, y, e.z + .3, P ? 22 : 10, P ? 8 : 5, .26, .5, [WHITE, new C(h)], { type: 6, drag: 2 }); this.marks.put('shock', e.x, e.z, P ? 3 : 1.6, .4, h); this.light(e.x, y, e.z + 1, P ? 3 : 1.4, h); if (P) { this.excite = 1; this.kick = .6; this.shock(e.x, y, e.z, .4, .4, .02); } }
      if (e.k === 'warp') { this.discs.put('portal', e.x, e.y + .2, e.z, .95, .7, '#5a8cff', 1.6); this.discs.put('shock', e.x, e.y, e.z, 2.6, .4, '#8fb4ff'); D.puff(e.x, e.y, e.z, 22, 7, .15, .5, [WHITE, new C('#5a8cff')], { type: 2, drag: 2 }); this.light(e.x, e.y, e.z + 1, 3, '#5a8cff'); }
      if (e.k === 'ice' && p) { D.puff(p.x, 1, p.z, 22, 6, .24, .6, [WHITE, new C('#8fe4ff')], { type: 6, drag: 2 }); D.puff(p.x, .4, p.z, 10, 4, .9, .7, new C('#e4f8ff'), { type: 3, drag: 3 }); this.marks.put('scorch', p.x, p.z, 1.6, 2.4, '#ffffff'); this.light(p.x, 1.5, p.z + 1, 3, '#7fdcff'); }
      if (e.k === 'thaw' && p) { D.puff(p.x, 1.1, p.z, 34, 9, .3, .8, [new C('#dff6ff'), new C('#7fd4ff')], { type: 4, grav: 20 }); this.discs.put('shock', p.x, 1.2, p.z, 2.4, .3, '#bff0ff'); }
      if (p && (e.k === 'dash' || e.k === 'land' || e.k === 'jump')) { D.puff(p.x, .12, p.z, e.k === 'land' ? 12 : 6, e.k === 'land' ? 5 : 3, .5, .45, new C('#fff6e8'), { type: 3, up: .1, drag: 4 }); if (e.k === 'land') { this.marks.put('shock', p.x, p.z, 1.7, .3, '#ffffff'); this.shake = Math.max(this.shake, .14); } }
      if (e.k === 'ping' || e.k === 'stop') { this.discs.put('burst', e.x, e.y, e.z, 1.5, .24, hex, undefined, rnd(6)); this.discs.put('shock', e.x, e.y, e.z, 2.4, .32, hex); D.puff(e.x, e.y, e.z, 16, 10, .16, .4, [WHITE, col], { type: 2, drag: 2 }); this.light(e.x, e.y, e.z + 1, 2.4, hex); }
      if (e.k === 'dig' || e.k === 'rumble') { D.puff(e.x, .2, e.z, 26, 8, .24, .8, [new C('#b9844e'), new C('#7a5232')], { type: 4, up: 1.3, grav: 20 }); D.puff(e.x, .2, e.z, 12, 4, .9, .7, new C('#e0bd8c'), { type: 3, drag: 3 }); this.marks.put('crack', e.x, e.z, 1.7, 2, '#ffb14a'); this.shake = Math.max(this.shake, .3); }
      if (e.k === 'hole') { this.shock(e.x, 1.4, e.z, .7, .5, .04); this.discs.put('flare', e.x, 1.4, e.z, 7, .5, '#a06bff'); }
      if (e.k === 'launch') { this.discs.put('shock', e.x, e.y + .6, e.z + .3, 3.4, .35, '#ffffff'); this.marks.put('shock', e.x, e.z, 3, .4, hex); D.puff(e.x, .3, e.z, 12, 6, .5, .5, new C('#fff6e8'), { type: 3, up: .3, drag: 3 }); this.shake = Math.max(this.shake, .5); this.kick = Math.max(this.kick, .8); this.excite = 1; }
      if (e.k === 'crash') { this.marks.put('shock', e.x, e.z, 2.4, .35, '#ffffff'); D.puff(e.x, .2, e.z, 18, 6, .6, .7, new C('#efe4d2'), { type: 3, up: .5, drag: 3 }); D.puff(e.x, .3, e.z, 8, 6, .2, .6, [GOLD, WHITE], { type: 6, grav: 14, up: 1.3 }); this.shake = Math.max(this.shake, .4); this.excite = 1; }
      if (e.k === 'bounce') D.puff(e.x, .1, e.z, 4, 2.4, .32, .3, new C('#fff6e8'), { type: 3, up: .1, drag: 4 });
      if (e.k === 'ko' && p) { this.discs.put('tele', p.x, 4.6, p.z, 1.3, 1, '#ffe9a0', 5); D.puff(p.x, .8, p.z, 26, 5, .3, 1.3, [GOLD, WHITE], { type: 6, up: 1.4, drag: 1.5 }); D.puff(p.x, 1, p.z, 14, 3, .22, 2.2, WHITE, { type: 5, up: 1.3, drag: 1 }); this.light(p.x, 2, p.z + 1, 3, '#ffe39a'); this.excite = 1; }
      if (e.k === 'over') { this.excite = 1; this.party = 3.2; }
    }
    if (m.b.sup) this.lastPow = m.b.sup; return fresh;
  }
  /** locals: [{team, input}] for people on this screen. */
  draw(dt, locals = []) {
    this.time += dt; const m = this.m, b = m.b, t = this.time, frozen = m.freeze > 0 && !m.over, adt = frozen ? dt * .25 : dt, P = b.sup && POWERS[b.sup], combo = b.st === 'combo', live = b.st === 'live' || combo, K = P?.kind, D = this.dust, M = this.marks, U = this.common, order = z => 30.5 + (z + 17.2) * .69, v3 = new V(); U.t.value = t;
    // camera first: sprites are drawn as seen from it. The whole arena, outfield lanes included, is always in view.
    const asp = this.cam.aspect, tanV = Math.max(.162, FIT / asp), roam = .5, me = locals.length === 1 ? m.p[m.ctl[locals[0].team]] : null, fx = me ? b.x * .6 + me.x * .4 : b.x;
    this.cx += (clamp(fx, -17.5, 17.5) / 17.5 * roam - this.cx) * (1 - Math.exp(-dt * 4)); const pos = new V(this.cx, CAM.y, CAM.z); let pitch = Math.atan(CAM.y / (CAM.z - FRONT)) - Math.atan(tanV) + .006;
    if (m.over) this.zw = Math.min(.42, this.zw + dt * .5); else if (this.zoom > 0) { this.zoom -= dt; this.zw = Math.min(.46, this.zw + dt * 5); } else this.zw = Math.max(0, this.zw - dt * 4);
    const z = m.over ? { x: (m.over.win ? 1 : -1) * 8.7, y: 0, z: 0 } : this.zp || { x: 0, y: 0, z: 0 };     if (m.over && this.zw > 0) { const k = this.zw * this.zw * (3 - 2 * this.zw) * 1.35; pos.lerp(new V(z.x, z.y + 3, z.z + 10.5), k); pitch += (.2 - pitch) * k; }
    this.shake = Math.max(0, this.shake - dt * 1.9); this.kick = Math.max(0, this.kick - dt * 5); const sh = this.calm ? 0 : this.shake * this.shake * .4; pos.x += (Math.random() - .5) * sh; pos.y += (Math.random() - .5) * sh;
    this.cam.fov = Math.atan(tanV * (1 - (this.calm ? 0 : this.kick * .035))) * 360 / PI; this.cam.position.copy(pos); this.cam.rotation.set(-pitch, 0, this.calm ? 0 : (Math.random() - .5) * sh * .03); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();

    const items = []; let charge = null;
    m.p.forEach((p, i) => {
      const a = this.actors[i], has = b.st === 'held' && b.own === i, ready = (m.remote ? p.ready : m.armed(p)) && has, won = m.over && p.team === m.over.win && p.st !== 'ko' && !p.y, s = a.sp, u = s.u, hex = POWERS[has ? powerOf(p) : b.sup || a.c.power].color;
      a.pose({ st: won ? 'idle' : p.st, t: p.t, f: p.f, fz: p.fz, vx: won ? 0 : p.vx, vz: won ? 0 : p.vz, vy: p.vy, y: p.y, hp: p.hp, has: has && !won, ice: p.ice, ready, cheer: won }, adt, t);
      let x = p.x, y = p.y, vis = true; if (p.st === 'ko') { y = p.t * 2.6; x += sin(p.t * 4) * .25; vis = p.t < 3.4; if (vis && Math.random() < dt * 14) D.add(x + rnd(.5, -.5), y + 1, p.z, 0, .5, 0, .2, .7, GOLD, 6); }
      a.grp.position.set(x, y, p.z); u.P.value.set(x, y, p.z); u.a.value = p.st === 'ko' ? .72 : p.inv > 0 && p.st === 'idle' ? (Math.floor(t * 18) % 2 ? .35 : 1) : 1; s.show(vis, vis && p.st !== 'ko'); s.body.renderOrder = order(p.z);
      a.flash = Math.max(0, (a.flash || 0) - dt); u.flash.value = a.flash > 0 ? 1 : 0; u.ice.value = p.ice ? (m.remote ? p.ice : p.stone ? 2 : 1) : 0; const k = ready || combo && (b.last === i || b.tgt === i) ? 1 : p.st === 'throw' && b.sup && b.last === i && p.t < .3 ? 1 : 0; a.au = (a.au || 0) + (k * .75 - (a.au || 0)) * Math.min(1, dt * 14); u.aura.value.set(...new C(hex).toArray(), a.au);
      if (ready) { charge = [x, y + 1.4, p.z + 1, hex]; if (Math.random() < dt * 22) D.add(x + rnd(.8, -.8), y + .1, p.z + rnd(.3, -.3), 0, rnd(8, 4), 0, .12, .35, new C(hex), 2); }
      if (p.st === 'launch' && dt && Math.random() < dt * 40) D.add(x + rnd(.3, -.3), y + 1.2, p.z - .2, 0, .4, 0, .55, .5, new C('#fff6e8'), 3);
      if (p.st === 'dash') { if (Math.random() < dt * 26) D.add(p.x - Math.sign(p.vx) * .3, .12, p.z, -p.vx * .12, .9, 0, .42, .35, new C('#fff6e8'), 3); if (Math.random() < dt * 30) D.add(p.x - Math.sign(p.vx) * .5, rnd(2, .4), p.z, -p.vx * .5, 0, 0, .09, .2, WHITE, 2); }
      const frost = p.ice && u.ice.value < 1.5; if (frost && !a.ice) { a.ice = this.props.iceProto.clone(); a.ice.traverse(o => { o.frustumCulled = false; }); this.s.add(a.ice); a.iceT = 0; } if (a.ice) { a.ice.visible = !!frost; if (frost) { a.iceT = Math.min(1, (a.iceT || 0) + dt * 9); a.ice.position.set(p.x, 0, p.z); a.ice.scale.setScalar((.62 + .38 * a.iceT) * BIG); a.ice.traverse(o => { o.renderOrder = order(p.z) + .3; }); if (Math.random() < dt * 6) D.add(p.x + rnd(.9, -.9), rnd(2.4, .3), p.z + .5, 0, .2, 0, .3, .5, WHITE, 6); } else a.iceT = 0; }
      if (vis) items.push({ o: a.grp, i, at: new V(x, y + MID * BIG, p.z), span: SPAN * BIG });
    });
    // markers for the people on this screen, and the current target
    const aim = M.named('aim', 'aim'); aim.visible = false; this.tags.forEach((g, k) => { g.visible = false; M.named('me' + k, 'ring').visible = false; });
    const setMark = (o, x, z_, R, col, k = 0, a = 1) => { o.visible = true; o.position.set(x, .035, z_); o.scale.setScalar(R); o.material.uniforms.c.value.set(col); o.material.uniforms.k.value = k; o.material.uniforms.a.value = a; };
    locals.forEach((l, k) => { const p = m.p[m.ctl[l.team]]; if (!p || p.st === 'ko' || m.over) return; const g = this.tags[k]; g.visible = !frozen; g.position.set(p.x, p.y + 3.95 * BIG + Math.round(sin(t * 6) * 2) * .04, p.z); setMark(M.named('me' + k, 'ring'), p.x, p.z, 1.25, k ? '#3f8cff' : '#ffe02e');
      if (b.st === 'held' && b.own === p.i) { const q = m.aim(p, l.input); if (q) setMark(aim, q.x, q.z, 1.05 + sin(t * 10) * .07, '#ff2d3d'); } });
    if (live && b.tgt >= 0 && m.p[b.tgt] && !combo && !['fan', 'lances', 'moons', 'split', 'drop', 'lob', 'unseen'].includes(K) && !['burrow', 'mirage', 'vanish'].includes(b.sup)) { const q = m.p[b.tgt]; setMark(aim, q.x, q.z, .95 + (1 - t * 4 % 1) * .6, b.sup === 'homing' ? '#ff2d3d' : '#ffffff'); }

    // the ring under whoever holds the ball shrinks as their time runs out, and a green ring marks who a pass would reach
    const own = b.st === 'held' && !m.over ? m.p[b.own] : null, left = m.remote ? b.lf ?? HOLD : m.left(), clk = M.named('hold', 'ring'), to = M.named('to', 'ring'); clk.visible = to.visible = false;
    if (own) { setMark(clk, own.x, own.z, 1.35 + left * .24, left < 2 ? '#ff3b2e' : left < 3 ? '#ffb52e' : '#ffffff', 0, left < 2 ? .6 + .4 * sin(t * 22) : .5); const l = locals.find(l => l.team === own.team && m.ctl[l.team] === own.i), q = l && m.mate(own, l.input); if (q) setMark(to, q.x, q.z, 1.5 + sin(t * 8) * .08, '#58e08a'); }
    if (b.st === 'pass' && m.p[b.tgt] && locals.some(l => l.team === b.team)) { const q = m.p[b.tgt]; setMark(to, q.x, q.z, 1.5, '#58e08a'); }

    const recv = M.named('recv', 'aim'); recv.visible = false; if (combo && m.p[b.tgt]) { const q = m.p[b.tgt], k = clamp(m.remote ? b.ph : b.t / b.T, 0, 1); setMark(recv, q.x, q.z, 1.2 + (1 - k) * 3, k > .74 ? '#ffffff' : P.color); }

    // ball
    const B = new V(b.x, Math.max(.36, b.y), b.z); if (b.st === 'held' && this.actors[b.own]) this.actors[b.own].palm(B); let sc = 1.7 * (b.sup === 'giant' ? b.r / .3 : Math.min(1.7, Math.max(.3, b.r) / .3));  if (b.sup === 'giant') { this.grow = Math.min(1, (this.grow || 0) + (frozen ? 0 : dt * 5)); sc = 1.7 + (sc * .95 - 1.7) * this.grow; } else this.grow = 0; if (combo) sc = 1.8 + (b.n || 0) * .08;
    const seen = !b.hid && !(b.sup === 'burrow' && b.ph) && !(b.sup === 'warp' && b.ph === 1), O = this.ballObj, bu = this.ball.u, spd = Math.hypot(b.vx, b.vz);
    if (!frozen) { O.rotation.z -= (b.vx || (live ? 9 * (b.dx || 1) : 0)) * dt * 1.1 / sc; O.rotation.x += (b.vz || 0) * dt * .9; } O.position.copy(B); O.scale.setScalar(sc); O.updateMatrixWorld(true);
    this.ball.show(seen, false); this.ball.body.renderOrder = b.st === 'held' ? order(b.z) + .2 : order(b.z) + .1; bu.P.value.copy(B); bu.tint.value.set(b.sup === 'giant' ? '#c99a62' : b.sup === 'bear' ? '#c9a27a' : b.sup === 'petrify' ? '#e8d8a8' : b.sup === 'meteor' ? '#bfe9ff' : b.sup === 'freeze' ? '#8fe4ff' : '#ffffff'); bu.aura.value.set(...new C(P ? P.color : '#fff').toArray(), P && live ? 1 : 0); if (seen) items.push({ o: O, i: 12, at: B, span: SPAN });
    const blob = M.named('ball', 'blob'); blob.visible = b.st !== 'held' && !(b.sup === 'burrow' && b.ph) && b.hid !== 2; if (blob.visible) setMark(blob, b.x + .1, b.z, Math.max(.42, .75 * sc / 1.7 - b.y * .02), '#000', 0, .8);
    this.decoy.forEach((s, i) => { const d = live && b.decoy[i], q = this.trail2[i]; s.show(!!d && K !== 'moons', false); const mn = this.discs.named('moon' + i, 'slash'); mn.visible = !!d && K === 'moons'; if (d && !(d.w > 0)) { const pc = K === 'fan' ? FIESTA[i % 6] : P?.color || '#fff'; if (mn.visible) { mn.position.set(d.x, d.y, d.z); mn.material.uniforms.sz.value.set(1.7, 1.7); mn.material.uniforms.r.value = t * 16 * (i ? 1 : -1); mn.material.uniforms.c.value.set(pc); mn.material.uniforms.k.value = .05; } s.u.P.value.set(d.x, d.y, d.z); s.u.aura.value.set(...new C(pc).toArray(), .8); s.body.renderOrder = order(d.z); if (!frozen) q.push(d.x, d.y, d.z); q.m.uniforms.m.value = K === 'lances' ? 1 : 4; q.m.uniforms.t.value = t; q.m.uniforms.c.value.set(pc); q.build(this.cam, K === 'lances' ? .16 : .45); if (Math.random() < dt * 10) D.add(d.x, d.y, d.z, 0, .6, 0, .18, .45, K ? new C(pc) : GOLD, EL[b.sup] ?? 6, EL[b.sup] === 4 ? 9 : 0); } else { s.show(false); q.clear(); } });

    // the powers in flight
    const X = this.props, step = dt > 0 && !frozen, col = P ? new C(P.color) : WHITE, chance = n => step && Math.random() < dt * n; X.mound.visible = false; const hole = this.discs.named('hole', 'hole'), clock = this.discs.named('clock', 'clock'), slash = this.discs.named('slash', 'slash'); hole.visible = clock.visible = slash.visible = false; let bl = 0, bc = P ? P.color : '#ffffff', grey = 0;
    const T = TRAIL[b.sup], tr = this.trail; if (live && (T || !b.sup && spd > 13)) { const hot = Math.min(5, (b.heat || 0) + (b.combo || 0)), [k, w, c2] = T || [4, .46 + hot * .06]; tr.m.uniforms.m.value = k; tr.m.uniforms.c.value.set(P ? P.color : ['#ffffff', '#ffffff', '#fff2a0', '#ffd23f', '#ff9a3c', '#ff5a2a'][hot]); tr.m.uniforms.c2.value.set(c2 || '#fff'); tr.m.uniforms.t.value = t; if (step && !(b.hid === 2)) tr.push(b.x, Math.max(.2, b.y), b.z); tr.build(this.cam, w * (combo ? .7 : 1)); if (!combo && b.decoy.length && b.hid === 2 || b.hid === 1) tr.clear(); if (b.sup === 'burrow' && b.ph) tr.o.visible = false; } else if (tr.pts.length) { tr.pts.pop(); tr.pts.pop(); if (tr.pts.length > 1) tr.build(this.cam, .3); else tr.clear(); }
    if (live && b.sup) {
      const s = b.sup, out = seen && b.hid !== 2, spin = (R, v, k) => { slash.visible = out; slash.position.copy(B); slash.material.uniforms.sz.value.set(R, R); slash.material.uniforms.r.value = t * v; slash.material.uniforms.c.value.set(P.color); slash.material.uniforms.k.value = k; }; bl = b.hid ? 0 : 1.2;
      if (EL[s] !== undefined && out && chance(20)) { const e = EL[s]; D.add(b.x, b.y, b.z, rnd(1.5, -1.5) - (b.vx || 0) * .08, rnd(1.5, -.3), rnd(1.5, -1.5) - (b.vz || 0) * .08, e === 1 ? .38 : .17, .35, Math.random() < .35 ? WHITE : col, e, e === 4 || e === 7 ? 9 : 0); }
      if (s === 'curve' || s === 'boomerang') spin(.95, s === 'curve' ? -22 : 28, .2); if (s === 'twister') spin(1.15, 34, .15); if (K === 'spiral' && b.ph) spin(1, 24, .2);
      if (b.hid === 1 && K !== 'drop') { blob.scale.setScalar(.95); blob.material.uniforms.a.value = 1; if (step && t - (this.ripT || 0) > .11) { this.ripT = t; M.put('shock', b.x, b.z, .85, .35, '#ffffff'); } }   // unseen balls still ripple the floor
      if (s === 'zigzag' && chance(16)) { const o = tr.pts[6]; if (o) this.zap(B, o, P.color, .06, .9); }
      if (s === 'skip' && b.y < .7 && step && t - (this.skipT || 0) > .15) { this.skipT = t; M.put('shock', b.x, b.z, 1.2, .3, P.color); }
      if (s === 'burrow' && b.ph >= 1) { const o = X.mound; o.visible = true; o.position.set(b.x, 0, b.z); o.scale.setScalar(b.ph === 2 ? 1.2 + sin(t * 60) * .1 : .7); o.material.uniforms.c.value.set('#a87a4a'); if (chance(24)) D.add(b.x, .3, b.z, rnd(3, -3), rnd(5, 2), rnd(2, -2), .16, .6, new C(Math.random() < .5 ? '#b9844e' : '#7a5232'), 4, 20); }
      if (K === 'roll' && chance(22)) D.add(b.x, .1, b.z, -(b.vx || 0) * .05, 1, 0, .28, .35, new C('#fff0d8'), 3, 0, 2);
      if (K === 'pull') { hole.visible = out; hole.position.copy(B); hole.renderOrder = order(b.z) + .5; hole.material.uniforms.sz.value.set(1.25, 1.25); hole.material.uniforms.c.value.set(P.color); if (chance(26)) { const A = rnd(6.28); D.add(b.x + cos(A) * 4, .3, b.z + sin(A) * 4, -cos(A) * 8, .8, -sin(A) * 8, .1, .4, col, 2); } }
      if (s === 'stopgo' && b.ph === 1 || K === 'behind' && b.ph === 1) { clock.visible = true; clock.position.copy(B); clock.material.uniforms.sz.value.set(1.1, 1.1); clock.material.uniforms.c.value.set(P.color); }
    }
    // where a ball from the sky will land, and where a loose ball comes down
    const fall = live && !combo && b.mk?.[0], spot = M.named('fall', 'aim'); spot.visible = false; if (fall) setMark(spot, fall.x, fall.z, fall.r * (1 + fall.w * .9), '#ff2d3d');
    if (b.st === 'loose' && !m.remote && b.y > .8) { const T = (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 36 * (b.y - .3)))) / 18; setMark(spot, b.x + b.vx * T, b.z + b.vz * T, .55 + T * .5, '#ffffff', 0, .8); }
    if (live && b.sup === 'burrow' && b.ph === 2) setMark(spot, b.x, b.z, 1.35, '#ff2d3d');
    for (const q of this.bolts) if (q.life > 0) { q.life -= dt; q.m.uniforms.t.value = t; if (q.life <= 0) q.clear(); }

    // air, confetti and crowd
    const L = this.look; if (L && dt > 0) { const n = { petal: 9, snow: 34, spark: 6, ember: 14 }[L.air]; if (Math.random() < dt * n) { const x = rnd(23, -23), k = L.air; if (k === 'petal') D.add(x - 4, rnd(8, 5), rnd(5, -9), rnd(2.6, 1), -1, rnd(.4, -.4), .12, 7, new C(Math.random() < .5 ? '#ffc4d8' : '#ff9fc0'), 5, .08); else if (k === 'snow') D.add(x, 9, rnd(13, -13), rnd(.6, -.8), rnd(-1.2, -2.2), 0, rnd(.09, .04), 6, WHITE, 5); else if (k === 'ember') D.add(Math.random() < .6 ? (Math.random() < .5 ? -22.1 : 22.1) + rnd(.4, -.4) : x, rnd(2.6, .4), Math.random() < .5 ? -18.2 : 11.2, rnd(.8, -.4), rnd(2, .8), 0, .09, 2.6, new C(L.airC), 0); else D.add(x, rnd(5, .4), rnd(4, -8), rnd(.4, -.4), rnd(.5, .1), 0, .12, 3, new C(L.airC), 0); }
      if (this.v === 'desert') for (const x of [-22.1, 22.1]) for (const q of [-18.2, 11.2]) if (Math.random() < dt * 13) D.add(x + rnd(.25, -.25), 2.35, q, rnd(.3, -.3), rnd(2.6, 1.6), 0, .62, .55, new C('#ff8a2a'), 1); }
    if (this.party > 0 && dt > 0) { this.party -= dt; for (let i = 0; i < 4; i++) if (Math.random() < dt * 40) D.add(rnd(16, -16), 9, rnd(5, -6), rnd(1, -1), rnd(-1, -3), 0, .14, 5, new C(['#ff3b2e', '#ffd23f', '#35c4f0', '#58e08a', '#ff5aa5'][Math.floor(rnd(5))]), 5, .6, .4); }
    this.excite = Math.max(m.over ? .85 : .14, this.excite - dt * .4); if (this.crowd) this.crowd.material.uniforms.ex.value = this.excite;

    // light from the ball, from hits, and from whoever is charging
    this.flashL = Math.max(0, this.flashL - dt * (8 + this.flashL * 4)); const setL = (i, x, y, z_, k, c) => { U.L.value[i].set(x, y, z_, k); U.Lc.value[i].set(c); }; setL(0, b.x, b.sup === 'meteor' && b.ph === 1 ? 5 : Math.max(.7, b.y), b.z + .6, bl * (1 + sin(t * 37) * .12), bc); if (this.lp) setL(1, ...this.lp, this.flashL, this.lc); if (charge) setL(2, charge[0], charge[1], charge[2], 1.6 + sin(t * 40) * .5, charge[3]); else U.L.value[2].w = 0;
    const eu = this.env.material.uniforms, want = combo ? .22 : live && b.sup ? .12 : 0; this.dim += (want - this.dim) * Math.min(1, dt * (want > this.dim ? 22 : 5)); eu.dim.value = this.dim; if (P) eu.wash.value.set(P.color).lerp(WHITE, .25);
    D.tick(adt, t); M.tick(adt, t); this.discs.tick(frozen ? dt * .7 : dt, t);
    // sprites are redrawn 24 times a second, like drawn animation; movement across the court stays smooth
    this.redraw += dt * 24; if (this.redraw >= 1) { this.sheet.draw(items, this.cam.quaternion); this.redraw = Math.min(.9, this.redraw % 1); }
    // finishing pass
    const f = this.fin.uniforms, S = f.sh.value; f.t.value = t; for (const s of S) s.w = 0; this.shocks = this.shocks.filter(s => (s.l -= dt) > 0); this.shocks.forEach((s, i) => { const k = 1 - s.l / s.L, [x, y] = this.uv(...s.p); S[i].set(x, y, s.R * (1 - (1 - k) ** 2), s.k * (1 - k)); });
    this.speed = Math.max(0, this.speed - dt * (frozen ? .5 : 5)); const c = this.zp && this.zw > .05 && !m.over ? this.uv(z.x, z.y + 2.4, z.z) : [.5, .5]; f.zc.value.set(c[0], c[1], this.calm ? 0 : this.speed * (frozen ? .035 : .03) + Math.min(.05, this.kick * .035)); f.sp.value.set(...(this.spc || WHITE).toArray(), this.calm ? 0 : this.speed > .3 && frozen ? .9 : 0); f.ab.value = this.calm ? 0 : .0015 + this.kick * .006; this.fl = Math.max(0, this.fl - dt * 6); f.fl.value.set(1, 1, 1, this.fl * .55); this.grey = (this.grey || 0) + (grey - (this.grey || 0)) * Math.min(1, dt * 14); f.grey.value = this.grey;
    this.comp.render(dt);
  }
  screen(x, y, z) { const [u, v] = this.uv(x, y, z); return [u * this.w + this.left, (1 - v) * this.h + this.top]; }
}
