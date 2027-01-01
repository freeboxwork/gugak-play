// 파헬벨 캐논을 국악 네 마당으로 새로 편곡한다. 실행하면 public/songs/pachelbel.json을 만든다.
// 원곡: 요한 파헬벨(1653~1706), 바이올린 셋과 통주저음을 위한 카논 P.37. 저작권이 끝난 곡이다.
// 바이올린 선율은 Mutopia Project의 원전 편성 악보(Michael Fischer v. Mollard, CC BY 4.0)로 대조했다.
// https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2047  다른 편곡이나 피아노 악보는 참고하지 않았다.
import { writeFile } from 'node:fs/promises';
import { parsePitch } from '../public/score.js';

// 원곡은 라장조다. 거문고의 문현이 E♭이고 25현가야금 녹음도 이 조에 가장 가까워, 모두 반음 올려 황종(E♭)을 으뜸음으로 삼는다.
const UP = 1, P = {}, u3 = 1 / 3, r4 = x => +x.toFixed(4), cl = (x, a = 0.05, b = 1) => Math.max(a, Math.min(b, x));
const put = (i, at, dur, p, o = {}) => (P[i] ??= []).push({ at: r4(at), dur: r4(dur), pitch: (typeof p === 'string' ? parsePitch(p) : p) + UP, ...o, velocity: +cl(o.velocity ?? 0.7).toFixed(3) });
const hit = (i, at, stroke, v, dur = u3) => (P[i] ??= []).push({ at: r4(at), dur: r4(dur), stroke, velocity: +cl(v).toFixed(3) });
/** "F#5:2~[추성]'" 가락. 숫자는 unit의 몇 배인지, ~ 농현, ~~ 깊은 농현, ' 숨, * 세게. 음이 높아지면 조금 더 세게 낸다 */
function sing(i, at, unit, text, { oct = 0, vel = 0.68, art = 1, swell = 0.004, beat = 1 / unit } = {}) {
  const out = []; let u = 0;
  for (const k of text.split(/[\s|]+/).filter(Boolean)) {
    const [, p, n, vib, orn, br, acc] = /^([A-GR][#b]?\d?):([\d.]+)(~~?)?(?:\[([^\]]+)\])?(')?(\*)?$/.exec(k) ?? (() => { throw new Error(k); })(), d = +n;
    if (p !== 'R') out.push([u, d, parsePitch(p) + oct * 12, vib, orn, br, acc]); u += d;
  }
  const mid = out.reduce((s, x) => s + x[2], 0) / out.length;
  for (const [a, d, m, vib, orn, br, acc] of out) {
    const strong = Math.abs(a % beat) < 1e-6, [tech, o2] = [orn?.split(',').find(x => TECH.has(x)), orn?.split(',').find(x => !TECH.has(x))];
    put(i, at + a * unit, d * unit * (br ? 1 : art), m, { velocity: vel + (m - mid) * swell + (strong ? 0.03 : -0.035) + (acc ? 0.1 : 0), ...(vib && { vibrato: vib === '~~' ? 0.8 : 0.5 }), ...(tech && { tech }), ...(o2 && { orn: o2 }), ...(br && { breath: true }) });
  }
  return u * unit;
}
const TECH = new Set(['싸랭', '슬기둥', '연튕김', '튕기기', '짚기', '끊어 내기']);

// ---- 원곡: 한 박에 화음 하나, 여덟 박이 한 바퀴 -----------------------------------
const BASS = [50, 45, 47, 42, 43, 38, 43, 45]; // D A B F# G D G A
// 바이올린 선율의 첫 열 변주. 숫자는 32분음표 몇 개인지
const V = [,
  'F#5:8 E5:8 D5:8 C#5:8 B4:8 A4:8 B4:8 C#5:8',
  'D5:8 C#5:8 B4:8 A4:8 G4:8 F#4:8 G4:8 E4:8',
  'D4:4 F#4:4 A4:4 G4:4 F#4:4 D4:4 F#4:4 E4:4 D4:4 B3:4 D4:4 A4:4 G4:4 B4:4 A4:4 G4:4',
  'F#4:4 D4:4 E4:4 C#5:4 D5:4 F#5:4 A5:4 A4:4 B4:4 G4:4 A4:4 F#4:4 D4:4 D5:4 D5:6 C#5:2',
  'D5:2 C#5:2 D5:2 D4:2 C#4:2 A4:2 E4:2 F#4:2 D4:2 D5:2 C#5:2 B4:2 C#5:2 F#5:2 A5:2 B5:2 G5:2 F#5:2 E5:2 G5:2 F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 E4:2 G4:2 F#4:2 E4:2',
  'D4:2 E4:2 F#4:2 G4:2 A4:2 E4:2 A4:2 G4:2 F#4:2 B4:2 A4:2 G4:2 A4:2 G4:2 F#4:2 E4:2 D4:2 B3:2 B4:2 C#5:2 D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 E4:2 B4:2 A4:2 B4:2 A4:2 G4:2',
  'F#4:4 F#5:4 E5:8 R:4 D5:4 F#5:8 B5:8 A5:8 B5:8 C#6:8',
  'D6:4 D5:4 C#5:8 R:4 B4:4 D5:8 D5:12 D5:4 D5:4 G5:4 E5:4 A5:4',
  'A5:2 F#5:1 G5:1 A5:2 F#5:1 G5:1 A5:1 A4:1 B4:1 C#5:1 D5:1 E5:1 F#5:1 G5:1 F#5:2 D5:1 E5:1 F#5:2 F#4:1 G4:1 A4:1 B4:1 A4:1 G4:1 A4:1 F#4:1 G4:1 A4:1 G4:2 B4:1 A4:1 G4:2 F#4:1 E4:1 F#4:1 E4:1 D4:1 E4:1 F#4:1 G4:1 A4:1 B4:1 G4:2 B4:1 A4:1 B4:2 C#5:1 D5:1 A4:1 B4:1 C#5:1 D5:1 E5:1 F#5:1 G5:1 A5:1',
  'F#5:2 D5:1 E5:1 F#5:2 E5:1 D5:1 E5:1 C#5:1 D5:1 E5:1 F#5:1 E5:1 D5:1 C#5:1 D5:2 B4:1 C#5:1 D5:2 D4:1 E4:1 F#4:1 G4:1 F#4:1 E4:1 F#4:1 D5:1 C#5:1 D5:1 B4:2 D5:1 C#5:1 B4:2 A4:1 G4:1 A4:1 G4:1 F#4:1 G4:1 A4:1 B4:1 C#5:1 D5:1 B4:2 D5:1 C#5:1 D5:2 C#5:1 B4:1 C#5:1 D5:1 E5:1 D5:1 C#5:1 D5:1 B4:1 C#5:1'];
const e8 = 1 / 8;
// 느린 주제에 국악기의 숨과 떨림을 적은 것. 음과 길이는 원곡 그대로다
const V1 = "F#5:8~[떠이어] E5:8 D5:8~ C#5:8' B4:8~ A4:8 B4:8 C#5:8'", V2 = "D5:8~ C#5:8 B4:8~ A4:8' G4:8 F#4:8~ G4:8 E4:8'";
const V7 = "F#4:4 F#5:4 E5:8~' R:4 D5:4 F#5:8~ B5:8~ A5:8 B5:8~ C#6:8~", V8 = "D5:4 C#5:8~' R:4 B4:4 D5:8~ D5:12~ D5:4 D5:4 G5:4 E5:4 A5:4'"; // 여덟째 변주의 첫 음은 앞 숨에 붙인다
const plain = s => s.replace('[떠이어]', '');

// ---- 새로 지은 가락 ---------------------------------------------------------------
// 굿거리 가락. 주제의 뼈대(F# E D C# B A B C#)를 한 박 셋으로 풀고, 네 가락이 두 장단 간격으로 돌림이 되게 지었다
const M1 = "F#5:2~ A5:1 E5:2 F#5:1 D5:2~ E5:1 C#5:2 A4:1' B4:2 D5:1 A4:2~ D5:1 B4:1 D5:1 E5:1 C#5:2 E5:1'";
const M1L = M1.replace('F#5:2~ A5:1', 'F#5:3~'); // 해금과 향피리의 음역에 맞춘 것
const reed = s => s.replace(/(F#5:\d+)~+/g, '$1'); // 향피리의 가장 높은 음에는 떨림 녹음이 없어 곧게 낸다
const M2 = "D5:3~ C#5:2 D5:1 B4:2 C#5:1 A4:3~' G4:2 B4:1 F#4:2~ A4:1 G4:2 B4:1 A4:2 C#5:1'";
const M3 = "A5:2~ F#5:1 E5:1 F#5:1 A5:1 B5:2~ A5:1 F#5:2 E5:1' D5:1 E5:1 G5:1 F#5:2~ A5:1 B5:1 A5:1 G5:1 E5:2 C#5:1'";
const M4 = "D6:3~ C#6:2 A5:1 B5:2~ D6:1 A5:3~' B5:1 A5:1 G5:1 A5:2~ F#5:1 G5:1 A5:1 B5:1 A5:1 G5:1 E5:1'";
// 산조가야금 독주
const S1 = 'D4:2[싸랭] E4:1 E4:2~ A4:1 B4:2[전성] A4:1 F#4:3~ | G4:1 B4:1 D5:1 A4:2[추성] F#4:1 G4:1 E4:1 D4:1 E4:2[싸랭] C#4:1';
const S2 = 'D4:1 A3:1 D4:1 E4:1 C#4:1 A3:1 B3:1 D4:1 F#4:1 A4:1 F#4:1 C#4:1 | D4:1 B3:1 G3:1 A3:1 D4:1 F#4:1 B4:1 A4:1 G4:1 E4:1 C#4:1 A3:1';
// 자진모리 가락. 화음 하나가 두 박으로 늘어난다
const N1_ = "D5:2 E5:1 F#5:2~ D5:1 | E5:2 F#5:1 E5:1 C#5:1 A4:1' | B4:2 C#5:1 D5:2~ F#5:1 | C#5:1 D5:1 C#5:1 A4:3~' | B4:2 A4:1 B4:1 D5:1 B4:1 | A4:2 D5:1 F#5:3~' | G5:1 F#5:1 E5:1 D5:1 E5:1 B4:1 | C#5:2 D5:1 E5:3~'";
const N2_ = "A5:3~ A5:2 B5:1 | C#6:2 B5:1 A5:3~' | B5:2 A5:1 F#5:2 A5:1 | A5:3~ F#5:3' | D5:1 E5:1 G5:1 B5:2~ A5:1 | F#5:2 A5:1 D6:3~' | B5:1 D6:1 B5:1 A5:1 G5:1 E5:1 | E5:2 A5:1 A5:3~'";
const quick = s => s.replace(/(:[123])~+/g, '$1'), N1 = quick(N1_), N2 = quick(N2_); // 빠른 대목의 짧은 음은 떨 겨를이 없다
// 첫째와 둘째 변주를 두 배로 늘인 것. 절정에서 겹친다
const LONG1 = "F#5:6~~ E5:6~ D5:6~~ C#5:6~' B4:6~ A4:6~~ B4:6~ C#5:6~~'", LONG2 = "D6:6~ C#6:6~ B5:6~~ A5:6~' G5:3 B5:3~ A5:3 D6:3~ B5:3 D6:3 C#6:3 E6:3'";

// ---- 반주 ----------------------------------------------------------------------
function ground(at, v, { tech = false, lilt = 0 } = {}) { // 거문고가 짚는 바탕. 문현(황종)이 화음에 맞는 자리에서만 슬기둥과 싸랭을 쓴다
  BASS.forEach((m, k) => {
    const open = [0, 2, 4, 5, 6].includes(k), t = tech && open ? (k === 0 ? '슬기둥' : k === 4 ? '싸랭' : null) : null;
    put('geomungo', at + k, 1, m, { velocity: v + (k % 4 === 0 ? 0.08 : k % 2 ? -0.05 : 0), ...(t && { tech: t }) });
    if (lilt && k % 2) put('geomungo', at + k + 2 * u3, u3, m + (k === 5 ? 12 : 7), { velocity: v * lilt });
  });
}
const ARP = ['A3 F#4 A3 E4 F#3 D4 A3 C#4 G3 D4 F#3 D4 G3 B3 A3 E4', 'A3 D4 C#4 E4 B3 F#4 A3 F#4 B3 G4 A3 F#4 B3 D4 C#4 E4'];
const WAVE = 'D4 F#4 A4 F#4 C#4 E4 A4 E4 D4 F#4 B4 F#4 C#4 F#4 A4 F#4 D4 G4 B4 G4 D4 F#4 A4 F#4 D4 G4 B4 G4 C#4 E4 A4 E4';
function arp(i, at, text, v) { const t = text.split(' '), n = t.length / 8; t.forEach((p, k) => put(i, at + k / n, 1 / n * 1.6, p, { velocity: v + (k % n === 0 ? 0.05 : -0.03) + 0.03 * Math.sin(k * 2.3 + at) })); }
const TRIO = [['A3', 'D4', 'F#4'], ['A3', 'C#4', 'E4'], ['B3', 'D4', 'F#4'], ['A3', 'C#4', 'F#4'], ['B3', 'D4', 'G4'], ['A3', 'D4', 'F#4'], ['B3', 'D4', 'G4'], ['C#4', 'E4', 'A4']];
function lilt(at, v, more) { // 굿거리 반주: 홀수 박은 눌러 주고 짝수 박은 굴린다
  TRIO.forEach(([a, b, c], k) => {
    const t = at + k;
    if (k % 2 === 0) { put('gayageum25', t, 1, a, { velocity: v + 0.06 }); put('gayageum25', t + 2 * u3, u3, b, { velocity: v - 0.08 }); put('gayageum25', t + 2 * u3, u3, c, { velocity: v - 0.04 }); if (more) put('gayageum25', t + u3, u3, c, { velocity: v - 0.12 }); }
    else { put('gayageum25', t, u3, a, { velocity: v }); put('gayageum25', t + u3, u3, b, { velocity: v - 0.09 }); put('gayageum25', t + 2 * u3, u3, c, { velocity: v - 0.03 }); }
  });
}
function drive(at, v, tutti) { // 자진모리 반주. 화음마다 두 박(여섯 칸)
  TRIO.forEach(([a, b, c], k) => {
    const t = at + 2 * k, m = BASS[k];
    put('geomungo', t, 1, m, { velocity: v + 0.1, ...(k === 0 && { tech: '싸랭' }) }); put('geomungo', t + 1, 2 * u3, m + 12 > 59 ? m : m + 12, { velocity: v - 0.06 }); put('geomungo', t + 5 * u3, u3, k === 5 ? m + 12 : m + 7, { velocity: v - 0.12 });
    [[0, a, 0.05], [2, c, -0.05], [3, b, 0], [5, c, -0.06]].forEach(([s, p, q]) => put('gayageum25', t + s * u3, 2 * u3, p, { velocity: v + q }));
    if (tutti) [[1, b, -0.12], [4, a, -0.1]].forEach(([s, p, q]) => put('gayageum25', t + s * u3, u3, p, { velocity: v + q }));
  });
}
const bow = (at, v, len, o = {}) => BASS.forEach((m, k) => put('ajaeng', at + k * len, len, m < 40 ? m + 12 : m, { velocity: v + (k % 4 === 0 ? 0.04 : 0), ...(k % 4 === 3 && { breath: true }), ...o }));

// ---- 장단: 마디마다 잔가락을 바꾼다 ------------------------------------------------
const GUT = [
  [[0, '덩', 0.84], [2, '기덕', 0.52], [3, '쿵', 0.66], [4, '더러러러', 0.5], [6, '쿵', 0.72], [8, '기덕', 0.56], [9, '쿵', 0.66], [10, '더러러러', 0.48]],
  [[0, '덩', 0.8], [2, '덕', 0.44], [3, '쿵', 0.68], [5, '더', 0.36], [6, '쿵', 0.74], [8, '기덕', 0.58], [9, '쿵', 0.64], [11, '덕', 0.42]],
  [[0, '덩', 0.86], [2, '기덕', 0.5], [3, '쿵', 0.66], [4, '더러러러', 0.46], [6, '쿵', 0.74], [7, '덕', 0.4], [8, '기덕', 0.6], [9, '쿵', 0.7], [10, '덕', 0.52], [11, '덕', 0.6]]];
function gut(at, f, n) { for (const [s, k, v] of GUT[n]) hit('janggu', at + s * u3, k, v * f); }
const JAJ = [
  [[0, '덩', 0.92], [3, '쿵', 0.66], [5, '덕', 0.46], [6, '쿵', 0.74], [8, '덕', 0.66], [9, '쿵', 0.68], [11, '덕', 0.44]],
  [[0, '덩', 0.88], [2, '덕', 0.48], [3, '쿵', 0.66], [6, '쿵', 0.76], [8, '기덕', 0.68], [9, '쿵', 0.66], [10, '더', 0.38], [11, '덕', 0.5]],
  [[0, '덩', 0.94], [2, '기덕', 0.56], [3, '쿵', 0.7], [5, '덕', 0.5], [6, '덩', 0.84], [8, '덕', 0.62], [9, '쿵', 0.7], [10, '더러러러', 0.66]]];
function jaj(at, f, n, metal) {
  for (const [s, k, v] of JAJ[n]) hit('janggu', at + s * u3, k, v * f);
  hit('jwago', at, '쿵', 0.8 * f); hit('jwago', at + 2, '쿵', 0.52 * f);
  if (metal) for (const [s, k, v] of [[0, '갱', 0.8], [3, '갱', 0.55], [5, '지', 0.4], [6, '갱', 0.68], [8, '갱', 0.58], [9, '갱', 0.52], [11, '지', 0.4]]) if (metal > 1 || s % 3 === 0) hit('kkwaenggwari', at + s * u3, k, v * f);
}

const tempo = []; let t = 0;
// ==== 첫째 마당: 바탕. 거문고가 길을 내고 대금, 해금, 아쟁이 여덟 박 간격으로 따라간다 (원곡의 돌림) ====
ground(t, 0.72, { tech: true }); t += 8;
ground(t, 0.62); arp('gayageum25', t, ARP[0], 0.46); t += 8;
tempo.push({ at: t, bpm: 61, over: 8 });
ground(t, 0.56, { tech: true }); arp('gayageum25', t, ARP[0], 0.46); sing('daegeum', t, e8, V1, { vel: 0.62 }); t += 8;
ground(t, 0.56); arp('gayageum25', t, ARP[1], 0.47); sing('daegeum', t, e8, V2, { vel: 0.62 }); sing('haegeum', t, e8, plain(V1), { vel: 0.6 }); t += 8;
ground(t, 0.58, { tech: true }); arp('gayageum25', t, ARP[1], 0.48); sing('daegeum', t, e8, V[3] + "'", { vel: 0.64 }); sing('haegeum', t, e8, V2, { vel: 0.62 }); sing('ajaeng', t, e8, plain(V1), { oct: -1, vel: 0.62 }); t += 8;
tempo.push({ at: t, bpm: 64, over: 8 });
ground(t, 0.6); arp('gayageum25', t, WAVE, 0.44); sing('daegeum', t, e8, V[4].replace('D5:6 C#5:2', "D5:6~ C#5:2'"), { vel: 0.68 }); sing('haegeum', t, e8, V[3] + "'", { vel: 0.64 }); sing('ajaeng', t, e8, V2, { oct: -1, vel: 0.64 }); t += 8;

// ==== 둘째 마당: 흐름. 산조가야금과 25현가야금이 잔가락을 돌림으로 주고받는다 ====
ground(t, 0.58, { tech: true }); arp('gayageum25', t, ARP[0], 0.44); sing('sanjo_gayageum', t, e8, V[5], { oct: -1, vel: 0.66, beat: 8 }); sing('ajaeng', t, e8, V[3] + "'", { oct: -1, vel: 0.6 }); t += 8;
tempo.push({ at: t, bpm: 68, over: 8 });
ground(t, 0.58); sing('sanjo_gayageum', t, e8, V[6], { vel: 0.66, beat: 8 }); sing('gayageum25', t, e8, V[5], { oct: -1, vel: 0.58, beat: 8 }); sing('daegeum', t, e8, plain(V1), { vel: 0.58 }); sing('haegeum', t, e8, V2, { vel: 0.54 }); t += 8;
ground(t, 0.6, { tech: true }); sing('gayageum25', t, e8, V[6], { vel: 0.56, beat: 8 }); arp('sanjo_gayageum', t, ARP[1], 0.5); bow(t, 0.5, 1); sing('daegeum', t, e8, V7 + " D6:4'", { vel: 0.7 }); t += 8;
ground(t, 0.6); arp('gayageum25', t, WAVE, 0.46); bow(t, 0.5, 1); sing('daegeum', t + 0.5, e8, V8, { vel: 0.68 }); sing('haegeum', t, e8, V7 + " D6:4'", { oct: -1, vel: 0.64 }); t += 8;
tempo.push({ at: t, bpm: 72, over: 8 });
ground(t, 0.6, { tech: true }); arp('gayageum25', t, ARP[0], 0.48); sing('sanjo_gayageum', t, e8, V[9], { oct: -1, vel: 0.72, beat: 8 }); sing('haegeum', t + 0.5, e8, V8, { oct: -1, vel: 0.56 }); t += 8;
ground(t, 0.64); sing('gayageum25', t, e8, V[9], { vel: 0.66, beat: 8 }); sing('sanjo_gayageum', t, e8, V[10], { oct: -1, vel: 0.66, beat: 8 }); bow(t, 0.54, 1);
[[7, '덕', 0.34], [7 + u3, '덕', 0.42], [7 + 2 * u3, '더러러러', 0.56]].forEach(([b, k, v]) => hit('janggu', t + b, k, v)); t += 8;

// ==== 셋째 마당: 굿거리. 새 가락 넷이 대금, 해금, 향피리 사이를 돈다 ====
tempo.push({ at: t, bpm: 75 }); hit('jing', t, '징', 0.5, 1);
const C0 = t, WHO = [ // 여덟 박마다: 거문고 세기, 가야금 잔가락, [악기, 가락, 옥타브, 세기]
  [0.62, 0, [['daegeum', M1, 0, 0.72]]],
  [0.62, 0, [['daegeum', M2, 0, 0.66], ['haegeum', M1L, 0, 0.66]]],
  [0.64, 1, [['daegeum', M3, 0, 0.72], ['haegeum', M2, 0, 0.64], ['piri', M1, -1, 0.66]]],
  [0.66, 1, [['daegeum', M4, 0, 0.74], ['haegeum', M3, -1, 0.66], ['piri', M2, -1, 0.66]]],
  [0.56, 0, [['sanjo_gayageum', S1, 0, 0.78]]],
  [0.58, 0, [['sanjo_gayageum', S2, 0, 0.74], ['daegeum', M2, 0, 0.52]]],
  [0.68, 1, [['piri', reed(M1L), 0, 0.7], ['haegeum', M1L, 0, 0.66], ['daegeum', M3, 0, 0.72], ['ajaeng', M2, -1, 0.6]]],
  [0.72, 1, [['piri', reed(M1L), 0, 0.74], ['haegeum', M2, 0, 0.7], ['daegeum', M4, 0, 0.78], ['sogeum', M4, 0, 0.6]]]];
WHO.forEach(([v, more, who], k) => {
  ground(t, v, { tech: k % 2 === 0, lilt: 0.7 }); lilt(t, k === 4 || k === 5 ? 0.42 : 0.5, more);
  gut(t, k < 1 ? 0.78 : k === 4 || k === 5 ? 0.72 : 0.92, k % 2); gut(t + 4, k < 1 ? 0.84 : k === 4 || k === 5 ? 0.72 : 0.95, k === 3 || k === 7 ? 2 : 1);
  for (const [i, m, oct, vel] of who) sing(i, t, u3, m, { oct, vel, beat: 3 });
  if (k === 6) hit('jing', t, '징', 0.5, 1);
  t += 8;
});
tempo.push({ at: C0 + 48, bpm: 84, over: 16 });

// ==== 넷째 마당: 자진모리. 화음을 두 배로 늘여 놀다가, 처음의 주제가 긴 소리로 돌아온다 ====
tempo.push({ at: t, bpm: 112 }); const D0 = t;
hit('jing', t, '징', 0.62, 1); jaj(t, 0.9, 0, 0); put('geomungo', t, 1, 38, { velocity: 0.8, tech: '싸랭' }); put('geomungo', t + 2, 1, 38, { velocity: 0.7 }); t += 4;
for (let k = 0; k < 4; k++) {
  const f = [0.86, 0.92, 1, 1][k]; drive(t, [0.56, 0.6, 0.64, 0.68][k], k > 1);
  for (let b = 0; b < 4; b++) jaj(t + 4 * b, f, b === 3 ? 2 : b % 2, k === 0 ? 0 : k === 1 ? 1 : 2);
  if (k > 1) hit('jing', t, '징', 0.6, 1);
  if (k === 0) { sing('haegeum', t, u3, N1, { vel: 0.74, beat: 3 }); sing('sanjo_gayageum', t, u3, N1.replace(/[~']/g, ''), { oct: -1, vel: 0.62, beat: 3 }); }
  if (k === 1) { sing('piri', t, u3, reed(N1), { vel: 0.72, beat: 3 }); sing('haegeum', t, u3, N1, { vel: 0.66, beat: 3 }); sing('daegeum', t, u3, N2, { vel: 0.72, beat: 3 }); sing('sanjo_gayageum', t, u3, N1.replace(/[~']/g, ''), { oct: -1, vel: 0.6, beat: 3 }); bow(t, 0.54, 2); }
  if (k === 2) { sing('piri', t, u3, reed(LONG1), { vel: 0.78 }); sing('haegeum', t, u3, LONG1, { vel: 0.74 }); sing('ajaeng', t, u3, LONG1, { oct: -1, vel: 0.72 }); sing('daegeum', t, u3, LONG2, { vel: 0.76 }); sing('sogeum', t, u3, LONG2, { vel: 0.6 }); sing('sanjo_gayageum', t, u3, N1.replace(/[~']/g, ''), { oct: -1, vel: 0.66, beat: 3 }); }
  if (k === 3) { sing('piri', t, u3, reed(N1), { vel: 0.8, beat: 3 }); sing('haegeum', t, u3, N1, { vel: 0.74, beat: 3 }); sing('daegeum', t, u3, N2, { vel: 0.8, beat: 3 }); sing('sogeum', t, u3, N2, { vel: 0.64, beat: 3 }); sing('sanjo_gayageum', t, u3, N1.replace(/[~']/g, ''), { oct: -1, vel: 0.68, beat: 3 }); bow(t, 0.6, 2); }
  t += 16;
}
tempo.push({ at: D0 + 20, bpm: 118, over: 16 }, { at: D0 + 52, bpm: 126, over: 14 });
// 딸림화음에서 세 번 치고 멈춘다. 징의 여운 속에서 처음으로 돌아간다
for (const [b, v] of [[0, 0.8], [2 * u3, 0.72], [4 * u3, 0.95]]) {
  const last = b > 1, d = last ? 1.6 : 0.5;
  hit('janggu', t + b, '덩', v); hit('jwago', t + b, '쿵', v); hit('kkwaenggwari', t + b, last ? '갱' : '객', v * 0.8);
  put('geomungo', t + b, d, 45, { velocity: v }); for (const p of ['A3', 'E4', 'A4']) put('gayageum25', t + b, d, p, { velocity: v * 0.8 });
  for (const [i, p] of [['piri', 'E5'], ['haegeum', 'C#5'], ['daegeum', 'A5'], ['ajaeng', 'A3']]) put(i, t + b, last ? 1.5 : 0.45, p, { velocity: v * 0.9, tech: '끊어 내기', ...(last && { breath: true }) });
}
hit('jing', t + 4 * u3, '징', 0.95, 1); t += 5;

// ==== 맺음: 처음의 빠르기로 돌아와 대금과 해금이 마주 부르고, 단소가 홀로 주제를 다시 부른다 ====
tempo.push({ at: t - 3, bpm: 58 }); const E0 = t;
ground(t, 0.52, { tech: true }); arp('gayageum25', t, ARP[0], 0.44); sing('daegeum', t, e8, V1, { vel: 0.58 }); sing('haegeum', t, e8, V2, { vel: 0.5 }); bow(t, 0.42, 1); t += 8;
arp('gayageum25', t, ARP[1], 0.38); ground(t, 0.42); sing('danso', t, e8, "F#5:8~ E5:8 D5:8~ C#5:8' B4:8~ A4:8 B4:8 C#5:8~'", { vel: 0.6 }); t += 8;
tempo.push({ at: E0 + 11, bpm: 46, over: 5 });
put('geomungo', t, 4, 38, { velocity: 0.56, tech: '싸랭' }); ['D3', 'A3', 'D4', 'F#4', 'A4', 'D5'].forEach((p, k) => put('gayageum25', t + k * 0.14, 4, p, { velocity: 0.42 + k * 0.02 }));
put('danso', t, 3.2, 'D5', { velocity: 0.5, vibrato: 0.5, breath: true }); put('ajaeng', t, 3.6, 50, { velocity: 0.34, breath: true }); hit('jing', t, '징', 0.3, 1);
put('sanjo_gayageum', t + 2, 3, 'D4', { velocity: 0.4, tech: '싸랭' }); t += 5;

const MIX = { daegeum: [1.04, 0.14, 0.34], haegeum: [0.84, -0.28, 0.38], piri: [0.58, 0.3, 0.55], sogeum: [0.48, 0.05, 0.7], danso: [1, 0, 0.3], sanjo_gayageum: [0.96, -0.38, 0.14], gayageum25: [0.86, 0.36, 0.22], geomungo: [0.95, -0.1, 0.28], ajaeng: [1, 0.2, 0.44], janggu: [0.7, 0, 0.36], jwago: [0.5, 0, 0.6], kkwaenggwari: [0.27, 0.42, 0.85], jing: [0.52, -0.2, 0.9] };
export const score = {
  title: '파헬벨 캐논 · 국악 네 마당', bpm: 58, humanize: 0.35, expression: 0.85, space: 'hall', beats_per_line: 4, auto: false,
  tempo: tempo.sort((a, b) => a.at - b.at), parts: Object.entries(P).map(([instrument, notes]) => ({ instrument, volume: MIX[instrument][0], pan: MIX[instrument][1], distance: MIX[instrument][2], notes: notes.sort((a, b) => a.at - b.at) })),
};
export const madang = { first: 0, second: 48, third: C0, fourth: D0, coda: E0, end: t };
await writeFile(new URL('../public/songs/pachelbel.json', import.meta.url), JSON.stringify(score));
