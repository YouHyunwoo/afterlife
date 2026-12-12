# Day01 After 연출 기법 분석과 three.js 이식 정리

- 대상: Day01 devlog의 6단계 `After`에서 켜지는 연출 기법
- 원본 근거: Unity 프로젝트 `impls/unity/Afterlife/Assets/` (이하 `Assets/`로 줄여 씀)
- 이식 대상: `impls/web/` (three.js `^0.187.0`)
- 작성 원칙: 원본 셰이더·C#·`.mat`·`.asset`·프리팹·씬을 직접 읽고 쓴 값만 적었다. 기록(records)과 코드가 다르면 코드를 기준으로 하고 불일치는 8절에 따로 적었다. 확인하지 못한 수치는 `미확인`으로 표시했다.
- 재검토(2026-12-11): 원본 대조로 틀린 수치·경로를 고치고, 빠진 기법과 카메라·조명·픽셀 설정을 보강했다. 변경 내역은 0절에 있다.
- 2차 재검토(2026-12-11): 원본 장면·셰이더·FBX를 웹으로 변환해 재구현하면서 찾은 차이를 0-3절에, 재구현 구조·비교·성능을 11절에 적었다.
- 에셋: 이 문서에는 분석·수치·메타데이터만 담았다. 2차 쇼케이스는 같은 프로젝트(Afterlife)의 자체 Unity 에셋(메시·풀 텍스처·색 맵)을 변환해 쓴다. 외부·타인 에셋은 쓰지 않았다.

---

## 0. 재검토 변경 내역

### 0-1. 고친 것

| 번호 | 위치 | 기존 기술 | 고친 내용 | 근거 (Assets 기준) |
|---|---|---|---|---|
| F-01 | 1-1 단계 1 | 원본 `Day01StageController.cs` | 회색 기본 도형은 `Prefabs/Stages/Progression/Stage00_Before.prefab`. StageController는 단계 루트 전환만 한다 | `Devlog/Youtube/Day01/Runtime/Day01StageController.cs`, `Prefabs/Stages/Progression/` |
| F-02 | 1-2, 전체 | 프리셋 출처 `SceneFeatureProfile.AfterSettings` | Day01 실제 값의 출처는 `Modules/SceneFeatures/Presets/After.asset`. `AfterSettings()`는 프로파일이 없을 때만 쓰는 폴백이다 | `Day01Showcase.cs` (`LegacyFeatures`), `After.asset` |
| F-03 | 1-2 피해 마크 | 원본 `DamageMarkRenderer.cs` | 켜짐 상태의 원천은 `Day01Showcase`(`_damageMarksEnabled`)이고, `DamageMarkRenderer`는 자국 데이터만 쓴다 | `Day01Showcase.cs` |
| F-04 | 1-2 풀·해안·파괴 | `SetFilmLook()`으로 설정 | `SetFilmLook`은 필름 모드 전용이다. 일반 모드는 `SetStage(5)`와 `Day01StageEffects.Create`가 같은 값(Dissolve, Rounded, Sway)을 설정한다 | `Day01Showcase.cs` (`SetStage`), `Day01StageEffects.cs` (`Create`) |
| F-05 | A1 | `DataTexture(R8, Nearest)`로 바이옴 ID 업로드 | 바이옴 판정은 고정 배열이 아니라 `ShowcaseBiomeMap.At(x,z)` 규칙 함수다. 호버용 텍스처는 `RGBA32`, `Point`, R 채널 = kind/3 (모래 2, 눈 3, 그 밖 0)이다 | `ShowcaseBiomeMap.cs`, `TerrainHoverEffects.cs` (`Kind`, 생성자) |
| F-06 | A2 | 동일 함수 포팅 | 해시(`TerrainTileVariants.Seed`)와 그라디언트 8방향 표가 없으면 포팅이 불가능하다. 높이에 `BaseHeight = -0.06`이 더해지고, 메시는 8×8 청크로 나뉜다 | `TerrainTileVariants.cs`, `TerrainHeightField.cs`, `TerrainGeometry.cs` |
| F-07 | A4 | 둥근 해안 `sqrt(W²-h²)-W` | `h = W - d`(d는 가장 가까운 물 셀까지 거리, d ≥ W면 0)를 먼저 구한다. Day01 실제 경로는 `CoastalTerrain`이 아니라 `ShorelineGeometry.Build`(타일 메시 가공)다 | `CoastalTerrain.cs` (`CoastField.Offset`), `Devlog/Youtube/Modules/Shoreline/Runtime/ShorelineGeometry.cs`, `ShowcaseShorelinePreview.cs` |
| F-08 | A5 | 측벽 `cuts=8` | `Build`는 윗면 삼각형을 `cuts=8`로 나눈다. 윗면 경계 간선(면 1개에 속한 간선)마다 바닥(`bounds.min.y`)까지 삼각형 2개를 내리고, 바닥 중심에 팬 1개를 닫는다. 윗면 높이는 `Offset × clamp((y+0.8)/0.8, 0, 1)`만큼 낮춘다 | `ShorelineGeometry.cs` (`Move`, `CloseTriangle`) |
| F-09 | A6 | 타일 장식 | 표시 규칙을 추가했다. `GrassRenderer.DecorationVisible`은 꽃이면 `FlowerCluster ≥ 0.3`, 고사리면 `Cluster ≥ 0.3`일 때만 보인다. 갈대는 열거형·프리팹 어디에도 없다 | `GrassRenderer.cs` (`DecorationVisible`), `TerrainTileVariants.cs` (`TileDecoration`) |
| F-10 | B2 | 거품 두 층 수치 일부 | 전면색 `(0.94,0.99,1)`, 하층색 `(0.35,0.76,0.94)`, 흰 거품 최소 강도 `0.8`, 흰 거품 불투명도 `0.5`, `_OpenSeaFoam=1`, 해안 폭 `0.13`을 추가했다 | `After_OceanDepth.mat`, `WaterSurface.shader` |
| F-11 | B4 | 상시 일렁임 | 기울기 식(`0.8·cos(phase)+(-0.6,0.8)·cos(cross)·0.35`, 전체 `×0.32`)과 주파수 `2π/3.2`를 추가했다 | `WaterSurfacePass.hlsl` (`AmbientWave`) |
| F-12 | B5 | 동심원 파동 | 파동 반경 `age × 0.85`, 진폭 `0.035 × smoothstep(0,1,age/0.12) × 가중`, 링 페이드 `smoothstep(0,1,age/0.10) × (1-smoothstep(0,1,(age-0.2)/1.8))`, 높이 절댓값이 0.06 이상이면 기울기를 0으로 둔다 | `TerrainHoverEffects.cs` (`UploadWaves`), `HoverEffects.hlsl` |
| F-13 | B7 | 해저 `-0.85(설정값)` | 수면 볼륨 바닥은 `_BottomY = -0.76`(`After_OceanDepth.mat`)이다. `-0.85`는 지형 바닥 `FloorHeight`(`After.asset`)다 | `After_OceanDepth.mat`, `After.asset` |
| F-14 | C1 | 면적당 확률 `.35~.95(숲 .035~.94)` | Day01 기본 확률은 `lerp(.35,.95,Perlin)`이다. 숲 기능이 켜진 상태에서 숲이 아닌 풀 셀은 상한 `.88`을 쓴다. 스프라이트 크기(9×9, 5×4, 14×9, 8×14 픽셀)를 추가했다 | `GrassGeometry.cs` (`Calculate`) |
| F-15 | C2 | 희귀 변종 비율 | 코드 주석은 "키 큰 풀 2%, 검은 풀 1%, 흰 풀 1%, 꽃 2%"라고 쓰지만 셰이더 매핑은 kind 1=갈색 끝(키 1.55배), kind 2=검은 끝, kind 3=흰 끝(각 1%, 높이 0.55배), kind 4=꽃(2%)이다 | `GrassGeometry.cs` (`kind`), `GrassPass.hlsl` (`accent`) |
| F-16 | D1 | 잎 카드를 `InstancedMesh`로 생성 | 원본은 카드마다 쿼드 4정점을 메시에 구워 넣는다(`LeafGeometry`). 면적 기반 예산(`면적 × 200`, 상한 `LeafCards`=2000)을 쓴다. 텍스처는 `GrassSprites/Grass2.png`다. 초록 판정은 `g ≥ r×1.08 且 g ≥ b×1.05`다(F2 눈 덮개 판정의 `1.1`과 다르다) | `LeafGeometry.cs`, `LeafCardRenderer.cs`, `SnowCapRenderer.cs` |
| F-17 | E1 | 흩어짐 `1.1+.12i` | 수평 속도 `(0.65+0.10i)` 방향 + 바깥 방향 `×0.4`, 수직 속도 `1.1+0.12i`다. 돌은 `RockRollSeconds=1.5`초 뒤부터 `RemovalSeconds=1.15`초 동안 제거된다. 조각 수는 `Clamp(RockFragmentCount, 2, 12)`다 | `DestructionEffect.cs` (`SpawnFragments`, `Tick`), `Day01Destruction.asset` |
| F-18 | E3 | 스케일 `3.5(조각별 보정)` | 조각의 디졸브 스케일 = `3.5 / max(메시 치수)`다. 세부 노이즈는 `p×2.07 + (31.6,11.2,47.9)` 위치를 쓴다 | `DestructionEffect.cs` (`dissolveScale`), `Dissolve.hlsl` |
| F-19 | E4 | 쓰러짐 1.1초, 88도 | 각도는 `88 × fall²`(2차 easing)이다. `fall = (age-0.045)/1.1`이다. 나무 제거는 `TreeFallSeconds + TreeHoldSeconds = 1.65`초 뒤다 | `ObjectFeedback.cs` (`Tick`), `DestructionEffect.cs` (`delay`) |
| F-20 | E5 | 타격 정지·반동·플래시 | 반동 회전은 나무 `9°`, 돌 `4°`이며 평행 이동 `_recoilTranslation`도 같은 값으로 곱한다. 정지 0.045초 뒤 감쇠가 시작된다 | `ObjectFeedback.cs` (`Tick`), `ImpactTiming.cs` |
| F-21 | F4 | 가중 샘플링 파편 | 가중치 = 손실량 × 면적 샘플이다. 최대 20개, 시드 `781 + 히트수×37`, 기존 타격점과 0.12 이내면 같은 슬롯으로 합친다 | `ObjectFeedback.cs` (`ShedSnow`) |
| F-22 | G1 | 먼지 알파 `시작 0.30` | 시작 색 알파는 0.30이지만 알파 곡선은 0 → 0.4(12%) → 0(수명 끝)이다. 발생은 Dirt 바이옴에서만 일어난다 | `TerrainHoverEffects.cs` (`ConfigureDust`, `Tick`) |
| F-23 | G2 | 스탬프를 `DataTexture`로 전달 | 스탬프는 `vec4[96]` 배열과 `float[96]` 가중치 uniform이다. `DataTexture`는 바이옴 맵에만 쓴다 | `TerrainHoverEffects.cs`, `HoverEffects.hlsl` |
| F-24 | I3 | 집 조명 반경 `3m × 0.65` | 집 조명(야간색)은 반경 1.95m, 감쇠 폭 1.8m다. 시야 판정(`TestVisibility`)은 반경 3m을 그대로 쓴다 | `Vision.hlsl`, `SurfaceLighting.hlsl` |
| F-25 | I4 | 정점색 필터 `r≥.85,g≥.6,b≤.6` | `b ≤ 0.4`다(`1-step(.4,b)`). 창문 색은 `vertexColor × baseTint`를 최대 채널로 나눈 뒤 `×2.8`을 곱한다 | `SurfaceEmission.hlsl` |
| F-26 | I6 | 속도 `(0.075,-0.035)`에 바람 `flow×0.18` 더함 | `TickWind`가 기본 속도를 덮어쓴다. 바람 흐름 `×0.18`이 기본값을 대체한다. 노이즈 강도 `0.09`는 바람이 주입되면 `0.045`로 덮어쓴다 | `SmokeEffect.cs` (`ConfigureTemplate`, `TickWind`, 생성자) |
| F-27 | I7 | 궤적 최대 32개, 1.4초 | 궤적 알파는 수명의 20%부터 줄어든다(`1-smoothstep(0,1,inverseLerp(0.2L, L, age))`). 반경 밖 감쇠 폭은 0.65m이다. 궤적 간격 규칙(0.12, 0.35, 보간 최대 8칸)을 추가했다 | `EnvironmentLighting.cs` (`AddTrail`, `Tick`), `Vision.hlsl` |
| F-28 | I9 | uniform `uWind` | 실제 이름은 `_AfterlifeWind`(vec4: xy 방향 정규화, z 시간, w 강도)다. 방향 `(0.84,-0.54)`은 정규화된 값이다 | `WindFieldController.cs`, `WindField.hlsl` |
| F-29 | 4-2, 8절 P1 목록 | 21개 | `M1`(공통 셰이딩)과 `J1`(태양)을 P1에 넣어 23개가 되었다 | 아래 2-10, 2-11 |
| F-30 | 6-2 집 시야 반경 | `Day01Showcase.HouseVisionRadius=3` | 실제 값은 `After.asset`의 `SourceRadius=3`이다. `Day01Showcase.HouseVisionRadius`는 마이그레이션 전 직렬화 필드이며 런타임에서 쓰지 않는다 | `SceneFeatureMigration.cs` (라인 88), `After.asset` |
| F-31 | 6-4 `SG_Water`, `Leaf` 셰이더그래프 | 미조사 | 조사했다. After 프리셋이 참조하는 셰이더 GUID는 `WaterSurface.shader`(44e0…), `Grass.shader`(a15e…), `LeafCards.shader`(f5fc…)이다. 두 셰이더그래프는 Day01 After 경로에서 쓰이지 않는다 | `After.asset`, `.shader.meta` |
| F-32 | 6-4 `prototype-terrain`, `prototype-vegetation` | 읽지 않음 | 읽었다. 프로토타입에 Day01 기법을 이식한 기록이며 Day01 수치의 원천이 아니다. `_TerrainRelief`는 프로토타입 셰이더 `PixelSurface.shader`에만 있다 | `devlog/youtube/day-01/records/prototype-*.md`, `Prototype/Shaders/PixelSurface.shader` |
| F-33 | 3-1 프레임 순서 | 확정된 순서처럼 적음 | Unity 렌더 큐 기준 추정 순서로 표시를 바꿨다. 실제 순서는 GPU 캡처로 확인해야 한다 | — |

### 0-2. 추가한 것

