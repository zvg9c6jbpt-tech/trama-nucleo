// Archivio e fondo di un foglio si leggono dalle segnature: il foglio dice già dove va ogni scheda.
import type { Riga } from '../foglio/foglio.js';
import { chiaveFondo } from '../archivio/importa.js';
import { scomponiSegnatura, type FormatoSegnatura } from './segnatura.js';

export interface OrigineFoglio {
  archivio: string | null; fondo: string | null;   // la combinazione più frequente
  formatoSegnatura: FormatoSegnatura;
  fondi: { archivio: string; fondo: string; righe: number }[];   // tutte, dalla più frequente
}

export function origineFoglio(righe: Riga[]): OrigineFoglio {
  const conta = new Map<string, { archivio: string; fondo: string; righe: number }>();
  for (const r of righe) {
    const sg = scomponiSegnatura(r.Segnatura ?? '');
    if (!sg.archivio || !sg.fondo) continue;
    const k = chiaveFondo(sg.archivio, sg.fondo), c = conta.get(k);
    if (c) c.righe++; else conta.set(k, { archivio: sg.archivio, fondo: sg.fondo, righe: 1 });
  }
  const fondi = [...conta.values()].sort((a, b) => b.righe - a.righe);   // sort stabile: a pari merito resta il primo comparso
  const primo = fondi[0] ?? null;
  return { archivio: primo?.archivio ?? null, fondo: primo?.fondo ?? null, formatoSegnatura: /Diocesano di Napoli/.test(primo?.archivio ?? '') ? 'ASDNa' : 'ASMo', fondi };
}
