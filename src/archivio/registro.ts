// Il testo di prima non si perde: l'importazione scrive nel database, scheda per scheda, che cosa il programma ha cambiato
// (colonna, prima, dopo, regola) e che cosa ha lasciato da decidere; conserva le righe respinte com'erano nel foglio
// e i valori delle colonne che non sono del modello. Le tabelle stanno in schema.sql.
import ExcelJS from 'exceljs';
import { atomico, type Db } from './db.js';
import { chiaveFondo, importaRighe, type EsitoImport } from './importa.js';
import { scomponiSegnatura } from '../motore/segnatura.js';
import { COLONNE } from '../motore/colonne.js';
import type { RigaNormalizzata } from '../foglio/foglio.js';

type Sg = ReturnType<typeof scomponiSegnatura>;
export type FuoriModello = Map<number, { colonna: string; valore: string }[]>;
export interface Previsione { respinte: { riga: number; motivo: string; r: RigaNormalizzata }[]; nuove: { r: RigaNormalizzata; sg: Sg }[]; esistenti: number; destinazioni: { archivio: string; fondo: string; righe: number }[] }

const cercaFondo = (db: Db, sg: Sg): string | null => (db.prepare('SELECT id FROM fondi WHERE chiave = ?').get(chiaveFondo(sg.archivio ?? '', sg.fondo ?? '')) as { id: string } | undefined)?.id ?? null;
const cercaScheda = (db: Db, fid: string | null, sg: Sg): string | null => fid
  ? (db.prepare('SELECT id FROM fascicoli WHERE fondo_id = ? AND busta IS ? AND busta_suffisso = ? AND fascicolo IS ? AND fascicolo_suffisso = ?')
      .get(fid, sg.busta, sg.bustaSuffisso, sg.fascicolo, sg.fascicoloSuffisso) as { id: string } | undefined)?.id ?? null : null;

/** Che cosa farà l'importazione, con le stesse regole di importaRighe: righe nuove, già presenti, fuori (e perché). */
export function previsione(db: Db, righe: RigaNormalizzata[]): Previsione {
  const viste = new Set<string>(), respinte: Previsione['respinte'] = [], nuove: Previsione['nuove'] = [], dove = new Map<string, number>();
  let esistenti = 0;
  for (const r of righe) {
    if (r.respinta) { respinte.push({ riga: r.numero, motivo: r.respinta, r }); continue; }
    const sg = scomponiSegnatura(r.riga.Segnatura ?? '');
    if (!sg.archivio || !sg.fondo) { respinte.push({ riga: r.numero, motivo: 'Segnatura: mancano archivio e fondo', r }); continue; }
    const chiave = `${chiaveFondo(sg.archivio, sg.fondo)}|${sg.busta}|${sg.bustaSuffisso}|${sg.fascicolo}|${sg.fascicoloSuffisso}`;
    if (viste.has(chiave)) { respinte.push({ riga: r.numero, motivo: 'Segnatura ripetuta nel foglio', r }); continue; }
    viste.add(chiave);
    const k = `${sg.archivio}\n${sg.fondo}`; dove.set(k, (dove.get(k) ?? 0) + 1);
    if (cercaScheda(db, cercaFondo(db, sg), sg)) esistenti++; else nuove.push({ r, sg });
  }
  const destinazioni = [...dove].map(([k, righe]) => { const [archivio, fondo] = k.split('\n') as [string, string]; return { archivio, fondo, righe }; });
  return { respinte, nuove, esistenti, destinazioni };
}

/** Su che cosa si sta lavorando: un archivio e, se scelto, un suo fondo (senza fondo = tutti i fondi dell'archivio). */
export interface Selezione { archivio: string | null; fondoId: string | null }
export type Coerenza = { esito: 'libera' | 'coincide' } | { esito: 'diverso'; nuovo: boolean };

