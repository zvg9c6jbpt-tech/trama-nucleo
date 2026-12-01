// Strato L1 (carattere): NFC, spazi strani, caratteri invisibili, apostrofo, spazi doppi e ai bordi. Tutto automatico (A).
const INVISIBILI = /[​‌‍⁠﻿­]/g;
const SPAZI_STRANI = /[  -   　]/g;

/** NFC + NBSP e simili → spazio + invisibili tolti. Non tocca gli a capo. */
export function pulisciCarattere(v: string): string {
  return v.normalize('NFC').replace(SPAZI_STRANI, ' ').replace(INVISIBILI, '');
}

export const apostrofoDritto = (v: string): string => v.replace(/[’‘ʼ]/g, "'");

/** Spazi doppi e ai bordi, riga per riga (gli a capo restano). */
export function spazi(v: string): string {
  return v.split('\n').map(r => r.replace(/[ \t]+/g, ' ').trim()).join('\n').trim();
}

/** D31: dopo una particella con l'apostrofo (d', de', dell', dall', nell', all', sull', l') la lettera seguente è maiuscola. */
export function maiuscolaDopoApostrofo(v: string): string {
  return v.replace(/\b(d|de|dell|dall|nell|all|sull|l)'(\p{Ll})/giu, (_m, p: string, c: string) => `${p}'${c.toUpperCase()}`);
}
