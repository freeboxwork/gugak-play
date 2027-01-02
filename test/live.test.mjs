// 실연: 통째로 연주한 녹음이 박에 맞고, 이음매가 없고, 무대 위 제자리에서 울리는지 본다.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readdir, readFile, stat } from 'node:fs/promises';
import { MPEGDecoder } from 'mpg123-decoder';
import { clock, compile, secAt } from '../public/score.js'; import { credits } from '../public/fusion.js'; import { arrangeScore, readScoreText } from '../public/import-score.js';
import { isSong, LIVE_CREDIT, PHRASES, perform, phrasesFor, playersOf, rangeOfLive, seatOf, SETS } from '../public/live.js'; import { LEAD } from '../public/live-bank.js';
import { renderWav } from '../server/render.mjs'; import { recording } from '../public/recording.js';
const PUB = new URL('../public/', import.meta.url), M = JSON.parse(await readFile(new URL('instruments.json', PUB), 'utf8')), SR = 44100;
const band = (live, o = {}) => compile({ bpm: 140, parts: [{ instrument: 'live', live }], ...o }, M);
const hear = async piece => { const b = await renderWav(piece, PUB), x = new Int16Array(b.buffer, b.byteOffset + 44, (b.length - 44) >> 1); return [0, 1].map(c => Float32Array.from({ length: x.length >> 1 }, (_, i) => x[2 * i + c] / 32768)); };
const rms = (x, a = 0, z = x.length) => { let s = 0; for (let i = a; i < z; i++) s += x[i] ** 2; return Math.sqrt(s / (z - a)); }, dB = v => 20 * Math.log10(v + 1e-9);

