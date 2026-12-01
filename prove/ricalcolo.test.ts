// Il ricalcolo secondo le decisioni: senza decisioni si applica tutto, con decisioni solo i passi accettati.
import { describe, it, expect } from 'vitest';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { ricalcola, ricalcolaConAvvisi } from '../src/foglio/ricalcolo.js';
import { vociDiRevisione } from '../src/motore/revisione.js';

const originali = [{ Segnatura: 'b. 1, fasc. 1', Titolo: '  Atti  contro Mario Rossi ' }];
const n = { originali, numeri: [2], ctx: {} };

describe('ricalcolo', () => {
  it('senza decisioni applica tutto', () => {
    const tutto = normalizzaFoglio(originali, {}, [2]);
    expect(ricalcola(n, undefined).map(r => r.riga)).toEqual(tutto.map(r => r.riga));
  });
  it('con decisioni vuote applica solo le correzioni di forma', () => {
    const r = ricalcola(n, { passi: {}, mano: {} });
    expect(r).toHaveLength(1);
  });
  it('senza decisioni non ci sono avvisi; con decisioni nessuna correzione manca per un foglio semplice', () => {
    const voci = vociDiRevisione(normalizzaFoglio(originali, {}, [2]));
    expect(ricalcolaConAvvisi({ ...n, voci }, undefined).avvisi).toEqual({ nonScattate: [], diverse: [] });
    const a = ricalcolaConAvvisi({ ...n, voci }, { passi: {}, mano: {} }).avvisi;
    expect(a.nonScattate).toEqual([]);
  });
});
