// Menu de contexto genérico: um único elemento #cmenu reaproveitado por quem precisar
// (cores do mapa, posições da stack...). Cuida de posição, foco, teclado e fechamento.
//
// openMenu({ x, y, opener, render, onAction })
//   render()      → HTML do conteúdo (botões com data-* que o chamador entende)
//   onAction(btn) → chamado no clique de um botão habilitado; o menu NÃO fecha sozinho,
//                   o chamador decide (closeMenu, redrawMenu ou abrir outra coisa).

const el = () => document.getElementById('cmenu');
let current = null;   // { opener, render, onAction }
let scrollAt = 0;     // posição da página quando o menu abriu

const focusFirst = () => el().querySelector('button:not([disabled])')?.focus();

export function openMenu({ x, y, opener, render, onAction }) {
  const m = el();
  current = { opener, render, onAction };
  scrollAt = scrollY;
  m.innerHTML = render();
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  focusFirst();
}

export function redrawMenu() { if (!current) return; el().innerHTML = current.render(); focusFirst(); }

export function closeMenu(refocus = false) {
  const m = el();
  if (m.hidden) return;
  m.hidden = true;
  if (refocus) current?.opener?.focus();
  current = null;
}

// Coordenadas do evento contextmenu; se veio do teclado (Shift+F10, tecla de menu), usa o elemento.
export function menuPoint(e) {
  if (e.clientX || e.clientY) return { x: e.clientX, y: e.clientY };
  const r = e.target.getBoundingClientRect();
  return { x: r.left + 12, y: r.bottom };
}

export function initMenu() {
  const m = el();
  m.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b && !b.disabled && current) current.onAction(b);
  });
  m.addEventListener('keydown', e => {
    const items = [...m.querySelectorAll('button:not([disabled])')], i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === 'Tab') closeMenu();
  });
  document.addEventListener('pointerdown', e => { if (!m.contains(e.target)) closeMenu(); });
  // Fecha quando a página rola de verdade (ignora ajustes mínimos logo após abrir).
  addEventListener('scroll', () => { if (Math.abs(scrollY - scrollAt) > 40) closeMenu(); }, { passive: true });
  addEventListener('resize', () => closeMenu());
  addEventListener('blur', () => closeMenu());
}
