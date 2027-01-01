// 악기를 그린다. 소리는 내지 않고, 누를 수 있는 자리(slots)를 돌려준다.
import { MODES, inMode } from './craft.js';
import { Fx } from './fx.js';
import { fusionStage } from './fusion-stage.js';
import { noteName, rangeOf, yulHanja, yulName } from './score.js';

export const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const ROWS = ['KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash', 'KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon', 'KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP', 'Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0'].map(r => r.split(' ')), KEYS = ROWS.flat();
/** 화면에 보이는 서양 음이름. 국악의 황종은 내림마라서 검은건반은 플랫으로 적는다 */
export const flat = m => noteName(m).replace(/^([ACDFG])#/, (_, c) => ({ A: 'B♭', C: 'D♭', D: 'E♭', F: 'F♯', G: 'A♭' })[c]);
/** 정간보의 드문 한자가 없는 기기에서는 빈 네모 대신 한글 율명을 쓴다 */
const shape = c => { const v = el('canvas'); v.width = v.height = 24; const g = v.getContext('2d'); g.font = "20px 'Noto Serif KR', 'Batang', serif"; g.fillText(c, 0, 20); return v.toDataURL(); }, seen = new Map();
export const hanja = m => { const h = yulHanja(m); if (!seen.has(h)) seen.set(h, shape(h) === shape('\u{2FFFD}') ? yulName(m) : h); return seen.get(h); };
export const keyLabel = c => ({ Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Space: '스페이스' })[c] ?? c.replace(/Key|Digit/, '');

// 거문고 괘마다 나는 음(역안법). 출처: 국립국악원 "창작을 위한 국악기 이해와 활용" 거문고 장
const YU = [44, 48, 49, 51, 53, 55, 56, 58, 60, 63, 65, 67, 70, 72, 73, 77], DAE = [37, 41, 43, 44, 46, 48, 49, 51, 53, 55, 58, 60, 62, 64, 67, 69];
const OPEN6 = [['무현', 34], ['괘하청', 46], ['괘상청', 46], ['대현'], ['유현'], ['문현', 39]]; // 위가 연주자에게서 먼 줄
// 손으로 치는 타악기 자리
const PERC = [['janggu', 'kung', 'KeyF'], ['janggu', 'deong', 'Space'], ['janggu', 'deok', 'KeyJ'], ['janggu', 'gideok', 'KeyK'], ['janggu', 'deo', 'KeyD'], ['janggu', 'deoreoreo', 'KeyL'], ['kkwaenggwari', 'gaeng', 'KeyU'], ['kkwaenggwari', 'ji', 'KeyI'], ['kkwaenggwari', 'gaek', 'KeyO'], ['jing', 'jing', 'KeyR'], ['jwago', 'kung', 'KeyE']];

/** 줄 그리기. 뜯으면 한가운데가 부푼 모양으로 떨다가 잦아든다. */
class Strings {
  constructor(cv) { this.cv = cv; this.g = cv.getContext('2d'); this.list = []; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(cv); }
  set(list) { this.list = list.map(s => ({ ...s, amp: 0, t: 0, dip: 0 })); this.draw(); }
  hit(i, amp, hold) { const s = this.list[i]; if (!s) return; Object.assign(s, { amp, t: performance.now(), hold }); this.run(); }
  ease(i) { const s = this.list[i]; if (s?.hold) { s.hold = false; s.t = performance.now(); } }
  press(i, dip) { const s = this.list[i]; if (s) { s.dip = dip; this.run(); } }
  run() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; if (this.draw()) this.run(); }); }
  draw() {
    const { cv, g } = this, r = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight, edge = this.head ? w - this.head.offsetWidth + 9 : w, now = performance.now(); if (!w) return false;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); let busy = false; g.lineCap = 'round';
    for (const s of this.list) {
      const y = s.y * h, x0 = s.x0 * w, xb = s.xb * w, x1 = Math.min(s.x1 * w, edge), dt = (now - s.t) / 1000; let a = s.hold ? s.amp * 0.6 : s.amp * Math.exp(-dt * 1.9); if (a < 0.25) a = 0; else busy = true; if (this.calm) a = a && 1.2;
      const dip = s.dip * 7, path = k => { g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo((x0 + xb) / 2, y + dip, xb, y - 1); g.quadraticCurveTo((xb + x1) / 2, y - 1 + k * 2, x1, y); };
      g.strokeStyle = '#1c0a0199'; g.lineWidth = s.th + 0.6; g.save(); g.translate(2.5, 4.5); path(0); g.stroke(); g.restore();
      if (a) { g.lineWidth = s.th + a * 0.16; g.strokeStyle = `rgba(255,238,200,${0.1 + Math.min(0.07, a / 90)})`; for (const k of [-1, -0.9, -0.64, -0.22, 0.22, 0.64, 0.9, 1]) { path(a * k); g.stroke(); } } // 떨리는 줄의 잔상. 방향을 바꾸는 양 끝에 오래 머물러 가장자리가 더 짙다
      g.strokeStyle = a > 1 ? '#fffaf0' : s.color; g.lineWidth = s.th; path(a && !this.calm ? a * Math.sin(now / 13 + y) : 0); g.stroke();
      g.strokeStyle = '#ffffff55'; g.lineWidth = Math.max(0.5, s.th * 0.3); g.save(); g.translate(0, -s.th * 0.25); path(a && !this.calm ? a * Math.sin(now / 13 + y) : 0); g.stroke(); g.restore();
    }
    return busy && !this.calm;
  }
}

