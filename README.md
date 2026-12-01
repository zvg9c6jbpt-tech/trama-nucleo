# Trama · nucleo

Le regole di normalizzazione, la lettura dei fogli Excel e l'archivio SQLite su cui poggiano le app di Trama (normalizzatore, schedatore, dati aperti). Non è un'app: è la libreria che le tre app condividono, con i suoi test.

*The shared core of Trama: normalisation rules for archival description sheets, spreadsheet reading, and a SQLite archive. A library, not an app.*

## Che cosa contiene

| Cartella | Contenuto |
|---|---|
| `src/motore/` | Le regole (D1–D36): date, persone, luoghi, santi, produttore, reati, segnatura, titolo e regesto; la revisione delle proposte. |
| `src/foglio/` | Lettura e scrittura dei fogli Excel e csv. |
| `src/archivio/` | Il database SQLite: schema, importazione, schede, qualità, recap, esportazione, backup. |
| `dati/` | I vocabolari distribuiti (JSON): lista dei luoghi, forme locali, dizionario dei santi, profilo. |

Ogni file si importa per percorso: `import { normalizzaFoglio } from 'trama-nucleo/motore/normalizza.js'`.

## Che cosa non contiene
Nessun dato di lavoro: né database, né fogli di schede, né esempi. Il nucleo lavora su ciò che gli si passa.

## Prove
```
npm install
npm run compila
npm run prova
```
Le prove che confrontano il motore con il corpus di sviluppo si escludono da sole quando quei file non ci sono.

Richiede Node 24 o successivo (provato con Node 26) (`node:sqlite`). Licenza MIT.

Le app che lo usano: [Normalizzatore](https://github.com/zvg9c6jbpt-tech/trama-normalizzatore), [Schedatore](https://github.com/zvg9c6jbpt-tech/trama-schedatore), [Dati aperti](https://github.com/zvg9c6jbpt-tech/trama-dati-aperti).
