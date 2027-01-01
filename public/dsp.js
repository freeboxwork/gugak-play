// 소리 가공 규칙. 브라우저(Web Audio)와 WAV 렌더러가 같은 수치를 쓰게 한곳에 둔다.

/** 씨앗이 같으면 늘 같은 난수열(mulberry32). 저장할 때마다 소리가 달라지지 않게 한다. */
export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 울리는 곳. sec = 잔향이 60dB 줄어드는 시간, wet = 섞는 양, lp = 잔향의 밝기(Hz), pre = 첫 반사까지(초) */
export const SPACES = {
  none: { name: '울림 없음', sec: 0, wet: 0 },
  room: { name: '풍류방', sec: 0.7, wet: 0.2, lp: 5200, pre: 0.006 },
  hall: { name: '대청마루', sec: 1.5, wet: 0.26, lp: 4200, pre: 0.016 },
  theater: { name: '큰 극장', sec: 2.6, wet: 0.32, lp: 3400, pre: 0.028 },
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
function fft(re, im, inv) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, a = (inv ? 2 : -2) * Math.PI / len, wr = new Float64Array(h), wi = new Float64Array(h); for (let k = 0; k < h; k++) { wr[k] = Math.cos(a * k); wi[k] = Math.sin(a * k); }
    for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) { const u = i + k, v = u + h, xr = re[v] * wr[k] - im[v] * wi[k], xi = re[v] * wi[k] + im[v] * wr[k]; re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi; }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** x에 울림 h를 입힌 소리를 out에 더한다 */
export function convolveInto(out, x, h, gain) {
  let n = 1 << 15; while (n < h.length * 2) n <<= 1; const step = n - h.length + 1;
  const hr = new Float64Array(n), hi = new Float64Array(n); hr.set(h); fft(hr, hi);
  for (let at = 0; at < x.length; at += step) {
    const r = new Float64Array(n), i = new Float64Array(n); r.set(x.subarray(at, at + step)); fft(r, i);
    for (let k = 0; k < n; k++) { const a = r[k] * hr[k] - i[k] * hi[k]; i[k] = r[k] * hi[k] + i[k] * hr[k]; r[k] = a; }
    fft(r, i, true); for (let k = 0; k < n && at + k < out.length; k++) out[at + k] += r[k] * gain;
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
