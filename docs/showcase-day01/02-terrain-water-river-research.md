# 월드 지형·물·강 생성 조사 (Afterlife showcase day01 · 02)

조사일: 2026-12-11 기준 (재검토 포함). 표기 규칙: **[읽음]** = 페이지 본문(또는 초록·README·포럼 글)을 실제로 읽고 확인, **[검색만]** = 검색 결과 요약만 확인하거나 본문을 열지 못함, **[추정]** = 출처로 확인하지 못한 판단. 표의 '근거' 열에 같은 표기를 붙인다.

---

## 0. 재검토 변경 내역

### 0-1. 고친 주장

| # | 이전 주장 | 재검토 결과 | 상태 변화 |
|---|---|---|---|
| 1 | Priority-Flood 원리는 일반 지식 [추정] | arXiv 초록·Barnes README로 확인: 가장자리 셀에서 시작, 우선순위 큐(고도 순)로 안쪽으로 채움. 복잡도 정수 O(n), 실수 O(n lg n) | [검색만] → [읽음] (초록·README). 의사코드는 PDF 바이너리라 미확인 |
| 2 | 원저 "Barnes 2013" | 저널 원문은 *Computers & Geosciences* 62 (2014), arXiv 제출 2015. README의 DOI(10.1016/j.cageo.2013.04.024)는 2013 온라인 게재 연도 | 연도 표기 정정 |
| 3 | 채움만 하면 "평평한 호수" 문제 정도로만 언급 | README에 Priority-Flood+Epsilon(평지에 아주 작은 기울기를 줘 물이 가장자리로 빠지게 함)과 Priority-Flood+FlowDirs(방향 결정) 변형이 있음. Landlab도 `epsilon` 옵션으로 평지 기울기를 준다고 명시 | 파이프라인에 **epsilon 단계** 추가 [읽음] |
| 4 | D8 편향, D-inf 설명은 TauDEM 검색 요약 | TauDEM은 접속 거부(ECONNREFUSED)로 열지 못함. Landlab 튜토리얼은 D8이 기본이고 D-infinity를 여러 대안 중 하나로만 언급 | D8 기본값 [읽음], D-inf의 '채우기 선행 권장'은 [검색만] 유지 |
| 5 | 바이옴 위도 항 = 지역별 상수 오프셋 [추정] | Red Blob terrain-from-noise는 `equivalent_elevation = 10·e² + poles + (equator−poles)·sin(π·y/H)` 형태의 위도 항을 예시로 든다(저자는 튜닝 필요라고 명시) | 위도 항 형태 [읽음]. 지역 상수 오프셋 채택은 [추정] 유지 |
| 6 | 습도 = 물과의 거리 | terrain-from-noise 페이지는 습도를 **독립 노이즈 맵**으로 만든다고 명시. 물 거리 습도는 이전 세션에서 읽은 polygon-map 페이지 근거. 이번 재검토에서 polygon-map은 다시 열지 않음 | 두 방식이 다름을 명시. 물 거리 방식은 [읽음(이전 세션)] |
| 7 | 높이 가중치 fBm 옥타브 (gain 0.5) | terrain-from-noise가 옥타브 가중 1 / 0.5 / 0.25를 합으로 정규화하는 예시를 보여 줌 | fBm 행 근거 보강 [읽음] |
| 8 | 섬 마스크 "mapgen4 island/distance 처리" | mapgen4 페이지는 파이프라인 개요만 있고 섬 마스크·해안선 알고리즘을 설명하지 않음. 실제 섬 마스크 식은 terrain-from-noise 쪽에 있음 | mapgen4 근거를 **개요 수준으로 한정**. 섬 식은 terrain-from-noise [읽음]으로 교체 |
| 9 | 감쇠 smootherstep 출처 = Roblox 검색 결과 | Roblox 글을 열어 확인: 감쇠 곡선으로 smootherstep(6x⁵−15x⁴+10x³) 사용. 다만 글 안의 라벨이 smoothstep/smootherstep이 뒤바뀌어 있음 | [검색만] → [읽음]. 라벨 오류 주석 |
| 10 | 해변 블러 = Godot 검색 결과 | Godot 글 확인: 팽창(dilation, 블러 반경의 절반 정도 반복) 후 Gaussian blur로 해안을 완만하게. 큰 커널 1회보다 작은 팽창 여러 번이 작은 덩어리를 덜 없앰. CPU에서 느리다는 지적. 또 **원래 코드의 `if(mask<0.2) v.y=-3` 단계가 해안 절벽을 만든다**는 진단 | [검색만] → [읽음] |
| 11 | 물 셰이더 근거 = gitee·three.js 포럼 검색 결과 | gitee WaterThreeJS: 굴절 패스 깊이 − 수면 깊이로 수심을 구하고 Beer–Lambert로 색 혼합, 얕은 띠에 거품. three.js 포럼: DepthTexture를 쓰는 렌더 구성과 **카메라 의존 한계**(카메라가 바라보는 방향의 깊이만 유효) 확인 | [검색만] → [읽음] |
| 12 | 해안 거품 깊이 텍스처 "three.js 튜토리얼 미발견" | tutsplus 파트 1은 깊이 버퍼 기본 원리만 설명하고 거품 기법은 파트 2로 미룸 | 거품 기법 자체는 여전히 [검색만] (gitee·포럼으로 대체 확인) |
| 13 | 침식 방법 = stream power 계열 | arXiv 2210.14496 초록: 그래프 기반 하천 침식(강우량이 침식 강도 결정), 협곡 조각. stream power 식이라는 근거는 없음 | 행 설명 정정 [읽음: 초록] |
| 14 | stream power 식 `E = K·A^m·S^n` | Wikipedia "Stream power" 문서는 하천 **에너지**(Ω = ρgQS)만 다루고 침식 법칙은 없음. 침식 식 출처는 Whipple & Tucker 1999 2차 요약뿐 (m/n ≈ 0.35~0.6 또는 0.5, n = 1 또는 2/3) | 식은 [검색만] 유지. Ω 공식만 [읽음] |

