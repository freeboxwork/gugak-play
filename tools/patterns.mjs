// 전통 문양을 좌표로 그려 SVG 타일로 저장한다. 실행: node tools/patterns.mjs
import { writeFile, mkdir } from 'node:fs/promises';
const OUT = new URL('../public/art/pattern/', import.meta.url), n = x => +x.toFixed(3), P = (r, a, cx = 0, cy = 0) => `${n(cx + r * Math.cos(a))} ${n(cy + r * Math.sin(a))}`, TAU = Math.PI * 2;
const svg = (w, h, body, vb = `0 0 ${n(w)} ${n(h)}`) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}" height="${n(h)}" viewBox="${vb}">${body}</svg>\n`;
const line = (b, w = 1.2) => `<g fill="none" stroke="#000" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${b}</g>`;
const C = (x, y, r) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`;
const flower = (x, y, r, k, off = 0) => Array.from({ length: k }, (_, i) => { const a = off + i * TAU / k, h = TAU / k / 2; return `<path d="M${n(x)} ${n(y)}C${P(r * .62, a - h * 1.15, x, y)} ${P(r * 1.02, a - h * .8, x, y)} ${P(r, a, x, y)}C${P(r * 1.02, a + h * .8, x, y)} ${P(r * .62, a + h * 1.15, x, y)} ${n(x)} ${n(y)}Z"/>`; }).join('');
const out = {};

// 칠보문: 같은 원을 4분의 1씩 겹친다
{ const R = 24, S = R * 2; out.chilbo = svg(S, S, line([[R, R], [0, 0], [S, 0], [0, S], [S, S]].map(([x, y]) => C(x, y, R)).join('')) + `<g>${[[R, R], [0, 0], [S, 0], [0, S], [S, S]].map(([x, y]) => `<path d="M${x - 4} ${y}L${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}Z"/>`).join('')}</g>`); }

// 귀갑문: 정육각형 안에 작은 육각형과 꽃
{ const s = 22, w = Math.sqrt(3) * s, h = 3 * s, hex = (x, y, r) => `<path d="M${Array.from({ length: 6 }, (_, i) => P(r, Math.PI / 6 + i * Math.PI / 3, x, y)).join('L')}Z"/>`;
  const at = [[w / 2, s], [0, 2.5 * s], [w, 2.5 * s], [0, -.5 * s], [w, -.5 * s]];
  out.gwigap = svg(w, h, line(at.map(([x, y]) => hex(x, y, s) + hex(x, y, s * .76)).join('')) + `<g>${at.map(([x, y]) => flower(x, y, s * .42, 6, Math.PI / 6)).join('')}</g>`); }

// 뇌문(회문) 띠: 끊기지 않고 이어지는 한 줄
{ const u = 4, p = [[0, 9], [0, 1], [9, 1], [9, 7], [3, 7], [3, 4], [6, 4]], q = [[6, 4], [3, 4], [3, 7], [9, 7]];
  void q; out.noemun = svg(u * 11, u * 11, `<path fill="none" stroke="#000" stroke-width="${u * .9}" d="M${p.map(([x, y]) => `${(x + 1) * u} ${(y + .5) * u}`).join('L')}M${u} ${9.5 * u}H${u * 12}M0 ${9.5 * u}H${u}"/>`); }

// 수파문: 겹겹의 물결 비늘
{ const R = 26, w = R * 2, h = R, arcs = (x, y) => [1, .76, .52, .28].map(k => `<path d="M${n(x - R * k)} ${y}A${n(R * k)} ${n(R * k)} 0 0 1 ${n(x + R * k)} ${y}"/>`).join('');
  // 아래 줄이 위 줄을 덮도록 흰 바탕 대신 호의 위쪽만 그린다: 이웃 원 안쪽은 잘라 낸다
  const clip = (id, x, y) => `<clipPath id="${id}"><path clip-rule="evenodd" d="M${x - R} ${y - R}H${x + R}V${y}H${x - R}ZM${n(x - 2 * R)} ${y + R / 2}A${R} ${R} 0 0 1 ${x} ${y + R / 2}ZM${x} ${y + R / 2}A${R} ${R} 0 0 1 ${n(x + 2 * R)} ${y + R / 2}Z"/></clipPath>`;
  let defs = '', g = ''; [[R, R], [0, R / 2], [w, R / 2], [0, R * 1.5], [w, R * 1.5], [R, 2 * R]].forEach(([x, y], i) => { defs += clip(`c${i}`, x, y); g += `<g clip-path="url(#c${i})">${arcs(x, y)}</g>`; });
  out.supa = svg(w, h, `<defs>${defs}</defs>${line(g)}`); }

// 빗꽃살: 엇갈린 살이 만나는 곳마다 꽃
{ const S = 56, d = `<path d="M0 0L${S} ${S}M${S} 0L0 ${S}"/>`, at = [[S / 2, S / 2], [0, 0], [S, 0], [0, S], [S, S]];
  out.kkotsal = svg(S, S, line(d, 4.5) + `<g>${at.map(([x, y]) => flower(x, y, 12.5, 6)).join('')}</g><g fill="#fff">${at.map(([x, y]) => C(x, y, 2.4)).join('')}</g>`); }

// 띠살: 세로살 위에 가로 띠
out.ttisal = svg(30, 240, line(`<path d="M15 0V240"/>`, 3) + line([14, 26, 38, 108, 120, 132, 202, 214, 226].map(y => `<path d="M0 ${y}H30"/>`).join(''), 3));

// 연화문 수막새: 정면에서 본 연꽃
{ const g = [`<circle r="98" fill="#1d4b46"/><circle r="98" fill="none" stroke="#f3efe4" stroke-width="3"/>`, `<g fill="#2f6f9f" stroke="#f3efe4" stroke-width="2">${flower(0, 0, 92, 8, Math.PI / 8)}</g>`, `<g fill="#bf3b2b" stroke="#f3efe4" stroke-width="2.4">${flower(0, 0, 84, 8)}</g>`, `<g fill="#e58a4e">${flower(0, 0, 62, 8)}</g>`, `<circle r="24" fill="#e2b04a" stroke="#f3efe4" stroke-width="2.4"/>`, `<g fill="#1d4b46">${C(0, 0, 4)}${Array.from({ length: 6 }, (_, i) => C(13 * Math.cos(i * TAU / 6), 13 * Math.sin(i * TAU / 6), 3.4)).join('')}</g>`];
  out.yeonhwa = svg(200, 200, g.join(''), '-100 -100 200 200'); }

// 삼태극: 빨강, 파랑, 노랑 세 갈래
{ const R = 96, one = (a, c) => { const b = a + TAU / 3; return `<path fill="${c}" d="M0 0A${R / 2} ${R / 2} 0 0 1 ${P(R, a)}A${R} ${R} 0 0 1 ${P(R, b)}A${R / 2} ${R / 2} 0 0 0 0 0Z"/>`; };
  out.samtaegeuk = svg(200, 200, one(-Math.PI / 2, '#bf3b2b') + one(-Math.PI / 2 + TAU / 3, '#e2b04a') + one(-Math.PI / 2 + 2 * TAU / 3, '#2f6f9f'), '-100 -100 200 200'); }

await mkdir(OUT, { recursive: true });
for (const [k, v] of Object.entries(out)) await writeFile(new URL(`${k}.svg`, OUT), v);
console.log(Object.keys(out).join(', '));
