// Segnatura (L0): «Archivio, Fondo, [Serie,] b. N, fasc. M». Porta di `.scomponi_segnatura`, `.segnatura_forma`, `segnatura_non_ammessa` (R/compose.R).
// Una segnatura con un numero illeggibile («b. 12A») o la forma sbagliata («;» al posto di «, ») non entra: si respinge, il testo non si perde.
const SUFFISSO = String.raw`(\s*-\s*[0-9]+|\s*-?\s*(?:bis|ter|quater|quinquies|sexies|septies|octies|novies|decies)\.?)?`;
const suffissoCanonico = (s: string | undefined): string => {
  if (!s || !s.trim()) return '';
  const m = /^\s*-?\s*(bis|ter|quater|quinquies|sexies|septies|octies|novies|decies)\.?\s*$/i.exec(s);
  return m ? `-${m[1]!.toLowerCase()}` : s;
};
/** Il suffisso scritto a mano, nella forma dell'importazione: «bis», « Bis. » e «-bis» sono la stessa cosa. */
export const suffissoPulito = (s: string | null | undefined): string => suffissoCanonico((s ?? '').trim());
const sigla = (x: string | null | undefined, predefinita: string): string => {
  const s = !x || !x.trim() ? predefinita : x.trim().toLowerCase();
  return s.endsWith('.') ? s : `${s}.`;
};

export interface Segnatura {
  archivio: string | null; fondo: string | null; serie: string | null;
  busta: number | null; bustaSuffisso: string; fascicolo: number | null; fascicoloSuffisso: string;
  siglaBusta: string | null; siglaFascicolo: string | null; nonLetto: string[]; illeggibile: string[];
}

export function scomponiSegnatura(testo: string): Segnatura {
  const r: Segnatura = { archivio: null, fondo: null, serie: null, busta: null, bustaSuffisso: '', fascicolo: null, fascicoloSuffisso: '', siglaBusta: null, siglaFascicolo: null, nonLetto: [], illeggibile: [] };
  if (!testo.trim()) return r;
  const pezzi = testo.split(',').map(p => p.trim()).filter(Boolean);
  let resto: string[] = []; const restoPos: number[] = []; const unita: { sigla: string; n: number; suffisso: string; pos: number }[] = [];
  let posB: number | null = null, posF: number | null = null;
  pezzi.forEach((p, k) => {
    let m: RegExpExecArray | null;
    if ((m = new RegExp(String.raw`^b(?:usta)?\.?\s*([0-9]+)${SUFFISSO}$`, 'i').exec(p))) { r.busta = Number(m[1]); r.bustaSuffisso = suffissoCanonico(m[2]); posB = k; }
    else if ((m = /^f(?:asc)?\.?\s*([0-9]+)(.*)$/i.exec(p))) { r.fascicolo = Number(m[1]); r.fascicoloSuffisso = suffissoCanonico(m[2]); posF = k; }
    else if ((m = new RegExp(String.raw`^(\p{L}{1,6}\.)\s*([0-9]+)${SUFFISSO}$`, 'iu').exec(p))) unita.push({ sigla: sigla(m[1], 'b.'), n: Number(m[2]), suffisso: suffissoCanonico(m[3]), pos: k });
    else { resto.push(p); restoPos.push(k); }
  });
  const fuori: string[] = [], illeggibile: string[] = [];
  for (const u of unita) {
    if (r.busta === null) { r.busta = u.n; r.siglaBusta = u.sigla; r.bustaSuffisso = u.suffisso; posB = u.pos; }
    else if (r.fascicolo === null) { r.fascicolo = u.n; r.siglaFascicolo = u.sigla; r.fascicoloSuffisso = u.suffisso; posF = u.pos; }
    else fuori.push(`${u.sigla} ${u.n}${u.suffisso}`);
  }
  // Un pezzo senza numeri fra busta e fascicolo qualifica la busta («m.1, inv., f.2»)
  if (posB !== null && resto.length) {
    const tra = resto.map((p, i) => restoPos[i]! > posB! && (posF === null || restoPos[i]! < posF) && p.length <= 30 && !/[0-9]/.test(p));
    if (tra.some(Boolean)) { r.bustaSuffisso += resto.filter((_p, i) => tra[i]).map(p => `, ${p}`).join(''); resto = resto.filter((_p, i) => !tra[i]); }
  }
  const strano = (p: string) => /^\p{L}{1,6}(\.\s*|\s+)[0-9IVXLC]+[\p{L}\p{N}-]*$/u.test(p);
  fuori.push(...resto.filter(strano));
  if (r.busta === null || r.fascicolo === null) illeggibile.push(...resto.filter(strano));
  resto = resto.filter(p => !strano(p));
  if (resto.length > 3) { fuori.push(...resto.slice(3)); resto = resto.slice(0, 3); }
  r.archivio = resto[0] ?? null; r.fondo = resto[1] ?? null; r.serie = resto[2] ?? null;
  r.nonLetto = [...new Set(fuori)]; r.illeggibile = [...new Set(illeggibile)];
  return r;
}

