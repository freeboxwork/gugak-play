// 주법과 시김새. 브라우저 연주, 악보 해석, WAV 저장이 모두 이 규칙을 쓴다.
//
// 떨림(농현, 요성)과 추성, 퇴성, 꺾는음, 전성, 연튕김, 자출은 연주자가 그렇게 연주한 녹음을 그대로 쓴다.
// 코드는 녹음을 고르고, 가까운 음으로 통째로 옮기고, 이어 붙이고, 크기와 밝기를 맞출 뿐이다. 음높이를 시간에 따라 움직이는 계산은 하지 않는다.
// 근거: 국립국악원 "창작을 위한 국악기 이해와 활용"(가야금·거문고·대금·피리·해금·아쟁 장), 국립국악원 국악사전.
// 자료에 길이(ms)가 없는 꾸밈은 (추정)이라고 적었다. 귀로 들어 보고 고쳐도 된다.
import { random } from './dsp.js';

export const nearest = (list, midi) => list.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
/** 떨림과 시김새 녹음을 옮겨 쓰는 한도(반음). 이보다 멀면 쓰지 않는다 */
export const NEAR = 3.6;
/** set = 'vib'(보통 떨림), 'deep'(깊은 떨림), 시김새나 주법 id. 이 음 가까이에 녹음이 없으면 null */
export const setOf = (inst, set) => inst[set] ?? inst.orn?.[set] ?? inst.tech?.[set] ?? [];
export function takeOf(inst, set, midi) { const l = setOf(inst, set); if (!l.length) return null; const s = nearest(l, midi); return Math.abs(s.midi - midi) <= NEAR ? s : null; }
/** 떨림 깊이 0~1 -> [녹음, 1(보통) 또는 2(깊은)] */
export function swayOf(inst, depth, midi) { if (!(depth > 0)) return null; const v = takeOf(inst, 'vib', midi), d = takeOf(inst, 'deep', midi); return depth > 0.6 ? (d ? [d, 2] : v && [v, 1]) : v ? [v, 1] : d && [d, 2]; }

