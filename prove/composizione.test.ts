// Parità con R: composizione dei nomi (R/compose.R). Il JSON lo scrive strumenti/parita-r/composizione.R.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { indicizzaNome, normalizzaPersona, estendiNome, elencaNomi, componiTitoloScheda, componiRegestoScheda, tipoDaTipologia, type DatiComposizione } from '../src/motore/compone.js';

interface CasoNome { in: string | null; indicizza: string | null; normalizza: string | null; estendi: string | null }
const parita = JSON.parse(readFileSync(new URL('../dati-sviluppo/parita-composizione.json', import.meta.url), 'utf8')) as {
  nomi: CasoNome[]; elenchi: { in: string[]; out: string }[];
  schede: { etichetta: string; dati: DatiComposizione; titolo: string | null; regesto: string | null; titoloForza: string | null; regestoForza: string | null }[];
  tipi: { in: string | null; out: string | null }[];
};
// `NA` di R diventa `null` nel JSON: le funzioni TS accettano `string | null` e restituiscono la stringa vuota dove R restituisce `NA`.
const comeR = (x: string | null) => x ?? '';

describe('parità con R: nomi', () => {
  it('il file di parità ha almeno 60 nomi', () => expect(parita.nomi.length).toBeGreaterThanOrEqual(60));
  for (const c of parita.nomi) {
    it(`nome «${c.in}»`, () => {
      expect(indicizzaNome(c.in), 'indicizza').toBe(comeR(c.indicizza));
      expect(normalizzaPersona(c.in), 'normalizza').toBe(comeR(c.normalizza));
      expect(estendiNome(c.in), 'estendi').toBe(comeR(c.estendi));
    });
  }
  it('elenca i nomi con virgole e una sola «e» finale', () => {
    for (const e of parita.elenchi) expect(elencaNomi(e.in), JSON.stringify(e.in)).toBe(e.out);
  });
});

describe('parità con R: titolo e regesto', () => {
  it('il file di parità ha almeno 40 schede', () => expect(parita.schede.length).toBeGreaterThanOrEqual(40));
  for (const [i, s] of parita.schede.entries()) {
    it(`scheda ${i + 1}: ${s.etichetta}`, () => {
      expect(componiTitoloScheda(s.dati), 'titolo').toBe(s.titolo);
      expect(componiRegestoScheda(s.dati), 'regesto').toBe(s.regesto);
      expect(componiTitoloScheda(s.dati, true), 'titolo forzato').toBe(s.titoloForza);
      expect(componiRegestoScheda(s.dati, true), 'regesto forzato').toBe(s.regestoForza);
    });
  }
  it('tipoDaTipologia come in R', () => {
    for (const t of parita.tipi) expect(tipoDaTipologia(t.in), String(t.in)).toBe(t.out === null ? '' : t.out);
  });
  const base: DatiComposizione = {
    tipologiaDocumentaria: 'Processi', tipoTitolo: null, connettore: null, imputati: [], persone: ['Rossi, Paolo'], reati: ['Magia'], luoghi: [],
    tortura: 'n.d.', sentenza: 'n.d.', identitaImputatoDubbia: false, imputatiEsaminati: false, reatoIgnoto: false, luogoIgnoto: false,
    nonProcedimento: false, titolo: null, regesto: null, titoloManuale: false, regestoManuale: false,
  };
  it('un non procedimento non ha regesto', () => expect(componiRegestoScheda({ ...base, nonProcedimento: true })).toBeNull());
  it('tipoDaTipologia(null) non lancia', () => expect(() => tipoDaTipologia(null)).not.toThrow());
});
