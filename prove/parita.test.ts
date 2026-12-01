// Parità con l'app R: gli stessi input (stringhe reali dal database, più casi di prova) danno gli stessi risultati.
// `dati/parita-r.json` lo scrive R (le funzioni `sciogli_santi`, `.produttore_canonico`, `luogo_forma_locale` di Trama Lite).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sciogliSanti } from '../src/motore/santi.js';
import { produttoreCanonico } from '../src/motore/produttore.js';
import { FormeLocali } from '../src/motore/luoghi.js';
import { classifica } from '../src/motore/vocabolari.js';

const r = JSON.parse(readFileSync(new URL('../dati-sviluppo/parita-r.json', import.meta.url), 'utf8'));
const come = <T,>(x: T | T[]): T[] => (Array.isArray(x) ? x : [x]);

describe('parità con R', () => {
  for (const g of r.santi) {
    it(`sciogli_santi, ignoti = ${g.modo}`, () => {
      const dentro: string[] = come(g.in_);
      const per = (a: unknown, f: (x: string) => string) => expect(dentro.map(f)).toEqual(come(a as string));
      per(g.guardia_f, x => sciogliSanti(x, { guardia: false, ignoti: g.modo }));
      per(g.guardia_t, x => sciogliSanti(x, { ignoti: g.modo }));
      per(g.dubbi, x => sciogliSanti(x, { dubbi: true, ignoti: g.modo }));
    });
  }
  it('produttore canonico', () => {
    expect(come<string>(r.produttore.in_).map(produttoreCanonico)).toEqual(come(r.produttore.out));
  });
  it('forma locale dei luoghi', () => {
    const f = new FormeLocali();
    const dentro: string[] = r.forme.in_, nuova: (string | null)[] = come(r.forme.nuova), sicura: (boolean | null)[] = come(r.forme.sicura);
    dentro.forEach((x, i) => {
      const t = f.cerca(x);
      expect(t?.nuova ?? null, x).toBe(nuova[i] ?? null);
      // Dal 1/12 ogni forma locale è automatica (in R solo la nuda o con parentesi): la forma proposta resta uguale, `sicura` no.
      if (t) expect(t.sicura, x).toBe(true);
      void sicura;
    });
  });
});

describe('parità dei vocabolari con R (classifica_valori)', () => {
  const p = JSON.parse(readFileSync(new URL('../dati-sviluppo/parita-voc.json', import.meta.url), 'utf8'));
  for (const campo of ['reato', 'supporto', 'definizione']) {
    it(`campo ${campo}`, () => {
      const valori: string[] = come(p[campo].valori), stato: string[] = come(p[campo].stato), proposta: (string | null)[] = come(p[campo].proposta);
      valori.forEach((x, i) => {
        if (x === 'Eresia*') return;      // R lo riscrive a parte (NORMALIZZAZIONI, all'import); qui è una variante del profilo
        const c = classifica(campo, x);
        // R chiama «variante» le equivalenze registrate: qui le equivalenze del profilo sono già varianti
        expect(c.stato, x).toBe(stato[i]);
        expect(c.forma ?? null, x).toBe(proposta[i] ?? null);
      });
    });
  }
});
