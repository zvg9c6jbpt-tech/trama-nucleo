import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { bozzaScheda } from '../src/archivio/schedaNuova.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { creaFondo } from '../src/archivio/struttura.js';

const nuovoDb = () => apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
const righeFondi = (db: ReturnType<typeof nuovoDb>) => db.prepare('SELECT * FROM fondi').all() as Record<string, unknown>[];
const ARC = 'Archivio di Stato di Modena';

describe('creaFondo', () => {
  it('scrive un fondo dichiarato che la bozza di scheda eredita', () => {
    const db = nuovoDb();
    const { id } = creaFondo(db, { archivio: ARC, denominazione: 'Inquisizione' });
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const r = righeFondi(db)[0]!;
    expect(r).toMatchObject({ dichiarato: 1, profilo: 'Modello', serie: null, fonte: null, archivio: ARC, denominazione: 'Inquisizione' });
    expect(bozzaScheda(db, id, 'vuota')).toMatchObject({ archivio: ARC, fondo: 'Inquisizione' });
  });
  it('scrive serie e fonte', () => {
    const db = nuovoDb();
    creaFondo(db, { archivio: ARC, denominazione: 'Inquisizione', serie: 'Processi', fonte: 'Spoglio 2026' });
    expect(righeFondi(db)[0]).toMatchObject({ serie: 'Processi', fonte: 'Spoglio 2026' });
  });
  it('errori esatti e tabella invariata', () => {
    const db = nuovoDb();
    expect(() => creaFondo(db, { archivio: '   ', denominazione: 'X' })).toThrow('Scrivi il nome dell\'archivio (es. «Archivio di Stato di Modena»).');
    expect(() => creaFondo(db, { archivio: ARC, denominazione: '' })).toThrow('Scrivi il nome del fondo (es. «Inquisizione»).');
    expect(() => creaFondo(db, { archivio: ARC, denominazione: 'X', fonte: 'a'.repeat(501) })).toThrow('La fonte è troppo lunga: al massimo 500 caratteri.');
    expect(righeFondi(db)).toHaveLength(0);
  });
  it('un nome uguale salvo maiuscole, spazi o a capo è «esiste già»; una sola riga anche col doppio clic', () => {
    const db = nuovoDb();
    creaFondo(db, { archivio: ARC, denominazione: 'Inquisizione' });
    const msg = `Il fondo «Inquisizione» di «${ARC}» esiste già: scegli quello dal pannello.`;
    for (const d of [' inquisizione ', 'INQUISIZIONE', 'Inquisizione ', '\nInquisizione\n']) expect(() => creaFondo(db, { archivio: ARC, denominazione: d })).toThrow(msg);
    expect(() => creaFondo(db, { archivio: ARC, denominazione: 'Inquisizione' })).toThrow(msg);
    expect(righeFondi(db)).toHaveLength(1);
  });
  it('un fondo nato dall\'importazione conta come esistente', () => {
    const db = nuovoDb();
    importaRighe(db, normalizzaFoglio([{ Segnatura: 'b. 1, fasc. 1', Titolo: 'Atti circa Paolo Rossi' }], { archivio: ARC, fondo: 'Inquisizione' }));
    expect(() => creaFondo(db, { archivio: ARC, denominazione: 'inquisizione' })).toThrow(/esiste già/);
  });
  it('un archivio scritto come uno esistente ne riusa la grafia', () => {
    const db = nuovoDb();
    creaFondo(db, { archivio: ARC, denominazione: 'Inquisizione' });
    creaFondo(db, { archivio: 'ARCHIVIO DI STATO DI MODENA', denominazione: 'Giustizia' });
    expect(new Set(righeFondi(db).map(r => r.archivio))).toEqual(new Set([ARC]));
  });
  it('pulisce apostrofi tipografici, invisibili e spazi doppi', () => {
    const db = nuovoDb();
    creaFondo(db, { archivio: 'Archivio  di​ Stato', denominazione: ' Sant’Uffizio  di  Roma ' });
    expect(righeFondi(db)[0]).toMatchObject({ archivio: 'Archivio di Stato', denominazione: 'Sant’Uffizio di Roma' });
  });
});
