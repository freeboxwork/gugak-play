// 파일 입력과 MCP가 공유하는 악보 변환. 이 단계에서는 재생하거나 파일을 쓰지 않는다.
import { compile, clock, secAt, LIMITS, findJangdan, noteName, parseMelody, parsePitch, rangeOf } from './score.js';
import { chordNotes, instrumentsOf } from './fusion.js';
import { readMusicXML } from './musicxml.js';
import { XML_LIMIT } from './score-file.js';

const instruments = ['sanjo_gayageum', 'haegeum', 'daegeum', 'geomungo', 'ajaeng', 'gayageum25'];
const picked = (object, keys) => Object.fromEntries(keys.filter(k => object[k] !== undefined).map(k => [k, object[k]]));
const instrumentOf = (manifest, id) => manifest.instruments.find(i => i.id === id || i.name === id);
const ends = notes => notes.reduce((end, note) => Math.max(end, (note.at ?? 0) + (note.dur ?? 1)), 0);
const label = x => String(x ?? '').trim().slice(0, 80);
const tooMany = () => new Error(`악보를 나누어 주세요. 음표는 ${LIMITS.events}개까지 연주합니다.`);

function fromJSON(raw, manifest) {
  const warnings = [], tracks = [], live = [];
  if (!Array.isArray(raw?.parts) || !raw.parts.length || raw.parts.length > 64) throw new Error('국악 연주대 JSON 악보에는 1~64개 parts가 필요합니다.');
  let total = 0;
  for (const [i, part] of raw.parts.entries()) {
    if (part?.live) { live.push({ instrument: 'live', ...picked(part, ['live', 'volume', 'pan', 'distance']) }); continue; } // 통째로 연주한 녹음은 고칠 음표가 없어 그대로 넘긴다
    const inst = instrumentsOf(manifest).find(x => x.id === part?.instrument || x.name === part?.instrument || (part?.instrument === 'drum' && x.id === 'drums'));
    if (!inst) throw new Error(`${i + 1}번째 파트의 악기 이름을 확인해 주세요.`);
    if (inst.id === 'drums') { warnings.push('드럼은 국악 편성에서 제외했습니다.'); continue; }
    if (part.beat || (part.chords && inst.id !== 'piano')) throw new Error(`${i + 1}번째 파트의 반주 형식을 확인해 주세요.`);
    const perc = inst.kind === 'perc';
    let length = 0, jangdan;
    const notes = [];
    const put = ({ p, ...note }) => {
      if (++total > LIMITS.events) throw tooMany();
      const pitch = note.pitch ?? note.stroke ?? p;
      notes.push({ ...picked(note, ['velocity', 'vibrato', 'tech', 'orn', 'craft', 'breath', 'vibrato_hz', 'slide_from']),
        at: note.at ?? 0, dur: note.dur ?? 1, [perc ? 'stroke' : 'pitch']: pitch });
    };
    if (part.melody) {
      if (typeof part.melody !== 'string' || part.melody.length > 200000) throw new Error('파트의 melody는 20만 자 이하의 문자열로 적어 주세요.');
      const seq = parseMelody(part.melody);
      length = seq.length;
      seq.notes.forEach(put);
    }
    if (part.notes !== undefined && !Array.isArray(part.notes)) throw new Error('파트의 notes는 음표 목록이어야 합니다.');
    for (const note of part.notes ?? []) put(note);
    if (part.chords) {
      const seq = chordNotes(part.chords, LIMITS.events);
      length = Math.max(length, seq.length);
      seq.notes.forEach(put);
    }
    if (part.jangdan) {
      const j = findJangdan(part.jangdan.name);
      jangdan = picked(part.jangdan, ['name', 'repeat', 'at']);
      length = Math.max(length, (jangdan.at ?? 0) + (jangdan.repeat ?? 4) * j.len / j.unit);
    }
    if (!notes.length && !jangdan) continue;
    if (inst.id === 'piano') warnings.push('피아노의 음과 화음을 25현가야금에 배정했습니다.');
    const instrument = inst.id === 'piano' ? 'gayageum25' : inst.id;
    tracks.push({ name: label(part.name) || `${i + 1}. ${inst.name}`, instrument, perc, notes, length, jangdan, settings: picked(part, ['pan', 'volume', 'distance']) });
  }
  if (!tracks.length && !live.length) throw new Error('국악기로 옮길 선율이나 국악 타악기 파트가 없습니다.');
  if (live.length) warnings.push('실연 녹음은 악보에 적힌 그대로 연주합니다. 음표는 고칠 수 없습니다.');
  return { tracks, live, title: label(raw.title), beats: raw.beats_per_line ?? 4, bpm: raw.bpm ?? 80, tempo: raw.tempo ?? [], warnings,
    options: picked(raw, ['expression', 'mode', 'tonic', 'auto', 'space', 'humanize', 'rhythm']) };
}

