// 두 음원 모두 건반·타법별 오디오 파일이다. 외부 신시사이저, MIDI 파일, 음원 서버가 필요 없다.
import { pianoDurations, drumSamples } from './fusion-bank.js';
import { keyLengths, kit } from './acoustic-bank.js';
import { LIVE_CREDIT } from './live.js';

export const SOUND_CREDIT = '피아노·드럼 Sound 버전은 OpenAI Sound 생성 단음을 분리·조율·가공했습니다.';
export const PIANO_CREDIT = '피아노 실연 · Evan Mazunik, Steinway & Sons model B, University of Iowa Electronic Music Studios. 단음을 분리·조율·가공했습니다. https://theremin.music.uiowa.edu/MISpiano.html';
export const DRUM_CREDIT = '드럼·타악기 실연 · Versilian Studios, Karoryfer Samples, Audizer, FreePats World Percussion (CC0 1.0). 단음을 분리하고 음량을 조정했습니다.';
export const BANKS = { acoustic: '실제 녹음', sound: 'Sound 생성음' };
export function bankOf(bank = 'acoustic') {
  if (!Object.hasOwn(BANKS, bank)) throw new Error('sample_bank는 acoustic(실제 녹음) 또는 sound(Sound 생성음)로 적어 주세요.');
  return bank;
}
const file = (dir, id, note) => `${dir}/${id}/${String(note).padStart(3, '0')}.mp3`;
const keys = (dir, durations) => durations.map((dur, i) => ({ note: i + 21, midi: i + 21, file: file(dir, 'piano', i + 21), dur }));
export const PIANO = {
  id: 'piano', name: '피아노', kind: 'keys', low: 21, high: 108, fusion: true,
  samples: keys('acoustic', keyLengths), sound: keys('fusion', pianoDurations),
};
export const DRUMS = {
  id: 'drums', name: '드럼', kind: 'perc', fusion: true,
  samples: kit.map(([stroke, name, dur], k) => ({ note: k + 27, stroke, name, file: file('acoustic', 'drums', k + 27), dur })),
  sound: drumSamples.map(([note, stroke, name, dur]) => ({ note, stroke, name, file: file('fusion', 'drums', note), dur })),
};
export const samplesOf = (inst, bank) => inst.fusion && bankOf(bank) === 'sound' ? inst.sound : inst.samples;
export const instrumentsOf = m => [...m.instruments, PIANO, DRUMS];
export function credits(piece, manifest) {
  const ids = new Set(piece.events.filter(e => e.kind !== 'live').map(e => e.inst));
  const used = path => piece.events.some(e => e.file.startsWith(path));
  return [manifest.instruments.some(i => ids.has(i.id)) && manifest.credit, used('live/') && LIVE_CREDIT,
    used('acoustic/piano/') && PIANO_CREDIT, used('acoustic/drums/') && DRUM_CREDIT,
    used('fusion/') && SOUND_CREDIT].filter(Boolean).join('\n');
}

const compact = x => /^[\s+\d.-]+$/.test(x) ? String(x).trim() : String(x).toLowerCase().replace(/[\s_-]/g, '');
const aliases = { bassdrum: 'kick', kickdrum: 'kick', bd: 'kick', sd: 'snare', hihat: 'hat', closedhat: 'hat', closedhihat: 'hat',
  hh: 'hat', openhat: 'open', openhihat: 'open', 하이햇: 'hat', 오픈하이햇: 'open', 클랩: 'clap', 림: 'rim', 크래시: 'crash', 라이드: 'ride' };
function index(samples) {
  const map = new Map();
  for (const s of samples) for (const x of [s.stroke, s.name, s.note]) map.set(compact(x), s);
  for (const [k, stroke] of Object.entries(aliases)) map.set(k, map.get(stroke));
  return map;
}
const drums = { acoustic: index(DRUMS.samples), sound: index(DRUMS.sound) };
export function drumOf(id, bank) {
  const sample = drums[bankOf(bank)].get(compact(id));
  if (!sample) throw new Error(`모르는 드럼 타법 "${id}"입니다. kick, snare, hat 등 타법 이름을 쓰세요`);
  return sample;
}
export const isHat = stroke => ['hat', 'pedal', 'open'].includes(stroke);

