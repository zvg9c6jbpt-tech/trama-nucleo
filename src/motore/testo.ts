export const senzaAccenti = (x: string): string =>
  x.replace(/[àáâãäå]/g, 'a').replace(/[èéêë]/g, 'e').replace(/[ìíîï]/g, 'i').replace(/[òóôõö]/g, 'o').replace(/[ùúûü]/g, 'u').replace(/ç/g, 'c').replace(/ñ/g, 'n');
/** La chiave di una grafia: minuscolo, senza accenti né segni (come `chiave_grafia` di R). */
export const chiaveGrafia = (x: string): string => senzaAccenti(x.trim().toLowerCase()).replace(/[^a-z0-9]/g, '');
export const maiuscolaIniziale = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);
