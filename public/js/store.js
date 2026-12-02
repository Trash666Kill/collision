// Estado do inventário e todas as operações sobre ele.
// As operações alteram o estado em memória e chamam persist(); o salvamento automático
// compara com a última versão gravada e manda só a diferença para o Supabase, numa
// transação (função aplicar do supabase/schema.sql).
import { parseIP, checkHostIP, cleanHost, cleanStack, mgmtIP, ROLE, STN, InvError } from './plan.js';
import { sb } from './db.js';

const emptyDb = () => ({ hosts: {}, stacks: {}, cores: {}, papeis: {}, titulo: '' });
export const state = {
  db: emptyDb(),    // hosts por IP, stacks por VLAN, cores do mapa, nomes de posição, subtítulo
  log: [],          // histórico, mais recente primeiro
  user: null,       // { nome, email } do usuário logado
  presenca: {},     // ip → { visto, mac }: quem respondeu ao agente (só leitura)
  agente: null,     // { em, respondendo }: última varredura do agente
};
export const me = () => state.user?.nome || 'anônimo';
const clone = o => structuredClone(o);

/* ---------- Salvamento automático ---------- */
let synced = emptyDb();   // última versão confirmada pelo banco
let pendingLog = [];      // entradas de histórico ainda não gravadas
let dirty = false, timer = null, queue = Promise.resolve();
const statusFns = [];
export const onSaveStatus = fn => statusFns.push(fn);   // fn(estado: 'salvando' | 'salvo' | 'erro', mensagem?)
const emit = (s, m) => statusFns.forEach(fn => fn(s, m));
export const isBusy = () => dirty || !!timer;

export function persist() {
  dirty = true; emit('salvando');
  clearTimeout(timer);
  timer = setTimeout(() => { timer = null; queue = queue.then(save); }, 250);   // junta cliques rápidos num lote
}
export function addLog(acao, alvo, antes, depois) {
  const e = { acao, alvo: String(alvo), antes: antes ?? null, depois: depois ?? null };
  pendingLog.push(e);
  state.log.unshift({ ...e, em: new Date().toISOString(), por: me() });
  state.log.length = Math.min(state.log.length, 200);
}

const HOST_COLS = ['ip', 'hostname', 'apelido', 'funcao', 'mac', 'so', 'responsavel', 'status', 'notas', 'vinculo', 'maquina', 'extras'];
const STACK_COLS = ['vlan', 'nome', 'responsavel', 'notas'];
const pickCols = (o, cols) => Object.fromEntries(cols.map(c => [c, c === 'extras' ? (o.extras || []) : (o[c] ?? '')]));
const val = (o, c) => c === 'extras' ? JSON.stringify(o.extras || []) : (o[c] ?? '');
const same = (a, b, cols) => cols.every(c => val(a, c) === val(b, c));
function diff(from, to) {
  const ops = { hosts_delete: [], hosts_upsert: [], stacks_delete: [], stacks_upsert: [], config_upsert: {} };
  for (const ip in from.hosts) if (!to.hosts[ip]) ops.hosts_delete.push(ip);
  for (const ip in to.hosts) if (!from.hosts[ip] || !same(from.hosts[ip], to.hosts[ip], HOST_COLS)) ops.hosts_upsert.push(pickCols(to.hosts[ip], HOST_COLS));
  for (const v in from.stacks) if (!to.stacks[v]) ops.stacks_delete.push(+v);
  for (const v in to.stacks) if (!from.stacks[v] || !same(from.stacks[v], to.stacks[v], STACK_COLS)) ops.stacks_upsert.push(pickCols(to.stacks[v], STACK_COLS));
  for (const k of ['titulo', 'cores', 'papeis']) if (JSON.stringify(from[k] ?? null) !== JSON.stringify(to[k] ?? null)) ops.config_upsert[k] = to[k] ?? null;
  return ops;
}
const empty = ops => !ops.hosts_delete.length && !ops.hosts_upsert.length && !ops.stacks_delete.length && !ops.stacks_upsert.length && !Object.keys(ops.config_upsert).length && !ops.log.length;

