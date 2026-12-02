// Menu lateral no estilo do Cockpit: uma página visível por vez, escolhida pelo endereço (#hosts, #plano...).
// As páginas são <section class="page" data-page="..."> e os itens do menu, <a data-page="...">.

const DEFAULT = 'visao';
const pages = () => [...document.querySelectorAll('.page[data-page]')];
const links = () => [...document.querySelectorAll('.sidebar a[data-page]')];
const off = new Set();          // páginas indisponíveis no momento (ex.: "Na rede" antes do agente rodar)
let current = null;
let wanted = null;              // página pedida no endereço que ainda não estava disponível

const exists = n => pages().some(p => p.dataset.page === n);
const fromHash = () => decodeURIComponent(location.hash.slice(1));

function show(name) {
  if (!exists(name) || off.has(name)) { if (exists(name)) wanted = name; name = DEFAULT; }
  else if (name === wanted) wanted = null;
  const changed = name !== current;
  current = name;
  for (const p of pages()) p.hidden = p.dataset.page !== name;
  for (const a of links()) a.dataset.page === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  if (fromHash() !== name) history.replaceState(null, '', '#' + name);
  setOpen(false);
  if (changed) scrollTo(0, 0);
}

// Navega para uma página (entra no histórico do navegador, para o "voltar" funcionar).
export function go(name) {
  if (name !== current) history.pushState(null, '', '#' + name);
  show(name);
}
export const currentPage = () => current;

// Mostra ou esconde um item do menu; se a página atual sumir, volta para a visão geral.
export function setPageAvailable(name, ok) {
  const li = links().find(a => a.dataset.page === name)?.closest('li');
  if (li) li.hidden = !ok;
  if (ok) { off.delete(name); if (wanted === name) show(name); }
  else { off.add(name); if (current === name) show(DEFAULT); }
}

// Contador ao lado do item do menu (0 ou vazio esconde).
export function setNavBadge(name, n) {
  const b = links().find(a => a.dataset.page === name)?.querySelector('.nbadge');
  if (!b) return;
  b.hidden = !n; b.textContent = n || '';
}

// Menu recolhido em telas estreitas.
function setOpen(open) {
  document.body.classList.toggle('nav-open', open);
  document.getElementById('navToggle')?.setAttribute('aria-expanded', open);
  const s = document.getElementById('scrim'); if (s) s.hidden = !open;
}

export function initNav() {
  addEventListener('hashchange', () => show(fromHash()));
  addEventListener('popstate', () => show(fromHash()));
  document.getElementById('navToggle')?.addEventListener('click', () => setOpen(!document.body.classList.contains('nav-open')));
  document.getElementById('scrim')?.addEventListener('click', () => setOpen(false));
  addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('nav-open')) setOpen(false); });
  show(fromHash() || DEFAULT);
}
