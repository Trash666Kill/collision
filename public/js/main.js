// Interface: mapa, vista de zona/stack, decodificador, tabela, diálogos e histórico.
import { Z, I, U, OFF, L, SUP, SN, STN, LAY, ty, ZS, ACTIVE, ROLE, ipNum, parseIP, checkHostIP, cleanHost, cleanStack, mgmtIP, layerOf, CAP, redeDe } from './plan.js';
import { $, esc, fmt, ago } from './util.js';
import { APP_NAME } from './config.js';
import { configured } from './db.js';
import { state, store, syncMgmt, unlinked, persist, roleLabel, roleOwn, ROLE_MIN, ROLE_MAX, hostsIn, hostsInStack, stackName, nextFreeClass, nextFreeStack, suggestExtra, load, watch, owner, addrIndex, hostByName, dependentsOf, macConflicts, presence, unregistered, ONLINE_MIN, onSaveStatus, currentUser, signIn, signOut, labName, onSignedOut } from './store.js';
import { ic, ICO } from './icons.js';
import { colorOf, layerColor, textOn, paint, initColors } from './colors.js';
import { initMenu, openMenu, closeMenu, menuPoint } from './menu.js';
import { initNav, go, setPageAvailable, setNavBadge } from './nav.js';
import { toCsv, stamp, slug, download } from './csv.js';

let sel = 22, zone = 22, stk = 0;   // camada selecionada no mapa, zona exibida, stack aberta

// Nome da posição para usar no meio de uma frase: o do plano em minúsculas, o personalizado como foi escrito.
const roleText = (z, i, f) => { const l = roleLabel(z, i, f); return roleOwn(z, i, f) || roleOwn(z + 2, i, f) ? l : l.toLowerCase(); };

function tile(t) {
  const k = ty(t), rv = !ACTIVE(k), n = hostsIn(t).length, c = rv ? '' : colorOf(t);
  const vl = (k === 'svc' || k === 'mgz') ? `VLAN ${t}00–${t}31` : rv ? `VLAN ${t} (reserva)` : `VLAN ${t}`;
  const mg = (t === 22 || t === 23) ? `<small class="mg">${ic('pulse', 12)}gerência em .${t - 2} · ${hostsIn(t - 2).length}/160</small>` : '';
  return `<li><button class="c ${k}" data-t="${t}" style="${paint(c)}" aria-label="10.64.${t}.0/24, ${SN[t]}">${ic(rv ? 'plus' : (ICO[t] || 'plus'), 20)}<span><b>.${t}</b> ${SN[t]}<small>${vl}${rv ? '' : ` · ${n}/${CAP(t)} hosts`}</small>${mg}</span></button></li>`;
}
const tileOf = t => t === 20 ? 22 : t === 21 ? 23 : t;   // gerência acende o bloco do serviço
function renderMap() {
  const LK = ['inf', 'svc', 'usr'], LI = ['infL', 'svcL', 'usrL'];
  const LC = LK.map(l => layerColor(l) || `var(--${l})`), LT = LK.map(l => layerColor(l) ? textOn(layerColor(l)) : `var(--${l}T)`);
  $('map').innerHTML = `<div class="root"><span class="badge">${ic('fw', 32)}</span><div><strong>Edge</strong><span><code>10.64.0.0/16</code> · gateway de todas as VLANs do lab · ${Object.keys(state.db.hosts).length} hosts no inventário</span></div></div><div class="branches">${LAY.map((l, j) => `<div class="br" data-l="${LK[j]}" style="--lc:${LC[j]};--lt:${LT[j]}"><div class="agg" title="Botão direito: cor da camada"><span class="badge">${ic(LI[j], 26)}</span><div><strong>${l[0]}</strong><span><code>${l[1]}</code></span><span>${l[2]}</span></div></div><ul class="leaves">${l[3].map(tile).join('')}</ul></div>`).join('')}</div>`;
  for (const c of $('map').querySelectorAll('.c')) c.classList.toggle('on', +c.dataset.t === tileOf(sel));
  $('legend').innerHTML = [['Infraestrutura', 'inf'], ['Serviços', 'svc'], ['Usuários', 'usr']].map(x => `<span><i style="background:${layerColor(x[1]) || `var(--${x[1]})`}"></i>${x[0]}</span>`).join('') + '<span><i style="border:1.5px dashed var(--mute)"></i>Reservado</span>';
}

function detail(t) {
  const k = ty(t), net = `10.64.${t}.0/24`, hs = hostsIn(t);
  let rows = [];
  if (k === 'mgz') rows = t === 12 ? [['Segmento', 'Gerência do Edge, em stacks /29'], ['VLANs', '1200 a 1231'], ['Gateway', 'início de cada /29 + 1']] : [['Segmento', 'Gerência dos switches, em stacks /29'], ['VLANs', '1300 a 1331'], ['Gateway', 'início de cada /29 + 1']];
  else if (k === 'svc') { rows = [['Zona', Z[t][0]], ['Exemplos', Z[t][1]], ['VLANs', `${t}00 a ${t}31 (uma por stack)`], ['Gateway', 'início de cada /29 + 1']];
    if (t === 22 || t === 23) rows.push(['Gerência', `10.64.${t - 2}.0/24 · VLANs ${t - 2}00 a ${t - 2}31 · ${hostsIn(t - 2).length} registradas`]);
    if (t === 20 || t === 21) rows.push(['Serve', `10.64.${t + 2}.0/24 · mesma stack e posição`]); }
  else if (k === 'svcx') rows = [['Situação', 'Reservado para expansão de Serviços'], ['VLANs', `${t}00 a ${t}31 quando ativado`]];
  else if (k === 'inf' || k === 'usr') { const d = I[t] || U[t]; rows = [['Classe', d[0]], ['Exemplos', d[1]], ['Atribuição', d[2]], ['VLAN', String(t)], ['Gateway', `10.64.${t}.1`]]; }
  else if (k === 'infr' || k === 'usrr') rows = [['Situação', k === 'infr' ? 'Próxima classe de infraestrutura' : 'Próximo perfil de usuário'], ['VLAN', `${t} quando ativado`]];
  else rows = [['Situação', 'Livre, não alocado'], ['Regra', 'Só usar depois de registrar neste mapa']];
  if (SUP[k]) rows.unshift(['Superbloco', SUP[k]]);
  if (ACTIVE(k)) {
    const named = ZS(t) ? Array.from({ length: 32 }, (_, i) => t * 100 + i).filter(v => stackName(v)).length : null;
    rows.push(['Ocupação', `${hs.length} de ${CAP(t)} hosts` + (named != null ? ` · ${named} de 32 stacks com nome` : '')]);
  }
  $('detail').innerHTML = `<span class="tag">${esc(L[k])}</span><div class="big">${net}</div><dl>${rows.map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>`;
}

