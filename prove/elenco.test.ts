// L'elenco di ciò che il foglio contiene: tutte le buste e tutte le schede, anche quelle senza correzioni e quelle che restano fuori.
import { describe, it, expect } from 'vitest';
import type { RigaNormalizzata } from '../src/foglio/foglio.js';
import { elencoDelFoglio } from '../src/foglio/elenco.js';

const r = (numero: number, Segnatura: string, Titolo: string, extra: Partial<RigaNormalizzata> = {}): RigaNormalizzata =>
  ({ numero, riga: { Segnatura, Titolo }, modifiche: [], proposte: [], ...extra });
const righe: RigaNormalizzata[] = [
  r(2, 'Archivio X, Fondo Y, b. 2, f. 1', 'Terzo'),
  r(3, 'Archivio X, Fondo Y, b. 1, f. 1', 'Primo', { modifiche: [{ colonna: 'Titolo', regola: 'D1', prima: 'a', dopo: 'b' } as RigaNormalizzata['modifiche'][number]] }),
  r(4, 'Archivio X, Fondo Y, b. 1, f. 2', 'Secondo'),
  r(5, '', 'Senza segnatura'),
  r(6, 'Archivio X, Fondo Y, b. 1bis, f. 1', 'Con suffisso', { respinta: 'Titolo: troppo lungo' }),
];

describe('elencoDelFoglio', () => {
  const e = elencoDelFoglio(righe);
  it('elenca tutte le schede, nell\'ordine del foglio, con segnatura, titolo e correzioni', () => {
    expect(e.schede.map(s => s.riga)).toEqual([2, 3, 4, 5, 6]);
    expect(e.schede[1]).toMatchObject({ riga: 3, busta: 1, bustaSuffisso: '', fascicolo: 1, titolo: 'Primo', correzioni: 1, fuori: null });
    expect(e.schede[0]!.segnatura).toBe('Archivio X, Fondo Y, b. 2, f. 1');
  });
  it('raggruppa per busta, in ordine di numero, con le senza busta in fondo', () => {
    expect(e.buste.map(b => [b.busta, b.bustaSuffisso, b.schede, b.fuori])).toEqual([[1, '', 2, 0], [1, '-bis', 1, 1], [2, '', 1, 0], [null, '', 1, 0]]);
  });
  it('dà i totali: buste, schede, schede fuori', () => {
    expect(e.totali).toEqual({ buste: 4, schede: 5, fuori: 1 });
  });
  it('segna fuori le righe respinte con il motivo, o quelle indicate da chi chiama', () => {
    expect(e.schede[4]!.fuori).toBe('Titolo: troppo lungo');
    const f = elencoDelFoglio(righe, { fuori: new Map([[4, 'Segnatura ripetuta nel foglio']]) });
    expect(f.schede[2]!.fuori).toBe('Segnatura ripetuta nel foglio');
    expect(f.totali.fuori).toBe(2);
  });
  it('porta le annotazioni che non sono rifiuti, senza contarle fra le schede fuori', () => {
    const g = elencoDelFoglio(righe, { note: new Map([[3, 'già nel database']]) });
    expect(g.schede[1]).toMatchObject({ nota: 'già nel database', fuori: null });
    expect(g.totali.fuori).toBe(1);
  });
  it('un foglio vuoto dà un elenco vuoto', () => {
    expect(elencoDelFoglio([])).toEqual({ schede: [], buste: [], totali: { buste: 0, schede: 0, fuori: 0 } });
  });
  it('un foglio grande non rallenta: 20000 righe in meno di un secondo', () => {
    const molte = Array.from({ length: 20000 }, (_, i) => r(i + 2, `A, F, b. ${Math.floor(i / 20) + 1}, f. ${i % 20 + 1}`, `Titolo ${i}`));
    const t0 = Date.now(); const g = elencoDelFoglio(molte);
    expect(Date.now() - t0).toBeLessThan(1000); expect(g.totali.buste).toBe(1000);
  });
});