| 번호 | 위치 | 내용 | 근거 |
|---|---|---|---|
| N-01 | 2-10 (M1, P1) | `ShowcaseSurface.shader` 공통 셰이딩: 계단식 명암, 상수 환경광 `(0.48,0.55,0.63)`, 태양 `×0.65`, 31단 sRGB 양자화, 호버·플래시·눈·물 색 보정 | `ShowcaseSurface.shader` |
| N-02 | 2-10 (M3, P2) | 모델 재질 표현: `AfterModels`, `AbandonedAltarV2`, `ForestFallenLog`, 집 창문 발광 | `Materials/*.mat`, `Day01Showcase.cs` |
| N-03 | 2-11 (J1, P1) | 태양(`WarmSun`)의 색·세기·그림자, 밤 전환, 방향 벡터 | `Composition/Day01Showcase.prefab`, `ShowcaseLighting.cs` |
| N-04 | 4 | 재질 표: 15개 `.mat`의 셰이더 플래그와 색 | `Devlog/Youtube/Day01/Materials/*.mat` |
| N-05 | 4 | 팔레트와 색 맵: `After.asset`의 7색 팔레트, `AfterBiomeBlend.asset`(384×320, Point, 32px/m) | `After.asset`, `AfterBiomeBlend.asset`(메타데이터만) |
| N-06 | 5 | 카메라·조명·픽셀 출력 절: 직교 투영, 런타임 오프셋 `(10,13,-16)`, 픽셀 해상도 공식, URP 설정 | `Day01Showcase.cs`, `CameraPresentation.cs`, `Composition/Day01Showcase.prefab`, `ShowcaseDepthPipeline.asset` |
| N-07 | A1 | `ShowcaseBiomeMap.At` 규칙 전체 | `ShowcaseBiomeMap.cs` |
| N-08 | A2 | 해시 `Seed`, 그라디언트 8방향, `Height`의 삼각 분할 규칙 | `TerrainTileVariants.cs`, `TerrainHeightField.cs` |
| N-09 | A3 | Day01 지형 색은 `AfterBiomeBlend` 베이크 텍스처를 `_TerrainMapBounds=(94,-5,12,10)`로 샘플링한다 | `AfterBlendedTerrain.mat`, `PickSurface.cs` |
| N-10 | A7 | 접지 장식 `GroundContact_N_(Pebbles|Fern)` 28개 확인 | `Prefabs/Environment/GroundContactDetails.prefab` |
| N-11 | C2, C5 | 풀 악센트 색 표(갈색·검정·흰·꽃 2색·숲 틴트 3종)와 풀 텍스처 크롭 | `GrassPass.hlsl` |
| N-12 | 2-3 | 풀 바람 시간 계수 `time×0.32`, 흔들림 Perlin 설정 | `GrassPass.hlsl` |
| N-13 | 5 | 안개 꺼짐(`m_Fog: 0`), 톤매핑·색 보정 없음, Volume은 블룸만 있음 | `Devlog_Day01.unity`(RenderSettings), `ShowcaseDepthPipeline.asset`, `CrystalGlowEffect.cs` |

### 0-3. 2차 재검토: 원본 재구현 중 찾은 것 (Opus 5.5 high)

원본 장면·프리팹·FBX를 변환해 웹에 그대로 올리는 과정(10절)에서 문서와 원본이 다른 곳을 더 찾았다.

| 번호 | 위치 | 기존 기술 | 고친 내용 | 근거 (Assets 기준) |
|---|---|---|---|---|
| F-34 | 1절, 2-5, 2-10 | After 프리팹(`After_PixelForest`)이 화면의 원천 | **실제 화면의 원천은 장면**이다. `Devlog_Day01.unity`는 `Day01Showcase` 프리팹 인스턴스에 수정 883개를 얹는다. 그중 `m_Mesh` 교체 114개(타일 메시)와 추가 객체 10개(`ForestExtraTree_0~2`, `AbandonedAltarV2`, `GroundContactDetails` 28개 묶음)가 있다. 옛 `AbandonedAltar`는 장면에서 꺼져 있다. 나무 대상은 프리팹 9그루 + 장면 3그루 = **12그루**, 바위 5개다 | `Devlog/Youtube/Day01/Scenes/Devlog_Day01.unity` |
| F-35 | 1-2 시야 | After는 시야·시야 블러 꺼짐 | 장면의 `FeatureOverrides`가 19번(Vision)과 21번(VisionBlur)을 켠다. 프로파일만 보면 꺼져 있지만 Day01 장면에서는 V 키 시야 테스트와 블러가 동작한다 | `Devlog_Day01.unity`, `FeatureSelection.cs` |
| F-36 | D1 잎 카드 | 나무·바위 대상 전체 | 잎 카드는 `target.Wood`인 대상에만 만든다. 바위·`PickSurface`·`SnowCap`은 제외한다 | `Day01StageEffects.cs` |
| F-37 | I6 연기 | `ConfigureTemplate` 값 | 런타임은 `SmokePrefab`(= `Modules/SceneFeatures/Presets/ChimneySmoke.prefab`)을 `Instantiate`한다. 프리팹 값은 `ConfigureTemplate`과 같다: 수명 3.2~4.4초, 속도 0.38~0.55, 크기 0.2~0.32, 색 `(0.72,0.75,0.79,0.35)`, 최대 64개, 초당 8개, 원뿔 9°·반경 0.045, 크기 곡선 `0.5 → 1.8(45%) → 3.2`, 알파 `0 → 0.9(12%) → 0.55(55%) → 0`, 노이즈 0.09/0.55/0.18 | `ChimneySmoke.prefab`, `SmokeEffect.cs` |
| F-38 | I6 연기 바람 | 바람 `flow×0.18` | `flow`는 고정 방향이 아니라 `WindFieldController.Sample(굴뚝 위치)`다. 세기 `0.55 + 0.32·sin(1.6t - 0.8φ) + 0.65·돌풍`으로 계속 출렁인다(`φ`는 바람 방향 위상, 돌풍은 `sin(0.55t-0.65φ)`의 0.68~1 구간). 웹 1차 이식은 고정 세기를 써서 연기가 곧게 섰다. 2차판에서 고쳤다 | `WindFieldController.cs`, `SmokeEffect.cs`(`TickWind`) |
| F-39 | E5 도구 | 회전 = 카메라 회전 × `Euler(0,0,각)` | 식은 맞다. 웹 이식에서는 X 거울 때문에 `three 회전 = q카메라 · Ry(π) · Rz(-각)`이 된다. three 카메라는 -Z를, Unity 카메라는 +Z를 보기 때문이다. `Ry(π)`가 빠지면 도구가 화면 평면에서 옆으로 누워 거의 보이지 않는다 | `ImpactPresentation.cs`(173행) |
| F-40 | 2-1 A2·C1 | `Mathf.PerlinNoise`, `System.Random`은 웹에서 재현 불가(추정) | `System.Random`(Knuth 감산법)은 웹에서 **정확히 재현**된다(`NetRandom`). `Mathf.PerlinNoise`는 내부 구현이 공개되지 않아 근사로 대체했다. 그 결과 풀 밀도·꽃 군집 무늬가 원본과 조금 다르다 | `style/core/random.js` |
| F-41 | 단일 메시 FBX | — | Unity는 FBX 최상위 노드가 하나면 그 노드를 프리팹 루트로 쓴다. 그 노드가 Mesh여도 같다(`AbandonedAltarV2.fbx`). FBXLoader는 Group일 때만 접으므로, 변환기에서 Mesh도 접어야 회전·축척이 맞는다 | `scripts/day01-export.mjs`(`instantiateFbx`) |
| F-42 | I8 시야 블러 | 픽셀 해상도에서 합성 | 원본 합성(`VisionBlur.shader`)은 픽셀 RT를 화면 크기로 그리는 RawImage의 재질이다. 원본 프레임은 Point, 흐린 프레임은 Bilinear로 읽고, 섞는 비율을 **화면 픽셀마다** 계산한다. 웹 1차 이식은 360p에서 합성한 뒤 Point로 키워서 경계가 각졌다. 최종 출력 패스로 옮겼다 | `VisionBlurRenderer.cs`, `CameraPresentation.cs`(119행) |
| F-43 | E2 파편 색 | 정점색 평균 | `PickSurface.SampleColor`: 지형 색 맵 재질(`_TerrainBlend`)이면 그 픽셀, 아니면 `_BaseColor`(물은 `_ShallowColor`) × `lerp(흰색, 무게중심 보간한 선형 정점색, _VertexPalette)`. 결과는 선형 색이며 파편 `_BaseColor`로 그대로 들어간다. 웹은 three.js가 `USE_INSTANCING_COLOR`를 정점 셰이더에만 정의해 조각 셰이더가 흰 기본색을 썼다. 전용 define(`INSTANCE_TINT`)으로 고쳤다 | `PickSurface.cs`(126행), `ImpactPresentation.cs`(235행) |
| F-44 | G2 모래·눈 골 | 해안이 아닌 타일만 | `ShowcaseHoverTerrain`은 해안 모양을 고른 **뒤** 활성 `_Sand`·`_Snow` 타일 전부(해안 타일 포함)에 만든다. 정점이 2000개 넘으면 복사, 아니면 Square·4분할로 세분한다. 해안 모양을 바꾸면 지우고 다시 만든다. 웹은 해안 모래 타일 5개를 빠뜨려 자취가 남지 않았다 | `ShowcaseHoverTerrain.cs`, `Day01StageEffects.cs`(`SelectShoreline`) |
| F-45 | G1 흙먼지, I6 연기 | 시작 색을 sRGB→선형 변환 | Unity 파티클 정점색은 선형 변환 없이 셰이더로 간다. 먼지 `(.43,.34,.25)`, 연기 `(.72,.75,.79)`를 값 그대로 써야 한다. 변환하면 먼지가 흙과 같은 어두운 색이 되어 보이지 않고, 연기도 옅어진다(11-3의 연기 차이 원인) | `TerrainHoverEffects.cs`(171행), `ChimneySmoke.prefab` |
| F-46 | G1 흙먼지 발생 | 흙 위에 있으면 계속 | 커서가 **움직인 프레임**(`_pointerMoved`)에만, 0.1초 간격으로 같은 자리에 2개 낸다. 크기는 0.27~0.54 무작위, 회전 없음, 최대 알파 `0.30 × 0.4 = 0.12`(겹쳐서 진해진다) | `TerrainHoverEffects.cs`(`ConfigureDust`, `Tick`) |
| F-47 | G1·G2 커서 지면 판정 | 대상(나무·바위)만 빼고 무엇에 맞든 지면 | `Day01PointerInput`은 **대상이 아니고, 이름이 `Tile_`·`OceanBlocks_HalfHeight`이고, 맞은 면 법선 y > .35**일 때만 `SetPointer`를 부른다. 웹은 집·유적·자갈 위에서도 그 아래 칸의 바이옴(흙)으로 먼지·자국을 냈다 | `Day01PointerInput.cs`(60행) → 웹 `style/hover/ground-cursor.js`(H5) |
| F-48 | G1 흙먼지 색(쇼케이스 변경) | 원본 `(.43,.34,.25)` | 사용자 요청으로 원본과 다르게 바꿨다. 커서 아래 흙 색(선형) × 2.8. 원본은 흙 위에서 회색빛으로 떠 보인다. ×1.6은 흙에 묻혀 안 보이고, ×2.8이 원본만큼 보이면서 흙빛이다 | `style/hover/dust.js`(`DUST_GROUND_LIFT`) |

### 0-4. 여전히 미확인

| 항목 | 이유 | 다음 확인 방법 |
|---|---|---|
| GPU 화면 전반 | **2차에서 영상 프레임 10장과 나란히 비교했다**(11-3). 남은 차이는 물 밝기·거품 위상, Perlin 근사로 인한 풀 무늬다 | Unity Play에서 같은 시각(`Time`)으로 캡처 |
| Day01 타일 → 바이옴 → 머티리얼 매핑 | **해결**: 장면 기준 변환으로 타일마다 `m_Mesh`·`m_Materials`를 그대로 가져온다(F-34) | — |
| `Geometry/ContinuousTerrain/*.asset` 생성 경로 | Day01 쪽 생성 스크립트를 찾지 못했다(`TerrainSurface`와 Day03만 관련) | 에디터 저장 흐름 추적 |
| `AfterBiomeBlend` 베이크 값과 `Palette` 조합의 일치 여부 | 베이크 픽셀을 읽지 않았다(에셋 복사 금지) | 로컬에서만 픽셀 비교 |
| `Mathf.PerlinNoise`와 `System.Random` 재현 | Unity 내장 구현과 .NET 난수는 웹에서 그대로 재현할 수 없다(추정) | 웹에서는 노이즈를 새로 설계하고 수치 근사로 맞춘다 |
| 맵 생성 비율(해저 5%, 물 45%) | `WorldMapLayout.cs`의 `OceanWater`, `AddWaterway`만 확인했다 | 비율 계산 경로 추적 |
| 갈대 | 코드, 열거형, 프리팹 어디에도 이름이 없다 | 프리팹 전수 검색 |
| 필름 카메라 자세 | `Day01FilmDirector.cs` 쪽 값을 읽지 않았다 | 필름 모드 경로 조사 |
| 그림자 Soft 충돌 | 태양 Light는 `Soft(2)`인데 URP 에셋은 `SoftShadowsSupported=0`이다 | 실제 렌더에서 그림자 경계 확인 |
| `records/day-01-history.md`, `records/continuous-terrain.md` 일부 | 기록 대조를 끝내지 않았다 | 기록 수치 대조 |

---

## 1. 한눈에 보기: 6단계 After에서 켜지는 목록

`After`는 6번 단계(인덱스 5)다. 코드의 `phase` 값은 0 기반 인덱스다. `Day01Showcase.SetStage(5)`와 `Phase == 5` 조건이 이를 확인해 준다.

### 1-1. 단계별 누적 표

| 단계 | 추가되는 기법 | 상태 | 원본 파일 |
|---|---|---|---|
| 1 Before | 회색 기본 도형, 평면 격자 | 기준 | `Prefabs/Stages/Progression/Stage00_Before.prefab` |
| 2 형태 | 기존 모델, 바이옴 색, 픽셀 출력(`phase ≥ 1`) | 기본 | `Modules/SurfaceRendering/Shaders/ShowcaseSurface.shader`, `Modules/SceneFeatures/Runtime/CameraPresentation.cs` |
| 3 지형과 물 | 연속 굴곡(A2), 색 혼합(A3), 해안 Square(`phase ≥ 2`), 깊이 물(B1), 거품(B2), 접촉선(B3), 상시 일렁임(B4) | `phase ≥ 2` | `Modules/Terrain/Runtime/`, `Modules/Water/Shaders/`, `ShowcaseShorelinePreview.cs` |
| 4 살아 있는 환경 | 풀 빌보드(C1~C3), 잎 카드(D1~D3), 눈 덮개(F1~F2), 연기(I6), 바람(I9) | `phase ≥ 3` | `Modules/Vegetation/`, `Modules/Snow/`, `Modules/Lighting/Runtime/SmokeEffect.cs` |
| 5 상호작용 | 호버 풀 기울임(C4), 흙먼지(G1), 모래/눈 골(G2), 물 동심원(B5), 타격 반응(E5), 파괴(E1~E4), 피해 마크(H1), 눈 침식(F3~F4) | `phase ≥ 4` | `Modules/Hover/`, `Modules/Destruction/`, `Modules/DamageMarks/` |
| 6 After | 해안 Rounded(`phase == 5`), 풀 Sway, 디졸브, 피해 마크 ON, 픽셀 ON, 잎 회전 ON, 낮. 추가로 밤/시야/수정·창문 발광(I2~I8) | `phase == 5` | `Day01Showcase.cs`(`SetStage`), `Day01StageEffects.cs`(`Create`), `SceneFeatureProfile.cs` |

