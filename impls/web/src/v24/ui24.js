import { UI21 } from '../v21/ui21.js';
import { RES, JOBS, BUILD, LIGHT, DAY } from '../v21/content21.js';
import { MENU24, TRAITS, Z } from './content24.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const costChips = (c = {}) => Object.entries(c).filter(([, v]) => v).map(([k, v]) => `<span class="cc">${RES[k].icon}${v}</span>`).join('');
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// P24 화면: 병력 HUD · 깃발 정보 창(대장 생각) · 병영 · 소개
export class UI24 extends UI21 {
  constructor(g) {
    super(g);
    this.root.classList.add('v24');
  }

  onClick(e) {
    super.onClick(e);
    const a = e.target.closest('[data-a]');
    if (!a || a.closest('.modal-back')) return;
    const g = this.g;
    const act = a.dataset.a;
    if (act === 'fdel') { const f = g.selected?.ref; if (f && !f.manor) { g.army.removeFlag(f); g.addNews(`🗑 ${f.name}(을) 지웠다. 병력은 영주관으로.`, ''); } }
    if (act === 'ffocus') { const f = g.army.flags.find((o) => o.id === Number(a.dataset.id)); if (f) { g.focus(f.pos); g.select({ kind: 'flag', ref: f }); } }
    if (act === 'cfocus') { const c = g.people.list.find((o) => o.id === Number(a.dataset.id)) || g.army.downed.find((d) => d.c.id === Number(a.dataset.id))?.c; if (c) g.focus(c.pos); }
  }

  intro() {
    this.$('guide').innerHTML = '';
    if (this.g.botUsed) return;
    if (this.g.rise && this.g.rise.attempt > 1) return;
    const card = (icon, title, lines) => `<div class="ic20"><div class="ii">${icon}</div><div><b>${title}</b>${lines.map((l) => `<div class="il">${l}</div>`).join('')}</div></div>`;
    const m = this.openModal(`
      <h2>🚩 바깥 정리 · P24</h2>
      <div class="muted">마을을 키우고, 시민 중 병사를 깃발로 보내 늑대 굴을 무너뜨리세요. <b>👑 우두머리 굴</b>을 무너뜨리면 스테이지 클리어.</div>
      <div class="intro20">
        ${card('🖱', '오른쪽 클릭 = 메뉴', ['땅: 🔨 짓기 메뉴(🏠🚧🗼🛡)', '깃발: 🧭 명령 메뉴(🔍 정찰 · 🐺 굴 · 🗑)', '메뉴 밖 클릭 · Esc = 취소'])}
        ${card('🛡', '병영 → 병력 수', ['병영을 다 지으면 영주관에 🛡 깃발', '🛡 깃발을 <b>오른쪽으로 끌어</b> 전체 병력 수', '덜 급한 일꾼부터 병사가 됨(갑옷 5초)'])}
        ${card('🚩', '땅을 오른쪽으로 끌기 = 깃발', ['끈 거리 = 보낼 병사 수(동심원에 찰칵)', '깃발을 다시 끌면 수 다시 정하기(0 = 지움)', '깃발을 <b>왼쪽으로 끌면</b> 옮기기'])}
        ${card('⚔', '깃발 8m 규칙', ['8m 안 늑대 → 싸움 · 굴 → 친다', '8m 안 쓰러진 병사 → 영주관으로 업고 감', '8~16m: 체력 40% 아래면 물러남 · 16m 밖: 돌아옴'])}
        ${card('🧭', '무리 대장', ['2명부터 가장 오래된 병사가 대장(성격 🔥🐇🧊)', '정찰 · 굴 공격 명령을 맡고', '물러날지 스스로 정함(깃발 창에 이유)'])}
        ${card('🌫', '안개', ['처음엔 영주관 둘레만', '병사·깃발이 가는 길을 밝힌다', '본 굴은 세기와 "필요 약 N"이 보임'])}
        ${card('💔', '쓰러짐', [`${Z.downSec}초 안에 데려오지 못하면 죽음`, '죽으면 시민 −1, 90초 동안 새 시민 없음', '다친 병사는 영주관 곁에서만 낫는다'])}
        ${card('↺', '무너지면 강화하고 다시', ['✨ 에테론으로 강화(병력 가지 포함)', '같은 땅·같은 자리에서 처음부터', '밝힌 지도는 남음 · 굴은 그대로 다시 참'])}
        ${card('⌨', '조작', ['1~4 짓기 · M 지도 · F 배속 · Space 멈춤', 'Esc 취소 · 왼쪽 클릭 = 보기'])}
      </div>
      <div class="actions"><button class="btn primary" data-a="ok">시작</button></div>`);
    m.querySelector('[data-a="ok"]').addEventListener('click', () => this.closeModal());
  }

