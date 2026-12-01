// Il Recap: quante persone, inquisiti e luoghi compaiono nell'archivio e in quante schede. Menzioni = schede diverse (un nome ripetuto nella stessa scheda conta una volta).
import type { Db } from './db.js';
import { soloFondo, grafieVicine, luoghiNoti, type AmbitoFondi } from './qualita.js';
import { chiaveGrafia, senzaAccenti } from '../motore/testo.js';

export type TipoRecap = 'inquisiti' | 'persone' | 'luoghi';
export interface VoceRecap { nome: string; menzioni: number; annoDa: number | null; annoA: number | null; inLista?: boolean }
export interface ElencoRecap { voci: VoceRecap[]; totale: number; inPiuSchede: number; inUnaSola: number; fuoriLista?: number; doppioni: number | null }
export interface SchedaNome {
  nome: string; menzioni: number; annoDa: number | null; annoA: number | null;
  decenni: { decennio: number; n: number }[]; reati: { reato: string; n: number }[]; insieme: { nome: string; n: number }[];
  schede: { id: string; busta: number | null; bustaSuffisso: string; fascicolo: number | null; fascicoloSuffisso: string; titolo: string | null; estremoRemoto: number | null }[];
  inLista?: boolean;
}

/** Tabella e espressione del nome, per ciascun tipo (la x è l'alias della tabella dei nomi). */
const DEFINIZIONE: Record<TipoRecap, { tabella: string; nome: string }> = {
  inquisiti: { tabella: 'imputati', nome: "COALESCE(NULLIF(TRIM(x.indicizzato), ''), NULLIF(TRIM(x.esteso), ''))" },
  persone: { tabella: 'persone', nome: 'x.persona' },
  luoghi: { tabella: 'luoghi', nome: 'x.luogo' },
};
const NOMI_PER_ORDINE = (a: string, b: string): number => senzaAccenti(a).localeCompare(senzaAccenti(b)) || a.localeCompare(b);
const MASSIMO_SCHEDE = 500;

export function recapElenco(db: Db, tipo: TipoRecap, ambito?: AmbitoFondi, listaPersonale?: string): ElencoRecap {
  const d = DEFINIZIONE[tipo];
  const sql = soloFondo(`SELECT ${d.nome} AS nome, COUNT(DISTINCT x.fascicolo_id) AS menzioni, MIN(f.estremo_remoto) AS annoDa, MAX(COALESCE(f.estremo_recente, f.estremo_remoto)) AS annoA
    FROM ${d.tabella} x JOIN fascicoli f ON f.id = x.fascicolo_id WHERE ${d.nome} IS NOT NULL GROUP BY ${d.nome}`, ambito);
  const righe = db.prepare(sql).all() as unknown as VoceRecap[];
  const noti = tipo === 'luoghi' ? luoghiNoti(listaPersonale) : null;
  const voci = righe.map(r => ({ nome: r.nome, menzioni: r.menzioni, annoDa: r.annoDa, annoA: r.annoA, ...(noti ? { inLista: noti.has(chiaveGrafia(r.nome)) } : {}) }))
    .sort((a, b) => NOMI_PER_ORDINE(a.nome, b.nome));
  const inPiuSchede = voci.filter(v => v.menzioni > 1).length;
  return {
    voci, totale: voci.length, inPiuSchede, inUnaSola: voci.length - inPiuSchede,
    ...(noti ? { fuoriLista: voci.filter(v => !v.inLista).length } : {}),
    doppioni: tipo === 'inquisiti' ? null : grafieVicine(db, tipo, ambito).length,
  };
}

export function recapScheda(db: Db, tipo: TipoRecap, nome: string, ambito?: AmbitoFondi, listaPersonale?: string): SchedaNome | null {
  const d = DEFINIZIONE[tipo];
  const dentro = soloFondo(`SELECT x.fascicolo_id FROM ${d.tabella} x JOIN fascicoli f ON f.id = x.fascicolo_id WHERE ${d.nome} = ?`, ambito);
  const sche = db.prepare(soloFondo(`SELECT DISTINCT f.id AS id, f.busta AS busta, f.busta_suffisso AS bustaSuffisso, f.fascicolo AS fascicolo, f.fascicolo_suffisso AS fascicoloSuffisso, f.titolo AS titolo, f.estremo_remoto AS estremoRemoto, f.estremo_recente AS recente
    FROM ${d.tabella} x JOIN fascicoli f ON f.id = x.fascicolo_id WHERE ${d.nome} = ?
    ORDER BY (f.busta IS NULL), f.busta, f.busta_suffisso, (f.fascicolo IS NULL), f.fascicolo, f.fascicolo_suffisso, f.id`, ambito)).all(nome) as unknown as
    (SchedaNome['schede'][number] & { recente: number | null })[];
  if (!sche.length) return null;
  const anni = sche.map(s => s.estremoRemoto).filter((a): a is number => a !== null);
  const annoA = sche.map(s => s.recente ?? s.estremoRemoto).filter((a): a is number => a !== null);
  const perDecennio = new Map<number, number>();
  for (const a of anni) { const k = Math.floor(a / 10) * 10; perDecennio.set(k, (perDecennio.get(k) ?? 0) + 1); }
  const reati = db.prepare(`SELECT r.reato AS reato, COUNT(DISTINCT r.fascicolo_id) AS n FROM reati r WHERE r.fascicolo_id IN (${dentro}) GROUP BY r.reato ORDER BY n DESC, r.reato`).all(nome) as unknown as SchedaNome['reati'];
  const nomeY = d.nome.replace(/x\./g, 'y.');
  const insieme = db.prepare(`SELECT ${nomeY} AS nome, COUNT(DISTINCT y.fascicolo_id) AS n FROM ${d.tabella} y WHERE y.fascicolo_id IN (${dentro}) AND ${nomeY} IS NOT NULL AND ${nomeY} <> ? GROUP BY ${nomeY} ORDER BY n DESC, ${nomeY} LIMIT 10`).all(nome, nome) as unknown as SchedaNome['insieme'];
  return {
    nome, menzioni: sche.length, annoDa: anni.length ? Math.min(...anni) : null, annoA: annoA.length ? Math.max(...annoA) : null,
    decenni: [...perDecennio].sort((a, b) => a[0] - b[0]).map(([decennio, n]) => ({ decennio, n })), reati, insieme,
    schede: sche.slice(0, MASSIMO_SCHEDE).map(({ recente: _r, ...s }) => s),
    ...(tipo === 'luoghi' ? { inLista: luoghiNoti(listaPersonale).has(chiaveGrafia(nome)) } : {}),
  };
}
