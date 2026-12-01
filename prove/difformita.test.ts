import { describe, expect, it } from 'vitest';
import type { RigaNormalizzata } from '../src/foglio/foglio.js';
import { contaMancanze, daAvviso, difformita, ordinaPerSegnatura, regolaDi, type Difformita } from '../src/motore/difformita.js';
import { idPasso, type Decisioni } from '../src/motore/revisione.js';

const vuote: Decisioni = { passi: {}, mano: {} };
const SANTO = "«S.» sciolto in San, Santo, Santa o Sant' (D23)";
const piena = { Segnatura: 'A, F, b.1, f.2', Titolo: 'Atto di San Paolo', 'Estremo remoto': '1600', 'Luoghi citati o indicizzati': 'Napoli', Soggettario: 'Eresia' };
const riga = (numero: number, extra: Partial<RigaNormalizzata> = {}, campi: RigaNormalizzata['riga'] = piena): RigaNormalizzata => ({ numero, riga: campi, modifiche: [], proposte: [], ...extra });

describe('regolaDi', () => {
  it('estrae il numero D dal testo della regola', () => {
    expect(regolaDi(SANTO)).toBe('D23');
    expect(regolaDi('soggettario: classi della Guida (D20, D33)')).toBe('D20, D33');
  });
  it('senza numero dà la stringa vuota', () => expect(regolaDi('spazi doppi e ai bordi')).toBe(''));
});

describe('difformita', () => {
  it('una correzione di forma applicata è un refuso «corretta»', () => {
    const [d] = difformita([riga(3, { modifiche: [{ colonna: 'Titolo', regola: 'spazi doppi e ai bordi', prima: 'Atto  di', dopo: 'Atto di' }] })], vuote);
    expect(d).toMatchObject({ riga: 3, segnatura: 'A, F, b.1, f.2', colonna: 'Titolo', tipo: 'refuso', attuale: 'Atto  di', suggerimento: 'Atto di', regola: 'D16', stato: 'corretta' });
  });
  it('una correzione di contenuto non applicata è «da validare» e porta il «dopo» come suggerimento', () => {
    const [d] = difformita([riga(3, { modifiche: [{ colonna: 'Titolo', regola: SANTO, prima: 'Atto di S. Paolo', dopo: 'Atto di San Paolo' }] })], vuote);
    expect(d).toMatchObject({ tipo: 'campo mal compilato', stato: 'da validare', suggerimento: 'Atto di San Paolo', regola: 'D23, D26' });
  });
  it('la stessa correzione accettata è «corretta»', () => {
    const decisioni: Decisioni = { passi: { [idPasso(3, 'Titolo', SANTO)]: 'applica' }, mano: {} };
    const [d] = difformita([riga(3, { modifiche: [{ colonna: 'Titolo', regola: SANTO, prima: 'Atto di S. Paolo', dopo: 'Atto di San Paolo' }] })], decisioni);
    expect(d!.stato).toBe('corretta');
  });
  it('una proposta del motore senza scelta si corregge nel foglio', () => {
    const [d] = difformita([riga(4, { proposte: [{ colonna: 'Estremo remoto', testo: "anno fuori dall'intervallo 1200-1899 (D6)" }] }, { ...piena, 'Estremo remoto': '1950' })], vuote);
    expect(d).toMatchObject({ stato: 'da correggere nel foglio', tipo: 'campo mal compilato', suggerimento: null, regola: 'D6', attuale: '1950' });
  });
  it('una proposta con scelta è «da decidere»', () => {
    const [d] = difformita([riga(5, { proposte: [{ colonna: 'Luoghi citati o indicizzati', testo: 'luogo «X» non è nella lista dei luoghi' }] })], vuote);
    expect(d!.stato).toBe('da decidere');
  });
  it('una riga respinta compare «da correggere nel foglio» sulla sua colonna', () => {
    const [d] = difformita([riga(6, { respinta: 'Segnatura: un nome solo non dice il fondo' }, { Segnatura: 'Napoli', Titolo: 'x' })], vuote);
    expect(d).toMatchObject({ colonna: 'Segnatura', stato: 'da correggere nel foglio', tipo: 'campo mal compilato', attuale: 'Napoli' });
  });
  it('un Titolo vuoto senza Persone è una mancanza', () => {
    const r = difformita([riga(8, {}, { ...piena, Titolo: '' })], vuote);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tipo: 'mancanza', colonna: 'Titolo', stato: 'da correggere nel foglio', suggerimento: null, attuale: '' });
  });
  it('Titolo vuoto con le Persone compilate non è una mancanza', () => {
    expect(difformita([riga(8, {}, { ...piena, Titolo: '', 'Persone citate o indicizzate': 'Rossi, Paolo' })], vuote)).toEqual([]);
  });
  it('anno, luogo e reato vuoti sono mancanze', () => {
    const r = difformita([riga(9, {}, { Segnatura: 'A, F, b.1, f.3', Titolo: 'x' })], vuote);
    expect(r.map(d => d.colonna)).toEqual(['Estremo remoto', 'Luoghi citati o indicizzati', 'Soggettario']);
  });
  it('una riga senza segnatura è una nota: niente mancanze, e le altre voci restano con «riga N»', () => {
    const nota = riga(7, { modifiche: [{ colonna: 'Titolo', regola: 'spazi doppi e ai bordi', prima: ' a', dopo: 'a' }] }, { Titolo: 'a' });
    const r = difformita([nota], vuote);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ segnatura: 'riga 7', tipo: 'refuso' });
  });
  it('un foglio senza difformità dà un elenco vuoto', () => expect(difformita([riga(2)], vuote)).toEqual([]));
});

