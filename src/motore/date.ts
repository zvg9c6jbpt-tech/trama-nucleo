// Estremi (D18): «aaaa», «mese aaaa» (minuscolo) e «aaaa-mm-gg». L'anno resta in 1200–1899 come default (D6).
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const due = (n: number | string) => String(n).padStart(2, '0');

export interface EsitoData { valore: string; proposta?: string }

export function normalizzaEstremo(v: string): EsitoData {
  const t = v.trim();
  if (t === '') return { valore: '' };
  let m = /^(\d{4})\.0$/.exec(t);                                   // «1555.0» arrivato da Excel
  if (m) return { valore: m[1]! };
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);                      // «1625-1-9» → «1625-01-09»
  if (m) return { valore: `${m[1]}-${due(m[2]!)}-${due(m[3]!)}` };
  m = /^(\d{4})-(\d{1,2})$/.exec(t);                                // «1644-03» → «marzo 1644»
  if (m && +m[2]! >= 1 && +m[2]! <= 12) return { valore: `${MESI[+m[2]! - 1]} ${m[1]}` };
  m = /^([A-Za-zÀ-ÿ]+)\s+(\d{4})$/.exec(t);                         // «Marzo 1644» → «marzo 1644»
  if (m && MESI.includes(m[1]!.toLowerCase())) return { valore: `${m[1]!.toLowerCase()} ${m[2]}` };
  return { valore: t };
}

/** D30: un estremo recente uguale al remoto si toglie. */
export const recenteUgualeRemoto = (recente: string, remoto: string): boolean => recente.trim() !== '' && recente.trim() === remoto.trim();

/** L'anno di un estremo («1644», «marzo 1644», «1644-03-12»), se c'è. */
export const annoDi = (v: string): number | null => { const m = /(\d{4})/.exec(v); return m ? Number(m[1]) : null; };
