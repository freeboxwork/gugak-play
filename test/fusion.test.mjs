import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { MPEGDecoder } from 'mpg123-decoder';
import { PIANO, DRUMS, BEATS, chordNotes, credits, drumNotes, drumOf, instrumentsOf, progression, samplesOf, PIANO_CREDIT, DRUM_CREDIT, SOUND_CREDIT } from '../public/fusion.js';
import { makeFusionScore, matchingJangdan, meter, preset } from '../public/fusion-score.js';
import { drumBanks } from '../public/fusion-stage.js';
import { compile, durationOf, JANGDAN, noteName, play, rangeOf, secAt, tail } from '../public/score.js';
import { recording } from '../public/recording.js';
import { renderWav } from '../server/render.mjs';

const root = new URL('../public/', import.meta.url);
const M = JSON.parse(await readFile(new URL('instruments.json', root), 'utf8'));
const piece = (...parts) => compile({ bpm: 60, space: 'none', parts }, M);
const seq = (start, count) => Array.from({ length: count }, (_, i) => start + i);
const close = (a, b, d = 1e-7) => assert.ok(Math.abs(a - b) < d, `${a} ≠ ${b}`);
const drums = melody => piece({ instrument: 'drums', melody });
const piano = melody => piece({ instrument: 'piano', melody });

test('국악기 13종의 목록을 보존하고 실제 녹음을 기본으로 사용하며 출처를 따로 표시한다', () => {
  assert.equal(M.instruments.length, 13);
  assert.deepEqual(instrumentsOf(M), [...M.instruments, PIANO, DRUMS]);
  const jang = { instrument: 'janggu', melody: '덩' }, keys = { instrument: 'piano', melody: 'D4' };
  assert.equal(credits(piece(jang), M), M.credit);
  assert.equal(credits(drums('kick'), M), DRUM_CREDIT);
  assert.equal(credits(piece(keys), M), PIANO_CREDIT);
  assert.equal(credits(piece(jang, keys), M), M.credit + '\n' + PIANO_CREDIT);
  const parts = [keys, { instrument: 'drums', beat: { name: 'dream' } }];
  assert.ok(piece(...parts).events.every(e => e.file.startsWith('acoustic/')));
  const sound = compile({ sample_bank: 'sound', parts }, M);
  assert.ok(sound.events.every(e => e.file.startsWith('fusion/')));
  assert.equal(credits(sound, M), SOUND_CREDIT);
  assert.throws(() => compile({ sample_bank: 'unknown', parts }, M), /sample_bank/);
  assert.deepEqual(DRUMS.sound.map(s => s.stroke), DRUMS.samples.map(s => s.stroke));
});

test('장구만, 드럼만, 두 마디 교대, 타악기 끄기는 같은 선율과 길이를 유지한다', () => {
  for (const id of Object.keys(BEATS)) {
    const state = preset(id), { beats } = meter(id);
    assert.equal(state.rhythm, 'janggu');
    const p = compile(makeFusionScore(state, M), M);
    const melody = piece => piece.events.filter(e => e.kind !== 'perc');
    for (const rhythm of ['janggu', 'drums', 'alternate', 'none']) {
      const mix = compile(makeFusionScore({ ...state, rhythm }, M), M);
      close(mix.seconds, p.seconds); assert.deepEqual(melody(mix), melody(p));
      for (let bar = 0; bar < 8; bar++) {
        const hits = mix.events.filter(e => e.kind === 'perc' && Math.floor(e.b / beats) === bar);
        const expected = rhythm === 'alternate' ? bar % 4 < 2 ? 'janggu' : 'drums' : rhythm;
        assert.deepEqual([...new Set(hits.map(e => e.inst))], expected === 'none' ? [] : [expected]);
      }
    }
  }
  assert.throws(() => compile({ rhythm: 'unknown', parts: [{ instrument: 'drums', melody: 'kick' }] }, M), /rhythm/);
});

