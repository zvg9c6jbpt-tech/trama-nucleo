import { describe, expect, it } from 'vitest';
import { normalizzaFoglio, type Riga, type RigaNormalizzata } from '../src/foglio/foglio.js';
import { COLONNE } from '../src/motore/colonne.js';
import { scostamenti, classeDi, idCella, idPasso, idProposta, leggiDecisioni, passoApplicato, tipoDi, tipoDiProposta, vociDiRevisione, type Decisioni } from '../src/motore/revisione.js';

const vuote: Decisioni = { passi: {}, mano: {} };
const FORMA = ['NFC, spazi strani e caratteri invisibili', 'spazi doppi e ai bordi', 'apostrofo dritto (D2)', "maiuscola dopo l'apostrofo (D31)",
  '«;» e «:» fuori dalle parentesi diventano «|»', '«|» senza spazi attorno', 'Lingua: minuscole e «; »', 'maiuscole dei nomi come nelle Persone (D11)'];

describe('classi e tipi delle correzioni', () => {
  for (const r of FORMA) it(`«${r}» è di forma`, () => expect(classeDi(r)).toBe('forma'));
  it('la segnatura è di forma (archivio e fondo vengono dal foglio)', () => expect(classeDi('segnatura: forma e archivio del foglio')).toBe('forma'));
  it('«S.» sciolto è di contenuto', () => expect(classeDi("«S.» sciolto in San, Santo, Santa o Sant' (D23)")).toBe('contenuto'));
  it('una regola mai vista è di contenuto (cautela)', () => expect(classeDi('regola mai vista')).toBe('contenuto'));
  it('i tipi hanno una frase italiana', () => {
    expect(tipoDi('spazi doppi e ai bordi')).toBe('Spazi doppi');
    expect(tipoDi('regola mai vista')).toBe('Altre correzioni');
    expect(tipoDi('tipologia fuori dalla guida o vuota: esce «Atti» (convenzione dichiarata)')).toBe('Tipologia');
    expect(classeDi('tipologia fuori dalla guida o vuota: esce «Atti» (convenzione dichiarata)')).toBe('contenuto');
    expect(tipoDiProposta('duplicato esatto: a')).toBe('Duplicati');
    expect(tipoDiProposta('qualcosa di mai visto')).toBe('Da decidere');
  });
});

describe('voci di revisione', () => {
  const riga: RigaNormalizzata = {
    numero: 7, riga: { Segnatura: 'A, F, b.1, f.2', Titolo: 'Atto di San Paolo' },
    modifiche: [{ colonna: 'Titolo', regola: "«S.» sciolto in San, Santo, Santa o Sant'", prima: 'Atto di S. Paolo', dopo: 'Atto di San Paolo' }],
    proposte: [{ colonna: 'Titolo', testo: 'duplicato esatto: x' }],
  };
  it('una modifica e una proposta danno due voci con id, classe, prima e dopo', () => {
    const [m, p] = vociDiRevisione([riga]);
    expect(m).toMatchObject({ id: idPasso(7, 'Titolo', "«S.» sciolto in San, Santo, Santa o Sant'"), cella: idCella(7, 'Titolo'), riga: 7, segnatura: 'A, F, b.1, f.2', colonna: 'Titolo', classe: 'contenuto', prima: 'Atto di S. Paolo', dopo: 'Atto di San Paolo' });
    expect(p).toMatchObject({ id: idProposta(7, 'Titolo', 0), classe: 'decidere', dopo: null, motivo: 'duplicato esatto: x', prima: 'Atto di San Paolo', tipo: 'Duplicati' });
  });
});

describe('decisioni', () => {
  it('senza decisione: la forma si applica, il contenuto no', () => {
    expect(passoApplicato(vuote, 'a', 'spazi doppi e ai bordi')).toBe(true);
    expect(passoApplicato(vuote, 'a', 'regola mai vista')).toBe(false);
  });
  it('una decisione esplicita vince sulla classe', () => {
    expect(passoApplicato({ passi: { a: 'applica' }, mano: {} }, 'a', 'regola mai vista')).toBe(true);
    expect(passoApplicato({ passi: { a: 'respingi' }, mano: {} }, 'a', 'spazi doppi e ai bordi')).toBe(false);
  });
  it('leggiDecisioni scarta ciò che non è valido e i valori a mano vuoti', () => {
    expect(leggiDecisioni({ passi: { a: 'applica', b: 'boh' }, mano: { c: '', d: 'x', e: 3 } })).toEqual({ passi: { a: 'applica' }, mano: { d: 'x' } });
    expect(leggiDecisioni(null)).toEqual(vuote);
    expect(leggiDecisioni({ mano: { a: '   ' } })).toEqual(vuote);
    expect(leggiDecisioni('rotto')).toEqual(vuote);
  });
});

