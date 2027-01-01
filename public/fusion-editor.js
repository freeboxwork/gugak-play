import { BEATS, DRUMS, drumOf, rowsOf, samplesOf } from './fusion.js';
import { compile, JANGDAN } from './score.js';
import { makeFusionScore, matchingJangdan, meter, preset } from './fusion-score.js';
import { el } from './stage.js';

const $ = id => document.getElementById(`mix-${id}`);
const choices = (id, list) => $(id).replaceChildren(...list.map(([value, label]) => new Option(label, value)));
const fields = { bpm: 'bpm', symbols: 'chords', style: 'style', repeat: 'repeat', lead: 'lead', jang: 'jang', swing: 'swing', melody: 'melody', expression: 'expression' };
const levels = ['piano', 'drums', 'lead', 'jang'];
const key = 'gugak.fusion.1';
const force = { X: '강', x: '보통', o: '약', '.': '쉼' };

// 비트별로 편집하던 내용을 따로 기억한다. 저장을 차단한 환경에서도 탭 안에서는 편집할 수 있다.
export function mountFusion({ manifest, play, stop, preview, save, download, space, bank }) {
  const drafts = new Map();
  let id = 'dream', state, run, modified, columns, last = -1, lastTick = -1, saveLocal = true;
  try {
    const cache = JSON.parse(localStorage.getItem(key));
    for (const [k, draft] of Object.entries(cache?.drafts ?? {})) {
      if (k !== draft.id || !Object.hasOwn(BEATS, k)) continue;
      try { makeFusionScore(draft, manifest); drafts.set(k, draft); } catch { /* 손상된 설정은 기본값으로 복구 */ }
    }
    if (drafts.has(cache?.id)) id = cache.id;
  } catch { saveLocal = false; }

  choices('preset', Object.entries(BEATS).map(([k, b]) => [k, b.name]));
  choices('repeat', Array.from({ length: 8 }, (_, k) => [k + 1, `${k + 1}회`]));
  choices('lead', [['', '직접 연주'], ...manifest.instruments.filter(i => i.kind !== 'perc').map(i => [i.id, i.name])]);
  function kit() {
    const selected = $('drum').value;
    choices('drum', samplesOf(DRUMS, bank()).map(s => [s.stroke, s.name]));
    $('drum').value = selected || 'crash';
  }
  kit();
  const rhythms = [...document.querySelectorAll('[data-rhythm]')];
  const hints = { janggu: '장구 장단만 울립니다.', drums: '아래 드럼 패턴만 울립니다.',
    alternate: '장구 두 마디에 이어 드럼 두 마디가 나옵니다.', none: '피아노와 선율만 연주합니다.' };
  for (const b of rhythms) b.onclick = () => { state.rhythm = b.dataset.rhythm; change(); };

  function load(k) {
    id = k; state = drafts.get(k) ?? preset(k); drafts.set(k, state); $('preset').value = k;
    state.rhythm ??= 'janggu';
    state.expression ??= 0;
    const available = matchingJangdan(k);
    if (!available.some(([name]) => name === state.jang)) state.jang = preset(k).jang;
    choices('jang', available.map(([key, v]) => [key, v.name]));
    for (const [prop, field] of Object.entries(fields)) $(field).value = state[prop];
    for (const name of levels) $(name + '-vol').value = state.levels[name];
    $('swing').disabled = BEATS[k].unit === 3;
    $('write').open = !!state.melody;
    grid(); change();
  }
  const score = () => makeFusionScore(state, manifest, space(), bank());
  function showCycle() {
    const box = $('cycle'), j = JANGDAN[state.jang];
    if (box.hidden || box.dataset.jang === state.jang) return;
    box.dataset.jang = state.jang; lastTick = -1;
    box.style.setProperty('--beats', j.len / j.unit);
    const hits = new Map(j.hits);
    box.replaceChildren(...Array.from({ length: j.len / j.unit }, (_, beat) => {
      const cell = el('div', 'cycle-beat');
      cell.append(el('b', '', String(beat + 1)));
      for (let i = 0; i < j.unit; i++) {
        const pos = beat * j.unit + i;
        cell.append(el('span', j.acc.includes(pos) ? 'accent' : '', hits.get(pos) ?? '·'));
      }
      return cell;
    }));
    box.setAttribute('aria-label', j.name + ' 장구 장단');
  }
  function message(text, bad = false) {
    $('info').classList.toggle('error', bad); $('info').textContent = text;
  }
  function change(update = true) {
    for (const [prop, field] of Object.entries(fields)) {
      const v = $(field).value;
      state[prop] = ['repeat', 'bpm', 'swing', 'expression'].includes(prop) ? Number(v) : v;
    }
    for (const name of levels) {
      const slider = $(name + '-vol');
      state.levels[name] = Number(slider.value);
      slider.nextElementSibling.textContent = slider.value;
    }
    $('swing').nextElementSibling.textContent = $('swing').disabled ? '–' : state.swing;
    $('melody').disabled = !state.lead;
    for (const b of rhythms) b.setAttribute('aria-pressed', b.dataset.rhythm === state.rhythm);
    $('rhythm-hint').textContent = hints[state.rhythm];
    const drums = ['alternate', 'drums'].includes(state.rhythm);
    const jang = ['alternate', 'janggu'].includes(state.rhythm);
    $('drums-vol').disabled = $('tools').hidden = $('scroll').hidden = $('drums-guide').hidden = !drums;
    $('jang-vol').disabled = $('jang').disabled = $('cycle').hidden = !jang;
    showCycle();
    $('lead-vol').disabled = !state.lead;
    if (run && update) modified = true;
    try {
      const { beats } = meter(id), bars = state.symbols.trim().split(/[\s,|]+/).filter(Boolean).length * state.repeat;
      const s = score();
      if (run && state.rhythm !== run.rhythm) $('rhythm-hint').textContent = '바꾼 리듬은 다음 재생부터 들립니다.';
      else if (state.rhythm === 'alternate' && bars <= 2) $('rhythm-hint').textContent = '드럼은 세 번째 마디부터 나옵니다. 코드를 더하거나 반복을 늘려 주세요.';
      else if (drums && !s.parts.some(p => p.beat)) $('rhythm-hint').textContent = '드럼이 비어 있거나 음량이 0입니다.';
      else if (jang && !s.parts.some(p => p.jangdan)) $('rhythm-hint').textContent = '장구 음량이 0입니다.';
      if (saveLocal) try { localStorage.setItem(key, JSON.stringify({ id, drafts: Object.fromEntries(drafts) })); } catch { saveLocal = false; }
      message(`${beats}박 × ${bars}마디 · ${(60 * beats * bars / state.bpm).toFixed(1)}초 · ${modified ? '다음 재생에 반영됩니다' : saveLocal ? '이 기기에 자동 저장됨' : '이 탭에만 저장됨'}`);
    } catch (e) { message(e.message, true); }
  }
  function grid() {
    const { length, unit } = meter(id), box = $('steps');
    columns = Array.from({ length }, () => []); last = -1;
    box.style.setProperty('--steps', length);
    box.replaceChildren(el('span', 'mix-label', '드럼 패턴'));
    for (let k = 0; k < length; k++) {
      const head = el('span', k % unit ? 'sub' : 'count', k % unit ? '·' : String(k / unit + 1));
      columns[k].push(head); box.append(head);
    }
    state.rows.forEach((r, i) => {
      const s = drumOf(r.stroke, bank()), label = el('div', 'mix-label');
      const hear = el('button', '', s.name), remove = el('button', '', '×');
      hear.title = `${s.name} 미리 듣기`; hear.onclick = () => { if (!run) preview(s, .8); };
      remove.setAttribute('aria-label', `${s.name} 줄 삭제`);
      remove.onclick = () => { state.rows.splice(i, 1); grid(); change(); };
      label.append(hear, remove); box.append(label);
      for (let k = 0; k < length; k++) {
        const b = el('button', k % unit ? 'step' : 'step downbeat');
        const draw = () => {
          const f = r.pattern[k];
          b.dataset.hit = f; b.setAttribute('aria-pressed', f !== '.');
          b.setAttribute('aria-label', `${s.name} ${k + 1}번째 칸 ${force[f]}`);
        };
        draw();
        b.onclick = e => {
          const f = e.shiftKey ? 'X' : r.pattern[k] === '.' ? $('accent').value : '.';
          r.pattern = r.pattern.slice(0, k) + f + r.pattern.slice(k + 1);
          draw(); change();
          if (f !== '.' && !run) preview(s, { X: .98, x: .73, o: .43 }[f]);
        };
        b.onkeydown = e => {
          const dest = { ArrowRight: [k + 1, i], ArrowLeft: [k - 1, i], ArrowUp: [k, i - 1], ArrowDown: [k, i + 1] }[e.key];
          if (!dest) return;
          e.preventDefault(); e.stopPropagation();
          if (dest[1] >= 0) columns[dest[0]]?.[dest[1] + 1]?.focus();
        };
        columns[k].push(b); box.append(b);
      }
    });
  }
  function progress(t) {
    let k = -1, tick = -1;
    if (run && !modified && t >= 0 && t < run.seconds) {
      const step = t * run.bpm / 60 * run.unit;
      const bar = Math.floor(step / run.length);
      let rhythm = run.rhythm === 'alternate' ? (bar % 4 < 2 ? 'janggu' : 'drums') : run.rhythm;
      if (!run.instruments.has(rhythm)) rhythm = 'none';
      if (rhythm === 'janggu') {
        const j = JANGDAN[state.jang];
        tick = Math.floor(t * run.bpm / 60 * j.unit) % j.len;
      }
      if (rhythm === 'drums') {
        k = Math.floor(step) % run.length;
        if (run.unit === 4 && k % 2 && step % 1 < run.swing / 300) k--;
      }
      $('time').textContent = `${{ janggu: '장구', drums: '드럼', none: '선율' }[rhythm]} · ${bar + 1}마디 · ${Math.floor((step % run.length) / run.unit) + 1}박`;
    } else $('time').textContent = '';
    if (lastTick !== tick) {
      const cells = $('cycle').querySelectorAll('span');
      cells[lastTick]?.classList.remove('playing');
      cells[tick]?.classList.add('playing'); lastTick = tick;
    }
    if (last === k) return;
    columns[last]?.forEach(n => n.classList.remove('playing'));
    columns[k]?.forEach(n => n.classList.add('playing')); last = k;
  }
  function active(piece, record = false) {
    run = piece && { ...meter(id), seconds: piece.seconds, bpm: piece.bpm, swing: state.swing, rhythm: state.rhythm,
      instruments: new Set(piece.events.map(e => e.inst)) };
    modified = false; progress(-1);
    $('play').textContent = run ? '합주 멈춤' : '합주 듣기';
    $('rec').textContent = record ? '녹음 끝내기' : '함께 녹음';
    $('play').classList.toggle('on', !!run);
    $('rec').classList.toggle('on', record);
    change(false);
    if (record) message('함께 녹음 중입니다. 위의 악기를 연주해 보세요.');
  }
  const act = fn => async () => { try { await fn(); } catch (e) { message(e.message, true); } };
  $('preset').onchange = () => load($('preset').value);
  for (const field of [...Object.values(fields), ...levels.map(k => k + '-vol')]) $(field).oninput = change;
  $('add').onclick = () => {
    const stroke = $('drum').value;
    const i = state.rows.findIndex(r => r.stroke === stroke);
    if (i >= 0) { columns[0][i + 1].focus(); return message(`${drumOf(stroke, bank()).name} 줄이 이미 있습니다.`); }
    state.rows.push({ stroke, pattern: '.'.repeat(meter(id).length) });
    grid(); change(); columns[0].at(-1).focus();
  };
  $('reset').onclick = () => { state.rows = rowsOf(id); grid(); change(); };
  $('play').onclick = act(() => run ? stop() : play(score(), false));
  $('rec').onclick = act(() => $('rec').classList.contains('on') ? stop() : play(score(), true));
  $('wav').onclick = act(async () => {
    const s = score();
    $('wav').disabled = true; message('WAV를 만들고 있습니다.');
    try { await save(s); message(`${s.title}.wav 저장을 시작했습니다.`); } finally { $('wav').disabled = false; }
  });
  $('json').onclick = act(() => {
    const s = score();
    compile(s, manifest);
    download(new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' }), s.title + '.json');
    message('MCP에서 그대로 연주할 수 있는 악보를 저장했습니다.');
  });
  load(id);
  return { progress, active, score, updateBank() { kit(); grid(); change(); }, get running() { return !!run; } };
}
