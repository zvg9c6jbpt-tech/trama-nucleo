import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { esportaFondo, righeDelFondo } from '../src/archivio/esportaFondo.js';
import { creaFondo } from '../src/archivio/struttura.js';
import { elencoSchede, leggiScheda } from '../src/archivio/schede.js';
import { leggiFoglio, normalizzaFoglio } from '../src/foglio/foglio.js';
import { origineFoglio } from '../src/motore/origine.js';

const dir = () => mkdtempSync(join(tmpdir(), 'trama-'));
const nuovoDb = () => apriDb(join(dir(), 't.sqlite'));
const CTX = { archivio: 'Archivio di Stato di Modena', fondo: 'Inquisizione', formatoSegnatura: 'ASMo' as const };
const FOGLIO = [
  { Segnatura: 'Archivio di Stato di Modena, Inquisizione, b. 12, fasc. 1', Titolo: 'Atti circa Paolo Rossi, "il Moro"', 'Persone citate o indicizzate': 'Rossi, Paolo|Verdi, Mario', Soggettario: 'Eresia|Magia', Lingua: 'Italiano; Latino', 'Luoghi citati o indicizzati': 'Napoli|Roma', 'Estremo remoto': '1555', 'Note libere': 'Prima riga\nseconda riga, con virgola', 'Colonna mia': 'x' },
  { Segnatura: 'Archivio di Stato di Modena, Inquisizione, b. 12, fasc. 2', Titolo: 'Atti circa Anna Neri', 'Estremo remoto': 'n.d.', Soggettario: 'Bigamia' },
];
const riempi = () => { const db = nuovoDb(); const r = normalizzaFoglio(FOGLIO, CTX); importaRighe(db, r); return db; };
const fondoDi = (db: ReturnType<typeof nuovoDb>, nome = 'Inquisizione') => (db.prepare('SELECT id FROM fondi WHERE denominazione = ?').get(nome) as { id: string }).id;

describe('righeDelFondo', () => {
  it('rende le schede nel modello a 28 colonne, in ordine, senza schede di altri fondi', () => {
    const db = riempi(); creaFondo(db, { archivio: 'Archivio di Stato di Modena', denominazione: 'Altro' });
    importaRighe(db, normalizzaFoglio([{ Segnatura: 'Archivio di Stato di Modena, Altro, b. 1, fasc. 1', Titolo: 'Altro fondo' }], { archivio: 'Archivio di Stato di Modena', fondo: 'Altro', formatoSegnatura: 'ASMo' }));
    const righe = righeDelFondo(db, fondoDi(db));
    expect(righe.map(r => r.Titolo)).toEqual(['Atti circa Paolo Rossi, "il Moro"', 'Atti circa Anna Neri']);
    expect(righe[0]!.Segnatura).toBe('Archivio di Stato di Modena, Inquisizione, b. 12, fasc. 1');
    expect(righe[0]!['Persone citate o indicizzate']).toBe('Rossi, Paolo|Verdi, Mario');
    expect(righe[0]!['Colonna mia' as never]).toBeUndefined();
    expect(righe[1]!['Estremo remoto']).toBe('n.d.');
  });
  it('andata e ritorno: il file esportato, importato in un database vuoto, dà le stesse schede', async () => {
    const db = riempi(); const f = join(dir(), 'fondo.xlsx');
    await esportaFondo(db, fondoDi(db), 'xlsx', f);
    const letto = await leggiFoglio(f);
    const o = origineFoglio(letto.righe);
    const db2 = nuovoDb(); importaRighe(db2, normalizzaFoglio(letto.righe, { archivio: o.archivio!, fondo: o.fondo!, formatoSegnatura: o.formatoSegnatura }));
    const a = elencoSchede(db).map(s => leggiScheda(db, s.id)!), b = elencoSchede(db2).map(s => leggiScheda(db2, s.id)!);
    expect(b).toHaveLength(2);
    // Le colonne fuori dal modello (qui «Colonna mia») non fanno parte del foglio esportato.
    const nucleo = (s: typeof a[number]) => ({ ...s, id: '', fondoId: '', creato: '', modificato: '', extra: Object.fromEntries(Object.entries(s.extra).filter(([k]) => k !== 'Colonna mia')) });
    expect(b.map(nucleo)).toEqual(a.map(nucleo));
  });
  it('csv: virgole, a capo e virgolette ben formati, BOM per Excel', async () => {
    const db = riempi(); const f = join(dir(), 'fondo.csv');
    await esportaFondo(db, fondoDi(db), 'csv', f);
    const t = readFileSync(f, 'utf8');
    expect(t.charCodeAt(0)).toBe(0xFEFF);
    expect(t).toContain('"Atti circa Paolo Rossi, ""il Moro"""');
    expect(t).toContain('"Prima riga\nseconda riga, con virgola"');
    expect(t.split('\r\n')[0]).toContain('Segnatura,Altra segnatura,Titolo');
  });
  it('errori in italiano: fondo senza schede e fondo inesistente', async () => {
    const db = nuovoDb(); const { id } = creaFondo(db, { archivio: 'A', denominazione: 'Vuoto' });
    await expect(esportaFondo(db, id, 'xlsx', join(dir(), 'x.xlsx'))).rejects.toThrow('Il fondo non ha schede da esportare.');
    await expect(esportaFondo(db, 'non-c-e', 'csv', join(dir(), 'x.csv'))).rejects.toThrow('Il fondo non esiste più: scegline un altro dal pannello.');
  });
});