// take = 연주자가 그렇게 연주한 녹음. 녹음이 있는 악기에서만 고를 수 있다
// head(u) = 본음 앞에 짧게 거치는 음들 [길이(초), 본음에서 반음]. 음마다 그 음의 녹음을 쓴다. u = 음계의 바로 윗음까지 반음 수
export const ORN = {
  chuseong: { name: '추성', about: '음을 밀어 올린다. 뜯는 악기는 뜯은 뒤 줄을 눌러 한 음쯤 올라가 머물고, 피리와 해금은 음 끝을 밀어 올린다', take: true },
  toeseong: { name: '퇴성', about: '음 끝을 흘려 내린다', take: true },
  jeonseong: { name: '전성', about: '뜯은 뒤 줄을 빠르게 굴렸다 돌아온다', take: true },
  kkeok: { name: '꺾는음', about: '위에서 급히 떨어진 뒤 잔잔히 떤다', take: true },
  apkkum: { name: '앞꾸밈', about: '윗음을 짧게 거쳐 들어온다', head: u => [[0.07, u]] },                                          // 길이 (추정)
  ingeo: { name: '잉어질', about: '활을 바꾸며 윗음을 낚아챈다', only: ['haegeum'], head: u => [[0.06, u]] },                      // 길이 (추정)
  tteoi: { name: '떠이어', about: '본음과 윗음을 짧게 내고 본음을 길게 낸다', only: ['daegeum', 'danso', 'sogeum'], head: u => [[0.085, 0], [0.08, u]] },
  seochim: { name: '서침', about: '3도 위를 짧고 세게 거친다', only: ['piri'], head: () => [[0.06, 3]] },
  ollideo: { name: '올리더름', about: '아래에서 두 번 딛고 올라온다', only: ['piri'], head: () => [[0.06, -5], [0.06, -3]] },
};
const GAYA = ['sanjo_gayageum', 'gayageum25'];
// 오른손, 술대, 김, 활. take = 쓰는 녹음, from = 녹음에서 시작할 자리. notes(m, ctx) = [앞뒤 간격(초), 음, 세기 배율]로 음마다 따로 뜯는다. 마지막이 본음
export const TECH = {
  basic: { name: '기본', about: '가야금은 뜯기, 거문고는 소점, 관악기와 활은 이어서 내기' },
  twing: { name: '튕기기', about: '손톱으로 튕겨 단단하게. 연튕김 녹음의 둘째 소리', only: GAYA, take: 'yeon', from: 'hit' },
  yeon: { name: '연튕김', about: '장지, 식지로 잇달아 튕긴다', only: GAYA, take: 'yeon' },
  jip: { name: '짚기', about: '장지와 엄지로 옥타브를 함께', only: GAYA, notes: (m, c) => [[0, c.low(m), 0.8], [0, m, 1]] },
  ssaraeng: { name: '싸랭', about: '가야금은 옥타브 아래를, 거문고는 문현을 먼저 스친다', only: [...GAYA, 'geomungo'], notes: (m, c) => c.inst.id === 'geomungo' ? [[0, 39, 1.05], [0.04, m, 0.9]] : [[0, c.low(m), 0.75], [0.07, m, 1]] },
  seulgi: { name: '슬기둥', about: '문현을 친 뒤 유현을 스쳐 대현을 울린다', only: ['geomungo'], notes: (m, c) => [[0, 39, 1], [c.beat ?? 0.32, m + 7, 0.5], [0.04, m, 1]] },
  jachul: { name: '자출', about: '왼손만으로 내는 여린 소리', only: ['geomungo'], take: 'jachul', gain: 0.5 },
  cut: { name: '끊어 내기', about: '음마다 혀를 치거나 활을 바꾼다. 짧은 음에는 스타카토 녹음을 쓴다', kinds: ['wind', 'bow'] },
};
// 예전 악보에 적힌 이름. 그렇게 연주한 녹음이 없어서 뺐다. 악보는 그대로 연주되고, 무엇으로 바꿨는지 알려 준다
const GONE = { puleo: { name: '풀어 떨기', as: '깊은 농현으로', vibrato: 0.8 }, daejeom: { name: '대점', as: '소점으로' }, tteul: { name: '뜰', as: '소점으로' } };
const fits = (x, i) => i.kind !== 'perc' && (!x.only || x.only.includes(i.id)) && (!x.kinds || x.kinds.includes(i.kind));
const has = (k, x, i) => fits(x, i) && (x.take !== true || !!i.orn?.[k]?.length);
export const techsOf = i => Object.entries(TECH).filter(([, x]) => fits(x, i));
export const ornsOf = i => Object.entries(ORN).filter(([k, x]) => has(k, x, i));
/** 이름이나 id로 찾는다. 그 악기에 없는 주법이면 이유를 알려 준다. say = 녹음이 없어 바꾼 것 */
export function findCraft(name, inst) {
  const is = (id, x) => id === name || x.name === name || x.name.replace(/\s/g, '') === name;
  for (const [table, key] of [[TECH, 'tech'], [ORN, 'orn']]) for (const [id, x] of Object.entries(table)) if (is(id, x)) {
    if (!fits(x, inst)) throw new Error(`${inst.name}에서는 "${x.name}"을(를) 쓸 수 없습니다. 가능: ${craftNames(inst)}`);
    return has(id, x, inst) ? { [key]: id } : { say: `${x.name}: ${inst.name}에는 이렇게 연주한 녹음이 없어 꾸밈 없이 냈습니다` };
  }
  for (const [id, x] of Object.entries(GONE)) if (is(id, x)) return { vibrato: x.vibrato, say: `${x.name}: 이렇게 연주한 녹음이 없어 ${x.as} 냈습니다` };
  throw new Error(`모르는 주법입니다: "${name}". ${inst.name}에서 가능: ${craftNames(inst)}`);
}
export const craftNames = i => [...techsOf(i).filter(([k]) => k !== 'basic'), ...ornsOf(i)].map(([, x]) => x.name).join(', ');

/** 꺾은선 [[초, 값], ...]에서 sec초의 값. 소리의 크기에 쓴다 */
export function lineAt(p, sec) {
  if (!p?.length) return 1; if (sec <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) if (sec < p[i][0]) { const [a, x] = p[i - 1], [b, y] = p[i]; return x + (y - x) * (sec - a) / (b - a); }
  return p.at(-1)[1];
}

