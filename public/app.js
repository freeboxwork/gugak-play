import { Engine, Note } from './engine.js';
import { compile, arirang, beatsOf, closing, JANGDAN, parseMelody, play, rangeOf, yulHanja, yulName } from './score.js';
import { customary, inMode, MODES, ORN, ornsOf, setOf, stepUp, swayOf, techsOf } from './craft.js';
import { brightness, SPACES } from './dsp.js';
import { el, flat, Stage } from './stage.js';
import { Paper } from './paper.js';
import { GUIDE, HINT, MUNYANG } from './words.js';
import { DRUMS, PIANO, credits, instrumentsOf, isHat } from './fusion.js';
import { mountFusion } from './fusion-editor.js';
import { recording } from './recording.js';
import { findLive, isSong, perform, phrasesFor, playerName, playersOf, rangeOfLive, SETS as LIVE } from './live.js';
import { mountImport } from './import-editor.js';

const $ = s => document.querySelector(s), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const M = await fetch('instruments.json').then(r => r.json()), by = Object.fromEntries(instrumentsOf(M).map(i => [i.id, i]));
const TABS = [...M.instruments.filter(i => i.kind !== 'perc'), { id: 'perc', name: '타악기', kind: 'perc' }, PIANO, DRUMS];
const SONGS = [
  ['arirang', '아리랑'], ['paldo', '팔도 아리랑 · 민요 합주'], ['keunmadang', '큰 마당 · 실연 합주'], ['pachelbel', '파헬벨 캐논 · 국악 네 마당'],
  ['fusion-janggu', '별빛 마루 · 장구'], ['fusion-drums', '별빛 마루 · 드럼'], ['fusion', '별빛 마루 · 교대'],
  ['kkotbaram', '꽃바람 타고'], ['sanjo', '마루 끝 달빛'], ['sinmyeong', '신명'], ['hwanseung', '갈아타는 길'], ['hwanseung-short', '갈아타는 길 (8초)'],
];
// 내 컴퓨터에만 두는 곡. local-songs.json에 [["식별자", "제목"]]으로 적는다. 저장소와 공개 사이트에는 올리지 않는다
if (location.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(location.hostname))
  SONGS.splice(1, 0, ...await fetch('local-songs.json').then(r => r.ok ? r.json() : []).catch(() => []));
const bank = () => $('#bank').value;
const eng = new Engine(), stage = new Stage($('#stage'), () => eng.level()), paper = new Paper($('#jg'));
const KEEP = ['vel', 'vib', 'space', 'scale', 'tonic', 'jd', 'jvol'], saved = (() => { try { return JSON.parse(localStorage.gugak ?? '{}'); } catch { return {}; } })();
const S = { tech: {}, orn: {}, cur: TABS.find(t => t.id === saved.cur) ?? TABS[0], auto: !!saved.auto }; // 악기마다 고른 주법을 기억한다
let slots = [], taking = null, take = null, arranged = null, sheet = null, sid = null, playing = false;
const num = id => Number($(id).value), say = t => ($('#hint').textContent = t), options = (sel, list) => sel.replaceChildren(...list.map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; }));
function remember() { try { localStorage.gugak = JSON.stringify({ cur: S.cur.id, auto: S.auto, ...Object.fromEntries(KEEP.map(k => [k, $(`#${k}`).value])) }); } catch { /* 저장이 막힌 브라우저에서는 기억하지 않는다 */ } }

