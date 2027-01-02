import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { readFile, rm, stat } from 'node:fs/promises'; import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js'; import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const PORT = 4991, url = `http://127.0.0.1:${PORT}`, mk = async () => { const c = new Client({ name: 't', version: '1' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../server/mcp.mjs', import.meta.url))], env: { ...process.env, GUGAK_PORT: String(PORT) }, stderr: 'ignore' })); return c; };
const call = async (c, name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return [r.content[0].text, !!r.isError]; };
const raw = (path, o = {}, body) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: PORT, path, ...o }, s => { s.resume(); ok(s.statusCode); }); r.on('error', no); r.end(body); });
test('MCP로 악기를 고르고 연주한다', async t => {
  const c = await mk(); t.after(() => c.close());
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(c.getServerVersion().version, pkg.version);
  assert.deepEqual((await c.listTools()).tools.map(t => t.name).sort(), ['app_status', 'import_score', 'list_instruments', 'open_app', 'play_score', 'render_audio', 'stop']);
  const imported = JSON.parse((await call(c, 'import_score', {
    text: '<score-partwise><part id="P1"><measure><note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration></note><note><rest/><duration>1</duration></note></measure></part></score-partwise>',
    instruments: ['daegeum'], bpm: 120, expression: .65, title: '한 음과 쉼표',
  }))[0]);
  assert.equal(imported.notes, 1); assert.equal(imported.seconds, 1); assert.equal(imported.score.parts[0].instrument, 'daegeum');
  assert.equal(imported.score.expression, .65); assert.equal(imported.score.title, '한 음과 쉼표');
  assert.equal((await call(c, 'import_score', { text: 'D2', instruments: ['sogeum'], exact: true }))[1], true);
  const li = JSON.parse((await call(c, 'list_instruments'))[0]); assert.equal(li.instruments.length, 15); assert.match(li.credit, /공공누리/); assert.ok(li.instruments.find(i => i.id === 'geomungo').techniques.includes('슬기둥')); assert.equal(li.jangdan.length, 15); assert.equal(li.modes.length, 5);
  assert.equal(li.instruments.filter(i => !i.source).length, 13);
  assert.equal(li.instruments.find(i => i.id === 'piano').keys, 88);
  assert.equal(li.instruments.find(i => i.id === 'drums').drum_map.length, 61);
  assert.equal(li.beats.length, 6); assert.match(li.sound_credit, /Sound/);
  assert.equal(li.live.rhythms.length, 23); assert.equal(li.live.melodies.length, 37); assert.equal(li.live.songs.length, 15); assert.ok(li.live.songs.every(s => s.key && s.parts[0] === 0)); assert.ok(li.live.melodies.every(m => m.goes_with)); assert.equal(li.live.rhythms[0].bpm_range, '125~156');
  const band = JSON.parse((await call(c, 'render_audio', { filename: 'mcp실연', bpm: 140, space: 'stage', parts: [{ instrument: 'live', live: [{ name: '드렁갱이 1장', beats: 24 }, { name: '아쟁 민속악 1', at: 8 }] }] }))[0]);
  try { assert.equal(band.credit, li.live.credit); assert.ok(Math.abs(band.score_seconds - 24 * 60 / 140) < .01); } finally { await rm(band.file); }
  const wrong = await call(c, 'render_audio', { filename: 'mcp실연', bpm: 100, parts: [{ instrument: 'live', live: { name: '드렁갱이 1장' } }] }); assert.ok(wrong[1]); assert.match(wrong[0], /125~156 BPM/);
  const score = { title: 'mcp시험', bpm: 90, parts: [{ instrument: 'haegeum', melody: 'D4:1 E4:1 G4:2~' }, { instrument: 'janggu', jangdan: { name: '굿거리', repeat: 1 } }] };
  let [m, bad] = await call(c, 'play_score', score); assert.ok(bad); assert.match(m, /열린 연주 화면이 없습니다/);
  [m, bad] = await call(c, 'play_score', { parts: [{ instrument: 'danso', melody: 'C1' }] }); assert.ok(bad); assert.match(m, /음역/);
  const f = JSON.parse((await call(c, 'render_audio', { ...score, filename: '../../mcp시험' }))[0]); assert.match(f.file.replaceAll('\\', '/'), /\/output\/[^/]+\.wav$/); assert.ok((await stat(f.file)).size > 5e5); await rm(f.file);
  const jing = JSON.parse((await call(c, 'render_audio', { filename: 'mcp여운', bpm: 60, parts: [{ instrument: 'jing', melody: '징 R:2' }] }))[0]);
  try {
    assert.equal(jing.score_seconds, 3); assert.equal(jing.seconds, 9);
    assert.equal((await stat(jing.file)).size, 44 + jing.seconds * 44100 * 4);
  } finally { await rm(jing.file); }
  const fusion = { bpm: 120, parts: [
    { instrument: 'piano', chords: { symbols: 'Dm7', style: 'arp', beats: 4 } },
    { instrument: 'drums', beat: { rows: [{ stroke: 'kick', pattern: 'X... .... x... ....' }] }, notes: [{ at: 1, stroke: 38 }] },
    { instrument: 'sanjo_gayageum', melody: 'A4:2 D4:2' },
  ] };
  const mix = JSON.parse((await call(c, 'render_audio', { ...fusion, filename: 'mcp퓨전' }))[0]);
  try {
    assert.equal(mix.score_seconds, 2); assert.equal(mix.notes, 14);
    assert.equal(mix.credit, [li.credit, li.piano_credit, li.drum_credit].join('\n'));
    assert.equal((await stat(mix.file)).size, 44 + Math.round(mix.seconds * 44100) * 4);
  } finally { await rm(mix.file); }
  const alternate = JSON.parse((await call(c, 'render_audio', { ...fusion, sample_bank: 'sound', rhythm: 'none', filename: 'mcp퓨전선율' }))[0]);
  try {
    assert.equal(alternate.notes, 11); assert.equal(alternate.credit, li.credit + '\n' + li.sound_credit);
  } finally { await rm(alternate.file); }
  // 새 표기가 MCP를 거쳐도 사라지지 않는다
  const g = JSON.parse((await call(c, 'render_audio', { filename: 'mcp주법', mode: '계면조', tonic: 'D4', space: 'hall', humanize: 0.4, parts: [{ instrument: 'sanjo_gayageum', notes: [{ at: 0, pitch: 'D4', tech: '연튕김', orn: '퇴성', vibrato_hz: 4 }] }] }))[0]); assert.equal(g.notes, 1); assert.equal(g.notice.length, 2); await rm(g.file);
  [m, bad] = await call(c, 'play_score', { space: '동굴', parts: [{ instrument: 'danso', melody: 'A4' }] }); assert.ok(bad); assert.match(m, /모르는 공간/);
  // 두 번째 AI가 붙어도 같은 앱을 함께 쓴다
  const c2 = await mk(); t.after(() => c2.close()); assert.equal(JSON.parse((await call(c2, 'app_status'))[0]).url, url);
  // 화면 흉내: 명령을 받고 응답한다
  const es = await fetch(`${url}/api/events`), rd = es.body.getReader(), dec = new TextDecoder(); let got = [];
  const post = (p, b) => fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  const loop = (async () => { try { for (let buf = ''; ;) { const { value, done } = await rd.read(); if (done) return; buf += dec.decode(value); const p = buf.split('\n\n'); buf = p.pop(); for (const x of p) if (x.startsWith('data: ')) { const d = JSON.parse(x.slice(6)); got.push(d); if (d.cmd) await post('/api/ack', { cmd: d.cmd, ok: d.type === 'stop' || got.filter(g => g.type === 'play').length > 1, reason: 'audio_locked' }); } } } catch {} })();
  [m, bad] = await call(c2, 'play_score', score); assert.ok(bad); assert.match(m, /소리 켜기/);
  [m, bad] = await call(c2, 'play_score', score); assert.ok(!bad, m); assert.match(m, /연주를 시작했습니다.*음 11개/); assert.equal(got.at(-1).piece.events.filter(e => e.main).length, 11);
  const plain = got.at(-1).piece.events;
  [m, bad] = await call(c2, 'play_score', imported.score); assert.ok(!bad, m);
  assert.equal(got.at(-1).piece.events[0].inst, 'daegeum'); assert.equal(got.at(-1).piece.seconds, 1);
  const express = { ...score, expression: .75, space: 'room', parts: score.parts.map((p, distance) => ({ ...p, distance })) };
  [m, bad] = await call(c2, 'play_score', express); assert.ok(!bad, m);
  const vivid = got.at(-1).piece.events;
  assert.ok(vivid.find(e => e.part === 0).send < vivid.find(e => e.part === 1).send);
  assert.notDeepEqual(vivid[0].env, plain[0].env);
  assert.ok(vivid.some(e => e.b === 1 && e.t !== 60 / score.bpm));
  const rendered = JSON.parse((await call(c, 'render_audio', { ...express, filename: 'mcp표현' }))[0]);
  try { assert.equal(rendered.notes, 11); assert.ok(rendered.seconds > rendered.score_seconds); } finally { await rm(rendered.file); }
  [m, bad] = await call(c2, 'play_score', fusion); assert.ok(!bad, m); assert.match(m, /음 14개/);
  assert.equal(got.at(-1).piece.events.find(e => e.stroke === 'snare').midi, 38);
  // 다른 탭에서 소리를 켜더라도 먼저 연주하던 탭으로 멈춤 명령이 가야 한다.
  await post('/api/state', { id: got[0].id, audio: true, playing: true });
  const second = (await fetch(url + '/api/events')).body.getReader();
  const hello = JSON.parse(dec.decode((await second.read()).value).slice(6));
  await post('/api/state', { id: hello.id, audio: true, playing: false });
  const other = second.read().then(({ value }) => {
    if (value) return post('/api/ack', { cmd: JSON.parse(dec.decode(value).slice(6)).cmd, ok: true });
  });
  const stopped = await call(c, 'stop');
  await second.cancel(); await other; await rd.cancel(); await loop;
  assert.equal(stopped[1], false); assert.equal(got.at(-1).type, 'stop');
  // 다른 웹사이트나 바깥 파일 접근은 막는다
  assert.equal(await raw('/api/status', { headers: { host: 'evil.example' } }), 403);
  const omr = await fetch(url + '/api/omr');
  assert.equal(typeof (await omr.json()).available, 'boolean'); assert.equal(omr.headers.get('cache-control'), 'no-store');
  assert.equal(await raw('/api/omr', { method: 'POST', headers: { 'content-type': 'application/octet-stream' } }, 'abc'), 403);
  assert.equal(await raw('/api/omr', { method: 'POST', headers: { origin: url, 'content-type': 'application/octet-stream' } }, 'abc'), 400);
  assert.equal(await raw('/api/omr', { method: 'POST', headers: { origin: url, 'content-type': 'application/octet-stream', 'content-length': 17000000 } }), 413);
  assert.equal(await raw('/api/send', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' } }, '{}'), 403);
  assert.equal(await raw('/api/send', { method: 'POST', headers: { 'content-type': 'text/plain' } }, '{}'), 415);
  assert.equal(await raw('/..%2fpackage.json'), 404); assert.equal(await raw('/..%5c.mcp.json'), 404); assert.equal(await raw('/instruments.json'), 200); assert.equal(await raw('/art/ilwol.webp'), 200); assert.equal(await raw('/art/pattern/chilbo.svg'), 200);
});
