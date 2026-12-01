// Interface: mapa, vista de zona/stack, decodificador, tabela, diálogos e histórico.
import { Z, I, U, OFF, L, SUP, SN, STN, LAY, ty, ZS, ACTIVE, ROLE, ipNum, parseIP, checkHostIP, cleanHost, cleanStack, mgmtIP, layerOf, CAP } from './plan.js';
import { $, esc, fmt, download, stamp } from './util.js';
import { state, store, syncMgmt, unlinked, persist, roleLabel, roleOwn, ROLE_MIN, ROLE_MAX, hostsIn, hostsInStack, stackName, nextFreeClass, nextFreeStack, load, exportFile, discard, setUser } from './store.js';
import { ic, ICO } from './icons.js';
import { toCSV, parseCSV } from './csv.js';
import { colorOf, layerColor, textOn, paint, initColors } from './colors.js';
import { initMenu, openMenu, closeMenu, menuPoint } from './menu.js';

let sel = 22, zone = 22, stk = 0;   // camada selecionada no mapa, zona exibida, stack aberta

// Nome da posição para usar no meio de uma frase: o do plano em minúsculas, o personalizado como foi escrito.
const roleText = (z, i, f) => { const l = roleLabel(z, i, f); return roleOwn(z, i, f) || roleOwn(z + 2, i, f) ? l : l.toLowerCase(); };

function tile(t) {
  const k = ty(t), rv = !ACTIVE(k), n = hostsIn(t).length, c = rv ? '' : colorOf(t);
  const vl = (k === 'svc' || k === 'mgz') ? `VLAN ${t}00–${t}31` : rv ? `VLAN ${t} (reserva)` : `VLAN ${t}`;
  const mg = (t === 22 || t === 23) ? `<small class="mg">gerência em .${t - 2} · ${hostsIn(t - 2).length}/160</small>` : '';
  return `<li><button class="c ${k}" data-t="${t}" style="${paint(c)}" aria-label="10.64.${t}.0/24, ${SN[t]}">${ic(rv ? 'plus' : (ICO[t] || 'plus'), 24)}<span><b>.${t}</b> ${SN[t]}<small>${vl}${rv ? '' : ` · ${n}/${CAP(t)} hosts`}</small>${mg}</span></button></li>`;
}
const tileOf = t => t === 20 ? 22 : t === 21 ? 23 : t;   // gerência acende o bloco do serviço
function renderMap() {
  const LK = ['inf', 'svc', 'usr'], LI = ['infL', 'svcL', 'usrL'];
  const LC = LK.map(l => layerColor(l) || `var(--${l})`), LT = LK.map(l => layerColor(l) ? textOn(layerColor(l)) : `var(--${l}T)`);
  $('map').innerHTML = `<div class="root"><span class="badge">${ic('fw', 44)}</span><div><strong>UTM</strong><span><code>10.64.0.0/16</code> · gateway de todas as VLANs do lab · ${Object.keys(state.db.hosts).length} hosts no inventário</span></div></div><div class="branches">${LAY.map((l, j) => `<div class="br" data-l="${LK[j]}" style="--lc:${LC[j]};--lt:${LT[j]}"><div class="agg" title="Botão direito: cor da camada"><span class="badge">${ic(LI[j], 30)}</span><div><strong>${l[0]}</strong><span><code>${l[1]}</code></span><span>${l[2]}</span></div></div><ul class="leaves">${l[3].map(tile).join('')}</ul></div>`).join('')}</div>`;
  for (const c of $('map').querySelectorAll('.c')) c.classList.toggle('on', +c.dataset.t === tileOf(sel));
  $('legend').innerHTML = [['Infraestrutura', 'inf'], ['Serviços', 'svc'], ['Usuários', 'usr']].map(x => `<span><i style="background:${layerColor(x[1]) || `var(--${x[1]})`}"></i>${x[0]}</span>`).join('') + '<span><i style="border:1.5px dashed var(--mute)"></i>Reservado</span>';
}