### 1-2. After 프리셋 상태표

| 항목 | 6단계 진입 시 | 조작 | 원본 (값 출처) |
|---|---|---|---|
| 픽셀 출력 | ON, `PixelHeight` 360 | P | `After.asset`(`PixelHeight: 360`), `Day01Showcase.SetStage` |
| 나뭇잎 | ON, 랜덤 회전 ON(기본값 true) | L 표시, G 회전 | `LeafCardRenderer.cs`(`RotationVariation=true`) |
| 낮/밤 | 낮 (`Night: 0`) | N | `After.asset`(`Night: 0`), `EnvironmentLighting.cs` |
| 파괴 방식 | Dissolve | 화면 비교 버튼 | `Day01Showcase.SetStage`(`_removalMode`) |
| 해안 | Rounded | 화면 비교 버튼 | `Day01StageEffects.Create`(`phase==5`), `ShowcaseShorelinePreview.Select` |
| 풀 반응 | Sway | 화면 비교 버튼 | `Day01StageEffects.Create`(`GrassMode=Sway`) |
| 피해 마크 | ON | 패널 버튼 | `Day01Showcase`(`_damageMarksEnabled`) |
| 시야 블러 | 프로파일(`After.asset`)은 OFF지만 **Day01 장면이 `FeatureOverrides`로 21번(VisionBlur)을 켠다**(F-35). 시야 테스트 중에만 화면에 나온다 | V(시야 테스트와 함께) | `Devlog_Day01.unity`(`FeatureOverrides`), `After.asset` |
| 시야 기능 | 프로파일은 OFF(`Vision` = 0)지만 **장면이 19번(Vision)을 켠다**(F-35). 따라서 `VisionEnabled = Feature(Vision) && Phase==5 && _visionTest`는 V 키로 동작한다. 영상 02:52·03:00 장면이 이 상태다 | V | `Devlog_Day01.unity`, `Day01Showcase.cs`(`VisionEnabled`), `FeatureSelection.cs`(열거형 순서 19번) |

---

## 2. 기법 상세 표

### 2-0. 열 설명

- 무엇을: 기법이 화면에서 하는 일
- 원본: 파일과 핵심 함수/노드
- 핵심 수치: 코드나 `.mat`에 적힌 값 그대로
- three.js: 이식 방법
- 난이도: 상/중/하
- 성능: 비용 메모
- 우선순위: P1(웹판 1차 필수), P2(2차), P3(후순위)

원본 경로는 `Assets/` 기준 상대 경로다. 아래 표의 "Day01"은 `Devlog/Youtube/Day01/Runtime/`을 뜻한다.

### 2-1. 지형

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| A1 | 바이옴 규칙 함수 | 12×10 고정 지도의 셀마다 7개 바이옴 중 하나를 고른다 | `Day01/ShowcaseBiomeMap.cs` (`At`) | 아래 "A1 규칙" 참고 | JS로 같은 함수를 포팅. 셀 단위 `DataTexture`(RGBA32, Point)로 굽는다 | 하 | 텍스처 1장 | P1 |
| A2 | Perlin 연속 높이장 | 맵 좌표 전체에서 한 번에 계산해 타일 경계가 끊기지 않는다 | `Modules/Terrain/Runtime/TerrainHeightField.cs` (`Node`, `Height`), `TerrainHeightGrid.cs` | `Node = .08 + broad×.16 + detail×.075 + fine×.025`, 주파수 `.43 / 1.27 / 2.61`, 오프셋 `(17.31,29.17)`, `(53.47,11.83)`, `(7.19,83.61)`, `Segments=4`(1/4 m), `BaseHeight=-0.06` | 그라디언트 Perlin을 JS로 포팅. 아래 "A2 해시·그라디언트" 참고. 메시는 `BufferGeometry` | 중 | CPU 1회 | P1 |
| A3 | 연속 경계 색 혼합 | 타일 경계에서 바이옴 색을 부드럽게 섞는다 | `Modules/Terrain/Runtime/BiomeColorBlend.cs` (`Weights`), `Modules/TerrainView/TerrainGeometry.cs` (`Tint`) | 도메인 워프 `(x·2.3+17, z·2.3+31)×.34`와 `(x·8+9, z·8)×.09`, 보간 구간 `Smooth((t-0.20)/0.60)`, `Smooth=t²(3-2t)`, 물 가중치는 제외 | 절차적 경로는 JS로 포팅. Day01 실제 색은 A8의 베이크 텍스처를 쓴다 | 중 | 베이크 1회 | P1 |
| A4 | 둥근 해안 | 육지 가장자리를 물 쪽으로 낮춘다 | `Modules/Terrain/Runtime/CoastalTerrain.cs` (`CoastField.Offset`), `Devlog/Youtube/Modules/Shoreline/Runtime/ShorelineGeometry.cs` | `Width=.22`. `d` = 물 셀까지 거리(3×3), `h = W - d`. Rounded: `sqrt(W²-h²) - W`, Bevel: `d - W`. d ≥ W면 0. 기본 모드 Rounded(`After.asset`의 `CoastShape=2`) | Day01은 타일 메시 가공(`ShorelineGeometry`), 절차 지형은 정점 생성 단계에서 같은 함수를 적용 | 중 | 해안 타일만 정점 증가 | P1 |
| A5 | 해안 측벽과 단면 채움 | 윗면 경계마다 바닥까지 벽을 내려 단면을 닫는다 | `ShorelineGeometry.cs` (`Build`, `CloseTriangle`) | 윗면 `cuts=8` 분할. 경계 간선마다 삼각형 2개, 바닥 중심 팬 1개. 바닥 `bounds.min.y`. 높이 변화는 `(y+0.8)/0.8` 가중. 절차 지형은 `TerrainGeometry`의 측벽(물가와 맵 외곽, 바닥 `BaseHeight-0.8`) | 같은 규칙을 `BufferGeometry` 인덱스로 생성 | 중 | 정점 소폭 증가 | P2 |
| A6 | 타일 장식 | 타일마다 돌·흙덩이·꽃·고사리·이끼 바위를 둔다 | `Modules/Terrain/Runtime/TerrainTileVariants.cs` (`Decoration`, `Rotation`), `Modules/Vegetation/Runtime/GrassRenderer.cs` (`DecorationVisible`) | 아래 "A6 장식 규칙" 참고 | 바이옴별 `InstancedMesh` 또는 단순 메시 | 하 | 인스턴스화 시 저렴 | P2 |
| A7 | 접지 장식과 기단 보정 | 나무·바위·집 밑에 돌과 고사리를 깔고 기단을 지면에 맞춘다 | `Devlog/Youtube/Day01/Prefabs/Environment/GroundContactDetails.prefab` | `GroundContact_N_(Pebbles|Fern)` 28개(메시 개수 28, 이름 기준). 기단 보정 최대 8cm, 지면 아래 약 1.5cm(기록 `records/ground-wind-night.md`, 프리팹 수치는 미확인) | 씬 배치 데이터로 저장 후 로드 | 하 | 낮음 | P3 |
| A8 | 연속 색 맵 베이크 (신규) | Day01 지형 색을 한 장의 색 맵에서 읽는다 | `Modules/SceneFeatures/Presets/Dependencies/AfterBiomeBlend.asset` (메타데이터만), `Materials/AfterBlendedTerrain.mat`, `Modules/Interaction/Runtime/PickSurface.cs` | 텍스처 384×320, RGBA32, Point, 읽기 가능. 바운드 `(94,-5,12,10)` → 32px/m. 샘플 `floor((xz-origin)/size × res)`. 셰이더는 `_TerrainBlend=1`이면 이 텍스처로 색을 대체 | 캔버스로 굽거나 `DataTexture`로 올린다. 원본 픽셀은 복사하지 않는다 | 하 | 텍스처 1장 | P1 |

#### A1 규칙 (`ShowcaseBiomeMap.At`, 정수 셀 x, z에 대해 px=x+0.5, pz=z+0.5)

- `noise = (sin(px·0.73 + sin(pz·0.6)) + sin(pz·0.91 + px·0.17)) × 0.5`
- `coast = px - 3.2 + (-pz - 3.2)·0.85 + noise·0.3`
- 물: `pz < -2 && coast > 0.7`
- 모래: `pz < -1.8 && coast > -0.5`
- 눈: `pz > 3.3 && px < -0.5`
- 숲: `px < -2 && pz > -0.3 + noise·0.4`
- 흙(길): `(x==-1 && z≤-1) || (x==0 && z==-1) || (z==0 && 0≤x≤2) || (x==2 && z==1)`
- 바위: `px > 1.5 && pz < 0.3`
- 그 밖: 풀
- 이 함수 자체는 파라미터뿐이라 웹에서 그대로 옮길 수 있다.

#### A2 해시·그라디언트 (`TerrainTileVariants.Seed`, `TerrainHeightField.Gradient`)

- `Seed(x,z)`: `h = (uint)x·73856093 ^ (uint)z·19349663 ^ 37129`, `h = (h ^ (h>>13)) · 1274126177`, 반환 `h & 0x7fffffff`. JS에서는 `Math.imul`과 `>>>`로 옮긴다.
- 그라디언트: `Seed & 7`이 0~7이면 각각 `(dx, -dx, dz, -dz, (dx+dz)·c, (dx-dz)·c, (-dx+dz)·c, (-dx-dz)·c)`, `c = 0.70710678118`.
- Perlin: 정수 격자 4코너, 페이드 `t³(t(6t-15)+10)`, 보간 순서는 x 방향 후 z 방향.
- `Height(x,z)`: 0.25m 격자의 삼각형을 `Alternate(ix,iz) = (Seed(ix,iz)&1)==0`에 따라 대각선을 바꿔 보간한다.

#### A6 장식 규칙 (`TerrainTileVariants.Decoration`)

- `choice = (Seed(x,z)/31) % 10`. 물 바이옴 또는 `choice < 4`이면 빈칸.
- Dirt: 흙덩이(`DirtClods`)
- Rocky: `choice < 7`이면 자갈, 그 밖은 이끼 바위
- Snow: `choice < 8`이면 자갈
- Sand: `choice < 7`이면 자갈
- Forest: `choice < 7`이면 고사리, 그 밖은 이끼 바위
- Grass(기본): `choice < 7`이면 꽃, `< 9`이면 자갈, 그 밖은 고사리
- Day01 프리팹 장식은 이름(`Flowers_Pivot`, `Fern_Pivot`)으로 꽃과 고사리를 구분하며, `GrassRenderer.DecorationVisible`(클러스터 ≥ 0.3)에 따라 숨긴다.

### 2-2. 물

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| B1 | 깊이 반투명과 굴절 | 물 깊이에 따라 얕은 색과 깊은 색을 섞고, 뒤의 장면을 굴절해 보여 준다 | `Modules/Water/Shaders/WaterSurfacePass.hlsl` (`Frag`), `WaterSurface.shader` | `_ShallowColor (.10,.56,.76)`, `_DeepColor (.015,.09,.27)`, `_DepthRange .55`, `depthBlend = 1-exp(-d/range·2)`, 불투명도 `_ShallowAlpha .60 → _DeepAlpha .95`, 볼륨 바닥 `_BottomY -0.76`(`After_OceanDepth.mat`), 굴절 왜곡 `_RippleDistortion .065`(기본값) | 투명 `ShaderMaterial`. 깊이 텍스처(`DepthTexture`)와 배경 복사본(`RenderTarget`)을 쓴다. 굴절은 같은 월드 변위를 다시 투영해 샘플링 | 상 | 깊이·배경 복사 1회씩 추가 | P1 |
| B2 | 두 노이즈 거품 | 흰 상층과 하늘색 하층을 서로 다른 시드의 Worley 노이즈로 그린다 | `WaterSurfacePass.hlsl` (`FoamLayer`, `FoamNoise`, `FoamHash`) | 시드 `17.3`(흰), `83.7`(하늘). 스케일 `1.7`, 워프 `(0.95 → 1.25)`, `(2.1 → 0.35)`, 3.2배 셀, 픽셀 스냅 `28`, 해안 폭 `0.13`, 전면색 `(0.94,0.99,1)`, 하층색 `(0.35,0.76,0.94)`, 흰 거품 최소 강도 `0.8`, 흰 거품 불투명도 `0.5`, `_OpenSeaFoam=1`, 셀 3×3 루프 | 같은 GLSL을 `ShaderMaterial`에 포팅 | 상 | 셀 3×3 루프, 프래그먼트 부담 큼 | P1 |
| B3 | 접촉 하이라이트 | 물과 육지가 닿는 선을 밝은 띠로 표시한다 | `WaterSurfacePass.hlsl` (`contactHighlight`, `contact`) | 접촉 깊이 `.025 → .10`, 띠 `.018·surge → .075·surge`(해안 거리 기준), 색 `(.70,.94,1)`, 혼합 `.85` | 같은 셰이더 안에서 처리 | 하 | 낮음 | P1 |
| B4 | 상시 수면 일렁임 | 호버가 없어도 수면 명암과 거품 폭이 주기적으로 움직인다 | `WaterSurfacePass.hlsl` (`AmbientWave`), `records/water-swell.md` | 강도 `_SwellStrength .65`, 속도 `_SwellSpeed 1.15`, 파장 `_SwellLength 3.2`(주파수 `2π/3.2`), 방향 `(.8,.6)`, 교차 `(-.6,.8)·cos(교차위상)·0.35`, 기울기 전체 `×0.32`, 거품 흐름 `swell.xy·0.22` | 월드 좌표 기반 uniform 파형 | 중 | 낮음 | P1 |
| B5 | 호버 동심원(픽셀 전용) | 마우스 이동 자취에서 퍼지는 동심원이 기울기와 굴절만 만든다 | `Modules/Hover/Shaders/HoverEffects.hlsl` (`HoverWaveSurface`), `Modules/Hover/Runtime/TerrainHoverEffects.cs` (`Stamp`, `UploadWaves`) | 0.45m 이동마다 생성(`RippleSpacing`), 수명 2초, 파동 반경 `age × 0.85`, 진폭 `0.035 × smoothstep(0,1,age/0.12) × 가중`, `sin(phase·24)`, 포락선 `exp(-phase²·32)`, 고리 폭 `0.045`(주), `0.035`(부, 0.14 간격, 가중 0.4), 링 페이드(F-12), 높이 한계 0.06, 활성 파동 최대 32개 `vec4[32]` | 활성 파동 32개를 uniform 배열로 전달 | 중 | 파동 32개 루프 | P1 |
| B6 | 동심원 원점 거품 소거 | 생성 직후 원점 주변 거품을 잠시 지웠다가 복원한다 | `HoverEffects.hlsl` (`clearing`, `originMask`) | 원점 마스크 반경 `.16 → .38`, `clearing = smoothstep(0,.08,age) × (1 - smoothstep(.30,1.20,age))`, `age = 반경/0.85` | B5와 함께 uniform | 하 | 낮음 | P2 |
| B7 | 해저와 수면 분리, 격자선 | 물 메시를 수면과 해저로 나누고 타일 가장자리에 옅은 격자를 긋는다 | `WaterSurfacePass.hlsl` (`gridBand`), `Devlog/Youtube/Day01/Materials/After_OceanDepth.mat` | 격자 강도 `_GridStrength .055`, UV 가장자리 `smoothstep(.01,.025)`. 수면 `WaterHeight -0.12`, 지형 바닥 `FloorHeight -0.85`(`After.asset`), 물 볼륨 바닥 `_BottomY -0.76`(F-13) | 수면과 해저를 별도 메시로 생성 | 하 | 낮음 | P2 |
| B8 | 물 동심원 소리 연동 | 동심원이 생길 때마다 물소리를 재생(시각 기법 아님, 참고용) | `Modules/WorldAudio/WorldAudioBank.cs`(`WaterRippleVolume=.525`), `Modules/WorldAudio/WorldAudioPlayer.cs`(`_nextWaterTime = t + 0.25 + 0.15·rand`, 피치 0.98~1.02, 볼륨 ×0.92~1.08) | 간격 0.25~0.40초 | 이벤트를 Web Audio 재생 로직에 연결 | 하 | 낮음 | P3 |

