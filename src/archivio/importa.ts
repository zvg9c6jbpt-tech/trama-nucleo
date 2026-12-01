// Dal foglio normalizzato al database: una scheda per riga, in una sola operazione atomica (una riga respinta non entra, nessuna a metà).
import { randomUUID } from 'node:crypto';
import { atomico, type Db } from './db.js';
import { scomponiSegnatura } from '../motore/segnatura.js';
import { elementi } from '../motore/liste.js';
import type { RigaNormalizzata } from '../foglio/foglio.js';

export const chiaveParte = (x: string) => x.replace(/[A-Z]/g, c => c.toLowerCase()).replace(/ {2,}/g, ' ').replace(/^ +| +$/g, '');
export const chiaveFondo = (archivio: string, denominazione: string) => `${chiaveParte(archivio)}\n${chiaveParte(denominazione)}`;
const adesso = () => new Date().toISOString().slice(0, 19);
const anno = (x: string | undefined) => { const m = /(\d{4})/.exec(x ?? ''); return m ? Number(m[1]) : null; };
const ND = /^(n\.?\s?d\.?|non disponibile)$/i;
/** Le colonne del modello che hanno una casa nella scheda; tutte le altre vanno in campi_extra, com'è scritto. */
const COLONNE_NELLA_SCHEDA = new Set(['Segnatura', 'Altra segnatura', 'Titolo', 'Estremo remoto', 'Estremo recente', 'definizione.tipologia', 'Supporto (materiale)', 'Tipologia documentaria',
  'Luogo di conservazione', 'Luogo di produzione (data topica)', 'Note libere', 'Regesto o descrizione sintetica', 'Soggettario', 'Persone citate o indicizzate', 'Soggetto produttore', 'Lingua', 'Luoghi citati o indicizzati']);
const vuotoNull = (x: string | undefined) => (x && x.trim() ? x : null);

export interface EsitoImport { inserite: number; respinte: { riga: number; motivo: string }[]; esistenti: number }

/** Trova o crea il fondo (archivio, denominazione) e ne restituisce l'id. */
export function fondoId(db: Db, archivio: string, denominazione: string): string {
  const k = chiaveFondo(archivio, denominazione);
  const r = db.prepare('SELECT id FROM fondi WHERE chiave = ?').get(k) as { id: string } | undefined;
  if (r) return r.id;
  const id = randomUUID();
  db.prepare('INSERT INTO fondi (id, archivio, denominazione, creato, chiave, dichiarato, profilo) VALUES (?, ?, ?, ?, ?, 0, \'Modello\')').run(id, archivio.trim(), denominazione.trim(), adesso(), k);
  return id;
}

/** Inserisce le righe normalizzate; una scheda con la stessa posizione (fondo, busta, fascicolo, suffissi) già presente non si duplica né si sovrascrive. */
export function importaRighe(db: Db, righe: RigaNormalizzata[]): EsitoImport {
  const out: EsitoImport = { inserite: 0, respinte: [], esistenti: 0 };
  const figli = (id: string, tabella: string, colonna: string, valori: string[], conOrdine = true) => {
    const ins = db.prepare(`INSERT OR IGNORE INTO ${tabella} (fascicolo_id, ${colonna}${conOrdine ? ', ordine' : ''}) VALUES (?, ?${conOrdine ? ', ?' : ''})`);
    valori.forEach((v, i) => (conOrdine ? ins.run(id, v, i + 1) : ins.run(id, v)));
  };
  return atomico(db, () => {
    const viste = new Map<string, number>();   // segnatura → riga del foglio che l'ha inserita
    for (const r of righe) {
      if (r.respinta) { out.respinte.push({ riga: r.numero, motivo: r.respinta }); continue; }
      const x = r.riga, s = scomponiSegnatura(x.Segnatura ?? '');
      if (!s.archivio || !s.fondo) { out.respinte.push({ riga: r.numero, motivo: 'Segnatura: mancano archivio e fondo' }); continue; }
      const fid = fondoId(db, s.archivio, s.fondo);
      const gia = db.prepare('SELECT id FROM fascicoli WHERE fondo_id = ? AND busta IS ? AND busta_suffisso = ? AND fascicolo IS ? AND fascicolo_suffisso = ?')
        .get(fid, s.busta, s.bustaSuffisso, s.fascicolo, s.fascicoloSuffisso);
      const chiave = `${fid}|${s.busta}|${s.bustaSuffisso}|${s.fascicolo}|${s.fascicoloSuffisso}`;
      if (viste.has(chiave)) { out.respinte.push({ riga: r.numero, motivo: `Segnatura ripetuta nel foglio (già alla riga ${viste.get(chiave)})` }); continue; }
      viste.set(chiave, r.numero);
      if (gia) { out.esistenti++; continue; }
      const id = randomUUID(), t = adesso();
      const nd = ND.test((x['Estremo remoto'] ?? '').trim()) ? 1 : 0;
      db.prepare(`INSERT INTO fascicoli (id, archivio, fondo, serie, altra_segnatura, busta, fascicolo, fascicolo_suffisso, busta_suffisso, sigla_busta, sigla_fascicolo,
          titolo, estremo_remoto, estremo_recente, data_nd, definizione, supporto, tipologia_documentaria, luogo_conservazione, luogo_produzione, note, regesto, creato, modificato, fondo_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, s.archivio, s.fondo, s.serie, vuotoNull(x['Altra segnatura']), s.busta, s.fascicolo, s.fascicoloSuffisso, s.bustaSuffisso, s.siglaBusta, s.siglaFascicolo,
          vuotoNull(x.Titolo), anno(x['Estremo remoto']), anno(x['Estremo recente']), nd, vuotoNull(x['definizione.tipologia']) ?? 'fascicolo', vuotoNull(x['Supporto (materiale)']) ?? 'cartaceo',
          vuotoNull(x['Tipologia documentaria']) ?? 'Atti', vuotoNull(x['Luogo di conservazione']), vuotoNull(x['Luogo di produzione (data topica)']), vuotoNull(x['Note libere']),
          vuotoNull(x['Regesto o descrizione sintetica']), t, t, fid);
      figli(id, 'reati', 'reato', elementi(x.Soggettario ?? ''));
      figli(id, 'persone', 'persona', elementi(x['Persone citate o indicizzate'] ?? ''));
      figli(id, 'produttori', 'soggetto', elementi(x['Soggetto produttore'] ?? ''));
      figli(id, 'lingue', 'lingua', (x.Lingua ?? '').split(/;\s*/).map(v => v.trim()).filter(Boolean));
      const ins = db.prepare('INSERT OR IGNORE INTO luoghi (fascicolo_id, ordine, luogo) VALUES (?, ?, ?)');
      elementi(x['Luoghi citati o indicizzati'] ?? '').forEach((l, i) => ins.run(id, i + 1, l));
      const extra = db.prepare('INSERT OR REPLACE INTO campi_extra (fascicolo_id, campo, ordine, valore) VALUES (?, ?, 1, ?)');
      for (const [campo, valore] of Object.entries(x)) if (!COLONNE_NELLA_SCHEDA.has(campo) && vuotoNull(valore)) extra.run(id, campo, valore!);
      // La data com'è scritta non si perde: se non è un anno solo, o non si legge, resta accanto all'anno.
      for (const col of ['Estremo remoto', 'Estremo recente'] as const) {
        const t = (x[col] ?? '').trim(); if (!t || ND.test(t) || /^\d{4}$/.test(t)) continue;
        extra.run(id, anno(t) === null ? `${col} non risolto` : `${col} data precisa`, t);
      }
      out.inserite++;
    }
    return out;
  });
}
