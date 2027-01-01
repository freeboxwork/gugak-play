import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { crc32, deflateRawSync } from 'node:zlib';
import { DOMParser } from '@xmldom/xmldom';
import { readScoreText, arrangeScore } from '../public/import-score.js';
import { decodeText, readMxl, XML_LIMIT } from '../public/score-file.js';
import { compile } from '../public/score.js';
import { scanFormat } from '../server/omr.mjs';

const M = JSON.parse(await readFile(new URL('../public/instruments.json', import.meta.url), 'utf8'));
const parser = () => new DOMParser({ onError() { throw new Error('XML 오류'); } });
const read = text => readScoreText(text, M, { parser: parser() });
const xml = data => `<?xml version="1.0"?><!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "partwise.dtd">
<score-partwise><work><work-title>두 줄 &amp; 한 숨</work-title></work>
<part-list><score-part id="P1"><part-name>가락</part-name></score-part></part-list>
<part id="P1">${data}</part></score-partwise>`;
const bar = text => `<measure>${text}</measure>`;
const tone = (step, d = 1, tags = '', alter = 0) => `<note>${tags}<pitch><step>${step}</step><alter>${alter}</alter><octave>4</octave></pitch><duration>${d}</duration></note>`;
const rest = d => `<note><rest/><duration>${d}</duration></note>`;
const meter = (a = 4, b = 4, extra = '') => `<attributes><divisions>6</divisions><time><beats>${a}</beats><beat-type>${b}</beat-type></time>${extra}</attributes>`;

test('MusicXML의 겹음, 이음줄, 쉼표, 임시표와 여러 성부의 위치를 보존한다', () => {
  const source = read(xml(
    bar(meter() + '<direction><sound tempo="120"/></direction>' + tone('G', 6) + tone('B', 6, '<chord/>', -1) + rest(6)
      + tone('D', 12, '<tie type="start"/>') + '<backup><duration>24</duration></backup>' + tone('E', 12, '<voice>2</voice><staff>2</staff>'))
    + bar(tone('D', 6, '<notations><tied type="stop"/></notations>') + rest(18)
      + '<backup><duration>24</duration></backup><forward><duration>6</duration></forward>' + tone('F', 6, '<staff>2</staff>', 1))));
  assert.equal(source.title, '두 줄 & 한 숨');
  assert.deepEqual(source.tracks.map(t => t.name), ['가락 · 1단', '가락 · 2단']);
  const { score, piece } = arrangeScore(source, M);
  assert.equal(score.bpm, 120); assert.equal(piece.seconds, 4);
  assert.deepEqual(score.parts[0].notes.map(n => [n.pitch, n.at, n.dur]), [['A#4', 0, 1], ['G4', 0, 1], ['D4', 2, 3]]);
  assert.deepEqual(score.parts[1].notes.map(n => n.at), [0, 5]);
  assert.equal(score.parts[1].notes[1].pitch, 'F#4');
  assert.equal(score.parts[0].melody, 'R:8');
  assert.deepEqual(compile(JSON.parse(JSON.stringify(score)), M), piece);
});

test('timewise의 6/8 점4분음표, 이조, 빠르기 변화를 큰 두 박으로 맞춘다', () => {
  const source = read(`<score-timewise>${bar(`<part id="w">${meter(6, 8, '<transpose><chromatic>-2</chromatic></transpose>')}
    <direction><direction-type><metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>90</per-minute></metronome></direction-type></direction>
    ${tone('A', 9)}<sound tempo="180"/>${tone('G', 9)}</part>`)}</score-timewise>`);
  assert.equal(source.beats, 2); assert.equal(source.bpm, 90);
  assert.deepEqual(source.tempo, [{ at: 1, bpm: 120 }]);
  assert.deepEqual(source.tracks[0].notes.map(n => [n.pitch, n.at, n.dur]), [['G4', 0, 1], ['F4', 1, 1]]);
  const { score, piece } = arrangeScore(source, M, { bpm: 60 });
  assert.equal(score.tempo[0].bpm, 80); assert.equal(piece.seconds, 1.75);
});

