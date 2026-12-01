// La storia di una scheda e «annulla l'ultima modifica» (R/crud.R::annulla_ultima_modifica).
import type { Db } from './db.js';
import { atomico } from './db.js';
import type { ModificaScheda, Scheda } from './schede.js';
import { salvaSchedaControllata, MESSAGGIO_CONCORRENZA } from './salvataggio.js';
import { leggiScheda } from './schede.js';

const NON_LEGGIBILE = 'Questa voce della storia non è leggibile: la scheda non viene toccata.';
/** I campi che si ripristinano: quelli che `salvaScheda` sa scrivere. */
const SCRIVIBILI = ['titolo', 'estremoRemoto', 'estremoRecente', 'definizione', 'supporto', 'tipologiaDocumentaria', 'luogoConservazione', 'luogoProduzione', 'note', 'regesto', 'nonProcedimento',
  'reati', 'persone', 'luoghi', 'lingue', 'produttori', 'altraSegnatura', 'siglaBusta', 'siglaFascicolo', 'serie', 'busta', 'fascicolo', 'bustaSuffisso', 'fascicoloSuffisso', 'titoloManuale', 'regestoManuale',
  'dataNd', 'nonConsultabile', 'tortura', 'sentenza', 'torturaEsaminata', 'sentenzaEsaminata', 'reatoIgnoto', 'luogoIgnoto', 'reatoTermini', 'extra'] as const;

/** La colonna `prima` è leggibile se è un JSON che descrive una scheda (una voce di Shiny è un oggetto R serializzato). */
function leggiPrima(testo: string | null): Partial<Scheda> | null {
  try {
    const o: unknown = JSON.parse(testo ?? '');
    return o && typeof o === 'object' && !Array.isArray(o) && typeof (o as { id?: unknown }).id === 'string' && 'titolo' in o ? (o as Partial<Scheda>) : null;
  } catch { return null; }
}

export function storiaScheda(db: Db, id: string): { id: number; quando: string; campi: string[]; ripristinabile: boolean }[] {
  return (db.prepare('SELECT id, quando, campi, prima FROM storia_fascicoli WHERE fascicolo_id = ? ORDER BY id DESC LIMIT 20').all(id) as { id: number; quando: string; campi: string | null; prima: string | null }[])
    .map(r => ({ id: r.id, quando: r.quando, campi: (r.campi ?? '').split(' · ').filter(Boolean), ripristinabile: leggiPrima(r.prima) !== null }));
}

export function annullaModifica(db: Db, id: string, storiaId: number, atteso: string): { campi: string[]; modificato: string } {
  return atomico(db, () => {
    const attuale = leggiScheda(db, id);
    if (!attuale || attuale.modificato !== atteso) throw new Error(MESSAGGIO_CONCORRENZA);
    const riga = db.prepare('SELECT campi, prima FROM storia_fascicoli WHERE id = ? AND fascicolo_id = ?').get(storiaId, id) as { campi: string | null; prima: string | null } | undefined;
    const prima = riga ? leggiPrima(riga.prima) : null;
    if (!riga || !prima) throw new Error(NON_LEGGIBILE);
    // Solo i campi che differiscono dalla scheda attuale.
    const m: Record<string, unknown> = {};
    for (const k of SCRIVIBILI) {
      if (!(k in prima)) continue;
      if (JSON.stringify(prima[k]) === JSON.stringify(attuale[k])) continue;
      m[k] = prima[k];
    }
    // `extra` si fonde: una chiave che prima non c'era va tolta con un valore vuoto.
    if ('extra' in m) { const p = (prima.extra ?? {}) as Record<string, string>; m.extra = Object.fromEntries([...new Set([...Object.keys(attuale.extra), ...Object.keys(p)])].map(k => [k, p[k] ?? ''])); }
    const r = salvaSchedaControllata(db, id, m as ModificaScheda, atteso, { togliRecenteSeUguali: false });
    if (r.esito !== 'salvata') throw new Error(NON_LEGGIBILE);
    db.prepare('DELETE FROM storia_fascicoli WHERE id = ?').run(storiaId);
    return { campi: (riga.campi ?? '').split(' · ').filter(Boolean), modificato: r.modificato };
  });
}
