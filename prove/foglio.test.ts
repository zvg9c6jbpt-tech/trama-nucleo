import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { COLONNE } from '../src/motore/colonne.js';
import { leggiFoglio, normalizzaFoglio, scriviFoglio } from '../src/foglio/foglio.js';
import { difformita } from '../src/motore/difformita.js';

describe('foglio xlsx', () => {
  it('legge, normalizza, scrive e rilegge: stesso risultato al secondo giro (idempotenza)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'trama-')); const entrata = join(dir, 'in.xlsx'), uscita = join(dir, 'out.xlsx');
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('F');
    ws.addRow([...COLONNE, 'Colonna mia']);
    const riga = (v: Record<string, string>) => ws.addRow([...COLONNE.map(c => v[c] ?? ''), 'x']);
    riga({ Segnatura: 'b.  12, fasc. 1', Titolo: 'Atti cicra Paolo Rossi', 'Persone citate o indicizzate': 'Rossi, Paolo', 'Estremo remoto': '1555.0', Soggettario: 'eresia;Bigamia' });
    riga({ Segnatura: 'b. 12A, fasc. 2', Titolo: 'Atti circa Mario Verdi' });
    await wb.xlsx.writeFile(entrata);
    const f = await leggiFoglio(entrata);
    expect(f.sconosciute).toEqual(['Colonna mia']);
    const ctx = { archivio: 'Archivio Storico Diocesano di Napoli', fondo: 'Fondo di Prova', formatoSegnatura: 'ASDNa' as const };
    const n = normalizzaFoglio(f.righe, ctx);
    expect(n[0]!.riga.Titolo).toBe('Atti circa Paolo Rossi');
    expect(n[0]!.riga['Estremo remoto']).toBe('1555');
    expect(n[0]!.riga.Soggettario).toBe('Eresia|Crimini sessuali');
    expect(n[0]!.riga.Segnatura).toBe('Archivio Storico Diocesano di Napoli, Fondo di Prova, b.12, f.1');
    expect(n[1]!.respinta).toMatch(/Segnatura/);
    await scriviFoglio(uscita, n);
    const f2 = await leggiFoglio(uscita);
    expect(f2.righe).toHaveLength(1);
    const n2 = normalizzaFoglio(f2.righe, ctx);
    expect(n2[0]!.modifiche).toEqual([]);
  });

  describe('il report dentro l\'Excel', () => {
    const ctx = { archivio: 'Archivio Storico Diocesano di Napoli', fondo: 'Fondo di Prova', formatoSegnatura: 'ASDNa' as const };
    const seg = (b: number, f = 1) => `Archivio Storico Diocesano di Napoli, Fondo di Prova, b.${b}, f.${f}`;
    const completa = { 'Tipologia documentaria': 'Atti', 'Estremo remoto': '1600', 'Luoghi citati o indicizzati': 'Napoli', Soggettario: 'Eresia' };
    const scrivi = async (righe: Record<string, string>[], decisioni = { passi: {}, mano: {} }) => {
      const file = join(mkdtempSync(join(tmpdir(), 'trama-')), 'r.xlsx');
      const n = normalizzaFoglio(righe, ctx, undefined, decisioni);
      // L'elenco nasce dal passaggio completo (tutto applicato), lo stato dalle decisioni; il foglio dal ricalcolo con le decisioni.
      const conti = await scriviFoglio(file, n, difformita(normalizzaFoglio(righe, ctx), decisioni));
      const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file);
      return { file, wb, conti, n };
    };
    const celle = (wb: ExcelJS.Workbook, nome: string) => wb.getWorksheet(nome)!.getSheetValues().slice(1).map(r => (r as unknown[]).slice(1));

    it('i fogli sono, nell\'ordine, «Leggi qui», «Foglio», «Registro modifiche» e «Da correggere»', async () => {
      const { wb } = await scrivi([{ Segnatura: seg(1), Titolo: 'Atto  di Paolo', ...completa }]);
      expect(wb.worksheets.map(w => w.name)).toEqual(['Leggi qui', 'Foglio', 'Registro modifiche', 'Da correggere']);
    });

    it('«Leggi qui» dice che cosa contiene il file e porta i conti', async () => {
      const { wb, conti } = await scrivi([{ Segnatura: seg(1), Titolo: 'Atto  di Paolo', ...completa }, { Segnatura: seg(1, 2), Titolo: 'Atto' }]);
      const testo = celle(wb, 'Leggi qui').flat().join('\n');
      expect(testo).toContain('Questo file contiene due fogli per chi ha compilato il foglio');
      expect(conti).toEqual({ modifiche: 1, daCorreggere: 4 }); // 3 mancanze nella seconda riga e «Atti» da validare
      expect(testo).toContain('(1)'); expect(testo).toContain('(4)');
      expect(testo).not.toContain('Nessuna difformità trovata');
    });

    it('senza difformità il report esiste lo stesso e lo dice', async () => {
      const { wb, conti } = await scrivi([{ Segnatura: seg(1), Titolo: 'Atto di Paolo', ...completa }]);
      expect(conti).toEqual({ modifiche: 0, daCorreggere: 0 });
      expect(celle(wb, 'Leggi qui').flat().join('\n')).toContain('Nessuna difformità trovata');
      expect(celle(wb, 'Da correggere')).toEqual([['Riga', 'Segnatura', 'Colonna', 'Tipo', 'Che cosa non va', 'Valore attuale', 'Suggerimento', 'Regola', 'Stato']]);
      expect(celle(wb, 'Registro modifiche')).toHaveLength(1);
    });

    it('«Da correggere» è in ordine di segnatura (b.2 prima di b.10) e non contiene le correzioni già fatte', async () => {
      const { wb } = await scrivi([{ Segnatura: seg(10), Titolo: 'Atto  di Paolo' }, { Segnatura: seg(2), Titolo: 'Atto' }]);
      const righe = celle(wb, 'Da correggere').slice(1);
      expect(righe.length).toBeGreaterThan(0);
      const buste = righe.map(r => /b\.(\d+)/.exec(String(r[1]))![1]);
      expect(buste).toEqual([...buste].sort((x, y) => Number(x) - Number(y)));
      expect(buste[0]).toBe('2');
      expect(righe.every(r => r[8] !== 'corretta')).toBe(true);
    });

    it('il «Registro modifiche» dichiara ogni cambiamento: forma = convenzione, contenuto accettato = sì', async () => {
      const { wb } = await scrivi([{ Segnatura: seg(1), Titolo: 'Atto di S. Paolo  e Pietro', ...completa }], { passi: { [`2|Titolo|«S.» sciolto in San, Santo, Santa o Sant' (D23)`]: 'applica' }, mano: {} });
      const righe = celle(wb, 'Registro modifiche');
      expect(righe[0]).toEqual(['Riga', 'Segnatura', 'Colonna', 'Prima', 'Dopo', 'Regola', 'Dichiarata']);
      const dichiarate = righe.slice(1).map(r => r[6]);
      expect(dichiarate).toContain('convenzione');
      expect(dichiarate.every(x => x === 'convenzione' || x === 'sì')).toBe(true);
    });

    it('una correzione non accettata resta com\'era nel foglio e compare in «Da correggere» con il suggerimento', async () => {
      const { wb } = await scrivi([{ Segnatura: seg(1), Titolo: 'Atto di S. Paolo', ...completa }]);
      expect(celle(wb, 'Foglio')[1]![COLONNE.indexOf('Titolo')]).toBe('Atto di S. Paolo');
      const r = celle(wb, 'Da correggere').find(x => x[3] === 'campo mal compilato')!;
      expect(r[5]).toBe('Atto di S. Paolo'); expect(r[6]).toBe('Atto di San Paolo'); expect(r[8]).toBe('da confermare');   // le stesse parole della schermata (lì «Da confermare»)
    });

    it('rileggere il file scritto dà le righe di «Foglio», non quelle di «Leggi qui», e il report non si reimporta come dati', async () => {
      const { file, n } = await scrivi([{ Segnatura: seg(1), Titolo: 'Atto di Paolo', ...completa }, { Segnatura: seg(1, 2), Titolo: 'Atto di Pietro', ...completa }]);
      const f = await leggiFoglio(file);
      expect(f.righe).toHaveLength(2);
      expect(f.righe[0]!.Titolo).toBe('Atto di Paolo');
      expect(f.sconosciute).toEqual([]);
      expect(normalizzaFoglio(f.righe, ctx).map(r => r.riga.Segnatura)).toEqual(n.map(r => r.riga.Segnatura));
    });

    it('un file con il solo primo foglio (fogli vecchi) si legge come prima', async () => {
      const file = join(mkdtempSync(join(tmpdir(), 'trama-')), 'v.xlsx');
      const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Altro'); ws.addRow([...COLONNE]); ws.addRow(COLONNE.map(c => (c === 'Titolo' ? 'Vecchio' : '')));
      await wb.xlsx.writeFile(file);
      expect((await leggiFoglio(file)).righe[0]!.Titolo).toBe('Vecchio');
    });

    it('senza report (esportazione di un fondo) il file ha il solo foglio «Foglio»', async () => {
      const file = join(mkdtempSync(join(tmpdir(), 'trama-')), 'e.xlsx');
      await scriviFoglio(file, normalizzaFoglio([{ Segnatura: seg(1), Titolo: 'x' }], ctx));
      const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file);
      expect(wb.worksheets.map(w => w.name)).toEqual(['Foglio']);
    });
  });

  it('il foglio esportato ha le colonne adattate al contenuto e le righe alternate', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'trama-')); const f = join(dir, 'f.xlsx');
    const ctx = { archivio: 'Archivio Storico Diocesano di Napoli', fondo: 'Fondo di Prova', formatoSegnatura: 'ASDNa' as const };
    const seg = (n: number) => `Archivio Storico Diocesano di Napoli, Fondo di Prova, b.1, f.${n}`;
    const n = normalizzaFoglio([{ Segnatura: seg(1), Titolo: 'Corto' }, { Segnatura: seg(2), Titolo: 'Un titolo molto più lungo del primo, con parecchi caratteri in più' }, { Segnatura: seg(3), Titolo: 'Terzo' }], ctx);
    await scriviFoglio(f, n);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f); const ws = wb.getWorksheet('Foglio')!;
    const col = COLONNE.indexOf('Titolo') + 1, vuota = COLONNE.indexOf('Eventi') + 1;
    expect(ws.getColumn(col).width).toBeGreaterThan(40);                       // si adatta al titolo più lungo
    expect(ws.getColumn(col).width).toBeGreaterThan(ws.getColumn(vuota).width!); // una colonna vuota resta stretta
    const sfondo = (r: number) => (ws.getRow(r).getCell(1).fill as ExcelJS.FillPattern | undefined)?.fgColor?.argb;
    expect(sfondo(2)).toBe('FFFFFFFF');                                          // prima riga: bianco
    expect(sfondo(3)).toBe('FFE9EEF0');                                          // seconda: appena più scura
    expect(sfondo(4)).toBe('FFFFFFFF');
    expect(ws.getRow(1).font?.bold).toBe(true);
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
  });
});