async function save() {
  if (!dirty) return;
  dirty = false;
  const snapshot = clone(state.db), ops = { ...diff(synced, snapshot), log: pendingLog.splice(0) };
  if (empty(ops)) { if (!dirty) emit('salvo'); return; }
  const { error } = await sb.rpc('aplicar', { ops });
  if (error) {
    emit('erro', traduz(error));
    await reload();   // volta ao que está no banco, para a tela não mostrar algo que não foi gravado
    return;
  }
  synced = snapshot;
  if (!dirty && !timer) emit('salvo');
}
function traduz(e) {
  const m = e.message || String(e);
  if (/JWT|session|auth/i.test(m)) return 'sessão expirada; entre de novo';
  if (/hosts_hostname_key/.test(m)) return 'esse hostname já é usado por outro host';
  if (/hosts_ips_unicos/.test(m)) return m.replace(/\s*\(hosts_ips_unicos\).*/, '');
  if (/violates check constraint/.test(m)) return 'o banco recusou um valor inválido';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'sem conexão com o Supabase';
  return m;
}

// Cria, atualiza, move ou remove o registro de gerência ligado a um host de serviço.
// rec = estado novo do serviço (null se removido); old = estado anterior; opt = false desliga.
export function syncMgmt(rec, old, opt) {
  if (opt === false) return;
  const oldM = old ? mgmtIP(old.ip) : null, newM = rec ? mgmtIP(rec.ip) : null;
  const linked = oldM && state.db.hosts[oldM]?.vinculo === old.ip ? state.db.hosts[oldM] : null;
  if (linked && oldM !== newM) { delete state.db.hosts[oldM]; if (!newM) addLog('remover (gerência)', oldM, linked, null); }
  if (!newM) return;
  if (owner(newM)?.extra) return;   // o IP espelhado é IP adicional de outro host: não cria a gerência
  const target = state.db.hosts[newM], base = target || linked || null;
  const auto = n => n.slice(0, 58).replace(/[.-]+$/, '') + '-mgmt';
  const keepName = base?.hostname && (!old || base.hostname !== auto(old.hostname));
  const pr = parseIP(newM), funcao = base?.funcao && !base.funcao.startsWith('Gerência') ? base.funcao : roleLabel(pr.t, pr.stack, pr.pos);
  let nome = keepName ? base.hostname : auto(rec.hostname);
  const usado = hostByName(nome);
  if (usado && usado.ip !== newM && usado.ip !== oldM) nome = `${nome.slice(0, 55)}-${pr.h}`;
  const m = cleanHost({ ip: newM, hostname: nome, apelido: base?.apelido, funcao, maquina: rec.maquina === newM ? '' : rec.maquina, mac: base?.mac, so: base?.so, responsavel: rec.responsavel, status: rec.status, notas: base?.notas, vinculo: rec.ip });
  if (target && same(target, m, HOST_COLS)) return;   // nada mudou
  const mrec = { ...m, atualizado: new Date().toISOString(), por: me() };
  state.db.hosts[newM] = mrec;
  addLog(!base ? 'criar (gerência)' : target ? 'editar (gerência)' : 'mover (gerência)', !target && linked ? `${oldM} → ${newM}` : newM, base, mrec);
}
export const unlinked = () => Object.values(state.db.hosts).filter(h => { const m = mgmtIP(h.ip); return m && state.db.hosts[m]?.vinculo !== h.ip; });

