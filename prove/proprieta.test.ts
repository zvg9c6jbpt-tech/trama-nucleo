// Proprietà del motore su input deformati (seme fisso, quindi ripetibile): mai un'eccezione, e normalizzare due volte è come normalizzare una.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'csv-parse/sync';
import { COLONNE, type Colonna } from '../src/motore/colonne.js';
import { normalizzaCella } from '../src/motore/normalizza.js';

const casi: { colonna: string; input: string }[] = parse(readFileSync(new URL('../dati-sviluppo/corpus-normalizzazione.csv', import.meta.url)), { columns: true, delimiter: ';', quote: '"', bom: true, relax_column_count: true });
let seme = 20261125;
const rnd = (n: number) => { seme = (seme * 1664525 + 1013904223) >>> 0; return seme % n; };
const OSTILI = ['', ' ', '\t', ' ', '​', '(((', ')))', '"', '\\', '|||', ';;;', '<script>', '😀', 'A'.repeat(5000), '\n\n', 'ſ', 'ǆ', '́'];
const deforma = (x: string): string => {
  switch (rnd(8)) {
    case 0: return x.toUpperCase();
    case 1: return `  ${x}  `;
    case 2: return x.replace(/ /g, '  ');
    case 3: return x + OSTILI[rnd(OSTILI.length)];
    case 4: return OSTILI[rnd(OSTILI.length)] + x;
    case 5: return x.slice(0, rnd(x.length + 1));
    case 6: return x.normalize('NFD');
    default: return x.split('').reverse().join('');
  }
};
const colonne = new Set<string>(COLONNE);

describe('proprietà del motore', () => {
  const dati = casi.filter(c => colonne.has(c.colonna));
  it('non lancia mai su input deformati o ostili', () => {
    for (let i = 0; i < 4000; i++) {
      const c = dati[rnd(dati.length)]!, input = deforma(c.input);
      expect(() => normalizzaCella(c.colonna as Colonna, input), `${c.colonna} ← ${JSON.stringify(input.slice(0, 80))}`).not.toThrow();
    }
  });
  it('è idempotente: il risultato normalizzato non cambia più', () => {
    const male: string[] = [];
    for (let i = 0; i < 4000; i++) {
      const c = dati[rnd(dati.length)]!, input = deforma(c.input), col = c.colonna as Colonna;
      const uno = normalizzaCella(col, input);
      if (uno.respinta) continue;
      const due = normalizzaCella(col, uno.valore);
      if (due.valore !== uno.valore) male.push(`${col}: ${JSON.stringify(input.slice(0, 60))} → ${JSON.stringify(uno.valore.slice(0, 60))} → ${JSON.stringify(due.valore.slice(0, 60))}`);
    }
    expect(male.slice(0, 10)).toEqual([]);
  });
});
