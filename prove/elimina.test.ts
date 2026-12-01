import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb, tabelle } from '../src/archivio/db.js';
import { eliminaArchivio, eliminaFondo, svuotaDb } from '../src/archivio/elimina.js';
import { bozzaScheda, creaScheda, type Bozza } from '../src/archivio/schedaNuova.js';
import { creaFondo } from '../src/archivio/struttura.js';

const nuovoDb = () => apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
const conta = (db: ReturnType<typeof nuovoDb>, t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
// Due archivi: A con i fondi A1 (2 schede, con piano di busta e vocabolario) e A2 (1 scheda); B con B1 (1 scheda).
function scenario() {
  const db = nuovoDb();
  const a1 = creaFondo(db, { archivio: 'A', denominazione: 'A1' }).id, a2 = creaFondo(db, { archivio: 'A', denominazione: 'A2' }).id, b1 = creaFondo(db, { archivio: 'B', denominazione: 'B1' }).id;
  for (const [id, n] of [[a1, 2], [a2, 1], [b1, 1]] as const) for (let i = 0; i < n; i++) creaScheda(db, id, { ...bozzaScheda(db, id, 'vuota'), busta: 1, fascicolo: i + 1, produttori: ['Ente'], dataNd: true, titolo: `Atti ${i}` } as Bozza);
  db.prepare('INSERT INTO piani_busta (fondo_id, busta, primo, ultimo, creato) VALUES (?, 1, 1, 5, \'x\')').run(a1);
  db.prepare('INSERT INTO vocabolario_fondo (fondo_id, campo, valore, forma, creato) VALUES (?, \'reato\', \'furto\', NULL, \'x\')').run(a1);
  db.prepare('INSERT INTO vocabolario_fondo (fondo_id, campo, valore, forma, creato) VALUES (?, \'reato\', \'furto\', NULL, \'x\')').run(b1);
  return { db, a1, a2, b1 };
}

describe('eliminazione', () => {
  it('elimina un fondo con le sue schede e le tabelle legate, e solo quello', () => {
    const { db, a1, a2 } = scenario();
    expect(eliminaFondo(db, a1)).toEqual({ fondi: 1, schede: 2 });
    expect(conta(db, 'fondi')).toBe(2); expect(conta(db, 'fascicoli')).toBe(2);
    expect(conta(db, 'piani_busta')).toBe(0); expect(db.prepare('SELECT COUNT(*) AS n FROM vocabolario_fondo WHERE fondo_id = ?').get(a1)).toEqual({ n: 0 });
    expect(conta(db, 'vocabolario_fondo')).toBe(1);   // quello di B1 resta
    expect((db.prepare('SELECT COUNT(*) AS n FROM fascicoli WHERE fondo_id = ?').get(a2) as { n: number }).n).toBe(1);
  });
  it('non lascia righe orfane nelle tabelle delle schede', () => {
    const { db, a1 } = scenario();
    db.prepare('INSERT INTO reati (fascicolo_id, reato) SELECT id, \'Furto\' FROM fascicoli WHERE fondo_id = ?').run(a1);
    eliminaFondo(db, a1);
    expect(db.prepare('SELECT COUNT(*) AS n FROM reati WHERE fascicolo_id NOT IN (SELECT id FROM fascicoli)').get()).toEqual({ n: 0 });
    expect(conta(db, 'reati')).toBe(0);
  });
  it('un fondo che non c\'è dà un errore e non tocca niente', () => {
    const { db } = scenario();
    expect(() => eliminaFondo(db, 'nessuno')).toThrow('Il fondo non esiste più.');
    expect(conta(db, 'fondi')).toBe(3);
  });
  it('elimina un archivio con tutti i suoi fondi, non gli altri', () => {
    const { db, b1 } = scenario();
    expect(eliminaArchivio(db, 'A')).toEqual({ fondi: 2, schede: 3 });
    expect(db.prepare('SELECT id FROM fondi').all()).toEqual([{ id: b1 }]);
    expect(conta(db, 'fascicoli')).toBe(1);
    expect(() => eliminaArchivio(db, 'A')).toThrow('L\'archivio non esiste più.');
  });
  it('svuota il database e lascia le impostazioni', () => {
    const { db } = scenario();
    db.prepare('INSERT INTO impostazioni (chiave, valore) VALUES (\'x\', \'1\')').run();
    expect(svuotaDb(db)).toEqual({ fondi: 3, schede: 4 });
    for (const t of tabelle(db).filter(t => t !== 'impostazioni')) expect([t, conta(db, t)]).toEqual([t, 0]);
    expect(conta(db, 'impostazioni')).toBe(1);
    expect(creaFondo(db, { archivio: 'A', denominazione: 'A1' }).id).toBeTruthy();   // si può ripartire
  });
});
