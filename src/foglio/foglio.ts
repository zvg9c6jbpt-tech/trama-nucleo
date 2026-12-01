// Il foglio (xlsx) del modello: lettura, normalizzazione riga per riga, scrittura con il registro delle modifiche.
// Il testo originale non si perde mai: una riga respinta esce com'era, con il motivo.
import ExcelJS from 'exceljs';
import { COLONNE, type Colonna } from '../motore/colonne.js';
import { normalizzaCella, type Contesto, type Modifica } from '../motore/normalizza.js';
import { classeDi, idCella, idPasso, passoApplicato, type Decisioni } from '../motore/revisione.js';
import { ordinaPerSegnatura, type Difformita } from '../motore/difformita.js';

export type Riga = Partial<Record<Colonna, string>>;
export interface Foglio { intestazione: string[]; righe: Riga[]; sconosciute: string[]; numeri: number[] }

const testoCella = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map(r => r.text).join('');
    if ('text' in v && typeof v.text === 'string') return v.text;
    if ('result' in v) return testoCella(v.result as ExcelJS.CellValue);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v);
};

/** Legge il foglio chiamato «Foglio» (quello pulito che scriviamo, preceduto da «Leggi qui»), altrimenti il primo: la prima riga è l'intestazione; colonne non del modello sono segnalate, non perse. */
export async function leggiFoglio(percorso: string): Promise<Foglio> {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(percorso);
  const ws = wb.getWorksheet('Foglio') ?? wb.worksheets[0]; if (!ws) return { intestazione: [], righe: [], sconosciute: [], numeri: [] };
  const intestazione: string[] = []; ws.getRow(1).eachCell({ includeEmpty: true }, (c, n) => { intestazione[n] = testoCella(c.value).trim(); });
  const righe: Riga[] = [], numeri: number[] = [];
  ws.eachRow((r, i) => {
    if (i === 1) return;
    const riga: Riga = {}; let pieno = false;
    r.eachCell({ includeEmpty: false }, (c, n) => { const h = intestazione[n]; const t = testoCella(c.value); if (h && (COLONNE as readonly string[]).includes(h)) { riga[h as Colonna] = t; if (t.trim()) pieno = true; } });
    if (pieno) { righe.push(riga); numeri.push(i); }
  });
  return { intestazione: intestazione.filter(Boolean), righe, sconosciute: intestazione.filter(h => h && !(COLONNE as readonly string[]).includes(h)), numeri };
}

export interface RigaNormalizzata { numero: number; riga: Riga; respinta?: string; modifiche: (Modifica & { colonna: Colonna })[]; proposte: { colonna: Colonna; testo: string }[] }

/** Normalizza ogni cella con il contesto della riga (Persone per Titolo e Regesto, estremi fra loro, archivio e fondo). */
export function normalizzaFoglio(righe: Riga[], ctx: Contesto = {}, numeri?: number[], decisioni?: Decisioni): RigaNormalizzata[] {
  return righe.map((r, i) => {
    const out: RigaNormalizzata = { numero: numeri?.[i] ?? i + 2, riga: { ...r }, modifiche: [], proposte: [] };
    const persone = (r['Persone citate o indicizzate'] ?? '').split(/[|;]/).map(x => x.trim()).filter(Boolean);
    for (const colonna of COLONNE) {
      const input = r[colonna]; if (input === undefined && colonna !== 'Tipologia documentaria') continue;
      const c: Contesto = { ...ctx, persone, remoto: r['Estremo remoto'], recente: r['Estremo recente'] };
      if (decisioni) c.applica = (col, regola) => passoApplicato(decisioni, idPasso(out.numero, col, regola), regola);
      const e = normalizzaCella(colonna, input ?? '', c);
      if (e.respinta && !out.respinta) out.respinta = `${colonna}: ${e.respinta}`;
      out.riga[colonna] = e.valore;
      for (const m of e.modifiche) out.modifiche.push({ ...m, colonna });
      for (const p of e.proposte) out.proposte.push({ colonna, testo: p });
      const mano = decisioni?.mano[idCella(out.numero, colonna)];
      if (mano !== undefined && !e.respinta) { out.modifiche.push({ colonna, regola: 'scritto a mano', prima: e.valore, dopo: mano }); out.riga[colonna] = mano; }
    }
    return out;
  });
}

