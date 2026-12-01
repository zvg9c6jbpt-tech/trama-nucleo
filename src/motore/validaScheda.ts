// Le validazioni di una scheda al salvataggio: porta di `R/salvataggio_server.R` e `R/crud.R::controllo_collocazione`. Pure, nessun accesso al database.
import { profilo } from './dati.js';

export interface DatiValidazione {
  nuova: boolean; busta: number | null; fascicolo: number | null; estremoRemoto: number | null; estremoRecente: number | null;
  dataNd: boolean; produttori: string[]; extra: Record<string, string>;
}
export const EXTRA_DATA_PRECISA = { remoto: 'Estremo remoto (data precisa)', recente: 'Estremo recente (data precisa)' } as const;

/** Le stesse date come le scrive l'importazione («Estremo remoto data precisa»): si leggono, non si riscrivono. */
export const EXTRA_DATA_PRECISA_IMPORT = { remoto: 'Estremo remoto data precisa', recente: 'Estremo recente data precisa' } as const;

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const p2 = (n: number) => String(n).padStart(2, '0');

/** Data intera della Guida al Tab («aaaa-mm-gg», «mese aaaa», «aaaa-mm»): anno e forma canonica, o null (`.data_precisa`). */
export function dataPrecisa(testo: string | null): { anno: number; mese: number; giorno: number | null; canonica: string } | null {
  const v = (testo ?? '').trim(); if (!v) return null;
  let m = /^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})$/.exec(v);
  if (m) {
    const a = +m[1]!, me = +m[2]!, g = +m[3]!;
    if (me < 1 || me > 12 || g < 1) return null;
    const bisestile = (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
    if (g > [31, bisestile ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][me - 1]!) return null;
    return { anno: a, mese: me, giorno: g, canonica: `${m[1]}-${p2(me)}-${p2(g)}` };
  }
  m = /^([0-9]{4})-([0-9]{1,2})$/.exec(v);
  if (m) { const me = +m[2]!; return me < 1 || me > 12 ? null : { anno: +m[1]!, mese: me, giorno: null, canonica: `${MESI[me - 1]} ${m[1]}` }; }
  m = /^(\p{L}+)\s+([0-9]{4})$/u.exec(v);
  if (m) { const i = MESI.indexOf(m[1]!.toLowerCase()); return i < 0 ? null : { anno: +m[2]!, mese: i + 1, giorno: null, canonica: `${MESI[i]} ${m[2]}` }; }
  return null;
}

/** L'anno se i due estremi sono la stessa data (stessi anni e, se ci sono, stesse date precise), altrimenti null (`estremi_uguali`). */
export function estremiUguali(remoto: number | null, recente: number | null, extra: Record<string, string> = {}): number | null {
  if (remoto == null || recente == null || remoto !== recente) return null;
  const data = (k: 'remoto' | 'recente') => (extra[EXTRA_DATA_PRECISA[k]] ?? extra[EXTRA_DATA_PRECISA_IMPORT[k]] ?? '').trim();
  if (data('remoto') !== data('recente')) return null;
  return remoto;
}

const Z = ' Nulla è stato scritto.';
/** Gli errori impediscono di salvare (il primo è il più importante); gli avvisi no. `extra` torna con le date precise in forma canonica. */
export function validaScheda(d: DatiValidazione): { errori: string[]; avvisi: string[]; extra: Record<string, string> } {
  const errori: string[] = [], avvisi: string[] = [];
  const extra = { ...d.extra };
  const manca = (n: number | null) => n == null || !(n >= 1);
  if (d.nuova && (manca(d.busta) || manca(d.fascicolo))) errori.push('Busta e fascicolo sono obbligatori per una scheda nuova.');
  else {
    if (manca(d.busta)) avvisi.push('Questa scheda non ha busta, come nel foglio di origine: salvata così.');
    if (manca(d.fascicolo)) avvisi.push('Questa scheda non ha numero di fascicolo, come nel foglio di origine: salvata così.');
  }
  if (d.nuova && !d.produttori.some(p => p.trim() !== ''))
    errori.push('Indica il soggetto produttore (un ente, per esempio «Inquisizione di Napoli»): la prima scheda di un fondo lo fissa per le successive.');
  const conData = d.estremoRemoto != null || d.estremoRecente != null;
  if (d.estremoRemoto == null && !d.dataNd)
    errori.push(conData ? 'Manca l\'estremo remoto: c\'è solo il recente. Inseriscilo (anche uguale al recente).'
      : 'Manca la data: inserisci l\'estremo remoto, oppure spunta «n.d.» se la fonte non la dà.' + Z);
  if (conData && d.dataNd) errori.push('Data inserita e «n.d.» spuntato insieme: togli uno dei due.' + Z);
  // Giorno e mese facoltativi: devono essere una data valida con l'anno del campo; si salvano in forma canonica.
  for (const [campo, nome, anno] of [['estremo remoto', EXTRA_DATA_PRECISA.remoto, d.estremoRemoto], ['estremo recente', EXTRA_DATA_PRECISA.recente, d.estremoRecente]] as const) {
    const testo = (extra[nome] ?? '').trim();
    if (!testo) { delete extra[nome]; continue; }
    const dp = dataPrecisa(testo);
    if (!dp) { errori.push(`«${testo}» non è una data: scrivi «aaaa-mm-gg» (1644-03-29) o «mese aaaa» (marzo 1644).` + Z); continue; }
    if (anno == null || dp.anno !== anno) { errori.push(`La data «${testo}» è del ${dp.anno}, ma l'${campo} è ${anno ?? 'vuoto'}: devono coincidere.` + Z); continue; }
    extra[nome] = dp.canonica;
  }
  const [min, max] = profilo.anni_ammessi;
  const fuori = [d.estremoRemoto, d.estremoRecente].find(n => n != null && (n < min || n > max));
  if (fuori != null) errori.push(`L'anno ${fuori} è fuori dall'intervallo ${min}–${max}: correggilo.` + Z);
  if (d.estremoRemoto != null && d.estremoRecente != null && d.estremoRecente < d.estremoRemoto)
    errori.push(`L'estremo recente (${d.estremoRecente}) viene prima del remoto (${d.estremoRemoto}): correggi le date.` + Z);
  return { errori, avvisi, extra };
}
