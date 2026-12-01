// Il salvataggio di una scheda esistente come lo fa la maschera: concorrenza (R3), validazioni sui dati risultanti,
// domanda sugli estremi uguali (D30) e segnatura occupata. La scrittura vera resta a `salvaScheda`.
import type { Db } from './db.js';
import { atomico } from './db.js';
import { leggiScheda, salvaScheda, type ModificaScheda } from './schede.js';
import { validaScheda, estremiUguali, EXTRA_DATA_PRECISA, EXTRA_DATA_PRECISA_IMPORT } from '../motore/validaScheda.js';
import { suffissoPulito } from '../motore/segnatura.js';

export type EsitoSalvataggio =
  | { esito: 'salvata'; cambiati: string[]; modificato: string; avvisi: string[] }
  | { esito: 'chiede'; domanda: 'estremi-uguali'; anno: number };

export const MESSAGGIO_CONCORRENZA = 'La scheda è stata modificata o rimossa dopo l\'apertura: riaprila prima di salvare. Nessun dato è stato sovrascritto.';
interface Segnatura { busta: number | null; bustaSuffisso: string; fascicolo: number | null; fascicoloSuffisso: string }

/** Un'altra scheda del fondo con la stessa segnatura (suffissi compresi; «niente» è un valore). Si controlla qui, senza fidarsi dell'indice unico. */
export function segnaturaOccupata(db: Db, fondoId: string | null, s0: Segnatura, escludiId?: string): { id: string; titolo: string | null } | null {
  const s = { ...s0, bustaSuffisso: suffissoPulito(s0.bustaSuffisso), fascicoloSuffisso: suffissoPulito(s0.fascicoloSuffisso) };
  const r = db.prepare(`SELECT id, titolo FROM fascicoli WHERE fondo_id IS ? AND busta IS ? AND busta_suffisso = ? AND fascicolo IS ? AND fascicolo_suffisso = ? AND id <> ? LIMIT 1`)
    .get(fondoId, s.busta, s.bustaSuffisso, s.fascicolo, s.fascicoloSuffisso, escludiId ?? '') as { id: string; titolo: string | null } | undefined;
  return r ?? null;
}

/** «b.12 f.3», «b.232-bis f.4»: la forma breve dei messaggi. */
export const segnaturaBreve = (s: Segnatura): string =>
  [s.busta != null ? `b.${s.busta}${s.bustaSuffisso}` : null, s.fascicolo != null ? `f.${s.fascicolo}${s.fascicoloSuffisso}` : null].filter(Boolean).join(' ') || 'Questa segnatura';

export const messaggioSegnaturaOccupata = (s: Segnatura, titolo: string | null): string =>
  `${segnaturaBreve(s)} è già in uso${titolo?.trim() ? ` da «${titolo.trim()}»` : ''}. Cambia il numero del fascicolo, oppure scrivi un suffisso (bis, ter…) nel campo accanto. Nulla è stato scritto.`;

export function salvaSchedaControllata(db: Db, id: string, modifica: ModificaScheda, atteso: string, scelte?: { togliRecenteSeUguali?: boolean }): EsitoSalvataggio {
  return atomico(db, () => {
    const prima = leggiScheda(db, id);
    if (!prima || prima.modificato !== atteso) throw new Error(MESSAGGIO_CONCORRENZA);
    const m: ModificaScheda = { ...modifica };
    const eff = <K extends keyof ModificaScheda & keyof typeof prima>(k: K) => (k in m ? m[k] : prima[k]) as (typeof prima)[K];
    const blank = (x: unknown) => (typeof x === 'string' && !x.trim() ? null : x);
    const remoto = blank(eff('estremoRemoto')) as number | null, recente = blank(eff('estremoRecente')) as number | null;
    // Le date precise: quelle date dalla modifica (unite alle attuali) e controllate con gli anni risultanti.
    const extraUnito = { ...prima.extra, ...(m.extra ?? {}) };
    const v = validaScheda({
      nuova: false, busta: eff('busta'), fascicolo: eff('fascicolo'), estremoRemoto: remoto, estremoRecente: recente, dataNd: eff('dataNd'),
      produttori: eff('produttori'), extra: extraUnito,
    });
    if (v.errori.length) throw new Error(v.errori[0]);
    // Le date precise tornano alla forma canonica; una vuota toglie la riga.
    const extra: Record<string, string> = {};
    for (const k of new Set([...Object.keys(prima.extra), ...Object.keys(m.extra ?? {})])) extra[k] = v.extra[k] ?? '';
    if ('extra' in m || Object.keys(extra).some(k => (extra[k] ?? '') !== (prima.extra[k] ?? ''))) m.extra = extra;
    // D30: due estremi che sono la stessa data.
    const anno = estremiUguali(remoto, recente, v.extra);
    if (anno != null) {
      if (scelte?.togliRecenteSeUguali === undefined) return { esito: 'chiede', domanda: 'estremi-uguali', anno } as const;
      if (scelte.togliRecenteSeUguali) { m.estremoRecente = null; m.extra = { ...(m.extra ?? {}), [EXTRA_DATA_PRECISA.recente]: '', ...(EXTRA_DATA_PRECISA_IMPORT.recente in prima.extra ? { [EXTRA_DATA_PRECISA_IMPORT.recente]: '' } : {}) }; }
    }
    // Segnatura: solo se cambia (una coppia già doppia in un backup non blocca ogni altro salvataggio).
    const nuova: Segnatura = { busta: eff('busta'), bustaSuffisso: suffissoPulito(eff('bustaSuffisso') as string | null), fascicolo: eff('fascicolo'), fascicoloSuffisso: suffissoPulito(eff('fascicoloSuffisso') as string | null) };
    const cambiata = nuova.busta !== prima.busta || nuova.fascicolo !== prima.fascicolo || nuova.bustaSuffisso !== prima.bustaSuffisso || nuova.fascicoloSuffisso !== prima.fascicoloSuffisso;
    if (cambiata) {
      const occupa = segnaturaOccupata(db, prima.fondoId, nuova, id);
      if (occupa) throw new Error(messaggioSegnaturaOccupata(nuova, occupa.titolo));
    }
    let cambiati: string[];
    try { cambiati = salvaScheda(db, id, m); }
    catch (e) {
      // Se l'indice unico scoppia comunque (un caso che il controllo non ha visto), il messaggio è lo stesso.
      if (e instanceof Error && /UNIQUE constraint failed/.test(e.message)) throw new Error(messaggioSegnaturaOccupata(nuova, segnaturaOccupata(db, prima.fondoId, nuova, id)?.titolo ?? null));
      throw e;
    }
    return { esito: 'salvata', cambiati, modificato: leggiScheda(db, id)!.modificato, avvisi: v.avvisi };
  });
}
