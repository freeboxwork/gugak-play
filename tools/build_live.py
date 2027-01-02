"""실제로 연주한 가락을 통째로 쓰는 음원을 만든다.

원본은 국립국악원 국악기 디지털 음원의 악구와 확장 음원이다. 아래 쪽에서 받아
raw/live/src 폴더에 풀어 두고 실행한다. 어떤 녹음을 어디에 쓰는지는 live-sources.json에 적는다.
  https://www.gugak.go.kr/digitaleum/front/phrase/list.do
  https://www.gugak.go.kr/digitaleum/front/extend/list.do

한 연주 안에서는 박을 자르거나 고르게 맞추지 않는다. 첫 박 앞의 여백, 음량, 음색을 다듬고
가락은 합주가 맞도록 1.3반음 안에서 본청을, 8% 안에서 빠르기를 옮긴다.
"""
import hashlib
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'raw/live/src', ROOT / 'public/samples/live'
SOURCES = json.loads((ROOT / 'tools/live-sources.json').read_text(encoding='utf-8'))
SR, LEAD = 44100, .03  # 모든 파일은 첫 박이 LEAD초에 오도록 자른다
FILES = {p.stem.strip().lower(): p for p in RAW.glob('*.wav')}
# 합주했을 때의 크기(dB). 꽹과리, 바라, 징은 뒤쪽에 앉아 작게 들린다.
LEVEL = dict(janggu=-20, kkwaenggwari=-26.5, bara=-31, jing=-30, buk=-22.5, soribuk=-20,
             taepyeongso=-22, ajaeng=-20.5, sanjo_gayageum=-20.5, gueum=-21.5, daegeum=-20.5, piri=-21.5, haegeum=-21)
# 민요 합주는 여럿이 같은 가락을 연주하므로 저마다 조금 작게 둔다. 대금과 가야금이 앞에 선다.
SONG = dict(daegeum=-23, piri=-25.5, haegeum=-24.5, sanjo_gayageum=-22.5, ajaeng=-25, janggu=-22.5)
DONE = ROOT / 'raw/live/made.json'  # 이미 만든 파일의 가공 방법. 바뀐 것만 다시 만든다
# (낮은 쪽을 거를 Hz, 높은 쪽 Hz, 높은 쪽 dB)
COLOR = dict(kkwaenggwari=(180, 6500, -2.5), bara=(250, 7000, -2), taepyeongso=(120, 5000, -3), gueum=(90, 0, 0))