// ---- 부는 악기와 켜는 악기: 한 음을 녹음 몇 도막으로 잇는다 --------------------------
// 녹음은 한 음마다 숨이나 활을 새로 시작한 것이라, 첫머리에는 음이 미끄러져 오르는 소리가 들어 있다(향피리는 한 음 넘게).
// 그래서 첫머리는 새로 시작하는 음에만 쓰고, 이어지는 음은 고르게 울리는 곳에서 매번 다른 자리를 골라 쓴다.
// skip = 첫머리에서 더 건너뛸 길이, rise = 새 음이 차오르는 시간, gap = 같은 음을 나눌 때 숨(활)이 얇아지는 시간, again = 다시 차오르는 시간. 모두 (추정)
const JOIN = { piri: { skip: 0.2, rise: 0.05, gap: 0.05, again: 0.075 }, wind: { skip: 0.06, rise: 0.05, gap: 0.045, again: 0.065 }, bow: { skip: 0.03, rise: 0.05, gap: 0.015, again: 0.045 } };
const joinOf = i => JOIN[i.id] ?? JOIN[i.kind], LAP = 0.1; // LAP = 두 녹음이 겹치며 넘어가는 시간. 앞 도막이 잦아드는 동안 다음 도막이 차오른다
/** 이 음을 위해 앞 음이 비켜 주는 시간(초) */
export const gapOf = (inst, link) => (link?.cut ? 0.07 : link?.same ? joinOf(inst)?.gap ?? 0 : 0);
const endOf = s => (s.turn ?? s.end ?? s.dur) - 0.02, onOf = s => s.on ?? 0.16;
const near = (list, midi) => { const l = [...(list ?? [])].sort((a, b) => Math.abs(a.midi - midi) - Math.abs(b.midi - midi)); return l.filter((s, i) => i < 2 && Math.abs(s.midi - midi) <= (i ? 2.2 : NEAR)); }; // 가까운 녹음 두 개까지
/** 곧은 소리로 쓸 수 있는 녹음들. 추성과 퇴성 녹음도 음이 움직이기 전까지는 곧은 소리다. 같은 음이 이어질 때 번갈아 쓴다 */
const plain = (inst, midi) => [nearest(inst.samples, midi), ...['chuseong', 'toeseong'].map(k => takeOf(inst, k, midi)).filter(s => s?.turn && endOf(s) - onOf(s) > 1)];
/** 한 음 -> 도막들 [{at, midi, s: 녹음, offset, d, rise, fade, main, sway}]. d가 없으면(손으로 연주) 마지막 도막은 손을 뗄 때까지 가고, room = 다음 녹음으로 넘어가야 할 때까지의 초. link.more = 오래 누른 음을 이어 가는 중.
 *  link = { from: 앞 음, same: 같은 음인지, run: 몇 번째 이어지는지, cut: 끊어 내기, r: 0~1 } */
