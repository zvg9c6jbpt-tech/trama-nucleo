// Le difformità: l'elenco unico di ciò che nel foglio non segue le regole del corpus d'oro (NORMALIZZAZIONE_LITE.md).
// Nasce dalle voci della revisione (correzioni e proposte del motore) più le mancanze; non cambia ciò che il motore corregge.
import type { RigaNormalizzata } from '../foglio/foglio.js';
import { TESTO_LIBERO, type Colonna } from './colonne.js';
import { classeDi, idPasso, passoApplicato, tipoDiProposta, type Decisioni, type Voce } from './revisione.js';
import { scomponiSegnatura } from './segnatura.js';

export type TipoDifformita = 'refuso' | 'mancanza' | 'campo mal compilato';
export type StatoDifformita = 'corretta' | 'da validare' | 'da decidere' | 'da correggere nel foglio';
export interface Difformita { riga: number; segnatura: string; colonna: Colonna; tipo: TipoDifformita; cosa: string; attuale: string; suggerimento: string | null; regola: string; stato: StatoDifformita }

/** «D23» da «… (D23)»; con più numeri «D20, D33»; senza numero, la stringa vuota. */
export function regolaDi(testo: string): string {
  const m = /\((D\d+(?:\s*,\s*D\d+)*)\)/.exec(testo);
  return m ? m[1]!.replace(/\s*,\s*/g, ', ') : '';
}
/** Le frasi del motore che non portano il numero D: la regola del corpus d'oro da cui discendono. */
const NUMERO_D: [RegExp, string][] = [
  [/^NFC,/, 'D1'],
  [/^(segnaposto|senza cognome: non è)/, 'D3'],
  [/^duplicato/, 'D4'],
  [/^luogo nella lingua del paese/, 'D7, D8'],
  [/non è nella lista dei luoghi/, 'D9'],
  [/^nomi discordi/, 'D11'],
  [/^«S\.» da sciogliere/, 'D23, D26'],
];
/** Il numero D di una frase del motore: quello scritto fra parentesi, altrimenti quello della tabella; gli spazi doppi nel testo libero sono D16. */
export function regolaDelMotore(testo: string, colonna: Colonna): string {
  if (/^«S\.» sciolto/.test(testo)) return 'D23, D26'; // lo scioglimento (D23) e il genere dal dizionario dei santi (D26)
  const scritta = regolaDi(testo); if (scritta) return scritta;
  if (testo === 'spazi doppi e ai bordi' && TESTO_LIBERO.has(colonna)) return 'D16';
  return NUMERO_D.find(([re]) => re.test(testo))?.[1] ?? '';
}
const senzaRegola = (testo: string): string => testo.replace(/\s*\(D\d+(?:\s*,\s*D\d+)*\)\s*$/, '');

/** Le colonne dei quattro campi fondamentali (R/ricerca.R::campi_core): una scheda senza questi dati ha una mancanza. */
const MANCANZE: { colonna: Colonna; cosa: string; vuota: (r: RigaNormalizzata['riga']) => boolean }[] = [
  { colonna: 'Titolo', cosa: 'senza titolo e senza persone', vuota: r => !(r.Titolo ?? '').trim() && !(r['Persone citate o indicizzate'] ?? '').trim() },
  { colonna: 'Estremo remoto', cosa: 'senza data', vuota: r => !(r['Estremo remoto'] ?? '').trim() },
  { colonna: 'Luoghi citati o indicizzati', cosa: 'senza luogo', vuota: r => !(r['Luoghi citati o indicizzati'] ?? '').trim() },
  { colonna: 'Soggettario', cosa: 'senza reato', vuota: r => !(r.Soggettario ?? '').trim() },
];
/** Proposte che non offrono una scelta: il foglio va corretto da chi l'ha compilato. */
const SENZA_SCELTA = new Set(['Date', 'Segnaposto']);

