// Costruisce il payload della dashboard direttamente da Guesty (stessa forma della V1
// così il frontend resta compatibile). Costi e utile dal 2026 vengono dalla scheda CASSA
// dei fogli contabilità (lib/cassa.js), in sola lettura.

import { fetchReservations, normalizeReservation } from './guesty';
import { aggregate, isCounted } from './kpi';

import { HOUSES, START_YEAR } from '../config/houses.js';
import { STORICO_START_YEAR, STORICO_FINE } from '../config/storico.js';
import { righeStorico, qualitaStorico } from './storico.js';
import { getCassa } from './cassa.js';
import { ALIQUOTA_IMPOSTE } from '../config/cassa.js';
export { START_YEAR };
const HOUSE_NAMES = Object.fromEntries(HOUSES.map(h => [h.id, h.name]));

function series(arr, key, { upTo, avg = false } = {}) {
  // upTo: ultimo indice mese (0-11) da esporre; oltre → null (mesi futuri non ancora "consuntivo")
  const monthly = arr.map((b, i) => (upTo != null && i > upTo) ? null : b[key]);
  const vals = monthly.filter(v => v != null);
  let total;
  if (!vals.length) total = null;
  else if (avg) total = vals.reduce((s, v) => s + v, 0) / vals.length;
  else total = vals.reduce((s, v) => s + v, 0);
  return { monthly, total };
}

// "Oggi" in ora italiana (le funzioni Vercel girano in UTC).
function romeNow() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const g = k => Number(p.find(x => x.type === k).value);
  return { year: g('year'), month: g('month') - 1, day: g('day') };
}

// createdAt in Guesty è la data di creazione del record, non sempre la data di prenotazione:
// quando molte prenotazioni risultano create lo stesso giorno (import/collegamento canale)
// la data non è affidabile per il lead time → bookingDate = null.
const IMPORT_DAY_THRESHOLD = 10;
function markImportedBookingDates(rows) {
  const perDay = {};
  for (const r of rows) if (r.bookingDate) perDay[r.bookingDate] = (perDay[r.bookingDate] || 0) + 1;
  const importDays = new Set(Object.keys(perDay).filter(d => perDay[d] >= IMPORT_DAY_THRESHOLD));
  let n = 0;
  for (const r of rows) if (r.bookingDate && (importDays.has(r.bookingDate) || r.bookingDate > r.checkIn)) { r.bookingDate = null; n++; }
  return { importDays: [...importDays].sort(), unreliable: n };
}

