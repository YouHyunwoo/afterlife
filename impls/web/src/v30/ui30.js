import { UI29 } from '../v29/ui29.js';
import { WEATHER, REGIONS } from './content30.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const kc = (k) => `<kbd>${k}</kbd>`;

// P30 화면: 날씨 · 지금 있는 지역 · 지역에 들어설 때 이름 띠
export class UI30 extends UI29 {
  constructor(g) {
    super(g);
    this.root.classList.add('u30');
    const el = document.createElement('div');
    el.className = 'region30';
    this.root.appendChild(el);
    this.regionEl = el;
  }

  region(R) {
    const el = this.regionEl;
    el.innerHTML = `<div class="ri">${R.icon}</div><div><div class="rn">${esc(R.name)}</div>${R.note ? `<div class="rs">${esc(R.note)}</div>` : ''}</div>`;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    clearTimeout(this.regionTimer);
    this.regionTimer = setTimeout(() => el.classList.remove('on'), 2600);
  }

  frame() {
    super.frame();
    const g = this.g;
    const W = WEATHER[g.wx?.id || g.weatherId] || WEATHER.clear;
    const R = REGIONS[g.regionNow || 'clearing'];
    const html = `<span class="wx30">${W.icon} ${W.name}</span> <span class="muted">· ${R.icon} ${esc(R.name)}${g.fires ? ` · <b class="fire30">🔥 불 ${g.fires}</b>` : ''}</span>`;
    const sub = this.$('daysub');
    if (sub.innerHTML !== html) sub.innerHTML = html;
    const n = g.nearest();
    if (n && (n.kind === 'fire' || n.kind === 'carcass')) {
      const pr = this.$('prompt');
      const txt = n.kind === 'fire' ? `${kc('E')} 불 두드려 끄기 <span class="muted">${n.o.beat || 0}/3 · 곁에 있으면 덴다</span>` : `${kc('E')} 고기 떼어 내기 <span class="muted">🍖+1</span>`;
      if (pr.innerHTML !== txt) pr.innerHTML = txt;
      pr.classList.add('on');
    }
  }
}