test('별빛 마루의 실연·Sound 음원과 교대 경계가 빠르기 변화에도 구분된다', async () => {
  const song = JSON.parse(await readFile(new URL('songs/fusion.json', root), 'utf8'));
  const p = compile(song, M), s = compile({ ...song, sample_bank: 'sound' }, M);
  assert.equal(p.sample_bank, 'acoustic'); assert.equal(p.seconds, s.seconds);
  assert.ok(p.events.every(e => !e.file.startsWith('fusion/')));
  assert.ok(s.events.every(e => !e.file.startsWith('acoustic/')));
  assert.equal(p.events.filter(e => e.kind === 'perc').length, s.events.filter(e => e.kind === 'perc').length);
  for (const e of p.events.filter(e => e.kind === 'perc')) {
    assert.equal(e.inst, Math.floor(e.b / 8) % 2 ? 'drums' : 'janggu');
    if (e.b < 24) assert.ok(e.t + tail(e).hold + tail(e).fade <= (Math.floor(e.b / 8) + 1) * 8 * 60 / p.bpm + 1e-6);
  }
});

test('세 박자 교대에서 손맛·감속·긴 심벌의 감쇠까지 악기별 두 마디 안에 들어간다', () => {
  const score = { bpm: 132, beats_per_line: 3, rhythm: 'alternate', humanize: 1, space: 'none',
    tempo: [{ at: 3, bpm: 70, over: 10 }],
    parts: ['janggu', 'drums'].map(instrument => ({ instrument,
      notes: [0, 5.999, 6, 11.96, 12, 17.999, 18].map(at =>
        ({ at, stroke: instrument === 'janggu' ? '덩' : 'crash' })) })) };
  const p = compile(score, M);
  assert.deepEqual(p.events.map(e => e.inst), ['janggu', 'janggu', 'drums', 'drums', 'janggu', 'janggu', 'drums']);
  for (const e of p.events) {
    const beat = 6 * Math.floor(e.b / 6), { hold, fade } = tail(e);
    assert.ok(e.t >= secAt(p.clock, beat) && hold >= 0 && fade > 0);
    if (beat < 18) assert.ok(e.t + hold + fade <= secAt(p.clock, beat + 6) + 1e-8);
  }
  assert.throws(() => compile({ ...score, beats_per_line: .5 }, M), /beats_per_line/);
});

test('화음·엇박·아르페지오는 한 코드의 경계에서 끝나며 빠르기 변화도 따른다', () => {
  assert.deepEqual(progression('C Dm7 | B♭maj7 F#sus4'), [[48, 52, 55], [50, 53, 57, 60], [58, 62, 65, 69], [54, 59, 61]]);
  for (const style of ['hold', 'pulse', 'arp']) for (const beats of [1, 3, 4]) {
    const chords = { symbols: 'Dm7 Fadd9', beats, repeat: 2, at: 2, style };
    const { notes, length } = chordNotes(chords);
    assert.equal(length, beats * 4 + 2); assert.ok(notes.every(n => n.at >= 2 && n.at + n.dur <= length));
    const p = compile({ bpm: 60, tempo: [{ at: 2, bpm: 120 }], parts: [{ instrument: 'piano', chords }] }, M);
    close(p.seconds, beats * 2 + 2); assert.equal(p.events.length, notes.length);
  }
  assert.throws(() => progression('C Z7'), /코드/);
  assert.throws(() => chordNotes({ symbols: 'C', style: 'sweep' }), /피아노 반주/);
  assert.throws(() => piece({ instrument: 'danso', chords: { symbols: 'C' } }), /피아노/);
  assert.throws(() => piece({ instrument: 'piano', beat: { name: 'dream' } }), /드럼/);
});