export async function buildPayload() {
  const t0 = Date.now();
  const { year: curYear, month: curMonth } = romeNow();
  const from = `${START_YEAR}-01-01`;
  const to = `${curYear + 1}-12-31`;

  // Le spese si leggono in parallelo a Guesty; getCassa non lancia mai (errori → avvisi).
  const [raw, cassa] = await Promise.all([fetchReservations(from, to), getCassa()]);
  const all = raw.map(normalizeReservation);
  // Guesty vale dal check-in del 01/01/2025: i soggiorni iniziati prima stanno nello
  // storico dei fogli (config/storico.js), così quelli a cavallo d'anno non si contano due volte.
  const countedGuesty = all.filter(r => isCounted(r) && r.houseId !== 'OTHER' && r.checkIn >= STORICO_FINE);
  const unassigned = all.filter(r => isCounted(r) && r.houseId === 'OTHER');
  // Cancellate (solo status «canceled»: le richieste rifiutate o scadute non erano prenotazioni)
  const cancelledRaw = all.filter(r => r.status === 'canceled' && r.houseId !== 'OTHER');
  const importInfo = markImportedBookingDates(countedGuesty);
  const storico = righeStorico();
  const counted = [...storico, ...countedGuesty];
  const unmappedNet = {};
  for (const r of counted) if (!(r.net > 0) && r.paidTotal > 0) unmappedNet[r.source] = (unmappedNet[r.source] || 0) + 1;
  const warnings = [];
  if (unassigned.length) warnings.push(`${unassigned.length} prenotazioni confermate non attribuite a nessuna casa (listing sconosciuto)`);
  if (Object.keys(unmappedNet).length) warnings.push('Netto non calcolabile (canale senza regola): ' + Object.entries(unmappedNet).map(([k, v]) => `${k} ×${v}`).join(', '));

  const years = [];
  for (let y = STORICO_START_YEAR; y <= curYear; y++) years.push(y);
  const agg = aggregate(counted, { years });

  const houses = {};
  for (const h of Object.keys(HOUSE_NAMES)) {
    const monthly = {};
    for (const y of years) {
      const arr = agg[h]?.[y];
      if (!arr) continue;
      const upTo = (y === curYear) ? curMonth : null;
      const hasAny = arr.some((b, i) => (upTo == null || i <= upTo) && b.notti > 0);
      if (!hasAny) continue;
      const nightsSum = arr.reduce((s, b, i) => (upTo == null || i <= upTo) ? s + b.notti : s, 0);
      const revSum = arr.reduce((s, b, i) => (upTo == null || i <= upTo) ? s + b.ricavi : s, 0);
      const prenSum = arr.reduce((s, b, i) => (upTo == null || i <= upTo) ? s + b.prenotazioni : s, 0);
      monthly[String(y)] = {
        prenotazioni: series(arr, 'prenotazioni', { upTo }),
        notti: series(arr, 'notti', { upTo }),
        ricavi: series(arr, 'ricavi', { upTo }),
        ricaviNettiOTA: series(arr, 'ricaviNettiOTA', { upTo }),
        tassaSoggiorno: series(arr, 'tassa', { upTo }),
        pagamentoTotale: series(arr, 'tot', { upTo }),
        imposte: series(arr, 'imposte', { upTo }),
        occupazione: (() => {
          // mesi pre-apertura (prima del primo mese con notti) → null, così non abbassano le medie
          const first = arr.findIndex(b => b.notti > 0);
          const o = series(arr, 'occupazione', { upTo, avg: true });
          o.monthly = o.monthly.map((v, i) => (i < first ? null : v));
          const vals = o.monthly.filter(v => v != null);
          o.total = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
          return o;
        })(),
        adr: { ...series(arr, 'adr', { upTo, avg: true }), total: nightsSum ? revSum / nightsSum : null },
        ricavoMedioPerPren: { ...series(arr, 'ricavoMedioPerPren', { upTo, avg: true }), total: prenSum ? revSum / prenSum : null },
      };
      // Costi della casa (scheda CASSA) e utile = netto − imposte (21% dei ricavi) − costi,
      // come nel RESOCONTO MENSILE dei fogli. Solo per gli anni letti dalla CASSA.
      const cc = cassa.anni?.[y]?.case?.[h];
      if (cc) {
        const costi = series(cc.mensile.map(v => ({ v })), 'v', { upTo });
        const net = monthly[String(y)].ricaviNettiOTA.monthly;
        const ric = monthly[String(y)].ricavi.monthly;
        const ut = net.map((n, i) => (n == null ? null : n - (ric[i] || 0) * ALIQUOTA_IMPOSTE - (costi.monthly[i] || 0)));
        const utVals = ut.filter(v => v != null);
        monthly[String(y)].costi = costi;
        monthly[String(y)].utile = { monthly: ut, total: utVals.length ? utVals.reduce((a, b) => a + b, 0) : null };
        monthly[String(y)].costiPerCategoria = cc.perCategoria;
      }
    }
    houses[h] = { name: HOUSE_NAMES[h], monthly };
  }
  // Case con ricavi ma senza scheda CASSA (o viceversa) per un anno letto: lo si dice.
  for (const [y, A] of Object.entries(cassa.anni || {})) {
    for (const h of Object.keys(HOUSE_NAMES)) {
      if (houses[h]?.monthly?.[y] && !A.case[h]) cassa.avvisi.push(`${h} ${y}: nessuna spesa letta dalla CASSA`);
    }
  }

  // Reservation "leggere" per mix canali / ospiti / forward booking (tutte, 2025 → anno prossimo)
  const reservations = counted.map(r => ({
    id: r.id || null, // id Guesty: lo usa la contabilità (lib/contabilita.js); assente nello storico
    guest: r.guest, country: r.country, persons: r.persons, nights: r.nights,
    checkIn: r.checkIn, checkOut: r.checkOut, confirmationCode: r.confirmationCode,
    listing: r.listing, listingId: r.listingId, houseId: r.houseId, channel: r.channel,
    gross: Math.round(r.gross * 100) / 100, cityTax: Math.round(r.cityTax * 100) / 100,
    paidTotal: Math.round(r.paidTotal * 100) / 100, net: Math.round(r.net * 100) / 100,
    cleaning: r.cleaning == null ? null : Math.round(r.cleaning * 100) / 100,
    status: r.status, bookingDate: r.bookingDate, year: r.year,
    ...(r.storico ? { storico: true, qRevenue: r.qRevenue, qNet: r.qNet } : {}),
  }));

  // Cancellate «leggere»: servono a tasso di cancellazione e confronti alla stessa data
  const cancelled = cancelledRaw.map(r => ({
    id: r.id || null, confirmationCode: r.confirmationCode || '',
    houseId: r.houseId, listing: r.listing, listingId: r.listingId, channel: r.channel,
    checkIn: r.checkIn, checkOut: r.checkOut, nights: r.nights,
    paidTotal: Math.round(r.paidTotal * 100) / 100, cityTax: Math.round(r.cityTax * 100) / 100,
    gross: Math.round(r.gross * 100) / 100,
    bookingDate: r.bookingDate || null, canceledAt: r.canceledAt || null,
  }));

  return {
    version: 'v2-guesty',
    source: 'guesty',
    generatedAt: new Date().toISOString(),
    startYear: START_YEAR,
    storico: { startYear: STORICO_START_YEAR, fine: STORICO_FINE, qualita: qualitaStorico(storico) },
    contoEconomico: {
      configurato: cassa.configurato,
      anni: Object.keys(cassa.anni || {}).map(Number),
      aliquotaImposte: ALIQUOTA_IMPOSTE,
      generali: Object.fromEntries(Object.entries(cassa.anni || {}).map(([y, A]) => [y, A.generali])),
      daClassificare: Object.fromEntries(Object.entries(cassa.anni || {}).map(([y, A]) => [y, Object.fromEntries(Object.entries(A.case).map(([h, c]) => [h, c.daClassificare]))])),
      avvisi: cassa.avvisi,
    },
    currentYear: curYear,
    currentMonth: curMonth,
    houses,
    reservations,
    cancelled,
    counts: { fetched: raw.length, counted: counted.length, storico: storico.length, cancelled: cancelled.length, unassigned: unassigned.length, bookingDateUnreliable: importInfo.unreliable },
    warnings,
    elapsedMs: Date.now() - t0,
  };
}

