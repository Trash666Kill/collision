// Plano de endereçamento do Lab 10.64: faixas, papéis de cada posição e validação.
// Módulo puro (sem DOM): pode ser testado ou reaproveitado fora da página.

export const Z = {
  20: ['Zona 20, gerência da zona 22', 'Espelho: a stack N daqui gerencia a stack N da .22'],
  21: ['Zona 21, gerência da DMZ', 'Espelho: a stack N daqui gerencia a stack N da .23'],
  22: ['Zona 22, VMs + containers', 'Uma stack /29 por aplicação; BitTorrent isolado na 2231'],
  23: ['Zona 23, DMZ', 'Um serviço exposto por stack'],
};
export const I = {
  14: ['Wi-Fi', 'Controladora e access points', 'IP fixo; APs por reserva DHCP'],
  16: ['Out-of-Band', 'IPMI/iDRAC, nobreak, PDU', 'IP fixo'],
  17: ['Hypervisors', 'Gerência dos hosts físicos', 'IP fixo'],
};
export const U = { 200: ['Workstations', 'Estações de trabalho do lab', 'DHCP + reservas'] };

export const OFF = [
  ['+0', 'Endereço de rede', 'não usar'], ['+1', 'Gateway', 'firewall'], ['+2', 'Aplicação', 'app'],
  ['+3', 'Banco de dados', 'db'], ['+4', 'Worker / jobs', 'worker'], ['+5', 'Cópia green', 'app-green'],
  ['+6', 'Reserva', ''], ['+7', 'Broadcast', 'não usar'],
];
export const OFFM = ['Endereço de rede', 'Gateway (Edge)', 'Switch 1', 'Switch 2', 'Switch 3', 'Switch 4', 'Switch 5', 'Broadcast'];
export const EDGE = ['Endereço de rede', 'Gateway = IP virtual do Edge', 'Edge nó A', 'Edge nó B (HA)', 'Reserva', 'Reserva', 'Reserva', 'Broadcast'];

export const L = { mgz: 'Infraestrutura', svc: 'Serviços', svcx: 'Serviços (reservada)', inf: 'Infraestrutura', infr: 'Infraestrutura (reservada)', usr: 'Usuários', usrr: 'Usuários (reservada)', free: 'Livre' };
export const SUP = { mgz: '10.64.12.0/22', svc: '10.64.20.0/22', svcx: '10.64.20.0/22', inf: '10.64.12.0/22 + 10.64.16.0/22', infr: '10.64.12.0/22 + 10.64.16.0/22', usr: '10.64.200.0/22', usrr: '10.64.200.0/22' };
export const SN = { 12: 'Edge', 13: 'Switches', 14: 'Wi-Fi (APs)', 15: 'Reserva', 16: 'Out-of-Band', 17: 'Hypervisors', 18: 'Reserva', 19: 'Reserva', 20: 'Gerência da .22', 21: 'Gerência da DMZ', 22: 'VMs + containers', 23: 'DMZ', 200: 'Workstations', 201: 'Reserva', 202: 'Reserva', 203: 'Reserva' };
// Nomes de stack de fábrica; nomes gravados no inventário têm prioridade.
export const STN = { 1200: 'Edge', 1300: 'Switches 1–5', 2000: 'Gerência App 1', 2001: 'Gerência App 2', 2031: 'Gerência BitTorrent', 2100: 'Gerência serviço 1', 2200: 'Aplicação 1', 2201: 'Aplicação 2', 2231: 'BitTorrent', 2300: 'Serviço exposto 1' };
export const LAY = [
  ['Infraestrutura', '10.64.12.0/22 + 10.64.16.0/22', 'Gerência por tipo de equipamento', [12, 13, 14, 15, 16, 17, 18, 19]],
  ['Serviços', '10.64.20.0/22', 'VLAN = octeto + nº da stack · gerência espelhada em .20 e .21', [22, 23]],
  ['Usuários', '10.64.200.0/22', 'VLAN = 3º octeto', [200, 201, 202, 203]],
];

export const ty = t => (t === 12 || t === 13) ? 'mgz' : Z[t] ? 'svc' : (t >= 24 && t <= 40) ? 'svcx' : I[t] ? 'inf' : (t === 15 || t === 18 || t === 19) ? 'infr' : U[t] ? 'usr' : (t >= 201 && t <= 203) ? 'usrr' : 'free';
export const ZS = t => t === 12 || t === 13 || (t >= 20 && t <= 40);   // faixas divididas em stacks /29
export const ACTIVE = k => k === 'mgz' || k === 'svc' || k === 'inf' || k === 'usr';
export const ROLE = (z, f) => z === 12 ? EDGE[f] : z === 13 ? OFFM[f] : (z === 20 || z === 21) && f >= 2 && f <= 6 ? 'Gerência: ' + OFF[f][1].toLowerCase() : OFF[f][1];
export const STATUS = ['ativo', 'reservado', 'desativado'];
export const ipNum = ip => String(ip).split('.').reduce((a, x) => a * 256 + Number(x), 0);

