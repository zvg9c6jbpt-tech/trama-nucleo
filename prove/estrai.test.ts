// Estrazione di persone e luogo da un titolo già scritto. Le attese vengono da R/estrazione.R::estrai_da_titolo,
// eseguita a mano sugli stessi titoli (Rscript --vanilla, da trama-lite).
import { describe, it, expect } from 'vitest';
import { estraiDalTitolo, propostaDalTitolo } from '../src/motore/estrai.js';

const nessuno = { nomi: [], alias: [], soprannomi: [], luoghi: [], scarti: [] };

describe('estraiDalTitolo (R: estrai_da_titolo)', () => {
  it('«circa Nome»: un nome', () =>
    expect(estraiDalTitolo('Atti circa Paolo Rossi')).toEqual({ ...nessuno, tipo: 'definito', nomi: ['Paolo Rossi'] }));
  it('alias fra parentesi e luogo non riconosciuto in coda (scarto)', () =>
    expect(estraiDalTitolo('Processo contro Maria Bianchi (alias La Rossa), Napoli'))
      .toEqual({ ...nessuno, tipo: 'definito', nomi: ['Maria Bianchi'], alias: ['La Rossa'], scarti: ['Napoli'] }));
  it('«Atti per diversi» è collettivo, senza nomi', () =>
    expect(estraiDalTitolo('Atti per diversi')).toEqual({ ...nessuno, tipo: 'collettivo' }));
  it('«Denunce per diversi» è collettivo', () => expect(estraiDalTitolo('Denunce per diversi').tipo).toBe('collettivo'));
  it('«contro diversi soggetti» è collettivo', () => expect(estraiDalTitolo('Processi contro diversi soggetti').tipo).toBe('collettivo'));
  it('senza circa|contro|su|di: nessuno', () => expect(estraiDalTitolo('Processo')).toEqual({ ...nessuno, tipo: 'nessuno' }));
  it('null, vuoto e soli spazi: vuoto', () => {
    for (const t of [null, '', '   ']) expect(estraiDalTitolo(t)).toEqual({ ...nessuno, tipo: 'vuoto' });
  });
  it('soprannome e luogo «di» in coda', () =>
    expect(estraiDalTitolo('Informazioni su Giovanni Neri, detto il Moro, di Capua'))
      .toEqual({ ...nessuno, tipo: 'definito', nomi: ['Giovanni Neri'], soprannomi: ['il Moro'], luoghi: ['Capua'] }));
  it('gentilizio e alias senza parentesi', () =>
    expect(estraiDalTitolo('Processo contro Anna Verdi, alias la Bella, greco'))
      .toEqual({ ...nessuno, tipo: 'definito', nomi: ['Anna Verdi'], alias: ['la Bella'], luoghi: ['Grecia'] }));
  it('più nomi separati da virgola: solo il primo è il nome, gli altri pezzi sono scarti', () =>
    expect(estraiDalTitolo('Processo contro Rossi, Paolo, Bianchi, Maria'))
      .toEqual({ ...nessuno, tipo: 'definito', nomi: ['Rossi'], scarti: ['Paolo', 'Bianchi', 'Maria'] }));
  it('luogo dopo il nome', () =>
    expect(estraiDalTitolo('Denuncia contro Pietro Gallo, di Roma')).toEqual({ ...nessuno, tipo: 'definito', nomi: ['Pietro Gallo'], luoghi: ['Roma'] }));
  it('«(detto X)» fra parentesi finisce fra gli alias, come in R', () =>
    expect(estraiDalTitolo('Atti contro Gilberto de Vasto (detto Gil)'))
      .toEqual({ ...nessuno, tipo: 'definito', nomi: ['Gilberto de Vasto'], alias: ['detto Gil'] }));
});

describe('propostaDalTitolo', () => {
  it('persone in forma «Cognome, Nome», primo luogo, identità non dubbia', () =>
    expect(propostaDalTitolo('Denuncia contro Pietro Gallo, di Roma')).toMatchObject({ persone: ['Gallo, Pietro'], luogo: 'Roma', identitaDubbia: false }));
  it('titolo collettivo: nessuna persona, identità dubbia', () =>
    expect(propostaDalTitolo('Atti per diversi')).toMatchObject({ persone: [], luogo: null, identitaDubbia: true }));
  it('titolo vuoto o fuori schema: proposta vuota, con il tipo', () => {
    expect(propostaDalTitolo(null)).toEqual({ tipo: 'vuoto', persone: [], luogo: null, identitaDubbia: false });
    expect(propostaDalTitolo('Processo')).toEqual({ tipo: 'nessuno', persone: [], luogo: null, identitaDubbia: false });
  });
});
