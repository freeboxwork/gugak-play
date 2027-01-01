// 창작 합주곡 "신명". 자진모리로 놀다가 휘모리로 몰아친다. 실행하면 public/songs/sinmyeong.json을 만든다.
import { writeFile } from 'node:fs/promises';
const BPM = 112, P = {}; // 악기별 음 목록
const put = (i, at, dur, pitch, o = {}) => (P[i] ??= []).push({ at: +at.toFixed(4), dur: +dur.toFixed(4), pitch, ...o });
const hit = (i, at, stroke, velocity) => (P[i] ??= []).push({ at: +at.toFixed(4), stroke, velocity: Math.min(1, +velocity.toFixed(2)) });
// "G4:2 A4:1" 가락. unit = 한 칸이 몇 박인지. 긴 음은 떨고, 센 박은 세게
function tune(i, at, unit, text, { up = 0, vel = 0.8, art = 0.94, cut = 1 } = {}) {
  let u = 0;
  for (const k of text.split(' ')) { const [p, n] = k.split(':'), d = Number(n), long = d >= 3; put(i, at + u * unit, d * unit * (long ? 1 : art), up ? shift(p, up) : p, { velocity: Math.min(1, vel + (u % cut === 0 ? 0.1 : 0)), vibrato: long ? 0.5 : 0 }); u += d; }
}
const shift = (p, o) => p.slice(0, -1) + (Number(p.at(-1)) + o);

const A = ['G4:2 A4:1 C5:2 D5:1 E5:2 D5:1 C5:3', 'D5:2 E5:1 D5:2 C5:1 A4:2 C5:1 A4:3', 'G4:2 A4:1 C5:2 D5:1 E5:1 G5:1 E5:1 D5:3', 'E5:2 D5:1 C5:2 A4:1 C5:1 D5:1 A4:1 C5:3'];
const B = ['G5:3 G5:2 A5:1 G5:2 E5:1 D5:3', 'E5:2 G5:1 E5:2 D5:1 C5:2 D5:1 E5:3', 'G5:2 A5:1 C6:2 A5:1 G5:2 E5:1 G5:3', 'E5:1 G5:1 E5:1 D5:2 C5:1 A4:1 C5:1 D5:1 C5:3'];
const H = ['C5:1 C5:1 D5:1 E5:1 G5:2 E5:2', 'D5:1 E5:1 D5:1 C5:1 A4:2 C5:2', 'G5:1 G5:1 A5:1 G5:1 E5:1 D5:1 C5:1 D5:1', 'E5:1 D5:1 C5:1 A4:1 C5:4'];
const ROOT = ['C', 'A', 'G', 'C'], BASS = { C: ['C3', 'G3', 'C4', 'E4'], A: ['A2', 'E3', 'A3', 'C4'], G: ['G2', 'D3', 'G3', 'D4'] };
const t3 = 1 / 3;

// 자진모리 한 장단의 타악. f = 흥(0~1): 커질수록 잔가락이 늘어난다
function jajin(at, f, last) {
  for (const [s, k, v] of [[0, '덩', 1], [3, '쿵', 0.75], [6, '쿵', 0.8], [8, '덕', 0.75], [9, '쿵', 0.75]]) hit('janggu', at + s * t3, k, v * (0.75 + f * 0.25));
  if (f > 0.4) { hit('janggu', at + 2 * t3, '기덕', 0.55); hit('janggu', at + 5 * t3, '덕', 0.6); }
  if (last) hit('janggu', at + 10 * t3, '더러러러', 0.85); else if (f > 0.7) hit('janggu', at + 11 * t3, '덕', 0.6);
  for (const [s, k, v] of [[0, '갱', 0.95], [2, '지', 0.5], [3, '갱', 0.65], [5, '지', 0.5], [6, '갱', 0.8], [8, '갱', 0.7], [9, '갱', 0.65], [11, '지', 0.5]]) if (f > 0.4 || s % 3 === 0) hit('kkwaenggwari', at + s * t3, k, v * (0.6 + f * 0.4));
  hit('jing', at, '징', 0.55 + f * 0.35); hit('jwago', at, '쿵', 0.95); hit('jwago', at + 2, '쿵', 0.7);
}
function pluck(at, r) { const b = BASS[r]; put('gayageum25', at, 1.6, b[0], { velocity: 0.95 }); [[2, 2], [3, 1], [5, 2], [6, 3], [8, 2], [9, 1], [11, 3]].forEach(([s, k]) => put('gayageum25', at + s * t3, 0.6, b[k], { velocity: s % 3 ? 0.6 : 0.75 })); }

