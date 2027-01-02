// 악보 해석기. 브라우저와 MCP 서버가 같은 코드를 쓴다.
import { breath, customary, ending, findCraft, gapOf, humanizer, MODES, nearest, ORN, phrase, stepUp, strokes, swayOf, takeOf, TECH } from './craft.js';
import { brightness, random, SPACES } from './dsp.js';
import { phrasing, seat } from './expression.js';
import { bankOf, chordNotes, drumNotes, drumOf, instrumentsOf, isHat, samplesOf } from './fusion.js';
import { perform } from './live.js';
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const YUL = ['황', '대', '태', '협', '고', '중', '유', '임', '이', '남', '무', '응']; // 황종 = E♭
export const REACH = 2; // 샘플 음역 바깥으로 허용하는 반음 수
export const LIMITS = { events: 4000, seconds: 600, segments: 8000 };

export const noteName = m => EN[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
export function yulName(m) {
  const o = Math.floor((m - 63) / 12);
  return (o < -1 ? '하배' : o === -1 ? '배' : o === 1 ? '청' : o > 1 ? '중청' : '') + YUL[(((m - 63) % 12) + 12) % 12];
}
// 정간보에 쓰는 한자 율명. 하배, 배, 본, 청, 중청
const HANJA = ['㣴㣕㣖㣣㣨㣡㣸㣩𢓡㣮㣳㣹', '僙㐲㑀俠㑬㑖𠐭㑣侇㑲㒇㒣', '黃大太夾姑仲蕤林夷南無應', '潢汏汰浹㴌㳞㶋淋洟湳潕㶐', '㶂𣴘㳲㴺㵈㴢㶙㵉㴣㵜㶃㶝'].map(x => [...x]);
export const yulHanja = m => HANJA[Math.max(0, Math.min(4, Math.floor((m - 63) / 12) + 2))][(((m - 63) % 12) + 12) % 12];
export function parsePitch(p) {
  if (typeof p === 'number' && Number.isFinite(p)) return p;
  const m = /^([A-Ga-g])([#b♯♭]?)(-?\d)$/.exec(String(p).trim());
  if (!m) throw new Error(`음이름을 읽을 수 없습니다: "${p}" (예: D4, F#4, Bb3 또는 MIDI 번호)`);
  return PC[m[1].toUpperCase()] + (/[#♯]/.test(m[2]) ? 1 : /[b♭]/.test(m[2]) ? -1 : 0) + (Number(m[3]) + 1) * 12;
}
export const rangeOf = i => {
  const s = i.samples.map(x => x.note);
  return [i.low ?? Math.min(...s) - REACH, i.high ?? Math.max(...s) + REACH]; // low, high: 거문고처럼 실제 악기 음역에 맞춰 조금 더 넓힌 경우
};
/** 바로 앞 음에서 끊김 없이 이어지는 음을 찾는다. run = 같은 음이 몇 번째 이어지는지. 화음은 잇지 않는다. */
const isCut = n => [...(n.craft ?? []), n.tech].some(x => x === 'cut' || x?.replace?.(/\s/g, '') === '끊어내기');
const rests = n => n.breath === true || !!n.craft?.includes('숨');
export const BREATH = 10; // 관악기가 한 숨에 이어 부는 시간(초). 이보다 길어지면 긴 음 끝에서 저절로 숨을 쉰다 (추정)
function chain(notes, lung, sec) {
  let since = 0; const at = n => n.at ?? 0, pitch = n => { try { return parsePitch(n.p); } catch { return NaN; } }, l = [...notes].sort((a, b) => at(a) - at(b)), out = new Map();
  l.forEach((n, i) => {
    const p = l[i - 1], s0 = since; since = sec(at(n)); if (!p || at(l[i - 2] ?? {}) === at(p) && i > 1 || at(p) === at(n) || (l[i + 1] && at(l[i + 1]) === at(n))) return;
    if (Math.abs(at(p) + (p.dur ?? 1) - at(n)) > 0.03) return;
    if (rests(p) || (lung && since - s0 > lung && since - sec(at(p)) >= 0.6)) { out.set(n, { prev: p, rest: true }); return; }
    since = s0; const from = pitch(p), same = from === pitch(n);
    if (Number.isFinite(from)) out.set(n, { prev: p, from, same, run: same ? (out.get(p)?.run ?? 0) + 1 : 0 });
  });
  return out;
}

// 장단. len = 한 장단의 소박 수, unit = 한 박의 소박 수, acc = 힘주어 치는 소박, groups = 박이 고르지 않을 때의 묶음, dae = 굵은 선을 긋는 박
// 타점: 국립국악원 e국악아카데미 장구 교재와 국악사전. 자료마다 가락이 조금씩 다르며, 여기서는 기본형을 골랐다.
// loose: 빠르기 수치를 자료에서 찾지 못해 어림잡은 것. 섞인박(엇모리, 칠채)은 소박 하나를 1박으로 센다.
const H = s => s.trim().split(/\s+/).map(x => { const [, p, n] = /^([\d.]+)(.+)$/.exec(x); return [Number(p), n]; });
export const JANGDAN = {
  jinyang: { name: '진양조', len: 72, unit: 3, bpm: 38, range: [30, 45], acc: [48], dae: 6, hits: H('0덩 12기덕 15덕 17더 18쿵 30기덕 33덕 35더 36쿵 48덕 54쿵 66기덕 69덕 71더') },
  jungmori: { name: '중모리', len: 24, unit: 2, bpm: 88, range: [72, 108], acc: [16], dae: 3, hits: H('0덩 4덕 6쿵 8덕 9.5더 10덕 11덕 12쿵 14쿵 16덕 18쿵 20덕 21.5더 22덕 23덕') },
  jungjungmori: { name: '중중모리', len: 12, unit: 3, bpm: 88, range: [80, 96], acc: [8], hits: H('0덩 2덕 3쿵 4덕 5덕 6쿵 7쿵 8덕 9쿵 11쿵') },
  gutgeori: { name: '굿거리', len: 12, unit: 3, bpm: 66, range: [60, 90], acc: [0, 8], hits: H('0덩 2기덕 3쿵 4더러러러 6쿵 8기덕 9쿵 10더러러러') },
  jajinmori: { name: '자진모리', len: 12, unit: 3, bpm: 104, range: [90, 144], acc: [8], hits: H('0덩 3쿵 6쿵 8덕 9쿵') },
  hwimori: { name: '휘모리', len: 8, unit: 2, bpm: 126, range: [116, 144], acc: [0], hits: H('0덩 2덕 3덕 4쿵 5덕 6쿵') },
  danmori: { name: '단모리', len: 8, unit: 2, bpm: 130, range: [116, 144], acc: [0], hits: H('0덩 2덩 4쿵 5덕 6쿵') },
  eonmori: { name: '엇모리', len: 10, unit: 1, bpm: 190, range: [180, 200], acc: [7], groups: [3, 2, 3, 2], hits: H('0덩 2쿵 3덕 5쿵 7덕 8쿵') },
  semachi: { name: '세마치', len: 9, unit: 3, bpm: 88, range: [80, 110], acc: [0], hits: H('0덩 3덩 5덕 6쿵 7덕') },
  dodeuri: { name: '도드리', len: 18, unit: 3, bpm: 50, loose: true, acc: [0], dae: 3, hits: H('0덩 6기덕 9쿵 12더러러러 15더') },
  taryeong: { name: '타령', len: 12, unit: 3, bpm: 42, range: [35, 45], acc: [0, 8], hits: H('0덩 3기덕 5덕 6쿵 8기덕 11더') },
  chwita: { name: '취타', len: 36, unit: 3, bpm: 64, range: [55, 72], acc: [0], dae: 4, hits: H('0덩 3덕 6덩 9덕 12덩 15더러러러 18쿵 21쿵 24덩 30더러러러 33덕') },
  dongsal: { name: '동살풀이', len: 8, unit: 2, bpm: 112, loose: true, acc: [0], hits: H('0덩 1덕 2덕 3덕 4쿵 5덕 6쿵 7쿵'), kkwaenggwari: H('0갱 1지 2갱 3지 5갱 6갱 7지'), jing: H('0징') },
  byeoldalgeori: { name: '별달거리', len: 16, unit: 2, bpm: 120, loose: true, acc: [0, 8], hits: H('0덩 2덩 4쿵 5덕 6쿵 8쿵 9덕 10쿵 11덕 12쿵 13덕 14쿵'), kkwaenggwari: H('0갱 2갱 4갱 5지 6갱 8갱 9지 10갱 11지 12갱 13지 14갱'), jing: H('0징 8징') },
  chilchae: { name: '칠채', len: 36, unit: 1, bpm: 330, loose: true, acc: [0], groups: [3, 2, 3, 2, 3, 3, 3, 2, 3, 2, 2, 3, 3, 2], hits: H('0덩 2더 3덩 5덩 7더 8덩 10덩 12더 13덩 15더 16덩 18더 19덩 21덩 23더 24덩 26덩 28덩 30더 31덩 33더 34덩') },
};
/** 장단을 박 단위로 나눈 것: 박마다 소박 수 */
export const beatsOf = j => j.groups ?? Array(j.len / j.unit).fill(j.unit);
export function findJangdan(n) {
  const k = Object.keys(JANGDAN).find(k => k === n || JANGDAN[k].name === n);
  if (!k) throw new Error(`모르는 장단입니다: "${n}". 가능: ${Object.entries(JANGDAN).map(([k, v]) => `${k}(${v.name})`).join(', ')}`);
  return JANGDAN[k];
}

// "D4:1.5 E4:0.5 R:1 G4+D5:2~ G4:2[꺾는음]" / "덩:1 기덕:0.5" -> 음 목록
export function parseMelody(text) {
  let at = 0; const out = [];
  for (const tok of String(text).replace(/\[[^\]]*\]/g, m => m.replace(/\s+/g, '')).split(/[\s|]+/).filter(Boolean)) {
    const m = /^([^:~[\]]+)(?::(\d*\.?\d+))?(~)?(?:\[([^\]]+)\])?(~)?$/.exec(tok);
    if (!m) throw new Error(`읽을 수 없는 표기입니다: "${tok}" (예: D4:1.5, G4:2~, G4:2[꺾는음])`);
    const dur = m[2] === undefined ? 1 : Number(m[2]);
    if (!(dur > 0)) throw new Error(`길이는 0보다 커야 합니다: "${tok}"`);
    const craft = m[4]?.split(/[,+/]/).filter(Boolean);
    if (!/^[Rr쉼]$/.test(m[1])) for (const p of m[1].split('+')) out.push({ at, dur, p, vibrato: m[3] || m[5] ? 0.6 : undefined, ...(craft && { craft }) });
    at += dur;
  }
  return { notes: out, length: at };
}

const num = (v, d, lo, hi, what) => {
  if (v === undefined || v === null) return d;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new Error(`${what}: ${lo}~${hi} 사이 숫자여야 합니다 (받은 값: ${v})`);
  return v;
};

/** 한배(빠르기)의 흐름. tempo = [{at, bpm, over}]: at박부터 bpm으로, over박에 걸쳐 서서히. [박, 초, 한 박의 초] 꺾은선을 만든다 */
export function clock(bpm, tempo = []) {
  const line = [[0, 0, 60 / bpm]], sec = b => secAt(line, b); let now = bpm, free = 0;
  if (!Array.isArray(tempo) || tempo.length > 200) throw new Error('tempo는 200개 이하의 목록이어야 합니다');
  [...tempo].sort((a, b) => a.at - b.at).forEach((t, i) => {
    const w = `tempo ${i + 1}번째`, start = num(t.at, undefined, 0, 1e5, `${w} at`), to = num(t.bpm, undefined, 20, 400, `${w} bpm`), over = num(t.over, 0, 0, 1e4, `${w} over`);
    if (start === undefined || to === undefined) throw new Error(`${w}: at과 bpm이 필요합니다`);
    // 연속된 소수 박의 덧셈 오차(예: 0.1 + 0.2)를 실제 겹침으로 보지 않는다.
    if (free - start > 4 * Number.EPSILON * Math.max(1, free)) throw new Error(`${w}: 앞의 빠르기 변화가 ${free}박까지 이어집니다`);
    const at = Math.max(start, free), n = over ? 24 : 0;
    for (let k = 0; k < n; k++) line.push([at + over * k / n, sec(at + over * k / n), 60 / (now + (to - now) * (k + 0.5) / n)]);
    line.push([at + over, sec(at + over), 60 / to]); now = to; free = at + over;
  });
  return line;
}
const seg = (line, v, k) => { let i = line.length - 1; while (i > 0 && line[i][k] > v) i--; return line[i]; };
export const secAt = (line, b) => { const [x, s, d] = seg(line, b, 0); return s + (b - x) * d; };
export const beatAt = (line, sec) => { const [x, s, d] = seg(line, sec, 1); return x + (sec - s) / d; };

/** 악보 -> 시간순 소리 이벤트. at/dur의 단위는 박. */
export function compile(score, manifest) {
  const bpm = num(score.bpm, 80, 20, 400, 'bpm'), line = clock(bpm, score.tempo ?? []), ev = [], said = new Map(), say = x => said.set(x, (said.get(x) ?? 0) + 1);
  // 쉼표를 포함한 악보 길이와 연주할 음 수는 녹음을 여러 도막으로 나누기 전에 센다.
  let count = 0, seconds = 0;
  const extend = beat => {
    seconds = Math.max(seconds, secAt(line, beat));
    if (seconds > LIMITS.seconds + 1e-8) throw new Error(`연주가 너무 깁니다: ${Math.round(seconds)}초 (최대 ${LIMITS.seconds}초)`);
  };
  const append = e => {
    if (ev.length >= LIMITS.segments) throw new Error(`녹음 도막이 너무 많습니다 (최대 ${LIMITS.segments}개)`);
    ev.push(e);
  };
  if (!Array.isArray(score.parts) || !score.parts.length) throw new Error('parts에 악기를 하나 이상 넣어야 합니다');
  if (score.space !== undefined && !SPACES[score.space]) throw new Error(`모르는 공간입니다: "${score.space}". 가능: ${Object.entries(SPACES).map(([k, v]) => `${k}(${v.name})`).join(', ')}`);
  let mode = null, tonic = 0;
  if (score.mode) {
    mode = Object.keys(MODES).find(k => k === score.mode || MODES[k].name.startsWith(score.mode));
    if (!mode) throw new Error(`모르는 음계입니다: "${score.mode}". 가능: ${Object.entries(MODES).map(([k, v]) => `${k}(${v.name})`).join(', ')}`);
    if (score.tonic === undefined) throw new Error('mode를 쓰려면 tonic에 본청 음이름을 적어야 합니다 (예: "D4")');
    tonic = Math.round(parsePitch(score.tonic));
  }
  const hand = humanizer(num(score.humanize, 0, 0, 1, 'humanize')), bar = num(score.beats_per_line, 0, 0, 24, 'beats_per_line');
  const expression = num(score.expression, 0, 0, 1, 'expression');
  const all = instrumentsOf(manifest), bank = bankOf(score.sample_bank), rhythm = score.rhythm ?? 'both';
  if (!['janggu', 'drums', 'alternate', 'both', 'none'].includes(rhythm)) throw new Error('rhythm은 janggu, drums, alternate, both, none 중에서 고르세요.');
  if (rhythm === 'alternate' && !Number.isInteger(bar)) throw new Error('교대할 때 beats_per_line은 정수여야 합니다.');
  // 실연: 음표로 잇지 않고 연주자가 통째로 친 가락을 박에 맞춰 놓는다.
  const sec = b => secAt(line, b), steady = (a, z) => !line.some(([b]) => b > a + 1e-6 && b < z - 1e-6);
  const live = (part, pi) => {
    const where = `${pi + 1}번째 파트(실연)`, vol = num(part.volume, 1, 0, 2, `${where} volume`), pan = num(part.pan, undefined, -1, 1, `${where} pan`), distance = num(part.distance, undefined, 0, 1, `${where} distance`);
    if (part.instrument !== undefined && part.instrument !== 'live') throw new Error(`${where}: live를 쓰는 파트의 instrument는 "live"로 적어 주세요`);
    if (['melody', 'notes', 'jangdan', 'beat', 'chords'].some(k => part[k])) throw new Error(`${where}: live는 melody, notes, jangdan과 다른 파트에 적어 주세요`);
    const items = [part.live].flat();
    if (!items.length) throw new Error(`${where}: live에 실연 이름을 하나 이상 적어 주세요`);
    items.forEach((item, i) => {
      const w = `${where} ${i + 1}번째 실연`, at = num(item?.at, 0, 0, 1e5, `${w} at`);
      if (!item?.name) throw new Error(`${w}: name이 필요합니다`);
      if (item.only !== undefined && (!Array.isArray(item.only) || !item.only.length)) throw new Error(`${w}: only에는 악기 이름을 목록으로 적어 주세요`);
      extend(at);
      let laid;
      try {
        laid = perform({ name: item.name, at, only: item.only, beats: num(item.beats, undefined, .25, 4000, 'beats'), from: num(item.from, 0, 0, 4000, 'from'), volume: num(item.volume, 1, 0, 2, 'volume') * vol }, sec, steady);
      } catch (x) { throw new Error(`${w}: ${x.message}`); }
      extend(at + laid.beats);
      if ((count += laid.events.filter(e => e.main).length) > LIMITS.events) throw new Error(`음이 너무 많습니다 (최대 ${LIMITS.events}개)`);
      if (Math.abs(laid.shift ?? 0) > .3) bent = { name: laid.x.name, by: laid.shift };
      for (const e of laid.events) {
        if (e.t < 0) { e.offset = (e.offset ?? 0) - e.t * e.rate; e.d += e.t; if (e.cut) e.cut += e.t; e.t = 0; } // 곡의 맨 처음에는 채를 드는 소리를 덜어 낸다
        if (pan !== undefined) { e.pan = pan; e.spread = false; }
        if (distance !== undefined) { const far = seat({ id: e.inst, kind: 'perc' }, distance, expression); e.gain *= far.gain; e.shelf += far.shelf; e.send = far.send; }
        append({ ...e, part: pi });
      }
    });
  };
  let bent = null;
  score.parts.forEach((part, pi) => {
    if (part.live || part.instrument === 'live') {
      if (!part.live) throw new Error(`${pi + 1}번째 파트: instrument가 "live"이면 live에 실연 이름을 적어 주세요. 예: { "name": "드렁갱이 1장", "beats": 64 }`);
      return live(part, pi);
    }
    const id = part.instrument === 'drum' ? 'drums' : part.instrument;
    const inst = all.find(i => i.id === id || i.name === id);
    if (!inst) throw new Error(`모르는 악기입니다: "${id}". 가능: ${all.map(i => `${i.id}(${i.name})`).join(', ')}`);
    const where = `${pi + 1}번째 파트(${inst.name})`, vol = num(part.volume, 1, 0, 2, `${where} volume`), pan = num(part.pan, 0, -1, 1, `${where} pan`);
    const distance = num(part.distance, undefined, 0, 1, `${where} distance`);
    const place = expression || distance !== undefined ? seat(inst, distance, expression) : null;
    const melody = part.melody ? parseMelody(part.melody) : { notes: [], length: 0 };
    const notes = melody.notes;
    let beats = melody.length;
    for (const n of part.notes ?? []) notes.push({ ...n, p: n.pitch ?? n.stroke });
    if (part.beat && inst.id !== 'drums') throw new Error(`${where}: beat는 드럼(drums)에만 쓸 수 있습니다`);
    if (part.chords && inst.id !== 'piano') throw new Error(`${where}: chords는 피아노(piano)에만 쓸 수 있습니다`);
    if (part.beat || part.chords) {
      const seq = part.beat ? drumNotes(part.beat, LIMITS.events, bank) : chordNotes(part.chords, LIMITS.events);
      notes.push(...seq.notes);
      beats = Math.max(beats, seq.length);
    }
    if (part.jangdan) {
      const j = part.jangdan.pattern ?? findJangdan(part.jangdan.name), hits = inst.id === 'janggu' ? j.hits : j[inst.id];
      if (!hits) throw new Error(`${where}: jangdan은 장구(janggu)에서 쓸 수 있습니다. 꽹과리는 동살풀이·별달거리, 징은 그 두 장단에서만 됩니다`);
      const rep = num(part.jangdan.repeat, 4, 1, 200, 'repeat'), start = num(part.jangdan.at, 0, 0, 1e5, 'at');
      beats = Math.max(beats, start + rep * j.len / j.unit);
      for (let r = 0; r < rep; r++) for (const [s, p] of hits) notes.push({ at: start + (r * j.len + s) / j.unit, dur: Math.min(1, (j.len - s) / j.unit), p, velocity: j.acc?.includes(s) ? 0.98 : 0.8, cell: s });
    }
    if (!notes.length) throw new Error(`${where}: melody, notes, jangdan, beat, chords 중 하나에 연주할 음이 필요합니다`);
    count += notes.length;
    if (count > LIMITS.events) throw new Error(`음이 너무 많습니다 (최대 ${LIMITS.events}개)`);
    extend(beats);
    const breaks = new Set(expression ? notes.filter(rests) : []);
    const [lo, hi] = inst.kind === 'perc' ? [] : rangeOf(inst), blown = inst.kind === 'wind' || inst.kind === 'bow', links = inst.kind === 'perc' || inst.fusion ? new Map() : chain(notes, inst.kind === 'wind' && BREATH, sec), yields = new Map(), r = random(1009 + pi * 31);
    for (const [n, k] of links) {
      if (k.rest) { links.delete(n); breaks.add(k.prev); } else k.cut = isCut(n);
      if (blown) yields.set(k.prev, k.rest ? { wind: 0.2, bow: 0.06 }[inst.kind] : gapOf(inst, k));
    }
    const plan = expression ? phrasing(notes, inst, expression, bar || 4, sec, breaks) : null;
    notes.forEach((n, ni) => {
      const w = `${where} ${ni + 1}번째 음`;
      if (n.p === undefined) throw new Error(`${w}: pitch 또는 stroke가 필요합니다`);
      const link = links.get(n), q = r(), soft = blown && link?.same && n.velocity === undefined ? (bar && (n.at ?? 0) % bar === 0 ? 0.97 : 0.84 + 0.1 * q) : 1; // 같은 음이 이어지면 센박이 아닌 쪽을 조금 여리게
      const vel = num(n.velocity, 0.8, 0, 1, `${w} velocity`) * soft, h = hand(), at = num(n.at, 0, 0, 1e5, `${w} at`), db = num(n.dur, 1, 0.01, 1e4, `${w} dur`);
      const cue = plan?.get(n), t0 = sec(at), d = sec(at + db) - t0 + (cue?.stretch ?? 0), beat = d / db;
      const emit = x => {
        if (place) {
          x.gain *= place.gain * (cue?.gain ?? 1);
          x.shelf += place.shelf + (cue?.shelf ?? 0);
          x.send = place.send;
          if (cue?.damp) x.damp = cue.damp;
        }
        append(x);
      };
      extend(at + db);
      const e = { b: at, db, t: Math.max(0, t0 + h.t + (cue?.dt ?? 0)), d, inst: inst.id, kind: inst.kind, part: pi, main: true, gain: vel * vol * h.k, pan, rate: 1, tone: brightness(vel), shelf: 0 };
      if (inst.fusion && (n.craft?.length || n.tech || n.orn || n.vibrato || n.breath || n.slide_from != null || n.vibrato_hz != null))
        throw new Error(`${w}: 국악기 주법은 피아노와 드럼에 적용할 수 없습니다`);
      if (inst.kind === 'perc') {
        if (inst.id === 'drums') {
          const s = drumOf(n.p, bank);
          emit({ ...e, file: s.file, label: s.name, len: s.dur, stroke: s.stroke, midi: s.note }); return;
        }
        const s = inst.samples.find(s => s.stroke === n.p || s.name === n.p);
        if (!s) throw new Error(`${w}: "${n.p}"는 없는 타법입니다. 가능: ${inst.samples.map(s => `${s.stroke}(${s.name})`).join(', ')}`);
        emit(Object.assign(e, { file: s.file, label: s.name, len: s.dur, rate: 2 ** (h.c / 12), ...(n.cell !== undefined && { cell: n.cell }) })); return;
      }
      const m = parsePitch(n.p); if (m < lo || m > hi) throw new Error(`${w}: ${n.p}는 음역(${noteName(lo)}~${noteName(hi)}) 밖입니다`);
      if (inst.kind === 'keys') {
        const [key] = play(inst, m, { d, vel, vol: vol * h.k, bank }).list;
        emit({ ...e, ...key }); return;
      }
      const c = {}; try { for (const x of [...(n.craft ?? []), n.tech, n.orn].filter(x => x && x !== '숨')) { const { say: why, ...k } = findCraft(x, inst); if (why) say(why); Object.assign(c, k); } } catch (x) { throw new Error(`${w}: ${x.message}`); }
      const own = mode && score.auto !== false ? customary(m, mode, tonic, d >= 0.45) : { vib: 0 }, orn = c.orn ?? own.orn, asked = num(n.vibrato, c.vibrato, 0, 1, `${w} vibrato`), up = mode ? stepUp(m, mode, tonic) : 2, still = Math.max(d * 0.6, d - (yields.get(n) ?? 0));
      if (n.vibrato_hz !== undefined) say('vibrato_hz: 떨림은 연주자가 직접 떤 녹음이라 빠르기를 바꾸지 않습니다'); if (n.slide_from) say('slide_from: 음높이를 계산으로 미끄러뜨리지 않습니다. 추성이나 꺾는음을 쓰세요');
      const depth = asked ?? (link?.same && link.run % 2 ? 0 : own.vib), x = play(inst, m, { d: still, vel, link: blown && (link || isCut(n)) ? { ...link, cut: isCut(n), r: q } : blown ? { r: q } : link, vol: vol * h.k, tech: c.tech, orn, up, beat, cents: h.c, depth, arc: cue?.arc }); // 같은 음이 이어지면 떨림을 걸러 넣는다
      for (const k of x.miss) if (k === ORN[c.orn]?.name || k === TECH[c.tech]?.name || (asked && k === '농현')) say(`${inst.name} ${k}: ${noteName(Math.round(m))} 가까이에는 녹음이 없어 생략했습니다`);
      if (x.notice) say(x.notice);
      for (const seg of x.list) emit({ ...e, ...seg, t: e.t + seg.at });
    });
  });
  if (bent && ev.some(e => e.kind !== 'perc' && e.kind !== 'live')) say(`${bent.name}: 빠르기에 맞추면서 음높이가 ${Math.abs(bent.by).toFixed(1)}반음 ${bent.by > 0 ? '올라' : '내려'}갔습니다. 다른 선율과 함께 쓸 때는 녹음한 빠르기에 가깝게 맞춰 주세요`);
  // 직접 입력한 음과 반복 반주에 같은 기준을 적용한다. 템포가 변해도 2마디 경계는 박으로 계산한다.
  if (rhythm !== 'both') {
    const period = 2 * (bar || 4);
    const selected = ev.filter(e => {
      if (e.kind === 'live' || (e.inst !== 'janggu' && e.inst !== 'drums')) return true;
      if (rhythm !== 'alternate') return e.inst === rhythm;
      const turn = Math.floor(e.b / period);
      if (e.inst !== (turn % 2 ? 'drums' : 'janggu')) return false;
      const boundary = secAt(line, (turn + 1) * period);
      // 손맛에 따른 앞당김과 끝의 감쇠도 해당 악기의 두 마디 안에 둔다.
      e.t = Math.max(e.t, secAt(line, turn * period));
      if (boundary < seconds - 1e-6) {
        if (e.t >= boundary) e.t = secAt(line, e.b);
        const left = boundary - e.t;
        e.fade = Math.min(.02, left);
        e.cut = left - e.fade;
      }
      return true;
    });
    if (!selected.length) throw new Error('선택한 리듬에 연주할 음이 없습니다.');
    ev.length = 0; ev.push(...selected);
  }
  ev.sort((a, b) => a.t - b.t);
  // 드럼 파트마다 열린 하이햇의 여운을 다음 페달·하이햇 타점에서 끊는다.
  const hats = new Map();
  for (const e of ev) if (e.inst === 'drums' && isHat(e.stroke)) {
    const prev = hats.get(e.part);
    if (prev?.stroke === 'open') prev.cut = Math.min(prev.cut ?? Infinity, e.t - prev.t);
    hats.set(e.part, e);
  }
  const strings = new Map(); for (const e of ev) if (e.kind === 'pluck') { const k = `${e.part}:${Math.round(e.midi)}`, was = strings.get(k); if (was && e.t > was.t) was.cut = Math.min(was.cut ?? Infinity, e.t - was.t); strings.set(k, e); } // 같은 줄을 다시 뜯으면 앞 소리는 그친다
  return { title: String(score.title ?? '무제').slice(0, 80), bpm, ...(line.length > 1 && { clock: line }), ...(mode && { mode, tonic }),
    ...(ev.some(e => e.kind === 'keys' || e.inst === 'drums') && { sample_bank: bank }),
    seconds, events: ev, space: score.space, group: bar || undefined, ...(said.size && { notice: [...said].map(([x, n]) => `${x} (${n}번)`) }) };
}

/** 한 음을 어느 녹음으로 어떻게 소리 낼지 정한다. 손으로 칠 때와 악보로 연주할 때가 같은 함수를 쓴다. 손으로 칠 때는 d가 없다.
 *  depth = 떨림 깊이 0~1. miss = 가까운 녹음이 없어 쓰지 못한 주법 이름 */
export function play(inst, midi, { d, vel = 0.8, vol = 1, tech = 'basic', orn, up = 2, beat, cents = 0, depth = 0, link = null, bank, arc }) {
  if (inst.kind === 'keys') {
    const s = samplesOf(inst, bank)[midi - inst.low];
    if (!Number.isInteger(midi) || !s) throw new Error('피아노는 A0~C8 또는 정수 21~108로 적어 주세요');
    return { list: [{ at: 0, main: true, midi, label: noteName(midi), file: s.file, len: s.dur,
      rate: 1, gain: vel * vol, tone: brightness(vel), shelf: 0, d }], miss: [] };
  }
  const [lo, hi] = rangeOf(inst), t = TECH[tech] ?? TECH.basic, blown = inst.kind !== 'pluck', miss = [], tone = brightness(vel);
  const ev = (s, m, x) => ({ at: 0, midi: m, main: false, label: noteName(Math.round(m)), file: s.file, len: s.dur, rate: 2 ** ((m - s.midi + cents) / 12), gain: vel * vol, tone, shelf: 0, ...x });
  if (depth && !swayOf(inst, depth, midi)) miss.push('농현'); if (ORN[orn]?.take && !takeOf(inst, orn, midi)) miss.push(ORN[orn].name);
  if (blown) {
    const parts = phrase(inst, midi, { d, link, depth, orn, up, lo, hi });
    const joined = parts.filter(x => !x.head).length > 1;
    const list = parts.map(({ s, midi: m, rise, offset, head, orn: o, ...x }) => {
      const join = head ? null : link?.more || (o && s.turn) || joined ? 'all' : d ? null : 'later';
      const env = breath({ ...x, rise, s, offset }, d, { r: link?.r, rate: 2 ** ((m - s.midi) / 12), join, arc });
      return { ...ev(s, m, x), ...(offset && { offset }), env,
        ...(x.main && { orn: orn && !miss.includes(ORN[orn].name) ? orn : undefined, tech: tech === 'basic' ? undefined : tech }),
        ...(!x.main && !head && { seg: true }), ...(x.d && { fade: x.fade }) };
    });
    return { miss, list };
  }
  const hits = strokes(inst, midi, tech, { lo, hi, beat: beat && d ? Math.min(beat, d * 0.45) : undefined }), main = hits.at(-1), own = ORN[orn]?.take ? takeOf(inst, orn, midi) : null, way = t.take ? takeOf(inst, t.take, midi) : null, sway = !own && !way ? swayOf(inst, depth, midi) : null;
  if (t.take && !way) miss.push(t.name);
  let s = own ?? way ?? sway?.[0] ?? nearest(inst.samples, midi); if (!own && !way && !sway && link?.run % 2) { const o = nearest(inst.samples.filter(x => x !== s), midi); if (Math.abs(o.midi - midi) <= 2.2) s = o; } // 같은 줄을 거듭 뜯을 때는 옆 줄의 녹음과 번갈아 써서 똑같은 소리가 되풀이되지 않게 한다
  const list = hits.filter(h => h.midi >= lo && h.midi <= hi && !h.main).map(h => ev(nearest(inst.samples, h.midi), h.midi, { at: h.at, gain: vel * vol * h.k, d }));
  let at = main.at; for (const [len, st] of ORN[orn]?.head?.(up) ?? []) { const m = midi + st; if (m < lo || m > hi) continue; list.push(ev(nearest(inst.samples, m), m, { at, gain: vel * vol * 0.8, d: len, cut: len })); at += len; }
  // 한 번 뜯은 소리에 두 녹음을 겹치지 않는다. 별도의 손놀림(싸랭 등)은 함께 쓸 수 있다.
  const skipped = t.take && (!!own || !way), from = !own && way && t.from ? way[t.from] : 0;
  const notice = own && way ? `${inst.name}: ${ORN[orn].name} 녹음을 사용해 함께 낼 수 없는 ${t.name} 주법은 생략했습니다` : undefined;
  list.push(ev(s, midi, { at, main: true, gain: vel * vol * (skipped ? 1 : main.k), d: d ? Math.max(0.05, d - at) : undefined, ...(from && { offset: from }), ...(sway && { sway: sway[1] }), orn: orn && !miss.includes(ORN[orn].name) ? orn : undefined, tech: tech === 'basic' || skipped ? undefined : tech }));
  return { list, miss, notice };
}

/** 손으로 치던 음을 추성이나 퇴성으로 끝맺는 소리. 가까운 녹음이 없으면 null */
export function closing(inst, midi, orn, vel) {
  const x = ending(inst, midi, orn); if (!x) return null;
  return [{ at: 0, midi, main: false, seg: true, label: noteName(Math.round(midi)), file: x.s.file, len: x.s.dur, rate: 2 ** ((midi - x.s.midi) / 12), gain: vel, tone: brightness(vel), shelf: 0, offset: x.offset, d: x.d, fade: 0.04, env: breath({ at: 0, d: x.d, rise: 0.05, s: x.s, offset: x.offset }, undefined, { join: 'all', rate: 2 ** ((midi - x.s.midi) / 12) }) }];
}

const available = e => Math.max(0, e.len - (e.offset ?? 0)) / (e.rate ?? 1);
/** 소리가 실제로 이어지는 시간과 끝맺음. 브라우저와 렌더러가 같은 규칙을 쓴다. */
export function tail(e) {
  if (e.kind === 'perc' || e.kind === 'live') return { hold: Math.min(available(e), e.cut ?? Infinity), fade: e.fade ?? 0.02 };
  if (e.kind === 'keys') return { hold: e.d, fade: 0.18 };
  if (e.kind === 'pluck') {
    const amount = e.damp ?? 0, hold = e.d + .5 - .43 * amount, fade = .9 - .68 * amount;
    return e.cut < hold ? { hold: Math.max(0.02, e.cut), fade: 0.05 } : { hold, fade: Math.min(fade, e.cut === undefined ? fade : e.cut - hold + 0.05) };
  }
  return { hold: e.d, fade: e.fade ?? 0.09 };
}

/** 악보의 마지막 쉼과 녹음의 여운이 겹치면 더 늦게 끝나는 쪽까지 재생한다. */
export function durationOf(piece, room = 'none') {
  const space = SPACES[piece.space ?? room];
  let end = 0;
  for (const e of piece.events) {
    const { hold, fade } = tail(e);
    end = Math.max(end, e.t + Math.min(available(e), hold + fade));
  }
  return Math.max(piece.seconds, end + space.sec + (space.pre ?? 0));
}

// 본조아리랑(전래 민요). 솔=D, 세마치 9/8을 3박으로 적음
const ARIRANG = 'D4:1.5 E4:.5 D4:.5 E4:.5 | G4:1.5 A4:.5 G4:.5 A4:.5 | B4:1 A4:.5 B4:.5 G4:.5 E4:.5 | D4:1.5[숨] E4:.5 D4:.5 E4:.5 | G4:1.5 A4:.5 G4:.5 A4:.5 | B4:.5 A4:.5 G4:.5 E4:.5 D4:.5 E4:.5 | G4:1.5 A4:.5 G4:1 | G4:3~[숨] | D5:2~ D5:1 | D5:1 B4:1 A4:1 | B4:1 A4:.5 B4:.5 G4:.5 E4:.5 | D4:1.5[숨] E4:.5 D4:.5 E4:.5 | G4:1.5 A4:.5 G4:.5 A4:.5 | B4:.5 A4:.5 G4:.5 E4:.5 D4:.5 E4:.5 | G4:1.5 A4:.5 G4:1 | G4:3~';
export function arirang(inst) {
  const [lo, hi] = rangeOf(inst);
  const n = parseMelody(ARIRANG).notes.map(x => ({ ...x, pitch: parsePitch(x.p) }));
  const a = Math.min(...n.map(x => x.pitch)), b = Math.max(...n.map(x => x.pitch));
  let s = null;
  for (let k = 0; k <= 36 && s === null; k++) for (const t of [k, -k]) if (a + t >= lo && b + t <= hi) { s = t; break; }
  if (s === null) throw new Error(`${inst.name}의 음역으로는 아리랑을 연주할 수 없습니다`);
  return { title: `아리랑 · ${inst.name}`, bpm: 88, parts: [
    { instrument: inst.id, notes: n.map(({ at, dur, pitch, vibrato, craft }) => ({ at, dur, pitch: pitch + s, vibrato, craft })) },
    { instrument: 'janggu', volume: 0.55, jangdan: { name: 'semachi', repeat: 16 } },
  ], beats_per_line: 3, mode: 'gyeong', tonic: 62 + s, humanize: 0.4 };
}