// ---- 한 음 내기 ------------------------------------------------------------
const again = { n: 0 }; // 방금 낸 음. 곧이어 내는 음이 똑같이 되풀이되지 않게 한다
const ringing = new Map(), mode = () => $('#scale').value, tonic = () => num('#tonic'), isBlown = i => i.kind === 'wind' || i.kind === 'bow', ready = l => eng.has(l.map(e => e.file));
let shaking = false, wheel = 0; const wish = () => Math.max(num('#vib'), shaking ? 0.5 : 0, wheel); // 지금 손이 정한 떨림: 도구 상, Shift, MIDI 휠 가운데 가장 깊은 것
const choice = (inst, midi) => S.orn[inst.id] ?? (S.auto ? customary(midi, mode(), tonic()).orn : undefined);
/** 도막들을 울리고, 녹음 중이면 적어 둔다 */
function ring(v, list, inst, at) {
  if (!v) v = Object.assign(new Note(eng, list, at), { log: [] }); else at = v.swap(list, list.fade ?? 0.1);
  if (taking) for (const e of list) { const n = { ...e, part: 0, pan: 0, on: at + e.at, t: at + e.at - taking.t0, d: e.d ?? null, bend: v.x ? [[0, v.x]] : [] }; taking.notes.push(n); v.log.push(n); if (n.main) v.first = n; }
  const last = list.at(-1); clearTimeout(v.more); if (last.room) v.more = setTimeout(() => { if (v.live && !v.cut && !v.done) reshape(v, v.depth, true); }, (at + last.at + last.room - 0.01 - eng.ctx.currentTime) * 1000); return v; // 오래 누르면 녹음이 끝나기 전에 다음 녹음으로 잇는다
}
/** 적어 둔 도막들을 at에서 끝낸다 */
function shut(v, at, fade) { for (const n of v.log) { if (n.on >= at && n.kind !== 'keys') { n.gain = 0; n.d = 0.02; } else if (n.d === null || n.on + n.d > at) { n.d = Math.max(0.02, at - n.on); if (n.kind === 'pluck') n.cut = n.d; else n.fade = fade; } } v.log = []; }
// 악기 전환 직후 친 첫 건반·패드도 파일이 준비되면 한 번 울린다.
let inputRound = 0;
function waitForSample(slot, opt) {
  const round = inputRound, takeAtPress = taking;
  const pending = { pending: true, inst: slot.inst };
  eng.load(slot.file).then(() => {
    if (round !== inputRound || !slot.el.isConnected || takeAtPress !== taking || !eng.ready) return;
    pending.voice = sound(slot, opt);
    if (pending.released) release(pending.voice);
  }).catch(lost);
  return pending;
}
/** 누른 자리에서 소리를 낸다. opt: vel(세기), edge(-1 안족 쪽 ~ 1 현침 쪽), from(이어 낼 앞 음) */
function sound(slot, opt = {}) {
  if (!eng.ready) { eng.unlock().then(gate); return null; }
  const inst = slot.inst, vel = clamp((opt.vel ?? 1) * num('#vel'), 0.05, 1), now = eng.ctx.currentTime, wob = k => (Math.random() - 0.5) * k, meta = { inst: inst.id, kind: inst.kind, pan: 0 }; let list, depth = 0, cents = 0;
  if (inst.kind === 'perc') {
    list = [{ ...meta, at: 0, main: true, file: slot.file, len: slot.len, label: slot.label, stroke: slot.stroke, midi: slot.midi,
      rate: inst.fusion ? 1 : 2 ** (wob(0.3) / 12), gain: inst.fusion ? vel : vel * (1 + wob(0.12)), tone: brightness(vel), shelf: 0 }];
  } else if (inst.kind === 'keys') list = play(inst, slot.midi, { vel, bank: bank() }).list;
  else {
    const tech = S.tech[inst.id] ?? 'basic', near = again.inst === inst && now - again.t < (inst.kind === 'pluck' ? 1.5 : 0.35); cents = wob(0.08); depth = Math.max(wish(), S.auto ? customary(slot.midi, mode(), tonic()).vib : 0);
    const from = opt.from?.midi ?? (near ? again.midi : undefined), run = near && again.midi === slot.midi ? again.n + 1 : 0, r = Math.random(), link = tech === 'cut' ? { cut: true, r } : from === undefined ? { r } : { from, same: from === slot.midi, run, r };
    const hit = play(inst, slot.midi, { vel, tech, orn: choice(inst, slot.midi), up: stepUp(slot.midi, mode(), tonic()), cents, depth, link });
    list = hit.list; if (hit.notice) say(hit.notice); Object.assign(again, { inst, midi: slot.midi, n: run, t: now });
    if (!ready(list)) { for (const e of list) eng.load(e.file).catch(lost); list = play(inst, slot.midi, { vel, cents }).list; } // 아직 못 받은 녹음이면 이번에는 곧은 소리로 낸다
  }
  if (inst.fusion && !ready(list)) return waitForSample(slot, opt);
  if (!ready(list)) { for (const e of list) eng.load(e.file).catch(lost); return null; }
  const v = ring(null, list.map(e => ({ ...e, ...meta, ...edge(opt.edge, e) })), inst, now); Object.assign(v, { inst, vel, edge: opt.edge, depth, cents, sway: list.find(e => e.sway)?.sway });
  if (inst.kind === 'pluck') { const k = `${inst.id}:${slot.row}`, was = ringing.get(k); if (was?.live) { was.stop(now, 0.05); shut(was, now, 0.05); } ringing.set(k, v); } // 한 줄은 한 소리만 낸다
  if (inst === DRUMS && isHat(slot.stroke)) {
    const prev = ringing.get('open');
    if (prev?.live) {
      prev.stop(now, .02);
      for (const n of prev.log) n.cut = Math.max(0, now - n.on);
    }
    if (slot.stroke === 'open') ringing.set('open', v); else ringing.delete('open');
  }
  slot.v = v; v.slot = slot; v.midi = slot.midi;
  stage.flash(slot, 3 + vel * 7, isBlown(inst) || inst === PIANO, opt.x); return v;
}
const edge = (x, e) => (x !== undefined && e.main ? { shelf: e.shelf + x * 5, tone: Math.min(18000, e.tone * 2 ** (x * 0.5)) } : {});
/** 울리는 음을 떠는 녹음으로, 또는 곧은 녹음으로 바꾼다. 뜯는 악기는 뜯은 지 지난 만큼 들어간 곳부터 잇는다 */
function reshape(v, depth, more) {
  const { inst, midi, vel, cents } = v, sway = swayOf(inst, depth, midi)?.[1]; if (!more && sway === v.sway) return;
  let list = play(inst, midi, { vel, depth, cents, link: isBlown(inst) ? { from: midi, same: true, run: (v.n = (v.n ?? 0) + 1), more: true, r: Math.random() } : null }).list.slice(-1);
  if (!ready(list)) { for (const e of list) eng.load(e.file).catch(lost); return; }
  const gone = (eng.ctx.currentTime - v.t0) * list[0].rate; if (!isBlown(inst) && gone > list[0].len - 0.3) return;
  list = list.map(e => ({ ...e, ...edge(v.edge, e), inst: inst.id, kind: inst.kind, main: false, seg: true, ...(!isBlown(inst) && { offset: gone, env: [[0, 0], [0.1, 1]] }) })); shut(v, eng.ctx.currentTime, 0.1); ring(v, list, inst); Object.assign(v, { depth, sway }); if (v.first && sway) v.first.sway = sway; // 정간보에 농현 표시
}
/** 연주자가 손으로 음을 밀거나 누른다 */
function bend(v, x) {
  if (!v?.live) return; const now = eng.ctx.currentTime, old = v.x; v.bend(x);
  for (const n of v.log) { const t = now - n.on, b = n.bend; if (t < 0) continue; if (t - (b.at(-1)?.[0] ?? -1) > 0.06) b.push([Math.max(0, t - 0.03), old]); b.push([t, x]); }
  if (v.slot) { v.slot.el.classList.toggle('bend', x !== 0); stage.strings?.press(v.slot.row, clamp(x / 2.5, -1, 1)); }
}
const pedals = new Set(), sustained = new Set();
function pedal(source, down) {
  if (down) pedals.add(source); else pedals.delete(source);
  $('#pedal')?.setAttribute('aria-pressed', String(!!pedals.size));
  if (!pedals.size) {
    for (const v of sustained) release(v);
    sustained.clear();
  }
}
function release(v) {
  if (v?.pending) { v.released = true; return release(v.voice); }
  if (!v || v.done) return; const i = v.inst, now = eng.ctx?.currentTime; if (v.x) bend(v, 0); clearTimeout(v.more); v.done = isBlown(i);
  if (i === PIANO) {
    if (v.slot?.v === v) stage.rest(v.slot);
    if (pedals.size) { sustained.add(v); return; }
    v.done = true; shut(v, now, .18); v.stop(now, .18); return;
  }
  if (!isBlown(i)) return;
  if (again.inst === i) again.t = now; const end = v.cut || !v.live ? null : closing(i, v.midi, choice(i, v.midi), v.vel), fade = v.cut ? 0.07 : 0.12; // 추성, 퇴성은 손을 뗄 때 음 끝에 붙인다
  shut(v, now, end ? 0.06 : fade); if (end && ready(end)) ring(v, Object.assign(end.map(e => ({ ...e, inst: i.id, kind: i.kind })), { fade: 0.06 }), i); else v.stop(undefined, fade);
  if (!v.cut && v.slot) stage.rest(v.slot);
}
const lost = () => say('음원을 불러오지 못했습니다. 새로고침해 주세요.');

