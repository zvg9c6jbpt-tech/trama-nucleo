// La scheda estesa: tutti i campi della maschera di Shiny si leggono e si scrivono, e quelli nascosti si conservano.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb, type Db } from '../src/archivio/db.js';
import { importaRighe } from '../src/archivio/importa.js';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { elencoSchede, leggiScheda, salvaScheda } from '../src/archivio/schede.js';

function nuovo(): { db: Db; id: string } {
  const db = apriDb(join(mkdtempSync(join(tmpdir(), 'trama-')), 't.sqlite'));
  importaRighe(db, normalizzaFoglio([{ Segnatura: 'b. 1, fasc. 1', Titolo: 'Atti circa Paolo Rossi', Soggettario: 'Eresia', 'Persone citate o indicizzate': 'Rossi, Paolo' }], { archivio: 'A', fondo: 'F' }));
  return { db, id: elencoSchede(db)[0]!.id };
}
const n = (db: Db, t: string, id: string) => (db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE fascicolo_id = ?`).get(id) as { n: number }).n;

describe('scheda estesa: lettura', () => {
  it('porta i campi nuovi con i default dello schema', () => {
    const { db, id } = nuovo(); const s = leggiScheda(db, id)!;
    expect(s).toMatchObject({ tortura: 'n.d.', sentenza: 'n.d.', dataNd: false, nonConsultabile: false, torturaEsaminata: false, sentenzaEsaminata: false,
      titoloManuale: false, regestoManuale: false, identitaImputatoDubbia: false, imputatiEsaminati: false, reatoIgnoto: false, luogoIgnoto: false,
      reatoTermini: {}, imputati: [], tipoTitolo: null, connettore: null, altraSegnatura: null });
    expect(s.extra).toEqual({});
    expect(s.creato).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/);
    expect(s.modificato).toBe(s.creato);
  });
});

describe('scheda estesa: scrittura', () => {
  it('round trip di ogni campo nuovo', () => {
    const { db, id } = nuovo();
    const m = { altraSegnatura: 'XII/4', siglaBusta: 'aa.', siglaFascicolo: 'n.', serie: 'Processi', busta: 7, fascicolo: 3, bustaSuffisso: '-bis', fascicoloSuffisso: '-ter',
      titoloManuale: true, regestoManuale: true, dataNd: true, nonConsultabile: true, tortura: 'sì', sentenza: 'no', torturaEsaminata: true, sentenzaEsaminata: true,
      reatoIgnoto: false, luogoIgnoto: false, reatoTermini: { Eresia: ['luteranesimo', 'anabattismo'] }, extra: { 'Estremo remoto (data precisa)': '1644-03-29' } };
    salvaScheda(db, id, { ...m });
    expect(leggiScheda(db, id)).toMatchObject(m);
    for (const t of ['n.d.', 'sì', 'no']) { salvaScheda(db, id, { tortura: t, sentenza: t }); expect(leggiScheda(db, id)).toMatchObject({ tortura: t, sentenza: t }); }
    expect(() => salvaScheda(db, id, { tortura: 'forse' })).toThrow(/Tortura/);
  });
  it('i campi nascosti si conservano', () => {
    const { db, id } = nuovo();
    db.prepare("UPDATE fascicoli SET tipo_titolo = 'Processo', connettore = 'contro', identita_imputato_dubbia = 1, imputati_esaminati = 1 WHERE id = ?").run(id);
    db.prepare("INSERT INTO imputati (fascicolo_id, ordine, esteso, indicizzato) VALUES (?, 1, 'Paolo Rossi', 'Rossi, Paolo')").run(id);
    const prima = leggiScheda(db, id)!;
    expect(prima).toMatchObject({ tipoTitolo: 'Processo', connettore: 'contro', identitaImputatoDubbia: true, imputatiEsaminati: true, imputati: [{ esteso: 'Paolo Rossi', indicizzato: 'Rossi, Paolo' }] });
    salvaScheda(db, id, { note: 'x' });
    const dopo = leggiScheda(db, id)!;
    for (const k of ['imputati', 'tipoTitolo', 'connettore', 'identitaImputatoDubbia', 'imputatiEsaminati'] as const) expect(dopo[k], k).toEqual(prima[k]);
  });
  it('i campi nascosti e l\'identità non si scrivono da qui', () => {
    const { db, id } = nuovo();
    for (const k of ['imputati', 'tipoTitolo', 'connettore', 'identitaImputatoDubbia', 'imputatiEsaminati', 'archivio', 'fondo', 'toString'])
      expect(() => salvaScheda(db, id, { [k]: [] } as never), k).toThrow(/Campo sconosciuto/);
  });
  it('i termini di un reato tolto dalla scheda spariscono', () => {
    const { db, id } = nuovo();
    salvaScheda(db, id, { reatoTermini: { Eresia: ['luteranesimo'] } });
    expect(leggiScheda(db, id)!.reatoTermini).toEqual({ Eresia: ['luteranesimo'] });
    salvaScheda(db, id, { reati: [] });
    expect(leggiScheda(db, id)!.reatoTermini).toEqual({});
    expect(n(db, 'reato_termini', id)).toBe(0);
  });
  it('extra: un valore vuoto cancella la riga', () => {
    const { db, id } = nuovo();
    salvaScheda(db, id, { extra: { 'Tipologia documentaria nel foglio': 'Processo' } });
    expect(leggiScheda(db, id)!.extra).toEqual({ 'Tipologia documentaria nel foglio': 'Processo' });
    salvaScheda(db, id, { extra: { 'Tipologia documentaria nel foglio': '' } });
    expect(leggiScheda(db, id)!.extra).toEqual({});
    expect(n(db, 'campi_extra', id)).toBe(0);
  });
  it('un campo inventato non arriva al SQL', () => {
    const { db, id } = nuovo();
    expect(() => salvaScheda(db, id, { 'busta = 1; DROP TABLE fascicoli; --': 1 } as never)).toThrow(/Campo sconosciuto/);
    expect(leggiScheda(db, id)).not.toBeNull();
  });
  it('i flag «ignoto» si spengono da soli, e «non procedimento» li spegne entrambi', () => {
    const { db, id } = nuovo();
    salvaScheda(db, id, { reati: [], reatoIgnoto: true, luogoIgnoto: true });
    expect(leggiScheda(db, id)).toMatchObject({ reatoIgnoto: true, luogoIgnoto: true });
    salvaScheda(db, id, { reati: ['Eresia'] });
    expect(leggiScheda(db, id)).toMatchObject({ reatoIgnoto: false, luogoIgnoto: true });
    salvaScheda(db, id, { luoghi: ['Napoli'] });
    expect(leggiScheda(db, id)!.luogoIgnoto).toBe(false);
    salvaScheda(db, id, { luoghi: [], reati: [], reatoIgnoto: true, luogoIgnoto: true });
    salvaScheda(db, id, { nonProcedimento: true });
    expect(leggiScheda(db, id)).toMatchObject({ nonProcedimento: true, reatoIgnoto: false, luogoIgnoto: false });
    salvaScheda(db, id, { reatoIgnoto: true });                      // un flag acceso a mano contro un'altra regola si spegne
    expect(leggiScheda(db, id)!.reatoIgnoto).toBe(false);
  });
  it('la storia tiene 20 voci, le più recenti', () => {
    const { db, id } = nuovo();
    for (let i = 1; i <= 25; i++) salvaScheda(db, id, { titolo: `T${i}` });
    const righe = db.prepare('SELECT prima FROM storia_fascicoli WHERE fascicolo_id = ? ORDER BY id').all(id) as { prima: string }[];
    expect(righe).toHaveLength(20);
    expect(JSON.parse(righe[0]!.prima).titolo).toBe('T5');
    expect(JSON.parse(righe[19]!.prima).titolo).toBe('T24');
  });
  it('una busta o un fascicolo non numerici si rifiutano', () => {
    const { db, id } = nuovo();
    expect(() => salvaScheda(db, id, { busta: 0 })).toThrow(/Busta/);
    expect(() => salvaScheda(db, id, { fascicolo: 1.5 })).toThrow(/Fascicolo/);
    expect(leggiScheda(db, id)).toMatchObject({ busta: 1, fascicolo: 1 });
  });
});
