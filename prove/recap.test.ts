import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb, type Db } from '../src/archivio/db.js';
import { recapElenco, recapScheda } from '../src/archivio/recap.js';
import { luoghiFuoriVocabolario } from '../src/archivio/qualita.js';

const nuovoDb = (): Db => apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
interface S { id: string; fondo?: string; busta?: number | null; fasc?: number | null; da?: number | null; a?: number | null; titolo?: string; persone?: string[]; inquisiti?: [string | null, string | null][]; luoghi?: string[]; reati?: string[] }
const scheda = (db: Db, s: S): void => {
  db.prepare("INSERT INTO fascicoli (id, archivio, fondo, fondo_id, busta, fascicolo, estremo_remoto, estremo_recente, titolo, creato, modificato) VALUES (?, 'A', 'F', ?, ?, ?, ?, ?, ?, 'x', 'x')")
    .run(s.id, s.fondo ?? 'f1', s.busta === undefined ? 1 : s.busta, s.fasc === undefined ? 1 : s.fasc, s.da ?? null, s.a ?? null, s.titolo ?? null);
  (s.persone ?? []).forEach((p, i) => db.prepare('INSERT INTO persone VALUES (?, ?, ?)').run(s.id, p, i));
  (s.inquisiti ?? []).forEach(([ind, est], i) => db.prepare('INSERT INTO imputati VALUES (?, ?, ?, ?)').run(s.id, i + 1, est, ind));
  (s.luoghi ?? []).forEach((l, i) => db.prepare('INSERT INTO luoghi VALUES (?, ?, ?)').run(s.id, i + 1, l));
  (s.reati ?? []).forEach((r, i) => db.prepare('INSERT INTO reati VALUES (?, ?, ?)').run(s.id, r, i));
};

