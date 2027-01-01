"""공개된 악기 단음 실연을 내려받고 음별 MP3로 가공한다. 실행할 때는 네트워크가 필요 없다."""
import argparse
import json
import subprocess
import tarfile
import zipfile
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'raw' / 'acoustic'
OUT = ROOT / 'public' / 'samples' / 'acoustic'
SOURCES = json.loads(Path(__file__).with_name('acoustic-sources.json').read_text(encoding='utf-8'))
SR = 44100
KEYS = 'C Db D Eb E F Gb G Ab A Bb B'.split()


def key_source(n):
    key = KEYS[n % 12] + str(n // 12 - 1)
    dynamic = 'ff' if key in SOURCES['forte'] else 'pp' if key in SOURCES['pianissimo'] else SOURCES['default']
    url = SOURCES['piano'].format(key=key, dynamic=dynamic)
    return CACHE / 'iowa' / url.split('/')[-1], url


def drum_source(row):
    source = row['src']
    url = SOURCES['drumSources'][source]
    if source == 'vcsl':
        return CACHE / 'vcsl' / Path(row['file']).name, url + quote(row['file'])
    return CACHE / url.split('/')[-1].replace('-wav.zip', '.zip').replace('WorldPercussion-20200905', 'world'), url


def fetch():
    files = dict([key_source(n) for n in range(21, 109)] + [drum_source(r) for r in SOURCES['drums']])
    for dest, url in files.items():
        if dest.exists():
            continue
        print('받기', dest.name, flush=True)
        dest.parent.mkdir(exist_ok=True, parents=True)
        with urlopen(url, timeout=90) as response:
            data = response.read()
        if data[:4] not in (b'FORM', b'RIFF', b'PK\x03\x04') and data[:2] != b'\x1f\x8b':
            raise ValueError(f'음원이나 음원 묶음인지 확인하세요: {url}')
        dest.write_bytes(data)


@lru_cache
def archive(path):
    return zipfile.ZipFile(path) if path.suffix == '.zip' else tarfile.open(path)


def drum_audio(row):
    path, _ = drum_source(row)
    name = row['file']
    if row['src'] == 'vcsl':
        return path.read_bytes()
    z = archive(path)
    # 따로 풀지 않고 선택한 오디오 파일 하나만 읽는다.
    if row['src'] == 'world':
        return z.extractfile('World percussion 20200905/' + name).read()
    item, = [k for k in z.namelist() if k.endswith(' - ' + name + '.wav')]
    return z.read(item)


def decode(data, low=22):
    args = ['ffmpeg', '-v', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', str(SR),
            '-af', f'highpass=f={low}', '-f', 'f32le', 'pipe:1']
    return np.frombuffer(subprocess.check_output(args, input=data), '<f4')


def cut(x, seconds, piano):
    # 첫 타격을 찾고 그 직전까지 거슬러 올라가 여백만 걷어낸다.
    frames = len(x) // 44
    power = np.sqrt(np.mean(x[:44 * frames].reshape(-1, 44)**2, axis=1))
    if power.max() < .0001:
        raise ValueError('무음')
    active = np.flatnonzero(power >= power.max() * .11)[0]
    silence = np.flatnonzero(power[:active] < power.max() * .025)
    first = max(0, (silence[-1] if len(silence) else 0) - 4)
    decay = .007 if piano else .006
    last = np.flatnonzero(power >= power.max() * decay)[-1] + 100
    return x[44 * first:min(44 * last, 44 * first + int(seconds * SR))].astype(float)


def tune(x, n):
    # 값이 큰 배음만 보고 저음의 옥타브를 잘못 잡지 않도록 실제 건반 주변에서 잰다.
    # 원본 ff.A0은 측정한 배음열이 B♭0에 더 가깝다. 이 건반만 기준을 한 반음 올려 측정한다.
    target = 440 * 2 ** ((n - 69) / 12)
    reference = target * (2 ** (1/12) if n == 21 else 1)
    size = 2**18
    a = x[round(.035 * SR):round((1.07 if n < 83 else .48) * SR)]
    spec = np.abs(np.fft.rfft(a * np.hanning(len(a)), size))
    candidates = []
    for h in (range(1, 7) if n < 40 else range(1, 4) if n < 60 else [1]):
        center = reference * h * size / SR
        start = round(center * .96)
        k = start + spec[start:round(center * 1.04)].argmax()
        l, m, r = spec[k-1:k+2]
        freq = (k + .5 * (l - r) / (l - 2 * m + r)) * SR / size / h
        candidates.append((m / h ** .5, freq))
    return target / max(candidates)[1]


def save(kind, index, x, rate, db):
    path = OUT / kind / f'{index:03d}.mp3'
    path.parent.mkdir(exist_ok=True, parents=True)
    # 한 번 친 녹음 안에서는 속도를 바꾸지 않는다. 건반 저음의 여운은 최대 약 8초 남긴다.
    fade = min(len(x) // 4, int(SR * (.9 if kind == 'piano' else .15)))
    x[:22] *= np.linspace(0, 1, 22)
    x[-fade:] *= np.linspace(1, 0, fade)
    block = round(SR * .06)
    rms = np.sqrt(np.mean(np.pad(x*x, (0, -len(x) % block)).reshape(-1, block), axis=1))
    x *= min(.82 / np.abs(x).max(), 10 ** (db / 20) / rms.max())
    source_rate = round(SR * rate)
    args = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(source_rate), '-ac', '1',
            '-i', 'pipe:0', '-ar', str(SR), '-codec:a', 'libmp3lame', '-b:a', '128k', str(path)]
    subprocess.run(args, input=x.astype('<f4').tobytes(), check=True)
    return round(len(x) / source_rate, 6)


def build():
    keys, drums = [], []
    for n in range(21, 109):
        path, _ = key_source(n)
        x = decode(path.read_bytes(), min(260, max(16, 95 * 2**((n - 69) / 12))))
        x = cut(x, max(2.6, min(8, 8.2 - (n - 42) * .083)), True)
        rate = tune(x, n)
        db = -18 - max(0, n - 69) / 10
        keys.append(save('piano', n, x, rate, db))
    for index, row in enumerate(SOURCES['drums'], 27):
        x = cut(decode(drum_audio(row)), 4.5, False)
        dur = save('drums', index, x, 1, row.get('db', -17))
        drums.append([row['id'], row['name'], dur])
    assert len(keys) == 88 and len(drums) == 61
    out = '// tools/build_acoustic.py로 가공한 실연 단음. 길이 단위는 초.\n'
    out += 'export const keyLengths = ' + json.dumps(keys) + ';\n'
    out += 'export const kit = [\n' + ''.join('  ' + json.dumps(d, ensure_ascii=False) + ',\n' for d in drums)
    (ROOT / 'public' / 'acoustic-bank.js').write_text(out + '];\n', encoding='utf-8')
    print(f'실연 피아노 {len(keys)}, 타악기 {len(drums)}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--fetch', action='store_true', help='로컬 캐시에 없는 원본을 공개 배포처에서 받습니다.')
    if parser.parse_args().fetch:
        fetch()
    build()
