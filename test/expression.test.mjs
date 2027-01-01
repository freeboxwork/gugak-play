import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compile, durationOf, secAt, tail } from '../public/score.js';
import { Engine } from '../public/engine.js';
import { makeFusionScore, preset } from '../public/fusion-score.js';
import { renderWav } from '../server/render.mjs';

const root = new URL('../public/', import.meta.url);
const load = async name => JSON.parse(await readFile(new URL(name, root), 'utf8'));
const M = await load('instruments.json');
const part = (instrument, melody) => ({ instrument, melody });
const make = (parts, extra = {}) => compile({ bpm: 100, expression: 1, parts, ...extra }, M);

test('표현을 끈 악보는 예전 이벤트와 동일하고 같은 표현은 재현된다', () => {
  const score = { bpm: 100, humanize: .38, parts: [part('danso', 'A4 B4~ C5[숨] R'), part('janggu', '덩 덕 쿵 덕')] };
  const copy = structuredClone(score);
  const original = compile(score, M);
  assert.deepEqual(compile({ ...score, expression: 0 }, M), original);
  assert.ok(original.events.every(e => !('send' in e) && !('damp' in e)));
  const full = compile({ ...score, expression: .8 }, M);
  assert.deepEqual(full, compile({ ...score, expression: .8 }, M));
  assert.notDeepEqual(full, original);
  assert.deepEqual(score, copy);
  for (const x of [-.01, 1.1, NaN, '0.8']) {
    assert.throws(() => compile({ ...score, expression: x }, M), /expression/);
    assert.throws(() => make([{ ...score.parts[0], distance: x }]), /distance/);
  }
});

test('합주는 첫 박에 모이고 빠르기 변화와 마지막 쉼이 보존된다', () => {
  const parts = [part('sanjo_gayageum', 'C4+G4 A4 D4 E4 C4+G4 R:3'), part('janggu', '덩 쿵 덕 쿵 덩 R:3')];
  const p = make(parts, { beats_per_line: 4, tempo: [{ at: 1, bpm: 165, over: 3 }] });
  assert.equal(p.seconds, secAt(p.clock, 8));
  for (const b of [0, 4]) {
    const together = p.events.filter(e => e.b === b);
    assert.equal(together.length, 3);
    assert.ok(together.every(e => e.t === secAt(p.clock, b)));
  }
  const lean = p.events.filter(e => e.b === 1).map(e => e.t - secAt(p.clock, 1));
  assert.ok(lean.every(t => t > .003 && t < .04));
  assert.ok(p.events.every(e => e.d > 0 && e.t >= 0));
});

test('한 구절의 세기가 이어지며 쉼표 직전과 마지막 음의 숨표에도 힘을 뺀다', () => {
  const notes = s => make([part('danso', s)]).events.filter(e => e.main);
  const q = notes('A4 B4 C5 B4');
  assert.ok(q[1].env.at(-1)[1] > q[3].env.at(-1)[1] + .25);
  assert.ok(Math.abs(q[1].env.at(-1)[1] - q[2].env[1][1]) < .1);
  const a = notes('A4 B4 R C5 B4'), b = notes('A4 B4[숨] R C5 B4[숨]');
  for (const i of [1, 3]) {
    assert.equal(a[i].t, b[i].t);
    assert.equal(a[i].d, b[i].d);
    assert.ok(b[i].env.at(-1)[1] < a[i].env.at(-1)[1] * .65);
  }
  const long = notes('A4:3 B4:3 C5:3 D5:3 E5:3 F5:3 G5:3 A4:3');
  assert.ok(long.some((e,i) => i && e.t - long[i-1].t - long[i-1].span > .16));
});

test('빠른 가야금의 여운만 줄이고 마지막 줄과 징은 끝까지 울린다', () => {
  const parts = [part('sanjo_gayageum', 'C4:.25 D4:.25 E4:2'), part('jing', '징')];
  const p = make(parts), dry = make(parts, { expression: 0 });
  const strings = p.events.filter(e => e.kind === 'pluck');
  assert.ok(tail(strings[0]).hold < tail(dry.events[0]).hold - .35);
  assert.equal(tail(strings[2]).fade, .9);
  assert.equal(durationOf(p), 9);
  assert.equal(tail(p.events.find(e => e.inst === 'jing')).hold, 9);
});

