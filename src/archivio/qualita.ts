// Controlli sulla consistenza del dato (porta di R/qualita.R). Segnalano e basta: ogni voce è una domanda da portare sulla fonte, non un errore da sanare d'ufficio.
import type { Db } from './db.js';
import { chiaveGrafia } from '../motore/testo.js';
import { listaLuoghi, formeLocali } from '../motore/dati.js';
import { classifica, type Regola } from '../motore/vocabolari.js';

const CONTROLLI: [string, string, string][] = [
  ['Anno assente', 'SELECT COUNT(*) AS n FROM fascicoli WHERE estremo_remoto IS NULL AND data_nd = 0', 'senza data e senza «n.d.»: la data va cercata o dichiarata assente nella fonte'],
  ['Soggettario e regesto discordi', 'SELECT COUNT(*) AS n FROM fascicoli WHERE soggettario_discorde = 1', 'nel foglio i due campi nominavano reati diversi: qui stanno uniti, da rivedere sulla fonte'],
  ['Anno dichiarato n.d.', 'SELECT COUNT(*) AS n FROM fascicoli WHERE data_nd = 1', 'la fonte non dà la data: fuori dalle serie temporali, per scelta dichiarata'],
  ['Anno fuori 1480-1800', 'SELECT COUNT(*) AS n FROM fascicoli WHERE estremo_remoto NOT BETWEEN 1480 AND 1800', 'da verificare sulla fonte: potrebbe essere giusto'],
  ['Segnature doppie senza numero', `SELECT COUNT(*) AS n FROM fascicoli f
       WHERE (f.busta IS NULL OR f.fascicolo IS NULL)
         AND EXISTS (SELECT 1 FROM fascicoli g WHERE g.id <> f.id AND g.fondo_id IS f.fondo_id
                       AND g.busta IS f.busta AND g.busta_suffisso = f.busta_suffisso
                       AND g.fascicolo IS f.fascicolo AND g.fascicolo_suffisso = f.fascicolo_suffisso)`, 'due schede con la stessa segnatura e il numero di busta o di fascicolo vuoto: o sono la stessa scheda scritta due volte, o manca un numero'],
  ['Estremo recente anteriore al remoto', 'SELECT COUNT(*) AS n FROM fascicoli WHERE estremo_recente < estremo_remoto', 'inversione di date: quale dei due è giusto?'],
  ['Titolo assente', "SELECT COUNT(*) AS n FROM fascicoli WHERE TRIM(COALESCE(titolo,'')) = ''", 'si compone dalle persone citate, quando ci sono'],
  ['Regesto assente', "SELECT COUNT(*) AS n FROM fascicoli WHERE TRIM(COALESCE(regesto,'')) = '' AND non_procedimento = 0", 'una carta «non è un procedimento» non ha regesto composto'],
  ['Lingua assente', 'SELECT COUNT(*) AS n FROM fascicoli f WHERE NOT EXISTS (SELECT 1 FROM lingue l WHERE l.fascicolo_id = f.id) AND f.non_procedimento = 0', 'la scheda non dice in che lingua è scritta; il programma non la inventa'],
  ['Senza tipo di reato', 'SELECT COUNT(*) AS n FROM fascicoli f WHERE NOT EXISTS (SELECT 1 FROM reati r WHERE r.fascicolo_id = f.id) AND f.reato_ignoto = 0 AND f.non_procedimento = 0', 'escluso da ogni aggregazione per reato'],
  ['Termini senza la loro classe', `SELECT COUNT(*) AS n FROM fascicoli f
       WHERE EXISTS (SELECT 1 FROM reato_termini t WHERE t.fascicolo_id = f.id
                       AND NOT EXISTS (SELECT 1 FROM reati r WHERE r.fascicolo_id = f.id AND r.reato = t.reato))`, 'un termine del tesauro registrato sotto una classe che la scheda non ha più'],
  ['Senza regesto strutturato', "SELECT COUNT(*) AS n FROM fascicoli WHERE tortura = 'n.d.' AND sentenza = 'n.d.' AND non_procedimento = 0", 'la schedatura che manca'],
  ['Tortura non esaminata', 'SELECT COUNT(*) AS n FROM fascicoli WHERE tortura_esaminata = 0', 'coda di lavoro: nessuno ha ancora controllato la fonte, non è un «no»'],
  ['Sentenza non esaminata', 'SELECT COUNT(*) AS n FROM fascicoli WHERE sentenza_esaminata = 0', 'coda di lavoro: nessuno ha ancora controllato la fonte, non è un «no»'],
];
export const QUALITA_DI_FONDO = ['Senza regesto strutturato', 'Tortura non esaminata', 'Sentenza non esaminata'];