/** Il foglio va dove si sta lavorando? «diverso» chiede conferma; «nuovo» dice che almeno un fondo del foglio non è ancora nel database. */
export function coerenzaConSelezione(db: Db, destinazioni: Previsione['destinazioni'], sel: Selezione): Coerenza {
  if (!sel.archivio || !destinazioni.length) return { esito: 'libera' };
  const fondoScelto = typeof sel.fondoId === 'string' && sel.fondoId ? sel.fondoId : null;   // qualunque altra cosa vale «Tutti i fondi»
  let coincide = true, nuovo = false;
  for (const d of destinazioni) {
    const f = db.prepare('SELECT id, archivio FROM fondi WHERE chiave = ?').get(chiaveFondo(d.archivio, d.fondo)) as { id: string; archivio: string } | undefined;
    if (!f) { nuovo = true; coincide = false; continue; }
    if (fondoScelto ? f.id !== fondoScelto : f.archivio !== sel.archivio) coincide = false;
  }
  return coincide ? { esito: 'coincide' } : { esito: 'diverso', nuovo };
}

/** La riga com'era nel foglio: la normalizzata con, per ogni colonna cambiata, il primo «prima». */
export function originale(r: RigaNormalizzata): Record<string, string> {
  const o: Record<string, string> = { ...r.riga }, fatte = new Set<string>();
  for (const m of r.modifiche) if (!fatte.has(m.colonna)) { fatte.add(m.colonna); o[m.colonna] = m.prima; }
  return o;
}

const testo = (v: unknown): string => v == null ? '' : typeof v === 'object'
  ? ('richText' in v ? (v as { richText: { text: string }[] }).richText.map(r => r.text).join('') : 'result' in v ? testo((v as { result: unknown }).result) : v instanceof Date ? v.toISOString().slice(0, 10) : String((v as { text?: string }).text ?? ''))
  : String(v);

/** Le colonne che non sono del modello: il motore le ignora, ma i loro valori non devono perdersi. Riga di Excel → valori. */
export async function colonneFuoriModello(percorso: string): Promise<FuoriModello> {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(percorso);
  const ws = wb.worksheets[0], out: FuoriModello = new Map(); if (!ws) return out;
  const fuori: [number, string][] = [];
  ws.getRow(1).eachCell({ includeEmpty: false }, (c, n) => { const h = testo(c.value).trim(); if (h && !(COLONNE as readonly string[]).includes(h)) fuori.push([n, h]); });
  if (!fuori.length) return out;
  ws.eachRow((r, i) => {
    if (i === 1) return;
    const v = fuori.map(([n, h]) => ({ colonna: h, valore: testo(r.getCell(n).value) })).filter(x => x.valore.trim());
    if (v.length) out.set(i, v);
  });
  return out;
}

export interface MetaImport { file: string; copia?: string | null; archivio: string; fondo: string; fuori?: FuoriModello }
export interface EsitoRegistro extends EsitoImport { importazione: number }

