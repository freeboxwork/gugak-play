import { readFile } from 'node:fs/promises';
import { MPEGDecoder } from 'mpg123-decoder';
import { durationOf, tail } from '../public/score.js';
import { lineAt } from '../public/craft.js';
import { align, biquad, convolveInto, impulse, OPEN, seatImpulse, seatSend, SPACES } from '../public/dsp.js';
import { seatOf } from '../public/live.js';

const SR = 44100, cache = new Map();
async function sample(root, file) {
  if (!cache.has(file)) {
    const d = new MPEGDecoder(); await d.ready;
    const r = d.decode(new Uint8Array(await readFile(new URL(`samples/${file}`, root)))); d.free();
    if (r.sampleRate !== SR) throw new Error(`${file}: 표본화율 ${r.sampleRate}`);
    cache.set(file, r.channelData[0]);
  }
  return cache.get(file);
}

/** 컴파일된 악보 -> 16비트 스테레오 WAV. 공간(space)을 정하지 않으면 울림을 넣지 않는다. */
export async function renderWav(piece, root) {
  const space = SPACES[piece.space] ?? SPACES.none, N = Math.ceil(durationOf(piece) * SR), L = new Float32Array(N), R = new Float32Array(N);
  const last = new Map(); // 파트마다 방금 낸 도막
  const dl = space.wet && new Float32Array(N), dr = space.wet && !space.seats && new Float32Array(N);
  // 무대에서는 같은 자리의 소리를 모아 그 자리의 울림을 한 번에 입힌다. 긴 곡에서도 자리 수만큼 메모리를 늘리지 않는다.
  const groups = new Map();
  for (const e of piece.events) { const at = space.seats ? seatOf(e) : null, key = String(at); if (!groups.has(key)) groups.set(key, { at, events: [] }); groups.get(key).events.push(e); }
  const near = space.seats && new Float32Array(N);
  for (const { at, events } of groups.values()) { for (const e of events) {
    const was = last.get(e.part), x = await sample(root, e.file), from = (e.offset ?? 0) + (e.seg && was ? align({ x: was.x, at: was.from + (e.t - was.e.t) * was.e.rate, rate: was.e.rate }, { x, at: e.offset ?? 0, rate: e.rate }, e.midi, SR) : 0), t = tail(e), n0 = Math.round(e.t * SR), hold = t.hold * SR, fade = t.fade * SR; last.set(e.part, { e, x, from });
    const a = (e.pan + 1) * Math.PI / 4, gl = at ? 0 : Math.cos(a) * e.gain, gr = at ? 0 : Math.sin(a) * e.gain, far = at && seatSend(at) * (e.send ?? 1) * e.gain;
    const filters = [e.tone < OPEN && biquad('lowpass', e.tone, SR), e.shelf && biquad('highshelf', 2600, SR, e.shelf)].filter(Boolean).map(c => ({ c, x1: 0, x2: 0, y1: 0, y2: 0 }));
    for (let i = 0, pos = from * SR; i < hold + fade && n0 + i < N && pos < x.length - 1; i++) {
      const k = pos | 0; let s = (x[k] + (x[k + 1] - x[k]) * (pos - k)) * (i < hold ? 1 : 1 - (i - hold) / fade);
      if (e.env) s *= lineAt(e.env, Math.min(i, hold) / SR);
      for (const f of filters) { const y = f.c[0] * s + f.c[1] * f.x1 + f.c[2] * f.x2 - f.c[3] * f.y1 - f.c[4] * f.y2; f.x2 = f.x1; f.x1 = s; f.y2 = f.y1; f.y1 = y; s = y; }
      if (near) { near[n0 + i] += s * e.gain; dl[n0 + i] += s * far; pos += e.rate; continue; }
      L[n0 + i] += s * gl; R[n0 + i] += s * gr;
      if (dl) { dl[n0 + i] += s * gl * (e.send ?? 1); dr[n0 + i] += s * gr * (e.send ?? 1); }
      pos += e.rate;
    }
  }
    if (at) { const [hl, hr] = seatImpulse(at, SR); convolveInto(L, R, near, hl, hr, 1); near.fill(0); }
  }
  if (space.wet) {
    const [hl, hr] = impulse(space, SR), none = new Float32Array(1);
    if (near) convolveInto(L, R, dl, hl, hr, space.wet); // 무대의 울림은 좌우에 같은 크기로 보낸다
    else { convolveInto(L, R, dl, hl, none, space.wet); convolveInto(L, R, dr, none, hr, space.wet); }
  }
  let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  const g = pk > 0.89 ? 0.89 / pk : 1, b = Buffer.alloc(44 + N * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + N * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) { b.writeInt16LE(Math.round(L[i] * g * 32767), 44 + i * 4); b.writeInt16LE(Math.round(R[i] * g * 32767), 46 + i * 4); }
  return b;
}
