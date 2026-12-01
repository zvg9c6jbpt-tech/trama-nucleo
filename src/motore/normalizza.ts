// Normalizzazione di una cella: L1 (carattere) e L2 (liste), più i controlli per colonna già portati.
// Contratto (NORMALIZZAZIONE_LITE.md §1): deterministica, idempotente, neutra sul corretto, tracciata, senza perdite.
import { APOSTROFO_DRITTO, type Colonna, SEPARATORE } from './colonne.js';
import { apostrofoDritto, maiuscolaDopoApostrofo, pulisciCarattere, spazi } from './carattere.js';
import { dividiFuoriParentesi, duplicati, elementi, sostituisciFuoriParentesi } from './liste.js';
import { profilo } from './dati.js';
import { annoDi, normalizzaEstremo, recenteUgualeRemoto } from './date.js';
import { ListaDeiLuoghi, FormeLocali } from './luoghi.js';
import { sciogliSanti } from './santi.js';
import { proposteNome } from './persone.js';
import { componiSegnatura, formaSegnatura, scomponiSegnatura, segnaturaNonAmmessa, type FormatoSegnatura } from './segnatura.js';
import { concordaTitolo, correggiConnettore, estendiNome, sembraNome } from './concordanza.js';
import { normalizzaSoggettario, normalizzaValoreSingolo, type Regola } from './vocabolari.js';
import { localitaArchivio, produttoreCanonico } from './produttore.js';

let _luoghi: ListaDeiLuoghi | undefined, _forme: FormeLocali | undefined;
const luoghiDi = (c: Contesto) => (c.luoghi ??= (_luoghi ??= new ListaDeiLuoghi()));
const formeDi = (c: Contesto) => (c.formeLocali ??= (_forme ??= new FormeLocali()));

export interface Modifica { regola: string; prima: string; dopo: string }
export interface Esito {
  respinta?: string;        // motivo: la riga non entra (segnatura non ammessa); il testo originale non si perde
  valore: string;           // la cella dopo le correzioni automatiche (A)
  proposte: string[];       // ciò che non si fa da soli (P)
  modifiche: Modifica[];    // tracciamento: cella, prima, dopo, regola
}
export interface Contesto { applica?: (colonna: Colonna, regola: string) => boolean; /* la revisione: un passo non accettato non si applica e non si registra */ remoto?: string; archivio?: string; luoghi?: ListaDeiLuoghi; formeLocali?: FormeLocali; regole?: Regola[]; persone?: string[]; recente?: string; anni?: [number, number]; fondo?: string; formatoSegnatura?: FormatoSegnatura; luoghiEliminati?: string[] }

const SEGNAPOSTO = /^(\?|-|s\.d\.|n\.a\.)$/i;