export const store = {
  putHost(b) {
    const h = cleanHost(b), from = b.from ? parseIP(b.from).ip : null, moving = !!from && from !== h.ip;
    const cur = state.db.hosts[h.ip], old = moving ? state.db.hosts[from] : cur;
    if (moving && cur) throw new InvError(`${h.ip} já está em uso por ${cur.hostname}`);
    if (!moving && b.prev === null && cur) throw new InvError(`${h.ip} já está registrado (${cur.hostname})`);
    if (!h.vinculo && old?.vinculo && !moving) h.vinculo = old.vinculo;
    // Incorporar: hosts separados cujo IP principal passa a ser IP adicional deste host.
    const absorver = [...new Set(b.incorporar || [])].map(ip => parseIP(ip).ip).filter(ip => h.extras.some(e => e.ip === ip));
    for (const ip of absorver) {
      const x = state.db.hosts[ip];
      if (!x || x.ip === h.ip || x.ip === from) throw new InvError(`${ip} não é um host separado que possa ser incorporado`);
      if (x.extras?.length) throw new InvError(`${x.hostname} tem IPs adicionais próprios; mova-os antes de incorporar`);
      if (x.vinculo) throw new InvError(`${x.hostname} é a gerência de outro host e não pode ser incorporado`);
    }
    for (const ip of [h.ip, ...h.extras.map(e => e.ip)]) {   // cada IP do host precisa estar livre (ou já ser dele)
      if (absorver.includes(ip)) continue;
      const o = owner(ip);
      if (o && o.host.ip !== h.ip && o.host.ip !== from) throw new InvError(`${ip} já pertence a ${o.host.hostname}${o.extra ? ' (IP adicional)' : ''}`);
    }
    const dup = hostByName(h.hostname);
    if (dup && dup.ip !== h.ip && dup.ip !== from) throw new InvError(`O hostname ${h.hostname} já é usado por ${dup.ip}`);
    if (moving) dependentsOf(from).forEach(x => { state.db.hosts[x.ip] = { ...x, maquina: h.ip }; });   // quem rodava aqui acompanha a mudança de IP
    const rec = { ...h, atualizado: new Date().toISOString(), por: me() };
    state.db.hosts[h.ip] = rec; if (moving) delete state.db.hosts[from];
    addLog(moving ? 'mover' : old ? 'editar' : 'criar', moving ? `${from} → ${h.ip}` : h.ip, old, rec);
    for (const ip of absorver) {
      const x = state.db.hosts[ip];
      delete state.db.hosts[ip];
      addLog('incorporar', `${ip} → ${h.hostname}`, x, null);
      dependentsOf(ip).forEach(d => { state.db.hosts[d.ip] = { ...d, maquina: d.ip === h.ip ? '' : h.ip }; });   // quem rodava nele passa a rodar neste host
      syncMgmt(null, x);   // se ele tinha gerência vinculada, ela sai junto
    }
    syncMgmt(rec, old, b.ger); persist();
    return rec;
  },
  delHost(ip, comGerencia = true) {
    const old = state.db.hosts[ip]; addLog('remover', ip, old, null); delete state.db.hosts[ip];
    dependentsOf(ip).forEach(x => { state.db.hosts[x.ip] = { ...x, maquina: '' }; });   // a máquina saiu do inventário
    if (comGerencia) syncMgmt(null, old); persist();
  },
  // Vincula a gerência de todos os hosts de serviço que ainda não têm uma.
  linkAll() { const todo = unlinked(); todo.forEach(h => syncMgmt(h, h, true)); if (todo.length) persist(); return todo.length; },
  putStack(b) {
    const s = cleanStack(b), old = state.db.stacks[s.vlan];
    const rec = { ...s, atualizado: new Date().toISOString(), por: me() };
    state.db.stacks[s.vlan] = rec; addLog(old ? 'editar stack' : 'nomear stack', `VLAN ${s.vlan}`, old, rec); persist();
    return rec;
  },
  // Renomeia a posição f na stack (scope 'stack') ou em toda a zona (scope 'zona'); label vazio volta ao padrão.
  setRole(z, i, f, scope, label) {
    if (!(f >= ROLE_MIN && f <= ROLE_MAX)) throw new InvError('Só as posições +2 a +6 podem ser renomeadas');
    label = String(label ?? '').trim().slice(0, 40);
    const key = roleKey(z, i, scope), P = structuredClone(state.db.papeis || {}), antes = P[key]?.[f] || null;
    if ((antes || '') === label) return;
    P[key] = { ...(P[key] || {}) };
    if (label) P[key][f] = label; else delete P[key][f];
    if (!Object.keys(P[key]).length) delete P[key];
    state.db.papeis = P;
    const alvo = `${scope === 'zona' ? `zona .${z}` : `VLAN ${z * 100 + i}`} +${f}`;
    addLog(label ? 'renomear posição' : 'posição ao padrão', alvo, antes ? { nome: antes } : null, label ? { nome: label } : null);
    persist();
  },
  delStack(v) { addLog('limpar stack', `VLAN ${v}`, state.db.stacks[v], null); delete state.db.stacks[v]; persist(); },
  // Subtítulo do topo (texto livre).
  setTitle(t) {
    t = String(t ?? '').trim().slice(0, 60);
    if (t === (state.db.titulo || '')) return;
    addLog('renomear título', 'topo', state.db.titulo ? { nome: state.db.titulo } : null, t ? { nome: t } : null);
    state.db.titulo = t; persist();
  },
};
/* ---------- Nomes das posições (+2 a +6) ---------- */
// state.db.papeis = { '2302': { 3: 'Redis' }, 'z23': { 3: 'Cache' } }
// Prioridade: nome da stack > nome da zona > plano. A gerência (zonas 20/21) herda o nome do serviço espelhado.
export const ROLE_MIN = 2, ROLE_MAX = 6;
export const roleKey = (z, i, scope) => scope === 'zona' ? `z${z}` : String(z * 100 + i);
export function roleOwn(z, i, f) {
  const P = state.db.papeis || {};
  if (P[z * 100 + i]?.[f]) return { label: P[z * 100 + i][f], scope: 'stack' };
  if (P[`z${z}`]?.[f]) return { label: P[`z${z}`][f], scope: 'zona' };
  return null;
}
export function roleLabel(z, i, f) {
  const own = roleOwn(z, i, f);
  if (own) return own.label;
  if ((z === 20 || z === 21) && f >= ROLE_MIN && f <= ROLE_MAX && roleOwn(z + 2, i, f)) return 'Gerência: ' + roleOwn(z + 2, i, f).label;
  return ROLE(z, f);
}