// Bolinha de presença: verde respondendo, cinza sem resposta, vazia nunca vista. Só aparece se o agente já rodou.
function dot(ip) {
  if (!state.agente) return '';
  const p = presence(ip);
  const t = p ? `${p.online ? 'Respondendo' : 'Sem resposta'} · visto ${ago(p.visto)}` : 'Nunca respondeu ao agente';
  return `<i class="dot ${p?.online ? 'on' : p ? 'off' : 'none'}" title="${t}" role="img" aria-label="${t}"></i>`;
}
const hostLink = ip => { const m = state.db.hosts[ip]; return `<button class="lnk" type="button" data-go="${esc(ip)}">${esc(m?.hostname || ip)}</button>`; };
const macWarn = h => { const c = macConflicts(h); return c.length ? ` <span class="warn" title="Mesmo MAC de ${esc(c.map(x => x.hostname).join(', '))}, em outra máquina física">${ic('warn', 14)}</span>` : ''; };
// "IP adicional de hv-01 · iDRAC" (com link para o IP principal)
const extraLabel = (h, e) => `<small>IP adicional${e.rotulo ? ' · ' + esc(e.rotulo) : ''} · principal <button class="lnk" type="button" data-go="${esc(h.ip)}">${esc(h.ip)}</button></small>`;
const alias = h => h.apelido ? `<br><small class="alias">${esc(h.apelido)}</small>` : '';
const editBtn = ip => `<button class="btn ghost sm" type="button" data-edit="${esc(ip)}">Editar</button>`;
const PILL_ICO = { ativo: 'check', reservado: 'info', desativado: 'ban' };
const pill = h => `<span class="pill ${esc(h.status)}">${PILL_ICO[h.status] ? ic(PILL_ICO[h.status], 12) : ''}${esc(h.status)}</span>`;

// Células de uma posição utilizável (+2 a +6) da stack: hostname, função, status, vínculo e ação.
function stackCells(ip, allow, z) {
  const o = owner(ip);
  if (o?.extra) return [`${dot(ip)}<b>${esc(o.host.hostname)}</b>${alias(o.host)}`, extraLabel(o.host, o.extra), pill(o.host), '', editBtn(o.host.ip)];
  const h = state.db.hosts[ip], p = parseIP(ip);
  let link = '', acao = '';
  if (z === 22 || z === 23) {          // serviço → gerência espelhada
    const m = mgmtIP(ip);
    if (h) link = state.db.hosts[m]?.vinculo === ip ? `<button class="lnk" type="button" data-go="${m}">${m}</button>` : `<small>não vinculada</small> <button class="lnk" type="button" data-link="${esc(ip)}">vincular</button>`;
  } else if (z === 20 || z === 21) {   // gerência → serviço espelhado
    const svcIP = `10.64.${p.t + 2}.${p.h}`, svc = state.db.hosts[svcIP];
    if (h?.vinculo) link = `<button class="lnk" type="button" data-go="${esc(h.vinculo)}">${esc(state.db.hosts[h.vinculo]?.hostname || h.vinculo)}</button>`;
    else if (svc) { link = `<small>${esc(svc.hostname)} (sem vínculo)</small>`; if (!h && allow) acao = `<button class="btn ghost sm" type="button" data-link="${esc(svcIP)}">Vincular</button>`; }
  }
  if (h) acao = editBtn(ip);
  else if (!acao && allow) acao = `<button class="btn ghost sm" type="button" data-new="${esc(ip)}">Registrar</button>`;
  return [h ? `${dot(ip)}<b>${esc(h.hostname)}</b>${alias(h)}` : (state.presenca[ip] && presence(ip).online ? `${dot(ip)}<small>sem cadastro</small>` : ''), h ? esc(h.funcao) : '', h ? pill(h) : '', link, acao];
}

