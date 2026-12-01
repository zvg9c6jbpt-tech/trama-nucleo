// Backup e ripristino: una copia coerente del file SQLite (VACUUM INTO), con controllo prima di sostituire il database.
// Il ripristino non perde niente: prima di sostituire si salva una copia di sicurezza di quello che c'è.
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { apriDb, tabelle, type Db } from './db.js';

const marca = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

/** Salva una copia datata in `cartella`; ritorna il percorso. */
export function faiBackup(db: Db, cartella: string, etichetta = 'trama'): string {
  mkdirSync(cartella, { recursive: true });
  let dest = join(cartella, `${etichetta}-${marca()}.sqlite`);
  for (let i = 2; existsSync(dest); i++) dest = join(cartella, `${etichetta}-${marca()}-${i}.sqlite`);
  db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
  return dest;
}

export const elencoBackup = (cartella: string): { file: string; byte: number; data: Date }[] =>
  !existsSync(cartella) ? [] : readdirSync(cartella).filter(f => f.endsWith('.sqlite')).map(f => { const s = statSync(join(cartella, f)); return { file: f, byte: s.size, data: s.mtime }; })
    .sort((a, b) => b.data.getTime() - a.data.getTime());

/** Un backup è ripristinabile se si apre, passa `integrity_check` e ha le tabelle di Trama. */
export function controllaBackup(percorso: string): { ok: boolean; motivo?: string } {
  let db: Db | null = null;
  try {
    db = apriDb(percorso, { soloLettura: true });
    const r = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    if (r.integrity_check !== 'ok') return { ok: false, motivo: `integrity_check: ${r.integrity_check}` };
    const t = tabelle(db); for (const n of ['fascicoli', 'fondi', 'reati']) if (!t.includes(n)) return { ok: false, motivo: `manca la tabella «${n}»` };
    return { ok: true };
  } catch (e) { return { ok: false, motivo: (e as Error).message }; } finally { db?.close(); }
}

/** Sostituisce il database con il backup scelto, dopo una copia di sicurezza. Il database deve essere chiuso. */
export function ripristina(backup: string, database: string, cartellaSicurezza: string): { copiaDiSicurezza: string | null } {
  const c = controllaBackup(backup); if (!c.ok) throw new Error(`Backup non utilizzabile: ${c.motivo}`);
  let copia: string | null = null;
  if (existsSync(database)) {
    mkdirSync(cartellaSicurezza, { recursive: true });
    copia = join(cartellaSicurezza, `prima-del-ripristino-${marca()}.sqlite`); copyFileSync(database, copia);
  }
  const tmp = join(dirname(database), `.${basename(database)}.ripristino`);
  copyFileSync(backup, tmp);
  for (const x of ['-wal', '-shm']) rmSync(database + x, { force: true });
  renameSync(tmp, database);
  return { copiaDiSicurezza: copia };
}