/* ---------- Máquinas físicas e MACs ---------- */
export const hostByName = n => Object.values(state.db.hosts).find(x => x.hostname === n);
export const dependentsOf = ip => Object.values(state.db.hosts).filter(x => x.maquina === ip);
const machineOf = h => h.maquina || h.ip;
// Outros hosts com o mesmo MAC que NÃO estão na mesma máquina física (provável erro de cadastro).
export function macConflicts(h) {
  if (!h?.mac) return [];
  return Object.values(state.db.hosts).filter(x => x.ip !== h.ip && x.mac === h.mac && machineOf(x) !== machineOf(h));
}

/* ---------- Presença (agente) ---------- */
export const ONLINE_MIN = 12;   // agente roda a cada 5 min; 12 min tolera uma varredura perdida
export function presence(ip) {
  const p = state.presenca[ip];
  if (!p) return null;
  return { ...p, online: Date.now() - Date.parse(p.visto) < ONLINE_MIN * 60e3 };
}
// IPs que responderam nas últimas 24 h, dentro do plano, sem host cadastrado.
export function unregistered() {
  const dia = Date.now() - 864e5;
  return Object.entries(state.presenca)
    .filter(([ip, p]) => !owner(ip) && Date.parse(p.visto) > dia && !checkHostIP(ip).err)
    .map(([ip, p]) => ({ ip, ...p }));
}