### 2-3. 풀

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| C1 | PNG 풀 빌보드 | 풀잎 PNG 4종을 알파 테스트로 찍는 카드 | `Modules/Vegetation/Shaders/GrassPass.hlsl`, `Runtime/GrassGeometry.cs`, `Runtime/GrassRenderer.cs` | 셀당 7×7 후보 (`spacing 0.128`), 확률 `lerp(.35, .95, Perlin(px·.65+19.4, pz·.65+31.8))`. 숲이 켜졌을 때 숲 셀은 `lerp(.035,.94,Cluster)`, 그 밖은 `lerp(.035,.88,Cluster)`. 크기 `pixelSize = .020 + .009·rand`. 스프라이트 16×16 PNG의 크롭(아래 표) | `InstancedMesh` + 빌보드 셰이더, 인스턴스 속성에 시드 위치·스프라이트 인덱스 | 중 | 인스턴스 수가 많음 | P1 |
| C2 | 타일색 기반 3단 명도 | 타일 색에 Perlin 명도(3단)를 곱하고, 그늘을 계단으로 양자화 | `GrassGeometry.cs`(`tone`), `GrassPass.hlsl`(`shade`, 31단 양자화) | `tone`: `Perlin(px·.8+47.2, pz·.8+13.7)` < .42 → .88, < .58 → 1, 그 밖 1.12. 명암 `lerp(ndl, floor(ndl·3+.001)/3, .25)`. 색 `(.48,.55,.63) + sun·shade·.65·shadowAtt`. sRGB 31단 양자화 혼합 `.25` | 인스턴스 속성 `tone`, 셰이더에서 양자화 | 하 | 낮음 | P1 |
| C3 | 바람과 앞뒤 흔들림 | 뿌리는 고정, 끝만 바람 방향으로 휜다 | `GrassPass.hlsl` (`sway`, `tilt`, `perspective`), `Modules/Wind/Shaders/WindField.hlsl` | 좌우 `dot(flow,right)·.11 + flutter·.04`, 앞뒤 `dot(flow,away)·.42 + Perlin(·.6-t·.32+47)·.22`, `flutter = Perlin(seed·2.3 - t·.32 + 13)`, 원근 `1/(1+depth·1.4)`, 돌풍 가산 `.65`, 방향 `(.84,-.54)` 정규화 | 공통 uniform(시간·방향·강도)과 정점 셰이더 | 중 | 정점 셰이더 계산 | P1 |
| C4 | 호버 풀 기울임 | 커서 주변 풀이 방사형으로 기울고, Sway 모드에서는 스탬프 흔들림 | `Modules/Hover/Shaders/HoverEffects.hlsl` (`HoverGrass`), `TerrainHoverEffects.cs` | 방사형 강도 `(1-smoothstep(.08,.7,d)) × strength`(strength는 풀 위에서 초당 5로 증가), 스탬프 수명 1.2초, 흔들림 `sin(age·17)·exp(-age·4)·.65·weight(1-smoothstep(.05,.65,d))`, 수직 `.35`, 최종 `.85`, 스탬프 96칸 | 커서/스탬프를 uniform 배열로 전달 | 중 | 스탬프 96개 루프 | P2 |
| C5 | 꽃 군집 | 꽃을 별도 Perlin 군집 안에서만 피운다 | `GrassGeometry.cs`(`FlowerCluster`), `GrassPass.hlsl`(`flower`) | `FlowerCluster = smoothstep(.48,.67, PerlinNoise(x·.91+73.1, z·.91+8.6))`. 꽃 확률 `.04 + .18·FlowerCluster`. 꽃 두 색 `(0.64,0.39,0.57)`, `(0.90,0.83,0.57)`. 꽃 폭 0.20 | 인스턴스 타입 값으로 분기 | 하 | 낮음 | P2 |
| C6 | 거리 기반 밀도 단계 | 멀리 있는 풀 묶음의 인덱스 개수를 줄인다 | `Modules/Vegetation/Runtime/LeafCardRenderer.cs` (`VegetationDensityController`) | 완전 30m, 절반 45m, 히스테리시스 ±1m, 단계 1/2(절반), 1/4 | `InstancedMesh.count`를 거리별로 조정 | 하 | 드로 콜 감소 | P2 |

#### C1·C2 풀 변종과 악센트 (`GrassGeometry.kind`, `GrassPass.hlsl`)

| kind (shader type.y) | 조건 (non-forest, Day01) | 악센트 색 (끝 부분) | 크기 변화 |
|---|---|---|---|
| 0 (기본 풀) | 나머지 | 바탕 색 × tone | — |
| 1 (갈색 끝) | rare < .02 | `(0.38, 0.29, 0.14)` | 높이 ×1.55 |
| 2 (검은 끝) | .02 ≤ rare < .03 | `(0.018, 0.025, 0.020)` | 높이 ×0.55, 폭 ×0.85 |
| 3 (흰 끝) | .03 ≤ rare < .04 | `(0.80, 0.84, 0.76)` | 높이 ×0.55, 폭 ×0.85 |
| 4 (꽃) | .04 ≤ rare < .04 + .18·FlowerCluster | 꽃 두 색 | 폭 0.20 |

- 숲 셀(`forest`): kind 5 `(0.65,1.08,1.15)` 청록 8%(높이 ×1.6, 폭 ×0.85), kind 6 `(0.82,0.86,0.55)` 이끼빛 6%(높이 ×0.6, 폭 ×1.3), kind 7 `(1.2,0.70,1.28)` 자줏빛 끝 3%(높이 ×1.15). 숲 틴트는 끝에서 `×0.8`로 섞인다.
- 스프라이트 크롭(16×16 PNG 기준, 단위 1/16): Grass0 `(4,4)+uv·9`, Grass1 `(5,3)+uv·(5,4)`, Grass2 `(1,4)+uv·(14,9)`, Grass3 `(4,2)+uv·(8,14)`. 알파만 쓴다.
- 기본 악센트 색은 `_BaseColor`가 아니라 셰이더 상수다. 필요하면 `GRASS_AUTHORED_COLOR`로 바꿀 수 있다.
- 난수: 풀 배치는 `System.Random(70421)`, 숲 셀은 `System.Random(Seed(x,z))`를 쓴다. `Mathf.PerlinNoise`도 Unity 내장이다. 웹에서 같은 배치를 재현하려면 난수와 노이즈를 새로 맞춰야 한다(미확인, 추정).

### 2-4. 나무 잎

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| D1 | 잎 스프라이트 카드 | 수관 표면에 잎 카드를 면적 비례로 굽는다 | `Modules/Vegetation/Runtime/LeafGeometry.cs` (`Calculate`), `Modules/Vegetation/Runtime/LeafCardRenderer.cs` | 면적당 200개(`totalArea × 200`), 상한 `LeafCards=2000`(나무당), 크기 `.12 + .10·r`, 세로 비율은 미확인, 초록 정점색만 사용(`g ≥ r×1.08 且 g ≥ b×1.05`), 법선 방향 검증, 중복 부착점은 1mm 이내 제외, 난수 `System.Random(91823)`, 카드마다 쿼드 4정점을 메시에 굽음 | 표면 삼각형 샘플링 → 쿼드 메시 또는 `InstancedMesh` | 중 | 나무당 최대 2000 카드 | P2 |
| D2 | 랜덤 회전 0~360 | 각 잎의 고정 시드 회전. G로 전체를 같은 방향과 비교 | `LeafCardsPass.hlsl` (`rotation = angle · _LeafRotationVariation`), `LeafCardRenderer.cs` (`ToggleRotation`) | `angle` = 카드별 고정 위상 0~2π. `_LeafRotationVariation` 기본 1(ON) | 인스턴스 속성 `angle`, uniform으로 토글 | 하 | 낮음 | P2 |
| D3 | 완전 빌보드 잎과 수관 추종 | 카메라 평면에 평행하고, 수관 이동을 따라간다 | `LeafCardsPass.hlsl` (`right`, `up`, `WindAt`) | `right`, `up`은 `UNITY_MATRIX_I_V` 열에서 얻는다. 법선 오프셋 `n·.018`. 잔떨림 `sin(t·2.7 + angle·2)·.014`, 끝 바람 `flow·(.025·saturate(y·2) + .06·uv.y)` | 카메라 행렬 기반 빌보드 정점 셰이더 | 중 | 정점 셰이더 계산 | P2 |
| D4 | 잎의 눈 색과 알파 확장 | 눈 덮개 위치에서만 잎을 희게 하고 알파를 위로 늘린다 | `LeafCardsPass.hlsl` (`snow`, `snowAlpha`, `coverage`), `SnowErosion.hlsl` | 카드 생성 때 `snow = 법선 월드 y > .05 ? 1 : 0`, 런타임 `_LeafSnow × exposure`, 알파 위쪽 확장 `uv.y - .10·snow`, `coverage = smoothstep(.05,.45,snow) × lerp(smoothstep(.12,.55,uv.y), 1, _LeafSnowPine)`, 눈 색 `(.87,.94,1)` | D1 속성 `snow`, D3 공통 | 중 | 잎 타격 루프 | P3 |

### 2-5. 바위와 파괴

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| E1 | 여러 조각 파괴 | 바위를 같은 메시의 축소 조각 여러 개로 나눠 굴린다(진짜 절단 아님) | `Modules/Destruction/Runtime/DestructionEffect.cs` (`SpawnFragments`), `DestructionProfile.cs` | 조각 수 `RockFragmentCount=6`(2~12), 크기 `.30 + .023·i`, 방향 황금각 `2.39996`, 위치 `중심 + 방향 × extents.magnitude × .22`, 수평 속도 `방향 × (.65 + .10i)`, 바깥 방향 `away × .4`, 수직 속도 `1.1 + .12i`, 굴림 1.5초 뒤 제거 | 조각을 `Mesh` 복제로 만들고 단순 적분 | 중 | 조각 6~12개 | P2 |
| E2 | Sink 바닥 클리핑 | 바닥 아래 부분을 잘라 가라앉는 효과 | `Modules/Destruction/Shaders/Dissolve.hlsl` 호출부, `ShowcaseSurface.shader` (`ClipRemoval`) | `clip(world.y - _RemovalFloor)`, 나무는 `_sinkDistance = max(0.5, 최고점 - 지면 + 0.25)`에 따라 eased 이동 | `onBeforeCompile` 또는 `ShaderMaterial`의 `discard` | 하 | 낮음 | P2 |
| E3 | Perlin Dissolve | 3D Perlin 임계값으로 조각을 픽셀 단위로 사라지게 한다 | `Modules/Destruction/Shaders/Dissolve.hlsl` (`DissolveField`, `DissolvePerlin`, `DissolveVisibility`) | 스케일 `_DissolveScale=3.5`(조각은 `3.5/max(메시 치수)`), 광역 `×.8`, 세부 `p·2.07 + (31.6,11.2,47.9)` `×.2`, `saturate(.5 + (broad·.8 + detail·.2)·1.2)`, 임계 `lerp(-.001,1.001,progress)`, `progress`는 선형 0→1. 해시 `(x·73856093 ^ y·19349663 ^ z·83492791)`, 기울기 8방향 | 같은 GLSL을 `discard`로 포팅. 시간 대신 원본 좌표 사용 | 중 | 3D 노이즈 프래그먼트 부담 | P1 |
| E4 | 나무 쓰러짐 | 88도까지 2차 easing으로 쓰러지고 잠깐 머문 뒤 가라앉는다 | `Modules/SceneFeatures/Runtime/ObjectFeedback.cs` (`Tick`), `DestructionProfile.cs` | `fall = clamp((age-0.045)/1.1)`, 회전 `88° × fall²`, 정지 0.55초, 제거 1.15초(`TreeFallSeconds+TreeHoldSeconds=1.65` 뒤). 나무는 `DestructionEffect`에 회전 로직이 없다 | 그룹 `quaternion` 보간 | 하 | 낮음 | P2 |
| E5 | 타격 정지·반동·플래시 | 접촉 순간 0.045초 정지 뒤 반대로 튕기고 흰색 플래시 | `Modules/Destruction/Runtime/ImpactTiming.cs`, `ObjectFeedback.cs` | 정지 `Hold=0.045`. 반동 `exp(-t·k)·sin(t·f)`에서 나무 `k=12, f=29`, 돌 `k=19, f=39`. 회전 `pulse × 9°`(나무) 또는 `× 4°`(돌), 평행 이동 `_recoilTranslation × pulse`. 플래시 `.72 × (1 - smoothstep(0,1,(age-0.045)/0.075))`. 1.25초 뒤 종료 | 타임라인 함수를 JS로 계산해 객체 회전·색에 적용 | 하 | 낮음 | P1 |
| E6 | 파편 물리 | 중력 7, 바닥 반발, 마찰로 조각을 굴린다 | `DestructionEffect.cs` (`Tick`) | 중력 `7`, 바닥 반발 `|vy| × .26`(`|vy| > .5`일 때만), 마찰 `exp(-4·dt)`(수평 속도와 스핀에 적용), 스핀 `120 + 23i`°/s, 반지름 `max(.06, extents.y)` | 간단한 수치 적분을 JS에서 처리 | 하 | 낮음 | P3 |

