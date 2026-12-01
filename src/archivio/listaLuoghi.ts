// La copia personale della lista dei luoghi: parte dalla base distribuita e cresce solo con «Aggiungi alla lista».
// Scrittura atomica (file temporaneo e rinomina), con copia di quella di prima in `backup-luoghi/`.
import { copyFileSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { listaLuoghi, type VoceLuogo } from '../motore/dati.js';
import { chiaveGrafia } from '../motore/testo.js';

const COLONNE = ['chiave', 'nome', 'paese', 'wikidata', 'coordinate'] as const;
const cella = (x: string) => (/[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);

const comeCsv = (voci: VoceLuogo[]) => [COLONNE.join(';'), ...voci.map(v => COLONNE.map(c => cella(v[c] ?? '')).join(';'))].join('\n') + '\n';

/** Il percorso della lista personale nella cartella dei dati; se manca la crea dalla base distribuita (che è JSON). */
export function preparaLista(cartellaDati: string): string {
  const p = join(cartellaDati, 'luoghi', 'luoghi.csv');
  if (!existsSync(p)) { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, comeCsv(listaLuoghi()), 'utf8'); }
  return p;
}

/** Aggiunge i luoghi che la lista non ha (stessa chiave di grafia = già presente). Ritorna i nomi entrati. */
export function aggiungiLuoghiAllaLista(nomi: string[], percorso: string): string[] {
  const voci = listaLuoghi(percorso), chiavi = new Set(voci.map(v => v.chiave));
  const nuovi: VoceLuogo[] = [];
  for (const n of [...new Set(nomi.map(x => x.trim()).filter(Boolean))]) {
    const k = chiaveGrafia(n); if (!k || chiavi.has(k)) continue;
    chiavi.add(k); nuovi.push({ chiave: k, nome: n, paese: '', wikidata: '', coordinate: '' });
  }
  if (!nuovi.length) return [];
  const copie = join(dirname(percorso), 'backup-luoghi'); mkdirSync(copie, { recursive: true });
  copyFileSync(percorso, join(copie, `luoghi-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 8)}.csv`));
  const tmp = `${percorso}.${process.pid}.tmp`; writeFileSync(tmp, comeCsv([...voci, ...nuovi]), 'utf8'); renameSync(tmp, percorso);
  return nuovi.map(v => v.nome);
}