// ---- 악기와 도구 그리기 ----------------------------------------------------
function draw() {
  const i = S.cur, simple = i.kind === 'perc' || i.fusion;
  slots = stage.show(i, { mode: mode(), tonic: tonic(), by, bank: bank(), onPedal: () => pedal('tap', !pedals.has('tap')) });
  $('#midibox').hidden = !!i.fusion || !navigator.requestMIDIAccess;
  say(HINT[i.id] ?? HINT[i.kind]); $('#nohand').hidden = !simple;
  for (const x of $('#p-hand').children) if (x.id !== 'nohand') x.hidden = simple;
  for (const x of ['#scale', '#tonic', '#vib']) $(x).disabled = !!i.fusion;
  if (simple) {
    $('#nohand').textContent = i === PIANO ? 'Z와 Q 줄로 두 옥타브를 칩니다. 페달을 누르거나 스페이스를 누른 채 연주하면 손을 떼도 여운이 남습니다.'
      : i === DRUMS ? '묶음을 바꾸면 패드에 적힌 글자키로 다른 타법을 칠 수 있습니다. 퓨전 탭에서 비트와 피아노 반주를 편집하세요.'
      : '타악기는 치는 자리로 타법을 고릅니다. 다른 악기를 고르면 주법과 시김새가 나옵니다.';
    return;
  }
  const first = { pluck: i.id === 'geomungo' ? '소점' : '뜯기', bow: '이어 켜기', wind: '이어 불기' }[i.kind], chips = (box, list, now, choose) => $(box).replaceChildren(...list.map(([id, name, about]) => {
    const b = el('button', '', name); b.type = 'button'; b.title = about; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', id === now); b.tabIndex = id === now ? 0 : -1;
    b.onclick = () => { choose(id); for (const c of b.parentNode.children) { c.setAttribute('aria-checked', c === b); c.tabIndex = c === b ? 0 : -1; } say(`${name}: ${about}`); remember(); }; return b;
  }));
  chips('#tech', techsOf(i).map(([id, x]) => [id, id === 'basic' ? first : x.name, x.about]), S.tech[i.id] ?? 'basic', id => { S.tech[i.id] = id; });
  chips('#orn', [['none', '없음', '곧게 낸다'], ['auto', '자동', `음계에 맞춰 떨고 꺾는다 (지금 ${MODES[mode()].name})`], ...ornsOf(i).map(([id, x]) => [id, x.name, x.about])], S.orn[i.id] ?? (S.auto ? 'auto' : 'none'), id => { S.auto = id === 'auto'; if (S.auto) S.orn = {}; else S.orn[i.id] = ORN[id] ? id : undefined; });
}
for (const g of ['#tech', '#orn']) $(g).addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const c = [...$(g).children], n = c[(c.indexOf(document.activeElement) + d + c.length) % c.length]; n.focus(); n.click(); });
function tabs() {
  $('#tabs').replaceChildren(...TABS.map(t => { const b = el('button'), n = /^(\d+)(.*)$/.exec(t.name); n ? b.append(el('b', '', n[1]), n[2]) : b.append(t.name); b.id = `tab-${t.id}`; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', t === S.cur); b.tabIndex = t === S.cur ? 0 : -1; b.onclick = e => { pick(t); if (!e.detail) $(`#tab-${t.id}`).focus(); }; return b; }));
}
$('#tabs').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); pick(TABS[(TABS.indexOf(S.cur) + d + TABS.length) % TABS.length]); $(`#tab-${S.cur.id}`).focus(); });
const VIEWS = ['hand', 'tone', 'jd', 'fusion', 'song', 'import'];
let importer, imported;
/** 도구 상에서 한 묶음만 펼친다 */
function view(v) {
  for (const k of VIEWS) {
    const on = k === v, b = $(`#v-${k}`);
    b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $(`#p-${k}`).hidden = !on;
  }
  if (v === 'import') importer.open();
}
for (const k of VIEWS) $(`#v-${k}`).onclick = () => view(k);
$('#views').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const k = VIEWS[(VIEWS.findIndex(k => $(`#v-${k}`) === document.activeElement) + d + VIEWS.length) % VIEWS.length]; view(k); $(`#v-${k}`).focus(); });
function pick(t) { hush(); S.cur = t; tabs(); draw(); preload(); remember(); }
/** 지금 악기의 녹음을 받는다. 곧은 소리를 먼저, 떨림과 시김새는 그다음에. 다른 악기의 녹음은 내려서 메모리를 아낀다 */
async function preload() {
  if (!eng.ctx) return;
  const i = S.cur, files = l => [...new Set(l.map(s => s.file))], all = l => Promise.all(files(l).map(f => eng.load(f)));
  eng.keep(files([...slots.filter(s => s.file), ...(i.fusion ? [] : i.samples ?? []), ...SETS.flatMap(k => setOf(i, k)), ...by.janggu.samples]));
  try {
    if (i.fusion) {
      const board = $('.sound-board');
      board.setAttribute('aria-busy', 'true');
      try { await all(slots.filter(s => s.key)); if (board.isConnected) await all(slots); }
      finally { board.removeAttribute('aria-busy'); }
      return;
    }
    if (i.kind === 'perc') return await all(slots);
    await all(i.samples); for (const k of SETS) { if (S.cur !== i) return; await all(setOf(i, k)); }
  } catch { lost(); }
}
const SETS = ['vib', 'chuseong', 'toeseong', 'kkeok', 'jeonseong', 'cut', 'yeon', 'jachul', 'deep'];

// ---- 손가락과 마우스 --------------------------------------------------------
const held = new Map(), hush = () => {
  inputRound++;
  pedals.clear(); pedal('tap', false);
  held.forEach(h => { release(h.v); h.s.el.classList.remove('down'); }); held.clear();
  midiOn.forEach(release); midiOn.clear();
};
const spot = e => { const n = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-i]'); return n && $('#stage').contains(n) ? slots[n.dataset.i] : null; };
const force = e => (e.pointerType !== 'mouse' && e.pressure > 0 && e.pressure < 1 && e.pressure !== 0.5 ? 0.55 + e.pressure * 0.7 : 1);
/** 줄 위 어디를 짚었나: 안족 왼쪽이면 left, 오른쪽이면 현침에 가까울수록 edge가 커진다 */
function where(e, s) { if (s.xb === undefined || s.fret !== undefined) return {}; const r = $('#stage').getBoundingClientRect(), x = (e.clientX - r.left) / r.width; return { x, left: x < s.xb - 0.012, edge: clamp((x - s.xb) / (0.92 - s.xb) * 2 - 1, -1, 1) }; }
$('#stage').addEventListener('pointerdown', e => {
  const s = spot(e); if (!s) return; e.preventDefault(); $('#stage').setPointerCapture(e.pointerId); const w = where(e, s), h = { s, x: e.clientX, y: e.clientY };
  if (w.left && s.v?.live) { h.v = s.v; h.press = true; bend(h.v, 0.9); } // 왼손: 울리는 줄의 안족 왼쪽을 누른다
  else { const mono = s.inst.kind === 'wind' && [...held.values()].find(o => o.v && o.s.inst === s.inst); if (mono) { mono.v.cut = true; release(mono.v); } h.v = sound(s, { vel: force(e), edge: w.edge, x: w.x, from: mono ? { midi: mono.s.midi } : undefined }); }
  held.set(e.pointerId, h);
});
$('#stage').addEventListener('pointermove', e => {
  const h = held.get(e.pointerId); if (!h || h.s.inst.kind === 'perc') return; const s = spot(e), kind = h.s.inst.kind, string = h.s.xb !== undefined;
  if (kind === 'keys') {
    if (s && s !== h.s) { release(h.v); h.s = s; h.v = sound(s, { vel: force(e) }); }
    return;
  }
  if (h.press) return bend(h.v, clamp(0.9 + (e.clientY - h.y) / 22, 0, 5)); // 깊이 누를수록 높아진다. 흔들면 농현
  if (s && s !== h.s && (!string || s.row !== h.s.row)) { const from = kind === 'pluck' ? undefined : { midi: h.s.midi }; if (h.v && from) h.v.cut = true; release(h.v); if (from) stage.rest(h.s); Object.assign(h, { s, x: e.clientX, y: e.clientY, v: sound(s, { vel: force(e), ...where(e, s), from }) }); return; }
  const d = string ? (e.clientX - h.x) / 50 : (h.y - e.clientY) / 50, b = Math.abs(d) < 0.15 ? 0 : clamp(d, string && kind === 'pluck' ? 0 : -3, 4); if (b !== (h.v?.x ?? 0)) bend(h.v, b);
});
for (const t of ['pointerup', 'pointercancel']) $('#stage').addEventListener(t, e => { const h = held.get(e.pointerId); if (!h) return; held.delete(e.pointerId); if (h.press) bend(h.v, 0); else release(h.v); });
$('#stage').addEventListener('contextmenu', e => e.preventDefault());
$('#stage').addEventListener('click', e => {
  if (e.detail) return;
  const n = e.target.closest('[data-i]'); if (!n) return;
  const v = sound(slots[n.dataset.i]); if (v?.inst === PIANO) setTimeout(() => release(v), 500);
});

