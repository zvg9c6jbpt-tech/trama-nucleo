// Le correzioni nate dalla critica del 24/11: ciascuna ha la sua prova.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { elencoSchede, leggiScheda, salvaScheda } from '../src/archivio/schede.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { normalizzaCella } from '../src/motore/normalizza.js';

const nuovo = () => apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
const riga = (extra: Record<string, string> = {}) => ({ Segnatura: 'b. 1, fasc. 1', Titolo: 'Atti', ...extra });
const importa = (db: ReturnType<typeof nuovo>, r: Record<string, string>) => importaRighe(db, normalizzaFoglio([r as never], { archivio: 'A', fondo: 'F' }));

describe('import: niente si perde', () => {
  it('le colonne senza casa nella scheda vanno in campi_extra', () => {
    const db = nuovo();
    importa(db, riga({ Eventi: 'sequestro', 'Manifest IIIF': 'http://x/m.json', Numerazione: '12' }));
    const e = db.prepare('SELECT campo, valore FROM campi_extra ORDER BY campo').all() as { campo: string; valore: string }[];
    expect(e.map(x => x.campo)).toEqual(expect.arrayContaining(['Eventi', 'Manifest IIIF', 'Numerazione']));
    expect(e.find(x => x.campo === 'Eventi')!.valore).toBe('sequestro');
  });
  it('data: «n.d.» dichiarato solo se scritto, e il testo della data resta', () => {
    const db = nuovo();
    importa(db, riga({ 'Estremo remoto': '' }));
    importa(db, { ...riga({ 'Estremo remoto': 'n.d.' }), Segnatura: 'b. 1, fasc. 2' });
    importa(db, { ...riga({ 'Estremo remoto': 'sec. XVI' }), Segnatura: 'b. 1, fasc. 3' });
    importa(db, { ...riga({ 'Estremo remoto': '1625-01-09' }), Segnatura: 'b. 1, fasc. 4' });
    const nd = (n: number) => (db.prepare('SELECT data_nd FROM fascicoli WHERE fascicolo = ?').get(n) as { data_nd: number }).data_nd;
    expect([nd(1), nd(2), nd(3), nd(4)]).toEqual([0, 1, 0, 0]);
    const extra = (n: number) => db.prepare("SELECT campo, valore FROM campi_extra WHERE fascicolo_id = (SELECT id FROM fascicoli WHERE fascicolo = ?) AND campo LIKE 'Estremo remoto%'").all(n);
    expect(extra(3)).toEqual([{ campo: 'Estremo remoto non risolto', valore: 'sec. XVI' }]);
    expect(extra(4)).toEqual([{ campo: 'Estremo remoto data precisa', valore: '1625-01-09' }]);
  });
  it('un database nuovo ha gli indici UNIQUE sulla segnatura', () => {
    const idx = (nuovo().prepare("SELECT name FROM sqlite_master WHERE type='index'").all() as { name: string }[]).map(r => r.name);
    expect(idx).toEqual(expect.arrayContaining(['idx_segnatura_fondo_id', 'idx_segnatura_senza_numeri']));
  });
});

describe('foglio', () => {
  it('persone con «;»: il titolo si concorda come con «|»', () => {
    const base = { Segnatura: 'b. 1, fasc. 1', Titolo: 'Atti contro paolo rossi', 'Persone citate o indicizzate': 'Rossi, Paolo; Bianchi, Anna' };
    const a = normalizzaFoglio([base as never], { archivio: 'A', fondo: 'F' })[0]!;
    const b = normalizzaFoglio([{ ...base, 'Persone citate o indicizzate': 'Rossi, Paolo|Bianchi, Anna' } as never], { archivio: 'A', fondo: 'F' })[0]!;
    expect(a.riga.Titolo).toBe(b.riga.Titolo);
  });
  it('i numeri di riga sono quelli di Excel', () => {
    const r = normalizzaFoglio([riga() as never, riga({ Segnatura: 'b. 1, fasc. 2' }) as never], { archivio: 'A', fondo: 'F' }, [2, 5]);
    expect(r.map(x => x.numero)).toEqual([2, 5]);
  });
  it('«c. 1590» con o senza spazio finale: la stessa proposta', () => {
    const p = (v: string) => normalizzaCella('Estremo remoto', v, {}).proposte.length;
    expect(p('c. 1590')).toBeGreaterThan(0);
    expect(p('c. 1590 ')).toBe(p('c. 1590'));
  });
});

describe('salvaScheda', () => {
  it('rifiuta un anno scritto male senza cancellare quello vecchio', () => {
    const db = nuovo(); importa(db, riga({ 'Estremo remoto': '1590' }));
    const id = elencoSchede(db)[0]!.id;
    expect(() => salvaScheda(db, id, { estremoRemoto: NaN })).toThrow('non è un anno');
    expect(leggiScheda(db, id)!.estremoRemoto).toBe(1590);
  });
  it('togliendo un reato si tolgono i suoi termini e cade «ignoto»', () => {
    const db = nuovo(); importa(db, riga({ Soggettario: 'Eresia|Magia' }));
    const id = elencoSchede(db)[0]!.id;
    db.prepare("INSERT INTO reato_termini (fascicolo_id, reato, termine) VALUES (?, 'Magia', 'sortilegio')").run(id);
    db.prepare('UPDATE fascicoli SET reato_ignoto = 1 WHERE id = ?').run(id);
    salvaScheda(db, id, { reati: ['Eresia'] });
    expect(db.prepare('SELECT COUNT(*) n FROM reato_termini').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT reato_ignoto r FROM fascicoli').get()).toEqual({ r: 0 });
  });
});

describe('1/12: meno dubbi inutili', () => {
  it('le parentesi non sono «maiuscole in mezzo»', async () => { const { proposteNome } = await import('../src/motore/persone.js'); expect(proposteNome('Maimone (Aymon), Goffredo')).toEqual([]); });
  it('«Cognome, Nome di» con la virgola non è un dubbio', async () => { const { proposteNome } = await import('../src/motore/persone.js'); expect(proposteNome('Cotognac, Michele di')).toEqual([]); });
  it('«de Amato» nel titolo prende la forma della colonna Persone', async () => { const { concordaTitolo } = await import('../src/motore/concordanza.js'); const e = concordaTitolo('Processo contro Cesare de Amato', ["D'Amato, Cesare"], true); expect(e.proposte).toEqual([]); expect(e.titolo).toBe("Processo contro Cesare D'Amato"); });
  it('«Tunisi» diventa «Tunis (Tunisi)» da solo', async () => { const { FormeLocali } = await import('../src/motore/luoghi.js'); expect(new FormeLocali().cerca('Tunisi')).toEqual({ nuova: 'Tunis (Tunisi)', sicura: true }); });
});

describe('1/12: forma locale sempre automatica', () => {
  it('«Negroponte» diventa da solo «Chalkida (Negroponte)»', async () => {
    const { FormeLocali } = await import('../src/motore/luoghi.js');
    expect(new FormeLocali().cerca('Negroponte')).toEqual({ nuova: 'Chalkida (Negroponte)', sicura: true });
  });
});
