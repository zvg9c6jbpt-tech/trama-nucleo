// Le schede: elenco, lettura, salvataggio con storia, e le decisioni registrate per fondo.
// La storia scrive JSON nella colonna `prima`; le righe scritte dall'app R (oggetti R serializzati) si elencano ma non si ripristinano da qui.
import type { Db } from './db.js';
import { atomico } from './db.js';
import { normalizzaCella } from '../motore/normalizza.js';
import type { Colonna } from '../motore/colonne.js';
import { suffissoPulito } from '../motore/segnatura.js';
import { FORMA_ELIMINA } from '../motore/vocabolari.js';

export interface Scheda {
  id: string; fondoId: string | null; archivio: string; fondo: string; serie: string | null; altraSegnatura: string | null; busta: number | null; fascicolo: number | null; bustaSuffisso: string; fascicoloSuffisso: string;
  siglaBusta: string | null; siglaFascicolo: string | null;
  titolo: string | null; titoloManuale: boolean; tipoTitolo: string | null; connettore: string | null; estremoRemoto: number | null; estremoRecente: number | null; dataNd: boolean; nonConsultabile: boolean;
  definizione: string | null; supporto: string | null; tipologiaDocumentaria: string | null; luogoConservazione: string | null; luogoProduzione: string | null; note: string | null;
  regesto: string | null; regestoManuale: boolean; nonProcedimento: boolean; tortura: string; sentenza: string; torturaEsaminata: boolean; sentenzaEsaminata: boolean;
  identitaImputatoDubbia: boolean; imputatiEsaminati: boolean; reatoIgnoto: boolean; luogoIgnoto: boolean; creato: string; modificato: string;
  reati: string[]; persone: string[]; luoghi: string[]; lingue: string[]; produttori: string[];
  imputati: { esteso: string | null; indicizzato: string | null }[]; reatoTermini: Record<string, string[]>; extra: Record<string, string>;
}
export type CampoCore = 'Persone o titolo' | 'Anno' | 'Luogo' | 'Reato';
export interface RigaElenco {
  id: string; busta: number | null; fascicolo: number | null; titolo: string | null; estremoRemoto: number | null;
  reati: string[]; luoghi: string[]; completezza: 0 | 1 | 2 | 3 | 4; mancanti: CampoCore[]; posizione: number | null; bustaSuffisso: string; fascicoloSuffisso: string; nonProcedimento: boolean;
}

/** I quattro campi fondamentali (R/ricerca.R::campi_core): ignoto, non procedimento e data n.d. dicono che la fonte è stata guardata e chiudono il campo. */
export function completezza(r: { haPersone: boolean; titolo: string | null; anno: number | null; haLuoghi: boolean; haReati: boolean; dataNd: boolean; reatoIgnoto: boolean; luogoIgnoto: boolean; nonProcedimento: boolean }): { completezza: RigaElenco['completezza']; mancanti: CampoCore[] } {
  const pieni: [CampoCore, boolean][] = [['Persone o titolo', r.haPersone || !!r.titolo?.trim()], ['Anno', r.anno != null || r.dataNd],
    ['Luogo', r.haLuoghi || r.luogoIgnoto || r.nonProcedimento], ['Reato', r.haReati || r.reatoIgnoto || r.nonProcedimento]];
  return { completezza: pieni.filter(([, v]) => v).length as RigaElenco['completezza'], mancanti: pieni.filter(([, v]) => !v).map(([k]) => k) };
}

// bis, ter… in ordine latino, poi gli altri suffissi (R/crud.R::.rango_suffisso).
const RANGO = (c: string) => `CASE lower(ltrim(trim(${c}), '-– ')) WHEN '' THEN 1 WHEN 'bis' THEN 2 WHEN 'ter' THEN 3 WHEN 'quater' THEN 4 WHEN 'quinquies' THEN 5 WHEN 'sexies' THEN 6 WHEN 'septies' THEN 7 WHEN 'octies' THEN 8 WHEN 'novies' THEN 9 WHEN 'decies' THEN 10 ELSE 11 END`;

