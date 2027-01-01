import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compile, durationOf, JANGDAN } from '../public/score.js';
import { Engine, renderOffline } from '../public/engine.js';
import { renderWav } from '../server/render.mjs';

const PUB = new URL('../public/', import.meta.url);
const M = JSON.parse(await readFile(new URL('instruments.json', PUB), 'utf8'));
const one = (instrument, melody, extra) => compile({ bpm: 60, parts: [{ instrument, melody }], ...extra }, M);
const seconds = wav => wav.readUInt32LE(40) / (44100 * 4);
function rms(wav, from, to) {
  assert.ok(seconds(wav) >= to, `WAV가 ${seconds(wav)}초에서 끝남`);
  let sum = 0;
  for (let i = Math.round(from * 44100); i < Math.round(to * 44100); i++) sum += (wav.readInt16LE(44 + 4 * i) / 32768) ** 2;
  return Math.sqrt(sum / ((to - from) * 44100));
}

test('징 여운과 공간 울림을 끝까지 저장하고, 느리게 재생한 녹음도 자르지 않는다', async () => {
  const p = one('jing', '징');
  const dry = await renderWav(p, PUB);
  assert.equal(seconds(dry), 9);
  assert.ok(rms(dry, 6, 7) > 0.001);
  assert.ok(rms(dry, 8.95, 9) < rms(dry, 6, 7) / 4);
  const wet = await renderWav({ ...p, space: 'room' }, PUB);
  assert.ok(Math.abs(seconds(wet) - 9.706) < 1 / 44100);
  const slow = await renderWav({ ...p, events: [{ ...p.events[0], rate: 0.8 }] }, PUB);
  assert.equal(seconds(slow), 11.25);
  assert.ok(rms(slow, 9.5, 10) > 0.001);
  // 내장곡을 다시 편곡해도 맨 끝 징의 9초 여운을 보장한다.
  for (const name of ['hwanseung', 'sinmyeong']) {
    const song = compile(JSON.parse(await readFile(new URL(`songs/${name}.json`, PUB), 'utf8')), M);
    const gong = song.events.findLast(e => e.inst === 'jing');
    assert.ok(durationOf(song) >= gong.t + 9 / gong.rate, song.title);
  }
});

test('마지막 쉼은 빠르기 변화를 따르고 다른 파트와 여운에도 겹쳐 센다', async () => {
  const p = one('danso', 'A4 R:8');
  assert.equal(p.seconds, 9);
  const w = await renderWav(p, PUB);
  assert.equal(seconds(w), 9);
  assert.equal(rms(w, 2, 9), 0);
  const q = compile({ bpm: 60, tempo: [{ at: 1, bpm: 120 }], parts: [
    { instrument: 'danso', melody: 'A4 R:8' }, { instrument: 'haegeum', melody: 'A4:2' },
  ] }, M);
  assert.equal(q.seconds, 5);
  for (const [name, j] of Object.entries(JANGDAN)) {
    const cycle = compile({ bpm: 60, parts: [{ instrument: 'janggu', jangdan: { name, repeat: 1 } }] }, M);
    assert.ok(Math.abs(cycle.seconds - j.len / j.unit) < 1e-8, j.name);
  }
  assert.throws(() => one('danso', 'A4 R:600'), /600초/);
  assert.equal(seconds(await renderWav(one('jing', '징 R:4'), PUB)), 9);
});

test('서로 다른 녹음이 필요한 주법과 시김새는 실제 적용한 것만 표시하고 알린다', () => {
  const p = one('sanjo_gayageum', 'D4[연튕김,추성]');
  assert.match(p.notice?.join() ?? '', /연튕김/);
  assert.match(p.notice.join(), /추성/);
  assert.deepEqual(p.events, one('sanjo_gayageum', 'D4[추성]').events);
  const q = one('sanjo_gayageum', 'D4[싸랭,추성]');
  assert.equal(q.notice, undefined);
  assert.equal(q.events.at(-1).tech, 'ssaraeng');
  assert.equal(q.events.at(-1).orn, 'chuseong');
  // 튕기기의 시작점과 자출의 세기도 생략한 주법에서 가져오면 안 된다.
  for (const [instrument, tech, orn] of [['gayageum25', '튕기기', '꺾는음'], ['geomungo', '자출', '전성']]) {
    const both = compile({ bpm: 60, parts: [{ instrument, notes: [{ at: 0, pitch: 'D4', tech, orn }] }] }, M);
    assert.ok(both.notice?.[0].includes(tech));
    assert.deepEqual(both.events, one(instrument, `D4[${orn}]`).events);
  }
});

