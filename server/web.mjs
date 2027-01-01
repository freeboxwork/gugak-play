import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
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
  // 소리가 켜진 화면을 먼저, 없으면 가장 최근에 연 화면 하나에만 보낸다(여러 탭이 겹쳐 울리지 않게)
  const target = () => { const a = [...tabs.values()].reverse(); return a.find(t => t.audio) ?? a[0]; };
  const srv = http.createServer(async (req, res) => {
    try {
      // 다른 웹사이트가 이 서버를 조종하지 못하게 막는다
      if (!HOSTS.includes(req.headers.host) || (req.headers.origin && !HOSTS.some(h => req.headers.origin === `http://${h}`))) return json(res, 403, { error: 'forbidden' });
      const u = new URL(req.url, URL_);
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
          const t = target(); if (!t) return json(res, 200, { ok: false, reason: 'no_tab' });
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
