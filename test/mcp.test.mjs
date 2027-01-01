import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { rm, stat } from 'node:fs/promises'; import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js'; import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const PORT = 4991, url = `http://127.0.0.1:${PORT}`, mk = async () => { const c = new Client({ name: 't', version: '1' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../server/mcp.mjs', import.meta.url))], env: { ...process.env, GUGAK_PORT: String(PORT) }, stderr: 'ignore' })); return c; };
const call = async (c, name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return [r.content[0].text, !!r.isError]; };
const raw = (path, o = {}, body) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: PORT, path, ...o }, s => { s.resume(); ok(s.statusCode); }); r.on('error', no); r.end(body); });
test('MCP로 악기를 고르고 연주한다', async t => {
  const c = await mk(); t.after(() => c.close());
  assert.deepEqual((await c.listTools()).tools.map(t => t.name).sort(), ['app_status', 'list_instruments', 'open_app', 'play_score', 'render_audio', 'stop']);
  const li = JSON.parse((await call(c, 'list_instruments'))[0]); assert.equal(li.instruments.length, 13); assert.match(li.credit, /공공누리/); assert.ok(li.instruments.find(i => i.id === 'geomungo').techniques.includes('슬기둥')); assert.equal(li.jangdan.length, 15); assert.equal(li.modes.length, 5);
  const score = { title: 'mcp시험', bpm: 90, parts: [{ instrument: 'haegeum', melody: 'D4:1 E4:1 G4:2~' }, { instrument: 'janggu', jangdan: { name: '굿거리', repeat: 1 } }] };
  let [m, bad] = await call(c, 'play_score', score); assert.ok(bad); assert.match(m, /열린 연주 화면이 없습니다/);
  [m, bad] = await call(c, 'play_score', { parts: [{ instrument: 'danso', melody: 'C1' }] }); assert.ok(bad); assert.match(m, /음역/);
  const f = JSON.parse((await call(c, 'render_audio', { ...score, filename: '../../mcp시험' }))[0]); assert.match(f.file.replaceAll('\\', '/'), /\/output\/[^/]+\.wav$/); assert.ok((await stat(f.file)).size > 5e5); await rm(f.file);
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
  assert.ok(!(await call(c, 'stop'))[1]); await rd.cancel(); await loop;
  // 다른 웹사이트나 바깥 파일 접근은 막는다
  assert.equal(await raw('/api/status', { headers: { host: 'evil.example' } }), 403);
  assert.equal(await raw('/api/send', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' } }, '{}'), 403);
  assert.equal(await raw('/api/send', { method: 'POST', headers: { 'content-type': 'text/plain' } }, '{}'), 415);
  assert.equal(await raw('/..%2fpackage.json'), 404); assert.equal(await raw('/..%5c.mcp.json'), 404); assert.equal(await raw('/instruments.json'), 200); assert.equal(await raw('/art/ilwol.webp'), 200); assert.equal(await raw('/art/pattern/chilbo.svg'), 200);
});