describe('il motore applica solo i passi accettati', () => {
  const ctx = { archivio: 'Archivio Storico Diocesano di Napoli', fondo: 'Fondo di Prova', formatoSegnatura: 'ASDNa' as const };
  const segn = 'Archivio Storico Diocesano di Napoli, Fondo di Prova, b.1, f.1';
  const righe: Riga[] = [
    { Segnatura: segn, Titolo: 'Atto  di S. Paolo', 'Persone citate o indicizzate': 'Rossi, Paolo', Lingua: 'Latino;Italiano' },
    { Segnatura: 'Archivio Storico Diocesano di Napoli, Fondo di Prova, b.1, f.2', Titolo: 'Lettera circa paolo rossi', 'Persone citate o indicizzate': 'Rossi, Paolo', 'Estremo remoto': '1555.0' },
  ];
  const tutte = (d: 'applica' | 'respingi'): Decisioni => ({ passi: Object.fromEntries(vociDiRevisione(normalizzaFoglio(righe, ctx)).filter(v => v.classe !== 'decidere').map(v => [v.id, d])), mano: {} });

  it('tutto applicato = il foglio di oggi', () => {
    const oggi = normalizzaFoglio(righe, ctx), con = normalizzaFoglio(righe, ctx, undefined, tutte('applica'));
    expect(con.map(r => r.riga)).toEqual(oggi.map(r => r.riga));
  });
  it('tutto respinto = le celle originali, carattere per carattere', () => {
    const n = normalizzaFoglio(righe, ctx, undefined, tutte('respingi'));
    n.forEach((r, i) => { for (const c of COLONNE) if (righe[i]![c] !== undefined) expect(r.riga[c], `${c} riga ${i}`).toBe(righe[i]![c]); });
    expect(n.flatMap(r => r.modifiche)).toEqual([]);
  });
  it('decisioni vuote = solo la forma: spazi tolti, «S.» lasciato com\'era', () => {
    const [a] = normalizzaFoglio(righe, ctx, undefined, vuote);
    expect(a!.riga.Titolo).toBe('Atto di S. Paolo');
    expect(a!.riga.Lingua).toBe('latino; italiano');
  });
  it('respingere un passo da cui altri dipendono non rompe il ricalcolo', () => {
    const d = tutte('applica'); for (const v of vociDiRevisione(normalizzaFoglio(righe, ctx))) if (v.dopo !== null && v.motivo.startsWith('«S.»')) d.passi[v.id] = 'respingi';
    const n = normalizzaFoglio(righe, ctx, undefined, d);
    expect(n[0]!.riga.Titolo).toContain('S. Paolo');
  });
  it('il valore scritto a mano vince e lascia una traccia', () => {
    const d: Decisioni = { passi: {}, mano: { [idCella(2, 'Titolo')]: 'Testo mio' } };
    const [a] = normalizzaFoglio(righe, ctx, undefined, d);
    expect(a!.riga.Titolo).toBe('Testo mio');
    expect(a!.modifiche.find(m => m.regola === 'scritto a mano')).toMatchObject({ colonna: 'Titolo', prima: 'Atto di S. Paolo', dopo: 'Testo mio' });
  });
});

describe('correzioni che non corrispondono a ciò che l\'elenco mostrava', () => {
  const ctx = { archivio: 'Archivio Storico Diocesano di Napoli', fondo: 'Fondo di Prova', formatoSegnatura: 'ASDNa' as const };
  const righe: Riga[] = [{ Segnatura: 'Archivio Storico Diocesano di Napoli, Fondo di Prova, b.1, f.1', Titolo: 'Atto  di S. Paolo' }];
  const voci = vociDiRevisione(normalizzaFoglio(righe, ctx));
  const spazi = voci.find(v => v.motivo === 'spazi doppi e ai bordi')!, santo = voci.find(v => v.motivo.startsWith('«S.»'))!;

  it('senza passi respinti non c\'è nessuno scostamento', () => {
    const d: Decisioni = { passi: { [santo.id]: 'applica' }, mano: {} };
    expect(scostamenti(voci, normalizzaFoglio(righe, ctx, undefined, d), d)).toEqual({ nonScattate: [], diverse: [] });
  });
  it('respinti gli spazi, lo scioglimento di «S.» scrive un testo diverso da quello mostrato', () => {
    const d: Decisioni = { passi: { [spazi.id]: 'respingi', [santo.id]: 'applica' }, mano: {} };
    const s = scostamenti(voci, normalizzaFoglio(righe, ctx, undefined, d), d);
    expect(s.diverse.map(v => v.id)).toEqual([santo.id]); expect(s.nonScattate).toEqual([]);
  });
  it('una correzione accettata che non compare più nel ricalcolo è «non scattata»', () => {
    const d: Decisioni = { passi: { [santo.id]: 'applica' }, mano: {} };
    const s = scostamenti(voci, [{ numero: 2, riga: {}, modifiche: [], proposte: [] }], d);
    expect(s.nonScattate.map(v => v.id)).toContain(santo.id);
  });
});
