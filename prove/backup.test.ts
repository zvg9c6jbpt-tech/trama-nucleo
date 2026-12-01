import { mkdtempSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { controllaBackup, elencoBackup, faiBackup, ripristina } from '../src/archivio/backup.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';

describe('backup e ripristino', () => {
  it('ripristina lo stato salvato e tiene una copia di sicurezza', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trama-')); const dbp = join(dir, 't.sqlite');
    let db = apriDb(dbp);
    const ctx = { archivio: 'Archivio X', fondo: 'Fondo Y' };
    importaRighe(db, normalizzaFoglio([{ Segnatura: 'b. 1, fasc. 1' }], ctx));
    const b = faiBackup(db, join(dir, 'backup'));
    expect(controllaBackup(b).ok).toBe(true);
    importaRighe(db, normalizzaFoglio([{ Segnatura: 'b. 1, fasc. 2' }], ctx));
    expect((db.prepare('SELECT COUNT(*) n FROM fascicoli').get() as { n: number }).n).toBe(2);
    db.close();
    const r = ripristina(b, dbp, join(dir, 'sicurezza'));
    expect(r.copiaDiSicurezza).toBeTruthy();
    db = apriDb(dbp);
    expect((db.prepare('SELECT COUNT(*) n FROM fascicoli').get() as { n: number }).n).toBe(1);
    expect(elencoBackup(join(dir, 'backup'))).toHaveLength(1);
  });
  it('rifiuta un file che non è un backup', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trama-'));
    const altro = join(dir, 'altro.sqlite'); const d = new DatabaseSync(altro); d.exec('CREATE TABLE altro (a)'); d.close();
    expect(controllaBackup(altro).ok).toBe(false);
    const testo = join(dir, 'testo.sqlite'); writeFileSync(testo, 'non sono sqlite');
    expect(controllaBackup(testo).ok).toBe(false);
    expect(() => ripristina(testo, join(dir, 'db.sqlite'), join(dir, 's'))).toThrow(/non utilizzabile/);
  });
});
