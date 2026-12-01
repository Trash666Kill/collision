// Exportação e importação de hosts em CSV (separador ; para o Excel em português).
import { ipNum, parseIP } from './plan.js';

export const COLS = ['ip', 'hostname', 'funcao', 'mac', 'so', 'responsavel', 'status', 'notas', 'vinculo'];
export function toCSV(hosts) {
  const q = v => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = Object.values(hosts).sort((a, b) => ipNum(a.ip) - ipNum(b.ip)).map(h => [...COLS.map(c => h[c]), parseIP(h.ip).vlan, h.atualizado, h.por].map(q).join(';'));
  return '\ufeff' + [...COLS, 'vlan', 'atualizado', 'por'].join(';') + '\r\n' + rows.join('\r\n');
}
export function parseCSV(txt) {
  txt = txt.replace(/^\ufeff/, '');
  const sep = (txt.split('\n')[0].match(/;/g) || []).length >= (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let r = [], f = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c === '"') { if (txt[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === sep) { r.push(f); f = ''; } else if (c === '\n') { r.push(f); rows.push(r); r = []; f = ''; } else if (c !== '\r') f += c;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  const [head, ...body] = rows.filter(x => x.some(y => y.trim()));
  if (!head) return [];
  const norm = s => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const idx = head.map(norm);
  if (!idx.includes('ip')) throw new Error('O CSV precisa de uma coluna "ip" no cabeçalho.');
  return body.map(r => Object.fromEntries(COLS.map(c => [c, (r[idx.indexOf(c)] ?? '').trim()])));
}
