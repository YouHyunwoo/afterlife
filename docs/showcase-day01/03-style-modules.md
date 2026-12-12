# Day01 그래픽 스타일 모듈

Day01 6단계(After_PixelForest) 화면을 만드는 기법을 **모듈 44개**로 나눴다. 코드는 `impls/web/src/showcase/day01/style/`에 있고, 쇼케이스(`showcase-day01.html`)는 이 모듈만 조합해서 그린다.

- 모듈 하나 = 기법 하나. GLSL 조각(대문자 상수)과 런타임(클래스·함수)을 한 파일에 함께 둔다.
- GLSL 조각은 필요한 다른 조각을 스스로 포함하고 `#ifndef`로 감싸져 있다. 그래서 셰이더에는 **쓰는 조각만 나열**하면 된다.
- 수치는 Unity 원본 그대로다. 분리 전과 같은 화면이 나오는지 픽셀로 확인했다(5절).

## 0. 이 스타일을 만드는 여섯 가지

| 축 | 무엇이 만드나 | 모듈 |
|---|---|---|
| ① 픽셀 화면 | 높이 360으로 그려 Point로 키운다. 색은 31단으로 끊는다 | S1 · L1 |
| ② 텍스처 없는 색 | 정점 팔레트와 지형 색 맵만으로 칠하고, 3단 계조와 고정 주변광으로 밝힌다 | M1 · L1 · L2 |
| ③ 살아 있는 환경 | 바람장 하나가 풀·잎·나무·연기를 함께 흔든다. 물은 깊이·거품·너울로 움직인다 | E1 · E3 · E4 · E5 · E7 |
| ④ 커서에 반응하는 땅 | 지형 타일 윗면에서만, 모래·눈에 골이 패고, 풀이 밀리고, 물결이 퍼지고, 흙먼지가 인다 | H0 ~ H5 |
| ⑤ 손맛 | 도구가 내려치고, 멈춤·반동·번쩍임, 그 자리 색의 파편, 상처, 눈 깎임, 파괴 | X1 ~ X9 · E6 |
| ⑥ 소리 | 나무·돌 타격음과 파괴음, 물결 소리, 풀 스치는 소리, 낮에만 드문드문 우는 새 | A0 ~ A2 |

## 1. 한눈에 보는 구조

```mermaid
flowchart TB
  subgraph core["기반 core/ · world/"]
    C0[C0 조각 규칙] --- C3[C3 좌표·색공간] --- C4[C4 셰이더 전역]
    C1[C1 수학] --- C2[C2 원본 난수] --- W1[W1 Day01 맵 규칙]
    C5[C5 렌더 층] --- C6[C6 화면 패스] --- C7[C7 픽셀 읽기] --- C8[C8 빌보드 입자]
  end
  subgraph light["빛·색 light/"]
    L1[L1 툰 조명] --- L2[L2 태양 그림자] --- L3[L3 밤 조명] --- L4[L4 발광] --- L5[L5 Bloom]
  end
  subgraph screen["화면 screen/"]
    S1[S1 픽셀 파이프라인] --- S2[S2 시야 테스트] --- S3[S3 시야 밖 블러]
  end
  M1[M1 표면 재질]
  subgraph env["환경 env/"]
    E1[E1 바람장] --- E2[E2 해안] --- E3[E3 물] --- E4[E4 풀] --- E5[E5 잎 카드] --- E6[E6 눈 덮개] --- E7[E7 연기]
  end
  subgraph hover["커서 반응 hover/"]
    H0[H0 자국 기록] --> H1[H1 모래·눈 골] & H2[H2 풀 흔들림] & H3[H3 물결]
    H5[H5 지면 커서] --> H0 & H4[H4 흙먼지]
  end
  subgraph hit["타격 반응 hit/"]
    X7[X7 도구] --> X8[X8 타격 묶음] --> X9[X9 대상]
    X8 --> X3[X3 파편]
    X9 --> X1[X1 반응] & X2[X2 피해 마크] & X5[X5 파괴]
    X5 --> X4[X4 사라짐]
    X6[X6 맞은 색] --> X3
  end
  subgraph audio["소리 audio/"]
    A0[A0 소리 출력] --> A1[A1 효과음] & A2[A2 환경음]
  end
  X8 -. 맞음 .-> A1
  H0 -. 물결 자국 .-> A1
  H5 -. 풀 스침 .-> A2
  core --> light & screen & env & hover & hit
  light --> M1
  env --> M1
  hover --> M1
  hit --> M1
  M1 --> S1
```

