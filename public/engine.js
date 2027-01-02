// Web Audio 샘플러
import { durationOf, tail } from './score.js';
import { lineAt } from './craft.js';
import { align, impulse, OPEN, seatImpulse, seatSend, SPACES } from './dsp.js';
import { seatOf } from './live.js';

/** 소리 길을 만든다: 마른 소리 + 공간의 울림 -> 한계 장치. 화면 연주와 WAV 저장이 같이 쓴다. */
function wire(c) {
  const bus = c.createGain(), wet = c.createGain(), rv = c.createConvolver(), lim = c.createDynamicsCompressor();
  lim.threshold.value = -9; lim.ratio.value = 6; lim.attack.value = 0.004;
  bus.connect(lim); rv.connect(wet).connect(lim);
  const seats = new Map(); let stage = false;
  const stereo = (node, ir) => { const b = c.createBuffer(2, ir[0].length, c.sampleRate); ir.forEach((x, k) => b.copyToChannel(x, k)); node.normalize = false; node.buffer = b; };
  /** 무대에서는 악기마다 제자리에서 울린다. 다른 공간에서는 null */
  const seat = e => {
    if (!stage) return null;
    const at = seatOf(e), key = at.join();
    if (!seats.has(key)) { const node = c.createConvolver(); stereo(node, seatImpulse(at, c.sampleRate)); node.connect(bus); seats.set(key, { node, send: seatSend(at) }); }
    return seats.get(key);
  };
  const space = id => { const s = SPACES[id] ?? SPACES.none; stage = !!s.seats; wet.gain.value = s.wet; if (s.wet) { stereo(rv, impulse(s, c.sampleRate)); } };
  return { bus, rv, out: lim, space, seat };
}

/** 녹음 한 도막. d가 없으면 손을 뗄 때까지(또는 녹음 끝까지) 이어진다. offset은 녹음의 어디서부터 쓸지, was는 이어 받을 앞 도막, env는 음 안에서 세기가 움직이는 꺾은선이다.
 *  음높이는 연주자(화면 앞의 사람)가 손으로 밀거나 누를 때만 움직인다. bend는 그 손짓을 녹음해 다시 들려줄 때 쓴다. */
function sing(c, w, buf, e, when, was) {
  if (e.seg && was) { const t = when - was.t0, r = was.e.rate ?? 1; if (t > 0) e = { ...e, offset: (e.offset ?? 0) + align({ x: was.pcm, at: (was.e.offset ?? 0) + t * r, rate: r }, { x: buf.getChannelData(0), at: e.offset ?? 0, rate: e.rate ?? 1 }, e.midi, buf.sampleRate) }; }
  const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(), gain = e.gain ?? 0.8, t = e.d ? tail(e) : null, over = t && t.hold < (buf.duration - (e.offset ?? 0)) / (e.rate ?? 1) ? when + t.hold : Infinity;
  s.buffer = buf; s.playbackRate.value = e.rate ?? 1; p.pan.value = e.pan ?? 0;
  g.gain.setValueAtTime(gain * lineAt(e.env, 0), when); for (const [x, k] of e.env ?? []) if (x && when + x < over) g.gain.linearRampToValueAtTime(gain * k, when + x);
  if (e.bend?.length) { s.detune.setValueAtTime(e.bend[0][1] * 100, when); for (const [x, k] of e.bend) s.detune.linearRampToValueAtTime(k * 100, when + x); }
  let node = s;
  if (e.tone < OPEN) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = e.tone; f.Q.value = -3.0103; node = node.connect(f); }
  if (e.shelf) { const f = c.createBiquadFilter(); f.type = 'highshelf'; f.frequency.value = 2600; f.gain.value = e.shelf; node = node.connect(f); }
  // 거리마다 직접음과 잔향의 비율만 달리하고 한 공간의 잔향기를 공유한다.
  const seat = w.seat(e), amount = seat ? seat.send * (e.send ?? 1) : e.send, from = seat ? g : p;
  node.connect(g); if (seat) g.connect(seat.node); else g.connect(p).connect(w.bus);
  if (amount === undefined) from.connect(w.rv);
  else { const send = c.createGain(); send.gain.value = amount; from.connect(send).connect(w.rv); }
  s.start(when, e.offset ?? 0);
  const end = x => { try { s.stop(x); } catch {} };
  const v = {
    e, t0: when, pcm: buf.getChannelData(0),
    bend: (x, sec = 0.02) => { s.detune.cancelScheduledValues(c.currentTime); s.detune.setTargetAtTime(x * 100, c.currentTime, sec); },
    stop: (at = c.currentTime, fade = 0.09) => { const x = Math.max(at, c.currentTime); if (x >= over) return; g.gain.cancelScheduledValues(x); g.gain.setValueAtTime(gain * lineAt(e.env, x - when), x); g.gain.linearRampToValueAtTime(0, x + fade); end(x + fade + 0.02); }, // 이미 잦아드는 도막은 그대로 둔다
    kill: () => { g.gain.cancelScheduledValues(0); g.gain.setTargetAtTime(0, c.currentTime, 0.02); end(c.currentTime + 0.12); },
  };
  s.onended = () => v.ended?.();
  if (over < Infinity) { g.gain.setValueAtTime(gain * lineAt(e.env, t.hold), over); g.gain.linearRampToValueAtTime(0, over + t.fade); end(over + t.fade + 0.02); }
  return v;
}

