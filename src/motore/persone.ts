// Nomi di persona (Persone citate): le correzioni di maiuscole sono PROPOSTE, mai automatiche (corpus d'oro, casi 98-102; D11, D29).
export const PARTICELLE = new Set(['de', "de'", 'di', 'da', 'del', 'della', 'dello', 'delle', 'dei', 'degli', 'dal', 'dalla', 'dalle', 'dai']);
export const MINUSCOLE = new Set(['don', 'donna', 'fra', 'frate', 'suor', 'suora', 'padre', 'madre', 'mastro', 'mastra', 'abate', 'clerico', 'chierico', 'detto', 'detta', 'alias', 'il', 'lo', 'la', 'e']);
const NUMERALE = /^(?:[IVXLC]+|\d+)$/;

/** Una parola è «sbagliata di maiuscole» se è tutta maiuscola o ha una maiuscola dopo la prima lettera. Con l'apostrofo il cognome è uno solo. */
export function parolaDaSistemare(w: string): boolean {
  if (/['’]/.test(w)) return false;
  if (PARTICELLE.has(w.toLowerCase()) || MINUSCOLE.has(w.toLowerCase())) return false;
  const l = w.replace(/[^\p{L}]/gu, '');
  if (l.length < 2) return false;
  if (/^\p{Ll}\p{L}*\p{Lu}/u.test(w)) return true;       // «vIola»
  if (/^\p{Ll}/u.test(w)) return false;                  // «capitano»: può essere vera
  if (l.length >= 3 && l === l.toUpperCase()) return true;
  return /^.\p{L}*\p{Lu}/u.test(w);
}

const primaVirgola = (v: string): number => { let p = 0; for (let i = 0; i < v.length; i++) { const c = v[i]; if (c === '(') p++; else if (c === ')' && p > 0) p--; else if (c === ',' && p === 0) return i; } return -1; };

/** Le proposte su UN nome di persona («Cognome, Nome»). Vuoto = niente da dire. */
export function proposteNome(nome: string): string[] {
  const v = nome.trim(); if (!v) return [];
  const out: string[] = [];
  if (/^[?\-]+$/.test(v)) return ['senza cognome: non è un nome'];
  const k = primaVirgola(v);
  if (k < 0) {
    const parole = v.split(/\s+/);
    const ultima = parole[parole.length - 1]!.toLowerCase();
    if (parole.length >= 2 && (PARTICELLE.has(ultima) || NUMERALE.test(parole[parole.length - 1]!)))
      out.push(`«${v}» non ha la virgola e il cognome non è certo (particella in fondo o numerale): scrivi «Cognome, Nome» oppure lascia com'è`);
  } else {
    const cognome = v.slice(0, k).trim(), resto = v.slice(k + 1).trim();
    const ultima = resto.split(/\s+/).pop()!.toLowerCase();
    void ultima;   // «Cotognac, Michele di» è la forma normale dei nomi con particella: nessun dubbio
    if (cognome && !/\p{Lu}/u.test(cognome)) out.push(`«${v}»: il cognome è tutto minuscolo`);
    const lettere = resto.replace(/[^\p{L}]/gu, '');
    if (lettere.length >= 3 && lettere === lettere.toUpperCase()) out.push(`«${v}»: il nome è tutto maiuscolo`);
  }
  if (!out.length && v.split(/[\s,()]+/).some(parolaDaSistemare)) out.push(`«${v}»: una parola ha le maiuscole in mezzo`);
  return out;
}
