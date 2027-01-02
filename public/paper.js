// 정간보. 한 칸(정간)이 한 박이고, 오른쪽 줄부터 위에서 아래로 읽는다.
import { el, flat, hanja } from './stage.js';
import { beatAt, yulName } from './score.js';
import { ORN, TECH } from './craft.js';

// 장구 부호: 덩은 겹친 동그라미, 쿵은 동그라미, 덕은 세로줄. 모양은 기보법 통일안을 보고 새로 그렸다
const SYM = { 덩: '<circle cx="8" cy="8" r="5.6"/><path d="M8 .8V15.2"/>', 쿵: '<circle cx="8" cy="8" r="5.6"/>', 덕: '<path d="M8 1V15"/>', 기덕: '<path d="M8 5.5V15"/><circle cx="8" cy="1.8" r=".9" class="f"/>', 더: '<circle cx="8" cy="8" r="1.7" class="f"/>', 더러러러: '<path d="M8 1V15" stroke-dasharray=".1 3.6" stroke-width="2.6"/>' };
const MARK = { toeseong: '<path d="M3 1Q9 7 4 15"/>', chuseong: '<path d="M8 1Q2 7 9 15" transform="matrix(1 0 0 -1 0 16)"/>', sway: '<path d="M6 1Q1 3 6 5T6 9T6 13"/>' };
const svg = (body, c) => `<svg class="${c}" viewBox="0 0 16 16" aria-hidden="true">${body}</svg>`;
export const strokeSign = name => (SYM[name] ? svg(SYM[name], 'sym') : null);

/** 손으로 친 음은 가까운 박 자리에 맞춘다 */
const snap = x => { const f = x - Math.floor(x + 1e-4); if (f > 0.95) return 0; for (const d of [0, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 5 / 6]) if (Math.abs(f - d) < 0.045) return d; return f; };

