// La scheda nuova: bozza con l'eredità dal fascicolo precedente (R/crud.R::fascicolo_vuoto, prossimo_numero, R/modulo.R::EREDITATI).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb, type Db } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { elencoSchede, leggiScheda } from '../src/archivio/schede.js';
import { qualita } from '../src/archivio/qualita.js';
import { bozzaScheda, prossimoNumero, creaScheda, type Bozza } from '../src/archivio/schedaNuova.js';

function nuovo(): { db: Db; fondoId: string; ids: string[] } {
  const db = apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
  importaRighe(db, normalizzaFoglio([
    { Segnatura: 'b. 232, fasc. 1', Titolo: 'Atti A', Soggettario: 'Eresia' },
    { Segnatura: 'b. 232, fasc. 2', Titolo: 'Atti B', Soggettario: 'Magia' },
    { Segnatura: 'b. 232-bis, fasc. 1', Titolo: 'Atti C', Soggettario: 'Magia' }], { archivio: 'Archivio di prova', fondo: 'Fondo di prova' }));
  db.exec("UPDATE fascicoli SET sigla_busta = 'busta', supporto = 'pergamena', luogo_conservazione = 'Sala 3', luogo_produzione = 'Modena', modificato = '2020-01-01T00:00:00', tipologia_documentaria = 'Lettere'");
  db.exec("INSERT INTO produttori (fascicolo_id, soggetto, ordine) SELECT id, 'Inquisizione di Modena', 1 FROM fascicoli");
  db.exec("INSERT INTO lingue (fascicolo_id, lingua, ordine) SELECT id, 'italiano', 1 FROM fascicoli");
  const fondoId = (db.prepare('SELECT fondo_id f FROM fascicoli LIMIT 1').get() as { f: string }).f;
  return { db, fondoId, ids: elencoSchede(db).map(r => r.id) };
}
const n = (db: Db) => (db.prepare('SELECT COUNT(*) n FROM fascicoli').get() as { n: number }).n;

describe('prossimoNumero', () => {
  it('senza busta: massimo busta + 1; con busta: massimo fascicolo di quella busta e suffisso + 1; 1 se niente', () => {
    const { db, fondoId } = nuovo();
    expect(prossimoNumero(db, fondoId)).toBe(233);
    expect(prossimoNumero(db, fondoId, 232)).toBe(3);
    expect(prossimoNumero(db, fondoId, 232, '-bis')).toBe(2);
    expect(prossimoNumero(db, fondoId, 999)).toBe(1);
    expect(prossimoNumero(db, 'vuoto')).toBe(1);
  });
});