### 2-6. 눈

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| F1 | 눈 덮개 메시 | 원본 위에 별도 닫힌 메시를 씌운다. 원본 정점은 건드리지 않는다 | `Modules/Snow/Runtime/SnowCapRenderer.cs` (`Build`, `Refresh`) | 윗면 법선 `y ≥ .25`(소나무 잎 `.05`), 면 4분할, 두께 `.085 × remaining`(정점별), 밑면 `base - n·.04`, 샘플 12개/면 | 원본 메시에서 `BufferGeometry`를 생성, 정점 셰이더로 두께 변화 | 중 | 눈 메시 정점 수 증가 | P2 |
| F2 | 소나무 잎 덮음 | 소나무는 잎 전체에 눈을 덮는다 | `SnowCapRenderer.cs` (`pine`, `Leaf`), `Modules/Snow/Shaders/SnowErosion.hlsl` | 초록 판정 `g ≥ r×1.1 且 g ≥ b×1.05`(눈 덮개용, D1과 임계값이 다르다) | 정점색 기준 분기 | 하 | 낮음 | P2 |
| F3 | 타격 눈 침식 | 타격 지점 주변 눈을 노이즈와 해시 디더로 지운다 | `Modules/Snow/Shaders/SnowErosion.hlsl` (`SnowInfluence`, `ClipSnow`), `Modules/Snow/Runtime/SnowErosion.cs` | 거리 `length((local-hit) × (1,.88,1.08))`, 노이즈 `(N(local·8+hit·3)-.5)·.16 + (N(local·23)-.5)·.045`, 영향 `1-smoothstep(.08,.44,d)`, 해시 격자 95, 타격 가중 `+.55`(최대 1), 최대 32회, 병합 반경 `.12`, `coverage = smoothstep(.025,.40,remaining)`, 디더 `coverage ≥ .015 + .97·hash` | 타격 좌표를 uniform 배열로 전달, `discard` 디더 | 중 | 타격 32개 루프 | P2 |
| F4 | 하강 눈 파편 | 침식된 곳의 눈을 가중 샘플링해 최대 20개 파편을 만든다 | `Modules/SceneFeatures/Runtime/ObjectFeedback.cs` (`ShedSnow`) | 가중치 = 손실량 × 면적, 최대 20개, 시드 `781 + 히트수×37` | `Points` 또는 작은 인스턴스 스프라이트 | 중 | 파편 20개 | P3 |

### 2-7. 흙먼지와 흔적

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| G1 | 흙먼지 파티클 | 흙(Dirt) 위를 실제로 움직일 때만 먼지를 뿜는다 | `Modules/Hover/Runtime/TerrainHoverEffects.cs` (`ConfigureDust`, `Tick`), `Modules/Hover/Shaders/HoverDustPass.hlsl`, `Modules/Hover/Resources/HoverDust.shader` | 0.10초마다 2개(`Emit`), 수명 0.65초, 크기 0.27~0.54, 최대 96개, 색 `(.43,.34,.25)` 알파 .30 시작, 알파 곡선 0 → .4(12%) → 0, 속도 `(sin(t·31)·.06, .12, cos(t·23)·.06)`, 원형 마스크 `1 - smoothstep(.1,.5,|uv-.5|)` | `Points` 또는 빌보드 인스턴스 + 원형 마스크 셰이더 | 하 | 낮음 | P2 |
| G2 | 모래/눈 골과 복원 | 지나간 자취에 얕은 골과 가장자리를 만들고 2.5초 뒤 복원 | `TerrainHoverEffects.cs` (`Stamp`, `HeightOffset`), `Modules/Hover/Shaders/HoverEffects.hlsl` (`HoverHeight`), `Devlog/Youtube/Day01/Runtime/ShowcaseHoverTerrain.cs` | 골 `-.09 · exp(-4r²)`(반경 `.28`), 가장자리 `+.018 · exp(-25(r-.9)²)`, 경계 마스크 `smoothstep(0,.10,…)`, 수명 2.5초, 스탬프 128칸 중 `96`칸(모래 2, 눈 3), 수직 게이트 `saturate((y+.8)/.4)`, 정점 세분화 4 | 스탬프를 `vec4[96]` uniform으로 넘기고 정점 셰이더에서 높이 변위 | 상 | 정점 세분화 필요(4분할) | P2 |
| G3 | 물/흙 판정 분기 | 바이옴에 따라 흔적 종류를 나눈다 | `TerrainHoverEffects.cs` (`Kind`: 모래=2, 눈=3, 물=1, 풀/숲=0) | 물 32칸(슬롯 0~31), 나머지 96칸(슬롯 32~127) | 같은 분기를 JS 로직으로 | 하 | 낮음 | P2 |

### 2-8. 피해 마크

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| H1 | 피해 마크 | 타격 자리에 나무 껍질 자국(V형) 또는 돌 속살 자국(다각형 + 세 갈래 균열) | `Modules/DamageMarks/Shaders/DamageMarks.hlsl`, `Core/DamageMarkHistory.cs`, `Runtime/DamageMarkRenderer.cs` | 최대 8개, 합침 반경 `.13`, 법선 점곱 `> .7`이면 같은 자국. 강도 `+.34`(최대 1). 깊이 한계 `.075`, 평면 페이드 `1 - smoothstep(.025,.075,깊이)`. 나무: 폭 `.085 + .105s`, V형 `abs(q.y + abs(q.x)·.17) / (.018 + .028s)`, 기울임 `q.y += q.x·.23`, 색 `(.57,.34,.13)`, 초록 정점색(`g>r×1.08, g>b×1.05`)은 제외. 돌: 반경 `.075 + .14s`, 외곽 `×.65`, 속살 색 `min((.72,.77,.78), color·1.2 + .035)`, 균열 `s > .34`에서만 `×.38`, 세 갈래 각도 `i·2.19 + .37`. 노이즈 격자 95 | 로컬 좌표 uniform 배열 8개 + 셰이더 함수 | 중 | 셰이더 8개 루프 | P2 |

### 2-9. 화면과 조명

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| I1 | 픽셀화 | 장면을 낮은 해상도 RT에 그리고 최근접으로 확대한다 | `Modules/SceneFeatures/Runtime/CameraPresentation.cs` (`Configure`) | 기본 360, 범위 180~720, 가로세로 16:9 고정, `FilterMode.Point`, `DefaultHDR`, 깊이 24비트, 계산은 5장 | 저해상도 `WebGLRenderTarget` → 전체 화면 쿼드 | 하 | RT 1장 | P1 |
| I2 | 낮/밤 전역 값 | 한 값(`_AfterlifeNight`)으로 색·배경·태양을 동시에 보간한다 | `Modules/SceneFeatures/Runtime/EnvironmentLighting.cs` (`Tick`), `Modules/SceneFeatures/Core/PresentationTimeline.cs` (`DayNightTransition`) | 전환은 선형 `Blend ± speed·dt`, `speed=2`(0.5초). 배경 `lerp(낮, (.006,.009,.022), blend)`, 태양색 `lerp(낮, (.38,.48,.78), blend)`, 태양 세기 `lerp(원래, 원래 × 0.28, blend)` | `uNight` uniform 하나, 배경색과 `DirectionalLight` 값을 같은 값으로 보간 | 하 | 낮음 | P1 |
| I3 | 집 밤 조명 | 집 주변만 밝혀 실루엣을 남긴다 | `Modules/Lighting/Shaders/SurfaceLighting.hlsl`, `Vision.hlsl` (`VisionCircle`) | 집 조명 반경 `3 × 0.65 = 1.95m`, 감쇠 시작 `max(0, w-1.8)`, `1 - smoothstep(시작, w, d)`. 밤 색 `lerp((.018,.025,.045), (.56,.64,.80), 집조명)`, 곱 `color × ...`. 시야 판정(`TestVisibility`)은 반경 3m 원을 그대로 쓴다(F-24) | 셰이더 uniform 2개 | 하 | 낮음 | P1 |
| I4 | 창문 HDR 발광 | 밤에 창문 색을 HDR로 밝혀 블룸이 번지게 한다 | `Modules/Lighting/Shaders/SurfaceEmission.hlsl` (`glazing`, `windowTint`), `Day01StageController.cs`(`_HouseWindows` = `Index==5`) | 밤 강도 `2.8`(`windowTint × 2.8 × (0.985 + 0.015·sin(2.3t))`), 정점색 필터 `r ≥ .85, g ≥ .6, b ≤ .4`(F-25), `windowTint = max(0, vc·baseTint)`를 최대 채널로 나눔 | 머티리얼 `emissive` 또는 셰이더 HDR 출력 | 하 | 낮음 | P1 |
| I5 | 수정 HDR 발광 + Bloom | 폐허 중앙 수정이 청록으로 빛난다 | `SurfaceEmission.hlsl` (`crystal`), `Modules/Lighting/Runtime/CrystalGlowEffect.cs` | 수정 마스크 `step(r+.12, min(g,b)) · step(.35, min(g,b))`, 색 `(.12,1,.78) × 3.5 × lerp(1,.78,night) × crystal × (.96+.04·sin(1.5t))`. 블룸 threshold `1.15`, intensity `.48`, scatter `.52`, tint 흰색. 볼륨 레이어 31, 전역, priority 100. `CrystalGlow=3.5`는 `Environment/Ruins_Pivot`의 렌더러에만 준다 | `UnrealBloomPass`(threshold/strength/radius) 또는 커스텀 블룸. HDR RT 필요 | 중 | 블룸 패스 1회 추가 | P1 |
| I6 | 굴뚝 노이즈 연기 | 굴뚝 위치에서 파티클 연기가 바람을 따라 떠오른다 | `Modules/Lighting/Runtime/SmokeEffect.cs` (`ConfigureTemplate`, `TickWind`), `Modules/Lighting/Shaders/SmokePass.hlsl`, `Resources/Smoke.shader` | 발생률 8/초, 최대 64, 수명 3.2~4.4초, 시작 속도 0.38~0.55, 시작 크기 0.20~0.32, 시작 색 `(.72,.75,.79)` 알파 .35, 원뿔 9°, 반경 .045, 굴뚝 위 `+0.012m`. 크기 곡선 0.5 → 1.8(45%) → 3.2. 알파 곡선 0 → .9(12%) → .55(55%) → 0. 노이즈 강도 `.09`(바람 주입 시 `.045`로 덮어씀, F-26), 주파수 `.55`, 스크롤 `.18`. 속도는 `flow × .18`로 대체(F-26) | `Points` 또는 빌보드 인스턴스 + FBM 셰이더 | 중 | 파티클 64개 | P2 |
| I7 | 마우스·집 시야 | 마우스와 집 반경 밖의 물체를 숨기고, 시야 밖을 20% 어둡게 한다 | `Modules/Lighting/Shaders/Vision.hlsl` (`VisionCircle`, `TestVisibility`, `ApplyVisionDimming`), `Modules/SceneFeatures/Runtime/EnvironmentLighting.cs` | 커서 반경 `3.2`, 원점 높이 `+0.8`, 집 반경 `3`(강도 1), 원 감쇠 폭 `0.65`(`saturate((r-d)/0.65)`), 궤적 최대 32개, 유지 1.4초(F-27), 시야 밖 어둡기 `lerp(.8, 1, 가시성)`, 커서 영역 `(-6,-5)~(6,5)`(스테이지 로컬), 페이드 인 .15초/아웃 .8초 | 시야 원을 uniform으로 전달, 셰이더에서 `discard`·곱셈 | 중 | 궤적 32개 루프 | P1 |
| I8 | 시야 가우시안 흐림 | 마우스 주변은 선명하고 바깥은 지면 거리 3배까지 흐려진다 | `Modules/VisionBlur/Resources/VisionBlur.shader`, `VisionBlurGaussian.shader`, `VisionBlurRenderer.cs` | 가로 가우시안(원본 해상도 높이), 세로 가우시안을 `min(높이, 360)`으로 축소. `scale = clamp(h/150, 1, 8)`, `sigma = 1.6·scale`, `radius = ceil(4·scale)`. 합성 `smoothstep(1,3,d)`, `d`는 커서 반경 단위. 커서가 없으면 `d = 1000`(8절 참고) | 두 번의 `ShaderPass`와 `RenderTarget` | 중 | 블러 2패스 + 축소 | P2 |
| I9 | 공통 바람장 | 풀·잎·연기가 같은 방향과 돌풍을 쓴다 | `Modules/Wind/Shaders/WindField.hlsl`, `Runtime/WindFieldController.cs` | `_AfterlifeWind = (dir.x, dir.y, time, strength)`, `dir = normalize(.84,-.54)`, `phase = dot(xz, dir)`, `gust = smoothstep(.68,1, sin(t·.55 - phase·.65))`, `WindAt = dir × (.55 + .32·sin(t·1.6 - phase·.8) + .65·gust) × strength`. `strength`는 `WindStrength=1`, `phase ≥ 3`에서만 켜짐 | `uniform vec4 uWind` 하나 (이름은 `_AfterlifeWind`) | 하 | 낮음 | P1 |

### 2-10. 모델 셰이딩 (신규)

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| M1 | 공통 계단식 셰이딩 (신규) | 지형·모델·풀 밑면이 같은 셰이딩 공식을 쓴다. 명암을 3단으로 자르고 색을 31단으로 양자화한다 | `Modules/SurfaceRendering/Shaders/ShowcaseSurface.shader` (`Frag`, `Vert`), `Modules/Lighting/Shaders/SurfaceLighting.hlsl` | 아래 "M1 프래그먼트 순서" 참고 | 커스텀 `ShaderMaterial` 하나로 통합. 조명은 `DirectionalLight` 값을 uniform으로 넘긴다 | 중 | 프래그먼트 한 번 | P1 |
| M3 | 모델 재질 표현 (신규) | 제단·폐허·집·쓰러진 통나무·나무 모델이 `ShowcaseSurface`의 재질 플래그를 다르게 쓴다 | `Materials/AfterModels.mat`, `AbandonedAltarV2.mat`, `ForestFallenLog.mat`, `Day01StageController.cs`, `CrystalGlowEffect.cs`, `ShowcaseTarget.cs` | 4장 재질 표 참고. 집 창문은 `_HouseWindows`가 5단계에서만 1 | 머티리얼 플래그를 uniform으로 분리 | 하 | 낮음 | P2 |

#### M1 프래그먼트 순서 (`ShowcaseSurface.shader`, 원문 순서)

1. 제거 클리핑: `_SinkClip`이면 `world.y < _RemovalFloor`를 버리고, `_Dissolve > 0`이면 `DissolveVisibility`로 버린다.
2. 태양 `GetMainLight(shadowCoord)`에서 `ndl = saturate(dot(normal, sun.dir))`.
3. 계단: `stepped = floor(ndl·3 + .001) / 3`, `shade = lerp(ndl, stepped, _Stylized)`.
4. 기본 색: `_BaseColor.rgb × vertexColor(선형, _VertexPalette일 때)`, 자국(H1) 적용.
5. `_TerrainBlend`면 색을 A8 텍스처 샘플로 대체.
6. 물: `_Water × (wave·.022 + step(.91, sin(z·7 + sin(x·2) + t))·.035)`, `wave = sin(x·2.1 + z·3.4 + t·.8) · sin(z·2 - t·.5)`.
7. 격자: `edge = min(frac(xz), 1 - frac(xz))`, `line = 1 - smoothstep(.015,.035,min(edge))`, 색 `×(1 - _Grid·line·.30)`.
8. 눈: `snowMask = _Snow × lerp(smoothstep(.22,.66,normal.y), 1, pine)`, 눈 색 `(.87,.94,1) × (.94 + .06·hash(floor(xz·13)))`.
9. 색 = `base × ((.48,.55,.63) + sun.color·shade·.65·shadowAtt)`.
10. 31단 양자화: sRGB에서 `floor(c·31 + .5)/31`을 구해 `_Stylized`로 섞는다.
11. 호버: `_Hover`로 `color·1.18 + (.025,.018,.004)`를 섞는다.
12. 플래시: `_Flash`로 `(1,.9,.65)`를 섞는다.
13. `SurfaceLighting(색, world, ground)`: `ground = max(_VisionGround, _Ground, _TerrainBlend, _Water)`. 땅 재질은 시야 클립을 받지 않고, 시야 밖 20% 어둠은 받는다.
14. `SurfaceEmission`: 수정 발광, 창문 발광(밤에만).