export function phrase(inst, midi, { d, link, depth = 0, orn, up = 2, lo = -Infinity, hi = Infinity } = {}) {
  const j = joinOf(inst), r = link?.r ?? 0.5, turn = link?.run ?? 0, out = [], o = ORN[orn], put = (s, at, offset, d, rise, x) => out.push({ at, midi, s, offset: Math.max(0, offset), d, rise, ...x }), rate = s => 2 ** ((midi - s.midi) / 12);
  let at = 0, left = d, fresh = link?.from === undefined && !link?.cut, rise = link?.cut ? 0.014 : link?.same ? j.again : j.rise;
  if (o?.head) { // 앞에 거치는 음들. 저마다 그 음의 녹음에서 고르게 울리는 곳을 쓴다
    const h = o.head(up), k = d ? Math.min(1, d * 0.5 / h.reduce((a, x) => a + x[0], 0)) : 1;
    for (const [len, st] of h) { const m = midi + st, s = nearest(inst.samples, m); if (m < lo || m > hi) continue; put(s, at, onOf(s) + j.skip + 0.3 * r, len * k, 0.015, { midi: m, fade: 0.03, head: true }); at += len * k; }
    if (d) left -= at; if (out.length) { fresh = false; rise = 0.03; }
  }
  const first = out.length, pool = plain(inst, midi);
  /** 녹음을 offset부터 len초 동안. 녹음이 모자라면 다음 녹음의 고른 곳으로 넘어가 잇는다(활을 바꾸거나 숨을 고르는 자리) */
  const run = (list, t, offset, len, rise, back, x) => {
    for (let n = 0, s = list[0]; ; s = list[++n % list.length], offset = back(s, n), rise = LAP) {
      const k = rate(s), room = Math.max(0.3, (endOf(s) - offset) / k), top = s.tops?.findLast(c => c > offset + 0.5 * k && c < offset + (room - LAP / 2) * k), out = top ? (top - offset) / k - LAP / 2 : room - LAP; // 떨리는 중이면 물결의 꼭대기에서 넘어간다
      // 도막마다 최소 0.2초씩 전진한다. 짧은 녹음도 악보에서 요청한 길이까지 계속 잇는다.
      if (len === undefined || len <= room + 0.06) return put(s, t, offset, len, rise, { ...x, ...(len === undefined && { room: out }) });
      if (!Number.isFinite(len) || !(out > 0)) throw new Error('녹음 도막의 길이를 계산할 수 없습니다');
      put(s, t, offset, out, rise, { ...x, fade: LAP }); t += out; len -= out;
    }
  };
  const again = (s, n) => Math.min(onOf(s) + 0.15 + 0.5 * ((r * 7 + n * 0.37) % 1), Math.max(onOf(s), endOf(s) - 1));
  /** len초 동안 곧게, 또는 떨며 이어 낸다 */
  const hold = (t, len, x = {}) => {
    const v = len === undefined || len >= 0.28 ? swayOf(inst, depth, midi) : null;
    if (!v) {
      if (link?.cut && !first) { const c = len && len <= 0.34 && takeOf(inst, 'cut', midi); return c ? put(c, t, 0, len, 0.004, x) : run(pool, t, onOf(pool[0]) - 0.06, len, 0.014, again, x); }
      if (fresh) return run(pool, t, 0, len, 0, again, x);
      const l = pool.map((_, i) => pool[(i + turn) % pool.length]), s = l[0]; return run(l, t, Math.min(onOf(s) + j.skip + r * 0.9, Math.max(onOf(s), endOf(s) - (len ?? 3) * rate(s))), len, rise, again, x);
    }
    const two = near(v[1] === 2 ? inst.deep : inst.vib, midi), list = turn % 2 ? two.reverse() : two, s = list[0], k = rate(s), ripe = len ? Math.max(0.1, Math.min(0.7, len * 0.3)) : 0.45; // ripe = 떨림이 무르익을 때까지
    const wait = s.mid ? Math.max(0, ripe - (s.sway - onOf(s)) / k) : 0, back = (s, n) => { const l = (s.tops ?? []).filter(c => c < endOf(s) - 1 || c === s.tops[0]).slice(0, 3); return Math.max(onOf(s), (l[Math.floor(r * 7 + n) % l.length] ?? s.sway) - LAP / 2 * rate(s)); }; x = { ...x, sway: v[1] };
    if (link?.more) return run(list, t, back(s, 0), len, LAP, back, x);
    const into = a => Math.max(onOf(s), s.sway - (ripe - a) * k); // 음이 시작하고 a초 뒤에 이 녹음으로 들어갈 자리
    if (!fresh && wait < 0.12) return run(list, t, into(0), len, rise, back, x);
    if (fresh && !s.mid && into(0) <= onOf(s) + 0.05) return run(list, t, 0, len, 0, back, x);
    const p = pool[fresh ? 0 : turn % pool.length], a = Math.max(wait, fresh ? Math.min(0.24, (len ?? 1) * 0.3) : 0); put(p, t, fresh ? 0 : Math.min(onOf(p) + j.skip + r * 0.9, endOf(p) - 1), a, fresh ? 0 : rise, { ...x, fade: LAP }); // 음 머리는 곧은 녹음이 낸다
    run(list, t + a, into(a), len && len - a, LAP, back, x);
  };
  const own = o?.take ? takeOf(inst, orn, midi) : null, e = own?.turn && !d ? null : own;
  if (!e) hold(at, left);
  else if (!e.turn) { // 꺾는음처럼 음 전체가 시김새인 녹음은 첫머리부터 쓴다
    const room = (endOf(e) - 0.1) / rate(e); if (!left || left <= room + 0.1) put(e, at, 0, left, fresh ? 0 : 0.02, { orn, ...(!left && { room: room - LAP }) });
    else { put(e, at, 0, room - LAP, fresh ? 0 : 0.02, { orn, fade: LAP }); fresh = false; rise = LAP; hold(at + room - LAP, left - room + LAP); }
  } else { // 추성과 퇴성: 음 끝에 녹음의 끝을 맞춘다
    const k = rate(e), end = (e.end - e.turn) / k, body = left - end;
    if (body < 0.08) put(e, at, e.turn - Math.max(0.05, left * 0.3) * k, left, fresh ? 0.02 : rise, { orn });
    else {
      const room = (e.turn - onOf(e)) / k, lead = depth || body > room ? Math.min(room, 0.35, body) : body, a = body - lead;
      if (a > 0.12) { hold(at, a, { fade: LAP }); put(e, at + a, e.turn - lead * k, lead + end, LAP, { orn }); }
      else if (fresh && body > 0.3) { put(e, at, 0, 0.2, 0, { fade: LAP, orn }); put(e, at + 0.2, e.turn - (body - 0.2) * k, left - 0.2, LAP, { orn }); }
      else put(e, at, e.turn - body * k, left, fresh ? 0.03 : rise, { orn });
    }
  }
  const m = out[first]; m.main = true; if (d) m.span = left; if (!m.sway) { const s = out.find(x => x.sway); if (s) m.sway = s.sway; }
  return out;
}
/** 손을 뗄 때 음 끝에 붙이는 추성, 퇴성 */
export function ending(inst, midi, orn) { const s = ORN[orn]?.take && takeOf(inst, orn, midi); if (!s?.turn) return null; const k = 2 ** ((midi - s.midi) / 12); return { s, offset: s.turn - 0.06, d: (s.end - s.turn) / k + 0.05 }; }
/** 한 음의 세기가 차올랐다가 숨과 함께 조금 잦아드는 모양. 어디서 가장 커지는지는 음마다(r) 다르다 */
const swell = (d, r) => (d >= 0.4 ? [[0, 0.93], [d * (0.2 + 0.4 * r), 1], [d, 0.9 - 0.14 * r]] : [[0, 0.95]]);
/** 도막 하나의 크기 꺾은선. whole = 음 전체의 길이. 녹음 여러 개를 이은 음은 녹음마다 다른 크기 변화(lv)를 고르게 해서 이은 자리에서 튀지 않게 한다.
 *  join = 'all'(처음부터 고르게), 'later'(손으로 오래 누르는 음: 처음은 녹음 그대로 두고 차츰 고르게) */