export function normalizzaCella(colonna: Colonna, input: string, ctx: Contesto = {}): Esito {
  const modifiche: Modifica[] = []; const proposte: string[] = [];
  let v = input;
  const passo = (regola: string, f: (x: string) => string) => { if (ctx.applica && !ctx.applica(colonna, regola)) return; const n = f(v); if (n !== v) { modifiche.push({ regola, prima: v, dopo: n }); v = n; } };

  // L0: segnatura. Non ammessa (numero illeggibile, separatore sbagliato) = respinta; altrimenti spazi corretti e archivio/fondo completati.
  if (colonna === 'Segnatura' && input.trim() !== '') {
    const motivo = segnaturaNonAmmessa(input);
    if (motivo) return { valore: input, proposte: [`segnatura non ammessa: ${motivo}`], modifiche, respinta: motivo };
    const s = scomponiSegnatura(formaSegnatura(input).corretta);
    const completa = !s.archivio && !!ctx.archivio;
    if (completa) { s.archivio = ctx.archivio!; s.fondo ??= ctx.fondo ?? null; }
    if (completa || formaSegnatura(input).motivi.length) {
      const nuovo = componiSegnatura(s, ctx.formatoSegnatura ?? 'ASMo');
      if (nuovo !== input && (ctx.applica?.(colonna, 'segnatura: forma e archivio del foglio') ?? true)) { modifiche.push({ regola: 'segnatura: forma e archivio del foglio', prima: input, dopo: nuovo }); v = nuovo; }
    }
  }

  // L1: carattere
  passo('NFC, spazi strani e caratteri invisibili', pulisciCarattere);
  if (APOSTROFO_DRITTO.has(colonna)) passo('apostrofo dritto (D2)', apostrofoDritto);
  if (colonna === 'Persone citate o indicizzate') passo("maiuscola dopo l'apostrofo (D31)", maiuscolaDopoApostrofo);
  passo('spazi doppi e ai bordi', spazi);

  // L2: liste
  const sep = SEPARATORE[colonna];
  if (sep === '|') {
    // Eventi: «Battesimo; abiura» è un testo, non due voci (caso 74): il «;» resta
    if (colonna !== 'Eventi') passo('«;» e «:» fuori dalle parentesi diventano «|»', x => sostituisciFuoriParentesi(x, ';:!', '|'));
    passo('«|» senza spazi attorno', x => dividiFuoriParentesi(x, '|').map(p => p.trim()).join('|'));
    const el = elementi(v);
    if (duplicati(el).length) proposte.push(`duplicato esatto: ${duplicati(el).join(', ')}`);
  } else if (colonna === 'Lingua') {
    passo('Lingua: minuscole e «; »', x => x.toLowerCase().split(/[|;,]/).map(p => p.trim()).filter(Boolean).join('; '));
  }

  // L3: forma del valore
  const COLONNE_LUOGHI = colonna === 'Luoghi citati o indicizzati' || colonna === 'Luogo di produzione (data topica)';
  if (COLONNE_LUOGHI || colonna === 'Luogo di conservazione') passo('«S.» sciolto in San, Santo, Santa o Sant\' (D23)', x => sciogliSanti(x, { guardia: false }));
  if (colonna === 'Soggetti citati o indicizzati') passo('«S.» sciolto (santo del dizionario)', x => sciogliSanti(x, { ignoti: 'lascia' }));
  if (colonna === 'Titolo' || colonna === 'Regesto o descrizione sintetica') {
    passo('«S.» sciolto in San, Santo, Santa o Sant\'', x => sciogliSanti(x));
    if (sciogliSanti(v, { dubbi: true }) !== v) proposte.push('«S.» da sciogliere? può essere un\'iniziale o un santo che il dizionario non conosce: decidi tu');
  }
  if (colonna === 'Persone citate o indicizzate') {
    if (sciogliSanti(v, { dubbi: true }) !== v) proposte.push('«S.» da sciogliere? può essere un\'iniziale o un santo che il dizionario non conosce: decidi tu');
    for (const nome of elementi(v)) proposte.push(...proposteNome(nome));
  }
  if (colonna === 'Soggetto produttore') passo('produttore nella forma della guida (solo Roma è «Sant\'Uffizio»)', x => elementi(x).map(produttoreCanonico).join('|'));
  if (colonna === 'Luogo di conservazione' && ctx.archivio && v !== '') {
    const citta = localitaArchivio(ctx.archivio);
    if (citta && v.toLowerCase() === citta.toLowerCase()) passo("il luogo di conservazione è l'ente, non la città", () => ctx.archivio!);
  }
  if (COLONNE_LUOGHI && v !== '' || (COLONNE_LUOGHI && ctx.luoghiEliminati?.length)) {
    const lista = luoghiDi(ctx), forme = formeDi(ctx);
    // Il luogo tolto con «Elimina» resta una decisione registrata: la proposta c'era e si vede (corpus #45).
    for (const x of elementi(v)) if (ctx.luoghiEliminati?.includes(x) && lista.risolvi(x).tipo === 'ignoto') proposte.push(`luogo «${x}» non è nella lista dei luoghi: tolto con «Elimina»`);
    if (ctx.luoghiEliminati?.length) passo('luogo tolto: decisione «Elimina» (D9)', x => elementi(x).filter(y => !ctx.luoghiEliminati!.includes(y)).join('|'));
    const voci = elementi(v);
    if (!/[()]/.test(v)) {
      const freq = new Map<string, number>(); for (const x of voci) freq.set(x, (freq.get(x) ?? 0) + 1);
      const nuove = voci.map(x => {
        const r = lista.risolvi(x, freq.get(x));
        if ((r.tipo === 'noto' || r.tipo === 'vicino') && r.nome) return r.nome;
        if (r.tipo === 'proposta') proposte.push(`luogo «${x}»: forse ${(r.nomi ?? []).map(n => `«${n}»`).join(' o ')}`);
        if (r.tipo === 'ignoto') proposte.push(`luogo «${x}» non è nella lista dei luoghi: Aggiungi, Elimina o lascia com'è`);
        return x;
      });
      passo('grafia del luogo come nella lista dei luoghi', () => nuove.join('|'));
    } else {
      for (const x of voci.filter(y => !/[()]/.test(y))) if (lista.risolvi(x).tipo === 'ignoto') proposte.push(`luogo «${x}» non è nella lista dei luoghi: Aggiungi, Elimina o lascia com'è`);
    }
    // forma locale: «Londra» → «London (Londra)»; automatica solo la forma locale nuda o già con parentesi
    const fl = elementi(v).map(x => forme.cerca(x));
    if (fl.some(f => f?.sicura)) passo('luogo nella lingua del paese (Locale (Italiano))', x => elementi(x).map((y, i) => (fl[i]?.sicura ? fl[i]!.nuova : y)).join('|'));
    elementi(v).forEach((x, i) => { const f = fl[i]; if (f && !f.sicura) proposte.push(`forma italiana «${x}»: proposta ${f.nuova}, decidi tu`); });
  }

  // L5: concordanza fra colonne della riga (D11, D16): connettore, maiuscole dei nomi, nomi discordi = decisione
  if (colonna === 'Titolo') {
    passo('connettore del titolo («circa», «contro»)', correggiConnettore);
    const c = concordaTitolo(v, ctx.persone ?? [], true);
    if (c.titolo !== v) passo('maiuscole dei nomi come nelle Persone (D11)', () => c.titolo);
    proposte.push(...c.proposte);
  }
  if (colonna === 'Regesto o descrizione sintetica') {
    const c = concordaTitolo(v, ctx.persone ?? [], false);
    if (c.titolo !== v) passo('maiuscole dei nomi come nelle Persone (D11)', () => c.titolo);
    proposte.push(...c.proposte);
  }
  if (colonna === 'Soggetti citati o indicizzati')
    for (const x of elementi(v)) if (/^[^,]+,\s*[^,]+$/.test(x) && sembraNome(estendiNome(x))) proposte.push(`«${x}» sembra una persona, non un soggetto: spostalo in Persone o lascia (D12)`);

  // L4: vocabolari controllati
  if (colonna === 'Soggettario') {
    const r = normalizzaSoggettario(elementi(v), ctx.regole);
    passo('soggettario: classi della Guida (D20, D33)', () => r.valori.join('|'));
    proposte.push(...r.proposte);
  }
  const CAMPO_VOC = { 'Supporto (materiale)': 'supporto', 'definizione.tipologia': 'definizione', 'Tipologia documentaria': 'tipologia_documentaria' } as const;
  if (colonna in CAMPO_VOC) {
    const r = normalizzaValoreSingolo(CAMPO_VOC[colonna as keyof typeof CAMPO_VOC], v, ctx.regole);
    if (r.valore !== v) passo(r.passo ?? 'vocabolario', () => r.valore);
    if (r.proposta) proposte.push(r.proposta);
  }

  // segnaposto (D3): sempre una proposta
  if (v !== '' && SEGNAPOSTO.test(v) && colonna !== 'Soggettario') proposte.push('segnaposto: non è un valore');

  // date (D18, D30)
  if (colonna === 'Estremo remoto' || colonna === 'Estremo recente') {
    const e = normalizzaEstremo(v);
    if (e.valore !== v && !SEGNAPOSTO.test(v)) passo('estremo: forma ammessa (D18)', () => e.valore);
    if (colonna === 'Estremo recente' && ctx.remoto !== undefined && recenteUgualeRemoto(v, normalizzaEstremo(ctx.remoto).valore))
      passo('estremo recente uguale al remoto: si toglie (D30)', () => '');
    if (SEGNAPOSTO.test(v) || (v !== '' && !/^(\d{4}(-\d{2}-\d{2})?|[a-zà-ÿ]+ \d{4})$/.test(v)))
      proposte.push('non è un anno');
    // D6: fuori dall'intervallo ammesso dal fondo (1200-1899 per default) si propone, mai si cambia
    const [da, a] = ctx.anni ?? profilo.anni_ammessi;
    const anno = annoDi(v);
    if (anno !== null && (anno < da || anno > a)) proposte.push(`anno fuori dall'intervallo ${da}-${a} (D6): controlla`);
    // il recente non viene prima del remoto: decisione
    const altro = colonna === 'Estremo remoto' ? ctx.recente : ctx.remoto;
    const x = anno, y = altro ? annoDi(altro) : null;
    if (x !== null && y !== null && (colonna === 'Estremo remoto' ? x > y : x < y)) proposte.push('l\'estremo recente viene prima del remoto: decidi quale correggere');
  }
  return { valore: v, proposte, modifiche };
}