export class Stage {
  constructor(root, level = () => 0) {
    this.root = root; this.fx = Fx.make(root, level);
    this.settings = { octave: 3, bank: 0, full: false };
  }
  /** 악기를 그리고 slots를 만든다: [{midi, file?, inst, el, key, row, xb}] */
  show(inst, { mode, tonic, by, onPedal, bank }) {
    const r = this.root; this.strings?.ro.disconnect(); this.strings = null; r.replaceChildren(); this.slots = [];
    this.resize?.disconnect();
    if (inst.fusion) Object.assign(this, fusionStage(r, inst, this.settings, onPedal, bank));
    else if (inst.kind === 'perc') this.percussion(by); else if (inst.id === 'geomungo') this.geomungo(inst); else if (inst.kind === 'pluck' || inst.id === 'ajaeng') this.zither(inst); else this.pipe(inst, mode, tonic);
    this.slots.forEach((s, i) => { s.i = i; s.el.dataset.i = i; }); this.fx?.attach(); return this.slots;
  }
  box(tail, head) { const z = el('div', 'zither'); z.style.cssText = `--tl:max(${tail * 100}%,${26}px);--hd:max(${head * 100}%,58px)`; const hd = el('div', 'head'); z.append(el('div', 'tail'), hd); const cv = el('canvas'); z.append(cv); this.root.append(z); this.strings = new Strings(cv); this.strings.head = hd; return z; }
  label(key, midi) { const l = el('span', 'lb'); if (key) l.append(el('kbd', '', keyLabel(key))); const b = el('b', '', hanja(midi)); b.title = yulName(midi); l.append(b, flat(midi)); return l; }

  // 가야금, 아쟁: 줄마다 안족이 하나. 낮은 줄일수록 안족이 왼쪽에 있어 울리는 길이가 길다
  zither(inst) {
    const n = inst.samples.length, many = n > 20, hd = many ? 0.13 : 0.085, z = this.box(0.035, hd), pad = n > 20 ? 1 : 2.4, span = 100 - pad - (n > 20 ? 4 : 6), [a, b] = n > 20 ? [0.13, 0.75] : inst.id === 'ajaeng' ? [0.2, 0.6] : [0.2, 0.72], list = [];
    if (many) z.classList.add('many'); // 줄이 촘촘해서 이름을 두 줄로 엇갈려 적는다
    inst.samples.forEach((s, i) => {
      const xb = a + (b - a) * i / (n - 1), row = el('div', 'str'), aj = el('i', 'aj'), h = span / n; row.style.cssText = `top:${pad + i * h}%;height:${h}%`; aj.style.left = `${xb * 100}%`;
      row.append(aj, this.label(KEYS[i], s.note)); z.append(row); this.slots.push({ inst, midi: s.note, el: row, key: KEYS[i], row: i, xb });
      list.push({ y: (pad + (i + 0.5) * h) / 100, x0: 0.03, xb, x1: 1.005 - hd, th: 3.6 - 2.5 * i / n - (n > 20 ? 0.5 : 0), color: '#efe0bd' });
    });
    this.strings.set(list);
  }

