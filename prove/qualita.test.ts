// Parità con R: i conti di Qualità sulla stessa copia del database vero (`dati/parita-qualita.json`, scritto da R). Si attiva solo con TRAMA_DB_R (e TRAMA_LISTA_LUOGHI): senza, la prova si salta.
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apriDb } from '../src/archivio/db.js';
import { qualita } from '../src/archivio/qualita.js';

const VERO = process.env.TRAMA_DB_R ?? '';
// Si lavora su una copia fatta ora: il database vero non si apre mai in scrittura.
const COPIA = VERO && existsSync(VERO) ? join(mkdtempSync(join(tmpdir(), 'trama-qualita-')), 'copia.sqlite') : '';
if (COPIA) copyFileSync(VERO, COPIA);
const LISTA = process.env.TRAMA_LISTA_LUOGHI ?? '';
describe.skipIf(!COPIA || !existsSync(new URL('../dati-sviluppo/parita-qualita.json', import.meta.url)))('Qualità: parità con R', () => {
  it('stessi conti per ogni controllo', () => {
    const r = JSON.parse(readFileSync(new URL('../dati-sviluppo/parita-qualita.json', import.meta.url), 'utf8')) as { controllo: string; casi: number }[];
    const mio = new Map(qualita(apriDb(COPIA, { soloLettura: true }), null, LISTA).map(x => [x.controllo, x.casi]));
    for (const x of r) expect(mio.get(x.controllo), x.controllo).toBe(x.casi);
  });
});