test('녹음 파일과 목록이 맞고, 쓰지 않는 파일이 없다', async () => {
  const list = new Map([...SETS.flatMap(s => s.clips.map(c => [c[3], c[4]])), ...PHRASES.map(p => [p.file, p.dur])]), dir = (await readdir(new URL('samples/live/', PUB))).map(f => `live/${f}`);
  assert.deepEqual([...list.keys()].sort(), dir.sort()); assert.equal(dir.length, 360);
  const dec = new MPEGDecoder(); await dec.ready; let bytes = 0;
  for (const [f, dur] of list) {
    const b = await readFile(new URL(`samples/${f}`, PUB)), { channelData: [x], sampleRate } = dec.decode(b); await dec.reset(); bytes += b.length;
    assert.equal(sampleRate, SR, f); assert.ok(Math.abs(x.length / SR - dur) < .06, `${f} ${x.length / SR} ${dur}`);
    const pk = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0); assert.ok(pk > .5 && pk < .99, `${f} 최고 ${pk}`);
  }
  dec.free(); assert.ok(bytes < 41e6, `실연 음원 ${bytes}바이트`);
});
test('원본 목록에 녹음마다 출처가 있다', async () => {
  const j = JSON.parse(await readFile(new URL('../tools/live-sources.json', import.meta.url), 'utf8'));
  assert.equal(j.sets.length, SETS.length); assert.equal(j.phrases.length, PHRASES.length);
  for (const r of [...j.sets.flatMap(s => s.clips), ...j.phrases]) assert.ok(r.src && r.title, JSON.stringify(r));
  const c = await readFile(new URL('../CREDITS.txt', import.meta.url), 'utf8'); for (const u of Object.values(j.pages)) assert.ok(c.includes(u), u);
  for (const who of new Set(j.phrases.map(p => p.by).filter(Boolean))) assert.ok(c.includes(who), who);
});
test('장단의 악기마다 빈 박이 없고, 얹을 가락의 빠르기가 맞는다', () => {
  for (const s of SETS) {
    if (!s.once) assert.equal(s.beats % s.bar, 0, s.name);
    for (const who of playersOf(s)) { let at = 0; for (const c of s.clips.filter(c => c[0] === who)) { assert.equal(c[1], at, `${s.name} ${who}`); at += c[2]; } if (!s.once) assert.equal(at, s.beats, `${s.name} ${who}`); }
    for (const p of phrasesFor(s)) if (!p.free) { const [a, b] = rangeOfLive(s), [c, d] = rangeOfLive(p); assert.ok(Math.min(b, d) - Math.max(a, c) >= 18, `${s.name} ${p.name}`); }
  }
  assert.ok(PHRASES.every(p => SETS.some(s => p.with.includes(s.id))));
});
test('첫 타점이 박 위에 온다', async () => {
  for (const s of SETS.filter(s => !s.once && (!isSong(s) || playersOf(s).includes('janggu')))) {
    const [l, r] = await hear(compile({ bpm: s.bpm, parts: [{ instrument: 'live', live: [{ name: s.id, at: 4, beats: 4, only: [isSong(s) ? 'janggu' : playersOf(s)[0]], volume: .5 }] }] }, M)), t = 4 * 60 / s.bpm, x = l.map((v, i) => v + r[i]);
    const pk = Math.max(...Array.from({ length: 40 }, (_, i) => rms(x, Math.round((t + i * .005) * SR), Math.round((t + (i + 1) * .005) * SR))));
    const hit = Array.from({ length: 60 }, (_, i) => i).find(i => rms(x, Math.round((t - .1 + i * .005) * SR), Math.round((t - .095 + i * .005) * SR)) > pk * .3) * .005 - .1;
    assert.ok(hit > -.02 && hit < .05, `${s.name} ${Math.round(hit * 1000)}ms`);
  }
});
test('민요 합주는 악기마다 같은 대목을 같은 자리에서 시작하고, 마디가 맞는다', () => {
  const songs = SETS.filter(isSong); assert.equal(songs.length, 15);
  for (const s of songs) {
    const starts = w => s.clips.filter(c => c[0] === w).map(c => `${c[1]}+${c[2]}`).join(' '), who = playersOf(s).filter(w => w !== 'janggu');
    assert.ok(who.length >= 3 && s.key && !s.once, s.name); for (const w of who) assert.equal(starts(w), starts(who[0]), `${s.name} ${w}`);
    for (const c of s.clips) { assert.equal(c[1] % s.bar, 0, s.name); assert.ok(c[4] > c[2] * 60 / s.bpm * .8, `${s.name} ${c[3]} ${c[4]}초`); }
  }
  const both = compile({ bpm: 82, parts: [{ instrument: 'live', live: { name: '아리랑', beats: 24 } }, { instrument: 'daegeum', melody: 'C5:4' }] }, M); assert.match(both.notice?.join(' ') ?? '', /반음 올라/); // 빠르기를 바꾸면 음높이도 움직인다
});
test('마디마다 나눠 이어도 통째로 튼 것과 같다', async () => {
  const live = (from, at, beats) => ({ name: '휘모리 장구', from, at, beats, volume: .4 }), o = { bpm: 160 };
  const [a] = await hear(band([live(0, 0, 32)], o)), [b] = await hear(band([0, 8, 16, 24].map(x => live(x, x, 8)), o)), n = Math.min(a.length, b.length) - SR, d = a.subarray(0, n).map((v, i) => v - b[i]);
  assert.ok(dB(rms(d)) < dB(rms(a, 0, n)) - 40, `차이 ${dB(rms(d)).toFixed(1)}dB`);
});
test('빠르기 범위를 지키고, 두 배와 절반을 알아듣는다', () => {
  assert.throws(() => band({ name: '드렁갱이 1장' }, { bpm: 100 }), /125~156 BPM/);
  const a = band({ name: '휘모리 장구', beats: 32 }, { bpm: 160 }), b = band({ name: '휘모리 장구', beats: 16 }, { bpm: 80 });
  assert.equal(a.seconds, 12); assert.equal(b.seconds, 12); assert.deepEqual(b.events.map(e => [e.file, +e.t.toFixed(4), +e.rate.toFixed(6)]), a.events.map(e => [e.file, +e.t.toFixed(4), +e.rate.toFixed(6)]));
  for (const e of band({ name: '별달거리 영남' }, { bpm: 112 }).events) assert.ok(Math.abs(e.rate - 112 / 105) < 1e-9);
  const up = band({ name: '드렁갱이 1장', beats: 48 }, { bpm: 130, tempo: [{ at: 0, bpm: 150, over: 48 }] }), one = up.events.filter(e => e.inst === 'janggu');
  assert.equal(one.length, 6); assert.ok(one.every((e, i) => !i || e.rate > one[i - 1].rate)); // 마디마다 조금씩 빨라진다
  const line = clock(130, [{ at: 0, bpm: 150, over: 48 }]); for (let i = 1; i < one.length; i++) assert.ok(Math.abs(one[i].t + LEAD / one[i].rate - secAt(line, 8 * i)) < 1e-6, `${i}번째 마디`);
});
test('악기를 골라 치고, 음량·길이·자리를 바꾼다', () => {
  const p = band({ name: '드렁갱이 1장', beats: 8, only: ['janggu', '징'], volume: .5 }); assert.deepEqual([...new Set(p.events.map(e => e.inst))].sort(), ['janggu', 'jing']); assert.equal(p.seconds.toFixed(3), (8 * 60 / 140).toFixed(3));
  const full = band({ name: '드렁갱이 1장', beats: 8 }); assert.ok(Math.abs(p.events[0].gain * 2 - full.events.find(e => e.inst === p.events[0].inst).gain) < 1e-9);
  assert.ok(full.events.every(e => e.t >= 0 && e.cut && e.kind === 'live' && e.file.startsWith('live/')));
  const far = compile({ bpm: 140, parts: [{ instrument: 'live', pan: .5, distance: 1, live: { name: '드렁갱이 1장', beats: 8, only: ['janggu'] } }] }, M).events[0], near = full.events.find(e => e.inst === 'janggu');
  assert.ok(far.gain < near.gain && far.pan === .5); assert.ok(seatOf(far)[0] > seatOf(near)[0] + 3);
  const again = band({ name: '드렁갱이 1장', from: 152, beats: 16, only: ['janggu'] }); assert.equal(again.events.length, 2); assert.notEqual(again.events[0].file, again.events[1].file); // 끝까지 가면 처음으로 돌아온다
});
test('잘못 적으면 고칠 곳을 알려 준다', () => {
  for (const [s, re] of [
    [{ instrument: 'live' }, /live에 실연 이름/], [{ instrument: 'live', live: [] }, /하나 이상/], [{ instrument: 'live', live: {} }, /name이 필요/], [{ instrument: 'live', live: { name: '없는 가락' } }, /모르는 실연.*드렁갱이 1장/],
    [{ instrument: 'janggu', live: { name: '도깨끼' } }, /instrument는 "live"/], [{ instrument: 'live', melody: 'D4', live: { name: '도깨끼' } }, /다른 파트/], [{ instrument: 'live', live: { name: '드렁갱이 1장', only: ['buk'] } }, /buk 연주가 없습니다.*janggu/],
    [{ instrument: 'live', live: { name: '드렁갱이 1장', beats: 0 } }, /beats/], [{ instrument: 'live', live: { name: '드렁갱이 1장', beats: 2000 } }, /초|분|길/],
  ]) assert.throws(() => compile({ bpm: 140, parts: [s] }, M), re, JSON.stringify(s));
});
test('음높이가 함께 움직이면 알린다', () => {
  const with_ = bpm => compile({ bpm, parts: [{ instrument: 'live', live: { name: '아쟁 산조 1' } }, { instrument: 'daegeum', melody: 'B4:4' }] }, M).notice?.join(' ') ?? '';
  assert.match(with_(176), /1\.7반음 올라/); assert.doesNotMatch(with_(160), /반음/);
});
test('무대에서는 악기마다 제자리에서 울리고 크기는 그대로다', async () => {
  const play = (only, space) => hear(band({ name: '드렁갱이 1장', beats: 16, only: [only], volume: .3 }, { space })), n = Math.round(16 * 60 / 140 * SR);
  const side = async id => { const [l, r] = await play(id, 'stage'); return dB(rms(l, 0, n)) - dB(rms(r, 0, n)); };
  const [kk, bara, jing] = await Promise.all(['kkwaenggwari', 'bara', 'jing'].map(side)); assert.ok(kk > 3, `꽹과리 ${kk}`); assert.ok(bara < -3, `바라 ${bara}`); assert.ok(Math.abs(jing) < 3, `징 ${jing}`);
  const power = async s => { const [l, r] = await play('janggu', s); return dB(Math.hypot(rms(l, 0, n), rms(r, 0, n))); }, [dry, wet] = await Promise.all([power('none'), power('stage')]); assert.ok(Math.abs(wet - dry) < 3, `${dry} ${wet}`);
  const note = compile({ bpm: 90, space: 'stage', parts: [{ instrument: 'daegeum', melody: 'D5:2' }, { instrument: 'ajaeng', melody: 'D3:2' }] }, M), [l, r] = await hear(note); assert.ok(rms(l) > .005 && rms(r) > .005); // 한 음씩 내는 악기도 같은 무대에 선다
});
test('쓴 녹음의 출처만 적는다', () => {
  const only = credits(band({ name: '도깨끼' }, { bpm: 170 }), M), none = credits(compile({ parts: [{ instrument: 'janggu', melody: '덩' }] }, M), M), both = credits(compile({ bpm: 170, parts: [{ instrument: 'live', live: { name: '도깨끼' } }, { instrument: 'janggu', melody: '덩' }] }, M), M);
  assert.equal([only].flat().join('\n'), LIVE_CREDIT); assert.ok(![none].flat().join('\n').includes('실연 가락')); assert.ok([both].flat().join('\n').includes(LIVE_CREDIT) && [both].flat().join('\n').includes(M.credit)); assert.match(LIVE_CREDIT, /공공누리 제1유형/);
});
test('JSON으로 열었다 저장해도 실연이 그대로다', () => {
  const score = { title: '왕복', bpm: 140, space: 'stage', parts: [{ instrument: 'live', volume: .8, live: [{ name: '드렁갱이 1장', beats: 16 }] }, { instrument: 'daegeum', melody: 'F4:4 G4:4' }] };
  const src = readScoreText(JSON.stringify(score), M), { score: back } = arrangeScore(src, M, {}); assert.deepEqual(back.parts.find(p => p.live), score.parts[0]); assert.equal(back.space, 'stage');
  assert.equal(compile(back, M).events.filter(e => e.kind === 'live').length, 4);
  const alone = readScoreText(JSON.stringify({ ...score, parts: [score.parts[0]] }), M); assert.equal(compile(arrangeScore(alone, M, {}).score, M).events.length, 4);
});
test('들어 있는 곡 큰 마당은 실연과 징 녹음으로만 되어 있다', async () => {
  const s = JSON.parse(await readFile(new URL('songs/keunmadang.json', PUB), 'utf8')), p = compile(s, M); assert.equal(p.space, 'stage'); assert.equal(p.notice, undefined); assert.ok(p.seconds > 60 && p.seconds < 90);
  assert.ok(p.events.every(e => e.kind === 'live' || e.inst === 'jing')); assert.ok(new Set(p.events.map(e => e.inst)).size >= 7); for (const e of p.events) await stat(new URL(`samples/${e.file}`, PUB));
});
test('들어 있는 곡 팔도 아리랑은 네 아리랑을 점점 빠르게 잇는다', async () => {
  const s = JSON.parse(await readFile(new URL('songs/paldo.json', PUB), 'utf8')), p = compile(s, M); assert.equal(p.space, 'stage'); assert.equal(p.notice, undefined); assert.ok(p.seconds > 140 && p.seconds < 170);
  assert.ok(p.events.every(e => e.kind === 'live' ? Math.abs(e.rate - 1) < 1e-3 : e.inst === 'jing')); // 녹음한 빠르기 그대로라 음높이도 그대로다
  assert.deepEqual([...new Set(p.events.filter(e => e.kind === 'live').sort((x, y) => x.t - y.t).map(e => e.label))], ['정선아리랑', '아리랑', '아리랑 높은 조', '진도아리랑', '밀양아리랑']);
});
test('실연을 튼 채 녹음해도 정간보의 장단 칸을 비워 둔다', () => {
  const note = { b: 0, db: 1, t: 2, d: 1, inst: 'daegeum', kind: 'wind', main: true, midi: 62, gain: .8, file: 'daegeum/a.mp3', len: 4, rate: 1, offset: 0 }, jang = { name: '드렁갱이 1장', live: SETS[0], len: 8, unit: 1, hits: [] };
  const r = recording({ t0: 0, notes: [note], beat: true }, 5, 140, jang); assert.equal(r.jd, null); assert.equal(r.count, 1); assert.equal(perform({ name: '도깨끼' }, b => b * 60 / 170).beats, 10);
});