  // 거문고: 여섯 줄. 유현, 대현, 괘상청은 열여섯 괘 위를 지나고 나머지는 안족에 얹힌다
  geomungo(inst) {
    const z = this.box(0.03, 0.075), [lo, hi] = rangeOf(inst), X = YU.map((_, k) => { const p = 0.92 - 0.74 * 2 ** (-[43, 46, 48, 50, 52, 54, 55, 57, 59, 61, 63, 65, 67, 69, 71, 74][k] / 12 + 43 / 12); return 0.35 * p + 0.65 * (0.16 + k * 0.0415); });
    const top = [3, 16, 29, 43, 61, 80], hgt = [12, 12, 13, 17, 18, 13], fr = el('div', 'frets'), dm = el('div', 'daemo'), list = []; fr.style.cssText = 'left:0;right:0;top:28%;height:53%'; dm.style.cssText = 'left:83.5%;width:6.5%;top:4%;bottom:4%';
    X.forEach((x, k) => { const f = el('i'); f.style.cssText = `left:${x * 100}%;top:${k * 0.9}%;bottom:${k * 0.9}%;opacity:${1 - k * 0.012}`; fr.append(f); }); z.append(dm, fr);
    OPEN6.forEach(([name, midi], i) => {
      const row = el('div', 'str'), xb = midi === undefined || name === '괘상청' ? X[0] : { 무현: 0.3, 괘하청: 0.25, 문현: 0.2 }[name]; row.style.cssText = `top:${top[i]}%;height:${hgt[i]}%`; z.append(row);
      list.push({ y: (top[i] + hgt[i] / 2) / 100, x0: 0.025, xb, x1: 0.93, th: [3, 2.6, 2.6, 4.6, 3, 3.6][i], color: '#d8c193' });
      const l = el('span', 'lb'); l.append(name); row.append(l);
      if (midi !== undefined) { if (name !== '괘상청') { const aj = el('i', 'aj'); aj.style.left = `${xb * 100}%`; row.append(aj); } const key = { 무현: 'KeyR', 괘하청: 'KeyE', 괘상청: 'KeyW', 문현: 'KeyQ' }[name]; l.prepend(el('kbd', '', keyLabel(key))); this.slots.push({ inst, midi, el: row, key, row: i, xb }); return; }
      (name === '유현' ? YU : DAE).forEach((m, k) => {
        const c = el('div', 'fret'), x0 = k ? (X[k - 1] + X[k]) / 2 : X[0] - 0.03, x1 = k < 15 ? (X[k] + X[k + 1]) / 2 : X[k] + 0.02; c.style.cssText = `left:${x0 * 100}%;width:${(x1 - x0) * 100}%;top:${top[i]}%;height:${hgt[i]}%`; c.title = `${name} ${k + 1}괘, ${yulName(m)} ${flat(m)}`; c.append(el('b', '', hanja(m))); z.append(c);
        if (m < lo || m > hi) { c.classList.add('off'); return; } this.slots.push({ inst, midi: m, el: c, key: k >= 1 && k <= 10 ? ROWS[name === '유현' ? 1 : 0][k - 1] : undefined, row: i, xb: X[k], fret: k });
      });
    });
    this.strings.set(list);
  }

