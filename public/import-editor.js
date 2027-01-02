import { JANGDAN, noteName, rangeOf } from './score.js';
import { decodeText, FILE_LIMIT, readMxl } from './score-file.js';
import { arrangeScore, readScoreText } from './import-score.js';

const $ = s => document.querySelector(s);
const node = (tag, text) => { const n = document.createElement(tag); n.textContent = text; return n; };
const option = (v, title) => new Option(title, v);
const pageSize = 8;
const showError = (target, text, error = false) => {
  target.classList.toggle('err', error);
  target.textContent = text;
};

export function mountImport({ manifest, play, stop, show, clear, download, save }) {
  const melody = manifest.instruments.filter(i => i.kind !== 'perc');
  const box = $('#score-drop'), file = $('#score-file'), work = $('#score-work');
  const message = $('#score-message'), notice = $('#score-notice'), voice = $('#score-voice');
  const bpm = $('#score-bpm'), beat = $('#score-beat'), feel = $('#score-feel'), range = $('#score-range');
  const inputs = () => [...$('#score-tracks').querySelectorAll('select')];
  const history = [];
  let source = null, page = 0, pending, photo, playing = false, recording = false, checked = false, canScan = false;
  let valid = false, saving = false;
  const local = location.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(location.hostname);
  const hint = $('#scan-info');
  const noScan = '사진과 PDF는 인식기를 설치한 로컬 연주대에서 읽을 수 있습니다. 여기서는 MusicXML을 사용해 주세요.';
  async function checkScan() {
    if (checked) return canScan;
    if (local) {
      try {
        const res = await fetch('api/omr', { cache: 'no-store' });
        canScan = res.ok && (await res.json()).available === true;
      } catch { canScan = false; }
    }
    checked = true;
    $('#scan-types').textContent = canScan ? ' · PDF · PNG · JPG' : '';
    hint.textContent = canScan ? '파일을 끌어 놓으세요. 인쇄된 오선보는 이 PC에서 인식합니다. 최대 16MB, PDF 8쪽' : noScan;
    return canScan;
  }
  function buttons() {
    $('#score-open').disabled = $('#score-read').disabled = !!pending;
    $('#score-cancel').hidden = !pending;
    $('#score-play').textContent = playing ? '연주 멈춤' : '국악기로 듣기';
    $('#score-play').classList.toggle('on', playing);
    $('#score-play').disabled = !playing && (!valid || !!pending || recording);
    $('#score-show').disabled = !valid || !!pending || recording;
    $('#score-wav').disabled = !valid || !!pending || saving;
    $('#score-json').disabled = !valid || !!pending;
    $('#score-undo').disabled = !history.length;
  }
  function choices() {
    return { bpm: bpm.valueAsNumber, instruments: inputs().map(s => s.value), exact: range.value === 'exact',
      expression: feel.value === 'score' ? undefined : +feel.value, jangdan: beat.value };
  }
  function prepare() {
    valid = false;
    try {
      const result = arrangeScore(source, manifest, choices());
      const { piece, warnings } = result;
      const notes = piece.events.filter(e => e.main).length;
      const time = Math.round(piece.seconds * 10) / 10;
      const lines = [`${result.score.parts.length}파트 · ${notes}음 · ${time}초`, ...warnings.slice(0, 8)];
      if (warnings.length > 8) lines.push(`외 ${warnings.length - 8}건`);
      showError(notice, lines.join('\n'));
      valid = true;
      return result;
    } catch (error) { showError(notice, error.message, true); }
    finally { buttons(); }
  }
  function undo(edit) {
    if (history.length === 100) history.shift();
    history.push({ edit, page, voice: voice.value });
    $('#score-undo').disabled = false;
  }
  function renderNotes() {
    const track = source.tracks[+voice.value];
    const root = $('#score-notes');
    root.replaceChildren();
    if (!track || track.perc) return;
    const notes = track.notes, total = Math.max(1, Math.ceil(notes.length / pageSize));
    page = Math.min(Math.max(0, page), total - 1);
    $('#score-back').disabled = page === 0;
    $('#score-next').disabled = page + 1 >= total;
    $('#score-page').textContent = `${page + 1} / ${total}`;
    for (let i = page * pageSize; i < Math.min(notes.length, (page + 1) * pageSize); i++) {
      const n = notes[i], row = node('div', '');
      row.className = 'score-cells';
      row.append(node('span', i + 1));
      for (const [key, name] of [['pitch', '음이름'], ['at', '시작 박'], ['dur', '길이']]) {
        const input = document.createElement('input');
        input.setAttribute('aria-label', `${i + 1}번째 ${name}`);
        if (key === 'pitch') { input.value = typeof n.pitch === 'number' ? noteName(Math.round(n.pitch)) : n.pitch; input.maxLength = 5; input.spellcheck = false; }
        else { input.type = 'number'; input.min = key === 'at' ? 0 : .01; input.step = 'any'; input.value = n[key]; }
        let prior;
        input.onfocus = () => { prior = n[key]; };
        input.oninput = () => {
          if (prior !== undefined) { const was = prior; undo(() => { n[key] = was; }); prior = undefined; }
          n[key] = key === 'pitch' ? input.value.trim() : input.valueAsNumber;
          prepare();
        };
        row.append(input);
      }
      const remove = node('button', '삭제');
      remove.setAttribute('aria-label', `${i + 1}번째 음표 삭제`);
      remove.onclick = () => { undo(() => notes.splice(i, 0, n)); notes.splice(i, 1); renderNotes(); prepare(); };
      row.append(remove);
      root.append(row);
    }
  }
  $('#score-back').onclick = () => { page--; renderNotes(); };
  $('#score-next').onclick = () => { page++; renderNotes(); };
  voice.onchange = () => { page = 0; renderNotes(); };
  $('#score-add').onclick = () => {
    const notes = source.tracks[+voice.value].notes;
    const at = notes.reduce((m, n) => Math.max(m, n.at + n.dur), 0);
    undo(() => notes.pop());
    notes.push({ pitch: 'G4', at, dur: 1 });
    page = Math.floor((notes.length - 1) / pageSize);
    renderNotes(); prepare();
    $('#score-notes .score-cells:last-child input')?.focus();
  };
  $('#score-undo').onclick = () => {
    const last = history.pop();
    if (!last) return;
    last.edit(); page = last.page; voice.value = last.voice;
    renderNotes(); prepare();
  };
  function releasePhoto() {
    if (photo) URL.revokeObjectURL(photo);
    photo = null;
    $('#score-photo img').removeAttribute('src');
    $('#score-photo').hidden = true;
    $('#score-photo').open = false;
  }
  function display(parsed, scan, imageFile) {
    source = parsed;
    history.length = 0; page = 0;
    releasePhoto();
    if (imageFile) {
      photo = URL.createObjectURL(imageFile);
      $('#score-photo img').src = photo;
      $('#score-photo').hidden = false;
    }
    $('#score-paste').open = false; work.hidden = false;
    $('#score-title').textContent = source.title;
    $('#score-meta').textContent = [scan && `오선보 인식 · ${scan}쪽`, source.meter, source.bars && `${source.bars}마디`,
      `${source.tracks.length + (source.live?.length ?? 0)}파트`, source.tempo.length && `빠르기 변화 ${source.tempo.length}회`].filter(Boolean).join(' · ');
    bpm.value = source.bpm; beat.value = ''; feel.value = 'score'; range.value = 'auto';
    voice.replaceChildren();
    $('#score-tracks').replaceChildren(...source.tracks.map((track, i) => {
      const label = node('label', ''), select = document.createElement('select');
      const available = track.perc ? manifest.instruments.filter(inst => inst.id === track.instrument) : melody;
      const name = node('span', track.name);
      name.title = track.name;
      select.append(...available.map(inst => option(inst.id, inst.name)), option('off', '연주 안 함'));
      select.value = track.instrument;
      const updateRange = () => {
        const inst = melody.find(inst => inst.id === select.value);
        select.title = inst ? `${inst.name} · ${rangeOf(inst).map(noteName).join('~')}` : '';
      };
      updateRange();
      select.onchange = () => { updateRange(); prepare(); };
      label.append(name, select);
      if (!track.perc) voice.append(option(i, track.name));
      return label;
    }));
    $('#score-editor').hidden = !voice.options.length;
    $('#score-editor').open = !!scan;
    renderNotes();
    showError(message, scan ? '자동 인식은 음이나 쉼표를 놓칠 수 있습니다. 원본과 대조해 음표를 수정한 뒤 들어보세요.' : '');
    prepare();
  }
  beat.append(option('', '추가 안 함'), ...Object.entries(JANGDAN).map(([id, j]) => option(id, j.name)));
  for (const control of [bpm, beat, feel, range]) control.oninput = prepare;
  async function read(input) {
    if (pending) return;
    const controller = pending = new AbortController(), signal = controller.signal;
    const isFile = typeof input !== 'string';
    const name = isFile ? input.name : '';
    const title = name.replace(/\.[^.]+$/, '') || '직접 입력한 악보';
    showError(message, '악보를 읽고 있습니다.'); buttons();
    try {
      let text = input, scan, imageFile;
      if (isFile) {
        if (input.size > FILE_LIMIT) throw new Error('16MB 이하의 파일을 골라 주세요.');
        if (/\.(png|jpe?g|pdf)$/i.test(name)) {
          if (!await checkScan()) throw new Error(noScan);
          showError(message, '이 PC에서 오선보를 인식하고 있습니다. 여러 쪽이면 몇 분 걸릴 수 있습니다.');
          const res = await fetch('api/omr', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: input, signal });
          const result = await res.json();
          if (!res.ok) throw new Error(result.error || '인식에 실패했습니다.');
          scan = result.pages; text = result.xml;
          if (/\.(png|jpe?g)$/i.test(name)) imageFile = input;
        } else {
          const bytes = new Uint8Array(await input.arrayBuffer());
          if (/\.mxl$/i.test(name) || (bytes[0] === 80 && bytes[1] === 75)) text = await readMxl(bytes, new DOMParser());
          else if (/\.(xml|musicxml|json|txt)$/i.test(name)) text = decodeText(bytes);
          else throw new Error('MusicXML, MXL, JSON, TXT 또는 오선보 사진과 PDF를 골라 주세요.');
        }
      }
      if (!signal.aborted) {
        const parsed = readScoreText(text, manifest, { title });
        display(parsed, scan, imageFile);
        $('#score-text').value = '';
      }
    } catch (error) {
      if (!signal.aborted) showError(message, error.message + (source ? ' 이전 악보를 유지했습니다.' : ''), true);
    } finally {
      if (pending === controller) pending = null;
      buttons();
    }
  }
  function cancel() {
    pending?.abort(); pending = null;
    showError(message, '읽기를 취소했습니다.'); buttons();
  }
  $('#score-open').onclick = () => file.click();
  $('#score-cancel').onclick = cancel;
  file.onchange = () => { if (file.files[0]) read(file.files[0]); file.value = ''; };
  box.ondragover = event => { event.preventDefault(); box.classList.add('active'); };
  box.ondragleave = () => box.classList.remove('active');
  box.ondrop = event => {
    event.preventDefault(); box.classList.remove('active');
    const files = event.dataTransfer.files;
    if (files.length === 1) read(files[0]); else showError(message, '악보는 한 번에 하나씩 놓아 주세요.', true);
  };
  $('#score-read').onclick = () => read($('#score-text').value);
  $('#score-clear').onclick = () => {
    if (pending) cancel();
    releasePhoto(); source = null; history.length = 0; valid = false;
    for (const id of ['score-title', 'score-meta', 'score-tracks', 'score-notes', 'score-voice', 'score-message', 'score-notice']) $('#' + id).replaceChildren();
    work.hidden = true; $('#score-text').value = ''; clear(); buttons();
  };
  const use = fn => async () => {
    const result = prepare(); if (!result) return;
    try { await fn(result); } catch (error) { showError(notice, error.message, true); }
  };
  $('#score-show').onclick = use(({ piece }) => show(piece));
  $('#score-play').onclick = () => playing ? stop() : use(({ piece }) => play(piece))();
  $('#score-wav').onclick = use(async ({ piece }) => {
    saving = true; buttons();
    try { await save(piece); } finally { saving = false; buttons(); }
  });
  $('#score-json').onclick = use(({ score }) => download(new Blob([JSON.stringify(score, null, 2)], { type: 'application/json' }), score.title + '.json'));
  return {
    open: checkScan,
    status(on, taking) { playing = on; recording = taking; buttons(); },
  };
}
