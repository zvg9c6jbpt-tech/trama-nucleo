// Correzioni dopo la revisione indipendente: suffissi canonici, numeri interi, extra intatti, date precise importate.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb, type Db } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { elencoSchede, leggiScheda, salvaScheda } from '../src/archivio/schede.js';
import { bozzaScheda, creaScheda } from '../src/archivio/schedaNuova.js';
import { salvaSchedaControllata, segnaturaOccupata } from '../src/archivio/salvataggio.js';
import { estremiUguali } from '../src/motore/validaScheda.js';

function nuovo(righe: Record<string, string>[] = [{ Segnatura: 'b. 232-bis, fasc. 1', Titolo: 'Atti A', Soggettario: 'Eresia' }]): { db: Db; fondoId: string; id: string } {
  const db = apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
  importaRighe(db, normalizzaFoglio(righe, { archivio: 'A', fondo: 'F' }));
  db.exec("INSERT INTO produttori (fascicolo_id, soggetto, ordine) SELECT id, 'Inquisizione di Modena', 1 FROM fascicoli");
  const fondoId = (db.prepare('SELECT fondo_id f FROM fascicoli LIMIT 1').get() as { f: string }).f;
  return { db, fondoId, id: elencoSchede(db)[0]!.id };
}

describe('suffissi di busta e fascicolo: una sola forma', () => {
  it('«bis» e «-bis» sono la stessa segnatura: occupata', () => {
    const { db, fondoId } = nuovo();
    expect(segnaturaOccupata(db, fondoId, { busta: 232, bustaSuffisso: 'bis', fascicolo: 1, fascicoloSuffisso: '' })?.titolo).toBe('Atti A');
    expect(segnaturaOccupata(db, fondoId, { busta: 232, bustaSuffisso: ' Bis. ', fascicolo: 1, fascicoloSuffisso: '' })).not.toBeNull();
  });
  it('scrivendo «ter» la scheda ha «-ter»', () => {
    const { db, id } = nuovo();
    salvaScheda(db, id, { fascicoloSuffisso: ' ter ' });
    expect(leggiScheda(db, id)!.fascicoloSuffisso).toBe('-ter');
  });
  it('salvare con «bis» su una busta che è già «-bis» non cambia la segnatura né dà falso conflitto', () => {
    const { db, id } = nuovo();
    db.prepare('UPDATE fascicoli SET estremo_remoto = 1600 WHERE id = ?').run(id);
    const s = leggiScheda(db, id)!;
    const e = salvaSchedaControllata(db, id, { bustaSuffisso: 'bis', note: 'x' }, s.modificato);
    expect(e.esito).toBe('salvata');
    expect(leggiScheda(db, id)!.bustaSuffisso).toBe('-bis');
  });
  it('creaScheda scrive la forma canonica e rifiuta una segnatura che collide', () => {
    const { db, fondoId } = nuovo();
    const b = { ...bozzaScheda(db, fondoId, 'vuota'), produttori: ['Inquisizione di Modena'], estremoRemoto: 1600, estremoRecente: 1610 };
    expect(() => creaScheda(db, fondoId, { ...b, busta: 232, bustaSuffisso: 'bis', fascicolo: 1 })).toThrow(/già in uso/);
    const c = creaScheda(db, fondoId, { ...b, busta: 232, bustaSuffisso: ' ter', fascicolo: 2, fascicoloSuffisso: ' bis ' });
    const s = leggiScheda(db, c.id)!;
    expect([s.bustaSuffisso, s.fascicoloSuffisso]).toEqual(['-ter', '-bis']);
  });
});

describe('creaScheda: busta e fascicolo sono interi positivi', () => {
  it.each([[1.5], [0], [-2], [Number.NaN]])('rifiuta %s', n => {
    const { db, fondoId } = nuovo();
    const b = { ...bozzaScheda(db, fondoId, 'vuota'), produttori: ['X'], estremoRemoto: 1600, estremoRecente: 1610, busta: 5, fascicolo: 1 };
    expect(() => creaScheda(db, fondoId, { ...b, busta: n })).toThrow(/Busta|obbligatori/);
    expect(() => creaScheda(db, fondoId, { ...b, fascicolo: n })).toThrow(/Fascicolo|obbligatori/);
  });
});

