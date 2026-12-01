// La scheda nuova: bozza con l'eredità dal fascicolo precedente (R/crud.R::fascicolo_vuoto e prossimo_numero, R/modulo.R::EREDITATI) e creazione.
import { suffissoPulito } from '../motore/segnatura.js';
import { randomUUID } from 'node:crypto';
import type { Db } from './db.js';
import { atomico } from './db.js';
import { leggiScheda, scriviSchedaNuova, type ModificaScheda, type Scheda } from './schede.js';
import { segnaturaOccupata, messaggioSegnaturaOccupata } from './salvataggio.js';
import { validaScheda } from '../motore/validaScheda.js';

/** Dei campi della bozza, quelli che la pagina può scrivere (restano fuori identità del fondo, imputati e campi di sola lettura). */
const CAMPI_SCRIVIBILI = ['titolo', 'estremoRemoto', 'estremoRecente', 'definizione', 'supporto', 'tipologiaDocumentaria', 'luogoConservazione', 'luogoProduzione', 'note', 'regesto', 'nonProcedimento',
  'reati', 'persone', 'luoghi', 'lingue', 'produttori', 'altraSegnatura', 'siglaBusta', 'siglaFascicolo', 'serie', 'titoloManuale', 'regestoManuale', 'dataNd', 'nonConsultabile',
  'tortura', 'sentenza', 'torturaEsaminata', 'sentenzaEsaminata', 'reatoIgnoto', 'luogoIgnoto', 'reatoTermini'] as const;

export type Bozza = Omit<Scheda, 'id' | 'creato' | 'modificato'>;

/** Il numero libero dopo l'ultimo: senza `busta`, la prossima busta del fondo; con `busta`, il prossimo fascicolo di quella busta (suffisso compreso). 1 se non c'è niente. */
export function prossimoNumero(db: Db, fondoId: string, busta?: number | null, bustaSuffisso = ''): number {
  const r = (busta == null
    ? db.prepare('SELECT MAX(busta) AS m FROM fascicoli WHERE fondo_id = ?').get(fondoId)
    : db.prepare('SELECT MAX(fascicolo) AS m FROM fascicoli WHERE fondo_id = ? AND busta = ? AND busta_suffisso = ?').get(fondoId, busta, bustaSuffisso)) as { m: number | null };
  return (r.m ?? 0) + 1;
}

export function bozzaScheda(db: Db, fondoId: string, modo: 'vuota' | 'seguente' | 'nuova-busta', daId?: string): Bozza {
  const fondo = db.prepare('SELECT archivio, denominazione, serie FROM fondi WHERE id = ?').get(fondoId) as { archivio: string; denominazione: string; serie: string | null } | undefined;
  if (!fondo) throw new Error('Scegli un fondo.');
  // La scheda di riferimento: quella indicata, o l'ultima del fondo (più recente per `modificato`; a parità, l'ultima per segnatura).
  const rif = daId ? leggiScheda(db, daId) : null;
  const ultima = rif ?? ((id) => (id ? leggiScheda(db, id.id) : null))(db.prepare(
    'SELECT id FROM fascicoli WHERE fondo_id = ? ORDER BY modificato DESC, busta DESC, busta_suffisso DESC, fascicolo DESC, fascicolo_suffisso DESC LIMIT 1').get(fondoId) as { id: string } | undefined);
  const eredita = ultima && ultima.fondoId === fondoId ? ultima : null;
  const b: Bozza = {
    fondoId, archivio: fondo.archivio, fondo: fondo.denominazione, serie: eredita?.serie ?? fondo.serie, altraSegnatura: null, busta: null, fascicolo: null, bustaSuffisso: '', fascicoloSuffisso: '',
    siglaBusta: eredita?.siglaBusta ?? null, siglaFascicolo: eredita?.siglaFascicolo ?? null,
    titolo: null, titoloManuale: false, tipoTitolo: null, connettore: null, estremoRemoto: null, estremoRecente: null, dataNd: false, nonConsultabile: false,
    definizione: eredita ? eredita.definizione : 'fascicolo', supporto: eredita ? eredita.supporto : 'cartaceo',
    tipologiaDocumentaria: null,   // caso per caso, mai di partenza
    luogoConservazione: eredita?.luogoConservazione ?? null, luogoProduzione: eredita?.luogoProduzione ?? null, note: null,
    regesto: null, regestoManuale: false, nonProcedimento: false, tortura: 'n.d.', sentenza: 'n.d.', torturaEsaminata: false, sentenzaEsaminata: false,
    identitaImputatoDubbia: false, imputatiEsaminati: false, reatoIgnoto: false, luogoIgnoto: false,
    reati: [], persone: [], luoghi: [], lingue: eredita?.lingue ?? [], produttori: eredita?.produttori ?? [], imputati: [], reatoTermini: {}, extra: {},
  };
  if (modo === 'seguente' && eredita?.busta != null) {
    b.busta = eredita.busta; b.bustaSuffisso = eredita.bustaSuffisso; b.fascicolo = prossimoNumero(db, fondoId, eredita.busta, eredita.bustaSuffisso);
  } else if (modo !== 'vuota') { b.busta = prossimoNumero(db, fondoId); b.fascicolo = 1; }
  return b;
}