/* ---------- Consultas ---------- */
// Todos os endereços ocupados: o IP principal de cada host e os adicionais. ip → { host, extra }
export function addrIndex() {
  const m = new Map();
  for (const h of Object.values(state.db.hosts)) {
    m.set(h.ip, { ip: h.ip, host: h, extra: null });
    for (const e of h.extras || []) m.set(e.ip, { ip: e.ip, host: h, extra: e });
  }
  return m;
}
export const owner = ip => addrIndex().get(ip) || null;
// Endereços ocupados numa faixa / numa stack (inclui IPs adicionais).
export const hostsIn = t => [...addrIndex().values()].filter(a => parseIP(a.ip).t === t);
export const hostsInStack = (t, i) => [...addrIndex().values()].filter(a => { const p = parseIP(a.ip); return p.t === t && p.stack === i; });
export const stackName = v => { const t = Math.floor(v / 100), own = state.db.stacks[v]?.nome || STN[v]; if (own || !(t === 20 || t === 21)) return own || ''; const svc = state.db.stacks[v + 200]?.nome || STN[v + 200]; return svc ? 'Gerência: ' + svc : ''; };
export const nextFreeClass = t => { const idx = addrIndex(); for (let h = 2; h < 255; h++) if (!idx.has(`10.64.${t}.${h}`)) return `10.64.${t}.${h}`; return null; };
// Sugestão para um novo IP adicional do host `principal`. `usados` = IPs já ocupados no diálogo.
// Ordem: iDRAC espelhada em Out-of-Band (.16, mesmo último octeto) para hosts de infraestrutura;
// depois posições livres da mesma stack; depois a mesma classe /24; por fim, Out-of-Band.
export function suggestExtra(principal, usados = []) {
  const p = parseIP(principal); if (p.err || p.s !== 64) return '';
  const idx = addrIndex(), taken = new Set(usados);
  const free = ip => !checkHostIP(ip).err && !idx.has(ip) && !taken.has(ip);
  const cands = [];
  if (p.t === 14 || p.t === 17) cands.push(`10.64.16.${p.h}`);
  if (p.zone) for (let f = 2; f <= 6; f++) cands.push(`10.64.${p.t}.${p.stack * 8 + f}`);
  else for (let h = 2; h < 255; h++) cands.push(`10.64.${p.t}.${h}`);
  if (p.t !== 16) for (let h = 2; h < 255; h++) cands.push(`10.64.16.${h}`);
  return cands.find(free) || '';
}
export const nextFreeStack = t => { for (let i = 0; i < 32; i++) if (!stackName(t * 100 + i) && !hostsInStack(t, i).length) return i; return null; };


/* ---------- Carregar e acompanhar ---------- */
async function rows(q) { const { data, error } = await q; if (error) throw new Error(traduz(error)); return data; }

export async function load() {
  const [hosts, stacks, config, log, presenca] = await Promise.all([
    rows(sb.from('hosts').select('*')),
    rows(sb.from('stacks').select('*')),
    rows(sb.from('config').select('chave, valor')),
    rows(sb.from('log').select('em, por, acao, alvo, antes, depois').order('id', { ascending: false }).limit(200)),
    rows(sb.from('presenca').select('ip, visto, mac')),
  ]);
  const cfg = Object.fromEntries(config.map(c => [c.chave, c.valor]));
  const faltam = hosts.length ? ['apelido', 'maquina', 'extras'].filter(c => !(c in hosts[0])) : [];
  state.schemaOld = faltam;   // colunas que o banco ainda não tem: o schema.sql novo não foi rodado
  state.db = {
    hosts: Object.fromEntries(hosts.map(h => [h.ip, h])),
    stacks: Object.fromEntries(stacks.map(s => [s.vlan, s])),
    cores: cfg.cores || {}, papeis: cfg.papeis || {}, titulo: cfg.titulo || '',
  };
  state.log = log;
  state.presenca = Object.fromEntries(presenca.map(p => [p.ip, { visto: p.visto, mac: p.mac }]));
  state.agente = cfg.agente || null;
  synced = clone(state.db); pendingLog = []; dirty = false;
}

let onRemote = () => {};
async function reload() {
  try { await load(); onRemote(); } catch (e) { emit('erro', e.message); }
}

// Recarrega quando outra pessoa muda algo (Supabase Realtime). Espera o salvamento local terminar.
export function watch(callback) {
  onRemote = callback;
  let t = null;
  const later = () => { clearTimeout(t); t = setTimeout(() => (isBusy() ? later() : queue.then(reload)), 400); };
  const ch = sb.channel('collision');
  for (const table of ['hosts', 'stacks', 'config', 'presenca']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, later);
  ch.subscribe();
}

/* ---------- Sessão ---------- */
const userOf = u => u && { email: u.email, nome: u.user_metadata?.nome || u.email.split('@')[0] };
export async function currentUser() {
  const { data } = await sb.auth.getSession();
  return (state.user = userOf(data.session?.user));
}
export async function signIn(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid/i.test(error.message) ? 'E-mail ou senha incorretos.' : error.message);
  return (state.user = userOf(data.user));
}
export async function signOut() { await sb.auth.signOut(); state.user = null; }

// Nome do lab para a tela de login (antes de entrar). null se o banco ainda não tem a função nome_do_lab.
export async function labName() {
  try { const { data, error } = await sb.rpc('nome_do_lab'); return error ? null : (data || ''); }
  catch { return null; }
}
export const onSignedOut = fn => sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') fn(); });
