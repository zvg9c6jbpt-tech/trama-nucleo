// Il corpus d'oro della normalizzazione (102 casi, verdetti dell'autore) contro il motore TypeScript.
// Stati: A = la cella diventa `atteso`; N = non cambia e non si propone niente; P = non cambia da sola ma c'è una proposta.
// Gli strati non ancora portati si contano, non si fingono verdi: vedi DA_PORTARE e STRATI_PORTATI.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'csv-parse/sync';
import { eColonna } from '../src/motore/colonne.js';
import { normalizzaCella } from '../src/motore/normalizza.js';

interface Caso { prep: string; id: string; strato: string; colonna: string; input: string; ctx_colonna: string; ctx_input: string; atteso: string; stato: 'A' | 'N' | 'P'; attivo: string; cerca: string }
const decodifica = (x: string) => x.replace(/\\n/g, '\n').replace(/\\u([0-9A-Fa-f]{4})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
const casi: Caso[] = parse(readFileSync(new URL('../dati-sviluppo/corpus-normalizzazione.csv', import.meta.url)), { columns: true, delimiter: ';', quote: '"', bom: true, relax_column_count: true });
for (const c of casi) { c.input = decodifica(c.input); c.ctx_input = decodifica(c.ctx_input); c.atteso = decodifica(c.atteso); }

const STRATI_PORTATI = new Set(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6']);
const DA_PORTARE = new Map<string, string>();
// `prep`: «campo|valore|forma» registra una decisione del fondo; «elimina|luogo» è la spunta Elimina sul luogo ignoto.
const preparazione = (prep: string) => {
  const p = prep.split('|');
  if (p[0] === 'elimina') return { luoghiEliminati: [p[1]!] };
  if (p.length === 3) return { regole: [{ campo: p[0]!, valore: p[1]!, forma: p[2]! }] };
  return {};
};

describe('corpus d\'oro', () => {
  for (const c of casi.filter(x => STRATI_PORTATI.has(x.strato) && x.attivo === 'si')) {
    const test = DA_PORTARE.has(c.id) ? it.skip : it;
    test(`#${c.id} ${c.strato} ${c.stato} · ${c.colonna}`, () => {
      expect(eColonna(c.colonna), `colonna sconosciuta: ${c.colonna}`).toBe(true);
      const ctx = { archivio: 'Archivio Storico Diocesano di Napoli', fondo: 'Fondo di Prova', formatoSegnatura: 'ASDNa' as const, ...preparazione(c.prep), ...(c.ctx_colonna === 'Estremo remoto' ? { remoto: c.ctx_input } : {}), ...(c.ctx_colonna === 'Persone citate o indicizzate' ? { persone: [c.ctx_input] } : {}), ...(c.ctx_colonna === 'Estremo recente' ? { recente: c.ctx_input } : {}) };
      const r = normalizzaCella(c.colonna as never, c.input, ctx);
      const atteso = c.atteso === '=' ? c.input : c.atteso;
      if (c.atteso === '<respinta>') { expect(r.respinta).toBeTruthy(); expect(r.valore).toBe(c.input); return; }
      if (c.stato === 'A') expect(r.valore).toBe(atteso);
      if (c.stato === 'N') { expect(r.valore).toBe(c.input); expect(r.proposte).toEqual([]); }
      if (c.stato === 'P') { expect(r.valore).toBe(c.prep.startsWith('elimina') ? atteso : c.input); if (!c.prep) expect(r.proposte.length).toBeGreaterThan(0); if (c.cerca) expect(r.proposte.join(' | ').toLowerCase(), `proposta attesa: ${c.cerca}`).toContain(c.cerca.toLowerCase()); }
      // idempotenza: ripassare l'uscita non cambia niente
      expect(normalizzaCella(c.colonna as never, r.valore, ctx).valore).toBe(r.valore);
    });
  }
  it('conta i casi non ancora portati', () => {
    const daFare = casi.filter(x => !STRATI_PORTATI.has(x.strato) && x.attivo === 'si').length;
    console.log(`Portati: ${casi.filter(x => STRATI_PORTATI.has(x.strato)).length - DA_PORTARE.size} di ${casi.length}; saltati ${DA_PORTARE.size}; strati L0, L3-L6 ancora da portare: ${daFare}`);
  });
});
