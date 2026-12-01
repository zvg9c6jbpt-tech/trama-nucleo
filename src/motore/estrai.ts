// Estrazione di persone e luogo da un titolo già scritto: porta di `R/estrazione.R::estrai_da_titolo`.
// Non scrive mai in un database: restituisce una proposta che l'utente accetta voce per voce.
import { indicizzaNome } from './compone.js';

const GENTILIZI: Record<string, string> = { greco: 'Grecia', fiorentino: 'Firenze', boemo: 'Boemia', castigliano: 'Castiglia', gallo: 'Francia' };

export interface Estrazione { tipo: 'vuoto' | 'collettivo' | 'nessuno' | 'definito'; nomi: string[]; alias: string[]; soprannomi: string[]; luoghi: string[]; scarti: string[] }

function classificaPezzo(pezzo: string): { tipo: 'alias' | 'soprannome' | 'luogo' | 'scarto'; valore: string } {
  const p = pezzo.trim(), pl = p.toLowerCase();
  if (/^alias\s+/.test(pl)) return { tipo: 'alias', valore: p.replace(/^alias\s+/i, '').trim() };
  if (/^(detto|detta)\s+/.test(pl)) return { tipo: 'soprannome', valore: p.replace(/^(detto|detta)\s+/i, '').trim() };
  if (Object.hasOwn(GENTILIZI, pl)) return { tipo: 'luogo', valore: GENTILIZI[pl]! };
  if (/^di\s+\S/.test(pl)) return { tipo: 'luogo', valore: p.replace(/^di\s+/i, '').trim() };
  return { tipo: 'scarto', valore: p };
}

/** `tipo`: vuoto (titolo assente), collettivo («Atti per diversi»: nessun nome), definito (circa/contro/su/di + nome), nessuno (fuori grammatica: non si tocca nulla). */
export function estraiDalTitolo(titolo: string | null): Estrazione {
  const r: Estrazione = { tipo: 'vuoto', nomi: [], alias: [], soprannomi: [], luoghi: [], scarti: [] };
  if (titolo == null || titolo.trim() === '') return r;
  if (/per diversi|\bdiversi\b/i.test(titolo)) return { ...r, tipo: 'collettivo' };
  const m = /\b(circa|contro|su|di)\s+/i.exec(titolo);
  if (!m) return { ...r, tipo: 'nessuno' };
  let resto = titolo.slice(m.index + m[0].length);
  const alias = (resto.match(/\([^)]*\)/g) ?? []).map(x => x.replace(/^\(|\)$/g, '').replace(/^alias\s+/i, '').trim());
  resto = resto.replace(/\([^)]*\)/g, '').trim();
  const pezzi = resto.split(',').map(x => x.trim()).filter(x => x !== '');
  const out: Estrazione = { tipo: 'definito', nomi: pezzi.length ? [pezzi[0]!] : [], alias, soprannomi: [], luoghi: [], scarti: [] };
  for (const pz of pezzi.slice(1)) {
    const c = classificaPezzo(pz);
    if (c.tipo === 'alias') out.alias.push(c.valore);
    else if (c.tipo === 'soprannome') out.soprannomi.push(c.valore);
    else if (c.tipo === 'luogo') out.luoghi.push(c.valore);
    else out.scarti.push(c.valore);
  }
  return out;
}

/** Ciò che mostra la maschera (`R/estrazione_server.R`): persone in forma «Cognome, Nome», il primo luogo, identità dubbia se il titolo è collettivo. */
export function propostaDalTitolo(titolo: string | null): { tipo: Estrazione['tipo']; persone: string[]; luogo: string | null; identitaDubbia: boolean } {
  const e = estraiDalTitolo(titolo);
  return { tipo: e.tipo, persone: e.nomi.map(indicizzaNome), luogo: e.luoghi[0] ?? null, identitaDubbia: e.tipo === 'collettivo' };
}
