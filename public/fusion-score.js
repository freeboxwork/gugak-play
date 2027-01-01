// 퓨전 탭이 내보내는 악보도 일반 play_score / render_audio 입력이다.
import { BEATS, rowsOf, progression, drumOf, bankOf } from './fusion.js';
import { JANGDAN, parseMelody, rangeOf } from './score.js';

const settings = {
  dream: ['Dm7 Bbmaj7 Fadd9 C', 'hold', 'sanjo_gayageum', 'jajinmori', 28],
  boom: ['Am7 Dm7 Em7 Am7', 'pulse', 'haegeum', 'dongsal', 65],
  house: ['Fm7 Ab Dbmaj7 Eb', 'pulse', 'gayageum25', 'hwimori', 0],
  rock: ['Em Cadd9 G D', 'arp', 'daegeum', 'danmori', 0],
  twelve: ['Gm7 Ebmaj7 F Dm7', 'hold', 'daegeum', 'gutgeori', 0],
  three: ['Cadd9 Em7 Am7 Gsus4', 'arp', 'sanjo_gayageum', 'semachi', 0],
};
export function preset(id = 'dream') {
  if (!Object.hasOwn(BEATS, id)) throw new Error('비트를 고르세요.');
  const [symbols, style, lead, jang, swing] = settings[id];
  return { id, bpm: BEATS[id].bpm, symbols, style, lead, jang, swing, repeat: 2, melody: '', expression: 0,
    rhythm: 'janggu', rows: rowsOf(id), levels: { piano: 64, drums: 65, lead: 86, jang: 63 } };
}
export const meter = id => {
  const unit = BEATS[id].unit, length = rowsOf(id)[0].pattern.length;
  return { unit, length, beats: length / unit };
};
export const matchingJangdan = id => Object.entries(JANGDAN).filter(([, j]) => j.len / j.unit === meter(id).beats);

// 화음 안에서 짧은 동기를 주고받는다. 악기마다 가능한 옥타브 안에서 가까운 음을 고른다.
function line(inst, chords, bars, beats, unit) {
  const [low, high] = rangeOf(inst);
  const target = Math.min(high - 6, Math.max(low + 6, inst.id === 'geomungo' ? 55 : 68));
  const patterns = [
    [[0, 1, 1.3], [1.5, 2, .48], [2, 1, .6], [3, 0, .76]],
    [[.5, 0, .45], [1, 1, .74], [2, 2, 1.6]],
    [[0, 2, .68], [1, 1, .42], [1.5, 0, .38], [2, 1, .8], [3.5, 2, .45]],
    [[0, 1, .95], [1, 2, .5], [2, 0, 1.6]],
  ];
  const notes = [];
  let previous = target;
  for (let bar = 0; bar < bars; bar++) {
    const harmony = chords[bar % chords.length], phrase = patterns[bar % patterns.length];
    for (const [pos, degree, dur] of phrase) {
      const step = Math.round(pos * beats / 4 * unit) / unit;
      const place = .45 * previous + .55 * target + (bar >= chords.length ? 2 : 0);
      const pc = harmony[(degree + (bar >= chords.length && bar % 2 === 0 ? 1 : 0)) % harmony.length] % 12;
      const pitch = pc + 12 * Math.max(Math.ceil((low - pc) / 12), Math.min(Math.floor((high - pc) / 12), Math.round((place - pc) / 12)));
      const span = Math.min(beats - step, dur * beats / 4);
      notes.push({ pitch, at: bar * beats + step, dur: span, velocity: pos % 1 ? .63 : .82, ...(span >= 1.2 && { vibrato: .5 }) });
      previous = pitch;
    }
  }
  return notes;
}

export function makeFusionScore(state, manifest, space = 'room', bank = 'acoustic') {
  const { id, bpm, symbols, style, lead, jang, repeat, levels, rows, swing } = state;
  const { unit, length, beats } = meter(id), rhythm = state.rhythm ?? 'janggu';
  if (!['janggu', 'drums', 'alternate', 'none'].includes(rhythm)) throw new Error('리듬을 골라 주세요.');
  const chords = progression(symbols), bars = chords.length * repeat, parts = [];
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 8) throw new Error('반복 횟수는 1~8로 정해 주세요.');
  if (!Number.isInteger(bpm) || bpm < 20 || bpm > 400) throw new Error('빠르기는 20~400 BPM으로 정해 주세요.');
  if (!Number.isFinite(swing) || swing < 0 || swing > 100) throw new Error('스윙은 0~100 사이로 정해 주세요.');
  const expression = state.expression ?? 0;
  if (![0, .65, 1].includes(expression)) throw new Error('연주 표현을 다시 골라 주세요.');
  for (const id of ['piano', 'drums', 'jang', 'lead']) {
    if (!Number.isFinite(levels[id]) || levels[id] < 0 || levels[id] > 100) throw new Error('각 음량은 0~100 사이로 정해 주세요.');
  }
  if (rows.length > 61 || rows.some(r => r.pattern.length !== length || /[^.xXo]/.test(r.pattern) || !drumOf(r.stroke)))
    throw new Error('드럼 패턴을 확인해 주세요.');
  if (lead && levels.lead) {
    const inst = manifest.instruments.find(i => i.id === lead && i.kind !== 'perc');
    if (!inst) throw new Error('선율을 연주할 국악기를 골라 주세요.');
    const custom = state.melody.trim(), part = { instrument: lead, volume: levels.lead / 100, pan: .12 };
    if (custom) {
      const seq = parseMelody(custom), gap = chords.length * beats - seq.length;
      if (gap < -1e-6 || !seq.notes.length) throw new Error(`직접 쓴 가락은 한 코드 진행(${chords.length * beats}박) 안에 음이 있어야 합니다.`);
      part.melody = Array(repeat).fill(custom + (gap > 1e-6 ? ` R:${+gap.toFixed(6)}` : '')).join(' | ');
    } else part.notes = line(inst, chords, bars, beats, unit);
    parts.push(part);
  }
  if (levels.piano) parts.push({ instrument: 'piano', volume: levels.piano / 100, pan: -.16, chords: { symbols, style, beats, repeat } });
  if (['drums', 'alternate'].includes(rhythm) && levels.drums && rows.some(r => /[xXo]/.test(r.pattern))) {
    parts.push({ instrument: 'drums', volume: levels.drums / 100, beat: { rows: rows.map(r => ({ ...r })), repeat: bars, swing: unit === 4 ? swing / 100 : 0, unit } });
  }
  if (['janggu', 'alternate'].includes(rhythm) && jang && levels.jang) {
    if (!matchingJangdan(id).some(([key]) => key === jang)) throw new Error(`${beats}박에 맞는 장단을 고르세요.`);
    parts.push({ instrument: 'janggu', volume: levels.jang / 100, pan: .24, jangdan: { name: jang, repeat: bars } });
  }
  if (!parts.length) throw new Error('소리 낼 파트가 없습니다. 음량이나 드럼 패턴을 확인하세요.');
  if (bars > 200) throw new Error('코드 수와 반복 횟수를 줄여 200마디 안으로 맞춰 주세요.');
  return { title: `퓨전 · ${BEATS[id].name}`, bpm, sample_bank: bankOf(bank), rhythm, beats_per_line: beats, space, ...(expression && { expression }), parts };
}