describe('recapElenco', () => {
  it('le menzioni sono le schede diverse', () => {
    const db = nuovoDb();
    scheda(db, { id: 'a', fasc: 1, luoghi: ['Modena', 'Modena'], persone: ['Rossi, Paolo'] });
    scheda(db, { id: 'b', fasc: 2, luoghi: ['Modena'], persone: ['Rossi, Paolo'] });
    expect(recapElenco(db, 'luoghi').voci).toMatchObject([{ nome: 'Modena', menzioni: 2 }]);
    expect(recapElenco(db, 'persone').voci).toMatchObject([{ nome: 'Rossi, Paolo', menzioni: 2 }]);
  });
  it('inquisiti: indicizzato, poi esteso, righe senza nome saltate; persone e inquisiti sono conti diversi', () => {
    const db = nuovoDb();
    scheda(db, { id: 'a', inquisiti: [['Bianchi, Anna', 'Anna Bianchi'], [null, 'Carlo Verdi'], ['  ', ' '], [null, null]], persone: ['Bianchi, Anna', 'Neri, Luca'] });
    expect(recapElenco(db, 'inquisiti').voci.map(v => v.nome)).toEqual(['Bianchi, Anna', 'Carlo Verdi']);
    expect(recapElenco(db, 'persone').totale).toBe(2);
    expect(recapElenco(db, 'inquisiti').doppioni).toBeNull();
  });
  it('totale = in più schede + in una sola, e ordine senza accenti', () => {
    const db = nuovoDb();
    scheda(db, { id: 'a', fasc: 1, persone: ['Zeno', 'Òrsini', 'Bianchi'] });
    scheda(db, { id: 'b', fasc: 2, persone: ['Òrsini'] });
    const e = recapElenco(db, 'persone');
    expect(e.voci.map(v => v.nome)).toEqual(['Bianchi', 'Òrsini', 'Zeno']);
    expect(e).toMatchObject({ totale: 3, inPiuSchede: 1, inUnaSola: 2 });
  });
  it('gli anni: una scheda senza anno non annulla l\'altra, annoA usa l\'estremo recente', () => {
    const db = nuovoDb();
    scheda(db, { id: 'a', fasc: 1, da: 1621, a: 1625, persone: ['X'] });
    scheda(db, { id: 'b', fasc: 2, persone: ['X'] });
    scheda(db, { id: 'c', fasc: 3, da: 1630, persone: ['X'] });
    expect(recapElenco(db, 'persone').voci[0]).toMatchObject({ annoDa: 1621, annoA: 1630 });
    scheda(db, { id: 'd', fasc: 4, persone: ['Y'] });
    expect(recapElenco(db, 'persone').voci.find(v => v.nome === 'Y')).toMatchObject({ annoDa: null, annoA: null });
  });
  it('l\'ambito: un fondo, due fondi, vuoto = tutti', () => {
    const db = nuovoDb();
    scheda(db, { id: 'a', fondo: 'f1', persone: ['A'] });
    scheda(db, { id: 'b', fondo: 'f2', fasc: 2, persone: ['B'] });
    scheda(db, { id: 'c', fondo: 'f3', fasc: 3, persone: ['C'] });
    expect(recapElenco(db, 'persone', 'f1').voci.map(v => v.nome)).toEqual(['A']);
    expect(recapElenco(db, 'persone', ['f1', 'f2']).voci.map(v => v.nome)).toEqual(['A', 'B']);
    expect(recapElenco(db, 'persone', []).totale).toBe(3);
    expect(recapElenco(db, 'persone', null).totale).toBe(3);
  });
  it('database vuoto e fondo senza schede: tutto a zero', () => {
    const db = nuovoDb();
    for (const t of ['persone', 'inquisiti', 'luoghi'] as const) expect(recapElenco(db, t)).toMatchObject({ voci: [], totale: 0, inPiuSchede: 0, inUnaSola: 0 });
    expect(recapElenco(db, 'persone', 'nessuno').voci).toEqual([]);
  });
  it('inLista e fuoriLista coincidono con luoghiFuoriVocabolario', () => {
    const db = nuovoDb();
    scheda(db, { id: 'a', luoghi: ['Modena', 'Qui non esiste affatto'] });
    scheda(db, { id: 'b', fasc: 2, luoghi: ['Qui non esiste affatto', 'Là nemmeno'] });
    const e = recapElenco(db, 'luoghi');
    const fuori = luoghiFuoriVocabolario(db).sort();
    expect(e.voci.filter(v => !v.inLista).map(v => v.nome).sort()).toEqual(fuori);
    expect(e.fuoriLista).toBe(fuori.length);
    expect(recapElenco(db, 'persone').fuoriLista).toBeUndefined();
  });
  it('nomi con virgola, apostrofo tipografico, maiuscole e caratteri speciali restano distinti e interi', () => {
    const db = nuovoDb();
    scheda(db, { id: 'a', persone: ["D’Angelo", 'Rossi, Paolo', 'rossi, paolo', '100%', 'a_b'] });
    expect(recapElenco(db, 'persone').voci.map(v => v.nome).sort()).toEqual(['100%', 'D’Angelo', 'Rossi, Paolo', 'a_b', 'rossi, paolo'].sort());
  });
  it('10 000 schede: una sola lettura per l\'elenco', () => {
    const db = nuovoDb();
    db.exec('BEGIN');
    for (let i = 0; i < 10000; i++) scheda(db, { id: `s${i}`, busta: 1 + Math.floor(i / 100), fasc: 1 + (i % 100), persone: [`P${i % 50}`, `Q${i % 70}`, `R${i}`] });
    db.exec('COMMIT');
    let n = 0; const prep = db.prepare.bind(db); db.prepare = ((q: string) => { n++; return prep(q); }) as typeof db.prepare;
    const e = recapElenco(db, 'persone');
    expect(e.totale).toBe(50 + 70 + 10000);
    expect(n).toBeLessThanOrEqual(3);
  });
});

