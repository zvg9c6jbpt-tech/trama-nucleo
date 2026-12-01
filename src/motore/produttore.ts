// Soggetto produttore: l'ente è «Inquisizione di <Città>»; la forma lunga si riscrive, i doppioni si tolgono, ogni altro ente resta.
// Solo Roma è «Sant'Uffizio» (eccezione del profilo).
import { profilo } from './dati.js';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const { ente, preposizione, prefisso_lungo: lungo, eccezioni } = profilo.produttore;

export function produttoreCanonico(x: string): string {
  let v = x.trim();
  v = v.replace(new RegExp(`^${esc(lungo)}\\s*${esc(ente)}\\s+${esc(preposizione)}\\s+`, 'i'), `${ente} ${preposizione} `);
  const m = new RegExp(`^${esc(ente)}\\s+${esc(preposizione)}\\s+(.+)$`, 'i').exec(v);
  if (m) v = `${ente} ${preposizione} ${m[1]!.charAt(0).toUpperCase()}${m[1]!.slice(1)}`;
  for (const [citta, forma] of Object.entries(eccezioni)) v = v.replace(new RegExp(`^${esc(ente)}\\s+${esc(preposizione)}\\s+${esc(citta)}$`, 'i'), forma);
  return v;
}

/** La città di un archivio: «Archivio Storico Diocesano di Napoli» → «Napoli» (come `localita_archivio`). */
export function localitaArchivio(archivio: string): string | null {
  const m = /^(.*?)\s+di\s+([A-ZÀ-Ý][^ ]*(?: [A-ZÀ-Ý][^ ]*)*)$/u.exec(archivio.trim());
  return m ? m[2]! : null;
}
