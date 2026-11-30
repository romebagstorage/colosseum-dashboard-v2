// ============================================================================
// STORICO DAI FOGLI «CONTABILITÀ» (2021-2024)
// Guesty è in uso da metà 2025: gli anni prima vengono dai 5 fogli Google
// «<Casa> - Contabilità», scheda AAAA-PRENOTAZIONI. I dati sono in
// `data/storico-2021-2024.json`, generato una volta sola da
// `scripts/storico/genera.mjs` (vedi README, «Storico 2021-2024»).
// ============================================================================

// Primo anno dello storico (Marco Aurelio apre a maggio 2021).
export const STORICO_START_YEAR = 2021;

// Confine fra fogli e Guesty, per data di check-in: prima di questa data valgono
// i fogli, da questa data Guesty. I soggiorni a cavallo d'anno (check-in a fine
// 2024, check-out nel 2025) stanno così solo nei fogli e non si contano due volte.
export const STORICO_FINE = '2025-01-01';

// Qualità degli importi di una riga dello storico.
// E = esatto (scritto nel foglio), R = ricostruito con la regola del foglio
// (netto ÷ commissione Airbnb, che dà numeri tondi), S = stimato.
export const QUALITA = {
  E: 'esatto',
  R: 'ricostruito',
  S: 'stimato',
};
