// 손으로 친 음은 별도 파트로 둔다. 퓨전 녹음은 반주가 시작한 순간을 0초로 쓴다.
export function recording(take, now, bpm, jang) {
  const { backing, notes } = take, end = Math.max(.02, now - take.t0);
  if (backing) bpm = backing.bpm;
  const manual = notes.filter(n => n.gain > 0 && n.t < end);
  if (!manual.length && !backing) return null;
  const cycle = jang.len / jang.unit * 60 / bpm;
  const first = manual.reduce((a, n) => Math.min(a, n.t), Infinity);
  const cut = backing ? 0 : take.beat ? Math.floor((first + .05) / cycle) * cycle : first;
  const instruments = [...new Set(manual.map(n => n.inst))];
  const offset = backing ? 1 + Math.max(...backing.events.map(e => e.part)) : 0;
  const events = manual.map(n => ({
    ...n, part: offset + instruments.indexOf(n.inst), t: Math.max(0, n.t - cut),
    d: n.d ?? (n.kind === 'perc' ? Math.min(n.len, 60 / bpm) : Math.max(.05, end - n.t)),
  })).sort((a, b) => a.t - b.t);
  for (const e of events) {
    if (e.kind === 'pluck' && e.cut === undefined) e.d = Math.max(e.d, 1.2);
    else if (e.main && (e.kind === 'bow' || e.kind === 'wind')) {
      let to = e.t + e.d;
      for (const x of events) if (x.seg && x.inst === e.inst && x.midi === e.midi && x.t >= e.t && x.t <= to + .02)
        to = Math.max(to, x.t + x.d);
      e.span = to - e.t;
    }
  }
  const count = events.filter(e => e.main).length;
  const piece = { title: `내 연주 ${count}음`, bpm, events, seconds: Math.max(0, end - cut) };
  if (backing) {
    const stopped = end < backing.seconds;
    for (const e of backing.events) {
      if (e.t >= end) break;
      events.push({ ...e });
    }
    events.sort((a, b) => a.t - b.t);
    if (!events.length) return null;
    if (stopped) for (const e of events) {
      const left = Math.max(.01, end - e.t);
      e.d = Math.min(e.d, left);
      if (e.span != null) e.span = Math.min(e.span, left);
      if (e.db != null) e.db = Math.min(e.db, left * bpm / 60);
      if (e.kind === 'perc' || e.kind === 'pluck' || e.kind === 'live') e.cut = Math.min(e.cut ?? Infinity, left);
    }
    Object.assign(piece, { title: `${backing.title} · 내 연주 ${count}음`, group: backing.group, space: backing.space });
    if (!stopped) piece.seconds = Math.max(backing.seconds, ...manual.map(n => n.t + (n.d ?? 0)));
  }
  // 다시 들을 때 녹음 당시의 음원 표시와 건반·패드가 일치해야 한다.
  const sample = events.find(e => e.inst === 'piano' || e.inst === 'drums');
  if (sample) piece.sample_bank = sample.file.startsWith('fusion/') ? 'sound' : 'acoustic';
  return { piece, count, jd: take.jd ?? (take.beat && !jang.live ? jang : null) };
}