let t = 0; const J = 4;
// 1. 여는 타악: 점점 차오른다
for (let i = 0; i < 4; i++, t += J) { jajin(t, 0.2 + i * 0.25, i === 3); }
tune('geomungo', t - J, t3, 'C3:3 G3:3 C3:3 G3:3', { vel: 0.8 });
// 2. 대금이 앞소리, 해금이 받아 함께
for (let i = 0; i < 8; i++, t += J) { jajin(t, i < 4 ? 0.5 : 0.7, i % 4 === 3); pluck(t, ROOT[i % 4]); tune('daegeum', t, t3, A[i % 4], { cut: 3 }); if (i > 3) tune('haegeum', t, t3, A[i % 4], { vel: 0.7, cut: 3 }); }
// 3. 높은 가락: 향피리와 해금이 주고, 대금이 받는다
for (let i = 0; i < 8; i++, t += J) { jajin(t, 0.85, i % 4 === 3); pluck(t, ROOT[i % 4]); if (i < 4 ? i % 2 === 0 : true) tune('haegeum', t, t3, B[i % 4].replaceAll('C6', 'E5'), { vel: 0.8, cut: 3 }); if (i < 4 ? i % 2 === 1 : true) tune('daegeum', t, t3, B[i % 4], { cut: 3 }); if (i > 3) tune('piri', t, t3, B[i % 4], { up: -1, vel: 0.6, cut: 3 }); tune('geomungo', t, t3, `${ROOT[i % 4] === 'C' ? 'C3' : ROOT[i % 4] + '2'}:6 G3:3 G3:3`, { vel: 0.75 }); }
// 4. 타악만: 꽹과리와 장구가 주고받는다
for (let i = 0; i < 4; i++, t += J) {
  hit('jing', t, '징', 0.9); hit('jwago', t, '쿵', 1); hit('jwago', t + 2, '쿵', 0.8);
  if (i === 3) { for (let s = 0; s < 12; s++) { hit('kkwaenggwari', t + s * t3, s % 3 ? '지' : '갱', 0.5 + s * 0.04); hit('janggu', t + s * t3, s % 3 ? '덕' : '덩', 0.55 + s * 0.035); } }
  else if (i % 2) ['덩', '덕', '덕', '쿵', '덕', '덕', '쿵', '기덕', '덕', '쿵', '덕', '더러러러'].forEach((k, s) => hit('janggu', t + s * t3, k, s % 3 ? 0.7 : 0.95));
  else { ['갱', '지', '갱', '갱', '지', '갱', '갱', '갱', '지', '갱', '지', '객'].forEach((k, s) => hit('kkwaenggwari', t + s * t3, k, s % 3 ? 0.65 : 0.95)); [0, 3, 6, 9].forEach(s => hit('janggu', t + s * t3, s ? '쿵' : '덩', 0.7)); }
}
// 5. 다 함께
for (let i = 0; i < 8; i++, t += J) { const M = i < 4 ? A : B; jajin(t, 1, i % 4 === 3); pluck(t, ROOT[i % 4]); tune('daegeum', t, t3, M[i % 4], { vel: 0.85, cut: 3 }); tune('haegeum', t, t3, M[i % 4].replaceAll('C6', 'E5'), { vel: 0.75, cut: 3 }); tune('piri', t, t3, M[i % 4], { up: i < 4 ? 0 : -1, vel: 0.65, cut: 3 }); tune('ajaeng', t, t3, `${ROOT[i % 4] === 'A' ? 'A2' : ROOT[i % 4] === 'G' ? 'G2' : 'C3'}:12`, { vel: 0.7 }); }
// 6. 휘모리: 한 장단이 3박 -> 2.4박으로 점점 빨라진다
for (let i = 0; i < 16; i++) {
  const c = 3 - 0.6 * i / 15, u = c / 8, r = ROOT[i % 4];
  [[0, '덩', 1], [2, '덕', 0.8], [3, '덕', 0.65], [4, '쿵', 0.9], [5, '덕', 0.7], [6, '쿵', 0.85], [7, '덕', 0.6]].forEach(([s, k, v]) => hit('janggu', t + s * u, k, v));
  for (let s = 0; s < 8; s++) hit('kkwaenggwari', t + s * u, s % 2 ? '지' : '갱', s % 4 === 0 ? 0.95 : s % 2 ? 0.45 : 0.7);
  hit('jwago', t, '쿵', 1); hit('jwago', t + 4 * u, '쿵', 0.8); if (i % 2 === 0) hit('jing', t, '징', 0.85);
  [0, 2, 1, 3, 2, 3, 1, 2].forEach((k, s) => put('gayageum25', t + s * u, u * 1.5, BASS[r][k], { velocity: s % 4 ? 0.65 : 0.95 }));
  tune('daegeum', t, u, H[i % 4], { vel: 0.85, cut: 4, up: i > 11 && i % 2 ? 1 : 0 }); tune('haegeum', t, u, H[i % 4], { vel: 0.78, cut: 4 }); if (i > 7) tune('piri', t, u, H[i % 4], { vel: 0.65, cut: 4, up: i % 4 === 2 ? -1 : 0 });
  t += c;
}
// 7. 맺음: 덩, 덩, 덩!
[0, 0.6, 1.2].forEach((d, i) => { hit('janggu', t + d, '덩', 1); hit('jwago', t + d, '쿵', 1); hit('kkwaenggwari', t + d, i < 2 ? '객' : '갱', 1); for (const [n, p] of [['daegeum', 'C5'], ['haegeum', 'C5'], ['piri', 'G4']]) put(n, t + d, i < 2 ? 0.35 : 2.6, p, { velocity: 0.9, vibrato: i < 2 ? 0 : 0.8 }); for (const p of ['C3', 'G3', 'C4', 'E4']) put('gayageum25', t + d, 2, p, { velocity: 0.9 }); });
hit('jing', t + 1.2, '징', 1);

const MIX = JSON.parse(process.env.MIX ?? 'null') ?? { daegeum: [1, -0.15], haegeum: [0.8, 0.35], piri: [0.6, -0.45], gayageum25: [0.8, 0.3], geomungo: [0.9, -0.3], ajaeng: [0.6, 0.1], janggu: [0.8, 0], kkwaenggwari: [0.4, 0.5], jing: [0.45, -0.5], jwago: [0.7, 0] };
export const score = { title: '신명', bpm: BPM, parts: Object.entries(P).map(([instrument, notes]) => ({ instrument, volume: MIX[instrument][0], pan: MIX[instrument][1], notes: notes.sort((a, b) => a.at - b.at) })) };
await writeFile(new URL('../public/songs/sinmyeong.json', import.meta.url), JSON.stringify(score));