정점 셰이더: `_Wind`면 `xz += WindAt × .025 × saturate(y·2)`. `_HoverTerrain`이면 `HoverHeight`로 높이를 바꾸고 법선을 기울인다. `_SnowShell`이면 눈 덮개 메시(F1)와 함께 쓴다.

### 2-11. 태양·그림자·환경 (신규)

| ID | 기법 | 무엇을 | 원본 | 핵심 수치 | three.js | 난이도 | 성능 | 우선 |
|---|---|---|---|---|---|---|---|---|
| J1 | 태양과 그림자 (신규) | 방향광 하나가 모든 셰이더의 주 조명이다. 밤에는 색과 세기가 줄어든다 | `Devlog/Youtube/Day01/Prefabs/Composition/Day01Showcase.prefab` (`WarmSun`), `ShowcaseLighting.cs`, `EnvironmentLighting.cs` | 방향광(`m_Type 1`), 색 `(1, .87, .68)`, 세기 `1.1`, 그림자 `m_Type 2`(Soft). 방향: 로컬 회전 `(0.39098, -0.25181, 0.11211, 0.87816)`에서 계산한 진행 방향 `(-0.355, -0.743, 0.567)`(고도 약 48°). 밤: 색 `→ (.38,.48,.78)`, 세기 `× 0.28`. 그림자는 URP 메인 라이트 2048, 거리 50, 캐스케이드 1, 바이어스 1/1 | `DirectionalLight` 하나, `castShadow`, 그림자 맵 2048, 바이어스는 웹에서 다시 맞춘다 | 하 | 그림자 맵 1장 | P1 |

---

## 3. 셰이더 파이프라인 도식

### 3-1. 프레임 구성 (Unity 렌더 큐 기준 추정 순서, F-33)

```
[CPU 준비]
  ShowcaseBiomeMap (바이옴 12x10)  ──► 규칙 함수 At(x,z), 호버용 RGBA32 텍스처
  TerrainHeightField (Perlin)      ──► 지형/해안 메시 (정점 생성)
  WindFieldController              ──► uniform: 방향, 시간, 강도 (_AfterlifeWind)
  EnvironmentLighting              ──► uniform: 밤, 집 시야, 커서 시야, 궤적 32
  TerrainHoverEffects              ──► uniform: 스탬프 96+128, 파동 32, 커서, 시간

[GPU 렌더 순서 (추정)]
  1. 지형 (ShowcaseSurface)      ─ 바이옴 색(A8 또는 재질 색), 계단 명암, 눈, 피해 마크, 디졸브, 시야
  2. 해안 측벽/해저
  3. 수면 (WaterSurface)         ─ 깊이색, 거품 2층, 접촉선, 굴절 (씬 깊이·색 텍스처 사용)
  4. 풀 빌보드 (Grass)           ─ 바람, 호버, 3단 명도, 알파 테스트 (Queue: AlphaTest)
  5. 잎 카드 (LeafCards)         ─ 빌보드, 회전, 눈, 디졸브 (Queue: AlphaTest, ZWrite On)
  6. 연기 (Smoke)                ─ 알파 블렌드, Transparent+10, HDR 아님
  7. 흙먼지 (HoverDust)          ─ 알파 블렌드, Transparent
  8. HDR 블룸 (CrystalGlow)      ─ threshold 1.15 이상만 번짐 (볼륨 레이어 31)
  9. 픽셀 RT 확대 (Pixel)        ─ Point 필터, 카메라 타깃을 RT로 두고 RawImage로 표시
 10. 시야 블러 (VisionBlur)      ─ 가로 → 세로 가우시안 → 합성 (RawImage 재질)
```

### 3-2. 셰이더 값 흐름

```
 _AfterlifeWind (xy 방향 정규화, z 시간, w 강도)
      │
      ├──► Grass.GrassPass.hlsl ──► sway, tilt ──► 정점 위치
      ├──► LeafCards.LeafCardsPass.hlsl ──► 카드 바람 변위
      └──► Smoke (CPU) ──► 파티클 속도 (flow × 0.18)

 _AfterlifeNight (0..1)
      │
      ├──► Vision.hlsl SurfaceLighting() ──► 야간 색 혼합
      ├──► SurfaceEmission ──► 창문/수정 밝기 가중
      └──► 배경색, 태양색과 세기 (CPU)

 _AfterlifeCursorVision (xyz 원점, w 반경) / _AfterlifeHouseVision / _AfterlifeVisionTrail[32]
      │
      ├──► Vision.hlsl TestVisibility() ──► clip / 20% 어둠
      └──► VisionBlur 합성 (화면 공간 XZ 축 투영, 반경 단위)

 _AfterlifeHoverTime + _AfterlifeWaves[32] + _AfterlifeRingFades[32]
      │
      └──► WaterSurfacePass.hlsl HoverWaveSurface() ──► 픽셀 기울기, 링 밝기
```

### 3-3. 머티리얼 공통 함수

```
SurfaceLighting(color, world, ground)
   ├─ ClipVision()           (_AfterlifeVisionTest 켜짐 + ground<0.5인 물체만 discard)
   ├─ 집 조명 계산 (반경 ×0.65, 감쇠 1.8m)
   ├─ 야간색 = color × lerp(어두운 색, 밝은 색, 집 조명)
   ├─ 낮/밤 lerp (_AfterlifeNight)
   └─ 시야 상태면 ApplyVisionDimming: 시야 밖 ×0.8

SurfaceEmission(color, vertexColor, baseTint, crystalGlow, houseWindows, night, time)
   ├─ 수정: 청록 팔레트 마스크 → color += (.12,1,.78) × crystalGlow × lerp(1,.78,night) × crystal
   └─ 창문: 밤에만 windowTint × 2.8 로 교체
```

---

## 4. 재질·색·팔레트 (신규)

### 4-1. 바이옴 팔레트 (`After.asset`, 순서 = `TerrainBiome` 열거형)

| 인덱스 | 바이옴 | RGB (0~1) | hex (근사) | 쓰이는 곳 |
|---|---|---|---|---|
| 0 | Grass | (0.39, 0.55, 0.24) | #638C3D | `TerrainGeometry` 절차 색 |
| 1 | Dirt | (0.40, 0.29, 0.16) | #664A29 | 〃 |
| 2 | Sand | (0.77, 0.67, 0.44) | #C4AB70 | 〃 |
| 3 | Water | (0.08, 0.30, 0.42) | #144D6B | 〃 (물은 혼합에서 제외) |
| 4 | Snow | (1, 1, 1) | #FFFFFF | 〃 |
| 5 | Forest | (0.30, 0.47, 0.21) | #4D7836 | 〃 |
| 6 | Rocky | (0.50, 0.50, 0.50) | #808080 | 〃 |

- Day01 실제 지형 색은 A8 텍스처를 쓴다. 이 팔레트와 `BiomeColorBlend` 결과가 같은지는 미확인이다(0-4).
- 풀 바탕 색: 타일 재질 `_BaseColor`, 혼합 재질(`_TerrainBlend=1`)이면 A8 텍스처 샘플. 없으면 `(.30,.40,.23)`(`GrassGeometry`의 기본값).

### 4-2. 재질 표 (`Devlog/Youtube/Day01/Materials/*.mat`, 셰이더 GUID로 확인)

셰이더 열: `SC` = `ShowcaseSurface.shader`, `WS` = `WaterSurface.shader`. 표에 없는 프로퍼티는 셰이더 기본값이다.

| 재질 | 셰이더 | 주요 값 | 베이스 색 | 용도 |
|---|---|---|---|---|
| AfterBlendedTerrain | SC | `_TerrainBlend=1`, `_Stylized=0.25`, `_VertexPalette=1`, `_TerrainMapBounds=(94,-5,12,10)`, `_TerrainColorMap=AfterBiomeBlend` | 흰색 | 지형 메인 |
| After_Tile_Sand | SC | `_Grid=1`, `_Ground=1`, `_Stylized=1`, `_VertexPalette=0` | (0.72, 0.64, 0.40) | 모래 타일 |
| After_Tile_Water | SC | `_Grid=1`, `_Ground=1`, `_Water=1`, `_Stylized=1`, `_VertexPalette=0` | (0.055, 0.25, 0.32) | 물 타일(수면 메시 아님) |
| ForestFloor | SC | `_Ground=1`, `_Stylized=1`, `_VertexPalette=0` | (0.29, 0.40, 0.20) | 숲 바닥 |
| WarmEarth | SC | `_Ground=1`, `_Stylized=1`, `_VertexPalette=0` | (0.53, 0.41, 0.27) | 흙 |
| BlockRock | SC | `_VisionGround=1`, `_Stylized=1`, `_VertexPalette=0` | (0.29, 0.32, 0.34) | 바위 블록 |
| BlockSand | SC | `_VisionGround=1`, `_Stylized=1`, `_VertexPalette=0` | (0.58, 0.47, 0.29) | 모래 블록 |
| BlockSoil | SC | `_VisionGround=1`, `_Stylized=1`, `_VertexPalette=0` | (0.31, 0.22, 0.14) | 흙 블록 |
| DirtClods | SC | `_Stylized=0.35`, `_VertexPalette=0` | (0.34, 0.255, 0.18) | 흙덩이 장식 |
| AfterFoliage | SC | `_Stylized=1`, `_VertexPalette=1`, `_Wind=1` | 흰색 | 식생 메시 |
| AfterModels | SC | `_Stylized=1`, `_VertexPalette=1`, `_Wind=0` | 흰색 | 일반 모델 |
| ForestFern | SC | `_Stylized=0.25`, `_VertexPalette=1`, `_Wind=0.5` | (0.48, 0.66, 0.44) | 고사리 메시 |
| ForestFallenLog | SC | `_Stylized=0.25`, `_VertexPalette=1` | (0.68, 0.67, 0.58) | 쓰러진 통나무 |
| AbandonedAltarV2 | SC | `_Stylized=1`, `_VertexPalette=1`, `_DissolveScale=3.5`, `_CrystalGlow` 0(런타임에 3.5) | 흰색 | 제단·폐허 |
| After_OceanDepth | WS | 아래 4-3 | — | 수면 볼륨 |

### 4-3. 수면 재질 (`After_OceanDepth.mat`, `WaterSurface.shader`)

| 프로퍼티 | 값 | 비고 |
|---|---|---|
| `_ShallowColor` | (0.10, 0.56, 0.76) | |
| `_DeepColor` | (0.015, 0.09, 0.27) | |
| `_FoamColor` | (0.94, 0.99, 1.00) | 흰 거품 색 |
| `_LowerFoamColor` | (0.35, 0.76, 0.94) | 하늘색 층 |
| `_ShallowAlpha` / `_DeepAlpha` | 0.60 / 0.95 | |
| `_DepthRange` | 0.55 | |
| `_BottomY` | -0.76 | 볼륨 바닥(F-13) |
| `_UpperFoamSeed` / `_LowerFoamSeed` | 17.3 / 83.7 | |
| `_FoamScale` | 1.7 | |
| `_FoamWidth` | 0.13 | |
| `_WhiteFoamMinimum` | 0.8 | |
| `_WhiteFoamOpacity` | 0.5 | |
| `_GridStrength` | 0.055 | |
| 셰이더 기본값(재질 미지정) | `_RippleDistortion` 0.065, `_SwellStrength` 0.65, `_SwellSpeed` 1.15, `_SwellLength` 3.2, `_OpenSeaFoam` 1, `_HoverRipples` 1 | |

### 4-4. 색 맵 (A8 상세)

- 파일: `Modules/SceneFeatures/Presets/Dependencies/AfterBiomeBlend.asset` (Texture2D 메타데이터만 확인)
- 크기 384×320, `TextureFormat 4`(RGBA32), `FilterMode 0`(Point), 읽기 가능
- 바운드 `(94,-5,12,10)`이므로 32px/m. 샘플 위치 `((x-94)/12·384, (z+5)/10·320)`
- 재질은 `_TerrainColorMap`으로 연결된다. 픽셀 값은 복사하지 않았다.

---

## 5. 카메라·조명·픽셀 출력 설정 (신규)

### 5-1. 카메라 (`ShowcaseCamera`, `Composition/Day01Showcase.prefab`)

| 항목 | 값 | 출처 |
|---|---|---|
| 투영 | **직교(orthographic = 1)** | prefab `Camera` 블록 |
| 직교 크기 | `orthographic size = 5.5` (세로 11m) | 〃 |
| 가로 | CameraPresentation이 `aspect = 16/9`로 고정 → 가로 약 19.56m | `CameraPresentation.cs` |
| near / far | 0.1 / 60 | prefab |
| FOV 60 | 직교에서는 무시됨 | prefab |
| 클리어 | SolidColor, 낮 배경 `(0.075, 0.105, 0.12)`, 밤은 `(0.006, 0.009, 0.022)`로 `_AfterlifeNight` 보간 | prefab, `EnvironmentLighting.cs` |
| 런타임 위치 | `focus = Stage.position + (0, 0.5, 0)`, `position = focus + (10, 13, -16)` | `Day01Showcase.PositionCamera` |
| 런타임 자세 | `LookRotation(-(10,13,-16))` → 전방 벡터 ≈ (-0.436, -0.567, 0.698), 아래로 약 34.6°, 월드 Y 회전 약 -32.0° | 계산 |
| 씬 직렬화 위치 | `(110, 13.5, -16)`와 저장된 회전은 런타임에 덮어쓰이므로 쓰지 않는다 | prefab |
| 흔들림 | `shake > 0`이면 right 방향 `sin(shake·160)·shake·0.2` | `Day01Showcase.PositionCamera` |
| 필름 모드 | `PositionCamera`를 건너뛴다. 필름 자세는 `Day01FilmDirector`(미확인) | `Day01Showcase.cs` |

### 5-2. 픽셀 출력 (`CameraPresentation.Configure`)

