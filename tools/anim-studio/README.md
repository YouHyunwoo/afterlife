# Anim Studio — 휴머노이드 애니메이션 웹 편집기

리깅된 휴머노이드 모델에 애니메이션을 **만들고(AI·직접 키), 고치고, 다른 애니메이션을 옮겨 적용**한 뒤 Unity용 FBX로 내보내는 브라우저 도구다. 서버 없이 동작하고, 모델과 클립은 브라우저 IndexedDB에만 저장한다.

## 실행

```powershell
npm --prefix tools/anim-studio install
npm --prefix tools/anim-studio run dev
```

브라우저에서 <http://localhost:5180>을 연다.

## 화면

|화면|할 수 있는 일|
|---|---|
|모델 목록|내장 **기본 마네킹**과 가져온 모델(GLB·GLTF·FBX)을 카드로 본다. 끌어다 놓기로 추가, 카드 클릭으로 편집 화면을 연다. Humanoid 호환 여부를 배지로 표시한다.|
|편집 — 왼쪽|**뼈대** 트리(검색·접기, 키가 있는 뼈는 노란 점), **Humanoid 매핑**(Unity HumanBodyBones 22개 역할 연결 상태)|
|편집 — 가운데|3D 뷰. 메시·반투명·뼈대·바닥 표시 전환. 관절(점)을 클릭해 고르고 링을 돌리면 현재 프레임에 자동으로 키가 저장된다. 골반은 이동(W)도 가능.|
|편집 — 오른쪽|선택한 뼈의 로컬 회전(도) 직접 입력, 클립 이름·FPS·길이, 키 줄이기|
|편집 — 아래|타임라인. 눈금자 클릭/드래그로 이동, ◆ 드래그로 키 이동, 더블클릭으로 키 추가, `모든 키` 행은 그 프레임의 전체 키를 한 번에 옮긴다.|

단축키: `Space` 재생, `←/→` 한 프레임, `Shift+←/→` 이전/다음 키, `K` 선택 뼈 키, `Shift+K` 전체 자세 키, `Delete` 키 삭제, `Ctrl+Z`/`Ctrl+Shift+Z` 되돌리기/다시, `F` 카메라 맞춤.

## 애니메이션 추가(✨ 버튼)

|방식|엔진|비고|
|---|---|---|
|텍스트로 생성|**MoMask** (기본)|HF Space `MeYourHint/MoMask`, CPU, 계정 불필요. 영어 프롬프트, 약 10~60초, 최대 약 9.8초 동작. BVH를 받아 리타깃.|
|텍스트로 생성|**HY-Motion 1.0** (선택)|HF Space `tencent/HY-Motion-1.0`, ZeroGPU. 익명 할당량이 매우 작아 무료 HF 토큰 입력 권장. FBX를 받아 리타깃. **이 연동은 할당량 소진으로 끝까지 검증하지 못했다.**|
|영상으로 생성|**MediaPipe Pose Landmarker**|브라우저 안에서 실행(영상은 밖으로 보내지 않음). 3D 월드 랜드마크 → 리타깃. 루트 이동은 없음(제자리).|
|파일에서 가져오기|BVH·FBX·GLB·GLTF, 프로젝트 JSON|Mixamo 등 다른 캐릭터의 애니메이션을 Humanoid 매핑으로 리타깃. 같은 뼈대면 그대로 복사.|

리타깃은 뼈 **방향 맞추기** 방식이다. 원본을 공통 관절 위치(골반·척추·팔다리·머리)로 바꾸고, 대상 뼈를 부모부터 차례로 같은 방향을 향하게 돌린다. 휴식 자세가 T포즈·A포즈로 달라도 맞는다. 뼈 이름은 Mixamo·VRM·UE/Blender(`upperarm_l`)·SMPL(`L_Shoulder`) 규칙을 인식한다.

## Unity로 내보내기

|형식|용도|
|---|---|
|**FBX (권장)**|뼈대 + 클립별 애니메이션 테이크(ASCII FBX 7.4). Unity에서 Rig → **Humanoid**면 모든 휴머노이드 캐릭터에 재사용, **Generic**이면 같은 계층의 모델에 그대로 재생.|
|GLB|메시 포함 모델 + 애니메이션. Blender나 Unity glTFast에서 사용.|
|프로젝트 JSON|이 도구의 클립 원본 백업. 파일에서 가져오기로 복원.|

Unity 사용 순서: `.fbx`를 Assets에 넣기 → Inspector Rig 탭 Animation Type **Humanoid** → Apply → Animation 탭에서 Loop Time 확인 → Animator Controller에 클립 연결.

검증: Unity 6000.0.69f1 batchmode에서 내보낸 FBX가 유효한 Humanoid Avatar(22개 역할 자동 매핑)와 `humanMotion=True` 클립으로 임포트되는 것을 확인했다(2026-12-01).

## 조사한 무료 AI 모델(2026-12 기준)

|모델|입력→출력|웹 적용|판단|
|---|---|---|---|
|[MoMask](https://github.com/EricGuo5513/momask-codes) (CVPR 2024, MIT)|텍스트→BVH|[HF Space](https://huggingface.co/spaces/MeYourHint/MoMask) CPU·무료·CORS 허용|**기본 채택**|
|[HY-Motion 1.0](https://arxiv.org/abs/2512.23464) (Tencent, 2025-12)|텍스트→FBX|[HF Space](https://huggingface.co/spaces/tencent/HY-Motion-1.0) ZeroGPU, 토큰 필요|고품질 선택지로 연결(미검증)|
|[MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) (Apache-2.0)|영상→3D 관절|브라우저 WASM/GPU, 서버 불필요|**영상 입력 채택**|
|[MotionStreamer](https://github.com/zju3dv/MotionStreamer) (ICCV 2025)|텍스트→모션(BVH 변환 가능)|공개 웹 API 없음, 로컬 GPU 필요|보류|
|MotionGPT·MDM 계열|텍스트→모션|공개 Space가 대부분 멈춤/불안정|보류|
|[Kalidokit](https://github.com/yeemachine/kalidokit)|MediaPipe 결과→VRM 회전|유지보수 중단, Mixamo 리타깃 품질 낮음|직접 리타깃으로 대체|

## 검증 스크립트

`scripts/`의 Node 스크립트는 화면 없이 핵심 로직을 확인한다.

|스크립트|확인 내용|
|---|---|
|`mapping-check.mjs`|SMPL·VRM·UE·Mixamo 이름 규칙의 Humanoid 매핑|
|`retarget-check.mjs <bvh>`|BVH 원본과 리타깃 결과의 뼈 방향 일치|
|`reduce-check.mjs <bvh>`|키 줄이기 후 최대 각도 오차|
|`momask-check.mjs "<prompt>"`|MoMask Space 호출과 BVH 수신|
|`export-test.mjs <bvh> <outDir>`|마네킹에 리타깃 후 FBX 출력(Unity 검증용)|

## 한계

- 리타깃은 팔다리 비틀림(twist)과 손가락을 옮기지 않는다.
- 영상→모션은 카메라 고정·한 사람·전신이 보이는 영상에서 정확하다. 루트 이동은 만들지 않는다.
- MoMask Space는 공용 서버라 잠들어 있으면 첫 요청이 느리거나 실패할 수 있다.
- 모델 파일의 외부 텍스처(FBX 옆의 이미지)는 불러오지 않는다. 텍스처를 쓰려면 GLB로 가져온다.