// ---- 키보드: 글자 = 음, Shift = 농현, 위아래 화살표 = 밀어 올리기와 흘리기 ----------
let last = null; const midiOn = new Map();
// 마우스로 녹음 단추를 누른 직후에도 스페이스로 페달을 밟을 수 있어야 한다.
let navigating = false;
addEventListener('pointerdown', () => { navigating = false; }, true);
const recent = () => [...held.values()].map(h => h.v).concat([...midiOn.values()], last).filter(v => v?.live && !v.done && !v.inst.fusion && v.inst.kind !== 'perc');
function shake() { for (const v of new Set(recent())) reshape(v, Math.max(wish(), S.auto ? customary(v.midi, mode(), tonic()).vib : 0)); }
addEventListener('keydown', e => {
  if (e.key === 'Tab') navigating = true;
  if (e.ctrlKey || e.metaKey || e.altKey || $('#guide').open || e.target.closest?.('input:not([type=range]):not([type=checkbox]),select,textarea,#jg,#p-import')) return;
  if (e.code === 'Space' && S.cur === PIANO && !e.target.closest?.('input') && !(navigating && e.target.closest?.('button'))) {
    e.preventDefault(); pedal('space', true); return;
  }
  if (e.key === 'Shift') { if (!e.repeat) { shaking = true; shake(); } return; }
  if ((e.code === 'ArrowUp' || e.code === 'ArrowDown') && recent().length && !e.target.closest?.('input')) { e.preventDefault(); if (!e.repeat) for (const v of new Set(recent())) bend(v, e.code === 'ArrowUp' ? 2 : S.cur.kind === 'pluck' ? 0 : -2); return; }
  if (e.repeat || (e.code === 'Space' && e.target.closest?.('button,input'))) return;
  const s = slots.find(s => s.key === e.code); if (!s) return; e.preventDefault(); navigating = false;
  const mono = s.inst.kind === 'wind' || s.inst.id === 'haegeum' ? [...held].find(([, h]) => h.v && h.s.inst === s.inst) : null; if (mono) { mono[1].v.cut = true; release(mono[1].v); stage.rest(mono[1].s); mono[1].v = null; }
  const v = sound(s, { from: mono ? { midi: mono[1].s.midi } : undefined }); held.set(e.code, { s, v }); last = v; s.el.classList.add('down');
});
addEventListener('keyup', e => {
  if (e.code === 'Space' && pedals.has('space')) pedal('space', false);
  if (e.key === 'Shift') { shaking = false; return shake(); } if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { for (const v of new Set(recent())) if (v.x) bend(v, 0); return; }
  const h = held.get(e.code); if (h) { release(h.v); held.delete(e.code); h.s.el.classList.remove('down'); }
});
addEventListener('blur', () => { hush(); shaking = false; shake(); });

// ---- MIDI 건반 --------------------------------------------------------------
if (!navigator.requestMIDIAccess) $('#midibox').hidden = true;
$('#midi').onclick = async () => {
  $('#guide').close();
  try {
    if (!(await eng.unlock())) return; gate(); const a = await navigator.requestMIDIAccess(), notes = midiOn;
    const on = m => {
      if (S.cur.fusion) return; // 기존 국악기에서만 외부 건반을 받는다.
      const [st, k, x] = m.data, c = st & 0xf0;
      if (c === 0x90 && x) {
        const s = S.cur.kind === 'perc' ? slots[(k - 36 + 110) % slots.length] : { ...stage.nearestTo(S.cur, k), inst: S.cur, midi: k };
        const r = S.cur.kind !== 'perc' && rangeOf(S.cur);
        if (r && (k < r[0] || k > r[1])) return say(`${S.cur.name}의 음역은 ${flat(r[0])}~${flat(r[1])}입니다.`);
        release(notes.get(k)); notes.set(k, sound(s, { vel: 0.35 + x / 127 * 0.9 })); last = notes.get(k);
      } else if (c === 0x80 || c === 0x90) { release(notes.get(k)); notes.delete(k); }
      else if (c === 0xe0) notes.forEach(v => bend(v, ((x << 7 | k) - 8192) / 4096));
      else if (c === 0xb0 && k === 1) { wheel = x > 76 ? 1 : x > 6 ? 0.5 : 0; shake(); }
    };
    const bind = () => { let n = []; for (const i of a.inputs.values()) { i.onmidimessage = on; n.push(i.name); } $('#midi').textContent = n.length ? 'MIDI 연결됨' : 'MIDI 기다리는 중'; $('#midi').classList.toggle('on', !!n.length); say(n.length ? `${n.join(', ')}에 연결했습니다. 휠로 농현과 꺾기를 할 수 있습니다.` : 'MIDI 건반을 꽂으면 바로 연결됩니다.'); };
    a.onstatechange = bind; bind();
  } catch { say('MIDI 사용이 허용되지 않았습니다. 주소창 옆 사이트 설정에서 바꿀 수 있습니다.'); }
};

