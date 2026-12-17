// Prove di lib/contabilita.js:  node scripts/prova-contabilita.mjs
import assert from 'node:assert/strict';
import { dataValida, intervallo, prenotazioniPerContabilita } from '../lib/contabilita.js';

assert.equal(dataValida('2026-12-07'), '2026-12-07');
assert.equal(dataValida('2026-02-30'), null);
assert.equal(dataValida("2026-12-07' or 1=1"), null);
assert.equal(dataValida(undefined), null);

assert.deepEqual(intervallo(null, null, '2026-12-17'), { from: '2026-10-18', to: '2027-01-16' });
assert.deepEqual(intervallo('2026-12-01', '2026-12-31', '2026-12-17'), { from: '2026-12-01', to: '2026-12-31' });
assert.ok(intervallo('2026-12-31', '2026-12-01', '2026-12-17').errore);
assert.ok(intervallo('2020-01-01', '2026-12-01', '2026-12-17').errore);
assert.ok(intervallo('ieri', null, '2026-12-17').errore);

const payload = {
  reservations: [
    { id: 'a1', confirmationCode: 'HM1', status: 'confirmed', channel: 'Airbnb', houseId: 'PRE', listing: 'Prestige', guest: 'Ospite Uno', persons: 4, nights: 5, checkIn: '2026-12-02', checkOut: '2026-12-07', gross: 2352.65, cityTax: 120, paidTotal: 2904.2, net: 2352.65, cleaning: 80 },
    { id: 'a2', confirmationCode: 'BK2', status: 'confirmed', channel: 'Bookingcom', houseId: 'MA', listing: 'Marco Aurelio', guest: 'Ospite Due', persons: 2, nights: 2, checkIn: '2026-11-29', checkOut: '2026-12-01', gross: 300.1, cityTax: 24, paidTotal: 324.1, net: 222.29, cleaning: null },
    { id: 'a3', confirmationCode: 'OLD', status: 'confirmed', channel: 'Airbnb', houseId: 'MA', checkIn: '2026-10-01', checkOut: '2026-10-05', gross: 1, cityTax: 0, paidTotal: 1, net: 1 },
    { id: null, storico: true, confirmationCode: '', channel: 'Airbnb', houseId: 'MA', checkIn: '2026-12-03', checkOut: '2026-12-04', gross: 9, cityTax: 0, paidTotal: 9, net: 9 },
  ],
  cancelled: [
    { id: 'c1', confirmationCode: 'HMX', channel: 'Airbnb', houseId: 'POL', listing: 'Poliziano', checkIn: '2026-12-10', checkOut: '2026-12-12', nights: 2, paidTotal: 500, cityTax: 24, gross: 420, canceledAt: '2026-12-01' },
  ],
};
const out = prenotazioniPerContabilita(payload, '2026-12-01', '2026-12-31');
assert.deepEqual(out.map(r => r.id), ['a2', 'a1', 'c1'], 'ordinate per check-out, fuori intervallo e storico esclusi');
const a1 = out.find(r => r.id === 'a1');
assert.equal(a1.nettoCent, 235265);          // niente 235264.99999
assert.equal(a1.pagatoTotaleCent, 290420);
assert.equal(a1.tassaSoggiornoCent, 12000);
assert.equal(a1.cancellata, false);
assert.equal(out.find(r => r.id === 'a2').nettoCent, 22229);
assert.equal(out.find(r => r.id === 'a2').pulizieCent, 0);
const c1 = out.find(r => r.id === 'c1');
assert.equal(c1.cancellata, true);
assert.equal(c1.ospite, '', 'le cancellate non portano il nome');
assert.equal(c1.cancellataIl, '2026-12-01');
assert.deepEqual(prenotazioniPerContabilita({}, '2026-12-01', '2026-12-31'), []);

console.log('Prove contabilità superate.');
