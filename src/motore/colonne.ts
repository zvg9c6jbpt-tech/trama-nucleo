// Le 28 colonne del modello (stesso foglio di Trama Lite, `dati/modello_export.xlsx`) e che cosa è ciascuna per la normalizzazione.
export const COLONNE = [
  'Segnatura', 'Altra segnatura', 'Titolo', 'Estremo remoto', 'Estremo recente', 'definizione.tipologia',
  'Supporto (materiale)', 'dimensioni/altezza', 'dimensioni/larghezza', 'tipo di numerazione', 'Numerazione',
  'epoca numerazione', 'consistenza.quantità', 'consistenza.unitàMisura', 'Tipologia documentaria',
  'Regesto o descrizione sintetica', 'Persone citate o indicizzate', 'Luogo di conservazione',
  'Luogo di produzione (data topica)', 'Luoghi citati o indicizzati', 'Soggetto produttore',
  'Soggetti citati o indicizzati', 'Soggettario', 'Eventi', 'Note libere', 'Lingua', 'Manifest IIIF',
  'Identificativo immagine o cartella',
] as const;
export type Colonna = (typeof COLONNE)[number];

/** Separatore delle liste, per colonna. «|» per le liste di nomi; «; » per Lingua e Tipologia; nessuno per le altre. */
export const SEPARATORE: Partial<Record<Colonna, '|' | '; '>> = {
  'Persone citate o indicizzate': '|',
  'Luogo di produzione (data topica)': '|',
  'Luoghi citati o indicizzati': '|',
  'Soggetto produttore': '|',
  'Soggetti citati o indicizzati': '|',
  'Soggettario': '|',
  'Eventi': '|',
  'Tipologia documentaria': '; ',
  'Lingua': '; ',
};

/** Colonne in cui `’` diventa `'` (D2): nomi, luoghi, produttori, titolo, testi composti. */
export const APOSTROFO_DRITTO = new Set<Colonna>([
  'Titolo', 'Regesto o descrizione sintetica', 'Persone citate o indicizzate', 'Luogo di conservazione',
  'Luogo di produzione (data topica)', 'Luoghi citati o indicizzati', 'Soggetto produttore', 'Soggetti citati o indicizzati',
]);

/** Testo libero: solo controlli formali (D16). Gli a capo dentro la cella restano. */
export const TESTO_LIBERO = new Set<Colonna>(['Titolo', 'Regesto o descrizione sintetica', 'Note libere']);

export const eColonna = (x: string): x is Colonna => (COLONNE as readonly string[]).includes(x);