// ---- cache condivisa (Vercel Data Cache, 10 minuti) fra page server-side e /api/data ----
import { unstable_cache, revalidateTag } from 'next/cache.js';

let lastGood = null; // ultimo payload valido di questa istanza (fallback se Guesty è giù)
const cachedPayload = unstable_cache(() => buildPayload(), ['guesty-dashboard-payload'], { revalidate: 600, tags: ['guesty-data'] });

// Modalità demo (solo per anteprime grafiche): DEMO_PAYLOAD=1 legge data/demo-payload.json invece di Guesty.
async function demoPayload() {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const raw = await fs.readFile(path.join(process.cwd(), 'data', 'demo-payload.json'), 'utf8');
  return { ...JSON.parse(raw), generatedAt: new Date().toISOString(), version: 'demo' };
}

export async function getPayload({ refresh = false } = {}) {
  if (process.env.DEMO_PAYLOAD === '1') return demoPayload();
  if (refresh) { try { revalidateTag('guesty-data'); } catch {} }
  let data;
  try { data = await cachedPayload(); }
  catch (e) {
    if (/incrementalCache/.test(String(e))) data = await buildPayload();
    else if (lastGood) return { ...lastGood, _cache: 'stale', _error: String(e.message || e) };
    else throw e;
  }
  lastGood = data;
  const age = Date.now() - new Date(data.generatedAt).getTime();
  return { ...data, _cache: age < 5000 ? 'miss' : 'hit', _cacheAge: age };
}
