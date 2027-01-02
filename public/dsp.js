// 소리 가공 규칙. 브라우저(Web Audio)와 WAV 렌더러가 같은 수치를 쓰게 한곳에 둔다.

/** 씨앗이 같으면 늘 같은 난수열(mulberry32). 저장할 때마다 소리가 달라지지 않게 한다. */
export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 울리는 곳. sec = 잔향이 60dB 줄어드는 시간, wet = 섞는 양, lp = 잔향의 밝기(Hz), pre = 첫 반사까지(초) */
export const SPACES = {
  none: { name: '울림 없음', sec: 0, wet: 0 },
  room: { name: '풍류방', sec: 0.7, wet: 0.2, lp: 5200, pre: 0.006 },
  hall: { name: '대청마루', sec: 1.5, wet: 0.26, lp: 4200, pre: 0.016 },
  theater: { name: '큰 극장', sec: 2.6, wet: 0.32, lp: 3400, pre: 0.028 },
  stage: { name: '마당 무대', sec: 1.35, wet: 0.25, lp: 4600, pre: 0.03, seats: true }, // 악기마다 앉은 자리에서 울린다
};
/** 공간의 울림(임펄스 응답) [왼쪽, 오른쪽]. 에너지를 1로 맞춰 공간을 바꿔도 크기가 튀지 않는다. */
export function impulse(space, sr) {
  const n = Math.ceil((space.sec + space.pre) * sr), p = Math.round(space.pre * sr);
  return [11, 29].map(seed => {
    const r = random(seed), x = new Float32Array(n); let y = 0, e = 0;
    for (let i = p; i < n; i++) {
      const t = (i - p) / sr, f = space.lp * (1 - 0.6 * t / space.sec), k = 1 - Math.exp(-2 * Math.PI * f / sr); // 뒤로 갈수록 어두워진다
      y += k * ((r() * 2 - 1) - y); x[i] = y * 10 ** (-3 * t / space.sec);
    }
    for (let i = 0; i < 7; i++) x[p + Math.floor(r() * r() * 0.05 * sr)] += (r() < 0.5 ? -1 : 1) * 0.5 * (1 - i / 9); // 벽에서 되돌아온 첫 소리들
    for (const v of x) e += v * v; e = Math.sqrt(e); return x.map(v => v / e);
  });
}

/** 무대 위 한 자리(x, y미터)에서 난 소리가 귀에 닿는 모양 [왼쪽, 오른쪽]. 곧장 오는 소리와 바닥·벽에서 처음 튕긴 소리까지 담는다.
 *  뒤따르는 긴 울림은 모든 악기가 impulse 하나를 함께 쓴다. 멀리 앉을수록 튕긴 소리의 몫이 커진다. */
export function seatImpulse([x, y], sr) {
  const room = [20, 14, 8], src = [x, y, 1.1], n = Math.ceil(0.1 * sr), h = [new Float32Array(n), new Float32Array(n)]; let power = 0;
  for (let ear = 0; ear < 2; ear++) {
    const mic = [ear ? 10.3 : 9.7, 2.6, 2.3], r = random(71 + ear); let sum = 0;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) for (let c = -2; c <= 2; c++) {
      const k = Math.abs(a) + Math.abs(b) + Math.abs(c); if (!k || k > 4) continue;
      const d = [a, b, c].map((m, i) => m * room[i] + (m % 2 ? room[i] - src[i] : src[i]) - mic[i]), far = Math.hypot(...d), at = far / 343 * sr;
      const toward = .5 + .5 * ((ear ? .62 : -.62) * d[0] + .78 * d[1]) / far, g = toward * .74 ** k / far * (k > 1 && r() < .5 ? -1 : 1), w = 1 + Math.ceil(k * 1.6);
      for (let i = 0; i < w; i++) { const p = Math.round(at) + i; if (p < n) h[ear][p] += g / w; } // 여러 번 튕길수록 무뎌진다
      if (at < n) sum += g * g;
    }
    power += sum;
  }
  const far = Math.max(0, Math.min(1, (y - 4) / 7)), early = .16 + .24 * far, k = Math.sqrt(early / power), a = (Math.max(-1, Math.min(1, (x - 10) / 7)) + 1) * Math.PI / 4;
  const d0 = Math.round(Math.hypot(x - 10, y - 2.6) / 343 * sr); // 곧장 온 소리를 0초로 맞춘다
  return h.map((v, ear) => { const o = new Float32Array(n); for (let i = d0; i < n; i++) o[i - d0] = v[i] * k; o[0] += Math.sqrt(1 - early) * (ear ? Math.sin(a) : Math.cos(a)); return o; });
}
/** 자리마다 긴 울림에 보내는 양 */
export const seatSend = ([, y]) => .75 + .07 * (y - 4);

/** 세게 치면 밝고 여리게 치면 어두워진다: 세기 0~1 -> 저역통과 차단 주파수 */
export const brightness = v => 18000 * 2 ** (-4.5 * Math.max(0, 0.85 - v));
export const OPEN = 17000; // 이보다 높으면 거르지 않는다

