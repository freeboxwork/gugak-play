"""Sound의 단음 원본에서 피아노 88개와 드럼 61개를 만든다. 국립국악원 자료는 읽거나 쓰지 않는다."""
import json
import math
import subprocess
import wave
from functools import lru_cache
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'raw' / 'fusion'
PUBLIC = ROOT / 'public'
OUT = PUBLIC / 'samples' / 'fusion'
SR, DEST = 48000, 44100
JOBS = json.loads((ROOT / 'tools' / 'fusion-sources.json').read_text(encoding='utf-8'))


@lru_cache(maxsize=2)
def read(name):
    with wave.open(str(RAW / (name + '.wav')), 'rb') as w:
        assert w.getframerate() == SR and w.getsampwidth() == 2
        pcm = np.frombuffer(w.readframes(w.getnframes()), '<i2')
        return pcm.reshape(-1, w.getnchannels()).mean(axis=1) / 32768


def slice_hit(name, slot, index, end=None):
    raw = read(name)
    # 지정 시각 앞의 짧은 여백도 살펴 타격이 조금 일찍 들어온 경우를 놓치지 않는다.
    first = max(0, round((index * slot - .06) * SR))
    last = round(((index + 1) * slot - .06) * SR) if slot else len(raw)
    x = raw[first:last]
    block = 48
    rms = np.sqrt(np.mean(x[:len(x)//block*block].reshape(-1, block)**2, axis=1))
    if rms.max() < .002:
        raise ValueError(f'{name} {index}: 원본 소리가 너무 작습니다')
    on = np.flatnonzero(rms >= rms.max() * .045)[0]
    start = max(0, on - 6)
    off = np.flatnonzero(rms >= rms.max() * .004)[-1] + 65
    x = x[start * block:off * block]
    return x[:round(end * SR)] if end else x


def tuning(x, coarse):
    # 저음에서는 기본음보다 둘째 배음이 클 수 있다. 실제 피아노의 늘어난 배음은 그대로 둔다.
    a = x[round(.03 * SR):round(1.15 * SR)]
    size = 2**17
    spec = np.abs(np.fft.rfft(a * np.hanning(len(a)), size))
    nominal = 440 * 2 ** ((coarse - 69) / 12)
    candidates = []
    for h in ([1, 2, 3] if coarse < 60 else [1]):
        center = nominal * h * size / SR
        lo, hi = int(center * .98), math.ceil(center * 1.02)
        k = lo + spec[lo:hi].argmax()
        l, m, r = spec[k-1:k+2]
        freq = (k + .5 * (l - r) / (l - 2 * m + r)) * SR / size / h
        candidates.append((m / h ** .4, freq))
    return max(candidates)[1]


def encode(kind, midi, x, rate, db):
    path = OUT / kind / f'{midi:03d}.mp3'
    path.parent.mkdir(exist_ok=True, parents=True)
    # 전체에 한 가지 속도만 적용한다. 음을 합성하거나 타격을 복제하지 않는다.
    x = x.copy()
    x -= np.mean(x)
    fade = min(len(x)//3, int((.22 if kind == 'piano' else .06) * SR))
    x[:48] *= np.linspace(0, 1, 48)
    x[-fade:] *= np.linspace(1, 0, fade)
    block = int(.06 * SR)
    rms = np.sqrt(np.mean(np.pad(x*x, (0, -len(x) % block)).reshape(-1, block), axis=1))
    x *= min(.84 / np.abs(x).max(), 10 ** (db / 20) / rms.max())
    src_rate = round(SR * rate)
    args = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(src_rate), '-ac', '1',
            '-i', 'pipe:0', '-ar', str(DEST), '-codec:a', 'libmp3lame', '-b:a', '128k', str(path)]
    subprocess.run(args, input=x.astype('<f4').tobytes(), check=True)
    return round(len(x) / src_rate, 6)


def balance(x, treble):
    # 원본 묶음이 바뀌는 저음 경계에서 밝기가 갑자기 튀지 않게 맞춘다 (추정).
    if not treble:
        return x
    size = 1 << (len(x) + SR // 10).bit_length()
    freq = np.fft.rfftfreq(size, 1 / SR)
    shelf = freq**2 / (freq**2 + 260**2)
    return np.fft.irfft(np.fft.rfft(x, size) * 10 ** (treble * shelf / 20))[:len(x)]


def build():
    lengths, drums = {}, []
    for row in JOBS['piano']:
        for n in range(row['from'], row['to'] + 1):
            x = slice_hit(row['take'], row['slot'], n - row['from'] + row.get('skip', 0))
            f = tuning(x, n - row.get('shift', 0))
            rate = 440 * 2 ** ((n - 69) / 12) / f
            # 고음의 타격이 지나치게 튀지 않도록 맞춘 목표값(추정).
            x = balance(x, row.get('treble'))
            db = row.get('db', -18) - max(0, n - 72) / 12
            lengths[n] = encode('piano', n, x, rate, db)
    for row in JOBS['drums']:
        n = row['midi']
        x = slice_hit(row['take'], row.get('slot', 0), row.get('index', 0), row.get('trim'))
        # 타격과 울림이 필요한 몇몇 소리만 두 Sound 원본을 겹친다.
        if 'layer' in row:
            name, slot, index, gain = row['layer']
            y = slice_hit(name, slot, index)
            y = y * (gain * np.max(np.abs(x)) / np.max(np.abs(y)))
            size = max(len(x), len(y))
            x = np.pad(x, (0, size - len(x))) + np.pad(y, (0, size - len(y)))
        dur = encode('drums', n, x, row.get('rate', 1), row.get('db', -16))
        drums.append([n, row['id'], row['name'], dur])
    assert list(lengths) == list(range(21, 109))
    assert [s[0] for s in drums] == list(range(27, 88))
    out = '// tools/build_fusion.py가 Sound 원본을 가공해 만든 목록. 시간 단위는 초.\n'
    out += 'export const pianoDurations = ' + json.dumps(list(lengths.values())) + ';\n'
    out += 'export const drumSamples = [\n'
    out += ''.join('  ' + json.dumps(s, ensure_ascii=False) + ',\n' for s in drums)
    (PUBLIC / 'fusion-bank.js').write_text(out + '];\n', encoding='utf-8')
    print(f'피아노 {len(lengths)}, 드럼 {len(drums)}')


if __name__ == '__main__':
    build()