export function difformita(righe: RigaNormalizzata[], decisioni: Decisioni): Difformita[] {
  const out: Difformita[] = [];
  for (const r of righe) {
    const segnatura = (r.riga.Segnatura ?? '').trim() || `riga ${r.numero}`;
    const base = { riga: r.numero, segnatura };
    if (r.respinta) {
      const i = r.respinta.indexOf(': ');
      const colonna = (i > 0 ? r.respinta.slice(0, i) : 'Segnatura') as Colonna;
      const cosa = i > 0 ? r.respinta.slice(i + 2) : r.respinta;
      out.push({ ...base, colonna, tipo: 'campo mal compilato', cosa: senzaRegola(cosa), attuale: r.riga[colonna] ?? '', suggerimento: null, regola: regolaDelMotore(cosa, colonna), stato: 'da correggere nel foglio' });
    }
    for (const m of r.modifiche) {
      const applicata = passoApplicato(decisioni, idPasso(r.numero, m.colonna, m.regola), m.regola);
      out.push({ ...base, colonna: m.colonna, tipo: classeDi(m.regola) === 'forma' ? 'refuso' : 'campo mal compilato', cosa: senzaRegola(m.regola), attuale: m.prima, suggerimento: m.dopo, regola: regolaDelMotore(m.regola, m.colonna), stato: applicata ? 'corretta' : 'da validare' });
    }
    for (const p of r.proposte) {
      const senzaScelta = SENZA_SCELTA.has(tipoDiProposta(p.testo));
      out.push({ ...base, colonna: p.colonna, tipo: 'campo mal compilato', cosa: senzaRegola(p.testo), attuale: r.riga[p.colonna] ?? '', suggerimento: null, regola: regolaDelMotore(p.testo, p.colonna), stato: senzaScelta ? 'da correggere nel foglio' : 'da decidere' });
    }
    for (const k of mancanzeDi(r)) out.push({ ...base, colonna: k.colonna, tipo: 'mancanza', cosa: k.cosa, attuale: '', suggerimento: null, regola: '', stato: 'da correggere nel foglio' });
  }
  return out;
}

/** I campi fondamentali vuoti di una riga. Le righe senza segnatura sono note, non fascicoli; quelle respinte hanno già il loro motivo. */
const mancanzeDi = (r: RigaNormalizzata) => (r.riga.Segnatura ?? '').trim() && !r.respinta ? MANCANZE.filter(k => k.vuota(r.riga)) : [];
/** Quante mancanze ha il foglio: la schermata di revisione le somma a «da correggere nel tuo foglio», come il foglio «Da correggere». */
export const contaMancanze = (righe: RigaNormalizzata[]): number => righe.reduce((n, r) => n + mancanzeDi(r).length, 0);

/** Una correzione accettata che non esce come l'elenco mostrava (dipendeva da una respinta): resta da validare nel foglio. */
export function daAvviso(v: Voce, perche: string): Difformita {
  return { riga: v.riga, segnatura: v.segnatura.trim() || `riga ${v.riga}`, colonna: v.colonna, tipo: 'campo mal compilato', cosa: `correzione accettata che ${perche}: ${senzaRegola(v.motivo)}`, attuale: v.prima, suggerimento: v.dopo, regola: regolaDelMotore(v.motivo, v.colonna), stato: 'da validare' };
}

const RANGO = ['', 'bis', 'ter', 'quater', 'quinquies', 'sexies', 'septies', 'octies', 'novies', 'decies'];
const rango = (s: string): number => { const k = RANGO.indexOf(s.replace(/^\s*-/, '').toLowerCase()); return k >= 0 ? k : RANGO.length; };
const chiave = (d: Difformita) => {
  const s = scomponiSegnatura(d.segnatura);
  return { senza: s.busta === null, busta: s.busta ?? 0, sb: rango(s.bustaSuffisso), fascicolo: s.fascicolo ?? 0, sf: rango(s.fascicoloSuffisso) };
};

/** In ordine di consultazione: busta, suffisso, fascicolo, suffisso (numerico, non alfabetico); senza segnatura in fondo, poi per riga. */
export function ordinaPerSegnatura(d: Difformita[]): Difformita[] {
  return [...d].sort((a, b) => {
    const x = chiave(a), y = chiave(b);
    return Number(x.senza) - Number(y.senza) || x.busta - y.busta || x.sb - y.sb || x.fascicolo - y.fascicolo || x.sf - y.sf || a.riga - b.riga;
  });
}
