// MusicXML의 divisions는 4분음표 기준이다. 합주 파트들의 마디 폭을 맞춘 뒤 큰박으로 바꾼다.
import { children, child, xmlRoot } from './score-file.js';
import { LIMITS, noteName, parsePitch } from './score.js';

const value = (node, key) => child(node, key)?.textContent?.trim() ?? '';
const attr = (node, name) => node?.getAttribute(name) || '';
const round = v => Math.round(v * 1e9) / 1e9;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const units = { whole: 4, half: 2, quarter: 1, eighth: .5, '16th': .25, '32nd': .125, '64th': .0625, '128th': .03125 };
const positive = (v, label) => {
  if (!Number.isFinite(+v) || +v <= 0 || +v > 1e7) throw new Error(`MusicXML의 ${label} 값을 확인해 주세요.`);
  return +v;
};

function partsOf(root) {
  const names = new Map(children(child(root, 'part-list'), 'score-part').map(p => [attr(p, 'id'), value(p, 'part-name')]));
  const rows = new Map();
  if (root.localName === 'score-partwise') {
    for (const p of children(root, 'part')) rows.set(attr(p, 'id'), children(p, 'measure'));
  } else if (root.localName === 'score-timewise') {
    for (const [i, bar] of children(root, 'measure').entries()) for (const p of children(bar, 'part')) {
      const id = attr(p, 'id');
      if (!rows.has(id)) rows.set(id, []);
      rows.get(id)[i] = p;
    }
  } else throw new Error('MusicXML 오선보가 아닙니다. score-partwise 또는 score-timewise 악보를 골라 주세요.');
  if (!rows.size || rows.size > 64) throw new Error('MusicXML에 1~64개 파트가 필요합니다.');
  return [...rows].map(([id, bars], i) => ({ name: names.get(id)?.slice(0, 64) || `파트 ${i + 1}`, bars }));
}
function meterOf(time) {
  const top = value(time, 'beats').split('+').reduce((n, b) => n + Number(b), 0);
  const bottom = Number(value(time, 'beat-type'));
  if (!top || !bottom || top < 1 || bottom < 1 || top > 128 || bottom > 128) return null;
  const unit = (bottom === 8 && top >= 6 && top % 3 === 0 ? 3 : 1) * 4 / bottom;
  return { name: `${top}/${bottom}`, unit, width: top * 4 / bottom };
}
function readTempo(el) {
  const sound = el.localName === 'sound' ? el : child(el, 'sound');
  const bpm = Number(attr(sound, 'tempo'));
  if (bpm > 0) return bpm;
  for (const dir of children(el, 'direction-type')) {
    const m = child(dir, 'metronome'), rate = Number(value(m, 'per-minute'));
    if (rate > 0) return rate * (units[value(m, 'beat-unit')] ?? 1) * (2 - 2 ** -children(m, 'beat-unit-dot').length);
  }
}
function duration(el, state) {
  const d = value(el, 'duration');
  if (d) return positive(d, '음표 길이') / state.divisions;
  if (attr(child(el, 'rest'), 'measure') === 'yes') return state.meter?.width ?? 4;
  const ratio = child(el, 'time-modification');
  const factor = ratio ? positive(value(ratio, 'normal-notes'), '잇단음표') / positive(value(ratio, 'actual-notes'), '잇단음표') : 1;
  return positive(units[value(el, 'type')], '음표 길이') * (2 - 2 ** -children(el, 'dot').length) * factor;
}
function pitchOf(el, state, warnings) {
  const p = child(el, 'pitch');
  if (!p) {
    if (!child(el, 'rest')) warnings.add('음높이가 없는 타악기 음표는 건너뛰었습니다.');
    return null;
  }
  const alter = Number(value(p, 'alter'));
  const raw = parsePitch(value(p, 'step') + value(p, 'octave')) + alter + state.transpose;
  if (!Number.isFinite(raw) || raw < 0 || raw > 127) throw new Error('MusicXML의 음높이를 확인해 주세요.');
  if (!Number.isInteger(raw)) warnings.add('반음보다 작은 음정은 가까운 반음으로 반올림했습니다.');
  return noteName(Math.round(raw));
}
function readBar(el, state, bar, warnings, part) {
  let cursor = 0, last = 0;
  for (const item of children(el)) {
    switch (item.localName) {
      case 'attributes': {
        if (child(item, 'divisions')) state.divisions = positive(value(item, 'divisions'), 'divisions');
        const meter = meterOf(child(item, 'time'));
        if (meter) state.meter = meter;
        const tr = child(item, 'transpose');
        if (tr) state.transpose = Number(value(tr, 'chromatic')) + 12 * Number(value(tr, 'octave-change'));
        break;
      }
      case 'backup':
      case 'forward': {
        cursor += (item.localName === 'backup' ? -1 : 1) * duration(item, state);
        if (cursor < -1e-6) throw new Error('MusicXML 성부의 시작이 마디 앞에 있습니다. backup 값을 확인해 주세요.');
        cursor = Math.max(0, cursor);
        break;
      }
      case 'sound':
      case 'direction': {
        const rate = readTempo(item);
        const offset = Number(value(item, 'offset')) / state.divisions;
        if (rate && Number.isFinite(offset)) bar.tempi.set(round(Math.max(0, cursor + offset)), rate);
        const sound = item.localName === 'sound' ? item : child(item, 'sound');
        if (attr(sound, 'dalsegno') || attr(sound, 'dacapo') || attr(sound, 'tocoda')) warnings.add('다 카포, 달 세뇨, 코다 이동은 적용하지 않았습니다.');
        break;
      }
      case 'barline': {
        const repeat = child(item, 'repeat');
        if (attr(repeat, 'direction') === 'forward') bar.start = true;
        if (attr(repeat, 'direction') === 'backward') {
          bar.repeat = Number(attr(repeat, 'times') || 2);
          if (!Number.isInteger(bar.repeat) || bar.repeat < 1 || bar.repeat > 16) throw new Error('도돌이표는 1~16회까지 지원합니다.');
        }
        if (child(item, 'ending')) bar.ending = true;
        break;
      }
      case 'note': {
        if (child(item, 'grace')) { warnings.add('박 길이가 없는 꾸밈음은 생략했습니다.'); break; }
        const dur = duration(item, state), chord = !!child(item, 'chord');
        const at = chord ? last : cursor;
        const pitch = pitchOf(item, state, warnings);
        if (pitch) {
          const tie = [...children(item, 'tie'), ...children(child(item, 'notations'), 'tied')].map(t => attr(t, 'type'));
          const staff = value(item, 'staff') || '1', voice = value(item, 'voice') || '1';
          const velocity = attr(item, 'dynamics');
          bar.notes.push({ part, staff, voice, pitch, at, dur, tie, ...(velocity && Number.isFinite(+velocity) && { velocity: clamp(+velocity / 140, .01, 1) }) });
        }
        if (!chord) { last = cursor; cursor += dur; }
        bar.width = Math.max(bar.width, at + dur);
        break;
      }
    }
    bar.width = Math.max(bar.width, cursor);
  }
  bar.meter ??= state.meter;
}

