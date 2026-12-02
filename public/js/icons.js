// Ícones SVG do mapa. Todos na grade 24×24, traço 1.75, pontas e junções arredondadas,
// cor herdada do texto (currentColor), para funcionar em qualquer cor de bloco.

const P = {
  // Edge (firewall/roteador de borda): chama
  fw: '<path d="M12 21.5c-3.9 0-6.6-2.7-6.6-6.4 0-2.9 1.6-4.8 3.1-6.4.3 1.7 1.1 2.8 2.2 3.3-.3-3.3 1.1-6.4 3.6-9 .5 3.3 4.7 6 4.7 11.8 0 3.9-2.8 6.7-7 6.7z"/><path d="M12 21.5c-1.7 0-2.8-1.1-2.8-2.7 0-1.6 1.3-2.7 2.8-4.5 1.5 1.8 2.8 2.9 2.8 4.5 0 1.6-1.1 2.7-2.8 2.7z"/>',
  // Switch: chassi com portas e LED
  switch: '<rect x="2" y="7" width="20" height="10" rx="2"/><path d="M5.5 11h2v2.5h-2zM9.5 11h2v2.5h-2zM13.5 11h2v2.5h-2z"/><path d="M18.5 12.25h.01"/>',
  // Access point: disco de teto com ondas
  ap: '<path d="M4 17.5c0-1.4 3.6-2.5 8-2.5s8 1.1 8 2.5-3.6 2.5-8 2.5-8-1.1-8-2.5z"/><path d="M8.6 10.6a4.8 4.8 0 0 1 6.8 0M5.8 7.8a8.8 8.8 0 0 1 12.4 0"/><path d="M12 13.2h.01"/>',
  // Out-of-band: console
  console: '<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="M6.5 9.5l3 2.5-3 2.5M12 15h5"/>',
  // Hypervisor: máquina com VMs dentro
  hyper: '<rect x="2.5" y="3" width="19" height="18" rx="2.5"/><rect x="6" y="6.5" width="5" height="4.5" rx="1"/><rect x="13" y="6.5" width="5" height="4.5" rx="1"/><rect x="6" y="13" width="5" height="4.5" rx="1"/><rect x="13" y="13" width="5" height="4.5" rx="1"/>',
  // VMs + containers: cubo
  cube: '<path d="M12 2.6l8.2 4.7v9.4L12 21.4l-8.2-4.7V7.3z"/><path d="M3.8 7.3L12 12l8.2-4.7M12 12v9.4"/>',
  // DMZ: globo (exposto à internet)
  globe: '<circle cx="12" cy="12" r="9.2"/><path d="M12 2.8c2.6 2.6 3.9 5.7 3.9 9.2s-1.3 6.6-3.9 9.2c-2.6-2.6-3.9-5.7-3.9-9.2S9.4 5.4 12 2.8zM3.3 9h17.4M3.3 15h17.4"/>',
  // Gerência: pulso
  pulse: '<path d="M2.5 12h4l2.5-6 4 12 2.5-6h6"/>',
  // Workstations: monitor
  monitor: '<rect x="2.5" y="3.5" width="19" height="13" rx="2"/><path d="M8.5 20.5h7M12 16.5v4"/>',
  // Camada Infraestrutura: rack
  infL: '<rect x="4" y="2.5" width="16" height="19" rx="2"/><path d="M4 8.8h16M4 15.2h16M7.5 5.65h.01M7.5 12h.01M7.5 18.35h.01M11 5.65h5.5M11 12h5.5M11 18.35h5.5"/>',
  // Camada Serviços: aplicações
  svcL: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><path d="M17.25 13.5l3.75 3.75-3.75 3.75-3.75-3.75z"/>',
  // Camada Usuários: pessoas
  usrL: '<circle cx="9" cy="8" r="3.6"/><path d="M2.5 20.5a6.5 6.5 0 0 1 13 0"/><path d="M15.6 4.6a3.6 3.6 0 0 1 0 6.8M18 14.4a6.5 6.5 0 0 1 3.5 6.1"/>',
  // Reservado: círculo tracejado com +
  plus: '<circle cx="12" cy="12" r="8.75" stroke-dasharray="2.6 2.4"/><path d="M12 8.25v7.5M8.25 12h7.5"/>',
};

export const ic = (n, sz) => `<svg class="ico" viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

// Ícone de cada faixa do plano (3º octeto).
export const ICO = { 12: 'fw', 13: 'switch', 14: 'ap', 16: 'console', 17: 'hyper', 20: 'pulse', 21: 'pulse', 22: 'cube', 23: 'globe', 200: 'monitor' };