- 기본 `PixelHeight = 360`(범위 180~720). 프로파일 `After.asset`의 `PixelHeight: 360`.
- 표시 높이 `H_disp = min(Screen.height, Screen.width / (16/9))`.
- 배율 `scale = round(H_disp / clamp(PixelHeight, 180, 720))`(최소 1).
- 프레임 높이 `H_frame = round(H_disp / scale)`, 프레임 너비 `round(H_frame × 16/9)`.
- 예: 1080p, PixelHeight 360 → scale 3 → 640×360. 1440p → scale 4 → 480×360.
- RT: `RenderTextureFormat.DefaultHDR`, 깊이 24비트, `FilterMode.Point`, `antiAliasing = 1`.
- 표시: `PixelDisplayCamera`(cullingMask 0, 검은 배경, depth = 카메라 + 1)가 `RawImage`(ScreenSpaceOverlay, sortingOrder -1000)로 RT를 그린다. 시야 블러가 켜지면 같은 RawImage에 `CompositeMaterial`을 붙인다.
- 해상도가 바뀌면 `ResizeIfNeeded`가 다시 만든다(높이 차이 1px 초과).

### 5-3. URP와 조명

| 항목 | 값 | 출처 |
|---|---|---|
| 파이프라인 | `ShowcaseDepthPipeline.asset`을 런타임 복제. HDR 켜기, MSAA 1, 카메라 깊이·색 텍스처 요구 | `CameraPresentation.cs`, `ShowcaseDepthPipeline.asset` |
| 렌더 스케일 | 1 | 〃 |
| 메인 라이트 그림자 | 해상도 2048, 거리 50, 캐스케이드 1, 바이어스 1/1 | 〃 |
| 소프트 그림자 | 파이프라인은 미지원(`SoftShadowsSupported=0`), 태양 Light는 Soft(2). 충돌은 미확인(0-4) | 〃, prefab |
| 톤매핑·색 보정 | 없음 (`ColorGradingMode 0`, 볼륨은 블룸만) | `ShowcaseDepthPipeline.asset`, `CrystalGlowEffect.cs` |
| 안개 | 꺼짐 (`RenderSettings m_Fog: 0`, 색 0.5 회색, 밀도 0.01은 설정만 있음) | `Devlog_Day01.unity` |
| 환경광 | 씬 Flat, 하늘색 `(0.52,0.6,0.69)`, 강도 1. 커스텀 셰이더는 이를 쓰지 않고 상수 `(0.48,0.55,0.63)`을 쓴다 | 씬, `ShowcaseSurface.shader` |
| 태양 | Directional, 색 `(1,0.87,0.68)`, 세기 1.1, 방향 `(-0.355,-0.743,0.567)`, 밤 전환(J1) | prefab `WarmSun` |
| 블룸 | 볼륨 레이어 31, threshold 1.15, intensity 0.48, scatter 0.52, tint 흰색 | `CrystalGlowEffect.cs` |

---

## 6. 화면 후처리 상세 (구 5절)

### 6-1. 픽셀화(I1)

- 방식: 카메라 렌더 타깃을 `PixelHeight`로 축소한 `RenderTexture`에 그린 뒤 화면에 확대한다.
- 계산: 5-2절과 같다.
- 필터: `FilterMode.Point`. 확대는 최근접이다.
- 색 공간: `DefaultHDR` 포맷. HDR 출력을 블룸이 쓰므로 필요하다.
- three.js: `WebGLRenderTarget`(HalfFloatType)에 씬을 그리고, 최종 쿼드를 `NearestFilter`로 그린다. 블룸 전에 HDR을 유지한다.

### 6-2. 낮/밤(I2)

- 전역 값 `_AfterlifeNight`는 `DayNightTransition`이 초당 `speed`(2)만큼 선형으로 움직인다. 0.5초에 끝난다.
- 배경색은 `Color.Lerp(낮, 밤 하늘, blend)`, 태양색은 `lerp`, 태양 세기는 `lerp(원래, 원래×0.28, blend)`다.
- 셰이더에서는 야간색 혼합 한 번으로 끝난다.
- three.js: `uNight` uniform 하나. 배경 `scene.background`와 `DirectionalLight` 값을 같은 값으로 보간.

### 6-3. Bloom과 HDR 발광(I4, I5)

| 항목 | 값 | 출처 |
|---|---|---|
| 블룸 threshold | 1.15 | `CrystalGlowEffect.cs` |
| 블룸 intensity | 0.48 | `CrystalGlowEffect.cs` |
| 블룸 scatter | 0.52 | `CrystalGlowEffect.cs` |
| 수정 발광 | 3.5 | `CrystalGlowEffect.cs`(`_CrystalGlow`) |
| 창문 밤 HDR | 2.8 | `SurfaceEmission.hlsl` |
| 블룸 적용 범위 | 레이어 31의 전역 볼륨 | `CrystalGlowEffect.cs` |

- 블룸은 주변 돌을 실제로 비추지 않는다. 화면상 번짐만 만든다(features.md 기술과 일치).
- three.js: `UnrealBloomPass`의 threshold, strength, radius로 맞춘다. HDR 값(>1)이 살아남도록 `HalfFloatType` RT를 쓴다. 블룸을 수정과 창문 전용 머티리얼에만 걸려면 emissive 채널에 HDR 값을 넣고 전체 블룸을 한 번 돌린다. 선택 블룸이 필요하면 레이어 마스크 두 패스를 쓴다.

### 6-4. 시야 흐림(I8)

1. 원본 화면을 `_BlurSource`로 넘긴다.
2. 가로 가우시안(`VisionBlurGaussian` pass 0)을 원본 해상도 높이에서 돌린다. 샘플은 선형 보간(`sampler_LinearClamp`)을 쓴다.
3. 세로 가우시안(pass 1)을 `min(높이, 360)`으로 축소해 쓴다. 너비는 가로세로 비를 따른다.
4. 합성(`VisionBlur` pass 0)에서 마우스 중심 XZ 거리를 화면으로 투영해 `smoothstep(1,3,d)`로 원본과 흐린 색을 섞는다. `d`는 커서 반경 단위다.

- 주의: `_HasCursor`가 거짓이면 거리를 1000으로 두어 화면 전체가 흐려진다(8절 참고).
- three.js: 두 번의 `ShaderPass`와 중간 `RenderTarget`을 쓴다. 합성 셰이더에서 마우스 축 벡터(xAxis, zAxis)를 uniform으로 받는다.

### 6-5. 굴뚝 연기(I6)

- 파티클 템플릿 설정: 발생률 8, 최대 64개, 수명 3.2~4.4초, 시작 속도 0.38~0.55, 원뿔 각 9도, 반경 0.045(2장 I6 참고).
- 속도: 월드 공간. 템플릿의 기본 속도 `x=.075`, `z=-.035`는 `TickWind`가 바람 흐름 `×0.18`로 덮어쓴다(F-26). 바람이 없으면 기본값이 쓰인다.
- 노이즈: 강도 `.09`, 주파수 `.55`, 스크롤 `.18`. 바람을 주입하면 `strength=.045`로 덮어쓴다(8절 참고).
- 알파 곡선: 0 → 0.9(12%) → 0.55(55%) → 0.
- 셰이더: 3옥타브 값 노이즈 `density`를 `smoothstep(.24,.70,…)`로 자르고, 반경 감쇠 `1-smoothstep(.15,.5,r)`, 높이 감쇠 `1-smoothstep(1.1,2.2,h)`를 곱한다. 스크롤 `uv·3.8 + t·(.09,-.16) + xz·.17`, 도메인 워프 `×0.9`를 쓴다.
- three.js: `Points` 또는 빌보드 `InstancedMesh`에 같은 노이즈를 옮긴다. 수명은 CPU에서 갱신한다. 셰이더의 `sin` 해시는 정밀도에 민감하므로 결과를 비교하며 맞춘다.

---

## 7. three.js 이식 로드맵 (구 4절)

### 7-1. 단계별 구현 순서

| 단계 | 구현 항목 | 선행 조건 | 산출 | 대략 난이도 |
|---|---|---|---|---|
| 0 | 공통 기반: 시간·바람·밤·시야 uniform 모듈, 바이옴 DataTexture, 공통 셰이딩(M1), 태양(J1) | 없음 | `shared/uniforms.js`, `shared/shading.glsl` 등 | 하 |
| 1 | 지형: 연속 Perlin 높이, 메시 생성, 색 텍스처(A8), 둥근 해안(A4, A5) | 0 | A1~A5, A8 | 중 |
| 2 | 수면: 깊이색, 거품 2층, 접촉선, 상시 일렁임, 굴절 | 1 (깊이 텍스처) | B1~B4 | 상 |
| 3 | 풀: InstancedMesh 빌보드, 3단 명도, 바람, 호버 기울임 | 0, 바이옴 텍스처 | C1~C4 | 중 |
| 4 | 시야와 밤: 시야 원·궤적, 집 조명, 창문 HDR | 0 | I2, I3, I4, I7 | 중 |
| 5 | 후처리: 픽셀 RT, 블룸(수정), 시야 블러 | 4 | I1, I5, I8 | 중 |
| 6 | 호버 흔적: 동심원 파동, 모래/눈 골, 흙먼지 | 2, 3 | B5, B6, G1~G3 | 상 |
| 7 | 나무와 바위: 잎 카드, 쓰러짐, 조각 파괴, 디졸브, 피해 마크 | 3, 4 | D1~D3, E1~E6, H1 | 상 |
| 8 | 눈: 눈 덮개 메시, 타격 침식, 눈 파편 | 7 | F1~F4 | 상 |
| 9 | 연기와 접지 장식 | 4, 0 | I6, A6, A7 | 하 |

의존성 요약:
- 바이옴 DataTexture(A1)는 풀(C1), 흙먼지(G1), 흔적(G2)이 공유한다.
- 바람(I9)은 풀, 잎, 연기가 같은 값을 써야 한다. 먼저 만든다.
- 시야(I7)는 지형, 물, 풀, 잎, 모델 셰이더 모두에 들어간다. 공통 함수로 만든다.
- 공통 셰이딩(M1)은 지형, 모델, 풀의 명암을 모두 맡는다. 단계 0에서 만든다.
- 픽셀 RT(I1)와 시야 블러(I8)는 최종 출력 직전에 붙는다.

### 7-2. 웹판 1차 목표(P1)

P1만 먼저 구현하면 Day01의 "지형 → 물 → 풀 → 밤 → 픽셀 → 시야" 흐름은 재현할 수 있다.
P1 목록(23개): A1, A2, A3, A4, A8, B1, B2, B3, B4, B5, C1, C2, C3, E3, E5, I1, I2, I3, I4, I5, I7, I9, M1, J1.

> 재검토로 A8, M1, J1을 P1에 넣었다. A8, M1, J1은 P1에 필요한 색과 명암이다. 기존 P1 목록에 A8을 더하면 23개가 되지만, 표는 A1~A4, A8, B1~B5, C1~C3, E3, E5, I1~I5, I7, I9, M1, J1 순서로 정리했다. 이 중 A4 이후는 원래 P1 목록 그대로다.

---

## 8. 확인하지 못한 것과 불일치 (구 6절)

### 8-1. 화면 검증 미확인

기록에서 "Unity Play/GPU 검증 미실행" 또는 "사용자 확인 대기"로 남은 항목이다. 코드만으로 실제 화면이 맞는지는 판단하지 못했다.

| 항목 | 기록 상태 | 기록 파일 |
|---|---|---|
| 수면 상시 일렁임 체감 | 사용자 Unity 확인 대기 | `records/water-swell.md` |
| 동심원 원점 거품 소거 | Unity 실행·HLSL/GPU 확인 대기 | `records/water-swell.md` |
| 흙먼지·모래/눈 체감 | Play/GPU 미실행 | `records/hover-feedback.md` |
| 잎 카드 눈 표현, 타격 후 눈 복원 | GPU 표현 검증 대기 | `records/leaf-card-comparison.md` |
| 연속 지형 체감(타일 경계 언덕) | 사용자 확인 대상 | `records/continuous-terrain.md` |
| 피해 마크 표면 표현 | 사용자 Refresh 후 로그 확인만 | `records/damage-marks.md` |
| 밤 시야 밝기와 창문 | Play/GPU 확인 대기 | `records/ground-wind-night.md`, `features.md` |
| 수정 블룸 실제 번짐 | 실제 빛 번짐 확인 대기 | `features.md` |
| 시야 블러 격자 완화 | GPU 결과 미확인 | `features.md` |

### 8-2. 기록과 코드의 불일치

| 항목 | 기록(`features.md` 등) | 현재 코드 | 판단 |
|---|---|---|---|
| 호버 물결 | "실제 정점 변위", "정점에 적용" | `WaterSurfacePass.hlsl`은 픽셀 기울기만 쓰고 표면 높이는 바꾸지 않는다. `TerrainHoverEffects.RippleHeight`는 항상 0 | 코드 기준으로 픽셀 전용. 기록은 과거 값이거나 되돌려진 것으로 보인다(확인 필요) |
| 수정 Bloom 강도 | intensity 0.45 / scatter 0.6, 이후 0.7·0.55 등 여러 값 | `CrystalGlowEffect`: 0.48 / 0.52 | 코드 기준 0.48/0.52 (`ground-wind-night.md`와 일치) |
| 창문 HDR | `features.md`: 1.8 → 3.4 | `SurfaceEmission.hlsl`: 2.8 | 코드 기준 2.8 (`ground-wind-night.md`와 일치) |
| 집 시야 반경 | `features.md`/기록: 4.2m → 3m | `After.asset`의 `SourceRadius=3`(런타임 값). `Day01Showcase.HouseVisionRadius`는 레거시 직렬화 필드(F-30) | 코드 기준 3m. 값의 출처는 프로파일이다 |
| 연속 지형 구현 | `continuous-terrain.md`: `ShowcaseTerrainField`, `ShowcaseTileVariants` | 두 파일을 현재 소스에서 찾지 못함. `Modules/Terrain/Runtime/TerrainHeightField.cs`가 Perlin 높이장을 제공 | 에디터 저장 메시(`Geometry/ContinuousTerrain/*.asset`)가 어느 구현으로 만들어졌는지 미확인 |
| 풀 흔들림 계수 | 기록마다 여러 값 | `GrassPass.hlsl`: 좌우 `.11`, 끝 `.42` | 최신 기록(`ground-wind-night.md`)과 일치 |
| 물 호버 정점 변위 | `hover-feedback.md` "정점에 적용, CPU 표면 선택도 같은 높이" | 현재 `HoverHeight`는 Sand/Snow 타일에만 쓰인다 | 물은 픽셀 전용이 현재 코드 |
| 수면 바닥 | 기록의 해저 `-0.85` | 물 볼륨 `_BottomY=-0.76`, 지형 바닥 `FloorHeight=-0.85` | 두 값은 다른 대상이다(F-13) |
| 연기 노이즈 | `ConfigureTemplate`의 `.09` | 바람이 주입되면 생성자가 `.045`로 덮어쓴다 | 코드 기준 `.045`(바람 주입 경로). 의도 확인 필요 |
| 풀 변종 | 주석 "키 큰 풀 2%, 검은 풀 1%…" | 셰이더 매핑은 갈색·검정·흰·꽃 순서 | 코드(셰이더 매핑) 기준(F-15) |