## 2. 모듈 목록

| ID | 이름 | 파일(`style/`) | 종류 | 원본 |
|---|---|---|---|---|
| C0 | GLSL 조각 규칙 | `core/chunk.js` | 도구 | — |
| C1 | 수학·색공간 도우미 | `core/math.js` | JS | `Mathf` |
| C2 | 원본 난수·노이즈 | `core/random.js` | JS | `System.Random`, `Mathf.PerlinNoise` |
| C3 | 좌표·색공간 | `core/space.js` | GLSL+JS | — |
| C4 | 셰이더 전역 | `core/globals.js` | JS | `Shader.SetGlobal*` |
| C5 | 렌더 층 | `core/layers.js` | JS | — |
| C6 | 화면 패스 도구 | `core/fullscreen.js` | GLSL+JS | — |
| C7 | 텍스처 픽셀 읽기 | `core/pixels.js` | JS | `Texture2D.GetPixel` |
| C8 | 빌보드 입자 묶음 | `core/particles.js` | GLSL+JS | `ParticleSystem` |
| W1 | Day01 맵 규칙 | `world/day01-map.js` | JS | `ShowcaseBiomeMap`, `TerrainHeightField` |
| L1 | 툰 조명 | `light/toon.js` | GLSL | `ShowcaseSurface.shader` 조명 줄 |
| L2 | 태양 그림자 | `light/sun-shadow.js` | GLSL+JS | URP 메인 라이트 그림자 |
| L3 | 밤 조명 | `light/night.js` | GLSL+JS | `SurfaceLighting.hlsl`, `EnvironmentLighting` |
| L4 | 발광(수정·창문) | `light/emission.js` | GLSL | `SurfaceEmission.hlsl` |
| L5 | Bloom | `light/bloom.js` | GLSL+JS | URP `Bloom.shader`, `CrystalGlowEffect` |
| S1 | 픽셀 화면 파이프라인 | `screen/pipeline.js` | GLSL+JS | `CameraPresentation` |
| S2 | 시야 테스트 | `screen/vision.js` | GLSL+JS | `Vision.hlsl`, `EnvironmentLighting` |
| S3 | 시야 밖 블러 | `screen/vision-blur.js` | GLSL+JS | `VisionBlurRenderer`, `VisionBlur.shader` |
| M1 | 표면 재질 | `material/surface.js` | GLSL+JS | `ShowcaseSurface.shader` |
| E1 | 바람장 | `env/wind.js` | GLSL+JS | `WindField.hlsl`, `WindFieldController` |
| E2 | 해안 모양 | `env/shoreline.js` | JS | `CoastField`, `ShorelineGeometry` |
| E3 | 물 | `env/water.js` | GLSL+JS | `WaterSurface.shader`, `WaterSurfacePass.hlsl` |
| E4 | 빌보드 풀 | `env/grass.js` | GLSL+JS | `GrassGeometry`, `GrassPass.hlsl` |
| E5 | 잎 카드 | `env/leaves.js` | GLSL+JS | `LeafGeometry`, `LeafCardsPass.hlsl` |
| E6 | 눈 덮개·깎임 | `env/snow-cap.js` | GLSL+JS | `SnowCapRenderer`, `SnowErosion.hlsl` |
| E7 | 굴뚝 연기 | `env/smoke.js` | GLSL+JS | `SmokeEffect`, `SmokePass.hlsl` |
| H0 | 커서 자국 기록 | `hover/stamps.js` | GLSL+JS | `TerrainHoverEffects` |
| H1 | 모래·눈 골 | `hover/sand-snow.js` | GLSL+JS | `HoverEffects.hlsl HoverHeight`, `ShowcaseHoverTerrain` |
| H2 | 풀 흔들림 | `hover/grass-bend.js` | GLSL | `HoverEffects.hlsl HoverGrass` |
| H3 | 물결 | `hover/water-ripple.js` | GLSL | `HoverEffects.hlsl HoverWaveSurface` |
| H4 | 흙먼지 | `hover/dust.js` | GLSL+JS | `TerrainHoverEffects.Tick`, `HoverDustPass.hlsl` |
| H5 | 지면 커서 판정 | `hover/ground-cursor.js` | JS | `Day01PointerInput.Tick` |
| X1 | 타격 반응(멈춤·반동·번쩍임·강조) | `hit/hit-motion.js` | GLSL+JS | `ImpactTiming`, `ObjectFeedback` |
| X2 | 피해 마크 | `hit/damage-marks.js` | GLSL+JS | `DamageMarks.hlsl`, `DamageMarkHistory` |
| X3 | 파편 칩 | `hit/debris.js` | JS | `ImpactPresentation` |
| X4 | 사라지기(Dissolve·Sink) | `hit/dissolve.js` | GLSL+JS | `Dissolve.hlsl` |
| X5 | 파괴 | `hit/destruction.js` | JS | `DestructionEffect` |
| X6 | 맞은 자리 색 | `hit/pick-color.js` | JS | `PickSurface.SampleColor` |
| X7 | 도구 휘두르기 | `hit/tool-swing.js` | JS | `ImpactPresentation` |
| X8 | 타격 묶음 | `hit/impact.js` | JS | `ImpactPresentation` |
| X9 | 칠 수 있는 대상 | `hit/target.js` | JS | `ShowcaseTarget`, `ObjectFeedback` |
| A0 | 소리 출력 | `audio/output.js` | JS | `AudioSource`(2D) |
| A1 | 타격·파괴·물결 효과음 | `audio/world-audio.js` | JS | `WorldAudioPlayer`, `WorldAudioBank.asset` |
| A2 | 풀·새 환경음 | `audio/ambience.js` | JS | `AmbientAudioController`, `AmbientTimeline`, `AmbientAudioSettings` |

