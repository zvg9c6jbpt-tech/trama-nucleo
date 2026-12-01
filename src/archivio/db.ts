// L'archivio: lo stesso database SQLite di Trama Lite (stesse tabelle e stesse colonne), aperto con `node:sqlite`.
// Così i database e i backup di oggi si aprono senza conversione e vecchia e nuova app si confrontano sulle stesse copie.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const SCHEMA = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export type Db = DatabaseSync;

export function apriDb(percorso: string, opzioni: { soloLettura?: boolean } = {}): Db {
  const db = new DatabaseSync(percorso, { readOnly: !!opzioni.soloLettura });
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  if (!opzioni.soloLettura) { db.exec(SCHEMA); migra(db); }   // CREATE ... IF NOT EXISTS: su un database esistente non cambia niente
  return db;
}

let contatore = 0;
/** SAVEPOINT: funziona anche dentro una transazione; un errore annulla l'intera operazione locale. */
export function atomico<T>(db: Db, codice: () => T): T {
  const nome = `operazione_${++contatore}`;
  db.exec(`SAVEPOINT ${nome}`);
  try { const r = codice(); db.exec(`RELEASE ${nome}`); return r; }
  catch (e) { db.exec(`ROLLBACK TO ${nome}`); db.exec(`RELEASE ${nome}`); throw e; }
}

export const tabelle = (db: Db): string[] =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map(r => r.name);

// Colonne aggiunte dopo la prima versione (come `.migrazioni` di R/schema.R): idempotenti.
const MIGRAZIONI: [string, string, string][] = [
  ['fondi', 'fonte', 'TEXT'], ['lingue', 'ordine', 'INTEGER'], ['produttori', 'ordine', 'INTEGER'], ['fascicoli', 'fondo_id', 'TEXT'],
];
function migra(db: Db): void {
  for (const [t, c, tipo] of MIGRAZIONI) {
    const ha = (db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name = ?`).get(c));
    if (!ha) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${tipo}`);
  }
  // Una segnatura (suffissi compresi) non si ripete nel fondo; i NULL contano come valore nel secondo indice, per le schede senza numeri.
  try {
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_segnatura_fondo_id ON fascicoli(fondo_id, busta, busta_suffisso, fascicolo, fascicolo_suffisso)');
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_segnatura_senza_numeri ON fascicoli(fondo_id, COALESCE(busta, -1), busta_suffisso, COALESCE(fascicolo, -1), fascicolo_suffisso)
             WHERE busta IS NULL OR fascicolo IS NULL`);
  } catch { /* doppioni già presenti (per esempio in un backup dell'app R): il database si apre lo stesso e lo dice Qualità */ }
}
