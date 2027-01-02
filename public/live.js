// 실연: 한 음씩 잇지 않고, 연주자가 통째로 친 가락을 그대로 쓴다.
import { LEAD, PHRASES, SETS } from './live-bank.js';

export { PHRASES, SETS };
export const LIVE_CREDIT = '실연 가락: 국립국악원 국악기 디지털 음원(악구·확장), 공공누리 제1유형(출처표시). 자르고 음량·빠르기·음높이·음색을 가공함. https://www.gugak.go.kr/digitaleum/front/phrase/list.do';
export const STRETCH = 0.12; // 녹음한 빠르기에서 이만큼까지 바꿔 쓴다. 더 바꾸면 소리가 달라진다
const NAMES = { janggu: '장구', kkwaenggwari: '꽹과리', bara: '바라', jing: '징', buk: '북', soribuk: '소리북', taepyeongso: '태평소', ajaeng: '아쟁', sanjo_gayageum: '가야금', gueum: '구음', daegeum: '대금', piri: '피리', haegeum: '해금' };
export const playerName = id => NAMES[id] ?? id;
/** 여러 악기가 같은 민요를 함께 연주한 묶음인지. 나머지 묶음은 장단이다 */
export const isSong = set => set.kind === 'song';
export const playersOf = set => [...new Set(set.clips.map(c => c[0]))];
/** 이 장단 위에 얹기 좋은 가락 */
export const phrasesFor = set => PHRASES.filter(p => p.with.includes(set.id));
export const rangeOfLive = x => [Math.ceil(x.bpm / (1 + STRETCH)), Math.floor(x.bpm * (1 + STRETCH))];

const plain = s => String(s).replace(/\s/g, '');
export function findLive(name) {
  const hit = [...SETS, ...PHRASES].find(x => x.id === name || plain(x.name) === plain(name));
  if (!hit) throw new Error(`모르는 실연입니다: "${name}". 가능: ${[...SETS, ...PHRASES].map(x => x.name).join(', ')}`);
  return hit;
}
/** 녹음의 한 박이 악보의 몇 박인지. 악보 80과 녹음 160처럼 꼭 두 배인 빠르기도 맞춰 준다 */
function pace(x, bpm) {
  const fits = k => Math.max(bpm * k / x.bpm, x.bpm / bpm / k) <= 1 + STRETCH + 1e-9;
  const k = [1, 2, .5].find(fits);
  if (!k) { const [lo, hi] = rangeOfLive(x); throw new Error(`${x.name} 실연은 ${lo}~${hi} BPM에서 쓸 수 있습니다 (지금 ${Math.round(bpm)})`); }
  return k;
}

/** 실연을 소리 이벤트로 바꾼다. sec = 악보의 박을 초로 바꾸는 함수, steady(a, b) = 그 사이에 빠르기가 그대로인지.
 *  item = { name, at, beats, from, only, volume }. 첫 박보다 먼저 시작하는 이벤트는 t가 조금 작다(채를 드는 소리). */