// ---- 장단 짜기 --------------------------------------------------------------
const ORDER = ['', '덩', '쿵', '덕', '기덕', '더러러러', '더']; let jang = null, marks = [];
function loadJangdan() {
  const id = $('#jd').value, live = id.startsWith('live:') && findLive(id.slice(5)), j = live || JANGDAN[id];
  jang = live ? { name: live.name, live, len: live.bar, unit: 1, hits: [] } : { ...j, hits: j.hits.map(h => [...h]) };
  [jang.low, jang.high] = live ? [live, ...phrasesFor(live).filter(p => !p.free)].map(rangeOfLive).reduce((a, b) => [Math.max(a[0], b[0]), Math.min(a[1], b[1])]) : [20, 400];
  Object.assign($('#bpm'), { min: jang.low, max: jang.high, value: Math.round(j.bpm) }); $('#jreset').hidden = true;
  Object.assign(band, { at: 0, rest: new Set(), cue: [] });
  live ? drawBand() : drawGrid(); beatLabel();
}
// ---- 함께 친 실연: 연주자들이 통째로 친 녹음을 한 마디씩 이어 튼다 ----------------------
const band = { at: 0, rest: new Set(), cue: [], yard: null }; // at = 다음에 틀 박, rest = 쉬는 악기, cue = 다음 마디에 얹을 가락, yard = 실연을 고르기 전의 울림
const sources = x => [...new Set(x.clips ? x.clips.map(c => c[3]) : [x.file])];
function drawBand() {
  const set = jang.live, row = (title, list, press) => {
    const box = el('div', 'chips'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', title);
    box.append(...list.map(([id, name, on]) => { const b = el('button', '', name); b.type = 'button'; b.dataset.id = id; if (on !== undefined) b.setAttribute('aria-pressed', on); b.onclick = () => press(id, b); return b; }));
    return [el('h2', '', title), box];
  };
  const ticks = el('div', 'line ticks'); marks = Array.from({ length: jang.len }, () => el('i')); ticks.append(...marks); ticks.setAttribute('aria-hidden', 'true');
  const box = el('div', 'band'), songs = phrasesFor(set);
  box.append(...row(isSong(set) ? '함께 연주하는 악기' : '함께 치는 악기', playersOf(set).map(p => [p, playerName(p), true]), (p, b) => {
    const off = !band.rest.has(p); if (off) band.rest.add(p); else band.rest.delete(p); b.setAttribute('aria-pressed', !off);
    say(`${playerName(p)}: 다음 마디부터 ${off ? '쉽니다' : isSong(set) ? '다시 연주합니다' : '다시 칩니다'}.`);
  }));
  if (songs.length) { // 이름이 같은 가락은 한 번만 적고 번호 단추로 고른다
    const [head, list] = row('얹을 가락', songs.map(p => [p.id, p.name]), (id, b) => cuePhrase(findLive(id), b).catch(fail)), groups = new Map();
    for (const b of [...list.children]) { const [, name, no] = b.textContent.match(/^(.*) (\d+)$/); if (!groups.has(name)) groups.set(name, el('span', 'tunes', name)); b.setAttribute('aria-label', b.textContent); b.textContent = no; groups.get(name).append(b); }
    list.append(...groups.values()); box.append(head, list);
  }
  $('#grid').replaceChildren(ticks, box);
}
async function cuePhrase(p, b) {
  if (!eng.ready && !(await eng.unlock())) return; gate();
  const old = band.cue.findIndex(x => x.p === p); if (old >= 0) { band.cue.splice(old, 1); b.classList.remove('wait'); return; }
  band.cue.push({ p, b }); b.classList.add('wait'); say(`${p.name}: 다음 마디 첫 박에 들어갑니다.`);
  eng.runs.get('jd')?.files.add(p.file); eng.load(p.file).catch(lost);
  if (!eng.runs.has('jd')) await beatOn();
}
/** 다음 한 마디. 받지 못한 녹음은 기다리지 않고 그다음 마디에서 들어온다 */
function bandPiece() {
  const set = jang.live, b = bpm(), sec = x => x * 60 / b, only = playersOf(set).filter(p => !band.rest.has(p)), events = only.length ? perform({ name: set.id, from: band.at, beats: set.bar, only }, sec).events : [];
  band.cue = band.cue.filter(c => {
    if (eng.runs.has('jd') && !eng.has([c.p.file])) return true;
    events.push(...perform({ name: c.p.id }, sec).events.map(e => ({ ...e, button: c.b }))); return false;
  });
  band.at = (band.at + set.bar) % set.beats;
  return { title: set.name, bpm: b, cycle: sec(set.bar), events: events.sort((x, y) => x.t - y.t) };
}
/** 얹은 가락이 울리는 동안 단추를 켠다 */
function sing(e) { const b = e.button; if (!b) return; b.classList.remove('wait'); b.classList.add('now'); clearTimeout(b.off); b.off = setTimeout(() => b.classList.remove('now'), e.d * 1000); }
/** 실연은 무대 울림에서 제맛이 난다. 처음 고를 때 바꿔 주고, 장단으로 돌아오면 되돌린다 */
function yard(live) {
  const set = id => { $('#space').value = id; eng.space(id); };
  if (live && $('#space').value !== 'stage') { band.yard = $('#space').value; set('stage'); }
  else if (!live && band.yard) { if ($('#space').value === 'stage') set(band.yard); band.yard = null; }
}
function drawGrid() {
  marks = []; const long = jang.len / jang.unit > 14, rows = [], beats = beatsOf(jang); let p = 0; // 진양조처럼 긴 장단은 각마다 줄을 바꾼다
  beats.forEach((n, b) => {
    if (!b || (long && b % jang.dae === 0)) rows.push(el('div', 'line')); const box = el('div', `beat${b && jang.dae && b % jang.dae === 0 ? ' dae' : ''}`); box.style.flexGrow = n;
    for (let k = 0; k < n; k++, p++) { const c = el('button'); c.type = 'button'; cell(c, p); c.onclick = (at => () => { const now = jang.hits.find(h => Math.floor(h[0]) === at)?.[1] ?? '', next = ORDER[(ORDER.indexOf(now) + 1) % ORDER.length]; jang.hits = jang.hits.filter(h => Math.floor(h[0]) !== at); if (next) jang.hits.push([at, next]); jang.hits.sort((a, b) => a[0] - b[0]); cell(c, at); $('#jreset').hidden = false; preview(next); swap(); })(p); marks[p] = c; box.append(c); }
    rows.at(-1).append(box);
  }); $('#grid').replaceChildren(...rows);
}
function cell(c, at) { const h = jang.hits.filter(h => Math.floor(h[0]) === at), t = h.map(x => x[1]).join(''); c.textContent = t; c.className = `${h.length ? 'set' : ''}${t.length > 1 ? ' long' : ''}`; c.setAttribute('aria-label', `${at + 1}번째 소박 ${t || '비어 있음'}`); }
function preview(name) { if (!name || eng.runs.has('jd') || $('#jplay').disabled || !eng.ready) return; const s = by.janggu.samples.find(s => s.name === name); eng.load(s.file).then(() => eng.voice({ file: s.file, gain: 0.7, tone: 2e4 })); }
const loopPiece = () => { if (jang.live) return bandPiece(); const u = jang.unit, one = compile({ title: jang.name, bpm: bpm(), humanize: 0.5, parts: [{ instrument: 'janggu', jangdan: { pattern: jang, repeat: 1 } }, ...['kkwaenggwari', 'jing'].filter(k => jang[k]).map(k => ({ instrument: k, volume: k === 'jing' ? 0.5 : 0.4, jangdan: { pattern: jang, repeat: 1 } }))].filter(p => p.instrument !== 'janggu' || jang.hits.length) }, M); return { ...one, cycle: jang.len / u * 60 / bpm() }; };
const bpm = () => clamp(Math.round(num('#bpm')) || 80, jang.low, jang.high);
function swap() { const r = eng.runs.get('jd'); if (!r || jang.live) return; if (!jang.hits.length) return beatOff(); r.next = loopPiece(); }
const beatLabel = () => { const on = eng.runs.has('jd'); $('#jplay').textContent = `${jang.name} ${on ? '멈춤' : jang.live && isSong(jang.live) ? '연주' : '치기'}`; $('#jplay').classList.toggle('on', on); };
const mark = i => { marks.forEach((m, k) => m.classList.toggle('now', k === i)); };
async function beatOn() {
  if (!eng.ready && !(await eng.unlock())) return; gate();
  if (!jang.live && !jang.hits.length) return say('장단이 비어 있습니다. 장단 칸을 눌러 장구 소리를 넣어 주세요.');
  // 다음 장단에 어떤 타법으로 바꿔도 바로 소리가 나도록 여섯 가지를 다 받는다.
  const live = jang.live; band.at = 0;
  const ok = eng.play(loopPiece(), { slot: 'jd', loop: true, volume: num('#jvol'), ...(live ? { onNote: sing, turn: bandPiece } : { onNote: light, preload: by.janggu.samples.map(s => s.file) }) });
  beatLabel(); try { if (await ok) { follow(); if (live) for (const f of sources(live)) { eng.runs.get('jd')?.files.add(f); eng.load(f).catch(lost); } } } finally { beatLabel(); }
}
function beatOff() { eng.stop('jd'); beatLabel(); mark(-1); band.cue = []; for (const b of document.querySelectorAll('.band button')) { clearTimeout(b.off); b.classList.remove('wait', 'now'); } }
$('#jplay').onclick = () => (eng.runs.has('jd') ? beatOff() : beatOn().catch(fail));
$('#jd').onchange = () => { const on = eng.runs.has('jd'); beatOff(); loadJangdan(); yard(jang.live); if (jang.live) say(`${jang.live.about}. ${phrasesFor(jang.live).length ? '악기를 빼거나 가락을 얹어 보세요' : '악기를 하나씩 빼며 들어 보세요'}.`); remember(); if (on) beatOn().catch(fail); };
$('#jreset').onclick = () => { loadJangdan(); swap(); };
$('#bpm').onchange = () => { $('#bpm').value = bpm(); swap(); };
$('#jvol').oninput = () => { const r = eng.runs.get('jd'); if (r) r.volume = num('#jvol'); remember(); };

// ---- 곡, 정간보, 녹음 --------------------------------------------------------
function light(e) {
  if (e.main === false || e.kind === 'live') return;
  const i = by[e.inst];
  if (!i || (i.kind === 'perc' && !i.fusion ? S.cur.id !== 'perc' : S.cur !== i)) return;
  const s = stage.nearestTo(i, e.midi, e.file); if (!s) return;
  const long = isBlown(i) || i === PIANO;
  stage.flash(s, 3 + e.gain * 7, long);
  if (long) { clearTimeout(s.off); s.off = setTimeout(() => stage.rest(s), Math.min(e.span ?? e.d, i === PIANO ? e.len : Infinity) * 1000 - 30); }
}
/** 곡의 중심 가락: 음이 웬만큼 많은 파트 가운데 관악기와 해금을 먼저 보고, 없으면 음이 가장 많은 파트 */
const leadOf = piece => { const n = new Map(); for (const e of piece.events) if (e.kind !== 'perc' && e.kind !== 'live' && e.main) { if (!n.has(e.part)) n.set(e.part, { e, at: new Set() }); n.get(e.part).at.add(e.t.toFixed(1)); } const c = [...n.values()].sort((a, b) => b.at.size - a.at.size); return (c.find(x => (x.e.kind === 'wind' || x.e.inst === 'haegeum') && x.at.size > c[0].at.size * 0.3) ?? c[0])?.e ?? piece.events[0]; };
/** 정간보에 올린다. jd = 함께 적을 장단 */
function lay(piece, group, jd) {
  $('#expression').disabled = playing || ['take', 'arranged', 'imported'].includes($('#tune').value);
  const parts = [...new Map(piece.events.map(e => [e.part, e])).values()]; sheet = { piece, group, jd }; const nameOf = e => { if (e.kind !== 'live') return by[e.inst].name; const who = [...new Set(piece.events.filter(x => x.part === e.part).map(x => x.who))]; return `실연 ${who.slice(0, 2).join('·')}${who.length > 2 ? ' 외' : ''}`; }; options($('#part'), parts.map(e => [e.part, nameOf(e) + (parts.filter(x => nameOf(x) === nameOf(e)).length > 1 ? ` ${e.part + 1}` : '')]));
  $('#part').value = leadOf(piece).part; redraw(); $('#save').disabled = false;
  const source = credits(piece, M);
  $('#song-credits').textContent = source.includes(M.credit) ? source.replace(M.credit, M.credit + '\n' + M.creditUrl) : source;
}
function redraw() { const { piece, group, jd } = sheet, rows = group || (jd ? Math.min(12, jd.dae && jd.len / jd.unit > 12 ? jd.dae : jd.len / jd.unit) : 4); paper.show(piece, { part: num('#part'), group: rows, jd: jd && jd.len / jd.unit <= 12 ? jd : null }); $('#jgnote').textContent = `${piece.title}. 한 줄에 ${rows}박, 1분에 ${[...new Set((piece.clock ?? [[0, 0, 60 / piece.bpm]]).map(c => Math.round(60 / c[2])))].sort((a, b) => a - b).filter((_, i, l) => !i || i === l.length - 1).join('~')}박. 黃(황종)은 내림마(E♭)입니다.`; }
$('#part').onchange = redraw;
let raf = 0;
function follow() {
  cancelAnimationFrame(raf);
  const go = () => {
    const r = eng.runs.get('song'), j = eng.runs.get('jd'), now = eng.ctx?.currentTime ?? 0;
    const t = r?.t0 !== undefined ? now - r.t0 : null;
    paper.follow(t);
    if (fusion.running) fusion.progress(t ?? -1);
    if (j?.t0 !== undefined) mark(Math.floor(Math.max(0, now < j.t0 && j.was ? now - j.t0 + j.was : now - j.t0) * j.piece.bpm / 60 * jang.unit) % jang.len);
    if (r || j) raf = requestAnimationFrame(go);
  };
  go();
}
// 곡 탭의 선택, 정간보, WAV 저장 대상이 언제나 같은 연주를 가리키게 한다.
function songList(value) {
  const performances = [];
  if (imported) performances.push(['imported', '내 악보 · ' + imported.title]);
  if (take) performances.push(['take', take.piece.title]);
  if (arranged) performances.push(['arranged', arranged.piece.title]);
  options($('#tune'), [...performances, ...SONGS]);
  $('#tune').value = value;
}
const tune = async () => {
  const v = $('#tune').value;
  if (v === 'imported') return [imported, imported.group, null];
  if (v === 'take') return [take.piece, take.piece.group, take.jd];
  if (v === 'arranged') return [arranged.piece, arranged.group, arranged.jd];
  const isFusion = v.startsWith('fusion');
  const raw = v === 'arirang' ? arirang(S.cur.kind === 'perc' || S.cur.fusion ? by.sanjo_gayageum : S.cur)
    : await fetch(`songs/${isFusion ? 'fusion' : v}.json`).then(r => r.json());
  if (isFusion) {
    raw.sample_bank = bank();
    raw.rhythm = v.split('-')[1] ?? 'alternate';
    raw.title = SONGS.find(([id]) => id === v)[1];
  }
  if ($('#expression').value !== 'score') raw.expression = num('#expression');
  const piece = compile(raw, M);
  const jd = piece.events.some(e => e.inst === 'janggu') && raw.parts.find(p => p.jangdan)?.jangdan.name;
  return [piece, raw.beats_per_line, jd && Object.values(JANGDAN).find(j => j === JANGDAN[jd] || j.name === jd)];
};
/** 곡의 음계에 맞춰 짚는 자리를 바꾼다. 음계를 벗어난 음이 있으면 열두 음을 모두 펼친다 */
function tuneStage(piece, part) {
  const k = piece.mode ?? mode(), t = piece.mode ? piece.tonic : tonic(), fits = piece.events.every(e => e.part !== part || !e.main || e.kind === 'perc' || e.kind === 'live' || inMode(e.midi, k, t)); $('#scale').value = fits ? k : 'all'; if (fits) $('#tonic').value = ((t % 12) + 12) % 12;
}
async function start(piece, label, group, jd, { mix = false, record = false, ai = false, fromFile = false } = {}) {
  if (!eng.ready && !(await eng.unlock())) return false;
  if (taking && mix) throw new Error('먼저 진행 중인 녹음을 끝내 주세요.');
  if (fusion.running) halt();
  gate(); beatOff();
  if (!mix) {
    const changedBank = piece.sample_bank && piece.sample_bank !== bank();
    if (changedBank) {
      $('#bank').value = piece.sample_bank; fusion.updateBank();
    }
    const main = leadOf(piece), t = TABS.find(t => t.id === main.inst) ?? TABS.find(t => t.id === 'perc');
    if (!t.fusion) tuneStage(piece, main.part);
    if (t !== S.cur) pick(t); else { hush(); draw(); if (changedBank && t.fusion) preload(); }
  }
  if (mix || ai) { arranged = { piece, group, jd }; songList('arranged'); }
  if (fromFile) { imported = piece; songList('imported'); }
  lay(piece, group, jd); playing = true;
  if (mix) fusion.active(piece, record);
  report();
  try {
    const ok = await eng.play(piece, {
      onNote: light,
      onStart: run => {
        if (!record) return;
        beginTake(run.t0, piece, jd);
        if ($('#stage').getBoundingClientRect().top < 0) $('#stage').scrollIntoView({ block: 'start' });
      },
      onEnd: () => {
        playing = false;
        if (mix) fusion.active(null);
        if (taking?.backing) finishTake(); else say('연주가 끝났습니다.');
        report();
      },
    });
    if (ok) { say([`${label} · ${piece.title}`, ...(piece.notice ?? [])].join(' · ')); follow(); }
    return ok;
  } catch (e) {
    if (mix) fusion.active(null);
    playing = false; report(); throw e;
  }
}
function halt() {
  eng.stop(); beatOff(); hush(); playing = false;
  if (fusion.running) fusion.active(null);
  if (taking?.backing) finishTake();
  slots.forEach(s => { clearTimeout(s.off); stage.rest(s); });
  return report();
}
const fail = e => { playing = eng.runs.has('song'); report(); say(e.message); };
$('#song').onclick = async () => { if (playing) return halt(); try { const [p, g, j] = await tune(); await start(p, '듣는 곡', g, j); } catch (e) { fail(e); } };
$('#expression').onchange = $('#tune').onchange = async () => {
  if (playing) halt();
  const selected = $('#tune').value, expression = $('#expression').value;
  $('#save').disabled = true;
  try { const result = await tune(); if (selected === $('#tune').value && expression === $('#expression').value && !playing) lay(...result); }
  catch (e) { fail(e); }
};
$('#stop').onclick = halt;

function beginTake(t0, backing, jd, beat = false) {
  taking = { t0, backing, jd, beat, notes: [] };
  report();
  $('#rec').textContent = '녹음 끝내기'; $('#rec').classList.add('on');
  say(backing ? '반주와 함께 녹음합니다. 연주할 악기를 골라 주세요.' : '녹음 중입니다. 장단을 켜고 치면 정간보에 박이 맞게 적힙니다.');
}
function finishTake() {
  const t = taking; taking = null;
  report();
  $('#rec').textContent = '녹음'; $('#rec').classList.remove('on');
  const result = recording(t, eng.ctx.currentTime, bpm(), jang);
  if (!result) return say('녹음된 음이 없습니다.');
  take = result; songList('take');
  view('song'); lay(take.piece, take.piece.group, take.jd);
  say(`${t.backing ? '반주와 함께 ' : ''}${take.count}음을 녹음했습니다. 듣거나 WAV로 저장할 수 있습니다.`);
}
$('#rec').onclick = async () => {
  if (taking) return taking.backing ? halt() : finishTake();
  if (!(await eng.unlock())) return; gate();
  if (fusion.running) {
    const r = eng.runs.get('song');
    if (r?.t0 == null) return say('합주 음원을 준비하고 있습니다.');
    beginTake(r.t0, r.piece, sheet.jd); fusion.active(r.piece, true);
  } else {
    const j = eng.runs.get('jd');
    beginTake(j?.t0 ?? eng.ctx.currentTime, null, null, !!j);
  }
};
function download(blob, name) {
  const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]/g, '_');
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
async function savePiece(piece) {
  if (!(await eng.unlock())) throw new Error('먼저 소리를 켜 주세요.');
  gate(); say('WAV를 만드는 중입니다.');
  const b = await eng.wav(piece);
  download(b, piece.title + '.wav');
  say(`${piece.title}.wav 저장을 시작했습니다. 공개할 때는 사용한 음원 출처를 함께 적어 주세요.`);
}
$('#save').onclick = async () => {
  if (!sheet) return;
  $('#save').disabled = true;
  try { await savePiece(sheet.piece); } catch (e) { fail(e); } finally { $('#save').disabled = false; }
};

