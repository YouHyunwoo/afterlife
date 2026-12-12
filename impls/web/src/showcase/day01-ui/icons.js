// 양피지·잉크 UI의 손그림 아이콘(직접 그린 SVG 기호)과 종이·잉크 필터.
// 모든 아이콘은 32×32 판에 잉크 선(currentColor)과 옅은 물감(--wash)으로 그린다.
const I = (id, body) => `<symbol id="ink-${id}" viewBox="0 0 32 32">${body}</symbol>`;
const L = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
const W = (c = 'var(--wash)') => `fill="${c}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"`;
const H = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" opacity=".7"/>`; // 빗금

export const ICON_DEFS = `
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <filter id="ink-edge" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".032" numOctaves="3" seed="7"/><feDisplacementMap in="SourceGraphic" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter>
  <filter id="ink-edge-s" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="4" xChannelSelector="R" yChannelSelector="G"/></filter>
  <filter id="ink-bleed"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="1" seed="2"/><feDisplacementMap in="SourceGraphic" scale="1.4"/></filter>
  <filter id="ink-blot"><feTurbulence type="fractalNoise" baseFrequency=".018" numOctaves="4" seed="11"/><feDisplacementMap in="SourceGraphic" scale="60"/><feGaussianBlur stdDeviation="1.2"/></filter>
  ${I('heart', `<path d="M16 27C7 20.5 3.5 15.5 3.5 10.8 3.5 7.2 6.2 4.6 9.4 4.6c2.9 0 5 1.8 6.6 4.3 1.6-2.5 3.7-4.3 6.6-4.3 3.2 0 5.9 2.6 5.9 6.2 0 4.7-3.5 9.7-12.5 16.2Z" ${W('var(--fill,var(--wash))')}/>${H('M8 9c-1.2 1.4-1.4 3-.8 4.6')}`)}
  ${I('roast', `<path d="M19.5 4.5c4.8 0 8.3 3.6 8.3 8.4 0 5.5-5.6 8.6-10.4 7.6l-3.6 3.6" ${W('#c98a4e')}/><path d="M13.8 24.1a3 3 0 1 1-3.9-.6 3 3 0 1 1-.6-3.9l3.6-3.6c-1-4.8 2-11.5 7.2-11.5" ${L}/>${H('M18 9c2.6-.4 5 1 6 3.4M17 13.6c2.2-.2 3.8.8 4.6 2.4')}`)}
  ${I('berry', `<circle cx="10.5" cy="19" r="5" ${W('#a8456e')}/><circle cx="21.5" cy="19" r="5" ${W('#a8456e')}/><circle cx="16" cy="24.5" r="5" ${W('#8e3a60')}/><path d="M16 14c0-5 2.5-8 6.5-9.5-1 4-3 7-6.5 9.5Z" ${W('#7a9a4a')}/><path d="M16 14c-1.5-3-4-4.5-7-4.5" ${L}/>`)}
  ${I('fish', `<path d="M3.5 16c5-7.5 14.5-8.6 20.5-2.2l4.6-3.8v12l-4.6-3.8C18 24.6 8.5 23.5 3.5 16Z" ${W('#8aa6b0')}/><circle cx="9" cy="14.6" r="1.2" fill="currentColor"/>${H('M14 12.5c1 2 1 4.8 0 7M18 13c.8 1.8.8 4.2 0 6')}`)}
  ${I('mush', `<path d="M3.5 16.5C3.5 9.5 9 5 16 5s12.5 4.5 12.5 11.5Z" ${W('#b8573a')}/><path d="M11.5 16.5v8.5c0 2.5 9 2.5 9 0v-8.5" ${W('#efe0bd')}/><circle cx="11" cy="11" r="1.6" fill="#f3e6c6" stroke="currentColor" stroke-width="1"/><circle cx="19.5" cy="9.5" r="1.3" fill="#f3e6c6" stroke="currentColor" stroke-width="1"/>`)}
  ${I('herb', `<path d="M16 29V9" ${L}/><path d="M16 22c-5 0-8-3-9-7 5 0 8 3 9 7Z" ${W('#7a9a4a')}/><path d="M16 17c5 0 8-3 9-7-5 0-8 3-9 7Z" ${W('#7a9a4a')}/><path d="M16 10c-2.5-1-4-3.5-4-6.5 2.8 1 4 3.5 4 6.5Z" ${W('#8db05a')}/>`)}
  ${I('pot', `<path d="M4 12h24" ${L}/><path d="M6.5 12h19v6.5c0 5.2-4.2 8.5-9.5 8.5S6.5 23.7 6.5 18.5Z" ${W('#4a3a2e')}/><path d="M2.5 14h4M25.5 14h4" ${L}/><path d="M11 8c0-2 2-2 2-4M16 8.5c0-2 2-2 2-4M21 8c0-2 2-2 2-4" ${L} opacity=".6"/>${H('M9.5 16c.2 3 1.6 5.6 4 7')}`)}
  ${I('fire', `<path d="M16 3c1.4 5 7.6 7.4 7.6 14.6A7.6 7.6 0 0 1 8.4 17.6c0-3.4 2-5.6 3.4-6.8.2 2.2 1.2 3.6 2.5 3.6C14.3 9.8 13.6 7 16 3Z" ${W('#e0883a')}/><path d="M16 27a3.4 3.4 0 0 1-3.4-3.4c0-2.6 2.4-3.6 3.2-6 1.4 2 3.6 3.4 3.6 6A3.4 3.4 0 0 1 16 27Z" ${W('#f3c25a')}/>`)}
  ${I('camp', `<path d="M3 26 16 5l13 21Z" ${W('#c9a46a')}/><path d="M16 5v21M12.5 26 16 18l3.5 8" ${L}/><path d="M1.5 26.5h29" ${L}/>`)}
  ${I('skull', `<path d="M16 3.5c-6.6 0-11 4.6-11 10.4 0 3.6 1.8 6.2 4.2 7.6V26h13.6v-4.5c2.4-1.4 4.2-4 4.2-7.6 0-5.8-4.4-10.4-11-10.4Z" ${W('#efe0bd')}/><circle cx="11.5" cy="14.5" r="2.6" fill="currentColor"/><circle cx="20.5" cy="14.5" r="2.6" fill="currentColor"/><path d="M14.5 26v-3M17.5 26v-3M16 18l-1 2.4h2Z" ${L}/>`)}
  ${I('pin', `<path d="M16 29s-9-9.6-9-16a9 9 0 0 1 18 0c0 6.4-9 16-9 16Z" ${W('#a8301e')}/><circle cx="16" cy="13" r="3.2" fill="#efe0bd" stroke="currentColor" stroke-width="1.4"/>`)}
  ${I('lens', `<circle cx="13" cy="13" r="8" ${W('rgba(255,255,255,.25)')}/><path d="m19 19 8.5 8.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>${H('M9 10.5c1-2 2.6-3 4.6-3')}`)}
  ${I('mate', `<circle cx="16" cy="10" r="5.4" ${W()}/><path d="M5 28c0-6.6 4.8-10.4 11-10.4S27 21.4 27 28Z" ${W()}/>${H('M10 24c1.2-2 3-3.2 5-3.6')}`)}
  ${I('log', `<path d="M4 11.5h19.5v9H4a4.5 4.5 0 0 1 0-9Z" ${W('#9a6a3a')}/><ellipse cx="23.5" cy="16" rx="4.5" ry="4.5" ${W('#e2c18a')}/><circle cx="23.5" cy="16" r="2" ${L}/>${H('M8 14.5h9M10 17.5h10')}`)}
  ${I('stone', `<path d="M4 22.5 7.5 11l7.5-4.5 8.5 4 4.5 11.5-9 5Z" ${W('#a9a49a')}/><path d="M7.5 11l7.5-4.5 8.5 4-7 3.6Z" fill="#c9c4ba" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>${H('M17 15v11M10 18l3 2')}`)}
  ${I('axe', `<path d="M8 28 22 7" ${L} stroke-width="2.4"/><path d="M17.5 5.5c3-2.5 8-2 10.5 1.5-2.5.5-4 2.5-4.5 5.5-2.5-1-4.5-3.5-6-7Z" ${W('#b9b6ae')}/>`)}
  ${I('pick', `<path d="M16 28V8" ${L} stroke-width="2.4"/><path d="M4 11c6-6 18-6 24 0-6-2.5-18-2.5-24 0Z" ${W('#b9b6ae')}/>`)}
  ${I('sun', `<circle cx="16" cy="16" r="6" ${W('#f0c35a')}/><path d="M16 3v4M16 25v4M3 16h4M25 16h4M6.8 6.8l2.8 2.8M22.4 22.4l2.8 2.8M6.8 25.2l2.8-2.8M22.4 9.6l2.8-2.8" ${L}/>`)}
  ${I('moon', `<path d="M20 3.5A12.5 12.5 0 1 0 28.5 22 10.5 10.5 0 0 1 20 3.5Z" ${W('#d8d2b8')}/>${H('M8 14c0 4 2.4 7.4 6 9')}`)}
  ${I('quill', `<path d="M27.5 4C17 5 9.5 12 7.5 23.5c6-8 11-12.5 16-14.5C21 13 15 17 10 21.5c8.5-1.5 15-7.5 17.5-17.5Z" ${W('#efe0bd')}/><path d="M4 28l6.5-6.5" ${L}/>`)}
  ${I('lock', `<rect x="6.5" y="14" width="19" height="13.5" rx="2.5" ${W('#a99a7a')}/><path d="M10.5 14V10a5.5 5.5 0 0 1 11 0v4" ${L} stroke-width="2.2"/><circle cx="16" cy="20" r="1.6" fill="currentColor"/>`)}
  ${I('plate', `<ellipse cx="16" cy="18" rx="13" ry="7" ${W('#efe0bd')}/><ellipse cx="16" cy="17" rx="7.5" ry="3.6" ${L} opacity=".55"/>`)}
  ${I('gear', `<path d="M14 3.5h4l.8 3.4 2.6 1.1 3-1.8 2.8 2.8-1.8 3 1.1 2.6 3.4.8v4l-3.4.8-1.1 2.6 1.8 3-2.8 2.8-3-1.8-2.6 1.1-.8 3.4h-4l-.8-3.4-2.6-1.1-3 1.8-2.8-2.8 1.8-3-1.1-2.6-3.4-.8v-4l3.4-.8 1.1-2.6-1.8-3 2.8-2.8 3 1.8 2.6-1.1Z" ${W()}/><circle cx="16" cy="16" r="4" ${L}/>`)}
  ${I('compass', `<circle cx="16" cy="16" r="12.5" ${W()}/><path d="M16 6.5 19 16l-3 9.5-3-9.5Z" fill="currentColor" opacity=".25"/><path d="M16 6.5 19 16h-6Z" fill="#a8301e" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>`)}
  ${I('star', `<path d="M16 3.5l2.4 9.2 9.1 3.3-9.1 3.3L16 28.5l-2.4-9.2L4.5 16l9.1-3.3Z" ${W('#b48cff')}/>`)}
  ${I('bag', `<path d="M8 11h16l2.5 15.5c.2 1.4-.8 2-2 2H7.5c-1.2 0-2.2-.6-2-2Z" ${W('#b07a46')}/><path d="M11.5 11V8.5a4.5 4.5 0 0 1 9 0V11" ${L}/>${H('M9 16c4 1.2 10 1.2 14 0')}`)}
  ${I('book', `<path d="M4 7c4-2 8-2 12 1 4-3 8-3 12-1v19c-4-2-8-2-12 1-4-3-8-3-12-1Z" ${W()}/><path d="M16 8v19" ${L}/>${H('M7 11h6M7 14h6M19 11h6M19 14h5')}`)}
  ${I('map', `<path d="M3.5 8 11 5l10 3 7.5-3v19L21 27l-10-3-7.5 3Z" ${W()}/><path d="M11 5v19M21 8v19" ${L}/><path d="M14 14l3 3m0-3-3 3" ${L} stroke="#a8301e"/>`)}
  ${I('door', `<path d="M8 28V8a8 8 0 0 1 16 0v20Z" ${W('#9a6a3a')}/><circle cx="20" cy="18" r="1.3" fill="currentColor"/>${H('M12 10v16M16 6v20')}`)}
  ${I('moonzz', `<path d="M14 5A10 10 0 1 0 25 19 8.5 8.5 0 0 1 14 5Z" ${W('#d8d2b8')}/><path d="M22 4h5l-5 5h5" ${L}/>`)}
  ${I('talk', `<path d="M4 6h24v14H14l-6 6v-6H4Z" ${W()}/>${H('M8 11h16M8 15h10')}`)}
  ${I('bin', `<path d="M7 9h18l-1.6 18.5H8.6Z" ${W()}/><path d="M4.5 9h23M12.5 9V5.5h7V9M13 13v10M19 13v10" ${L}/>`)}
  ${I('hourglass', `<path d="M8 4h16M8 28h16M10 4c0 7 12 7 12 12S10 21 10 28M22 4c0 7-12 7-12 12s12 5 12 12" ${L}/><path d="M12 26c1-3 7-3 8 0Z" fill="#c9a46a"/>`)}
</defs></svg>`;

export const ico = (id, cls = '') => `<svg class="ii ${cls}"><use href="#ink-${id}"/></svg>`;
