// Composizione di nomi, titolo e regesto: porta di `R/compose.R`. Funzioni pure, nessun accesso al database.
import { PARTICELLE, MINUSCOLE } from './persone.js';
import { profilo } from './dati.js';

const vuoto = (x: string | null | undefined): boolean => x == null || x.trim() === '';

/** La prima virgola fuori dalle parentesi, in base 1 (0 se non c'è). */
function virgolaAlta(x: string): number {
  let d = 0;
  for (let i = 0; i < x.length; i++) {
    const c = x[i]!;
    if (c === '(') d++; else if (c === ')') d--;
    else if (c === ',' && d <= 0) return i + 1;
  }
  return 0;
}

/** «Bernardina Stadera» → «Stadera, Bernardina»; la particella resta davanti al cognome (`indicizza_nome`). Vuoto dove R dà NA. */
export function indicizzaNome(esteso: string | null): string {
  if (esteso == null || vuoto(esteso)) return '';
  const intero = esteso.trim();
  const senzaPar = esteso.replace(/\s*\([^()]*\)/g, '').trim();
  const ultimo = senzaPar.split(/\s+/).pop() ?? '';
  if (/^[IVXLC]+$/.test(ultimo) && /\s/.test(senzaPar)) return intero;
  if (/\([^()]*,[^()]*\)/.test(esteso)) return intero;
  const uniti: string[] = [];
  let aperta = false;
  for (const x of intero.split(/\s+/)) {
    if ((aperta || x.startsWith('(')) && uniti.length) uniti[uniti.length - 1] += ' ' + x; else uniti.push(x);
    aperta = (aperta || x.startsWith('(')) && !/\)$/.test(x);
  }
  const n = uniti.length;
  if (n < 2) return intero;
  let inizio = n;
  while (inizio > 2 && PARTICELLE.has(uniti[inizio - 2]!.toLowerCase())) inizio--;
  if (uniti.slice(0, inizio - 1).every(p => PARTICELLE.has(p.toLowerCase()))) return intero;
  return `${uniti.slice(inizio - 1).join(' ')}, ${uniti.slice(0, inizio - 1).join(' ')}`;
}

const NOME = '(?:(?:don|donna|fra|frate|suor|suora|padre|madre|mastro|mastra|abate|clerico|chierico)\\s+)?[^\\s,]+';
const RE_SENZA_COGNOME = [
  new RegExp(`^${NOME}$`, 'i'),                       // solo il nome
  new RegExp(`^${NOME}\\s+da\\s+[^,]+$`, 'i'),        // nome e provenienza
  new RegExp(`^da\\s+[^,]+,\\s*${NOME}$`, 'i'),       // «da Roma, Paolo»
  new RegExp(`^[^,]+,\\s*${NOME}\\s+da$`, 'i'),       // «Tunisi, Caterina da»
];
const senzaCognome = (x: string): boolean => x.trim() !== '' && RE_SENZA_COGNOME.some(r => r.test(x.trim()));