function playbackOrder(bars, warnings) {
  // 복잡한 볼타는 중복 연주하는 대신 악보에 쓰인 순서로 한 번 읽고 명시한다.
  const linear = bars.some(b => b.ending);
  if (linear) warnings.add('괄호로 나뉜 도돌이표는 펼치지 않고 기보 순서로 한 번 읽었습니다.');
  const order = [];
  let start = 0;
  for (const [i, bar] of bars.entries()) {
    if (bar.start) start = i;
    order.push(i);
    if (!linear && bar.repeat) {
      for (let pass = 1; pass < bar.repeat; pass++) {
        if (order.length + i - start + 1 > 4096) throw new Error('반복을 펼친 악보가 너무 깁니다.');
        for (let j = start; j <= i; j++) order.push(j);
      }
      start = i + 1;
    }
  }
  return order;
}

export function readMusicXML(text, parser = new DOMParser()) {
  const root = xmlRoot(text, parser), parts = partsOf(root), warnings = new Set();
  const title = value(child(root, 'work'), 'work-title') || value(root, 'movement-title');
  const n = Math.max(...parts.map(p => p.bars.length));
  if (!n || n > 4096) throw new Error('악보에 1~4096마디가 필요합니다.');
  const bars = Array.from({ length: n }, () => ({ width: 0, notes: [], tempi: new Map() }));
  let read = 0;
  for (const [part, row] of parts.entries()) {
    const state = { divisions: 1, transpose: 0, meter: null };
    for (const [i, el] of row.bars.entries()) {
      if (!el) continue;
      const bar = bars[i], before = bar.notes.length;
      readBar(el, state, bar, warnings, part);
      read += bar.notes.length - before;
      if (read > LIMITS.events * 2) throw new Error('읽을 음표가 많습니다. 악보를 나누어 주세요.');
    }
  }
  const meter = bars[0].meter ?? { name: '4/4', unit: 1, width: 4 };
  if (bars.some(b => b.meter && b.meter.name !== meter.name)) warnings.add('변박은 실제 음 길이를 유지하고 정간보는 첫 박자표를 기준으로 나눕니다.');
  const lines = new Map(), ties = new Map(), tempi = new Map();
  let at = 0, count = 0;
  const order = playbackOrder(bars, warnings);
  for (const i of order) {
    const bar = bars[i];
    for (const [offset, tempo] of bar.tempi) {
      const bpm = round(tempo / meter.unit);
      if (bpm < 20 || bpm > 400) warnings.add('연주 가능한 빠르기 범위인 20~400 BPM에 맞췄습니다.');
      tempi.set(round(at + offset / meter.unit), clamp(bpm, 20, 400));
    }
    for (const e of bar.notes) {
      const id = `${e.part}:${e.staff}`;
      if (!lines.has(id)) lines.set(id, { part: e.part, staff: e.staff, notes: [] });
      const key = `${id}:${e.voice}:${e.pitch}`, prev = ties.get(key);
      let note = { pitch: e.pitch, at: round(at + e.at / meter.unit), dur: round(e.dur / meter.unit) };
      if (e.velocity !== undefined) note.velocity = e.velocity;
      if (e.tie.includes('stop') && prev && Math.abs(prev.at + prev.dur - note.at) < 1e-5) {
        prev.dur = round(prev.dur + note.dur); note = prev;
      } else {
        if (++count > LIMITS.events) throw new Error(`악보에 음이 너무 많습니다. 최대 ${LIMITS.events}개까지 연주합니다.`);
        lines.get(id).notes.push(note);
      }
      if (e.tie.includes('start')) ties.set(key, note); else ties.delete(key);
    }
    at += (bar.width || bar.meter?.width || meter.width) / meter.unit;
  }
  if (!lines.size) throw new Error('음높이가 있는 음표를 찾지 못했습니다. 오선보를 확인해 주세요.');
  if (lines.size > 64) throw new Error('보표가 많습니다. 악보를 나누어 주세요.');
  const tracks = [...lines.values()].sort((a, b) => a.part - b.part || Number(a.staff) - Number(b.staff));
  for (const track of tracks) {
    track.name = parts[track.part].name + (tracks.some(t => t !== track && t.part === track.part) ? ` · ${track.staff}단` : '');
    track.notes.sort((a, b) => a.at - b.at || parsePitch(b.pitch) - parsePitch(a.pitch));
    track.length = round(at);
  }
  const bpm = tempi.get(0) ?? 80;
  const defaultTempo = !tempi.has(0);
  tempi.delete(0);
  const tempo = [...tempi].sort(([a], [b]) => a - b).map(([at, bpm]) => ({ at, bpm }));
  const width = meter.width / meter.unit, first = bars[0].width / meter.unit;
  return { title: title.slice(0, 80), bpm, tempo, defaultTempo, beats: width, meter: meter.name, bars: order.length, tracks,
    pickup: first > 0 && first < width - 1e-6 ? round(first) : 0, warnings: [...warnings] };
}