test('향피리의 짧은 떨림 녹음도 45초까지 소리가 끊어지지 않는다', async () => {
  const p = one('piri', 'F#5:45~');
  const wav = await renderWav(p, PUB);
  for (let s = 33; s < 45; s++) assert.ok(rms(wav, s, s + 1) > 0.002, `${s}초부터 무음`);
});

test('음 개수는 전체 파트의 화음과 장단을 합산하고 이음 도막은 빼고 센다', () => {
  const part = n => ({ instrument: 'gayageum25', melody: 'D4+G4 '.repeat(n) });
  const make = parts => compile({ bpm: 240, parts }, M);
  const parts = [part(1000), part(999), { instrument: 'haegeum', melody: 'A4:40' }];
  assert.equal(make([...parts, { instrument: 'janggu', melody: '덩' }]).events.filter(e => e.main).length, 4000);
  assert.throws(() => make([...parts, { instrument: 'janggu', melody: '덩 덕' }]), /4000/);
  assert.throws(() => make([...parts, { instrument: 'janggu', jangdan: { name: '굿거리', repeat: 1 } }]), /4000/);
  assert.throws(() => make([part(1000), part(1001)]), /4000/);
});

test('굿거리 재생 중 첫 칸을 덕으로 바꾸면 다음 장단부터 소리가 난다', async t => {
  const eng = new Engine(), heard = [], j = JANGDAN.gutgeori;
  const make = pattern => ({ ...compile({ bpm: 60, parts: [{ instrument: 'janggu', jangdan: { pattern, repeat: 1 } }] }, M), cycle: 4 });
  const files = M.instruments.find(i => i.id === 'janggu').samples.map(s => s.file);
  eng.ctx = { currentTime: 0 };
  eng.load = async file => eng.buf.set(file, { done: true });
  eng.voice = e => { if (eng.has([e.file])) heard.push(e.label); };
  t.mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => eng.stop());
  await eng.play(make(j), { slot: 'jd', loop: true, preload: files });
  eng.runs.get('jd').next = make({ ...j, hits: [[0, '덕'], ...j.hits.slice(1)] });
  for (let i = 0; i < 70; i++) { eng.ctx.currentTime += 0.06; t.mock.timers.tick(60); }
  assert.equal(heard[0], '덩');
  assert.equal(heard[j.hits.length], '덕');
});

test('화면은 징의 여운과 선택한 공간의 울림이 끝나야 자동으로 멈춘다', async t => {
  const eng = new Engine();
  eng.ctx = { currentTime: 0 };
  eng.load = async () => {};
  eng.voice = () => {};
  t.mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => eng.stop());
  const p = one('jing', '징');
  await eng.play(p);
  const { t0 } = eng.runs.get('song');
  const end = seconds(await renderWav({ ...p, space: eng.room }, PUB));
  eng.ctx.currentTime = t0 + end - 0.03; t.mock.timers.tick(60);
  assert.ok(eng.runs.has('song'));
  eng.ctx.currentTime = t0 + end + 0.03; t.mock.timers.tick(60);
  assert.ok(!eng.runs.has('song'));
});

test('긴 WAV는 시작 시각 전에 한 번씩만 음을 예약하고 긴 쉼과 경계의 화음을 보존한다', async () => {
  const events = Array.from({ length: 260 }, (_, i) => ({ t: Math.floor(i / 2) / 10 + (i >= 240 ? 12 : 0), i }));
  const heard = [], stops = [], buffer = {};
  let now = 0, resumed = 0;
  const ctx = {
    suspend(at) { return new Promise(resolve => stops.push({ at, resolve })); },
    resume() { resumed++; },
    async startRendering() {
      assert.equal(heard.length, 120);
      for (const step of stops) {
        now = step.at;
        step.resolve();
        await Promise.resolve();
      }
      return buffer;
    },
  };
  const result = await renderOffline(ctx, events, e => {
    assert.ok(now <= e.t);
    heard.push(e);
  });
  assert.equal(result, buffer);
  assert.deepEqual(stops.map(s => s.at), [5.9, 23.9]);
  assert.equal(resumed, stops.length);
  assert.deepEqual(heard, events);
  const fallback = [];
  await renderOffline({ startRendering() {} }, events, e => fallback.push(e));
  assert.deepEqual(fallback, events);
});