const fusion = mountFusion({
  manifest: M, download, bank, space: () => eng.room, stop: halt,
  preview: async (s, velocity) => {
    try {
      if (!eng.ready && !(await eng.unlock())) return;
      gate(); await eng.load(s.file);
      eng.voice({ file: s.file, gain: velocity, tone: brightness(velocity) });
    } catch { lost(); }
  },
  play: (score, record) => {
    const piece = compile(score, M), j = score.parts.find(p => p.jangdan);
    return start(piece, record ? '함께 녹음' : '퓨전 합주', piece.group, JANGDAN[j?.jangdan.name], { mix: true, record });
  },
  save: score => savePiece(compile(score, M)),
});

importer = mountImport({
  manifest: M, download, save: savePiece, stop: halt,
  play: async piece => {
    if (taking) throw new Error('먼저 진행 중인 녹음을 끝내 주세요.');
    if (!await start(piece, '내 악보', piece.group, null, { fromFile: true }) && !eng.ready)
      throw new Error('소리 켜기를 누른 뒤 다시 들어보세요.');
  },
  show: piece => {
    if (taking) throw new Error('먼저 진행 중인 녹음을 끝내 주세요.');
    if (playing) halt();
    imported = piece; songList('imported'); lay(piece, piece.group, null);
    $('#paper').scrollIntoView({ block: 'start' });
  },
  clear: () => {
    if (!imported) return;
    const selected = $('#tune').value;
    if (selected === 'imported' && playing) halt();
    imported = null;
    songList(selected === 'imported' ? SONGS[0][0] : selected);
    if (selected === 'imported') $('#tune').onchange();
  },
});

