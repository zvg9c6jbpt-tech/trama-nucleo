// Il salvataggio controllato: concorrenza (R3), validazioni sui dati risultanti, domanda D30, segnatura occupata.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb, type Db } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { elencoSchede, leggiScheda, salvaScheda } from '../src/archivio/schede.js';
import { salvaSchedaControllata, segnaturaOccupata } from '../src/archivio/salvataggio.js';

const CONCORRENZA = 'La scheda è stata modificata o rimossa dopo l\'apertura: riaprila prima di salvare. Nessun dato è stato sovrascritto.';

function nuovo(): { db: Db; file: string; a: string; b: string } {
  const file = join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'); const db = apriDb(file);
  importaRighe(db, normalizzaFoglio([
    { Segnatura: 'b. 12, fasc. 3', Titolo: 'Atti circa Maria Bianchi', Soggettario: 'Eresia' },
    { Segnatura: 'b. 12, fasc. 4', Titolo: 'Atti circa Paolo Rossi', Soggettario: 'Magia' }], { archivio: 'A', fondo: 'F' }));
  db.exec('UPDATE fascicoli SET estremo_remoto = 1623, estremo_recente = 1625');
  const ids = elencoSchede(db).map(r => r.id);
  return { db, file, a: ids[0]!, b: ids[1]! };
}
const att = (db: Db, id: string) => leggiScheda(db, id)!.modificato;
const storia = (db: Db, id: string) => (db.prepare('SELECT COUNT(*) n FROM storia_fascicoli WHERE fascicolo_id = ?').get(id) as { n: number }).n;

describe('salvaSchedaControllata: salvataggio normale', () => {
  it('cambia, aggiorna `modificato` (anche nello stesso secondo) e scrive una riga di storia', () => {
    const { db, b } = nuovo(); const atteso = att(db, b);
    const r = salvaSchedaControllata(db, b, { note: 'una nota' }, atteso);
    expect(r).toMatchObject({ esito: 'salvata', cambiati: ['Note libere'], avvisi: [] });
    if (r.esito !== 'salvata') throw new Error('attesa salvata');
    expect(r.modificato).not.toBe(atteso);
    expect(r.modificato).toBe(att(db, b));
    expect(storia(db, b)).toBe(1);
  });
  it('nessuna modifica: cambiati vuoto, `modificato` invariato, nessuna storia', () => {
    const { db, b } = nuovo(); const atteso = att(db, b);
    expect(salvaSchedaControllata(db, b, { note: null }, atteso)).toEqual({ esito: 'salvata', cambiati: [], modificato: atteso, avvisi: [] });
    expect(att(db, b)).toBe(atteso); expect(storia(db, b)).toBe(0);
  });
});

describe('salvaSchedaControllata: concorrenza', () => {
  it('un altro ha salvato dopo l\'apertura: non si scrive niente', () => {
    const { db, file, b } = nuovo(); const atteso = att(db, b);
    salvaScheda(apriDb(file), b, { note: 'di un altro' });
    const storiaPrima = storia(db, b);
    expect(() => salvaSchedaControllata(db, b, { note: 'mia' }, atteso)).toThrow(CONCORRENZA);
    expect(leggiScheda(db, b)!.note).toBe('di un altro'); expect(storia(db, b)).toBe(storiaPrima);
  });
  it('scheda inesistente: lo stesso messaggio', () => {
    const { db } = nuovo();
    expect(() => salvaSchedaControllata(db, 'non-esiste', { note: 'x' }, '2020-01-01T00:00:00')).toThrow(CONCORRENZA);
  });
});

describe('salvaSchedaControllata: validazioni sui dati risultanti', () => {
  it('data mancante e n.d. non spuntato: errore e nulla scritto', () => {
    const { db, b } = nuovo();
    expect(() => salvaSchedaControllata(db, b, { estremoRemoto: null, estremoRecente: null }, att(db, b))).toThrow(/^Manca la data/);
    expect(leggiScheda(db, b)!.estremoRemoto).toBe(1623); expect(storia(db, b)).toBe(0);
  });
  it('si valida la scheda risultante, non solo la modifica', () => {
    const { db, b } = nuovo();
    db.prepare('UPDATE fascicoli SET estremo_remoto = NULL, estremo_recente = NULL WHERE id = ?').run(b);
    expect(() => salvaSchedaControllata(db, b, { note: 'x' }, att(db, b))).toThrow(/^Manca la data/);
    expect(salvaSchedaControllata(db, b, { note: 'x', dataNd: true }, att(db, b))).toMatchObject({ esito: 'salvata' });
  });
  it('anno fuori da 1200-1899', () => {
    const { db, b } = nuovo();
    expect(() => salvaSchedaControllata(db, b, { estremoRemoto: 1923, estremoRecente: null }, att(db, b))).toThrow(/L'anno 1923 è fuori dall'intervallo 1200–1899/);
  });
  it('data precisa canonica nella scheda salvata', () => {
    const { db, b } = nuovo();
    salvaSchedaControllata(db, b, { estremoRemoto: 1644, estremoRecente: 1645, extra: { 'Estremo remoto (data precisa)': '1644-3-9' } }, att(db, b));
    expect(leggiScheda(db, b)!.extra).toEqual({ 'Estremo remoto (data precisa)': '1644-03-09' });
  });
  it('scheda importata senza busta: si salva con l\'avviso, non con un errore', () => {
    const { db, b } = nuovo();
    db.prepare('UPDATE fascicoli SET busta = NULL WHERE id = ?').run(b);
    const r = salvaSchedaControllata(db, b, { note: 'x' }, att(db, b));
    expect(r).toMatchObject({ esito: 'salvata', avvisi: ['Questa scheda non ha busta, come nel foglio di origine: salvata così.'] });
  });
  it('i flag «ignoto» si spengono da soli', () => {
    const { db, b } = nuovo();
    db.prepare('UPDATE fascicoli SET reato_ignoto = 1 WHERE id = ?').run(b); db.prepare('DELETE FROM reati WHERE fascicolo_id = ?').run(b);
    salvaSchedaControllata(db, b, { reati: ['Eresia'], reatoIgnoto: true }, att(db, b));
    expect(leggiScheda(db, b)).toMatchObject({ reati: ['Eresia'], reatoIgnoto: false });
  });
  it('voci con spazi, doppie, vuote, «;», «%» e «_»: nessuna vuota o doppia, niente SQL grezzo', () => {
    const { db, b } = nuovo();
    salvaSchedaControllata(db, b, { persone: ['  Rossi, Paolo ', 'Rossi, Paolo', '', '   ', 'Bianchi, Maria', "x'; DROP TABLE persone; --", '100%_vero', 'Louis XIV (Luigi XIV; re di Francia)'] }, att(db, b));
    expect(leggiScheda(db, b)!.persone).toEqual(['Rossi, Paolo', 'Bianchi, Maria', "x'; DROP TABLE persone; --", '100%_vero', 'Louis XIV (Luigi XIV; re di Francia)']);
  });
});

