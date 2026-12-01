import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { elencoSchede, leggiScheda, salvaScheda, registraValore } from '../src/archivio/schede.js';
import { aggiungiLuoghiAllaLista, preparaLista } from '../src/archivio/listaLuoghi.js';
import { listaLuoghi } from '../src/motore/dati.js';
import { fondoId } from '../src/archivio/importa.js';
import { qualita, qualitaFascicoli } from '../src/archivio/qualita.js';

describe('schede', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trama-')); const db = apriDb(join(dir, 't.sqlite'));
  importaRighe(db, normalizzaFoglio([{ Segnatura: 'b. 1, fasc. 1', Titolo: 'Atti circa Paolo Rossi', Soggettario: 'Eresia', 'Persone citate o indicizzate': 'Rossi, Paolo' }], { archivio: 'A', fondo: 'F' }));
  const id = elencoSchede(db)[0]!.id;
  it('legge e salva con storia', () => {
    expect(leggiScheda(db, id)!.reati).toEqual(['Eresia']);
    expect(salvaScheda(db, id, { reati: ['Eresia', 'Magia'], titolo: 'Atti circa Paolo Rossi' })).toEqual(['Soggettario']);
    expect(leggiScheda(db, id)!.reati).toEqual(['Eresia', 'Magia']);
    expect((db.prepare('SELECT COUNT(*) n FROM storia_fascicoli').get() as { n: number }).n).toBe(1);
    expect(salvaScheda(db, id, { reati: ['Eresia', 'Magia'] })).toEqual([]);
  });
  it('cerca per persona', () => { expect(elencoSchede(db, { cerca: 'Rossi' })).toHaveLength(1); expect(elencoSchede(db, { cerca: 'Verdi' })).toHaveLength(0); });
  it('registra una decisione per fondo', () => {
    registraValore(db, fondoId(db, 'A', 'F'), 'reato', 'Furto', 'Giurisdizione');
    expect(db.prepare('SELECT forma FROM vocabolario_fondo').get()).toEqual({ forma: 'Giurisdizione' });
  });
  it('lista personale dei luoghi: aggiunge una volta sola, con copia di prima', () => {
    const p = preparaLista(dir), prima = listaLuoghi(p).length;
    expect(aggiungiLuoghiAllaLista(['Xyzzy', 'xyzzy', 'Napoli'], p)).toEqual(['Xyzzy']);
    expect(listaLuoghi(p)).toHaveLength(prima + 1);
    expect(aggiungiLuoghiAllaLista(['Xyzzy'], p)).toEqual([]);
  });
});

describe('filtro per più fondi (tutti i fondi di un archivio)', () => {
  const db = apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
  const metti = (archivio: string, fondo: string, n: number) => importaRighe(db, normalizzaFoglio(
    Array.from({ length: n }, (_, i) => ({ Segnatura: `${archivio}, ${fondo}, b. 1, fasc. ${i + 1}`, Titolo: 'Atti' })), {}));
  const MO = 'Archivio di Stato di Modena', PN = 'Archivio di Stato di Pordenone';
  metti(MO, 'Tribunale dell\'Inquisizione', 2); metti(MO, 'Podestà', 3); metti(PN, 'Sant\'Ufficio', 4);
  const ids = (a: string) => (db.prepare('SELECT id FROM fondi WHERE archivio = ?').all(a) as { id: string }[]).map(r => r.id);
  it('elencoSchede accetta un elenco di fondi', () => {
    expect(elencoSchede(db, { fondoId: ids(MO) })).toHaveLength(5);
    expect(elencoSchede(db, { fondoId: ids(PN) })).toHaveLength(4);
    expect(elencoSchede(db, { fondoId: ids(MO)[0]! })).toHaveLength(2);
    expect(elencoSchede(db)).toHaveLength(9);
  });
  it('qualità e controlli accettano un elenco di fondi', () => {
    const totale = (a: string) => qualita(db, ids(a)).reduce((n, r) => n + r.casi, 0);
    expect(totale(MO) + totale(PN)).toBe(qualita(db, null).reduce((n, r) => n + r.casi, 0));
    const conto = qualitaFascicoli(db, 'Titolo mancante', ids(MO));
    expect(conto === null || conto.every(id => elencoSchede(db, { fondoId: ids(MO) }).some(x => x.id === id))).toBe(true);
  });
});
