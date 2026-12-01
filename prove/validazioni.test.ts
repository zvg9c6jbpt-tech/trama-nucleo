// Le validazioni di una scheda al salvataggio (R/salvataggio_server.R e R/crud.R::controllo_collocazione): pure, senza database.
import { describe, expect, it } from 'vitest';
import { validaScheda, estremiUguali, dataPrecisa, type DatiValidazione } from '../src/motore/validaScheda.js';

const base: DatiValidazione = { nuova: false, busta: 12, fascicolo: 3, estremoRemoto: 1623, estremoRecente: 1625, dataNd: false, produttori: ['Inquisizione di Napoli'], extra: {} };
const v = (m: Partial<DatiValidazione> = {}) => validaScheda({ ...base, ...m });
const REMOTO = 'Estremo remoto (data precisa)', RECENTE = 'Estremo recente (data precisa)';

describe('validaScheda: collocazione', () => {
  it('scheda valida: niente errori né avvisi', () => expect(v()).toMatchObject({ errori: [], avvisi: [] }));
  it('nuova senza busta o senza fascicolo', () => {
    for (const m of [{ busta: null }, { fascicolo: null }, { busta: 0 }, { busta: -2 }, { fascicolo: 0 }])
      expect(v({ nuova: true, ...m }).errori[0], JSON.stringify(m)).toBe('Busta e fascicolo sono obbligatori per una scheda nuova.');
  });
  it('esistente senza busta o fascicolo: solo avvisi', () => {
    expect(v({ busta: null })).toMatchObject({ errori: [], avvisi: ['Questa scheda non ha busta, come nel foglio di origine: salvata così.'] });
    expect(v({ fascicolo: null })).toMatchObject({ errori: [], avvisi: ['Questa scheda non ha numero di fascicolo, come nel foglio di origine: salvata così.'] });
    expect(v({ busta: null, fascicolo: null }).avvisi).toHaveLength(2);
  });
  it('nuova senza produttori', () => {
    expect(v({ nuova: true, produttori: [] }).errori[0]).toBe('Indica il soggetto produttore (un ente, per esempio «Inquisizione di Napoli»): la prima scheda di un fondo lo fissa per le successive.');
    expect(v({ nuova: true, produttori: ['  ', ''] }).errori).toHaveLength(1);
    expect(v({ nuova: false, produttori: [] }).errori).toEqual([]);
  });
});

describe('validaScheda: date', () => {
  it('senza data e senza n.d.', () => expect(v({ estremoRemoto: null, estremoRecente: null }).errori[0])
    .toBe('Manca la data: inserisci l\'estremo remoto, oppure spunta «n.d.» se la fonte non la dà. Nulla è stato scritto.'));
  it('solo il recente', () => expect(v({ estremoRemoto: null }).errori[0])
    .toBe('Manca l\'estremo remoto: c\'è solo il recente. Inseriscilo (anche uguale al recente).'));
  it('n.d. spuntato senza date è valido', () => expect(v({ estremoRemoto: null, estremoRecente: null, dataNd: true }).errori).toEqual([]));
  it('data e n.d. insieme', () => expect(v({ dataNd: true }).errori[0]).toBe('Data inserita e «n.d.» spuntato insieme: togli uno dei due. Nulla è stato scritto.'));
  it('anni 1200 e 1899 ammessi, 1199 e 1900 no', () => {
    expect(v({ estremoRemoto: 1200, estremoRecente: 1899 }).errori).toEqual([]);
    expect(v({ estremoRemoto: 1199, estremoRecente: null }).errori[0]).toBe('L\'anno 1199 è fuori dall\'intervallo 1200–1899: correggilo. Nulla è stato scritto.');
    expect(v({ estremoRemoto: 1899, estremoRecente: 1900 }).errori[0]).toBe('L\'anno 1900 è fuori dall\'intervallo 1200–1899: correggilo. Nulla è stato scritto.');
    expect(v({ estremoRemoto: 1923, estremoRecente: null }).errori[0]).toContain('L\'anno 1923');
  });
  it('recente prima del remoto', () => expect(v({ estremoRemoto: 1623, estremoRecente: 1620 }).errori[0])
    .toBe('L\'estremo recente (1620) viene prima del remoto (1623): correggi le date. Nulla è stato scritto.'));
});

describe('validaScheda: data precisa', () => {
  it('forma canonica: aaaa-mm-gg resta, «mese aaaa» e aaaa-mm danno «mese aaaa» (come R)', () => {
    expect(v({ estremoRemoto: 1644, extra: { [REMOTO]: '1644-3-9' } }).extra).toEqual({ [REMOTO]: '1644-03-09' });
    expect(v({ estremoRemoto: 1644, extra: { [REMOTO]: ' 1644-03-29 ' } }).extra).toEqual({ [REMOTO]: '1644-03-29' });
    expect(v({ estremoRemoto: 1644, extra: { [REMOTO]: 'Marzo 1644' } }).extra).toEqual({ [REMOTO]: 'marzo 1644' });
    expect(v({ estremoRemoto: 1644, extra: { [REMOTO]: '1644-03' } }).extra).toEqual({ [REMOTO]: 'marzo 1644' });
  });
  it('vuota: si toglie da extra, le altre chiavi restano', () =>
    expect(v({ extra: { [REMOTO]: '   ', 'Tipologia documentaria nel foglio': 'Processo' } }).extra).toEqual({ 'Tipologia documentaria nel foglio': 'Processo' }));
  it('non valida', () => {
    for (const t of ['pippo', '1644-13-01', '1644-02-30', '1644-00-10', 'smarzo 1644'])
      expect(v({ extra: { [REMOTO]: t } }).errori[0], t).toBe(`«${t}» non è una data: scrivi «aaaa-mm-gg» (1644-03-29) o «mese aaaa» (marzo 1644). Nulla è stato scritto.`);
  });
  it('anno diverso dal campo', () => {
    expect(v({ estremoRemoto: 1645, extra: { [REMOTO]: '1644-03-29' } }).errori[0]).toBe('La data «1644-03-29» è del 1644, ma l\'estremo remoto è 1645: devono coincidere. Nulla è stato scritto.');
    expect(v({ extra: { [RECENTE]: '1644-03-29' } }).errori[0]).toBe('La data «1644-03-29» è del 1644, ma l\'estremo recente è 1625: devono coincidere. Nulla è stato scritto.');
    expect(v({ estremoRecente: null, extra: { [RECENTE]: '1644-03-29' } }).errori[0]).toContain('l\'estremo recente è vuoto');
  });
  it('29 febbraio: solo negli anni bisestili', () => {
    expect(dataPrecisa('1644-02-29')).toMatchObject({ anno: 1644, canonica: '1644-02-29' });
    expect(dataPrecisa('1643-02-29')).toBeNull();
    expect(dataPrecisa('1700-02-29')).toBeNull();
  });
});

describe('estremiUguali', () => {
  it('l\'anno se uguali, altrimenti null', () => {
    expect(estremiUguali(1623, 1623)).toBe(1623);
    expect(estremiUguali(1623, null)).toBeNull();
    expect(estremiUguali(null, null)).toBeNull();
    expect(estremiUguali(1623, 1625)).toBeNull();
  });
  it('con date precise diverse non sono la stessa data (R/anomalie.R::estremi_uguali)', () => {
    expect(estremiUguali(1644, 1644, { [REMOTO]: '1644-03-29', [RECENTE]: '1644-04-01' })).toBeNull();
    expect(estremiUguali(1644, 1644, { [REMOTO]: '1644-03-29', [RECENTE]: '1644-03-29' })).toBe(1644);
  });
});
