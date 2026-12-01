// Il foglio com'è secondo le decisioni dell'utente: si rifà la normalizzazione sull'originale applicando solo i passi accettati. Condiviso dalle app che salvano un foglio.
import { normalizzaFoglio, type Riga, type RigaNormalizzata } from './foglio.js';
import type { Contesto } from '../motore/normalizza.js';
import { leggiDecisioni, scostamenti, type Voce } from '../motore/revisione.js';

export interface Normalizzato { originali: Riga[]; numeri: number[]; ctx: Contesto }

/** `d` arriva dalla pagina: ciò che non è valido vale «nessuna decisione» (solo la forma); se manca del tutto (chiamata senza decisioni) si applica tutto. */
export const ricalcola = (n: Normalizzato, d: unknown): RigaNormalizzata[] => normalizzaFoglio(n.originali, n.ctx, n.numeri, d === undefined ? undefined : leggiDecisioni(d));

/** Il ricalcolo con, in più, le correzioni accettate che non escono come l'elenco mostrava (vedi `scostamenti`). */
export function ricalcolaConAvvisi(n: Normalizzato & { voci: Voce[] }, d: unknown): { righe: RigaNormalizzata[]; avvisi: { nonScattate: Voce[]; diverse: Voce[] } } {
  const righe = ricalcola(n, d);
  return { righe, avvisi: d === undefined ? { nonScattate: [], diverse: [] } : scostamenti(n.voci, righe, leggiDecisioni(d)) };
}
