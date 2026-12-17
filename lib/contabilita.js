// Prenotazioni per la dashboard contabilità (ab-colosseo-accounting).
//
// La contabilità non chiede a Guesty un token suo: Guesty ne concede 5 al
// giorno per client e li usano già questa dashboard e gli Apps Script. Legge
// invece da qui le prenotazioni già scaricate (lib/payload.js, cache 10 minuti).
//
// Solo logica pura: la rotta è app/api/contabilita/prenotazioni/route.js.

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const cent = (v) => Math.round((Number(v) || 0) * 100);

/** 'YYYY-MM-DD' valida (anche come data di calendario), altrimenti null. */
export function dataValida(v) {
  if (typeof v !== 'string' || !DATA.test(v)) return null;
  const d = new Date(v + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === v ? v : null;
}

/** Intervallo richiesto; senza parametri, i check-out da 60 giorni fa a 30 giorni avanti. */
export function intervallo(from, to, oggi) {
  const giorno = (n) => new Date(Date.parse(oggi + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const f = from == null || from === '' ? giorno(-60) : dataValida(from);
  const t = to == null || to === '' ? giorno(30) : dataValida(to);
  if (!f || !t) return { errore: 'Date non valide: usare YYYY-MM-DD' };
  if (f > t) return { errore: 'from è successivo a to' };
  if (Date.parse(t) - Date.parse(f) > 800 * 86400000) return { errore: 'Intervallo troppo lungo (massimo 800 giorni)' };
  return { from: f, to: t };
}

/**
 * Prenotazioni Guesty (confermate e cancellate) con check-out in [from, to].
 * Importi in centesimi interi. Le righe dello storico dei fogli non hanno un
 * id Guesty e restano fuori: la contabilità parte dal 2026.
 */
export function prenotazioniPerContabilita(payload, from, to) {
  const dentro = (r) => r.id && r.checkOut >= from && r.checkOut <= to;
  const attive = (payload.reservations || []).filter(r => !r.storico && dentro(r)).map(r => ({
    id: r.id,
    codice: r.confirmationCode || '',
    stato: r.status || '',
    cancellata: false,
    canale: r.channel || '',
    casa: r.houseId || '',
    annuncio: r.listing || '',
    ospite: r.guest || '',
    persone: r.persons || 0,
    notti: r.nights || 0,
    checkIn: r.checkIn,
    checkOut: r.checkOut,
    lordoCent: cent(r.gross),            // quanto vale la prenotazione per l'host
    tassaSoggiornoCent: cent(r.cityTax),
    pagatoTotaleCent: cent(r.paidTotal), // quanto ha pagato l'ospite, tassa compresa
    nettoCent: cent(r.net),              // atteso dal canale al netto della commissione (stimato per Booking)
    pulizieCent: cent(r.cleaning),
  }));
  const cancellate = (payload.cancelled || []).filter(dentro).map(r => ({
    id: r.id,
    codice: r.confirmationCode || '',
    stato: 'canceled',
    cancellata: true,
    canale: r.channel || '',
    casa: r.houseId || '',
    annuncio: r.listing || '',
    ospite: '',
    persone: 0,
    notti: r.nights || 0,
    checkIn: r.checkIn,
    checkOut: r.checkOut,
    lordoCent: cent(r.gross),
    tassaSoggiornoCent: cent(r.cityTax),
    pagatoTotaleCent: cent(r.paidTotal),
    nettoCent: 0,
    pulizieCent: 0,
    cancellataIl: r.canceledAt || null,
  }));
  return [...attive, ...cancellate].sort((a, b) => a.checkOut.localeCompare(b.checkOut) || a.id.localeCompare(b.id));
}
