// Prenotazioni per la dashboard contabilità (lib/contabilita.js).
//
//   GET /api/contabilita/prenotazioni?from=YYYY-MM-DD&to=YYYY-MM-DD
//     → { ok, from, to, generatedAt, cache, prenotazioni: [...] }
//
// from/to sono date di check-out; senza parametri: da 60 giorni fa a 30 avanti.
// La chiama il job della contabilità con «Authorization: Bearer
// <ACCOUNTING_EXPORT_SECRET>» (almeno 32 caratteri); da loggati si apre anche
// nel browser. middleware.js la lascia passare senza login: il controllo è qui.
// Sola lettura. Contiene nomi degli ospiti: non va messa in cache da nessuno.

import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { verifySessionToken, SESSION_COOKIE_NAME } from '@/lib/auth';
import { getPayload } from '@/lib/payload';
import { intervallo, prenotazioniPerContabilita } from '@/lib/contabilita';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const maxDuration = 60;

function uguali(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function autorizzato(request) {
  const segreto = process.env.ACCOUNTING_EXPORT_SECRET;
  const auth = request.headers.get('authorization') || '';
  if (segreto && segreto.length >= 32 && uguali(auth, `Bearer ${segreto}`)) return 'contabilita';
  try { if (verifySessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value)) return 'login'; } catch {}
  return null;
}

const noStore = { 'Cache-Control': 'no-store' };

export async function GET(request) {
  const chi = autorizzato(request);
  if (!chi) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: noStore });

  const q = request.nextUrl.searchParams;
  const oggi = new Date().toISOString().slice(0, 10);
  const range = intervallo(q.get('from'), q.get('to'), oggi);
  if (range.errore) return NextResponse.json({ ok: false, error: range.errore }, { status: 400, headers: noStore });

  try {
    const payload = await getPayload();
    const prenotazioni = prenotazioniPerContabilita(payload, range.from, range.to);
    console.log(`[contabilita-prenotazioni] ${chi}: ${prenotazioni.length} prenotazioni ${range.from}..${range.to}`);
    return NextResponse.json({
      ok: true,
      from: range.from,
      to: range.to,
      generatedAt: payload.generatedAt,
      // 'stale' = Guesty non ha risposto e questi sono gli ultimi dati buoni
      cache: payload._cache || 'fresh',
      prenotazioni,
    }, { headers: noStore });
  } catch (err) {
    console.error(`[contabilita-prenotazioni] errore: ${err.message}`);
    return NextResponse.json({ ok: false, error: 'Errore Guesty: ' + err.message }, { status: 502, headers: noStore });
  }
}
