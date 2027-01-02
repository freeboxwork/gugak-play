#!/usr/bin/env node
// AI용 MCP 서버(stdio). 표준출력은 MCP 통신 전용이라 로그는 stderr로만 쓴다.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { DOMParser } from '@xmldom/xmldom';
import { readScoreText, arrangeScore } from '../public/import-score.js';
import { XML_LIMIT } from '../public/score-file.js';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { compile, rangeOf, noteName, yulName, JANGDAN, LIMITS } from '../public/score.js';
import { MODES, ORN, TECH, ornsOf, techsOf } from '../public/craft.js';
import { SPACES } from '../public/dsp.js';
import { BEATS, SOUND_CREDIT, PIANO_CREDIT, DRUM_CREDIT, BANKS, credits, instrumentsOf, rowsOf } from '../public/fusion.js';
import { isSong, LIVE_CREDIT, PHRASES, phrasesFor, playerName, playersOf, rangeOfLive, SETS } from '../public/live.js';
import { renderWav } from './render.mjs';
import { startWeb, URL_ } from './web.mjs';

const PUB = new URL('../public/', import.meta.url), OUT = fileURLToPath(new URL('../output/', import.meta.url));
const manifest = JSON.parse(await readFile(new URL('instruments.json', PUB), 'utf8'));
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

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