/** L'elenco in ordine di consultazione (R/ordinamento.R): busta (senza busta in fondo), suffisso, posizione (senza posizione dopo), fascicolo, suffisso. Una sola SELECT. */
export function elencoSchede(db: Db, opzioni: { fondoId?: string | string[]; cerca?: string; limite?: number } = {}): RigaElenco[] {
  const cond: string[] = [], par: (string | number)[] = [];
  const ids = ([] as string[]).concat(opzioni.fondoId ?? []);
  if (ids.length) { cond.push(`fondo_id IN (${ids.map(() => '?').join(', ')})`); par.push(...ids); }
  // «%» e «_» scritti nella ricerca sono caratteri, non jolly.
  if (opzioni.cerca?.trim()) { cond.push("(COALESCE(titolo,'') LIKE ? ESCAPE '\\' OR COALESCE(regesto,'') LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM persone p WHERE p.fascicolo_id = fascicoli.id AND p.persona LIKE ? ESCAPE '\\'))"); const q = `%${opzioni.cerca.trim().replace(/[\\%_]/g, '\\$&')}%`; par.push(q, q, q); }
  const limite = Number.isInteger(opzioni.limite) && opzioni.limite! > 0 ? opzioni.limite! : 500;
  const sql = `SELECT id, busta, fascicolo, titolo, estremo_remoto AS estremoRemoto, busta_suffisso AS bustaSuffisso, fascicolo_suffisso AS fascicoloSuffisso,
      non_procedimento AS nonProcedimento, data_nd AS dataNd, reato_ignoto AS reatoIgnoto, luogo_ignoto AS luogoIgnoto, o.posizione AS posizione,
      EXISTS (SELECT 1 FROM persone WHERE fascicolo_id = fascicoli.id) AS haPersone, EXISTS (SELECT 1 FROM luoghi WHERE fascicolo_id = fascicoli.id) AS haLuoghi,
      EXISTS (SELECT 1 FROM reati WHERE fascicolo_id = fascicoli.id) AS haReati,
      (SELECT group_concat(reato, char(31)) FROM reati WHERE fascicolo_id = fascicoli.id) AS reatiTesto, (SELECT group_concat(luogo, char(31)) FROM (SELECT luogo FROM luoghi WHERE fascicolo_id = fascicoli.id ORDER BY ordine)) AS luoghiTesto
    FROM fascicoli LEFT JOIN ordine_fascicoli o ON o.fascicolo_id = fascicoli.id ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
    ORDER BY busta IS NULL, busta, ${RANGO('busta_suffisso')}, lower(trim(busta_suffisso)), o.posizione IS NULL, o.posizione, fascicolo IS NULL, fascicolo, ${RANGO('fascicolo_suffisso')}, lower(trim(fascicolo_suffisso)), id LIMIT ${limite}`;
  return (db.prepare(sql).all(...par) as Record<string, string | number | null>[]).map(r => ({
    id: r.id as string, reati: r.reatiTesto ? (r.reatiTesto as string).split('\x1f') : [], luoghi: r.luoghiTesto ? (r.luoghiTesto as string).split('\x1f') : [], busta: r.busta as number | null, fascicolo: r.fascicolo as number | null, titolo: r.titolo as string | null, estremoRemoto: r.estremoRemoto as number | null,
    ...completezza({ haPersone: !!r.haPersone, titolo: r.titolo as string | null, anno: r.estremoRemoto as number | null, haLuoghi: !!r.haLuoghi, haReati: !!r.haReati, dataNd: r.dataNd === 1, reatoIgnoto: r.reatoIgnoto === 1, luogoIgnoto: r.luogoIgnoto === 1, nonProcedimento: r.nonProcedimento === 1 }),
    posizione: r.posizione as number | null, bustaSuffisso: (r.bustaSuffisso as string) ?? '', fascicoloSuffisso: (r.fascicoloSuffisso as string) ?? '', nonProcedimento: r.nonProcedimento === 1,
  }));
}

