# 개발 문서: 국악 연주대는 어떻게 만들었나

이 문서는 국악 연주대를 처음 보는 개발자와 AI를 위해 소리와 그림의 출처, 가공 과정, 프로그램 구조와 검증 방법을 적은 문서입니다. 기준 버전은 **2.3.0**입니다.

| 알고 싶은 것 | 볼 문서 |
|---|---|
| 앱 소개, 실행, 라이선스 | [README.md](README.md) |
| AI가 이 악기로 **곡을 만드는** 법 (악보 표기, MCP 연결) | [MCP_GUIDE.md](MCP_GUIDE.md) |
| AI가 이 프로젝트를 **고치는** 법 | 이 문서 |
| 부분별 이용 조건, 출처 문구 | [CREDITS.txt](CREDITS.txt) |

차례: [1 한눈에 보기](#1-한눈에-보기) · [2 지켜야 할 규칙](#2-지켜야-할-규칙) · [3 참고한 자료](#3-참고한-자료) · [4 원본 음원](#4-원본-음원) · [5 음원 가공](#5-음원-가공) · [6 instruments.json](#6-instrumentsjson) · [7 그림과 문양](#7-그림과-문양) · [8 코드 구조](#8-코드-구조) · [9 악보와 이벤트](#9-악보와-이벤트) · [10 웹 서버와 MCP](#10-웹-서버와-mcp) · [11 실행과 시험](#11-실행과-시험) · [12 자주 하는 수정](#12-자주-하는-수정) · [13 추정값과 한계](#13-추정값과-한계) · [14 결정과 이유](#14-결정과-이유)

## 1. 한눈에 보기

### 2.3.0 작업 현황

| 영역 | 변경 내용 |
|---|---|
| 실연 | 한 음씩 이어 만든 장단이 기계처럼 들려서, [통째로 연주한 민요, 장단, 가락](#실연-장단과-가락) 녹음 360개를 더했습니다. 장단 탭, 악보, MCP에서 같은 녹음을 씁니다. |
| 울림 | [마당 무대](#마당-무대)에서는 악기마다 정해진 자리에서 소리가 나고, 벽에서 튕긴 소리도 자리마다 다릅니다. |
| 곡 | 실연에 징만 더해 엮은 `public/songs/keunmadang.json`(큰 마당)과 `public/songs/paldo.json`(팔도 아리랑)을 넣었습니다. |
| WAV 저장 | 서버에서 울림을 셈하는 방법을 바꿔 시간을 절반 아래로 줄였습니다. 2분 35초짜리 팔도 아리랑이 20초에서 9초가 됐고, 나온 WAV는 이전과 같습니다. |

### 2.2.0 작업 현황

| 영역 | 변경 내용 |
|---|---|
| 음원과 퓨전 | [피아노 88건반과 드럼 61패드](#피아노와-드럼-음원)에 실연 녹음을 기본으로 연결했습니다. Sound 음원은 따로 선택합니다. 장구와 드럼은 하나만 쓰거나 두 마디씩 교대할 수 있습니다. |
| 악보 | [악보 탭](#악보-가져오기)에서 파일을 열고 보표별 악기와 음표를 고친 뒤 정간보, JSON, WAV로 확인합니다. [사진과 PDF 인식](#오선보-사진과-pdf)은 로컬 서버의 선택 기능입니다. |
| 연주 | [연주 표현](#연주-표현)으로 구절의 강약과 호흡, 빠르게 뜯은 줄의 여운, 악기별 거리감을 조절합니다. |
| MCP | [`import_score`로 편성을 먼저 확인](#mcp로-악보-검증하기)한 뒤 화면 재생과 WAV 저장에 같은 악보를 사용합니다. |
| 화면과 영상 | [곡 목록의 바로가기](#화면)와 로컬 목록을 지원합니다. [60초 홍보 영상](#홍보-영상-제작)은 웹앱과 분리해 제작했습니다. |

2.1.1에서 고친 일곱 가지 문제도 [회귀 시험](#11-실행과-시험)으로 확인합니다. 마지막 쉼표의 길이, 잔향이 끝나는 시점, 긴 음의 이음, 재생 중 장단 타법 변경, 주법 충돌 안내, 여러 탭에서의 멈춤, 전체 파트의 음 수 제한이 대상입니다.

### 실행 환경

- **악기**는 국립국악원 녹음을 쓰는 기존 국악기 13종과 피아노, 드럼을 합쳐 15종입니다. 브라우저와 MCP에서 같은 악기를 씁니다.
- **기술**은 빌드 단계가 없는 JavaScript(ES 모듈), Web Audio, WebGL, Node.js 22 이상입니다. 서버에서만 `@modelcontextprotocol/sdk`, `zod`, `mpg123-decoder`, `@xmldom/xmldom`을 씁니다. 사진과 PDF를 인식하려면 별도 Python 환경에 homr를 설치합니다.
- **소리**는 MP3 1,197개(약 75.0 MiB)로 냅니다. 국악기 단음 539개, 통째로 연주한 민요·장단·가락 360개, 피아노·드럼 실연 149개가 기본입니다. 선택용 OpenAI Sound 단음 149개는 다른 폴더에 둡니다.
- **악보 해석과 연주 규칙**은 브라우저와 서버가 `musicxml.js`, `import-score.js`, `score.js`, `craft.js`, `expression.js`, `fusion.js`, `live.js`, `dsp.js`에서 공유합니다. 화면 연주, 화면의 WAV 저장, MCP의 WAV 저장이 같은 이벤트 목록을 사용합니다.

```
국립국악원 원본 녹음 ──tools/*.py──> public/samples/ + public/instruments.json
국립국악원 악구·확장 ──build_live.py──> samples/live/ + live-bank.js
피아노·드럼 실연 ──build_acoustic.py──> samples/acoustic/ + acoustic-bank.js
선택용 생성음 ──build_fusion.py──> samples/fusion/ + fusion-bank.js
                                                 │
  손 연주(마우스, 키보드, MIDI) ─ app.js ─┐      │
                                         ├─ score.js play() ─ craft.js ─> 이벤트(어느 녹음을 언제, 어디부터, 얼마나)
  악보(JSON, 들어 있는 곡, MCP) ─ compile() ┘                                  │
                                                                 ┌─────────────┴─────────────┐
                                                        engine.js (Web Audio)        server/render.mjs (WAV)
```

## 2. 지켜야 할 규칙

아래는 프로젝트 소유자가 정했거나 라이선스 때문에 생긴 규칙입니다. 고칠 때 깨뜨리지 마세요.

1. **국악기 13종은 실제 녹음으로만 만듭니다.** 농현, 추성, 퇴성, 꺾는음, 전성도 연주자가 그렇게 연주한 녹음을 씁니다. 피아노·드럼도 실연 단음을 기본으로 쓰고, 사용자가 요청한 별도의 Sound 버전은 두 악기에서만 명시적으로 선택할 수 있습니다. 새 악기는 MIDI 입력이나 합성기를 사용하지 않습니다. 기존 국악기의 외부 건반 입력은 유지합니다.

   국악기 녹음에 적용하는 기준입니다.

   | 해도 되는 가공 | 하면 안 되는 것 |
   |---|---|
   | 녹음을 통째로 옮겨 가까운 음으로 쓰기 | 음높이를 시간에 따라 움직여 떨림이나 미끄러짐을 흉내 내기 |
   | 자르기, 페이드, 녹음끼리 겹쳐 잇기 | 오실레이터, 물리 모델, AI 생성 소리 |
   | 크기와 밝기 맞추기, 공간 울림 더하기 | 녹음이 없는 시김새를 비슷하게 꾸며 내고 알리지 않기 |
   | 따로 녹음된 음을 차례로 내기(앞꾸밈, 싸랭 등) | |
   | 통째로 연주한 녹음의 빠르기를 12% 안에서 고르게 바꾸기 | 그보다 크게 늘이거나 줄이기 |

   예외는 하나입니다. 사람이 화면 앞에서 줄을 누르거나 화살표 키, MIDI 피치 휠로 **직접** 음을 밀 때는 `bend`가 음높이를 움직입니다. `compile()`은 `bend`를 절대 만들지 않습니다. `test/score.test.mjs`의 "소리는 녹음뿐이다"가 이 규칙을 검사합니다.

2. **국악기 시김새 녹음이 없으면 곧은 소리로 내고 알립니다.** `notice`에 이유를 적습니다. 피아노·드럼은 실연 파일이 없을 때 생성음으로 자동 전환하지 않습니다.
3. **출처 문구를 지우지 않습니다.** 국립국악원 녹음은 공공누리 제1유형(출처표시)입니다. 문구는 `CREDITS.txt`, `instruments.json`의 `credit`, 화면 맨 아래와 해당 녹음이 든 MCP의 WAV 저장 결과에 있습니다. 피아노·드럼의 원본과 Sound 생성음은 따로 표시합니다.
4. **이용 조건이 막힌 자료를 넣지 않습니다.** 국악사전은 글이 공공누리 제2유형(상업 이용 금지), 그림과 소리가 제4유형(상업 이용과 변경 금지)입니다. 사실만 참고하고 악보 그림이나 문장은 옮기지 않았습니다.
5. **브라우저와 서버의 소리를 같게 유지합니다.** `engine.js`의 소리 내는 방식을 바꾸면 `server/render.mjs`도 바꿔야 합니다. 공통 수치는 `dsp.js`에 둡니다.
6. **근거 없는 수치에는 표시를 남깁니다.** 코드 주석의 `(추정)`, 장단의 `loose: true`가 그 표시입니다.

## 3. 참고한 자료

원문을 직접 읽은 것은 국립국악원 책의 여섯 장과 단소, 연튕김 논문 두 편입니다. 나머지 웹 문서와 논문 초록은 자동 요약을 거쳐 확인한 것이 많으니, 수치를 새로 가져다 쓸 때는 원문을 다시 확인하세요.

### 주법과 시김새

| 자료 | 어디에 썼나 |
|---|---|
| 국립국악원 『창작을 위한 국악기 이해와 활용』 2~7장(가야금, 거문고, 대금, 피리, 해금, 아쟁). [내려받는 곳](https://www.gugak.go.kr/site/compose) | `craft.js`의 주법(`TECH`)과 시김새(`ORN`) 목록, 악기마다 쓸 수 있는 것, 거문고 괘마다 나는 음(`stage.js`의 `YU`, `DAE`) |
| 국악사전: [농현](https://www.gugak.go.kr/ency/topic/view/2104), [요성](https://www.gugak.go.kr/ency/topic/view/2105), [퇴성](https://www.gugak.go.kr/ency/topic/view/2111), [토리](https://www.gugak.go.kr/ency/topic/view/1716), [가야금](https://www.gugak.go.kr/ency/topic/view/364), [거문고](https://www.gugak.go.kr/ency/topic/view/88) | 음계마다 떠는 음과 꺾는 음(`MODES`), 조율 |
| 한국민족문화대백과: [시김새](https://encykorea.aks.ac.kr/Article/E0032321), [육자배기토리](https://encykorea.aks.ac.kr/Article/E0072833), [수심가토리](https://encykorea.aks.ac.kr/Article/E0072832) | 떠이어, 서침, 잉어질의 모양, 토리별 음의 구실 |
| 논문: [가야금 연튕김 측정](https://koreascience.kr/article/JAKO200604623522468.pdf), [단소 요성 측정](https://koreascience.kr/article/JAKO202335255558621.pdf) | 초기의 계산 방식에 썼습니다. 지금은 녹음을 그대로 쓰므로 수치가 코드에 남아 있지 않습니다 |

### 장단, 율명, 정간보

| 자료 | 어디에 썼나 |
|---|---|
| [e국악아카데미](https://academy.gugak.go.kr) 장구 교재와 기보법 통일안 | `score.js`의 `JANGDAN` 타점과 빠르기 범위, `paper.js`의 장구 부호 |
| 국악사전: [중중모리](https://www.gugak.go.kr/ency/topic/view/1319), [굿거리](https://www.gugak.go.kr/ency/topic/view/1321), [중모리](https://www.gugak.go.kr/ency/topic/view/1322), [엇모리](https://www.gugak.go.kr/ency/topic/view/1323), [자진타령](https://www.gugak.go.kr/ency/topic/view/1326), [진양조](https://www.gugak.go.kr/ency/topic/view/1730), [취타](https://www.gugak.go.kr/ency/topic/view/258) | 같은 표의 대조와 빠르기 |
| 한국민족문화대백과: [장단](https://encykorea.aks.ac.kr/Article/E0048356), [동살풀이](https://encykorea.aks.ac.kr/Article/E0016570), [경기도 풍물장단(칠채)](https://encykorea.aks.ac.kr/Article/E0066184) | 사물 장단 |
| 국악사전: [정간보](https://www.gugak.go.kr/ency/topic/view/1315), [율명](https://www.gugak.go.kr/ency/topic/view/1317), [청성](https://www.gugak.go.kr/ency/topic/view/1585), [탁성](https://www.gugak.go.kr/ency/topic/view/1586) | 오른쪽에서 왼쪽으로 읽는 정간보, 황종 = E♭4, 한자 율명 |
| [cjkvi-ids](https://github.com/cjkvi/cjkvi-ids) | 드문 한자 율명의 글자 모양 대조 |

자료마다 가락이 다른 장단은 한쪽을 골랐습니다. 타령의 둘째 기덕은 0부터 세어 8번 소박(국악사전), 취타는 12박(국악사전), 진양조는 24박을 한 장단으로 잡았습니다.

### 들어 있는 곡

| 자료 | 어디에 썼나 |
|---|---|
| 파헬벨 카논 P.37의 [Mutopia Project 악보](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2047)(CC BY 4.0) | `examples/canon.mjs`. 바이올린 선율 열 변주와 저음을 옮겼습니다. 거문고 문현이 E♭이고 25현가야금 녹음이 가장 적게 옮겨지는 조라서 라장조를 반음 올렸습니다. 굿거리와 자진모리 가락은 새로 지었습니다 |

### 그림과 문양

| 자료 | 어디에 썼나 |
|---|---|
| 한국민족문화대백과: [단청](https://encykorea.aks.ac.kr/Article/E0013680), [일월오봉도](https://encykorea.aks.ac.kr/Article/E0047296), [나전칠기](https://encykorea.aks.ac.kr/Article/E0011448), [문살무늬](https://encykorea.aks.ac.kr/Article/E0019507) | 처마와 배경의 구도, 문양의 짜임, 그림 생성 지시문 |
| 국악사전 [좌고](https://www.gugak.go.kr/ency/topic/view/564), 메트로폴리탄 미술관 [좌고](https://www.metmuseum.org/art/collection/search/503213) | 삼태극은 좌고에만 쓰고 장구에는 넣지 않음 |
| [단청 논문](https://www.koreascience.or.kr/article/JAKO202016263392809.pdf), [현판 논문](https://koreascience.kr/article/JAKO202370750236661.pdf) | 색 순서, 현판의 바탕과 테두리 |

### 소프트웨어

| 자료 | 어디에 썼나 |
|---|---|
| [MDN Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/AudioContext), [MDN Web MIDI](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API) | `engine.js`, MIDI 연결 |
| [reverbGen](https://www.github.com/adelespinasse/reverbGen) | 잦아드는 잡음으로 울림을 만드는 생각만 참고. 코드는 `dsp.js`의 `impulse()`에 새로 씀 |
| [wasm-audio-decoders](https://github.com/eshaz/wasm-audio-decoders) | 서버에서 MP3를 푸는 `mpg123-decoder` |
| [MusicXML 4.0의 압축 구조](https://www.w3.org/2021/06/musicxml40/tutorial/compressed-mxl-files/), [음표](https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/note/), [빠르기](https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/sound/) | 파일 풀이와 박 단위 환산 |
| [homr](https://github.com/liebharc/homr), [모델 이용 조건](https://github.com/liebharc/homr/blob/main/LICENSE_WEIGHTS.md) | 별도 설치하는 오선보 인식 CLI. 저장소와 정적 배포본에 인식기나 모델을 넣지 않음 |
| Chrome Music Lab, Ableton Learning Synths, 웹 고토 연주 사이트 | 화면 구성과 조작 방식을 살펴봄 |

시작할 때 GitHub의 국악 프로젝트도 살펴봤습니다: [GayageumSynth](https://github.com/dhilowitz/GayageumSynth), [Daegeum-Sanjo-Sampler](https://github.com/jonijonii/Daegeum-Sanjo-Sampler), [jangu-app](https://github.com/wnsgurdl0906-byte/jangu-app), [GARAK-AI-Gugak-Studio](https://github.com/logan0741/GARAK-AI-Gugak-Studio), [Jeonggan](https://github.com/Tteoieonire/Jeonggan). 여러 국악기를 한 화면에서 바로 연주하는 것은 찾지 못해 새로 만들었습니다. 이 프로젝트들의 코드나 소리는 가져오지 않았습니다.

## 4. 원본 음원

이 장과 다음 장 앞부분은 국립국악원 단음 녹음 539개를 다룹니다. [실연 장단과 가락](#실연-장단과-가락), [피아노와 드럼](#피아노와-드럼-음원)은 별도 절에서 설명합니다.

### 출처

- **이름**: 국립국악원 국악기 디지털 음원(단음)
- **주소**: https://www.gugak.go.kr/digitaleum/front/monotone/list.do
- **조건**: [공공누리 제1유형(출처표시)](https://www.kogl.or.kr/info/licenseType1.do). 상업 이용과 변경이 됩니다.
- **원본은 저장소에 없습니다.** `raw/`는 `.gitignore`에 들어 있습니다(압축 파일만 약 450MB). 소리를 다시 만들 때만 필요합니다.

### 받는 법

1. 위 페이지에서 악기와 음원을 고르고 사용 목적과 기관명을 적어 내려받습니다. 한 번에 30개까지 받을 수 있습니다. 이 양식은 쓰는 사람이 직접 채워야 합니다.
2. 파일을 `raw/` 아래에 놓습니다.

```
raw/
  list.json        음원 목록. 파일 이름과 번호(mntnSeq)를 잇는 데 쓴다
  zip/notes.bin    기본음과 타악기 압축 파일(zip). analyze.py가 여기서 WAV를 꺼낸다
  wav/             꺼낸 WAV와 MP3. 떨림과 시김새 파일은 직접 풀어 넣는다
  analysis.json    analyze.py의 결과
  art/             생성한 그림 원본 PNG
```

`list.json`은 음원 페이지가 쓰는 두 요청의 응답을 `[{ "i": 악기, "f": [파일, ...] }, ...]`로 묶은 것입니다. `front/monotone/getInstrumentList.do`가 악기 목록을, `front/monotone/getFileList.do`(`instrCd` 필요)가 악기별 파일 목록을 돌려줍니다. 스크립트가 읽는 칸은 `f`의 `wavFileName`, `mp3FileName`, `mntnSeq`입니다.

### 쓴 파일

번호는 음원 페이지의 `mntnSeq`입니다. `instruments.json`의 `source`에도 같은 내용이 있습니다.

**기본음과 타악기**

| 악기 | 파일 (번호) |
|---|---|
| 산조가야금 | `sanjo_gayageum_sus_mid_03.wav` (2518) |
| 25현가야금 | `25string_gayageum_sus_mid_03.wav` (2441) |
| 거문고 | 대현 `gumungo_D_scale_mid_80.wav` (2590), 유현 `gumungo_U_scale_mid_02.wav` (2596) |
| 해금 | `Haegeum_1.wav` (2406) |
| 산조아쟁 | `SanjoAjaeng_2.wav` (2371) |
| 산조대금 | `sanjo_deageum_scale_sus_04.wav` (2550) |
| 단소 | `Danso_2.wav` (2339) |
| 소금 | `소금 강세별 연주 중.wav` (2655) |
| 향피리 | `hyangpiri_scale_05_06.wav` (2505) |
| 장구 | 덩 `Janggu_1_1` (2282), 쿵 `3_1` (2288), 덕 `5_1` (2294), 기덕 `2_1` (2285), 더 `6_1` (2297), 더러러러 `4_1` (2291) |
| 꽹과리 | 갱 `Kkwaenggwari_1_1` (2213), 지 `2_1` (2216), 객 `4_1` (2222) |
| 징, 좌고 | `Jing_1.wav` (2334), `Jwago_1.wav` (2305) |

**떨림과 시김새** (괄호 안은 번호)

| 악기 | 파일 → 쓰임 |
|---|---|
| 산조가야금 | `shallow_nonghyun_mid_07` (2521) → 농현, `deep_nonghyun_mid_14` (2526) → 깊은 농현, `break_nonghyon_mid_21_22` (2524) → 꺾는음, `chosung_mid_18` (2529) → 추성, `gullim_mid_24` (2535) → 전성, `eaontuigim_mid_39` (2532) → 연튕김 |
| 25현가야금 | `nonghyun_mid_41` (2444) → 농현, `break_nonghyon_mid_19` (2450) → 꺾는음, `chosung_mid_16` (2447) → 추성, `2_eaontuigim_mid_56` (2445) → 연튕김 |
| 거문고 | `D_scale_vib_mid_87` (2593), `U_scale_vib_mid_06` (2599) → 농현, `D_chusung_mid_94` (2602) → 추성, `D_junsung_mid_97` (2605), `U_junsung_mid_43` (2611) → 전성, `U_jachul_75` (2616) → 자출 |
| 해금 | `Haegeum_13` (2495) → 농현, `Haegeum_5` (2477) → 깊은 농현, `Haegeum_11` (2493) → 추성, `Haegeum_3` (2475) → 퇴성 |
| 산조아쟁 | `SanjoAjaeng_4.mp3` (2373) → 농현, `SanjoAjaeng_5.mp3` (2374) → 꺾는음 |
| 산조대금 | `scale_vib_39` (2551) → 요성, `scale_deep_vib_48` (2552) → 깊은 요성, `stacatto_60` (2555) → 끊어 내기 |
| 단소 | `Danso_5.mp3` (2342) → 요성 |
| 소금 | `소금_강세별농음_중` (2658) → 요성, `소금_깊은농음` (2660) → 깊은 요성, `소금_스타카토_중` (2662) → 끊어 내기 |
| 향피리 | `hyangpiri_deep_vib_40.mp3` (2507) → 요성과 깊은 요성, `chusung_07` (2508) → 추성, `taesung_10` (2509) → 퇴성, `stacatto_51` (2513) → 끊어 내기 |

받았지만 쓰지 않은 파일도 있습니다. `hyangpiri_scale_vib_49`는 소리가 사라질 때만 흔들려서 떨림으로 쓸 수 없었습니다. `gumungo_U_teasung_mid_27`, `gumungo_U_chusung_mid_15`, `gumungo_M_ssareag_139`, `gumungo_M_sulgidung_138`, `Haegeum_18`도 앱에 들어 있지 않습니다.

## 5. 음원 가공

필요한 것은 Python 3, `numpy`, 그리고 PATH에 있는 `ffmpeg`입니다. 프로젝트 폴더에서 차례로 실행합니다. 모두 합쳐 1분이 걸리지 않습니다.

```
python -I tools/analyze.py raw
python tools/build_samples.py .
python -W ignore tools/build_takes.py .
```

> **순서를 지키세요.** `build_samples.py`는 `instruments.json`을 새로 쓰므로 떨림과 시김새 정보가 사라집니다. 반드시 `build_takes.py`까지 이어서 돌리고 `npm test`로 확인합니다. 2.2.0의 국악기 MP3와 `instruments.json`은 2.1.1과 같습니다. 퓨전 기능을 쓰기 위해 다시 만들 필요가 없습니다.
> `build_takes.py`는 뒤에 악기 id를 적으면 그 악기만 다시 만듭니다. 예: `python -W ignore tools/build_takes.py . piri danso`

### 1단계: 음을 나누고 높이를 잰다 (`tools/analyze.py`)

원본은 한 파일에 음계가 차례로 들어 있습니다. 10ms마다 잰 크기가 9dB 넘게 튀어 오르고, 가장 큰 소리보다 32dB 안쪽이고, 앞 시작점에서 0.25초 넘게 떨어진 곳을 음의 시작으로 봅니다. 음높이는 YIN 방식(자기상관)으로 잽니다. 결과는 `raw/analysis.json`입니다.

해금의 두 음(17.1초, 20.41초)은 배음이 기본음보다 20dB 넘게 커서 자동 측정이 틀립니다. `tools/spec.py`로 스펙트럼을 보고 확인한 값을 `build_samples.py`의 `FIX`에 적었습니다.

### 2단계: 기본음 (`tools/build_samples.py`)

| 처리 | 값 |
|---|---|
| 가짜 시작점 거르기 | 음계는 늘 올라가므로, 앞 음보다 0.6반음 넘게 높지 않으면 버림 |
| 최대 길이 | 가야금 5.5초, 거문고 4.8, 해금 3.2, 아쟁 6.5, 대금 8, 단소 6, 소금 6.5, 피리 8, 징 9, 나머지 타악기 3.5 |
| 앞뒤 다듬기 | 앞 2ms 페이드 인. 뒤는 뜯는 악기와 타악기 0.6초, 나머지 0.25초 페이드 아웃 |
| 크기 | 가장 큰 0.1초를 −17dB(타악기 −14dB)에 맞춤. 최댓값 0.89 이하 |
| 저장 | 40Hz 아래 제거, 모노 44.1kHz MP3 96kbps |
| 확인 | 만든 MP3의 음높이를 다시 재서 0.25반음 넘게 다르면 `CHECK`로 출력 |

### 3단계: 떨림과 시김새 (`tools/build_takes.py`)

파일 위쪽의 `JOB` 표에 악기, 쓰임, 원본 파일, 찾을 음역, 최대 길이, 음높이 목록이 있습니다. 음마다 다음을 합니다.

1. **나누기**: 음 사이에 쉼이 있으면 쉼으로(`split`), 쉬지 않고 이어 낸 피리와 아쟁 녹음은 음높이가 바뀌는 자리를 동적 계획법으로 찾습니다(`steps`).
2. **재기**: 10ms마다 음높이를 재서(`track`) 떨림이 무르익는 때, 음이 움직이기 시작하는 때 등을 적습니다. 항목은 [6장](#6-instrumentsjson)에 있습니다.
3. **맞추기**: 크기를 곧은 녹음에 맞춥니다. 대금, 단소, 소금의 여리게 분 떨림은 밝기도 맞춥니다(고음을 최대 9dB 올림, MIDI 74 아래 음만). 피리는 숨이 줄며 작아지는 것을 고르게 합니다.
4. **거르기**: 음높이가 어긋난 것, 오르는 폭이 0.6반음이 안 되는 가야금과 거문고의 추성, 떨림 폭이 0.26반음이 안 되는 관악기 녹음은 뺍니다.
5. **정리**: 쓰지 않게 된 MP3를 지웁니다.

**음높이는 바꾸지 않습니다.** 피리의 보통 떨림과 깊은 떨림은 같은 원본에서 나왔습니다. 깊은 떨림은 크게 흔드는 앞부분부터, 보통 떨림은 물결이 고르게 잦아든 뒷부분부터 씁니다.

### 결과

| 악기 (id) | 기본 | 떨림 `vib` | 깊은 떨림 `deep` | 시김새 `orn` | 주법 `tech` |
|---|---|---|---|---|---|
| 산조가야금 (`sanjo_gayageum`) | 12 | 12 | 12 | 추성 11, 꺾는음 12, 전성 12 | 연튕김 12 |
| 25현가야금 (`gayageum25`) | 25 | 25 | | 추성 24, 꺾는음 23 | 연튕김 25 |
| 거문고 (`geomungo`) | 16 | 19 | | 추성 7(대현만), 전성 19 | 자출 10 |
| 해금 (`haegeum`) | 14 | 14 | 14 | 추성 1, 퇴성 1 | |
| 산조아쟁 (`ajaeng`) | 8 | 8 | | 꺾는음 8 | |
| 산조대금 (`daegeum`) | 13 | 16 | 15 | | 끊어 내기 17 |
| 단소 (`danso`) | 5 | 9 | | | |
| 소금 (`sogeum`) | 15 | 12 | 2 | | 끊어 내기 14 |
| 향피리 (`piri`) | 12 | 10 | 10 | 추성 10, 퇴성 12 | 끊어 내기 12 |
| 장구, 꽹과리, 징, 좌고 | 6, 3, 1, 1 | | | | |

모두 539개입니다. 선율악기 아홉 가지로 낼 수 있는 음은 285개이고, 120개는 그 음의 녹음이 있습니다. 나머지 165개는 가까운 음의 녹음을 통째로 옮겨 냅니다. 옮기는 폭은 2.5반음 안쪽입니다. 거문고의 맨 아래와 맨 위 세 음씩만 최대 4.7반음까지 옮깁니다. 떨림과 시김새 녹음은 3.6반음(`craft.js`의 `NEAR`) 안에서만 옮깁니다.

### 실연 장단과 가락

연주자가 통째로 연주한 녹음입니다. 박과 세기가 사람의 것이라 한 음씩 이은 소리보다 현장감이 큽니다.

- **민요 합주** 15묶음(14곡, 아리랑은 두 조): 대금, 피리, 해금, 가야금, 아쟁 연주자가 같은 민요를 같은 빠르기와 조로 따로 연주한 녹음을 겹칩니다. 같은 가락을 저마다 다르게 꾸며 자연스러운 합주가 됩니다. 장구는 같은 장단의 반주 녹음입니다. 경기대풍류의 굿거리도 재 보았지만 악기마다 빠르기와 가락이 달라 합주로 겹치지 않았습니다.
- **장단** 23묶음(되풀이 18, 한 번만 5): 민속악 반주 장구, 사물놀이, 동해안 별신굿, 판소리 소리북.
- **얹는 가락** 37개: 산조, 시나위, 메나리, 민속악, 구음.

- **출처**: 국립국악원 국악기 디지털 음원의 [악구](https://www.gugak.go.kr/digitaleum/front/phrase/list.do)와 [확장](https://www.gugak.go.kr/digitaleum/front/extend/list.do). 공공누리 제1유형(출처표시)입니다. 같은 사이트의 작곡가 샘플 음원은 제4유형이라 쓰지 않았습니다.
- **목록**: 원본 파일 이름과 제목, 몇 박째에 놓는지는 `tools/live-sources.json`에 있습니다. `kind`가 `song`이면 민요 합주입니다. 원본 329개를 쓰고, 빠르기를 달리해 쓰는 장구가 있어 만든 파일은 360개입니다.
- **만들기**: 원본 WAV를 `raw/live/src/`에 같은 이름으로 두고 실행합니다. NumPy와 `rubberband` 필터가 든 FFmpeg가 필요합니다.

```
python tools/build_live.py
node --test test/live.test.mjs
```

스크립트는 첫 박이 모든 파일에서 0.03초(`LEAD`)에 오도록 자르고, 악기마다 정한 크기(`LEVEL`, 민요 합주는 `SONG`)로 맞춘 뒤 모노 44.1 kHz MP3로 저장합니다. 민요 합주는 80 kbps, `together` 묶음은 96 kbps, 나머지는 128 kbps입니다. 바뀐 항목만 다시 만듭니다.

함께 묶은 녹음끼리 빠르기와 본청이 다르면 미리 맞춥니다.

- 가락: 빠르기 8%, 음높이 1.3반음 이내입니다. 민요는 줄이 고정된 가야금을 기준으로 15센트 넘게 벗어난 녹음 18개만 조율했고, 맞춘 뒤 차이는 5센트 이내입니다.
- 장구: 테이프처럼 빠르기와 음높이를 함께 바꿉니다(최대 13%). 중모리 장구를 80 BPM 농부가에 쓸 때만 빠르기 33%, 음높이 2.5반음을 따로 바꿉니다.
- `together`: 한 연주자의 여러 녹음을 같은 크기로 틀어 녹음 사이의 세고 여림을 남깁니다.

`public/live-bank.js`는 스크립트가 만드는 파일이므로 손으로 고치지 않습니다.

`public/live.js`의 `perform()`이 실연을 이벤트로 바꿉니다.

- 악보의 빠르기에 맞춰 녹음을 12%(`STRETCH`)까지 빠르거나 느리게 틉니다. 음높이도 함께 움직이므로 다른 선율과 겹칠 때 0.3반음 넘게 달라지면 `notice`로 알립니다. 범위를 벗어나면 쓸 수 있는 BPM을 오류로 알려 줍니다.
- 도중에 빠르기가 바뀌면 마디마다 나눠 따라갑니다. 나눈 도막은 0.03초 겹치며 넘어가고, 같은 녹음이 이어지는 자리에서는 통째로 튼 것과 같습니다.
- `free`인 가락(메나리, 구음)은 박에 매이지 않고 녹음한 빠르기로 흐릅니다.
- 화면의 장단 탭은 한 마디씩 만들어 이어 틉니다(`Engine.play()`의 `turn`). 그래서 악기를 빼거나 가락을 얹으면 다음 마디부터 바뀝니다.

### 피아노와 드럼 음원

| 선택 | MP3 위치 | 길이와 패드 목록 | 원본 목록 |
|---|---|---|---|
| 실제 녹음 `acoustic` | `public/samples/acoustic/` | `public/acoustic-bank.js` | `tools/acoustic-sources.json` |
| Sound 생성음 `sound` | `public/samples/fusion/` | `public/fusion-bank.js` | `tools/fusion-sources.json` |

각 폴더에 피아노 88개(`piano/021.mp3`~`108.mp3`)와 드럼·타악기 61개(`drums/027.mp3`~`087.mp3`)가 있습니다. 숫자는 파일 식별자입니다. 두 음원 모두 MP3 모노 44.1 kHz, 128 kbps로 변환해 배포하며 연주 시점에는 녹음마다 원래 속도(`rate: 1`)로 재생합니다.

- 피아노는 [아이오와대학교 Electronic Music Studios](https://theremin.music.uiowa.edu/MISpiano.html)에서 Evan Mazunik가 Steinway & Sons model B를 연주한 녹음입니다. [이용 안내](https://theremin.music.uiowa.edu/MIS.html)도 참고하세요. A0~C8 각각의 단음 파일을 사용했습니다. 보통 `mf`이고 A0과 G♭7~C8은 `ff`, B♭0은 `pp`입니다. FFT로 기본음과 저음 배음을 재고 A4=440 Hz에 맞게 한 음 전체를 일정한 비율로 조율합니다. A0 원본의 배음은 B♭0 쪽에 가까워 측정 시작점을 한 반음 올린 뒤 A0에 맞춥니다.
- 드럼과 타악기는 Audizer가 배포한 [Big Rusty와 Virtuosity Jazz](https://audizer.com/free-drum-kits/acoustic/), [Virtuosity Percussion](https://audizer.com/free-drum-kits/virtuosity-percussion/), [Versilian Community Sample Library](https://versilian-studios.com/vcsl/), [FreePats World Percussion](https://freepats.zenvoid.org/Percussion/world-and-rare-percussion.html)의 CC0 단음을 씁니다. 타격 앞 여백과 끝 잡음을 정리하고 음량을 맞춥니다. 녹음과 생성음의 패드 자리는 같습니다. 전자 효과음 등 일부 자리에는 슬릿 드럼, 래칫, 프레임북 등 실연 악기를 배치했습니다. `id`는 공통이고 화면은 해당 음원의 악기 이름을 씁니다.
- 선택용 음원은 OpenAI Sound에서 음별·타법별로 생성하고 구간을 나눠 선별했습니다. 원본마다 사용할 타격 순서와 구간을 `fusion-sources.json`에 기록했습니다. 국악기와 실연 파일은 이 빌드에 쓰지 않습니다.

기존 MP3로 실행하고 시험할 때는 Node.js만 필요합니다. 다시 가공할 때만 Python 3, NumPy와 FFmpeg(`libmp3lame` 포함)를 준비합니다.

```
python tools/build_acoustic.py --fetch
python tools/build_fusion.py
node --test test/fusion.test.mjs
```

첫 명령은 `raw/acoustic/`에 없는 원본만 내려받습니다. 캐시가 있으면 `--fetch`를 빼고 오프라인에서 가공할 수 있습니다. 둘째 명령은 `raw/fusion/`에 지정된 Sound 원본 WAV(48 kHz, 16비트)가 있을 때만 실행합니다. 원본 캐시는 저장소에서 제외합니다. 다시 만든 MP3와 해당 길이 목록을 함께 갱신하고 건반과 패드별로 들어 보세요.

## 6. instruments.json

`public/instruments.json`은 악기와 녹음의 목록입니다. **스크립트가 만드는 파일이므로 손으로 고치지 않습니다.**

```jsonc
{
  "credit": "...", "creditUrl": "...",
  "instruments": [{
    "id": "piri", "name": "향피리",
    "kind": "wind",                 // pluck 뜯는 악기, bow 활, wind 관악기, perc 타악기
    "samples": [ /* 곧게 낸 기본음 */ ],
    "vib": [], "deep": [],          // 보통 떨림, 깊은 떨림
    "orn": { "chuseong": [], "toeseong": [] },   // 추성, 퇴성. 그 밖에 kkeok 꺾는음, jeonseong 전성
    "tech": { "cut": [] },          // 끊어 내기. 그 밖에 yeon 연튕김, jachul 자출
    "source": [{ "file": "원본 이름", "seq": 2505 }],
    "low": 34, "high": 72           // 거문고에만 있다. 없으면 기본음 음역 위아래로 두 반음
  }]
}
```

녹음 하나의 칸입니다. 시간은 모두 **녹음 안에서의 초**입니다.

| 칸 | 뜻 | 있는 곳 |
|---|---|---|
| `file`, `dur` | `public/samples/` 아래 경로, 길이 | 모두 |
| `midi` | 실제로 잰 음높이(소수). 재생 빠르기를 이 값으로 계산 | 선율악기 |
| `note` | 그 줄이나 구멍의 본래 음(정수) | 기본음 |
| `stroke`, `name` | 타법 id와 이름. 예: `deong`, `덩` | 타악기 |
| `on`, `end` | 음이 자리 잡는 때, 고르게 이어지는 끝 | 관악기, 활 |
| `sway` | 떨림이 무르익는 때 | 관악기와 활의 떨림, 꺾는음 |
| `tops` | 떨림 물결의 꼭대기들. 두 녹음을 이을 때 여기서 넘어간다 | 관악기와 활의 떨림 |
| `turn` | 음이 움직이기 시작하는 때 | 관악기와 활의 추성, 퇴성 |
| `hit` | 둘째 손톱이 닿는 때. 튕기기는 여기서부터 쓴다 | 연튕김 |
| `mid` | 음 중간부터 시작하는 녹음. 음 머리는 기본음이 맡는다 | 관악기 떨림 일부 |
| `lv` | 0.2초마다 몸통 크기와의 차이(dB). 이을 때 크기를 고르게 한다 | 관악기, 활 |

## 7. 그림과 문양

| 것 | 만든 방법 | 위치 |
|---|---|---|
| 배경, 처마, 현판, 악기 몸통, 소품, 바탕 질감 | ChatGPT 이미지 생성으로 10장을 만든 뒤 `tools/art/build.py`로 자르고 이음새를 없앰 | `public/art/*.webp` |
| 전통 문양 8가지 | `tools/patterns.mjs`가 좌표로 그림. 외부 그림을 쓰지 않음 | `public/art/pattern/*.svg` |
| 줄, 안족, 괘, 지공 위치, 정간보, 장구 부호 | 화면에서 코드로 그림 | `stage.js`, `paper.js` |
| 누른 자리의 빛과 물결 | GLSL 셰이더 | `fx.js` |
| 글꼴 | Google Fonts의 송명, Gothic A1, Noto Serif KR(OFL) | `index.html`에서 불러옴 |

이미지 생성 지시문은 [tools/art/image-jobs.json](tools/art/image-jobs.json)에 그대로 있습니다. 원본 PNG(`raw/art`)는 저장소에 없습니다. 작은 소품과 질감은 한 장에 2×2로 모아 생성한 뒤 잘랐습니다. `docs/*.jpg`는 앱 화면을 찍은 것입니다.

```
python tools/art/build.py      # Pillow, numpy 필요. raw/art/*.png가 있어야 한다
node tools/patterns.mjs
```

## 8. 코드 구조

### 파일

| 파일 | 맡은 일 | 쓰는 곳 |
|---|---|---|
| `public/score.js` | 음이름과 율명, 장단 15가지, 악보 표기 해석, 악보 → 이벤트(`compile`), 한 음 → 녹음(`play`) | 브라우저 + 서버 |
| `public/score-file.js`, `musicxml.js` | MXL 컨테이너와 XML 검증, 마디·보표·빠르기 해석 | 브라우저 + 서버 |
| `public/import-score.js` | MusicXML·JSON·음이름을 가져와 국악기로 편성하고 원음과 차이를 안내 | 브라우저 + 서버 |
| `public/import-editor.js`, `import.css` | 악보 파일 열기, 음표 수정과 취소, 정간보와 재생·내보내기 연결 | 브라우저 |
| `public/expression.js` | 구절별 세기, 여운과 완급, 악기별 원근 | 브라우저 + 서버 |
| `public/craft.js` | 주법, 시김새, 음계, 녹음 고르기와 잇기(`phrase`) | 브라우저 + 서버 |
| `public/live.js`, `live-bank.js` | 통째로 연주한 장단과 가락을 이벤트로 바꾸기, 무대 위 악기 자리 | 브라우저 + 서버 |
| `public/fusion.js`, `acoustic-bank.js`, `fusion-bank.js` | 피아노와 드럼, 음원 선택과 출처, 패드 이름, 비트·코드를 음 목록으로 변환 | 브라우저 + 서버 |
| `public/fusion-score.js` | 스타일 6종, 박 수가 맞는 장단 고르기, 코드에 맞춘 선율과 퓨전 악보 작성 | 브라우저 + 시험 |
| `public/fusion-editor.js`, `fusion.css` | 장구·드럼 선택과 교대, 구음과 박 표시, 타점 편집과 저장 | 브라우저 |
| `public/fusion-stage.js` | 건반과 페달, 드럼 패드 네 묶음, 글쇠 배치 | 브라우저 + 시험 |
| `public/recording.js` | 손 연주를 반주와 구분해 이벤트로 정리 | 브라우저 + 시험 |
| `public/dsp.js` | 씨앗 있는 난수, 울림, 밝기, 필터 계수, 이을 때 물결 맞추기 | 브라우저 + 서버 |
| `public/engine.js` | Web Audio로 이벤트를 소리 냄. 미리 예약, 반복, WAV 저장 | 브라우저 |
| `public/stage.js` | 악기 그리기와 누를 수 있는 자리(`slots`) | 브라우저 |
| `public/fx.js` | 셰이더 효과 | 브라우저 |
| `public/paper.js` | 정간보 | 브라우저 |
| `public/words.js` | 화면의 도움말과 문양 설명 글 | 브라우저 |
| `public/app.js` | 위의 것을 묶음. 입력(마우스, 터치, 키보드, MIDI), 장단 짜기, 녹음, AI 연결 | 브라우저 |
| `server/web.mjs` | 정적 파일 서버와 AI 명령 전달 | 서버 |
| `server/omr.mjs`, `tools/prepare_staff.py` | 오선보 사진과 PDF를 임시 폴더에서 정리하고 homr를 호출 | 로컬 서버 |
| `server/mcp.mjs` | MCP 도구 7개 | 서버 |
| `server/render.mjs` | 이벤트 → WAV | 서버 |
| `examples/*.mjs` | 내장 악보 JSON을 생성하는 예제 | 개발 |

`score.js`, `craft.js`, `dsp.js`, `fusion.js`와 음원 목록 파일은 브라우저와 Node.js가 함께 불러옵니다. 이 모듈 안에서는 DOM이나 Node 전용 기능을 쓰지 않습니다.

### 한 음이 소리가 되기까지

선율악기의 중심은 `play(inst, midi, opts)`입니다. 손으로 칠 때와 악보로 연주할 때가 같은 함수를 지납니다. 손으로 칠 때는 언제 뗄지 모르므로 길이 `d`가 없습니다. 타악기는 타법으로 해당 파일을 직접 고릅니다.

**피아노와 드럼**

- `instrumentsOf(manifest)`가 국악기 13종에 `PIANO`와 `DRUMS`를 더합니다. 원래 `instruments.json`의 구조와 내용은 유지합니다. `samplesOf()`와 `drumOf()`는 선택한 음원만 조회합니다. 피아노와 드럼은 떨림과 시김새, 음높이 흔들기를 적용하지 않습니다.
- 피아노는 건반을 떼거나 페달을 놓을 때 0.18초에 걸쳐 소리를 줄입니다. 눌러 두면 녹음 끝까지 연주합니다. 같은 파트에서 열린 하이햇을 친 뒤 다른 하이햇 타점이 오면 0.02초에 걸쳐 잦아듭니다.
- `compile()`은 장구와 드럼의 타점을 악보에 적힌 박으로 구분합니다. 교대 경계는 `secAt()`으로 초를 구합니다. 손맛으로 타점이 앞당겨지거나 심벌 여운이 길어도 다음 두 마디에 원음이 넘어가지 않도록 시작과 감쇠를 조정합니다. 공간 울림은 자연스럽게 남습니다.

**뜯는 악기** (가야금, 거문고)
1. `strokes()`가 주법을 손놀림으로 풉니다. 예: 싸랭 = 옥타브 아래 음, 0.07초 뒤 본음.
2. 본음에 쓸 녹음을 시김새 녹음 → 주법 녹음 → 떨림 녹음 → 가장 가까운 기본음 순으로 고릅니다. 예를 들어 가야금 `D4[연튕김,추성]`은 추성 녹음을 씁니다. 연튕김은 `tech`와 정간보에서 빼고 생략한 이유를 `notice`와 화면에 표시합니다. `D4[싸랭,추성]`처럼 앞에 따로 음을 낼 수 있으면 둘 다 연주합니다.
3. 같은 음을 거듭 뜯으면 옆 줄의 녹음과 번갈아 써서 기계처럼 들리지 않게 합니다.

**관악기와 활** (대금, 단소, 소금, 피리, 해금, 아쟁)
1. `chain()`이 앞 음과 끊김 없이 이어지는지 봅니다. 관악기는 한 숨이 10초를 넘으면 긴 음 끝에서 저절로 쉽니다.
2. `phrase()`가 한 음을 녹음 여러 도막으로 나눕니다. 새로 시작하는 음만 녹음의 첫머리를 쓰고, 이어지는 음은 고르게 울리는 가운데에서 매번 다른 자리를 씁니다. 첫머리에는 음이 미끄러져 오르는 소리가 들어 있어서, 이어지는 음마다 쓰면 기계음처럼 들립니다.
3. 떠는 음은 곧은 녹음으로 시작해 떨림 녹음으로 겹쳐 넘어갑니다. 녹음보다 긴 음은 가까운 녹음을 최대 두 개까지 골라 번갈아 잇습니다. 떨리는 중이면 물결의 꼭대기(`tops`)에서 넘어갑니다. 한 음에 60번 넘게 이어야 해도 남은 길이가 다 채워질 때까지 계속합니다. 한 번 이을 때마다 최소 0.2초씩 전진합니다.
4. 추성과 퇴성은 녹음의 끝을 음의 끝에 맞춥니다. 손으로 칠 때는 손을 떼는 순간 `closing()`이 붙입니다.
5. `breath()`가 도막마다 크기 꺾은선을 만들고, `align()`이 두 녹음의 파형이 어긋나 소리가 꺼지지 않도록 시작점을 한 주기 안에서 옮깁니다.

**소리 내기** (`engine.js`의 `sing`, `render.mjs`의 반복문)
녹음 → 재생 빠르기(`rate`) → 밝기(저역통과) → 음색(고역 선반) → 크기 꺾은선 → 좌우 위치 → 울림 → 최댓값 제한. 브라우저는 압축기(DynamicsCompressor)로, 서버는 전체를 0.89 이하로 줄여 찌그러짐을 막습니다.

브라우저의 WAV 저장은 이벤트가 250개 이상이면 `renderOffline`에서 6초 단위로 나눠 예약합니다. 같은 `OfflineAudioContext`를 끝까지 사용하므로 구간 경계에서도 앞 음과 잔향이 이어집니다. 정지와 재개를 지원하지 않는 브라우저에서는 처음에 모든 음을 예약합니다. 실시간 재생과 MCP의 파일 렌더링은 이 경로를 사용하지 않습니다.

### 음계와 저절로 붙는 시김새

`craft.js`의 `MODES`에 음계마다 떠는 음과 꺾는 음이 적혀 있습니다. 숫자는 본청에서 잰 반음입니다.

| id | 이름 | 음 | 떠는 음(깊이) | 시김새 |
|---|---|---|---|---|
| `pyeong` | 평조 | 0 2 5 7 9 | 0 (0.35) | |
| `gyemyeon` | 계면조(육자배기토리) | 0 2 3 5 7 10 | 7 (0.85) | 2에서 꺾는음 |
| `gyeong` | 경토리 | 0 2 5 7 9 | 긴 음 모두 (0.3) | |
| `menari` | 메나리토리 | 0 3 5 8 10 | 0 (0.5) | 5에서 퇴성 |
| `susim` | 수심가토리 | 0 2 5 7 10 | 7 (0.6) | 10에서 퇴성 |
| `all` | 열두 음 모두 | | | |

깊이가 0.6을 넘으면 깊은 떨림 녹음을, 그 아래면 보통 떨림 녹음을 씁니다. 깊이를 소리로 계산하지 않고 두 가지 녹음 가운데 고릅니다.

### 화면

- `app.js`의 `S`가 지금 악기, 악기마다 고른 주법과 시김새를 기억합니다. 세기, 울림, 음계 같은 설정은 `localStorage.gugak`에 저장됩니다.
- 브라우저는 누르기 전에 소리를 낼 수 없습니다. "소리 켜기"가 `Engine.unlock()`을 부르고, 그전에는 연주 요청에 `audio_locked`로 답합니다.
- 악기를 바꾸면 기본음을 먼저, 떨림과 시김새를 그다음에 받습니다(`preload`). 쓰지 않는 악기의 녹음은 메모리에서 내립니다.
- 장단을 시작하는 `beatOn()`은 `Engine.play()`의 `preload`에 장구 타법 여섯 가지를 모두 넘깁니다. 처음 장단에 없던 타법으로 바꿔도 다음 반복에서 바로 울립니다. 모든 칸을 비우면 장단을 멈춥니다.
- 퓨전 탭은 장구만 기본으로 켭니다. 리듬에 따라 장구의 구음, 드럼 편집판 또는 둘을 보여 줍니다. 교대 중에는 현재 울리는 쪽만 표시등이 움직입니다. 장단 탭의 독립 반주는 합주를 시작할 때 멈춥니다.
- `localStorage`의 `gugak.fusion.1`에 스타일별 초안을 보관합니다. **기본 패턴**은 현재 스타일의 드럼 칸만 되돌립니다. 음원은 새 화면에서 실제 녹음으로 시작합니다. 합주 중 바꾼 편집값은 다음 재생부터 적용됩니다.
- **함께 녹음**은 반주 첫 박을 기준으로 직접 친 음을 새 파트에 넣고, 일찍 멈춘 경우 뒤쪽 반주를 잘라 냅니다. **곡** 탭에는 마지막 합주와 녹음을 보관합니다. 새로고침하면 녹음은 사라지므로 WAV로 저장합니다. 퓨전의 악보 저장은 편집한 악보를 JSON으로 내보냅니다.
- 개발자 도구에서 `window.gugak`으로 `eng`, `stage`, `slots()`, `sheet()`를 들여다볼 수 있습니다.
- WebGL이 없거나 움직임 줄이기를 켠 기기에서는 셰이더 대신 CSS 효과가 나옵니다.
- `/?song=<식별자>`를 열면 `app.js`가 `SONGS`에 등록된 항목만 선택해 **곡** 탭에 표시합니다. 연주는 **듣기**를 눌러야 시작합니다. 주소에 `#import`도 있으면 **악보** 탭을 먼저 표시합니다.
- HTTP로 `127.0.0.1` 또는 `localhost`에 접속할 때만 `public/local-songs.json`을 읽어 기본 목록에 합칩니다. 파일이 없으면 기본 목록을 그대로 씁니다. [로컬 파일 관리](#12-자주-하는-수정)도 참고하세요.

### 홍보 영상 제작

60초 홍보편은 웹앱의 악기 화면과 연주 이벤트를 사용했습니다. 촬영과 합성은 로컬 작업 폴더 `raw/`에서 진행하고 결과물은 `output/`에 보관합니다. 여섯 악기 분할 화면은 영상에서만 사용하며 웹앱의 재생 화면과 모바일 레이아웃은 그대로 유지합니다.

1. 시작과 끝에 ImageGen으로 만든 ‘국악 연주대’ 금박 붓글씨와 자개 산수 배경을 사용했습니다. 제작자 표기는 `game studio nullbyte`입니다.
2. 곡 선택과 재생 버튼을 누르는 장면은 사이트 전체 화면을 고정한 채 보여 줍니다. 합주 장면에서는 실제 악기 화면 여섯 개를 두 열, 세 줄로 배치했습니다.
3. 웹앱의 `Stage`와 `Fx`가 그린 화면 위에 영상용 GLSL 셰이더로 타점의 빛과 잔광을 합성했습니다. 상단 중앙은 문구 없이 비워 두고, 엔딩에는 오픈소스 안내와 소스 코드의 MIT 표기, 음원 출처를 구분해 넣었습니다.

최종 MP4는 1920×1080, 30 fps, 1,800프레임입니다. H.264 영상과 48 kHz 스테레오 AAC 음성이 모두 60초인지 확인했습니다.

## 9. 악보와 이벤트

### 악보 (입력)

`compile()`과 MCP가 받는 모양입니다. 길이와 위치의 단위는 **박**입니다. 자세한 표기법은 [MCP_GUIDE.md](MCP_GUIDE.md)에 있습니다.

```json
{
  "title": "예시", "bpm": 60, "mode": "gyemyeon", "tonic": "D4", "beats_per_line": 4,
  "parts": [
    { "instrument": "daegeum", "melody": "D4:1 A4:3" },
    { "instrument": "janggu", "jangdan": { "name": "중모리", "repeat": 1 } }
  ]
}
```

`sample_bank`는 실제 녹음 `acoustic`이 기본이며 `sound`로 바꿀 수 있습니다. `rhythm`은 `janggu`, `drums`, `alternate`, `none`으로 장구·드럼을 따로 선택하거나 교대·제외합니다. 직접 작성하는 악보에서 생략하거나 `both`면 적힌 파트를 모두 연주합니다. 교대는 첫 두 마디가 장구이고 `beats_per_line`이 한 마디입니다. 3박 곡은 3으로 지정하고 생략하면 4박으로 봅니다.

`piano`는 개별 음과 화음 외에 `chords`(코드 진행), `drums`는 개별 타법 외에 `beat`(프리셋 또는 직접 적은 패턴)를 받습니다. 두 필드 모두 `at`과 `repeat`를 받으며 `melody`, `notes`와 같은 시간축을 씁니다. 퓨전 탭에서는 코드 하나가 한 마디이고 직접 쓴 가락이 짧으면 다음 반복 전에 남은 박을 쉽니다.

`instrument`가 `live`인 파트는 `live`에 실연을 하나 또는 목록으로 적습니다. 예: `{ "name": "드렁갱이 1장", "at": 0, "beats": 64, "from": 0, "only": ["janggu"], "volume": 1 }`. 음표가 없으므로 `melody`, `notes`, `jangdan`과 같은 파트에 둘 수 없고, 악보 탭에서 열면 고치지 않고 그대로 넘깁니다.

### 악보 가져오기

**악보** 탭은 `/#import`로 바로 열 수 있습니다. 파일을 읽고 편성을 바꿔도 저장이나 연주를 시작하지 않습니다. **정간보 보기**와 **국악기로 듣기**가 마지막 편성을 곡 탭의 **내 악보**에 연결합니다. 녹음과 AI 연주를 따로 유지합니다. 가져온 악보와 음표 수정 이력은 메모리에만 두며 악보를 닫거나 새로고침하면 비워집니다.

- `readMxl`은 파일을 디스크에 풀지 않습니다. ZIP의 중앙 디렉터리와 `META-INF/container.xml`에서 첫 악보만 찾고 저장 방식과 deflate를 지원합니다. CRC와 실제 해제 크기를 확인합니다. 파일은 16 MiB, 내부 XML은 8 MiB, ZIP 항목은 512개까지입니다. 내부 DTD와 엔티티 선언은 받지 않습니다.
- `readScoreText`는 MusicXML(`score-partwise`, `score-timewise`), 연주대 JSON과 `parseMelody` 형식의 텍스트를 받습니다. 브라우저의 DOMParser와 서버의 `@xmldom/xmldom`을 같은 해석기에 넘깁니다. 악보의 `divisions`, `duration`, `backup`, `forward`로 화음, 다른 성부, 쉼표, 잇단음표의 시간을 계산합니다. 이음줄은 같은 성부의 같은 음끼리만 합칩니다. 보표별로 파트를 나누고 한 마디에서 가장 늦게 끝나는 성부를 기준으로 다음 마디를 시작합니다.
- 6/8, 9/8, 12/8 등은 점4분음표를 한 박으로 셉니다. 첫 박자표를 기준으로 박과 빠르기를 함께 환산합니다. 빠르기가 없으면 80 BPM을 제안합니다. 바꾼 첫 빠르기에 맞춰 뒤의 빠르기도 비례해 바뀝니다. 단순 도돌이표는 16회까지 펼칩니다. 볼타, 다 카포, 달 세뇨, 코다, 길이가 없는 꾸밈음, 음높이 없는 타악기 등은 해석하지 못한 내용을 알립니다. 가사와 모든 연주 기호를 옮기지는 않습니다.
- `arrangeScore`는 보표별로 국악기를 선택합니다. 원래 음높이를 우선하고, 필요하면 파트 전체를 정수 옥타브만큼 옮깁니다. 음역보다 폭이 넓으면 벗어난 음만 옮겨 개수를 표시합니다. `exact`를 켜면 음역 밖의 음을 오류로 알립니다. 국악기 JSON의 주법과 반주는 보존합니다. 피아노와 코드 진행은 25현가야금으로 옮기고 드럼은 제외합니다.
- 장구 기본형은 선택한 경우에만 더합니다. 못갖춘마디를 건너뛰고 첫 온마디에서 시작합니다. 마지막 주기를 남은 길이에 맞춰 자릅니다. 기존 장구가 있으면 중복하지 않습니다. 최대 4,000음, 600초, 녹음 8,000도막은 전체 편성에 적용합니다.
- **음표 확인 및 수정**은 한 번에 8개씩 보여 줍니다. 음이름, 시작 박, 길이 변경과 추가·삭제가 가능하며 최근 100회까지 취소합니다. 시작 박은 0부터입니다. 음을 지워도 다른 음이 당겨지지 않습니다. `R:길이`와 개별 `notes`를 함께 두면 마지막 쉼표도 `compile`과 JSON 왕복에서 보존합니다.

### 오선보 사진과 PDF

선택 기능입니다. Windows PowerShell에서 아래와 같이 이 프로젝트 안에 별도 환경을 준비합니다. Python 3.12에서 확인했습니다. 첫 준비 때 모델을 내려받습니다.

```powershell
py -3.12 -m venv raw/omr/venv
& .\raw\omr\venv\Scripts\python.exe -m pip install --only-binary=:all: "homr[cpu]==1.0.0"
& .\raw\omr\venv\Scripts\python.exe -m homr.main --no-title --init
npm start
```

다른 환경은 `GUGAK_OMR_PYTHON`에 가상환경의 Python 절대 경로를 지정합니다. 기본 위치는 Windows의 `raw/omr/venv/Scripts/python.exe`, 다른 운영체제의 `raw/omr/venv/bin/python`입니다. [homr CLI](https://github.com/liebharc/homr)는 AGPL-3.0, [homr contributors의 모델 가중치](https://github.com/liebharc/homr/blob/main/LICENSE_WEIGHTS.md)는 CC BY-SA 4.0입니다. 이 폴더는 Git에서 제외합니다.

웹앱은 `GET /api/omr`의 `available` 값으로 인식 가능 여부를 표시합니다. 이 값은 서버가 Python 실행 파일과 전처리 스크립트에 접근할 수 있는지 확인한 결과입니다. 모델 설치까지 확인하려면 실제 오선보를 한 쪽 읽어 봅니다.

`POST /api/omr`는 같은 출처에서 보낸 `application/octet-stream` 본문을 받아 한 번에 한 작업씩 처리합니다. 파일은 16 MiB 이하, PNG·JPEG는 3,200만 화소 이하에 가로와 세로가 각각 16,000픽셀 이하, 잠금이 없는 PDF는 1~8쪽까지입니다. 긴 PDF는 필요한 쪽만 분리해 엽니다.

`prepare_staff.py`는 회전 정보와 투명 배경을 정리하고 긴 변을 3,500픽셀 이내로 줄입니다. 서버가 파일명을 정하고 인식기를 직접 실행합니다. MusicXML과 쪽 수를 읽은 뒤 전용 임시 폴더를 정리합니다. 실패·시간 초과·취소 때도 같은 정리 경로를 거칩니다.

인식 대상은 인쇄된 오선보입니다. 스캔이 흐리거나 겹음과 잇단음표가 복잡하면 원본과 마디별 음높이, 길이, 이음줄, 쉼표를 대조하세요. 정간보 사진, 손글씨, 가락선 그림은 자동 인식 범위에 들지 않습니다. 가락선에 기준음이나 빠르기 표시가 없으면 절대 음높이와 BPM을 확정할 수 없습니다.

### 연주 표현

`expression`은 0~1이고 생략하면 기존 연주를 유지합니다. 화면에서는 자연스럽게 0.65, 풍부하게 1입니다. `humanize`는 음마다 독립적인 흔들림, `expression`은 같은 박을 공유하는 합주와 구절의 변화를 담당합니다. `b`와 `db`, 악보 빠르기와 음높이는 유지합니다. 완급과 강약 계수는 청취로 정한 추정값입니다.

`phrasing`에서 마디 첫 박에 다시 모이도록 실제 시작 시각과 음 길이를 조절합니다. 관악기와 활 악기는 쉼과 숨표로 구절을 나눠 세기 곡선을 그립니다. 마지막 음과 쉼 직전의 숨표도 반영합니다. 빠르게 뜯는 현의 여운은 다음 음을 가리지 않게 줄입니다. 파트의 `distance`는 0(앞)~1(뒤)이며 직접음, 고역, 잔향으로 보낼 비율을 정합니다. 지정하지 않으면 표현 강도에 맞춰 악기별 위치를 정합니다. 브라우저와 서버 양쪽에서 한 공간의 울림을 공유합니다.

### 마당 무대

`space: "stage"`에서는 악기를 가로 20 m, 깊이 14 m 마당에 앉힙니다. 자리는 `live.js`의 `SEATS`에 있습니다. 자리마다 직접 오는 소리와 바닥·벽에서 튕긴 소리를 계산한 짧은 울림(`dsp.js`의 `seatImpulse`, 0.1초)을 입히고, 먼 자리일수록 공통 잔향으로 많이 보냅니다(`seatSend`). 파트에 `pan`을 적으면 좌우만 그쪽으로 옮깁니다. 브라우저는 자리마다 ConvolverNode를 하나씩, 서버는 같은 자리의 소리를 모아 한 번에 계산합니다. 배치와 반사음의 크기는 청취로 정했습니다.

### 이벤트 (출력)

위 악보에서 나온 둘째 음(A4)입니다. 계면조에서 본청 D의 다섯째 위 음이라 깊은 떨림 녹음이 저절로 골라졌습니다.

```json
{
  "b": 1, "db": 3, "t": 1, "d": 3,
  "inst": "daegeum", "kind": "wind", "part": 0, "main": true,
  "file": "daegeum/deep04.mp3", "midi": 69, "rate": 1.0317, "offset": 0.1,
  "gain": 0.8, "pan": 0, "tone": 15401, "shelf": 0,
  "env": [[0, 0], [0.05, 0.93], [1.36, 1], [3, 0.81]],
  "sway": 2, "span": 3, "label": "A4", "len": 5.2, "at": 0
}
```

| 칸 | 뜻 |
|---|---|
| `b`, `db` / `t`, `d` | 시작과 길이. 앞은 박, 뒤는 초 |
| `file`, `rate`, `offset` | 어느 녹음을, 몇 배 빠르기로, 몇 초 지점부터 |
| `gain`, `env`, `fade` | 크기, 음 안에서의 크기 꺾은선, 끝의 페이드 |
| `tone`, `shelf` | 밝기(저역통과 Hz), 뜯는 자리에 따른 음색(dB) |
| `main` | 그 음의 중심 도막. 정간보와 화면 효과는 이것만 본다 |
| `seg` | 앞 도막에 이어지는 도막. 이을 때 파형을 맞춘다 |
| `sway` | 1 보통 떨림, 2 깊은 떨림 |
| `who`, `spread` | 실연(`kind: "live"`)의 연주 악기 이름, 무대 자리를 그대로 쓰는지 |
| `orn`, `tech`, `cut`, `cell` | 시김새, 주법, 같은 줄을 다시 뜯어 그치는 때, 장단 안의 소박 자리 |

`compile()`의 결과는 `{ title, bpm, seconds, events, space, group }`이고, 있을 때만 `clock`(빠르기 변화), `mode`, `tonic`, `notice`(녹음이 없거나 함께 연주할 수 없어 바꾼 것)가 붙습니다. 같은 악보는 늘 같은 이벤트를 냅니다. 난수는 모두 씨앗이 정해져 있습니다.

### 곡의 길이와 한도

- `piece.seconds`는 **악보 길이**입니다. `melody`의 마지막 쉼표, `notes`의 끝, `jangdan`과 `beat`의 마지막 주기 끝, `chords`의 끝 가운데 가장 늦은 박을 `secAt()`으로 환산합니다. 빠르기가 바뀌면 쉼표에도 적용합니다. 정간보도 이 길이를 사용합니다.
- `score.js`의 `durationOf(piece, room)`은 **재생과 WAV 저장에 필요한 길이**입니다. 각 도막에서 재생할 수 있는 시간은 `(len - offset) / rate`입니다. 이 시간과 `tail()`의 유지 시간과 페이드를 더한 시간 중 짧은 쪽을 시작 시각에 더합니다. 가장 늦게 끝난 소리에 공간의 첫 반사 지연과 잔향 길이를 더하고, 악보가 그보다 길면 악보 끝까지 둡니다. 마지막 쉼과 여운은 동시에 흐릅니다.
- 화면 재생과 녹음 재생, 화면 WAV, MCP WAV는 모두 이 함수를 씁니다. `space`가 없으면 화면은 현재 고른 공간을 쓰고 MCP WAV는 울림을 끕니다. 두 경로를 비교할 때는 같은 `space`를 지정합니다. 반복 장단은 여운과 별개로 `cycle`마다 다시 시작합니다.
- `LIMITS.events`는 모든 파트의 입력 음을 합쳐 **4,000개**입니다. 리듬을 거르기 전에 화음과 코드 반주는 음별로, 반복 장단과 비트는 타점별로 셉니다. 한 음에서 파생된 앞꾸밈과 이음 도막은 입력 음 수에 더하지 않습니다. 악보는 마지막 쉼까지 **600초**, 변환 후 녹음 도막은 최대 **8,000개**(`LIMITS.segments`)입니다. 마지막 여운은 600초 밖까지 울릴 수 있습니다.

## 10. 웹 서버와 MCP

- **웹 서버** (`server/web.mjs`): `127.0.0.1`에만 열립니다. `Host`와 `Origin`을 검사해 다른 웹사이트가 조종하지 못하게 합니다. 포트는 4178이고 `GUGAK_PORT`로 바꿉니다.
- **MCP 서버** (`server/mcp.mjs`): stdio 방식입니다. 버전은 `package.json`에서 읽습니다. 웹 서버가 떠 있지 않으면 스스로 띄우고, 떠 있으면 함께 씁니다. **표준출력은 MCP 통신 전용이라 `console.log`를 쓰면 안 됩니다.** 기록은 `console.error`로 남깁니다.

| 도구 | 하는 일 |
|---|---|
| `list_instruments` | 악기 15종과 음역, 주법, 시김새, 음계, 장단, 비트, 패드별 실제 이름, 코드 종류, 음원별 출처 |
| `import_score` | 악보의 실제 내용을 받아 `score`와 `warnings`, 음 수와 길이를 반환. 파일 열기, 재생, 저장은 하지 않음 |
| `play_score` | 열린 화면에서 바로 연주 |
| `stop` | 멈추기 |
| `render_audio` | 화면 없이 WAV로 저장(`output/`). 이름이 겹치면 번호를 붙이고 실제 사용한 음원에 맞춰 `credit` 반환 |
| `app_status` | 연결된 탭 수(`tabs`), 소리 활성화 여부(`audio`), 재생 상태(`playing`) 확인 |
| `open_app` | 브라우저로 화면 열기 |

`play_score`는 MCP → `compile()` → `POST /api/send` → SSE(`/api/events`) → 화면 연주 → `POST /api/ack` 순으로 처리합니다. 6초 안에 답이 없으면 `timeout`입니다.

여러 탭이 열려 있으면 소리가 켜져 있고 연주 중인 탭에서 곡을 바꿉니다. 그런 탭이 없으면 소리가 켜진 탭 중 가장 최근에 연결된 탭을 찾습니다. `stop`은 연주 중인 탭에 우선 전달합니다. 화면은 멈춘 상태를 `POST /api/state`로 알린 뒤 응답합니다.

`play_score`는 악보 길이를 안내합니다. `render_audio`의 `seconds`는 WAV 헤더로 확인한 실제 파일 길이이고, `score_seconds`는 여운을 더하기 전 악보 길이입니다. MCP나 웹 서버 코드를 바꾼 뒤에는 새 프로세스로 확인해야 합니다. 기존 프로세스는 시작할 때 읽은 서버 코드를 계속 씁니다.

### MCP로 악보 검증하기

1. 새 stdio 연결에서 서버 버전이 `package.json`과 일치하고 도구 일곱 개에 `import_score`가 포함되는지 확인합니다. 기존 연결에 새 도구가 보이지 않으면 MCP 서버를 다시 연결합니다.
2. `import_score.text`에 MusicXML, 연주대 JSON 또는 음이름 표기의 **내용**을 넣습니다. 파일 경로나 URL은 받지 않습니다. MXL은 웹앱에서 열고, 사진과 PDF는 로컬 서버의 **악보** 탭에서 인식한 뒤 JSON으로 저장합니다.
3. 반환된 `warnings`, `notes`, `seconds`와 `score.parts`를 확인합니다. `notes`는 실제로 연주할 중심 도막(`main`)의 수입니다. `exact: true`이면 음역을 넘는 음에서 오류가 납니다. 악기를 바꾸거나 옥타브 이동을 허용한 뒤 다시 확인합니다. 같은 높이를 다른 음이름으로 표기할 수 있으므로 음높이는 `parsePitch()`로 비교합니다.
4. `app_status`에서 `tabs > 0`이고 `audio`가 켜져 있으면 반환된 `score` 객체를 그대로 `play_score`에 전달합니다. 재생 중에는 `playing`이 참이고, 다른 탭도 모두 멈춘 상태라면 종료 후 거짓으로 돌아옵니다.
5. WAV가 필요하면 같은 `score`를 `render_audio`에 전달합니다. `score_seconds`를 가져올 때의 `seconds`와 대조하고, WAV의 실제 길이와 사용한 음원의 `credit`도 확인합니다. 이 경로는 열린 탭 없이 실행할 수 있습니다.

`public/`만 정적 호스팅에 올려도 MusicXML·MXL·JSON·음이름 가져오기와 연주가 됩니다. AI 연결과 사진·PDF 인식은 로컬 서버에서만 제공합니다.

## 11. 실행과 시험

```
npm install
npm start        # http://127.0.0.1:4178
npm test
```

| 시험 | 보는 것 |
|---|---|
| `test/score.test.mjs` (19가지) | 파일과 출처 번호, 표기 해석, 장단, 들어 있는 곡, 오류 문구, 찌그러짐, 녹음만 쓰는지, 음계, 빠르기 변화 |
| `test/sound.test.mjs` (4가지) | 실제로 WAV를 만들어 음높이, 떨림 폭, 추성과 퇴성의 방향, 긴 음의 이음새를 잼 |
| `test/mcp.test.mjs` (1가지) | 새 stdio 연결의 버전과 도구 7개, 악보 변환, 음원 출처, WAV 길이, 두 탭의 멈춤 대상, 오선보 인식 요청 검사 |
| `test/regression.test.mjs` (8가지) | 징 여운, 마지막 쉼, 주법 충돌, 긴 떨림, 여러 파트의 음 개수, 타법 변경, 화면 자동 종료, 긴 곡의 WAV 예약 |
| `test/fusion.test.mjs` (14가지) | 두 음원 298개 디코딩과 중복 검사, 두 벌의 88건반 음높이, 패드와 비트, 반주와 한도, 음원 출처, 교대 경계와 합주 녹음 |
| `test/expression.test.mjs` (9가지) | 호흡 곡선, 합주의 박, 빠른 줄의 여운, 거리와 잔향, 퓨전 표현, 다중 파트의 재생 누락 여부, 파헬벨 캐논의 돌림 |
| `test/live.test.mjs` (16가지) | 실연 파일과 출처, 민요 합주의 편성과 마디, 빈 박, 첫 타점의 위치, 이음매, 빠르기 범위, 무대 자리와 크기, JSON 왕복 |
| `test/import.test.mjs` (10가지) | 보표·이음줄·쉼·변속·반복·장단, 원음과 옥타브, JSON 왕복, MXL과 입력 형식 검사 |

`npm test`는 `test/*.test.mjs`를 실행합니다. 공통 시험은 위 8개 파일의 81개입니다. 이 컴퓨터에만 있는 `*.local.test.mjs`도 실행 대상이므로 설치본마다 총수가 달라질 수 있습니다. 악보와 연주 표현 변경은 `node --test test/import.test.mjs test/expression.test.mjs test/mcp.test.mjs`로 빠르게 확인합니다. 공통 시험은 실제 WAV, 모의 재생 시계, SSE로 연결한 두 화면을 사용합니다. 사진 인식 모델은 따로 설치하지 않아도 됩니다.

### 2027년 1월 2일 검증 결과

2.3.0에서는 공통 시험 81개와 로컬 전용 시험 1개가 모두 통과했습니다. 큰 마당을 브라우저와 MCP에서 각각 WAV로 저장해 길이가 같고 구간별 크기가 비슷한지도 확인했습니다. 아래 표는 2.2.0을 같은 컴퓨터(Windows, Node.js 24.11.1)에서 확인한 결과입니다.

| 범위 | 확인한 결과 |
|---|---|
| 자동 시험 | 공통 시험 64개가 모두 통과했습니다. 로컬 전용 시험 1개를 포함한 `npm test`도 65개 모두 통과했고 건너뛴 시험은 없습니다. |
| 악보 편집 | 브라우저에서 한 파트와 여러 파트의 JSON을 열고 다시 저장했습니다. 저장 전후 `compile()`의 이벤트가 일치했고, 파트를 끈 뒤 복원하면 원래 음 수와 길이로 돌아왔습니다. |
| MCP와 WAV | 새 stdio 연결에서 도구 7개를 확인했습니다. `import_score`로 가져온 악보의 화면 재생과 멈춤, WAV 저장을 확인했습니다. 600초 한도에서도 마지막 음의 여운은 WAV에 남았습니다. |
| 로컬 오선보 인식 | 별도 시험용 JPG 1쪽 48음과 PDF 2쪽 96음의 음높이·시작 박·길이가 기준 MusicXML과 일치했습니다. 9쪽 PDF는 거부됐습니다. 이 결과는 해당 시험 파일에 한정됩니다. |

### 브라우저에서 확인하는 방법

1. 새 탭에서 소리를 켜고 타악기 탭을 열기 전에 굿거리를 시작합니다. 첫 칸을 두 번 눌러 덩에서 덕으로 바꿉니다. 다음 장단부터 덕이 들려야 합니다.
2. `bpm: 60`, `space: "none"`으로 징을 한 번 연주합니다. 악보는 1초이고 화면과 MCP에서 저장한 WAV는 모두 9초입니다. 6초에도 소리가 남아 있어야 합니다. 같은 조건에서 단소 `A4 R:8`은 9초 중 끝부분이 조용해야 합니다.
3. 첫 화면에서 긴 곡을 시작하고 두 번째 탭에서도 소리를 켭니다. MCP `stop`을 호출하면 첫 화면의 곡이 멈추고 `app_status`의 `playing`이 `false`가 되어야 합니다.
4. 피아노에서 Q, E, T를 함께 누르고 스페이스로 여운을 유지한 뒤 녹음을 확인합니다. 드럼 기본 키트에서는 R(열린 하이햇)을 누르고 E(닫힌 하이햇)로 끊어 봅니다. 음원 선택을 바꿔 두 벌에서 모두 확인합니다.
5. 같은 퓨전 편성에서 장구·드럼·교대를 차례로 선택해 들어 봅니다. 세마치 왈츠에서는 6박 뒤 드럼이 시작하는지 확인합니다. **타악기 끄기**에서도 선율과 피아노가 유지되어야 합니다.
6. 드럼 칸을 바꿔 JSON으로 저장하고 MCP `play_score`에 그대로 넣습니다. 합주와 함께 직접 연주를 녹음하고 곡 탭에서 파트, 음원 출처와 WAV를 확인합니다. 휴대전화 너비에서는 드럼 편집판 안에서만 옆으로 스크롤해야 합니다.
7. 악보 탭에서 같은 오선보를 MusicXML과 MXL로 읽어 음 수와 길이를 비교합니다. 음이름을 바꿔 재생하고 중지한 뒤 수정 취소, 원음 유지, 정간보 보기, JSON과 WAV 저장을 확인합니다. 잘못된 입력은 현재 악보를 지우지 않아야 합니다.
8. 로컬 인식기를 설치했다면 같은 오선보를 PNG와 PDF로 준비합니다. 인식 결과를 원본과 대조합니다. 취소한 경우에도 임시 폴더와 다운로드가 남지 않아야 합니다. 표준 정적 호스팅에서는 인식기가 없어도 나머지 형식이 동작해야 합니다.
9. `public/app.js`의 `SONGS`에서 첫 항목 이외의 식별자를 골라 `/?song=<식별자>`로 엽니다. **곡** 탭에서 해당 항목이 선택되고 정간보의 파트를 바꿀 수 있어야 합니다. 자동 재생되지 않는지 확인한 뒤 **듣기 → 멈춤**을 누릅니다. 목록에 없는 식별자는 기본 화면으로 열려야 합니다.
10. **악보 → 악보 열기**에서 여러 파트의 국악기 JSON을 선택합니다. 한 파트를 **연주 안 함**으로 바꿔 음 수를 확인하고 원래 악기로 되돌립니다. **악보 저장**으로 내보낸 JSON을 다시 열어 파트, 음 수, 악보 길이를 비교합니다. **WAV 저장** 결과는 [여운을 포함한 길이](#곡의-길이와-한도)와 비교합니다.

`.github/workflows/pages.yml`은 `main` 푸시, 풀 리퀘스트, 수동 실행 때 `npm ci` 후 `npm test`를 실행합니다. 배포는 공개 저장소의 `main`에서 푸시 또는 수동 실행으로 시험을 통과했을 때만 진행합니다. `public/` 전체가 [GitHub Pages](https://freeboxwork.github.io/gugak-play/)에 올라가므로 로컬 전용 파일은 [저장소와 배포 대상에서 제외](#12-자주-하는-수정)하세요.

소리를 바꿨다면 시험만 믿지 말고 **직접 들어 보세요.** 시험은 음높이와 크기는 재지만 기계음처럼 들리는지는 모릅니다.

## 12. 자주 하는 수정

| 하려는 것 | 고칠 곳 |
|---|---|
| 장단 추가 | `score.js`의 `JANGDAN`. 타점은 `H('0덩 2기덕 ...')`로 소박 자리와 이름을 적음. 빠르기 근거가 없으면 `loose: true` |
| 음계 추가 | `craft.js`의 `MODES`. 화면과 MCP 목록에는 저절로 나옴 |
| 녹음이 필요 없는 시김새 추가 | `craft.js`의 `ORN`에 `head: u => [[길이, 반음], ...]` |
| 녹음이 있는 시김새 추가 | 원본을 `raw/wav`에 넣고 `build_takes.py`의 `JOB`에 한 줄, `craft.js`의 `ORN`에 `take: true` |
| 선율악기 추가 | `build_samples.py`의 `MEL`, `build_takes.py`의 `JOB`, `stage.js`(관악기는 `pipe()`의 `look`), 필요하면 `words.js`의 도움말. 악기 탭은 저절로 생김 |
| 퓨전 스타일 추가 | `fusion.js`의 `BEATS`와 `fusion-score.js`의 `settings`, 가이드 표. 장단과 비트의 박 수가 같아야 함 |
| 실연 장단·가락 추가 | `tools/live-sources.json`에 원본과 박 자리를 적고 `tools/build_live.py` 실행. 민요 합주는 `"kind": "song"`과 `key`를 적음. 새 악기면 `live.js`의 `NAMES`와 `SEATS`에도 추가 |
| 피아노·드럼 녹음 변경 | `tools/acoustic-sources.json`, `tools/build_acoustic.py`와 출처. 양쪽 음원의 패드 id와 순서를 유지 |
| 울림 추가 | `dsp.js`의 `SPACES` |
| 들어 있는 곡 추가 | `public/songs/이름.json`을 만들고 `app.js`의 `SONGS`에 추가. 공개할 권리가 있는 곡만 |
| 로컬 전용 목록 관리 | `public/local-songs.json`에 `[["식별자", "제목"]]`을 적으면 `public/songs/식별자.json`을 읽음. 목록만 제외해도 개별 파일은 Git에 포함될 수 있으므로 `git check-ignore -v`로 두 경로를 각각 확인 |
| 화면 글 고치기 | `words.js`, `index.html` |
| MCP 도구나 악보 칸 추가 | `server/mcp.mjs`의 zod 정의, `compile()`, `MCP_GUIDE.md` |

고친 뒤에는 `npm test`를 돌리고, 사용자에게 보이는 것이 바뀌었으면 `README.md`와 `MCP_GUIDE.md`도 맞춥니다. 코드는 한 줄에 여러 문장을 쓰는 압축된 모양입니다. 주석은 한국어로 "왜"를 적습니다.

## 13. 추정값과 한계

**근거 자료에 수치가 없어 귀로 맞춘 것**
- 앞꾸밈과 잉어질의 길이(`craft.js`의 `ORN`)
- 음을 이을 때의 시간(`craft.js`의 `JOIN`, 겹치는 시간 `LAP` 0.1초)
- 관악기가 한 숨에 부는 시간 10초(`score.js`의 `BREATH`)
- 도드리, 동살풀이, 별달거리, 칠채의 빠르기(`loose`)

**알려진 한계**
- 민요 합주는 한자리에서 함께 녹음한 것이 아니라, 연주자들이 같은 박에 맞춰 따로 녹음한 것을 겹친 것입니다. 정선아리랑과 몽금포타령에는 빠르기가 맞는 장구 녹음이 없어 장구를 넣지 않았습니다.
- 진양조, 칠채, 취타 등에는 아직 한 음씩 이은 장단만 있습니다.
- 실연 가락은 음표로 고칠 수 없고 정간보에는 "실연"으로만 표시합니다. 장단 탭에서 켠 장단은 일반 장단과 마찬가지로 내 연주 녹음에 들어가지 않습니다.
- 해금의 추성과 퇴성은 녹음이 하나씩뿐이라 가운데 음역에서만 됩니다. 거문고의 추성은 대현의 낮은 음에서만 됩니다.
- 대금, 단소, 소금에는 추성과 퇴성 녹음이 없습니다.
- 풀어 떨기, 거문고의 대점과 뜰은 녹음이 없어 뺐습니다. 예전 악보에 적혀 있으면 가까운 주법으로 바꾸고 `notice`로 알립니다(`craft.js`의 `GONE`).
- 떨림의 빠르기는 바꿀 수 없습니다. 연주자가 떤 빠르기 그대로입니다. 녹음을 옮기면 빠르기도 함께 조금 달라집니다.
- 공간 울림은 실제 장소의 녹음이 아니라 계산한 것입니다. "울림 없음"으로 끌 수 있고, MCP의 WAV 저장은 `space`를 적지 않으면 울림을 넣지 않습니다.
- 외부 MIDI 입력은 기존 국악기만 지원합니다. 피아노·드럼은 화면, 터치와 컴퓨터 키보드로 연주합니다.
- 피아노는 음원별로 건반마다 단음 하나를 씁니다. 세기에 따라 음량과 밝기를 조절하며 페달을 계속 밟아도 원래 단음보다 길어지지 않습니다.
- 실연과 Sound 버전은 일부 패드의 악기와 여운이 다릅니다. 따라서 악보 길이가 같아도 두 WAV의 길이가 다를 수 있습니다.

## 14. 결정과 이유

| 결정 | 이유 |
|---|---|
| 합성하지 않고 국립국악원 단음 녹음을 씀 | 공공누리 제1유형이라 누구나 쓸 수 있고, 실제 연주자의 소리라서 |
| 계산으로 만들던 떨림과 미끄러짐을 모두 버리고 녹음으로 바꿈 | 기계음처럼 들렸고, "실제 녹음으로만"이 프로젝트의 원칙이 되어서 |
| 장단과 가락을 통째로 연주한 녹음을 더함 | 박에 딱 맞춰 한 음씩 이으면 좋은 단음으로도 MIDI처럼 들려서 |
| 같은 음을 거듭 낼 때 녹음과 재생 시작 위치를 바꿔 가며 씀 | 매번 같은 소리가 반복될 때 생기는 기계적인 느낌을 줄이기 위해 |
| 이어지는 음에서 녹음의 첫머리를 빼고 씀 | 첫머리의 미끄러져 오르는 소리가 음마다 되풀이되어서 |
| 브라우저와 서버가 연주 규칙을 함께 씀 | AI가 저장한 WAV와 화면에서 들은 소리가 달라지지 않게 |
| 화면 도구를 다섯 탭으로 나눠 하나씩 펼침 | 연주와 장단 편집, 퓨전 작업을 구분해 필요한 조작만 보이게 함 |
| 누른 자리의 효과를 악기마다 다르게 하고, 네모 끝에 닿기 전에 스러지게 함 | 불꽃 모양은 타는 것처럼 보였고, 가장자리가 잘려 보여서 |
| 실연 기본과 선택용 Sound 음원을 구분 | 소리의 출처를 구별하면서 같은 악보로 두 음원을 비교할 수 있음 |
| 장구와 드럼을 따로 쓰거나 두 마디씩 교대 | 장구와 드럼이 한꺼번에 강박을 짚을 때 서로 가리는 문제를 줄임 |
| 코드와 국악기 녹음, 그 밖의 음원을 구분해 표시 | 사용한 음원별로 출처와 이용 조건이 다름 |