test('드럼 격자의 강약, 스윙, 시작 위치, 쉼과 반복 주기가 유지된다', () => {
  const beat = { rows: [{ stroke: 36, pattern: 'Xxo. | ....' }], at: 1, repeat: 2, swing: 1 };
  const seq = drumNotes(beat);
  assert.equal(seq.length, 5); assert.equal(seq.notes.length, 6);
  assert.deepEqual(seq.notes.slice(0, 3).map(n => n.velocity), [.98, .73, .43]);
  close(seq.notes[1].at, 1 + 1/3); close(seq.notes[4].at, 3 + 1/3);
  assert.equal(piece({ instrument: 'drums', beat }).seconds, 5);
  const triplet = drumNotes({ rows: [{ stroke: 'kick', pattern: '.X.' }], unit: 3, swing: 1 });
  close(triplet.notes[0].at, 1/3);
  for (const [name, b] of Object.entries(BEATS)) {
    assert.deepEqual(drumNotes({ name }), drumNotes({ name: b.name }));
    assert.equal(drumNotes({ name, repeat: 4 }).length, meter(name).beats * 4);
  }
  for (const wrong of [{ name: 'invalid' }, { name: 'dream', swing: 2 }, { name: 'three', repeat: .5 },
    { rows: [{ stroke: 'kick', pattern: 'Xx-.' }] }, { rows: [{ stroke: 'kick', pattern: 'X..' }] },
    { rows: [{ stroke: 'kick', pattern: 'X...' }, { stroke: 'rim', pattern: 'x... ....' }] }])
    assert.throws(() => drumNotes(wrong));
});

test('반주와 직접 입력한 음에 기존 길이와 이벤트 한도가 함께 적용된다', () => {
  const chords = { symbols: 'C', beats: 1, repeat: 200, style: 'arp' };
  const beat = { unit: 4, repeat: 200, rows: [{ stroke: 'hat', pattern: 'x'.repeat(20) }] };
  assert.equal(compile({ bpm: 200, parts: [{ instrument: 'drums', beat }] }, M).events.length, 4000);
  assert.throws(() => compile({ bpm: 200, parts: [{ instrument: 'drums', beat }, { instrument: 'piano', chords }] }, M), /4000/);
  assert.throws(() => piece({ instrument: 'drums', beat: { name: 'boom', repeat: 200 } }), /600초/);
  assert.throws(() => drumNotes({ name: 'boom', repeat: 200, rows: [{ stroke: 'hat', pattern: 'x'.repeat(64) }] }), /4000/);
  assert.throws(() => chordNotes({ ...chords, symbols: 'Dm7 '.repeat(30) }), /4000/);
});

test('모든 퓨전 프리셋과 국악 선율 9종·장단을 바꿔도 박과 음역이 맞는다', () => {
  for (const id of Object.keys(BEATS)) {
    const state = preset(id), { beats } = meter(id);
    const lead = M.instruments.filter(i => i.kind !== 'perc');
    for (const [k, inst] of lead.entries()) {
      const js = matchingJangdan(id);
      const s = makeFusionScore({ ...state, rhythm: 'alternate', lead: inst.id, jang: js[k % js.length][0] }, M);
      const p = compile(s, M);
      assert.equal(s.parts.length, 4);
      assert.equal(p.group, beats); close(p.seconds, 8 * beats * 60 / state.bpm);
      assert.ok(p.events.some(e => e.inst === inst.id));
    }
  }
});

test('직접 쓴 가락은 빈 박만큼 쉬고 반복하며 음소거한 파트는 악보에서 빠진다', () => {
  const s = preset('three'); s.melody = 'D4 R A4'; s.levels.drums = 0; s.levels.piano = 0; s.jang = '';
  const score = makeFusionScore(s, M);
  assert.equal(score.parts.length, 1);
  const p = compile(score, M); assert.deepEqual(p.events.filter(e => e.main).map(e => e.b), [0, 2, 12, 14]);
  close(p.seconds, 24 * 60 / s.bpm);
  assert.throws(() => makeFusionScore({ ...s, melody: 'D4:13' }, M), /12박/);
  assert.throws(() => makeFusionScore({ ...s, lead: '' }, M), /파트/);
  assert.throws(() => makeFusionScore({ ...s, jang: 'jajinmori', melody: '' }, M), /3박/);
});

test('WAV에서 열린 하이햇이 닫히고 피아노는 손을 떼면 잦아든다', async () => {
  const open = drums('open R'), shut = drums('open:.2 hat:.2 R:1.6');
  close(tail(shut.events[0]).hold, .2);
  const other = piece({ instrument: 'drums', melody: 'open' }, { instrument: 'drums', melody: 'R:.1 pedal' });
  assert.equal(other.events[0].cut, undefined);
  const rms = async (p, start, end) => {
    const buf = await renderWav(p, root); let power = 0;
    assert.equal(buf.length, 44 + Math.ceil(durationOf(p) * 44100) * 4);
    for (let k = Math.round(44100 * start); k < Math.round(44100 * end); k++)
      power += (buf.readInt16LE(44 + k * 4) / 32768) ** 2;
    return Math.sqrt(power / ((end - start) * 44100));
  };
  assert.ok(await rms(open, .65, .8) > .0001); assert.equal(await rms(shut, .65, .8), 0);
  assert.ok(await rms(piano('A4:2'), .6, .85) > .001);
  assert.equal(await rms(piano('A4:.2 R:1.8'), .6, .85), 0);
});