$('#bank').onchange = async () => {
  if (S.cur.fusion) { hush(); draw(); preload(); }
  fusion.updateBank();
  if (!playing && $('#tune').value.startsWith('fusion')) {
    try { lay(...await tune()); } catch (e) { fail(e); }
  }
};

// ---- 소리 켜기, AI 연결 ------------------------------------------------------
function gate() {
  if (!$('#gate').hidden && eng.ready) preload();
  $('#gate').hidden = eng.ready; report();
}
$('#gate').onclick = async () => { await eng.unlock(); gate(); };
const post = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).catch(() => {});
function report() {
  $('#stop').hidden = !playing; $('#song').textContent = playing ? '멈춤' : '듣기'; $('#song').classList.toggle('on', playing);
  $('#jplay').disabled = !!(playing && (fusion.running || sheet?.piece.sample_bank));
  $('#tune').disabled = !!taking?.backing;
  $('#expression').disabled = playing || ['take', 'arranged', 'imported'].includes($('#tune').value);
  importer?.status(playing, !!taking);
  $('#bank').disabled = playing || !!taking;
  if (sid) return post('api/state', { id: sid, audio: eng.ready, playing });
}
function link() {
  const es = new EventSource('api/events'), ai = $('#ai'); let opened = false;
  es.onmessage = async m => {
    const d = JSON.parse(m.data);
    if (d.type === 'hello') { opened = true; sid = d.id; ai.textContent = 'AI 연주 받을 준비 됨'; ai.className = 'on'; return report(); }
    let r = { ok: true };
    if (d.type === 'stop') await halt(); // 멈춤 응답이 상태 갱신보다 먼저 도착하지 않도록 한다
    if (d.type === 'play') { if (!eng.ready) r = { ok: false, reason: 'audio_locked' }; else try { r.ok = await start(d.piece, 'AI 연주', d.piece.group, null, { ai: true }); } catch (e) { fail(e); r = { ok: false, reason: e.message }; } }
    post('api/ack', { cmd: d.cmd, ...r });
  };
  es.onerror = () => { sid = null; ai.textContent = 'AI 연결 안 됨'; ai.className = ''; if (!opened) { es.close(); ai.hidden = true; } }; // 정적 호스팅에서는 다시 시도하지 않는다
}