const Stroke = z.union([z.string(), z.number().int().min(27).max(87)]);
const Repeat = { at: z.number().optional().describe('시작 위치(박)'), repeat: z.number().int().min(1).max(200).optional().describe('반복 횟수. 기본 1') };
const Note = z.object({
  at: z.number().describe('시작 위치(박). 0이 곡의 처음'), dur: z.number().optional().describe('길이(박). 기본 1'),
  pitch: z.union([z.string(), z.number()]).optional().describe('음이름(D4, F#4, Bb3) 또는 MIDI 번호. 선율악기용'),
  stroke: Stroke.optional().describe('타악기 타법. 장구 덩·쿵·덕·기덕, 드럼 kick·snare·hat 등의 이름'),
  velocity: z.number().optional().describe('세기 0~1. 기본 0.8. 약하면 음색도 어두워진다'), vibrato: z.number().optional().describe('농현(떨기). 0 없음, 0.5 보통, 1 깊게. 연주자가 직접 떤 녹음을 쓴다. 깊은 떨림 녹음이 따로 없는 악기에서는 1도 보통과 같다'),
  vibrato_hz: z.number().optional().describe('쓰지 않는다. 떨림은 연주자의 녹음이라 빠르기를 바꾸지 않는다(예전 악보를 받으려고 남겨 둔 칸)'),
  tech: z.string().optional().describe('주법. 악기마다 다르니 list_instruments의 techniques를 본다. 예: 연튕김, 싸랭, 슬기둥, 끊어 내기'),
  orn: z.string().optional().describe('시김새. 악기마다 다르니 list_instruments의 ornaments를 본다. 예: 꺾는음, 추성, 퇴성, 전성, 앞꾸밈'),
  breath: z.boolean().optional().describe('true면 이 음 끝에서 숨을 쉬고 다음 음을 새로 시작한다. 관악기와 활 악기에 쓴다'),
  craft: z.array(z.string()).optional().describe('가져온 악보에서 음에 붙인 주법과 시김새'),
  slide_from: z.number().optional().describe('쓰지 않는다. 음높이를 계산으로 미끄러뜨리지 않는다. 대신 orn의 추성이나 꺾는음을 쓴다(예전 악보를 받으려고 남겨 둔 칸)'),
});
const Live = z.object({
  name: z.string().describe('list_instruments의 live에 있는 실연 이름. 예: 아리랑, 드렁갱이 1장, 태평소 시나위 1'),
  at: z.number().optional().describe('시작 위치(박). 기본 0'),
  beats: z.number().optional().describe('연주할 길이(악보의 박). 장단은 이 길이만큼 되풀이하고, 가락은 여기서 끊는다. 생략하면 녹음 한 바퀴'),
  from: z.number().optional().describe('녹음의 몇 박째부터 쓸지. 같은 장단을 다시 쓸 때 다른 대목으로 시작하게 한다'),
  only: z.array(z.string()).optional().describe('민요 합주나 장단에서 이 악기만 연주한다. 예: ["daegeum", "janggu"]'),
  volume: z.number().optional().describe('0~2, 기본 1'),
});
const Score = {
  sample_bank: z.enum(['acoustic', 'sound']).optional().describe('피아노·드럼 음원. 기본 acoustic은 실제 녹음, sound를 고르면 OpenAI Sound 생성음'),
  rhythm: z.enum(['janggu', 'drums', 'alternate', 'none', 'both']).optional().describe('장구·드럼 파트 중 무엇을 낼지 지정. alternate면 장구부터 두 마디씩 교대. 한 마디 길이는 beats_per_line, 기본 4박. 생략하면 적은 파트를 모두 연주'),
  title: z.string().optional(), bpm: z.number().optional().describe('분당 박 수 20~400. 기본 80'),
  tempo: z.array(z.object({ at: z.number().describe('바뀌는 박'), bpm: z.number(), over: z.number().optional().describe('몇 박에 걸쳐 서서히 바꿀지. 빼면 바로 바뀐다') })).optional().describe('도중에 빠르기를 바꾼다. 느린 장단에서 빠른 장단으로 몰아갈 때 쓴다'),
  parts: z.array(z.object({
    instrument: z.string().describe('list_instruments의 id. 실연을 쓰는 파트는 "live"'),
    live: z.union([Live, z.array(Live).min(1).max(200)]).optional().describe('연주자가 통째로 친 녹음. 한 음씩 잇는 것보다 현장감이 크다. instrument를 "live"로 하고 melody 등과는 다른 파트에 적는다. 장단 하나를 길게 깔고 그 위에 가락을 몇 군데만 얹으면 좋다'),
    melody: z.string().optional().describe('짧은 표기. "음:길이"를 띄어 쓴다. 쉼표 R, 화음 +, 끝에 ~를 붙이면 농현. 주법과 시김새는 [ ]에 적는다. 쉼표 없이 적은 음은 한 숨에 이어지므로 가락의 매듭에 [숨]을 적는다. 예: "D4:1.5 E4:.5[꺾는음] G4:2~ R:1 G3+D4:2[싸랭,퇴성]". 타악기는 "덩:1 기덕:.5 쿵:1"'),
    notes: z.array(Note).optional().describe('세기·꺾기까지 지정할 때 쓰는 자세한 표기. melody와 함께 쓸 수 있다'),
    chords: z.object({ ...Repeat, symbols: z.string().describe('공백으로 구분한 피아노 코드 1~64개. 예: Dm7 Bbmaj7 F C'),
      beats: z.number().int().min(1).max(16).optional().describe('코드당 박 수. 기본 4'), style: z.enum(['hold', 'pulse', 'arp']).optional().describe('화음, 엇박, 아르페지오') }).optional().describe('피아노(piano)의 코드 진행. repeat는 진행 전체의 반복 횟수'),
    beat: z.object({ ...Repeat, name: z.string().optional().describe(`드럼 비트 이름. ${Object.keys(BEATS).join(', ')}`),
      swing: z.number().min(0).max(1).optional().describe('4분할의 짝수 칸 지연. 0~1'), unit: z.number().int().min(3).max(4).optional().describe('한 박당 3칸 또는 4칸'),
      rows: z.array(z.object({ stroke: Stroke, pattern: z.string() })).min(1).max(61).optional().describe('직접 만든 패턴. X 강, x 보통, o 약, . 쉼. 모든 줄은 같은 길이로 최대 64칸') }).optional().describe('드럼(drums) 한 마디를 반복한다. name 또는 rows 중 하나가 필요하며 rows가 우선한다'),
    jangdan: z.object({ name: z.string(), repeat: z.number().optional().describe('기본 4'), at: z.number().optional() }).optional().describe('장구용. 장단을 반복해 깐다. 꽹과리는 동살풀이·별달거리, 징은 그 두 장단에서도 된다'),
    volume: z.number().optional().describe('0~2, 기본 1'), pan: z.number().optional().describe('-1 왼쪽 ~ 1 오른쪽'),
    distance: z.number().min(0).max(1).optional().describe('악기의 거리. 0은 앞쪽, 1은 뒤쪽. 멀수록 직접음과 고음이 줄고 잔향 비율이 높아진다. 생략하면 expression에 따른 악기별 위치'),
  })).describe('동시에 울리는 악기별 파트'),
  mode: z.string().optional().describe(`음계(토리). 적으면 떠는 음과 꺾는 음에 시김새가 저절로 붙는다. 가능: ${Object.entries(MODES).map(([k, v]) => `${k}(${v.name})`).join(', ')}`),
  tonic: z.string().optional().describe('mode를 쓸 때 본청(중심음). 예: "D4"'), auto: z.boolean().optional().describe('false면 mode를 적어도 시김새를 저절로 붙이지 않는다'),
  humanize: z.number().optional().describe('사람 손처럼 박과 세기를 조금씩 흔드는 정도 0~1. 0.3~0.5가 자연스럽다. 기본 0'),
  expression: z.number().min(0).max(1).optional().describe('구절의 강약, 합주의 완급, 빠른 줄소리의 여운과 악기별 거리감. 0은 기존 연주(기본), 0.65는 자연스럽게, 1은 풍부하게'),
  space: z.string().optional().describe(`울림. 가능: ${Object.entries(SPACES).map(([k, v]) => `${k}(${v.name})`).join(', ')}`), beats_per_line: z.number().optional().describe('정간보 한 줄에 적을 박 수. 보통 한 장단의 박 수'),
};
const WHY = { no_tab: `열린 연주 화면이 없습니다. open_app을 부르거나 사용자에게 ${URL_} 를 열어 달라고 하세요`, audio_locked: '화면은 열려 있지만 소리가 꺼져 있습니다. 사용자가 화면의 "소리 켜기"를 한 번 눌러야 합니다(브라우저 정책)', timeout: '연주 화면이 응답하지 않습니다' };

