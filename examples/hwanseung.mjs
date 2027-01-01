// 창작곡 "갈아타는 길". 지하철 환승 음악풍(4/4, 가야금 중심, 밝은 평조)의 새 선율이며 기존 환승곡의 선율은 쓰지 않았다.
// 실행하면 8초 안내음과 합주 버전을 public/songs/에 만든다. 음계: 솔라도레미 = B♭ C E♭ F G (25현가야금의 실제 줄)
import { writeFile } from 'node:fs/promises';
const BPM = 120;
const A = ['Eb5:1 F5:.5 Eb5:.5 C5:.5 Bb4:.5 C5:1', 'Eb5:.5 Eb5:.5 F5:.5 G5:.5 F5:1 Eb5:1', 'G5:.75 F5:.25 Eb5:.5 F5:.5 G5:.5 Bb5:.5 G5:1', 'F5:.5 Eb5:.5 C5:.5 F5:.5 Eb5:2'];
const B = ['Bb4:1 C5:1 Eb5:2', 'F5:1 Eb5:.5 F5:.5 G5:2', 'G5:1 F5:1 Eb5:1 C5:1', 'Eb5:.5 C5:.5 Bb4:3', 'Bb4:1 C5:1 Eb5:1 F5:1', 'G5:1 Bb5:1 G5:2', 'F5:.5 G5:.5 F5:.5 Eb5:.5 C5:1 Eb5:1', 'F5:4'];
const UNDER = ['G4:2 Bb4:2', 'C5:2 Bb4:2', 'C5:2 G4:2', 'Bb4:4']; // 대금이 이끌 때 해금의 받침 가락
const CH = { Eb: ['Eb3', 'Bb3', 'Eb4', 'G4'], C: ['C3', 'G3', 'C4', 'Eb4'], Bb: ['Bb2', 'F3', 'Bb3', 'D4'], Ab: ['Ab2', 'Eb3', 'Ab3', 'C4'] };
const RA = ['Eb', 'C', 'Eb', 'Bb'], RB = ['Eb', 'Ab', 'C', 'Bb', 'Eb', 'C', 'Ab', 'Bb'];
const up = (p, o) => p.slice(0, -1) + (Number(p.at(-1)) + o);

function make(title, build, mix) {
  const P = {}, put = (i, at, dur, pitch, o = {}) => (P[i] ??= []).push({ at: +at.toFixed(4), dur, pitch, ...o });
  const hit = (i, at, stroke, velocity) => (P[i] ??= []).push({ at: +at.toFixed(4), stroke, velocity });
  const tune = (i, at, text, { vel = 0.8, oct = 0, orn = false } = {}) => { let t = 0; for (const k of text.split(' ')) { const [p, n] = k.split(':'), d = Number(n); put(i, at + t, d >= 1 ? d : d * 0.95, oct ? up(p, oct) : p, { velocity: Math.min(1, vel + (t % 2 === 0 ? 0.1 : t % 1 ? -0.06 : 0)), vibrato: d >= 2 ? 0.55 : 0 }); t += d; } };
  // 가야금 왼손: 통통 튀는 8분음표 펼침
  const left = (at, r, vel = 0.6) => [0, 1, 2, 1, 3, 1, 2, 1].forEach((k, s) => put('gayageum25', at + s / 2, s ? 0.8 : 1.6, CH[r][k], { velocity: vel + (s ? (s === 4 ? 0.05 : -0.08) : 0.2) }));
  const gliss = (at, len, notes, v0 = 0.45) => notes.forEach((n, i) => put('gayageum25', at + len * i / notes.length, 1.2, n, { velocity: v0 + 0.4 * i / notes.length }));
  const beat = (at, f, fill) => {
    [[0, '덩', 0.95], [1, '덕', 0.65], [1.5, '쿵', 0.7], [2.5, '쿵', 0.75], [3, '덕', 0.75]].forEach(([s, k, v]) => hit('janggu', at + s, k, v));
    if (f > 0.5) [[0.75, '더', 0.35], [2, '덕', 0.45], [3.5, '덕', 0.45]].forEach(([s, k, v]) => hit('janggu', at + s, k, v));
    if (fill) hit('janggu', at + 3.5, '더러러러', 0.7);
    hit('jwago', at, '쿵', 0.9); hit('jwago', at + 2, '쿵', 0.65);
    if (f > 0.8) [0.5, 1, 1.5, 2.5, 3, 3.5].forEach(s => hit('kkwaenggwari', at + s, s % 1 ? '지' : '갱', s % 1 ? 0.4 : 0.6));
  };
  build({ put, hit, tune, left, gliss, beat });
  return { title, bpm: BPM, parts: Object.entries(P).map(([instrument, notes]) => ({ instrument, volume: mix[instrument][0], pan: mix[instrument][1], notes: notes.sort((a, b) => a.at - b.at) })) };
}
const RISE = ['Bb3', 'C4', 'Eb4', 'F4', 'G4', 'Bb4', 'C5', 'Eb5'];