/** Forma della segnatura: l'unico separatore è «, »; il doppio spazio è un errore sistemabile con anteprima. */
export function formaSegnatura(testo: string): { corretta: string; motivi: string[] } {
  if (!testo.trim()) return { corretta: testo, motivi: [] };
  const motivi: string[] = []; let n = testo;
  let m = n.replace(/[ \t ]+/g, ' '); if (m !== n) { if (/[ \t ]{2,}/.test(n)) motivi.push('doppio spazio non ammesso'); n = m; }
  m = n.replace(/\s*[;|]\s*/g, ', '); if (m !== n) { motivi.push('«;» e «|» non separano la segnatura: solo «, »'); n = m; }
  m = n.replace(/\s+,/g, ','); if (m !== n) { motivi.push('spazio prima della virgola'); n = m; }
  m = n.replace(/,(?=[^ ,0-9])/g, ', '); if (m !== n) { motivi.push('la virgola vuole lo spazio dopo («, »)'); n = m; }
  return { corretta: n.trim(), motivi };
}

/** Perché la segnatura NON è ammessa (vuoto = ammessa). Il solo doppio spazio non respinge: si corregge. */
export function segnaturaNonAmmessa(x: string): string {
  if (!x.trim()) return '';
  const m: string[] = [];
  const r = scomponiSegnatura(x);
  if (r.illeggibile.length) m.push(`numero che non so leggere: ${r.illeggibile.map(i => `«${i}»`).join(', ')}`);
  const motivi = formaSegnatura(x).motivi.filter(t => t !== 'doppio spazio non ammesso');
  if (motivi.length) m.push(`${motivi.join('; ')} (forma giusta: «${formaSegnatura(x).corretta}»)`);
  return m.join(' · ');
}

export type FormatoSegnatura = 'ASDNa' | 'ASMo';
/** Compone la segnatura nella forma del foglio dell'archivio (ASDNa: «Archivio, Fondo, b.12, f.1»; ASMo: «Archivio, Fondo, Serie, b. 12, fasc. 1»). */
export function componiSegnatura(s: Segnatura, formato: FormatoSegnatura): string {
  const b = s.busta === null ? null : `${formato === 'ASDNa' ? sigla(s.siglaBusta, 'b.') : sigla(s.siglaBusta, 'b.') + ' '}${s.busta}${s.bustaSuffisso}`;
  const f = s.fascicolo === null ? null : formato === 'ASDNa'
    ? `${s.siglaFascicolo ? sigla(s.siglaFascicolo, 'f.') : 'f.'}${s.fascicolo}${s.fascicoloSuffisso}`
    : `${sigla(s.siglaFascicolo, 'fasc.')} ${s.fascicolo}${s.fascicoloSuffisso}`;
  const testa = formato === 'ASDNa' ? [s.archivio, s.fondo] : [s.archivio, s.fondo, s.serie];
  return [...testa, b, f].filter((x): x is string => !!x && !!x.trim()).join(', ');
}
