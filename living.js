// Living dot, adapted from direction A. Decorative only: never reads field values.
function livingDot(stage) {
  if (!stage) return null;
  const canvas = stage.querySelector('canvas');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = motion.matches;
  let gl;
  try { gl = canvas.getContext('webgl', {antialias:false,alpha:false,premultipliedAlpha:false}); } catch {}
  const N = 6; // satellites
  const FRAG = `
  precision highp float;
  uniform vec2 res; uniform float t, dpr;
  uniform vec3 m;          // main dot: x, y (css px, y down), radius
  uniform float ring;      // 0 solid .. 1 hollow ring
  uniform float pulse;     // a keystroke's kick, decays
  uniform vec3 tint;       // halo colour
  uniform vec4 sat[${N}];  // x, y, r, merge (css px)
  uniform vec2 wave;       // wake shockwave: radius, strength
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5*(b-a)/k, 0.0, 1.0); return mix(b, a, h) - k*h*(1.0-h); }
  void main(){
    vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / dpr;
    vec2 d = p - m.xy; float dist = length(d); float ang = atan(d.y, d.x);
    float wob = (noise(vec2(ang*1.3 + t*0.22, t*0.40)) - 0.5) * m.z * (0.05 + pulse*0.20);
    float r = m.z * (1.0 + 0.035*sin(t*1.25) + pulse*0.10) + wob;
    float s = dist - r;
    float inner = r * 0.78 * ring;
    if (inner > 0.5) s = max(s, inner - dist);      // hollow when ring > 0
    for (int i = 0; i < ${N}; i++) {
      if (sat[i].z > 0.01) {
        float si = length(p - sat[i].xy) - sat[i].z;
        s = sat[i].w > 0.0 ? smin(s, si, sat[i].w) : min(s, si);
      }
    }
    vec3 bg = vec3(0.043, 0.039, 0.039);
    float vig = 1.0 - smoothstep(0.2, 1.25, length((p / res * dpr) - 0.5));
    bg *= 0.75 + 0.35*vig;
    bg += (hash(p + fract(t*7.0)*91.0) - 0.5) * 0.022;   // film grain
    float body = 1.0 - smoothstep(-1.2, 1.2, s);
    float core = clamp(-s / max(m.z, 1.0), 0.0, 1.0);
    vec3 hot = vec3(1.0, 0.975, 0.94);
    vec3 col = mix(tint * 1.08, hot, smoothstep(0.0, 0.7, core));
    col += tint * 0.18 * exp(-abs(s) / 3.0);          // a thin rim of light (abs: no overflow far away)
    float glow = exp(-max(s, 0.0) / (m.z*0.55 + 6.0)) * 0.55 + exp(-max(s, 0.0) / (m.z*2.6 + 30.0)) * 0.16;
    vec3 c = bg + tint * glow * (1.0 - body);
    c = mix(c, col, body);
    float w = exp(-abs(dist - wave.x) / 5.0) * wave.y;   // wake rings
    c += tint * w * 0.6;
    gl_FragColor = vec4(c, 1.0);
  }`;
  const VERT = "attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }";
  let U = {};
  function initGL() {
    if (!gl) return false;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ["res", "t", "dpr", "m", "ring", "pulse", "tint", "sat", "wave"]) U[n] = gl.getUniformLocation(prog, n);
    return true;
  }
  let glOK = false;
  try { glOK = initGL(); } catch { /* The CSS dot stays available. */ }


  const W = () => stage.clientWidth, H = () => stage.clientHeight;
  const home = () => [W()*.5,H()*.5];
  const spring = (v) => ({ v, t: v, vel: 0 });
  const S = { x: spring(0), y: spring(0), r: spring(0), ring: spring(0), tr: spring(1), tg: spring(.70), tb: spring(.42),
    sats: Array.from({ length: N }, () => ({ x: spring(0), y: spring(0), r: spring(0), k: 18 })) };
  let pulse = 0, wave = [0, 0], waveT = -1, lean = [0, 0];
  const TINT = { warm: [1, .70, .42], good: [.56, .89, .67], bad: [1, .42, .33] };
  function tint(name) { const [r, g, b] = TINT[name]; S.tr.t = r; S.tg.t = g; S.tb.t = b; }
  function sats(list, k = 18) { S.sats.forEach((s, i) => { const o = list[i];
    if (o) { if (s.r.v < 0.5) { s.x.v = S.x.v; s.y.v = S.y.v; s.x.vel = s.y.vel = 0; }   // a new one splits off the dot
      s.x.t = o[0]; s.y.t = o[1]; s.r.t = o[2]; s.k = o[3] ?? k; } else { s.r.t = 0; s.x.t = S.x.t; s.y.t = S.y.t; } }); }
  function step(sp, dt, k = 90, damp = 14) { const a = (sp.t - sp.v) * k - sp.vel * damp; sp.vel += a * dt; sp.v += sp.vel * dt; if (reduced) { sp.v = sp.t; sp.vel = 0; } }

  /* per-step poses */
  let orbit = null; // a function(t) that animates satellites each frame
  function pose(n, extra) {
    const [hx, hy] = home(); const R = Math.min(56, H() * .23, W() * .18);
    S.x.t = hx; S.y.t = hy; S.r.t = R; S.ring.t = 0; tint("warm"); sats([]); orbit = null;
    if (extra === "checking") { S.ring.t = 1; S.r.t = R * 1.05; orbit = (t) => sats(Array.from({ length: 3 }, (_, i) => { const a = t * 2.4 + i * 2.094; return [hx + Math.cos(a) * R * 1.55, hy + Math.sin(a) * R * 1.55, R * .09, 0]; })); }
    if (extra === "bad") tint("bad");
    if (extra === "good") { tint("good"); }
    if (n === 3 && extra === "sent") { S.r.t = R * .8; sats([[hx + R * 2.2, hy - R * 1.6, R * .16, 0]]); }
    if (n === 3 && extra === "waiting") { S.r.t = R * .8; orbit = (t) => { const ph = (t % 2.2) / 2.2; wave = [R * .8 + ph * R * 3.4, (1 - ph) * .55]; }; }
    if (n === 3 && extra === "paired") { tint("good"); S.r.t = R * 1.08; }
    if (n === 4 && extra !== "checking") { S.r.t = R * .72; orbit = (t) => sats(Array.from({ length: 4 }, (_, i) => { const a = t * .5 + i * 1.5708; return [hx + Math.cos(a) * R * 1.45, hy + Math.sin(a) * R * 1.45 * .55, R * .22, R * .55]; })); }
    if (n === 5) { S.r.t = R * .62; S.y.t = hy - R * .7; const g = extra || 0; sats(Array.from({ length: 4 }, (_, i) => [hx + (i - 1.5) * R * .72, hy + R * 1.0, (g & (1 << i)) ? R * .2 : R * .07, 0])); }
    if (n === 6) { S.r.t = R * 1.3; }
  }


  const uniforms = new Float32Array(N * 4);
  let id = 0, last = 0, stepNow = 1, extraNow, until = 0, shakeAt = -Infinity;
  function wake() { if (!id && !document.hidden && W() && H()) id = requestAnimationFrame(frame); }
  function frame(now) {
    id = 0;
    if (document.hidden || !W() || !H()) return;
    if (!reduced && last && now-last < 16.25) { wake(); return; }
    const dt = last ? Math.min((now-last)/1000,.05) : 1/60;
    last = now;
    const t = now/1000;
    if (orbit) orbit(reduced ? 0 : t);
    if (waveT >= 0 && !reduced) {
      const phase = (t-waveT)/1.3;
      if (phase >= 1) { waveT=-1; wave=[0,0]; }
      else wave=[S.r.v+phase*Math.max(W(),H())*.55,(1-phase)*1.05];
    }
    const shake = reduced ? 0 : Math.sin((now-shakeAt)*.063)*Math.max(0,1-(now-shakeAt)/430)*9 || 0;
    pulse *= Math.exp(-dt*6); lean = lean.map(x => x*Math.exp(-dt*5));
    for (const k of ['x','y','r','ring','tr','tg','tb']) step(S[k],dt);
    for (const s of S.sats) { step(s.x,dt,140,18);step(s.y,dt,140,18);step(s.r,dt); }
    if (glOK) {
    const dpr = Math.min(devicePixelRatio || 1, 1.35);
    const cw = Math.round(W() * dpr), ch = Math.round(H() * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; gl.viewport(0, 0, cw, ch); }
    gl.uniform2f(U.res, cw, ch); gl.uniform1f(U.t, reduced ? 0 : t); gl.uniform1f(U.dpr, dpr);
    gl.uniform3f(U.m, S.x.v + lean[0] + shake, S.y.v + lean[1], Math.max(S.r.v, 0));
    gl.uniform1f(U.ring, Math.max(0, Math.min(1, S.ring.v))); gl.uniform1f(U.pulse, reduced ? 0 : pulse);
    gl.uniform3f(U.tint, S.tr.v, S.tg.v, S.tb.v);
    const arr = uniforms;
    S.sats.forEach((s, i) => { const j = i * 4; arr[j] = s.x.v; arr[j+1] = s.y.v; arr[j+2] = Math.max(s.r.v,0); arr[j+3] = s.k; });
    gl.uniform4fv(U.sat, arr); gl.uniform2f(U.wave, wave[0], wave[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else {
      stage.style.setProperty('--lean', reduced ? '0px' : (shake + lean[0])+'px');
      stage.style.setProperty('--pulse', String(reduced ? 1 : 1 + pulse*.09));
    }
    if (!reduced && (now < until || (orbit && stepNow !== 4))) wake();
    else last = 0;
  }
  function set(n, extra, force = false) {
    if (!force && n === stepNow && extra === extraNow) return;
    const stepChanged = n !== stepNow;
    stepNow = n; extraNow = extra;
    wave=[0,0]; waveT=-1;
    pose(n, extra);
    if (n === 0) S.r.t *= .42;
    if (extra === 'bad') { tint('bad'); shakeAt = performance.now(); }
    if (extra === 'good') tint('good');
    if (n === 6 && stepChanged && !reduced) { waveT=performance.now()/1000; pulse=.8; }
    if (n === 4 && extra === 'good') tint('good');
    stage.dataset.pose = n;
    stage.dataset.mood = typeof extra === 'string' ? extra : '';
    if (n === 5) for (let i=0;i<4;i++) stage.style.setProperty('--sat'+i,(extra & (1<<i))?'1':'.28');
    until = performance.now()+1400;
    wake();
  }
  function touch(x,y) {
    if (reduced) return;
    lean = [x,y]; pulse=.68; until=performance.now()+680; wake();
  }
  function resize() { set(stepNow, extraNow,true); }
  const [x,y] = home();
  S.x.v=x;S.y.v=y;S.r.v=Math.min(56,H()*.23,W()*.18);
  stage.classList.toggle('gl',glOK);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();glOK=false;stage.classList.remove('gl');wake();});
  canvas.addEventListener('webglcontextrestored',()=>{try {glOK=initGL();} catch {} stage.classList.toggle('gl',glOK);resize();});
  document.addEventListener('visibilitychange',()=>{stage.toggleAttribute('data-paused',document.hidden);cancelAnimationFrame(id);id=0;last=0;if(!document.hidden)resize();});
  motion.addEventListener('change',()=>{reduced=motion.matches;resize();});
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(stage);
  else window.addEventListener('resize',resize);
  set(1,undefined,true);
  return {set,touch};
}

const stage = document.getElementById('living');
const scene = livingDot(stage);
window.livingDot_ = scene; // site.js moves it along with the example chat
if (scene) {
  stage.addEventListener('pointermove', e=>{
    const r=stage.getBoundingClientRect();
    scene.touch((e.clientX-r.left-r.width/2)*.075,(e.clientY-r.top-r.height/2)*.075);
  });
  stage.addEventListener('pointerleave',()=>scene.touch(0,0));
}