/** Un fondo (id) o più fondi (tutti quelli di un archivio). */
export type AmbitoFondi = string | string[] | null | undefined;
const idsFondi = (fondo: AmbitoFondi): string[] => (Array.isArray(fondo) ? fondo : fondo ? [fondo] : []);
const incluso = (fondo: AmbitoFondi, id: string): boolean => !idsFondi(fondo).length || idsFondi(fondo).includes(id);

/** Restringe la query ai fascicoli di uno o più fondi (id): come `.solo_fondo` di R, una sola versione di ogni query. */
export const soloFondo = (sql: string, fondo?: AmbitoFondi): string => {
  const ids = idsFondi(fondo);
  if (!ids.length) return sql;
  const dentro = `(SELECT * FROM fascicoli WHERE fondo_id IN (${ids.map(i => `'${i.replace(/'/g, "''")}'`).join(', ')}))`;
  return sql.replace(/(FROM|JOIN) fascicoli f\b/g, `$1 ${dentro} f`).replace(/(FROM|JOIN) fascicoli(?! [a-z(])/g, `$1 ${dentro}`);
};

export interface RigaQualita { controllo: string; casi: number; nota: string; gruppo: 'Da vedere' | 'Lavoro di fondo, non anomalie' | 'A posto' }

/** Forme diverse che collassano sulla stessa chiave: candidate a essere la stessa entità indicizzata due volte. */
export function grafieVicine(db: Db, tabella: 'persone' | 'luoghi', fondo?: AmbitoFondi): { forme: string; n: number }[] {
  const col = tabella === 'persone' ? 'persona' : 'luogo';
  const v = (db.prepare(soloFondo(`SELECT DISTINCT x.${col} AS v FROM ${tabella} x JOIN fascicoli f ON f.id = x.fascicolo_id`, fondo)).all() as { v: string }[]).map(r => r.v);
  const gruppi = new Map<string, string[]>();
  for (const x of v) { const k = chiaveGrafia(x); gruppi.set(k, [...(gruppi.get(k) ?? []), x]); }
  let out = [...gruppi.values()].filter(g => g.length > 1);
  if (tabella === 'persone') {
    const id = db.prepare('SELECT persona, scheda_id FROM persona_identita').all() as { persona: string; scheda_id: string }[];
    const scheda = new Map<string, Set<string>>(); for (const r of id) scheda.set(r.persona, (scheda.get(r.persona) ?? new Set()).add(r.scheda_id));
    out = out.filter(forme => { const s = forme.map(f => scheda.get(f)); return !(s.every(x => x && x.size === 1) && new Set(s.flatMap(x => [...x!])).size === 1); });
  }
  return out.map(g => ({ forme: [...g].sort().join('   ·   '), n: g.length }));
}

/** Le chiavi dei luoghi che il programma conosce: la lista dei luoghi e le forme locali. */
export const luoghiNoti = (listaPersonale?: string): Set<string> =>
  new Set([...listaLuoghi(listaPersonale).map(v => v.chiave), ...formeLocali().map(f => chiaveGrafia(f.locale))]);

export function luoghiFuoriVocabolario(db: Db, fondo?: AmbitoFondi, listaPersonale?: string): string[] {
  const noti = luoghiNoti(listaPersonale);
  const sql = soloFondo('SELECT x.luogo AS nome, COUNT(*) AS c FROM luoghi x JOIN fascicoli f ON f.id = x.fascicolo_id GROUP BY x.luogo ORDER BY c DESC, x.luogo COLLATE NOCASE', fondo);
  return (db.prepare(sql).all() as { nome: string }[]).map(r => r.nome).filter(n => !noti.has(chiaveGrafia(n)));
}

/** Le regole registrate del fondo (decisioni), per sapere quali reati sono ammessi. */
export const regoleDelFondo = (db: Db, fondoId: string | null): Regola[] =>
  fondoId ? (db.prepare('SELECT campo, valore, forma FROM vocabolario_fondo WHERE fondo_id = ?').all(fondoId) as unknown as Regola[]) : [];