### 0-2. 추가한 출처

| 출처 | 상태 | 쓴 내용 |
|---|---|---|
| Barnes Priority-Flood arXiv 초록 (arxiv.org/abs/1511.04463) | [읽음: 초록] | 알고리즘 개요, 복잡도 |
| Barnes2013-Depressions README (github.com/r-barnes/Barnes2013-Depressions) | [읽음] | 변형 목록(epsilon, FlowDirs), DOI |
| Landlab Priority-Flood 튜토리얼 | [읽음] | D8 기본, D-inf 옵션, 누적 |
| Red Blob terrain-from-noise | [읽음] | fBm 가중치, 섬 마스크 식, 위도 항, Whittaker 조회 |
| Red Blob mapgen4 | [읽음: 개요] | 파이프라인 순서(강은 강우 시뮬레이션에서) |
| Roblox DevForum falloff | [읽음] | smootherstep 감쇠 |
| Godot 포럼 해변 블러 | [읽음] | 팽창 + 블러, 절벽 버그 진단 |
| Sebastian Lague itch.io 페이지 | [읽음: 방법 미기재] | 데모 존재·컴퓨트 셰이더 사용 언급만 |
| arXiv 2210.14496 초록 | [읽음: 초록] | 그래프 기반 침식 |
| gitee WaterThreeJS | [읽음] | 수심 기반 색, 거품 에너지 |
| three.js 포럼 "Unlit water shader with foam" | [읽음] | DepthTexture 렌더 구성, 한계 |
| Wikipedia "Stream power" | [읽음] | Ω = ρgQS (에너지 식, 침식 법칙 아님) |
| USGS PP 252 Leopold & Maddock 1953 (검색 목록) | [검색만] | 다운스트림 폭 = a·Q^b, b ≈ 0.5 |
| Whipple & Tucker 1999 (2차 요약 검색) | [검색만] | m/n, n 값 |

### 0-3. 시도했지만 읽지 못한 출처

| 출처 | 실패 이유 |
|---|---|
| TauDEM D-infinity 문서 | 접속 거부 (ECONNREFUSED) 2회 |
| Blender Musgrave 문서 (ko 2.92, en 2.92) | HTTP 403 |
| Cordonnier 2016 CGF PDF | 본문 크기 제한 초과 |
| Eurographics CGF 2023 PDF | HTTP 403 |
| Génevaux 2013 ToG PDF | 압축 PDF 바이너리, 텍스트 추출 불가 |
| CGI 2022 TR PDF | 압축 PDF 바이너리, 텍스트 추출 불가 |
| Aeolus Ocean arXiv 2307.06688 PDF | 압축 PDF 바이너리, 텍스트 추출 불가 |
| Priority-Flood arXiv PDF | 압축 PDF 바이너리 → 의사코드 미확인 |
| Wikipedia "Hydraulic geometry" | HTTP 404 |