const figli = (db: Db, id: string, t: string, c: string, ord = 'ordine') => (db.prepare(`SELECT ${c} AS v FROM ${t} WHERE fascicolo_id = ? ORDER BY ${ord}`).all(id) as { v: string }[]).map(r => r.v);

export function leggiScheda(db: Db, id: string): Scheda | null {
  const f = db.prepare('SELECT * FROM fascicoli WHERE id = ?').get(id) as Record<string, string | number | null> | undefined;
  if (!f) return null;
  const t = (k: string) => f[k] as string | null, num = (k: string) => f[k] as number | null, b = (k: string) => f[k] === 1;
  const reatoTermini: Record<string, string[]> = {};
  for (const r of db.prepare('SELECT reato, termine FROM reato_termini WHERE fascicolo_id = ? ORDER BY reato, rowid').all(id) as { reato: string; termine: string }[]) (reatoTermini[r.reato] ??= []).push(r.termine);
  const extra: Record<string, string> = {};
  for (const r of db.prepare('SELECT campo, valore FROM campi_extra WHERE fascicolo_id = ? AND ordine = 1 ORDER BY campo').all(id) as { campo: string; valore: string | null }[]) if (r.valore != null && r.valore !== '') extra[r.campo] = r.valore;
  return {
    id, fondoId: t('fondo_id'), archivio: f.archivio as string, fondo: f.fondo as string, serie: t('serie'), altraSegnatura: t('altra_segnatura'), busta: num('busta'), fascicolo: num('fascicolo'),
    bustaSuffisso: f.busta_suffisso as string, fascicoloSuffisso: f.fascicolo_suffisso as string, siglaBusta: t('sigla_busta'), siglaFascicolo: t('sigla_fascicolo'),
    titolo: t('titolo'), titoloManuale: b('titolo_manuale'), tipoTitolo: t('tipo_titolo'), connettore: t('connettore'), estremoRemoto: num('estremo_remoto'), estremoRecente: num('estremo_recente'),
    dataNd: b('data_nd'), nonConsultabile: b('non_consultabile'), definizione: t('definizione'), supporto: t('supporto'), tipologiaDocumentaria: t('tipologia_documentaria'),
    luogoConservazione: t('luogo_conservazione'), luogoProduzione: t('luogo_produzione'), note: t('note'), regesto: t('regesto'), regestoManuale: b('regesto_manuale'), nonProcedimento: b('non_procedimento'),
    tortura: t('tortura') ?? 'n.d.', sentenza: t('sentenza') ?? 'n.d.', torturaEsaminata: b('tortura_esaminata'), sentenzaEsaminata: b('sentenza_esaminata'),
    identitaImputatoDubbia: b('identita_imputato_dubbia'), imputatiEsaminati: b('imputati_esaminati'), reatoIgnoto: b('reato_ignoto'), luogoIgnoto: b('luogo_ignoto'),
    creato: f.creato as string, modificato: f.modificato as string,
    reati: figli(db, id, 'reati', 'reato'), persone: figli(db, id, 'persone', 'persona'), luoghi: figli(db, id, 'luoghi', 'luogo'), lingue: figli(db, id, 'lingue', 'lingua'), produttori: figli(db, id, 'produttori', 'soggetto'),
    imputati: db.prepare('SELECT esteso, indicizzato FROM imputati WHERE fascicolo_id = ? ORDER BY ordine').all(id) as { esteso: string | null; indicizzato: string | null }[],
    reatoTermini, extra,
  };
}

