// 건반과 드럼 패드는 일반 버튼이다. 묶음을 바꿔도 악보의 타법과 샘플은 그대로 유지한다.
import { noteName } from './score.js';
import { samplesOf } from './fusion.js';

const BLACK = new Set([1, 3, 6, 8, 10]);
const PIANO_CODES = 'ZSXDCVGBHNJMQ2W3ER5T6Y7UI';
const DRUM_CODES = 'QWERTYUIASDFGHJK';
const code = c => c && (/\d/.test(c) ? 'Digit' : 'Key') + c;
const banks = [
  ['기본 키트', [36, 38, 42, 46, 39, 37, 49, 51, 35, 40, 41, 45, 48, 50, 44, 53]],
  ['심벌·타악', [43, 47, 52, 54, 55, 56, 57, 58, 59, 69, 70, 80, 81, 82, 83, 84]],
  ['라틴', [60, 61, 62, 63, 64, 65, 66, 67, 68, 73, 74, 75, 76, 77, 78, 79]],
  ['효과음', [27, 28, 29, 30, 31, 32, 33, 34, 71, 72, 85, 86, 87]],
];
export const drumBanks = banks;
const mark = (b, on) => b.setAttribute('aria-pressed', String(on));
const make = (t, c, text) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (text) e.textContent = text;
  return e;
};
function button(name, title, click) {
  const b = make('button', '', name);
  b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
  if (click) b.onclick = click;
  return b;
}

export function fusionStage(root, inst, settings, onPedal, bank) {
  const piano = inst.kind === 'keys';
  const body = make('div', `sound-board ${piano ? 'piano-board' : 'pads-board'}`);
  const bar = make('div', 'sound-bar'), picker = make('div', 'sound-picker'), board = make('div', 'sound-face');
  const title = make('b', 'sound-name', piano ? '피아노' : '드럼');
  title.append(make('small', '', piano ? '88 건반' : '61 패드'));
  bar.append(title, picker); body.append(bar, board); root.append(body);
  const slots = samplesOf(inst, bank).map(s => ({ inst, midi: s.note, row: s.note, file: s.file,
    len: s.dur, stroke: s.stroke, label: s.name ?? noteName(s.note) }));
  if (piano) {
    const keys = make('div', 'piano-keys');
    let white = 0;
    for (const s of slots) {
      const black = BLACK.has(s.midi % 12);
      const b = s.el = button('', s.label);
      b.className = black ? 'ebony' : 'ivory';
      b.style.left = `${(white - (black ? .31 : 0)) / 52 * 100}%`;
      s.x = white;
      if (!black) {
        white++;
        if (s.midi % 12 === 0 || s.midi === 21) b.append(make('b', '', s.label));
      }
      b.append(make('kbd'));
      keys.append(b);
    }
    board.append(keys);
    const pedal = button('페달', '서스테인 페달 전환 · 스페이스 키', onPedal);
    pedal.id = 'pedal'; mark(pedal, false); bar.append(pedal);
    const start = () => 12 * (1 + settings.octave);
    const draw = () => {
      for (const s of slots) {
        const c = PIANO_CODES[s.midi - start()];
        s.key = code(c);
        s.el.querySelector('kbd').textContent = c ?? '';
      }
      [...picker.children].forEach((b, n) => mark(b, n === (settings.full ? 8 : settings.octave)));
      body.classList.toggle('full', settings.full);
      const first = slots.find(s => s.midi >= start());
      board.scrollLeft = Math.round(first.x * keys.offsetWidth / 52);
    };
    for (let k = 0; k <= 7; k++) {
      const label = k === 0 ? 'A0' : `C${k}`;
      picker.append(button(label, `${label}부터 연주`, () => { settings.octave = k; settings.full = false; draw(); }));
    }
    picker.append(button('전체', '88건반 모두 보기', () => { settings.full = !settings.full; draw(); }));
    const resize = new ResizeObserver(draw); resize.observe(board); draw();
    return { slots, resize };
  }

  for (const s of slots) {
    const b = s.el = button('', s.label);
    b.className = 'drum-pad';
    const type = [35, 36, 38, 40, 41, 43, 45, 47, 48, 50].includes(s.midi) ? 'skin'
      : [42, 44, 46, 49, 51, 52, 53, 55, 57, 59].includes(s.midi) ? 'brass' : 'wood';
    b.dataset.type = type;
    b.append(make('small'), make('i'), make('b', '', s.label), make('kbd'));
    board.append(b);
  }
  const choose = k => {
    settings.bank = k;
    [...picker.children].forEach((b, n) => mark(b, n === k));
    for (const s of slots) {
      const idx = banks[k][1].indexOf(s.midi);
      s.el.style.order = idx;
      s.el.hidden = idx < 0;
      s.el.querySelector('small').textContent = String(idx + 1).padStart(2, '0');
      s.key = code(DRUM_CODES[idx]);
      s.el.querySelector('kbd').textContent = DRUM_CODES[idx] ?? '';
    }
  };
  banks.forEach(([name], k) => picker.append(button(name, `${name} 패드 열기`, () => choose(k))));
  choose(settings.bank);
  return { slots };
}
