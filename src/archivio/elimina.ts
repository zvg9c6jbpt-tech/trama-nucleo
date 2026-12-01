// Togliere dall'archivio un fondo, un archivio intero o tutto. Le tabelle legate alle schede si svuotano da sole (ON DELETE CASCADE);
// quelle legate al fondo per id (piani di busta, vocabolario) si tolgono qui. «Archivio» non è una tabella: sono i fondi con quel nome.
import { atomico, type Db } from './db.js';

export interface Eliminato { fondi: number; schede: number }

const schedeDi = (db: Db, fondoId: string): number => (db.prepare('SELECT COUNT(*) AS n FROM fascicoli WHERE fondo_id = ?').get(fondoId) as { n: number }).n;

function togliFondo(db: Db, fondoId: string): number {
  const schede = schedeDi(db, fondoId);
  db.prepare('DELETE FROM fascicoli WHERE fondo_id = ?').run(fondoId);
  db.prepare('DELETE FROM piani_busta WHERE fondo_id = ?').run(fondoId);
  db.prepare('DELETE FROM vocabolario_fondo WHERE fondo_id = ?').run(fondoId);
  db.prepare('DELETE FROM fondi WHERE id = ?').run(fondoId);
  return schede;
}

export function eliminaFondo(db: Db, fondoId: string): Eliminato {
  return atomico(db, () => {
    if (!db.prepare('SELECT 1 FROM fondi WHERE id = ?').get(fondoId)) throw new Error('Il fondo non esiste più.');
    return { fondi: 1, schede: togliFondo(db, fondoId) };
  });
}

export function eliminaArchivio(db: Db, archivio: string): Eliminato {
  return atomico(db, () => {
    const ids = (db.prepare('SELECT id FROM fondi WHERE archivio = ?').all(archivio) as { id: string }[]).map(r => r.id);
    if (!ids.length) throw new Error('L\'archivio non esiste più.');
    return { fondi: ids.length, schede: ids.reduce((n, id) => n + togliFondo(db, id), 0) };
  });
}

/** Vuota i dati di lavoro (schede, fondi, importazioni, persone, coorti); restano le impostazioni. */
export function svuotaDb(db: Db): Eliminato {
  return atomico(db, () => {
    const fondi = (db.prepare('SELECT COUNT(*) AS n FROM fondi').get() as { n: number }).n;
    const schede = (db.prepare('SELECT COUNT(*) AS n FROM fascicoli').get() as { n: number }).n;
    for (const t of ['fascicoli', 'importazioni', 'schede_persona', 'fondi', 'piani_busta', 'vocabolario_fondo', 'coorti', 'omonimie_verificate']) db.exec(`DELETE FROM ${t}`);
    return { fondi, schede };
  });
}
