// L5: i nomi di Titolo e Regesto contro le altre colonne della riga (D11, D16).
// Contratto: ogni discordanza fra le colonne è una DECISIONE (mai per voti); si scrive da soli solo la differenza di maiuscole fra le stesse lettere.
// Grammatica del titolo: «<tipo> circa|contro A, B e C [per …]», con tipo del profilo; un titolo di soli nomi è testo libero.
import { profilo } from './dati.js';
import { senzaAccenti } from './testo.js';
import { distanza } from './vocabolari.js';
import { parolaDaSistemare } from './persone.js';

const TIPI = Object.keys(profilo.titolo.tipi_titolo).sort((a, b) => b.length - a.length);
const PARTICELLE = new Set(['de', "de'", 'di', 'da', 'del', 'della', 'dello', 'delle', 'dei', 'degli', 'dal', 'dalla', 'dalle', 'dai']);
const MINUSCOLE = new Set(['don', 'donna', 'fra', 'frate', 'suor', 'suora', 'padre', 'madre', 'mastro', 'mastra', 'abate', 'clerico', 'chierico', 'detto', 'detta', 'alias', 'il', 'lo', 'la', 'e']);
const GENERI_DA_SOLI = ['Atti', 'Denuncia', 'Denunce', 'Processo', 'Processi', 'Informazioni', 'Copia', 'Atti difensivi'];