  placeGuide(type) {
    const G = this.$('guide');
    if (!type) { G.innerHTML = ''; G.classList.remove('on21'); return; }
    const d = BUILD[type];
    G.classList.add('on21');
    G.innerHTML = `<div class="gbox pg21"><b>${d.icon} ${d.name} 놓기</b><div class="pk">🖱 왼쪽 클릭으로 놓기 · ⇧ Shift+클릭 = 계속 놓기</div><div class="pk muted">🔵 놓을 수 있음 · 🔴 안 됨 (굴 ${Z.threatR}m 안 · 마을 영역에서 20m 넘게)</div><div class="pb21"><button class="btn small" data-a="pauto">🎲 마을이 고름 (Enter)</button><button class="btn small" data-a="pcancel">✕ 그만 (오른쪽 클릭 · Esc)</button></div></div>`;
  }

  renderHud() {
    const g = this.g;
    if (!g.started) { this.$('hud').innerHTML = ''; return; }
    const A = g.army;
    const s = g.people.summary();
    const tod = g.tod;
    const dark = tod >= LIGHT;
    const left = dark ? DAY - tod : LIGHT - tod;
    const P = g.people;
    const t = (icon, v, tip, cls = '') => `<div class="ht ${cls}" title="${tip}"><span>${icon}</span><b>${v}</b></div>`;
    const need = P.need;
    const lack = ['wood', 'stone'].filter((k) => need[k] > 0).map((k) => `${RES[k].icon}${Math.ceil(need[k])}`).join(' ');
    const raid = g.wild.wolves.filter((w) => w.state === 'raid').length;
    const dens = g.wild.dens.length;
    const known = g.wild.dens.filter((d) => g.fog.knownAt(d.pos)).length;
    const boss = g.wild.dens.find((d) => d.boss);
    const flags = A.flags.filter((f) => !f.manor);
    const armyRow = A.opened
      ? `<div class="army24"><b>🛡 병력 ${A.total()}${A.target !== A.total() ? `→${A.target}` : ''}</b><span>/ 최대 ${A.maxTotal()}</span><span>🏛 남음 ${A.poolCount()}</span><span>🚩 ${flags.length}곳 ${A.outCount()}명</span>${A.downed.length ? `<span class="bad">💔 ${A.downed.map((d) => `${esc(d.c.name)} ${Math.ceil(d.t)}초${d.carrier ? '🚑' : ''}`).join(' · ')}</span>` : ''}</div>`
      : `<div class="army24 muted">🛡 병영을 지으면 병력을 정할 수 있다 (🪵${BUILD.barracks.cost.wood} 🪨${BUILD.barracks.cost.stone})</div>`;
    this.$('hud').innerHTML = `
      <div class="hrow"><b>📅 ${g.day}일</b><span class="chip ${dark ? 'bad' : ''}" title="${dark ? '새벽까지' : '어둠까지'}">${dark ? '🌙' : '☀'} ${Math.ceil(left)}초</span><span class="chip" title="남은 굴(밝힌 굴)">🕳 ${dens}곳 (본 것 ${known})</span>${boss ? `<span class="chip" title="우두머리 굴을 무너뜨리면 스테이지 클리어">👑 ${g.fog.knownAt(boss.pos) ? '찾음' : '못 찾음'}</span>` : ''}${g.paused && !this.modal ? '<span class="chip bad">⏸</span>' : ''}</div>
      <div class="hgrid">
        ${t('🪵', Math.floor(g.stock.wood), '영주관 창고의 나무', 'wood')}
        ${t('🪨', Math.floor(g.stock.stone), '영주관 창고의 돌', 'stone')}
        ${t('👥', `${s.pop}<small>/${s.beds}🛏</small>`, '시민 / 잠자리(빈 잠자리가 있으면 새 시민이 온다)')}
        ${t('🏛', Math.ceil(g.manor.hp), `영주관 체력 /${g.manor.maxHp}`, g.manor.hp < g.manor.maxHp * 0.5 ? 'bad' : '')}
        ${t('🛡', s.jobs.soldier, '병사(갑옷 입는 중·쓰러짐 포함)')}
        ${t('🐺', g.wild.wolves.filter((w) => w.model.visible).length, `보이는 늑대 · 쳐들어오는 중 ${raid}`, raid ? 'bad' : '')}
        ${t('🚧', g.fence.segs.length ? `${g.fence.segs.filter((q) => q.built && q.hp > 0).length}/${g.fence.segs.length}` : '-', '울타리 칸(서 있는/전체)')}
        ${t('🗼', g.count('tower'), '망루')}
      </div>
      <div class="jobs21" title="일 나누기: 큐에 모자란 재료를 보고 다시 나눈다. 병사는 빠진다">${['wood', 'stone', 'build', 'soldier'].map((k) => `<span class="jb"><i>${JOBS[k].icon}</i>${JOBS[k].name} <b>${s.jobs[k]}</b></span>`).join('')}</div>
      ${armyRow}
      ${g.fenceStale() ? `<div class="hst">🏠 마을 영역이 바뀜(${g.fenceStale()}곳) → 🚧 다시 누르면 새 둘레로</div>` : ''}
      ${g.rise ? g.rise.hudHtml() : ''}
      <div class="hst ${lack ? '' : 'muted'}">${lack ? `⚠ 큐에 모자람 ${lack} → 캐러 감` : '✔ 모자란 재료 없음 · 남는 손은 쌓아 둠'}</div>`;
  }