/** XML, 국악 연주대 JSON, 음이름으로 쓴 한 줄 악보를 같은 편집 형식으로 읽는다. */
export function readScoreText(text, manifest, { parser, title = '가져온 악보' } = {}) {
  if (typeof text !== 'string' || text.length > XML_LIMIT) throw new Error('악보 내용을 8MB 이하로 나누어 주세요.');
  text = text.replace(/^\uFEFF/, '').trim();
  if (!text) throw new Error('악보가 비어 있습니다.');
  let source;
  if (text[0] === '<') source = readMusicXML(text, parser);
  else if (text[0] === '{' || text[0] === '[') {
    let raw;
    try { raw = JSON.parse(text); } catch { throw new Error('JSON 악보의 괄호와 쉼표를 확인해 주세요.'); }
    source = fromJSON(raw, manifest);
  } else {
    source = fromJSON({ parts: [{ instrument: instruments[0], melody: text }] }, manifest);
    source.tracks[0].name = '가락';
  }
  source.title ||= label(title) || '가져온 악보';
  if (!Number.isFinite(source.beats) || source.beats <= 0 || source.beats > 24) throw new Error('한 줄의 박 수는 1~24로 적어 주세요.');
  if (!Number.isFinite(source.bpm) || source.bpm <= 0) throw new Error('첫 빠르기를 확인해 주세요.');
  source.tracks.forEach((t, i) => {
    t.instrument ??= t.staff === '2' ? 'geomungo' : instruments[i % instruments.length];
    if (t.notes.some(n => !Number.isFinite(n.at) || n.at < 0 || !Number.isFinite(n.dur) || n.dur < .01)) throw new Error(`${t.name}의 시작 박과 길이를 확인해 주세요. 길이는 0.01박 이상입니다.`);
    if (!t.perc) for (const n of t.notes) parsePitch(n.pitch);
  });
  return source;
}

function fitTrack(track, inst, exact, warnings) {
  const [low, high] = rangeOf(inst);
  const pitches = track.notes.map(n => parsePitch(n.pitch));
  if (pitches.some(x => x < 0 || x > 127)) throw new Error(`${track.name}의 음높이를 확인해 주세요.`);
  const min = Math.min(...pitches), max = Math.max(...pitches);
  const left = Math.ceil((low - min) / 12), right = Math.floor((high - max) / 12);
  const where = `${track.name} → ${inst.name}`;
  if (exact && (left > 0 || right < 0)) throw new Error(`${where} 음역(${noteName(low)}~${noteName(high)})을 벗어납니다. 악기를 바꾸거나 옥타브 맞춤을 선택해 주세요.`);
  const by = left <= right ? Math.min(right, Math.max(0, left)) : 0;
  let moved = 0;
  const notes = track.notes.map((n, i) => {
    let pitch = pitches[i] + by * 12;
    if (pitch < low) pitch += 12 * Math.ceil((low - pitch) / 12);
    if (pitch > high) pitch -= 12 * Math.ceil((pitch - high) / 12);
    if (pitch !== pitches[i]) moved++;
    return { ...n, pitch: Number.isInteger(pitch) ? noteName(pitch) : pitch };
  });
  if (by) warnings.push(`${where} 전체를 ${Math.abs(by)}옥타브 ${by > 0 ? '올렸습니다' : '내렸습니다'}.`);
  else if (moved) warnings.push(`${where}의 음역이 좁아 ${moved}개 음만 옥타브를 옮겼습니다. 음정 간격이 달라질 수 있습니다.`);
  if (['bow', 'wind'].includes(inst.kind)) {
    let last = -1;
    const overlaps = [...notes].sort((a, b) => a.at - b.at).some(n => {
      if (n.at < last - 1e-6) return true;
      last = n.at + n.dur;
      return false;
    });
    if (overlaps) warnings.push(`${where}의 겹치는 음은 여러 연주자가 함께 내는 것처럼 울립니다.`);
  }
  return notes;
}

