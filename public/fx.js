// 누른 자리의 효과. 악기마다 실제로 일어나는 일을 GLSL로 그린다.
//   지공: 구멍 안에 어른거리는 물빛, 둘레로 번져 나가는 잔물결
//   줄:   뜯은 자리에서 양쪽으로 달려가 되돌아오는 파동, 앞판에 비친 빛, 날리는 송진 가루
//   가죽: 맞은 자리에서 퍼지는 물결과 튀어 오르는 가루    쇠: 둥글게 벼린 결을 따라 떨리는 반사광
// 물빛과 물결의 세기는 지금 나오는 소리의 크기(level)를 따른다.
// WebGL이 없거나 움직임 줄이기를 켠 기기에서는 쓰지 않고, style.css의 효과가 그대로 나온다.
const VERT = 'attribute vec2 a; uniform vec4 box; uniform vec2 view; varying vec2 p; void main() { p = box.xy + a * box.zw; vec2 c = p / view * 2. - 1.; gl_Position = vec4(c.x, -c.y, 0., 1.); }';
// p = 화면 좌표(px), c = 누른 자리, h = 반지름, age = 누른 뒤 흐른 초, off = 뗀 뒤 흐른 초(누르고 있으면 -1), lv = 소리 크기 0~1
const LIB = `precision highp float; varying vec2 p; uniform vec4 box; uniform vec2 view, c, h, span; uniform float t, age, off, lv, amp, seed, hold, dir;
float sq(float x) { return x * x; }
float fall(float a, float b, float x) { return 1. - smoothstep(a, b, x); }   // a에서 b로 가며 1 -> 0
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash(vec2 v) { v = fract(v * vec2(123.34, 456.21)); v += dot(v, v + 45.32); return fract(v.x * v.y); }
float noise(vec2 v) { vec2 i = floor(v), f = fract(v); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 v) { float s = 0., k = .5; for (int i = 0; i < 4; i++) { s += k * noise(v); v = mat2(1.6, 1.2, -1.2, 1.6) * v + 3.1; k *= .5; } return s; }
// 그리는 네모의 가장자리와 화면 끝에 닿기 전에 스러지게 해서 잘린 자국이 남지 않는다
float rim() { vec2 m = min(p - box.xy, box.xy + box.zw - p), v = min(p, view - p); return smoothstep(0., 44., min(m.x, m.y)) * smoothstep(0., 20., min(v.x, v.y)); }
// 불투명도가 0인 빛은 화면에 합쳐질 때 버려지므로 밝기에 맞춰 조금 준다
void put(vec3 col, float a) { float k = rim(); col = (1. - exp(-col * 1.25)) * k; gl_FragColor = vec4(col, clamp(max(a * k, max(col.r, max(col.g, col.b)) * .5), 0., 1.)); }
`;
const HOLE = `void main() {                                       // span = 대롱의 위, 아래 y. dir = 지공 사이의 거리
  vec2 q = p - c, u = q / h; float d = length(u), env = smoothstep(0., .08, age) * (off < 0. ? 1. : exp(-off * 5.)), live = env * (.85 + .5 * lv), a = 0.; vec3 col = vec3(0.), jade = vec3(.3, .78, .68), pearl = vec3(.86, 1., .95);
  float inner = 1. - smoothstep(.92, 1., d);
  if (inner > 0.) {                                            // 얕은 물 밑에 어른거리는 빛그물
    vec2 g = u * vec2(1.5, 1.9) + seed; float n1 = fbm(g + vec2(t * .55, -t * .4)), n2 = fbm(g * 1.4 + vec2(-t * .5, t * .6) + n1 * 1.4), net = pow(clamp(1. - abs(n1 - n2) * 4.5, 0., 1.), 4.), deep = exp(-dot(u - vec2(0., .3), u - vec2(0., .3)) * 1.5);
    col += inner * live * (jade * (.16 + .62 * deep) + pearl * net * (.2 + .7 * deep));
    col += inner * live * pearl * smoothstep(.9, 1.02, length((u + vec2(0., .1)) / vec2(.93, .92))) * .55;                  // 아래쪽 턱에 걸린 빛
  }
  float x = (length(q) - h.x) / h.x;                           // 구멍에서 번져 나가는 잔물결. 빛은 왼쪽 위에서 온다
  if (x > 0.) {
    float ph = x * 6.2 - age * 15., on = fall(age * 6. - .9, age * 6., x) * (off < 0. ? 1. : smoothstep(off * 6. - .8, off * 6. + .4, x) * exp(-off * 1.6)), far = exp(-x * .72) * fall(2.2, 4.4, x) * smoothstep(0., .18, x);
    float body = 1. - smoothstep(-2., 3., max(span.x - p.y, p.y - span.y)), lean = dot(normalize(q), vec2(-.51, -.86)), k = on * far * (.9 + .6 * lv) * mix(.6, 1., body), slope = sin(ph + .5 * sin(ph)) * lean;
    if (abs(q.x) > dir * .5) k *= smoothstep(.95, 1.1, length(vec2(mod(q.x + dir * .5, dir) - dir * .5, q.y) / h));                // 이웃 구멍 위에는 물결이 없다
    col += mix(pearl, jade, .3) * (max(slope, 0.) * .8 + pow(.5 + .5 * cos(ph), 9.) * .34) * k; a += max(-slope, 0.) * .5 * k;
  }
  col += live * pearl * exp(-sq((d - 1.02) / .045)) * (.22 + .4 * smoothstep(-.3, 1., u.y));                                   // 구멍 모서리
  put(col, a);
}`;
const STRING = `void main() {                                     // span = 울리는 길이의 왼쪽, 오른쪽 x. c = 뜯은 자리. h.x = 줄 굵기
  float len = span.y - span.x, s = p.x - span.x, y = p.y - c.y, inside = smoothstep(-2., 4., s) * smoothstep(-2., 4., len - s), body = sin(3.14159 * clamp(s / len, 0., 1.));
  float ring = hold > .5 ? (off < 0. ? .35 + .65 * lv : exp(-off * 6.) * .5) : exp(-age * 2.3); vec3 col = vec3(0.); float run = 0.;
  for (int i = 0; i < 2; i++) { float m = mod(c.x - span.x + (i == 0 ? 1. : -1.) * age * len * 3.2, 2. * len); m = m > len ? 2. * len - m : m; run += exp(-sq((s - m) / (16. + age * 90.))); }
  run *= exp(-age * 4.5) * amp;
  float thin = exp(-y * y / (h.x * h.x * .35 + .6)), near = exp(-abs(y) / (4. + 7. * amp));
  col += inside * thin * (vec3(1., .94, .82) * ring * body * .5 + vec3(1., .97, .9) * run * 1.5) + inside * near * vec3(1., .66, .3) * (ring * body * .16 * amp + run * .4);
  float grain = .6 * noise(vec2(p.x * .018, p.y * .8)) + .4 * noise(vec2(p.x * .08, p.y * 2.3));                       // 앞판 나뭇결에 비친 빛
  col += inside * vec3(1., .52, .2) * exp(-sq((y - 6.) / 24.)) * (.2 + 1.2 * grain * grain * 2.) * (ring * body * .2 * amp + run * .34);
  for (int i = 0; i < 18; i++) {                               // 송진 가루. 활은 켜는 동안 계속 날린다
    float k = float(i) + seed * 31., r0 = hash(k), cyc = hold > .5 ? age * 1.25 + r0 : 0., id = floor(cyc), a = hash(k + id * 7.3), b = hash(k * 1.9 + id * 3.1 + 4.), e = hash(k * 2.7 + id + 9.), life = hold > .5 ? fract(cyc) / 1.25 : age * (.8 + .5 * r0);
    if (hold > .5 && (age < life || (off >= 0. && off > life))) continue;
    vec2 o = vec2(c.x + (e - .5) * 12., c.y) + vec2((a - .5) * (hold > .5 ? 70. : 210.), -(hold > .5 ? 12. : 46.) - b * (hold > .5 ? 34. : 120.)) * life * (1. - .35 * life) + vec2(sin(t * 3. + k) * 3., 120. * life * life), g = p - o; float r = .7 + .9 * e;
    col += vec3(1., .88, .66) * exp(-dot(g, g) / (r * r)) * fall(.15, 1., life) * (.35 + .5 * b) * (hold > .5 ? .5 + .5 * lv : amp);
  }
  put(col, 0.);
}`;
const SKIN = `void main() {                                       // dir = 바람이 밀려나는 쪽. 0이면 사방
  vec2 u = (p - c) / h; float r = length(u), dec = exp(-age * 7.) * amp, a = 0.; vec3 col = vec3(0.);
  if (r < 1.) { float s = cos(r * 12. - age * 52.) * dec * fall(.8, 1., r) * (1. - exp(-age * 90.)); vec2 g = u / max(r, .001) * s; float l = dot(g, vec2(-.53, -.85)); col += vec3(1., .94, .8) * max(l, 0.) * .85; a += max(-l, 0.) * .62; col += vec3(1., .84, .58) * exp(-r * r * 4.5) * exp(-age * 15.) * amp * .8; }
  float push = 1. - exp(-age * 5.), s2 = dir == 0. ? (r - 1.) * h.x : (p.x - c.x) * dir - h.x * .5, y2 = dir == 0. ? 0. : u.y;  // 밀려나는 공기에 실린 옅은 먼지
  float at = push * (dir == 0. ? 46. : 70.), n = fbm(vec2(s2 * .03 - age * 2., (dir == 0. ? atan(u.y, u.x) * 2.2 : p.y * .03) + seed * 9.));
  float dust = exp(-sq((s2 - at) / (7. + at * .35))) * step(0., s2) * exp(-y2 * y2 * 1.8) * smoothstep(.3, .85, n) * exp(-age * 5.) * smoothstep(0., .03, age) * amp;
  col += vec3(.98, .93, .82) * dust * .55; a += dust * .12;
  for (int i = 0; i < 16; i++) {                               // 가죽에서 튀어 오르는 가루
    float k = float(i) + seed * 17., e1 = hash(k), e2 = hash(k * 1.7 + 3.), e3 = hash(k * 2.9 + 7.), an = e1 * 6.2832, life = age * (.9 + .5 * e3); if (life > 1.) continue;
    vec2 o = dir == 0. ? vec2(cos(an), sin(an)) * h * (.55 + .4 * e2) : vec2(dir * h.x * .6, (e1 - .5) * 1.5 * h.y), v = dir == 0. ? vec2(cos(an), sin(an)) * (40. + 90. * e3) + vec2(0., -46.) : vec2(dir * (50. + 150. * e3), (e1 - .5) * 70. - 30.);
    vec2 g = p - c - o - v * life * (1. - .4 * life) - vec2(0., 150. * life * life); float rr = .6 + 1. * e2; col += vec3(1., .93, .78) * exp(-dot(g, g) / (rr * rr)) * fall(.12, .95, life) * amp * (.5 + .5 * e3);
  }
  put(col, a);
}`;
const METAL = `void main() {
  vec2 u = (p - c) / h; float r = length(u), ang = atan(u.y, u.x), dec = exp(-age * 2.1) * amp, hit = exp(-age * 11.) * amp; vec3 col = vec3(0.), gold = vec3(1., .8, .42);
  if (r < 1.02) {                                              // 둥근 결을 따라 부채꼴로 모이는 빛이 떨린다
    float sh = sin(age * 62. + r * 8.) * .3 * dec, lathe = .45 + .55 * noise(vec2(r * 46., seed)), spec = pow(abs(cos(ang - .8 + sh)), 16.) + .6 * pow(abs(cos(ang + 1.1 - sh * 1.4)), 30.);
    float sheen = smoothstep(.42, .8, fbm(mat2(.8, .6, -.6, .8) * u * 3.4 + vec2(sin(age * 31.), cos(age * 27.)) * .22 * dec + seed)); col += gold * (1. - smoothstep(.95, 1.02, r)) * (spec * lathe * smoothstep(.08, .4, r) * dec * 1.7 + sheen * dec * .45 + exp(-r * r * 6.) * hit * 1.3);
  }
  col += gold * exp(-sq((r - .99) / .025)) * dec * (.3 + .7 * pow(.5 + .5 * sin(ang * 2. - 1. + age * 30.), 3.)) * .9;
  for (int i = 0; i < 3; i++) { float k = float(i), g = age - k * .07; if (g > 0.) col += vec3(1., .9, .7) * exp(-sq((r - 1. - g * 1.5) / (.02 + g * .05))) * exp(-g * 4.5) * .2 * amp; }
  put(col, 0.);
}`;
const KINDS = { hole: [HOLE, 1.2], string: [STRING, 1.9], skin: [SKIN, 1.3], metal: [METAL, 2] }, NAMES = ['box', 'view', 'c', 'h', 'span', 't', 'age', 'off', 'lv', 'amp', 'seed', 'hold', 'dir'];