  renderBar(force = false) {
    const g = this.g;
    const B = this.$('bar');
    if (!g.started) { B.innerHTML = ''; return; }
    const key = `${g.placing}|${g.queue.map((q) => q.type).join(',')}|${g.buildings.map((b) => b.type + b.ruined).join(',')}|${Math.floor(g.stock.wood / 5)}|${Math.floor(g.stock.stone / 5)}`;
    if (!force && key === this.barKey) return;
    this.barKey = key;
    const items = MENU24.map((t, i) => {
      const d = BUILD[t];
      const n = g.buildings.filter((b) => b.type === t && b.done && !b.ruined).length;
      const inQ = g.queue.filter((q) => q.type === t).length;
      const lock = (d.unique && (g.buildings.some((b) => b.type === t) || inQ)) || (t === 'fence' && inQ);
      const cost = t === 'fence' ? '<span class="cc">🪵1/칸</span>' : costChips(g.costOf(t));
      return `<button class="bb ${lock ? 'lock' : ''} ${g.placing === t ? 'on' : ''}" data-a="build" data-t="${t}" title="${esc(d.desc)}"><span class="hk">${i + 1}</span><span class="bi">${d.icon}</span><span class="bn">${d.name}${n ? ` <small>×${n}</small>` : ''}${inQ ? ` <small class="q">📋${inQ}</small>` : ''}</span><span class="bc">${cost}</span></button>`;
    }).join('');
    B.innerHTML = `<div class="bt">🖱 땅을 오른쪽 클릭 = 짓기 메뉴 · 오른쪽으로 끌기 = 🚩 깃발</div><div class="bbs">${items}</div>`;
  }