describe('daAvviso', () => {
  it('una correzione accettata che non esce come l\'elenco mostrava diventa una difformità da validare', () => {
    const v = { id: '3|Titolo|x', cella: '3|Titolo', riga: 3, segnatura: 'A, F, b.1, f.2', colonna: 'Titolo' as const, classe: 'contenuto' as const, tipo: 'Santi sciolti («S.»)', prima: 'S. Paolo', dopo: 'San Paolo', motivo: SANTO };
    expect(daAvviso(v, 'non scatta più')).toMatchObject({ riga: 3, segnatura: 'A, F, b.1, f.2', colonna: 'Titolo', tipo: 'campo mal compilato', attuale: 'S. Paolo', suggerimento: 'San Paolo', regola: 'D23, D26', stato: 'da validare' });
    expect(daAvviso(v, 'non scatta più').cosa).toContain('non scatta più');
  });
});

describe('ordinaPerSegnatura', () => {
  const d = (segnatura: string, riga: number): Difformita => ({ riga, segnatura, colonna: 'Titolo', tipo: 'refuso', cosa: '', attuale: '', suggerimento: null, regola: '', stato: 'corretta' });
  it('ordina per busta e fascicolo in numero, non in alfabeto', () => {
    const r = ordinaPerSegnatura([d('A, F, b.10, f.1', 5), d('A, F, b.2, f.12', 4), d('A, F, b.2, f.3', 3)]);
    expect(r.map(x => x.riga)).toEqual([3, 4, 5]);
  });
  it('«Busta 1», «b.1» e «1 bis»: il suffisso viene dopo il numero semplice', () => {
    const r = ordinaPerSegnatura([d('A, F, b.1-bis, f.1', 2), d('A, F, Busta 1, f.1', 3), d('A, F, b.1, f.1', 4)]);
    expect(r.map(x => x.riga)).toEqual([3, 4, 2]);
  });
  it('«riga N» senza segnatura va in fondo, in ordine di riga', () => {
    const r = ordinaPerSegnatura([d('riga 7', 7), d('A, F, b.9, f.1', 9), d('riga 3', 3)]);
    expect(r.map(x => x.riga)).toEqual([9, 3, 7]);
  });
  it('non modifica l\'elenco ricevuto', () => {
    const a = [d('A, F, b.2, f.1', 2), d('A, F, b.1, f.1', 1)];
    ordinaPerSegnatura(a); expect(a[0]!.riga).toBe(2);
  });
});