export function parseIP(ip) {
  const m = String(ip ?? '').trim().match(/^10\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return { err: 'IP inválido: use o formato 10.64.x.x' };
  const [s, t, h] = m.slice(1).map(Number);
  if (s > 255 || t > 255 || h > 255) return { err: 'Octeto acima de 255' };
  const p = { ip: `10.${s}.${t}.${h}`, s, t, h, k: ty(t) };
  if (ZS(t)) return { ...p, zone: true, stack: h >> 3, pos: h & 7, vlan: t * 100 + (h >> 3) };
  return { ...p, zone: false, vlan: t };
}

// Sub-rede do IP pelo plano: /29 nas faixas em stacks, /24 nas classes.
// { prefixo: 29, mascara: '255.255.255.248', rede: '10.64.22.0/29', gateway: '10.64.22.1', broadcast: '10.64.22.7' }
export function redeDe(ip) {
  const p = parseIP(ip);
  if (p.err) return null;
  const prefixo = p.zone ? 29 : 24, base = p.zone ? p.h & ~7 : 0, fim = p.zone ? base + 7 : 255;
  const mask = (0xffffffff << (32 - prefixo)) >>> 0;
  const a = `10.${p.s}.${p.t}.`;
  return { prefixo, mascara: [24, 16, 8, 0].map(n => (mask >>> n) & 255).join('.'), rede: `${a}${base}/${prefixo}`, gateway: a + (base + 1), broadcast: a + fim };
}

// Um IP pode receber um host? Bloqueia rede, gateway, broadcast e faixas não ativadas.
export function checkHostIP(ip) {
  const p = parseIP(ip);
  if (p.err) return p;
  if (p.s !== 64) return { err: 'Este inventário cobre só o lab 10.64.0.0/16' };
  if (!ACTIVE(p.k)) return { err: `10.64.${p.t}.0/24 está ${p.k === 'free' ? 'fora do plano' : 'reservada'}: ative a faixa no plano antes de registrar hosts` };
  const f = p.zone ? p.pos : p.h === 0 ? 0 : p.h === 255 ? 7 : p.h === 1 ? 1 : -1;
  if (f === 0) return { err: `${p.ip} é o endereço de rede${p.zone ? ' da stack' : ''}` };
  if (f === 7) return { err: `${p.ip} é o broadcast${p.zone ? ' da stack' : ''}` };
  if (f === 1) return { err: `${p.ip} é o gateway (Edge)` };
  return p;
}

export class InvError extends Error { constructor(m, status = 400) { super(m); this.status = status; } }
export const str = (b, k, n) => String(b?.[k] ?? '').trim().slice(0, n);

export function cleanHost(b) {
  const p = checkHostIP(b?.ip);
  if (p.err) throw new InvError(p.err);
  const hostname = str(b, 'hostname', 63).toLowerCase();
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(hostname)) throw new InvError('Hostname obrigatório: só letras, números, ponto e hífen');
  const mac = str(b, 'mac', 17).toLowerCase().replace(/-/g, ':');
  if (mac && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) throw new InvError('MAC inválido (ex.: 00:1a:2b:3c:4d:5e)');
  return {
    ip: p.ip, hostname, apelido: str(b, 'apelido', 60), funcao: str(b, 'funcao', 80), mac, so: str(b, 'so', 60),
    responsavel: str(b, 'responsavel', 60), status: STATUS.includes(b.status) ? b.status : 'ativo', notas: str(b, 'notas', 500),
    vinculo: (v => v && !parseIP(v).err ? parseIP(v).ip : '')(str(b, 'vinculo', 15)),
    maquina: (v => {
      if (!v) return '';
      const m = parseIP(v);
      if (m.err || m.s !== 64) throw new InvError('Máquina física: use o IP de um host do lab (10.64.x.x)');
      if (m.ip === p.ip) throw new InvError('Um host não pode rodar nele mesmo');
      return m.ip;
    })(str(b, 'maquina', 15)),
    extras: cleanExtras(b?.extras, p.ip),
  };
}

// Gerência espelhada: o host de serviço 10.64.22.H é gerenciado por 10.64.20.H (23 → 21), mesma posição na stack.
export const mgmtIP = ip => { const p = parseIP(ip); return !p.err && p.s === 64 && (p.t === 22 || p.t === 23) && p.pos >= 2 && p.pos <= 6 ? `10.64.${p.t - 2}.${p.h}` : null; };

// IPs adicionais do host: [{ ip, rotulo, mac? }], cada um válido pelo plano e sem repetição.
function cleanExtras(list, principal) {
  if (!Array.isArray(list)) return [];
  const vistos = new Set([principal]), out = [];
  for (const e of list) {
    const raw = String(e?.ip ?? '').trim();
    if (!raw) continue;
    const p = checkHostIP(raw);
    if (p.err) throw new InvError(`IP adicional ${raw}: ${p.err}`);
    if (vistos.has(p.ip)) throw new InvError(`O IP ${p.ip} aparece mais de uma vez neste host`);
    vistos.add(p.ip);
    const mac = String(e.mac ?? '').trim().toLowerCase().replace(/-/g, ':');
    if (mac && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) throw new InvError(`MAC inválido no IP adicional ${p.ip}`);
    out.push({ ip: p.ip, rotulo: String(e.rotulo ?? '').trim().slice(0, 30), ...(mac ? { mac } : {}) });
  }
  if (out.length > 32) throw new InvError('No máximo 32 IPs adicionais por host');
  return out;
}

export function cleanStack(b) {
  const v = Number(b?.vlan), t = Math.floor(v / 100), i = v % 100;
  if (!Number.isInteger(v) || !ZS(t) || i > 31 || !ACTIVE(ty(t))) throw new InvError('VLAN de stack inválida (use 1200–1331 ou 2000–2331)');
  const nome = str(b, 'nome', 60);
  if (!nome) throw new InvError('Dê um nome à stack');
  return { vlan: v, nome, responsavel: str(b, 'responsavel', 60), notas: str(b, 'notas', 500) };
}

// Camada visual de um terceiro octeto: 'inf', 'svc', 'usr' ou '' (fora do plano).
export const layerOf = t => { const k = ty(t); return k === 'svc' || k === 'svcx' ? 'svc' : k.startsWith('usr') ? 'usr' : k === 'free' ? '' : 'inf'; };
// Capacidade de hosts de uma faixa: 32 stacks × 5 ou uma /24.
export const CAP = t => ZS(t) ? 160 : 253;