/** Web Audio BiquadFilter와 같은 계수. [b0,b1,b2,a1,a2] */
export function biquad(type, f, sr, db = 0) {
  const w = 2 * Math.PI * Math.min(f, sr * 0.49) / sr, c = Math.cos(w), s = Math.sin(w);
  if (type === 'lowpass') { const a = s / Math.SQRT2, d = 1 + a; return [(1 - c) / 2 / d, (1 - c) / d, (1 - c) / 2 / d, -2 * c / d, (1 - a) / d]; }
  const A = 10 ** (db / 40), q = s * Math.SQRT1_2 * 2 * Math.sqrt(A), d = (A + 1) - (A - 1) * c + q; // highshelf, S=1
  return [A * ((A + 1) + (A - 1) * c + q) / d, -2 * A * ((A - 1) + (A + 1) * c) / d, A * ((A + 1) + (A - 1) * c - q) / d, 2 * ((A - 1) - (A + 1) * c) / d, ((A + 1) - (A - 1) * c - q) / d];
}

// ---- 긴 잔향 합성용 FFT (렌더러 전용) ----------------------------------------
const turns = new Map(); // 길이마다 회전 인수를 한 번만 셈한다. 단계별로 이어 붙여 차례로 읽는다
function turnOf(n) {
  if (!turns.has(n)) {
    const c = new Float64Array(n), d = new Float64Array(n);
    for (let h = 1; h < n; h <<= 1) for (let k = 0; k < h; k++) { c[h + k] = Math.cos(Math.PI * k / h); d[h + k] = Math.sin(Math.PI * k / h); }
    turns.set(n, [c, d]);
  }
  return turns.get(n);
}
function fft(re, im, inv) {
  const n = re.length, [wr, wi] = turnOf(n), sign = inv ? 1 : -1;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let i = 0; i < n; i += 2) { const v = i + 1, x = re[v], y = im[v]; re[v] = re[i] - x; im[v] = im[i] - y; re[i] += x; im[i] += y; } // 첫 단계는 곱할 것이 없다
  for (let h = 2; h < n; h <<= 1) for (let i = 0; i < n; i += h << 1) for (let u = i, v = i + h, w = h; u < i + h; u++, v++, w++) {
    const c = wr[w], d = sign * wi[w], p = re[v], q = im[v], x = p * c - q * d, y = p * d + q * c; re[v] = re[u] - x; im[v] = im[u] - y; re[u] += x; im[u] += y;
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** 모노 소리 x에 좌우 울림 hl, hr을 입혀 outL, outR에 더한다. 왼쪽을 실수부, 오른쪽을 허수부에 실어 한 번에 셈한다 */
export function convolveInto(outL, outR, x, hl, hr, gain) {
  const long = Math.max(hl.length, hr.length); let n = 1 << 15; while (n < long * 2) n <<= 1; const step = n - long + 1;
  const a = new Float64Array(n), b = new Float64Array(n), r = new Float64Array(n), i = new Float64Array(n); a.set(hl); b.set(hr); fft(a, b);
  for (let at = 0; at < x.length; at += step) {
    const part = x.subarray(at, at + step); if (part.every(v => v === 0)) continue; // 쉬는 동안은 셈하지 않는다
    r.fill(0); i.fill(0); r.set(part); fft(r, i);
    for (let k = 0; k < n; k++) { const t = r[k] * a[k] - i[k] * b[k]; i[k] = r[k] * b[k] + i[k] * a[k]; r[k] = t; }
    fft(r, i, true); for (let k = 0; k < n && at + k < outL.length; k++) { outL[at + k] += r[k] * gain; outR[at + k] += i[k] * gain; }
  }
}

/** 같은 음을 낸 두 녹음을 겹쳐 넘어갈 때, 물결이 엇갈려 소리가 꺼지지 않도록 다음 녹음을 한 물결 안에서 늦출 길이(초)를 찾는다.
 *  a, b = {x: 표본들, at: 넘어가는 순간의 자리(초), rate}, midi = 음높이, lap = 겹치는 시간 */
export function align(a, b, midi, sr, lap = 0.1) {
  const hz = 440 * 2 ** ((midi - 69) / 12), T = 1 / hz, n = Math.ceil(Math.max(0.02, 4 * T) / (T / 24)), dt = T / 24, from = lap * 0.5 - n * dt / 2, pick = (s, t) => { const p = (s.at + t * s.rate) * sr, k = Math.floor(p); return k < 0 || k + 1 >= s.x.length ? 0 : s.x[k] + (s.x[k + 1] - s.x[k]) * (p - k); };
  const u = Float32Array.from({ length: n }, (_, i) => pick(a, from + i * dt)); let best = 0, top = -Infinity;
  for (let d = 0; d < 32; d++) { const late = d / 32 * T; let c = 0; for (let i = 0; i < n; i++) c += u[i] * pick(b, from + i * dt + late); if (c > top) { top = c; best = late; } }
  return best * b.rate;
}
