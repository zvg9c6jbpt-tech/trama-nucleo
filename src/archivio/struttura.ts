// Creare a mano un fondo, o un archivio nuovo (che nasce con il suo primo fondo): «archivio» non è una tabella ma la colonna `fondi.archivio`.
import { randomUUID } from 'node:crypto';
import { pulisciCarattere } from '../motore/carattere.js';
import { atomico, type Db } from './db.js';
import { chiaveFondo, chiaveParte } from './importa.js';

export const FONTE_MAX = 500;
export interface NuovoFondo { archivio: string; denominazione: string; serie?: string; fonte?: string }

const nome = (x: string | undefined): string => pulisciCarattere(x ?? '').replace(/\s+/g, ' ').trim();

export function creaFondo(db: Db, n: NuovoFondo): { id: string } {
  let archivio = nome(n.archivio); const denominazione = nome(n.denominazione), serie = nome(n.serie), fonte = pulisciCarattere(n.fonte ?? '').trim();
  if (!archivio) throw new Error('Scrivi il nome dell\'archivio (es. «Archivio di Stato di Modena»).');
  if (!denominazione) throw new Error('Scrivi il nome del fondo (es. «Inquisizione»).');
  if (fonte.length > FONTE_MAX) throw new Error(`La fonte è troppo lunga: al massimo ${FONTE_MAX} caratteri.`);
  return atomico(db, () => {
    // Un archivio scritto come uno esistente (maiuscole, spazi) ne riusa la grafia: il pannello non deve mostrarne due.
    const chiaveArchivio = chiaveParte(archivio);
    const esistente = (db.prepare('SELECT DISTINCT archivio FROM fondi').all() as { archivio: string }[]).find(r => chiaveParte(r.archivio) === chiaveArchivio);
    if (esistente) archivio = esistente.archivio;
    const k = chiaveFondo(archivio, denominazione);
    const gia = db.prepare('SELECT denominazione FROM fondi WHERE chiave = ?').get(k) as { denominazione: string } | undefined;
    if (gia) throw new Error(`Il fondo «${gia.denominazione}» di «${archivio}» esiste già: scegli quello dal pannello.`);
    const id = randomUUID();
    db.prepare('INSERT INTO fondi (id, archivio, denominazione, serie, fonte, creato, chiave, dichiarato, profilo) VALUES (?, ?, ?, ?, ?, ?, ?, 1, \'Modello\')')
      .run(id, archivio, denominazione, serie || null, fonte || null, new Date().toISOString().slice(0, 19), k);
    return { id };
  });
}
