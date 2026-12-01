// I vocabolari distribuiti sono JSON (nessun file tabellare nel nucleo pubblico): stessi valori di quando erano CSV.
import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { listaLuoghi, formeLocali, santi } from '../src/motore/dati.js';

describe('vocabolari in JSON', () => {
  it('la lista dei luoghi ha le stesse voci di prima', () => {
    const l = listaLuoghi();
    expect(l).toHaveLength(11651);
    expect(l.find(v => v.chiave === 'aarau')).toEqual({ chiave: 'aarau', nome: 'Aarau', paese: 'Svizzera', wikidata: 'Q14274', coordinate: '47.392300, 8.044600' });
  });
  it('le forme locali sono 93, con Algeri per prima', () => {
    const f = formeLocali();
    expect(f).toHaveLength(93);
    expect(f[0]).toEqual({ italiana: 'Algeri', locale: 'Alger (Algeri)', paese: 'Algeria', nota: 'forma francese, quella usata in latino dal paese' });
  });
  it('il dizionario dei santi ha 273 nomi e Agata è femminile', () => {
    expect(santi.size).toBe(273);
    expect(santi.get('agata')).toBe('F');
  });
  it('la cartella dati distribuita non contiene file tabellari', () => {
    const dati = new URL('../dati/', import.meta.url);
    expect(readdirSync(dati).filter(n => /\.(csv|xlsx|xls|tsv|sqlite)$/.test(n))).toEqual([]);
  });
});