describe('bozza', () => {
  it('eredita dalla scheda più recente del fondo; non porta la tipologia documentaria', () => {
    const { db, fondoId, ids } = nuovo();
    db.prepare("UPDATE fascicoli SET modificato = '2021-01-01T00:00:00', supporto = 'carta', luogo_produzione = 'Roma' WHERE id = ?").run(ids[1]);
    const b = bozzaScheda(db, fondoId, 'vuota');
    expect(b).toMatchObject({ archivio: 'Archivio di prova', fondo: 'Fondo di prova', siglaBusta: 'busta', supporto: 'carta', luogoConservazione: 'Sala 3', luogoProduzione: 'Roma',
      lingue: ['italiano'], produttori: ['Inquisizione di Modena'], busta: null, fascicolo: null, tortura: 'n.d.', sentenza: 'n.d.', definizione: 'fascicolo', titolo: null, tipologiaDocumentaria: null });
  });
  it('da una scheda scelta (daId)', () => {
    const { db, fondoId, ids } = nuovo();
    db.prepare("UPDATE fascicoli SET luogo_produzione = 'Venezia' WHERE id = ?").run(ids[0]);
    expect(bozzaScheda(db, fondoId, 'vuota', ids[0]).luogoProduzione).toBe('Venezia');
  });
  it('seguente nella 232-bis resta nella 232-bis (massimo di quella busta + 1)', () => {
    const { db, fondoId, ids } = nuovo();
    expect(bozzaScheda(db, fondoId, 'seguente', ids[2])).toMatchObject({ busta: 232, bustaSuffisso: '-bis', fascicolo: 2, fascicoloSuffisso: '' });
    expect(bozzaScheda(db, fondoId, 'seguente', ids[0])).toMatchObject({ busta: 232, bustaSuffisso: '', fascicolo: 3 });
  });
  it('nuova-busta: massimo + 1, suffisso vuoto, fascicolo 1', () => {
    const { db, fondoId } = nuovo();
    expect(bozzaScheda(db, fondoId, 'nuova-busta')).toMatchObject({ busta: 233, bustaSuffisso: '', fascicolo: 1 });
  });
  it('fondo senza schede: nessuna eredità, busta 1 e fascicolo 1', () => {
    const { db } = nuovo();
    db.exec("INSERT INTO fondi (id, archivio, denominazione, creato, chiave, dichiarato) VALUES ('vuoto', 'Archivio nuovo', 'Fondo nuovo', '2020-01-01T00:00:00', 'k', 1)");
    for (const modo of ['seguente', 'nuova-busta'] as const) expect(bozzaScheda(db, 'vuoto', modo)).toMatchObject({ archivio: 'Archivio nuovo', fondo: 'Fondo nuovo', busta: 1, fascicolo: 1, produttori: [], luogoProduzione: null, siglaBusta: null });
    expect(bozzaScheda(db, 'vuoto', 'vuota')).toMatchObject({ busta: null, fascicolo: null });
  });
  it('fondo inesistente', () => { const { db } = nuovo(); expect(() => bozzaScheda(db, 'nonc\'è', 'vuota')).toThrow('Scegli un fondo.'); });
  it('non scrive niente', () => {
    const { db, fondoId, ids } = nuovo(); const prima = n(db); const s = leggiScheda(db, ids[0]!);
    bozzaScheda(db, fondoId, 'seguente'); bozzaScheda(db, fondoId, 'nuova-busta');
    expect(n(db)).toBe(prima); expect(leggiScheda(db, ids[0]!)).toEqual(s);
  });
});