/** I campi che si possono scrivere. Restano fuori `imputati`, `tipoTitolo`, `connettore`, `identitaImputatoDubbia`, `imputatiEsaminati` (conservati intatti) e `archivio`/`fondo` (cambiare identità è un'altra cosa). */
export type ModificaScheda = Partial<Pick<Scheda, 'titolo' | 'estremoRemoto' | 'estremoRecente' | 'definizione' | 'supporto' | 'tipologiaDocumentaria' | 'luogoConservazione' | 'luogoProduzione' | 'note' | 'regesto' | 'nonProcedimento' | 'reati' | 'persone' | 'luoghi' | 'lingue' | 'produttori'
  | 'altraSegnatura' | 'siglaBusta' | 'siglaFascicolo' | 'serie' | 'busta' | 'fascicolo' | 'bustaSuffisso' | 'fascicoloSuffisso' | 'titoloManuale' | 'regestoManuale' | 'dataNd' | 'nonConsultabile' | 'tortura' | 'sentenza' | 'torturaEsaminata' | 'sentenzaEsaminata' | 'reatoIgnoto' | 'luogoIgnoto' | 'reatoTermini' | 'extra'>>;
const COLONNA_DB: Record<string, string> = { titolo: 'titolo', estremoRemoto: 'estremo_remoto', estremoRecente: 'estremo_recente', definizione: 'definizione', supporto: 'supporto', tipologiaDocumentaria: 'tipologia_documentaria',
  luogoConservazione: 'luogo_conservazione', luogoProduzione: 'luogo_produzione', note: 'note', regesto: 'regesto', nonProcedimento: 'non_procedimento',
  altraSegnatura: 'altra_segnatura', siglaBusta: 'sigla_busta', siglaFascicolo: 'sigla_fascicolo', serie: 'serie', busta: 'busta', fascicolo: 'fascicolo', bustaSuffisso: 'busta_suffisso', fascicoloSuffisso: 'fascicolo_suffisso',
  titoloManuale: 'titolo_manuale', regestoManuale: 'regesto_manuale', dataNd: 'data_nd', nonConsultabile: 'non_consultabile', tortura: 'tortura', sentenza: 'sentenza',
  torturaEsaminata: 'tortura_esaminata', sentenzaEsaminata: 'sentenza_esaminata', reatoIgnoto: 'reato_ignoto', luogoIgnoto: 'luogo_ignoto' };
const BOOLEANI = ['nonProcedimento', 'titoloManuale', 'regestoManuale', 'dataNd', 'nonConsultabile', 'torturaEsaminata', 'sentenzaEsaminata', 'reatoIgnoto', 'luogoIgnoto'];
const SUFFISSI = ['bustaSuffisso', 'fascicoloSuffisso'];                   // colonne NOT NULL: «niente» è la stringa vuota
const STATI_ESAME = ['n.d.', 'sì', 'no'];
const FIGLI: Record<string, [string, string, boolean]> = { reati: ['reati', 'reato', true], persone: ['persone', 'persona', true], luoghi: ['luoghi', 'luogo', false], lingue: ['lingue', 'lingua', true], produttori: ['produttori', 'soggetto', true] };
export const NOMI_CAMPO: Record<string, string> = { titolo: 'Titolo', estremoRemoto: 'Estremo remoto', estremoRecente: 'Estremo recente', tipologiaDocumentaria: 'Tipologia documentaria', luogoConservazione: 'Luogo di conservazione',
  luogoProduzione: 'Luogo di produzione', regesto: 'Regesto', reati: 'Soggettario', persone: 'Persone citate', luoghi: 'Luoghi citati', lingue: 'Lingua', produttori: 'Soggetto produttore', note: 'Note libere', definizione: 'Definizione', supporto: 'Supporto', nonProcedimento: 'Opzioni della scheda',
  altraSegnatura: 'Altra segnatura', siglaBusta: 'Sigla della busta', siglaFascicolo: 'Sigla del fascicolo', serie: 'Serie', busta: 'Busta', fascicolo: 'Fascicolo', bustaSuffisso: 'Suffisso della busta', fascicoloSuffisso: 'Suffisso del fascicolo',
  titoloManuale: 'Titolo a mano', regestoManuale: 'Regesto a mano', dataNd: 'Estremo remoto: n.d.', nonConsultabile: 'Non consultabile', tortura: 'Tortura', sentenza: 'Sentenza', torturaEsaminata: 'Tortura esaminata', sentenzaEsaminata: 'Sentenza esaminata',
  reatoIgnoto: 'Reato ignoto', luogoIgnoto: 'Luogo ignoto', reatoTermini: 'Termini del soggettario', extra: 'Altri campi' };

