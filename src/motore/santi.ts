// «S.» sciolto in San / Santo / Santa / Sant' (D23, D26). Porta di `sciogli_santi` (R/luoghi.R).
// `ignoti`: «forma» = la grammatica decide; «lascia» = un nome ignoto al dizionario resta com'è; «persone» = nelle Persone non si scioglie mai.
import { profilo, santi } from './dati.js';

const P = profilo.abbreviazione_santo;
const minuscole = (a: string[]) => new Set(a.map(x => x.toLowerCase()));
const NON_SANTO = minuscole(P.non_santo), SANT_APOSTROFO = minuscole(P.sant_apostrofo), SANTA = minuscole(P.santa), SANTO = minuscole(P.santo);
const PRIMA_LUOGO = new Set(['convento', 'chiesa', 'monastero', 'borgo', 'castel', 'castello', 'monte', 'porta', 'ponte', 'campo', 'villa', 'colle', 'ospedale', 'basilica',
  'collegio', 'oratorio', 'compagnia', 'confraternita', 'parrocchia', 'pieve', 'abbazia', 'cattedrale', 'santuario', 'seminario', 'via', 'piazza',
  'contrada', 'strada', 'rione', 'conservatorio', 'badia', 'priorato', 'cappella', 'isola', 'porto', 'torre']);
const MASCHILI_IN_A = new Set(['luca', 'andrea', 'nicola', 'mattia', 'barnaba', 'zaccaria', 'geremia', 'cosma', 'giuda', 'saba', 'tobia', 'elia', 'isaia', 'neemia']);
const FEMMINILI_IN_E = new Set(['croce', 'pace', 'fede']);
const VOCALE = /^[aeiouàèéìòù]/, S_IMPURA = /^s[bcdfghlmnpqrstvz]/;

export const santoNoto = (parola: string): boolean => santi.has(parola.toLowerCase());

function formaSanto(abbr: string, parola: string): string | null {
  const w = parola.toLowerCase(), g = santi.get(w), a = abbr.toLowerCase();
  if (g !== undefined && !SANT_APOSTROFO.has(w) && a !== 's.ti') {
    if (VOCALE.test(w)) return `Sant'${parola}`;
    if (g === 'F') return `Santa ${parola}`;
    if (S_IMPURA.test(w)) return `Santo ${parola}`;
    return `San ${parola}`;
  }
  if (SANT_APOSTROFO.has(w)) return `Sant'${parola}`;
  if (SANTA.has(w)) return `Santa ${parola}`;
  if (SANTO.has(w)) return `Santo ${parola}`;
  if (NON_SANTO.has(w)) return null;
  if (a === 's.ti') return `Santi ${parola}`;
  if (VOCALE.test(w)) return `Sant'${parola}`;
  if (a === 's.ta' || a === 'sta.') return `Santa ${parola}`;
  if (a === 's.to' || a === 'sto.') return `Santo ${parola}`;
  if (S_IMPURA.test(w)) return `Santo ${parola}`;
  if ((w.endsWith('a') && !MASCHILI_IN_A.has(w)) || FEMMINILI_IN_E.has(w)) return `Santa ${parola}`;
  return `San ${parola}`;
}

// Dopo una parola maiuscola che non è un luogo, «S.» può essere l'iniziale di un nome («Mario S. Rossi»).
const sDopoNome = (prima: string): boolean => {
  const m = /\p{Lu}[\p{L}'’]*[ \t]+$/u.exec(prima);
  return !!m && !PRIMA_LUOGO.has(m[0].trim().toLowerCase());
};
const S_T_PRIMA_DI = P.s_t_prima_di.length ? new RegExp(`(?<![\\p{L}\\p{N}'’.])S\\.t[ \\t]+(?=(?:${P.s_t_prima_di.join('|')}))`, 'gu') : null;
const RE = /(?<![\p{L}\p{N}'’.])(S\.ta|S\.to|S\.ti|Sta\.|Sto\.|S\.)[ \t]*(\p{Lu}[\p{L}'’-]*)/gu;

export interface OpzioniSanti { guardia?: boolean; dubbi?: boolean; ignoti?: 'forma' | 'lascia' | 'persone' }

export function sciogliSanti(testo: string, { guardia = true, dubbi = false, ignoti = 'forma' }: OpzioniSanti = {}): string {
  if (!/S\.|Sta\.|Sto\./.test(testo)) return testo;
  let t = S_T_PRIMA_DI ? testo.replace(S_T_PRIMA_DI, 'S. ') : testo;
  const trovati = [...t.matchAll(RE)];
  for (const m of trovati.reverse()) {
    const inizio = m.index!, abbr = m[1]!, parola = m[2]!, prima = t.slice(0, inizio);
    if (parola.length === 1 || (parola.length <= 3 && parola === parola.toUpperCase())) continue;              // sigla: S.M, S.A.R., S.U
    if (guardia && !dubbi && sDopoNome(prima)) continue;                                                       // forse un nome con l'iniziale
    if (ignoti === 'persone') continue;
    if (ignoti === 'lascia' && /,[ \t]*$/.test(prima)) continue;                                               // «Rossi, S. Giovanni»
    const pl = parola.toLowerCase();
    if (ignoti === 'lascia' && !santoNoto(parola) && !SANT_APOSTROFO.has(pl) && !SANTA.has(pl) && !SANTO.has(pl)) continue;
    const forma = formaSanto(abbr, parola);
    if (forma !== null) t = prima + forma + t.slice(inizio + m[0].length);
  }
  return t;
}