/** 손으로 내는 한 음. 녹음 여러 도막이 한 음처럼 함께 움직인다. swap으로 다른 녹음(떠는 소리, 끝을 올리는 소리)으로 겹쳐 넘어간다 */
export class Note {
  constructor(eng, list, at) { Object.assign(this, { eng, t0: at, x: 0, parts: [] }); this.add(list, at); }
  add(list, at) { this.parts = this.parts.filter(v => this.eng.live.has(v)); for (const e of list) { const v = this.eng.voice(this.x ? { ...e, bend: [[0, this.x]] } : e, at + e.at, this.last); if (v) { this.parts.push(v); this.last = v; } } }
  get live() { return this.parts.some(v => this.eng.live.has(v)); }
  bend(x, sec) { this.x = x; for (const v of this.parts) v.bend(x, sec); }
  stop(at, fade) { for (const v of this.parts) v.stop(at, fade); }
  swap(list, fade) { const now = this.eng.ctx.currentTime; this.stop(now, fade); this.add(list, now); return now; }
}

/** 긴 곡을 WAV로 만들 때 아직 시작하지 않은 소리의 처리 비용을 줄이기 위해 6초씩 예약한다.
 * 같은 OfflineAudioContext 안에서 앞 음의 여운, 이음새와 공간 울림을 유지한다. */
export async function renderOffline(ctx, events, schedule) {
  if (events.length < 250 || !ctx.suspend || !ctx.resume) {
    for (const e of events) schedule(e);
    return ctx.startRendering();
  }
  const span = 6, batches = new Map(), pending = [];
  for (const e of events) {
    const start = Math.floor(e.t / span) * span;
    if (!batches.has(start)) batches.set(start, []);
    batches.get(start).push(e);
  }
  for (const [start, batch] of batches) {
    if (!start) { for (const e of batch) schedule(e); continue; }
    // 브라우저가 처리 단위에 맞춰 정지 시각을 반올림해도 첫 음을 놓치지 않도록 앞서 예약한다.
    pending.push(ctx.suspend(start - .1).then(() => {
      for (const e of batch) schedule(e);
      return ctx.resume();
    }));
  }
  const [audio] = await Promise.all([ctx.startRendering(), ...pending]);
  return audio;
}