export const short = make('갈아타는 길 (8초 안내음)', ({ tune, left, put }) => {
  A.forEach((m, i) => { tune('gayageum25', i * 4, m, { vel: 0.85 }); if (i < 3) left(i * 4, RA[i], 0.5); });
  [['Bb2', 0], ['F3', 0.5], ['Bb3', 1]].forEach(([p, d]) => put('gayageum25', 12 + d, 1.2, p, { velocity: 0.6 }));
  ['Eb3', 'Bb3', 'Eb4', 'G4'].forEach((p, i) => put('gayageum25', 14 + i * 0.06, 2, p, { velocity: 0.7 }));
}, { gayageum25: [1.6, 0] });

export const long = make('갈아타는 길', ({ put, hit, tune, left, gliss, beat }) => {
  let t = 0; const bass = r => put('geomungo', t, 2.4, CH[r][0], { velocity: 0.85 });
  const bar = (r, f, fill) => { left(t, r, f > 0.8 ? 0.62 : 0.52); if (f) { beat(t, f, fill); bass(r); put('geomungo', t + 2.5, 1.2, CH[r][1], { velocity: 0.6 }); } };
  A.forEach((m, i) => { bar(RA[i], 0); tune('gayageum25', t, m, { vel: 0.85 }); if (i === 3) hit('janggu', t + 3, '더러러러', 0.6); t += 4; });                    // 가야금 혼자
  A.forEach((m, i) => { bar(RA[i], 0.4, i === 3); tune('gayageum25', t, m, { vel: 0.8 }); tune('daegeum', t, m, { vel: 0.7 }); t += 4; });                         // 대금과 장구
  B.forEach((m, i) => { bar(RB[i], 0.7, i % 4 === 3); tune(i < 4 ? 'haegeum' : 'daegeum', t, m, { vel: 0.82, orn: true }); if (i > 3) tune('haegeum', t, UNDER[i - 4], { vel: 0.55 }); if (i === 7) gliss(t + 2, 2, RISE); t += 4; }); // 해금이 묻고 대금이 답한다
  for (let k = 0; k < 2; k++) A.forEach((m, i) => { bar(RA[i], 1, i === 3); tune('gayageum25', t, m, { vel: 0.78 }); tune('daegeum', t, m, { vel: 0.72 }); tune('sogeum', t, m.replaceAll('Bb5', 'Bb5'), { vel: 0.6, oct: k }); if (k) tune('haegeum', t, m.replaceAll('Bb5', 'Eb5'), { vel: 0.7 }); t += 4; }); // 다 함께, 두 번째는 소금이 한 옥타브 위
  // 맺음: 문이 열리듯 올라가는 뜯기와 마지막 한 음
  gliss(t, 1.5, RISE); hit('janggu', t, '덩', 0.8); hit('janggu', t + 1.5, '기덕', 0.6);
  hit('janggu', t + 2, '덩', 1); hit('jwago', t + 2, '쿵', 1); hit('jing', t + 2, '징', 0.7); ['Eb3', 'Bb3', 'Eb4', 'G4', 'Eb5'].forEach((p, i) => put('gayageum25', t + 2 + i * 0.05, 4, p, { velocity: 0.85 }));
  for (const [n, p] of [['daegeum', 'Eb5'], ['haegeum', 'Bb4'], ['sogeum', 'Bb5']]) put(n, t + 2, 3, p, { velocity: 0.65, vibrato: 0.6 });
}, { gayageum25: [1, 0.05], daegeum: [0.65, -0.3], haegeum: [0.8, 0.35], sogeum: [0.4, 0.2], geomungo: [1, -0.1], janggu: [0.6, 0], jwago: [0.7, 0], kkwaenggwari: [0.25, 0.5], jing: [0.35, -0.4] });

for (const [f, s] of [['hwanseung-short', short], ['hwanseung', long]]) await writeFile(new URL(`../public/songs/${f}.json`, import.meta.url), JSON.stringify(s));
