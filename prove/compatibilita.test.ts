// Compatibilità del database dopo la schedatura completa: nessuna tabella nuova, backup valido, righe di Shiny leggibili.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb, tabelle } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { elencoSchede, leggiScheda } from '../src/archivio/schede.js';
import { bozzaScheda, creaScheda } from '../src/archivio/schedaNuova.js';
import { salvaSchedaControllata } from '../src/archivio/salvataggio.js';
import { storiaScheda } from '../src/archivio/storiaScheda.js';
import { controllaBackup, faiBackup } from '../src/archivio/backup.js';

const cartella = () => mkdtempSync(join(tmpdir(), 'trama-'));

describe('compatibilità del database', () => {
  it('dopo importazione, scheda nuova e modifica: il backup è valido, si riapre e dà le stesse schede; nessuna tabella nuova', () => {
    const dir = cartella(), percorso = join(dir, 't.sqlite');
    const db = apriDb(percorso);
    importaRighe(db, normalizzaFoglio([{ Segnatura: 'b. 1, fasc. 1', Titolo: 'Atti A', Soggettario: 'Eresia' }], { archivio: 'Archivio di prova', fondo: 'Fondo di prova' }));
    const fondoId = (db.prepare('SELECT fondo_id f FROM fascicoli LIMIT 1').get() as { f: string }).f;
    db.exec("INSERT INTO produttori (fascicolo_id, soggetto, ordine) SELECT id, 'Inquisizione di Modena', 1 FROM fascicoli");
    const b = bozzaScheda(db, fondoId, 'seguente');
    const c = creaScheda(db, fondoId, { ...b, titolo: 'Atti B', estremoRemoto: 1644, estremoRecente: 1650, reati: ['Magia'], produttori: ['Inquisizione di Modena'] });
    const e = salvaSchedaControllata(db, c.id, { note: 'Una nota.' }, c.modificato);
    expect(e.esito).toBe('salvata');
    const prima = elencoSchede(db).map(r => r.id).sort();
    const copia = faiBackup(db, join(dir, 'backup'));
    db.close();
    expect(controllaBackup(copia).ok).toBe(true);
    const d2 = apriDb(copia, { soloLettura: true });
    expect(elencoSchede(d2).map(r => r.id).sort()).toEqual(prima);
    expect(leggiScheda(d2, c.id)?.note).toBe('Una nota.');
    const nuovoDb = apriDb(join(cartella(), 'nuovo.sqlite'));
    expect(tabelle(d2)).toEqual(tabelle(nuovoDb));
    d2.close(); nuovoDb.close();
  });

  it('una riga di storia nel formato di Shiny non rompe la storia e non si può ripristinare', () => {
    const db = apriDb(join(cartella(), 't.sqlite'));
    importaRighe(db, normalizzaFoglio([{ Segnatura: 'b. 1, fasc. 1', Titolo: 'Atti A' }], { archivio: 'A', fondo: 'F' }));
    const id = elencoSchede(db)[0]!.id;
    db.prepare('INSERT INTO storia_fascicoli (fascicolo_id, quando, campi, prima) VALUES (?, ?, ?, ?)').run(id, '2020-01-01 10:00:00', 'titolo', 'list(id = "x", titolo = "Vecchio")');
    const s = storiaScheda(db, id);
    expect(s).toHaveLength(1);
    expect(s[0]!.ripristinabile).toBe(false);
    expect(s[0]!.campi).toEqual(['titolo']);
    db.close();
  });
});
