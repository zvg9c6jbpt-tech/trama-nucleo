// La revisione: ogni correzione del motore diventa una «voce» che l'utente può applicare, validare o respingere.
// Le correzioni di forma (spazi, maiuscole, apostrofi, separatori) partono applicate; quelle che interpretano il contenuto vanno validate.
import type { RigaNormalizzata } from '../foglio/foglio.js';
import type { Colonna } from './colonne.js';

export type Classe = 'forma' | 'contenuto' | 'decidere';
export interface Voce { id: string; cella: string; riga: number; segnatura: string; colonna: Colonna; classe: Classe; tipo: string; prima: string; dopo: string | null; motivo: string }
export interface Decisioni { passi: Record<string, 'applica' | 'respingi'>; mano: Record<string, string> }

export const idCella = (riga: number, colonna: Colonna): string => `${riga}|${colonna}`;
export const idPasso = (riga: number, colonna: Colonna, regola: string): string => `${riga}|${colonna}|${regola}`;
export const idProposta = (riga: number, colonna: Colonna, n: number): string => `${riga}|${colonna}|?${n}`;

/** Regole di forma → frase italiana del tipo di problema. */
const FORMA: Record<string, string> = {
  'NFC, spazi strani e caratteri invisibili': 'Caratteri strani',
  'spazi doppi e ai bordi': 'Spazi doppi',
  'apostrofo dritto (D2)': 'Apostrofi',
  "maiuscola dopo l'apostrofo (D31)": 'Maiuscole',
  '«;» e «:» fuori dalle parentesi diventano «|»': 'Separatori',
  '«|» senza spazi attorno': 'Separatori',
  'Lingua: minuscole e «; »': 'Lingua',
  'maiuscole dei nomi come nelle Persone (D11)': 'Maiuscole',
  'maiuscole del vocabolario': 'Maiuscole',
  'segnatura: forma e archivio del foglio': 'Segnatura',
};
/** Regole di contenuto → frase italiana. Una regola assente da qui vale «Altre correzioni» e va validata. */
const CONTENUTO: Record<string, string> = {
  "«S.» sciolto in San, Santo, Santa o Sant' (D23)": 'Santi sciolti («S.»)',
  '«S.» sciolto (santo del dizionario)': 'Santi sciolti («S.»)',
  "«S.» sciolto in San, Santo, Santa o Sant'": 'Santi sciolti («S.»)',
  "produttore nella forma della guida (solo Roma è «Sant'Uffizio»)": 'Produttore',
  "il luogo di conservazione è l'ente, non la città": 'Luogo di conservazione',
  'luogo tolto: decisione «Elimina» (D9)': 'Luoghi',
  'luogo nella lingua del paese (Locale (Italiano))': 'Luoghi',
  'grafia del luogo come nella lista dei luoghi': 'Luoghi',
  'soggettario: classi della Guida (D20, D33)': 'Soggettario',
  'estremo: forma ammessa (D18)': 'Date',
  'estremo recente uguale al remoto: si toglie (D30)': 'Date',
  'connettore del titolo («circa», «contro»)': 'Titolo',
};

export const classeDi = (regola: string): 'forma' | 'contenuto' => (regola in FORMA ? 'forma' : 'contenuto');
export const tipoDi = (regola: string): string => FORMA[regola] ?? CONTENUTO[regola] ?? (regola.startsWith('tipologia fuori dalla guida') ? 'Tipologia' : 'Altre correzioni');

export function tipoDiProposta(testo: string): string {
  if (/^duplicato/.test(testo)) return 'Duplicati';
  if (/^(luogo|forma italiana)/.test(testo)) return 'Luoghi';
  if (/^«S\.» da sciogliere/.test(testo)) return 'Santi sciolti («S.»)';
  if (/^segnaposto/.test(testo)) return 'Segnaposto';
  if (/nom[ei]|discord/.test(testo)) return 'Nomi discordi';
  if (/anno|data|estremo/.test(testo)) return 'Date';
  return 'Da decidere';
}

/** Tutte le correzioni e le proposte del foglio, nell'ordine delle righe. Si parte dal passaggio completo (tutto applicato). */
export function vociDiRevisione(righe: RigaNormalizzata[]): Voce[] {
  const voci: Voce[] = [];
  for (const r of righe) {
    const segnatura = r.riga.Segnatura ?? '';
    for (const m of r.modifiche) voci.push({ id: idPasso(r.numero, m.colonna, m.regola), cella: idCella(r.numero, m.colonna), riga: r.numero, segnatura, colonna: m.colonna, classe: classeDi(m.regola), tipo: tipoDi(m.regola), prima: m.prima, dopo: m.dopo, motivo: m.regola });
    const n = new Map<string, number>();
    for (const p of r.proposte) {
      const k = n.get(p.colonna) ?? 0; n.set(p.colonna, k + 1);
      voci.push({ id: idProposta(r.numero, p.colonna, k), cella: idCella(r.numero, p.colonna), riga: r.numero, segnatura, colonna: p.colonna, classe: 'decidere', tipo: tipoDiProposta(p.testo), prima: r.riga[p.colonna] ?? '', dopo: null, motivo: p.testo });
    }
  }
  return voci;
}

/** Il passo si applica se l'utente l'ha accettato; senza decisione, solo se è di forma. */
export function passoApplicato(d: Decisioni, id: string, regola: string): boolean {
  const x = d.passi[id];
  return x ? x === 'applica' : classeDi(regola) === 'forma';
}

/** Le decisioni arrivano dalla pagina: si tiene solo ciò che ha la forma giusta. */
export function leggiDecisioni(x: unknown): Decisioni {
  const out: Decisioni = { passi: {}, mano: {} };
  if (!x || typeof x !== 'object') return out;
  const { passi, mano } = x as { passi?: unknown; mano?: unknown };
  if (passi && typeof passi === 'object') for (const [k, v] of Object.entries(passi)) if (v === 'applica' || v === 'respingi') out.passi[k] = v;
  if (mano && typeof mano === 'object') for (const [k, v] of Object.entries(mano)) if (typeof v === 'string' && v.trim() !== '') out.mano[k] = v;
  return out;
}

/** Ciò che l'utente ha accettato ma il ricalcolo non scrive come l'elenco mostrava: passi che non scattano più (perché dipendevano da uno respinto) o che producono un altro testo. */
export function scostamenti(voci: Voce[], righe: RigaNormalizzata[], d: Decisioni): { nonScattate: Voce[]; diverse: Voce[] } {
  const fatte = new Map<string, string>();
  for (const r of righe) for (const m of r.modifiche) fatte.set(idPasso(r.numero, m.colonna, m.regola), m.dopo);
  const out = { nonScattate: [] as Voce[], diverse: [] as Voce[] };
  for (const v of voci) {
    if (v.classe === 'decidere' || d.mano[v.cella] !== undefined || !passoApplicato(d, v.id, v.motivo)) continue;
    const dopo = fatte.get(v.id);
    if (dopo === undefined) out.nonScattate.push(v); else if (dopo !== v.dopo) out.diverse.push(v);
  }
  return out;
}