/** 실제 악보 끝에서 장단도 멈춘다. 못갖춘마디가 있으면 첫 온마디부터 짚는다. */
function accompaniment(name, length, pickup) {
  const j = findJangdan(name), notes = [];
  for (let cycle = 0; pickup + cycle * j.len / j.unit < length - 1e-8; cycle++) {
    for (const [cell, stroke] of j.hits) {
      const at = pickup + (cycle * j.len + cell) / j.unit;
      if (at + .01 > length + 1e-8) continue;
      if (notes.length >= LIMITS.events) throw tooMany();
      notes.push({ at, stroke, dur: Math.max(.01, Math.min(1, length - at, (j.len - cell) / j.unit)), velocity: j.acc?.includes(cell) ? .98 : .8 });
    }
  }
  if (!notes.length) throw new Error('장구가 들어갈 온마디가 없습니다. 반주 없이 연주해 주세요.');
  return { instrument: 'janggu', volume: .52, notes };
}

export function arrangeScore(source, manifest, choices = {}) {
  const parts = [], warnings = [...source.warnings], bpm = choices.bpm ?? source.bpm;
  if (!Number.isFinite(bpm) || bpm < 20 || bpm > 400) throw new Error('빠르기는 20~400 BPM으로 정해 주세요.');
  if (source.defaultTempo && source.bpm === bpm) warnings.push('첫 빠르기 표시가 없어 80 BPM으로 시작합니다.');
  const score = { ...source.options, title: source.title, bpm, parts, beats_per_line: source.beats };
  if (choices.expression !== undefined) score.expression = choices.expression;
  if (!Array.isArray(source.tempo) || source.tempo.length > 200) throw new Error('빠르기 변화는 200회까지 지원합니다.');
  if (source.tempo.length) score.tempo = source.tempo.map(t => ({ ...t, bpm: t.bpm * bpm / source.bpm }));
  const line = clock(bpm, score.tempo);
  let length = 0, count = 0;
  for (const [i, track] of source.tracks.entries()) {
    const id = choices.instruments?.[i] ?? track.instrument;
    if (id === 'off') continue;
    const inst = instrumentOf(manifest, id);
    if (!inst || (inst.kind === 'perc') !== !!track.perc || (track.perc && id !== track.instrument))
      throw new Error(`${i + 1}번째 파트에 맞는 국악기를 골라 주세요.`);
    if ((count += track.notes.length) > LIMITS.events) throw tooMany();
    const notes = track.perc ? track.notes : fitTrack(track, inst, choices.exact, warnings);
    if (!notes.length && !track.jangdan) throw new Error(`${track.name}에 음표를 추가하거나 파트를 꺼 주세요.`);
    const part = { instrument: inst.id, ...track.settings, notes };
    const end = ends(notes);
    if (!Number.isFinite(track.length) || track.length < 0) throw new Error('악보의 길이를 확인해 주세요.');
    length = Math.max(length, end, track.length);
    if (track.length > end + 1e-7 && !track.jangdan) part.melody = `R:${track.length}`;
    if (track.jangdan) part.jangdan = track.jangdan;
    parts.push(part);
  }
  parts.push(...source.live ?? []);
  if (!parts.length) throw new Error('연주할 파트를 하나 이상 선택해 주세요.');
  if (secAt(line, length) > LIMITS.seconds + 1e-8) throw new Error(`연주가 ${LIMITS.seconds}초를 넘습니다. 악보를 나누어 주세요.`);
  if (choices.jangdan) {
    if (parts.some(p => p.instrument === 'janggu')) throw new Error('이미 장구 파트가 있습니다. 기존 장구를 끈 뒤 장단을 추가해 주세요.');
    const j = findJangdan(choices.jangdan);
    if ((j.len / j.unit) % source.beats && source.beats % (j.len / j.unit)) warnings.push(`${j.name}의 주기와 악보의 마디가 서로 다릅니다.`);
    if (j.range && (bpm < j.range[0] || bpm > j.range[1])) warnings.push(`${j.name}의 권장 빠르기는 ${j.range.join('~')} BPM입니다.`);
    parts.push(accompaniment(choices.jangdan, length, source.pickup ?? 0));
    score.rhythm = 'janggu';
  }
  const piece = compile(score, manifest);
  return { score, piece, warnings: [...warnings, ...(piece.notice ?? [])] };
}