const count = p => p.events.filter(e => e.main).length; // 한 음이 녹음 여러 도막으로 이루어지기도 하므로 음의 수만 센다
const srv = new McpServer({ name: 'gugak-play', version }, { instructions: '실제 악기 녹음으로 국악기와 피아노·드럼을 연주한다. list_instruments로 음역·주법·장단·비트를 확인한다. 퓨전은 장구와 드럼을 따로 쓰거나 두 마디씩 교대한다. 사람이 통째로 연주한 민요 합주, 장단, 가락(live)은 한 음씩 잇는 것보다 현장감이 크다. play_score는 화면, render_audio는 WAV에 쓴다. 공개할 때는 사용한 음원의 출처를 표시한다.' });
srv.registerTool('list_instruments', { title: '악기 목록', description: '국악기, 피아노, 드럼의 음역·타법, 시김새, 음계, 장단, 비트, 코드, 음원 출처를 알려준다. 연주 전에 먼저 부른다.', annotations: { readOnlyHint: true } }, guard(async () => ({
  instruments: instrumentsOf(manifest).map(i => {
    if (i.id === 'piano') return { id: i.id, name: i.name, source: 'University of Iowa · Steinway & Sons B', range: 'A0~C8', keys: i.samples.length, how: '각 건반의 녹음이 끝나면 자연히 사라진다. melody, notes 또는 chords를 쓴다' };
    if (i.id === 'drums') return { id: i.id, name: i.name, source: 'Versilian Studios, Karoryfer, Audizer, FreePats', strokes: i.samples.map(s => s.name),
      drum_map: i.samples.map((s, k) => ({ id: s.stroke, name: s.name, ...(s.name !== i.sound[k].name && { sound_name: i.sound[k].name }) })) };
    if (i.kind === 'perc') return { id: i.id, name: i.name, strokes: i.samples.map(s => s.name) };
    const [lo, hi] = rangeOf(i);
    return { id: i.id, name: i.name, how: { pluck: '뜯는 현악기, 여운이 남음', bow: '활로 켜는 현악기', wind: '관악기' }[i.kind], range: `${noteName(lo)}~${noteName(hi)}`, long_notes: i.kind === 'pluck' ? `여운이 ${Math.min(...i.samples.map(s => s.dur))}~${Math.max(...i.samples.map(s => s.dur))}초 남고 사라진다` : '녹음보다 길어도 여러 녹음을 이어 끝까지 낸다', recorded_notes: i.samples.map(s => noteName(s.note)).join(' '), vibrato: { vib: i.vib ? `${noteName(Math.round(i.vib[0].midi))}~${noteName(Math.round(i.vib.at(-1).midi))} 녹음` : '없음', deep: !!i.deep }, techniques: techsOf(i).filter(([k]) => k !== 'basic').map(([, x]) => x.name), ornaments: ornsOf(i).map(([, x]) => x.name) };
  }),
  beats: Object.entries(BEATS).map(([id, b]) => ({ id, name: b.name, suggested_bpm: b.bpm, subdivision: b.unit, beats_per_cycle: rowsOf(id)[0].pattern.length / b.unit })),
  chords: 'piano 전용. 예시 { "symbols": "Dm7 Bbmaj7 F C", "beats": 4, "repeat": 2, "style": "arp" }. 장·단, 7, m7, maj7, sus2, sus4, add9, m9, maj9, 6, m6, dim, aug. 국악기 주법은 피아노·드럼에서 제외한다.',
  sample_banks: BANKS, piano_credit: PIANO_CREDIT, drum_credit: DRUM_CREDIT, sound_credit: SOUND_CREDIT,
  jangdan: Object.entries(JANGDAN).map(([id, j]) => ({ id, name: j.name, beats_per_cycle: j.len / j.unit, suggested_bpm: j.bpm, ...(j.range && { bpm_range: j.range.join('~') }), ...(j.groups && { grouping: j.groups.join('+') }), ...(j.kkwaenggwari && { also: 'kkwaenggwari, jing' }), subdivision: j.unit, strokes: j.hits.map(([s, p]) => `${+(s / j.unit).toFixed(2)}박 ${p}`).join(', ') })),
  meaning: Object.fromEntries([...Object.values(TECH), ...Object.values(ORN)].map(x => [x.name, x.about])),
  live: {
    how: '{ "instrument": "live", "live": [{ "name": "드렁갱이 1장", "beats": 64 }, { "name": "아쟁 민속악 1", "at": 16 }] }처럼 적고 space는 stage(마당 무대)로 한다. 악보의 bpm이 bpm_range 안이거나 꼭 두 배, 절반이면 빠르기를 맞춰 준다. 가락은 빠르기를 바꾸면 음높이도 함께 움직이므로 다른 선율과 함께 쓸 때는 bpm을 그대로 쓴다. free인 가락은 박에 매이지 않고 녹음한 그대로 흐른다. 같은 key끼리, goes_with에 있는 장단 위에 얹는다. songs는 여러 악기가 같은 민요를 저마다 연주한 합주다. only로 한두 악기만 먼저 들려주고 뒤에서 모두 나오게 하면 좋다. 악기가 바뀌는 자리는 parts의 시작 박에 맞춘다.',
    songs: SETS.filter(isSong).map(s => ({ name: s.name, about: s.about, key: s.key, bpm: Math.round(s.bpm), bpm_range: rangeOfLive(s).join('~'), beats: s.beats, bar: s.bar, parts: [...new Set(s.clips.filter(c => c[0] !== 'janggu').map(c => c[1]))], players: playersOf(s).map(p => `${p}(${playerName(p)})`).join(', ') })),
    rhythms: SETS.filter(s => !isSong(s)).map(s => ({ name: s.name, about: s.about, bpm: Math.round(s.bpm), bpm_range: rangeOfLive(s).join('~'), beats: s.beats, ...(s.once ? { use: '한 번만 친다' } : { bar: s.bar }), players: playersOf(s).map(p => `${p}(${playerName(p)})`).join(', ') })),
    melodies: PHRASES.map(p => ({ name: p.name, player: playerName(p.inst), key: p.key, beats: p.beats, ...(p.free ? { free: true, seconds: p.dur } : { bpm: p.bpm, bpm_range: rangeOfLive(p).join('~') }), goes_with: SETS.filter(s => phrasesFor(s).includes(p)).map(s => s.name).join(', ') })),
    credit: LIVE_CREDIT,
  },
  modes: Object.entries(MODES).filter(([k]) => k !== 'all').map(([id, m]) => ({ id, name: m.name, steps_from_tonic: m.steps.join(' '), about: m.about })),
  spaces: Object.entries(SPACES).map(([id, s]) => `${id}(${s.name})`).join(', '),
  tips: `황종=${noteName(63)}(${yulName(63)}). mode와 tonic을 적으면 그 음계에 맞는 농현과 꺾는음이 붙고, [ ]로 직접 적은 시김새가 늘 먼저다. expression 0.65, humanize 0.3, space hall로 구절의 강약과 거리감을 준다. 파트별 distance는 0(가까이)~1(멀리). 장단이나 가락에 현장감이 필요하면 live의 실연을 쓴다. 최대 ${LIMITS.events}음, ${LIMITS.seconds}초.`, credit: manifest.credit, credit_url: manifest.creditUrl,
})));
srv.registerTool('import_score', {
  title: '악보를 국악기로 옮기기',
  description: '사용자가 제공한 MusicXML, 국악 연주대 JSON 또는 음이름 표기를 읽는다. 자동 재생이나 저장 없이 play_score에 쓸 score와 변경 사항을 돌려준다. 사진과 PDF, MXL은 앱의 악보 탭에서 연다.',
  annotations: { readOnlyHint: true },
  inputSchema: {
    text: z.string().min(1).max(XML_LIMIT).describe('파일 경로나 주소를 제외한 실제 악보 내용'),
    title: z.string().max(80).optional().describe('악보에 제목이 없을 때 사용할 제목'),
    instruments: z.array(z.string()).max(64).optional().describe('보표 순서대로 고른 국악기 id. off는 해당 파트 제외'),
    bpm: z.number().min(20).max(400).optional().describe('첫 빠르기. 이후 빠르기 변화도 같은 비율로 조절한다'),
    exact: z.boolean().optional().describe('true면 음역 밖의 음을 옥타브 이동하지 않고 알려준다'),
    expression: Score.expression, jangdan: z.string().optional().describe('장구 기본형 이름. 생략하면 추가하지 않는다'),
  },
}, guard(async ({ text, title, ...choices }) => {
  const parser = new DOMParser({ onError: () => { throw new Error('XML 문법 오류'); } });
  const source = readScoreText(text, manifest, { title, parser });
  const { score, piece, warnings } = arrangeScore(source, manifest, choices);
  return { score, notes: count(piece), seconds: piece.seconds, warnings };
}));
srv.registerTool('play_score', { title: '연주하기', description: '악보를 사용자의 연주 화면에서 바로 들려준다. 여러 악기를 parts로 합주할 수 있다.', inputSchema: Score }, guard(async s => {
  const piece = compile(s, manifest); await ensureWeb();
  const r = await send({ type: 'play', piece });
  if (!r.ok) throw new Error(WHY[r.reason] ?? r.reason);
  return `연주를 시작했습니다: ${piece.title}, 음 ${count(piece)}개, 악보 ${piece.seconds.toFixed(1)}초${piece.notice ? `\n알림:\n- ${piece.notice.join('\n- ')}` : ''}`;
}));
srv.registerTool('stop', { title: '멈추기', description: '화면에서 울리는 연주를 멈춘다.' }, guard(async () => { await ensureWeb(); const r = await send({ type: 'stop' }); if (!r.ok) throw new Error(WHY[r.reason] ?? r.reason); return '멈췄습니다'; }));
srv.registerTool('render_audio', { title: 'WAV로 저장', description: `악보를 화면 없이 WAV 파일로 만든다. 파일은 ${OUT} 에 저장된다. 같은 이름이 있으면 번호를 붙인다. seconds는 여운을 포함한 WAV 길이, score_seconds는 마지막 쉼까지의 악보 길이(초)다.`, inputSchema: { ...Score, filename: z.string().optional().describe('확장자를 뺀 파일 이름') } }, guard(async ({ filename, ...s }) => {
  const piece = compile(s, manifest), wav = await renderWav(piece, PUB);
  const base = (filename ?? piece.title).replace(/\.wav$/i, '').replace(/[^\p{L}\p{N}_ -]/gu, '_').trim().slice(0, 60) || 'gugak';
  await mkdir(OUT, { recursive: true });
  for (let i = 0; i < 1000; i++) {
    const f = path.join(OUT, `${base}${i ? `-${i + 1}` : ''}.wav`);
    try { await writeFile(f, wav, { flag: 'wx' }); return { file: f, seconds: wav.readUInt32LE(40) / wav.readUInt32LE(28), score_seconds: piece.seconds, notes: count(piece), ...(piece.notice && { notice: piece.notice }), credit: credits(piece, manifest) }; } catch (e) { if (e.code !== 'EEXIST') throw e; }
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