export class Engine {
  constructor(base = 'samples/') { this.base = base; this.buf = new Map(); this.live = new Set(); this.timers = []; this.room = 'room'; this.runs = new Map(); }
  get ready() { return this.ctx?.state === 'running'; }
  async unlock() {
    if (!this.ctx) {
      const c = this.ctx = new AudioContext({ latencyHint: 'interactive' }); this.w = wire(c); this.w.space(this.room);
      this.meter = c.createAnalyser(); this.meter.fftSize = 2048; this.w.out.connect(this.meter); this.w.out.connect(c.destination);
    }
    // 사용자 클릭 없이 부르면 resume()이 끝나지 않을 수 있어 기다림에 한도를 둔다
    if (!this.ready) await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 400))]);
    return this.ready;
  }
  space(id) { this.room = id; this.w?.space(id); }
  load(file) {
    if (!this.buf.has(file)) {
      const p = fetch(this.base + file).then(r => { if (!r.ok) throw new Error(`${file} ${r.status}`); return r.arrayBuffer(); }).then(b => this.ctx.decodeAudioData(b)).then(b => (p.done = b));
      p.catch(() => { if (this.buf.get(file) === p) this.buf.delete(file); }); this.buf.set(file, p);
    }
    return this.buf.get(file);
  }
  has(files) { return files.every(f => this.buf.get(f)?.done); }
  /** 이 파일들과 지금 연주 중인 곡의 음원만 남기고 메모리에서 내린다 */
  keep(files) { const k = new Set(files); for (const r of this.runs.values()) for (const f of [...r.files ?? [], ...[...r.piece.events, ...r.next?.events ?? []].map(e => e.file)]) k.add(f); for (const f of this.buf.keys()) if (!k.has(f)) this.buf.delete(f); }
  voice(e, when = this.ctx.currentTime, was) {
    const b = this.buf.get(e.file)?.done; if (!b) return null;
    const v = sing(this.ctx, this.w, b, e, when, was); this.live.add(v); v.ended = () => this.live.delete(v); return v;
  }
  /** 컴파일된 악보 재생. 0.5초 앞까지만 미리 예약해 긴 곡도 가볍게 돈다.
   *  slot이 다르면 함께 울린다(장단을 깔고 곡을 얹는 식). loop면 piece.cycle초마다 되풀이하고, 도는 동안 run.next로 가락을 바꿀 수 있다. turn은 되풀이할 때마다 다음에 울릴 묶음을 새로 준다. */
  async play(piece, { slot = 'song', loop = false, onNote, onStart, onEnd, turn, volume = 1, preload = [] } = {}) {
    this.stop(slot); const run = { volume, piece, voices: new Set(), timers: new Set(), last: new Map() }; this.runs.set(slot, run);
    const files = run.files = new Set([...preload, ...piece.events.map(e => e.file)]);
    try { await Promise.all([...files].map(f => this.load(f))); }
    catch (err) { if (this.runs.get(slot) === run) this.stop(slot); throw err; }
    if (this.runs.get(slot) !== run) return false;
    run.t0 = this.ctx.currentTime + 0.12; let i = 0; if (piece.space) this.w.space(piece.space);
    const duration = loop ? Infinity : durationOf(piece, this.room);
    const tick = () => {
      const now = this.ctx.currentTime;
      for (;;) {
        if (i >= run.piece.events.length) {
          if (!loop || run.t0 + run.piece.cycle >= now + 0.5) break; // 다음 묶음은 시작하기 직전에 정해, 그사이 바꾼 것을 담는다
          i = 0; run.t0 += run.was = run.piece.cycle; run.piece = run.next ?? turn?.() ?? run.piece; run.next = null; if (!run.piece.events.length) break;
        }
        const e = run.piece.events[i], at = run.t0 + e.t; if (at >= now + 0.5) break; i++;
        const v = this.voice({ ...e, gain: e.gain * run.volume }, Math.max(at, now), run.last.get(e.part)); if (v) { run.last.set(e.part, v); run.voices.add(v); const end = v.ended; v.ended = () => { end(); run.voices.delete(v); }; }
        if (onNote) { const id = setTimeout(() => { run.timers.delete(id); onNote(e, run); }, Math.max(0, (at - now) * 1000)); run.timers.add(id); }
      }
      if (now >= run.t0 + duration) { this.stop(slot); onEnd?.(); }
    };
    onStart?.(run); tick(); run.iv = setInterval(tick, 60); return true;
  }
  stop(slot) {
    if (slot === undefined) { for (const k of [...this.runs.keys()]) this.stop(k); for (const v of this.live) v.kill(); this.live.clear(); return; }
    const r = this.runs.get(slot); if (!r) return; clearInterval(r.iv); r.timers.forEach(clearTimeout); for (const v of r.voices) v.kill(); this.runs.delete(slot); if (r.piece.space) this.w?.space(this.room);
  }
  level() { if (!this.meter) return 0; const a = new Float32Array(2048); this.meter.getFloatTimeDomainData(a); return Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length); }
  /** 소리 이벤트 묶음을 16비트 WAV로 만든다 */
  async wav(piece) {
    // 저장 도중 다른 악기를 선택해도 해당 곡의 버퍼는 렌더링이 끝날 때까지 보관한다.
    const files = new Set(piece.events.map(e => e.file));
    const audio = new Map(await Promise.all([...files].map(async file => [file, await this.load(file)])));
    const sr = this.ctx.sampleRate, c = new OfflineAudioContext(2, Math.ceil(durationOf(piece, this.room) * sr), sr), w = wire(c); w.space(piece.space ?? this.room); w.out.connect(c.destination);
    const last = new Map();
    const r = await renderOffline(c, piece.events, e => last.set(e.part, sing(c, w, audio.get(e.file), e, e.t, last.get(e.part))));
    const [L, R] = [r.getChannelData(0), r.getChannelData(1)], n = r.length, d = new DataView(new ArrayBuffer(44 + n * 4)); let pk = 0;
    for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); const g = pk > 0.89 ? 0.89 / pk : 1, str = (o, s) => [...s].forEach((x, i) => d.setUint8(o + i, x.charCodeAt(0)));
    str(0, 'RIFF'); d.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true); d.setUint32(24, sr, true); d.setUint32(28, sr * 4, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); str(36, 'data'); d.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) { d.setInt16(44 + i * 4, L[i] * g * 32767, true); d.setInt16(46 + i * 4, R[i] * g * 32767, true); }
    return new Blob([d], { type: 'audio/wav' });
  }
}
