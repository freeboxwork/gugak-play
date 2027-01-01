// MusicXML은 브라우저에서 직접 읽는다. MXL은 컨테이너와 그 안에서 지정한 악보만 메모리에 푼다.
export const XML_LIMIT = 8 * 1024 * 1024;
export const FILE_LIMIT = 16 * 1024 * 1024;
const invalid = () => new Error('압축 악보가 손상됐거나 지원하지 않는 형식입니다. MusicXML로 내보내 다시 골라 주세요.');

export const children = (element, name) => {
  const items = [];
  for (let child = element?.firstChild; child; child = child.nextSibling)
    if (child.nodeType === 1 && (!name || child.localName === name)) items.push(child);
  return items;
};
export const child = (element, name) => children(element, name)[0];
export function xmlRoot(text, parser) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('비어 있는 악보입니다.');
  if (text.length > XML_LIMIT) throw new Error('압축을 푼 XML은 8MB까지 읽습니다.');
  // 일반 공개 DTD 선언은 제거하고, 엔티티 정의나 내부 DTD는 받지 않는다.
  const clean = text.replace(/^\uFEFF/, '').trim().replace(/<!DOCTYPE\s+[\w:.-]+(?:\s+(?:PUBLIC|SYSTEM)(?:\s+(?:"[^"]*"|'[^']*')){1,2})?\s*>/i, '');
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(clean)) throw new Error('내부 DTD나 엔티티가 포함된 악보는 읽지 않습니다.');
  try {
    const doc = parser.parseFromString(clean, 'application/xml');
    if (!doc?.documentElement || doc.getElementsByTagName('parsererror').length) throw new Error();
    return doc.documentElement;
  } catch { throw new Error('XML 문법을 확인해 주세요. 올바른 오선보 MusicXML이 필요합니다.'); }
}
export function decodeText(bytes) {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  try { return new TextDecoder(encoding, { fatal: true }).decode(bytes); }
  catch { throw new Error('글자를 읽지 못했습니다. UTF-8로 저장한 악보를 골라 주세요.'); }
}

async function inflate(bytes, size) {
  let stream;
  try { stream = new DecompressionStream('deflate-raw'); }
  catch { throw new Error('이 브라우저는 MXL 압축을 풀 수 없습니다. 일반 MusicXML을 사용해 주세요.'); }
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const result = new Uint8Array(size);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > size) { await reader.cancel(); throw invalid(); }
      result.set(value, offset); offset += value.length;
    }
  } catch { throw invalid(); }
  if (offset !== size) throw invalid();
  return result;
}
function crc32(bytes) {
  let crc = -1;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}
export async function readMxl(bytes, parser) {
  if (bytes.length > FILE_LIMIT || bytes.length < 22) throw invalid();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = i => view.getUint16(i, true), u32 = i => view.getUint32(i, true);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  if (end < Math.max(0, bytes.length - 65557) || u16(end + 4) || u16(end + 6)) throw invalid();
  const count = u16(end + 10), entries = new Map();
  let pos = u32(end + 16);
  if (count > 512 || pos + u32(end + 12) !== end) throw invalid();
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) throw invalid();
    const nameSize = u16(pos + 28);
    const name = decodeText(bytes.subarray(pos + 46, pos + 46 + nameSize));
    if (entries.has(name)) throw invalid();
    entries.set(name, pos);
    pos += 46 + nameSize + u16(pos + 30) + u16(pos + 32);
  }
  if (pos !== end) throw invalid();
  async function read(name, limit) {
    const p = entries.get(name);
    if (p === undefined || (u16(p + 8) & 1)) throw invalid();
    const header = u32(p + 42), method = u16(p + 10), length = u32(p + 20), size = u32(p + 24);
    if (size > limit || header + 30 > end || u32(header) !== 0x04034b50 || u16(header + 8) !== method) throw invalid();
    const start = header + 30 + u16(header + 26) + u16(header + 28);
    if (start + length > end || ![0, 8].includes(method)) throw invalid();
    const data = bytes.subarray(start, start + length);
    const plain = method === 8 ? await inflate(data, size) : data;
    if (plain.length !== size || crc32(plain) !== u32(p + 16)) throw invalid();
    return decodeText(plain);
  }
  const container = xmlRoot(await read('META-INF/container.xml', 65536), parser);
  const roots = children(child(container, 'rootfiles'), 'rootfile');
  const root = roots[0]; // 첫 rootfile이 악보이며 뒤에는 PDF, 오디오 등 다른 자료가 올 수 있다.
  return read(root?.getAttribute('full-path'), XML_LIMIT);
}
