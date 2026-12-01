// Lettura dei dati distribuiti col programma (cartella `dati/`): profilo, dizionario dei santi, lista dei luoghi, forme locali.
import { readFileSync } from 'node:fs';
import { parse } from 'csv-parse/sync';

const percorso = (nome: string) => new URL(`../../dati/${nome}`, import.meta.url);
const csvDa = <T>(file: string | URL): T[] => parse(readFileSync(file), { columns: true, delimiter: ';', quote: '"', bom: true, relax_column_count: true });
const json = <T>(nome: string): T[] => JSON.parse(readFileSync(percorso(nome), 'utf8'));

export interface Profilo {
  abbreviazione_santo: { non_santo: string[]; sant_apostrofo: string[]; santa: string[]; santo: string[]; s_t_prima_di: string[] };
  produttore: { ente: string; preposizione: string; preposizione_elisa: string; prefisso_lungo: string; sinonimi: string[]; eccezioni: Record<string, string> };
  anni_ammessi: [number, number]; titolo: { tipi_titolo: Record<string, string>; connettore_fisso: Record<string, string>; plurale_tipo: Record<string, string>; parola_tipologia: Record<string, string>; tipologia_per_diversi: string; soglia_diversi: number };
  vocabolari: Record<string, string[]>; equivalenze: Record<string, Record<string, string>>; normalizzazioni: Record<string, string>;
  termini_reato: { termine: string; classe: string; varianti: string[] }[];
}
export const profilo: Profilo = JSON.parse(readFileSync(percorso('profilo.json'), 'utf8'));

/** Dizionario dei santi: nome minuscolo → «M» o «F». */
export const santi: Map<string, string> = new Map(json<{ nome: string; genere: string }>('santi.json').map(r => [r.nome.toLowerCase(), r.genere]));

export interface VoceLuogo { chiave: string; nome: string; paese: string; wikidata: string; coordinate: string }
/** La lista dei luoghi: la base distribuita col programma (JSON), o la copia personale (CSV nella cartella dei dati, che cresce con «Aggiungi alla lista»). */
export const listaLuoghi = (file?: string): VoceLuogo[] => (file ? csvDa<VoceLuogo>(file) : json<VoceLuogo>('luoghi.json'));
export interface FormaLocale { italiana: string; locale: string; paese: string; nota: string }
export const formeLocali = (): FormaLocale[] => json<FormaLocale>('luoghi_forma_locale.json');