export function breath({ at, d, rise, s, offset = 0, room }, whole, { r = 0.5, join, rate = 1, arc } = {}) {
  const long = d ?? (room && room + LAP), k = Math.min(rise ?? 0, (long ?? 1) * 0.5), part = t => (join === 'later' ? Math.min(1, Math.max(0, (t - 0.8) / 1.5)) : 1);
  let p = whole ? swell(whole, r) : [[0, 1]];
  if (arc && whole) {
    // 음마다 세기를 초기화하지 않고, 녹음 도막을 바꿔도 구절의 꺾은선을 계속 따라간다.
    const points = [[0, arc.start], [whole / 2, arc.middle], [whole, arc.end]];
    const times = new Set([...p.map(([t]) => t), whole / 2, whole]);
    p = [...times].sort((a, b) => a - b).map(t => [t, (1 - arc.amount) * lineAt(p, t) + arc.amount * lineAt(points, t)]);
  }
  const even = t => { if (!join || !s?.lv) return 1; const x = (offset + t * rate) / 0.2, i = Math.min(s.lv.length - 1, Math.floor(x)), a = s.lv[i], b = s.lv[Math.min(s.lv.length - 1, i + 1)]; return 10 ** (-(a + (b - a) * Math.min(1, x - i)) * 0.9 * part(t) / 20); }, v = t => lineAt(p, at + t) * even(t);
  if (!join && !whole) return k ? [[0, 0], [k, 1]] : [];
  const ts = new Set([...p.map(([t]) => t - at), ...(join ? [...Array(Math.ceil(long / 0.2))].map((_, i) => i * 0.2) : [])].filter(t => t > k + 0.01 && t < long - 0.01)); return [[0, k ? 0 : v(0)], ...(k ? [[k, v(k)]] : []), ...[...ts].sort((a, b) => a - b).map(t => [t, v(t)]), [long, v(long)]];
}
/** 주법에 따라 한 음을 여러 번의 손놀림으로 푼다: [{at, midi, k, main}] */
export function strokes(inst, midi, tech, { lo, hi, beat } = {}) {
  const t = TECH[tech]; if (!t?.notes) return [{ at: 0, midi, k: t?.gain ?? 1, main: true }];
  let at = 0; const c = { inst, beat, low: m => (m - 12 >= lo ? m - 12 : m + 12 <= hi ? m + 12 : m) }, l = t.notes(midi, c);
  return l.map(([gap, m, k], i) => ({ at: (at += gap), midi: m, k, main: i === l.length - 1 })).filter(n => n.main || n.midi !== midi);
}

