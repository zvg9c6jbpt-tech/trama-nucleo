// I vocabolari della scheda, la classificazione delle voci e le decisioni per fondo.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb, type Db } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { regoleDelFondo } from '../src/archivio/qualita.js';
import { vocabolariScheda, classificaVoci, decidiVocabolario } from '../src/archivio/vocabolariScheda.js';
import { profilo } from '../src/motore/dati.js';
import { FORMA_ELIMINA } from '../src/motore/vocabolari.js';

function nuovo(): { db: Db; fondoId: string } {
  const db = apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
  importaRighe(db, normalizzaFoglio([
    { Segnatura: 'b. 1, fasc. 1', Titolo: 'Atti A', Soggettario: 'Eresia', 'Luoghi citati o indicizzati': 'Napoli | Roma' },
    { Segnatura: 'b. 1, fasc. 2', Titolo: 'Atti B', Soggettario: 'Magia', 'Luoghi citati o indicizzati': 'Napoli' }], { archivio: 'A', fondo: 'F' }));
  db.exec("UPDATE fascicoli SET luogo_conservazione = 'Archivio storico'");
  db.exec("INSERT INTO persone (fascicolo_id, persona, ordine) SELECT id, 'Rossi, Paolo', 1 FROM fascicoli");
  db.exec("INSERT INTO produttori (fascicolo_id, soggetto, ordine) SELECT id, 'Inquisizione di Napoli', 1 FROM fascicoli");
  return { db, fondoId: (db.prepare('SELECT fondo_id f FROM fascicoli LIMIT 1').get() as { f: string }).f };
}

describe('vocabolariScheda', () => {
  it('classi del soggettario con i termini del tesauro, dal profilo', () => {
    const { db, fondoId } = nuovo(); const v = vocabolariScheda(db, fondoId);
    expect(v.reati.map(r => r.classe)).toEqual(profilo.vocabolari.reato);
    const eresia = v.reati.find(r => r.classe === 'Eresia')!;
    expect(eresia.termini).toEqual(profilo.termini_reato.filter(t => t.classe === 'Eresia').map(t => t.termine));
    expect(v.tipologie).toEqual(profilo.vocabolari.tipologia_documentaria);
    expect(v.definizioni).toEqual(profilo.vocabolari.definizione); expect(v.supporti).toEqual(profilo.vocabolari.supporto); expect(v.lingue).toEqual(profilo.vocabolari.lingua);
  });
  it('luoghi rapidi per uso, persone, produttori e luoghi di conservazione dal fondo', () => {
    const { db, fondoId } = nuovo(); const v = vocabolariScheda(db, fondoId);
    expect(v.luoghiRapidi).toEqual(['Napoli', 'Roma']); expect(v.luoghi).toEqual(expect.arrayContaining(['Napoli', 'Roma']));
    expect(v.persone).toEqual(['Rossi, Paolo']); expect(v.produttori).toEqual(['Inquisizione di Napoli']); expect(v.luoghiConservazione).toEqual(['Archivio storico']);
  });
  it('fondo senza schede o senza fondo: le liste del profilo e vuoto per il resto, senza errore', () => {
    const { db } = nuovo();
    for (const f of ['fondo-vuoto', null]) {
      const v = vocabolariScheda(db, f);
      expect(v.reati).toHaveLength(profilo.vocabolari.reato!.length);
      expect(v).toMatchObject({ persone: [], produttori: [], luoghiConservazione: [], luoghiRapidi: [], luoghi: [] });
    }
  });
});

describe('classificaVoci', () => {
  it('reato: ok, nuovo, vicino con forma, ammesso', () => {
    const { db, fondoId } = nuovo();
    decidiVocabolario(db, fondoId, 'reato', 'Maleficio di piazza', 'ammetti');
    const r = classificaVoci(db, fondoId, 'reato', ['Eresia', 'Maleficio di piazza', 'Eresiaa', 'Zzzz qqqq']);
    expect(r.map(x => x.stato)).toEqual(['ok', 'ammesso', 'vicino', 'nuovo']);
    expect(r[2]).toEqual({ voce: 'Eresiaa', stato: 'vicino', forma: 'Eresia' });
    expect(r[0]!.forma).toBeNull();
  });
  it('luogo: noto della lista, altrimenti nuovo; campo sconosciuto lancia', () => {
    const { db, fondoId } = nuovo();
    expect(classificaVoci(db, fondoId, 'luogo', ['Napoli', 'Luogoinventato']).map(x => x.stato)).toEqual(['ok', 'nuovo']);
    expect(() => classificaVoci(db, fondoId, 'colore' as never, ['x'])).toThrow('Campo sconosciuto: colore');
  });
});

describe('decidiVocabolario', () => {
  it('le quattro decisioni, lette da regoleDelFondo', () => {
    const { db, fondoId } = nuovo(); const r = () => regoleDelFondo(db, fondoId);
    expect(decidiVocabolario(db, fondoId, 'reato', 'A1', 'ammetti')).toEqual({ ok: true });
    decidiVocabolario(db, fondoId, 'reato', 'A2', 'variante', 'Eresia');
    decidiVocabolario(db, fondoId, 'reato', 'A3', 'elimina');
    expect(r()).toEqual(expect.arrayContaining([{ campo: 'reato', valore: 'A1', forma: null }, { campo: 'reato', valore: 'A2', forma: 'Eresia' }, { campo: 'reato', valore: 'A3', forma: FORMA_ELIMINA }]));
    decidiVocabolario(db, fondoId, 'reato', 'A2', 'dimentica');
    expect(r().find(x => x.valore === 'A2')).toBeUndefined();
  });
  it('errori esatti', () => {
    const { db, fondoId } = nuovo();
    expect(() => decidiVocabolario(db, fondoId, 'reato', '  ', 'ammetti')).toThrow('Scrivi il valore.');
    expect(() => decidiVocabolario(db, fondoId, 'reato', 'x', 'variante')).toThrow('Scrivi la forma corretta.');
    expect(() => decidiVocabolario(db, fondoId, 'reato', 'x', 'variante', '  ')).toThrow('Scrivi la forma corretta.');
  });
});
