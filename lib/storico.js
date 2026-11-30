// Storico 2021-2024 dai fogli «Contabilità» (config/storico.js), nella stessa forma
// delle righe di normalizeReservation (lib/guesty.js), così kpi.js e i pannelli lo
// trattano come le prenotazioni Guesty.
// Cosa manca rispetto a Guesty: cancellate, data di prenotazione (bookingDate null,
// quindi niente lead time né confronti «alla stessa data»), pulizie pagate dall'ospite
// (cleaning null) e, nel 2021-2023, quasi sempre la tassa di soggiorno (vale 0).

import STORICO from '../data/storico-2021-2024.json';
import { STORICO_FINE } from '../config/storico.js';

export function righeStorico() {
  const c = Object.fromEntries(STORICO.colonne.map((k, i) => [k, i]));
  return STORICO.righe.map((x, i) => {
    const cityTax = x[c.cityTax] ?? 0;
    const revenue = x[c.revenue];
    const checkOut = x[c.checkOut];
    return {
      id: `storico-${i}`,
      status: 'checked_out',
      guest: '',
      country: x[c.country] || '',
      persons: x[c.persons] || 0,
      nights: x[c.nights],
      checkIn: x[c.checkIn], checkOut,
      confirmationCode: '',
      listing: '', listingId: '',
      houseId: x[c.houseId],
      channel: x[c.channel],
      source: 'fogli',
      gross: revenue + cityTax,
      cityTax,
      cityTaxNota: x[c.cityTax] != null,
      paidTotal: revenue + cityTax,
      cleaning: null,
      net: x[c.net],
      bookingDate: null,
      canceledAt: null,
      year: Number(checkOut.slice(0, 4)),
      storico: true,
      qRevenue: x[c.qRevenue],
      qNet: x[c.qNet],
    };
  }).filter(r => r.checkIn < STORICO_FINE);
}

/** Per ogni anno dello storico: ricavi e netto per qualità (E/R/S) e tassa nota o no. */
export function qualitaStorico(righe) {
  const out = {};
  for (const r of righe) {
    const y = r.checkIn.slice(0, 4);
    const a = (out[y] ??= { soggiorni: 0, ricavi: { E: 0, R: 0, S: 0 }, netto: { E: 0, R: 0, S: 0 }, tassaNota: 0 });
    a.soggiorni++;
    a.ricavi[r.qRevenue] += r.paidTotal - r.cityTax;
    a.netto[r.qNet] += r.net;
    if (r.cityTaxNota) a.tassaNota++;
  }
  for (const a of Object.values(out)) for (const g of [a.ricavi, a.netto]) for (const k of Object.keys(g)) g[k] = Math.round(g[k]);
  return out;
}
