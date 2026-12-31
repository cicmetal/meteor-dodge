// Effects: particles, floor marks, energy discs, ribbons and the power props. Everything is drawn in hard arcade steps
// (white-hot, bright, deep colour) and is brighter than white where it should glow.
import * as THREE from 'three';
const V = THREE.Vector3, C = THREE.Color;
export const NOISE = `
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return ns(p)*.55+ns(p*2.1+7.)*.3+ns(p*4.3+3.)*.15; }
vec3 hot(vec3 c,float v){ return v>.78?mix(c,vec3(1.),.8)*1.45:v>.52?mix(c,vec3(1.),.22)*1.25:v>.28?c*1.35:c*vec3(.62,.42,.66); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }`;
const mix = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };
export const premult = mix;

// ---- particles: glow 0, flame 1, streak 2, smoke 3, shard 4, petal 5, star 6, droplet 7 ----
export class Dust {
  constructor(scene, N = 1400) {
    this.N = N; this.i = 0; this.p = Array.from({ length: N }, () => ({ l: 0 })); const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [n, k] of [['P', 3], ['W', 3], ['D', 4], ['K', 4]]) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(N * k), k).setUsage(THREE.DynamicDrawUsage));
    this.m = new THREE.ShaderMaterial({ ...mix, uniforms: { t: { value: 0 } }, vertexShader: `attribute vec3 P,W; attribute vec4 D,K; varying vec2 u; varying vec4 d,k;
      void main(){ u=position.xy; d=D; k=K; vec4 m=viewMatrix*vec4(P,1.); vec2 q=position.xy*D.x; float ty=D.w;
        if(ty>1.5&&ty<2.5||ty>6.5){ vec2 v=(viewMatrix*vec4(W,0.)).xy; float L=length(v); vec2 a=L>.01?v/L:vec2(1.,0.); q=a*position.x*(D.x+L*.05)+vec2(-a.y,a.x)*position.y*D.x*.34; }
        else { float c=cos(D.y),s=sin(D.y); q=mat2(c,s,-s,c)*q; if(ty>3.5&&ty<5.5) q.x*=.35+.65*abs(sin(D.y*2.3+D.z*6.)); }
        m.xy+=q; gl_Position=projectionMatrix*m; }`, fragmentShader: `uniform float t; varying vec2 u; varying vec4 d,k; ${NOISE}
      void main(){ float r=length(u),life=d.z,a=0.; vec3 c=k.rgb; int ty=int(d.w+.5);
        if(ty==0){ a=pow(max(0.,1.-r),2.)*life; c*=1.6; }
        else if(ty==1){ float n=fb(u*2.4+vec2(d.y*9.,-t*3.)); float v=(1.-r)*1.25+n*.55-.5-(1.-life)*.72; if(v<.05) discard; a=1.; c=hot(c,v*1.35); }
        else if(ty==2){ float v=(1.-abs(u.y))*(1.-abs(u.x)); if(v<.12) discard; a=life; c=hot(c,.35+v); }
        else if(ty==3){ float n=fb(u*1.9+d.y*5.); if(r>.55+n*.5-(1.-life)*.75) discard; a=.92; c*=(u.y+u.x*-.5+n*.7>.25)?1.12:.74; }
        else if(ty==4){ if(abs(u.x)*1.2+abs(u.y)>.95) discard; a=1.; c*=u.x+u.y>0.?1.5:.8; }
        else if(ty==5){ if(length(u*vec2(1.,1.7))>.8) discard; a=min(1.,life*4.); c*=u.y>0.?1.08:.86; }
        else if(ty==6){ float s=max(1.-(abs(u.x)*7.+abs(u.y)),1.-(abs(u.y)*7.+abs(u.x))); s=max(s,.55-r*2.); if(s<.05) discard; a=1.; c=hot(c,.4+s); }
        else { if(r>.85) discard; a=.95; c=u.y>.1?vec3(1.3):c*1.3; }
        gl_FragColor=vec4(c*a,a*(1.-k.a)); }` });
    const o = this.o = new THREE.Mesh(g, this.m); o.frustumCulled = false; o.renderOrder = 60; scene.add(o);
  }
  add(x, y, z, vx, vy, vz, size, life, col, type = 0, grav = 0, drag = 0, grow = 0) { const q = this.p[this.i = (this.i + 1) % this.N]; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.s = size; q.l = q.L = life; q.c = col; q.ty = type; q.g = grav; q.d = drag; q.w = grow; q.r = Math.random() * 6.28; q.rv = (Math.random() - .5) * 9; }
  /** n pieces flying out from a point. dir squeezes them into a cone. */
  puff(x, y, z, n, sp, size, life, col, o = {}) { const { type = 0, grav = 0, drag = 0, up = .4, dir = null, grow = 0 } = o; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, e = Math.random() * 2 - 1 + up, s = sp * (.35 + Math.random() * .75); let X = Math.cos(a) * s, Y = e * s, Z = Math.sin(a) * s * .7; if (dir) { X = X * .45 + dir[0] * s * 1.3; Y = Y * .5 + dir[1] * s; Z = Z * .5 + dir[2] * s; } this.add(x, y, z, X, Y, Z, size * (.5 + Math.random() * .8), life * (.55 + Math.random() * .6), Array.isArray(col) ? col[i % col.length] : col, type, grav, drag, grow); } }
  tick(dt, t) {
    this.m.uniforms.t.value = t; const { P, W, D, K } = this.g.attributes; let n = 0;
    for (const q of this.p) { if (q.l <= 0) continue; q.l -= dt; if (q.l <= 0) continue; q.vy -= q.g * dt; if (q.d) { const k = Math.exp(-q.d * dt); q.vx *= k; q.vy *= k; q.vz *= k; } q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.r += q.rv * dt; if (q.y < .06 && q.vy < 0) { q.y = .06; q.vy *= -.35; q.vx *= .7; }
      const f = q.l / q.L, fade = q.ty === 0 || q.ty === 2 || q.ty === 6 ? Math.min(1, f * 1.7) : q.ty === 1 || q.ty === 3 ? .75 + (1 - f) * .5 : Math.min(1, f * 4); P.setXYZ(n, q.x, q.y, q.z); W.setXYZ(n, q.vx, q.vy, q.vz); D.setXYZW(n, q.s * fade * (1 + q.w * (1 - f)), q.r, f, q.ty); K.setXYZW(n, q.c.r, q.c.g, q.c.b, q.ty === 0 || q.ty === 2 || q.ty === 6 ? 1 : 0); n++; }
    this.g.instanceCount = n; for (const a of [P, W, D, K]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}
// ---- flat marks on the floor ----
const MARK = { ring: 0, aim: 1, area: 2, crack: 3, shock: 4, rune: 5, blob: 6, glow: 7, scorch: 8 };
const markMat = () => new THREE.ShaderMaterial({ ...mix, uniforms: { t: { value: 0 }, k: { value: 0 }, m: { value: 0 }, c: { value: new C() }, a: { value: 1 }, s: { value: 0 } }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'varying vec2 u; void main(){ u=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x,0.,-position.y,1.); }', fragmentShader: `uniform float t,k,a,s; uniform int m; uniform vec3 c; varying vec2 u; ${NOISE}
  float band(float d,float w){ return smoothstep(w,w*.55,abs(d)); }
  void main(){ float r=length(u),th=atan(u.y,u.x),v=0.,al=0.; vec3 q=c*1.14;
    if(m==0){ v=band(r-.78,.1)*step(.18,abs(sin(th*2.+t*3.))); al=.9; }
    else if(m==1){ v=band(r-.72,.08); float x=abs(sin(th*2.+t*2.)); v=max(v,(x<.16&&r>.5&&r<.98)?1.:0.); v=max(v,band(r-.12,.12)); al=.95; }
    else if(m==2){ float p=fract(t*2.2); v=band(r-.94,.055); v=max(v,step(r,.92)*(.22+.25*step(.5,fract((u.x+u.y)*4.+t*1.6)))); v=max(v,band(r-.92*(1.-p),.05)*.9); al=.85; }
    else if(m==3){ float n=0.; for(int i=0;i<3;i++){ float f=float(i); float g=abs(fract(th/6.2832*(4.+f*2.)+f*.37+s+(ns(vec2(r*7.+f*9.,s*5.))-.5)*.6)-.5); n=max(n,step(g,.10*(1.-r*(1.+f*.25)))); } if(max(n,step(r,.14))<.5||r>.95) discard; al=1.-k*k; q=k<.35?mix(c*1.45,vec3(.05,.03,.06),k/.35):vec3(.05,.03,.06); gl_FragColor=vec4(q*al*a,al*a); return; }
    else if(m==4){ float R=.12+.86*(1.-pow(1.-k,3.)); float w=.16*(1.-k)+.015; v=band(r-R,w); v=max(v,step(r,R)*.14*(1.-k)); al=1.-k*k; q=mix(vec3(1.39),c*1.22,smoothstep(0.,.5,k)); }
    else if(m==5){ vec2 g=rot(t*.9)*u; float R=length(g); v=max(band(R-.93,.04),band(R-.74,.025)); float T=atan(g.y,g.x); for(int i=0;i<2;i++){ vec2 h=rot(float(i)*1.0472)*g; float tr=max(abs(h.x)*.866+h.y*.5,-h.y); v=max(v,band(tr-.36,.02)); } v=max(v,step(.76,R)*step(R,.91)*step(.5,fract(T*3.82))*step(.35,ns(vec2(floor(T*3.82),3.)))*.75); v=max(v,(1.-R)*.35*step(R,1.)); al=min(1.,(1.-k)*3.)*min(1.,k*8.); }
    else if(m==6){ v=smoothstep(1.,.35,r); gl_FragColor=vec4(0.,0.,0.,v*a); return; }
    else if(m==7){ v=pow(max(0.,1.-r),2.); gl_FragColor=vec4(c*v*a,0.); return; }
    else { v=smoothstep(.95,.35,r+fb(u*4.+s*9.)*.4-.2); al=(1.-k)*.55; gl_FragColor=vec4(vec3(.03,.02,.04)*v*al,v*al); return; }
    float A=v*al*a; if(A<.01) discard; gl_FragColor=vec4(q*A,A*.55); }` });
const quad = new THREE.PlaneGeometry(2, 2);
export class Marks {
  constructor(scene, n = 26) { this.free = []; this.o = Array.from({ length: n }, () => { const o = new THREE.Mesh(quad, markMat()); o.visible = false; o.frustumCulled = false; o.renderOrder = 12; scene.add(o); return Object.assign(o, { l: 0 }); }); this.fix = {}; this.scene = scene; }
  /** A mark that stays under control of the caller, looked up by name. */
  named(n, kind) { let o = this.fix[n]; if (!o) { o = this.fix[n] = new THREE.Mesh(quad, markMat()); o.frustumCulled = false; o.renderOrder = 11; o.material.uniforms.m.value = MARK[kind]; this.scene.add(o); } return o; }
  put(kind, x, z, R, life, col, y = .03) { const o = this.o.find(q => q.l <= 0) || this.o.reduce((a, b) => a.l < b.l ? a : b), u = o.material.uniforms; o.position.set(x, y, z); o.scale.setScalar(R); o.l = o.L = life; o.visible = true; u.m.value = MARK[kind]; u.c.value.set(col); u.s.value = Math.random() * 9; u.a.value = 1; o.renderOrder = kind === 'crack' || kind === 'scorch' ? 10 : 12; return o; }
  tick(dt, t) { for (const o of this.o) if (o.l > 0) { o.l -= dt; o.material.uniforms.t.value = t; o.material.uniforms.k.value = 1 - Math.max(0, o.l) / o.L; if (o.l <= 0) o.visible = false; } for (const n in this.fix) this.fix[n].material.uniforms.t.value = t; }
}
// ---- upright energy drawings that face the camera ----
const DISC = { burst: 0, shock: 1, hole: 2, portal: 3, clock: 4, slash: 5, tele: 6, flare: 7, ko: 8 };
const discMat = () => new THREE.ShaderMaterial({ ...mix, uniforms: { t: { value: 0 }, k: { value: 0 }, m: { value: 0 }, c: { value: new C() }, s: { value: 0 }, a: { value: 1 }, r: { value: 0 }, sz: { value: new THREE.Vector2(1, 1) } }, vertexShader: 'uniform vec2 sz; uniform float r; varying vec2 u; void main(){ u=position.xy; vec4 m=modelViewMatrix*vec4(0.,0.,0.,1.); float c=cos(r),s=sin(r); m.xy+=mat2(c,s,-s,c)*(position.xy*sz); gl_Position=projectionMatrix*m; gl_Position.z-=.02*gl_Position.w; }', fragmentShader: `uniform float t,k,s,a; uniform int m; uniform vec3 c; varying vec2 u; ${NOISE}
  void main(){ float r=length(u),th=atan(u.y,u.x); vec3 q=c; float A=0.,sol=0.;
    if(m==0){ float n=0.; for(int i=0;i<2;i++){ float f=11.+float(i)*6.; float x=th/6.2832*f+s*3.; float id=floor(x); n=max(n,(1.-abs(fract(x)-.5)*2.)*(.55+.45*h1(vec2(id,s*7.)))); } float R=.25+.85*(1.-pow(1.-k,4.)); float e=R*(.34+.66*n); float in_=R*k*1.05; if(r>e||r<in_*.8) discard; A=1.; sol=1.; q=r<e*.58?vec3(1.62):r<e*.8?mix(c,vec3(1.),.35)*1.39:c*1.14; }
    else if(m==1){ float R=.1+.88*(1.-pow(1.-k,3.)); A=smoothstep(.16*(1.-k)+.012,.0,abs(r-R))*(1.-k*k); q=mix(vec3(1.45),c*1.28,k); sol=.3; }
    else if(m==2){ float sp=th+5./(r+.25)-t*7.; float d=fb(vec2(sp*1.4,r*5.-t*2.)); float ring=smoothstep(.98,.42,r)*smoothstep(.30,.40,r); float v=ring*(.35+d); if(r<.33){ A=1.; sol=1.; q=vec3(.01,0.,.03); if(r>.295) q=vec3(1.7,1.4,1.8); } else { v=floor(v*5.)/5.; if(v<.18) discard; A=min(1.,v*1.5); sol=.6; q=hot(mix(c,vec3(.3,1.,.95),step(.62,d)),v*1.05); } float jet=step(abs(u.y+u.x*.12),.028*(1.-abs(u.x)))*step(.3,r); if(jet>.5){ A=1.; q=vec3(1.6,1.3,1.7); } }
    else if(m==3){ float sp=th*2.+4.*r+t*6.; float d=fb(vec2(sp,r*4.+t)); if(r>.97) discard; if(r>.80){ A=1.; sol=1.; q=hot(c,.55+.45*sin(th*9.-t*18.)); } else { A=1.; sol=1.; q=mix(vec3(.03,.02,.12),c*.9,floor(smoothstep(.2,.85,d*(.4+r))*4.)/4.); if(d>.68) q=c*1.34; } }
    else if(m==4){ A=0.; float R=smoothstep(.05,.02,abs(r-.9))+smoothstep(.03,.01,abs(r-.74)); float x=abs(fract(th/6.2832*12.)-.5); if(x>.42&&r>.77&&r<.88) R=1.; vec2 p=rot(-t*9.)*u,p2=rot(-t*1.7)*u; if(abs(p.x)<.028&&p.y>0.&&p.y<.66||abs(p2.x)<.04&&p2.y>0.&&p2.y<.42||r<.07) R=1.; A=min(1.,R); q=c*1.34; if(A<.1){ if(r<.9){ A=.22; q=c*.5; } else discard; } }
    else if(m==5){ float x=th/3.1416; float w=.30*(1.-abs(x))*(1.-k); float d=abs(r-.76); if(abs(x)>.62||d>w) discard; A=1.; sol=.8; q=d<w*.45?vec3(1.56):c*1.28; }
    else if(m==6){ float y=u.y*.5+.5; float w=(.5-.25*y)*(1.-k); float d=abs(u.x); if(d>w) discard; A=(1.-k)*.9; q=d<w*.4?vec3(1.45):c*1.28; }
    else if(m==7){ float v=max(0.,.045/(abs(u.y)*3.+.04)*(1.-abs(u.x))-.12)+max(0.,.03/(abs(u.x)*4.+.04)*(1.-abs(u.y))-.1)+pow(max(0.,1.-r),3.)*1.2; A=v*(1.-k); q=mix(c,vec3(1.),.35)*1.34; gl_FragColor=vec4(q*A*a,0.); return; }
    else { float n=fb(u*3.+vec2(0.,-t*3.)); if(r+n*.4>.9*(1.-k)) discard; A=1.; sol=1.; q=c; }
    A*=a; if(A<.01) discard; gl_FragColor=vec4(q*A,A*sol); }` });
export class Discs {
  constructor(scene, n = 26) { this.o = Array.from({ length: n }, () => { const o = new THREE.Mesh(quad, discMat()); o.visible = false; o.frustumCulled = false; o.renderOrder = 58; scene.add(o); return Object.assign(o, { l: 0 }); }); this.fix = {}; this.scene = scene; }
  named(n, kind, order = 57) { let o = this.fix[n]; if (!o) { o = this.fix[n] = new THREE.Mesh(quad, discMat()); o.frustumCulled = false; o.renderOrder = order; o.visible = false; o.material.uniforms.m.value = DISC[kind]; this.scene.add(o); } return o; }
  put(kind, x, y, z, w, life, col, h = w, r = 0) { const o = this.o.find(q => q.l <= 0) || this.o[0], u = o.material.uniforms; o.position.set(x, y, z); o.l = o.L = life; o.visible = true; u.sz.value.set(w, h); u.m.value = DISC[kind]; u.c.value.set(col); u.s.value = Math.random(); u.r.value = r; u.k.value = 0; u.a.value = 1; o.renderOrder = 58; return o; }
  tick(dt, t) { for (const o of this.o) if (o.l > 0) { o.l -= dt; o.material.uniforms.t.value = t; o.material.uniforms.k.value = 1 - Math.max(0, o.l) / o.L; if (o.l <= 0) o.visible = false; } for (const n in this.fix) this.fix[n].material.uniforms.t.value = t; }
}
// ---- ribbons: ball trails and lightning ----
export class Ribbon {
  constructor(scene, n = 30, kind = 0) {
    this.n = n; this.pts = []; const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 4), 2).setUsage(THREE.DynamicDrawUsage)); const ix = []; for (let i = 0; i < n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(ix);
    this.m = new THREE.ShaderMaterial({ ...mix, uniforms: { t: { value: 0 }, c: { value: new C() }, c2: { value: new C() }, m: { value: kind }, a: { value: 1 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: `uniform float t,a; uniform int m; uniform vec3 c,c2; varying vec2 v; ${NOISE}
      void main(){ float e=1.-abs(v.y*2.-1.),k=v.x; vec3 q; float A=1.,s=.75;
        if(m==0){ float n=fb(vec2(k*7.-t*7.,v.y*3.)); float x=e*1.15+n*.7-.35-(k*1.15); if(x<.08) discard; q=hot(c,x*1.2); }
        else if(m==1){ if(e<.12) discard; q=e>.5?vec3(1.67):c*1.39; A=1.; s=.5; }
        else if(m==2){ float n=fb(vec2(k*5.-t*2.,v.y*1.5)); A=smoothstep(0.,.5,e)*(1.-k)*(.45+.55*step(.45,n)); q=mix(c,c2,step(.5,fract(k*2.5+n)))*1.25; s=.25; }
        else if(m==3){ float b=fract(k*5.-t*4.); A=step(.2,e)*(1.-k); q=(b<.5?c:c2)*1.20; s=.8; }
        else if(m==5){ float w=(1.-k*.75); if(e<.08+.5*k) discard; float sc=fract(k*13.-t*2.+abs(v.y-.5)*1.6); q=e<.26+.5*k?vec3(1.5):sc<.28?c*.55:mix(c*.95,c2*1.25,smoothstep(.2,.9,1.-v.y)); s=.9; A=.95; }
        else { A=smoothstep(0.,.35,e)*(1.-k)*(1.-k)*.55; q=c*1.2; s=.2; }
        A*=a; gl_FragColor=vec4(q*A,A*s); }` });
    this.o = new THREE.Mesh(g, this.m); this.o.frustumCulled = false; this.o.renderOrder = 55; this.o.visible = false; scene.add(this.o);
  }
  clear() { this.pts.length = 0; this.o.visible = false; }
  push(x, y, z) { const q = this.pts[0]; if (q && Math.hypot(q.x - x, q.y - y, q.z - z) > 6) this.pts.length = 0; this.pts.unshift(new V(x, y, z)); if (this.pts.length > this.n) this.pts.pop(); }
  build(cam, width, taper = true) {
    const P = this.g.attributes.position, U = this.g.attributes.uv, p = this.pts, L = p.length; this.o.visible = L > 1; if (L < 2) return; const d = new V(), e = new V();
    for (let i = 0; i < this.n; i++) { const j = Math.min(i, L - 1), a = p[Math.max(0, j - 1)], b = p[Math.min(L - 1, j + 1)]; d.copy(a).sub(b); e.copy(cam.position).sub(p[j]); d.cross(e).normalize().multiplyScalar(width * (taper ? 1 - .55 * j / L : 1)); const k = j / (L - 1); P.setXYZ(i * 2, p[j].x + d.x, p[j].y + d.y, p[j].z + d.z); P.setXYZ(i * 2 + 1, p[j].x - d.x, p[j].y - d.y, p[j].z - d.z); U.setXY(i * 2, k, 0); U.setXY(i * 2 + 1, k, 1); } P.needsUpdate = U.needsUpdate = true;
  }
  /** A fresh jagged bolt between two points. */
  bolt(cam, a, b, width, wild) { this.pts = Array.from({ length: 12 }, (_, i) => { const k = i / 11, w = Math.sin(k * Math.PI) * wild; return new V(a.x + (b.x - a.x) * k + (Math.random() - .5) * w, Math.max(.05, a.y + (b.y - a.y) * k + (Math.random() - .5) * w), a.z + (b.z - a.z) * k + (Math.random() - .5) * w * .5); }); this.build(cam, width, false); }
}
// ---- power props ----
const prop = (frag, extra = {}, vert = '') => new THREE.ShaderMaterial({ ...mix, depthWrite: false, uniforms: { t: { value: 0 }, c: { value: new C('#fff') }, a: { value: 1 }, ...extra }, vertexShader: `uniform float t; varying vec2 v; varying vec3 n,w; ${NOISE} void main(){ v=uv; vec3 p=position; ${vert} n=normalize(normalMatrix*normal); vec4 q=modelMatrix*vec4(p,1.); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }`, fragmentShader: `uniform float t,a; uniform vec3 c; varying vec2 v; varying vec3 n,w; ${NOISE} void main(){ ${frag} }` });
export function props(scene) {
  const out = {}, add = (n, o, order = 50) => { o.traverse(q => { q.renderOrder = order; q.frustumCulled = false; }); o.visible = false; scene.add(o); out[n] = o; return o; };
  { const G = new THREE.Group(), m = prop(`vec3 e=normalize(cameraPosition-w); float f=1.-abs(dot(normalize(cross(dFdx(w),dFdy(w))),e)); vec3 q=mix(vec3(.18,.55,.95),vec3(.75,.97,1.),step(.35,f)); if(f>.72) q=vec3(1.7); float A=f>.72?.9:f>.35?.62:.42; gl_FragColor=vec4(q*A,A);`), P = [[0, 0, 0, .62, 2.9, 0, 0], [.55, 0, .25, .38, 1.9, -.28, .1], [-.55, 0, .2, .4, 2.1, .26, .08], [.2, 0, .55, .3, 1.2, -.12, .35], [-.35, 0, .5, .28, 1, .2, .3], [.75, 0, -.1, .25, 1.1, -.5, 0], [-.8, 0, -.1, .25, 1.2, .5, 0]];
    for (const [x, y, z, r, h, rz, rx] of P) { const g = new THREE.CylinderGeometry(r * .55, r, h * .8, 6, 1), tip = new THREE.ConeGeometry(r * .55, h * .24, 6); tip.translate(0, h * .52, 0); for (const q of [g, tip]) { const o = new THREE.Mesh(q, m); o.position.set(x, h * .4, z); o.rotation.set(rx, 0, rz); G.add(o); } } out.iceProto = G; }
  { const g = new THREE.IcosahedronGeometry(.95, 2); const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const k = 1 + .16 * Math.sin(P.getX(i) * 9 + P.getZ(i) * 7) * Math.cos(P.getY(i) * 8); P.setXYZ(i, P.getX(i) * k, Math.max(0, P.getY(i) * .62 * k), P.getZ(i) * k); } add('mound', new THREE.Mesh(g, prop(`vec3 N=normalize(cross(dFdx(w),dFdy(w))); float d=dot(N,normalize(vec3(-.5,.7,.5))); vec3 q=c*(d>.55?1.25:d>.1?.8:.42); gl_FragColor=vec4(q,1.);`)), 14); }
  return out;
}