`style/index.js`가 전부 다시 내보낸다. 쇼케이스 전용 연결부는 `after/main.js`(입력·카메라·옵션)와 `after/scene.js`(변환된 장면 JSON 조립) 두 파일만 남았다.

## 3. 항목별 상세

### 3-1. 기반 (core/ · world/)

| ID | 하는 일 | 핵심 규칙 |
|---|---|---|
| C0 | GLSL 조각을 `chunk(이름, 의존, 본문)`으로 감싼다 | 의존 조각을 앞에 넣고 `#ifndef STYLE_이름`으로 한 번만 정의 |
| C1 | `clamp01` `smooth01` `inverseLerp` `moveTowards` `srgbToLinear` `lin` | Unity `Mathf`와 같은 동작 |
| C2 | `NetRandom`, `unityPerlin`, `tileSeed` | `System.Random`은 수열까지 같다. `PerlinNoise`는 분포만 맞춘 근사 |
| C3 | Unity↔three 좌표, 선형↔sRGB | three 월드는 X 거울. 셰이더는 `toU(p) = (100−x, y, z)`로 Unity 월드에서 원본 식을 계산 |
| C4 | 셰이더 전역 `G` | 모든 재질이 같은 `{value}`를 공유. 칸마다 쓰는 모듈 ID를 주석으로 표시 |
| C5 | 렌더 층 | 불투명 0 · 그림자 투사 1 · 투명 2 |
| C6 | 화면 사각형 블릿, RT 만들기, 색·깊이 복사 | 후처리 모듈(L5·S3·S1)이 함께 쓴다 |
| C7 | 텍스처를 캔버스로 읽어 픽셀 조회 | 풀 뿌리 색(E4)과 파편 색(X6)이 지형 색 맵을 읽는다 |
| C8 | 입자를 사각형 묶음 하나로 그린다 | 입자 색은 **선형 변환하지 않는다**(Unity 파티클 정점색 규칙) |
| W1 | 바이옴, 높이장, 맵 범위 | 다른 맵에 옮길 때 **이 파일만 바꾼다** |

### 3-2. 빛·색 (light/)