test('합주 녹음은 반주 시작과 손 연주 사이의 쉼을 남기고 두 파트를 따로 담는다', () => {
  const backing = compile(makeFusionScore({ ...preset(), rhythm: 'alternate' }, M), M);
  const before = structuredClone(backing);
  const note = { ...piano('C4').events[0], t: .52, d: .31 };
  const r = recording({ t0: 10, backing, notes: [note], jd: JANGDAN.jajinmori }, 11, 300, JANGDAN.gutgeori);
  assert.equal(r.piece.bpm, backing.bpm); assert.equal(r.count, 1);
  assert.equal(r.piece.sample_bank, 'acoustic');
  assert.equal(r.piece.seconds, 1); assert.equal(r.piece.group, 4);
  assert.equal(r.piece.events.find(e => e.part === 4).t, .52);
  assert.ok(r.piece.events.every(e => e.t < 1 && e.t + e.d <= 1.01));
  assert.deepEqual(backing, before);
  const free = recording({ t0: 0, notes: [note] }, 2, 90, JANGDAN.semachi);
  assert.equal(free.piece.events[0].t, 0); assert.equal(free.piece.bpm, 90);
  const sound = compile({ sample_bank: 'sound', parts: [{ instrument: 'drums', melody: 'kick' }] }, M);
  const kit = recording({ t0: 0, notes: sound.events }, 1, 90, JANGDAN.semachi);
  assert.equal(kit.piece.sample_bank, 'sound');
  assert.equal(credits(kit.piece, M), SOUND_CREDIT);
  assert.equal(recording({ t0: 0, notes: [] }, 2, 90, JANGDAN.semachi), null);
});

test('88건반마다 악보와 직접 연주가 같은 단음을 원래 속도로 낸다', () => {
  assert.deepEqual(rangeOf(PIANO), [21, 108]);
  assert.deepEqual(PIANO.samples.map(s => s.note), seq(21, 88));
  const p = compile({ mode: 'gyemyeon', tonic: 'D4', humanize: .67, parts: [
    { instrument: '피아노', melody: PIANO.samples.map(s => noteName(s.note)).join(' ') },
  ] }, M);
  assert.equal(p.events.length, 88);
  for (const [i, s] of PIANO.samples.entries()) {
    const e = p.events[i], hand = play(PIANO, s.note, {}).list[0];
    assert.equal(e.midi, i + 21); assert.equal(e.file, s.file); assert.equal(hand.file, s.file);
    assert.equal(e.rate, 1); assert.equal(hand.rate, 1); assert.equal(e.kind, 'keys');
    assert.ok(e.main && !e.orn && !e.seg);
  }
  assert.deepEqual(piano('A0+C#4+Bb4+C8:2').events.map(e => e.midi), [21, 61, 70, 108]);
  for (const bad of ['G#0', 'C#8', 'A4~', 'A4[추성]']) assert.throws(() => piano(bad), /음역|국악기 주법/);
  assert.throws(() => piece({ instrument: 'piano', notes: [{ at: 0, pitch: 60.1 }] }), /정수/);
  assert.throws(() => drums('kick~'), /국악기 주법/);
});

test('드럼 61개를 영문·한글·번호와 화면 패드 네 묶음에서 하나씩 찾는다', () => {
  const midi = seq(27, 61);
  assert.deepEqual(DRUMS.samples.map(s => s.note), midi);
  assert.deepEqual(drumBanks.flatMap(([, a]) => a).sort((a, b) => a - b), midi);
  const p = piece({ instrument: '드럼', notes: midi.map((stroke, at) => ({ stroke, at })) });
  assert.deepEqual(p.events.map(e => e.midi), midi);
  for (const s of DRUMS.samples) {
    for (const ref of [s.stroke, s.name, s.note, String(s.note)]) assert.equal(drumOf(ref), s);
    assert.equal(drums(s.stroke).events[0].file, s.file);
  }
  for (const bad of [26, 88, -36, '???']) assert.throws(() => drumOf(bad), /모르는 드럼/);
  assert.deepEqual(drums('킥+하이햇:.5 snare:1 46').events.map(e => e.midi), [36, 42, 38, 46]);
});