export function perform(item, sec, steady = () => true) {
  const x = findLive(item.name), start = item.at ?? 0, out = [], vol = item.volume ?? 1;
  const tempo = b => 60 / (sec(b + 1) - sec(b));
  const lay = (who, clip, a, from, beats, rest, k) => { // a = 악보에서 시작할 박, from·beats = 녹음에서 쓸 곳(녹음의 박)
    const [file, dur, gain] = clip, unit = 60 / x.bpm, last = !rest;
    // 빠르기가 움직이는 동안에는 마디마다 나눠 따라간다. 이어지는 도막은 0.03초 겹쳐 넘어간다.
    const step = steady(a, a + beats / k) ? beats : Math.min(beats, x.bar ?? 4);
    for (let p = 0; p < beats - 1e-6; p += step) {
      const n = Math.min(step, beats - p), s = a + p / k, z = a + (p + n) / k, t = sec(s), rate = n * unit / (sec(z) - t);
      if (Math.max(rate, 1 / rate) > 1 + STRETCH + 1e-6) pace(x, tempo(s));
      const offset = (from + p) * unit, d = n * unit / rate, over = LEAD / rate, end = last && p + n >= beats - 1e-6, ring = (dur - offset) / rate;
      out.push({ b: s, db: n / k, t: t - over, d: end ? ring : d, inst: who, kind: 'live', who: playerName(who), label: x.name, main: !p, file, len: dur, rate, gain: gain * vol, pan: PAN[who] ?? 0, spread: true, tone: 18000, shelf: 0,
        ...(offset > 1e-6 && { offset, env: [[0, 0], [over, 1]] }), ...(!end && { cut: d, fade: over }) });
    }
  };
  if (!x.clips) {
    const clip = [x.file, x.dur, x.gain], from = item.from ?? 0;
    if (x.free) { // 박에 매이지 않는 가락은 녹음한 빠르기 그대로 흐른다
      const t = sec(start) - LEAD, d = item.beats ? Math.min(x.dur, sec(start + item.beats) - t) : x.dur, b = (d - LEAD) / (sec(start + 1) - sec(start));
      out.push({ b: start, db: b, t, d, inst: x.inst, kind: 'live', who: playerName(x.inst), label: x.name, main: true, file: x.file, len: x.dur, rate: 1, gain: x.gain * vol, pan: PAN[x.inst] ?? 0, spread: true, tone: 18000, shelf: 0, ...(d < x.dur && { cut: d - .2, fade: .2 }) });
      return { events: out, beats: b, x };
    }
    const k = pace(x, tempo(start)), all = x.beats - from, beats = Math.min(all, item.beats ? item.beats * k : all);
    if (!(beats > 0)) throw new Error(`${x.name}: from은 ${x.beats}박보다 작아야 합니다`);
    lay(x.inst, clip, start, from, beats, beats < all - 1e-6, k);
    return { events: out, beats: beats / k, x, shift: 12 * Math.log2(tempo(start) * k / x.bpm) };
  }
  const k = pace(x, tempo(start)), want = item.beats ? item.beats * k : x.beats, who = playersOf(x), only = item.only?.map(n => who.find(w => w === n || playerName(w) === n) ?? n);
  const wrong = only?.find(n => !who.includes(n));
  if (wrong) throw new Error(`${x.name}에는 ${wrong} 연주가 없습니다. 가능: ${who.map(w => `${w}(${playerName(w)})`).join(', ')}`);
  const from = (item.from ?? 0) % x.beats, until = from + want;
  for (let turn = 0; turn * x.beats < until - 1e-6; turn++) for (const [w, at, len, ...clip] of x.clips) {
    if (only && !only.includes(w)) continue;
    const a = turn * x.beats + at, lo = Math.max(a, from), hi = Math.min(a + len, until);
    if (hi - lo > 1e-6) lay(w, clip, start + (lo - from) / k, lo - a, hi - lo, a + len - hi > 1e-6, k);
  }
  return { events: out, beats: want / k, x, ...(x.key && { shift: 12 * Math.log2(tempo(start) * k / x.bpm) }) };
}

// ---- 무대: 악기마다 앉는 자리 --------------------------------------------------
// 가로 20 m, 깊이 14 m 마당. x는 왼쪽에서, y는 듣는 이 쪽에서 잰 거리. 배치와 반사음의 크기는 청취로 정했다.
const SEATS = {
  janggu: [8.6, 5.2], kkwaenggwari: [5.6, 7.2], jing: [11.4, 10.4], bara: [15.6, 9.2], buk: [13.4, 7.6], soribuk: [11.2, 5.6], jwago: [10.1, 9.4],
  sanjo_gayageum: [6.6, 4.4], gayageum25: [7.4, 5], geomungo: [13.4, 4.6], haegeum: [7.9, 6], ajaeng: [13, 4.8], daegeum: [7.2, 5.4], danso: [8.2, 5.6], sogeum: [6.4, 6.2], piri: [12.2, 6.4], taepyeongso: [11.1, 8.4],
  gueum: [9.9, 4.6], piano: [14.6, 6.6], drums: [10.4, 8.8],
};
const PAN = Object.fromEntries(Object.entries(SEATS).map(([k, [x]]) => [k, Math.round((x - 10) * 9) / 100]));
/** 이벤트가 울릴 무대 위 자리. 파트에 pan을 직접 적으면 좌우만 그쪽으로 옮긴다 */
export function seatOf(e) {
  const [x, y] = SEATS[e.inst] ?? [10, 7];
  return e.pan && !e.spread ? [10 + 7 * e.pan, y] : [x, y];
}