| ID | 하는 일 | 핵심 수치 | 끄면 |
|---|---|---|---|
| L1 | 3단 계조 + 고정 주변광 + 31단 양자화 | 계조 `floor(N·L·3)/3`(표면 1, 풀 .25, 잎 0) · 주변광 (.48,.55,.63) · 해 기여 .65 · 화면값 31단 | 부드러운 램버트가 되어 픽셀 아트 느낌이 사라진다 |
| L2 | 태양 그림자 | 직교 2048² · 범위 ±11 · 3×3 PCF · 바이어스 .0015 · 법선 오프셋 .02 | 물체가 땅에서 뜬 것처럼 보인다 |
| L3 | 밤 조명 | 밤색 (.018,.025,.045) · 집 등불 (.56,.64,.80) 반경 3×.65 · 해 색 (.38,.48,.78)×.28 · 전환 초당 2 | — (밤 토글) |
| L4 | 발광 | 수정: 정점색이 청록이면 (.12,1,.78)×3.5, 1.5Hz 4% · 창문: 노랑이면 밤에 ×2.8 | 유적 수정·창문이 안 빛난다 |
| L5 | Bloom | 임계 1.15(감마) · 세기 .48 · 퍼짐 .52 · 반 해상도 밉 체인 | 발광 둘레 번짐이 사라진다 |

### 3-3. 화면 (screen/)

| ID | 하는 일 | 핵심 수치 | 끄면 |
|---|---|---|---|
| S1 | 픽셀 화면 파이프라인 | 16:9 레터박스 · 높이 360 정수배 축소 · Point 확대 · HDR(HalfFloat) · 순서 그림자→불투명→장면 복사→투명→Bloom→시야 블러→출력 | (P키) 고해상도로 그려 매끈해진다 |
| S2 | 시야 테스트 | 커서 원 반경 3.2 · 흔적 32개·1.4초 · 집 시야 반경 3 · 시야 밖 지면 아닌 면은 잘라 냄 · 시야 가장자리 ×.8 | (V키) |
| S3 | 시야 밖 블러 | 가우스 σ=1.6·(높이/150) · 섞기 `smoothstep(1,3,d)` · **화면 해상도에서 섞는다** | 시야 밖이 또렷하게 남는다 |

### 3-4. 표면 재질 (material/)

| ID | 하는 일 | 핵심 규칙 |
|---|---|---|
| M1 | 지형·나무·바위·집·도구·파편 공용 셰이더 | 정점 팔레트(sRGB→선형) × 기본색 · 지형은 색 맵(`_TerrainMapBounds`) · 타일 격자 .30 · 물 칸 사인 무늬 · 그림자용 짝 재질(`userData.depth`) |

조각 셰이더 쌓는 순서:

```
X4 사라짐 클립 ─► 기본색(정점 팔레트 / 인스턴스 색) ─► X2 피해 마크 ─► 지형 색 맵 ─► 격자·물무늬
  ─► E6 눈 덮임 ─► L1 툰 조명 × L2 그림자 ─► L1 31단 양자화 ─► X1 강조 ─► X1 번쩍임
  ─► L3 밤 + S2 시야(자르기·어둡기) ─► L4 발광
정점: E1 바람(높이 비례 .025) ─► H1 모래·눈 골(높이 + 법선)
```

### 3-5. 환경 (env/)

| ID | 하는 일 | 핵심 수치 | 끄면 |
|---|---|---|---|
| E1 | 바람장 | 방향 (.84,−.54) · 세기 `.55 + .32·sin(t·1.6 − 위상·.8) + .65·돌풍` · 돌풍 `smoothstep(.68,1,sin(t·.55 − 위상·.65))` | 풀·잎·나무·연기가 멈춘다 |
| E2 | 해안 모양 | 폭 .22 · Square / Bevel(직선) / Rounded(사분원) · 윗면 8분할 후 옆면 재생성 | 물가가 네모 블록 그대로 |
| E3 | 물 | 깊이로 얕은↔깊은 색·투명도 · 셀 거품 두 겹(1/28 격자) · 너울 두 방향 · 굴절 · 해안 접촉선 | — |
| E4 | 빌보드 풀 | 칸당 7×7 지터(.128) · 군락 확률 .035~.88(숲 .94) · 스프라이트 4종 · 드문 풀·꽃·고사리 · 계조·양자화 .25 | 바닥이 평평한 색면이 된다 |
| E5 | 잎 카드 | 초록 면 1m²당 200장(최대 2000) · 카드 .12~.22 · 개체 회전 · 법선 .018 띄움 | 나무가 매끈한 덩어리가 된다 |
| E6 | 눈 덮개·깎임 | 윗면(y≥.25, 소나무 .05) 4분할 · 두께 .085 · 타격 32개 · 거리장+노이즈 · 95칸 해시 가장자리 | 눈 바이옴 나무·바위에 눈이 없다 |
| E7 | 굴뚝 연기 | 초당 8 · 원뿔 9도 · 수명 3.2~4.4 · 크기 .5→3.2배 · 바람 ×.18 · 값 노이즈 세 겹 | — |