function zoneView() {
  const z = zone, k = ty(z), act = ACTIVE(k), zc = colorOf(z);
  if (zc) { $('zleft').style.setProperty('--zc', zc); $('zleft').style.setProperty('--zt', textOn(zc)); } else { $('zleft').style.removeProperty('--zc'); $('zleft').style.removeProperty('--zt'); }
  const pair = z === 22 || z === 23 ? z - 2 : z === 20 || z === 21 ? z + 2 : null;
  $('zsw').hidden = !pair;
  if (pair) { $('zsw').textContent = pair < z ? `Ver gerência (.${pair})` : `Voltar ao serviço (.${pair})`; $('zsw').dataset.t = pair; }
  $('zbox').classList.toggle('split', !ZS(z));
  if (ZS(z)) {
    $('zt').textContent = `Dentro da zona 10.64.${z}.0/24: 32 stacks /29`;
    const free = act ? nextFreeStack(z) : null;
    $('zl').textContent = (z === 12 ? 'Segmento 12, Edge' : z === 13 ? 'Segmento 13, switches (5 por stack)' : Z[z] ? Z[z][0] : 'Expansão reservada: ative no plano antes de usar') + `. VLAN = ${z} + nº da stack; a rede começa em nº × 8.` + (z === 20 || z === 21 ? ` Espelho da zona ${z + 2}: mesma stack, mesma posição, terceiro octeto − 2.` : (z === 22 || z === 23 ? ` A gerência de cada stack fica antes, na zona ${z - 2}.` : '')) + (free != null ? ` Próxima stack livre: ${z * 100 + free}.` : '') + (act ? ' Botão direito numa linha da tabela renomeia a posição.' : '');
    let h = '';
    for (let i = 0; i < 32; i++) { const v = z * 100 + i, n = hostsInStack(z, i).length, nm = stackName(v); h += `<button class="st${i === stk ? ' on' : ''}" type="button" data-i="${i}" aria-pressed="${i === stk}"><strong>${v}</strong><span>.${i * 8}/29${nm ? '<br>' + esc(nm) : ''}</span>${n ? `<em>${n}/5</em>` : ''}</button>`; }
    $('zleft').innerHTML = `<div class="stacks">${h}</div>`;
    const b = stk * 8, v = z * 100 + stk, s = state.db.stacks[v], nm = stackName(v);
    const meta = s ? `<div class="meta">${s.responsavel ? `<span>Responsável: <b>${esc(s.responsavel)}</b></span>` : ''}<span>Atualizado ${fmt(s.atualizado)} por ${esc(s.por)}</span></div>${s.notas ? `<p class="note">${esc(s.notas)}</p>` : ''}` : '';
    const mirror = pair ? `<div class="meta"><span>${pair < z ? 'Gerência' : 'Serviço'}: <button class="lnk" type="button" data-go="10.64.${pair}.${b + 2}">10.64.${pair}.${b}/29 · VLAN ${pair * 100 + stk}</button></span></div>` : '';
    const linkCol = z === 22 || z === 23 ? 'Gerência' : z === 20 || z === 21 ? 'Serviço' : '';
    const rows = OFF.map((o, j) => {
      const ip = `10.64.${z}.${b + j}`, usable = j >= ROLE_MIN && j <= ROLE_MAX, ren = act && usable, own = ren && roleOwn(z, stk, j);
      const plano = `<td${own ? ` class="role-own" title="Personalizado (${own.scope === 'zona' ? 'zona inteira' : 'só esta stack'}). Padrão do plano: ${esc(ROLE(z, j))}"` : ren ? ' title="Botão direito para renomear"' : ''}>${esc(roleLabel(z, stk, j))}</td>`;
      const cells = usable ? stackCells(ip, act, z) : [`<small>${j === 1 ? 'Edge' : '—'}</small>`, '', '', '', ''];
      if (!linkCol) cells.splice(3, 1);
      return `<tr${ren ? ` data-role="${j}"` : ''}${usable ? '' : ' class="fixed"'}><td>${o[0]}</td><td class="mono">${ip}</td>${plano}${cells.map((c, k) => `<td${k === cells.length - 1 ? ' class="act"' : ''}>${c}</td>`).join('')}</tr>`;
    }).join('');
    $('off').innerHTML = `<div class="panel-head"><div><span class="tag">Stack ${String(stk).padStart(2, '0')} · VLAN ${v} · ${esc(nm || 'livre')}</span><div class="big">10.64.${z}.${b}/29</div>${mirror}${meta}</div>
      ${act ? `<button class="btn ghost sm" type="button" data-stack="${v}">${s ? 'Editar stack' : 'Nomear stack'}</button>` : ''}</div>
      <div class="scroll"><table class="stack-table"><thead><tr><th>Pos.</th><th>IP</th><th>Plano</th><th>Hostname</th><th>Função</th><th>Status</th>${linkCol ? `<th>${linkCol}</th>` : ''}<th><span class="sr-only">Ação</span></th></tr></thead><tbody>${rows}</tbody></table></div>`;
    return;
  }
  // Classes /24 (infraestrutura e usuários)
  const d = I[z] || U[z], hs = hostsIn(z).sort((a, b) => ipNum(a.ip) - ipNum(b.ip)), nf = act ? nextFreeClass(z) : null;
  $('zt').textContent = `Dentro da classe 10.64.${z}.0/24`;
  $('zl').textContent = act ? `${d[0]}: ${d[1]}. Atribuição: ${d[2]}. Hosts de .2 a .254; .1 é o gateway.` : 'Faixa reservada: ative no plano antes de registrar hosts.';
  $('zleft').innerHTML = hs.length ? `<div class="scroll"><table><thead><tr><th>IP</th><th>Hostname</th><th>MAC</th><th>Status</th><th><span class="sr-only">Ação</span></th></tr></thead><tbody>${hs.map(({ ip, host: h, extra }) => `<tr><td class="mono nowrap">${dot(ip)}${esc(ip)}</td><td><b>${esc(h.hostname)}</b>${alias(h)}${sub(extra ? extraLabel(h, extra) : esc(h.funcao))}</td><td class="mono">${extra ? esc(extra.mac || '') : esc(h.mac) + macWarn(h)}</td><td>${pill(h)}</td><td class="act">${editBtn(h.ip)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="note flush">Nenhum host registrado nesta classe.</p>`;
  $('off').innerHTML = `<span class="tag">VLAN ${z} · ${esc(SN[z])}</span><div class="big">10.64.${z}.0/24</div><dl><dt>Ocupação</dt><dd>${hs.length} de 253</dd><dt>Gateway</dt><dd class="mono">10.64.${z}.1</dd>${nf ? `<dt>Próximo livre</dt><dd class="mono">${nf}</dd>` : ''}</dl>${nf ? `<div class="row gap-top"><button class="btn" type="button" data-new="${nf}">Registrar ${nf}</button></div>` : ''}`;
}

function pick(t) {
  sel = t;
  for (const c of $('map').querySelectorAll('.c')) c.classList.toggle('on', +c.dataset.t === tileOf(sel));
  detail(t);
  zone = t; zoneView();
}
$('zsw').addEventListener('click', () => pick(+$('zsw').dataset.t));
function goTo(ip) {
  const p = parseIP(ip); if (p.err || p.s !== 64) return;
  if (p.zone) stk = p.stack; pick(p.t);
  go('visao');
  $('zona').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('map').addEventListener('click', e => { const c = e.target.closest('.c'); if (c) { stk = 0; pick(+c.dataset.t); } });
$('zleft').addEventListener('click', e => { const b = e.target.closest('.st'); if (b) { stk = +b.dataset.i; zoneView(); return; } onAction(e); });
$('off').addEventListener('click', onAction);
$('invb').addEventListener('click', onAction);
function onAction(e) {
  const t = e.target.closest('[data-edit],[data-new],[data-stack],[data-go],[data-link]'); if (!t) return;
  if (t.dataset.go) goTo(t.dataset.go);
  else if (t.dataset.link) { const h = state.db.hosts[t.dataset.link]; if (h) { syncMgmt(h, h, true); persist(); renderAll(); } }
  else if (t.dataset.edit) openHost(t.dataset.edit);
  else if (t.dataset.new) openHost(t.dataset.new, true);
  else openStack(+t.dataset.stack);
}

/* ---------- Decodificador ---------- */
function decode(q) {
  q = q.trim(); let m, o = [];
  if (/^\d{1,4}$/.test(q)) {
    const v = +q;
    if (v >= 1000 && v <= 4031 && ZS(Math.floor(v / 100)) && v % 100 <= 31) {
      const t = Math.floor(v / 100), i = v % 100, nm = stackName(v);
      o.push(`VLAN ${v} → zona ${t}, stack ${String(i).padStart(2, '0')}${nm ? ' (' + nm + ')' : ''}`, `Rede 10.64.${t}.${i * 8}/29, gateway .${i * 8 + 1}, hosts .${i * 8 + 2} a .${i * 8 + 6}, broadcast .${i * 8 + 7}`, `Inventário: ${hostsInStack(t, i).length} de 5 hosts registrados`);
      return { o, t, i };
    }
    const k = ty(v);
    if (v <= 255 && ['inf', 'usr', 'infr', 'usrr'].includes(k)) { o.push(`VLAN ${v} → ${L[k]}`, `Rede 10.64.${v}.0/24, gateway 10.64.${v}.1`); if (ACTIVE(k)) o.push(`Inventário: ${hostsIn(v).length} de 253 hosts registrados`); return { o, t: v }; }
    return { bad: v >= 1000 && v <= 4031 && ZS(Math.floor(v / 100)) ? `VLAN ${v} inválida: a stack ${v % 100} não existe (só 00 a 31).` : `VLAN ${v} não existe no lab (use 14–19, 200–203, 1200–1331 ou 2000–2331).` };
  }
  if (m = q.match(/^10\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)) {
    const s = +m[1], t = +m[2], hh = +m[3];
    if (s > 255 || t > 255 || hh > 255) return { bad: 'Octeto acima de 255.' };
    if (s < 64 || s > 79) return { bad: `2º octeto ${s} fora dos sites corporativos (64 a 79).` };
    const site = s === 64 ? 'Lab' : s === 65 ? 'Filial/DR' : s === 66 ? 'Cloud' : 'site ' + s, k = ty(t), ip = `10.${s}.${t}.${hh}`;
    o.push(`10 → rede privada · ${s} → ${site} · ${t} → ${L[k]}`);
    const inv = () => { if (s !== 64 || !ACTIVE(k)) return; const ow = owner(ip), r = ow?.host; o.push(ow?.extra ? `Inventário: IP adicional de ${r.hostname} (${r.ip})${ow.extra.rotulo ? ' · ' + ow.extra.rotulo : ''}` : r ? `Inventário: ${r.hostname}${r.apelido ? ` “${r.apelido}”` : ''} (${r.status})${r.funcao ? ' · ' + r.funcao : ''}${r.mac ? ' · ' + r.mac : ''}${r.vinculo ? ' · vinculada a ' + (state.db.hosts[r.vinculo]?.hostname || r.vinculo) : ''}` : checkHostIP(ip).err ? 'Inventário: endereço reservado pelo plano' : 'Inventário: livre'); };
    if (ZS(t)) {
      const i = hh >> 3, f = hh & 7, nm = stackName(t * 100 + i);
      o.push(`${hh} ÷ 8 = ${i}, resto ${f} → stack ${String(i).padStart(2, '0')}${nm ? ' (' + nm + ')' : ''}, posição +${f} (${s === 64 ? roleText(t, i, f) : ROLE(t, f).toLowerCase()})`, `VLAN ${t * 100 + i} · rede 10.${s}.${t}.${i * 8}/29 · gateway .${i * 8 + 1}`);
      if (t >= 20 && t <= 23 && f >= 2 && f <= 6) { const mm = t < 22 ? t + 2 : t - 2; o.push(t < 22 ? `Gerencia o host 10.${s}.${mm}.${hh} (VLAN ${mm * 100 + i})` : `Gerência deste host: 10.${s}.${mm}.${hh} (VLAN ${mm * 100 + i})`); }
      inv(); return { o, t: s === 64 ? t : undefined, i };
    }
    if (['inf', 'usr', 'infr', 'usrr'].includes(k)) { o.push(`VLAN ${t} · rede 10.${s}.${t}.0/24 · gateway 10.${s}.${t}.1`); if (hh === 1) o.push('Este é o próprio gateway.'); inv(); return { o, t: s === 64 ? t : undefined }; }
    return { bad: `10.${s}.${t}.x está numa faixa livre: nenhum equipamento deveria usar.`, t: s === 64 ? t : undefined };
  }
  return { bad: 'Digite um IP 10.x.x.x ou um número de VLAN.' };
}
let lastQ = '';
function run(q, nav = true) {
  lastQ = q; const r = decode(q);
  if (nav && r.t !== undefined) { if (r.i !== undefined) stk = r.i; pick(r.t); }
  $('out').innerHTML = r.bad ? `<p class="bad">${esc(r.bad)}</p>` : `<ol>${r.o.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`;
}
$('f').addEventListener('submit', e => { e.preventDefault(); run($('q').value); });
$('chips').innerHTML = ['10.64.22.18', '2231', '10.64.20.250', '1200', '10.64.13.3', '10.64.98.5'].map(x => `<button type="button" data-q="${x}">${x}</button>`).join('');
$('chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('q').value = b.dataset.q; run(b.dataset.q); } });

/* ---------- Tabela geral ---------- */
// Gerência vinculada a um serviço existente: aparece embaixo do serviço, não numa linha própria.
const mgmtOf = h => { const m = mgmtIP(h.ip), r = m && state.db.hosts[m]; return r?.vinculo === h.ip ? r : null; };
const isNested = h => !!h.vinculo && state.db.hosts[h.vinculo] && mgmtOf(state.db.hosts[h.vinculo]) === h;
const sub = t => t ? `<br><small>${t}</small>` : '';

// Hosts que a tabela mostra com os filtros atuais (a exportação em CSV usa o mesmo recorte).
function invRows() {
  const q = $('fq').value.trim().toLowerCase(), fl = $('fl').value, fs = $('fs').value;
  const all = Object.values(state.db.hosts).sort((a, b) => ipNum(a.ip) - ipNum(b.ip));
  const main = all.filter(h => !isNested(h)), nested = all.length - main.length;
  const text = h => [h.ip, h.hostname, h.apelido, h.funcao, h.mac, h.so, h.responsavel, h.notas, h.vinculo, h.maquina, state.db.hosts[h.maquina]?.hostname, String(parseIP(h.ip).vlan), ...(h.extras || []).flatMap(e => [e.ip, e.rotulo])];
  const hit = h => text(h).some(x => String(x || '').toLowerCase().includes(q));
  const rows = main.filter(h => {
    if (fl && layerOf(parseIP(h.ip).t) !== fl) return false;
    if (fs && h.status !== fs) return false;
    const m = mgmtOf(h);
    return !q || hit(h) || (m && hit(m));   // buscar pela gerência também encontra o serviço
  });
  return { all, main, nested, rows };
}

function renderInv() {
  const { all, main, nested, rows } = invRows();
  $('bCsv').disabled = !rows.length;
  const by = s => main.filter(h => h.status === s).length, nu = unlinked().length;
  $('bLink').hidden = !nu; $('bLink').textContent = `Vincular gerências (${nu})`;
  const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  $('invl').textContent = `${pl(main.length, 'host')} ${main.length === 1 ? 'registrado' : 'registrados'}` + (nested ? ` + ${nested} gerência${nested > 1 ? 's' : ''} vinculada${nested > 1 ? 's' : ''}` : '') + ` · ${pl(by('ativo'), 'ativo')} · ${pl(by('reservado'), 'reservado')} · ${pl(by('desativado'), 'desativado')}` + (rows.length !== main.length ? ` · mostrando ${rows.length}` : '');
  $('invb').innerHTML = rows.length ? rows.map(h => {
    const p = parseIP(h.ip), m = mgmtOf(h);
    const mLine = m ? `↳ <button class="lnk" type="button" data-go="${esc(m.ip)}" title="Ver no mapa">${esc(m.ip)}</button> · ${esc(m.hostname)} · <button class="lnk" type="button" data-edit="${esc(m.ip)}">editar</button>` : '';
    const orphan = h.vinculo ? `↳ gerência de <button class="lnk" type="button" data-go="${esc(h.vinculo)}">${esc(h.vinculo)}</button>` : '';
    const deps = dependentsOf(h.ip).filter(x => !x.vinculo);   // gerências acompanham o serviço; não contam
    const maq = h.maquina ? `em ${hostLink(h.maquina)}` : deps.length ? `hospeda ${deps.length}: ${deps.slice(0, 3).map(x => esc(x.hostname)).join(', ')}${deps.length > 3 ? '…' : ''}` : '';
    // IP, VLAN e MAC em linhas de altura fixa: a linha N de cada coluna é sempre do mesmo endereço.
    const ex = h.extras || [];
    const ln = (html, extra) => `<div class="ln${extra ? ' sm' : ''}">${html}</div>`;
    const ipCol = ln(`${dot(h.ip)}<button class="lnk" type="button" data-go="${esc(h.ip)}" title="Ver no mapa">${esc(h.ip)}</button>`)
      + ex.map(e => ln(`${dot(e.ip)}<button class="lnk" type="button" data-go="${esc(e.ip)}">${esc(e.ip)}</button>${e.rotulo ? ' · ' + esc(e.rotulo) : ''}`, 1)).join('');
    const vlanCol = ln(p.vlan) + ex.map(e => ln(parseIP(e.ip).vlan, 1)).join('');
    const macCol = ln(`${esc(h.mac) || '—'}${macWarn(h)}`) + ex.map(e => ln(esc(e.mac || '') || '—', 1)).join('');
    return `<tr><td class="mono">${ipCol}</td>
      <td><b>${esc(h.hostname)}</b>${alias(h)}${mLine ? `<br><small class="nowrap">${mLine}</small>` : ''}</td>
      <td>${esc(h.funcao)}${sub(esc(h.so))}${sub(maq)}${sub(orphan)}</td>
      <td class="n">${vlanCol}${m ? ln(`<span title="VLAN da gerência">↳ ${parseIP(m.ip).vlan}</span>`, 1) : ''}</td>
      <td class="mono">${macCol}${m?.mac ? ln(`<span title="MAC da gerência ${esc(m.ip)}">↳ ${esc(m.mac)}</span>`, 1) : ''}</td>
      <td>${esc(h.responsavel)}</td><td>${pill(h)}</td>
      <td><small>${fmt(h.atualizado)}<br>${esc(h.por)}</small></td><td class="act">${editBtn(h.ip)}</td></tr>`;
  }).join('') : `<tr><td colspan="9" class="note">${all.length ? 'Nenhum host bate com o filtro.' : 'Inventário vazio. Clique numa stack ou classe no mapa e use “Registrar”.'}</td></tr>`;
}
['fq', 'fl', 'fs'].forEach(id => $(id).addEventListener('input', renderInv));

/* ---------- Exportar CSV ---------- */
const LAYER_NAME = { inf: 'Infraestrutura', svc: 'Serviços', usr: 'Usuários' };
const CSV_HEAD = ['IP', 'Máscara', 'Prefixo', 'Rede', 'Gateway', 'Broadcast', 'Hostname', 'Apelido', 'Função', 'Camada', 'Faixa / stack', 'VLAN', 'MAC', 'Sistema / modelo', 'Responsável', 'Status',
  'Gerência (IP)', 'Gerência de', 'Máquina física (IP)', 'Máquina física (hostname)', 'IPs adicionais', 'Na rede', 'Visto pelo agente', 'Notas', 'Atualizado em', 'Atualizado por'];
function csvRow(h) {
  const p = parseIP(h.ip), m = mgmtOf(h), pr = presence(h.ip);
  const faixa = ZS(p.t) ? (stackName(p.vlan) || `Stack ${String(p.stack).padStart(2, '0')}`) : (SN[p.t] || '');
  const n = redeDe(h.ip) || {};
  // IPs adicionais com o prefixo de cada um (podem estar em outra sub-rede): 10.64.16.10/24 iDRAC a4:bb:…
  const extras = (h.extras || []).map(e => [e.ip + (redeDe(e.ip) ? '/' + redeDe(e.ip).prefixo : ''), e.rotulo, e.mac].filter(Boolean).join(' ')).join(' | ');
  const naRede = !state.agente ? '' : !pr ? 'nunca visto' : pr.online ? 'sim' : 'não';
  return [h.ip, n.mascara, n.prefixo ? '/' + n.prefixo : '', n.rede, n.gateway, n.broadcast, h.hostname, h.apelido, h.funcao, LAYER_NAME[layerOf(p.t)] || '', faixa, p.vlan, h.mac, h.so, h.responsavel, h.status,
    m?.ip || '', h.vinculo || '', h.maquina || '', state.db.hosts[h.maquina]?.hostname || '', extras, naRede, stamp(pr?.visto), h.notas, stamp(h.atualizado), h.por];
}
$('bCsv').addEventListener('click', () => {
  const { rows } = invRows();
  // Cada serviço seguido da sua gerência vinculada, como na tabela.
  const list = rows.flatMap(h => { const m = mgmtOf(h); return m ? [h, m] : [h]; });
  if (!list.length) return;
  const today = stamp(new Date().toISOString()).slice(0, 10);
  download(['collision', slug(state.db.titulo), 'hosts', today].filter(Boolean).join('-') + '.csv', toCsv(CSV_HEAD, list.map(csvRow)));
});
$('bLink').addEventListener('click', () => { const n = store.linkAll(); renderAll(); notice(`${n} gerência(s) vinculada(s).`); setTimeout(() => notice(''), 5000); });
$('bNew').addEventListener('click', () => openHost(nextFreeStack(22) != null ? `10.64.22.${nextFreeStack(22) * 8 + 2}` : '', true));

/* ---------- Na rede, sem cadastro (dados do agente) ---------- */
function renderRede() {
  setPageAvailable('rede', !!state.agente);
  if (!state.agente) { setNavBadge('rede', 0); return; }
  const ag = state.agente, velho = Date.now() - Date.parse(ag.em) > ONLINE_MIN * 60e3;
  const lista = unregistered().sort((a, b) => ipNum(a.ip) - ipNum(b.ip));
  setNavBadge('rede', lista.length);
  $('redel').innerHTML = `${velho ? `<span class="warn">${ic('warn', 14)} O agente não roda há um tempo.</span> ` : ''}Última varredura ${ago(ag.em)} · ${ag.respondendo} endereço${ag.respondendo === 1 ? '' : 's'} respondendo. Abaixo, quem respondeu nas últimas 24 h e não está cadastrado.`;
  $('redew').innerHTML = lista.length
    ? `<table><thead><tr><th>IP</th><th>MAC</th><th>Plano</th><th>Visto</th><th><span class="sr-only">Ação</span></th></tr></thead><tbody>${lista.map(x => {
        const p = parseIP(x.ip), onde = p.zone ? `VLAN ${p.vlan} · +${p.pos} ${roleLabel(p.t, p.stack, p.pos)}` : `VLAN ${p.vlan} · ${SN[p.t]}`;
        const dono = x.mac && Object.values(state.db.hosts).find(h => h.mac === x.mac);
        return `<tr><td class="mono nowrap">${dot(x.ip)}<button class="lnk" type="button" data-go="${esc(x.ip)}">${esc(x.ip)}</button></td><td class="mono">${esc(x.mac) || '<small>—</small>'}${dono ? sub(`mesmo MAC de ${hostLink(dono.ip)}`) : ''}</td><td>${esc(onde)}</td><td class="nowrap">${ago(x.visto)}</td><td class="act"><button class="btn ghost sm" type="button" data-reg="${esc(x.ip)}">Registrar</button></td></tr>`;
      }).join('')}</tbody></table>`
    : '<p class="note flush">Nada fora do inventário. Tudo o que respondeu está cadastrado.</p>';
}
$('redew').addEventListener('click', e => {
  const r = e.target.closest('[data-reg]');
  if (r) return openHost(r.dataset.reg, true, { mac: state.presenca[r.dataset.reg]?.mac || '' });
  onAction(e);
});
// O "há X min" e as bolinhas envelhecem sozinhos: redesenha a cada minuto.
setInterval(() => { if (state.user) { renderInv(); renderRede(); zoneView(); } }, 60e3);

function renderAll() {
  renderMap(); pick(sel);
  renderInv();
  renderRede();
  renderLog();
  if (lastQ) run(lastQ, false);
  renderTitle();
  $('who').textContent = state.user ? state.user.nome : '';
  $('sair').hidden = !state.user;
}
function notice(msg) { $('notice').hidden = !msg; $('noticeT').textContent = msg || ''; }

/* ---------- Diálogos ---------- */
let editing = null;   // registro aberto no diálogo de host (null = novo)
function hint() {
  const ip = $('h_ip').value.trim(); if (!ip) { $('h_hint').textContent = ''; return; }
  const p = checkHostIP(ip);
  if (p.err) { $('h_hint').innerHTML = `<span class="bad">${esc(p.err)}</span>`; return; }
  const ow = owner(p.ip), other = ow?.host, taken = other && (!editing || other.ip !== editing.ip);
  const m = mgmtIP(p.ip), cur = editing?.ip || p.ip, mh = m && state.db.hosts[m];
  $('h_ger_w').hidden = !m;
  if (m) $('h_ger_t').textContent = `Manter a gerência vinculada em ${m} (${roleText(p.t - 2, p.stack, p.pos)})` + (mh && mh.vinculo !== cur ? ` — já existe ${mh.hostname} lá e ele será vinculado` : mh ? ` — hoje: ${mh.hostname}` : ' — será criada como ' + ($('h_hostname').value.trim() || 'hostname') + '-mgmt');
  const vin = editing?.vinculo && editing.ip === p.ip ? ` · gerência de ${state.db.hosts[editing.vinculo]?.hostname || editing.vinculo} (${editing.vinculo})` : '';
  $('h_hint').innerHTML = taken ? `<span class="bad">Já usado por ${esc(other.hostname)}${ow.extra ? ' (IP adicional)' : ''}</span>` : esc(p.zone ? `VLAN ${p.vlan} · stack ${String(p.stack).padStart(2, '0')}${stackName(p.vlan) ? ' (' + stackName(p.vlan) + ')' : ''} · posição +${p.pos}: ${roleLabel(p.t, p.stack, p.pos)}${vin}` : `VLAN ${p.vlan} · ${SN[p.t]} · gateway 10.64.${p.t}.1`);
}
$('h_ip').addEventListener('input', hint);
$('h_hostname').addEventListener('input', hint);

// Aceita IP ou hostname no campo "Máquina física".
const machineValue = () => { const v = $('h_maquina').value.trim().toLowerCase(); return hostByName(v)?.ip || v; };
function hintsExtra() {
  const ip = parseIP($('h_ip').value).ip || '', mq = machineValue(), mh = state.db.hosts[mq];
  const deps = editing ? dependentsOf(editing.ip).filter(x => !x.vinculo) : [];
  $('h_maq_hint').innerHTML = mq
    ? (mh ? `${dot(mq)}${esc(mh.hostname)}${mh.so ? ' · ' + esc(mh.so) : ''}` : parseIP(mq).err ? '<span class="bad">Use o IP ou o hostname de um host cadastrado</span>' : 'IP sem host cadastrado')
    : deps.length ? `Esta máquina hospeda: ${deps.map(x => esc(x.hostname)).join(', ')}` : '';
  const mac = $('h_mac').value.trim().toLowerCase().replace(/-/g, ':');
  const c = macConflicts({ ip, mac, maquina: mq });
  const pres = ip && state.presenca[ip]?.mac;
  $('h_mac_hint').innerHTML = c.length
    ? `<span class="warn">${ic('warn', 14)} Mesmo MAC de ${c.map(x => esc(x.hostname)).join(', ')}.</span> Se rodam na mesma máquina, preencha "Máquina física".`
    : pres && mac && pres !== mac ? `<span class="warn">${ic('warn', 14)} O agente viu este IP com o MAC ${esc(pres)}.</span>` : pres && !mac ? `Visto pelo agente: <button class="lnk" type="button" id="h_mac_use">${esc(pres)}</button>` : '';
}
['h_ip', 'h_mac', 'h_maquina'].forEach(id => $(id).addEventListener('input', hintsExtra));
$('h_mac_hint').addEventListener('click', e => { if (e.target.id === 'h_mac_use') { $('h_mac').value = state.presenca[parseIP($('h_ip').value).ip].mac; hintsExtra(); } });

/* ---------- IPs adicionais no diálogo ---------- */
function extraRow(e = {}) {
  const div = document.createElement('div');
  div.className = 'xrow';
  div.innerHTML = `<input class="mono" data-x="ip" value="${esc(e.ip || '')}" placeholder="IP" aria-label="IP adicional" autocomplete="off" spellcheck="false">
    <input data-x="rotulo" value="${esc(e.rotulo || '')}" placeholder="Rótulo (ex.: iDRAC)" aria-label="Rótulo" maxlength="30" autocomplete="off">
    <input class="mono" data-x="mac" value="${esc(e.mac || '')}" placeholder="MAC (opcional)" aria-label="MAC deste IP" autocomplete="off" spellcheck="false">
    <button class="btn ghost sm" type="button" data-xdel aria-label="Remover este IP">Remover</button>
    <div class="hint"></div>`;
  return div;
}
const xval = (r, k) => r.querySelector(`[data-x=${k}]`).value.trim();
const extrasValue = () => [...$('h_extras').querySelectorAll('.xrow')].map(r => ({ ip: xval(r, 'ip'), rotulo: xval(r, 'rotulo'), mac: xval(r, 'mac') })).filter(e => e.ip);
// IPs marcados para incorporar (o host separado vira IP adicional deste).
const mergeValue = () => [...$('h_extras').querySelectorAll('.xrow[data-merge]')].map(r => parseIP(xval(r, 'ip')).ip).filter(Boolean);
function extrasHints() {
  const principal = parseIP($('h_ip').value).ip, vistos = new Set([principal]);
  for (const r of $('h_extras').querySelectorAll('.xrow')) {
    const v = r.querySelector('[data-x=ip]').value.trim(), out = r.querySelector('.hint');
    if (!v) { out.textContent = ''; continue; }
    const p = checkHostIP(v), o = !p.err && owner(p.ip);
    out.innerHTML = p.err ? `<span class="bad">${esc(p.err)}</span>`
      : vistos.has(p.ip) ? '<span class="bad">IP repetido neste host</span>'
      : o && o.host.ip !== editing?.ip
        ? (o.extra ? `<span class="bad">Já é IP adicional de ${esc(o.host.hostname)}</span>`
          : r.dataset.merge === p.ip ? `<span class="warn">Será incorporado ao salvar:</span> ${esc(o.host.hostname)} deixa de ser um host separado e vira este IP adicional. <button class="lnk" type="button" data-unmerge>Desfazer</button>`
          : `<span class="warn">${esc(o.host.hostname)} já está cadastrado neste IP como host separado.</span> <button class="lnk" type="button" data-merge-ip="${esc(p.ip)}">Incorporar a este host</button>`)
      : `${dot(p.ip)}VLAN ${p.vlan} · ${p.zone ? `stack ${String(p.stack).padStart(2, '0')} · +${p.pos} ${esc(roleLabel(p.t, p.stack, p.pos))}` : esc(SN[p.t])}`;
    if (!p.err) vistos.add(p.ip);
    if (r.dataset.merge && r.dataset.merge !== p.ip) delete r.dataset.merge;   // IP mudou: cancela a incorporação
  }
}
$('h_add_ip').addEventListener('click', () => {
  const usados = [parseIP($('h_ip').value).ip, ...[...$('h_extras').querySelectorAll('[data-x=ip]')].map(i => parseIP(i.value).ip)].filter(Boolean);
  const r = extraRow({ ip: suggestExtra($('h_ip').value, usados) });
  $('h_extras').append(r); extrasHints();
  const ip = r.querySelector('[data-x=ip]'); ip.focus(); ip.select();   // sugestão pronta; digitar substitui
});
$('h_extras').addEventListener('click', e => {
  const row = e.target.closest('.xrow'); if (!row) return;
  if (e.target.closest('[data-xdel]')) { row.remove(); extrasHints(); return; }
  const m = e.target.closest('[data-merge-ip]');
  if (m) {   // traz rótulo e MAC do host separado
    const x = state.db.hosts[m.dataset.mergeIp];
    row.dataset.merge = m.dataset.mergeIp;
    const rot = row.querySelector('[data-x=rotulo]'), mac = row.querySelector('[data-x=mac]');
    if (!rot.value) rot.value = (x.funcao || x.hostname).slice(0, 30);
    if (!mac.value) mac.value = x.mac || '';
    extrasHints(); return;
  }
  if (e.target.closest('[data-unmerge]')) { delete row.dataset.merge; extrasHints(); }
});
$('h_extras').addEventListener('input', extrasHints);
$('h_ip').addEventListener('input', extrasHints);

function openHost(ip, isNew, extra = {}) {
  const h = isNew ? null : state.db.hosts[ip];
  editing = h ? { ...h } : null;
  $('dht').textContent = h ? `Editar ${h.hostname}` : 'Registrar host';
  const p = parseIP(ip);
  const fill = h || { ip, hostname: '', apelido: '', funcao: p.zone && p.s === 64 && (p.t === 22 || p.t === 23) ? OFF[p.pos]?.[2] || '' : '', mac: '', so: '', responsavel: state.user?.nome || '', status: 'ativo', notas: '', maquina: '', ...extra };
  for (const k of ['ip', 'hostname', 'apelido', 'funcao', 'mac', 'so', 'responsavel', 'status', 'notas', 'maquina']) $('h_' + k).value = fill[k] ?? '';
  $('maquinas').innerHTML = Object.values(state.db.hosts).filter(x => x.ip !== ip).sort((a, b) => ipNum(a.ip) - ipNum(b.ip)).map(x => `<option value="${esc(x.ip)}">${esc(x.hostname)}</option>`).join('');
  $('h_del').hidden = !h; $('h_err').textContent = ''; $('h_ger').checked = true;
  $('h_extras').replaceChildren(...(fill.extras || []).map(extraRow));
  hint(); hintsExtra(); extrasHints(); $('dh').showModal(); $(ip ? 'h_hostname' : 'h_ip').focus();
}
$('fh').addEventListener('submit', async e => {
  e.preventDefault();
  const b = Object.fromEntries(['ip', 'hostname', 'apelido', 'funcao', 'mac', 'so', 'responsavel', 'status', 'notas'].map(k => [k, $('h_' + k).value]));
  b.maquina = machineValue();
  const incompleta = [...$('h_extras').querySelectorAll('.xrow')].some(r => !xval(r, 'ip') && (xval(r, 'rotulo') || xval(r, 'mac')));
  if (incompleta) { $('h_err').textContent = 'Há um IP adicional com rótulo ou MAC, mas sem IP. Preencha o IP ou remova a linha.'; return; }
  b.extras = extrasValue();
  b.incorporar = mergeValue();
  const inc = b.incorporar.map(ip => state.db.hosts[ip]?.hostname).filter(Boolean);
  if (inc.length && !confirm(`Incorporar ${inc.join(', ')} a ${b.hostname || 'este host'}? ${inc.length > 1 ? 'Eles deixam' : 'Ele deixa'} de existir como host separado.`)) return;
  if (editing) { b.prev = editing.atualizado; b.from = editing.ip; } else b.prev = null;
  b.ger = $('h_ger_w').hidden ? undefined : $('h_ger').checked;
  try { cleanHost(b); } catch (err) { $('h_err').textContent = err.message; return; }
  try { const rec = await store.putHost(b); if (editing && editing.ip !== rec.ip) delete state.db.hosts[editing.ip]; state.db.hosts[rec.ip] = rec; $('dh').close(); const p = parseIP(rec.ip); if (p.zone) stk = p.stack; zone = sel = p.t; renderAll(); }
    catch (err) { $('h_err').textContent = err.message; }
});
$('h_del').addEventListener('click', async () => {
  const m = editing && mgmtIP(editing.ip), mh = m && state.db.hosts[m]?.vinculo === editing.ip ? state.db.hosts[m] : null;
  const nx = editing?.extras?.length || 0;
  if (!editing || !confirm(`Remover ${editing.hostname} (${editing.ip})${nx ? ` e ${nx === 1 ? 'o IP adicional' : `os ${nx} IPs adicionais`}` : ''}${mh ? ` e a gerência ${mh.hostname} (${m})` : ''} do inventário?`)) return;
  try { await store.delHost(editing.ip); delete state.db.hosts[editing.ip]; $('dh').close(); renderAll(); } catch (err) { $('h_err').textContent = err.message; }
});

let editingStack = null;
function openStack(v) {
  const s = state.db.stacks[v]; editingStack = { vlan: v, prev: s?.atualizado };
  const t = Math.floor(v / 100), i = v % 100;
  $('dst').textContent = `Stack ${String(i).padStart(2, '0')} · VLAN ${v}`;
  $('dsl').textContent = `10.64.${t}.${i * 8}/29 · ${SN[t]}`;
  $('s_nome').value = s?.nome || STN[v] || ''; $('s_responsavel').value = s?.responsavel || (s ? '' : state.user?.nome || ''); $('s_notas').value = s?.notas || '';
  $('s_del').hidden = !s; $('s_err').textContent = '';
  $('ds').showModal(); $('s_nome').focus();
}
$('fs2').addEventListener('submit', async e => {
  e.preventDefault();
  const b = { vlan: editingStack.vlan, prev: editingStack.prev, nome: $('s_nome').value, responsavel: $('s_responsavel').value, notas: $('s_notas').value };
  try { cleanStack(b); const rec = await store.putStack(b); state.db.stacks[rec.vlan] = rec; $('ds').close(); renderAll(); }
  catch (err) { $('s_err').textContent = err.message; }
});
$('s_del').addEventListener('click', async () => {
  try { await store.delStack(editingStack.vlan); delete state.db.stacks[editingStack.vlan]; $('ds').close(); renderAll(); } catch (err) { $('s_err').textContent = err.message; }
});


/* ---------- Histórico ---------- */
// O botão abre e fecha a lista; aberta, ela acompanha as alterações (renderAll chama renderLog).
let logOpen = true;   // o histórico tem página própria: já abre visível
const LOG_NOTE = '<p class="note">Histórico oculto. Clique em “Mostrar histórico” para ver quem criou, editou, moveu ou removeu cada registro.</p>';
function renderLog() {
  $('bLog').textContent = logOpen ? 'Ocultar histórico' : 'Mostrar histórico';
  $('bLog').setAttribute('aria-expanded', logOpen);
  if (!logOpen) { $('logw').innerHTML = LOG_NOTE; return; }
  const sum = x => { const d = x.depois || x.antes; return d ? esc(d.hostname || d.nome || '') : ''; };
  $('logw').innerHTML = state.log.length ? `<table><thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Alvo</th><th>Registro</th></tr></thead><tbody>${state.log.slice(0, 200).map(x => `<tr><td class="nowrap">${fmt(x.em)}</td><td>${esc(x.por)}</td><td>${esc(x.acao)}</td><td class="mono">${esc(x.alvo)}</td><td>${sum(x)}${x.antes && x.depois && x.antes.hostname && x.antes.hostname !== x.depois.hostname ? ` <small>(era ${esc(x.antes.hostname)})</small>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="note">Nenhuma alteração ainda.</p>';
}
$('bLog').addEventListener('click', () => { logOpen = !logOpen; renderLog(); });

document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });

/* ---------- Renomear posições (botão direito numa linha da stack) ---------- */
let renaming = null;   // { z, i, f }
function openRename(z, i, f, scope) {
  renaming = { z, i, f };
  const own = roleOwn(z, i, f), v = z * 100 + i;
  $('drl').textContent = `10.64.${z}.${i * 8 + f} · posição +${f} · padrão do plano: ${ROLE(z, f)}`;
  $('r_nome').value = own?.label || roleLabel(z, i, f);
  $('r_st_t').textContent = `Só a stack ${v}${stackName(v) ? ' (' + stackName(v) + ')' : ''}`;
  $('r_zn_t').textContent = `Todas as stacks da zona .${z} (as que têm nome próprio continuam com ele)`;
  document.querySelector(`input[name=r_esc][value=${scope || own?.scope || 'stack'}]`).checked = true;
  $('r_reset').hidden = !own; $('r_err').textContent = '';
  $('dr').showModal(); $('r_nome').select();
}
$('fr').addEventListener('submit', e => {
  e.preventDefault();
  const { z, i, f } = renaming, scope = document.querySelector('input[name=r_esc]:checked').value, nome = $('r_nome').value.trim();
  if (!nome) { $('r_err').textContent = 'Escreva um nome, ou use "Voltar ao padrão".'; return; }
  try {
    const padrao = scope === 'zona' ? ROLE(z, f) : (state.db.papeis?.[`z${z}`]?.[f] || ROLE(z, f));
    store.setRole(z, i, f, scope, nome === padrao ? '' : nome);   // igual ao herdado = sem personalização
    $('dr').close(); renderAll();
  } catch (err) { $('r_err').textContent = err.message; }
});
$('r_reset').addEventListener('click', () => {
  const { z, i, f } = renaming, own = roleOwn(z, i, f);
  if (own) store.setRole(z, i, f, own.scope, '');
  $('dr').close(); renderAll();
});
$('off').addEventListener('contextmenu', e => {
  const tr = e.target.closest('tr[data-role]'); if (!tr) return;
  e.preventDefault();
  const z = zone, i = stk, f = +tr.dataset.role, own = roleOwn(z, i, f);
  openMenu({
    ...menuPoint(e), opener: tr.querySelector('button') || tr,
    render: () => `<div class="cm-h">Posição +${f} · ${esc(roleLabel(z, i, f))}</div>
      <button type="button" role="menuitem" data-a="rename">Renomear…</button>
      ${own ? `<button type="button" role="menuitem" data-a="reset">${own.scope === 'zona' ? `Voltar ao padrão (desfaz na zona .${z})` : 'Voltar ao padrão'}</button>` : ''}`,
    onAction: b => {
      closeMenu();
      if (b.dataset.a === 'rename') openRename(z, i, f);
      else { store.setRole(z, i, f, own.scope, ''); renderAll(); }
    },
  });
});

/* ---------- Título e subtítulo ---------- */
const SUB_PLACEHOLDER = 'Clique para dar um nome';
function renderTitle() {
  $('appname').textContent = APP_NAME;
  const sub = $('subt');
  if (document.activeElement !== sub) sub.textContent = state.db.titulo || '';
  document.title = state.db.titulo ? `${APP_NAME} · ${state.db.titulo}` : APP_NAME;
  if (state.user) loginLab(state.db.titulo);   // só com o banco lido: antes disso o título ainda está vazio
}

// O login mostra o nome do lab. Fica guardado no navegador para aparecer na hora, antes de o banco responder.
const LAB_KEY = 'collision.lab';
function loginLab(t) {
  t = (t || '').trim();
  $('l_lab').textContent = t; $('l_lab').hidden = !t;
  try { t ? localStorage.setItem(LAB_KEY, t) : localStorage.removeItem(LAB_KEY); } catch {}
}
try { loginLab(localStorage.getItem(LAB_KEY)); } catch {}
$('subt').dataset.placeholder = SUB_PLACEHOLDER;
$('subt').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } if (e.key === 'Escape') { e.target.textContent = state.db.titulo || ''; e.target.blur(); } });
$('subt').addEventListener('blur', e => { store.setTitle(e.target.textContent.replace(/\s+/g, ' ')); renderTitle(); });

