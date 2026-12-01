// I vocabolari che la maschera della scheda offre, la classificazione delle voci e le decisioni per fondo (R/colonne.R).
import type { Db } from './db.js';
import { regoleDelFondo } from './qualita.js';
import { registraValore, registraElimina, dimentica } from './schede.js';
import { listaLuoghi, formeLocali, profilo } from '../motore/dati.js';
import { classifica, type StatoValore } from '../motore/vocabolari.js';
import { chiaveGrafia } from '../motore/testo.js';

export type CampoVocabolario = 'reato' | 'supporto' | 'definizione' | 'tipologia_documentaria' | 'luogo';
const CAMPI: string[] = ['reato', 'supporto', 'definizione', 'tipologia_documentaria', 'luogo'];

export interface VocabolariScheda {
  tipologie: string[]; reati: { classe: string; termini: string[] }[]; luoghiRapidi: string[]; luoghi: string[]; persone: string[]; lingue: string[];
  produttori: string[]; definizioni: string[]; supporti: string[]; luoghiConservazione: string[];
}

export function vocabolariScheda(db: Db, fondoId: string | null): VocabolariScheda {
  const V = profilo.vocabolari;
  const distinti = (tabella: string, colonna: string) => fondoId ? (db.prepare(`SELECT DISTINCT x.${colonna} AS v FROM ${tabella} x JOIN fascicoli f ON f.id = x.fascicolo_id
      WHERE f.fondo_id = ? AND TRIM(COALESCE(x.${colonna}, '')) <> '' ORDER BY x.${colonna} COLLATE NOCASE LIMIT 500`).all(fondoId) as { v: string }[]).map(r => r.v) : [];
  const luoghiRapidi = fondoId ? (db.prepare(`SELECT x.luogo AS v FROM luoghi x JOIN fascicoli f ON f.id = x.fascicolo_id WHERE f.fondo_id = ? AND TRIM(x.luogo) <> ''
      GROUP BY x.luogo ORDER BY COUNT(*) DESC, x.luogo COLLATE NOCASE LIMIT 12`).all(fondoId) as { v: string }[]).map(r => r.v) : [];
  const conservazione = fondoId ? (db.prepare(`SELECT DISTINCT luogo_conservazione AS v FROM fascicoli WHERE fondo_id = ? AND TRIM(COALESCE(luogo_conservazione, '')) <> '' ORDER BY luogo_conservazione COLLATE NOCASE LIMIT 500`).all(fondoId) as { v: string }[]).map(r => r.v) : [];
  return {
    tipologie: V.tipologia_documentaria ?? [], definizioni: V.definizione ?? [], supporti: V.supporto ?? [], lingue: V.lingua ?? [],
    reati: (V.reato ?? []).map(classe => ({ classe, termini: profilo.termini_reato.filter(t => t.classe === classe).map(t => t.termine) })),
    luoghiRapidi, luoghi: distinti('luoghi', 'luogo'), persone: distinti('persone', 'persona'), produttori: distinti('produttori', 'soggetto'), luoghiConservazione: conservazione,
  };
}

/** Lo stato di ogni voce rispetto al vocabolario del campo e alle decisioni del fondo; i luoghi noti sono quelli della lista e le forme locali. */
export function classificaVoci(db: Db, fondoId: string | null, campo: CampoVocabolario, voci: string[]): { voce: string; stato: StatoValore; forma: string | null }[] {
  if (!CAMPI.includes(campo)) throw new Error(`Campo sconosciuto: ${campo}`);
  const regole = regoleDelFondo(db, fondoId);
  const noti = campo === 'luogo' ? new Set([...listaLuoghi().map(v => v.chiave), ...formeLocali().map(f => chiaveGrafia(f.locale))]) : null;
  return voci.map(voce => {
    if (noti?.has(chiaveGrafia(voce))) return { voce, stato: 'ok' as const, forma: null };
    const c = classifica(campo, voce, regole); return { voce, stato: c.stato, forma: c.forma };
  });
}

/** `ammetti` registra il valore senza forma (come `registra_valore` di R: «ammesso»); `variante` la forma giusta; `elimina` lo toglie dalle schede al prossimo controllo. */
export function decidiVocabolario(db: Db, fondoId: string, campo: string, valore: string, decisione: 'ammetti' | 'variante' | 'elimina' | 'dimentica', forma?: string): { ok: true } {
  const v = valore.trim(); if (!v) throw new Error('Scrivi il valore.');
  if (decisione === 'ammetti') registraValore(db, fondoId, campo, v, null);
  else if (decisione === 'elimina') registraElimina(db, fondoId, campo, v);
  else if (decisione === 'dimentica') dimentica(db, fondoId, campo, v);
  else {
    const f = (forma ?? '').trim(); if (!f) throw new Error('Scrivi la forma corretta.');
    if (f === v) throw new Error('La forma giusta è uguale al valore.');
    registraValore(db, fondoId, campo, v, f);
  }
  return { ok: true };
}