def decode(path, filters=''):
    args = ['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(SR)]
    if filters:
        args += ['-af', filters]
    return np.frombuffer(subprocess.check_output(args + ['-f', 'f32le', 'pipe:1']), '<f4').astype(float)


def load(row, bpm):
    """녹음을 읽어 빠르기와 음높이를 맞춘다. 타악은 테이프처럼 함께, 가락은 따로 바꾼다."""
    path = FILES[row['src'].strip().lower()]
    tempo, semi = bpm / row.get('rec', bpm), row.get('semi', 0)
    if tempo == 1 and not semi:
        x = decode(path)
        rate = row.get('rate', 1) * bpm / row.get('bpm', bpm)
        if abs(rate - 1) > 1e-4:
            x = np.interp(np.arange(int(len(x) / rate)) * rate, np.arange(len(x)), x)
        return x, rate
    smooth = 'crisp' if row['inst'] in ('sanjo_gayageum', 'janggu') else 'smooth'
    return decode(path, f'rubberband=tempo={tempo}:pitch={2 ** (semi / 12)}:pitchq=quality:transients={smooth}'), tempo


def color(x, inst):
    low, high, db = COLOR.get(inst, (0, 0, 0))
    if low:
        x = sosfilt(butter(2, low, 'high', fs=SR, output='sos'), x)
    if db:
        x = x + (10 ** (db / 20) - 1) * sosfilt(butter(1, high, 'high', fs=SR, output='sos'), x)
    return x


def rate_of(x):  # 모노 파일의 kbps. 민요 합주는 파일이 많고 여럿이 겹쳐 울려 조금 낮춘다
    return 80 if x.get('kind') == 'song' else 96 if x.get('together') else 128


def make(job):
    name, row, bpm, beats, kbps = job
    inst = row['inst']
    x, speed = load(row, bpm)
    first = round((row.get('start', .005) / speed - LEAD) * SR)
    x = color(np.pad(x, (-first, 0)) if first < 0 else x[first:], inst)
    span = len(x) / SR - LEAD if row.get('free') else beats * 60 / bpm
    # 마지막 박의 여운은 남기고, 들리지 않는 끝은 버린다.
    x = x[:round((LEAD + span + (2.6 if inst in ('jing', 'bara') else 1.2)) * SR)]
    block = SR // 20
    power = np.sqrt((x[:len(x) // block * block] ** 2).reshape(-1, block).mean(axis=1))
    x = x[:(np.flatnonzero(power > power.max() * .002)[-1] + 2) * block]
    fade = min(len(x) // 4, round(SR * (.9 if inst in ('jing', 'bara') else .25)))
    x[:round(.004 * SR)] *= np.linspace(0, 1, round(.004 * SR))
    x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    body = x[round(LEAD * SR):round((LEAD + span) * SR)]
    energy = (body[:len(body) // 2205 * 2205] ** 2).reshape(-1, 2205).mean(axis=1)
    rms = np.sqrt(energy[energy > energy.max() * 1e-3].mean())
    peak = .84 / np.abs(x).max()
    path = OUT / f'{name}.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', 'pipe:0',
                    '-codec:a', 'libmp3lame', '-b:a', f'{kbps}k', str(path)], input=(x * peak).astype('<f4').tobytes(), check=True)
    return name, round(len(x) / SR, 3), rms * peak


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    jobs, used, names = {}, {}, {}

    def book(row, bpm, beats, kbps, name):  # 같은 녹음이라도 다르게 가공했으면 파일을 따로 둔다
        how = (name, *(row.get(k) for k in ('start', 'rate', 'semi')), *((bpm, row.get('bpm'), row.get('rec')) if 'bpm' in row or 'rec' in row else ()))
        if how not in names:
            names[how] = name if name not in jobs else f'{name}-{round(bpm)}'
            assert names[how] not in jobs, names[how]
            jobs[names[how]] = (names[how], row, bpm, beats, kbps)
        return names[how]

    for s in SOURCES['sets']:
        for c in s['clips']:
            used[id(c)] = book(c, s['bpm'], c['beats'], rate_of(s), c['src'].lower())
    for p in SOURCES['phrases']:
        used[id(p)] = book(p, p['bpm'], p['beats'], rate_of(p), p['id'])
    code = Path(__file__).read_text(encoding='utf-8')
    code = code[code.index('COLOR ='):code.index('def build()')]
    old = json.loads(DONE.read_text(encoding='utf-8')) if DONE.exists() else {}
    sign = {n: hashlib.sha1(json.dumps([code, {k: v for k, v in j[1].items() if k not in ('at', 'title', 'by', 'name', 'with', 'key', 'db')}, j[2:]], sort_keys=True).encode()).hexdigest() for n, j in jobs.items()}
    todo = [j for n, j in jobs.items() if old.get(n, [0])[0] != sign[n] or not (OUT / f'{n}.mp3').exists()]
    with ThreadPoolExecutor(8) as pool:
        for name, dur, loud in pool.map(make, todo):
            old[name] = [sign[name], dur, loud]
    DONE.write_text(json.dumps({n: old[n] for n in jobs}), encoding='utf-8')
    made = {n: (f'live/{n}.mp3', *old[n][1:]) for n in jobs}

    def clip(row, level, loud=None):
        file, dur, own = made[used[id(row)]]
        return [file, dur, round(10 ** (level / 20) / (loud or own), 3)]

    def part(s, c):  # together인 묶음은 한 연주자의 여러 녹음을 같은 크기로 튼다. 녹음 사이의 세고 여림이 남는다
        level = {**LEVEL, **(SONG if s.get('kind') == 'song' else {})}[c['inst']] + c.get('db', 0)
        own = [made[used[id(x)]][2] for x in s['clips'] if x['inst'] == c['inst']]
        return [c['inst'], c['at'], c['beats'], *clip(c, level, np.sqrt(np.mean(np.square(own))) if s.get('together') else None)]
    keep = lambda d, keys: {k: d[k] for k in keys if k in d}
    line = lambda d: json.dumps(d, ensure_ascii=False)
    js = '// tools/build_live.py로 가공한 실연 녹음 목록. 직접 고치지 않는다.\n'
    js += f'export const LEAD = {LEAD}; // 파일 안에서 첫 박이 놓인 자리(초)\n'
    js += '// clips: [악기, 시작 박, 길이(박), 파일, 길이(초), 크기]\nexport const SETS = [\n'
    for s in SOURCES['sets']:
        head = line(keep(s, ['id', 'name', 'kind', 'about', 'key', 'bpm', 'bar', 'beats', 'once']))[:-1]
        js += '  ' + head + ', "clips": [\n' + ''.join('    ' + line(part(s, c)) + ',\n' for c in s['clips']) + '  ] },\n'
    js += '];\nexport const PHRASES = [\n'
    for p in SOURCES['phrases']:
        file, dur, gain = clip(p, LEVEL[p['inst']])
        js += '  ' + line({**keep(p, ['id', 'name', 'inst', 'bpm', 'beats', 'key', 'free', 'with']), 'file': file, 'dur': dur, 'gain': gain}) + ',\n'
    (ROOT / 'public/live-bank.js').write_text(js + '];\n', encoding='utf-8', newline='\n')
    size = sum(f.stat().st_size for f in OUT.glob('*.mp3'))
    print(f'실연 {len(made)}개, {size / 1e6:.1f} MB (새로 만든 것 {len(todo)}개)')
    extra = {f.stem for f in OUT.glob('*.mp3')} - set(made)
    if extra:
        print('목록에 없는 파일:', ', '.join(sorted(extra)))


if __name__ == '__main__':
    build()