// Passo 5: il corpus d'oro. Ogni caso che il motore segnala (corregge o propone) dà almeno una difformità,
// e se la regola del corpus nomina un numero D lo ritroviamo; altrimenti il caso si elenca qui con il suo perché.
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'csv-parse/sync';
import { normalizzaFoglio } from '../src/foglio/foglio.js';
import { eColonna } from '../src/motore/colonne.js';

interface Caso { id: string; strato: string; colonna: string; input: string; ctx_colonna: string; ctx_input: string; stato: string; attivo: string; regola: string; prep: string }
const decodifica = (x: string) => x.replace(/\\n/g, '\n').replace(/\\u([0-9A-Fa-f]{4})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
const CORPUS = new URL('../dati-sviluppo/corpus-normalizzazione.csv', import.meta.url);
const casi: Caso[] = !existsSync(CORPUS) ? [] : parse(readFileSync(CORPUS), { columns: true, delimiter: ';', quote: '"', bom: true, relax_column_count: true });
const PORTATI = new Set(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6']);
/** Casi in cui la regola del corpus nomina un D che il motore non riporta nella propria frase (nessuno, a regime). */
const SENZA_D_NEL_MOTORE = new Set<string>();

describe.skipIf(!existsSync(CORPUS))('difformità sul corpus d\'oro', () => {
  for (const c of casi.filter(x => PORTATI.has(x.strato) && x.attivo === 'si' && x.stato !== 'N' && eColonna(x.colonna) && !x.prep && !x.input.includes('<'))) {
    it(`#${c.id} ${c.strato} ${c.stato} · ${c.colonna}`, () => {
      const campi: Record<string, string> = { Segnatura: 'Archivio Storico Diocesano di Napoli, Fondo di Prova, b.1, f.1', Titolo: 'x', 'Estremo remoto': '1600', 'Luoghi citati o indicizzati': 'Napoli', Soggettario: 'Eresia' };
      if (c.ctx_colonna && eColonna(c.ctx_colonna)) campi[c.ctx_colonna] = decodifica(c.ctx_input);
      campi[c.colonna] = decodifica(c.input);
      const r = normalizzaFoglio([campi], { archivio: 'Archivio Storico Diocesano di Napoli', fondo: 'Fondo di Prova', formatoSegnatura: 'ASDNa' });
      const voci = difformita(r, { passi: {}, mano: {} }).filter(d => d.tipo !== 'mancanza' && d.colonna === c.colonna);
      if (!r[0]!.modifiche.length && !r[0]!.proposte.length && !r[0]!.respinta) return; // il motore non segnala: niente da elencare
      expect(voci.length, 'il motore segnala ma non c\'è difformità').toBeGreaterThan(0);
      const attesa = /D\d+/.exec(c.regola)?.[0];
      if (attesa && !SENZA_D_NEL_MOTORE.has(c.id)) expect(voci.some(d => d.regola.split(', ').includes(attesa)), `regola attesa ${attesa}, trovate: ${voci.map(d => d.regola || '-').join(' | ')}`).toBe(true);
    });
  }
});

describe('contaMancanze', () => {
  it('conta le schede senza i campi fondamentali, una per campo, e salta note e respinte', () => {
    const senzaReato = { ...piena, Soggettario: '' }, senzaDataELuogo = { ...piena, 'Estremo remoto': '', 'Luoghi citati o indicizzati': '' };
    const nota = { Segnatura: '', Titolo: '', 'Estremo remoto': '', 'Luoghi citati o indicizzati': '', Soggettario: '' };
    expect(contaMancanze([riga(2), riga(3, {}, senzaReato), riga(4, {}, senzaDataELuogo), riga(5, {}, nota), riga(6, { respinta: 'Segnatura: duplicata' }, senzaReato)])).toBe(3);
  });
  it('è la stessa cifra delle mancanze che finiscono in «Da correggere»', () => {
    const righe = [riga(2, {}, { ...piena, Soggettario: '' }), riga(3, {}, { ...piena, 'Estremo remoto': '' })];
    expect(contaMancanze(righe)).toBe(difformita(righe, vuote).filter(d => d.tipo === 'mancanza').length);
  });
});
