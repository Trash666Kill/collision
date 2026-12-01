// Utilitários de DOM, texto e armazenamento do navegador.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = id => document.getElementById(id);
export const KEY = 'inv-lab-1064';
export const ls = { get(k) { try { return JSON.parse(localStorage.getItem(KEY + ':' + k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(KEY + ':' + k) : localStorage.setItem(KEY + ':' + k, JSON.stringify(v)); } catch {} } };
export const fmt = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';

export const stamp = () => new Date().toISOString().slice(0, 10);
export function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