  renderSelection() {
    const g = this.g;
    const s = g.selected;
    if (s?.kind === 'flag') {
      if (!g.army.flags.includes(s.ref)) { g.select(null); return; }
      const S = this.$('sel');
      S.style.display = 'block';
      S.innerHTML = `<button class="x" data-a="x">✕</button>${this.flagPanel(s.ref)}`;
      return;
    }
    if (s?.kind === 'den') {
      const S = this.$('sel');
      S.style.display = 'block';
      const d = s.ref;
      const I = g.army.denInfo(d);
      S.innerHTML = `<button class="x" data-a="x">✕</button><h3>${d.boss ? '👑' : '🕳'} ${esc(d.name)}</h3><div>${this.bar(d.hp, d.maxHp, '#e0605a')} ${Math.ceil(d.hp)}/${d.maxHp}</div>
        <div class="mt">🐺 ×${I.n}${I.e ? ` · 엘리트 ${I.e}` : ''} · 필요 약 <b>${I.need}</b>명</div>
        <div class="muted mt">${d.boss ? '무너뜨리면 스테이지 클리어. ' : ''}둘레 ${Z.threatR}m에는 집을 지을 수 없다. 깃발을 8m 안으로 옮기거나, 깃발 명령 메뉴에서 이 굴을 고르면 친다. 무너뜨리면 남은 늑대가 마을로 달려든다.</div>`;
      return;
    }
    super.renderSelection();
  }

  memberState(c, f) {
    if (c.armorT > 0) return `🛡 갑옷 ${c.toSoldier ? '입는' : '벗는'} 중 ${Math.ceil(c.armorT)}초`;
    if (c.restT > 0) return `🛏 쉼 ${Math.ceil(c.restT)}초`;
    if (c.carrying) return `🚑 ${esc(c.carrying.c.name)} 업고 영주관으로`;
    if (c.goingTo) return `🚑 ${esc(c.goingTo.c.name)}에게 가는 중`;
    if (c.target) return c.target.den ? `⚔ ${c.target.elite ? '엘리트 늑대' : '늑대'}와 싸움` : `💥 ${esc(c.target.name)} 치는 중`;
    const home = f.manor ? this.g.manor.pos : f.pos;
    if (f.order) return f.leaderNow === c ? (f.order.kind === 'scout' ? '🔍 앞장서 정찰' : `⚔ ${esc(f.order.den.name)}(으)로 앞장`) : '🚶 대장을 따라감';
    return dist(c.pos, home) > (f.manor ? 7 : 4.5) ? '🚶 깃발로 가는 중' : f.manor ? (dist(c.pos, home) < 9 && c.hp < c.maxHp ? '✚ 영주관 곁에서 낫는 중' : '🏛 영주관에서 대기') : '🚩 깃발에서 지킴';
  }