export const intervalli = (x: number[]): string => {
  const v = [...new Set(x)].sort((a, b) => a - b); const out: string[] = [];
  for (let i = 0; i < v.length;) { let j = i; while (j + 1 < v.length && v[j + 1] === v[j]! + 1) j++; out.push(i === j ? `${v[i]}` : `${v[i]}–${v[j]}`); i = j + 1; }
  return out.join(', ');
};
export interface MancantiPiano { fondoId: string; fondo: string; busta: number; suffisso: string; attesi: number; daSchedare: number; numeri: string }
/** I fascicoli attesi dai piani di busta e non ancora schedati: una coda di lavoro. */
export function mancantiPiani(db: Db): MancantiPiano[] {
  const piani = db.prepare('SELECT p.fondo_id AS fondoId, f.denominazione AS fondo, p.busta, p.busta_suffisso AS suffisso, p.primo, p.ultimo FROM piani_busta p JOIN fondi f ON f.id = p.fondo_id ORDER BY f.denominazione, f.archivio, p.busta, p.busta_suffisso')
    .all() as { fondoId: string; fondo: string; busta: number; suffisso: string; primo: number; ultimo: number }[];
  return piani.map(p => {
    const es = new Set((db.prepare('SELECT fascicolo FROM fascicoli WHERE fondo_id = ? AND busta = ? AND busta_suffisso = ?').all(p.fondoId, p.busta, p.suffisso) as { fascicolo: number }[]).map(r => r.fascicolo));
    const mancanti: number[] = []; for (let n = p.primo; n <= p.ultimo; n++) if (!es.has(n)) mancanti.push(n);
    return { fondoId: p.fondoId, fondo: p.fondo, busta: p.busta, suffisso: p.suffisso, attesi: p.ultimo - p.primo + 1, daSchedare: mancanti.length, numeri: intervalli(mancanti) };
  });
}

export function qualita(db: Db, fondo?: AmbitoFondi, listaPersonale?: string): RigaQualita[] {
  const base = CONTROLLI.map(([controllo, sql, nota]) => ({ controllo, casi: (db.prepare(soloFondo(sql, fondo)).get() as { n: number }).n, nota }));
  const reati = db.prepare(soloFondo('SELECT DISTINCT r.reato AS reato, f.fondo_id AS fondo FROM reati r JOIN fascicoli f ON f.id = r.fascicolo_id', fondo)).all() as { reato: string; fondo: string | null }[];
  const cache = new Map<string | null, Regola[]>();
  const fuori = [...new Set(reati.filter(({ reato, fondo: fo }) => {
    if (!cache.has(fo)) cache.set(fo, regoleDelFondo(db, fo));
    const s = classifica('reato', reato, cache.get(fo)).stato; return s !== 'ok' && s !== 'ammesso';
  }).map(r => r.reato))];
  const esempi = (x: string[], n = 20) => (x.length ? x.slice(0, n).join(' · ') + (x.length > n ? ` · e altri ${x.length - n}` : '') : '');
  const vp = grafieVicine(db, 'persone', fondo), vl = grafieVicine(db, 'luoghi', fondo), sc = luoghiFuoriVocabolario(db, fondo, listaPersonale);
  const mp = mancantiPiani(db).filter(m => m.daSchedare > 0 && incluso(fondo, m.fondoId));
  const molti = new Set(mp.map(m => m.fondo)).size > 1;
  const voci = mp.map(m => `${molti ? `${m.fondo}, ` : ''}b. ${m.busta}${m.suffisso}: ${m.numeri}`);
  const tutte = [...base,
    { controllo: 'Reati fuori vocabolario', casi: fuori.length, nota: esempi(fuori) },
    { controllo: 'Persone con grafie divergenti', casi: vp.length, nota: 'stessa persona, due voci d\'indice' },
    { controllo: 'Luoghi con grafie divergenti', casi: vl.length, nota: '' },
    { controllo: 'Fascicoli pianificati da schedare', casi: mp.reduce((n, m) => n + m.daSchedare, 0), nota: mp.length ? `coda di lavoro: ${voci.slice(0, 10).join(' · ')}${voci.length > 10 ? ` · e altre ${voci.length - 10} buste` : ''}` : '' },
    { controllo: 'Luoghi fuori vocabolario', casi: sc.length, nota: sc.length ? `da aggiungere alla lista dei luoghi o da correggere: ${esempi(sc)}` : '' }];
  const rango = { 'Da vedere': 0, 'Lavoro di fondo, non anomalie': 1, 'A posto': 2 } as const;
  return tutte.map((r, i) => ({ ...r, i, gruppo: (r.casi > 0 ? (QUALITA_DI_FONDO.includes(r.controllo) ? 'Lavoro di fondo, non anomalie' : 'Da vedere') : 'A posto') as RigaQualita['gruppo'] }))
    .sort((a, b) => rango[a.gruppo] - rango[b.gruppo] || b.casi - a.casi || a.i - b.i).map(({ i: _i, ...r }) => r);
}

/** Quali schede stanno dietro un controllo (nulla se il controllo non è un insieme di fascicoli). */
export function qualitaFascicoli(db: Db, controllo: string, fondo?: AmbitoFondi): string[] | null {
  const c = CONTROLLI.find(x => x[0] === controllo); if (!c) return null;
  const sql = c[1].replace('SELECT COUNT(*) AS n FROM fascicoli f', 'SELECT f.id AS id FROM fascicoli f').replace('SELECT COUNT(*) AS n FROM fascicoli', 'SELECT id FROM fascicoli');
  return (db.prepare(soloFondo(sql, fondo)).all() as { id: string }[]).map(r => r.id);
}
