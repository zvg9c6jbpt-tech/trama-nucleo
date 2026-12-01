// Strato L4: vocabolari controllati (reato = Soggettario, supporto, tipologia documentaria, definizione) e decisioni registrate per fondo.
// Porta di `.canonico`, `.vicino` e `classifica_valori` (R/colonne.R, R/profili.R). Il tesauro dei reati riporta ogni termine alla sua classe (D33).
import { profilo } from './dati.js';

export const FORMA_ELIMINA = '(elimina)';
/** Una decisione registrata per un fondo: `forma` nulla = valore ammesso; piena = variante da riscrivere; «(elimina)» = va tolto. */
export interface Regola { campo: string; valore: string; forma: string | null }

const V = profilo.vocabolari;
export const TIPOLOGIE_FOGLIO = ['Atti', 'Lettere', 'Decreti'];
export const TIPOLOGIA_PREDEFINITA = V.tipologia_documentaria![0]!;       // «Atti» (convenzione dichiarata)
const chiaveT = (x: string) => x.trim().replace(/\s+/g, ' ').toLowerCase();

/** Equivalenze valide per ogni fondo: profilo (D20) più i termini del tesauro, con le varianti. Chiave minuscola → classe. */
const equivalenzeReato = new Map<string, string>();
for (const [k, v] of Object.entries(profilo.equivalenze.reato ?? {})) equivalenzeReato.set(chiaveT(k), v);
for (const t of profilo.termini_reato) for (const nome of [t.termine, ...t.varianti]) if (!equivalenzeReato.has(chiaveT(nome))) equivalenzeReato.set(chiaveT(nome), t.classe);
const normalizzazioni = new Map(Object.entries(profilo.normalizzazioni).map(([k, v]) => [chiaveT(k), v]));

/** Distanza di Levenshtein (come `adist` di R). */
export function distanza(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}
/** Il valore del vocabolario più vicino, se il refuso è piccolo (come `.vicino` di R). */
export function vicino(x: string, voc: string[]): string | null {
  if (!voc.length || !x) return null;
  const dist = voc.map(v => distanza(x.toLowerCase(), v.toLowerCase()));
  const m = Math.min(...dist);
  return m <= Math.max(1, Math.min(2, Math.floor(x.length / 6))) ? voc[dist.indexOf(m)]! : null;
}

export type StatoValore = 'ok' | 'ammesso' | 'variante' | 'maiuscole' | 'vicino' | 'nuovo' | 'elimina';
export interface Classificato { stato: StatoValore; forma: string | null }

/** Stato di un valore rispetto al vocabolario del campo, alle decisioni del fondo e alle equivalenze. */
export function classifica(campo: string, valore: string, regole: Regola[] = []): Classificato {
  const base = V[campo] ?? [];
  const mie = regole.filter(r => r.campo === campo);
  const ammessi = mie.filter(r => r.forma === null).map(r => r.valore);
  const alias = new Map(mie.filter(r => r.forma !== null).map(r => [r.valore, r.forma!]));
  const y = valore.trim().replace(/\s+/g, ' ');
  if (base.includes(y)) return { stato: 'ok', forma: null };
  if (ammessi.includes(y)) return { stato: 'ammesso', forma: null };
  const decisa = alias.get(y);
  if (decisa !== undefined) return decisa === FORMA_ELIMINA ? { stato: 'elimina', forma: null } : { stato: 'variante', forma: decisa };
  const voc = [...new Set([...base, ...ammessi])];
  const i = voc.findIndex(v => v.toLowerCase() === y.toLowerCase());
  if (i >= 0) return { stato: 'maiuscole', forma: voc[i]! };
  if (campo === 'reato') {
    const n = normalizzazioni.get(chiaveT(y)); if (n) return { stato: 'variante', forma: n };
    const e = equivalenzeReato.get(chiaveT(y)); if (e) return { stato: 'variante', forma: e };
  }
  const v = vicino(y, voc);
  if (v) return { stato: 'vicino', forma: v };
  const nomi = campo === 'reato' ? [...equivalenzeReato.keys()] : [];
  const w = vicino(y.toLowerCase(), nomi);
  if (w) return { stato: 'vicino', forma: equivalenzeReato.get(w)! };
  return { stato: 'nuovo', forma: null };
}

export interface EsitoCampo { valori: string[]; proposte: string[]; passi: string[] }

/** Soggettario: ogni voce nella classe della Guida; il termine del tesauro e la sua classe nella stessa cella non si raddoppiano. */
export function normalizzaSoggettario(voci: string[], regole: Regola[] = []): EsitoCampo {
  const out: string[] = [], proposte: string[] = [], passi: string[] = [];
  for (const x of voci) {
    const c = classifica('reato', x, regole);
    let nuovo = x;
    if (c.stato === 'elimina') { passi.push(`«${x}» tolto: decisione del fondo`); continue; }
    if (c.forma !== null && c.forma !== x) {
      nuovo = c.forma;
      passi.push(c.stato === 'vicino' ? `«${x}» è un refuso di «${nuovo}»` : c.stato === 'variante' ? `«${x}» riportato a «${nuovo}»` : 'maiuscole del vocabolario');
    }
    else if (c.stato === 'nuovo') proposte.push(`«${x}» non è nel vocabolario dei reati: da decidere (variante, ammesso o da togliere)`);
    if (!out.includes(nuovo)) out.push(nuovo);
  }
  return { valori: out, proposte, passi };
}

/** Un campo a valore singolo (supporto, definizione, tipologia). Fuori vocabolario: proposta; la tipologia ha un valore predefinito dichiarato. */
export function normalizzaValoreSingolo(campo: 'supporto' | 'definizione' | 'tipologia_documentaria', x: string, regole: Regola[] = []): { valore: string; proposta?: string; passo?: string } {
  if (campo === 'tipologia_documentaria') {
    // Il foglio ammette solo Atti, Lettere, Decreti (lista con «; »): tutto il resto esce «Atti», come in ogni foglio del modello.
    const voci = x.split(/[;|]/).map(t => t.trim()).filter(Boolean);
    if (voci.length && voci.every(t => TIPOLOGIE_FOGLIO.some(f => f.toLowerCase() === t.toLowerCase()))) return { valore: x };
    return { valore: TIPOLOGIA_PREDEFINITA, passo: `tipologia fuori dalla guida o vuota: esce «${TIPOLOGIA_PREDEFINITA}» (convenzione dichiarata)` };
  }
  if (x === '') return { valore: x };
  const c = classifica(campo, x, regole);
  if (c.stato === 'ok' || c.stato === 'ammesso') return { valore: x };
  if (c.forma !== null && c.stato !== 'vicino') return { valore: c.forma, passo: 'maiuscole del vocabolario' };
  return { valore: x, proposta: `«${x}» non è nel vocabolario${c.forma ? ` (forse «${c.forma}»)` : ''}: da decidere` };
}