/** Intestazione in grassetto e bloccata, colonne larghe quanto il contenuto (10-70), righe alternate bianco / grigio chiaro. */
function formatta(ws: ExcelJS.Worksheet): void {
  const n = ws.columnCount;
  for (let c = 1; c <= n; c++) {
    let largo = 0;
    ws.getColumn(c).eachCell({ includeEmpty: false }, cella => {
      const righe = String(cella.value ?? '').split('\n');
      for (const r of righe) largo = Math.max(largo, r.length);
    });
    ws.getColumn(c).width = Math.min(70, Math.max(10, largo + 2));
  }
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (let r = 1; r <= ws.rowCount; r++) {
    const colore = r === 1 ? 'FFD5DDE1' : r % 2 === 0 ? 'FFFFFFFF' : 'FFE9EEF0';
    for (let c = 1; c <= n; c++) ws.getRow(r).getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colore } };
  }
}

/** Il foglio «Leggi qui»: poche righe per chi ha compilato il foglio e non apre il programma. */
function leggiQui(wb: ExcelJS.Workbook, modifiche: number, daCorreggere: number, vuoto: boolean): void {
  const ws = wb.addWorksheet('Leggi qui');
  const righe = [
    'Leggi qui',
    `Questo file contiene due fogli per chi ha compilato il foglio: «Registro modifiche» elenca le correzioni apportate dal programma in rapporto agli errori riscontrati (${modifiche}); «Da correggere» elenca ciò che resta da correggere nel foglio (${daCorreggere}).`,
    vuoto ? 'Nessuna difformità trovata.' : 'Il foglio «Foglio» ha già le correzioni applicate. In «Da correggere» c\'è solo ciò che il programma non può decidere o completare da solo: va sistemato nel foglio originale.',
    'Il foglio «Foglio» è quello pulito. Se lo reimporti, gli altri fogli vengono ignorati.',
  ];
  for (const r of righe) ws.addRow([r]);
  ws.getColumn(1).width = 110; ws.getRow(1).font = { bold: true, size: 14 };
  for (let r = 2; r <= righe.length; r++) ws.getRow(r).alignment = { wrapText: true, vertical: 'top' };
}

/** Scrive il foglio pulito (righe respinte escluse). Con `diff` (anche vuoto) aggiunge il report: «Leggi qui», «Registro modifiche» e «Da correggere»; senza, solo «Foglio» (l'esportazione di un fondo non ha nulla da riferire). */
export async function scriviFoglio(percorso: string, risultato: RigaNormalizzata[], diff?: Difformita[]): Promise<{ modifiche: number; daCorreggere: number }> {
  const wb = new ExcelJS.Workbook();
  const registro = risultato.flatMap(r => r.modifiche.map(m => ({ r, m })));
  const aperte = ordinaPerSegnatura((diff ?? []).filter(d => d.stato !== 'corretta'));
  const conti = { modifiche: registro.length, daCorreggere: aperte.length };
  if (diff) leggiQui(wb, conti.modifiche, conti.daCorreggere, diff.length === 0);
  const ws = wb.addWorksheet('Foglio'); ws.addRow([...COLONNE]);
  for (const r of risultato) if (!r.respinta) ws.addRow(COLONNE.map(c => r.riga[c] ?? ''));
  const fogli = [ws];
  if (diff) {
    const reg = wb.addWorksheet('Registro modifiche'); reg.addRow(['Riga', 'Segnatura', 'Colonna', 'Prima', 'Dopo', 'Regola', 'Dichiarata']);
    // D24: «sì» = correzione accettata o scritta a mano, «convenzione» = regola fissa di forma.
    for (const { r, m } of registro) reg.addRow([r.numero, (r.riga.Segnatura ?? '').trim() || `riga ${r.numero}`, m.colonna, m.prima, m.dopo, m.regola, classeDi(m.regola) === 'forma' ? 'convenzione' : 'sì']);
    const dc = wb.addWorksheet('Da correggere'); dc.addRow(['Riga', 'Segnatura', 'Colonna', 'Tipo', 'Che cosa non va', 'Valore attuale', 'Suggerimento', 'Regola', 'Stato']);
    for (const d of aperte) dc.addRow([d.riga, d.segnatura, d.colonna, d.tipo, d.cosa, d.attuale, d.suggerimento ?? '', d.regola, d.stato === 'da validare' ? 'da confermare' : d.stato]);   // le parole della schermata
    fogli.push(reg, dc);
  }
  for (const f of fogli) formatta(f);
  await wb.xlsx.writeFile(percorso);
  return conti;
}
