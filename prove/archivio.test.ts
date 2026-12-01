import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb, atomico, tabelle } from '../src/archivio/db.js';

describe('archivio', () => {
  it('crea le 23 tabelle dello schema di Trama Lite e le 5 del registro del testo di prima', () => {
    const db = apriDb(':memory:');
    expect(tabelle(db)).toHaveLength(28);
  });
  it('atomico: un errore annulla tutto', () => {
    const db = apriDb(':memory:');
    const ora = '2026-11-24';
    expect(() => atomico(db, () => {
      db.prepare("INSERT INTO fascicoli (id, archivio, fondo, creato, modificato) VALUES ('a','A','F',?,?)").run(ora, ora);
      throw new Error('boom');
    })).toThrow('boom');
    expect((db.prepare('SELECT count(*) AS n FROM fascicoli').get() as { n: number }).n).toBe(0);
  });
  // Sul database vero (percorso in TRAMA_DB_R) si lavora solo su una COPIA, in sola lettura. Senza la variabile la prova si salta.
  const vero = process.env.TRAMA_DB_R ?? '';
  it.skipIf(!vero || !existsSync(vero))('apre una copia del database vero senza modificarlo', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trama-ts-')); const copia = join(dir, 'copia.sqlite');
    copyFileSync(vero, copia);
    const db = apriDb(copia, { soloLettura: true });
    const n = (db.prepare('SELECT count(*) AS n FROM fascicoli').get() as { n: number }).n;
    expect(n).toBeGreaterThanOrEqual(0);
    console.log(`copia del database vero: ${n} fascicoli, ${tabelle(db).length} tabelle`);
    db.close(); rmSync(dir, { recursive: true, force: true });
  });
});
