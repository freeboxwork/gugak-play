// "마루 끝 달빛": 중모리 - 중중모리 - 자진모리로 몰아가는 짧은 산조풍 창작곡.
// 계면조의 떠는 음(A)과 꺾는 음(E)은 mode가 저절로 넣고, 주법은 [ ]로 적었다.
// 실행: node examples/sanjo.mjs  ->  public/songs/sanjo.json
import { writeFile } from 'node:fs/promises';
const gayageum = [
  // 중모리 두 장단 (12박씩)
  'A3:2 A3:1 D4:2[싸랭] D4:1 | D4:1 E4:.5 D4:.5 A3:2 R:2',
  'D4:1 F4:.5 E4:.5 D4:1 A3:1 G3:1 A3:1 | D4:1 A3:1 D3:2[퇴성] A3:2[풀어떨기]',
  // 중중모리 네 장단 (4박씩, 한 박을 셋으로)
  'D4:.6667 D4:.3333 E4:.3333 D4:.3333 A3:.3334 A3:1 D4:1[싸랭]',
  'F4:.6667 E4:.3333 D4:.6667 A3:.3333 A3:1 D4:1[짚기]',
  'A4:.6667[튕기기] G4:.3333 A4:1 G4:.3333 F4:.3333 E4:.3334 D4:1',
  'A3:.6667 D4:.3333 E4:.6667 D4:.3333 A3:1 R:1',
  // 자진모리 일곱 장단: 점점 빨라진다
  'D4:.3333 D4:.3333 D4:.3334 A3:.6667 D4:.3333 E4:.6667 D4:.3333 A3:1',
  'D4:.3333 E4:.3333 F4:.3334 E4:.6667 D4:.3333 A3:.6667 A3:.3333 D4:1[짚기]',
  'A4:.6667[연튕김] A4:.3333 G4:.6667 A4:.3333 F4:.3333 E4:.3333 D4:.3334 A3:1',
  'C5:.6667[튕기기] A4:.3333 G4:.6667 F4:.3333 E4:.6667 D4:.3333 A3:.3333 D4:.3333 E4:.3334',
  'D5:.3333[튕기기] C5:.3333 A4:.3334 C5:.3333 A4:.3333 G4:.3334 A4:.3333 G4:.3333 E4:.3334 D4:.6667 A3:.3333',
  'D5:.3333[튕기기] C5:.3333 A4:.3334 G4:.3333 F4:.3333 E4:.3334 D4:.3333 E4:.3333 D4:.3334 A3:1',
  'A3:.3333 D4:.3333 E4:.3334 D4:.6667 A3:.3333 D4:2[싸랭,풀어떨기]',
].join(' | ');
const score = {
  title: '마루 끝 달빛', bpm: 84, mode: 'gyemyeon', tonic: 'D4', humanize: 0.45, space: 'room', beats_per_line: 12,
  tempo: [{ at: 24, bpm: 88 }, { at: 40, bpm: 104 }, { at: 44, bpm: 138, over: 18 }, { at: 64, bpm: 92, over: 3 }],
  parts: [
    { instrument: 'sanjo_gayageum', pan: -0.1, melody: gayageum },
    { instrument: 'janggu', volume: 0.55, pan: 0.2, jangdan: { name: 'jungmori', repeat: 2 } },
    { instrument: 'janggu', volume: 0.55, pan: 0.2, jangdan: { name: 'jungjungmori', repeat: 4, at: 24 } },
    { instrument: 'janggu', volume: 0.6, pan: 0.2, jangdan: { name: 'jajinmori', repeat: 6, at: 40 } },
    { instrument: 'janggu', volume: 0.6, pan: 0.2, notes: [{ at: 64, stroke: '덩', velocity: 0.9 }, { at: 65, stroke: '쿵' }, { at: 66, stroke: '덩', velocity: 0.95 }] },
  ],
};
await writeFile(new URL('../public/songs/sanjo.json', import.meta.url), JSON.stringify(score, null, 1));