/** Crea la scheda: validazioni di Shiny, segnatura libera, una sola transazione. `archivio` e `fondo` vengono dalla riga del fondo, mai dalla bozza. */
export function creaScheda(db: Db, fondoId: string, bozza: Bozza): { id: string; modificato: string; avvisi: string[] } {
  const fondo = db.prepare('SELECT archivio, denominazione FROM fondi WHERE id = ?').get(fondoId) as { archivio: string; denominazione: string } | undefined;
  if (!fondo) throw new Error('Scegli un fondo.');
  return atomico(db, () => {
    const v = validaScheda({ nuova: true, busta: bozza.busta, fascicolo: bozza.fascicolo, estremoRemoto: bozza.estremoRemoto, estremoRecente: bozza.estremoRecente,
      dataNd: bozza.dataNd, produttori: bozza.produttori, extra: bozza.extra });
    if (v.errori.length) throw new Error(v.errori[0]);
    for (const [k, nome] of [['busta', 'Busta'], ['fascicolo', 'Fascicolo']] as const)
      if (!(Number.isInteger(bozza[k]) && (bozza[k] as number) > 0)) throw new Error(`${nome}: non è un numero (serve un intero da 1 in su). Nulla è stato scritto.`);
    const seg = { busta: bozza.busta, bustaSuffisso: suffissoPulito(bozza.bustaSuffisso), fascicolo: bozza.fascicolo, fascicoloSuffisso: suffissoPulito(bozza.fascicoloSuffisso) };
    const occupa = segnaturaOccupata(db, fondoId, seg);
    if (occupa) throw new Error(messaggioSegnaturaOccupata(seg, occupa.titolo));
    const id = randomUUID(), adesso = new Date().toISOString().slice(0, 19);
    db.prepare(`INSERT INTO fascicoli (id, fondo_id, archivio, fondo, busta, fascicolo, busta_suffisso, fascicolo_suffisso, creato, modificato) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, fondoId, fondo.archivio, fondo.denominazione, seg.busta, seg.fascicolo, seg.bustaSuffisso, seg.fascicoloSuffisso, adesso, adesso);
    // Il resto passa dalle stesse regole del salvataggio (voci pulite, flag normalizzati, termini e dati extra), senza voce di storia.
    const m: Record<string, unknown> = {};
    for (const k of CAMPI_SCRIVIBILI) if (k in bozza) m[k] = (bozza as unknown as Record<string, unknown>)[k];
    m.extra = v.extra;
    scriviSchedaNuova(db, id, m as ModificaScheda);
    return { id, modificato: adesso, avvisi: v.avvisi };
  });
}