const voci = (v: string[]) => [...new Set(v.map(x => x.trim()).filter(Boolean))];
const canonico = (o: Record<string, string[]>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v.length).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Salva le modifiche: se qualcosa cambia, la scheda di prima entra nella storia. Ritorna i campi cambiati. */
export const salvaScheda = (db: Db, id: string, m: ModificaScheda): string[] => scrivi(db, id, m, false);
/** Come `salvaScheda` ma per una scheda appena inserita (creazione): niente voce di storia e `modificato` resta uguale a `creato`. */
export const scriviSchedaNuova = (db: Db, id: string, m: ModificaScheda): string[] => scrivi(db, id, m, true);

function scrivi(db: Db, id: string, m: ModificaScheda, nuova: boolean): string[] {
  const prima = leggiScheda(db, id); if (!prima) throw new Error('Scheda inesistente');
  const mm = m as Record<string, unknown>;
  // Solo i campi della scheda: un nome inventato si rifiuta (e non arriva mai al SQL).
  for (const k of Object.keys(m)) if (!Object.hasOwn(COLONNA_DB, k) && !Object.hasOwn(FIGLI, k) && k !== 'reatoTermini' && k !== 'extra') throw new Error(`Campo sconosciuto: ${k}`);
  // Le liste sono elenchi di testi; vuoti, spazi e ripetizioni non contano. Un testo vuoto è «niente».
  for (const k of Object.keys(FIGLI)) if (k in m) {
    const v = mm[k];
    if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw new Error(`${NOMI_CAMPO[k]}: serve un elenco di voci`);
    mm[k] = voci(v as string[]);
  }
  for (const k of Object.keys(COLONNA_DB)) if (k in m) {
    const v = mm[k];
    if (typeof v === 'string' && !v.trim()) mm[k] = SUFFISSI.includes(k) ? '' : null;
    else if (typeof v === 'string' && !BOOLEANI.includes(k)) mm[k] = v.trim();
    if (SUFFISSI.includes(k)) mm[k] = suffissoPulito(mm[k] as string | null);
    if (BOOLEANI.includes(k) && typeof mm[k] !== 'boolean') throw new Error(`${NOMI_CAMPO[k]}: serve sì o no`);
    if (k === 'tortura' || k === 'sentenza') { if (mm[k] == null) mm[k] = 'n.d.'; if (!STATI_ESAME.includes(mm[k] as string)) throw new Error(`${NOMI_CAMPO[k]}: valore non ammesso`); }
  }
  // Un anno o un numero scritto male non si salva come vuoto: si rifiuta e si dice quale.
  for (const k of ['estremoRemoto', 'estremoRecente'] as const)
    if (k in m && m[k] != null && !(Number.isInteger(m[k]) && (m[k] as number) > 0)) throw new Error(`${NOMI_CAMPO[k]}: non è un anno`);
  for (const k of ['busta', 'fascicolo'] as const)
    if (k in m && m[k] != null && !(Number.isInteger(m[k]) && (m[k] as number) > 0)) throw new Error(`${NOMI_CAMPO[k]}: non è un numero`);
  if ('reatoTermini' in m) {
    const t = m.reatoTermini;
    if (t === null || typeof t !== 'object' || Array.isArray(t) || Object.values(t).some(v => !Array.isArray(v) || v.some(x => typeof x !== 'string'))) throw new Error(`${NOMI_CAMPO.reatoTermini}: serve un elenco di voci per reato`);
    mm.reatoTermini = canonico(Object.fromEntries(Object.entries(t).map(([r, v]) => [r, voci(v)])));
  }
  if ('extra' in m) {
    const e = m.extra;
    if (e === null || typeof e !== 'object' || Array.isArray(e) || Object.values(e).some(v => typeof v !== 'string')) throw new Error(`${NOMI_CAMPO.extra}: serve un testo per campo`);
    // Le chiavi date si aggiungono o si cambiano; un testo vuoto toglie la riga; le altre restano com'erano.
    const unito = { ...prima.extra, ...Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v.trim()])) };
    mm.extra = Object.fromEntries(Object.entries(unito).filter(([, v]) => v !== '').sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  const remoto = 'estremoRemoto' in m ? m.estremoRemoto : prima.estremoRemoto, recente = 'estremoRecente' in m ? m.estremoRecente : prima.estremoRecente;
  if (remoto != null && recente != null && remoto > recente) throw new Error('Estremo remoto: viene dopo l\'estremo recente');
  // «Ignoto» cade quando il dato c'è, e «non è un procedimento» li esclude entrambi (R/crud.R::.normalizza_flag_fonte).
  const eff = <K extends keyof Scheda>(k: K): Scheda[K] => (k in m ? mm[k] : prima[k]) as Scheda[K];
  const ignoto = { reatoIgnoto: eff('reatoIgnoto') && !eff('reati').length && !eff('nonProcedimento'), luogoIgnoto: eff('luogoIgnoto') && !eff('luoghi').length && !eff('nonProcedimento') };
  for (const k of ['reatoIgnoto', 'luogoIgnoto'] as const) if (k in m) mm[k] = ignoto[k];
  const uguale = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const cambiati = (Object.keys(m) as (keyof ModificaScheda)[]).filter(k => !uguale(m[k], k === 'reatoTermini' ? canonico(prima.reatoTermini) : prima[k]));
  if (!cambiati.length) return [];
  return atomico(db, () => {
    // `modificato` cresce sempre: due salvataggi nello stesso secondo si distinguono comunque (serve al controllo di concorrenza).
    let adesso = new Date().toISOString().slice(0, 19);
    const dopoPrima = Date.parse(`${prima.modificato}Z`) + 1000;
    if (adesso <= prima.modificato && Number.isFinite(dopoPrima)) adesso = new Date(dopoPrima).toISOString().slice(0, 19);
    if (!nuova) db.prepare('INSERT INTO storia_fascicoli (fascicolo_id, quando, campi, prima) VALUES (?, ?, ?, ?)').run(id, adesso, cambiati.map(k => NOMI_CAMPO[k] ?? k).join(' · '), JSON.stringify(prima));
    // Le colonne della scheda in un solo UPDATE: la segnatura (busta, fascicolo, suffissi) non passa da stati intermedi che l'indice unico rifiuterebbe.
    const colonne = cambiati.filter(k => k in COLONNA_DB);
    if (colonne.length) db.prepare(`UPDATE fascicoli SET ${colonne.map(k => `${COLONNA_DB[k]} = ?`).join(', ')} WHERE id = ?`)
      .run(...colonne.map(k => { const v = m[k]; return typeof v === 'boolean' ? Number(v) : (v as string | number | null) ?? null; }), id);
    scriviFiglie(db, id, Object.fromEntries(cambiati.filter(k => !(k in COLONNA_DB)).map(k => [k, m[k]])) as ModificaScheda, prima.extra);
    for (const k of ['reatoIgnoto', 'luogoIgnoto'] as const) if (!ignoto[k] && prima[k] && !cambiati.includes(k)) db.prepare(`UPDATE fascicoli SET ${COLONNA_DB[k]} = 0 WHERE id = ?`).run(id);
    if (!nuova) db.prepare('UPDATE fascicoli SET modificato = ? WHERE id = ?').run(adesso, id);
    db.prepare('DELETE FROM storia_fascicoli WHERE fascicolo_id = ? AND id NOT IN (SELECT id FROM storia_fascicoli WHERE fascicolo_id = ? ORDER BY id DESC LIMIT 20)').run(id, id);
    return cambiati.map(k => NOMI_CAMPO[k] ?? k);
  });
}