### 0-4. 틀렸던 내용

- Priority-Flood 원저 연도 (2013 → 2014 저널 / 2015 arXiv).
- 위도 항을 "지역 상수 오프셋만 가능"이라고 한 서술 (원문 예시는 sin 위도 항).
- 습도 출처를 terrain-from-noise처럼 읽은 부분 (독립 노이즈 방식이 따로 있음).
- mapgen4를 섬 마스크 근거로 쓴 것 (근거 없음).
- 해안 절벽 원인 (코드 `v.y = -3`) 누락.

---

## 1. 조사 요약

1. **높이는 fBm + 1단계 domain warp로 충분하다 [읽음: iquilezles warp, fbm; 읽음: Red Blob terrain-from-noise 옥타브 가중치].** fBm 옥타브는 lacunarity 약 2, gain 0.5가 기본이고, 옥타브 가중치를 합으로 정규화해 쓴다. warp는 1단계면 fBm 3회, 2단계면 5회 호출이다.
2. **바다·섬은 "중심 거리 감쇠 마스크 → 해수면 컷"으로 만든다 [읽음: Red Blob terrain-from-noise 섬 식, Roblox falloff, Godot 블러].** 해안은 마스크가 해수면을 가로지르는 경계이고, 바다와 호수는 맵 경계와 연결됐는지로 나눈다 [읽음 이전 세션: polygon-map]. 해안 완만화는 팽창 + Gaussian blur [읽음: Godot].
3. **강은 "Priority-Flood 채우기(+epsilon) → D8 방향 → 흐름 누적 → 임계값 이상 셀을 강으로" 순서가 가장 단순하다 [읽음: README, Landlab].** 폭은 누적량에 따라 키우되, 공식은 Leopold 다운스트림 관계(폭 ∝ Q^0.5)에서 가져왔고 [검색만], 누적을 유량으로 치환하는 것은 [추정]. 침식(stream power)은 1차 범위에서 뺀다 [추정].
4. **바이옴은 고도(온도 대용) + 습도로 Whittaker식 격자에서 고른다 [읽음: Red Blob terrain-from-noise].** 습도는 독립 노이즈 또는 물 거리 중 택일하며, 물 거리 방식이 강 옆 습지를 자동으로 만든다 [읽음 이전 세션: polygon-map]. 위도 항은 sin 형태 예시가 있고 [읽음], 지역별 상수 오프셋으로 대체하는 것은 [추정].
5. **three.js에서는 강을 높이맵 침하(carve)로 만들고 물 표면은 평면 메시로 그리는 방식을 권한다 [추정, 근거: 8절].** 수심 기반 물 색·거품은 깊이 텍스처 방식이 있으나 카메라 의존 한계가 있다 [읽음: three.js 포럼, gitee]. 생성 연산은 257×257 그리드(약 6.6만 정점)에서 n lg n 규모라 가벼울 것으로 보나 실측은 필요하다 [추정].

---

## 2. 높이 노이즈 방법 비교

| 방법 | 원리 | 장점 | 단점 | 계산 비용 | 근거 |
|---|---|---|---|---|---|
| fBm (value/Perlin/Simplex) | 주파수 ×2, 진폭 ×gain(0.5)을 옥타브로 합산. 합을 가중치 합으로 정규화 | 구현 단순, 자연스러운 거칠기 | 능선 구조 약함, 대체로 둥글둥글함 | 옥타브 수 O(k) × 샘플 1회 | [읽음] https://iquilezles.org/articles/fbm ; [읽음] https://www.redblobgames.com/maps/terrain-from-noise/ (가중 1/0.5/0.25 예시) |
| fBm + domain warp (1단계) | `f(p + 4q)`, q = fBm 2개 샘플 | 능선이 휘어져 자연스러움 | fBm 3회, 과도하면 흐릿한 패턴 | fBm 3회 | [읽음] https://iquilezles.org/articles/warp |
| fBm + domain warp (2단계) | `r = fBm(p + 4q + 오프셋)`, `f(p + 4r)` | 더 복잡한 질감 | fBm 5회, 튜닝 난이도 상승 | fBm 5회 | [읽음] https://iquilezles.org/articles/warp |
| Ridged multifractal | 노이즈 절댓값을 뒤집어 날카로운 능선 | 산맥이 뚜렷해 고개 위치 잡기 좋음 | 계곡이 얇고 날카로움 | fBm과 유사, 옥타브당 1샘플 | [검색만] Blender 문서 (ko·en 모두 403으로 본문 미확인) |
| Hybrid multifractal | 고도에 따라 디테일 진폭 조절 | 평야+산지 구성에 적합 | 파라미터 많음 | fBm과 유사 | [검색만] 위와 동일 |
| OpenSimplex / Simplex | Perlin 격자 방향성 아티팩트 감소 | 방향성 아티팩트 적음 | 라이선스·라이브러리 확인 필요 | Perlin 대비 비슷 | [추정] |

