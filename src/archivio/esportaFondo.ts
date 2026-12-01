// Esportare un fondo: le sue schede nel modello a 28 colonne, in Excel o csv. Lo stesso foglio che si importa.
import { writeFileSync } from 'node:fs';
import { COLONNE } from '../motore/colonne.js';
import { componiSegnatura } from '../motore/segnatura.js';
import { scriviFoglio, type Riga } from '../foglio/foglio.js';
import type { Db } from './db.js';
import { elencoSchede, leggiScheda, type Scheda } from './schede.js';

// Le colonne che hanno una casa nella scheda; le altre tornano da `campi_extra`, com'erano nel foglio.
const NELLA_SCHEDA = new Set<string>(['Segnatura', 'Altra segnatura', 'Titolo', 'Estremo remoto', 'Estremo recente', 'definizione.tipologia', 'Supporto (materiale)', 'Tipologia documentaria',
  'Luogo di conservazione', 'Luogo di produzione (data topica)', 'Note libere', 'Regesto o descrizione sintetica', 'Soggettario', 'Persone citate o indicizzate', 'Soggetto produttore', 'Lingua', 'Luoghi citati o indicizzati']);

const data = (s: Scheda, col: 'Estremo remoto' | 'Estremo recente'): string => {
  const precisa = s.extra[`${col} data precisa`] ?? s.extra[`${col} non risolto`];
  if (precisa) return precisa;
  if (col === 'Estremo remoto' && s.dataNd) return 'n.d.';
  const n = col === 'Estremo remoto' ? s.estremoRemoto : s.estremoRecente;
  return n === null ? '' : String(n);
};

function rigaDi(s: Scheda): Riga {
  const formato = /Diocesano di Napoli/.test(s.archivio) ? 'ASDNa' : 'ASMo';
  const r: Riga = Object.fromEntries(COLONNE.map(c => [c, s.extra[c] ?? ''])) as Riga;
  Object.assign(r, {
    Segnatura: componiSegnatura({ archivio: s.archivio, fondo: s.fondo, serie: s.serie, busta: s.busta, bustaSuffisso: s.bustaSuffisso, fascicolo: s.fascicolo, fascicoloSuffisso: s.fascicoloSuffisso, siglaBusta: s.siglaBusta, siglaFascicolo: s.siglaFascicolo, nonLetto: [], illeggibile: [] }, formato),
    'Altra segnatura': s.altraSegnatura ?? '', Titolo: s.titolo ?? '', 'Estremo remoto': data(s, 'Estremo remoto'), 'Estremo recente': data(s, 'Estremo recente'),
    'definizione.tipologia': s.definizione ?? '', 'Supporto (materiale)': s.supporto ?? '', 'Tipologia documentaria': s.tipologiaDocumentaria ?? '',
    'Regesto o descrizione sintetica': s.regesto ?? '', 'Persone citate o indicizzate': s.persone.join('|'), 'Luogo di conservazione': s.luogoConservazione ?? '',
    'Luogo di produzione (data topica)': s.luogoProduzione ?? '', 'Luoghi citati o indicizzati': s.luoghi.join('|'), 'Soggetto produttore': s.produttori.join('|'),
    Soggettario: s.reati.join('|'), 'Note libere': s.note ?? '', Lingua: s.lingue.join('; '),
  });
  for (const c of COLONNE) if (!NELLA_SCHEDA.has(c) && !r[c]) r[c] = s.extra[c] ?? '';
  return r;
}

export function righeDelFondo(db: Db, fondoId: string): Riga[] {
  if (!db.prepare('SELECT 1 FROM fondi WHERE id = ?').get(fondoId)) throw new Error('Il fondo non esiste più: scegline un altro dal pannello.');
  return elencoSchede(db, { fondoId, limite: 1_000_000 }).map(e => rigaDi(leggiScheda(db, e.id)!));
}

const cella = (v: string): string => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export async function esportaFondo(db: Db, fondoId: string, formato: 'xlsx' | 'csv', percorso: string): Promise<number> {
  const righe = righeDelFondo(db, fondoId);
  if (!righe.length) throw new Error('Il fondo non ha schede da esportare.');
  if (formato === 'csv') writeFileSync(percorso, '﻿' + [COLONNE.map(cella).join(','), ...righe.map(r => COLONNE.map(c => cella(r[c] ?? '')).join(','))].join('\r\n') + '\r\n', 'utf8');
  else await scriviFoglio(percorso, righe.map((riga, i) => ({ numero: i + 2, riga, modifiche: [], proposte: [] })));
  return righe.length;
}
