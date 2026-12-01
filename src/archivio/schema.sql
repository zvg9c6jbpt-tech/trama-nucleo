CREATE TABLE IF NOT EXISTS fascicoli (
  id                      TEXT PRIMARY KEY,
  -- livello struttura: identità archivistica
  archivio                TEXT NOT NULL,
  fondo                   TEXT NOT NULL,
  serie                   TEXT,
  altra_segnatura         TEXT,
  busta                   INTEGER,
  fascicolo               INTEGER,
  -- Fascicoli tipo 16-bis, 1-ter, 1-2: il numero resta intero e il
  -- seguito sta qui com'è scritto nella fonte. Vuoto = nessun suffisso.
  fascicolo_suffisso      TEXT NOT NULL DEFAULT '',
  -- Buste tipo 232-bis, 5-ter, 7-quater (ASMo, 90 schede): come il fascicolo, il numero resta intero e il
  -- seguito sta qui com'è scritto. La numerazione dei fascicoli può ripartire da 1 nella busta «bis».
  busta_suffisso          TEXT NOT NULL DEFAULT '',
  sigla_busta             TEXT,
  sigla_fascicolo         TEXT,
  titolo                  TEXT,
  titolo_manuale          INTEGER NOT NULL DEFAULT 0,
  -- Tipo (Processo/Atti/Denuncia/...) e connettore (contro/circa/su/di)
  -- che compongono il titolo insieme agli imputati (TODO B10).
  tipo_titolo             TEXT,
  connettore              TEXT,
  estremo_remoto          INTEGER,
  estremo_recente         INTEGER,
  -- La data manca perché la fonte non la dà: dichiarato, non dimenticato.
  -- Senza data e senza questa spunta la maschera non salva (18/09).
  data_nd                 INTEGER NOT NULL DEFAULT 0,
  -- Il fascicolo non si può consultare (TODO 26): prima era una frase
  -- nelle Note libere, in tre grafie. All'export torna nelle Note.
  non_consultabile        INTEGER NOT NULL DEFAULT 0,
  -- Nel foglio la colonna Soggettario e i reati scritti nel regesto
  -- dicevano cose diverse: qui si tengono uniti, e questo segna che il
  -- caso va rivisto sulla fonte (Qualita, 21/09).
  soggettario_discorde    INTEGER NOT NULL DEFAULT 0,
  definizione             TEXT DEFAULT 'fascicolo',
  supporto                TEXT DEFAULT 'cartaceo',
  tipologia_documentaria  TEXT DEFAULT 'Atti',
  soggetto_conservatore   TEXT,                       -- eliminato (12/10): colonna morta, senza default
  luogo_conservazione     TEXT,
  luogo_produzione        TEXT,
  note                    TEXT,
  -- livello qualità: il regesto strutturato
  luogo_reato             TEXT,
  tortura                 TEXT DEFAULT 'n.d.',
  sentenza                TEXT DEFAULT 'n.d.',
  -- 'n.d.' inghiotte due stati opposti: fonte controllata e muta, o
  -- nessuno l'ha ancora guardata. Questi due flag li separano (TODO B15).
  tortura_esaminata       INTEGER NOT NULL DEFAULT 0,
  sentenza_esaminata      INTEGER NOT NULL DEFAULT 0,
  -- Chi risponde di quale capo, quando ci sono più imputati e più
  -- capi insieme (TODO B15/B16): 'n.d.' = non esaminato, mai un
  -- default. 'collettiva' = la fonte contesta i capi a tutti insieme
  -- (un'asserzione, non una scorciatoia); 'per persona' = dichiarato
  -- caso per caso in persona_reati (tabella a sé: l'editor per
  -- popolarla arriva con la maschera rifatta, non c'è ancora).
  attribuzione             TEXT NOT NULL DEFAULT 'n.d.',
  -- Specchio identico sull'asse capo->luogo, con reato_luoghi.
  attribuzione_luoghi      TEXT NOT NULL DEFAULT 'n.d.',
  -- L'elenco imputati è compilato ma per inclusione, non per lettura
  -- (tipicamente le raccolte 'Atti per diversi'): compaiono, ma
  -- l'identità dell'accusato non è accertata.
  identita_imputato_dubbia INTEGER NOT NULL DEFAULT 0,
  imputati_esaminati      INTEGER NOT NULL DEFAULT 0,
  -- Flag sulla fonte (12/10): reato o luogo del reato guardati e ignoti; scheda che non è un procedimento (carte
  -- sciolte, cataloghi, registri). Stato della scheda, non colonne del modello: non escono nell'export.
  reato_ignoto            INTEGER NOT NULL DEFAULT 0,
  luogo_ignoto            INTEGER NOT NULL DEFAULT 0,
  non_procedimento        INTEGER NOT NULL DEFAULT 0,
  regesto                 TEXT,
  regesto_manuale         INTEGER NOT NULL DEFAULT 0,
  -- tracciamento
  creato                  TEXT NOT NULL,
  modificato              TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS imputati (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  ordine        INTEGER NOT NULL,
  esteso        TEXT,
  indicizzato   TEXT,
  PRIMARY KEY (fascicolo_id, ordine)
);

CREATE TABLE IF NOT EXISTS reati (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  reato         TEXT NOT NULL,
  ordine        INTEGER,
  PRIMARY KEY (fascicolo_id, reato)
);

CREATE TABLE IF NOT EXISTS persone (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  persona       TEXT NOT NULL,
  ordine        INTEGER,
  PRIMARY KEY (fascicolo_id, persona)
);

CREATE TABLE IF NOT EXISTS luoghi (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  ordine        INTEGER NOT NULL,
  luogo         TEXT NOT NULL,
  PRIMARY KEY (fascicolo_id, ordine)
);

CREATE TABLE IF NOT EXISTS lingue (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  lingua        TEXT NOT NULL,
  ordine        INTEGER,
  PRIMARY KEY (fascicolo_id, lingua)
);

CREATE TABLE IF NOT EXISTS produttori (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  soggetto      TEXT NOT NULL,
  ordine        INTEGER,
  PRIMARY KEY (fascicolo_id, soggetto)
);

CREATE TABLE IF NOT EXISTS campi_extra (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  campo         TEXT NOT NULL,
  ordine        INTEGER NOT NULL DEFAULT 1,
  valore        TEXT,
  PRIMARY KEY (fascicolo_id, campo, ordine)
);

CREATE TABLE IF NOT EXISTS piani_busta (
  fondo_id TEXT   NOT NULL,
  busta   INTEGER NOT NULL,
  busta_suffisso TEXT NOT NULL DEFAULT '',
  primo   INTEGER NOT NULL,
  ultimo  INTEGER NOT NULL,
  creato  TEXT    NOT NULL,
  PRIMARY KEY (fondo_id, busta, busta_suffisso),
  CHECK (busta >= 1 AND primo >= 1 AND ultimo >= primo)
);

CREATE TABLE IF NOT EXISTS schede_persona (
  id              TEXT PRIMARY KEY,
  forma_canonica  TEXT NOT NULL UNIQUE,
  note            TEXT NOT NULL DEFAULT '',
  creato          TEXT NOT NULL,
  modificato      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS persona_identita (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  persona       TEXT NOT NULL,
  scheda_id     TEXT NOT NULL REFERENCES schede_persona(id) ON DELETE CASCADE,
  fondamento    TEXT NOT NULL DEFAULT 'dichiarata',
  creato        TEXT NOT NULL,
  PRIMARY KEY (fascicolo_id, persona)
);

CREATE TABLE IF NOT EXISTS persona_varianti (
  scheda_id  TEXT NOT NULL REFERENCES schede_persona(id) ON DELETE CASCADE,
  variante   TEXT NOT NULL,
  PRIMARY KEY (scheda_id, variante)
);

CREATE TABLE IF NOT EXISTS persona_assorbiti (
  scheda_id     TEXT NOT NULL REFERENCES schede_persona(id) ON DELETE CASCADE,
  id_assorbito  TEXT NOT NULL,
  PRIMARY KEY (scheda_id, id_assorbito)
);

CREATE TABLE IF NOT EXISTS persona_reati (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  persona       TEXT NOT NULL,
  reato         TEXT NOT NULL,
  PRIMARY KEY (fascicolo_id, persona, reato)
);

CREATE TABLE IF NOT EXISTS reato_termini (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  reato         TEXT NOT NULL,
  termine       TEXT NOT NULL,
  PRIMARY KEY (fascicolo_id, reato, termine)
);

CREATE TABLE IF NOT EXISTS reato_luoghi (
  fascicolo_id  TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  reato         TEXT NOT NULL,
  luogo         TEXT NOT NULL,
  PRIMARY KEY (fascicolo_id, reato, luogo)
);

CREATE TABLE IF NOT EXISTS coorti (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  nome    TEXT NOT NULL UNIQUE,
  query   TEXT NOT NULL,
  creato  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS omonimie_verificate (
  persona    TEXT PRIMARY KEY,
  esito      TEXT NOT NULL CHECK (esito IN ('stessa persona', 'omonimi')),
  fascicoli  TEXT NOT NULL,
  creato     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS impostazioni (
  chiave  TEXT PRIMARY KEY,
  valore  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fondi (
  id            TEXT PRIMARY KEY,
  archivio      TEXT NOT NULL,
  denominazione TEXT NOT NULL,
  serie         TEXT,
  profilo       TEXT,
  creato        TEXT NOT NULL,
  chiave        TEXT NOT NULL UNIQUE,
  dichiarato    INTEGER NOT NULL DEFAULT 0,  -- 1 = creato da Home → Nuovo archivio: esiste anche senza schede
  fonte         TEXT                         -- 24/10/2026: da dove vengono i dati del fondo, in una riga (facoltativa)
);

CREATE TABLE IF NOT EXISTS ordine_fascicoli (
  fascicolo_id TEXT PRIMARY KEY REFERENCES fascicoli(id) ON DELETE CASCADE,
  posizione INTEGER NOT NULL CHECK (posizione >= 1)
);

CREATE TABLE IF NOT EXISTS vocabolario_fondo (
  fondo_id TEXT NOT NULL,
  campo   TEXT NOT NULL,
  valore  TEXT NOT NULL,
  forma   TEXT,
  creato  TEXT NOT NULL,
  PRIMARY KEY (fondo_id, campo, valore)
);

CREATE TABLE IF NOT EXISTS storia_fascicoli (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  fascicolo_id TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE,
  quando       TEXT NOT NULL,
  campi        TEXT NOT NULL,
  prima        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_storia_fascicolo ON storia_fascicoli(fascicolo_id, id);

CREATE INDEX IF NOT EXISTS idx_extra_campo ON campi_extra(campo);

CREATE INDEX IF NOT EXISTS idx_fasc_busta  ON fascicoli(busta);

CREATE INDEX IF NOT EXISTS idx_fasc_anno   ON fascicoli(estremo_remoto);

CREATE INDEX IF NOT EXISTS idx_fasc_fondo  ON fascicoli(fondo);

CREATE INDEX IF NOT EXISTS idx_reati        ON reati(reato);

CREATE INDEX IF NOT EXISTS idx_luoghi       ON luoghi(luogo);

CREATE INDEX IF NOT EXISTS idx_persone      ON persone(persona);



-- Il testo di prima: che cosa l'importazione ha cambiato, scheda per scheda, e che cosa ha lasciato fuori.
CREATE TABLE IF NOT EXISTS importazioni (
  id INTEGER PRIMARY KEY AUTOINCREMENT, quando TEXT NOT NULL, file TEXT NOT NULL, copia TEXT,
  archivio_scritto TEXT, fondo_scritto TEXT, nuove INTEGER NOT NULL, esistenti INTEGER NOT NULL, respinte INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS importazioni_respinte (
  importazione_id INTEGER NOT NULL REFERENCES importazioni(id) ON DELETE CASCADE,
  riga INTEGER NOT NULL, motivo TEXT NOT NULL, originale TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS registro_modifiche (
  id INTEGER PRIMARY KEY AUTOINCREMENT, importazione_id INTEGER NOT NULL REFERENCES importazioni(id) ON DELETE CASCADE,
  fascicolo_id TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE, riga INTEGER NOT NULL,
  colonna TEXT NOT NULL, prima TEXT NOT NULL, dopo TEXT NOT NULL, regola TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_registro_modifiche ON registro_modifiche(fascicolo_id, id);
CREATE TABLE IF NOT EXISTS registro_proposte (
  id INTEGER PRIMARY KEY AUTOINCREMENT, importazione_id INTEGER NOT NULL REFERENCES importazioni(id) ON DELETE CASCADE,
  fascicolo_id TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE, riga INTEGER NOT NULL, colonna TEXT NOT NULL, testo TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_registro_proposte ON registro_proposte(fascicolo_id, id);
CREATE TABLE IF NOT EXISTS registro_colonne_fuori (
  importazione_id INTEGER NOT NULL REFERENCES importazioni(id) ON DELETE CASCADE,
  fascicolo_id TEXT NOT NULL REFERENCES fascicoli(id) ON DELETE CASCADE, riga INTEGER NOT NULL, colonna TEXT NOT NULL, valore TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_registro_fuori ON registro_colonne_fuori(fascicolo_id);