### 8-3. 코드상 의심 지점

- 시야 블러 `_HasCursor=false`일 때 거리 1000을 넣어 화면 전체가 흐려진다(`VisionBlur.shader`). 의도인지 미확인.
- `SmokeEffect` 생성자에서 `noise.strength=.045f`로 덮어쓰므로 `ConfigureTemplate`의 `.09`가 바뀐다. 의도 확인 필요.
- `DestructionProfile.TreeFallDegrees`는 `ObjectFeedback`에서 쓰인다(확인됨). 다만 `DestructionEffect`에는 나무 회전 로직이 없다.
- 그림자 설정 충돌: 태양 Light는 Soft(2)인데 URP 에셋은 Soft 미지원(0)이다(5-3, 0-4).
- `Vision.hlsl`의 `VisionBrightness`는 어디서도 호출되지 않는다(죽은 함수).

### 8-4. 읽지 않았거나 깊이 보지 않은 파일

- `Devlog/DC/06/Shaders/SG_Water.shadergraph`, `Devlog/DC/07/Shaders/Leaf.shadergraph`: 조사했다. After 프리셋의 셰이더 GUID와 다르며 Day01 After 경로에서 쓰이지 않는다(F-31). 노드 구성은 여전히 미확인이다.
- `Devlog/Youtube/Modules/Shoreline/Runtime/ShorelineGeometry.cs`: 측벽 생성 규칙은 A5에 확인해 적었다.
- `records/prototype-terrain.md`, `prototype-vegetation.md`: 읽었다(F-32). `records/day-01-history.md`: 미확인.
- `Devlog/Youtube/Day01/Runtime/Day01BloomSetup` 등 `features.md`가 말한 블룸 설정 스크립트: 파일을 찾지 못했다(미확인).
- 맵 생성 비율("해저 5%, 물 45%")은 `WorldMapLayout.cs`의 수면 판정만 보았고 비율은 검증하지 못했다.
- 물 바닥과 수면 메시의 정확한 정점 구조는 `WaterSurface`의 메시 생성 코드(미확인)에 따른다.
- 필름 디렉터(`Day01FilmDirector.cs`)의 카메라와 연출 값: 미확인.

---

## 9. 근거 목록: 읽은 파일 경로

모든 경로는 저장소 루트 `D:/project/dev/alone/Afterlife/` 기준이다. 원본 `.asset`의 텍스처 픽셀은 읽지 않았고, 메타데이터만 확인했다.

### 9-1. devlog 문서

- `devlog/youtube/day-01/features.md`
- `devlog/youtube/day-01/production.md`
- `devlog/youtube/day-01/records/prototype-water.md`
- `devlog/youtube/day-01/records/prototype-terrain.md`
- `devlog/youtube/day-01/records/prototype-vegetation.md`
- `devlog/youtube/day-01/records/water-swell.md`
- `devlog/youtube/day-01/records/water-hover-audio.md`
- `devlog/youtube/day-01/records/hover-feedback.md`
- `devlog/youtube/day-01/records/ground-wind-night.md`
- `devlog/youtube/day-01/records/leaf-dissolve.md`
- `devlog/youtube/day-01/records/damage-marks.md`
- `devlog/youtube/day-01/records/leaf-card-comparison.md`
- `devlog/youtube/day-01/records/visual-rhythm.md`
- `devlog/youtube/day-01/records/continuous-terrain.md`
- `devlog/youtube/day-01/records/scene-features.md`

### 9-2. 셰이더 (`impls/unity/Afterlife/Assets/` 기준)

- `Modules/Water/Shaders/WaterSurface.shader`, `WaterSurfacePass.hlsl`
- `Modules/Vegetation/Resources/Grass.shader`, `Shaders/GrassPass.hlsl`
- `Modules/Vegetation/Resources/LeafCards.shader`, `Shaders/LeafCardsPass.hlsl`
- `Modules/Lighting/Shaders/Vision.hlsl`, `SurfaceLighting.hlsl`, `SurfaceEmission.hlsl`, `SmokePass.hlsl`
- `Modules/Lighting/Resources/Smoke.shader`
- `Modules/Destruction/Shaders/Dissolve.hlsl`
- `Modules/DamageMarks/Shaders/DamageMarks.hlsl`
- `Modules/Snow/Shaders/SnowErosion.hlsl`
- `Modules/Hover/Shaders/HoverDustPass.hlsl`, `HoverEffects.hlsl`
- `Modules/Hover/Resources/HoverDust.shader`
- `Modules/Wind/Shaders/WindField.hlsl`
- `Modules/VisionBlur/Resources/VisionBlur.shader`, `VisionBlurGaussian.shader`
- `Modules/SurfaceRendering/Shaders/ShowcaseSurface.shader`
- `Prototype/Shaders/PixelSurface.shader` (`_TerrainRelief` 확인용)

### 9-3. C# (`impls/unity/Afterlife/Assets/` 기준)

- `Modules/Terrain/Runtime/TerrainHeightField.cs`, `TerrainHeightGrid.cs`, `TerrainTileVariants.cs`, `BiomeColorBlend.cs`, `CoastalTerrain.cs`, `WorldMapLayout.cs`(일부)
- `Modules/TerrainView/TerrainGeometry.cs`, `TerrainSurface.cs`
- `Modules/Vegetation/Runtime/GrassGeometry.cs`, `GrassRenderer.cs`, `LeafCardRenderer.cs`, `LeafGeometry.cs`
- `Modules/Hover/Runtime/TerrainHoverEffects.cs`
- `Modules/Wind/Runtime/WindFieldController.cs`
- `Modules/Destruction/Runtime/DestructionEffect.cs`, `DestructionProfile.cs`, `ImpactTiming.cs`
- `Modules/Snow/Runtime/SnowCapRenderer.cs`, `SnowErosion.cs`
- `Modules/DamageMarks/Core/DamageMarkHistory.cs`, `Runtime/DamageMarkRenderer.cs`
- `Modules/Lighting/Runtime/SmokeEffect.cs`, `CrystalGlowEffect.cs`
- `Modules/VisionBlur/VisionBlurRenderer.cs`
- `Modules/SceneFeatures/Runtime/CameraPresentation.cs`, `EnvironmentLighting.cs`, `SceneFeatureProfile.cs`, `ObjectFeedback.cs`, `SceneFeatureSession.cs`(일부)
- `Modules/SceneFeatures/Core/FeatureSelection.cs`, `PresentationTimeline.cs`
- `Modules/Interaction/Runtime/PickSurface.cs`
- `Modules/WorldAudio/WorldAudioBank.cs`, `WorldAudioPlayer.cs`
- `Devlog/Youtube/Day01/Runtime/Day01Showcase.cs`, `Day01StageEffects.cs`, `Day01StageController.cs`, `Day01PixelOutput.cs`, `ShowcaseBiomeMap.cs`, `ShowcaseHoverTerrain.cs`, `ShowcaseLighting.cs`, `ShowcaseShorelinePreview.cs`, `ShowcaseTarget.cs`
- `Devlog/Youtube/Modules/Shoreline/Runtime/ShorelineGeometry.cs`
- `Devlog/Youtube/Editor/SceneFeatureMigration/SceneFeatureMigration.cs`(라인 88, 마이그레이션 근거)

### 9-4. 에셋·씬·프리팹 (메타데이터와 값만)

- `Devlog/Youtube/Day01/Materials/AfterBlendedTerrain.mat`, `After_Tile_Sand.mat`, `After_Tile_Water.mat`, `After_OceanDepth.mat`, `AfterFoliage.mat`, `AfterModels.mat`, `ForestFloor.mat`, `WarmEarth.mat`, `BlockRock.mat`, `BlockSand.mat`, `BlockSoil.mat`, `DirtClods.mat`, `ForestFallenLog.mat`, `ForestFern.mat`, `AbandonedAltarV2.mat`
- `Devlog/Youtube/Day01/Scenes/Devlog_Day01.unity` (RenderSettings, 씬 구성)
- `Devlog/Youtube/Day01/Prefabs/Composition/Day01Showcase.prefab` (카메라, 태양, 컴포넌트 값)
- `Devlog/Youtube/Day01/Prefabs/Environment/GroundContactDetails.prefab` (접지 장식 28개)
- `Modules/SceneFeatures/Presets/After.asset` (프리셋 값 전체)
- `Modules/SceneFeatures/Presets/Dependencies/ShowcaseDepthPipeline.asset` (URP 설정)
- `Modules/SceneFeatures/Presets/Dependencies/AfterBiomeBlend.asset` (메타데이터만)
- `Modules/Destruction/Data/Day01Destruction.asset`
- `Devlog/DC/06/Shaders/SG_Water.shadergraph`, `Devlog/DC/07/Shaders/Leaf.shadergraph` (존재와 GUID만 확인)

---

## 10. 요약

- 기법 개수: **52개**. A1~A8 8개, B1~B8 8개, C1~C6 6개, D1~D4 4개, E1~E6 6개, F1~F4 4개, G1~G3 3개, H1 1개, I1~I9 9개, M1·M3 2개, J1 1개.
- 재검토 신규 추가: A8, M1, M3, J1 4개. 원본 문서의 기법 목록에서 바뀐 것은 없다(항목 번호는 그대로 둠).
- P1은 23개다(7-2절).
- 가장 큰 미확인: 2차에서 영상 프레임과 나란히 비교해 대부분 맞음을 확인했다(11-3). 남은 차이는 물 밝기·거품 위상, 풀 무늬다. 수면 정점 파도와 블룸 값은 기록과 코드가 다르다.
- 가장 큰 웹 이식 위험: Unity 내장 `Mathf.PerlinNoise`는 그대로 재현할 수 없다. .NET `System.Random`은 정확히 재현된다(F-40). 풀 배치는 같은 모양이 아니라 같은 분포로 맞춰야 한다.

---

## 11. 웹 재구현 2차판: 원본 장면·셰이더·모델 그대로 옮기기

1차판(`showcase-day01-world.html`)은 기법을 새로 짠 근사판이었다. 2차판(`showcase-day01.html`)은 Unity 원본 파일을 변환해 그대로 그린다.

### 11-1. 구조

```
Unity Assets ──(scripts/day01-export.mjs, scripts/unity-yaml.mjs)──► data/day01-after.json + data/tex/*.png
  Devlog_Day01.unity  : 장면 기준 프리팹 펼치기(수정 883, 추가 객체 10, stripped id 재매핑)
  *.fbx / *.mat       : FBXLoader 공간 그대로, 재질 float·color·셰이더 이름
                      │
                      ▼
after/scene.js   조립: 노드 901 · 메시 137 · 재질 16 · 대상 17(나무 12, 바위 5)
after/main.js    입력·카메라·옵션 연결
style/           기법 모듈 40개(core · world · light · screen · material · env · hover · hit)
                 목록·수치·의존은 03-style-modules.md
```

좌표: Unity(왼손) → three(오른손)는 X 거울이다. 위치 `(-x,y,z)`, 쿼터니언 `(x,-y,-z,w)`. 셰이더는 `toU(p) = (100-p.x, p.y, p.z)`로 Unity 월드 좌표를 복원해 원본 식을 그대로 쓴다.

### 11-2. 웹에서 근사한 것

| 항목 | 원본 | 웹 | 화면 영향 |
|---|---|---|---|
| `Mathf.PerlinNoise` | Unity 내장(비공개) | 고전 Perlin 근사 | 풀 밀도·꽃 군집 무늬가 다르다 |
| `System.Random` | .NET 감산 난수 | `NetRandom` 정확 재현 | 없음 |
| 그림자 | URP 메인 라이트 그림자 | 직접 만든 2048 깊이 + 3×3 PCF | 경계 부드러움이 약간 다르다 |
| Bloom | URP Bloom | 같은 threshold·knee·scatter·intensity로 다운/업샘플 직접 구현 | 거의 같다 |
| 눈 덮개 노이즈 | 로컬 좌표 노이즈 | X 거울된 로컬 좌표 | 노이즈 무늬가 좌우 반전 |
| 도구 회전 | `camRot · Euler(0,0,a)` | `q카메라 · Ry(π) · Rz(-a)`(F-39) | 없음 |
| 파티클 | Unity ParticleSystem | CPU 파티클 + 빌보드 셰이더(같은 곡선) | 개별 입자 위치만 다르다 |

### 11-3. 영상 프레임과 나란히 비교 (`captures/compare-*.png`, 왼쪽 원본·오른쪽 웹)

| 비교 | 원본 프레임 | 결과 | 남은 차이 |
|---|---|---|---|
| 01 전체 낮 | `after.png` | 구도·모델·바이옴·눈 나무·집·제단 V2가 맞다 | 물이 원본보다 조금 어둡다 |
| 02 눈 나무 | 영상 01:20 | 거의 같다 | 원본은 phase 3이라 수정 발광이 없다 |
| 03 굴뚝 연기 | 01:28 | 모양 맞음. 바람 세기 출렁임(F-38) 반영 | 비교 이미지는 F-45 수정 전이라 연기가 옅다. 수정 후 원본처럼 밝고 진해졌다 |
| 04 밤 집 | 02:20 | 어둠·창문 빛·집 조명 원이 맞다 | — |
| 05 밤 수정 | 02:30 | 수정 HDR 발광과 Bloom이 맞다 | — |
| 06 시야 | 02:52 | 커서·집 원 밖 물체 숨김, 20% 어둠, 가우시안 블러가 맞다 | 커서 위치는 손으로 맞췄다 |
| 07 바위 파괴 | 02:08 | 조각 6개가 흩어지고 구른다 | 원본은 다른 바위(Rock3)를 쳤다 |
| 08 해변·물 | 02:08 | 둥근 해안·거품 셀·접촉선이 맞다 | 물 거품 밀도·밝기가 원본보다 낮다(시간 위상) |
| 09·10 나무 타격·쓰러짐 | 01:52 | 같은 나무(`Tree3_07`)가 같은 방향으로 쓰러지고 디졸브된다 | 원본 프레임은 사라진 뒤라 휘두르는 순간이 없다 |

### 11-4. 확인 결과

| 항목 | 결과 |
|---|---|
| `npx vite build` | 통과. 경고는 기존 게임 코드(`src/game/*`)의 것뿐이다 |
| 콘솔(`?mute=1`) | 오류 0건 |
| 드로콜·삼각형 | 731 · 151,398 (그림자 패스 포함, 잎 카드 22,192장, 풀 1,292포기) |
| 프레임 비용 | 동기화 측정(`render + readPixels`, 40프레임 최솟값): 기본 약 7.0ms, 그림자 끔 4.7ms, 잎 끔 6.4ms, 픽셀 끔(2400×1350) 7.5ms. RX 7800 XT, Chrome 156, 내부 600×338 |
| 병목 | 그림자 패스(약 2.3ms)와 드로콜 수. 실제 게임에 옮길 때는 타일·장식 메시를 병합하거나 인스턴싱해야 한다 |

브라우저 패널이 숨겨진 상태에서 잰 값이라 rAF FPS는 쓰지 않았다.
