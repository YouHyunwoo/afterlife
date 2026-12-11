# Day01 After 기법 쇼케이스 (three.js)

두 페이지가 있다. 기존 게임 진입점(`index.html`, `fate.html`)은 건드리지 않았다.

| 페이지 | 무엇 | 코드 |
|---|---|---|
| `impls/web/showcase-day01.html` (**2차판**) | Day01 6단계 After를 Unity 원본 장면·셰이더·FBX·텍스처로 재구현 | 기법 모듈 `impls/web/src/showcase/day01/style/`, 연결부 `after/` |
| `impls/web/showcase-day01-world.html` (1차판) | 시드·파라미터로 만드는 월드 지형(노이즈·강·바다)과 기법 근사 | `impls/web/src/showcase/day01/*.js` |

- 변환 스크립트: `impls/web/scripts/day01-export.mjs`(장면 기준 펼치기), `scripts/unity-yaml.mjs`(Unity YAML 파서)
- 변환 결과: `src/showcase/day01/data/day01-after.json`(노드 901, 메시 137, 재질 16), `data/tex/*.png`
- 분석 문서: `01-day01-after-techniques.md`(기법 52개, 2차 재검토 0-3절, 재구현 11절), `02-terrain-water-river-research.md`(지형·바다·강 조사)
- 스타일 모듈 문서: `03-style-modules.md`(기법 모듈 44개 목록·수치·의존·옮기는 법·분리 검증)
- 비교 이미지: `captures/compare-01 ~ 10-*.png`(왼쪽 영상 프레임, 오른쪽 웹). 원본 프레임은 `captures/ref-*.png`(devlog 영상 `Devlog_Day01_008.mp4`에서 추출)

## 2차판 조작

| 입력 | 동작 |
|---|---|
| 왼쪽 클릭 | 나무·바위 타격(4번째에 파괴), 땅이면 탭 칩 |
| 커서 이동 | 풀 흔들림, 모래·눈 자국, 물결, 흙먼지 |
| 휠 · `+`/`-` · `0` | 확대 · 축소 · 원래대로 |
| 오른쪽/가운데 드래그 · 화살표 | 시점 이동 |
| `P` `N` `V` `B` `G` | 픽셀 · 밤 · 시야 테스트 · 시야 블러 · 잎 회전 |
| `R` · `H` | 대상 리셋 · 패널 숨김 |

패널에서 기법을 하나씩 끌 수 있다: 그림자, Bloom, 바람, 풀, 잎 카드, 눈 덮개, 지형 호버, 연기, 해안 모양(Rounded/Bevel/Square), 피해 마크, 제거 방식(Dissolve/Sink).

## 2차판에 들어간 것

| 묶음 | 기법 | 원본 |
|---|---|---|
| 장면 | 장면 기준 프리팹(추가 나무 3, 제단 V2, 접지 장식 28, 타일 메시 교체 114) | `Devlog_Day01.unity` |
| 표면 | 계단식 명암, 상수 환경광, 31단 양자화, 색 맵 지형, 집 창문·수정 HDR 발광 | `ShowcaseSurface.shader` |
| 물 | 깊이 색·불투명도, 두 층 셀 거품, 접촉선, 일렁임, 굴절, 호버 물결 | `WaterSurfacePass.hlsl` |
| 해안 | Rounded 해안 메시 가공 | `ShorelineGeometry.cs` |
| 식생 | 풀 빌보드(변종·악센트·바람·호버 Sway), 잎 카드(Wood만, 랜덤 회전) | `GrassPass.hlsl`, `LeafGeometry.cs` |
| 상호작용 | 도구 휘두르기, 정지·반동·플래시, 칩, 피해 마크, 눈 덮개 침식, 쓰러짐·디졸브·싱크, 바위 조각 | `ImpactPresentation.cs`, `ObjectFeedback.cs`, `DestructionEffect.cs`, `SnowCapRenderer.cs` |
| 환경 | 흙먼지, 모래·눈 골, 굴뚝 연기(바람 출렁임) | `TerrainHoverEffects.cs`, `ChimneySmoke.prefab` |
| 화면 | 360p 픽셀화, 그림자, URP Bloom, 낮/밤, 집 조명, 시야 테스트·궤적·집 시야, 시야 가우시안 블러 | `CameraPresentation.cs`, `EnvironmentLighting.cs`, `Vision.hlsl`, `VisionBlur.shader` |

## 확인

| 항목 | 결과 |
|---|---|
| `npx vite build` | 통과(경고는 기존 게임 코드 `src/game/*`의 것뿐) |
| 콘솔(`?mute=1`) | 오류 0건 |
| 드로콜 · 삼각형 | 731 · 151,398 |
| 프레임 비용(동기화 측정) | 기본 약 7.0ms, 그림자 끔 4.7ms (RX 7800 XT, 내부 600×338) |
| 영상 프레임 비교 | 10장. 남은 차이: 물 밝기·거품 위상, Perlin 근사로 인한 풀 무늬(문서 01의 11-3) |

실제 게임(P31/v31)에 적용할지는 쇼케이스를 본 뒤 정한다.