/** Importa e registra, in un'unica operazione: o entra tutto o niente. */
export function importaConRegistro(db: Db, righe: RigaNormalizzata[], meta: MetaImport): EsitoRegistro {
  return atomico(db, () => {
    const p = previsione(db, righe);
    const esito = importaRighe(db, righe);
    if (esito.inserite !== p.nuove.length || esito.esistenti !== p.esistenti)   // la previsione e l'importazione devono dire lo stesso
      throw new Error(`Importazione annullata: previste ${p.nuove.length} schede nuove, il motore ne ha inserite ${esito.inserite}`);
    const imp = Number(db.prepare('INSERT INTO importazioni (quando, file, copia, archivio_scritto, fondo_scritto, nuove, esistenti, respinte) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(new Date().toISOString().slice(0, 19), meta.file, meta.copia ?? null, meta.archivio, meta.fondo, esito.inserite, esito.esistenti, p.respinte.length).lastInsertRowid);
    const mod = db.prepare('INSERT INTO registro_modifiche (importazione_id, fascicolo_id, riga, colonna, prima, dopo, regola) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const prop = db.prepare('INSERT INTO registro_proposte (importazione_id, fascicolo_id, riga, colonna, testo) VALUES (?, ?, ?, ?, ?)');
    const fuori = db.prepare('INSERT INTO registro_colonne_fuori (importazione_id, fascicolo_id, riga, colonna, valore) VALUES (?, ?, ?, ?, ?)');
    for (const { r, sg } of p.nuove) {
      const id = cercaScheda(db, cercaFondo(db, sg), sg); if (!id) throw new Error(`Riga ${r.numero}: scheda non trovata dopo l'importazione`);
      for (const m of r.modifiche) mod.run(imp, id, r.numero, m.colonna, m.prima, m.dopo, m.regola);
      for (const q of r.proposte) prop.run(imp, id, r.numero, q.colonna, q.testo);
      for (const x of meta.fuori?.get(r.numero) ?? []) fuori.run(imp, id, r.numero, x.colonna, x.valore);
    }
    const resp = db.prepare('INSERT INTO importazioni_respinte (importazione_id, riga, motivo, originale) VALUES (?, ?, ?, ?)');
    for (const x of p.respinte) { const o = originale(x.r); resp.run(imp, x.riga, x.motivo, JSON.stringify(Object.fromEntries(COLONNE.map(c => [c, o[c] ?? '']).filter(([, v]) => v !== '')))); }
    return { ...esito, importazione: imp, respinte: p.respinte.map(({ riga, motivo }) => ({ riga, motivo })) };
  });
}

export interface RegistroScheda {
  quando: string | null; file: string | null; riga: number;
  modifiche: { riga: number; colonna: string; prima: string; dopo: string; regola: string; quando: string; file: string }[];
  proposte: { riga: number; colonna: string; testo: string }[]; fuori: { colonna: string; valore: string }[]; prima: Record<string, string>;
}

/** Che cosa è successo a una scheda quando è entrata: il testo di prima, le correzioni, le proposte. */
export function registroScheda(db: Db, id: string): RegistroScheda | null {
  const modifiche = db.prepare('SELECT m.riga, m.colonna, m.prima, m.dopo, m.regola, i.quando, i.file FROM registro_modifiche m JOIN importazioni i ON i.id = m.importazione_id WHERE m.fascicolo_id = ? ORDER BY m.id').all(id) as RegistroScheda['modifiche'];
  const proposte = db.prepare('SELECT riga, colonna, testo FROM registro_proposte WHERE fascicolo_id = ? ORDER BY id').all(id) as RegistroScheda['proposte'];
  const fuori = db.prepare('SELECT colonna, valore FROM registro_colonne_fuori WHERE fascicolo_id = ? ORDER BY rowid').all(id) as RegistroScheda['fuori'];
  if (!modifiche.length && !proposte.length && !fuori.length) return null;
  const prima: Record<string, string> = {}; for (const m of modifiche) prima[m.colonna] ??= m.prima;   // il primo «prima» di ogni colonna è il testo del foglio
  const imp = db.prepare('SELECT i.quando, i.file, r.riga FROM registro_colonne_fuori r JOIN importazioni i ON i.id = r.importazione_id WHERE r.fascicolo_id = ? LIMIT 1').get(id) as { quando: string; file: string; riga: number } | undefined;
  const m0 = modifiche[0] ?? proposte[0] ?? imp!;
  return { quando: modifiche[0]?.quando ?? imp?.quando ?? null, file: modifiche[0]?.file ?? imp?.file ?? null, riga: m0.riga, modifiche, proposte, fuori, prima };
}

export const elencoImportazioni = (db: Db) => db.prepare('SELECT id, quando, file, copia, nuove, esistenti, respinte FROM importazioni ORDER BY id DESC').all();
export const respinteDi = (db: Db, importazione: number) => (db.prepare('SELECT riga, motivo, originale FROM importazioni_respinte WHERE importazione_id = ? ORDER BY riga').all(importazione) as { riga: number; motivo: string; originale: string }[])
  .map(x => ({ ...x, originale: JSON.parse(x.originale) as Record<string, string> }));