const conta = (db: Db, t: string) => (db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n;
const piena = (db: Db, fondoId: string, m: Partial<Bozza> = {}): Bozza => ({ ...bozzaScheda(db, fondoId, 'nuova-busta'), titolo: 'Atti circa Anna Verdi', estremoRemoto: 1650, estremoRecente: 1652,
  persone: ['Verdi, Anna'], reati: ['Eresia'], luoghi: ['Modena'], ...m });

describe('crea', () => {
  it('scrive la scheda con le figlie, creato = modificato, nessuna storia, id diverso a ogni chiamata', () => {
    const { db, fondoId } = nuovo();
    const a = creaScheda(db, fondoId, piena(db, fondoId)); const b = creaScheda(db, fondoId, piena(db, fondoId, { busta: 500, fascicolo: 1 }));
    expect(a.id).not.toBe(b.id); expect(a.avvisi).toEqual([]);
    const s = leggiScheda(db, a.id)!;
    expect(s).toMatchObject({ titolo: 'Atti circa Anna Verdi', persone: ['Verdi, Anna'], reati: ['Eresia'], luoghi: ['Modena'], busta: 233, fascicolo: 1, produttori: ['Inquisizione di Modena'], tipologiaDocumentaria: null, fondoId });
    expect(s.creato).toBe(s.modificato); expect(a.modificato).toBe(s.modificato);
    expect(conta(db, 'storia_fascicoli')).toBe(0);
  });
  it('compare nell\'elenco con la completezza coerente; Qualità non lancia', () => {
    const { db, fondoId } = nuovo(); const { id } = creaScheda(db, fondoId, piena(db, fondoId));
    expect(elencoSchede(db).find(r => r.id === id)).toMatchObject({ completezza: 4, mancanti: [] });
    expect(() => qualita(db, fondoId)).not.toThrow();
  });
  it('archivio e fondo sono quelli del fondo, non quelli della bozza', () => {
    const { db, fondoId } = nuovo(); const { id } = creaScheda(db, fondoId, piena(db, fondoId, { archivio: 'Inventato', fondo: 'Falso' }));
    expect(leggiScheda(db, id)).toMatchObject({ archivio: 'Archivio di prova', fondo: 'Fondo di prova' });
  });
  it('validazioni: busta/fascicolo, produttore, data, anno', () => {
    const { db, fondoId } = nuovo();
    expect(() => creaScheda(db, fondoId, piena(db, fondoId, { busta: null }))).toThrow('Busta e fascicolo sono obbligatori per una scheda nuova.');
    expect(() => creaScheda(db, fondoId, piena(db, fondoId, { fascicolo: 0 }))).toThrow('Busta e fascicolo sono obbligatori per una scheda nuova.');
    expect(() => creaScheda(db, fondoId, piena(db, fondoId, { produttori: [] }))).toThrow(/^Indica il soggetto produttore/);
    expect(() => creaScheda(db, fondoId, piena(db, fondoId, { estremoRemoto: null, estremoRecente: null }))).toThrow(/^Manca la data/);
    expect(() => creaScheda(db, fondoId, piena(db, fondoId, { estremoRemoto: 1923, estremoRecente: null }))).toThrow(/L'anno 1923 è fuori dall'intervallo 1200–1899/);
    expect(conta(db, 'fascicoli')).toBe(3);
  });
  it('segnatura occupata: stesso messaggio del salvataggio; la seconda creazione non lascia residui', () => {
    const { db, fondoId } = nuovo(); creaScheda(db, fondoId, piena(db, fondoId));
    const dopo = ['fascicoli', 'persone', 'reati', 'luoghi'].map(t => conta(db, t));
    expect(() => creaScheda(db, fondoId, piena(db, fondoId, { busta: 233, fascicolo: 1 }))).toThrow('b.233 f.1 è già in uso da «Atti circa Anna Verdi». Cambia il numero del fascicolo, oppure scrivi un suffisso (bis, ter…) nel campo accanto. Nulla è stato scritto.');
    expect(['fascicoli', 'persone', 'reati', 'luoghi'].map(t => conta(db, t))).toEqual(dopo);
  });
  it('un errore a metà (estremi in ordine sbagliato) non lascia residui', () => {
    const { db, fondoId } = nuovo(); const prima = conta(db, 'fascicoli');
    expect(() => creaScheda(db, fondoId, piena(db, fondoId, { estremoRemoto: 1660, estremoRecente: 1650 }))).toThrow();
    expect(conta(db, 'fascicoli')).toBe(prima); expect(conta(db, 'persone')).toBe(0);
  });
  it('la busta 232-bis fascicolo 1 coesiste con la 232 fascicolo 1', () => {
    const { db, fondoId } = nuovo();
    const { id } = creaScheda(db, fondoId, piena(db, fondoId, { busta: 240, fascicolo: 1 }));
    expect(creaScheda(db, fondoId, piena(db, fondoId, { busta: 240, bustaSuffisso: '-bis', fascicolo: 1 })).id).not.toBe(id);
  });
  it('fondo inesistente', () => { const { db, fondoId } = nuovo(); expect(() => creaScheda(db, 'no', piena(db, fondoId))).toThrow('Scegli un fondo.'); });
  it('un dato extra e un flag «ignoto» si normalizzano come nel salvataggio', () => {
    const { db, fondoId } = nuovo();
    const { id } = creaScheda(db, fondoId, piena(db, fondoId, { extra: { 'Estremo remoto (data precisa)': '1650-3-9' }, reatoIgnoto: true }));
    expect(leggiScheda(db, id)).toMatchObject({ extra: { 'Estremo remoto (data precisa)': '1650-03-09' }, reatoIgnoto: false });
  });
});
