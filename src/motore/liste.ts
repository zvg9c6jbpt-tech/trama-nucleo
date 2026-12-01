// Strato L2 (celle multi-valore): il separatore giusto per colonna, spazi attorno, mai riordinare (D4).
// «;», «:» e «!» fuori dalle parentesi diventano «|»; dentro le parentesi non si tocca niente.

/** Sostituisce i caratteri di `da` con `con`, solo fuori dalle parentesi. */
export function sostituisciFuoriParentesi(v: string, da: string, con: string): string {
  let prof = 0, out = '';
  for (const c of v) {
    if (c === '(') prof++;
    else if (c === ')' && prof > 0) prof--;
    out += prof === 0 && da.includes(c) ? con : c;
  }
  return out;
}

/** Divide su `sep` solo fuori dalle parentesi (le parentesi non si spezzano). */
export function dividiFuoriParentesi(v: string, sep: string): string[] {
  const parti: string[] = []; let prof = 0, cur = '';
  for (let i = 0; i < v.length; i++) {
    const c = v[i]!;
    if (c === '(') prof++; else if (c === ')' && prof > 0) prof--;
    if (prof === 0 && v.startsWith(sep, i)) { parti.push(cur); cur = ''; i += sep.length - 1; } else cur += c;
  }
  parti.push(cur);
  return parti;
}

/** Elementi di una lista già con il separatore «|»: spazi tolti attorno, elementi vuoti scartati. */
export const elementi = (v: string): string[] => dividiFuoriParentesi(v, '|').map(x => x.trim()).filter(Boolean);

/** Duplicati esatti (D4): sono una proposta, mai tolti da soli. */
export const duplicati = (el: string[]): string[] => el.filter((x, i) => el.indexOf(x) !== i);