**권장 조합 (Afterlife 기준) [추정]:** 기본 높이 = fBm 5~6옥타브(가중치 정규화) + 1단계 warp, 산맥 영역은 ridged 노이즈를 마스크로 섞음. ridged 부분은 본문 확인 전이라 [검색만] 상태로 둔다.

---

## 3. 바이옴·기후 맵 방법 비교

| 방법 | 원리 | 장점 | 단점 | 계산 비용 | 근거 |
|---|---|---|---|---|---|
| 고도 기반 온도 + 물 거리 기반 습도 + Whittaker 격자 | 온도 = 고도 감소, 습도 = 물까지 거리 감쇠, 두 값으로 바이옴 조회 | 호수·강 근처가 자동으로 초지·습지가 됨 | 위도 효과 없음(작은 섬에서는 괜찮음), 경계 노이즈 필요 | BFS 1회(거리장) + 격자 조회 | [읽음 이전 세션] https://www.redblobgames.com/maps/polygon-map-generation/ ; 조회 격자 [읽음] terrain-from-noise |
| Whittaker 격자 조회 | 고도 × 습도(최대값으로 정규화해 정사각 격자화), 임계값은 예시 | 설명력 높음, 게임 바이옴 표와 대응 쉬움 | 임계값은 프로젝트별 튜닝 필요 | 조회 O(1) | [읽음] https://www.redblobgames.com/maps/terrain-from-noise/ |
| 고도 + 위도 기반 온도 (sin 띠) + 바람 강수 | `equivalent_elevation = 10e² + poles + (equator−poles)·sin(π·y/H)`; 바람 강수는 파이프라인에만 언급 | 위도 띠 구현 가능 | 바람장 구현 부담 | 셀당 상수 | [읽음] terrain-from-noise(온도 식, 저자가 튜닝 필요 명시), mapgen4(바람·강수 시뮬레이션 개요만) |
| 노이즈 독립 온도·습도 맵 | 습도를 별도 fBm으로 생성 | 제어 쉬움 | 물과 무관, 강 주변 습지가 안 생김 | fBm 2회 | [읽음] terrain-from-noise (습도 독립 노이즈 예시) |

**권장:** 고도 기반 온도 + 물 거리 기반 습도 + Whittaker 격자 조회. 지역 4~5개 구성에서는 sin 위도 항 대신 지역마다 기온 오프셋 상수 1개를 쓰는 것을 [추정]으로 제안한다.

---

## 4. 바다·섬 마스크 방법 비교

| 방법 | 원리 | 장점 | 단점 | 계산 비용 | 근거 |
|---|---|---|---|---|---|
| 중심 거리 감쇠 (radial falloff) + 노이즈 | 사각형 `d = 1 − (1−nx²)(1−ny²)`, 원형 `d = min(1, (nx²+ny²)/√2)`; `e = lerp(e, 1−d, mix)` | 구현 단순, 섬 모양 안정적 | 원형에 가까워 지루함 | 셀당 거리 계산 1회 | [읽음] https://www.redblobgames.com/maps/terrain-from-noise/ |
| 가장자리 smootherstep 감쇠 | 감쇠 반경 안은 1, 바깥은 smootherstep으로 0까지. 곡선은 6x⁵−15x⁴+10x³ | 맵 가장자리 해변이 부드러움 | 반경 튜닝 필요. 원문 글의 smoothstep/smootherstep 라벨이 뒤바뀜 | 셀당 상수 | [읽음] https://devforum.roblox.com/t/help-with-procedural-generation-falloff-filter/1607541 |
| 가중 노이즈 × 마스크 + 해수면 컷 | `h = fBm × falloff`, 해수면 이하 컷 | 해안 질감과 수중 암초를 같이 얻음 | 튜닝 많음. 원래 코드처럼 마스크 구간에서 `v.y = -3` 강제 하강을 넣으면 절벽이 생김 | fBm + 감쇠 | [읽음] Roblox(높이 × 감쇠 방식), Godot(절벽 버그 진단). Aeolus 논문은 [검색만]: PDF 바이너리라 본문 미확인 |
| 이진 마스크 팽창(dilation) + Gaussian blur | 딱딱한 마스크를 팽창 후 블러해 완만한 해안. 팽창은 블러 반경의 절반 정도, 여러 번 나눠 실행 | 해안이 자연스러움, 작은 섬 보존 | 블러 반경 설정. CPU 연산이 느림(컴퓨트 셰이더 고려) | 이미지 필터 1회 | [읽음] https://forum.godotengine.org/t/gradual-beach-at-the-border-of-map/131262 |
| 해수면 컷 후 맵 경계 연결 검사 | 물 영역을 맵 경계와 이어진 것(바다)과 아닌 것(호수)으로 나눔 | 호수 처리 가능 | 추가 flood fill 1회 | BFS 1회 | [읽음 이전 세션] polygon-map |