describe('altri campi: si toccano solo quelli cambiati', () => {
  it('un extra importato con più righe e un altro extra restano intatti', () => {
    const { db, id } = nuovo();
    db.prepare("INSERT INTO campi_extra (fascicolo_id, campo, ordine, valore) VALUES (?, 'Altro A', 1, 'uno'), (?, 'Altro A', 2, 'due'), (?, 'Altro B', 1, 'bi')").run(id, id, id);
    const s = leggiScheda(db, id)!;
    salvaScheda(db, id, { extra: { ...s.extra, 'Altro B': 'nuovo' } });
    const righe = db.prepare("SELECT campo, ordine, valore FROM campi_extra WHERE fascicolo_id = ? AND campo LIKE 'Altro%' ORDER BY campo, ordine").all(id);
    expect(righe).toEqual([{ campo: 'Altro A', ordine: 1, valore: 'uno' }, { campo: 'Altro A', ordine: 2, valore: 'due' }, { campo: 'Altro B', ordine: 1, valore: 'nuovo' }]);
  });
  it('togliere un extra toglie solo la riga con ordine 1', () => {
    const { db, id } = nuovo();
    db.prepare("INSERT INTO campi_extra (fascicolo_id, campo, ordine, valore) VALUES (?, 'Altro A', 1, 'uno'), (?, 'Altro A', 2, 'due')").run(id, id);
    salvaScheda(db, id, { extra: { 'Altro A': '' } });
    expect(db.prepare("SELECT ordine FROM campi_extra WHERE fascicolo_id = ? AND campo = 'Altro A'").all(id)).toEqual([{ ordine: 2 }]);
  });
});

describe('data precisa importata con la chiave dell\'importazione', () => {
  it('estremiUguali legge anche «Estremo remoto data precisa» e «Estremo recente data precisa»', () => {
    expect(estremiUguali(1644, 1644, { 'Estremo remoto data precisa': '1644-03-29', 'Estremo recente data precisa': '1644-03-29' })).toBe(1644);
    expect(estremiUguali(1644, 1644, { 'Estremo remoto data precisa': '1644-03-29', 'Estremo recente data precisa': '1644-04-01' })).toBeNull();
    expect(estremiUguali(1644, 1644, { 'Estremo remoto data precisa': '1644-03-29' })).toBeNull();
    expect(estremiUguali(1644, 1644, { 'Estremo remoto (data precisa)': '1644-03-29', 'Estremo recente data precisa': '1644-03-29' })).toBe(1644);
  });
  it('salvando una scheda importata con le due date precise uguali, la D30 chiede e «togli» toglie anche la chiave importata', () => {
    const { db, id } = nuovo();
    db.prepare("INSERT INTO campi_extra (fascicolo_id, campo, ordine, valore) VALUES (?, 'Estremo remoto data precisa', 1, '1644-03-29'), (?, 'Estremo recente data precisa', 1, '1644-03-29')").run(id, id);
    db.prepare('UPDATE fascicoli SET estremo_remoto = 1644, estremo_recente = 1644 WHERE id = ?').run(id);
    const s = leggiScheda(db, id)!;
    expect(salvaSchedaControllata(db, id, { note: 'n' }, s.modificato)).toMatchObject({ esito: 'chiede', anno: 1644 });
    const e = salvaSchedaControllata(db, id, { note: 'n' }, s.modificato, { togliRecenteSeUguali: true });
    expect(e.esito).toBe('salvata');
    const t = leggiScheda(db, id)!;
    expect(t.estremoRecente).toBeNull();
    expect(Object.keys(t.extra).filter(k => k.startsWith('Estremo recente'))).toEqual([]);
    expect(t.extra['Estremo remoto data precisa']).toBe('1644-03-29');
  });
});

describe('testi: gli spazi ai bordi non si salvano', () => {
  it('titolo e note vengono tagliati', () => {
    const { db, id } = nuovo();
    salvaScheda(db, id, { titolo: '  Nuovo titolo  ', note: ' x ' });
    const s = leggiScheda(db, id)!; expect([s.titolo, s.note]).toEqual(['Nuovo titolo', 'x']);
  });
});
