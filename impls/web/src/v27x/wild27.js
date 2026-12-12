import { Wild26 } from '../v26x/wild26.js';
import { LIGHT, DAY } from '../v21/content21.js';
import { S } from '../v26x/sound26.js';
import { NIGHT27, LAIR27, Z27, nightBudget } from './content27.js';

const DIR = ['동', '남동', '남', '남서', '서', '북서', '북', '북동'];
const dirName = (from, to) => DIR[((Math.round(Math.atan2(to.z - from.z, to.x - from.x) / (Math.PI / 4)) % 8) + 8) % 8];

// P27 적: 낮에는 길목 무리가 없다(짓고 캐는 시간, 소굴만 무리를 보냄). 밤에 그날 몫이 해 질 녘 + 네 번 나눠 온다.
// 새벽이면 남은 길목 적은 물러난다(그 상태로 마을을 저장).
export class Wild27 extends Wild26 {
  constructor(g) {
    super(g);
    this.lairNext = DAY * LAIR27.first;
    this.stat.retreated = 0;
  }

  // 적 체력 ×Z27.foeHp(망루 공격력도 함께 낮춤)
  spawnFoe(at, elite = false, state = 'raid', den = null) {
    const w = super.spawnFoe(at, elite, state, den);
    w.hp = w.maxHp = Math.max(1, Math.round(w.maxHp * Z27.foeHp));
    return w;
  }

  spawnBoss() {
    const w = super.spawnBoss();
    if (w) w.hp = w.maxHp = Math.round(w.maxHp * Z27.foeHp);
    return w;
  }

  // 낮은 늘 고요하다(HUD: "🕊 고요한 낮 · 밤까지 N초"). Wild25의 고요한 낮 알림은 update에서 막는다
  calm() {
    const g = this.g;
    return g.tod < LIGHT ? { kind: 'quiet', left: LIGHT - g.tod } : null;
  }

  darkEvery() { return ((DAY - LIGHT) * 0.85) / NIGHT27.chunks; }

  // 오늘 밤 전체 몫(보름달 ×1.5)
  budget() {
    const g = this.g;
    const ev = this.event();
    return nightBudget(g.day, this.st.k) * (ev?.kind === 'moon' ? 1.5 : 1);
  }

  // 밤 무리 예고(해 지기 20초 전 알림이 쓴다)
  packSize(night) {
    if (night) return Math.round(this.budget() * NIGHT27.dusk);
    return Math.max(1, Math.round(this.budget() * NIGHT27.chunk)) - 1;
  }

  sendPack(night, dark = false) {
    const g = this.g;
    if (!night && !dark) return; // 낮 길목 무리 없음
    const B = this.budget();
    const n = night ? Math.max(1, Math.round(B * NIGHT27.dusk)) : Math.max(1, Math.round(B * NIGHT27.chunk));
    const two = night && g.day >= NIGHT27.twoGatesFrom;
    const gates = two ? [Math.floor(g.rng() * 99), Math.floor(g.rng() * 99) + 1] : [Math.floor(g.rng() * 99)];
    const elites = night ? (g.day >= NIGHT27.eliteFrom ? Math.min(4, Math.floor((g.day - 1) / 2)) : 0) : g.day >= 4 && this.darkPacks++ % 2 === 1 ? 1 : 0;
    const where = [];
    for (let k = 0; k < gates.length; k++) {
      const at = this.gateAt(gates[k]);
      where.push(dirName(g.manor.pos, at));
      const m = Math.ceil(n / gates.length);
      for (let i = 0; i < m; i++) this.spawnFoe(at, false);
      const e = Math.ceil(elites / gates.length);
      for (let i = 0; i < e && k * e + i < elites; i++) this.spawnFoe(at, true);
    }
    this.stat.foesCame += n + elites;
    const st = this.st;
    const who = `${st.foe.icon}${st.foe.name} ${n}${elites ? ` · ${st.elite.icon}${st.elite.name} ${elites}` : ''}`;
    const ws = [...new Set(where)].join(' · ');
    if (night) {
      this.stat.nightPacks++;
      g.stats.raids++;
      g.addNews(`🌙 ${g.day}일째 밤: ${ws}쪽 길목에서 ${who}(이) 몰려온다.`, 'bad');
      g.ui?.alert?.(`🌙 ${who} · ${ws}쪽에서`);
      S.pack(true, g.sp ? g.sp(this.gateAt(gates[0])).p : 0);
    } else {
      this.stat.darkPacks++;
      g.addNews(`🌙 ${ws}쪽 길목에서 ${who}(이) 더 온다.`, 'bad');
      S.pack(false, g.sp ? g.sp(this.gateAt(gates[0])).p : 0);
    }
    g.logEvent('pack', { night, dark, n, elites, gates: where });
  }

  update(dt) {
    const g = this.g;
    if (g.tod < LIGHT) { this.packT = 1e9; this.calmKind = 'quiet'; } // 낮 길목 무리 끔 · 고요한 낮 알림 막음
    const ln = this.lairNext;
    super.update(dt);
    if (this.lairNext !== ln) this.lairNext = ln + DAY * LAIR27.every;
    if (this.dens.length >= LAIR27.max && this.lairNext <= g.t) this.lairNext = g.t + DAY;
  }

  // 새벽: 소굴에 딸리지 않은 습격 적(보스 빼고)은 물러난다
  retreat() {
    const g = this.g;
    let n = 0;
    for (const w of [...this.wolves]) {
      if (w.boss || w.state !== 'raid' || (w.den && !w.den.dead)) continue;
      g.scene.remove(w.model);
      this.wolves.splice(this.wolves.indexOf(w), 1);
      n++;
    }
    if (this.rises?.length) { for (const r of this.rises) g.scene.remove(r.bones); this.rises = []; }
    this.stat.retreated += n;
    return n;
  }

  // 저장한 소굴을 그 자리에 다시 세운다(알림 없이, 지킴이는 새로)
  restoreLair(sv) {
    const g = this.g;
    const model = this.lairModel();
    model.scale.setScalar(0.75);
    model.position.set(sv.x, g.hAt(sv.x, sv.z), sv.z);
    g.scene.add(model);
    for (const nd of [...g.nodes]) if (Math.hypot(nd.pos.x - sv.x, nd.pos.z - sv.z) < 3.5) g.removeNode(nd);
    const L = this.st.lair;
    const d = { id: sv.id, pos: { x: sv.x, z: sv.z }, model, name: `${L.name} ${sv.id}`, icon: L.icon, hp: sv.hp, maxHp: sv.maxHp, sendT: 20 + g.rng() * 10, lair: true, born: sv.born };
    this.dens.push(d);
    this.lairId = Math.max(this.lairId, sv.id);
    const guards = 2 + Math.floor(g.day / 3);
    for (let i = 0; i < guards; i++) this.spawnFoe(d.pos, false, 'roam', d);
    if (g.day >= 4) this.spawnFoe(d.pos, true, 'roam', d);
    return d;
  }
}
