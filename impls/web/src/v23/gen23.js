// P23(101번): 던전 한 층 만들기. 칸 격자 위에 방을 흩고, 가까운 방끼리 잇고(최소 신장 트리) 고리를 몇 개 더해 갈림길을 만든다.
// 칸: 0 벽 · 1 방 · 2 통로. room[i]: 그 칸이 속한 방 번호(통로·벽은 -1)
export const W = 60;
export const H = 42;

export const idx = (x, y) => y * W + x;
export const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

// 작은 최소 힙(통로 길 찾기용)
class Heap {
  constructor() { this.a = []; }
  push(k, v) {
    const a = this.a; a.push([k, v]);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

// opt: { rooms: 방 수, depth: 층(0부터), last: 마지막 층인가 }
export function genFloor(rnd, opt) {
  const R = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const tiles = new Uint8Array(W * H);
  const room = new Int16Array(W * H).fill(-1);
  const rooms = [];
  for (let tries = 0; tries < 900 && rooms.length < opt.rooms; tries++) {
    const w = R(5, 9), h = R(4, 7);
    const x = R(2, W - w - 2), y = R(2, H - h - 2);
    if (rooms.some((o) => x < o.x + o.w + 3 && o.x < x + w + 3 && y < o.y + o.h + 3 && o.y < y + h + 3)) continue;
    rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1), deg: 0, id: rooms.length });
  }
  rooms.forEach((r) => {
    for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) { tiles[idx(xx, yy)] = 1; room[idx(xx, yy)] = r.id; }
  });
  // 최소 신장 트리(Prim)
  const n = rooms.length;
  const d2 = (a, b) => (a.cx - b.cx) ** 2 + (a.cy - b.cy) ** 2;
  const inT = new Set([0]);
  const edges = [];
  while (inT.size < n) {
    let best = null;
    for (const a of inT) for (let b = 0; b < n; b++) if (!inT.has(b)) {
      const d = d2(rooms[a], rooms[b]);
      if (!best || d < best[2]) best = [a, b, d];
    }
    inT.add(best[1]);
    edges.push([best[0], best[1]]);
  }
  // 고리: 가까운데 아직 안 이어진 방 쌍 몇 개
  const has = (a, b) => edges.some(([p, q]) => (p === a && q === b) || (p === b && q === a));
  const pairs = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (!has(a, b)) pairs.push([a, b, d2(rooms[a], rooms[b])]);
  pairs.sort((p, q) => p[2] - q[2]);
  let loops = Math.round(n * 0.25);
  for (const p of pairs) { if (loops <= 0) break; if (p[2] < 26 * 26 && rnd() < 0.6) { edges.push([p[0], p[1]]); loops--; } }
  // 통로 새기기: 다른 방은 못 지나가고, 다른 방 바로 옆은 비싸게(문이 넓어지지 않게), 이미 있는 통로는 싸게
  const nearRoom = (x, y, a, b) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!inb(x + dx, y + dy)) continue;
      const r = room[idx(x + dx, y + dy)];
      if (r >= 0 && r !== a && r !== b) return true;
    }
    return false;
  };
  for (const [a, b] of edges) {
    const A = rooms[a], B = rooms[b];
    const s = idx(A.cx, A.cy), t = idx(B.cx, B.cy);
    const dist = new Float64Array(W * H).fill(Infinity); // Float32면 반올림 때문에 꺼낸 값이 더 커 보여 건너뛴다
    const prev = new Int32Array(W * H).fill(-1);
    const dir = new Int8Array(W * H).fill(-1);
    const hp = new Heap();
    dist[s] = 0; hp.push(0, s);
    while (hp.size) {
      const [d, i] = hp.pop();
      if (d > dist[i]) continue;
      if (i === t) break;
      const x = i % W, y = (i / W) | 0;
      const D = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (let k = 0; k < 4; k++) {
        const nx = x + D[k][0], ny = y + D[k][1];
        if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= H - 1) continue;
        const j = idx(nx, ny);
        const r = room[j];
        if (r >= 0 && r !== a && r !== b) continue;
        let c = r >= 0 ? 0.3 : tiles[j] === 2 ? 0.6 : 1.4;
        if (r < 0 && nearRoom(nx, ny, a, b)) c += 6;
        if (dir[i] >= 0 && dir[i] !== k) c += 0.8; // 꺾임을 줄여 곧은 통로
        if (d + c < dist[j]) { dist[j] = d + c; prev[j] = i; dir[j] = k; hp.push(d + c, j); }
      }
    }
    for (let i = t; i >= 0 && i !== s; i = prev[i]) if (tiles[i] === 0) tiles[i] = 2;
    A.deg++; B.deg++;
  }
  // 들어오는 방: 왼쪽 끝 방. 거기서 가장 먼 방이 계단(마지막 층은 보스) 방
  const entryRoom = rooms.reduce((m, r) => (r.cx < m.cx ? r : m), rooms[0]);
  const entry = { x: entryRoom.cx, y: entryRoom.cy };
  const dist = bfs(tiles, idx(entry.x, entry.y));
  const rd = (r) => dist[idx(r.cx, r.cy)];
  const goalRoom = rooms.reduce((m, r) => (rd(r) > rd(m) ? r : m), rooms[0]);
  const maxD = rd(goalRoom);

  // 구조물
  const features = [];
  const used = new Set();
  const spot = (r, center) => {
    for (let k = 0; k < 40; k++) {
      const x = center && k === 0 ? r.cx : R(r.x + 1, r.x + r.w - 2);
      const y = center && k === 0 ? r.cy : R(r.y + 1, r.y + r.h - 2);
      if (!used.has(idx(x, y))) { used.add(idx(x, y)); return { x, y }; }
    }
    return { x: r.cx, y: r.cy };
  };
  used.add(idx(entry.x, entry.y));
  if (opt.depth > 0) features.push({ type: 'up', ...entry, room: entryRoom.id });
  else features.push({ type: 'exit', ...entry, room: entryRoom.id });
  const g0 = spot(goalRoom, true);
  if (!opt.last) features.push({ type: 'stairs', ...g0, room: goalRoom.id });
  else features.push({ type: 'altar', ...g0, room: goalRoom.id });
  const free = rooms.filter((r) => r !== entryRoom && r !== goalRoom);
  const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  // 쉼터: 중간쯤 거리
  const mid = shuffle(free.filter((r) => rd(r) > maxD * 0.3 && rd(r) < maxD * 0.75));
  const restRoom = mid[0] || null;
  if (restRoom) features.push({ type: 'rest', ...spot(restRoom, true), room: restRoom.id });
  // 상자: 막다른 방·먼 방을 먼저
  const chestRooms = [...free].filter((r) => r !== restRoom).sort((p, q) => (q.deg === 1 ? 30 : 0) + rd(q) * 0.5 + rnd() * 20 - ((p.deg === 1 ? 30 : 0) + rd(p) * 0.5 + rnd() * 20));
  const nChest = R(3, 4);
  for (let k = 0; k < nChest && k < chestRooms.length; k++) {
    const r = chestRooms[k];
    features.push({ type: 'chest', ...spot(r), room: r.id, mimic: opt.depth > 0 && rnd() < 0.15, rich: rd(r) / maxD });
  }
  // 성소 1~2(저주 30%)
  const shrineRooms = shuffle(free.filter((r) => r !== restRoom));
  const nShrine = R(1, 2);
  const KINDS = ['might', 'ward', 'mend'];
  for (let k = 0; k < nShrine && k < shrineRooms.length; k++) {
    const r = shrineRooms[k];
    features.push({ type: 'shrine', ...spot(r), room: r.id, kind: KINDS[Math.floor(rnd() * 3)], cursed: rnd() < 0.3 });
  }
  // 함정: 통로 칸(방 옆은 빼고), 입구에서 조금 떨어진 곳
  const corr = [];
  for (let i = 0; i < W * H; i++) if (tiles[i] === 2 && dist[i] > 8) {
    const x = i % W, y = (i / W) | 0;
    let nearR = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (room[idx(x + dx, y + dy)] >= 0) nearR = true;
    if (!nearR) corr.push({ x, y });
  }
  shuffle(corr);
  const nTrap = R(3, 5);
  const traps = [];
  for (const c of corr) {
    if (traps.length >= nTrap) break;
    if (traps.some((t) => Math.abs(t.x - c.x) + Math.abs(t.y - c.y) < 6)) continue;
    traps.push(c);
    features.push({ type: 'trap', ...c, room: -1 });
  }

  // 마물: 들어오는 방·쉼터 빼고. 깊을수록 많고 강하다
  const monsters = [];
  const put = (kind, r) => { const p = spot(r); monsters.push({ kind, x: p.x + 0.5, y: p.y + 0.5, room: r.id }); };
  for (const r of free) {
    if (r === restRoom) continue;
    const far = rd(r) / maxD;
    const cnt = R(0, 2) + (far > 0.5 ? 1 : 0) + opt.depth;
    for (let k = 0; k < cnt; k++) {
      const roll = rnd();
      put(opt.depth > 0 && roll < 0.3 ? 'orc' : roll < 0.65 ? 'goblin' : 'gArcher', r);
    }
  }
  if (!opt.last) { put('troll', goalRoom); put('goblin', goalRoom); put('gArcher', goalRoom); } else { put('king', goalRoom); put('orc', goalRoom); put('goblin', goalRoom); }
  return { tiles, room, rooms, entry, entryRoom: entryRoom.id, goalRoom: goalRoom.id, features, monsters, dist };
}