describe('recapScheda', () => {
  const profilo = (): Db => {
    const db = nuovoDb();
    scheda(db, { id: 'a', fasc: 1, da: 1621, persone: ['Rossi', 'Verdi'], reati: ['eresia', 'magia'], titolo: 'T1' });
    scheda(db, { id: 'b', fasc: 2, da: 1625, persone: ['Rossi', 'Verdi', 'Neri'], reati: ['eresia'] });
    scheda(db, { id: 'c', fasc: 3, da: 1634, a: 1640, persone: ['Rossi'], reati: ['magia'] });
    scheda(db, { id: 'd', fasc: 4, persone: ['Rossi'] });
    return db;
  };
  it('periodo, decenni, reati contati per scheda, insieme senza il nome stesso', () => {
    const r = recapScheda(profilo(), 'persone', 'Rossi')!;
    expect(r).toMatchObject({ nome: 'Rossi', menzioni: 4, annoDa: 1621, annoA: 1640 });
    expect(r.decenni).toEqual([{ decennio: 1620, n: 2 }, { decennio: 1630, n: 1 }]);
    expect(r.reati).toEqual([{ reato: 'eresia', n: 2 }, { reato: 'magia', n: 2 }]);
    expect(r.insieme).toEqual([{ nome: 'Verdi', n: 2 }, { nome: 'Neri', n: 1 }]);
    expect(r.schede.map(s => s.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(r.schede[0]).toMatchObject({ titolo: 'T1', busta: 1, fascicolo: 1, estremoRemoto: 1621 });
  });
  it('una scheda senza anno sta in elenco ma non nei decenni; senza numeri in fondo', () => {
    const db = profilo(); scheda(db, { id: 'e', busta: null, fasc: null, persone: ['Rossi'] });
    const r = recapScheda(db, 'persone', 'Rossi')!;
    expect(r.schede.at(-1)!.id).toBe('e');
    expect(r.decenni.reduce((t, d) => t + d.n, 0)).toBe(3);
  });
  it('nome assente o fuori ambito: null', () => {
    const db = profilo();
    expect(recapScheda(db, 'persone', 'Nessuno')).toBeNull();
    expect(recapScheda(db, 'persone', 'Rossi', 'altro-fondo')).toBeNull();
    expect(recapScheda(db, 'persone', 'Rossi', 'f1')).not.toBeNull();
  });
  it('luogo in lista e fuori lista', () => {
    const db = nuovoDb(); scheda(db, { id: 'a', luoghi: ['Modena', 'Qui non esiste affatto'] });
    expect(recapScheda(db, 'luoghi', 'Modena')!.inLista).toBe(true);
    expect(recapScheda(db, 'luoghi', 'Qui non esiste affatto')!.inLista).toBe(false);
    expect(recapScheda(db, 'persone', 'x')).toBeNull();
  });
  it('il nome si confronta esattamente: né jolly né maiuscole', () => {
    const db = nuovoDb(); scheda(db, { id: 'a', persone: ['Rossi, Paolo', '100%'] });
    expect(recapScheda(db, 'persone', 'Rossi_Paolo')).toBeNull();
    expect(recapScheda(db, 'persone', '%')).toBeNull();
    expect(recapScheda(db, 'persone', 'rossi, paolo')).toBeNull();
    expect(recapScheda(db, 'persone', '100%')).not.toBeNull();
  });
  it('inquisiti: il nome è quello indicizzato o l\'esteso', () => {
    const db = nuovoDb(); scheda(db, { id: 'a', inquisiti: [[null, 'Carlo Verdi'], ['Bianchi, Anna', 'Anna Bianchi']] });
    expect(recapScheda(db, 'inquisiti', 'Carlo Verdi')!.insieme).toEqual([{ nome: 'Bianchi, Anna', n: 1 }]);
  });
  it('600 schede: ne escono 500 e menzioni dice 600', () => {
    const db = nuovoDb(); db.exec('BEGIN');
    for (let i = 0; i < 600; i++) scheda(db, { id: `s${i}`, busta: 1 + Math.floor(i / 100), fasc: 1 + (i % 100), persone: ['Rossi'] });
    db.exec('COMMIT');
    const r = recapScheda(db, 'persone', 'Rossi')!;
    expect(r.schede).toHaveLength(500); expect(r.menzioni).toBe(600);
  });
});
