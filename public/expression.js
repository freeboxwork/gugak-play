// 연주 표현. 악보의 박과 음높이는 보존하고 녹음을 울리는 시각과 세기만 바꾼다.
// 박을 밀고 당기는 폭, 소리의 거리, 구절 모양과 여운의 계수는 청취로 정한 추정값이다.

const clamp = v => Math.max(0, Math.min(1, v));

// 같은 박은 모든 파트에서 한 방향으로 움직인다. 첫 박마다 원래 박으로 돌아오며
// 반주가 박을 짚는 동안 선율은 조금 더 느긋하게 들어온다. 값은 초 단위.
function inflection(beat, secondsPerBeat, bar, weight) {
  const phase = beat / bar, x = 2 * Math.PI * (phase % 1);
  const width = Math.min(.026, .049 * secondsPerBeat, .026 * bar * secondsPerBeat);
  const lean = .62 + .32 * Math.sin(1.79 * phase + .8);
  return width * (lean * Math.sin(x) + weight * (1 - Math.cos(x)) * .5);
}

/** 같은 시점의 화음은 묶고, 관악기와 활은 실제 쉼과 숨표를 경계로 한 호흡을 만든다. */
export function phrasing(notes, inst, amount, bar, sec, breaks) {
  const sustained = inst.kind === 'wind' || inst.kind === 'bow';
  const lead = sustained ? .55 : inst.kind === 'perc' ? -.14 : .16;
  const shift = b => amount * inflection(b, sec(b + 1) - sec(b), bar, lead);
  const groups = [], plan = new Map();
  for (const n of [...notes].sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
    const b = n.at ?? 0, end = b + (n.dur ?? 1);
    if (groups.at(-1)?.b !== b) groups.push({ b, t: sec(b), end: 0, notes: [] });
    const g = groups.at(-1);
    g.end = Math.max(g.end, sec(end));
    g.notes.push(n);
    if (breaks.has(n)) g.stop = true;
  }
  let first = 0;
  for (let last = 0; last < groups.length; last++) {
    const a = groups[first], z = groups[last], next = groups[last + 1];
    const boundary = sustained ? z.stop || !next || next.t - z.end > .065
      : !next || next.b - a.b >= 2 * bar || next.t - z.end > .55;
    if (!boundary) continue;
    const span = Math.max(.001, z.end - a.t);
    // 각 구절의 정점은 서로 다른 곳에 둔다. 짧은 구절도 끝에서 숨을 놓는다.
    const crest = .53 + .14 * Math.sin(a.b * .87 + .3);
    const arc = t => {
      const x = clamp((t - a.t) / span);
      const u = x < crest ? x / crest : (1 - x) / (1 - crest);
      return .86 + .27 * Math.sin(u * Math.PI / 2) - .24 * x ** 5;
    };
    for (let i = first; i <= last; i++) {
      const g = groups[i], dt = shift(g.b);
      const step = (groups[i + 1]?.t ?? Infinity) - g.t;
      const accent = g.b % bar < .001 ? .085 : Math.abs(g.b - Math.round(g.b)) < .001 ? .02 : -.075;
      const touch = .045 * Math.sin(4.1 * g.b + 1.4 * i);
      for (const n of g.notes) {
        const end = g.b + (n.dur ?? 1), until = sec(end);
        const cue = { dt, stretch: shift(end) - dt };
        if (sustained) {
          // 쉼표 앞이나 맨 끝의 숨표도 소리를 거두는 모양에 반영한다.
          cue.arc = { amount, start: arc(g.t), middle: arc((g.t + until) / 2), end: arc(until) * (breaks.has(n) ? .52 : 1) };
        } else {
          const force = accent + touch + (arc(g.t) - 1) * .72;
          cue.gain = 1 + amount * force;
          cue.shelf = amount * 5 * force;
          // 다음 줄을 빨리 뜯을 때만 앞 음을 조금 일찍 가라앉힌다.
          if (inst.kind === 'pluck') cue.damp = amount * clamp((.62 - Math.max(step, until - g.t)) / .42);
        }
        plan.set(n, cue);
      }
    }
    first = last + 1;
  }
  return plan;
}

// distance가 지정된 파트는 연주 표현과 무관하게 같은 거리를 쓴다.
const placement = { sanjo_gayageum: .1, gayageum25: .16, janggu: .34, jing: .94, kkwaenggwari: .78, piri: .59, geomungo: .38 };
export function seat(inst, distance, amount) {
  const d = distance ?? placement[inst.id] ?? (inst.kind === 'perc' ? .68 : .45);
  const mix = distance === undefined ? amount : 1;
  return { gain: 1 - mix * .18 * d, shelf: -mix * 3.5 * d, send: 1 + mix * (1.4 * d - .46) };
}