**권장 [추정]:** 지역 4~5개 각각을 별도 높이 마스크 + 가장자리 smootherstep 감쇠(반경 기반)로 만들고, 맵 경계 연결 검사로 바다/호수를 나눈다. 해변은 팽창 + 블러로 완만하게 하며, 원래 코드의 강제 하강 단계는 제거한다 [읽음: Godot].

---

## 5. 강 생성 방법 비교

| 방법 | 흐름 방향 | 누적(flow accumulation) | 웅덩이 처리 | 침식 | 장점 | 단점 | 근거 |
|---|---|---|---|---|---|---|---|
| A. 샘플 발원지 + 하류 추적 | 셀마다 가장 낮은 이웃 | 없음 | 없음 (호수 별도 지정) | 없음 | 가장 단순 | 집수 구조와 무관, 고개·다리 제어 어려움 | [읽음] https://www.redblobgames.com/maps/rivers/ |
| B. D8 + 누적 + 임계값 | 가장 가파른 이웃 1개 (D8 기본값) | 있음 (상류 면적 합) | 없으면 누적이 끊김 | 없음 | 구현 단순, 강 위치 자연스러움 | 대각 편향, 평지에서 한 줄기로 흐름 | [읽음] Landlab 튜토리얼 (D8 기본, 누적 계산). 대각 편향 서술은 [추정] |
| C. D8 + Priority-Flood(+epsilon) + 누적 | D8, 채우기 중 방향 결정 | 있음 | 있음 (가장자리에서 낮은 순 채움) | 없음 | 웅덩이가 끊기지 않음 | 평지가 생김 → epsilon 기울기 필요 | [읽음] Barnes README (Priority-Flood+Epsilon, +FlowDirs 변형), Landlab (epsilon 옵션), arXiv 초록 [읽음] |
| D. D-infinity + 채우기 + 누적 | 두 하류 셀로 각도 비율 분배 | 있음 (분수 전달) | 있음 (채우기 선행 권장은 TauDEM 기준) | 없음 | 경사 방향 정밀 | 구현 복잡, 체감 차이 작을 수 있음 [추정] | [읽음] Landlab 옵션 목록(D-inf 존재만). 분배 원리·채우기 권장은 [검색만] TauDEM (접속 실패) |
| E. 채우기 + 누적 + 하천 침식 (stream power) | D8 또는 D-inf | 있음 | 있음 | 있음 (`E = K·A^m·S^n`) | 지형이 강을 따라 깎여 자연스러움 | 반복 시뮬레이션, 튜닝 부담 | 침식 식 [검색만] Whipple & Tucker 1999 2차 요약 (m/n ≈ 0.35~0.6, n = 1 또는 2/3). Cordonnier 2016 원문 실패. 대체 그래프 기반 침식 [읽음: arXiv 2210.14496 초록] |
| F. 수문 기반 하천망 (Génevaux 계열) | 유역·계층 하천망 후 지형 역산 | 있음 (계층) | 있음 | 간접 | 강 구조 설계 가능, 고개·다리 제어 용이 | 구현 범위 큼, 연구 수준 | [검색만] Génevaux 2013 (PDF 바이너리 실패), CGI 2022 TR (PDF 바이너리 실패) |

**강폭 공식 [검색만 + 추정]:** Leopold & Maddock 1953 다운스트림 관계 w = a·Q^b, b ≈ 0.5 [검색만: USGS PP 252 목록]. 누적 면적 A를 유량 Q에 비례하는 것으로 치환하면 강폭 = k·√A가 된다 [추정]. k와 임계값은 게임 스케일로 맞춘다.