test('잇단음표를 박에 맞추고 못갖춘마디 뒤에만 장구를 더해 마지막 쉼에서 끝낸다', () => {
  const source = read(xml(bar(meter() + tone('D', 6)) + bar(tone('E', 2) + tone('G', 2) + tone('B', 2) + rest(18)) + bar(rest(6) + tone('E', 3))));
  const bare = arrangeScore(source, M, { bpm: 108 });
  assert.equal(bare.score.parts.length, 1); assert.equal(source.pickup, 1);
  assert.equal(bare.score.parts[0].notes[1].dur, .333333333);
  const { score, piece } = arrangeScore(source, M, { bpm: 108, jangdan: '자진모리' });
  assert.equal(piece.seconds, bare.piece.seconds);
  const hits = score.parts[1].notes;
  assert.deepEqual(hits.slice(0, 5).map(n => n.stroke), ['덩', '쿵', '쿵', '덕', '쿵']);
  assert.equal(hits[0].at, 1); assert.equal(hits[3].at, 1 + 8 / 3);
  assert.ok(hits.every(n => n.at + n.dur <= 6.5));
  assert.equal(score.parts[1].instrument, 'janggu');
  assert.ok(!score.parts.some(p => p.instrument === 'drums'));
});

test('기본 도돌이표는 펼치고, 지원하지 않는 기호는 사용자에게 알린다', () => {
  const source = read(xml(bar(meter() + '<barline><repeat direction="forward"/></barline>' + tone('A', 24)) +
    bar('<note><grace/><pitch><step>D</step><octave>4</octave></pitch></note>' + tone('G', 24) + '<barline><repeat direction="backward" times="3"/></barline>')));
  assert.equal(source.bars, 6);
  assert.deepEqual(source.tracks[0].notes.map(n => n.at), [0, 4, 8, 12, 16, 20]);
  assert.ok(source.warnings.some(s => s.includes('꾸밈음')));
  assert.throws(() => read(xml(bar(tone('D') + '<barline><repeat direction="backward" times="99"/></barline>'))), /도돌이표/);
});

test('음역은 파트 전체부터 맞추고, 원음 유지에서는 조용히 바꾸지 않는다', () => {
  const source = read('D3:1.5 G3:.5 R:2');
  const original = structuredClone(source);
  const { score, warnings } = arrangeScore(source, M, { instruments: ['daegeum'] });
  assert.deepEqual(score.parts[0].notes.map(n => n.pitch), ['D4', 'G4']); assert.match(warnings[0], /전체를 1옥타브/);
  assert.deepEqual(source, original);
  assert.throws(() => arrangeScore(source, M, { instruments: ['daegeum'], exact: true }), /음역/);
  const wide = arrangeScore(read('C2 F#4 A7'), M, { instruments: ['danso'] });
  assert.match(wide.warnings[0], /2개 음만/);
  assert.deepEqual(wide.score.parts[0].notes.map(n => n.pitch), ['C5', 'F#4', 'A4']);
  assert.throws(() => arrangeScore(source, M, { instruments: ['off'] }), /파트/);
});

test('음이름 표기의 화음과 농현을 보존하고 한도 초과 및 잘못된 기보를 알린다', () => {
  const { piece, score } = arrangeScore(read('G4+B4:1 E4:1~[숨] R:2'), M);
  assert.equal(piece.seconds, 3);
  assert.ok(score.parts[0].notes[2].craft.includes('숨'));
  assert.equal(score.parts[0].notes[2].vibrato, .6);
  assert.throws(() => read('G4 Z5'), /음이름/);
  assert.throws(() => read('G4 '.repeat(4001)), /4000/);
  assert.throws(() => arrangeScore(read('G4 R:99999'), M, { jangdan: '굿거리' }), /600초/);
  assert.throws(() => read('{"parts":'), /JSON/);
  assert.throws(() => read('{"parts":[]}'), /parts/);
});

