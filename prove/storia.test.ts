// La storia di una scheda e «annulla l'ultima modifica» (R/crud.R::annulla_ultima_modifica).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb, type Db } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { elencoSchede, leggiScheda } from '../src/archivio/schede.js';
import { salvaSchedaControllata, MESSAGGIO_CONCORRENZA } from '../src/archivio/salvataggio.js';
import { storiaScheda, annullaModifica } from '../src/archivio/storiaScheda.js';

const NON_LEGGIBILE = 'Questa voce della storia non è leggibile: la scheda non viene toccata.';
function nuovo(): { db: Db; id: string } {
  const db = apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
  importaRighe(db, normalizzaFoglio([{ Segnatura: 'b. 12, fasc. 3', Titolo: 'Atti circa Maria Bianchi', Soggettario: 'Eresia' }], { archivio: 'A', fondo: 'F' }));
  db.exec('UPDATE fascicoli SET estremo_remoto = 1623, estremo_recente = 1625');
  return { db, id: elencoSchede(db)[0]!.id };
}
const mod = (db: Db, id: string) => leggiScheda(db, id)!.modificato;
const salva = (db: Db, id: string, m: Parameters<typeof salvaSchedaControllata>[2]) => salvaSchedaControllata(db, id, m, mod(db, id));
const conta = (db: Db, id: string) => (db.prepare('SELECT COUNT(*) n FROM storia_fascicoli WHERE fascicolo_id = ?').get(id) as { n: number }).n;

describe('storiaScheda', () => {
  it('(a) due salvataggi: due voci, la più recente per prima, ripristinabili', () => {
    const { db, id } = nuovo(); salva(db, id, { note: 'uno' }); salva(db, id, { regesto: 'due', luoghi: ['Napoli'] });
    const s = storiaScheda(db, id);
    expect(s).toHaveLength(2); expect(s[0]!.id).toBeGreaterThan(s[1]!.id);
    expect(s[0]).toMatchObject({ campi: ['Regesto', 'Luoghi citati'], ripristinabile: true });
    expect(s[1]).toMatchObject({ campi: ['Note libere'], ripristinabile: true });
  });
  it('(e) senza voci: []', () => { const { db, id } = nuovo(); expect(storiaScheda(db, id)).toEqual([]); });
  it('al massimo 20 voci', () => {
    const { db, id } = nuovo(); for (let i = 0; i < 22; i++) salva(db, id, { note: `n${i}` });
    expect(storiaScheda(db, id)).toHaveLength(20);
  });
});

describe('annullaModifica', () => {
  it('(b) riporta il campo, toglie la voce ripristinata e aggiunge quella del ripristino; si annulla a sua volta', () => {
    const { db, id } = nuovo(); salva(db, id, { note: 'uno' }); salva(db, id, { note: 'due' });
    expect(conta(db, id)).toBe(2);
    const r = annullaModifica(db, id, storiaScheda(db, id)[0]!.id, mod(db, id));
    expect(r.campi).toEqual(['Note libere']); expect(r.modificato).toBe(mod(db, id));
    expect(leggiScheda(db, id)!.note).toBe('uno'); expect(conta(db, id)).toBe(2);
    annullaModifica(db, id, storiaScheda(db, id)[0]!.id, mod(db, id));
    expect(leggiScheda(db, id)!.note).toBe('due');
  });
  it('ripristina anche elenchi e dati extra', () => {
    const { db, id } = nuovo(); salva(db, id, { luoghi: ['Napoli'], extra: { Chiave: 'v' } });
    annullaModifica(db, id, storiaScheda(db, id)[0]!.id, mod(db, id));
    expect(leggiScheda(db, id)).toMatchObject({ luoghi: [], extra: {} });
  });
  it('estremi uguali nel ripristino: nessuna domanda D30', () => {
    const { db, id } = nuovo(); salva(db, id, { estremoRecente: null }); // 1623-null
    db.exec('UPDATE fascicoli SET estremo_recente = 1623'); // scheda attuale: uguali
    db.exec("UPDATE storia_fascicoli SET prima = json_set(prima, '$.estremoRecente', 1623)");
    expect(() => annullaModifica(db, id, storiaScheda(db, id)[0]!.id, mod(db, id))).not.toThrow();
  });
  it('(c) voce di Shiny o JSON rotto: non ripristinabile, errore esatto, nulla toccato', () => {
    const { db, id } = nuovo(); salva(db, id, { note: 'x' });
    for (const prima of ['VVNlcmlhbGl6ZWQ=', '{rotto', '[1,2]', '"testo"']) {
      db.prepare('UPDATE storia_fascicoli SET prima = ? WHERE fascicolo_id = ?').run(prima, id);
      const s = storiaScheda(db, id); expect(s[0]!.ripristinabile, prima).toBe(false);
      const m = mod(db, id);
      expect(() => annullaModifica(db, id, s[0]!.id, m)).toThrow(NON_LEGGIBILE);
      expect(leggiScheda(db, id)!.note).toBe('x'); expect(mod(db, id)).toBe(m); expect(conta(db, id)).toBe(1);
    }
  });
  it('(d) atteso sbagliato: errore di concorrenza, nulla scritto', () => {
    const { db, id } = nuovo(); salva(db, id, { note: 'uno' });
    expect(() => annullaModifica(db, id, storiaScheda(db, id)[0]!.id, '2000-01-01T00:00:00')).toThrow(MESSAGGIO_CONCORRENZA);
    expect(leggiScheda(db, id)!.note).toBe('uno'); expect(conta(db, id)).toBe(1);
  });
  it('voce di un\'altra scheda o inesistente: non leggibile', () => {
    const { db, id } = nuovo();
    expect(() => annullaModifica(db, id, 9999, mod(db, id))).toThrow(NON_LEGGIBILE);
  });
});