function detail(t) {
  const k = ty(t), net = `10.64.${t}.0/24`, hs = hostsIn(t);
  let rows = [];
  if (k === 'mgz') rows = t === 12 ? [['Segmento', 'Gerência da UTM, em stacks /29'], ['VLANs', '1200 a 1231'], ['Gateway', 'início de cada /29 + 1']] : [['Segmento', 'Gerência dos switches, em stacks /29'], ['VLANs', '1300 a 1331'], ['Gateway', 'início de cada /29 + 1']];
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

function hostCell(ip, allow) {
  const h = state.db.hosts[ip];
  const m = mgmtIP(ip), mh = m && state.db.hosts[m];
  const link = h?.vinculo ? `<br><small>↳ gerência de <button class="lnk" type="button" data-go="${esc(h.vinculo)}">${esc(state.db.hosts[h.vinculo]?.hostname || h.vinculo)}</button></small>`
    : h && m ? `<br><small>${mh?.vinculo === ip ? `gerência: <button class="lnk" type="button" data-go="${m}">${m}</button>` : `gerência ${m} não vinculada · <button class="lnk" type="button" data-link="${esc(ip)}">vincular</button>`}</small>` : '';
  if (h) return `<button class="lnk" type="button" data-edit="${esc(ip)}">${esc(h.hostname)}</button> <span class="pill ${esc(h.status)}">${esc(h.status)}</span>${h.funcao ? `<br><small>${esc(h.funcao)}</small>` : ''}${link}`;
  // posição de gerência vazia, mas com serviço do outro lado do espelho
  const p = parseIP(ip), svcIP = (p.t === 20 || p.t === 21) ? `10.64.${p.t + 2}.${p.h}` : null, svc = svcIP && state.db.hosts[svcIP];
  if (allow && svc) return `<small>serviço: ${esc(svc.hostname)}</small> <button class="btn ghost sm" type="button" data-link="${esc(svcIP)}">Vincular</button>`;
  return allow ? `<button class="btn ghost sm" type="button" data-new="${esc(ip)}">Registrar</button>` : '<small>—</small>';
}

function zoneView() {
  const z = zone, k = ty(z), act = ACTIVE(k), zc = colorOf(z);
  if (zc) { $('zleft').style.setProperty('--zc', zc); $('zleft').style.setProperty('--zt', textOn(zc)); } else { $('zleft').style.removeProperty('--zc'); $('zleft').style.removeProperty('--zt'); }
  const pair = z === 22 || z === 23 ? z - 2 : z === 20 || z === 21 ? z + 2 : null;
  $('zsw').hidden = !pair;
  if (pair) { $('zsw').textContent = pair < z ? `Ver gerência (.${pair})` : `Voltar ao serviço (.${pair})`; $('zsw').dataset.t = pair; }
  if (ZS(z)) {
    $('zt').textContent = `Dentro da zona 10.64.${z}.0/24: 32 stacks /29`;
    const free = act ? nextFreeStack(z) : null;
    $('zl').textContent = (z === 12 ? 'Segmento 12, UTM' : z === 13 ? 'Segmento 13, switches (5 por stack)' : Z[z] ? Z[z][0] : 'Expansão reservada: ative no plano antes de usar') + `. VLAN = ${z} + nº da stack; a rede começa em nº × 8.` + (z === 20 || z === 21 ? ` Espelho da zona ${z + 2}: mesma stack, mesma posição, terceiro octeto − 2.` : (z === 22 || z === 23 ? ` A gerência de cada stack fica antes, na zona ${z - 2}.` : '')) + (free != null ? ` Próxima stack livre: ${z * 100 + free}.` : '') + (act ? ' Botão direito numa linha da tabela renomeia a posição.' : '');
    let h = '';
    for (let i = 0; i < 32; i++) { const v = z * 100 + i, n = hostsInStack(z, i).length, nm = stackName(v); h += `<button class="st${i === stk ? ' on' : ''}" type="button" data-i="${i}" aria-pressed="${i === stk}"><strong>${v}</strong><span>.${i * 8}/29${nm ? '<br>' + esc(nm) : ''}</span>${n ? `<em>${n}/5</em>` : ''}</button>`; }
    $('zleft').innerHTML = `<div class="stacks">${h}</div>`;
    const b = stk * 8, v = z * 100 + stk, s = state.db.stacks[v], nm = stackName(v);
    const meta = s ? `<div class="meta">${s.responsavel ? `<span>Responsável: <b>${esc(s.responsavel)}</b></span>` : ''}<span>Atualizado ${fmt(s.atualizado)} por ${esc(s.por)}</span></div>${s.notas ? `<p class="note" style="margin-top:6px">${esc(s.notas)}</p>` : ''}` : '';
    const mirror = pair ? `<div class="meta"><span>${pair < z ? 'Gerência' : 'Serviço'}: <button class="lnk" type="button" data-go="10.64.${pair}.${b + 2}">10.64.${pair}.${b}/29 · VLAN ${pair * 100 + stk}</button></span></div>` : '';
    $('off').innerHTML = `<span class="tag">Stack ${String(stk).padStart(2, '0')} · VLAN ${v} · ${esc(nm || 'livre')}</span><div class="big">10.64.${z}.${b}/29</div>${mirror}${meta}
      ${act ? `<div class="row" style="margin-top:10px"><button class="btn ghost sm" type="button" data-stack="${v}">${s ? 'Editar stack' : 'Nomear stack'}</button></div>` : ''}
      <div class="scroll"><table class="stack-table"><thead><tr><th>Pos.</th><th>IP</th><th>Plano</th><th>Inventário</th></tr></thead><tbody>${OFF.map((o, j) => { const ip = `10.64.${z}.${b + j}`, ren = act && j >= ROLE_MIN && j <= ROLE_MAX, own = ren && roleOwn(z, stk, j); return `<tr${ren ? ` data-role="${j}"` : ''}><td>${o[0]}</td><td class="mono nowrap">${ip}</td><td${own ? ` class="role-own" title="Personalizado (${own.scope === 'zona' ? 'zona inteira' : 'só esta stack'}). Padrão do plano: ${esc(ROLE(z, j))}"` : ren ? ' title="Botão direito para renomear"' : ''}>${esc(roleLabel(z, stk, j))}</td><td>${j === 0 || j === 7 ? '<small>—</small>' : j === 1 ? '<small>UTM</small>' : hostCell(ip, act)}</td></tr>`; }).join('')}</tbody></table></div>`;
    return;
  }
  // Classes /24 (infraestrutura e usuários)
  const d = I[z] || U[z], hs = hostsIn(z).sort((a, b) => ipNum(a.ip) - ipNum(b.ip)), nf = act ? nextFreeClass(z) : null;
  $('zt').textContent = `Dentro da classe 10.64.${z}.0/24`;
  $('zl').textContent = act ? `${d[0]}: ${d[1]}. Atribuição: ${d[2]}. Hosts de .2 a .254; .1 é o gateway.` : 'Faixa reservada: ative no plano antes de registrar hosts.';
  $('zleft').innerHTML = hs.length ? `<div class="scroll"><table><thead><tr><th>IP</th><th>Hostname</th><th>MAC</th><th>Status</th></tr></thead><tbody>${hs.map(h => `<tr><td class="mono">${esc(h.ip)}</td><td><button class="lnk" type="button" data-edit="${esc(h.ip)}">${esc(h.hostname)}</button>${h.funcao ? `<br><small>${esc(h.funcao)}</small>` : ''}</td><td class="mono">${esc(h.mac)}</td><td><span class="pill ${esc(h.status)}">${esc(h.status)}</span></td></tr>`).join('')}</tbody></table></div>` : `<p class="note" style="margin:0">Nenhum host registrado nesta classe.</p>`;
  $('off').innerHTML = `<span class="tag">VLAN ${z} · ${esc(SN[z])}</span><div class="big">10.64.${z}.0/24</div><dl><dt>Ocupação</dt><dd>${hs.length} de 253</dd><dt>Gateway</dt><dd class="mono">10.64.${z}.1</dd>${nf ? `<dt>Próximo livre</dt><dd class="mono">${nf}</dd>` : ''}</dl>${nf ? `<div class="row" style="margin-top:14px"><button class="btn" type="button" data-new="${nf}">Registrar ${nf}</button></div>` : ''}`;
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
    const inv = () => { if (s !== 64 || !ACTIVE(k)) return; const r = state.db.hosts[ip]; o.push(r ? `Inventário: ${r.hostname} (${r.status})${r.funcao ? ' · ' + r.funcao : ''}${r.mac ? ' · ' + r.mac : ''}${r.vinculo ? ' · vinculada a ' + (state.db.hosts[r.vinculo]?.hostname || r.vinculo) : ''}` : checkHostIP(ip).err ? 'Inventário: endereço reservado pelo plano' : 'Inventário: livre'); };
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
function renderInv() {
  const q = $('fq').value.trim().toLowerCase(), fl = $('fl').value, fs = $('fs').value;
  const all = Object.values(state.db.hosts).sort((a, b) => ipNum(a.ip) - ipNum(b.ip));
  const rows = all.filter(h => { const p = parseIP(h.ip); if (fl && layerOf(p.t) !== fl) return false; if (fs && h.status !== fs) return false; if (!q) return true; return [h.ip, h.hostname, h.funcao, h.mac, h.so, h.responsavel, h.notas, h.vinculo, String(p.vlan)].some(x => String(x || '').toLowerCase().includes(q)); });
  const by = s => all.filter(h => h.status === s).length, nu = unlinked().length;
  $('bLink').hidden = !nu; $('bLink').textContent = `Vincular gerências (${nu})`;
  $('invl').textContent = `${all.length} hosts registrados · ${by('ativo')} ativos · ${by('reservado')} reservados · ${by('desativado')} desativados` + (rows.length !== all.length ? ` · mostrando ${rows.length}` : '');
  $('invb').innerHTML = rows.length ? rows.map(h => { const p = parseIP(h.ip); return `<tr><td class="mono"><button class="lnk" type="button" data-go="${esc(h.ip)}" title="Ver no mapa">${esc(h.ip)}</button></td><td><button class="lnk" type="button" data-edit="${esc(h.ip)}">${esc(h.hostname)}</button></td><td>${esc(h.funcao)}${h.so ? `<br><small>${esc(h.so)}</small>` : ''}${h.vinculo ? `<br><small>↳ gerência de <button class="lnk" type="button" data-go="${esc(h.vinculo)}">${esc(h.vinculo)}</button></small>` : ''}</td><td class="n">${p.vlan}</td><td class="mono">${esc(h.mac)}</td><td>${esc(h.responsavel)}</td><td><span class="pill ${esc(h.status)}">${esc(h.status)}</span></td><td><small>${fmt(h.atualizado)}<br>${esc(h.por)}</small></td></tr>`; }).join('') : `<tr><td colspan="8" class="note">${all.length ? 'Nenhum host bate com o filtro.' : 'Inventário vazio. Clique em uma stack ou classe no mapa e use “Registrar”, ou importe um CSV.'}</td></tr>`;
}
['fq', 'fl', 'fs'].forEach(id => $(id).addEventListener('input', renderInv));
$('bLink').addEventListener('click', () => { const n = store.linkAll(); renderAll(); notice(`${n} gerência(s) vinculada(s).`); setTimeout(() => notice(''), 5000); });
$('bNew').addEventListener('click', () => openHost(nextFreeStack(22) != null ? `10.64.22.${nextFreeStack(22) * 8 + 2}` : '', true));

function renderAll() {
  renderMap(); pick(sel);
  renderInv();
  if (lastQ) run(lastQ, false);
  const n = Object.keys(state.db.hosts).length;
  $('status').className = 'status' + (state.pend ? ' dirty' : '');
  $('status').innerHTML = `<i></i>${state.pend ? `${state.pend} alteraç${state.pend > 1 ? 'ões' : 'ão'} não publicada${state.pend > 1 ? 's' : ''}` : state.fileOk ? 'Igual ao publicado' : 'Sem inventario.json'} · ${n} hosts`;
  $('bPub').classList.toggle('ghost', !state.pend); $('bDiscard').hidden = !state.pend;
  $('bUser').textContent = state.user ? 'Nome: ' + state.user : 'Seu nome';
}
function notice(msg) { $('notice').hidden = !msg; $('noticeT').textContent = msg || ''; }

/* ---------- Diálogos ---------- */
let editing = null;   // registro aberto no diálogo de host (null = novo)
function hint() {
  const ip = $('h_ip').value.trim(); if (!ip) { $('h_hint').textContent = ''; return; }
  const p = checkHostIP(ip);
  if (p.err) { $('h_hint').innerHTML = `<span class="bad">${esc(p.err)}</span>`; return; }
  const other = state.db.hosts[p.ip], taken = other && (!editing || other.ip !== editing.ip);
  const m = mgmtIP(p.ip), cur = editing?.ip || p.ip, mh = m && state.db.hosts[m];
  $('h_ger_w').hidden = !m;
  if (m) $('h_ger_t').textContent = `Manter a gerência vinculada em ${m} (${roleText(p.t - 2, p.stack, p.pos)})` + (mh && mh.vinculo !== cur ? ` — já existe ${mh.hostname} lá e ele será vinculado` : mh ? ` — hoje: ${mh.hostname}` : ' — será criada como ' + ($('h_hostname').value.trim() || 'hostname') + '-mgmt');
  const vin = editing?.vinculo && editing.ip === p.ip ? ` · gerência de ${state.db.hosts[editing.vinculo]?.hostname || editing.vinculo} (${editing.vinculo})` : '';
  $('h_hint').innerHTML = taken ? `<span class="bad">Já usado por ${esc(other.hostname)}</span>` : esc(p.zone ? `VLAN ${p.vlan} · stack ${String(p.stack).padStart(2, '0')}${stackName(p.vlan) ? ' (' + stackName(p.vlan) + ')' : ''} · posição +${p.pos}: ${roleLabel(p.t, p.stack, p.pos)}${vin}` : `VLAN ${p.vlan} · ${SN[p.t]} · gateway 10.64.${p.t}.1`);
}
$('h_ip').addEventListener('input', hint);
$('h_hostname').addEventListener('input', hint);

function openHost(ip, isNew) {
  const h = isNew ? null : state.db.hosts[ip];
  editing = h ? { ...h } : null;
  $('dht').textContent = h ? `Editar ${h.hostname}` : 'Registrar host';
  const p = parseIP(ip);
  const fill = h || { ip, hostname: '', funcao: p.zone && p.s === 64 && (p.t === 22 || p.t === 23) ? OFF[p.pos]?.[2] || '' : '', mac: '', so: '', responsavel: state.user, status: 'ativo', notas: '' };
  for (const k of ['ip', 'hostname', 'funcao', 'mac', 'so', 'responsavel', 'status', 'notas']) $('h_' + k).value = fill[k] ?? '';
  $('h_del').hidden = !h; $('h_err').textContent = ''; $('h_ger').checked = true;
  hint(); $('dh').showModal(); $(ip ? 'h_hostname' : 'h_ip').focus();
}
$('fh').addEventListener('submit', async e => {
  e.preventDefault();
  const b = Object.fromEntries(['ip', 'hostname', 'funcao', 'mac', 'so', 'responsavel', 'status', 'notas'].map(k => [k, $('h_' + k).value]));
  if (editing) { b.prev = editing.atualizado; b.from = editing.ip; } else b.prev = null;
  b.ger = $('h_ger_w').hidden ? undefined : $('h_ger').checked;
  try { cleanHost(b); } catch (err) { $('h_err').textContent = err.message; return; }
  try { const rec = await store.putHost(b); if (editing && editing.ip !== rec.ip) delete state.db.hosts[editing.ip]; state.db.hosts[rec.ip] = rec; $('dh').close(); const p = parseIP(rec.ip); if (p.zone) stk = p.stack; zone = sel = p.t; renderAll(); }
    catch (err) { $('h_err').textContent = err.message; }
});
$('h_del').addEventListener('click', async () => {
  const m = editing && mgmtIP(editing.ip), mh = m && state.db.hosts[m]?.vinculo === editing.ip ? state.db.hosts[m] : null;
  if (!editing || !confirm(`Remover ${editing.hostname} (${editing.ip})${mh ? ` e a gerência ${mh.hostname} (${m})` : ''} do inventário?`)) return;
  try { await store.delHost(editing.ip); delete state.db.hosts[editing.ip]; $('dh').close(); renderAll(); } catch (err) { $('h_err').textContent = err.message; }
});

let editingStack = null;
function openStack(v) {
  const s = state.db.stacks[v]; editingStack = { vlan: v, prev: s?.atualizado };
  const t = Math.floor(v / 100), i = v % 100;
  $('dst').textContent = `Stack ${String(i).padStart(2, '0')} · VLAN ${v}`;
  $('dsl').textContent = `10.64.${t}.${i * 8}/29 · ${SN[t]}`;
  $('s_nome').value = s?.nome || STN[v] || ''; $('s_responsavel').value = s?.responsavel || (s ? '' : state.user); $('s_notas').value = s?.notas || '';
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


/* ---------- Publicar, importar ---------- */
$('bPub').addEventListener('click', () => {
  download('inventario.json', exportFile(), 'application/json');
  notice('Arquivo baixado. Substitua public/inventario.json no repositório e faça commit: a Vercel publica em seguida. Quando esta página carregar a versão nova, as alterações locais são limpas sozinhas.');
});
$('bDiscard').addEventListener('click', () => { if (!confirm(`Descartar ${state.pend} alteração(ões) feitas neste navegador e voltar ao inventário publicado?`)) return; discard(); boot(); });
$('bCsv').addEventListener('click', () => download(`inventario-lab-1064-${stamp()}.csv`, toCSV(state.db.hosts), 'text/csv;charset=utf-8'));
$('bUser').addEventListener('click', () => { const n = prompt('Seu nome (aparece no histórico):', state.user); if (n === null) return; setUser(n); renderAll(); });
$('bImport').addEventListener('click', () => { $('i_file').value = ''; $('i_err').innerHTML = ''; $('di').showModal(); });
$('fi').addEventListener('submit', async e => {
  e.preventDefault();
  const file = $('i_file').files[0]; if (!file) { $('i_err').textContent = 'Escolha um arquivo.'; return; }
  let payload;
  try {
    const txt = await file.text();
    payload = /\.json$/i.test(file.name) || txt.trim().startsWith('{') ? JSON.parse(txt) : { hosts: parseCSV(txt) };
  } catch (err) { $('i_err').textContent = 'Não consegui ler o arquivo: ' + err.message; return; }
  payload = { hosts: payload.hosts || [], stacks: payload.stacks || [], mode: $('i_mode').value };
  if (payload.mode === 'replace' && !confirm(`Substituir TODO o inventário por ${payload.hosts.length} hosts e ${payload.stacks.length} stacks?`)) return;
  try { const r = store.import(payload); $('di').close(); renderAll(); notice(`Importados ${r.hosts} hosts e ${r.stacks} stacks. Baixe o inventario.json para publicar.`); }
  catch (err) { $('i_err').innerHTML = esc(err.message) + (err.errors ? '<ul>' + err.errors.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>' : ''); }
});

/* ---------- Histórico ---------- */
$('bLog').addEventListener('click', () => {
  const sum = x => { const d = x.depois || x.antes; return d ? esc(d.hostname || d.nome || '') : ''; };
  $('logw').innerHTML = state.log.length ? `<table><thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Alvo</th><th>Registro</th></tr></thead><tbody>${state.log.slice(0, 200).map(x => `<tr><td style="white-space:nowrap">${fmt(x.em)}</td><td>${esc(x.por)}</td><td>${esc(x.acao)}</td><td class="mono">${esc(x.alvo)}</td><td>${sum(x)}${x.antes && x.depois && x.antes.hostname && x.antes.hostname !== x.depois.hostname ? ` <small>(era ${esc(x.antes.hostname)})</small>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="note">Nenhuma alteração ainda.</p>';
  $('bLog').textContent = 'Atualizar';
});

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
  const z = zone, i = stk, f = +tr.dataset.role, own = roleOwn(z, i, f), zn = state.db.papeis?.[`z${z}`]?.[f];
  openMenu({
    ...menuPoint(e), opener: tr.querySelector('button') || tr,
    render: () => `<div class="cm-h">Posição +${f} · ${esc(roleLabel(z, i, f))}</div>
      <button type="button" role="menuitem" data-a="stack">Renomear nesta stack…</button>
      <button type="button" role="menuitem" data-a="zona">Renomear em toda a zona .${z}…</button>
      <button type="button" role="menuitem" data-a="reset" ${own?.scope === 'stack' ? '' : 'disabled'}>Voltar ao padrão nesta stack</button>
      ${zn ? `<button type="button" role="menuitem" data-a="reset-zona">Desfazer o nome da zona (${esc(zn)})</button>` : ''}
      <hr><button type="button" role="menuitem" data-a="nomear">${state.db.stacks[z * 100 + i] ? 'Editar' : 'Nomear'} a stack ${z * 100 + i}…</button>`,
    onAction: b => {
      const a = b.dataset.a; closeMenu();
      if (a === 'stack' || a === 'zona') openRename(z, i, f, a);
      else if (a === 'reset') { store.setRole(z, i, f, 'stack', ''); renderAll(); }
      else if (a === 'reset-zona') { store.setRole(z, i, f, 'zona', ''); renderAll(); }
      else if (a === 'nomear') openStack(z * 100 + i);
    },
  });
});

/* ---------- Início ---------- */
const AVISOS = {
  publicado: 'Suas alterações foram publicadas. Tudo em dia.',
  conflito: 'O inventario.json publicado mudou depois que você começou a editar aqui. Antes de publicar, baixe o seu arquivo e compare com o do repositório (git diff), ou clique em Descartar para carregar a versão publicada.',
  'sem-arquivo': 'Não encontrei o inventario.json publicado. As edições ficam neste navegador até você baixar o arquivo e colocá-lo em public/ no repositório.',
};
async function boot() {
  notice('');
  const aviso = await load();
  colors.sync();
  if (aviso) notice(AVISOS[aviso]);
  if (aviso === 'publicado') setTimeout(() => notice(''), 6000);
  renderAll();
}
initMenu();
const colors = initColors({ refresh: full => { if (full) renderAll(); else { renderMap(); zoneView(); } } });
$('q').value = lastQ = '10.64.22.18';
boot();