### 3-6. 커서 반응 (hover/)

| ID | 하는 일 | 핵심 수치 |
|---|---|---|
| H0 | 커서 자국 고리 버퍼 | 지면 96개(풀 1.2초, 모래·눈 2.5초) · .09 이상 움직일 때만 · 모래·눈은 .09 간격 최대 8개로 채움 · 물결 32개(2초) · 칸 종류를 `kindAt`으로 받는다 |
| H1 | 모래·눈 골 | 반경 .28 · 골 −.09·exp(−r²·4) · 둑 +.018·exp(−(r−.9)²·25) · 경계 .10 · 법선 중앙 차분 ±.008 · 타일 윗면 4분할(해안 타일 포함) |
| H2 | 풀 흔들림 | 커서 둘레 .08~.7 · 자국 출렁임 sin(나이·17)·exp(−나이·4)·.65 · 끝 높이 비례 |
| H3 | 물결 | 반경 = 나이·.85 · 파장 2π/24 · 고리 두 겹 · 원점 둘레 거품 걷힘 |
| H4 | 흙먼지 | 흙 칸 + **커서가 움직인 프레임**에만 · .1초마다 2개 · 수명 .65 · 크기 .27~.54 · 알파 .30(최대 .12) · 색: 원본 (.43,.34,.25) 선형 변환 없음 → 쇼케이스는 **커서 아래 흙 색 × 2.8**(사용자 요청, 덜 하얗게) · 지면 판정은 H5 |
| H5 | 지면 커서 판정 | 커서가 맞은 면이 **대상이 아니고 · 지형 타일이고(`Tile_`·`OceanBlocks_HalfHeight`) · 위를 향할 때(법선 y > .35)**만 지면으로 본다 → 집·유적·자갈 위에서는 H0 자국·H4 먼지가 없다 · 이번 프레임 마우스 이동 여부 · 풀 스침 = 지면 + 움직임 + 풀 잎 반경 안(E4 `hasGrassAt`) → A2 풀 소리 |

### 3-7. 타격 반응 (hit/)

| ID | 하는 일 | 핵심 수치 |
|---|---|---|
| X1 | 멈춤·반동·번쩍임·커서 강조 | 멈춤 .045초 · 반동 나무 exp(−12t)·sin(29t) 9도/.04, 바위 exp(−19t)·sin(39t) 4도/.085 · 번쩍임 .72→0(.075초) 색 (1,.9,.65) · 강조 ×1.18+(.025,.018,.004) |
| X2 | 피해 마크 | 8개 · 같은 자리 .13 + 세기 +.34 · 나무 홈(속 .57,.34,.13), 바위 패임 + 세기 .34 넘으면 금 3갈래 · 잎에는 안 남김 |
| X3 | 파편 칩 | 타격 9개(파괴 24) · 탭 4개 · 눈 칩(깎인 덮개 표본) · 크기 .075 · 인스턴스 256개 한 번 그리기 |
| X4 | 사라지기 | Dissolve 3D Perlin(굵은 .8+잔 .2), 크기 3.5/메시 크기 · Sink 땅 아래 자르기 · 1.15초 |
| X5 | 파괴 | 4번째 타격 · 나무 1.1초 88도 쓰러짐 +.55초 · 바위 조각 6개 황금각, 중력 7, 반발 .26, 1.5초 구름 |
| X6 | 맞은 자리 색 | 지형이면 색 맵 픽셀, 아니면 기본색 × 무게중심 보간 정점 팔레트(선형) |
| X7 | 도구 휘두르기 | 나무 도끼 / 바위 곡괭이 · 닿기 .12초(제곱 가속, −65→25도) · 끝 .285초(.65 물러남, 35도 되감기) |
| X8 | 타격 묶음 | X7이 닿는 순간 대상 반응 + 파편 + 화면 흔들림 .14초 |
| X9 | 칠 수 있는 대상 | 메시·눈 덮개·잎 카드가 한 uniforms 묶음을 공유 · 반응·마크·눈·파괴를 묶는다 |

### 3-8. 소리 (audio/)

소리 파일은 원본 Unity 프로젝트의 것을 그대로 복사했다(`data/audio/`, 14개, 2.1MB). 출처는 `docs/audio-credits.md`. 「나무 쓰러지는 소리」는 CC BY라 쇼케이스 패널에 출처를 적었다.

