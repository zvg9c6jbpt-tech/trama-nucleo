// Luoghi: la lista dei luoghi (nomi, forme locali, omonimi) e come si decide se un nome è uguale, noto, vicino, da proporre o ignoto.
// Porta di `concordanza_righe` (sezione 4) e di `luogo_forma_locale` (R/luoghi.R). Le coordinate non servono a Lite.
import { formeLocali, listaLuoghi, type FormaLocale, type VoceLuogo } from './dati.js';
import { chiaveGrafia } from './testo.js';

export type TipoLuogo = 'uguale' | 'noto' | 'vicino' | 'proposta' | 'ignoto';
export interface RisoluzioneLuogo { tipo: TipoLuogo; nome?: string; nomi?: string[] }

const ITALIA = new Set(['Italia', "Regno d'Italia"]);

export class ListaDeiLuoghi {
  readonly voci: VoceLuogo[]; readonly nomi: string[]; readonly chiavi: string[];
  private readonly primoPerChiave = new Map<string, number>();
  private readonly perChiaveLista = new Map<string, number>();
  private readonly conteggioNome = new Map<string, number>();
  constructor(voci: VoceLuogo[] = listaLuoghi()) {
    this.voci = voci; this.nomi = voci.map(v => v.nome); this.chiavi = this.nomi.map(chiaveGrafia);
    this.chiavi.forEach((k, i) => { if (!this.primoPerChiave.has(k)) this.primoPerChiave.set(k, i); });
    voci.forEach((v, i) => this.perChiaveLista.set(v.chiave, i));
    for (const n of this.nomi) this.conteggioNome.set(n, (this.conteggioNome.get(n) ?? 0) + 1);
  }
  esisteNome = (x: string): boolean => this.conteggioNome.has(x);
  /** Un nome con più voci nella lista (omonimi): la cella non cambia, si segnala. */
  omonimi = (nome: string): number => this.conteggioNome.get(nome) ?? 0;

  /** Uguale, noto (maiuscole, accenti o spazi diversi), vicino (un refuso con prova), da proporre o ignoto. `frequenza`: quante volte compare la grafia nella colonna. */
  risolvi(x: string, frequenza = 1): RisoluzioneLuogo {
    const kx = chiaveGrafia(x); if (!kx) return { tipo: 'ignoto' };
    if (this.esisteNome(x)) return { tipo: 'uguale', nome: x };
    const j = this.primoPerChiave.get(kx);
    // Più nomi diversi con la stessa grafia senza accenti («Paterno»/«Paternò»): non si sa quale sia, si propone.
    if (j !== undefined) {
      const uniche = [...new Set(this.nomi.filter((_n, i) => this.chiavi[i] === kx))];
      if (uniche.length > 1) return { tipo: 'proposta', nomi: uniche };
      // Se cambia il numero di parole («San Zeno» contro «Sanzeno») sono forse due luoghi: si propone.
      const parole = (s: string) => s.trim().split(/\s+/).length;
      if (this.nomi[j] !== x && parole(x) !== parole(this.nomi[j]!)) return { tipo: 'proposta', nomi: [this.nomi[j]!] };
      return { tipo: 'noto', nome: this.nomi[j]! };
    }
    // La chiave è quella di una voce della lista scritta in altro modo: straniero → resta; italiano → si propone il nome della lista.
    const ia = this.perChiaveLista.get(kx);
    if (ia !== undefined) return ITALIA.has(this.voci[ia]!.paese) ? { tipo: 'proposta', nomi: [this.nomi[ia]!] } : { tipo: 'uguale', nome: x };
    if (kx.length < 6 || frequenza > 2) return { tipo: 'ignoto' };
    // Per i luoghi stranieri la forma giusta è quella locale: mai la forma italiana della lista.
    const italiani = (i: number) => !this.voci[i]!.paese || ITALIA.has(this.voci[i]!.paese);
    const vicini: number[] = [];
    for (let i = 0; i < this.chiavi.length; i++) if (italiani(i) && Math.abs(this.chiavi[i]!.length - kx.length) <= 1 && distanzaUno(kx, this.chiavi[i]!)) vicini.push(i);
    // Un refuso a un passo si corregge solo con una prova: maiuscola dentro la parola, o lettera raddoppiata che nel luogo noto è una sola.
    let prova: number[] = [];
    if (/\p{Ll}\p{Lu}/u.test(x)) prova = vicini;
    else if (/(.)\1/.test(kx)) { const senza = senzaUnaDoppia(kx); prova = this.chiavi.map((k, i) => (senza.includes(k) ? i : -1)).filter(i => i >= 0); }
    if (prova.length === 1) return { tipo: 'vicino', nome: this.nomi[prova[0]!]! };
    // Una lettera in più o in meno, o due lettere vicine scambiate: si propone. Una lettera sbagliata no.
    const prop = new Set(vicini.filter(i => this.chiavi[i]!.length !== kx.length));
    const scambi = new Set(conScambio(kx));
    this.chiavi.forEach((k, i) => { if (scambi.has(k)) prop.add(i); });
    if (prop.size) return { tipo: 'proposta', nomi: [...new Set([...prop].map(i => this.nomi[i]!))] };
    return { tipo: 'ignoto' };
  }
}

/** Distanza di Levenshtein uguale a 1 (una lettera in più, in meno o diversa). */
function distanzaUno(a: string, b: string): boolean {
  if (a === b) return false;
  const [c, l] = a.length <= b.length ? [a, b] : [b, a];
  if (l.length - c.length > 1) return false;
  let i = 0; while (i < c.length && c[i] === l[i]) i++;
  if (c.length === l.length) return c.slice(i + 1) === l.slice(i + 1);
  return c.slice(i) === l.slice(i + 1);
}
const conScambio = (k: string): string[] => { const out = new Set<string>(); for (let j = 0; j < k.length - 1; j++) out.add(k.slice(0, j) + k[j + 1] + k[j] + k.slice(j + 2)); return [...out]; };
const senzaUnaDoppia = (k: string): string[] => { const out = new Set<string>(); for (let j = 0; j < k.length - 1; j++) if (k[j] === k[j + 1]) out.add(k.slice(0, j) + k.slice(j + 1)); return [...out]; };

// ── Luoghi esteri nella lingua del paese: «Londra» → «London (Londra)» ───────────────────────────────────────────────
export interface FormaLocaleTrovata { nuova: string; sicura: boolean }
export class FormeLocali {
  private readonly perItaliana = new Map<string, FormaLocale>(); private readonly perLocale = new Map<string, FormaLocale>();
  constructor(tabella: FormaLocale[] = formeLocali()) {
    for (const f of tabella) { this.perItaliana.set(chiaveGrafia(f.italiana), f); this.perLocale.set(chiaveGrafia(f.locale.replace(/\s*\(.*\)\s*$/, '')), f); }
  }
  /** `nuova`: la forma standard `Locale (Italiano)`; `sicura` se la correzione è automatica (la forma locale nuda, o una forma italiana già con parentesi). */
  cerca(x: string): FormaLocaleTrovata | null {
    const k = chiaveGrafia(x);
    const i = this.perItaliana.get(k), j = this.perLocale.get(k);
    const f = i ?? j; if (!f) return null;
    if (chiaveGrafia(f.locale) === k) return null;
    return { nuova: f.locale, sicura: true };   // «Tunisi» → «Tunis (Tunisi)»: si fa, senza chiedere
  }
}