  // 대금, 단소, 소금, 피리, 해금: 음계의 음마다 손 짚는 자리 하나
  pipe(inst, mode, tonic) {
    const look = { daegeum: ['clamp(84px,14.5vh,140px)'], danso: ['clamp(58px,11vh,96px)', 'hue-rotate(-6deg) saturate(.8) brightness(1.18)'], sogeum: ['clamp(62px,12vh,104px)', 'brightness(1.05)'], piri: ['clamp(52px,9.5vh,84px)', 'saturate(.9) brightness(1.1)'], haegeum: ['clamp(66px,12vh,104px)', 'saturate(.9) brightness(.42) hue-rotate(-14deg)'] }[inst.id] ?? ['100px'];
    const [lo, hi] = rangeOf(inst), p = el('div', `pipe ${inst.kind}`), pads = el('div', 'pads'), mids = []; p.style.cssText = `--th:${look[0]};${look[1] ? `--tint:${look[1]}` : ''}`;
    for (let m = lo; m <= hi; m++) if (MODES[mode] && inMode(m, mode, tonic)) mids.push(m);
    p.append(el('div', 'tube')); if (inst.id === 'piri') p.append(el('div', 'reed')); if (inst.kind === 'bow') { const cv = el('canvas'); p.append(cv); this.strings = new Strings(cv); }
    mids.forEach((m, i) => { const d = el('div', 'pad'), l = el('span', 'lb'); l.append(el('b', '', hanja(m)), flat(m)); l.title = yulName(m); d.append(el('kbd', '', KEYS[i] ? keyLabel(KEYS[i]) : ''), el('i'), l); pads.append(d); this.slots.push({ inst, midi: m, el: d, key: KEYS[i], row: 0 }); });
    p.append(pads); this.root.append(p); this.strings?.set([{ y: 0.405, x0: 0, xb: 0.01, x1: 1, th: 2.6, color: '#f3e7ca' }, { y: 0.455, x0: 0, xb: 0.01, x1: 1, th: 1.8, color: '#f3e7ca' }]);
  }

  percussion(by) {
    const g = el('div', 'perc'), j = el('div', 'jg'), drum = el('div', 'drum'), more = el('div', 'more'), m = el('div', 'metal');
    PERC.forEach(([id, k, key], i) => {
      const inst = by[id], s = inst.samples.find(s => s.stroke === k), b = el('button', '', id === 'janggu' ? s.name : id === 'kkwaenggwari' ? `꽹과리 ${s.name}` : inst.name); b.type = 'button'; b.append(el('kbd', '', keyLabel(key))); b.setAttribute('aria-label', `${inst.name} ${s.name}`);
      if (id !== 'janggu') { b.style.setProperty('--im', `url(art/${id}.webp)`); if (i > 8) { b.className = 'wide'; b.style.setProperty('--w', '124px'); } }
      this.slots.push({ inst, stroke: k, file: s.file, len: s.dur, label: s.name, el: b, key }); (i < 3 ? drum : i < 6 ? more : m).append(b);
    });
    j.append(drum, more); g.append(j, m); this.root.append(g); this.drum = drum;
  }