test('거리가 멀어지면 직접음과 고역이 줄고 실제 WAV 잔향의 비율은 높아진다', async () => {
  const one = distance => make([{ ...part('janggu', '덕'), distance }], { space: 'room' });
  const near = one(0), far = one(1);
  const front = near.events[0], back = far.events[0];
  assert.ok(back.send > front.send && back.gain < front.gain && back.shelf < front.shelf);
  assert.equal(front.rate, back.rate);
  const energy = async p => {
    const data = await renderWav(p, root);
    let direct = 0, echo = 0;
    for (let i = 44; i < data.length; i += 4) {
      const sample = data.readInt16LE(i);
      if (i > 44 + 44100 * 4 * .47) echo += sample ** 2;
      else direct += sample ** 2;
    }
    assert.ok(direct && echo);
    return echo / direct;
  };
  assert.ok(await energy(far) > 2 * await energy(near));
});

test('퓨전 표현을 저장해도 피아노와 드럼의 녹음 선택과 두 마디 교대는 유지된다', () => {
  const state = preset('dream');
  delete state.expression;
  assert.equal(makeFusionScore(state, M).expression, undefined);
  state.expression = .65; state.rhythm = 'alternate';
  const s = makeFusionScore(state, M);
  assert.equal(s.expression, .65);
  const p = compile(s, M);
  for (const e of p.events) {
    if (e.inst === 'piano' || e.inst === 'drums') assert.ok(e.file.startsWith('acoustic/'));
    if (e.inst === 'janggu' || e.inst === 'drums') assert.equal(e.inst === 'drums', Math.floor(e.b / 8) % 2 === 1);
  }
});

test('꽃바람 타고는 7개 국악기 녹음만으로 주법 누락 없이 끝까지 연주된다', async () => {
  const s = await load('songs/kkotbaram.json'), p = compile(s, M);
  assert.ok(s.expression > 0);
  assert.equal(p.notice, undefined);
  assert.deepEqual(new Set(p.events.map(e => e.inst)), new Set(['sanjo_gayageum','geomungo','daegeum','piri','janggu','kkwaenggwari','jing']));
  assert.equal(p.events.filter(e => e.main).length, s.parts.reduce((n,t) => n + t.notes.length, 0));
  assert.ok(durationOf(p) >= p.events.findLast(e => e.inst === 'jing').t + 9);
  assert.ok(p.events.every(e => e.t >= 0 && e.d > 0 && Number.isFinite(e.gain + e.shelf + e.send + e.rate) && !e.bend));
});

test('긴 합주를 처음부터 끝까지 빠진 음 없이 제때 낸다', async t => {
  const piece = compile(await load('songs/kkotbaram.json'), M);
  const engine = new Engine(), played = [];
  engine.ctx = { currentTime: 0 };
  engine.w = { space() {} };
  engine.load = async () => {};
  engine.voice = (event, at) => { if (event.main) played.push(at); };
  t.mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => engine.stop());
  await engine.play(piece);
  const { t0 } = engine.runs.get('song');
  const end = t0 + durationOf(piece);
  for (let ms = 60; ms / 1000 < end; ms += 60) {
    engine.ctx.currentTime = ms / 1000;
    t.mock.timers.tick(60);
  }
  assert.deepEqual(played, piece.events.filter(e => e.main).map(e => t0 + e.t));
  assert.ok(engine.runs.has('song'));
  engine.ctx.currentTime = end + .01;
  t.mock.timers.tick(60);
  assert.equal(engine.runs.size, 0);
});

test('파헬벨 캐논은 대금, 해금, 아쟁이 여덟 박 간격으로 같은 선율을 잇는다', async () => {
  const s = await load('songs/pachelbel.json'), p = compile(s, M);
  assert.equal(p.notice, undefined);
  const line = (id, from) => s.parts.find(x => x.instrument === id).notes.filter(n => n.at >= from && n.at < from + 16).map(n => [n.at - from, n.pitch]);
  const lead = line('daegeum', 16), low = line('ajaeng', 32).map(([at, m]) => [at, m + 12]);
  assert.deepEqual(lead.map(([, m]) => m - 1), [78, 76, 74, 73, 71, 69, 71, 73, 74, 73, 71, 69, 67, 66, 67, 64]); // 원곡의 첫 두 변주(라장조)
  assert.deepEqual(line('haegeum', 24), lead);
  assert.deepEqual(low, lead);
  assert.ok(p.events.every(e => !e.bend && Number.isFinite(e.gain + e.rate)));
});