export class Paper {
  constructor(root, note) { this.root = root; this.note = note; }
  /** part = 보여 줄 파트 번호, group = 한 줄(각)의 박 수, jd = 함께 적을 장단 */
  show(piece, { part, group, jd, tonic }) {
    this.cells = []; this.piece = piece; const beat = 60 / piece.bpm, from = e => e.b ?? e.t / beat, span = e => e.db ?? Math.min(e.span ?? e.d ?? beat, 60) / beat, root = this.root; root.replaceChildren();
    const end = piece.clock ? beatAt(piece.clock, piece.seconds) : piece.seconds / beat;
    const ev = piece.events.filter(e => e.part === part && e.main), rows = Math.max(1, Math.min(12, Math.round(group))), total = Math.max(1, Math.ceil(end - 0.02), ...ev.map(e => Math.ceil(from(e) + span(e) - 0.02))), lines = Math.max(1, Math.ceil(total / rows));
    const at = new Map(), busy = new Set(); // 박 -> 그 안의 음들, 앞 음이 이어지는 박
    for (const e of ev) { const x = from(e), b = Math.floor(x + 0.05); if (!at.has(b)) at.set(b, []); at.get(b).push({ e, f: snap(x) }); for (let k = b + 1; k < x + span(e) - 0.1; k++) busy.add(k); }
    // 장구 파트 자체를 볼 때 옆에 기본 장단을 다시 그리면 드럼이 맡은 마디에도 장구가 있는 것처럼 보인다.
    if (ev.some(e => e.inst === 'janggu' && e.b !== undefined)) jd = null;
    const drum = piece.events.filter(e => e.inst === 'janggu' && e.b !== undefined && e.part !== part), hitsAt = b => drum.length ? drum.filter(e => Math.floor(e.b + 0.01) === b).map(e => [snap(e.b), e.label]) : jd.hits.filter(([p]) => Math.floor(p / jd.unit) === b % (jd.len / jd.unit)).map(([p, n]) => [(p % jd.unit) / jd.unit, n]); // 곡에 장구가 있으면 실제로 친 대로, 없으면 고른 장단대로 적는다
    const frag = document.createDocumentFragment(), modern = ev.some(e => e.inst === 'piano' || e.inst === 'drums');
    root.classList.toggle('modern', modern);
    for (let l = 0; l < lines; l++) {
      const gak = el('div', 'gak'), side = jd && el('div', 'col jd'), col = el('div', 'col');
      for (let r = 0; r < rows; r++) {
        const b = l * rows + r, c = el('div', 'jgan'); if (jd?.dae && (r + 1) % jd.dae === 0 && r + 1 < rows) c.classList.add('dae');
        const l0 = at.get(b), ns = l0 ? [...new Map(l0.map(x => [x.f, x])).values()].sort((x, y) => x.f - y.f) : [];
        ns.forEach((x, i) => {
          const next = ns[i + 1]?.f ?? 1, s = el('span', ns.length > 4 ? 'ss' : ns.length > 2 ? 's' : ''), h = Math.min(next - x.f, ns.length > 1 ? 0.5 : 1); s.style.top = `${(x.f + h / 2) * 100}%`;
          if (modern) {
            const same = l0.filter(y => y.f === x.f).map(y => y.e.label);
            s.title = same.join(' + '); s.textContent = same.join('·'); s.setAttribute('aria-label', s.title);
          }
          else if (x.e.kind === 'live') { s.textContent = '실연'; s.className = 'live'; s.title = [...new Set(l0.map(y => `${y.e.label} · ${y.e.who}`))].join(', '); } // 통째로 연주한 녹음은 음표로 풀어 적지 않는다
          else if (x.e.kind === 'perc') { const g = strokeSign(x.e.label); if (g) s.innerHTML = g; else s.textContent = x.e.label; s.title = x.e.label; }
          else { const m = Math.round(x.e.midi), chord = l0.filter(y => y.f === x.f).length > 1, extra = ORN[x.e.orn], t = TECH[x.e.tech]; s.textContent = hanja(m); s.title = [`${yulName(m)} ${flat(m)}`, t?.name, extra?.name, x.e.sway && (x.e.sway > 1 ? '깊은 농현' : '농현')].filter(Boolean).join(', ') + (chord ? ', 화음' : '');
            const sup = el('sup'); if (MARK[x.e.orn]) sup.innerHTML = svg(MARK[x.e.orn], 'mk'); else if (extra || t) sup.textContent = (extra ?? t).name[0]; else if (x.e.sway) sup.innerHTML = svg(MARK.sway, 'mk'); if (sup.childNodes.length) s.append(sup); }
          c.append(s);
        });
        if (!ns.length && busy.has(b)) { const s = el('span', 'hold', '–'); s.style.top = '50%'; c.append(s); }
        else if (!ns.length && b < total && !busy.has(b) && (b === 0 || at.has(b - 1) || busy.has(b - 1))) { const s = el('span', 'hold', '△'); s.style.top = '50%'; c.append(s); }
        col.append(c); this.cells[b] = c;
        if (side) { const d = el('div', c.className), u = jd.unit, hs = hitsAt(b); for (const [f, n] of hs) { const s = el('span'); s.innerHTML = strokeSign(n) ?? n; s.title = n; s.style.top = `${hs.length === 1 && !f ? 50 : (f + 0.5 / u) * 100}%`; d.append(s); } side.append(d); }
      }
      gak.append(col); if (side) gak.append(side); frag.append(gak);
    }
    root.append(frag); root.scrollLeft = 0; this.at = -1;
  }
  /** 연주 위치. sec = 곡이 시작한 뒤 흐른 시간 */
  follow(sec) {
    const b = sec === null ? -1 : Math.floor((this.piece.clock ? beatAt(this.piece.clock, sec) : sec * this.piece.bpm / 60) + 0.02); if (b === this.at) return; this.cells[this.at]?.classList.remove('now'); this.at = b;
    const c = this.cells[b]; if (!c) return; c.classList.add('now');
    const g = c.closest('.gak').getBoundingClientRect(), r = this.root.getBoundingClientRect(); if (g.left < r.left + 20 || g.right > r.right) this.root.scrollBy({ left: g.right - r.right + 4, behavior: 'smooth' });
  }
}
