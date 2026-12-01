// Che cosa contiene un foglio appena letto: tutte le buste e tutte le schede, anche quelle senza correzioni e quelle che restano fuori.
import { scomponiSegnatura } from '../motore/segnatura.js';
import type { RigaNormalizzata } from './foglio.js';

export interface SchedaDelFoglio {
  riga: number; segnatura: string; titolo: string;
  busta: number | null; bustaSuffisso: string; fascicolo: number | null; fascicoloSuffisso: string;
  correzioni: number;
  /** Il motivo per cui la riga non entra nel foglio pulito o nell'archivio; `null` se entra. */
  fuori: string | null;
  /** Un'annotazione che non è un rifiuto (per esempio «già nel database»); `null` se non c'è. */
  nota: string | null;
}
export interface BustaDelFoglio { busta: number | null; bustaSuffisso: string; schede: number; fuori: number }
export interface ElencoFoglio { schede: SchedaDelFoglio[]; buste: BustaDelFoglio[]; totali: { buste: number; schede: number; fuori: number } }

/** Le schede nell'ordine del foglio e le buste in ordine di numero («senza busta» in fondo). Per numero di riga, `fuori` dà i motivi di rifiuto che chi chiama conosce oltre a quelli della normalizzazione, `note` le annotazioni che non sono rifiuti. */
export function elencoDelFoglio(righe: RigaNormalizzata[], opz: { fuori?: ReadonlyMap<number, string>; note?: ReadonlyMap<number, string> } = {}): ElencoFoglio {
  const schede: SchedaDelFoglio[] = righe.map(r => {
    const segnatura = r.riga.Segnatura ?? '', sg = scomponiSegnatura(segnatura);
    return {
      riga: r.numero, segnatura, titolo: r.riga.Titolo ?? '',
      busta: sg.busta, bustaSuffisso: sg.bustaSuffisso, fascicolo: sg.fascicolo, fascicoloSuffisso: sg.fascicoloSuffisso,
      correzioni: r.modifiche.length, fuori: r.respinta ?? opz.fuori?.get(r.numero) ?? null, nota: opz.note?.get(r.numero) ?? null,
    };
  });
  const perBusta = new Map<string, BustaDelFoglio>();
  for (const s of schede) {
    const k = `${s.busta ?? ''}|${s.bustaSuffisso}`;
    const b = perBusta.get(k) ?? { busta: s.busta, bustaSuffisso: s.bustaSuffisso, schede: 0, fuori: 0 };
    b.schede++; if (s.fuori) b.fuori++; perBusta.set(k, b);
  }
  const buste = [...perBusta.values()].sort((a, b) => (a.busta === null ? 1 : 0) - (b.busta === null ? 1 : 0) || (a.busta ?? 0) - (b.busta ?? 0) || a.bustaSuffisso.localeCompare(b.bustaSuffisso, 'it'));
  return { schede, buste, totali: { buste: buste.length, schede: schede.length, fuori: schede.filter(s => s.fuori).length } };
}
