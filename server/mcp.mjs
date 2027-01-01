#!/usr/bin/env node
// AI용 MCP 서버(stdio). 표준출력은 MCP 통신 전용이라 로그는 stderr로만 쓴다.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { compile, rangeOf, noteName, yulName, JANGDAN, LIMITS } from '../public/score.js';
import { MODES, ORN, TECH, ornsOf, techsOf } from '../public/craft.js';
import { SPACES } from '../public/dsp.js';
import { renderWav } from './render.mjs';
import { startWeb, URL_ } from './web.mjs';

const PUB = new URL('../public/', import.meta.url), OUT = fileURLToPath(new URL('../output/', import.meta.url));
const manifest = JSON.parse(await readFile(new URL('instruments.json', PUB), 'utf8'));

async function status() {
  const r = await fetch(`${URL_}/api/status`, { signal: AbortSignal.timeout(1500) }).then(r => r.json());
  if (r.app !== 'gugak-play') throw new Error(`${URL_} 포트를 다른 프로그램이 쓰고 있습니다. 환경변수 GUGAK_PORT로 바꿔 주세요`);
  return r;
}
// 앱 서버는 하나만 뜬다. 이미 떠 있으면(다른 AI나 npm start) 그것을 함께 쓴다.
async function ensureWeb() {
  try { return await status(); } catch (e) { if (/다른 프로그램/.test(e.message)) throw e; }
  try { await startWeb(); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; }
  return status();
}
const send = async o => (await fetch(`${URL_}/api/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o), signal: AbortSignal.timeout(9000) })).json();
const text = o => ({ content: [{ type: 'text', text: typeof o === 'string' ? o : JSON.stringify(o, null, 1) }] });
const guard = f => async a => { try { return text(await f(a)); } catch (e) { return { isError: true, content: [{ type: 'text', text: `오류: ${e.message}` }] }; } };

const Note = z.object({
  at: z.number().describe('시작 위치(박). 0이 곡의 처음'), dur: z.number().optional().describe('길이(박). 기본 1'),
  pitch: z.union([z.string(), z.number()]).optional().describe('음이름(D4, F#4, Bb3) 또는 MIDI 번호. 선율악기용'),
  stroke: z.string().optional().describe('타악기 타법. 예: 덩, 쿵, 덕, 기덕'),
  velocity: z.number().optional().describe('세기 0~1. 기본 0.8. 약하면 음색도 어두워진다'), vibrato: z.number().optional().describe('농현(떨기). 0 없음, 0.5 보통, 1 깊게. 연주자가 직접 떤 녹음을 쓴다. 깊은 떨림 녹음이 따로 없는 악기에서는 1도 보통과 같다'),
  vibrato_hz: z.number().optional().describe('쓰지 않는다. 떨림은 연주자의 녹음이라 빠르기를 바꾸지 않는다(예전 악보를 받으려고 남겨 둔 칸)'),
  tech: z.string().optional().describe('주법. 악기마다 다르니 list_instruments의 techniques를 본다. 예: 연튕김, 싸랭, 슬기둥, 끊어 내기'),
  orn: z.string().optional().describe('시김새. 악기마다 다르니 list_instruments의 ornaments를 본다. 예: 꺾는음, 추성, 퇴성, 전성, 앞꾸밈'),
  breath: z.boolean().optional().describe('true면 이 음 끝에서 숨을 쉬고 다음 음을 새로 시작한다. 관악기와 활 악기에 쓴다'),
  slide_from: z.number().optional().describe('쓰지 않는다. 음높이를 계산으로 미끄러뜨리지 않는다. 대신 orn의 추성이나 꺾는음을 쓴다(예전 악보를 받으려고 남겨 둔 칸)'),
});
const Score = {
  title: z.string().optional(), bpm: z.number().optional().describe('분당 박 수 20~400. 기본 80'),
  tempo: z.array(z.object({ at: z.number().describe('바뀌는 박'), bpm: z.number(), over: z.number().optional().describe('몇 박에 걸쳐 서서히 바꿀지. 빼면 바로 바뀐다') })).optional().describe('도중에 빠르기를 바꾼다. 느린 장단에서 빠른 장단으로 몰아갈 때 쓴다'),
  parts: z.array(z.object({
    instrument: z.string().describe('list_instruments의 id'),
    melody: z.string().optional().describe('짧은 표기. "음:길이"를 띄어 쓴다. 쉼표 R, 화음 +, 끝에 ~를 붙이면 농현. 주법과 시김새는 [ ]에 적는다. 쉼표 없이 적은 음은 한 숨에 이어지므로 가락의 매듭에 [숨]을 적는다. 예: "D4:1.5 E4:.5[꺾는음] G4:2~ R:1 G3+D4:2[싸랭,퇴성]". 타악기는 "덩:1 기덕:.5 쿵:1"'),
    notes: z.array(Note).optional().describe('세기·꺾기까지 지정할 때 쓰는 자세한 표기. melody와 함께 쓸 수 있다'),
    jangdan: z.object({ name: z.string(), repeat: z.number().optional().describe('기본 4'), at: z.number().optional() }).optional().describe('장구용. 장단을 반복해 깐다. 꽹과리는 동살풀이·별달거리, 징은 그 두 장단에서도 된다'),
    volume: z.number().optional().describe('0~2, 기본 1'), pan: z.number().optional().describe('-1 왼쪽 ~ 1 오른쪽'),
  })).describe('동시에 울리는 악기별 파트'),
  mode: z.string().optional().describe(`음계(토리). 적으면 떠는 음과 꺾는 음에 시김새가 저절로 붙는다. 가능: ${Object.entries(MODES).map(([k, v]) => `${k}(${v.name})`).join(', ')}`),
  tonic: z.string().optional().describe('mode를 쓸 때 본청(중심음). 예: "D4"'), auto: z.boolean().optional().describe('false면 mode를 적어도 시김새를 저절로 붙이지 않는다'),
  humanize: z.number().optional().describe('사람 손처럼 박과 세기를 조금씩 흔드는 정도 0~1. 0.3~0.5가 자연스럽다. 기본 0'),
  space: z.string().optional().describe(`울림. 가능: ${Object.entries(SPACES).map(([k, v]) => `${k}(${v.name})`).join(', ')}`), beats_per_line: z.number().optional().describe('정간보 한 줄에 적을 박 수. 보통 한 장단의 박 수'),
};
const WHY = { no_tab: `열린 연주 화면이 없습니다. open_app을 부르거나 사용자에게 ${URL_} 를 열어 달라고 하세요`, audio_locked: '화면은 열려 있지만 소리가 꺼져 있습니다. 사용자가 화면의 "소리 켜기"를 한 번 눌러야 합니다(브라우저 정책)', timeout: '연주 화면이 응답하지 않습니다' };

const count = p => p.events.filter(e => e.main).length; // 한 음이 녹음 여러 도막으로 이루어지기도 하므로 음의 수만 센다
const srv = new McpServer({ name: 'gugak-play', version: '2.1.0' }, { instructions: '국립국악원 음원으로 국악기를 연주한다. list_instruments로 악기·음역·주법·장단을 확인하고 play_score로 연주한다. 화면 없이 소리 파일만 필요하면 render_audio를 쓴다. 결과를 공개할 때는 list_instruments의 credit 문구로 출처를 표시한다.' });
srv.registerTool('list_instruments', { title: '악기 목록', description: '연주할 수 있는 국악기, 음역, 주법과 시김새, 음계, 장단과 음원 출처 표시 문구를 알려준다. 연주 전에 먼저 부른다.', annotations: { readOnlyHint: true } }, guard(async () => ({
  instruments: manifest.instruments.map(i => {
    if (i.kind === 'perc') return { id: i.id, name: i.name, strokes: i.samples.map(s => s.name) };
    const [lo, hi] = rangeOf(i);
    return { id: i.id, name: i.name, how: { pluck: '뜯는 현악기, 여운이 남음', bow: '활로 켜는 현악기', wind: '관악기' }[i.kind], range: `${noteName(lo)}~${noteName(hi)}`, long_notes: i.kind === 'pluck' ? `여운이 ${Math.min(...i.samples.map(s => s.dur))}~${Math.max(...i.samples.map(s => s.dur))}초 남고 사라진다` : '녹음보다 길어도 여러 녹음을 이어 끝까지 낸다', recorded_notes: i.samples.map(s => noteName(s.note)).join(' '), vibrato: { vib: i.vib ? `${noteName(Math.round(i.vib[0].midi))}~${noteName(Math.round(i.vib.at(-1).midi))} 녹음` : '없음', deep: !!i.deep }, techniques: techsOf(i).filter(([k]) => k !== 'basic').map(([, x]) => x.name), ornaments: ornsOf(i).map(([, x]) => x.name) };
  }),
  jangdan: Object.entries(JANGDAN).map(([id, j]) => ({ id, name: j.name, beats_per_cycle: j.len / j.unit, suggested_bpm: j.bpm, ...(j.range && { bpm_range: j.range.join('~') }), ...(j.groups && { grouping: j.groups.join('+') }), ...(j.kkwaenggwari && { also: 'kkwaenggwari, jing' }), subdivision: j.unit, strokes: j.hits.map(([s, p]) => `${+(s / j.unit).toFixed(2)}박 ${p}`).join(', ') })),
  meaning: Object.fromEntries([...Object.values(TECH), ...Object.values(ORN)].map(x => [x.name, x.about])),
  modes: Object.entries(MODES).filter(([k]) => k !== 'all').map(([id, m]) => ({ id, name: m.name, steps_from_tonic: m.steps.join(' '), about: m.about })),
  spaces: Object.entries(SPACES).map(([id, s]) => `${id}(${s.name})`).join(', '),
  tips: `황종=${noteName(63)}(${yulName(63)}). mode와 tonic을 적으면 그 음계에 맞는 농현과 꺾는음이 붙고, [ ]로 직접 적은 시김새가 늘 먼저다. humanize 0.3~0.5와 space를 쓰면 기계 같은 느낌이 준다. 최대 ${LIMITS.events}음, ${LIMITS.seconds}초.`, credit: manifest.credit, credit_url: manifest.creditUrl,
})));
srv.registerTool('play_score', { title: '연주하기', description: '악보를 사용자의 연주 화면에서 바로 들려준다. 여러 악기를 parts로 합주할 수 있다.', inputSchema: Score }, guard(async s => {
  const piece = compile(s, manifest); await ensureWeb();
  const r = await send({ type: 'play', piece });
  if (!r.ok) throw new Error(WHY[r.reason] ?? r.reason);
  return `연주를 시작했습니다: ${piece.title}, 음 ${count(piece)}개, ${piece.seconds.toFixed(1)}초${piece.notice ? `\n알림:\n- ${piece.notice.join('\n- ')}` : ''}`;
}));
srv.registerTool('stop', { title: '멈추기', description: '화면에서 울리는 연주를 멈춘다.' }, guard(async () => { await ensureWeb(); const r = await send({ type: 'stop' }); if (!r.ok) throw new Error(WHY[r.reason] ?? r.reason); return '멈췄습니다'; }));
srv.registerTool('render_audio', { title: 'WAV로 저장', description: `악보를 화면 없이 WAV 파일로 만든다. 파일은 ${OUT} 에 저장된다. 같은 이름이 있으면 번호를 붙인다.`, inputSchema: { ...Score, filename: z.string().optional().describe('확장자를 뺀 파일 이름') } }, guard(async ({ filename, ...s }) => {
  const piece = compile(s, manifest), wav = await renderWav(piece, PUB);
  const base = (filename ?? piece.title).replace(/\.wav$/i, '').replace(/[^\p{L}\p{N}_ -]/gu, '_').trim().slice(0, 60) || 'gugak';
  await mkdir(OUT, { recursive: true });
  for (let i = 0; i < 1000; i++) {
    const f = path.join(OUT, `${base}${i ? `-${i + 1}` : ''}.wav`);
    try { await writeFile(f, wav, { flag: 'wx' }); return { file: f, seconds: +piece.seconds.toFixed(1), notes: count(piece), ...(piece.notice && { notice: piece.notice }), credit: manifest.credit }; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error('같은 이름의 파일이 너무 많습니다');
}));
srv.registerTool('app_status', { title: '화면 상태', description: '연주 화면이 열려 있는지, 소리가 켜져 있는지, 연주 중인지 확인한다.', annotations: { readOnlyHint: true } }, guard(async () => ({ url: URL_, ...(await ensureWeb()) })));
srv.registerTool('open_app', { title: '화면 열기', description: '사용자의 기본 브라우저에서 연주 화면을 연다. 이미 열려 있으면 새로 열지 않는다.' }, guard(async () => {
  const s = await ensureWeb(); if (s.tabs) return `이미 열려 있습니다. ${s.audio ? '소리도 켜져 있습니다' : WHY.audio_locked}`;
  const [c, a] = { win32: ['rundll32', ['url.dll,FileProtocolHandler', URL_]], darwin: ['open', [URL_]] }[process.platform] ?? ['xdg-open', [URL_]];
  spawn(c, a, { detached: true, stdio: 'ignore' }).on('error', e => console.error(e)).unref();
  return `브라우저에서 ${URL_} 를 열었습니다. 사용자가 "소리 켜기"를 한 번 눌러야 소리가 납니다`;
}));
await srv.connect(new StdioServerTransport());
ensureWeb().then(() => console.error(`국악 연주대: ${URL_}`), e => console.error(e.message));