export const sembraNome = (x: string): boolean =>
  x !== '' && x.length <= 60 && !/[0-9()[\]:"]/.test(x) && (p => p.length >= 1 && p.length <= 5 && p.every(w => /^\p{L}[\p{L}'’.-]*$/u.test(w)))(x.trim().split(/\s+/));
const tipoAllInizio = (t: string): string | null => TIPI.find(x => t.toLowerCase().startsWith(`${x.toLowerCase()} `)) ?? null;
const maiuscolaParola = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/** Il nome con le maiuscole a posto («PAolo Uno» → «Paolo Uno»; il cognome in minuscolo di «Nicola tre» si alza). Ciò che è già giusto resta com'è. */
export function nomeProprio(n: string, alzaIlCognome = true): string {
  if (!n || !sembraNome(n)) return n;
  const q = n.split(' ').map(w => (parolaDaSistemare(w) ? maiuscolaParola(w.toLowerCase()) : w));
  const k = q.length, u = q[k - 1]!;
  // Il cognome in minuscolo si alza solo quando la riga conferma che è un nome (Persone): in un titolo senza persone
  // «Documenti sciolti» o «Minore conventuale» non sono nomi e restano come sono.
  if (alzaIlCognome && k === 2 && /^\p{Lu}/u.test(q[0]!) && !MINUSCOLE.has(q[0]!.toLowerCase()) && /^\p{Ll}/u.test(u) && u.length >= 2 && !PARTICELLE.has(u.toLowerCase()) && !MINUSCOLE.has(u.toLowerCase()) && !/['’]/.test(u))
    q[k - 1] = maiuscolaParola(u);
  return q.join(' ');
}

/** «Rossi, Paolo» → «Paolo Rossi»; un nome senza virgola resta com'è. */
export const estendiNome = (n: string): string => { const m = /^([^,]+),\s*([^,]+)$/.exec(n.trim()); return m ? `${m[2]!.trim()} ${m[1]!.trim()}` : n.trim(); };
export const chiaveNome = (n: string): string => senzaAccenti(n.toLowerCase()).replace(/\s+/g, ' ').trim();

export interface NomiNelTesto { tipo: string | null; connettore: string | null; nomi: string[]; inizio: number }

/** I nomi che un titolo elenca, solo con la grammatica «<tipo> circa|contro A, B e C [per …]»; con `nudo` anche un titolo di soli nomi. */
export function nomiNelTesto(testo: string, nudo = false): NomiNelTesto | null {
  if (!testo || /[\n:]/.test(testo)) return null;
  const t = testo.trim().replace(/[.;]+\s*$/, '');
  const tipo = tipoAllInizio(t);
  const dividi = (r: string) => r.split(/,\s*|\s+e\s+/).map(x => x.trim()).filter(Boolean);
  if (!tipo) {
    if (!nudo) return null;
    if (GENERI_DA_SOLI.includes(t.split(/\s/)[0]!) || GENERI_DA_SOLI.some(g => g.toLowerCase() === t.toLowerCase()) || /\b(per|diversi|ignoti|soggetti)\b/i.test(t)) return null;
    const v = dividi(t); return v.length && v.every(sembraNome) ? { tipo: null, connettore: null, nomi: v, inizio: 0 } : null;
  }
  let resto = t.slice(tipo.length + 1).trim(), scarto = tipo.length + 1;
  if (/^per\s/i.test(resto)) { const m2 = /\s(circa|contro)\s/i.exec(resto); if (!m2) return null; scarto += m2.index + 1; resto = resto.slice(m2.index + 1).trim(); }
  const m = /^\S+\s+/.exec(resto); if (!m) return null;
  const w = m[0].trim().toLowerCase();
  if (!['circa', 'contro'].includes(w) && !(w.length >= 4 && Math.min(distanza(w, 'circa'), distanza(w, 'contro')) <= 2)) return null;
  resto = resto.slice(m[0].length).replace(/\s+per\s+.*$/i, '');
  if (/\b(diversi|ignoti|soggetti)\b/i.test(resto)) return null;
  const v = dividi(resto);
  return v.length && v.every(sembraNome) ? { tipo, connettore: m[0].trim(), nomi: v, inizio: scarto } : null;
}

/** «Atti cicra X» → «Atti circa X»: solo se il titolo comincia con un tipo noto e il connettore è a due lettere da «circa»/«contro». */
export function correggiConnettore(titolo: string): string {
  const n = nomiNelTesto(titolo);
  if (!n || !n.connettore) return titolo;
  const w = n.connettore.toLowerCase();
  if (w === 'circa' || w === 'contro') return titolo;
  const giusto = distanza(w, 'circa') <= distanza(w, 'contro') ? 'circa' : 'contro';
  const i = titolo.indexOf(n.connettore, n.inizio);
  return i < 0 ? titolo : titolo.slice(0, i) + giusto + titolo.slice(i + n.connettore.length);
}

export interface EsitoConcordanza { titolo: string; proposte: string[]; cambiate: { prima: string; dopo: string }[] }

/** Il Titolo (o Regesto) contro i nomi delle Persone della riga: stesse lettere → maiuscole come nella colonna Persone; lettere diverse e vicine → decisione. */
export function concordaTitolo(titolo: string, persone: string[], nudo = true): EsitoConcordanza {
  const n = nomiNelTesto(titolo, nudo);
  const out: EsitoConcordanza = { titolo, proposte: [], cambiate: [] };
  if (!n) return out;
  const forme = persone.map(estendiNome).map(x => nomeProprio(x));
  const chiavi = forme.map(chiaveNome);
  let nuovo = titolo;
  for (const nome of n.nomi) {
    const forma = nomeProprio(nome, false), k = chiaveNome(nome);
    const i = chiavi.indexOf(k);
    if (i >= 0) {
      if (forme[i] !== nome) { nuovo = nuovo.replace(nome, forme[i]!); out.cambiate.push({ prima: nome, dopo: forme[i]! }); }
      continue;
    }
    if (forma !== nome) { nuovo = nuovo.replace(nome, forma); out.cambiate.push({ prima: nome, dopo: forma }); }
    const vicina = forme.findIndex(f => distanza(chiaveNome(f), chiaveNome(forma)) <= 2);
    // Stesse lettere a parte particella e apostrofo («de Amato» / «D'Amato»): è lo stesso nome, vale la forma della colonna Persone.
    const senzaParticelle = (t: string) => t.toLowerCase().replace(/(^|\s)(de|di|da|del|della|dello|dei|degli|dal|d)(['’]\s*|\s+)/gu, '$1').replace(/[^\p{L}]/gu, '');
    const stesso = forme.findIndex(f => senzaParticelle(f) === senzaParticelle(forma));
    if (stesso >= 0) { nuovo = nuovo.replace(forma !== nome && nuovo.includes(forma) ? forma : nome, forme[stesso]!); out.cambiate.push({ prima: nome, dopo: forme[stesso]! }); continue; }
    if (vicina >= 0) out.proposte.push(`nomi discordi: «${forma}» (titolo) ≠ «${forme[vicina]}» (persone): decidi quale vale`);
  }
  out.titolo = nuovo;
  return out;
}
