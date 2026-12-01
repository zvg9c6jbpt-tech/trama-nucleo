import { describe, expect, it } from 'vitest';
import { origineFoglio } from '../src/motore/origine.js';

const MO = "Archivio di Stato di Modena, Tribunale dell'Inquisizione di Modena, Processi";
const NA = 'Archivio Storico Diocesano di Napoli, Sant\'Ufficio';

describe('origineFoglio', () => {
  it('prende archivio e fondo dalle segnature', () => {
    const o = origineFoglio([1, 2, 3].map(n => ({ Segnatura: `${MO}, b. 2, fasc. ${n}` })));
    expect(o.archivio).toBe('Archivio di Stato di Modena');
    expect(o.fondo).toBe("Tribunale dell'Inquisizione di Modena");
    expect(o.formatoSegnatura).toBe('ASMo');
    expect(o.fondi).toEqual([{ archivio: 'Archivio di Stato di Modena', fondo: "Tribunale dell'Inquisizione di Modena", righe: 3 }]);
  });
  it('con due fondi vince il più frequente e li elenca tutti', () => {
    const o = origineFoglio([
      { Segnatura: `${NA}, b.1, f.1` }, { Segnatura: `${MO}, b. 2, fasc. 1` }, { Segnatura: `${MO}, b. 2, fasc. 2` }, { Segnatura: `${MO}, b. 2, fasc. 3` },
    ]);
    expect(o.archivio).toBe('Archivio di Stato di Modena');
    expect(o.fondi.map(f => f.righe)).toEqual([3, 1]);
  });
  it('pari merito: vince quello che compare per primo', () => {
    const o = origineFoglio([{ Segnatura: `${NA}, b.1, f.1` }, { Segnatura: `${MO}, b. 2, fasc. 1` }]);
    expect(o.archivio).toBe('Archivio Storico Diocesano di Napoli');
  });
  it('senza archivio nella segnatura non inventa nulla', () => {
    const o = origineFoglio([{ Segnatura: 'b. 12, fasc. 1' }, { Segnatura: 'b. 12, fasc. 2' }]);
    expect(o.archivio).toBeNull(); expect(o.fondo).toBeNull(); expect(o.fondi).toEqual([]);
  });
  it('foglio vuoto o senza Segnatura', () => {
    expect(origineFoglio([]).archivio).toBeNull();
    expect(origineFoglio([{ Titolo: 'x' }]).fondi).toEqual([]);
  });
  it('Napoli usa il formato ASDNa', () => {
    expect(origineFoglio([{ Segnatura: `${NA}, b.12, f.1` }]).formatoSegnatura).toBe('ASDNa');
  });
});