// 한 음의 앞부분에서 주파수별 에너지를 잰다. 낮은 건반은 기본음보다 두 번째 배음이 더 크기도 한다.
function pitchError(pcm, midi) {
  // 최고음역은 감쇠가 빨라 타건 직후 20~320ms 구간에서 측정한다.
  const x = midi >= 95 ? pcm.slice(882, 14112) : pcm.slice(1323, midi < 83 ? 46305 : 26460);
  for (let k = 0; k < x.length; k++) x[k] *= Math.sin(Math.PI * k / x.length) ** 2;
  function power(hz) {
    const c = 2 * Math.cos(2 * Math.PI * hz / 44100);
    let a = 0, b = 0;
    for (let k = 0; k < x.length; k++) { const y = x[k] + c * a - b; b = a; a = y; }
    return a * a + b * b - c * a * b;
  }
  const freq = 440 * 2 ** ((midi - 69) / 12);
  const partial = seq(1, midi < 40 ? 6 : midi < 60 ? 3 : 2).reduce((best, h) =>
    power(freq * h) / h > power(freq * best) / best ? h : best, 1);
  let peak = 0, cents;
  for (let d = -80; d <= 80; d += 4) {
    const p = power(partial * freq * 2 ** (d / 1200));
    if (p > peak) { peak = p; cents = d; }
  }
  assert.ok(Math.sqrt(peak) / x.length > .0005, `${noteName(midi)}의 목표 주파수가 약함`);
  return cents;
}

test('실연과 Sound MP3 298개가 모두 다르고 무음·잘림이 없으며 두 벌의 88건반 음높이가 맞다', async () => {
  const audio = new Set();
  const src = JSON.parse(await readFile(new URL('../tools/fusion-sources.json', import.meta.url), 'utf8'));
  assert.equal(src.source, 'OpenAI Sound');
  const cuts = [...src.piano.flatMap(r => seq(r.skip ?? 0, r.to - r.from + 1).map(k => [r.take, k])),
    ...src.drums.map(r => [r.take, r.index ?? 0])];
  assert.equal(cuts.length, 149); assert.equal(new Set(cuts.map(c => c.join('/'))).size, 149);
  const decoder = new MPEGDecoder(); await decoder.ready;
  try {
    for (const bank of ['acoustic', 'sound']) for (const inst of [PIANO, DRUMS]) {
      const dir = new URL(`samples/${bank === 'sound' ? 'fusion' : bank}/${inst.id}/`, root);
      assert.equal((await readdir(dir)).filter(f => f.endsWith('.mp3')).length, inst.samples.length);
      for (const s of samplesOf(inst, bank)) {
        const file = await readFile(new URL('samples/' + s.file, root));
        await decoder.reset();
        const data = decoder.decode(file);
        assert.equal(data.sampleRate, 44100);
        // mpg123은 모노를 같은 소리의 두 채널로 돌려준다.
        if (data.channelData.length === 2) assert.deepEqual(data.channelData[0], data.channelData[1]);
        assert.equal(data.errors.length, 0, s.file);
        const x = data.channelData[0];
        close(x.length / 44100, s.dur, .002);
        let peak = 0;
        for (const v of x) peak = Math.max(peak, Math.abs(v));
        assert.ok(peak > .045 && peak < 1, `${s.file} 최고 진폭 ${peak}`);
        assert.ok(x.findIndex(v => Math.abs(v) > peak * .04) < 4410, s.file);
        audio.add(createHash('sha256').update(x).digest('hex'));
        if (inst === PIANO) {
          const cents = pitchError(x, s.note);
          assert.ok(Math.abs(cents) <= 12, `${s.file} 오차 ${cents}센트`);
        }
      }
    }
    assert.equal(audio.size, 298);
  } finally { decoder.free(); }
});
