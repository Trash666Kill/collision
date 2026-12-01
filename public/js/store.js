// Estado do inventário e todas as operações sobre ele.
// Fonte publicada: public/inventario.json. Edições ficam no localStorage ("work")
// até o usuário baixar o arquivo novo e publicá-lo pelo Git.
import { parseIP, cleanHost, cleanStack, mgmtIP, ROLE, STN, ipNum, InvError } from './plan.js';
import { ls } from './util.js';

export const state = {
  db: { hosts: {}, stacks: {}, cores: {}, papeis: {} },   // hosts por IP, stacks por VLAN, cores do mapa, nomes de posição
  log: [],          // histórico, mais recente primeiro
  pend: 0,          // alterações locais ainda não publicadas
  baseHash: null,   // impressão do inventario.json publicado em que as edições se baseiam
  fileOk: false,    // o inventario.json publicado foi encontrado?
  user: ls.get('user') || '',
};

export const me = () => state.user || 'anônimo';
export const canon = o => JSON.stringify(o);
export const hashOf = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
export const fromFile = j => ({ hosts: Object.fromEntries((j.hosts || []).map(h => [h.ip, h])), stacks: Object.fromEntries((j.stacks || []).map(s => [s.vlan, s])), cores: j.cores || {}, papeis: j.papeis || {} });
export function persist() { state.pend++; ls.set(WORK_KEY, { base: state.baseHash, pend: state.pend, hosts: state.db.hosts, stacks: state.db.stacks, cores: state.db.cores, papeis: state.db.papeis, log: state.log, pendente: null }); }
export function addLog(acao, alvo, antes, depois) { state.log.unshift({ em: new Date().toISOString(), por: me(), acao, alvo: String(alvo), antes: antes ?? null, depois: depois ?? null }); state.log.length = Math.min(state.log.length, 500); }
export function fileText() {
  return JSON.stringify({
    versao: 1, atualizado: new Date().toISOString(),
    hosts: Object.values(state.db.hosts).sort((a, b) => ipNum(a.ip) - ipNum(b.ip)),
    stacks: Object.values(state.db.stacks).sort((a, b) => a.vlan - b.vlan),
    cores: state.db.cores || {},
    papeis: state.db.papeis || {},
    log: state.log,
  }, null, 2) + '\n';
}
// Cria, atualiza, move ou remove o registro de gerência ligado a um host de serviço.
// rec = estado novo do serviço (null se removido); old = estado anterior; opt = false desliga.
export function syncMgmt(rec, old, opt) {
  if (opt === false) return;
  const oldM = old ? mgmtIP(old.ip) : null, newM = rec ? mgmtIP(rec.ip) : null;
  const linked = oldM && state.db.hosts[oldM]?.vinculo === old.ip ? state.db.hosts[oldM] : null;
  if (linked && oldM !== newM) { delete state.db.hosts[oldM]; if (!newM) addLog('remover (gerência)', oldM, linked, null); }
  if (!newM) return;
  const target = state.db.hosts[newM], base = target || linked || null;
  const auto = n => n.slice(0, 58).replace(/[.-]+$/, '') + '-mgmt';
  const keepName = base?.hostname && (!old || base.hostname !== auto(old.hostname));
  const pr = parseIP(newM), funcao = base?.funcao && !base.funcao.startsWith('Gerência') ? base.funcao : roleLabel(pr.t, pr.stack, pr.pos);
  const m = cleanHost({ ip: newM, hostname: keepName ? base.hostname : auto(rec.hostname), funcao, mac: base?.mac, so: base?.so, responsavel: rec.responsavel, status: rec.status, notas: base?.notas, vinculo: rec.ip });
  const same = base && JSON.stringify({ ...base, atualizado: 0, por: 0 }) === JSON.stringify({ ...m, atualizado: 0, por: 0 });
  if (same && target) return;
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
    const rec = { ...h, atualizado: new Date().toISOString(), por: me() };
    state.db.hosts[h.ip] = rec; if (moving) delete state.db.hosts[from];
    addLog(moving ? 'mover' : old ? 'editar' : 'criar', moving ? `${from} → ${h.ip}` : h.ip, old, rec);
    syncMgmt(rec, old, b.ger); persist();
    return rec;
  },
  delHost(ip, comGerencia = true) { const old = state.db.hosts[ip]; addLog('remover', ip, old, null); delete state.db.hosts[ip]; if (comGerencia) syncMgmt(null, old); persist(); },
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
  import(payload) {
    const errors = [], now = new Date().toISOString(), H = [], S = [];
    (payload.hosts || []).forEach((x, i) => { try { H.push(cleanHost(x)); } catch (e) { errors.push(`Host ${i + 1} (${x?.ip ?? '?'}): ${e.message}`); } });
    (payload.stacks || []).forEach((x, i) => { try { S.push(cleanStack(x)); } catch (e) { errors.push(`Stack ${i + 1} (${x?.vlan ?? '?'}): ${e.message}`); } });
    if (errors.length) { const e = new Error(`${errors.length} linha(s) inválida(s); nada foi gravado.`); e.errors = errors.slice(0, 50); throw e; }
    if (payload.mode === 'replace') state.db = { hosts: {}, stacks: {}, cores: state.db.cores, papeis: state.db.papeis };
    H.forEach(h => state.db.hosts[h.ip] = { ...h, atualizado: now, por: me() });
    S.forEach(s => state.db.stacks[s.vlan] = { ...s, atualizado: now, por: me() });
    addLog(payload.mode === 'replace' ? 'importar (substituir)' : 'importar (mesclar)', `${H.length} hosts, ${S.length} stacks`, null, null); persist();
    return { hosts: H.length, stacks: S.length };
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

/* ---------- Consultas ---------- */
export const hostsIn = t => Object.values(state.db.hosts).filter(h => parseIP(h.ip).t === t);
export const hostsInStack = (t, i) => Object.values(state.db.hosts).filter(h => { const p = parseIP(h.ip); return p.t === t && p.stack === i; });
export const stackName = v => { const t = Math.floor(v / 100), own = state.db.stacks[v]?.nome || STN[v]; if (own || !(t === 20 || t === 21)) return own || ''; const svc = state.db.stacks[v + 200]?.nome || STN[v + 200]; return svc ? 'Gerência: ' + svc : ''; };
export const nextFreeClass = t => { for (let h = 2; h < 255; h++) if (!state.db.hosts[`10.64.${t}.${h}`]) return `10.64.${t}.${h}`; return null; };
export const nextFreeStack = t => { for (let i = 0; i < 32; i++) if (!stackName(t * 100 + i) && !hostsInStack(t, i).length) return i; return null; };


/* ---------- Carregar, publicar, descartar ---------- */
const WORK_KEY = 'work';

// Lê o inventario.json publicado e decide entre ele e a cópia local.
// Devolve um aviso para mostrar ao usuário ('' quando não há nada a dizer).
export async function load() {
  state.fileOk = false; state.baseHash = null;
  let file = null, aviso = '';
  try {
    const r = await fetch('inventario.json', { cache: 'no-store' });
    if (r.ok) { file = JSON.parse(await r.text()); state.baseHash = hashOf(canon(file)); state.fileOk = true; }
  } catch { /* aberto do disco ou arquivo ausente: segue só com a cópia local */ }

  const w = ls.get(WORK_KEY);
  if (w && state.fileOk && w.pendente && w.pendente === state.baseHash) { ls.set(WORK_KEY, null); aviso = 'publicado'; }

  const work = ls.get(WORK_KEY);
  if (work) {
    state.db = { hosts: work.hosts || {}, stacks: work.stacks || {}, cores: work.cores || {}, papeis: work.papeis || {} };
    state.log = work.log || []; state.pend = work.pend || 1;
    if (state.fileOk && work.base !== state.baseHash) aviso = 'conflito';
  } else {
    state.pend = 0;
    if (file) { state.db = fromFile(file); state.log = file.log || []; }
    else { state.db = { hosts: {}, stacks: {}, cores: {}, papeis: {} }; state.log = []; }
  }
  if (!state.fileOk) aviso = 'sem-arquivo';
  return aviso;
}

// Texto do inventario.json para baixar; guarda a impressão para reconhecer a publicação depois.
export function exportFile() {
  const txt = fileText();
  const w = ls.get(WORK_KEY);
  if (w) { w.pendente = hashOf(canon(JSON.parse(txt))); ls.set(WORK_KEY, w); }
  return txt;
}

export function discard() { ls.set(WORK_KEY, null); }

export function setUser(name) { state.user = name.trim().slice(0, 40); ls.set('user', state.user || null); }
