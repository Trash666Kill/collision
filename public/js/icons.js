// Ícones SVG (traço) usados no mapa.

const P = { fw: '<rect x="2.5" y="4" width="19" height="16" rx="1.5"/><path d="M2.5 9.3h19M2.5 14.7h19M8 4v5.3M15 4v5.3M11.5 9.3v5.4M5 14.7V20M18 14.7V20"/>',
  svcL: '<rect x="3" y="3" width="18" height="5" rx="1.2"/><rect x="3" y="10" width="18" height="5" rx="1.2"/><rect x="3" y="17" width="18" height="4" rx="1.2"/><path d="M6.5 5.5h.01M6.5 12.5h.01M10 5.5h7M10 12.5h7"/>',
  infL: '<rect x="9" y="2.5" width="6" height="5" rx="1"/><rect x="2" y="16.5" width="6" height="5" rx="1"/><rect x="16" y="16.5" width="6" height="5" rx="1"/><path d="M12 7.5v4.5M5 16.5V12h14v4.5"/>',
  usrL: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>',
  monit: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M6 13h3l2-4 3 7 2-3h2"/>',
  router: '<rect x="2" y="13" width="20" height="7" rx="1.5"/><path d="M6 16.5h.01M9.5 16.5h.01M13 16.5h.01"/><path d="M9 9.5l3-3 3 3M12 6.5V13"/>',
  plug: '<path d="M9 2v5M15 2v5"/><path d="M6 7h12v3.5a6 6 0 0 1-12 0z"/><path d="M12 16.5V22"/>',
  layers: '<path d="M12 2.5 2.5 7.5 12 12.5l9.5-5z"/><path d="M2.5 12 12 17l9.5-5"/><path d="M2.5 16.5 12 21.5l9.5-5"/>',
  ap: '<circle cx="12" cy="18.5" r="1.6"/><path d="M8.5 15a5 5 0 0 1 7 0M5.5 12a9 9 0 0 1 13 0M2.5 9a13 13 0 0 1 19 0"/>',
  desk: '<rect x="2" y="3" width="20" height="13" rx="2"/><path d="M8 21h8M12 16v5"/>',
  shield: '<path d="M12 2.5l8 3v6c0 5-3.5 8.5-8 10.5-4.5-2-8-5.5-8-10.5v-6z"/><path d="M9 12l2 2 4-4"/>',
  plus: '<rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke-dasharray="3 2.5"/><path d="M12 8v8M8 12h8"/>' };
export const ic = (n, sz) => `<svg class="ico" viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
export const ICO = { 12: 'fw', 13: 'router', 14: 'ap', 16: 'plug', 17: 'layers', 20: 'monit', 21: 'monit', 22: 'server', 23: 'shield', 200: 'desk' };