// ---- 처음 차리기 ------------------------------------------------------------
options($('#space'), Object.entries(SPACES).map(([k, v]) => [k, v.name])); options($('#scale'), Object.entries(MODES).map(([k, v]) => [k, v.name])); $('#jd').replaceChildren(...[...[['민요 합주', isSong], ['함께 친 실연', s => !isSong(s) && !s.once]].map(([t, f]) => [t, LIVE.filter(f).map(s => [`live:${s.id}`, s.name])]), ['한 박씩 짜는 장단', Object.entries(JANGDAN).map(([k, v]) => [k, v.name])]].map(([t, l]) => { const g = el('optgroup'); g.label = t; options(g, l); return g; })); options($('#tune'), SONGS);
options($('#tonic'), [...Array(12)].map((_, i) => [(63 + i) % 12, `${yulHanja(63 + i)} ${yulName(63 + i)} ${flat(63 + i).slice(0, -1)}`])); $('#space').value = 'room'; $('#jd').value = 'gutgeori';
for (const k of KEEP) if (saved[k] !== undefined) { const n = $(`#${k}`), was = n.value; n.value = saved[k]; if (n.value === '') n.value = was; }
$('#vib').onchange = () => { shake(); remember(); }; $('#vel').oninput = remember;
$('#space').onchange = () => { eng.space($('#space').value); remember(); }; eng.space($('#space').value);
$('#scale').onchange = $('#tonic').onchange = () => { hush(); draw(); remember(); if (MODES[mode()].about) say(`${MODES[mode()].name}: ${MODES[mode()].about}.`); };
$('#src').href = M.creditUrl; $('#credit2').textContent = '국악기 13종, 피아노와 드럼은 실제 악기 녹음으로 연주합니다. 피아노와 드럼은 Sound 생성음도 선택할 수 있습니다. render_audio 결과에 출처가 표시됩니다.';
$('#mun').append(...MUNYANG.map(x => { const li = el('li'), i = el('i'); i.style.cssText = x.css; li.append(i, el('b', '', x.name), el('p', '', x.text)); return li; }));
$('#guidebody').append(...GUIDE.flatMap(([h, rows]) => { const dl = el('dl'); for (const [a, b] of rows) dl.append(el('dt', '', a), el('dd', '', b)); return [el('h3', '', h), dl]; }), el('h3', '', '주법과 시김새'), (() => { const dl = el('dl'); for (const [k, x] of Object.entries(ORN)) { const who = M.instruments.filter(i => ornsOf(i).some(([id]) => id === k)).map(i => i.name); dl.append(el('dt', '', x.name), el('dd', '', `${x.about} (${who.join(', ')})`)); } return dl; })());
$('#help').onclick = () => $('#guide').showModal(); $('#guide').onclick = e => { if (e.target === $('#guide')) $('#guide').close(); };
for (const b of document.querySelectorAll('[data-copy]')) b.onclick = async () => { const t = $(`#${b.dataset.copy}`).textContent; try { await navigator.clipboard.writeText(t); b.textContent = '복사됨'; } catch { const r = document.createRange(); r.selectNodeContents($(`#${b.dataset.copy}`)); getSelection().removeAllRanges(); getSelection().addRange(r); b.textContent = '선택됨'; } setTimeout(() => (b.textContent = '복사'), 1600); };
// 곡 링크는 목록에 있는 악보만 고른다. 소리는 사용자가 듣기를 눌러야 켜진다.
const linkedSong = new URLSearchParams(location.search).get('song');
if (SONGS.some(([id]) => id === linkedSong)) $('#tune').value = linkedSong;
view('hand'); tabs(); loadJangdan(); draw(); $('#tune').onchange(); link();
function openScoreLink() {
  if (location.hash === '#import') view('import');
  else if (!location.hash && linkedSong === $('#tune').value) view('song');
  else return;
  $('#desk').scrollIntoView({ block: 'start', behavior: 'instant' });
}
addEventListener('hashchange', openScoreLink);
openScoreLink();
window.gugak = { eng, stage, slots: () => slots, sheet: () => sheet, parseMelody };