export class Fx {
  /** 쓸 수 없으면 null */
  static make(root, level) { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null; try { return new Fx(root, level); } catch { return null; } }
  constructor(root, level) {
    this.root = root; this.level = level; this.on = new Map(); this.lv = 0; this.scale = Math.min(1.5, devicePixelRatio || 1); this.slow = 0; const cv = this.cv = document.createElement('canvas'); cv.className = 'fx';
    const gl = this.gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' }); if (!gl) throw new Error('WebGL 없음');
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    this.prog = Object.fromEntries(Object.entries(KINDS).map(([k, [src]]) => { const g = gl.createProgram(); gl.attachShader(g, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(g, sh(gl.FRAGMENT_SHADER, LIB + src)); gl.bindAttribLocation(g, 0, 'a'); gl.linkProgram(g); if (!gl.getProgramParameter(g, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(g)); return [k, { g, u: Object.fromEntries(NAMES.map(n => [n, gl.getUniformLocation(g, n)])) }]; }));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    cv.addEventListener('webglcontextlost', () => { this.dead = true; this.on.clear(); root.classList.remove('lit'); cv.remove(); }); root.classList.add('lit');
  }
  /** 악기를 새로 그린 뒤 부른다 */
  attach() { if (this.dead) return; this.on.clear(); this.root.append(this.cv); this.draw(); }
  rect(n) { const a = n.getBoundingClientRect(), b = this.root.getBoundingClientRect(); return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height, cx: a.left - b.left + a.width / 2, cy: a.top - b.top + a.height / 2 }; }
  /** key가 같은 효과는 하나만 산다. box = [왼쪽, 위, 너비, 높이] */
  emit(key, kind, e) { if (this.dead) return; if (this.on.size > 24) this.on.delete(this.on.keys().next().value); this.on.delete(key); this.on.set(key, { span: [0, 0], amp: 1, hold: 0, dir: 0, seed: Math.random() * 10, ...e, kind, t0: performance.now() }); this.run(); }
  end(key) { const e = this.on.get(key); if (e && e.hold && e.t1 === undefined) e.t1 = performance.now(); }
  run() { if (!this.raf) this.raf = requestAnimationFrame(now => {
    this.raf = 0; const gap = now - (this.last || now); this.last = now; if (gap > 24 && gap < 200) this.slow++; else if (this.slow) this.slow -= 0.25;
    if (this.slow > 14 && this.scale > 0.6) { this.scale *= 0.7; this.slow = 0; } // 느린 기기에서는 해상도를 낮춰 연주가 끊기지 않게 한다
    this.draw(); if (this.on.size) this.run(); else this.last = 0;
  }); }
  draw() {
    const { gl, cv } = this, r = this.scale, w = cv.clientWidth, h = cv.clientHeight, now = performance.now(); if (!w || this.dead) return;
    const W = Math.round(w * r), H = Math.round(h * r); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.lv += (Math.min(1, this.level() * 10) - this.lv) * 0.25;
    for (const [key, e] of this.on) {
      const age = (now - e.t0) / 1000, off = e.t1 === undefined ? -1 : (now - e.t1) / 1000; if (age < 0) continue; if (e.hold ? off > 1.2 : age > KINDS[e.kind][1]) { this.on.delete(key); continue; }
      const { g, u } = this.prog[e.kind]; gl.useProgram(g); gl.uniform4fv(u.box, e.box); gl.uniform2f(u.view, w, h); gl.uniform2fv(u.c, e.c); gl.uniform2fv(u.h, e.h); gl.uniform2fv(u.span, e.span);
      for (const [k, v] of [['t', (now / 1000) % 1000], ['age', age], ['off', off], ['lv', this.lv], ['amp', e.amp], ['seed', e.seed], ['hold', e.hold], ['dir', e.dir]]) gl.uniform1f(u[k], v);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
}
