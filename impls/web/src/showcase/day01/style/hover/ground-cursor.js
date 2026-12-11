// [H5] 지면 커서 판정(Day01PointerInput.Tick).
//   커서 광선이 맞은 면이 아래 셋을 모두 만족할 때만 "지면 커서"로 본다. 아니면 지면 반응(H0 자국·H4 흙먼지)은 꺼진다.
//     1) 칠 수 있는 대상(나무·바위)이 아니다
//     2) 지형 타일이다(원본: 이름이 Tile_ 또는 OceanBlocks_HalfHeight) — 집·유적·자갈 같은 장식 위는 제외
//     3) 위를 향한 면이다(월드 법선 y > .35) — 타일 옆면 제외
//   움직임: 이번 프레임에 마우스가 움직였나(원본 mouse.delta). 흙먼지·풀 스침은 움직일 때만 난다.
//   풀 스침(BrushingGrass): 지면 커서가 움직이는 중이고, 그 점이 풀 잎 반경 안(E4 hasGrassAt)일 때. A2 풀 소리가 쓴다.
export const GROUND_MIN_NORMAL_Y = 0.35;

export class GroundCursor {
  // isGround(object): 지형 타일인가(대상 제외는 여기서 함께 본다)
  // hasGrassAt(point): 그 점에 풀 잎이 있나(없으면 풀 스침은 늘 false)
  // sampleColor(hit): 맞은 자리 선형 색(X6). 없으면 groundColor()는 null
  constructor({ isGround, hasGrassAt = null, sampleColor = null }) {
    this.isGround = isGround; this.hasGrassAt = hasGrassAt; this.sampleColor = sampleColor;
    this.moved = false; this.reset();
  }
  // 포인터가 실제로 움직였을 때 부른다(pointermove에서 좌표가 바뀐 경우)
  markMoved() { this.moved = true; }
  // hit: three Raycaster 교차 결과(없으면 null). forceMoving: 흉내 커서 등 이벤트 없이 움직이는 경우
  update(hit, forceMoving = false) {
    this.moving = this.moved || forceMoving; this.moved = false;
    const normalY = hit ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y : 0;
    const ok = !!hit && this.isGround(hit.object) && normalY > GROUND_MIN_NORMAL_Y;
    this.hit = ok ? hit : null;
    this.point = ok ? hit.point : null;
    this.brushingGrass = ok && this.moving && !!this.hasGrassAt?.(hit.point);
    return this.point;
  }
  // 지면 커서 아래 색(선형 rgb) — H4 흙먼지 색에 쓴다
  groundColor() { return this.hit && this.sampleColor ? this.sampleColor(this.hit) : null; }
  reset() { this.hit = null; this.point = null; this.moving = false; this.brushingGrass = false; }
}

// 흙먼지에 넘길 색 함수(지면 커서가 없으면 null → 원본 색)
export const groundColorFn = (cursor) => (cursor.hit ? () => cursor.groundColor() : null);