  flagPanel(f) {
    const g = this.g;
    const A = g.army;
    const mem = A.members(f);
    const L = A.leaderOf(f);
    const T = L ? TRAITS[L.trait] : null;
    let html = `<h3>${f.manor ? '🛡 영주관 깃발' : `🚩 ${esc(f.name)}`} <span class="muted small">${mem.length}명</span></h3>`;
    if (f.manor) {
      html += `<div class="mt">전체 병력 <b>${A.total()}</b>${A.target !== A.total() ? ` → ${A.target}` : ''} / 최대 ${A.maxTotal()} (시민 ${A.citizens()} − 1)</div>`;
      html += `<div>🏛 남음 ${A.poolCount()} · 🚩 나감 ${A.outCount()} · 💔 쓰러짐 ${A.downed.length}</div>`;
      html += '<div class="muted mt">오른쪽으로 끌어 전체 병력 수 · 나간 병사보다 적게는 못 줄임 · 다친 병사는 여기서만 낫는다 · 마을 영역(+15m)의 늑대와 싸운다</div>';
      const fl = A.flags.filter((o) => !o.manor);
      if (fl.length) html += `<div class="mt">${fl.map((o) => `<span class="chip ff24" data-a="ffocus" data-id="${o.id}">🚩${A.members(o).length} ${esc(o.name)}${o.order ? (o.order.kind === 'scout' ? ' 🔍' : ' ⚔') : ''}${o.fighting ? ' ‼' : ''}</span>`).join('')}</div>`;
    } else {
      const st = f.order ? (f.order.kind === 'scout' ? `🔍 둘레 ${Z.scoutR}m 정찰 중` : `⚔ ${esc(f.order.den.name)} 치러 가는 중(가는 길의 적과도 싸움)`) : f.returning ? '↩ 깃발로 돌아오는 중' : '🚩 집결 · 8m 안을 지킴';
      html += `<div class="mt">👉 ${st}${f.fighting ? ' <span class="bad">⚔ 싸우는 중</span>' : ''}</div>`;
      html += L ? `<div class="mt">🧭 대장 <b>${T.icon} ${esc(L.name)}</b> <span class="muted small">${T.name}${T.retreat > 0 ? ' · 일찍 물러남' : T.retreat < 0 ? ' · 늦게 물러남' : ''}</span></div>` : '<div class="mt muted">대장 없음(병사 2명부터) · 🔍 정찰만 할 수 있다</div>';
      // 8m 안
      const C = f.order && f.leaderNow ? f.leaderNow.pos : f.pos;
      const wolves = g.wild.wolves.filter((w) => w.model.visible && dist(w.pos, C) <= Z.fight).length;
      const den = g.wild.dens.find((d) => g.fog.knownAt(d.pos) && dist(d.pos, C) <= Z.fight + 2.5);
      const down = A.downed.filter((d) => dist(d.c.pos, C) <= Z.fight).length;
      html += `<div class="mt z24"><span>⚔ 8m 안:</span> ${wolves ? `🐺${wolves}` : ''} ${den ? `💥${esc(den.name)}` : ''} ${down ? `💔${down}` : ''} ${!wolves && !den && !down ? '<span class="muted">없음</span>' : ''}</div>`;
    }
    // 대장 생각
    if (f.think) {
      const th = f.think;
      const max = Math.max(1, ...th.cands.map((c) => c.score));
      html += `<div class="think24"><div class="tt">🧭 ${esc(th.who.name)}의 판단</div>${th.cands.map((c) => `<div class="tc ${c.id === th.pick ? 'pick' : ''}"><div class="tl"><b>${c.id === th.pick ? '▶ ' : ''}${esc(c.label)}</b><span>${Math.round(c.score)}</span></div><div class="pb"><i style="width:${Math.max(0, Math.round((c.score / max) * 100))}%"></i></div><div class="tp">${c.parts.map((p) => `<span class="${p.v >= 0 ? 'up' : 'dn'}">${esc(p.t)} ${p.v >= 0 ? '+' : ''}${p.v}</span>`).join('')}</div></div>`).join('')}</div>`;
    }
    // 병사
    const downs = A.downed.filter((d) => d.c.flag === f);
    html += `<div class="mem24">${mem.map((c) => `<div class="m" data-a="cfocus" data-id="${c.id}"><span class="nm">${L === c ? '🧭' : '🛡'} ${esc(c.name)}</span>${this.bar(c.hp, c.maxHp, c.hp < c.maxHp * Z.leaveHp ? '#e0605a' : '#7ad07a')}<span class="st">${this.memberState(c, f)}</span></div>`).join('')}${downs.map((d) => `<div class="m down" data-a="cfocus" data-id="${d.c.id}"><span class="nm">💔 ${esc(d.c.name)}</span><span class="st">${d.carrier ? `🚑 ${esc(d.carrier.name)}(이) 업고 감` : `쓰러짐 · ${Math.ceil(d.t)}초 남음`}</span></div>`).join('')}${!mem.length && !downs.length ? '<div class="muted">아직 아무도 없다</div>' : ''}</div>`;
    if (!f.manor) html += `<div class="muted small mt">🖱 오른쪽 클릭 = 명령 · 오른쪽 끌기 = 수 다시 정하기(0 = 지움) · 왼쪽 끌기 = 옮기기</div><button class="btn small" data-a="fdel">🗑 깃발 지우기</button>`;
    return html;
  }

