// Completezza (i quattro campi di R/ricerca.R::campi_core) e ordine di consultazione dell'elenco.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { apriDb, type Db } from '../src/archivio/db.js';
import { elencoSchede, completezza } from '../src/archivio/schede.js';

const nuovo = (): Db => apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
const riga = (m: Partial<Parameters<typeof completezza>[0]> = {}) => ({ haPersone: false, titolo: null, anno: null, haLuoghi: false, haReati: false, dataNd: false, reatoIgnoto: false, luogoIgnoto: false, nonProcedimento: false, ...m });

describe('completezza (8 combinazioni di campi_core)', () => {
  it('nessun campo: 0, tutti mancanti', () => expect(completezza(riga())).toEqual({ completezza: 0, mancanti: ['Persone o titolo', 'Anno', 'Luogo', 'Reato'] }));
  it('tutti: 4', () => expect(completezza(riga({ haPersone: true, anno: 1623, haLuoghi: true, haReati: true }))).toEqual({ completezza: 4, mancanti: [] }));
  it('il titolo senza persone conta', () => expect(completezza(riga({ titolo: 'Atti' })).mancanti).not.toContain('Persone o titolo'));
  it('le persone senza titolo contano', () => expect(completezza(riga({ haPersone: true })).completezza).toBe(1));
  it('un titolo di soli spazi non conta', () => expect(completezza(riga({ titolo: '  ' })).completezza).toBe(0));
  it('data_nd chiude l\'anno', () => expect(completezza(riga({ dataNd: true })).mancanti).toEqual(['Persone o titolo', 'Luogo', 'Reato']));
  it('reato_ignoto chiude il reato', () => expect(completezza(riga({ reatoIgnoto: true })).mancanti).toEqual(['Persone o titolo', 'Anno', 'Luogo']));
  it('luogo_ignoto chiude il luogo', () => expect(completezza(riga({ luogoIgnoto: true })).mancanti).toEqual(['Persone o titolo', 'Anno', 'Reato']));
  it('non_procedimento chiude reato e luogo', () => expect(completezza(riga({ nonProcedimento: true })).mancanti).toEqual(['Persone o titolo', 'Anno']));
});

describe('elencoSchede: campi e ordine', () => {
  const ins = (db: Db, id: string, busta: number | null, fascicolo: number | null, bs = '', fs = '') =>
    db.prepare("INSERT INTO fascicoli (id, archivio, fondo, busta, fascicolo, busta_suffisso, fascicolo_suffisso, titolo, creato, modificato) VALUES (?, 'A', 'F', ?, ?, ?, ?, ?, '2020-01-01T00:00:00', '2020-01-01T00:00:00')").run(id, busta, fascicolo, bs, fs, `t-${id}`);
  it('porta completezza, mancanti, suffissi, flag e posizione', () => {
    const db = nuovo(); ins(db, 'x', 1, 1, '-bis', 'ter');
    db.prepare("UPDATE fascicoli SET estremo_remoto = 1600, reato_ignoto = 1, non_procedimento = 0 WHERE id = 'x'").run();
    db.prepare("INSERT INTO persone (fascicolo_id, persona, ordine) VALUES ('x', 'Rossi, Paolo', 1)").run();
    db.prepare("INSERT INTO ordine_fascicoli (fascicolo_id, posizione) VALUES ('x', 5)").run();
    expect(elencoSchede(db)[0]).toMatchObject({ id: 'x', completezza: 3, mancanti: ['Luogo'], posizione: 5, bustaSuffisso: '-bis', fascicoloSuffisso: 'ter', nonProcedimento: false });
  });
  it('posizioni 2,1,null: prima la 1, poi la 2, poi quella senza posizione', () => {
    const db = nuovo(); ins(db, 'a', 1, 1); ins(db, 'b', 1, 2); ins(db, 'c', 1, 3);
    db.prepare("INSERT INTO ordine_fascicoli (fascicolo_id, posizione) VALUES ('a', 2), ('b', 1)").run();
    expect(elencoSchede(db).map(r => r.id)).toEqual(['b', 'a', 'c']);
  });
  it('le schede senza busta in fondo; 232 prima di 232-bis', () => {
    const db = nuovo(); ins(db, 'senza', null, 1); ins(db, 'bis', 232, 1, '-bis'); ins(db, 'liscia', 232, 2); ins(db, 'prima', 5, 1);
    expect(elencoSchede(db).map(r => r.id)).toEqual(['prima', 'liscia', 'bis', 'senza']);
  });
  it('10 000 schede in una chiamata, entro 2 secondi, senza query per riga', () => {
    const db = nuovo(); db.exec('BEGIN');
    const i = db.prepare("INSERT INTO fascicoli (id, archivio, fondo, busta, fascicolo, titolo, creato, modificato) VALUES (?, 'A', 'F', ?, ?, 'x', '2020-01-01T00:00:00', '2020-01-01T00:00:00')");
    const p = db.prepare("INSERT INTO persone (fascicolo_id, persona, ordine) VALUES (?, 'P', 1)");
    for (let n = 0; n < 10000; n++) { i.run(`id${n}`, 1 + (n % 50), 1 + Math.floor(n / 50)); if (n % 2) p.run(`id${n}`); }
    db.exec('COMMIT');
    const spia = vi.spyOn(db, 'prepare'); const t = Date.now();
    const r = elencoSchede(db, { limite: 10000 });
    expect(Date.now() - t).toBeLessThan(2000); expect(r).toHaveLength(10000);
    expect(spia.mock.calls.length).toBeLessThanOrEqual(3);
  });
});
