import { defineConfig } from 'vitest/config';
import { existsSync } from 'node:fs';

// I dati di sviluppo (corpus d'oro, copie delle uscite di R) non si pubblicano: senza, le prove che li leggono si escludono.
const conSviluppo = existsSync(new URL('./dati-sviluppo/', import.meta.url));
const soloConSviluppo = ['prove/corpus.test.ts', 'prove/composizione.test.ts', 'prove/parita.test.ts', 'prove/proprieta.test.ts'];
export default defineConfig({ test: { include: ['prove/**/*.test.ts'], exclude: conSviluppo ? [] : soloConSviluppo, testTimeout: 30000 } });