**침식 법칙 참고 [읽음 + 검색만]:** Ω = ρgQS (단위 길이당 하천 에너지)는 [읽음: Wikipedia "Stream power"]. 침식 식 `E = K·A^m·S^n`에서 m/n ≈ 0.5, n = 1(에너지 비례) 또는 2/3(전단응력 비례)는 [검색만: Whipple & Tucker 1999 2차 요약]. 원문 확인 전까지 값은 참고용.

**핵심 비교 [추정]:** 1차 구현은 **C (D8 + Priority-Flood + epsilon + 누적)**. 강 위치 확정 후 필요하면 E의 단순 침식을 추가. 고개·다리 위치를 설계로 고정해야 하면 F가 유리하지만 범위가 크다.

**Priority-Flood 알고리즘 요약 [읽음: arXiv 초록, README]:**
1. 가장자리 셀을 큐에 넣는다.
2. 큐에서 가장 낮은 셀을 꺼내고, 이웃 중 아직 방문하지 않은 셀을 처리한다.
3. 이웃이 꺼낸 셀보다 낮으면 그 높이로 채운다(웅덩이가 물로 차는 효과). 이웃을 큐에 넣는다.
4. 복잡도: 정수 O(n), 실수 O(n lg n). 의사코드 세부는 PDF 바이너리라 미확인.

---

## 6. 파이프라인 도식

```
[노이즈 높이]
  fBm(가중치 정규화) + warp(1단계) → 산맥 가중(ridged 혼합, [검색만])
        │
        ▼
[해수면·섬 마스크]
  e = lerp(e, 1−d, mix), d = 중심 거리 → 가장자리 smootherstep 감쇠
  → 해수면 컷 (강제 하강 단계 없음) → 맵 경계 flood fill (바다/호수 분리)
        │
        ▼
[해변 완만화]
  물 마스크 팽창(dilation) → Gaussian blur (해안 높이 블렌드)
        │
        ▼
[웅덩이 채우기]
  Priority-Flood (경계 셀 시드 → 낮은 순 채움) + epsilon (평지 기울기)
        │
        ▼
[흐름 방향]
  D8: 각 셀 → 가장 가파른 하류 이웃 1개
        │
        ▼
[흐름 누적]
  채움 순서 역순으로 상류 면적 합산
        │
        ▼
[강 마스크]
  accumulation ≥ 임계값 → 강 셀 / 폭 = k·√accumulation [검색만 + 추정]
        │
        ▼
[메시 생성]
  ① 강 셀만 높이 침하(carve)   ② 물 표면 = 지역별 평면 또는 리본 메시
  ③ 고개 = 능선 안장점(saddle), 다리 = 강 셀과 길의 교차 [추정: 출처 미확인]
  ④ 바이옴 색·텍스처 = 고도 × 습도 Whittaker 조회
```

지역 4~5개 나누기: Voronoi 또는 Poisson 영역으로 지역 씨앗을 나누고, 지역별 바이옴을 지정한다 [추정: 출처 미확인]. 지역 사이 경계는 가장자리 감쇠로 처리한다 [추정].

---

## 7. Afterlife 적용 추천 조합

| 항목 | 선택 | 근거 |
|---|---|---|
| 높이 | fBm 5~6옥타브(가중치 1/0.5/0.25 류 정규화) + 1단계 domain warp, 산맥만 ridged 혼합 | warp 1단계 fBm 3회 [읽음: iquilezles]. 가중치 정규화 [읽음: terrain-from-noise]. ridged [검색만] |
| 섬·경계 | 지역별 중심 거리 감쇠 + 노이즈(terrain-from-noise 식), 가장자리 smootherstep | 식 [읽음: terrain-from-noise], 감쇠 곡선 [읽음: Roblox] |
| 해변 | 팽창 + Gaussian blur, 강제 하강 단계 제거 | [읽음: Godot] |
| 강 | D8 + Priority-Flood + epsilon + 누적 임계값 | [읽음: Barnes README, Landlab]. 폭 공식 [검색만 + 추정] |
| 침식 | 생략 (1차), 2차에 단순 침식 | 침식 식 [검색만]. 비용 판단 [추정] |
| 바이옴 | 고도 온도 + 습도 + Whittaker 격자 | 격자 [읽음: terrain-from-noise]. 물 거리 습도 [읽음 이전 세션: polygon-map] |
| 위도 | 지역별 기온 오프셋 상수 (sin 항은 참고) | sin 식 [읽음], 상수 대체 [추정] |
| 고개 | 능선 안장점 탐지 (ridged 높이장에서 두 방향 최고점 사이 최저점) | [추정: 출처 미확인] |
| 다리 | 강 셀 중 좌우 경사가 낮고 폭이 좁은 구간 | [추정: 출처 미확인] |
| 물 셰이더 | 수심 = 수면 − 지형 높이, Beer–Lambert 색 혼합, 해안 띠 거품 | [읽음: gitee, three.js 포럼]. 굴절 패스 없이 지형 높이로 수심을 구하는 것은 [추정] |

