// Cores das camadas e dos blocos do mapa: cálculo, editor completo e menu de contexto.
// As cores ficam em state.db.cores = { camadas: { inf, svc, usr }, blocos: { 22: '#...' } }.
import { LAY, SN, ty, ACTIVE, layerOf } from './plan.js';
import { $, esc } from './util.js';
import { state, addLog, persist } from './store.js';
import { openMenu, redrawMenu, closeMenu, menuPoint } from './menu.js';

// Paleta do PatternFly (a mesma família de cores do Cockpit).
export const SWATCHES = ['#151515', '#4f5255', '#d2d2d2', '#004b95', '#0066cc', '#73bcf7', '#005f60', '#009596', '#a2d9d9', '#3e8635', '#5752d1', '#f0ab00', '#ec7a08', '#c9190b'];
export const LAYERS = [['inf', 'Infraestrutura', LAY[0][3]], ['svc', 'Serviços', LAY[1][3]], ['usr', 'Usuários', LAY[2][3]]];
const layerName = l => LAYERS.find(x => x[0] === l)?.[1] || l;

const isDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
// Cores de fábrica (as mesmas variáveis do CSS), para preencher os seletores.
export const defaults = () => isDark() ? { inf: '#8a8d90', svc: '#0066cc', usr: '#005f60' } : { inf: '#4f5255', svc: '#0066cc', usr: '#a2d9d9' };

export const layerColor = l => state.db.cores?.camadas?.[l] || '';
export const blockColor = t => state.db.cores?.blocos?.[t] || '';
export const colorOf = t => blockColor(t) || layerColor(layerOf(t)) || '';
const shownColor = key => { const [g, k] = key.split('.'); return g === 'camadas' ? layerColor(k) || defaults()[k] : colorOf(+k) || defaults()[layerOf(+k)]; };

// Preto ou branco, o que tiver mais contraste (WCAG) com o fundo.
export function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  const L = .2126 * r + .7152 * g + .0722 * b;
  return (1.05 / (L + .05)) > ((L + .05) / .05) ? '#ffffff' : '#151515';
}
export const paint = c => c ? `background:${c};border-color:${c};color:${textOn(c)}` : '';

// key = 'camadas.svc' ou 'blocos.22'; val vazio volta a herdar.
function setColor(key, val) {
  const [g, k] = key.split('.');
  const cores = structuredClone(state.db.cores || {});
  cores[g] = { ...(cores[g] || {}) };
  if (val) cores[g][k] = val; else delete cores[g][k];
  state.db.cores = cores;
}
let committed = '';
function commit() {
  const now = JSON.stringify(state.db.cores || {});
  if (now === committed) return;
  committed = now; addLog('cores', 'mapa', null, null); persist();
}