test('JSON의 국악 파트는 그대로 연주하고 피아노 코드만 현악기로 바꾸며 드럼은 제외한다', async () => {
  const original = await readFile(new URL('../public/songs/kkotbaram.json', import.meta.url), 'utf8');
  const imported = arrangeScore(read(original), M);
  const previous = compile(JSON.parse(original), M);
  assert.deepEqual(imported.piece, previous);
  const text = JSON.stringify({ bpm: 105, parts: [{ instrument: 'piano', chords: { symbols: 'D', beats: 4 } },
    { instrument: 'drums', beat: { name: 'pop' } }, { instrument: 'janggu', jangdan: { name: '자진모리', repeat: 1 } }] });
  const source = read(text);
  const { score, warnings } = arrangeScore(source, M);
  assert.deepEqual(score.parts.map(p => p.instrument), ['gayageum25', 'janggu']);
  assert.equal(warnings.length, 2);
  assert.ok(score.parts[0].notes.length >= 3);
  assert.throws(() => arrangeScore(source, M, { jangdan: '자진모리' }), /이미 장구/);
  assert.equal(arrangeScore(source, M, { instruments: ['off', 'janggu'] }).score.parts.length, 1);
});

test('형식이 다른 XML, 내부 엔티티, 깨진 문서는 연주하지 않는다', () => {
  assert.throws(() => read('<part>'), /XML/);
  assert.throws(() => read('<book/>'), /MusicXML/);
  assert.throws(() => read('<!DOCTYPE score-partwise [<!ENTITY test "text">]><score-partwise/>'), /엔티티/);
  assert.throws(() => read(xml(bar(rest(4)))), /음표/);
  assert.throws(() => read(xml(bar('<backup><duration>1</duration></backup>'))), /마디/);
  assert.throws(() => read(xml(bar('<attributes><divisions>0</divisions></attributes>' + tone('C')))), /divisions/);
  assert.equal(decodeText(Buffer.from('\ufeffG4:1', 'utf16le')), 'G4:1');
  assert.throws(() => decodeText(Uint8Array.of(0xff)), /UTF-8/);
});

// 작은 실제 ZIP을 메모리에 만들어 저장 방식과 deflate 방식을 모두 검사한다.
function zip(entries) {
  const local = [], directory = [];
  let offset = 0, dirSize = 0;
  for (const [file, text, mode = 0, declared] of entries) {
    const name = Buffer.from(file), original = Buffer.from(text), body = mode === 8 ? deflateRawSync(original) : original;
    const header = Buffer.alloc(30), record = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4); header.writeUInt16LE(mode, 8);
    header.writeUInt32LE(crc32(original), 14); header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(declared ?? original.length, 22); header.writeUInt16LE(name.length, 26);
    record.writeUInt32LE(0x02014b50); header.copy(record, 6, 4, 30); record.writeUInt32LE(offset, 42);
    local.push(header, name, body); offset += header.length + name.length + body.length;
    directory.push(record, name); dirSize += record.length + name.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dirSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...directory, end]);
}
const info = ['META-INF/container.xml', '<container><rootfiles><rootfile full-path="음표/첫째.xml"/></rootfiles></container>'];
test('MXL은 컨테이너가 가리키는 악보만 꺼내고 체크섬과 압축 해제 크기를 검사한다', async () => {
  const data = xml(bar(tone('D')));
  for (const method of [0, 8]) {
    const bytes = zip([info, ['other.xml', '<other/>'], ['음표/첫째.xml', data, method]]);
    assert.equal(await readMxl(bytes, parser()), data);
    bytes[30 + Buffer.byteLength(info[0])] ^= 1;
    await assert.rejects(readMxl(bytes, parser()), /압축/);
  }
  await assert.rejects(readMxl(zip([info]), parser()), /압축/);
  await assert.rejects(readMxl(zip([info, ['음표/첫째.xml', data, 8, 1]]), parser()), /압축/);
  await assert.rejects(readMxl(zip([info, ['음표/첫째.xml', data, 8, XML_LIMIT + 1]]), parser()), /압축/);
  await assert.rejects(readMxl(Buffer.alloc(3), parser()), /압축/);
});

test('오선보 인식기의 입력은 PDF, PNG, JPEG 본문만 허용한다', () => {
  assert.equal(scanFormat(Buffer.from('%PDF-1.4')), 'pdf');
  assert.equal(scanFormat(Buffer.from('89504e470d0a1a0a', 'hex')), 'png');
  assert.equal(scanFormat(Buffer.from([255, 216, 255, 225])), 'jpg');
  assert.throws(() => scanFormat(Buffer.from('score.png')), /PDF/);
});
