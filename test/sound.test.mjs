// 렌더링한 소리를 직접 재는 시험
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises';
import { compile, rangeOf, noteName } from '../public/score.js';
import { takeOf } from '../public/craft.js';
import { renderWav } from '../server/render.mjs';
const PUB = new URL('../public/', import.meta.url), M = JSON.parse(await readFile(new URL('instruments.json', PUB), 'utf8'));
const mel = M.instruments.filter(i => i.kind !== 'perc'), one = (instrument, x) => compile({ bpm: 60, parts: [{ instrument, ...x }] }, M);
function strength(x, hz) { let c = 0, s = 0; for (let i = 0; i < x.length; i++) { const w = Math.sin(Math.PI * i / x.length) ** 2, a = 2 * Math.PI * hz * i / 44100; c += x[i] * w * Math.cos(a); s += x[i] * w * Math.sin(a); } return Math.hypot(c, s); }
function peak(x, midi) { let b = [0, 0]; for (let d = -0.8; d <= 0.8; d += 0.05) { const v = strength(x, 440 * 2 ** ((midi + d - 69) / 12)); if (v > b[0]) b = [v, d]; } return b[1]; }
/** 렌더링한 소리에서 sec초 언저리의 음높이를 잰다(본음에서 몇 반음). 2, 3배음도 함께 본다 */
async function curve(piece, midi, from, to, step = 0.06) {
  const w = await renderWav(piece, PUB), out = []; for (let t = from; t < to; t += step) { const x = new Float32Array(3528); for (let k = 0; k < x.length; k++) x[k] = w.readInt16LE(44 + (Math.round(t * 44100) + k) * 4) / 32768; let b = [0, 0]; const look = (lo, hi, by) => { for (let d = lo; d <= hi + 1e-6; d += by) { const hz = 440 * 2 ** ((midi + d - 69) / 12), v = [1, 2, 3].reduce((a, n) => a + Math.sqrt(strength(x, hz * n)), 0); if (v > b[0]) b = [v, d]; } }; look(-3.6, 3.6, 0.3); look(b[1] - 0.2, b[1] + 0.2, 0.1); out.push(b[1]); } return out;
}
const mid = l => [...l].sort((a, b) => a - b)[l.length >> 1], wide = l => { const s = [...l].sort((a, b) => a - b); return s[Math.floor(s.length * 0.9)] - s[Math.floor(s.length * 0.1)]; };
test('모든 선율악기의 렌더링 음높이가 맞다', async () => {
  for (const i of mel) { const [lo, hi] = rangeOf(i); for (const m of [lo + 2, Math.round((lo + hi) / 2), hi - 2]) {
    const w = await renderWav(one(i.id, { notes: [{ at: 0, dur: 1.4, pitch: m }] }), PUB), x = new Float32Array(44100); for (let k = 0; k < x.length; k++) x[k] = w.readInt16LE(44 + (k + 8820) * 4) / 32768;
    const d = peak(x, m); assert.ok(Math.abs(d) <= 0.2, `${i.id} ${m}: ${d.toFixed(2)}반음 어긋남`);
  } }
});
test('떨림은 모든 선율악기에서 연주자가 직접 떤 녹음이고, 실제로 떨린다', async () => {
  for (const i of mel) {
    const [lo, hi] = rangeOf(i), m = Math.round((lo + hi) / 2), n = noteName(m), f = x => one(i.id, { notes: [{ at: 0, dur: 2.4, pitch: m, ...x }] }), s = f({ vibrato: 0.5 }), deep = f({ vibrato: 1 });
    assert.ok(s.events.some(e => /\/vib/.test(e.file)), i.id); assert.equal(s.events.find(e => e.main).sway, 1); assert.ok(deep.events.some(e => (takeOf(i, 'deep', m) ? /\/deep/ : /\/vib/).test(e.file)), i.id); assert.ok(f({}).events.every(e => !/vib|deep/.test(e.file)));
    const a = await curve(f({}), m, 0.9, 2.1), b = await curve(s, m, 0.9, 2.1); assert.ok(wide(b) > wide(a) + 0.1 || wide(b) >= 0.3, `${i.id} ${n}: 떨림 ${wide(b).toFixed(2)}, 곧은 소리 ${wide(a).toFixed(2)}`); assert.ok(wide(a) < 0.45, `${i.id} ${n}: 곧은 소리가 흔들린다 ${wide(a).toFixed(2)}`);
  }
});
test('추성은 오르고 퇴성은 내리고 꺾는음은 위에서 떨어진다', async () => {
  const f = (id, pitch, orn, dur = 2) => one(id, { notes: [{ at: 0, dur, pitch, orn }] });
  for (const [id, m, orn, dir] of [['piri', 64, 'chuseong', 1], ['piri', 69, 'chuseong', 1], ['piri', 64, 'toeseong', -1], ['piri', 71, 'toeseong', -1], ['haegeum', 62, 'chuseong', 1], ['haegeum', 65, 'toeseong', -1]]) {
    const c = await curve(f(id, m, orn), m, 0.5, 1.88), body = mid(c.slice(0, 12)), end = mid(c.slice(-2)); assert.ok(Math.abs(body) <= 0.35, `${id} ${orn} 몸통 ${body}`); assert.ok((end - body) * dir > 0.35, `${id} ${m} ${orn}: 끝 ${(end - body).toFixed(1)}반음`);
  }
  for (const [id, m] of [['sanjo_gayageum', 62], ['gayageum25', 62], ['geomungo', 47]]) { const c = await curve(f(id, m, '추성'), m, 0.02, 1.9), [a, b] = [mid(c.slice(0, 2)), mid(c.slice(-12))]; assert.ok(b - a > 0.6, `${id} 추성 ${a.toFixed(1)} -> ${b.toFixed(1)}`); }
  for (const [id, m] of [['sanjo_gayageum', 62], ['gayageum25', 62], ['ajaeng', 60]]) { const c = await curve(f(id, m, '꺾는음'), m, 0.05, 1.9); assert.ok(Math.max(...c.slice(0, 8)) - Math.min(...c.slice(8)) > 0.6, `${id} 꺾는음 ${c.map(x => x.toFixed(1)).join(' ')}`); }
});
test('긴 음은 녹음 여러 도막을 빈틈없이 잇는다', async () => {
  for (const i of mel.filter(i => i.kind !== 'pluck')) { const [lo, hi] = rangeOf(i), m = Math.round((lo + hi) / 2); for (const vibrato of [0, 0.5]) {
    const p = one(i.id, { notes: [{ at: 0, dur: 12, pitch: m, vibrato }] }), e = p.events; assert.ok(e.length > 1, i.id); assert.equal(e.filter(x => x.main).length, 1); assert.ok(Math.abs(e[0].span - 12) < 1e-9);
    for (let k = 1; k < e.length; k++) assert.ok(e[k].t <= e[k - 1].t + e[k - 1].d + 1e-6 && e[k].t > e[k - 1].t, `${i.id} ${k}`); assert.ok(Math.abs(e.at(-1).t + e.at(-1).d - 12) < 0.01, i.id);
    const w = await renderWav(p, PUB), l = []; for (let t = 0.3; t < 11.9; t += 0.05) { let s = 0; for (let k = 0; k < 2205; k++) s += (w.readInt16LE(44 + (Math.round(t * 44100) + k) * 4) / 32768) ** 2; l.push(Math.sqrt(s / 2205)); } assert.ok(Math.min(...l) > mid(l) * 0.4, `${i.id} ${vibrato}: 가장 작은 곳 ${(Math.min(...l) / mid(l)).toFixed(2)}`);
  } }
});
