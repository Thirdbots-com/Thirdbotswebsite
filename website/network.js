/* Thirdbots intelligent network background. Live 3D, no libraries.
   Use: <canvas id="net"></canvas> then ThirdbotsNetwork(document.querySelector('#net')) */
(() => {
const COMMON = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uT; uniform vec4 uCam;
const float F = 1.6, FOCUS = 8.5;
const vec3 SILVER = vec3(.769,.792,.824), ICE = vec3(.545,.616,.686), GOLD = vec3(.773,.655,.475);
vec3 drift(vec3 p){ return p + .16*sin(uT*.13 + p.yzx*.9 + p.zxy*.37) + .05*sin(uT*.29 + p.zxy*2.1); }
mat3 rot(){ float a=uCam.x, b=uCam.y, ca=cos(a), sa=sin(a), cb=cos(b), sb=sin(b);
  return mat3(ca,0.,-sa, 0.,1.,0., sa,0.,ca) * mat3(1.,0.,0., 0.,cb,sb, 0.,-sb,cb); }
vec3 view(vec3 p){ vec3 q = rot()*(p - vec3(0,0,10.)) + vec3(0,0,10.); q.xy += uCam.zw; return q; }
vec2 toPx(vec3 p){ return p.xy/max(p.z,.3)*F*uRes.y*.5; }
float blurPx(float d){ return abs(1./d - 1./FOCUS)*uRes.y*.036; }
float haze(float d){ return exp(-max(d-6.,0.)*.085)*smoothstep(1.6,3.4,d); }
// quiet area behind the centred words at the top of the page
float quiet(vec2 px){ vec2 s = px/(uRes*.5); bool tall = uRes.x < uRes.y;
  vec2 c = vec2(0.,.12), r = tall ? vec2(1.3,.8) : vec2(.98,.86);
  return mix(.07, 1., smoothstep(.5,1.3,length((s-c)/r)))*mix(.3, 1., smoothstep(-.7,.15,s.y)); }
// a dark studio with two soft boxes and one faint warm strip, seen as reflections
vec3 studio(vec3 n, vec3 v){ vec3 r = reflect(-v, n);
  float key = smoothstep(.55,.98,dot(r,normalize(vec3(-.45,.8,-.35))));
  float side = smoothstep(.72,.99,dot(r,normalize(vec3(.9,.15,-.3))));
  float warm = smoothstep(.86,.995,dot(r,normalize(vec3(.35,-.75,-.4))));
  float sky = .5+.5*r.y;
  return SILVER*(.05 + .13*sky*sky + 1.05*key + .5*side) + GOLD*warm*.34; }
`;
const EDGE_V = COMMON + `
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec3 aC; layout(location=3) in vec4 aS;
out vec2 vUV; out vec3 vT, vP; out vec4 vS; out float vGain, vD, vLen, vQ, vW;
const float N = 18.;
void main(){
  float u = float(gl_VertexID/2)/N, side = float(gl_VertexID%2)*2.-1.;
  vec3 A = drift(aA), B = drift(aB), C = aC*(1.+.18*sin(uT*.17+aS.x*6.28));
  vec3 p = view(mix(A,B,u) + C*4.*u*(1.-u)), t = rot()*normalize(B-A + C*4.*(1.-2.*u));
  vec2 s = toPx(p), s2 = toPx(p + t*.02); vec2 d = s2-s; d = length(d)>1e-5 ? normalize(d) : vec2(1,0);
  float w = aS.y*F*uRes.y*.5/max(p.z,.3), b = blurPx(max(p.z,.5)), full = w + b, hw = full + 1.;
  s += vec2(-d.y,d.x)*side*hw;
  vUV = vec2(u, side*hw/max(full,.75)); vT = t; vP = p; vS = aS; vD = p.z; vLen = length(B-A);
  vGain = min(1., w*1.5/max(full,.75)); vW = full; vQ = quiet(s);
  gl_Position = vec4(s/(uRes*.5), 0., 1.);
}`;
const EDGE_F = COMMON + `
in vec2 vUV; in vec3 vT, vP; in vec4 vS; in float vGain, vD, vLen, vQ, vW; out vec4 o;
void main(){
  float x = abs(vUV.y), aa = fwidth(vUV.y), cov = 1.-smoothstep(1.-aa,1.+aa*.5,x);
  float soft = mix(exp(-x*x*2.6), 1., smoothstep(.45,.95,vGain)); cov *= soft;
  vec3 v = normalize(-vP), t = normalize(vT), sx = normalize(cross(t,v)), up = cross(sx,t);
  float thick = smoothstep(1.1,2.6,vW), k = clamp(vUV.y,-1.,1.)*.92*thick; vec3 n = normalize(sx*k + up*sqrt(1.-k*k)*sign(dot(up,v)));
  vec3 c = studio(n,v)*mix(.6,1.15,thick) + SILVER*mix(.34,.14,thick);
  // long glints that slide along the wire as the view moves
  vec3 h = normalize(v + normalize(vec3(-.4,.75,-.55))); float th = dot(t,h); c += SILVER*pow(max(1.-th*th,0.),40.)*1.25;
  vec3 h2 = normalize(v + normalize(vec3(.6,-.5,-.6))); float t2 = dot(t,h2); c += GOLD*pow(max(1.-t2*t2,0.),60.)*1.5*step(.8,vS.w);
  c *= .74; c *= vec3(.95,1.,1.045); c = c/(1.+max(max(c.r,c.g),c.b)*.42);
  c *= smoothstep(-.02,.16,vUV.x)*smoothstep(1.02,.84,vUV.x)*.72+.28;
  float a = clamp(vGain,0.,1.)*cov*haze(vD);
  float pulse = 0.;
  if (vS.z > .5) { float go = fract(uT*(.028+.03*vS.w) + vS.x)*2.2 - .4, e = (vUV.x-go)*vLen;
    pulse = exp(-e*e*(e>0. ? 90. : 7.))*smoothstep(0.,.08,vUV.x)*smoothstep(1.,.92,vUV.x); }
  c += (ICE*1.2+vec3(.05,.13,.22))*pulse*1.35;
  a *= vQ; o = vec4(c*a, a*mix(.55,.9,thick*smoothstep(.5,.9,vGain)));
}`;
const NODE_V = COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec4 aS;
out vec2 vQ2; out vec4 vS; out float vR, vB, vD, vQ, vAct; out vec3 vP;
void main(){
  vec2 q = vec2(gl_VertexID&1, gl_VertexID>>1)*2.-1.; vec3 p = view(drift(aP));
  float r = aS.y*F*uRes.y*.5/max(p.z,.3), b = blurPx(max(p.z,.5));
  float act = aS.z > .5 ? pow(.5+.5*sin(uT*(.22+.16*aS.x)+aS.x*40.),5.) : 0.;
  float ext = (r + b + 1.5)*(aS.z > .5 ? 5. : 1.15); vec2 s = toPx(p);
  vQ2 = q*ext; vS = aS; vR = r; vB = b; vD = p.z; vP = p; vAct = act; vQ = quiet(s);
  gl_Position = vec4((s+q*ext)/(uRes*.5), 0., 1.);
}`;
const NODE_F = COMMON + `
in vec2 vQ2; in vec4 vS; in float vR, vB, vD, vQ, vAct; in vec3 vP; out vec4 o;
void main(){
  float d = length(vQ2), R = vR + vB*.8, e = max(1., vB*1.3);
  float cov = 1.-smoothstep(R-e*.5, R+e*.5, d); float gain = clamp(vR*vR/(R*R)*1.7,0.,1.);
  vec2 k = vQ2/max(R,.5); float kk = min(dot(k,k),.98); vec3 n = vec3(k, -sqrt(1.-kk)), v = normalize(-vP);
  vec3 c = studio(n,v)*1.15 + SILVER*.05; c += SILVER*pow(1.-max(dot(n,v),0.),3.)*.22;
  if (vS.w > .9) c = mix(c, c*GOLD*1.9+GOLD*.12, .85);
  c += (ICE*1.15+vec3(.08,.13,.18))*vAct*(.55+.45*max(dot(n,v),0.));
  float a = cov*gain, g = 0.;
  if (vS.z > .5) { float h = d/(R*5.); g = exp(-h*h*9.)*(1.-smoothstep(.7,1.,h))*vAct*.5*gain; }
  float f = haze(vD)*vQ; o = vec4((c*a + ICE*g)*f, a*f*.95);
}`;
const BACK_V = `#version 300 es
void main(){ gl_Position = vec4(vec2(gl_VertexID&1, gl_VertexID>>1)*4.-1., 0., 1.); }`;
const BACK_F = COMMON + `
out vec4 o; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec2 s = gl_FragCoord.xy/uRes*2.-1.; s.x *= min(uRes.x/uRes.y,2.)*.62;
  vec3 c = vec3(.0314,.0353,.0431);
  c = mix(c, vec3(.0667,.0784,.098)*1.12, exp(-dot(s-vec2(.62,.28),s-vec2(.62,.28))*1.5)*.95);
  c += vec3(.012,.0135,.016)*exp(-dot(s-vec2(-.5,.9),s-vec2(-.5,.9))*2.);
  c *= 1.-.42*smoothstep(.7,1.75,length(s));
  c += (h(gl_FragCoord.xy+fract(uT)*61.)-.5)*.0085; o = vec4(c,1.); }`;

function build() {
  let s = 20261223; const R = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const G = () => (R() + R() + R() + R() - 2) * .87, P = [], E = [], seen = new Set();
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const link = (i, j, o = {}) => { const k = i < j ? i + '-' + j : j + '-' + i; if (i === j || (!o.many && seen.has(k))) return; seen.add(k);
    const L = dist(P[i], P[j]), b = (o.bend ?? .15) * L; E.push({ i, j, c: [G() * b, G() * b, G() * b], w: o.w ?? .004 + R() * .003, p: R() < (o.pulse ?? .1) ? 1 : 0 }); };
  // meeting points: [across, up, distance, size, members]
  const hubs = [[.40, .16, 7.6, 1.25, 30], [.83, -.34, 9.5, 1.35, 26], [.70, .62, 12, 1.7, 28], [-.12, .66, 11, 1.3, 20], [.16, -.62, 10.5, 1.4, 22], [-.72, -.66, 9, 1.1, 16], [-.86, .5, 14, 1.8, 20], [.98, .2, 17, 2.4, 24], [.3, .05, 19, 2.6, 24]].map(([x, y, z, r, n]) => {
    const h = P.length, c = { x: x * z * 1.12, y: y * z * .63, z, r: .1 + R() * .03, a: 1, hub: 1 }; P.push(c);
    for (let i = 0; i < n; i++) { const q = r * (.45 + .75 * R()); let a = G(), b = G(), d = G(); const l = Math.hypot(a, b, d) || 1; P.push({ x: c.x + a / l * q, y: c.y + b / l * q, z: c.z + d / l * q * .9, r: .024 + R() * R() * .042, a: R() < .24 ? 1 : 0, c: h }); if (i % 5 < 4) link(h, P.length - 1, { bend: .16, pulse: .2, w: .0045 + R() * .003 }); }
    return h; });
  for (let i = 0; i < 400; i++) { const z = 5 + 20 * Math.pow(R(), .72); P.push({ x: (R() * 2 - 1) * z * 1.45, y: (R() * 2 - 1) * z * .82, z, r: .022 + R() * R() * .044, a: R() < .12 ? 1 : 0 }); }
  P.forEach((p, i) => { const n = P.map((q, j) => [p.c !== undefined && q.c !== p.c ? 1e9 : dist(p, q), j]).filter(([d, j]) => j !== i && d < 5).sort((a, b) => a[0] - b[0]); const k = p.hub ? 0 : p.c !== undefined ? 2 : 1 + (R() < .75) + (R() < .25); for (let m = 0; m < k && m < n.length; m++) link(i, n[m][1]); });
  // loose nodes reach into the nearest meeting point
  P.forEach((p, i) => { if (p.c !== undefined || p.hub || R() > .3) return; const h = hubs.slice().sort((a, b) => dist(p, P[a]) - dist(p, P[b]))[0]; if (dist(p, P[h]) < 7) link(i, h, { bend: .13, pulse: .2 }); });
  // long sweeping bundles between the meeting points
  [[0, 1], [0, 2], [0, 3], [0, 4], [1, 4], [1, 7], [2, 7], [2, 3], [3, 6], [4, 5], [5, 6], [0, 8], [8, 7]].forEach(([a, b]) => { const L = dist(P[hubs[a]], P[hubs[b]]), base = [G() * .2 * L, G() * .2 * L, G() * .14 * L], n = 6 + (R() * 6 | 0);
    for (let k = 0; k < n; k++) { link(hubs[a], hubs[b], { many: 1, pulse: .34, w: .0042 + R() * .0036 }); const q = .035 * L; E[E.length - 1].c = [base[0] + G() * q * 2, base[1] + G() * q * 2, base[2] + G() * q * 2]; } });
  // a few wires close to the camera, softly out of focus
  const near = [[.95, .9], [.55, 1.1], [1.15, .1], [.75, -.95], [.2, -1.15], [-.25, 1.15], [1.2, -.6]].map(([x, y]) => { const z = 3.5 + R() * 1.1; P.push({ x: x * z * 1.12, y: y * z * .63, z, r: .03 + R() * .02, a: R() < .3 ? 1 : 0 }); return P.length - 1; });
  [[0, 1], [0, 2], [2, 6], [6, 3], [3, 4], [1, 5]].forEach(([a, b]) => link(near[a], near[b], { bend: .2, pulse: .5, w: .0075 }));
  link(near[2], hubs[0], { bend: .16, pulse: 1, w: .006 }); link(near[3], hubs[4], { bend: .16, pulse: 1, w: .006 });
  E.sort((a, b) => (P[b.i].z + P[b.j].z) - (P[a.i].z + P[a.j].z));
  const e = new Float32Array(E.length * 13), n = new Float32Array(P.length * 7);
  E.forEach((q, i) => { const a = P[q.i], b = P[q.j]; e.set([a.x, a.y, a.z, b.x, b.y, b.z, ...q.c, R(), q.w, q.p, R()], i * 13); });
  P.slice().sort((a, b) => b.z - a.z).forEach((p, i) => n.set([p.x, p.y, p.z, R(), p.r, p.a, p.hub ? .5 : R()], i * 7));
  return { e, n, ne: E.length, nn: P.length };
}

window.ThirdbotsNetwork = (canvas, opt = {}) => {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: !!opt.keep });
  if (!gl) { canvas.style.background = 'radial-gradient(60% 70% at 78% 36%,#111419,#08090b)'; return null; }
  const still = opt.time !== undefined || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prog = (v, f) => { const p = gl.createProgram(); for (const [k, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return { p, r: gl.getUniformLocation(p, 'uRes'), t: gl.getUniformLocation(p, 'uT'), c: gl.getUniformLocation(p, 'uCam') }; };
  let back, edge, node, va, vb, vn, d;
  const setup = () => {
    back = prog(BACK_V, BACK_F); edge = prog(EDGE_V, EDGE_F); node = prog(NODE_V, NODE_F); d = d || build();
    const vao = (data, sizes) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); const st = sizes.reduce((a, b) => a + b) * 4; let o = 0; sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st, o); gl.vertexAttribDivisor(i, 1); o += n * 4; }); return v; };
    vb = gl.createVertexArray(); va = vao(d.e, [3, 3, 3, 4]); vn = vao(d.n, [3, 4]); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };
  setup();
  let mx = 0, my = 0, cx = 0, cy = 0, W = 0, H = 0, clock = opt.time ?? 24, last = 0, raf = 0, seen = true, q = 1, slow = 0;
  const size = () => { const dpr = Math.min(devicePixelRatio || 1, 2) * q, w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr)); if (w !== W || h !== H) { W = canvas.width = w; H = canvas.height = h; gl.viewport(0, 0, W, H); } };
  const draw = () => {
    size(); const t = clock; cx += (mx - cx) * .03; cy += (my - cy) * .03;
    const cam = [Math.sin(t * .045) * .085 + cx * .045, Math.sin(t * .036 + 1) * .04 + cy * .03, Math.sin(t * .031 + 2) * .3, Math.cos(t * .027) * .16];
    const use = p => { gl.useProgram(p.p); gl.uniform2f(p.r, W, H); gl.uniform1f(p.t, t); gl.uniform4fv(p.c, cam); };
    use(back); gl.bindVertexArray(vb); gl.drawArrays(gl.TRIANGLES, 0, 3);
    use(edge); gl.bindVertexArray(va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 38, d.ne);
    use(node); gl.bindVertexArray(vn); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, d.nn);
  };
  const frame = now => { raf = 0; const dt = last ? now - last : 16; last = now; clock += Math.min(dt, 60) / 1000; draw();
    // if a device can't keep up, draw a little smaller instead of stuttering
    slow = dt > 30 && dt < 200 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45 && q > .55) { q *= .8; slow = 0; }
    go(); };
  const go = () => { if (!still && seen && !document.hidden && !raf) raf = requestAnimationFrame(frame); };
  const halt = () => { cancelAnimationFrame(raf); raf = 0; last = 0; };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; seen ? go() : halt(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => document.hidden ? halt() : go());
  new ResizeObserver(() => draw()).observe(canvas);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); halt(); });
  canvas.addEventListener('webglcontextrestored', () => { W = 0; setup(); draw(); go(); });
  if (matchMedia('(pointer:fine)').matches) addEventListener('pointermove', e => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  draw(); go();
  return { draw, at: t => { clock = t; draw(); }, lines: d.ne, nodes: d.nn, quality: () => q };
};

/* The website's own background: full strength at the top, faded back where people read, stronger again at the contact part. */
const c = document.getElementById('net');
if (c && !window.NET_MANUAL) {
  const hero = document.querySelector('.hero'), end = document.querySelector('#contact, .end');
  const fade = () => { const h = innerHeight; let o = hero ? 1 - .76 * Math.min(1, Math.max(0, (scrollY - h * .1) / (h * .6))) : .3;
    if (end) { const t = end.getBoundingClientRect(); if (t.top < h && t.bottom > 0) o = Math.max(o, .24 + .36 * Math.min(1, (h - t.top) / (h * .8))); }
    c.style.opacity = o.toFixed(3); };
  addEventListener('scroll', fade, { passive: true }); addEventListener('resize', fade); fade();
  try { ThirdbotsNetwork(c); } catch (e) { c.remove(); console.warn('Thirdbots: background not available', e); }
}
})();