describe('salvaSchedaControllata: estremi uguali (D30)', () => {
  const uguali = { estremoRemoto: 1623, estremoRecente: 1623 };
  it('senza scelta chiede e non scrive niente', () => {
    const { db, b } = nuovo(); const prima = leggiScheda(db, b);
    expect(salvaSchedaControllata(db, b, uguali, att(db, b))).toEqual({ esito: 'chiede', domanda: 'estremi-uguali', anno: 1623 });
    expect(leggiScheda(db, b)).toEqual(prima); expect(storia(db, b)).toBe(0);
  });
  it('«sì»: toglie il recente e la sua data precisa', () => {
    const { db, b } = nuovo();
    const r = salvaSchedaControllata(db, b, { ...uguali, extra: { 'Estremo remoto (data precisa)': '1623-05-01', 'Estremo recente (data precisa)': '1623-05-01' } }, att(db, b), { togliRecenteSeUguali: true });
    expect(r.esito).toBe('salvata');
    expect(leggiScheda(db, b)).toMatchObject({ estremoRemoto: 1623, estremoRecente: null, extra: { 'Estremo remoto (data precisa)': '1623-05-01' } });
  });
  it('«no»: resta com\'è', () => {
    const { db, b } = nuovo();
    salvaSchedaControllata(db, b, uguali, att(db, b), { togliRecenteSeUguali: false });
    expect(leggiScheda(db, b)).toMatchObject({ estremoRemoto: 1623, estremoRecente: 1623 });
  });
  it('date precise diverse: non sono la stessa data, nessuna domanda', () => {
    const { db, b } = nuovo();
    const r = salvaSchedaControllata(db, b, { estremoRemoto: 1644, estremoRecente: 1644, extra: { 'Estremo remoto (data precisa)': '1644-03-29', 'Estremo recente (data precisa)': '1644-04-01' } }, att(db, b));
    expect(r.esito).toBe('salvata');
  });
});

describe('salvaSchedaControllata: segnatura occupata', () => {
  it('dice la segnatura e il titolo di chi la occupa, senza scrivere', () => {
    const { db, b } = nuovo();
    expect(() => salvaSchedaControllata(db, b, { fascicolo: 3 }, att(db, b))).toThrow(
      'b.12 f.3 è già in uso da «Atti circa Maria Bianchi». Cambia il numero del fascicolo, oppure scrivi un suffisso (bis, ter…) nel campo accanto. Nulla è stato scritto.');
    expect(leggiScheda(db, b)!.fascicolo).toBe(4); expect(storia(db, b)).toBe(0);
  });
  it('la busta con suffisso è un\'altra busta; il suffisso compare nel messaggio', () => {
    const { db, a, b } = nuovo();
    expect(salvaSchedaControllata(db, b, { fascicolo: 3, bustaSuffisso: '-bis' }, att(db, b)).esito).toBe('salvata');
    expect(() => salvaSchedaControllata(db, a, { bustaSuffisso: '-bis' }, att(db, a))).toThrow(/^b\.12-bis f\.3 è già in uso da «Atti circa Paolo Rossi»/);
  });
  it('anche i suffissi di fascicolo distinguono', () => {
    const { db, b } = nuovo();
    expect(salvaSchedaControllata(db, b, { fascicolo: 3, fascicoloSuffisso: '-bis' }, att(db, b)).esito).toBe('salvata');
  });
  it('senza numeri conta come valore (F-014): non si fida dell\'indice unico', () => {
    const { db, a, b } = nuovo();
    db.prepare('UPDATE fascicoli SET busta = NULL, fascicolo = NULL WHERE id = ?').run(a);
    const fondoId = leggiScheda(db, a)!.fondoId;
    expect(segnaturaOccupata(db, fondoId, { busta: null, bustaSuffisso: '', fascicolo: null, fascicoloSuffisso: '' }, b)).toEqual({ id: a, titolo: 'Atti circa Maria Bianchi' });
    expect(segnaturaOccupata(db, fondoId, { busta: null, bustaSuffisso: '', fascicolo: null, fascicoloSuffisso: '' }, a)).toBeNull();
    expect(segnaturaOccupata(db, fondoId, { busta: 12, bustaSuffisso: '', fascicolo: 4, fascicoloSuffisso: '' })).toMatchObject({ id: b });
  });
});