  /** 셰이더 효과. x = 누른 자리(0~1, 현악기) */
  light(slot, amp, hold, x) {
    if (slot.inst.fusion) return;
    const fx = this.fx; if (!fx) return; const k = Math.min(1, amp / 10), { inst, el: n } = slot;
    if (inst.kind === 'perc') {
      if (inst.id === 'janggu') { // 왼쪽이 궁편, 오른쪽이 채편. 기덕과 더러러러는 채가 여러 번 튄다
        const d = fx.rect(this.drum), a = Math.min(d.w, d.h * 1300 / 733), x0 = d.cx - a / 2, beat = (side, amp, ms = 0) => setTimeout(() => this.drum?.isConnected && fx.emit(`${side}${ms}`, 'skin', { c: [x0 + a * (side < 0 ? 0.05 : 0.95), d.cy], h: [a * 0.042, a * 0.27], dir: side, amp, box: [side < 0 ? x0 - 330 : x0 + a - 90, -60, 420, fx.cv.clientHeight + 120] }), ms);
        if (slot.stroke === 'kung' || slot.stroke === 'deong') beat(-1, 1); if (slot.stroke === 'deok' || slot.stroke === 'deong') beat(1, 0.95); if (slot.stroke === 'deo') beat(1, 0.5); if (slot.stroke === 'gideok') { beat(1, 0.45); beat(1, 0.95, 70); } if (slot.stroke === 'deoreoreo') [0, 70, 130, 185, 235].forEach((ms, i) => beat(1, 0.75 - i * 0.1, ms)); return;
      }
      const b = fx.rect(n), w = Math.min(b.w, parseFloat(getComputedStyle(n).getPropertyValue('--w')) || 96), face = { kkwaenggwari: [0.5, 0.64, 0.44], jing: [0.5, 0.62, 0.47], jwago: [0.5, 0.49, 0.31] }[inst.id], R = w * face[2], c = [b.cx, b.y + w * 1.16 * face[1]], m = inst.id === 'jwago' ? R + 250 : R * 3.4 + 50;
      return fx.emit(n, inst.id === 'jwago' ? 'skin' : 'metal', { c, h: [R, R], amp: k, box: [c[0] - m, c[1] - m, m * 2, m * 2] });
    }
    if (inst.kind === 'wind') { const i = fx.rect(n.querySelector('i')), t = fx.rect(this.root.querySelector('.tube')), R = i.w / 2, m = R * 5.4 + 44; return fx.emit(n, 'hole', { c: [i.cx, i.cy], h: [R, i.h / 2], span: [t.y, t.y + t.h], dir: fx.rect(n).w, hold: 1, amp: k, box: [i.cx - m, i.cy - m, m * 2, m * 2] }); }
    const s = this.strings?.list[slot.row], cv = this.strings && fx.rect(this.strings.cv); if (!s) return; const bow = inst.kind === 'bow', pad = inst.id === 'haegeum' ? fx.rect(n).cx : 0;
    const y = cv.y + s.y * cv.h, x0 = cv.x + (pad ? 0 : s.xb) * cv.w, x1 = cv.x + Math.min(s.x1 * cv.w, this.strings.head ? cv.w - this.strings.head.offsetWidth + 9 : cv.w), at = pad || Math.max(x0 + 8, Math.min(x1 - 8, x === undefined ? x0 + (x1 - x0) * 0.74 : x * cv.w));
    fx.emit(pad ? 'bow' : `s${slot.row}`, 'string', { c: [at, y], h: [s.th, s.th], span: [x0, x1], hold: bow && hold ? 1 : 0, amp: k, box: [x0 - 50, y - 130, x1 - x0 + 100, 270] });
  }
  flash(slot, amp = 7, hold = false, x) {
    const n = slot?.el; if (!n) return; const pulse = (x, ms) => { x.classList.remove('hit'); void x.offsetWidth; x.classList.add('hit'); clearTimeout(x._t); x._t = setTimeout(() => x.classList.remove('hit'), ms); };
    pulse(n, hold ? 1e6 : 420); this.light(slot, amp, hold, x); if (slot.stroke && slot.inst.id === 'janggu') pulse(this.drum, 230);
    if (this.strings) { if (slot.fret !== undefined) this.strings.list[slot.row].xb = slot.xb; this.strings.hit(slot.row, amp, hold); if (slot.inst.id === 'haegeum') this.strings.hit(1, amp * 0.7, hold); }
  }
  rest(slot) { if (!slot?.el) return; this.fx?.end(slot.inst.id === 'haegeum' ? 'bow' : slot.inst.kind === 'bow' ? `s${slot.row}` : slot.el); slot.el.classList.remove('hit'); this.strings?.ease(slot.row); if (slot.inst.id === 'haegeum') this.strings?.ease(1); }
  nearestTo(inst, midi, file) { return inst.kind === 'perc' ? this.slots.find(s => s.file === file) : this.slots.filter(s => s.inst === inst && s.midi !== undefined).reduce((a, b) => (!a || Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a), null); }
}