// X는 강박, x는 보통, o는 약박. 장구와 함께 쓸 때는 한 박의 나눔까지 맞춘다.
export const BEATS = {
  dream: { name: '드림 비트', bpm: 84, unit: 4, rows: {
    kick: 'X... ..x. ..x. ....', snare: '.... X... .... x...', hat: 'x.o. x.o. x.o. x.o.', open: '.... .... .... ..x.', rim: '.... ...o .... ....', shaker: '..o. .... ..o. ....' } },
  boom: { name: '붐뱁', bpm: 94, unit: 4, rows: {
    kick: 'X..x .... X.x. ...o', snare: '.... X... ...o X...', hat: 'X.x. x.o. X.x. x.ox', open: '.... ...x .... ....', clap: '.... .... .... x...', rim: '.... .... .o.. ....' } },
  house: { name: '하우스', bpm: 122, unit: 4, rows: {
    kick: 'X... X... X... X...', clap: '.... X... .... X...', hat: '..x. ..x. ..x. ....', open: '.... .... .... ..x.', shaker: '.o.o .o.o .o.o .o.o', snare2: '.... .... .... ...o' } },
  rock: { name: '록', bpm: 112, unit: 4, rows: {
    kick: 'X... ..x. X.x. ....', snare: '.... X... .... X...', hat: 'X.x. X.x. X.x. x...', open: '.... .... .... ..x.', tom_low: '.... .... .... ...x', crash: 'x... .... .... ....' } },
  twelve: { name: '굿거리 그루브', bpm: 78, unit: 3, rows: {
    kick: 'X.. ..x X.. ...', snare: '... X.. ... x..', hat: 'x.o x.o x.o x..', open: '... ... ... ..x', rim: '..o ... ..o ...', shaker: '.o. .o. .o. .o.' } },
  three: { name: '세마치 왈츠', bpm: 96, unit: 3, rows: {
    kick: 'X.. ... ..o', rim: '... x.. x..', ride: 'x.. x.o x.o', hat: '..o ... ..o', tom_low: '... ... .x.', shaker: '.o. .o. .o.' } },
};
const bounded = (x, min, max, name, integer = false) => {
  if (!Number.isFinite(x) || x < min || x > max || (integer && !Number.isInteger(x)))
    throw new Error(`${name}은 ${min}~${max} 사이 ${integer ? '정수' : '숫자'}로 적어 주세요`);
  return x;
};
export const rowsOf = id => Object.entries(BEATS[id].rows).map(([stroke, pattern]) => ({ stroke, pattern: pattern.replaceAll(' ', '') }));
const position = x => bounded(x.at ?? 0, 0, 100000, 'at');
const times = x => bounded(x.repeat ?? 1, 1, 200, 'repeat', true);
export function drumNotes(beat, limit = 4000, bank = 'acoustic') {
  const preset = Object.keys(BEATS).find(k => k === beat.name || BEATS[k].name === beat.name);
  if (!preset && (beat.name != null || !beat.rows)) throw new Error(`모르는 드럼 비트입니다. ${Object.keys(BEATS).join(', ')} 중에서 고르세요`);
  const unit = bounded(beat.unit ?? BEATS[preset]?.unit ?? 4, 3, 4, '한 박 나누기', true);
  const swing = bounded(beat.swing ?? 0, 0, 1, 'swing'), at = position(beat), rep = times(beat);
  const rows = beat.rows ?? rowsOf(preset);
  if (!Array.isArray(rows) || !rows.length || rows.length > DRUMS.samples.length) throw new Error('드럼 비트에는 1~61줄이 필요합니다');
  const notes = [];
  let length;
  for (const row of rows) {
    const s = drumOf(row.stroke, bank), grid = String(row.pattern).replace(/[\s|]/g, '');
    length ??= grid.length;
    if (grid.length !== length || length > 64 || !length || length % unit || /[^Xxo.]/.test(grid))
      throw new Error(`${s.name} 패턴을 확인하세요. 각 줄은 한 박 단위로 길이가 같아야 하며 X x o . 만 쓸 수 있습니다 (최대 64칸)`);
    for (let r = 0; r < rep; r++) for (let k = 0; k < length; k++) {
      if (grid[k] === '.') continue;
      if (notes.length >= limit) throw new Error(`음이 너무 많습니다 (최대 ${limit}개)`);
      const delay = unit === 4 && k % 2 ? swing / 3 : 0;
      notes.push({ at: at + (r * length + k + delay) / unit, dur: (1 - delay) / unit, p: s.stroke, velocity: { X: .98, x: .73, o: .43 }[grid[k]] });
    }
  }
  return { notes, length: at + length * rep / unit };
}

const intervals = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11],
  sus2: [0, 2, 7], sus4: [0, 5, 7], add9: [0, 4, 7, 14], m9: [0, 3, 7, 10, 14],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], dim: [0, 3, 6], aug: [0, 4, 8], maj9: [0, 4, 7, 11, 14],
};
export function chord(symbol) {
  const m = /^([A-Ga-g])([b#♭♯]?)(.*)$/.exec(symbol);
  if (!m || !Object.hasOwn(intervals, m[3])) throw new Error(`코드 "${symbol}"을 읽을 수 없습니다. 예: Dm7 Bbmaj7 F C`);
  const pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()] + (/[#♯]/.test(m[2]) ? 1 : /[b♭]/.test(m[2]) ? -1 : 0);
  const root = 48 + (pc + 12) % 12;
  return intervals[m[3]].map(k => root + k);
}
export function progression(symbols) {
  const list = String(symbols ?? '').trim().split(/[\s,|]+/).filter(Boolean);
  if (!list.length || list.length > 64) throw new Error('코드를 1~64개 적어 주세요. 예: Dm7 Bbmaj7 F C');
  return list.map(chord);
}
export function chordNotes(chords, limit = 4000) {
  const bars = progression(chords.symbols), beats = bounded(chords.beats ?? 4, 1, 16, '코드당 박 수', true);
  const start = position(chords), n = times(chords) * bars.length, style = chords.style ?? 'hold', notes = [];
  if (!['hold', 'pulse', 'arp'].includes(style)) throw new Error('피아노 반주는 hold, pulse, arp 중에서 고르세요');
  const put = (p, at, dur, velocity) => {
    if (notes.length >= limit) throw new Error(`음이 너무 많습니다 (최대 ${limit}개)`);
    notes.push({ p, at, dur, velocity });
  };
  for (let i = 0; i < n; i++) {
    const at = start + i * beats, keys = bars[i % bars.length];
    put(keys[0] - 12, at, Math.min(2, beats * .89), .68);
    if (style === 'arp') {
      const seq = [...keys, ...keys.slice(1, -1).reverse()];
      for (let k = 0; k < beats * 2; k++) put(seq[k % seq.length], at + k / 2, Math.min(.76, beats - k / 2), k % 2 ? .5 : .68);
    } else {
      const hits = style === 'hold' ? [0] : [0, 1.5, 2.5, 3.5].filter(b => b < beats);
      for (const b of hits) for (const key of keys) put(key, at + b, style === 'hold' ? beats * .94 : .43, b ? .49 : .63);
    }
  }
  return { notes, length: start + beats * n };
}