/** Scrive le tabelle figlie dei campi dati (elenchi, termini del soggettario, altri campi) e toglie i termini e i luoghi legati a un reato che la scheda non ha più. */
export function scriviFiglie(db: Db, id: string, m: ModificaScheda, extraPrima: Record<string, string> = {}): void {
  for (const k of Object.keys(m) as (keyof ModificaScheda)[]) {
    if (k in FIGLI) {
      const [t, c, conOrdine] = FIGLI[k]!; const elenco = m[k] as string[];
      db.prepare(`DELETE FROM ${t} WHERE fascicolo_id = ?`).run(id);
      const ins = db.prepare(conOrdine ? `INSERT INTO ${t} (fascicolo_id, ${c}, ordine) VALUES (?, ?, ?)` : `INSERT INTO ${t} (fascicolo_id, ordine, ${c}) VALUES (?, ?, ?)`);
      elenco.forEach((v, i) => (conOrdine ? ins.run(id, v, i + 1) : ins.run(id, i + 1, v)));
    } else if (k === 'reatoTermini') {
      db.prepare('DELETE FROM reato_termini WHERE fascicolo_id = ?').run(id);
      const ins = db.prepare('INSERT INTO reato_termini (fascicolo_id, reato, termine) VALUES (?, ?, ?)');
      for (const [reato, termini] of Object.entries(m.reatoTermini!)) for (const termine of termini) ins.run(id, reato, termine);
    } else if (k === 'extra') {
      const nuovo = m.extra!;
      // Solo le chiavi cambiate, e solo la riga con ordine 1: le altre righe di un campo importato restano com'erano.
      for (const campo of new Set([...Object.keys(extraPrima), ...Object.keys(nuovo)])) {
        if ((extraPrima[campo] ?? '') === (nuovo[campo] ?? '')) continue;
        db.prepare('DELETE FROM campi_extra WHERE fascicolo_id = ? AND campo = ? AND ordine = 1').run(id, campo);
        if (Object.hasOwn(nuovo, campo)) db.prepare('INSERT INTO campi_extra (fascicolo_id, campo, ordine, valore) VALUES (?, ?, 1, ?)').run(id, campo, nuovo[campo]!);
      }
    }
  }
  if ('reati' in m || 'reatoTermini' in m) db.prepare('DELETE FROM reato_termini WHERE fascicolo_id = ? AND reato NOT IN (SELECT reato FROM reati WHERE fascicolo_id = ?)').run(id, id);
  if ('reati' in m) db.prepare('DELETE FROM reato_luoghi WHERE fascicolo_id = ? AND reato NOT IN (SELECT reato FROM reati WHERE fascicolo_id = ?)').run(id, id);
}

/** La scheda normalizzata come il foglio: stessi controlli del motore su un valore scritto a mano. */
export const controllaValore = (colonna: Colonna, valore: string) => normalizzaCella(colonna, valore);

// ── decisioni registrate per fondo ────────────────────────────────
export function registraValore(db: Db, fondoId: string, campo: string, valore: string, forma: string | null): void {
  db.prepare('INSERT OR REPLACE INTO vocabolario_fondo (fondo_id, campo, valore, forma, creato) VALUES (?, ?, ?, ?, ?)').run(fondoId, campo, valore, forma, new Date().toISOString().slice(0, 19));
}
export const registraElimina = (db: Db, fondoId: string, campo: string, valore: string) => registraValore(db, fondoId, campo, valore, FORMA_ELIMINA);
export const dimentica = (db: Db, fondoId: string, campo: string, valore: string) => db.prepare('DELETE FROM vocabolario_fondo WHERE fondo_id = ? AND campo = ? AND valore = ?').run(fondoId, campo, valore);