/* ---------- Salvamento e sessão ---------- */
const SAVE_TEXT = { salvando: 'Salvando…', salvo: 'Tudo salvo', erro: 'Não foi salvo' };
onSaveStatus((st, msg) => {
  $('status').className = 'status ' + st;
  $('saveT').textContent = SAVE_TEXT[st] + (msg ? `: ${msg}` : '');
});

$('fl2').addEventListener('submit', async e => {
  e.preventDefault();
  $('l_err').textContent = '';
  try { await signIn($('l_email').value.trim(), $('l_pass').value); $('l_pass').value = ''; $('dl').close(); await start(); }
  catch (err) { $('l_err').textContent = err.message; }
});
$('dl').addEventListener('cancel', e => e.preventDefault());   // sem login não há o que mostrar
$('sair').addEventListener('click', async () => { await signOut(); });

async function start() {
  try { await load(); } catch (err) { notice('Não consegui ler o banco: ' + err.message); return; }
  notice(state.schemaOld?.length ? `O banco está desatualizado (faltam as colunas ${state.schemaOld.join(', ')}): rode o supabase/schema.sql novo no SQL Editor do Supabase. Até lá, esses campos não são salvos.` : ''); colors.sync(); renderAll();
  $('status').className = 'status salvo'; $('saveT').textContent = SAVE_TEXT.salvo;
  if (!watching) { watching = true; watch(() => { colors.sync(); renderAll(); }); }
}
let watching = false;

/* ---------- Início ---------- */
initNav();
initMenu();
const colors = initColors({ refresh: full => { if (full) renderAll(); else { renderMap(); zoneView(); } } });
$('q').value = lastQ = '10.64.22.18';
renderAll();
if (!configured) notice('Configure o Supabase: preencha SUPABASE_URL e SUPABASE_KEY em public/js/config.js (veja o README).');
else {
  labName().then(t => { if (t !== null && !state.user) loginLab(t); });   // nome atual, direto do banco
  onSignedOut(() => { state.db.hosts = {}; renderAll(); $('saveT').textContent = 'Entre para ver o inventário'; $('dl').showModal(); });
  if (await currentUser()) await start(); else { notice(''); $('saveT').textContent = 'Entre para ver o inventário'; $('dl').showModal(); $('l_email').focus(); }
}
