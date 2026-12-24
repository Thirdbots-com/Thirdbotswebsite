/* Thirdbots intelligent network background: a living mesh of straight silver lines, bright points,
   blurred depth and a little mist. Live 3D, no libraries. */
(() => {
const COMMON = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uT; uniform vec4 uM; uniform float uPx;
const float F = 1.6, FOCUS = 8.;
vec2 toPx(vec3 p){ return p.xy/max(p.z,.3)*F*uRes.y*.5; }
float blurPx(float d){ return max(abs(1./d - 1./FOCUS)-.012,0.)*uRes.y*.16; }
float haze(float d){ return exp(-max(d-8.,0.)*.075); }
// quiet area behind the centred words at the top of the page
float quiet(vec2 px){ vec2 s = px/(uRes*.5); bool tall = uRes.x < uRes.y;
  vec2 r = tall ? vec2(1.25,.72) : vec2(.8,.8);
  return .5*mix(.08, 1., smoothstep(.5,1.2,length((s-vec2(0.,.16))/r)))*mix(.36, 1., smoothstep(-.45,.25,s.y))*mix(.4, 1., 1.-smoothstep(.78,1.,s.y)); }
// the mesh wakes up a little around the mouse
float touch(vec2 px){ vec2 d = (px/(uRes*.5)-uM.xy)*vec2(uRes.x/uRes.y,1.); return uM.z*exp(-dot(d,d)*7.); }
`;
const LINE_V = COMMON + `
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec2 aS;
out float vU, vSide, vGain, vW, vL; out vec2 vS, vPx;
void main(){
  float u = float(gl_VertexID/2), side = float(gl_VertexID%2)*2.-1.;
  vec3 p = u < .5 ? aA : aB; vec2 a = toPx(aA), b = toPx(aB), d = b-a; vL = length(d); d = vL > 1e-4 ? d/vL : vec2(1,0);
  float w = uPx*clamp(8.5/p.z,.7,1.8)*.62, full = w + blurPx(p.z);
  vec2 s = toPx(p) + vec2(-d.y,d.x)*side*(full+1.);
  vU = u; vSide = side*(full+1.); vW = full; vGain = w/full*haze(p.z); vS = aS; vPx = toPx(p);
  gl_Position = vec4(s/(uRes*.5), 0., 1.);
}`;
const LINE_F = COMMON + `
in float vU, vSide, vGain, vW, vL; in vec2 vS, vPx; out vec4 o;
void main(){
  float x = abs(vSide), c = 1.-smoothstep(max(vW-1.,0.), vW+1., x);
  float t = touch(vPx), a = vS.x*c*vGain*quiet(vPx)*(.62+.9*t);
  float pulse = 0.;
  if (vS.y > .5) { float e = (vU - (fract(uT*.16+vS.y*7.31)*2.4-.5))*vL/(uPx*46.); pulse = exp(-e*e*(e > 0. ? 6. : .8)); }
  vec3 col = mix(vec3(.72,.77,.84), vec3(1.), t*.5)*a + vec3(.8,.9,1.)*pulse*c*vGain*quiet(vPx)*.9*min(vS.x*3.,1.);
  o = vec4(col, 0.);
}`;
const NODE_V = COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aS;
out vec2 vQ; out float vR, vB, vA, vGlow, vK; out vec2 vPx;
void main(){
  vec2 q = vec2(gl_VertexID&1, gl_VertexID>>1)*2.-1.; vPx = toPx(aP);
  vR = aS.x*F*uRes.y*.5/max(aP.z,.3); vR = max(vR, uPx*.55); vB = blurPx(aP.z); vK = aS.z;
  float act = pow(.5+.5*sin(uT*(.35+.3*aS.y)+aS.y*40.),6.); vGlow = (act + 1.2*touch(vPx))*step(.5,aS.z)*exp(-vB*.25/uPx);
  float R = vR + vB; vA = haze(aP.z)*quiet(vPx)*clamp(vR*vR/(R*R)*3.2, .06, 1.)*smoothstep(2.4,3.6,aP.z);
  float ext = R*(1.2 + 5.*step(.02,vGlow)) + 1.5; vQ = q*ext;
  gl_Position = vec4((vPx+q*ext)/(uRes*.5), 0., 1.);
}`;
const NODE_F = COMMON + `
in vec2 vQ; in float vR, vB, vA, vGlow, vK; in vec2 vPx; out vec4 o;
void main(){
  float d = length(vQ), R = vR + vB, e = max(1.1, vB*.95), c = 1.-smoothstep(R-e, R+e*.35, d);
  vec2 k = vQ/R; // small polished beads: bright from the upper left, darker at the far edge
  float lit = mix(.74+.26*vK, clamp(.5+.62*dot(k,normalize(vec2(-.6,.8))) + .8*exp(-dot(k-vec2(-.3,.36),k-vec2(-.3,.36))*9.),.16,1.25), smoothstep(5.,9.,vR/uPx)*step(vB,vR));
  vec3 col = vec3(.9,.94,1.)*lit*c;
  float g = exp(-d*d/(R*R*4.5))*vGlow; col += vec3(.5,.62,.78)*g*.55 + vec3(1.)*c*vGlow*.3;
  o = vec4(col*vA, c*vA*.85);
}`;
const BACK_V = `#version 300 es
void main(){ gl_Position = vec4(vec2(gl_VertexID&1, gl_VertexID>>1)*4.-1., 0., 1.); }`;
const BACK_F = COMMON + `
out vec4 o; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return .55*n2(p) + .28*n2(p*2.07+7.3) + .14*n2(p*4.3+3.1); }
void main(){ vec2 s = gl_FragCoord.xy/uRes*2.-1.; vec2 q = vec2(s.x*min(uRes.x/uRes.y,2.), s.y);
  vec3 c = vec3(.0314,.0353,.0431);
  // soft light falling from the top, as in a dark studio
  c += vec3(.050,.062,.082)*exp(-dot((s-vec2(.35,1.15))*vec2(1.,.9),(s-vec2(.35,1.15))*vec2(1.,.9))*1.6);
  c += vec3(.018,.022,.028)*exp(-dot(s-vec2(-.9,-.2),s-vec2(-.9,-.2))*1.8);
  // thin ribbons of mist
  vec2 w = vec2(q.x*.7 + uT*.012, q.y*1.5 - uT*.008); float a = fbm(w*1.3), b = fbm(w*vec2(1.1,1.9) + a*1.7 + vec2(-uT*.015, 4.));
  float mist = smoothstep(.36,.5,b)*smoothstep(.66,.5,b)*.55 + smoothstep(.4,.8,b)*.45;
  c += vec3(.060,.068,.080)*mist*mix(.35,1.,smoothstep(.35,1.1,length(s*vec2(1.,.8)-vec2(0.,.12))));
  c *= 1.-.4*smoothstep(.8,1.6,length(s));
  o = vec4(sqrt(c),1.); }`;
// the mist is drawn small a few times a second (square root keeps the dark steps fine), then stretched here with a little grain
const SHOW_F = COMMON + `
uniform sampler2D uB; out vec4 o; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec3 c = texture(uB, gl_FragCoord.xy/uRes).rgb; o = vec4(c*c + (h(gl_FragCoord.xy+fract(uT)*61.)-.5)*.009, 1.); }`;

let calm = false; // true while the page is being read: the background is faded, so it can move at half the rate
let s = 20261223; const R = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// across and up are fractions of the screen, so the mesh fills any shape of window
function points(count, dust) {
  const P = [];
  while (P.length < count) {
    const k = R(), z = k < .64 ? 7.1 + R() * 2.1 : k < .94 ? 10.5 + R() * 6 : 4 + R() * 1.7;
    const x = (R() * 2 - 1) * 1.2, y = (R() * 2 - 1) * 1.2;
    if (Math.hypot(x / .62, (y - .16) / .55) < 1 && R() < .55) continue; // fewer behind the words
    P.push({ x, y, z, r: k < .64 ? .024 + R() * R() * .05 : k < .94 ? .035 + R() * .03 : .028 + R() * .03, a: R(), k: R() < .4 ? 1 : 0, p: R() * 6.28, q: R() * 6.28, m: 1 });
  }
  for (let i = 0; i < dust; i++) { const x = (R() * 2 - 1) * 1.15; P.push({ x, y: -.42 + .22 * Math.sin(x * 3 + 1) + (R() + R() - 1) * .4, z: 6.5 + R() * 6, r: .009 + R() * .009, a: R(), k: 0, p: R() * 6.28, q: R() * 6.28, m: 0 }); }
  return P;
}

window.ThirdbotsNetwork = (canvas, opt = {}) => {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: !!opt.keep });
  if (!gl) { canvas.style.background = 'radial-gradient(60% 70% at 78% 16%,#171c23,#08090b)'; return null; }
  const still = opt.time !== undefined || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prog = (v, f) => { const p = gl.createProgram(); for (const [k, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = n => gl.getUniformLocation(p, n); return { p, r: u('uRes'), t: u('uT'), m: u('uM'), x: u('uPx') }; };
  const MAXN = 420, MAXL = 3200, nd = new Float32Array(MAXN * 6), ld = new Float32Array(MAXL * 8);
  let back, show, line, node, va, vb, vn, bl, bn, tex, fbo, bw = 0, bh = 0, bt = -9, P = [], group = '', W = 0, H = 0, ratio = 1, lines = 0;
  const setup = () => {
    back = prog(BACK_V, BACK_F); show = prog(BACK_V, SHOW_F); line = prog(LINE_V, LINE_F); node = prog(NODE_V, NODE_F);
    const vao = (bytes, sizes) => { const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW); const st = sizes.reduce((a, b) => a + b) * 4; let o = 0; sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st, o); gl.vertexAttribDivisor(i, 1); o += n * 4; }); return [v, b]; };
    vb = gl.createVertexArray(); [va, bl] = vao(ld.byteLength, [3, 3, 2]); [vn, bn] = vao(nd.byteLength, [3, 3]);
    tex = gl.createTexture(); fbo = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };
  setup();
  let mx = 0, my = 0, on = 0, cx = 0, cy = 0, co = 0, clock = opt.time ?? 24, last = 0, raf = 0, seen = true, q = 1, heavy = false, prev = 0, sum = 0, cnt = 0;
  const size = () => {
    const cw = canvas.clientWidth || 1, ch = canvas.clientHeight || 1; ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3e6 / (cw * ch))) * q; // never more than 3 million pixels
    const w = Math.max(1, Math.round(cw * ratio)), h = Math.max(1, Math.round(ch * ratio));
    if (w !== W || h !== H) { W = canvas.width = w; H = canvas.height = h; bw = Math.max(1, Math.round(W / 4)); bh = Math.max(1, Math.round(H / 4)); bt = -9;
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    const g = W / H < .8 ? 'phone' : W / H < 1.3 ? 'tablet' : 'wide'; if (g !== group) { group = g; s = 20261223; P = g === 'phone' ? points(70, 30) : g === 'tablet' ? points(115, 50) : points(175, 80); }
  };
  // move every point, turn the whole mesh gently, then join the ones that are close to each other
  const move = t => {
    const asp = W / H, a = Math.sin(t * .05) * .1 + cx * .06, b = Math.sin(t * .04 + 1) * .05 - cy * .04, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    for (let i = 0; i < P.length; i++) { const p = P[i], n = i * 6;
      const hh = p.z / 1.6, x = p.x * hh * asp + .42 * Math.sin(t * .11 + p.p) + .12 * Math.sin(t * .27 + p.q), y = p.y * hh + .42 * Math.cos(t * .093 + p.q) + .12 * Math.cos(t * .23 + p.p), z = p.z - 9 + .3 * Math.sin(t * .1 + p.p + p.q);
      const X = x * ca + z * sa, Z = z * ca - x * sa; p.X = X; p.Y = y * cb - Z * sb; p.Z = Math.max(2.5, y * sb + Z * cb + 9);
      nd[n] = p.X; nd[n + 1] = p.Y; nd[n + 2] = p.Z; nd[n + 3] = p.r; nd[n + 4] = p.a; nd[n + 5] = p.k; }
    lines = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (!p.m) continue;
      for (let j = i + 1; j < P.length && lines < MAXL; j++) { const o = P[j]; if (!o.m) break; const D = 2.35 * (p.Z + o.Z) / 16, dx = p.X - o.X, dy = p.Y - o.Y, dz = p.Z - o.Z, d2 = dx * dx + dy * dy + dz * dz * .8; if (d2 >= D * D) continue;
        const f = 1 - Math.sqrt(d2) / D, u = (i * 73 + j * 151) % 97 / 97; n = lines++ * 8;
        ld[n] = p.X; ld[n + 1] = p.Y; ld[n + 2] = p.Z; ld[n + 3] = o.X; ld[n + 4] = o.Y; ld[n + 5] = o.Z; ld[n + 6] = Math.min(1, f * 1.7); ld[n + 7] = u > .9 ? u : 0; } }
  };
  const draw = (k = 1) => { // k: how many 60ths of a second have passed, so the mouse feels the same at any rate
    size(); const t = clock, e = 1 - Math.pow(.95, k); cx += (mx - cx) * e; cy += (my - cy) * e; co += (on - co) * (1 - Math.pow(.96, k)); move(t);
    const use = (p, w = W, h = H) => { gl.useProgram(p.p); gl.uniform2f(p.r, w, h); gl.uniform1f(p.t, t); gl.uniform4f(p.m, cx, -cy, co, 0); gl.uniform1f(p.x, ratio); };
    gl.bindVertexArray(vb);
    if (still || Math.abs(t - bt) > .08) { bt = t; gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, bw, bh); use(back, bw, bh); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    gl.viewport(0, 0, W, H); use(show); gl.bindTexture(gl.TEXTURE_2D, tex); gl.drawArrays(gl.TRIANGLES, 0, 3);
    use(line); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, bl); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ld, 0, lines * 8); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lines);
    use(node); gl.bindVertexArray(vn); gl.bindBuffer(gl.ARRAY_BUFFER, bn); gl.bufferSubData(gl.ARRAY_BUFFER, 0, nd, 0, P.length * 6); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, P.length);
  };
  const frame = now => { raf = 0;
    // if a device can't keep up, move at half the rate, then draw a little smaller, instead of stuttering
    const gap = prev ? now - prev : 0; prev = now; if (gap > 0 && gap < 200) { sum += gap; if (++cnt === 60) { if (sum / cnt > 21) { if (!heavy) heavy = true; else if (q > .75) q *= .85; } sum = cnt = 0; } }
    // the mesh drifts slowly, so 60 steps a second is plenty even on faster screens
    const dt = last ? now - last : 1000; if (dt >= (calm || heavy ? 30 : 15)) { last = now; clock += Math.min(dt, 60) / 1000; draw(Math.min(dt, 60) / 16.7); }
    go(); };
  const root = document.documentElement, intro = () => root.classList.contains('tb-intro'); // the opening animation covers the page, so nothing needs to move behind it
  const go = () => { if (!still && seen && !intro() && !document.hidden && !raf) raf = requestAnimationFrame(frame); };
  const halt = () => { cancelAnimationFrame(raf); raf = 0; last = prev = sum = cnt = 0; };
  if (intro()) { const w = new MutationObserver(() => { if (!intro()) { w.disconnect(); go(); } }); w.observe(root, { attributes: true, attributeFilter: ['class'] }); }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; seen ? go() : halt(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => document.hidden ? halt() : go());
  new ResizeObserver(() => draw()).observe(canvas);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); halt(); });
  canvas.addEventListener('webglcontextrestored', () => { W = 0; setup(); draw(); go(); });
  if (matchMedia('(pointer:fine)').matches) { addEventListener('pointermove', e => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; on = 1; }, { passive: true }); document.documentElement.addEventListener('pointerleave', () => { on = 0; }); }
  draw(); go();
  return { draw, at: t => { clock = t; draw(); }, lines: () => lines, nodes: () => P.length, quality: () => q };
};

/* The website's own background: full strength at the top, faded back where people read, stronger again at the contact part. */
const c = document.getElementById('net');
if (c && !window.NET_MANUAL) {
  const hero = document.querySelector('.hero'), end = document.querySelector('#contact, .end');
  const fade = () => { const h = innerHeight; let o = hero ? 1 - .75 * Math.min(1, Math.max(0, (scrollY - h * .05) / (h * .5))) : .3;
    if (end) { const t = end.getBoundingClientRect(); if (t.top < h && t.bottom > 0) o = Math.max(o, .25 + .15 * Math.min(1, (h - t.top) / (h * .8))); }
    calm = o < .75; o = o.toFixed(2); if (o !== was) c.style.opacity = was = o; };
  let was = '', due = 0; addEventListener('scroll', () => { if (!due) due = requestAnimationFrame(() => { due = 0; fade(); }); }, { passive: true }); addEventListener('resize', fade); fade();
  try { window.tbNet = ThirdbotsNetwork(c); } catch (e) { c.remove(); console.warn('Thirdbots: background not available', e); }
}
})();