// 칸 거리(4방향). pass(i)가 있으면 그 칸만 지난다
export function bfs(tiles, s, pass) {
  const d = new Int16Array(W * H).fill(-1);
  const q = new Int32Array(W * H);
  let h = 0, t = 0;
  d[s] = 0; q[t++] = s;
  while (h < t) {
    const i = q[h++];
    const x = i % W, y = (i / W) | 0;
    const nb = [x + 1 < W ? i + 1 : -1, x > 0 ? i - 1 : -1, y + 1 < H ? i + W : -1, y > 0 ? i - W : -1];
    for (const j of nb) {
      if (j < 0 || d[j] >= 0 || !tiles[j]) continue;
      if (pass && !pass(j)) continue;
      d[j] = d[i] + 1; q[t++] = j;
    }
  }
  return d;
}

// s에서 t까지 칸 경로(4방향, s 빼고 t 포함). 없으면 null
export function pathTo(tiles, s, t, pass) {
  if (s === t) return [];
  const prev = new Int32Array(W * H).fill(-1);
  const seen = new Uint8Array(W * H);
  const q = new Int32Array(W * H);
  let h = 0, e = 0;
  seen[s] = 1; q[e++] = s;
  while (h < e) {
    const i = q[h++];
    if (i === t) break;
    const x = i % W, y = (i / W) | 0;
    const nb = [x + 1 < W ? i + 1 : -1, x > 0 ? i - 1 : -1, y + 1 < H ? i + W : -1, y > 0 ? i - W : -1];
    for (const j of nb) {
      if (j < 0 || seen[j] || !tiles[j]) continue;
      if (pass && j !== t && !pass(j)) continue;
      seen[j] = 1; prev[j] = i; q[e++] = j;
    }
  }
  if (!seen[t]) return null;
  const out = [];
  for (let i = t; i !== s; i = prev[i]) out.push(i);
  return out.reverse();
}