**대안 1 (구조 우선):** 강을 발원지 + 하류 추적으로 설계하고 높이를 맞춘다 (방법 A + 수동 조정). 고개·다리 위치를 고정하기 쉽지만 지형 자동성이 떨어짐 [추정].

**대안 2 (정밀):** D-infinity 흐름 + 채우기 + 누적 (방법 D). 계곡 방향이 더 자연스럽지만 구현·튜닝 비용이 큼 [추정].

---

## 8. three.js 구현 메모

| 항목 | 권장 | 근거 |
|---|---|---|
| 그리드 크기 | 지역당 257×257 (정점 66,049개) 이하. 픽셀 3D 목적이면 128×128 ~ 256×256이면 충분 | Priority-Flood 복잡도 O(n lg n) [읽음: arXiv 초록]. 실측 필요 [추정] |
| 강 표현 | 침하(carve) + 지역별 물 높이 평면. 폭 변화가 큰 구간만 리본 메시 보조 | 침하 방식 [추정]. 리본 장점 [추정] |
| 웹 워커 | 지역 생성 시간이 프레임 예산(약 16ms)을 넘으면 워커 사용 | 로딩 중 멈춤 방지 [추정] |
| 물 셰이더 | 수심 기반 색: Beer–Lambert 흡수, 얕은 물 밝은 청록 → 깊은 물 진한 청색. 거품은 수심 임계 근처 띠 + 파도 경계 노이즈 | [읽음: gitee WaterThreeJS]. gitee는 굴절 패스(바닥 렌더)를 쓰므로 비용이 큼 → 우리는 지형 높이 기반 수심을 쓰는 것이 저렴할 것으로 [추정] |
| 해안 거품 깊이 텍스처 | DepthTexture에 장애물(지형)만 렌더, 메인 패스에서 비교. 카메라 방향 한계 있음 → 지형 높이 기반 수심 대안 | [읽음: three.js 포럼 (DepthTexture 구성, 카메라 한계, 피드백 루프 경고)]. 파트 2 거품 기법 원문은 [검색만] (tutsplus 파트 1만 읽음) |

---

## 9. 출처 목록