| ID | 모듈 | 하는 일 · 핵심 수치 |
|---|---|---|
| A0 | 소리 출력 | Web Audio 마스터 볼륨 하나 · 첫 클릭·키 입력 때 재생 허용 · `?mute=1`이면 꺼진 채 시작, M·패널로 켜고 끔 |
| A1 | 효과음 | X8이 대상을 맞힐 때: 나무 `01B` 피치 1+sin(t·7)·.07 · 돌 타격 2개 번갈아 · 부서지면 나무 `tree_fall` / 돌 `rocks_debris_03` · 볼륨 .65. H0이 물결 자국을 낼 때: 5개 중 직전과 다른 것, 음성 3개, 간격 .25~.40초, 피치 .98~1.02, 볼륨 .525(이어지면 ×.55) |
| A2 | 환경음 | 켜지면 2초 페이드 · 풀: 지면 커서가 움직이며 풀 잎 반경 안(`hasGrassAt`)이면 `grass_rustle_02~04` 중 하나, 끝나고 .06~.16초 쉼, 볼륨 .28 · 새: 낮에만, 3~8초 뒤 첫 소리, 이후 9~23초 간격, 볼륨 .38×.8~1, 팬 ±.55, 피치 .97~1.03, 밤이 되면 1초에 줄고 멈춤 |

원본과 다른 점: Unity는 소스 피치가 그 소스에서 이미 재생 중인 소리에도 걸리지만, 웹은 소리마다 따로 건다. 원본 `System.Random`은 시드가 없어 웹도 `Math.random`을 쓴다.

## 4. 다른 곳에 옮기는 법

| 순서 | 할 일 |
|---|---|
| 1 | `core/`를 통째로 가져간다 |
| 2 | `world/day01-map.js`를 새 맵의 바이옴·높이 규칙으로 바꾼다(H0의 `kindAt`·`grassy`, H4의 `isDusty`도 여기서 만든다). H5의 `isGround`(무엇이 지형 타일인가)도 새 장면에 맞게 넘긴다 |
| 3 | 원하는 기법 모듈을 고른다. 셰이더에는 그 모듈의 GLSL 조각만 나열한다(의존 조각은 자동 포함) |
| 4 | 전역 값이 필요한 모듈은 `G`를 재질 uniforms에 펼친다(`{ ...G, ... }`) |
| 5 | 런타임이 있는 모듈은 매 프레임 `update`를 부른다(H5 → H0·H4 순서로, 그리고 L3·S2·E7·X8·X9, A2는 `tick`) |

예: 다른 지형에 "모래 골 + 풀 흔들림"만 쓰기

```js
import { SPACE, WIND, HOVER_SAND_SNOW, HOVER_GRASS, TerrainHover, G } from './style/index.js';
const vert = `${SPACE}${WIND}${HOVER_SAND_SNOW} ... HoverTerrainDisplace(W, N); ...`;
const hover = new TerrainHover({ bounds, kindAt, grassy });
// 매 프레임: hover.update(커서 지면점, 시간, dt, true)
```

## 5. 분리 검증

분리 전 코드를 임시 페이지로 띄워, 같은 시점·시간·밤 값에서 1280×720으로 찍어 비교했다(연기 입자는 숨김).

| 장면 | 분리 전 vs 분리 후 PSNR |
|---|---|
| 전체(낮) | ∞ (픽셀 동일) |
| 나무 확대 | ∞ |
| 물가 | ∞ |
| 밤 | ∞ |
| 시야 테스트 + 블러 | ∞ |
| 눈 바이옴 + 밤 + 시야 | 61.3dB (눈 남은 양 곱셈 순서 차이, 눈으로 구분 불가) |

| 동작 | 결과 |
|---|---|
| 바위 4번 타격 | 파괴 · 조각 6개 · 디졸브 완료 |
| 눈 덮인 나무 타격 | 파편 29개(칩 9 + 눈 20) · 피해 마크 1 · 눈 깎임 1 · 번쩍임 .72 |
| 모래 위 커서 | 자국 21개 |
| 물 위 커서 | 물결 2개 |
| 흙 위 커서 | 먼지 12개 |
| `npx vite build` · 콘솔 | 통과 · 오류 0건 |
