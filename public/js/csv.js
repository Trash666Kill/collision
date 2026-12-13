// Exportação em CSV no formato que o Excel em português abre direto:
// separador ";", UTF-8 com BOM (acentos certos) e quebra de linha CRLF.

const SEP = ';';

// Um campo: entre aspas quando precisa; aspas internas viram "".
// Texto que começa com = + - @ ganha um apóstrofo, para a planilha não tratar como fórmula.
function cell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
  return /[";\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsv = (headers, rows) => '﻿' + [headers, ...rows].map(r => r.map(cell).join(SEP)).join('\r\n') + '\r\n';

// Data e hora locais, legíveis e ordenáveis: 2026-12-13 08:24
export function stamp(iso) {
  if (!iso) return '';
  const d = new Date(iso); if (isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Nome de arquivo seguro: "Lab 10.64" → "lab-10.64"
export const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '');

export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