| # | 제목 | URL | 확인한 내용 | 상태 |
|---|---|---|---|---|
| 1 | Inigo Quilez, Domain Warping | https://iquilezles.org/articles/warp | fbm(p+4q) 1단계, 2단계 공식, fBm 호출 수 | 읽음 |
| 2 | Inigo Quilez, fBm | https://iquilezles.org/articles/fbm | 옥타브 gain 0.5, lacunarity ~2, 2D 도메인 회전 | 읽음 |
| 3 | Red Blob Games, Polygon map generation | https://www.redblobgames.com/maps/polygon-map-generation/ | 바다/호수 분리, 물 거리 습도, Whittaker 격자 | 읽음 (이전 세션, 재검토 미실시) |
| 4 | Red Blob Games, Rivers | https://www.redblobgames.com/maps/rivers/ | 하류 흐름, 발원지 방식 | 읽음 (이전 세션) |
| 5 | Priority-Flood arXiv 1511.04463 | https://arxiv.org/abs/1511.04463 | 초록: 알고리즘 개요, 복잡도 (PDF는 바이너리 실패) | 읽음 (초록만) |
| 6 | Barnes2013-Depressions README | https://github.com/r-barnes/Barnes2013-Depressions | 변형 6종, DOI, 실행법 | 읽음 |
| 7 | Landlab Priority-Flood 튜토리얼 | https://landlab.readthedocs.io/en/latest/tutorials/flow_direction_and_accumulation/the_Flow_Director_Accumulator_PriorityFlood.html | D8 기본, D-inf 옵션, epsilon, 누적 | 읽음 |
| 8 | TauDEM D-infinity 문서 | https://hydrology.usu.edu/taudem/taudem5/help53/DInfinityFlowDirections.html | 접속 거부 (ECONNREFUSED) | 실패 (검색만) |
| 9 | Blender Musgrave 문서 (ko 2.92 / en 2.92) | https://docs.blender.org/manual/ko/2.92/render/shader_nodes/textures/musgrave.html | HTTP 403 | 실패 (검색만) |
| 10 | Red Blob Games, Terrain from noise / Mapgen4 | https://www.redblobgames.com/maps/terrain-from-noise/ , https://www.redblobgames.com/maps/mapgen4/ | terrain-from-noise: 섬 식, 옥타브 가중, 위도 식, Whittaker 조회, 독립 습도 노이즈 / mapgen4: 파이프라인 개요만 | 읽음 |
| 11 | Génevaux et al., ToG 2013 | https://www.cs.purdue.edu/homes/bbenes/papers/Genevaux13ToG.pdf | PDF 바이너리, 텍스트 추출 불가 | 실패 (검색만) |
| 12 | Cordonnier et al., CGF 2016 | https://www.cs.purdue.edu/homes/bbenes/papers/Cordonier16CGF.pdf | 본문 크기 제한 초과 | 실패 (검색만) |
| 13 | Eurographics CGF 2023 (stream power 해석해) | https://diglib7.eg.org/bitstream/handle/10.1111/cgf15033/v43i2_31_15033.pdf | HTTP 403 | 실패 (검색만) |
| 14 | CGI 2022 TR (Bremen) | https://cgvr.cs.uni-bremen.de/papers/cgi22/TR.pdf | PDF 바이너리, 목차만 확인 | 실패 (검색만) |
| 15 | arXiv 2210.14496 (타일 지형 침식) | https://arxiv.org/abs/2210.14496 | 초록: 그래프 기반 하천 침식, 협곡 | 읽음 (초록만) |
| 16 | Aeolus Ocean 논문 (arXiv 2307.06688) | https://arxiv.org/pdf/2307.06688 | PDF 바이너리, 텍스트 추출 불가 | 실패 (검색만) |
| 17 | Roblox DevForum falloff 필터 | https://devforum.roblox.com/t/help-with-procedural-generation-falloff-filter/1607541 | 감쇠 곡선, 적용 위치, 라벨 오류 | 읽음 |
| 18 | Godot 포럼, 점진적 해변 | https://forum.godotengine.org/t/gradual-beach-at-the-border-of-map/131262 | 팽창 + 블러, 반복 팽창, CPU 비용, 절벽 버그 | 읽음 |
| 19 | Sebastian Lague, Hydraulic erosion (itch.io) | https://sebastian.itch.io/hydraulic-erosion | 데모 설명만, 방법 미기재 | 읽음 (방법 없음) |
| 20 | gitee WaterThreeJS | https://gitee.com/theyn/WaterThreeJS | 굴절 패스 깊이 기반 수심, Beer–Lambert, 거품 에너지 4요소 | 읽음 |
| 21 | three.js 포럼 "Unlit water shader with foam" | https://discourse.threejs.org/t/unlit-water-shader-with-foam/11641 | DepthTexture 구성, 카메라 한계, 피드백 루프 경고 | 읽음 |
| 22 | Tutsplus toon water part 1 | https://code.tutsplus.com/creating-toon-water-for-the-web-part-1--cms-30447t | 깊이 테스트 기본만. 거품 기법은 파트 2 | 읽음 (부분) |
| 23 | Wikipedia "Stream power" | https://en.wikipedia.org/wiki/Stream_power | Ω = ρgQS (하천 에너지), 침식 법칙 없음 | 읽음 |
| 24 | Leopold & Maddock 1953, USGS PP 252 | https://pubs.usgs.gov/publication/pp252 | 다운스트림 폭 = a·Q^b, b ≈ 0.5 (검색 목록만) | 검색만 |
| 25 | Whipple & Tucker 1999 (2차 요약) | https://planetarygeoscience.uchicago.edu/doc/Whipple_and_Tucker_1999.pdf (검색 링크) | m/n, n = 1 또는 2/3 (원문 미열람) | 검색만 |

**요약:** 총 출처 25개 중 본문(또는 초록·README·포럼 글)을 읽은 것 16개(이 중 초록만 2, 방법 미기재·부분 3), 검색 결과만 확인한 것 9개(접속 실패·PDF 바이너리·크기 초과·403 포함). Beyer 논문은 찾지 못해 목록에서 제외했다. Wikipedia "Hydraulic geometry"는 404로 제외했다.
