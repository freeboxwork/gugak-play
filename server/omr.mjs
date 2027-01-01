// 로컬 전용. homr는 별도로 설치하는 CLI이며, 공개 폴더에는 원본도 인식 결과도 두지 않는다.
import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const local = s => fileURLToPath(new URL(s, import.meta.url));
const python = process.env.GUGAK_OMR_PYTHON || local('../raw/omr/venv/' + (process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'));
const prepare = local('../tools/prepare_staff.py');
export const SCAN_LIMIT = 16 * 1024 * 1024;
let busy = false;

export async function omrAvailable() {
  if (!path.isAbsolute(python)) return false;
  try { await access(python); await access(prepare); return true; } catch { return false; }
}
export function scanFormat(b) {
  if (b.subarray(0, 5).toString() === '%PDF-') return 'pdf';
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'jpg';
  throw new Error('오선보를 PDF, PNG 또는 JPG 파일로 골라 주세요.');
}
function run(cwd, args, signal, timeout) {
  return new Promise((resolve, reject) => {
    let out = '', timedOut = false;
    const child = spawn(python, ['-I', '-B', '-X', 'utf8', ...args], {
      cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    });
    const cancel = () => child.kill();
    const timer = setTimeout(() => { timedOut = true; cancel(); }, timeout);
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
    child.stdout.on('data', data => { if (out.length < 64) out += data; });
    child.on('error', () => reject(new Error('악보 인식기를 실행할 수 없습니다. 로컬 설치를 확인해 주세요.')));
    child.on('close', code => {
      clearTimeout(timer); signal.removeEventListener('abort', cancel);
      if (signal.aborted) return reject(new Error('악보 인식을 취소했습니다.'));
      if (timedOut) return reject(new Error('인식 시간이 초과됐습니다. 한 페이지씩 시도해 주세요.'));
      if (code === 11) return reject(new Error('오선보 PDF는 한 번에 1~8쪽을 선택해 주세요.'));
      if (code === 12) return reject(new Error('사진은 3,200만 화소, 한 변 16,000픽셀 이하로 줄여 주세요.'));
      if (code !== 0) return reject(new Error('오선보를 읽지 못했습니다. 선명한 사진이나 잠금이 없는 PDF, MusicXML을 사용해 주세요.'));
      resolve(out.trim());
    });
  });
}

export async function recognize(scan, signal = new AbortController().signal) {
  if (scan.length > SCAN_LIMIT) throw new Error('인식할 파일은 16MB 이하여야 합니다.');
  const name = 'input.' + scanFormat(scan);
  if (!await omrAvailable()) throw new Error('이 컴퓨터에 로컬 악보 인식기가 준비되지 않았습니다.');
  if (busy) throw new Error('다른 악보를 읽고 있습니다. 끝난 뒤 다시 시도해 주세요.');
  busy = true;
  let dir;
  try {
    dir = await mkdtemp(path.join(tmpdir(), 'gugak-omr-'));
    await writeFile(path.join(dir, name), scan, { mode: 0o600 });
    const pages = Number(await run(dir, [prepare, name], signal, 45_000));
    if (!Number.isInteger(pages) || pages < 1 || pages > 8) throw new Error('오선보 페이지를 확인할 수 없습니다.');
    const files = Array.from({ length: pages }, (_, i) => `page-${i + 1}.png`);
    await run(dir, ['-m', 'homr.main', '--no-title', ...files], signal, 120_000 + pages * 45_000);
    const result = path.join(dir, 'page-1.musicxml');
    if ((await stat(result)).size > 8 * 1024 * 1024) throw new Error('악보를 작게 나누어 주세요.');
    return { xml: await readFile(result, 'utf8'), pages };
  } finally {
    try { if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 3 }); }
    finally { busy = false; }
  }
}

export async function handleScan(req, res, json) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return json(res, 200, { available: await omrAvailable() });
  if (req.method !== 'POST') return json(res, 405, { error: '지원하지 않는 요청입니다.' });
  if (req.headers.origin !== 'http://' + req.headers.host || req.headers['content-type'] !== 'application/octet-stream')
    return json(res, 403, { error: '로컬 연주 화면에서 악보를 골라 주세요.' });
  const tooLarge = () => {
    // 수신이 끝나기 전에 거절한 요청의 나머지 본문이 다음 요청과 섞이지 않게 한다.
    res.setHeader('Connection', 'close');
    return json(res, 413, { error: '인식할 파일은 16MB 이하여야 합니다.' });
  };
  if (Number(req.headers['content-length']) > SCAN_LIMIT) return tooLarge();
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > SCAN_LIMIT) return tooLarge();
    chunks.push(chunk);
  }
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  try {
    const result = await recognize(Buffer.concat(chunks), controller.signal);
    if (!res.destroyed) json(res, 200, result);
  } catch (error) {
    if (!res.destroyed) json(res, 400, { error: error.code ? '악보 인식 중에 로컬 파일을 읽지 못했습니다.' : error.message });
  }
}
