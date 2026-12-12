// P27: P26 수치에 운명 나무 가지(N10 3.0.0) 값만 더한다.
import { P26 } from '../v26/content26.js';

export const P27 = {
  ...P26,
  rewindPerHop: 10, // 지금 노드에서 목표 노드까지 옮겨 가는 노드 한 칸마다 💠10 (N10 3.0.0)
  scenarioEteron: 110, // 장면판 시작 에테론
};