const alzaDopo = (w: string, re: RegExp): string => {
  const m = re.exec(w);
  if (!m) return w;
  const k = m[0].length;
  return w.slice(0, k - 1) + w[k - 1]!.toUpperCase() + w.slice(k);
};
const maiuscolaDopoApostrofo = (w: string) => alzaDopo(w, /^\(?(?:de|d|dell|dall|dal|nell|all|sull|l)['’]\p{Ll}/iu);
function maiuscolaParola(w: string): string {
  if (/^\(?(?:de|d|dell|dall|dal|nell|all|sull|l)['’]/i.test(w)) return maiuscolaDopoApostrofo(w);
  if (/\p{Lu}/u.test(w) || PARTICELLE.has(w.toLowerCase()) || MINUSCOLE.has(w.toLowerCase())) return w;
  return alzaDopo(w, /^(\(?(?:[dl]|dell|dall|nell|all|sull)['’])?\(?\p{L}/u);
}

/** «paolo gargiulo» → «Gargiulo, Paolo»: solo per ciò che l'utente scrive (`normalizza_persona`). */
export function normalizzaPersona(x: string | null): string {
  if (x == null) return '';
  if (x.trim() === '') return x;
  let n = x.trim().replace(/\s+/g, ' ').split(' ,').join(',').replace(/,(?=\S)/g, ', ');
  n = n.split(' ').map(maiuscolaParola).join(' ');
  if (n.includes(',') || senzaCognome(n) || /(^|\s)(detto|detta|alias)(\s|$)/i.test(n)) return n;
  return indicizzaNome(n);
}

/** «Senia, Domenico della» → «Domenico della Senia» (`.estendi_nome`). */
export function estendiNome(x: string | null): string {
  if (x == null) return '';
  const s = x.trim();
  const i = virgolaAlta(s);
  if (i <= 1) return s;
  const cogn = s.slice(0, i - 1).trim(), resto = s.slice(i).trim();
  const m = /^([\s\S]*?)\s*(\([^()]*\))$/.exec(resto);
  return m && m[1] ? `${m[1]} ${cogn} ${m[2]}` : `${resto} ${cogn}`;
}
export const estendiNomi = (x: string[]): string[] => x.map(estendiNome);

/** «A», «A e B», «A, B e C» (`.elenca_nomi`). */
export function elencaNomi(nomi: string[]): string {
  const n = nomi.length;
  return n <= 2 ? nomi.join(' e ') : `${nomi.slice(0, -1).join(', ')} e ${nomi[n - 1]}`;
}

// ── titolo e regesto (R/compose.R, «titolo e regesto dalla tipologia») ──
const T = profilo.titolo;
const PER_DIVERSI = T.tipologia_per_diversi;

export interface DatiComposizione {
  tipologiaDocumentaria: string | null; tipoTitolo: string | null; connettore: string | null;
  imputati: { esteso: string | null; indicizzato: string | null }[];
  persone: string[]; reati: string[]; luoghi: string[]; tortura: string; sentenza: string;
  identitaImputatoDubbia: boolean; imputatiEsaminati: boolean; reatoIgnoto: boolean; luogoIgnoto: boolean; nonProcedimento: boolean;
  titolo: string | null; regesto: string | null; titoloManuale: boolean; regestoManuale: boolean;
}

const pieni = (x: (string | null)[]): string[] => x.map(v => (v ?? '').trim()).filter(v => v !== '');
const alPlurale = (parola: string, n: number): string => (n >= 2 && Object.hasOwn(T.plurale_tipo, parola) ? T.plurale_tipo[parola]! : parola);

/** `null` dove R dà NA. */
function tipoDaTipologiaN(tipologia: string | null): string | null {
  const t = vuoto(tipologia) ? '' : tipologia!.trim();
  if (t === PER_DIVERSI) return 'Atti';
  if (Object.hasOwn(T.parola_tipologia, t)) return T.parola_tipologia[t]!;
  return t !== '' ? t : null;
}
/** «Processi» → «Processo»; «Atti per diversi» → «Atti»; una tipologia fuori elenco resta com'è; vuota → ''. */
export const tipoDaTipologia = (t: string | null): string => tipoDaTipologiaN(t) ?? '';

function componiTitolo(tipoTitolo: string | null, imputatiEstesi: string[], dubbia: boolean, ignoti: boolean): string | null {
  const nomi = pieni(imputatiEstesi);
  const tipo = vuoto(tipoTitolo) ? null : tipoTitolo!.trim();
  if (dubbia || nomi.length >= T.soglia_diversi) return `${alPlurale(tipo ?? 'Atti', nomi.length)} per diversi`;
  if (nomi.length) return elencaNomi(nomi);
  if (ignoti) return `${alPlurale(tipo ?? 'Atti', 2)} per ignoti`;
  return tipo;
}

/** Il titolo nella forma di prima («<Tipo> circa|contro <nomi>»): serve solo a riconoscere i titoli già composti così. */
function componiTitoloVecchio(tipoTitolo: string | null, connettore: string | null, imputatiEstesi: string[], dubbia: boolean): string | null {
  if (vuoto(tipoTitolo)) return null;
  const tipo = tipoTitolo!.trim();
  const nomi = pieni(imputatiEstesi);
  if (dubbia || nomi.length >= T.soglia_diversi) return `${alPlurale(tipo, nomi.length)} per diversi`;
  if (nomi.length === 0) return null;
  const conn = Object.hasOwn(T.connettore_fisso, tipo) ? T.connettore_fisso[tipo]!
    : !vuoto(connettore) ? connettore!
    : Object.hasOwn(T.tipi_titolo, tipo) ? T.tipi_titolo[tipo]! : 'circa';
  return `${alPlurale(tipo, nomi.length)} ${conn} ${elencaNomi(nomi)}`;
}

const personeCitate = (f: DatiComposizione): string[] => f.persone.filter(p => !vuoto(p));
const imputatiScheda = (f: DatiComposizione): string[] => (f.imputatiEsaminati ? [] : personeCitate(f));
const imputatiPrima = (f: DatiComposizione): string[] => (f.imputati.length > 0 ? f.imputati.map(i => i.indicizzato ?? '') : imputatiScheda(f));

/** Un regesto con la convenzione di prima («per eresia; magia») equivale a quello di adesso. */
function regestoUguale(a: string | null, b: string | null): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  const n = (x: string) => x.replace(/bestemmia e miscredenza/gi, 'bestemmia_e_miscredenza').replace(/; | e /g, '|');
  const ds = (x: string) => / (circa|contro) diversi soggetti[.]?$/.test(x);
  if (ds(a) || ds(b)) {
    const pre = (x: string) => n(x.replace(/ (circa|contro) [\s\S]*$/, ''));
    return pre(a) === pre(b) && / (circa|contro) /.test(a) && / (circa|contro) /.test(b);
  }
  return n(a) === n(b);
}

function elencaReati(r: string[]): string {
  const n = r.length;
  if (n <= 1) return r.join('');
  if (r.some(x => x.includes(' e '))) return r.join('; ');
  return n === 2 ? r.join(' e ') : `${r.slice(0, -1).join('; ')} e ${r[n - 1]}`;
}

function componiRegestoNarrativo(tipologia: string | null, reati: string[], imputatiIndicizzati: string[], ignoti: boolean): string {
  const r = pieni(reati).map(x => x.toLowerCase());
  const per = r.length ? ` per ${elencaReati(r)}` : '';
  const t = vuoto(tipologia) ? '' : tipologia!.trim();
  if (t === PER_DIVERSI) return PER_DIVERSI + per;
  let parola = Object.hasOwn(T.parola_tipologia, t) ? T.parola_tipologia[t]! : t !== '' ? t : 'Atti';
  const imp = pieni(imputatiIndicizzati);
  parola = alPlurale(parola, imp.length);
  if (!imp.length && !ignoti) return parola + per;
  const chi = !imp.length ? 'ignoti' : imp.length > 3 ? 'diversi soggetti' : elencaNomi(estendiNomi(imp));
  return `${parola}${per} ${['Processi', 'Processo', 'Denunce', 'Denuncia'].includes(t) ? 'contro' : 'circa'} ${chi}`;
}

const ETICHETTE = ['Nome del luogo di consumazione del reato', 'Tipo di reato', 'Applicazione della tortura', 'Sentenza o decreto formale di spedizione'] as const;
/** Il blocco strutturato dentro il regesto, se c'è (`analizza_regesto`, solo ciò che serve a comporre). */
function analizzaRegesto(testo: string | null): { strutturato: boolean; luogoReato: string | null } {
  if (vuoto(testo)) return { strutturato: false, luogoReato: null };
  const righe = testo!.split(/\r?\n/).map(r => r.trim());
  if (righe.length && righe[righe.length - 1] === '') righe.pop();
  const k = righe.length;
  if (k && /^[^:]{3,60}:\s*\S/.test(righe[k - 1]!)) righe[k - 1] = righe[k - 1]!.replace(/\.$/, '');
  const prendi = (e: string): string | null => {
    const re = new RegExp(`^${e}\\s*:`, 'i');
    const riga = righe.find(r => re.test(r));
    return riga === undefined ? null : riga.replace(re, '').trim();
  };
  const v = ETICHETTE.map(prendi);
  if (v.every(x => x === null)) return { strutturato: false, luogoReato: null };
  return { strutturato: true, luogoReato: v[0] ? v[0] : null };
}

/** Il regesto strutturato («Tipo di reato: …»), senza i campi n.d. (`componi_regesto`). */
function componiRegesto(luogoReato: string | null, reati: string[], tortura: string, sentenza: string): string | null {
  const riga = (etichetta: string, valore: string | string[] | null): string | null => {
    const v = valore === null ? [] : Array.isArray(valore) ? valore : [valore];
    if (v.every(x => vuoto(x))) return null;
    if (v.every(x => ['n.d.', 'nd', 'n.d'].includes(x.trim().toLowerCase()))) return null;
    return `${etichetta}: ${v.join(', ')}`;
  };
  const righe = [riga(ETICHETTE[0], luogoReato), riga(ETICHETTE[1], reati), riga(ETICHETTE[2], tortura), riga(ETICHETTE[3], sentenza)].filter((x): x is string => x !== null);
  return righe.length ? righe.join('\n') : null;
}

function regestoScheda(f: DatiComposizione, imputati: string[], ignoti: boolean): string | null {
  if (!vuoto(f.regesto)) { const a = analizzaRegesto(f.regesto); if (a.strutturato) return componiRegesto(a.luogoReato, f.reati, f.tortura, f.sentenza); }
  if (f.nonProcedimento) return null;
  const r = pieni(f.reati);
  const conPersona = imputati.length > 0;
  const dichiarato = f.imputatiEsaminati || (conPersona && (f.reatoIgnoto || f.luogoIgnoto)) || (f.tipologiaDocumentaria ?? '').trim() === PER_DIVERSI;
  if (!r.length && !dichiarato) return null;
  const testo = componiRegestoNarrativo(f.tipologiaDocumentaria, f.reati, imputati, ignoti);
  const ign = [conPersona && f.reatoIgnoto && !r.length ? 'ignoto il reato contestato' : null,
    conPersona && f.luogoIgnoto && !pieni(f.luoghi).length ? 'ignoto il luogo' : null].filter((x): x is string => x !== null);
  return ign.length ? `${testo}, ${ign.join(', ')}` : testo;
}

/** Regesto di una scheda nel modello in cui è già scritto. `forza`: sempre la regola di adesso; senza, un regesto non a mano uguale a quello di prima non si riscrive. */
export function componiRegestoScheda(f: DatiComposizione, forza = false): string | null {
  const nuovo = regestoScheda(f, imputatiScheda(f), f.imputatiEsaminati);
  if (forza || f.regestoManuale || vuoto(f.regesto)) return nuovo;
  const prima = regestoScheda(f, imputatiPrima(f), true);
  if (prima !== null && regestoUguale(prima, f.regesto) && !regestoUguale(prima, nuovo)) return f.regesto;
  return nuovo;
}

/** Il titolo di una scheda: il tipo scelto a mano, se c'è, altrimenti quello della tipologia. */
export function componiTitoloScheda(f: DatiComposizione, forza = false): string | null {
  const tipo = !vuoto(f.tipoTitolo) ? f.tipoTitolo : tipoDaTipologiaN(f.tipologiaDocumentaria);
  const dubbia = f.identitaImputatoDubbia || (f.tipologiaDocumentaria ?? '').trim() === PER_DIVERSI;
  const nuovo = componiTitolo(tipo, estendiNomi(imputatiScheda(f)), dubbia, f.imputatiEsaminati);
  if (!forza && !f.titoloManuale && !vuoto(f.titolo) && f.titolo !== nuovo) {
    const prima = [componiTitoloVecchio(tipo, f.connettore, estendiNomi(imputatiScheda(f)), dubbia),
      componiTitoloVecchio(tipo, f.connettore, estendiNomi(imputatiPrima(f)), dubbia),
      componiTitolo(tipo, estendiNomi(imputatiPrima(f)), dubbia, f.imputatiEsaminati)].filter((x): x is string => x !== null);
    if (prima.includes(f.titolo!)) return f.titolo;
  }
  return nuovo;
}
