import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { handleScan } from './omr.mjs';
export const PORT = Number(process.env.GUGAK_PORT ?? 4178), URL_ = `http://127.0.0.1:${PORT}`;
const PUB = fileURLToPath(new URL('../public/', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];

/** 앱 화면을 내보내고, AI의 연주 명령을 열린 화면으로 전달한다. 이 컴퓨터에서만 접속된다. */
export function startWeb() {
  const tabs = new Map(), wait = new Map(); let seq = 0;
  const json = (res, code, o) => { res.writeHead(code, { 'content-type': MIME['.json'] }); res.end(JSON.stringify(o)); };
  const body = req => new Promise((ok, no) => {
    const c = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > 4e6) { no(new Error('요청이 너무 큽니다')); req.destroy(); } else c.push(d); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(c) || '{}')); } catch (e) { no(e); } }); req.on('error', no);
  });
  const status = () => ({ app: 'gugak-play', tabs: tabs.size, audio: [...tabs.values()].some(t => t.audio), playing: [...tabs.values()].some(t => t.playing) });
  // 새 탭을 열어도 연주 중인 탭에서 멈추거나 곡을 바꾼다. 새 곡은 소리가 켜진 탭에서만 시작한다.
  const target = type => {
    const a = [...tabs.values()].reverse();
    return a.find(t => t.playing && (type === 'stop' || t.audio)) ?? a.find(t => t.audio) ?? a[0];
  };
  const srv = http.createServer(async (req, res) => {
    try {
      // 다른 웹사이트가 이 서버를 조종하지 못하게 막는다
      if (!HOSTS.includes(req.headers.host) || (req.headers.origin && !HOSTS.some(h => req.headers.origin === `http://${h}`))) return json(res, 403, { error: 'forbidden' });
      const u = new URL(req.url, URL_);
      if (u.pathname === '/local-songs.json') return json(res, 200, await readFile(path.join(PUB, 'local-songs.json'), 'utf8').then(JSON.parse).catch(() => [])); // 내 컴퓨터에만 두는 곡. 없으면 빈 목록
      if (u.pathname === '/api/omr') return await handleScan(req, res, json);
      if (u.pathname === '/api/status') return json(res, 200, status());
      if (u.pathname === '/api/events') {
        const id = String(++seq), tab = { id, res, audio: false, playing: false };
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        res.write(`data: ${JSON.stringify({ type: 'hello', id })}\n\n`); tabs.set(id, tab);
        const ping = setInterval(() => res.write(': ping\n\n'), 20000);
        res.on('close', () => { clearInterval(ping); tabs.delete(id); }); return;
      }
      if (req.method === 'POST') {
        if (!/^application\/json/.test(req.headers['content-type'] ?? '')) return json(res, 415, { error: 'json만 받습니다' });
        const b = await body(req);
        if (u.pathname === '/api/state') { const t = tabs.get(String(b.id)); if (t) { t.audio = !!b.audio; t.playing = !!b.playing; } return json(res, 200, { ok: !!t }); }
        if (u.pathname === '/api/ack') { wait.get(b.cmd)?.(b); return json(res, 200, { ok: true }); }
        if (u.pathname === '/api/send') {
          const t = target(b.type); if (!t) return json(res, 200, { ok: false, reason: 'no_tab' });
          const cmd = `c${++seq}`, ack = new Promise(r => { wait.set(cmd, r); setTimeout(r, 6000, { ok: false, reason: 'timeout' }); });
          t.res.write(`data: ${JSON.stringify({ ...b, cmd })}\n\n`);
          const r = await ack; wait.delete(cmd); return json(res, 200, r);
        }
        return json(res, 404, { error: 'not found' });
      }
      const f = path.normalize(path.join(PUB, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname)));
      if (!f.startsWith(PUB) || !MIME[path.extname(f)]) return json(res, 404, { error: 'not found' });
      const d = await readFile(f); res.writeHead(200, { 'content-type': MIME[path.extname(f)], 'cache-control': 'no-cache' }); res.end(d);
    } catch (e) { if (!res.headersSent) json(res, e.code === 'ENOENT' ? 404 : 400, { error: e.code === 'ENOENT' ? 'not found' : e.message }); }
  });
  return new Promise((ok, no) => { srv.once('error', no); srv.listen(PORT, '127.0.0.1', () => ok(srv)); });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]))
  startWeb().then(() => console.log(`국악 연주대: ${URL_}`), e => { console.error(e.code === 'EADDRINUSE' ? `이미 실행 중입니다: ${URL_}` : e); process.exit(1); });
