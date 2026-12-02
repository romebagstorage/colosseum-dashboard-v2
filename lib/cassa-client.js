// Ordine delle categorie, usabile anche nel browser (lib/cassa.js importa node:crypto).
import { CATEGORIE_ORDINE } from '../config/cassa.js';
export function ordinaCategorieClient(cats) {
  return [...cats].sort((a, b) => {
    const ia = CATEGORIE_ORDINE.indexOf(a), ib = CATEGORIE_ORDINE.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b, 'it');
  });
}
