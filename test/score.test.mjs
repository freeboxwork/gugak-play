import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile, readdir, stat } from 'node:fs/promises';
import { compile, parsePitch, parseMelody, arirang, rangeOf, JANGDAN, beatsOf, yulName, yulHanja, noteName, clock, secAt, beatAt, tail } from '../public/score.js';
import { MODES, TECH, ornsOf, techsOf } from '../public/craft.js';
import { SPACES } from '../public/dsp.js';
import { renderWav } from '../server/render.mjs';
const PUB = new URL('../public/', import.meta.url), M = JSON.parse(await readFile(new URL('instruments.json', PUB), 'utf8'));
const mel = M.instruments.filter(i => i.kind !== 'perc'), one = (instrument, x) => compile({ bpm: 60, parts: [{ instrument, ...x }] }, M);
test('음원 파일이 모두 있고 원본 번호가 기록돼 있다', async () => { for (const i of M.instruments) { for (const s of [...i.samples, ...i.vib ?? [], ...i.deep ?? [], ...Object.values({ ...i.orn, ...i.tech }).flat()]) { assert.ok((await stat(new URL(`samples/${s.file}`, PUB))).size > 1000, s.file); assert.ok(s.dur > 0.05, s.file); } for (const s of i.source) assert.ok(s.seq); } });
test('음이름과 율명', () => { assert.equal(parsePitch('Eb4'), 63); assert.equal(parsePitch('F#4'), 66); assert.equal(noteName(63), 'D#4'); assert.equal(yulName(63), '황'); assert.equal(yulName(75), '청황'); assert.equal(yulName(58), '배임'); assert.throws(() => parsePitch('H4')); });
test('짧은 악보 표기', () => { const m = parseMelody('D4:1.5 R:1 G4+D5:2~ | A4'); assert.equal(m.length, 5.5); assert.deepEqual(m.notes.map(n => [n.at, n.p, n.dur]), [[0, 'D4', 1.5], [2.5, 'G4', 2], [2.5, 'D5', 2], [4.5, 'A4', 1]]); });
test('장단은 한 장단 길이를 넘지 않고 순서대로다', () => { for (const j of Object.values(JANGDAN)) { const p = j.hits.map(h => h[0]); assert.deepEqual(p, [...p].sort((a, b) => a - b)); assert.ok(p.at(-1) < j.len); assert.equal(j.len % j.unit, 0); assert.equal(beatsOf(j).reduce((a, b) => a + b), j.len, j.name); for (const k of ['kkwaenggwari', 'jing']) for (const [s, n] of j[k] ?? []) assert.ok(s < j.len && M.instruments.find(i => i.id === k).samples.some(x => x.name === n), j.name + n); } });
test('아리랑은 모든 선율악기의 음역에 들어간다', () => { for (const i of mel) { const p = compile(arirang(i), M); assert.ok(p.seconds > 30 && p.seconds < 40, i.id + p.seconds); } });
test('들어 있는 곡이 모두 연주된다', async () => { for (const f of await readdir(new URL('songs/', PUB))) assert.ok(compile(JSON.parse(await readFile(new URL(`songs/${f}`, PUB), 'utf8')), M).events.length > 20, f); });
test('잘못된 악보는 이유를 알려 준다', () => {
  for (const [s, re] of [[{ parts: [] }, /하나 이상/], [{ parts: [{ instrument: '등록되지_않은_악기', melody: 'C4' }] }, /모르는 악기/], [{ parts: [{ instrument: 'danso', melody: 'C2' }] }, /음역/], [{ parts: [{ instrument: 'janggu', melody: '쾅' }] }, /없는 타법/], [{ bpm: 0, parts: [{ instrument: 'danso', melody: 'A4' }] }, /bpm/], [{ parts: [{ instrument: 'danso', jangdan: { name: '굿거리' } }] }, /장구/], [{ parts: [{ instrument: 'danso', melody: 'A4:2000' }] }, /너무 깁니다/]]) assert.throws(() => compile(s, M), re);
});
test('쉬는 동안은 조용하고 소리가 찌그러지지 않는다', async () => {
  const w = await renderWav(one('daegeum', { melody: 'A4:1 R:2 A4:1' }), PUB); let hush = 0, pk = 0;
  for (let k = 0; k < (w.length - 44) / 4; k++) { const v = Math.abs(w.readInt16LE(44 + k * 4)) / 32768, t = k / 44100; pk = Math.max(pk, v); if (t > 1.3 && t < 2.9) hush = Math.max(hush, v); }
  assert.equal(hush, 0); assert.ok(pk > 0.05 && pk <= 0.9);
});
// ---- 주법과 시김새 ----
test('소리는 녹음뿐이다: 음높이를 시간에 따라 움직이는 계산이 어디에도 없다', async () => {
  const all = [...mel.map(i => compile(arirang(i), M))]; for (const f of await readdir(new URL('songs/', PUB))) all.push(compile(JSON.parse(await readFile(new URL(`songs/${f}`, PUB), 'utf8')), M));
  for (const i of mel) { const [lo, hi] = rangeOf(i); for (const [k, x] of [...techsOf(i), ...ornsOf(i)]) for (const pitch of [lo + 1, (lo + hi) >> 1, hi - 1]) all.push(one(i.id, { notes: [0.2, 1, 9].map((dur, n) => ({ at: n * 10, dur, pitch, vibrato: n / 2, [TECH[k] ? 'tech' : 'orn']: x.name })) })); }
  for (const p of all) for (const e of p.events) { for (const k of ['vib', 'bend', 'real']) assert.equal(e[k], undefined, `${p.title} ${e.file} ${k}`); assert.ok(Number.isFinite(e.rate) && Math.abs(Math.log2(e.rate) * 12) < 4.7, `${p.title} ${e.file} ${e.label}: ${(Math.log2(e.rate) * 12).toFixed(1)}반음 옮김`); if (e.kind !== 'perc') assert.ok((e.offset ?? 0) < e.len - 0.05, `${e.file} ${e.offset}/${e.len}`); }
  for (const f of ['craft.js', 'score.js', 'engine.js']) assert.doesNotMatch(await readFile(new URL(f, PUB), 'utf8'), /createOscillator|createConstantSource/, f);
});
test('모든 악기에서 모든 주법과 시김새가 소리를 낸다', () => {
  for (const i of mel) { const [lo, hi] = rangeOf(i), m = Math.round((lo + hi) / 2); for (const [k, x] of [...techsOf(i), ...ornsOf(i)]) { const p = one(i.id, { notes: [{ at: 0, dur: 2, pitch: m, [TECH[k] ? 'tech' : 'orn']: x.name }] }); assert.ok(p.events.some(e => e.main && e.midi === m), `${i.id} ${x.name}`); assert.ok(p.events.every(e => Number.isFinite(e.gain) && e.t >= 0)); } }
});
test('녹음이 없는 것은 곧은 소리로 내고 알려 준다', () => {
  const p = one('danso', { notes: [{ at: 0, pitch: 'A4', orn: '추성' }, { at: 1, pitch: 'A4', tech: '풀어 떨기', vibrato_hz: 4, slide_from: 2 }] }); assert.equal(p.notice.length, 4); assert.match(p.notice.join(), /추성.*단소.*풀어 떨기|풀어 떨기/); assert.equal(one('danso', { melody: 'A4~ B4' }).notice, undefined);
  const q = one('geomungo', { melody: 'D4[추성] D2[자출]' }); assert.equal(q.notice.length, 2); assert.ok(q.events.every(e => !e.orn && !e.tech)); assert.equal(q.events[0].gain, q.events[1].gain);
});
test('대괄호 표기와 다른 악기의 주법 거절', () => {
  const p = one('sanjo_gayageum', { melody: 'D4:2[싸랭,추성] A4:1~' }); assert.equal(p.events.length, 3); assert.equal(p.events[1].orn, 'chuseong'); assert.match(p.events[1].file, /chuseong/); assert.equal(p.events[2].sway, 1);
  assert.throws(() => one('daegeum', { melody: 'A4:1[슬기둥]' }), /쓸 수 없습니다.*떠이어/); assert.throws(() => one('daegeum', { melody: 'A4:1[얍]' }), /모르는 주법/);
});
test('음계를 적으면 떠는 음과 꺾는 음이 살아난다', () => {
  const f = x => compile({ bpm: 60, mode: '계면조', tonic: 'D4', ...x, parts: [{ instrument: 'ajaeng', melody: 'D4 A3 E4' }] }, M).events.filter(e => e.main); const [a, b, c] = f();
  assert.equal(a.sway, undefined); assert.ok(b.sway); assert.equal(c.orn, 'kkeok'); assert.match(c.file, /kkeok/); assert.ok(f({ auto: false }).every(e => !e.sway && !e.orn)); assert.throws(() => compile({ mode: '계면조', parts: [{ instrument: 'danso', melody: 'A4' }] }, M), /tonic/);
});
test('장단의 강세와 꽹과리, 징', () => {
  const g = compile({ parts: [{ instrument: 'janggu', jangdan: { name: '굿거리', repeat: 1 } }] }, M).events; assert.ok(g.find(e => e.cell === 8).gain > g.find(e => e.cell === 3).gain);
  assert.equal(compile({ parts: ['janggu', 'kkwaenggwari', 'jing'].map(instrument => ({ instrument, jangdan: { name: '별달거리', repeat: 1 } })) }, M).events.length, 12 + 12 + 2);
});
test('사람 손 흔들림은 작고, 같은 악보는 같은 결과를 낸다', () => {
  const f = h => compile({ bpm: 60, humanize: h, parts: [{ instrument: 'danso', melody: 'A4 '.repeat(40) }] }, M).events; assert.deepEqual(f(1), f(1)); assert.ok(f(1).every((e, i) => Math.abs(e.t - i) <= 0.0111)); assert.notDeepEqual(f(1), f(0));
});
test('공간을 고르면 끝난 뒤에도 울림이 남는다', async () => {
  // 울림을 끈 WAV에도 측정할 1.25~1.75초 구간이 있도록 마지막에 한 박 쉰다.
  const rms = async space => { const p = { ...one('danso', { melody: 'A4:1 R:1' }), space }, w = await renderWav(p, PUB); let s = 0; for (let k = 0; k < 22050; k++) s += (w.readInt16LE(44 + (k + 55125) * 4) / 32768) ** 2; return Math.sqrt(s / 22050); };
  assert.equal(await rms('none'), 0); const r = []; for (const k of Object.keys(SPACES).slice(1)) r.push(await rms(k)); assert.ok(r[0] > 0 && r[1] > r[0] && r[2] > r[1], r.join());
});
test('한자 율명은 음마다 다르다', () => { const s = [...Array(60)].map((_, i) => yulHanja(39 + i)); assert.equal(new Set(s).size, 60); assert.equal(yulHanja(63), '黃'); assert.ok(Object.values(MODES).every(m => m.steps[0] === 0)); });
test('빠르기가 도중에 바뀐다', () => {
  const c = clock(60, [{ at: 4, bpm: 120 }, { at: 8, bpm: 60, over: 4 }]); assert.equal(secAt(c, 4), 4); assert.equal(secAt(c, 8), 6); const s = secAt(c, 12) - 6; assert.ok(s > 2.6 && s < 2.9, s); assert.ok(Math.abs(secAt(c, 14) - secAt(c, 12) - 2) < 1e-9);
  for (const b of [0, 3.3, 4, 7, 9.7, 12, 20]) assert.ok(Math.abs(beatAt(c, secAt(c, b)) - b) < 1e-9); const e = compile({ bpm: 60, tempo: [{ at: 2, bpm: 120 }], parts: [{ instrument: 'danso', melody: 'A4 B4 A4 B4' }] }, M).events; assert.deepEqual(e.map(x => x.t), [0, 1, 2, 2.5]); assert.deepEqual(e.map(x => x.d), [1, 1, 0.5, 0.5]);
  assert.throws(() => clock(60, [{ at: 0, bpm: 90, over: 4 }, { at: 2, bpm: 60 }]), /이어집니다/);
  const adjacent = clock(70, [{ at: .1, bpm: 78, over: .2 }, { at: .3, bpm: 81, over: 2 }]);
  assert.ok(adjacent.every(([b, s], i) => !i || (b >= adjacent[i - 1][0] && s >= adjacent[i - 1][1])));
  assert.throws(() => clock(70, [{ at: .1, bpm: 78, over: .2 }, { at: .2999999, bpm: 81 }]), /이어집니다/);
});
test('같은 음이 이어져도 똑같이 되풀이되지 않는다', () => {
  const f = (instrument, melody, x = {}) => compile({ bpm: 88, beats_per_line: 3, parts: [{ instrument, melody }], ...x }, M).events;
  for (const i of mel.filter(i => i.kind !== 'pluck')) { // 첫 음만 새 숨으로 시작하고, 이어지는 음은 녹음의 고른 곳에서 저마다 다르게 들어간다
    const [lo] = rangeOf(i), n = noteName(lo + 7), e = f(i.id, `${n} ${n} ${n} ${n}[숨] ${n}`); assert.ok(!e[0].offset, i.id); assert.equal(new Set(e.slice(1, 4).map(x => x.file + x.offset)).size, 3, i.id); assert.ok(e.slice(1, 4).every(x => x.offset >= 0.1 && x.env[0][1] === 0), i.id); assert.ok(e[1].gain < e[0].gain); assert.ok(!e[4].offset, `${i.id}: 숨을 쉰 뒤에는 새로 시작한다`); assert.ok(e[3].d < e[2].d);
  }
  const g = f('sanjo_gayageum', 'D4:.5 D4:.5 D4:.5 D4:.5'); assert.equal(new Set(g.map(x => x.file)).size, 2); assert.ok(g.slice(0, 3).every(x => tail(x).hold < 0.5)); assert.ok(tail(g[3]).hold > 0.5);
  const long = f('daegeum', Array(40).fill('G4 A4').join(' ')); assert.ok(long.filter(x => !x.offset).length > 3, '오래 이어지면 숨을 쉰다');
});
