// Genera data/storico-2021-2024.json dai CSV dell'analisi dei fogli «Contabilità»
// (30/11/2026, cartella di progetto «storico/»). Una tantum: gli anni chiusi non cambiano.
//
//   node scripts/storico/genera.mjs <storico-2021-2024.csv> <controllo-2025.csv>
//
// Nei fogli, fino al 2023 «TOT» è il NETTO dopo le commissioni dei portali; dal 2024
// è il pagato dall'ospite con la tassa di soggiorno. Regole per riga (`revenueEstMethod`
// del CSV), ricavi = pagato senza tassa di soggiorno, come nella dashboard:
//   foglio(TOT-tassa)             2024 (e soggiorni a cavallo): ricavi e netto del foglio  → E
//   lordo_da_formula_foglio       Booking 2022-23: lordo scritto nella formula «=706-136,26» → E
//   stima_netto/0.85 | /0.817     Airbnb: netto ÷ (1 − commissione host), dà numeri tondi   → R
//   stima_netto/0.807, *_incerta  Booking senza formula, Airbnb non tondi                   → S
//   stima_diretto_senza_commissione  diretti/offline: ricavi = netto                        → S
//   ipotesi_TOT=lordo_ospite      Poliziano 2023: TOT = netto (Alberto, 30/11/2026); ricavi
//                                 = netto ÷ 0,817 Airbnb, ÷ 0,807 Booking                   → S
//   (vuoto)                       canali minori senza commissione nota: ricavi = netto      → S
// Nessun nome né dato personale: casa, date, notti, persone, paese, canale, importi.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , csvStorico, csvControllo] = process.argv;
if (!csvStorico || !csvControllo) {
  console.error('Uso: node scripts/storico/genera.mjs <storico-2021-2024.csv> <controllo-2025.csv>');
  process.exit(1);
}
const FINE = '2025-01-01';
// Poliziano 2023: il TOT del foglio è il netto, come per le altre case nel 2023
// (Alberto, 30/11/2026). Ricavi = netto ÷ le stesse commissioni del 2023.
const NETTO_SU_RICAVI_2023 = { Airbnb: 0.817, Bookingcom: 0.807 };

function parseCsv(txt) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) {
      if (c === '"' && txt[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && txt[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
const num = v => (v === '' || v == null ? null : Number(v));
const r2 = v => (v == null ? null : Math.round(v * 100) / 100);

function riga(x) {
  const m = x.revenueEstMethod;
  const tax = num(x.cityTax);
  let ricavi = num(x.revenueEst), netto = num(x.net), q, qn = 'E';
  if (m === 'foglio(TOT-tassa)') { ricavi = num(x.revenue); q = 'E'; }
  else if (m.startsWith('lordo_da_formula_foglio')) q = 'E';
  else if (/^stima_netto\/0\.(85|817)$/.test(m)) q = 'R';
  else if (m === 'ipotesi_TOT=lordo_ospite') {
    q = 'S';
    netto = ricavi;
    ricavi = netto / (NETTO_SU_RICAVI_2023[x.channel] ?? 1);
  } else if (m === '') { ricavi = netto; q = 'S'; }
  else q = 'S'; // stima_netto/0.807, *_incerta, stima_diretto_senza_commissione
  if (ricavi == null || netto == null) throw new Error(`Riga senza importi: ${x.houseId} ${x.checkIn} (${m})`);
  return [
    x.houseId, x.checkIn, x.checkOut, Number(x.nights), num(x.persons) ?? 0, x.country, x.channel,
    r2(ricavi), tax == null ? null : r2(tax), r2(netto), q, qn,
  ];
}

const storico = parseCsv(fs.readFileSync(csvStorico, 'utf8'));
const controllo = parseCsv(fs.readFileSync(csvControllo, 'utf8'));
// Soggiorni con check-in prima del 2025 ma check-out nel 2025: nel CSV di controllo.
const cavallo = controllo.filter(x => x.checkIn < FINE);
const tutte = [...storico, ...cavallo].filter(x => x.checkIn < FINE);
const righe = tutte.map(riga).sort((a, b) => (a[1] + a[0]).localeCompare(b[1] + b[0]));

const out = {
  fonte: 'Fogli Google «<Casa> - Contabilità», schede AAAA-PRENOTAZIONI (analisi del 30/11/2026)',
  generato: new Date().toISOString().slice(0, 10),
  colonne: ['houseId', 'checkIn', 'checkOut', 'nights', 'persons', 'country', 'channel', 'revenue', 'cityTax', 'net', 'qRevenue', 'qNet'],
  righe,
};
const qui = path.dirname(fileURLToPath(import.meta.url));
const dest = path.join(qui, '..', '..', 'data', 'storico-2021-2024.json');
fs.writeFileSync(dest, JSON.stringify(out).replace(/\],\[/g, '],\n['));
const per = {};
for (const r of righe) { const y = r[1].slice(0, 4); (per[y] ??= { n: 0, E: 0, R: 0, S: 0 }); per[y].n++; per[y][r[10]] += r[7]; }
console.log(`Scritto ${dest}: ${righe.length} soggiorni (di cui ${cavallo.length} a cavallo 2024/2025)`);
for (const [y, v] of Object.entries(per)) console.log(y, v.n, 'soggiorni; ricavi E/R/S', Math.round(v.E), Math.round(v.R), Math.round(v.S));