export function initColors({ refresh }) {
  committed = JSON.stringify(state.db.cores || {});
  const sync = () => { committed = JSON.stringify(state.db.cores || {}); };

  /* ---------- Editor completo (botão "Cores") ---------- */
  let saved = null, ok = false, swatch = null;
  function rows() {
    const C = state.db.cores || {}, d = defaults();
    $('cbody').innerHTML = LAYERS.map(([l, nome, ts]) => {
      const lc = C.camadas?.[l];
      const head = `<div class="crow lay"><span>${nome}${lc ? '' : '<small>padrão</small>'}</span><input type="color" data-k="camadas.${l}" value="${lc || d[l]}" aria-label="Cor de ${nome}"><button class="btn ghost sm" type="button" data-clear="camadas.${l}" ${lc ? '' : 'disabled'}>Padrão</button></div>`;
      return head + ts.filter(t => ACTIVE(ty(t))).map(t => {
        const bc = C.blocos?.[t];
        return `<div class="crow blk"><span>.${t} ${SN[t]}${bc ? '' : '<small>cor da camada</small>'}</span><input type="color" data-k="blocos.${t}" value="${bc || lc || d[l]}" aria-label="Cor de .${t} ${SN[t]}"><button class="btn ghost sm" type="button" data-clear="blocos.${t}" ${bc ? '' : 'disabled'}>Herdar</button></div>`;
      }).join('');
    }).join('');
  }
  $('csw').innerHTML = SWATCHES.map(c => `<button type="button" style="background:${c}" data-sw="${c}" title="${c}" aria-label="Cor ${c}"></button>`).join('');
  function openAll() {
    saved = structuredClone(state.db.cores || {}); ok = false; swatch = null;
    for (const x of $('csw').children) x.style.outline = '';
    rows(); $('dc').showModal();
  }
  $('csw').addEventListener('click', e => {
    const b = e.target.closest('[data-sw]'); if (!b) return;
    swatch = b.dataset.sw;
    for (const x of $('csw').children) x.style.outline = x === b ? '2px solid var(--link)' : '';
  });
  $('cbody').addEventListener('input', e => { const i = e.target.closest('[data-k]'); if (i) { setColor(i.dataset.k, i.value); refresh(); } });
  $('cbody').addEventListener('change', rows);
  $('cbody').addEventListener('click', e => {
    const c = e.target.closest('[data-clear]');
    if (c) { setColor(c.dataset.clear, ''); refresh(); rows(); return; }
    const i = e.target.closest('input[type=color]');
    if (i && swatch) { e.preventDefault(); setColor(i.dataset.k, swatch); refresh(); rows(); }
  });
  $('c_reset').addEventListener('click', () => { state.db.cores = {}; refresh(); rows(); });
  $('fc').addEventListener('submit', e => { e.preventDefault(); ok = true; $('dc').close(); commit(); refresh(true); });
  $('dc').addEventListener('close', () => { if (!ok) { state.db.cores = saved; refresh(true); } });

  /* ---------- Menu de contexto (botão direito numa camada ou bloco) ---------- */
  const pick = $('cpick');
  let target = null;

  function targetFrom(el) {
    const tile = el.closest('.c[data-t]');
    if (tile) { const t = +tile.dataset.t; if (!ACTIVE(ty(t))) return null; return { key: `blocos.${t}`, nome: `.${t} ${SN[t]}`, layer: layerOf(t), own: !!blockColor(t) }; }
    const br = el.closest('.br[data-l]');
    if (br) { const l = br.dataset.l; return { key: `camadas.${l}`, nome: `camada ${layerName(l)}`, layer: l, own: !!layerColor(l) }; }
    return null;
  }
  const layerTarget = l => ({ key: `camadas.${l}`, nome: `camada ${layerName(l)}`, layer: l, own: !!layerColor(l) });
  function render() {
    const cur = shownColor(target.key), block = target.key.startsWith('blocos');
    return `<div class="cm-h">Cor de ${esc(target.nome)}</div>
      <div class="cm-sw" role="group" aria-label="Cores sugeridas">${SWATCHES.map(c => `<button type="button" role="menuitemradio" aria-checked="${c === cur}" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>
      <button type="button" role="menuitem" data-a="custom"><span class="cm-dot" style="background:${cur}"></span>Outra cor…</button>
      <button type="button" role="menuitem" data-a="clear" ${target.own ? '' : 'disabled'}>${block ? 'Usar a cor da camada' : 'Voltar à cor padrão'}</button>
      ${block ? `<button type="button" role="menuitem" data-a="layer">Mudar a camada ${esc(layerName(target.layer))}…</button>` : ''}
      <hr><button type="button" role="menuitem" data-a="all">Todas as cores…</button>`;
  }
  function onAction(b) {
    if (b.dataset.c) { setColor(target.key, b.dataset.c); commit(); refresh(true); closeMenu(true); return; }
    const a = b.dataset.a;
    if (a === 'clear') { setColor(target.key, ''); commit(); refresh(true); closeMenu(true); }
    else if (a === 'layer') { target = layerTarget(target.layer); redrawMenu(); }
    else if (a === 'all') { closeMenu(); openAll(); }
    else if (a === 'custom') {
      pick.dataset.k = target.key; pick.value = shownColor(target.key);
      const r = b.getBoundingClientRect(); pick.style.left = r.left + 'px'; pick.style.top = r.bottom + 'px';
      closeMenu();
      try { pick.showPicker(); } catch { pick.click(); }
    }
  }
  $('map').addEventListener('contextmenu', e => {
    const t = targetFrom(e.target); if (!t) return;
    e.preventDefault();
    target = t;
    openMenu({ ...menuPoint(e), opener: e.target.closest('button') || e.target, render, onAction });
  });
  pick.addEventListener('input', () => { setColor(pick.dataset.k, pick.value); refresh(); });
  pick.addEventListener('change', () => { setColor(pick.dataset.k, pick.value); commit(); refresh(true); });

  return { sync };
}