  doing(c) {
    if (c.job === 'soldier' || c.armorT > 0) { const f = c.flag; return f ? `${this.memberState(c, f)} · ${f.manor ? '영주관 깃발' : esc(f.name)}` : '🛡'; }
    return super.doing(c);
  }

  buildingPanel(b) {
    let html = super.buildingPanel(b);
    const g = this.g;
    if (b.type === 'barracks' && b.done && !b.ruined) html += `<div class="mt">🛡 병력 ${g.army.total()} / 최대 ${g.army.maxTotal()} · 영주관의 🛡 깃발을 오른쪽으로 끌어 정한다</div>`;
    return html;
  }

  updateBubbles() {
    super.updateBubbles();
    const g = this.g;
    if (!g.started) return;
    // 병사 머리 위: 대장 🧭, 피 🩸 / 쓰러진 병사: 💔 남은 초
    const B = this.$('bubbles');
    this.sb ||= new Map();
    const seen = new Set();
    const put = (e, text, cls) => {
      seen.add(e);
      let el = this.sb.get(e);
      if (!el) { el = document.createElement('div'); el.className = 'sb24'; B.appendChild(el); this.sb.set(e, el); }
      this.v.set(e.pos.x, (g.hAt(e.pos.x, e.pos.z) + 1.6) * (1 - (g.mapArt?.k ?? 0)), e.pos.z);
      const p = g.world.project(this.v);
      el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      el.style.display = p.visible && !this.flashes.has(e) ? '' : 'none';
      if (el.textContent !== text) el.textContent = text;
      el.className = `sb24 ${cls}`;
    };
    for (const f of g.army.flags) {
      const L = g.army.leaderOf(f);
      if (L) put(L, `🧭${TRAITS[L.trait].icon}${L.hp < L.maxHp * Z.leaveHp ? '🩸' : ''}`, 'lead');
    }
    for (const c of g.people.list) if (c.job === 'soldier' && !seen.has(c) && c.hp < c.maxHp * Z.leaveHp) put(c, '🩸', '');
    for (const d of g.army.downed) put(d.c, d.carrier ? '🚑' : `💔${Math.ceil(d.t)}`, d.t < 20 ? 'bad' : 'down');
    for (const [e, el] of this.sb) if (!seen.has(e)) { el.remove(); this.sb.delete(e); }
  }

  extraRows(s) {
    const a = s.army || {};
    return [
      ['병력: 정한 횟수 · 병사가 된 · 일꾼으로 돌아간', `${a.totalSets} · ${a.converted} · ${a.released}`],
      ['깃발: 세움 · 옮김 · 다시 정함 · 지움', `${a.flagsMade} · ${a.flagsMoved} · ${a.recounts} · ${a.flagsRemoved}`],
      ['명령: 정찰 · 굴 · 대장이 물러남', `${a.orders?.scout} · ${a.orders?.den} · ${a.retreats}`],
      ['쓰러짐 · 구함 · 죽음', `${a.downs} · ${a.rescued} · ${a.deaths}`],
      ['무너뜨린 굴 · 남은 굴 · 밝힌 땅', `${a.densDown} · ${s.densLeft} · ${s.fogKnown}%`],
      ['메뉴: 짓기 · 깃발', `${s.buildMenus || 0} · ${s.flagMenus || 0}`],
    ];
  }

  summary() {
    const g = this.g;
    const s = super.summary();
    const F = g.fog;
    const known = F ? Math.round((F.known.reduce((a, v) => a + v, 0) / F.known.length) * 100) : 0;
    const flagMenus = g.log.filter((e) => e.type === 'menuFlag').length;
    return { ...s, army: g.army.summary(), densLeft: g.wild.dens.length, bossLeft: g.wild.dens.some((d) => d.boss), fogKnown: known, buildMenus: g.stats.buildMenus || 0, flagMenus };
  }
}