// ---- 조와 토리 ------------------------------------------------------------
// steps = 본청에서 잰 반음, sway = 떠는 음과 깊이, orn = 시김새가 붙는 음, all = 긴 음이면 어디든 얕게 떤다
export const MODES = {
  pyeong: { name: '평조', steps: [0, 2, 5, 7, 9], sway: { 0: 0.35 }, about: '밝고 점잖다' },
  gyemyeon: { name: '계면조 (육자배기토리)', steps: [0, 2, 3, 5, 7, 10], sway: { 7: 0.85 }, orn: { 2: 'kkeok' }, about: '5도 아래 음을 굵게 떨고, 본청은 곧게 내고, 그 위에서 꺾는다' },
  gyeong: { name: '경토리', steps: [0, 2, 5, 7, 9], all: 0.3, about: '여러 음을 잘게 떨어 맑고 경쾌하다' },
  menari: { name: '메나리토리', steps: [0, 3, 5, 8, 10], sway: { 0: 0.5 }, orn: { 5: 'toeseong' }, about: '위에서 흘러내리는 가락' },
  susim: { name: '수심가토리', steps: [0, 2, 5, 7, 10], sway: { 7: 0.6 }, orn: { 10: 'toeseong' }, about: '5도 위를 떨고 맨 윗음을 흘린다' },
  all: { name: '열두 음 모두', steps: [...Array(12).keys()], about: '' },
};
const deg = (midi, tonic) => (((Math.round(midi) - tonic) % 12) + 12) % 12;
export const inMode = (midi, mode, tonic) => MODES[mode].steps.includes(deg(midi, tonic));
/** 음계에서 바로 윗음까지 반음 수 */
export function stepUp(midi, mode, tonic) { const s = MODES[mode]?.steps; if (!s || mode === 'all') return 2; for (let k = 1; k < 5; k++) if (s.includes(deg(midi + k, tonic))) return Math.max(2, k); return 2; }
/** 그 음계에서 이 음이 맡은 구실에 맞는 농현과 시김새. long = 긴 음인지 */
export function customary(midi, mode, tonic, long = true) { const m = MODES[mode], g = deg(midi, tonic); return { vib: m.sway?.[g] ?? (long ? m.all ?? 0 : 0), orn: m.orn?.[g] }; }

/** 사람 손처럼 아주 조금씩 다르게. 같은 악보는 늘 같은 결과가 나온다. */
export function humanizer(amount, seed = 7) { const r = random(seed), a = amount; return a ? () => ({ t: (r() - 0.5) * 0.022 * a, k: 1 + (r() - 0.5) * 0.24 * a, c: (r() - 0.5) * 0.12 * a }) : () => ({ t: 0, k: 1, c: 0 }); }
